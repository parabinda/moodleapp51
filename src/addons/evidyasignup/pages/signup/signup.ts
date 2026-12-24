// (C) Copyright 2015 Moodle Pty Ltd.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreNavigator } from '@services/navigator';
import { CoreSites } from '@services/sites';
import { CoreLoadings } from '@services/overlays/loadings';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreLocalNotifications } from '@services/local-notifications';
import { CoreKeyboard } from '@static/keyboard';
import { CoreEventObserver, CoreEvents } from '@static/events';
import { CorePushNotifications } from '@features/pushnotifications/services/pushnotifications';
import { LocalNotifications, Translate } from '@singletons';
import {
    AddonEvidyaSignup,
    AddonEvidyaSignupAccount,
    AddonEvidyaSignupCodeEventData,
    AddonEvidyaSignupFieldError,
    AddonEvidyaSignupSettings,
} from '../../services/evidyasignup';
import { ADDON_EVIDYASIGNUP_CODE_EVENT } from '../../constants';
import { ADDON_EVIDYADISTRICT_OPTIONS } from '@addons/evidyadistrict/constants';

/**
 * Where the phone check is: not started, waiting for the push, done, or the code must be typed.
 */
export type AddonEvidyaSignupPhoneState = 'idle' | 'checking' | 'checked' | 'needcode';

/**
 * Join eVidya: first name, last name, mobile number. As soon as the mobile number is complete (or the student leaves
 * the field) the site sends a code to this phone by push and the app fills it in. Then the user ID is suggested,
 * the student sets a password and joins; logged in, "Select your class" comes next.
 */
@Component({
    selector: 'page-addon-evidyasignup-signup',
    templateUrl: 'signup.html',
    styleUrl: '../../evidyasignup.scss',
    imports: [CoreSharedModule],
})
export default class AddonEvidyaSignupPage implements OnInit, OnDestroy {

    protected static readonly CODE_WAIT = 20000; // How long to wait for the push before asking to type the code.

    siteUrl = '';
    settings?: AddonEvidyaSignupSettings;
    loaded = false;
    emailSignup = false; // Moodle's email signup is on too: offer it.
    form: FormGroup;
    errors: Record<string, string> = {}; // Field (or "general") => message.
    phone: AddonEvidyaSignupPhoneState = 'idle';
    districts: string[] = ADDON_EVIDYADISTRICT_OPTIONS;

    protected challengeId = '';
    protected usernameEdited = false;
    protected codeObserver?: CoreEventObserver;
    protected fb = inject(FormBuilder);

    constructor() {
        this.form = this.fb.group({
            firstname: [''],
            lastname: [''],
            district: [''],
            mobile: [''],
            code: [''],
            username: [''],
            password: [''],
            terms: [false],
            email: [''],
        });
    }

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        this.siteUrl = CoreNavigator.getRequiredRouteParam<string>('siteUrl');
        this.emailSignup = !!CoreNavigator.getRouteBooleanParam('emailSignup');
        this.settings = await AddonEvidyaSignup.getSettings(this.siteUrl);
        this.loaded = true;

        // A code that arrives after the student was asked to type it is still filled in.
        this.codeObserver = CoreEvents.on<AddonEvidyaSignupCodeEventData>(ADDON_EVIDYASIGNUP_CODE_EVENT, (data) => {
            if (data.challengeid === this.challengeId && this.phone === 'needcode') {
                this.codeArrived(data.code);
            }
        });
    }

    /**
     * @inheritdoc
     */
    ngOnDestroy(): void {
        this.codeObserver?.off();
    }

    /**
     * Whether the rest of the form (user ID, password...) is shown: after the phone check started.
     *
     * @returns Whether.
     */
    get showRest(): boolean {
        return this.phone === 'checked' || this.phone === 'needcode';
    }

    /**
     * The mobile number changed: check the phone as soon as the number is complete.
     */
    mobileTyped(): void {
        delete this.errors.mobile;
        if (this.phone === 'idle' && AddonEvidyaSignup.looksLikeMobile(this.form.value.mobile || '')) {
            this.checkPhone();
        }
    }

    /**
     * The student left the mobile field: check the phone, or say what is wrong with the number.
     */
    mobileLeft(): void {
        const mobile = (this.form.value.mobile || '').trim();
        if (!mobile || this.phone !== 'idle') {
            return;
        }
        if (!AddonEvidyaSignup.looksLikeMobile(mobile)) {
            this.errors.mobile = Translate.instant('addon.evidyasignup.mobileinvalid');

            return;
        }
        this.checkPhone();
    }

    /**
     * Ask the site for a code: it comes to this phone by push and is filled in.
     * The code checks this phone (the app is installed here); the mobile number is taken as given.
     */
    async checkPhone(): Promise<void> {
        if (this.phone === 'checking') {
            return;
        }
        this.phone = 'checking';
        this.challengeId = '';
        this.form.controls.code.setValue('');
        delete this.errors.code;
        delete this.errors.general;

        try {
            await this.askNotificationsPermission();
            const request = await AddonEvidyaSignup.requestCode(this.siteUrl, CorePushNotifications.getPushId() || '');
            if (request.errors.length) {
                this.addErrors(request.errors);
                this.phone = 'idle';

                return;
            }
            this.challengeId = request.challengeid;
            if (request.method !== 'push') {
                this.codeArrived(''); // The site lets this phone go on without a code.

                return;
            }

            const code = await AddonEvidyaSignup.waitForCode(this.challengeId, AddonEvidyaSignupPage.CODE_WAIT);
            if (this.phone !== 'checking') {
                return; // Started again meanwhile.
            }
            if (code) {
                this.codeArrived(code);
            } else {
                // The notification is late or did not reach the app: the student types it.
                this.phone = 'needcode';
                this.errors.code = Translate.instant('addon.evidyasignup.codehelp');
                this.suggestUsername();
            }
        } catch (error) {
            this.phone = 'idle';
            CoreAlerts.showError(error);
        }
    }

    /**
     * The student typed the code: done when it has 6 digits (the site checks it on Join).
     */
    codeTyped(): void {
        if (/^\d{6}$/.test((this.form.value.code || '').trim())) {
            delete this.errors.code;
        }
    }

    /**
     * The user typed in the user ID field: stop replacing it with suggestions.
     */
    usernameTyped(): void {
        this.usernameEdited = true;
    }

    /**
     * Suggest a free user ID from the name (unless the student typed one).
     */
    async suggestUsername(): Promise<void> {
        const { firstname, lastname } = this.form.value;
        if (this.usernameEdited || !(firstname || '').trim()) {
            return;
        }
        try {
            const result = await AddonEvidyaSignup.checkUsername(this.siteUrl, '', firstname, lastname);
            if (result.suggestion && !this.usernameEdited) {
                this.form.controls.username.setValue(result.suggestion);
            }
        } catch {
            // No suggestion, the student types one.
        }
    }

    /**
     * Open Moodle's email signup (the old way).
     */
    openEmailSignup(): void {
        CoreNavigator.navigate('/login/emailsignup', { params: { siteUrl: this.siteUrl } });
    }

    /**
     * Open the Terms or the Privacy Policy page (the link in the tick box text).
     *
     * @param which Which page.
     * @param event Click event.
     */
    openPolicy(which: 'terms' | 'privacy', event: Event): void {
        event.preventDefault();
        event.stopPropagation();
        AddonEvidyaSignup.openPolicy(which === 'terms' ? this.settings?.termsurl : this.settings?.privacyurl);
    }

    /**
     * Join: create the account, then log in.
     *
     * @param event Submit event.
     */
    async submit(event?: Event): Promise<void> {
        event?.preventDefault();
        event?.stopPropagation();
        CoreKeyboard.close();

        if (this.phone === 'idle') {
            this.mobileLeft();

            return;
        }
        if (this.phone === 'checking') {
            return;
        }
        this.errors = {};

        const values = this.form.value;
        if (this.settings?.requireterms !== false && !values.terms) {
            await CoreAlerts.show({
                header: Translate.instant('addon.evidyasignup.agreeheader'),
                message: Translate.instant('addon.evidyasignup.agreerequired'),
            });

            return;
        }

        if (!values.district) {
            this.errors.district = Translate.instant('addon.evidyasignup.districtrequired');

            return;
        }

        const account: AddonEvidyaSignupAccount = {
            firstname: (values.firstname || '').trim(),
            lastname: (values.lastname || '').trim(),
            mobile: (values.mobile || '').trim(),
            username: (values.username || '').trim().toLowerCase(),
            password: values.password || '',
            under18: false,
            parentmobile: '',
            acceptterms: !!values.terms,
            email: (values.email || '').trim(),
        };

        const modal = await CoreLoadings.show();
        try {
            const result = await AddonEvidyaSignup.createAccount(
                this.siteUrl,
                this.challengeId,
                (values.code || '').trim(),
                account,
            );
            if (!result.success) {
                this.addErrors(result.errors);
                if (this.errors.code) {
                    this.phone = 'needcode'; // Wrong or expired code: type it, or send a new one.
                }

                return;
            }

            // Joined: the district is saved right after the login (the account did not exist before).
            const { AddonEvidyaDistrict } = await import('@addons/evidyadistrict/services/evidyadistrict');
            AddonEvidyaDistrict.setPending(values.district);

            // Log in and go on (the class picker opens for a student without a class).
            const data = await CoreSites.getUserToken(this.siteUrl, result.username, account.password);
            await CoreSites.newSite(data.siteUrl, data.token, data.privateToken);
            await CoreNavigator.navigateToSiteHome();
        } catch (error) {
            CoreAlerts.showError(error);
        } finally {
            modal.dismiss();
        }
    }

    /**
     * The code is here (or not needed): the phone is checked, suggest the user ID.
     *
     * @param code Code.
     */
    protected codeArrived(code: string): void {
        this.form.controls.code.setValue(code);
        this.phone = 'checked';
        delete this.errors.code;
        this.suggestUsername();
    }

    /**
     * Ask for permission to show notifications (Android 13+). Signup goes on even if refused.
     */
    protected async askNotificationsPermission(): Promise<void> {
        if (await CoreLocalNotifications.hasNotificationsPermission()) {
            return;
        }
        try {
            await LocalNotifications.requestPermission();
        } catch {
            // Not available (browser): nothing to ask.
        }
    }

    /**
     * Show the problems the site found, under their fields.
     *
     * @param errors Problems.
     */
    protected addErrors(errors: AddonEvidyaSignupFieldError[]): void {
        errors.forEach((error) => {
            this.errors[error.field] = error.message;
        });
    }

}

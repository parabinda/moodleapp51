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
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreNavigator } from '@services/navigator';
import { CoreSites } from '@services/sites';
import { CoreLoadings } from '@services/overlays/loadings';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreLocalNotifications } from '@services/local-notifications';
import { CoreKeyboard } from '@static/keyboard';
import { CorePushNotifications } from '@features/pushnotifications/services/pushnotifications';
import { LocalNotifications, Translate } from '@singletons';
import {
    AddonEvidyaSignup,
    AddonEvidyaSignupAccount,
    AddonEvidyaSignupFieldError,
    AddonEvidyaSignupSettings,
} from '../../services/evidyasignup';

/**
 * Create an account: name, mobile, user ID, password. The phone is checked with a code sent by push, filled in by
 * the app; then the student is logged in and goes on to "Select your class".
 */
@Component({
    selector: 'page-addon-evidyasignup-signup',
    templateUrl: 'signup.html',
    styleUrl: '../../evidyasignup.scss',
    imports: [CoreSharedModule],
})
export default class AddonEvidyaSignupPage implements OnInit {

    protected static readonly CODE_WAIT = 20000; // How long to wait for the push before asking to type the code.

    siteUrl = '';
    settings?: AddonEvidyaSignupSettings;
    loaded = false;
    form: FormGroup;
    errors: Record<string, string> = {}; // Field (or "general") => message.
    needCode = false; // The push didn't arrive in time: show the code field.

    protected challengeId = '';
    protected usernameEdited = false;
    protected fb = inject(FormBuilder);

    constructor() {
        this.form = this.fb.group({
            firstname: [''],
            lastname: [''],
            mobile: [''],
            username: [''],
            password: [''],
            under18: [false],
            parentmobile: [''],
            email: [''],
            code: [''],
        });
    }

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        this.siteUrl = CoreNavigator.getRequiredRouteParam<string>('siteUrl');
        this.settings = await AddonEvidyaSignup.getSettings(this.siteUrl);
        this.loaded = true;
    }

    /**
     * The user typed in the user ID field: stop replacing it with suggestions.
     */
    usernameTyped(): void {
        this.usernameEdited = true;
    }

    /**
     * After the name is entered, suggest a free user ID (unless the student typed one).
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
     * Forget the current code and ask for a new one.
     */
    async resendCode(): Promise<void> {
        this.challengeId = '';
        this.form.controls.code.setValue('');
        await this.submit();
    }

    /**
     * Create the account (asking for the code first if needed), then log in.
     *
     * @param event Submit event.
     */
    async submit(event?: Event): Promise<void> {
        event?.preventDefault();
        event?.stopPropagation();
        CoreKeyboard.close();
        this.errors = {};

        const values = this.form.value;
        const account: AddonEvidyaSignupAccount = {
            firstname: (values.firstname || '').trim(),
            lastname: (values.lastname || '').trim(),
            mobile: (values.mobile || '').trim(),
            username: (values.username || '').trim().toLowerCase(),
            password: values.password || '',
            under18: !!values.under18,
            parentmobile: values.under18 ? (values.parentmobile || '').trim() : '',
            email: (values.email || '').trim(),
        };
        let code = (values.code || '').trim();

        const modal = await CoreLoadings.show('addon.evidyasignup.checkingphone', true);
        try {
            if (!this.challengeId) {
                await this.askNotificationsPermission();
                const request = await AddonEvidyaSignup.requestCode(this.siteUrl, CorePushNotifications.getPushId() || '');
                if (request.errors.length) {
                    this.showErrors(request.errors);

                    return;
                }
                this.challengeId = request.challengeid;
                this.needCode = false;
                if (request.method === 'push') {
                    code = await AddonEvidyaSignup.waitForCode(this.challengeId, AddonEvidyaSignupPage.CODE_WAIT) ?? '';
                    if (!code) {
                        // The notification is late or was not delivered to the app: let the student type it.
                        this.needCode = true;
                        this.errors.code = Translate.instant('addon.evidyasignup.codehelp');

                        return;
                    }
                }
            }

            const result = await AddonEvidyaSignup.createAccount(this.siteUrl, this.challengeId, code, account);
            if (!result.success) {
                this.showErrors(result.errors);
                if (this.errors.code) {
                    this.needCode = true;
                }

                return;
            }

            // Account created: log in and go on (the class picker opens for a student without a class).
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
    protected showErrors(errors: AddonEvidyaSignupFieldError[]): void {
        this.errors = {};
        errors.forEach((error) => {
            this.errors[error.field] = error.message;
        });
    }

}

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
import { CoreKeyboard } from '@static/keyboard';
import { CoreEventObserver, CoreEvents } from '@static/events';
import { CoreOpener } from '@static/opener';
import { Translate } from '@singletons';
import {
    AddonEvidyaSignup,
    AddonEvidyaSignupCodeEventData,
    AddonEvidyaSignupFieldError,
    AddonEvidyaSignupResetRequest,
    AddonEvidyaSignupSettings,
    AddonEvidyaSignupSupport,
} from '../../services/evidyasignup';
import { ADDON_EVIDYASIGNUP_CODE_EVENT } from '../../constants';

/**
 * Forgotten password: user ID, mobile number or email -> a code goes to the phone or email of the account ->
 * the student types the code (it fills in by itself on the phone that gets it) and chooses a new password.
 * An account with no phone or email shows the support contact.
 */
@Component({
    selector: 'page-addon-evidyasignup-forgot',
    templateUrl: 'forgot.html',
    styleUrl: '../../evidyasignup.scss',
    imports: [CoreSharedModule],
})
export default class AddonEvidyaSignupForgotPage implements OnInit, OnDestroy {

    siteUrl = '';
    settings?: AddonEvidyaSignupSettings;
    loaded = false;
    step: 'ask' | 'code' | 'support' = 'ask';
    form: FormGroup;
    errors: Record<string, string> = {}; // Field (or "general") => message.
    request?: AddonEvidyaSignupResetRequest;
    support?: AddonEvidyaSignupSupport;

    protected codeObserver?: CoreEventObserver;
    protected fb = inject(FormBuilder);

    constructor() {
        this.form = this.fb.group({
            login: [''],
            code: [''],
            password: [''],
            password2: [''],
        });
    }

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        this.siteUrl = CoreNavigator.getRequiredRouteParam<string>('siteUrl');
        this.form.controls.login.setValue(CoreNavigator.getRouteParam<string>('login') || '');
        this.settings = await AddonEvidyaSignup.getSettings(this.siteUrl);
        this.support = this.settings?.support;
        this.loaded = true;

        // The code arrives by push: on the phone that gets it, it fills in by itself.
        this.codeObserver = CoreEvents.on<AddonEvidyaSignupCodeEventData>(ADDON_EVIDYASIGNUP_CODE_EVENT, (data) => {
            if (this.request && data.challengeid === this.request.challengeid) {
                this.form.controls.code.setValue(data.code);
                delete this.errors.code;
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
     * Ask for the code.
     *
     * @param event Submit event.
     * @param channel '' (phone first) or 'email'.
     */
    async sendCode(event?: Event, channel = ''): Promise<void> {
        event?.preventDefault();
        event?.stopPropagation();
        CoreKeyboard.close();
        this.errors = {};

        const login = (this.form.value.login || '').trim();
        if (!login) {
            this.errors.login = Translate.instant('addon.evidyasignup.forgotenter');

            return;
        }

        const modal = await CoreLoadings.show();
        try {
            const request = await AddonEvidyaSignup.requestReset(this.siteUrl, login, channel);
            this.support = request.support;
            if (request.nocontact) {
                this.step = 'support';

                return;
            }
            if (!request.success) {
                this.showErrors(request.errors);

                return;
            }
            this.request = request;
            this.step = 'code';
            this.form.controls.code.setValue(AddonEvidyaSignup.peekCode(request.challengeid) ?? '');
        } catch (error) {
            CoreAlerts.showError(error);
        } finally {
            modal.dismiss();
        }
    }

    /**
     * Change the password with the code, then log in.
     *
     * @param event Submit event.
     */
    async changePassword(event?: Event): Promise<void> {
        event?.preventDefault();
        event?.stopPropagation();
        CoreKeyboard.close();
        this.errors = {};

        const { code, password, password2 } = this.form.value;
        if (password !== password2) {
            this.errors.password2 = Translate.instant('addon.evidyasignup.passwordsdiffer');

            return;
        }

        const modal = await CoreLoadings.show();
        try {
            const result = await AddonEvidyaSignup.confirmReset(
                this.siteUrl,
                this.request?.challengeid ?? '',
                (code || '').trim(),
                password,
            );
            if (!result.success) {
                this.showErrors(result.errors);

                return;
            }

            // New password set: log in and go on.
            const data = await CoreSites.getUserToken(this.siteUrl, result.username, password);
            await CoreSites.newSite(data.siteUrl, data.token, data.privateToken);
            await CoreNavigator.navigateToSiteHome();
        } catch (error) {
            CoreAlerts.showError(error);
        } finally {
            modal.dismiss();
        }
    }

    /**
     * Back to the first step (another user ID, for example).
     */
    startAgain(): void {
        this.step = 'ask';
        this.request = undefined;
        this.errors = {};
        this.form.patchValue({ code: '', password: '', password2: '' });
    }

    /**
     * Open WhatsApp, the phone or the mail app to reach support.
     *
     * @param how Which one.
     */
    openSupport(how: 'whatsapp' | 'phone' | 'email'): void {
        if (!this.support) {
            return;
        }
        const urls = {
            whatsapp: `https://wa.me/${this.support.whatsapp}`,
            phone: `tel:+${this.support.phone}`,
            email: `mailto:${this.support.email}`,
        };
        CoreOpener.openInBrowser(urls[how], { showBrowserWarning: false });
    }

    /**
     * Show the problems the site found, under their fields.
     *
     * @param errors Problems.
     */
    protected showErrors(errors: AddonEvidyaSignupFieldError[]): void {
        errors.forEach((error) => {
            this.errors[error.field] = error.message;
        });
    }

}

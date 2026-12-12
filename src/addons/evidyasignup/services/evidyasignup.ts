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

import { Injectable } from '@angular/core';
import { makeSingleton, Translate } from '@singletons';
import { CoreSitesFactory } from '@services/sites-factory';
import { CoreSites } from '@services/sites';
import { CoreNavigator } from '@services/navigator';
import { CorePlatform } from '@services/platform';
import { CoreLoadings } from '@services/overlays/loadings';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreOpener } from '@static/opener';
import { CoreEvents } from '@static/events';
import { CoreError } from '@classes/errors/error';
import {
    ADDON_EVIDYASIGNUP_CODE_EVENT,
    ADDON_EVIDYASIGNUP_FORGOT_PAGE_NAME,
    ADDON_EVIDYASIGNUP_PROFILE_PAGE_NAME,
} from '../constants';

/**
 * A problem with one field (or "general"), from the site's auth_evidyaotp plugin.
 */
export type AddonEvidyaSignupFieldError = {
    field: string;
    message: string;
};

/**
 * Result of auth_evidyaotp_get_settings.
 */
export type AddonEvidyaSignupSettings = {
    enabled: boolean;
    allownopush: boolean;
    passwordrules: string;
    support: AddonEvidyaSignupSupport;
    googleclientid?: string;
    requireterms?: boolean;
    termsurl?: string;
    privacyurl?: string;
    refundurl?: string;
};

/**
 * Who to contact for help (set in the site, Site administration > Plugins > Authentication > eVidya app signup).
 */
export type AddonEvidyaSignupSupport = {
    email: string;
    whatsapp: string; // With country code, digits only.
    phone: string; // With country code, digits only.
    message: string;
};

/**
 * Result of auth_evidyaotp_request_reset.
 */
export type AddonEvidyaSignupResetRequest = {
    success: boolean;
    challengeid: string;
    channel: string; // push: sent to the phone(s) of the account; email: sent to the email.
    hint: string; // Email with hidden letters.
    canemail: boolean; // The account also has an email: offer "send to my email instead".
    nocontact: boolean; // Nothing to reach the student with: show the support contact.
    support: AddonEvidyaSignupSupport;
    errors: AddonEvidyaSignupFieldError[];
};

/**
 * Result of auth_evidyaotp_request_code.
 */
export type AddonEvidyaSignupCodeRequest = {
    challengeid: string;
    method: string; // push: a code was sent to this phone; none: no code needed.
    expires: number;
    errors: AddonEvidyaSignupFieldError[];
};

/**
 * Fields of a new account.
 */
export type AddonEvidyaSignupAccount = {
    firstname: string;
    lastname: string;
    mobile: string;
    username: string;
    password: string;
    under18: boolean;
    parentmobile: string;
    email: string;
    acceptterms: boolean;
};

/**
 * Data of the code event.
 */
export type AddonEvidyaSignupCodeEventData = {
    challengeid: string;
    code: string;
};

/**
 * Signup in the app with a code sent by push (site plugin auth_evidyaotp), login with the mobile number, and the
 * "add your mobile number" step for students who signed in with Google.
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaSignupService {

    protected codes: Record<string, string> = {}; // Codes received by push, by challenge id.

    /**
     * Signup settings of a site, undefined if the site doesn't have the plugin.
     *
     * @param siteUrl Site URL.
     * @returns Settings.
     */
    async getSettings(siteUrl: string): Promise<AddonEvidyaSignupSettings | undefined> {
        try {
            return await this.call<AddonEvidyaSignupSettings>(siteUrl, 'auth_evidyaotp_get_settings', {});
        } catch {
            return;
        }
    }

    /**
     * Ask the site for a code (sent to this phone by push when pushToken is given).
     *
     * @param siteUrl Site URL.
     * @param pushToken Push token of this phone ('' if none).
     * @returns Request result.
     */
    requestCode(siteUrl: string, pushToken: string): Promise<AddonEvidyaSignupCodeRequest> {
        return this.call(siteUrl, 'auth_evidyaotp_request_code', { pushtoken: pushToken });
    }

    /**
     * Forgotten password: ask for a code (sent to the phone or email of the account).
     *
     * @param siteUrl Site URL.
     * @param login User ID, mobile number or email as typed.
     * @param channel '' (phone first) or 'email'.
     * @returns Request result.
     */
    requestReset(siteUrl: string, login: string, channel = ''): Promise<AddonEvidyaSignupResetRequest> {
        return this.call(siteUrl, 'auth_evidyaotp_request_reset', { login, channel });
    }

    /**
     * Forgotten password: check the code and set the new password.
     *
     * @param siteUrl Site URL.
     * @param challengeId From requestReset.
     * @param code Code.
     * @param password New password.
     * @returns Result.
     */
    confirmReset(
        siteUrl: string,
        challengeId: string,
        code: string,
        password: string,
    ): Promise<{ success: boolean; username: string; errors: AddonEvidyaSignupFieldError[] }> {
        return this.call(siteUrl, 'auth_evidyaotp_confirm_reset', { challengeid: challengeId, code, password });
    }

    /**
     * Open the forgotten password page of eVidya, if the site has it.
     *
     * @param siteUrl Site URL.
     * @param login What the student already typed.
     * @returns Whether it was opened (false: use Moodle's own page).
     */
    async openForgotPassword(siteUrl: string, login: string): Promise<boolean> {
        const settings = await this.getSettings(siteUrl);
        if (!settings?.enabled || !settings.support) {
            return false; // No plugin, or an old plugin version without password reset.
        }
        await CoreNavigator.navigate(`/${ADDON_EVIDYASIGNUP_FORGOT_PAGE_NAME}`, { params: { siteUrl, login } });

        return true;
    }

    /**
     * The code of a challenge, if it already arrived by push.
     *
     * @param challengeId Challenge id.
     * @returns Code.
     */
    peekCode(challengeId: string): string | undefined {
        return this.codes[challengeId];
    }

    /**
     * Check a user ID and get a free suggestion from the name.
     *
     * @param siteUrl Site URL.
     * @param username User ID ('' for only a suggestion).
     * @param firstname First name.
     * @param lastname Last name.
     * @returns Result.
     */
    checkUsername(
        siteUrl: string,
        username: string,
        firstname: string,
        lastname: string,
    ): Promise<{ available: boolean; message: string; suggestion: string }> {
        return this.call(siteUrl, 'auth_evidyaotp_check_username', { username, firstname, lastname });
    }

    /**
     * Create the account.
     *
     * @param siteUrl Site URL.
     * @param challengeId From requestCode.
     * @param code Code from the push ('' when no code is needed).
     * @param account Fields.
     * @returns Result.
     */
    createAccount(
        siteUrl: string,
        challengeId: string,
        code: string,
        account: AddonEvidyaSignupAccount,
    ): Promise<{ success: boolean; username: string; errors: AddonEvidyaSignupFieldError[] }> {
        return this.call(siteUrl, 'auth_evidyaotp_create_account', { challengeid: challengeId, code, ...account });
    }

    /**
     * The user ID to log in with: a mobile number is replaced by the user ID of its account.
     *
     * @param siteUrl Site URL.
     * @param login What the user typed.
     * @returns User ID.
     */
    async resolveLogin(siteUrl: string, login: string): Promise<string> {
        if (!this.looksLikeMobile(login)) {
            return login;
        }
        let result: { status: string; username: string };
        try {
            result = await this.call(siteUrl, 'auth_evidyaotp_find_login', { login });
        } catch {
            return login; // Site without the plugin: log in as typed.
        }
        switch (result.status) {
            case 'one':
            case 'notmobile':
                return result.username;
            case 'many':
                throw new CoreError(Translate.instant('addon.evidyasignup.mobilemany'));
            case 'none':
                throw new CoreError(Translate.instant('addon.evidyasignup.mobilenone'));
            default:
                throw new CoreError(Translate.instant('addon.evidyasignup.toomany'));
        }
    }

    /**
     * Whether a text looks like an Indian mobile number (same rule as the site).
     *
     * @param text Text.
     * @returns Whether it does.
     */
    looksLikeMobile(text: string): boolean {
        const digits = text.trim().replace(/[\s\-().]/g, '').replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');

        return /^[6-9]\d{9}$/.test(digits);
    }

    /**
     * A push with a signup code arrived (called by the push notifications service).
     *
     * @param challengeId Challenge id.
     * @param code Code.
     */
    codeReceived(challengeId: string, code: string): void {
        if (!challengeId || !code) {
            return;
        }
        this.codes[challengeId] = code;
        CoreEvents.trigger<AddonEvidyaSignupCodeEventData>(ADDON_EVIDYASIGNUP_CODE_EVENT, { challengeid: challengeId, code });
    }

    /**
     * Wait for the code of a challenge to arrive by push.
     *
     * @param challengeId Challenge id.
     * @param timeout Milliseconds to wait.
     * @returns The code, undefined if it didn't arrive in time.
     */
    waitForCode(challengeId: string, timeout: number): Promise<string | undefined> {
        if (this.codes[challengeId]) {
            return Promise.resolve(this.codes[challengeId]);
        }

        return new Promise((resolve) => {
            const observer = CoreEvents.on<AddonEvidyaSignupCodeEventData>(ADDON_EVIDYASIGNUP_CODE_EVENT, (data) => {
                if (data.challengeid === challengeId) {
                    clearTimeout(timer);
                    observer.off();
                    resolve(data.code);
                }
            });
            const timer = setTimeout(() => {
                observer.off();
                resolve(undefined);
            }, timeout);
        });
    }

    /**
     * Logged in: whether the student must add a mobile number (Google accounts).
     *
     * @returns Whether.
     */
    async mustCompleteProfile(): Promise<boolean> {
        const site = CoreSites.getCurrentSite();
        if (!site?.wsAvailable('auth_evidyaotp_get_profile_status')) {
            return false;
        }
        try {
            const result = await site.read<{ mustcomplete: boolean }>(
                'auth_evidyaotp_get_profile_status',
                {},
                { getFromCache: false, saveToCache: false, emergencyCache: false },
            );

            return result.mustcomplete;
        } catch {
            return false;
        }
    }

    /**
     * Save the mobile number of the current user.
     *
     * @param mobile Mobile number.
     * @param under18 Under 18.
     * @param parentMobile Parent's mobile.
     * @returns Result.
     */
    completeProfile(
        mobile: string,
        under18: boolean,
        parentMobile: string,
    ): Promise<{ success: boolean; errors: AddonEvidyaSignupFieldError[] }> {
        return CoreSites.getRequiredCurrentSite().write('auth_evidyaotp_complete_profile', {
            mobile,
            under18,
            parentmobile: parentMobile,
        });
    }

    /**
     * Open "add your mobile number" if needed.
     *
     * @returns Whether it was opened.
     */
    async checkProfile(): Promise<boolean> {
        const path = `/${ADDON_EVIDYASIGNUP_PROFILE_PAGE_NAME}`;
        if (CoreNavigator.isCurrent(path)) {
            return true;
        }
        if (!await this.mustCompleteProfile()) {
            return false;
        }
        await CoreNavigator.navigate(path, { reset: true });

        return true;
    }

    /**
     * Sign in with Google on the phone itself (no browser): the phone gives a Google ID token, the site turns it into a login.
     *
     * @param siteUrl Site URL.
     * @param oauthId Id of the site's Google login service (recorded with the site).
     * @returns done: logged in; cancelled: stop; unavailable: use the browser way instead.
     */
    async googleSignIn(siteUrl: string, oauthId?: number): Promise<'done' | 'cancelled' | 'unavailable'> {
        const plugin = (window as unknown as { cordova?: { plugins?: { EvidyaGoogle?: AddonEvidyaSignupGooglePlugin } } })
            .cordova?.plugins?.EvidyaGoogle;
        if (!plugin || !CorePlatform.isAndroid()) {
            return 'unavailable';
        }
        const settings = await this.getSettings(siteUrl);
        if (!settings?.enabled || !settings.googleclientid) {
            return 'unavailable';
        }

        let idToken: string;
        try {
            idToken = await new Promise<string>((resolve, reject) => plugin.signIn(settings.googleclientid || '', resolve, reject));
        } catch (error) {
            return (error as { code?: string })?.code === 'cancelled' ? 'cancelled' : 'unavailable';
        }

        const modal = await CoreLoadings.show();
        try {
            const result = await this.call<AddonEvidyaSignupGoogleLogin>(siteUrl, 'auth_evidyaotp_google_login', { idtoken: idToken });
            if (!result.success) {
                modal.dismiss();
                await CoreAlerts.showError(result.message);

                return 'cancelled';
            }

            await CoreSites.newSite(siteUrl, result.token, result.privatetoken || undefined, true, oauthId);
            await CoreNavigator.navigateToSiteHome();

            return 'done';
        } catch (error) {
            CoreAlerts.showError(error, { default: Translate.instant('addon.evidyasignup.googlefailed') });

            return 'cancelled';
        } finally {
            modal.dismiss();
        }
    }

    /**
     * Open the Terms and Conditions or the Privacy Policy page.
     *
     * @param url Address of the page.
     */
    openPolicy(url?: string): void {
        if (url) {
            CoreOpener.openInBrowser(url, { showBrowserWarning: false });
        }
    }

    /**
     * Open WhatsApp, the phone or the mail app to reach support.
     *
     * @param how Which one.
     * @param support The support contact.
     */
    contactSupport(how: 'whatsapp' | 'phone' | 'email', support: AddonEvidyaSignupSupport): void {
        const urls = {
            whatsapp: `https://wa.me/${support.whatsapp}`,
            phone: `tel:+${support.phone}`,
            email: `mailto:${support.email}`,
        };
        CoreOpener.openInBrowser(urls[how], { showBrowserWarning: false });
    }

    /**
     * The help modal of the login pages: how to reach support (instead of Moodle's generic text).
     *
     * @param siteUrl Site URL.
     * @returns Whether it was shown (false: no support contact on the site, use Moodle's help).
     */
    async showSupportHelp(siteUrl: string): Promise<boolean> {
        const support = (await this.getSettings(siteUrl))?.support;
        if (!support || !(support.whatsapp || support.phone || support.email)) {
            return false;
        }

        const buttons: { text: string; handler?: () => void; role?: string }[] = [];
        if (support.whatsapp) {
            buttons.push({ text: Translate.instant('addon.evidyasignup.whatsappshort'), handler: () => this.contactSupport('whatsapp', support) });
        }
        if (support.phone) {
            buttons.push({ text: Translate.instant('addon.evidyasignup.callshort'), handler: () => this.contactSupport('phone', support) });
        }
        if (support.email) {
            buttons.push({ text: Translate.instant('addon.evidyasignup.emailshort'), handler: () => this.contactSupport('email', support) });
        }
        buttons.push({ text: Translate.instant('addon.evidyasignup.close'), role: 'cancel' });

        await CoreAlerts.show({
            header: Translate.instant('core.help'),
            message: `${Translate.instant('addon.evidyasignup.helpmessage')}\n${support.message}`,
            buttons,
        });

        return true;
    }

    /**
     * Call a before-login service of the site.
     *
     * @param siteUrl Site URL.
     * @param method Service name.
     * @param params Parameters.
     * @returns Result.
     */
    protected call<T>(siteUrl: string, method: string, params: Record<string, unknown>): Promise<T> {
        return CoreSitesFactory.makeUnauthenticatedSite(siteUrl).callAjax<T>(method, params);
    }

}

export const AddonEvidyaSignup = makeSingleton(AddonEvidyaSignupService);

/**
 * The phone's Google sign-in plugin (cordova-plugin-evidyagoogle).
 */
type AddonEvidyaSignupGooglePlugin = {
    signIn(clientId: string, success: (idToken: string) => void, error: (error: { code?: string; message?: string }) => void): void;
};

/**
 * Result of auth_evidyaotp_google_login.
 */
type AddonEvidyaSignupGoogleLogin = {
    success: boolean;
    token: string;
    privatetoken: string;
    created: boolean;
    message: string;
};

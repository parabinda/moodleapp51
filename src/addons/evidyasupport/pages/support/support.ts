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

import { Component, OnInit } from '@angular/core';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreSites } from '@services/sites';
import {
    AddonEvidyaSignup,
    AddonEvidyaSignupSettings,
    AddonEvidyaSignupSupport,
} from '@addons/evidyasignup/services/evidyasignup';

/**
 * Support contact and the Terms, Privacy and Refund pages.
 */
@Component({
    selector: 'page-addon-evidyasupport',
    templateUrl: 'support.html',
    imports: [CoreSharedModule],
})
export default class AddonEvidyaSupportPage implements OnInit {

    support?: AddonEvidyaSignupSupport;
    settings?: AddonEvidyaSignupSettings;
    loaded = false;

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        const siteUrl = CoreSites.getCurrentSite()?.getURL();
        if (siteUrl) {
            this.settings = await AddonEvidyaSignup.getSettings(siteUrl);
            this.support = this.settings?.support;
        }
        this.loaded = true;
    }

    /**
     * Open WhatsApp, the phone or the mail app.
     *
     * @param how Which one.
     */
    contact(how: 'whatsapp' | 'phone' | 'email'): void {
        if (this.support) {
            AddonEvidyaSignup.contactSupport(how, this.support);
        }
    }

    /**
     * Open one of the policy pages.
     *
     * @param url Address of the page.
     */
    openPolicy(url?: string): void {
        AddonEvidyaSignup.openPolicy(url);
    }

}

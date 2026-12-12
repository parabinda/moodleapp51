// (C) Copyright 2015 Moodle Pty Ltd.
//
// Licensed under the Apache License, Version 2.0 (the 'License');
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an 'AS IS' BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { Component, Input } from '@angular/core';
import { CoreSharedModule } from '@/core/shared.module';
import { AddonEvidyaSignup, AddonEvidyaSignupSupport } from '../../services/evidyasignup';

/**
 * 'Trouble logging in?' block with the support contact, shown at the bottom of the login pages.
 */
@Component({
    selector: 'addon-evidyasignup-support',
    templateUrl: 'support.html',
    styleUrl: 'support.scss',
    imports: [CoreSharedModule],
})
export class AddonEvidyaSignupSupportComponent {

    @Input() support?: AddonEvidyaSignupSupport;
    @Input() termsUrl?: string;
    @Input() privacyUrl?: string;

    /**
     * Open the Terms or the Privacy Policy page.
     *
     * @param url Address.
     * @param event Click event.
     */
    openPolicy(url: string | undefined, event: Event): void {
        event.preventDefault();
        AddonEvidyaSignup.openPolicy(url);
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

}

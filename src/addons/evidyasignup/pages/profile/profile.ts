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
import { Component, inject } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreNavigator } from '@services/navigator';
import { CoreSites } from '@services/sites';
import { CoreLoadings } from '@services/overlays/loadings';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreKeyboard } from '@static/keyboard';
import { AddonEvidyaSignup } from '../../services/evidyasignup';

/**
 * "Add your mobile number": one step for students who signed in with Google.
 */
@Component({
    selector: 'page-addon-evidyasignup-profile',
    templateUrl: 'profile.html',
    styleUrl: '../../evidyasignup.scss',
    imports: [CoreSharedModule],
})
export default class AddonEvidyaSignupProfilePage {

    form: FormGroup;
    errors: Record<string, string> = {};

    protected fb = inject(FormBuilder);

    constructor() {
        this.form = this.fb.group({
            mobile: [''],
            under18: [false],
            parentmobile: [''],
        });
    }

    /**
     * Save, then go on (the class picker opens for a student without a class).
     *
     * @param event Submit event.
     */
    async submit(event?: Event): Promise<void> {
        event?.preventDefault();
        event?.stopPropagation();
        CoreKeyboard.close();
        this.errors = {};

        const values = this.form.value;
        const modal = await CoreLoadings.show();
        try {
            const result = await AddonEvidyaSignup.completeProfile(
                (values.mobile || '').trim(),
                !!values.under18,
                values.under18 ? (values.parentmobile || '').trim() : '',
            );
            if (!result.success) {
                result.errors.forEach((error) => {
                    this.errors[error.field] = error.message;
                });

                return;
            }
            await CoreNavigator.navigateToSiteHome();
        } catch (error) {
            CoreAlerts.showError(error);
        } finally {
            modal.dismiss();
        }
    }

    /**
     * Log out (the only way around this step).
     */
    async logout(): Promise<void> {
        await CoreSites.logout();
    }

}

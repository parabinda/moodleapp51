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
import { CoreNavigator } from '@services/navigator';
import { CoreSites } from '@services/sites';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreLoadings } from '@services/overlays/loadings';
import { CoreToasts } from '@services/overlays/toasts';
import { Translate } from '@singletons';
import { AddonEvidyaDistrict } from '../../services/evidyadistrict';
import { ADDON_EVIDYADISTRICT_OPTIONS } from '../../constants';

/**
 * "Which district do you study in?": one question, no way around it but logging out.
 */
@Component({
    selector: 'page-addon-evidyadistrict-select',
    templateUrl: 'select.html',
    styleUrl: 'select.scss',
    imports: [
        CoreSharedModule,
    ],
})
export default class AddonEvidyaDistrictSelectPage implements OnInit {

    loaded = false;
    options: string[] = ADDON_EVIDYADISTRICT_OPTIONS;
    selected = '';

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        const info = await AddonEvidyaDistrict.getInfo();
        if (info?.options?.length) {
            this.options = info.options; // The site's list is the one that counts.
        }
        this.loaded = true;
    }

    /**
     * Save the district and go on.
     */
    async save(): Promise<void> {
        if (!this.selected) {
            CoreAlerts.showError(Translate.instant('addon.evidyadistrict.pickone'));

            return;
        }

        const modal = await CoreLoadings.show();
        try {
            const result = await AddonEvidyaDistrict.setDistrict(this.selected);
            if (!result.success) {
                CoreAlerts.showError(result.message);

                return;
            }
            CoreToasts.show({ message: result.message });
            await CoreNavigator.navigateToSiteHome();
        } catch (error) {
            CoreAlerts.showError(error);
        } finally {
            modal.dismiss();
        }
    }

    /**
     * Log out (the only way out of the question).
     */
    async logout(): Promise<void> {
        await CoreSites.logout();
    }

}

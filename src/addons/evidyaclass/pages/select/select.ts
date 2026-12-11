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
import { AddonEvidyaClass, AddonEvidyaClassInfo, AddonEvidyaClassItem } from '../../services/evidyaclass';

/**
 * "Select your class": tap a class and it becomes the student's class (enrolled in its courses).
 */
@Component({
    selector: 'page-addon-evidyaclass-select',
    templateUrl: 'select.html',
    styleUrl: 'select.scss',
    imports: [
        CoreSharedModule,
    ],
})
export default class AddonEvidyaClassSelectPage implements OnInit {

    loaded = false;
    info?: AddonEvidyaClassInfo;
    selected = 0;
    changing = false; // Opened from the user menu (has a back button) rather than forced after login.
    current?: AddonEvidyaClassItem;

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        this.changing = !!CoreNavigator.getRouteBooleanParam('change');
        await this.load();
    }

    /**
     * Load the classes.
     */
    async load(): Promise<void> {
        this.info = await AddonEvidyaClass.getInfo();
        this.current = this.info?.classes.find((c) => c.id === this.info?.currentclassid);
        this.selected = this.info?.currentclassid || this.info?.suggestedclassid || 0;
        this.loaded = true;
    }

    /**
     * Pull to refresh.
     *
     * @param refresher Refresher.
     */
    async refresh(refresher?: HTMLIonRefresherElement): Promise<void> {
        await this.load();
        refresher?.complete();
    }

    /**
     * A class was tapped: make it the user's class.
     *
     * @param item Class.
     */
    async pick(item: AddonEvidyaClassItem): Promise<void> {
        if (!item.canselect) {
            return;
        }
        if (this.current && this.current.id === item.id) {
            // Already the user's class: just go to it.
            await CoreNavigator.navigateToSiteHome();

            return;
        }

        if (this.current) {
            try {
                await CoreAlerts.confirm(Translate.instant('addon.evidyaclass.confirmswitch', {
                    from: this.current.name,
                    to: item.name,
                }));
            } catch {
                // Cancelled: put the radio back on the current class.
                const currentId = this.current.id;
                this.selected = item.id;
                setTimeout(() => this.selected = currentId);

                return;
            }
        }

        this.selected = item.id;
        const modal = await CoreLoadings.show();
        try {
            const result = await AddonEvidyaClass.setClass(item.id);
            if (!result.success) {
                CoreAlerts.showError(result.message);
                await this.load();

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
     * Log out (the only way out of the picker when a class is required).
     */
    async logout(): Promise<void> {
        await CoreSites.logout();
    }

}

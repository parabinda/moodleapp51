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
import { CoreSites } from '@services/sites';
import { CoreNavigator } from '@services/navigator';
import { makeSingleton } from '@singletons';
import { ADDON_EVIDYADISTRICT_PAGE_NAME } from '../constants';

/**
 * Result of local_evidyadistrict_get_district.
 */
export type AddonEvidyaDistrictInfo = {
    required: boolean; // The student has not answered yet.
    current: string;
    options: string[];
};

/**
 * Result of local_evidyadistrict_set_district.
 */
export type AddonEvidyaDistrictSetResult = {
    success: boolean;
    message: string;
};

/**
 * The student's district (site plugin local_evidyadistrict): asked at registration, and once for students who have not answered.
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaDistrictService {

    /** Answer given on the registration page, saved as soon as the new student is logged in. */
    protected pending = '';

    /**
     * Whether the current site has the district web services.
     *
     * @returns Whether available.
     */
    isAvailable(): boolean {
        return !!CoreSites.getCurrentSite()?.wsAvailable('local_evidyadistrict_get_district');
    }

    /**
     * Remember the district chosen while registering (the account does not exist yet, so it is saved after login).
     *
     * @param district District.
     */
    setPending(district: string): void {
        this.pending = district;
    }

    /**
     * Get the options and the student's current district. Never cached.
     *
     * @returns Info, undefined if the site does not have the plugin or can't be reached.
     */
    async getInfo(): Promise<AddonEvidyaDistrictInfo | undefined> {
        const site = CoreSites.getCurrentSite();
        if (!site || !this.isAvailable()) {
            return;
        }

        try {
            return await site.read<AddonEvidyaDistrictInfo>(
                'local_evidyadistrict_get_district',
                {},
                { getFromCache: false, saveToCache: false, emergencyCache: false },
            );
        } catch {
            return;
        }
    }

    /**
     * Save the district.
     *
     * @param district One of the options.
     * @returns Result.
     */
    async setDistrict(district: string): Promise<AddonEvidyaDistrictSetResult> {
        const site = CoreSites.getRequiredCurrentSite();

        return site.write<AddonEvidyaDistrictSetResult>('local_evidyadistrict_set_district', { district });
    }

    /**
     * Save the answer given at registration, if any. Returns whether it was saved.
     */
    protected async applyPending(): Promise<boolean> {
        const district = this.pending;
        if (!district || !this.isAvailable()) {
            return false;
        }
        this.pending = '';
        try {
            return (await this.setDistrict(district)).success;
        } catch {
            return false; // Not saved: the question is asked after login instead.
        }
    }

    /**
     * If the student has not given a district, open the question (no way around it but logging out).
     *
     * @returns Whether the question was opened.
     */
    async checkMustSelect(): Promise<boolean> {
        const path = `/${ADDON_EVIDYADISTRICT_PAGE_NAME}`;
        if (CoreNavigator.isCurrent(path)) {
            return true;
        }
        if (await this.applyPending()) {
            return false;
        }

        const info = await this.getInfo();
        if (!info?.required || CoreNavigator.isCurrent(path)) {
            return false;
        }

        await CoreNavigator.navigate(path, { reset: true });

        return true;
    }

}

export const AddonEvidyaDistrict = makeSingleton(AddonEvidyaDistrictService);

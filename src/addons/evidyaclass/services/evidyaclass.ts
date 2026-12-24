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
import { CoreEvents } from '@static/events';
import { makeSingleton } from '@singletons';
import { CoreCourses } from '@features/courses/services/courses';
import { CORE_COURSES_MY_COURSES_REFRESHED_EVENT } from '@features/courses/constants';
import { ADDON_EVIDYACLASS_PAGE_NAME } from '../constants';

/**
 * A class (course category) the student can pick, from the site's local_evidyapay plugin.
 */
export type AddonEvidyaClassItem = {
    id: number;
    name: string;
    categoryid: number;
    price: number;
    listprice: number; // Crossed-out list price, 0 if none.
    paid: boolean;
    canselect: boolean;
};

/**
 * Result of local_evidyapay_get_class.
 */
export type AddonEvidyaClassInfo = {
    enabled: boolean;
    mustselect: boolean; // Student without a class: show the picker before anything else.
    currentclassid: number;
    suggestedclassid: number;
    locked: boolean; // Current class is paid: only other paid classes can be picked.
    classes: AddonEvidyaClassItem[];
};

/**
 * Result of local_evidyapay_set_class.
 */
export type AddonEvidyaClassSetResult = {
    success: boolean;
    message: string;
    categoryid: number;
    enrolled: number;
};

/**
 * One class per student: the site shows one course category per student; the student picks it here.
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaClassService {

    /**
     * Whether the current site has the class picker web services.
     *
     * @returns Whether available.
     */
    isAvailable(): boolean {
        return !!CoreSites.getCurrentSite()?.wsAvailable('local_evidyapay_get_class');
    }

    /**
     * Get the classes and the user's current class. Never cached: it changes when the user picks.
     *
     * @returns Info, undefined if the site has no class picker or can't be reached.
     */
    async getInfo(): Promise<AddonEvidyaClassInfo | undefined> {
        const site = CoreSites.getCurrentSite();
        if (!site || !this.isAvailable()) {
            return;
        }

        try {
            const info = await site.read<AddonEvidyaClassInfo>(
                'local_evidyapay_get_class',
                {},
                { getFromCache: false, saveToCache: false, emergencyCache: false },
            );

            return info.enabled ? info : undefined;
        } catch {
            return;
        }
    }

    /**
     * Make a class the user's class (the site enrols the user in its courses).
     *
     * @param classId Class id.
     * @returns Result.
     */
    async setClass(classId: number): Promise<AddonEvidyaClassSetResult> {
        const site = CoreSites.getRequiredCurrentSite();
        const result = await site.write<AddonEvidyaClassSetResult>('local_evidyapay_set_class', { classid: classId });

        if (result.success) {
            await this.refreshCourses();
            // Switch the Firebase topic to the new class (not awaited: never delays the student).
            import('./evidyatopics').then(({ AddonEvidyaTopics }) => AddonEvidyaTopics.sync()).catch(() => { /* ignore */ });
        }

        return result;
    }

    /**
     * Forget cached course lists and categories so the new class shows straight away.
     */
    async refreshCourses(): Promise<void> {
        await Promise.all([
            CoreCourses.invalidateUserCourses().catch(() => { /* ignore */ }),
            CoreCourses.invalidateCategories(0, true).catch(() => { /* ignore */ }),
        ]);
        try {
            const { AddonModQuizPaywall } = await import('@addons/mod/quiz/services/paywall');
            AddonModQuizPaywall.invalidate();
        } catch {
            // Paywall not present: nothing to forget.
        }
        CoreEvents.trigger(CORE_COURSES_MY_COURSES_REFRESHED_EVENT);
    }

    /**
     * If the user is a student without a class, open the picker (no way around it but logging out).
     *
     * @returns Whether the picker is (now) open.
     */
    async checkMustSelect(): Promise<boolean> {
        const path = `/${ADDON_EVIDYACLASS_PAGE_NAME}`;
        if (CoreNavigator.isCurrent(path)) {
            return true;
        }

        const info = await this.getInfo();
        if (!info?.mustselect || CoreNavigator.isCurrent(path)) {
            return false;
        }

        await CoreNavigator.navigate(path, { reset: true });

        return true;
    }

    /**
     * Open the picker to change the class (from the user menu).
     */
    async openChange(): Promise<void> {
        await CoreNavigator.navigate(`/${ADDON_EVIDYACLASS_PAGE_NAME}`, { params: { change: true } });
    }

}

export const AddonEvidyaClass = makeSingleton(AddonEvidyaClassService);

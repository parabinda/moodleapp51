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
import { CoreModals } from '@services/overlays/modals';
import { makeSingleton } from '@singletons';

/**
 * Locked (paid) quizzes of a course, from the site's local_evidyapay plugin.
 */
export type AddonModQuizLocks = {
    active: boolean; // Whether the paywall is on for the course.
    paid: boolean; // Whether the user has paid for the class.
    classname: string; // Class name, e.g. Class 10 CBSE.
    price: number; // Price in INR.
    listprice?: number; // Crossed-out list price in INR (0 or missing: none).
    payurl: string; // Payment page.
    lockedcmids: number[]; // Locked quizzes (course module ids).
    subjects: { id: number; name: string }[]; // Subjects the payment opens.
};

/**
 * Service to lock paid quizzes: a bottom sheet with what the payment includes, then the payment page.
 * Sites without the plugin (or offline) simply have nothing locked; the site refuses paid quizzes anyway.
 */
@Injectable({ providedIn: 'root' })
export class AddonModQuizPaywallService {

    protected static readonly CACHE_MS = 60000;

    protected cache: Record<string, { time: number; promise: Promise<AddonModQuizLocks | undefined> }> = {};

    /**
     * Get the locks of a course (cached for a minute).
     *
     * @param courseId Course ID.
     * @param maxAge Max age in ms of the cached answer.
     * @returns Locks, undefined if the site has no paywall or it can't be reached.
     */
    getLocks(courseId: number, maxAge = AddonModQuizPaywallService.CACHE_MS): Promise<AddonModQuizLocks | undefined> {
        const site = CoreSites.getCurrentSite();
        if (!site) {
            return Promise.resolve(undefined);
        }

        const key = `${site.getId()}:${courseId}`;
        const entry = this.cache[key];
        if (entry && Date.now() - entry.time < maxAge) {
            return entry.promise;
        }

        const promise = site.read<AddonModQuizLocks>(
            'local_evidyapay_get_locks',
            { courseid: courseId },
            { getFromCache: false, saveToCache: false, emergencyCache: false },
        ).then(locks => (locks.active ? locks : undefined)).catch(() => undefined);
        this.cache[key] = { time: Date.now(), promise };

        return promise;
    }

    /**
     * Forget the cached locks, e.g. after a payment.
     */
    invalidate(): void {
        this.cache = {};
    }

    /**
     * Whether a quiz is locked for the user right now.
     *
     * @param courseId Course ID.
     * @param cmId Course module ID.
     * @returns The locks if the quiz is locked, undefined otherwise.
     */
    async getLocksIfLocked(courseId: number, cmId: number): Promise<AddonModQuizLocks | undefined> {
        // A tap must see a payment made a moment ago, so don't trust an old answer.
        const locks = await this.getLocks(courseId, 5000);

        return locks && !locks.paid && locks.lockedcmids.includes(cmId) ? locks : undefined;
    }

    /**
     * Show the bottom sheet and, if the user chooses to unlock, open the payment page.
     *
     * @param locks Locks of the course.
     */
    async showSheet(locks: AddonModQuizLocks): Promise<void> {
        const { AddonModQuizPaywallSheetComponent } = await import('../components/paywall-sheet/paywall-sheet');

        const result = await CoreModals.openModal<string>({
            component: AddonModQuizPaywallSheetComponent,
            initialBreakpoint: 0.85,
            breakpoints: [0, 0.85, 1],
            handle: true,
            cssClass: 'addon-mod-quiz-paywall-modal',
            componentProps: { locks },
        });

        if (result === 'unlock') {
            await this.openPayment(locks);
        }
    }

    /**
     * Open the payment page, logged in, and forget the cached locks when the user comes back.
     *
     * @param locks Locks of the course.
     */
    async openPayment(locks: AddonModQuizLocks): Promise<void> {
        const browser = await CoreSites.getRequiredCurrentSite().openInAppWithAutoLogin(locks.payurl);

        browser.on('exit').subscribe(() => this.invalidate());
    }

}

export const AddonModQuizPaywall = makeSingleton(AddonModQuizPaywallService);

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
import { CoreConfig } from '@services/config';
import { CorePlatform } from '@services/platform';
import { CoreSites } from '@services/sites';
import { CorePushNotifications } from '@features/pushnotifications/services/pushnotifications';
import { CoreLogger } from '@static/logger';
import { makeSingleton } from '@singletons';
import { AddonEvidyaClass } from './evidyaclass';

const STORAGE_KEY = 'AddonEvidyaTopics';

/**
 * Firebase topics for the admin's broadcast messages: "all" for every student and "class_<id>" for the student's class.
 * The phone subscribes after login and when the class changes, and unsubscribes at logout.
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaTopicsService {

    protected logger = CoreLogger.getInstance('AddonEvidyaTopics');
    protected syncing?: Promise<void>;
    protected retryTimer?: ReturnType<typeof setTimeout>;
    // After a logout (and at app start) do not trust the stored list: subscribe again, Firebase ignores a repeat.
    protected fresh = true;

    /**
     * Make the phone's subscriptions match the student's class. Safe to call often.
     */
    sync(): Promise<void> {
        // One run at a time: a second call waits for the first, then runs again (the class may have changed).
        this.syncing = (this.syncing ?? Promise.resolve()).then(() => this.doSync()).catch(() => { /* never break the app */ });

        return this.syncing;
    }

    protected async doSync(): Promise<void> {
        if (!CorePlatform.isMobile() || !CoreSites.isLoggedIn()) {
            return;
        }

        const wanted = ['all'];
        const info = await AddonEvidyaClass.getInfo();
        // The class cannot be read (offline, old site): keep the class topic as it is, make sure "all" is there.
        const stored = await CoreConfig.getJSON<string[]>(STORAGE_KEY, []);
        const keepClass = !info ? stored.filter((topic) => topic.startsWith('class_')) : [];
        if (info?.currentclassid) {
            wanted.push(`class_${info.currentclassid}`);
        }
        wanted.push(...keepClass);

        const subscribed: string[] = [];
        let failed = false;
        for (const topic of wanted) {
            if (!this.fresh && stored.includes(topic)) {
                subscribed.push(topic);
                continue;
            }
            try {
                await CorePushNotifications.subscribeToTopic(topic);
                subscribed.push(topic);
            } catch (error) {
                failed = true;
                this.logger.warn('Cannot subscribe to ' + topic, error);
            }
        }
        for (const topic of stored.filter((topic) => !wanted.includes(topic))) {
            try {
                await CorePushNotifications.unsubscribeFromTopic(topic);
            } catch (error) {
                failed = true;
                subscribed.push(topic); // Still subscribed: try again next time.
                this.logger.warn('Cannot unsubscribe from ' + topic, error);
            }
        }
        await CoreConfig.setJSON(STORAGE_KEY, subscribed);
        if (!failed) {
            this.fresh = false;
        }

        if (failed && !this.retryTimer) {
            // The push plugin may not be ready yet right after start: try once more shortly.
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                this.sync();
            }, 15000);
        }
    }

    /**
     * Leave every topic (at logout, so a phone nobody is logged in on gets no student messages).
     */
    unsubscribeAll(): Promise<void> {
        // Same queue as sync(): a login right after a logout cannot overlap with this.
        this.fresh = true;
        this.syncing = (this.syncing ?? Promise.resolve()).then(() => this.doUnsubscribeAll()).catch(() => { /* ignore */ });

        return this.syncing;
    }

    protected async doUnsubscribeAll(): Promise<void> {
        if (!CorePlatform.isMobile()) {
            return;
        }

        const stored = await CoreConfig.getJSON<string[]>(STORAGE_KEY, []);
        const left: string[] = [];
        for (const topic of stored) {
            try {
                await CorePushNotifications.unsubscribeFromTopic(topic);
            } catch {
                left.push(topic);
            }
        }
        await CoreConfig.setJSON(STORAGE_KEY, left);
    }

}

export const AddonEvidyaTopics = makeSingleton(AddonEvidyaTopicsService);

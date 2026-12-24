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

import { NgModule, provideAppInitializer } from '@angular/core';
import { Routes } from '@angular/router';
import { AppRoutingModule } from '@/app/app-routing.module';
import { CoreEvents } from '@static/events';
import { CoreUserDelegate } from '@features/user/services/user-delegate';
import { ADDON_EVIDYACLASS_PAGE_NAME } from './constants';
import { AddonEvidyaClassUserHandler } from './services/handlers/user';

const routes: Routes = [
    {
        path: ADDON_EVIDYACLASS_PAGE_NAME,
        loadComponent: () => import('./pages/select/select'),
    },
];

/**
 * One class per student: "Select your class" after login, "Change class" in the user menu.
 */
@NgModule({
    imports: [
        AppRoutingModule.forChild(routes),
    ],
    providers: [
        provideAppInitializer(() => {
            CoreUserDelegate.registerHandler(AddonEvidyaClassUserHandler.instance);

            // Each time the main menu opens (login, app start), send a student without a class to the picker.
            // A Google student without a mobile number adds it first (auth_evidyaotp), then picks the class.
            const check = async (): Promise<void> => {
                try {
                    const { AddonEvidyaSignup } = await import('@addons/evidyasignup/services/evidyasignup');
                    if (await AddonEvidyaSignup.checkProfile()) {
                        return;
                    }
                    const { AddonEvidyaClass } = await import('./services/evidyaclass');
                    if (await AddonEvidyaClass.checkMustSelect()) {
                        return;
                    }
                    // Class chosen: a student who has not given a district is asked once.
                    const { AddonEvidyaDistrict } = await import('@addons/evidyadistrict/services/evidyadistrict');
                    if (await AddonEvidyaDistrict.checkMustSelect()) {
                        return;
                    }
                    // Join the Firebase topics for this student's class (admin broadcast messages).
                    const { AddonEvidyaTopics } = await import('./services/evidyatopics');
                    await AddonEvidyaTopics.sync();
                } catch {
                    // Never block the app because of this check.
                }
            };
            CoreEvents.on(CoreEvents.MAIN_HOME_LOADED, check);
            // Also right after a login (a new student registering in the app): the home page may load before the site is ready.
            CoreEvents.on(CoreEvents.LOGIN, () => setTimeout(check, 1500));
            // At logout the phone leaves the topics, so a phone nobody is logged in on gets no student messages.
            CoreEvents.on(CoreEvents.LOGOUT, async () => {
                try {
                    const { AddonEvidyaTopics } = await import('./services/evidyatopics');
                    await AddonEvidyaTopics.unsubscribeAll();
                } catch {
                    // Ignore.
                }
            });
        }),
    ],
})
export class AddonEvidyaClassModule {}

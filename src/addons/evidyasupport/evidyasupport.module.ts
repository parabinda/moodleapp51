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
import { CoreMainMenuRoutingModule } from '@features/mainmenu/mainmenu-routing.module';
import { CoreMainMenuTabRoutingModule } from '@features/mainmenu/mainmenu-tab-routing.module';
import { CoreMainMenuDelegate } from '@features/mainmenu/services/mainmenu-delegate';
import { ADDON_EVIDYASUPPORT_PAGE_NAME } from './constants';
import { AddonEvidyaSupportMainMenuHandler } from './services/handlers/mainmenu';

const mainMenuChildrenRoutes: Routes = [
    {
        path: ADDON_EVIDYASUPPORT_PAGE_NAME,
        loadChildren: () => import('./evidyasupport-lazy.module'),
    },
];

/**
 * "Support and policies" in the More menu: contact support (WhatsApp, call, email) and the Terms, Privacy and Refund pages.
 */
@NgModule({
    imports: [
        CoreMainMenuTabRoutingModule.forChild(mainMenuChildrenRoutes),
        CoreMainMenuRoutingModule.forChild({ children: mainMenuChildrenRoutes }),
    ],
    providers: [
        provideAppInitializer(() => {
            CoreMainMenuDelegate.registerHandler(AddonEvidyaSupportMainMenuHandler.instance);
        }),
    ],
})
export class AddonEvidyaSupportModule {}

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
import { CoreMainMenuHandler, CoreMainMenuPageNavHandlerData } from '@features/mainmenu/services/mainmenu-delegate';
import { makeSingleton } from '@singletons';
import { ADDON_EVIDYASUPPORT_PAGE_NAME } from '../../constants';

/**
 * Handler to add "Support and policies" to the main menu (More).
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaSupportMainMenuHandlerService implements CoreMainMenuHandler {

    name = 'AddonEvidyaSupport';
    priority = 450;

    /**
     * Check if the handler is enabled on a site level.
     *
     * @returns Whether enabled.
     */
    async isEnabled(): Promise<boolean> {
        return true;
    }

    /**
     * Returns the data needed to render the handler.
     *
     * @returns Data needed to render the handler.
     */
    getDisplayData(): CoreMainMenuPageNavHandlerData {
        return {
            icon: 'fas-headset',
            title: 'addon.evidyasignup.supporttitle',
            page: ADDON_EVIDYASUPPORT_PAGE_NAME,
            class: 'addon-evidyasupport-handler',
        };
    }

}

export const AddonEvidyaSupportMainMenuHandler = makeSingleton(AddonEvidyaSupportMainMenuHandlerService);

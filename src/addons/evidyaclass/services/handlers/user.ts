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
import {
    CoreUserDelegateContext,
    CoreUserProfileHandlerType,
    CoreUserProfileHandler,
    CoreUserProfileListHandlerData,
} from '@features/user/services/user-delegate';
import { CoreSites } from '@services/sites';
import { makeSingleton } from '@singletons';
import { CoreUserProfile } from '@features/user/services/user';
import { AddonEvidyaClass } from '../evidyaclass';

/**
 * "Change class" in the user menu.
 */
@Injectable({ providedIn: 'root' })
export class AddonEvidyaClassUserHandlerService implements CoreUserProfileHandler {

    readonly type = CoreUserProfileHandlerType.LIST_ACCOUNT_ITEM;
    name = 'AddonEvidyaClass';
    priority = 900;

    /**
     * @inheritdoc
     */
    async isEnabled(): Promise<boolean> {
        return AddonEvidyaClass.isAvailable();
    }

    /**
     * @inheritdoc
     */
    async isEnabledForContext(context: CoreUserDelegateContext): Promise<boolean> {
        return context === CoreUserDelegateContext.USER_MENU;
    }

    /**
     * @inheritdoc
     */
    async isEnabledForUser(user: CoreUserProfile): Promise<boolean> {
        return user.id === CoreSites.getCurrentSiteUserId();
    }

    /**
     * @inheritdoc
     */
    getDisplayData(): CoreUserProfileListHandlerData {
        return {
            icon: 'fas-graduation-cap',
            title: 'addon.evidyaclass.changeclass',
            class: 'addon-evidyaclass-user-handler',
            action: (event): void => {
                event.preventDefault();
                event.stopPropagation();
                AddonEvidyaClass.openChange();
            },
        };
    }

}

export const AddonEvidyaClassUserHandler = makeSingleton(AddonEvidyaClassUserHandlerService);

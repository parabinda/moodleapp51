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

import { Component, Input } from '@angular/core';
import { CoreSharedModule } from '@/core/shared.module';
import { ModalController } from '@singletons';
import type { AddonModQuizLocks } from '../../services/paywall';

/**
 * Bottom sheet shown when the user taps a paid quiz: what the payment includes and a button to pay.
 */
@Component({
    selector: 'addon-mod-quiz-paywall-sheet',
    templateUrl: 'paywall-sheet.html',
    styleUrl: 'paywall-sheet.scss',
    imports: [
        CoreSharedModule,
    ],
})
export class AddonModQuizPaywallSheetComponent {

    @Input() locks!: AddonModQuizLocks;

    /**
     * Go to the payment page.
     */
    unlock(): void {
        ModalController.dismiss('unlock');
    }

    /**
     * Close the sheet.
     */
    close(): void {
        ModalController.dismiss();
    }

}

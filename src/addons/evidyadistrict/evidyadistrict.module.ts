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

import { NgModule } from '@angular/core';
import { Routes } from '@angular/router';
import { AppRoutingModule } from '@/app/app-routing.module';
import { ADDON_EVIDYADISTRICT_PAGE_NAME } from './constants';

const routes: Routes = [
    {
        path: ADDON_EVIDYADISTRICT_PAGE_NAME,
        loadComponent: () => import('./pages/select/select'),
    },
];

/**
 * "Which district do you study in?": asked at registration and once for students who have not answered.
 * The check itself runs from the class module, after the class is chosen.
 */
@NgModule({
    imports: [
        AppRoutingModule.forChild(routes),
    ],
})
export class AddonEvidyaDistrictModule {}

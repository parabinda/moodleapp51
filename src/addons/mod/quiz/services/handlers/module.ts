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

import { Injectable, Type } from '@angular/core';

import { CoreCourseModuleHandler, CoreCourseModuleHandlerData } from '@features/course/services/module-delegate';
import { makeSingleton, Translate } from '@singletons';
import { CoreModuleHandlerBase } from '@features/course/classes/module-base-handler';
import { ADDON_MOD_QUIZ_MODNAME, ADDON_MOD_QUIZ_PAGE_NAME } from '../../constants';
import { ModFeature, ModPurpose } from '@addons/mod/constants';
import { AddonModQuiz } from '../quiz';
import { AddonModQuizPaywall } from '../paywall';
import { CoreCourseModuleData } from '@features/course/services/course-helper';
import { CoreSitesReadingStrategy } from '@services/sites';

/**
 * Handler to support quiz modules.
 */
@Injectable({ providedIn: 'root' })
export class AddonModQuizModuleHandlerService extends CoreModuleHandlerBase implements CoreCourseModuleHandler {

    name = 'AddonModQuiz';
    modName = ADDON_MOD_QUIZ_MODNAME;
    protected pageName = ADDON_MOD_QUIZ_PAGE_NAME;

    supportedFeatures = {
        [ModFeature.GROUPS]: true,
        [ModFeature.GROUPINGS]: true,
        [ModFeature.MOD_INTRO]: true,
        [ModFeature.COMPLETION_TRACKS_VIEWS]: true,
        [ModFeature.COMPLETION_HAS_RULES]: true,
        [ModFeature.GRADE_HAS_GRADE]: true,
        [ModFeature.GRADE_OUTCOMES]: true,
        [ModFeature.BACKUP_MOODLE2]: true,
        [ModFeature.SHOW_DESCRIPTION]: true,
        [ModFeature.CONTROLS_GRADE_VISIBILITY]: true,
        [ModFeature.USES_QUESTIONS]: true,
        [ModFeature.PLAGIARISM]: true,
        [ModFeature.MOD_PURPOSE]: ModPurpose.ASSESSMENT,
    };

    /**
     * @inheritdoc
     */
    async getData(
        module: CoreCourseModuleData,
        courseId: number,
        sectionId?: number,
        forCoursePage?: boolean,
    ): Promise<CoreCourseModuleHandlerData> {
        const data = await super.getData(module, courseId, sectionId, forCoursePage);

        // Paid quizzes the user has not unlocked: mark them, and show the payment sheet instead of opening them.
        const locks = await AddonModQuizPaywall.getLocks(courseId);
        if (!locks || locks.paid || !locks.lockedcmids.includes(module.id)) {
            return data;
        }

        const openQuiz = data.action;
        data.extraBadge = `\uD83D\uDD12 ${Translate.instant('addon.mod_quiz.paywallpaid')}`;
        data.action = async (event, module, courseId, options) => {
            const current = await AddonModQuizPaywall.getLocksIfLocked(courseId, module.id);
            if (current) {
                event?.preventDefault();
                await AddonModQuizPaywall.showSheet(current);

                return;
            }

            await openQuiz?.(event, module, courseId, options);
        };

        return data;
    }

    /**
     * @inheritdoc
     */
    async getMainComponent(): Promise<Type<unknown>> {
        const { AddonModQuizIndexComponent } = await import('../../components/index');

        return AddonModQuizIndexComponent;
    }

    /**
     * @inheritdoc
     */
    async getModuleForcedLang(module: CoreCourseModuleData): Promise<string | undefined> {
        const mod = await AddonModQuiz.getQuiz(
            module.course,
            module.id,
            { readingStrategy: CoreSitesReadingStrategy.PREFER_CACHE },
        );

        return mod?.lang;
    }

}

export const AddonModQuizModuleHandler = makeSingleton(AddonModQuizModuleHandlerService);

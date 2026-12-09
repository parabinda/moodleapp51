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

import { Component, ElementRef, OnInit, inject, viewChild } from '@angular/core';
import { CoreQuestionQuestionForView } from '@features/question/services/question';
import { CoreQuestionHelper } from '@features/question/services/question-helper';
import { IonContent } from '@ionic/angular';
import { CoreNavigator } from '@services/navigator';
import { CorePromiseUtils } from '@static/promise-utils';
import { CoreDom } from '@static/dom';
import { CoreTime } from '@static/time';
import {
    AddonModQuizNavigationModalReturn,
    AddonModQuizNavigationQuestion,
} from '../../components/navigation-modal/navigation-modal';
import {
    AddonModQuiz,
    AddonModQuizAttemptWSData,
    AddonModQuizCombinedReviewOptions,
    AddonModQuizQuizWSData,
    AddonModQuizWSAdditionalData,
} from '../../services/quiz';
import { AddonModQuizHelper } from '../../services/quiz-helper';
import { CoreAnalytics, CoreAnalyticsEventType } from '@services/analytics';
import { ADDON_MOD_QUIZ_COMPONENT_LEGACY } from '../../constants';
import { CoreModals } from '@services/overlays/modals';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreSites } from '@services/sites';
import { Translate } from '@singletons';
import { AddonModQuizQuestionCardComponent } from '../../components/question-card/question-card';
import { AddonModQuizAttemptInfoComponent } from '../../components/attempt-info/attempt-info';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreQuestionComponent } from '@features/question/components/question/question';
import { CoreWait } from '@static/wait';
import { CoreLoadings } from '@services/overlays/loadings';

/**
 * Page that allows reviewing a quiz attempt.
 */
@Component({
    selector: 'page-addon-mod-quiz-review',
    templateUrl: 'review.html',
    imports: [
        CoreSharedModule,
        AddonModQuizAttemptInfoComponent,
        AddonModQuizQuestionCardComponent,
        CoreQuestionComponent,
    ],
})
export default class AddonModQuizReviewPage implements OnInit {

    readonly content = viewChild.required(IonContent);

    protected static readonly QUESTIONS_PER_LOAD_WHEN_SHOW_ALL = 10;

    attempt?: AddonModQuizAttemptWSData; // The attempt being reviewed.
    component = ADDON_MOD_QUIZ_COMPONENT_LEGACY; // Component to link the files to.
    showAll = false; // Whether to view all questions in the same page.
    numPages = 1; // Number of pages.
    showCompleted = false; // Whether to show completed time.
    additionalData?: AddonModQuizWSAdditionalData[]; // Additional data to display for the attempt.
    loaded = false; // Whether data has been loaded.
    navigation: AddonModQuizNavigationQuestion[] = []; // List of questions to navigate them.
    questions: CoreQuestionQuestionForView[] = []; // Questions of the current page.
    nextPage = -2; // Next page.
    previousPage = -2; // Previous page.
    readableGrade?: string;
    timeTaken?: string;
    gradeItemMarks: { name: string; grade: string }[] = [];
    overTime?: string;
    quiz?: AddonModQuizQuizWSData; // The quiz the attempt belongs to.
    courseId!: number; // The course ID the quiz belongs to.
    cmId!: number; // Course module id the attempt belongs to.
    canLoadMore = false;
    allQuestions: CoreQuestionQuestionForView[] = []; // When using infinite loading, this will contain all the questions.

    scorecard: ScorecardGroup[] = []; // Correct / incorrect / skipped questions of the whole attempt.
    filter = ''; // State class of the scorecard tab being viewed, empty to view the questions normally.
    totalQuestions = 0; // Number of questions counted in the scorecard.

    gem?: AttemptGem; // Gem earned by this attempt.
    protected choices: Record<number, { chosen: number[]; correct: number[] }> = {}; // Chosen/right choices by slot.

    protected attemptId!: number; // The attempt being reviewed.
    protected currentPage!: number; // The current page being reviewed.
    protected options?: AddonModQuizCombinedReviewOptions; // Review options.
    protected logView: () => void;
    protected element: HTMLElement = inject(ElementRef).nativeElement;

    constructor() {
        this.logView = CoreTime.once(() => this.performLogView(true, {
            showAllDisabled: !this.showAll,
            page: this.currentPage,
        }));
    }

    /**
     * @inheritdoc
     */
    async ngOnInit(): Promise<void> {
        try {
            this.cmId = CoreNavigator.getRequiredRouteNumberParam('cmId');
            this.courseId = CoreNavigator.getRequiredRouteNumberParam('courseId');
            this.attemptId = CoreNavigator.getRequiredRouteNumberParam('attemptId');
            this.currentPage = CoreNavigator.getRouteNumberParam('page') || 0;
        } catch (error) {
            CoreAlerts.showError(error);
            CoreNavigator.back();

            return;
        }

        try {
            await this.fetchData();
        } finally {
            this.loaded = true;
        }
    }

    /**
     * Change the current page. If slot is supplied, try to scroll to that question.
     *
     * @param page Page to load. -1 means all questions in same page.
     * @param slot Slot of the question to scroll to.
     */
    async changePage(page: number, slot?: number): Promise<void> {
        if (slot !== undefined && (this.attempt?.currentpage === -1 || page === this.currentPage)) {
            // Scrol to a certain question in the current page.
            this.scrollToQuestion(slot);

            return;
        } else if (page === this.currentPage) {
            // If the user is navigating to the current page and no question specified, we do nothing.
            return;
        }

        this.loaded = false;
        this.content().scrollToTop();

        try {
            await this.loadPage(page);

            this.performLogView(false, { page });
        } catch (error) {
            CoreAlerts.showError(error, { default: Translate.instant('addon.mod_quiz.errorgetquestions') });
        } finally {
            this.loaded = true;

            if (slot !== undefined) {
                // Scroll to the question.
                this.scrollToQuestion(slot);
            }
        }
    }

    /**
     * Convenience function to get the quiz data.
     */
    protected async fetchData(): Promise<void> {
        try {
            this.quiz = await AddonModQuiz.getQuiz(this.courseId, this.cmId);

            this.options = await AddonModQuiz.getCombinedReviewOptions(this.quiz.id, { cmId: this.cmId });

            AddonModQuizHelper.setQuizCalculatedData(this.quiz, this.options);

            // Load the navigation data.
            await this.loadNavigation();

            await this.loadGem();
            await this.loadChoices();

            // Load questions.
            await this.loadPage(this.currentPage);

            this.logView();
        } catch (error) {
            CoreAlerts.showError(error, { default: Translate.instant('addon.mod_quiz.errorgetquiz') });
            if (error.errorcode === 'noreview' || error.errorcode === 'noreviewattempt') {
                CoreNavigator.back();
            }
        }
    }

    /**
     * Load a page questions.
     *
     * @param page The page to load.
     */
    protected async loadPage(page: number): Promise<void> {
        if (!this.quiz) {
            return;
        }

        const data = await AddonModQuiz.getAttemptReview(this.attemptId, { page, cmId: this.quiz.coursemodule });

        this.attempt = await AddonModQuizHelper.setAttemptCalculatedData(this.quiz, data.attempt);
        this.attempt.currentpage = page;
        this.additionalData = data.additionaldata;
        this.currentPage = page;

        if (page === -1) {
            // With a scorecard tab selected, only that group's questions are listed.
            const group = this.scorecard.find(group => group.stateClass === this.filter);
            this.allQuestions = group
                ? data.questions.filter(question => group.questions.some(item => item.slot === question.slot))
                : data.questions;
            if (group) {
                this.allQuestions.forEach((question) => this.prepareQuestion(question));
            }
            this.questions = this.allQuestions.slice(0, AddonModQuizReviewPage.QUESTIONS_PER_LOAD_WHEN_SHOW_ALL);
            this.canLoadMore = this.allQuestions.length > this.questions.length;
        } else {
            this.questions = data.questions;
            this.nextPage = page + 1;
            this.previousPage = page - 1;
        }

        if (!this.filter) {
            this.questions.forEach((question) => this.prepareQuestion(question));
        }
    }

    /**
     * Prepare a question to be displayed.
     *
     * @param question Question.
     */
    protected prepareQuestion(question: CoreQuestionQuestionForView): void {
        // "Your answer" / "Correct answer" tags, only for wrongly answered Assessment Test questions.
        (question as CoreQuestionQuestionForView & { choiceTags?: { chosen: number[]; correct: number[] } }).choiceTags =
            this.choices[question.slot];

        // Get the readable mark for each question.
        question.readableMark = AddonModQuizHelper.getQuestionMarkFromHtml(question.html);

        // Extract the question info box.
        CoreQuestionHelper.extractQuestionInfoBox(question, '.info');
    }

    /**
     * Show only the questions of a scorecard tab, all in one list.
     *
     * @param filter State class of the group, empty to go back to the normal view.
     */
    async selectFilter(filter: string): Promise<void> {
        if (filter === this.filter) {
            return;
        }

        this.filter = filter;
        this.showAll = !!filter;
        this.loaded = false;

        try {
            await this.loadPage(filter ? -1 : 0);
        } catch (error) {
            CoreAlerts.showError(error, { default: Translate.instant('addon.mod_quiz.errorgetquestions') });
        } finally {
            this.loaded = true;
        }
    }

    /**
     * Show more questions (only used when showing all the questions at the same time).
     *
     * @param infiniteComplete Infinite scroll complete function. Only used from core-infinite-loading.
     */
    loadMore(infiniteComplete?: () => void): void {
        this.questions = this.questions.concat(this.allQuestions.slice(
            this.questions.length,
            this.questions.length + AddonModQuizReviewPage.QUESTIONS_PER_LOAD_WHEN_SHOW_ALL,
        ));
        this.canLoadMore = this.allQuestions.length > this.questions.length;

        infiniteComplete?.();
    }

    /**
     * Load data to navigate the questions using the navigation modal.
     */
    protected async loadNavigation(): Promise<void> {
        // Get all questions in single page to retrieve all the questions.
        const data = await AddonModQuiz.getAttemptReview(this.attemptId, { page: -1, cmId: this.quiz?.coursemodule });

        this.navigation = data.questions;

        this.navigation.forEach((question) => {
            CoreQuestionHelper.populateQuestionStateClass(question);
        });

        const lastQuestion = data.questions[data.questions.length - 1];
        this.numPages = lastQuestion ? lastQuestion.page + 1 : 0;

        this.loadScorecard();
    }

    /**
     * Get the chosen and right choices of the wrongly answered questions. Needs the site's local_quizscorecard plugin,
     * ignored if it isn't there.
     */
    protected async loadChoices(): Promise<void> {
        this.choices = {};
        try {
            const result = await CoreSites.getRequiredCurrentSite().read<AttemptChoices>(
                'local_quizscorecard_get_choices',
                { attemptid: this.attemptId },
            );
            if (result.available) {
                result.questions.forEach((item) => {
                    this.choices[item.slot] = { chosen: item.chosen, correct: item.correct };
                });
            }
        } catch {
            this.choices = {}; // The site's plugin is not there or too old: show the review as usual.
        }
    }

    /**
     * Get the gem earned by the attempt. Needs the site's local_quizscorecard plugin, ignored if it isn't there.
     */
    protected async loadGem(): Promise<void> {
        try {
            const gem = await CoreSites.getRequiredCurrentSite().read<AttemptGem>(
                'local_quizscorecard_get_gem',
                { attemptid: this.attemptId },
            );
            this.gem = gem.available ? gem : undefined;
        } catch {
            this.gem = undefined;
        }
    }

    /**
     * Group the questions for the scorecard. It stays empty if the quiz doesn't show whether answers are right
     * (answered questions then have other state classes) or if some question still needs grading.
     */
    protected loadScorecard(): void {
        const questions = this.navigation.filter(question => question.type !== 'description');
        const groups: ScorecardGroup[] = [
            { stateClass: 'correct', label: 'core.question.correct', color: 'success', questions: [] },
            { stateClass: 'incorrect', label: 'core.question.incorrect', color: 'danger', questions: [] },
            { stateClass: 'partiallycorrect', label: 'core.question.partiallycorrect', color: 'warning', questions: [] },
            { stateClass: 'notanswered', label: 'addon.mod_quiz.scorecardskipped', color: 'medium', questions: [] },
        ];
        let allKnown = questions.length > 0;

        questions.forEach((question) => {
            const group = groups.find(group => group.stateClass === question.stateclass);
            if (group) {
                group.questions.push(question);
            } else {
                allKnown = false;
            }
        });

        this.totalQuestions = questions.length;
        this.scorecard = allKnown
            ? groups.filter(group => group.stateClass !== 'partiallycorrect' || group.questions.length > 0)
            : [];
    }

    /**
     * Refreshes data.
     *
     * @param refresher Refresher
     */
    async refreshData(refresher: HTMLIonRefresherElement): Promise<void> {
        const promises: Promise<void>[] = [];

        promises.push(AddonModQuiz.invalidateQuizData(this.courseId));
        promises.push(AddonModQuiz.invalidateAttemptReview(this.attemptId));
        if (this.quiz) {
            promises.push(AddonModQuiz.invalidateCombinedReviewOptionsForUser(this.quiz.id));
        }

        await CorePromiseUtils.ignoreErrors(Promise.all(promises));

        try {
            await this.fetchData();
        } finally {
            refresher.complete();
        }
    }

    /**
     * Scroll to a certain question.
     *
     * @param slot Slot of the question to scroll to.
     */
    protected async scrollToQuestion(slot: number): Promise<void> {
        if (this.showAll && this.canLoadMore) {
            // First make sure that the question is visible.
            const pageIndex = this.allQuestions.findIndex(question => question.slot === slot);
            if (pageIndex > this.questions.length) {
                // Not visible, load the needed questions.
                // Show a loading modal because if there are a lot of questions to load it can take a few seconds to render.
                const loading = await CoreLoadings.show();

                const lastQuestionToLoad = Math.ceil(pageIndex / AddonModQuizReviewPage.QUESTIONS_PER_LOAD_WHEN_SHOW_ALL) *
                    AddonModQuizReviewPage.QUESTIONS_PER_LOAD_WHEN_SHOW_ALL;
                this.questions = this.questions.concat(this.allQuestions.slice(this.questions.length, lastQuestionToLoad));
                this.canLoadMore = this.allQuestions.length > this.questions.length;

                // Wait some ticks to let the questions render, otherwise the scroll might end up in a wrong position.
                await CoreWait.nextTicks(5);
                await loading.dismiss();
                await CoreWait.nextTick(); // For some reason scrolling doesn't work right after dismiss, wait a tick.
            }
        }

        CoreDom.scrollToElement(
            this.element,
            `#addon-mod_quiz-question-${slot}`,
        );
    }

    /**
     * Switch mode: all questions in same page OR one page at a time.
     */
    async switchMode(): Promise<void> {
        this.showAll = !this.showAll;
        this.filter = '';

        // Load all questions or first page, depending on the mode.
        await this.loadPage(this.showAll ? -1 : 0);

        this.performLogView(false, { showAllDisabled: !this.showAll });
    }

    async openNavigation(): Promise<void> {
        const { AddonModQuizNavigationModalComponent } = await import('../../components/navigation-modal/navigation-modal');

        // Create the navigation modal.
        const modalData = await CoreModals.openSideModal<AddonModQuizNavigationModalReturn>({
            component: AddonModQuizNavigationModalComponent,
            componentProps: {
                navigation: this.navigation,
                summaryShown: false,
                currentPage: this.attempt?.currentpage,
                nextPage: this.nextPage,
                isReview: true,
                isSequential: this.quiz && AddonModQuiz.isNavigationSequential(this.quiz),
            },
        });

        if (!modalData) {
            return;
        }

        if (this.filter) {
            // The chosen question may not be in the filtered list, go back to the normal view.
            this.filter = '';
            this.showAll = false;
            this.currentPage = -2;
            if (this.attempt) {
                this.attempt.currentpage = -2;
            }
        }

        this.changePage(modalData.page, modalData.slot);
    }

    /**
     * Perform log view.
     *
     * @param logInLMS Whether to log in LMS too or only in analytics.
     * @param options Other options.
     */
    protected async performLogView(logInLMS = false, options: LogViewOptions = {}): Promise<void> {
        if (!this.quiz) {
            return;
        }

        if (logInLMS) {
            await CorePromiseUtils.ignoreErrors(AddonModQuiz.logViewAttemptReview(this.attemptId, this.quiz.id));
        }

        let url = `/mod/quiz/review.php?attempt=${this.attemptId}&cmid=${this.cmId}`;
        if (options.showAllDisabled) {
            url += '&showall=0';
        } else if (options.page && options.page > 0) {
            url += `&page=${options.page}`;
        }

        CoreAnalytics.logEvent({
            type: CoreAnalyticsEventType.VIEW_ITEM,
            ws: 'mod_quiz_view_attempt_review',
            name: this.quiz.name,
            data: { id: this.attemptId, quizid: this.quiz.id, page: options.page, category: 'quiz' },
            url: url,
        });
    }

}

type ScorecardGroup = {
    stateClass: string; // Question state class of the group.
    label: string; // Language string key.
    color: string; // Ionic color.
    questions: AddonModQuizNavigationQuestion[];
};

type AttemptChoices = {
    available: boolean;
    questions: { slot: number; chosen: number[]; correct: number[] }[];
};

type AttemptGem = {
    available: boolean; // Whether there is a message to show.
    earned: string; // Gem name, empty if none.
    message: string;
};

type LogViewOptions = {
    page?: number; // Page being viewed (if viewing pages);
    showAllDisabled?: boolean; // Whether the showAll option has just been disabled.
};

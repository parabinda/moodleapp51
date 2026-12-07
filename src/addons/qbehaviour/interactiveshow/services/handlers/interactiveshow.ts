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

import { CoreQuestionBehaviourHandler } from '@features/question/services/behaviour-delegate';
import { CoreQuestionQuestionParsed } from '@features/question/services/question';
import { CoreQuestionHelper, CoreQuestionQuestion } from '@features/question/services/question-helper';
import { makeSingleton } from '@singletons';
import { convertTextToHTMLElement } from '@/core/utils/create-html-element';

/**
 * Handler for the site's "interactiveshow" behaviour (qbehaviour_interactiveshow):
 * interactive with multiple tries, plus a "Show solution" button.
 */
@Injectable({ providedIn: 'root' })
export class AddonQbehaviourInteractiveShowHandlerService implements CoreQuestionBehaviourHandler {

    name = 'AddonQbehaviourInteractiveShow';
    type = 'interactiveshow';

    /**
     * @inheritdoc
     */
    handleQuestion(question: CoreQuestionQuestionParsed): void {
        // "Check" and "Show solution" while the question is open.
        CoreQuestionHelper.extractQbehaviourButtons(question);
        this.extractFeedbackButton(question as CoreQuestionQuestion);
        this.markCorrectOptions(question);
    }

    /**
     * @inheritdoc
     */
    async isEnabled(): Promise<boolean> {
        return true;
    }

    /**
     * In the "try again" state the "Show solution" button is inside the feedback, move it to the behaviour buttons.
     *
     * @param question Question to treat.
     */
    protected extractFeedbackButton(question: CoreQuestionQuestion): void {
        if (!question.feedbackHtml) {
            return;
        }

        const element = convertTextToHTMLElement(question.feedbackHtml);
        const button = element.querySelector<HTMLButtonElement>('button[name*="showsolution"]');
        if (!button) {
            return;
        }

        question.behaviourButtons = question.behaviourButtons || [];
        question.behaviourButtons.push({
            id: button.id,
            name: button.name,
            value: button.innerHTML,
            disabled: button.disabled,
        });

        button.remove();
        question.feedbackHtml = element.innerHTML;
    }

    /**
     * Flag the correct options the student didn't select, using the hidden markers sent by the site.
     * The multichoice component shows a tick on the flagged options.
     *
     * @param question Question to treat.
     */
    protected markCorrectOptions(question: CoreQuestionQuestionParsed): void {
        const element = convertTextToHTMLElement(question.html);
        const markers = Array.from(element.querySelectorAll('.interactiveshow-correct'));
        if (!markers.length) {
            return;
        }

        const inputs = Array.from(element.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]'));
        markers.forEach((marker) => {
            const input = inputs.find((input) =>
                input.name === marker.getAttribute('data-name') && input.value === marker.getAttribute('data-value'));
            input?.parentElement?.classList.add('interactiveshow-answer');
        });

        question.html = element.innerHTML;
    }

}

export const AddonQbehaviourInteractiveShowHandler = makeSingleton(AddonQbehaviourInteractiveShowHandlerService);

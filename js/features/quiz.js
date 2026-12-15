
/* =========================================================
   DAILY WORD — BIBLE QUIZ
   File: js/features/quiz.js

   Handles:
   - Generating chapter-based questions
   - Multiple-choice answers
   - Quiz submission
   - Automatic grading
   - 70% pass requirement
   - Answer review
   - Saving quiz attempts

   ========================================================= */

import { getSupabase } from '../supabase.js';

import {
  toast,
  friendlyAuthError,
  escapeHTML,
  escapeAttribute
} from '../helpers.js';

import {
  fetchChapterData
} from './daily-study.js';

import {
  getStudyDetails
} from '../bible/reading-plan.js';


/* =========================================================
   QUIZ SETTINGS
   ========================================================= */

const TOTAL_QUESTIONS = 20;

const PASS_MARK = 70;

let activeQuizQuestions = [];

let quizSubmitting = false;


/* =========================================================
   ELEMENT HELPERS
   ========================================================= */

function getElement(id) {
  return document.getElementById(id);
}


/* =========================================================
   GET LOGGED-IN USER
   ========================================================= */

async function getCurrentUser() {

  const sb = await getSupabase();

  const {
    data,
    error
  } = await sb.auth.getUser();

  if (error) throw error;

  if (!data.user) {
    throw new Error('Please log in to continue.');
  }

  return {
    sb,
    user: data.user
  };

}


/* =========================================================
   SHUFFLE ARRAY
   ========================================================= */

function shuffleArray(items) {

  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {

    const j = Math.floor(Math.random() * (i + 1));

    [result[i], result[j]] = [
      result[j],
      result[i]
    ];

  }

  return result;

}


/* =========================================================
   BUILD CHAPTER QUIZ
   ========================================================= */

export function buildChapterQuiz(passage) {

  const usable = (passage.verses || []).filter(
    verse => String(verse.text || '').trim().length >= 10
  );

  if (usable.length < 4) {

    throw new Error(
      'There are not enough verses in this chapter to prepare a quiz.'
    );

  }

  /*
    Generate up to 20 questions.

    Short chapters may contain fewer than 20 usable verses.
    In that case, the quiz uses the available unique verses.
  */

  const count = Math.min(
    TOTAL_QUESTIONS,
    usable.length
  );

  const chosen = [];

  for (let i = 0; i < count; i++) {

    const index = Math.floor(
      i * (usable.length - 1) / Math.max(1, count - 1)
    );

    if (
      !chosen.some(
        verse => verse.number === usable[index].number
      )
    ) {

      chosen.push(usable[index]);

    }

  }


  return chosen.map(target => {

    /*
      The correct answer is the exact verse text.

      The other options are different verses from
      the same chapter.
    */

    const distractors = shuffleArray(
      usable.filter(
        verse => verse.number !== target.number
      )
    ).slice(0, 3);


    const options = shuffleArray([

      {
        text: target.text,
        correct: true
      },

      ...distractors.map(verse => ({

        text: verse.text,

        correct: false

      }))

    ]);


    return {

      question:
        `According to ${passage.reference}:${target.number}, which statement appears in the passage?`,

      options: options.map(option => option.text),

      correct: options.findIndex(
        option => option.correct
      ),

      reference:
        `${passage.reference}:${target.number}`

    };

  });

}


/* =========================================================
   LOAD DAILY QUIZ
   ========================================================= */

export async function loadDailyQuiz() {

  const loading = getElement('quizLoading');

  const form = getElement('quizForm');

  if (!form) return;

  form.hidden = true;

  if (loading) {

    loading.hidden = false;

    loading.textContent = 'Preparing your Bible quiz...';

  }

  try {

    const {
      chapter: reference
    } = getStudyDetails();

    const passage = await fetchChapterData(
      reference,
      'KJV'
    );

    activeQuizQuestions = buildChapterQuiz(passage);

    if (!activeQuizQuestions.length) {
      throw new Error('No quiz questions could be generated.');
    }


    form.innerHTML = activeQuizQuestions.map(
      (question, index) => `

        <fieldset class="card question">

          <div class="question-prompt"><b>
              ${String(index + 1).padStart(2, '0')}.
            </b>

            ${escapeHTML(question.question)}</div>

          ${question.options.map(
            (answer, optionIndex) => `

              <label class="answer-option">

                <input
                  type="radio"
                  name="q${index}"
                  value="${optionIndex}"
                  required
                >

                <span class="answer-letter">
                  ${'ABCD'[optionIndex]}
                </span>

                <span class="answer-text">
                  ${escapeHTML(answer)}
                </span>

              </label>

            `
          ).join('')}

          <small
            class="answer-ref"
            data-correct="${question.correct}"
            data-reference="${escapeAttribute(question.reference)}"
          ></small>

        </fieldset>

      `
    ).join('') + `

      <button
        class="primary-btn submit-quiz"
        type="submit"
        id="submitQuizButton"
      >
        Submit my answers
      </button>

    `;


    form.hidden = false;

    if (loading) {
      loading.hidden = true;
    }

    quizSubmitting = false;

  } catch (error) {

    console.error('Daily quiz:', error);

    if (loading) {

      loading.hidden = false;

      loading.textContent =
        error.message || 'Unable to prepare this chapter quiz.';

    }

  }

}


/* =========================================================
   SAVE QUIZ ATTEMPT
   ========================================================= */

export async function saveQuizAttempt(
  score,
  correct,
  passed
) {

  const {
    sb,
    user
  } = await getCurrentUser();

  const {
    studyDate,
    chapter
  } = getStudyDetails();

  const {
    error
  } = await sb
    .from('quiz_attempts')
    .insert({

      user_id: user.id,

      study_date: studyDate,

      chapter_reference: chapter,

      total_questions: activeQuizQuestions.length,

      correct_answers: correct,

      score,

      passed

    });

  if (error) throw error;

}


/* =========================================================
   DISPLAY QUIZ RESULTS
   ========================================================= */

function displayQuizResults(
  score,
  correct,
  passed,
  answers
) {

  const box = getElement('quizResult');

  const form = getElement('quizForm');

  if (!box) return;

  box.hidden = false;

  if (form) {
    form.hidden = true;
  }


  const review = activeQuizQuestions.map(
    (question, index) => {

      const selected = answers[index];

      const correctAnswer = question.correct;

      const isCorrect = selected === correctAnswer;

      const yourAnswer = selected === null
        ? 'Not answered'
        : `${'ABCD'[selected]} — ${question.options[selected]}`;

      const correctText =
        `${'ABCD'[correctAnswer]} — ${question.options[correctAnswer]}`;


      return `

        <div class="review-row">

          <b>
            Question ${index + 1}
          </b>

          <p>
            Your answer:
            ${escapeHTML(yourAnswer)}
          </p>

          <p class="${isCorrect ? 'correct-answer' : 'wrong-answer'}">

            Correct answer:
            ${escapeHTML(correctText)}

          </p>

          <small>
            Bible reference:
            ${escapeHTML(question.reference)}
          </small>

        </div>

      `;

    }
  ).join('');


  box.innerHTML = `

    <div class="result-card">

      <button
        class="close-result"
        type="button"
        aria-label="Close results"
      >
        ×
      </button>

      <div class="result-score">
        ${score}%
      </div>

      <span class="result-status ${passed ? 'passed' : 'failed'}">

        ${passed ? 'PASSED' : 'RETAKE REQUIRED'}

      </span>

      <h2>
        ${passed ? 'You passed!' : 'Keep learning — try again'}
      </h2>

      <p>

        You answered ${correct} out of
        ${activeQuizQuestions.length} questions correctly.

        ${
          passed
            ? 'Well done! You have reached the 70% pass mark.'
            : 'You need at least 70% to pass. Review the chapter and try again.'
        }

      </p>

      <h3>
        Answer review
      </h3>

      ${review}

      <button
        class="primary-btn full-btn"
        id="resultAction"
        type="button"
      >

        ${passed ? 'Return to study' : 'Retake quiz'}

      </button>

    </div>

  `;


  box.querySelector('.close-result').onclick = () => {

    box.hidden = true;

  };


  box.querySelector('#resultAction').onclick = () => {

    if (passed) {

      const {
        mi,
        d
      } = getStudyDetails();

      window.location.href =
        `../pages/day.html?m=${mi}&d=${d}`;

    } else {

      loadDailyQuiz();

      box.hidden = true;

    }

  };

}


/* =========================================================
   SUBMIT AND GRADE QUIZ
   ========================================================= */

export async function submitQuiz(event) {

  event.preventDefault();

  if (quizSubmitting) return;

  if (!activeQuizQuestions.length) {

    toast('The quiz is not ready yet.');

    return;

  }

  const form = getElement('quizForm');

  if (!form) return;


  /*
    Ensure all questions have been answered.
  */

  const answers = activeQuizQuestions.map(
    (_, index) => {

      const selected = form.querySelector(
        `input[name="q${index}"]:checked`
      );

      return selected
        ? Number(selected.value)
        : null;

    }
  );


  if (answers.some(answer => answer === null)) {

    toast('Please answer every question before submitting.');

    return;

  }


  quizSubmitting = true;

  const button = getElement('submitQuizButton');

  if (button) {

    button.disabled = true;

    button.textContent = 'Grading your answers...';

  }


  try {

    let correct = 0;

    activeQuizQuestions.forEach(
      (question, index) => {

        if (answers[index] === question.correct) {
          correct++;
        }

      }
    );


    const total = activeQuizQuestions.length;

    const score = Math.round(
      correct / total * 100
    );

    const passed = score >= PASS_MARK;


    /*
      Save the attempt before showing the final result.
    */

    try {

      await saveQuizAttempt(
        score,
        correct,
        passed
      );

    } catch (error) {

      console.error('Quiz result storage:', error);

      toast(
        'Your result was calculated, but could not be saved: ' +
        friendlyAuthError(error)
      );

    }


    displayQuizResults(
      score,
      correct,
      passed,
      answers
    );


  } catch (error) {

    console.error('Quiz submission:', error);

    toast(friendlyAuthError(error));

    quizSubmitting = false;

    if (button) {

      button.disabled = false;

      button.textContent = 'Submit my answers';

    }

  }

}


/* =========================================================
   INITIALISE QUIZ EVENTS
   ========================================================= */

export function initQuiz() {

  const form = getElement('quizForm');

  if (!form) return;

  if (!form.dataset.quizBound) {

    form.dataset.quizBound = 'true';

    form.addEventListener(
      'submit',
      submitQuiz
    );

  }

  loadDailyQuiz();

}


/* =========================================================
   PUBLIC API
   ========================================================= */

export {
  TOTAL_QUESTIONS,
  PASS_MARK
};

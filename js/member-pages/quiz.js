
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

import { getSupabase, readCachedAuthSession } from '../supabase.js';

import {
  toast,
  friendlyAuthError,
  escapeHTML,
  escapeAttribute,
  readPageCache,
  writePageCache,
  markPageHydrated,
  syncThemeLogos
} from '../helpers.js';

import {
  getStudyDetails,
  getLagosDate,
  chapterAt,
  getPlanDayNumber
} from '../bible/reading-plan.js';

function getQuizStudyDetails() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('m') || params.has('d')) return getStudyDetails();
  const today = getLagosDate();
  return today.year === 2027
    ? getStudyDetails(`?m=${today.month - 1}&d=${today.day}`)
    : getStudyDetails();
}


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

function canAccessQuiz(user, details) {
  const email = String(user?.email || '').trim().toLowerCase();
  if (email === 'joshuaiyanu249@gmail.com') return true;

  const today = getLagosDate();
  const todayISO = String(today.year) + '-' +
    String(today.month).padStart(2, '0') + '-' +
    String(today.day).padStart(2, '0');

  return todayISO >= '2027-01-01' &&
    String(details.studyDate || '') <= todayISO;
}

function showQuizLocked() {
  const loading = getElement('quizLoading');
  const form = getElement('quizForm');
  const result = getElement('quizResult');

  activeQuizQuestions = [];
  if (form) {
    form.hidden = true;
    form.innerHTML = '';
  }
  if (result) {
    result.hidden = true;
    result.innerHTML = '';
  }
  const datePill = document.querySelector('.date-pill');
  if (datePill) datePill.hidden = true;

  const description = document.querySelector('.page-heading p');
  if (description) {
    description.textContent = 'The Bible Quiz is not yet available.';
  }

  if (loading) {
    loading.hidden = false;
    loading.className = 'quiz-lock-card';
    loading.innerHTML = `
      <div class="quiz-lock-icon" aria-hidden="true">⌑</div>
      <span class="quiz-lock-label">COMING SOON</span>
      <h2>Bible Quiz is Locked</h2>
      <p>The Bible Quiz will be unlocked on <strong>January 1, 2027</strong>, alongside the 2027 Bible Study.</p>
      <p class="quiz-lock-note">Come back on January 1 to test your understanding of the daily Bible readings.</p>
    `;
  }
}

function paintQuizDayPicker(user, attempts = []) {
  const host = getElement('quizDayPicker');
  if (!host) return;
  const tester = String(user?.email || '').trim().toLowerCase() === 'joshuaiyanu249@gmail.com';
  const today = getLagosDate();
  let availableDays = 0;
  if (tester) availableDays = 365;
  else if (today.year > 2027) availableDays = 365;
  else if (today.year === 2027) availableDays = Math.min(365, getPlanDayNumber(today.year, today.month, today.day));
  if (!availableDays) { host.hidden = true; return; }

  const completed = new Map((attempts || []).map(item => [item.study_date, item]));
  const selected = getQuizStudyDetails();
  const cards = [];
  for (let dayNumber = 1; dayNumber <= availableDays; dayNumber++) {
    const date = new Date(Date.UTC(2027, 0, dayNumber));
    const monthIndex = date.getUTCMonth();
    const dayOfMonth = date.getUTCDate();
    const details = getStudyDetails(`?m=${monthIndex}&d=${dayOfMonth}`);
    const attempt = completed.get(details.studyDate);
    const isSelected = details.studyDate === selected.studyDate;
    cards.push(`<button type="button" class="quiz-day-card ${isSelected ? 'is-selected' : ''} ${attempt ? 'is-completed' : ''}" data-month="${monthIndex}" data-day="${dayOfMonth}" aria-current="${isSelected ? 'date' : 'false'}"><span class="quiz-day-number">DAY ${dayNumber}</span><strong>${escapeHTML(chapterAt(dayNumber))}</strong><small>${attempt ? 'Completed · ' + Number(attempt.score || 0) + '%' : 'Available to take'}</small></button>`);
  }
  host.hidden = false;
  host.innerHTML = `<div class="quiz-day-picker-heading"><div><span class="eyebrow">YOUR QUIZ JOURNEY</span><h2>Daily quizzes</h2><p>Choose any current or previous day. Future quizzes remain locked.</p></div><span class="quiz-day-count">${availableDays} of 365 available</span></div><div class="quiz-day-grid">${cards.join('')}</div>`;
  host.querySelectorAll('[data-month][data-day]').forEach(button => button.addEventListener('click', () => {
    const month = Number(button.dataset.month);
    const day = Number(button.dataset.day);
    window.location.href = `quiz.html?m=${month}&d=${day}`;
  }));
}

async function renderQuizDayPicker(sb, user) {
  const host = getElement('quizDayPicker');
  if (!host) return;
  const cachedAttempts = readPageCache('quiz-attempts', user.id)?.data;
  if (Array.isArray(cachedAttempts)) {
    paintQuizDayPicker(user, cachedAttempts);
  }
  const { data: attempts, error } = await sb.from('quiz_attempts').select('study_date, score, passed').eq('user_id', user.id);
  if (error) throw error;
  writePageCache('quiz-attempts', user.id, attempts || []);
  paintQuizDayPicker(user, attempts || []);
}

async function getCurrentUser() {

  const sb = await getSupabase();

  const {
    data,
    error
  } = await sb.auth.getSession();

  if (error) throw error;

  const user = data?.session?.user || null;

  if (!user) {
    throw new Error('Please log in to continue.');
  }

  return {
    sb,
    user
  };

}


/* =========================================================
   RESTORE FAILED QUIZ STATUS
   ========================================================= */

async function getLatestQuizAttempt(sb, user) {
  const { studyDate } = getQuizStudyDetails();

  const { data, error } = await sb
    .from('quiz_attempts')
    .select('passed, score, correct_answers, total_questions, study_date, created_at, answers, questions_snapshot')
    .eq('user_id', user.id)
    .eq('study_date', studyDate)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) throw error;
  return Array.isArray(data) && data.length ? data[0] : null;
}

function showQuizCompleted(attempt) {
  const loading = getElement('quizLoading');
  const form = getElement('quizForm');
  const box = getElement('quizResult');
  if (form) form.hidden = true;
  if (loading) loading.hidden = true;
  if (!box) return;

  box.hidden = false;
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:block!important;';
  box.innerHTML = `
    <div class="quiz-modal-backdrop completion-backdrop" role="presentation">
      <section class="quiz-modal completion-modal" role="dialog" aria-modal="true" aria-labelledby="quizCompletedTitle">
        <div class="completion-icon" aria-hidden="true">✓</div>
        <span class="completion-kicker">QUIZ ALREADY COMPLETED</span>
        <h2 id="quizCompletedTitle">You have already completed this day's quiz.</h2>
        <p>Your previous submission is saved.</p>
        <div class="completion-note">Score: <strong>${Number(attempt.score) || 0}%</strong> · ${Number(attempt.correct_answers) || 0} of ${Number(attempt.total_questions) || 0} correct</div>
        <button class="primary-btn full-btn" id="checkQuizResultsButton" type="button">Check your results</button>
      </section>
    </div>`;

  box.querySelector('#checkQuizResultsButton')?.addEventListener('click', () => {
    activeQuizQuestions = Array.isArray(attempt.questions_snapshot) ? attempt.questions_snapshot : [];
    if (!activeQuizQuestions.length || !Array.isArray(attempt.answers)) {
      box.innerHTML = `<div class="quiz-modal-backdrop"><section class="quiz-modal completion-modal"><h2>Your saved result</h2><p>Score: <strong>${Number(attempt.score) || 0}%</strong></p><p>${Number(attempt.correct_answers) || 0} of ${Number(attempt.total_questions) || 0} correct.</p><p>Detailed answer review is unavailable for this older attempt.</p><button class="primary-btn full-btn" id="closeSavedResult" type="button">Close results</button></section></div>`;
      box.querySelector('#closeSavedResult')?.addEventListener('click', () => { box.hidden = true; box.style.cssText = ''; });
      return;
    }
    displayQuizResults(Number(attempt.score) || 0, Number(attempt.correct_answers) || 0, Boolean(attempt.passed), attempt.answers, true);
  });
}

function showRetakeRequired(attempt) {
  const loading = getElement('quizLoading');
  const form = getElement('quizForm');
  const box = getElement('quizResult');
  if (form) form.hidden = true;
  if (loading) loading.hidden = true;
  if (!box) return;

  box.hidden = false;
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:block!important;';
  box.innerHTML = `
    <div class="quiz-modal-backdrop" role="presentation" style="position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:18px;background:rgba(24,13,7,.72);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);">
      <section class="quiz-modal retake-modal" role="dialog" aria-modal="true" aria-labelledby="retakeTitle">
        <button class="quiz-modal-close" type="button" aria-label="Close notification">×</button>
        <span class="result-status failed">RETAKE REQUIRED</span>
        <h2 id="retakeTitle">Retake your quiz now</h2>
        <p>Your previous attempt was below the 70% pass mark. Your result is saved. Take the quiz again whenever you are ready.</p>
        <p class="retake-saved-score">Previous score: <strong>${Number(attempt.score) || 0}%</strong></p>
        <button class="primary-btn full-btn" id="restoreRetakeButton" type="button">Retake quiz now</button>
      </section>
    </div>`;

  const close = () => { box.hidden = true; box.style.cssText = ''; };
  box.querySelector('.quiz-modal-close')?.addEventListener('click', close);
  box.querySelector('#restoreRetakeButton')?.addEventListener('click', () => {
    box.hidden = true;
    box.style.cssText = '';
    loadDailyQuiz(true);
  });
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


export async function loadDailyQuiz(forceRetake = false) {
  const loading = getElement('quizLoading');
  const form = getElement('quizForm');
  if (!form) return;
  form.hidden = true;
  if (loading) { loading.hidden = false; loading.textContent = 'Loading today’s chapter-specific quiz...'; }

  const cachedSession = readCachedAuthSession();
  if (cachedSession?.user) {
    const details = getQuizStudyDetails();
    if (!canAccessQuiz(cachedSession.user, details)) {
      showQuizLocked();
      markPageHydrated();
    } else {
      const cachedAttempts = readPageCache('quiz-attempts', cachedSession.user.id)?.data;
      if (Array.isArray(cachedAttempts)) {
        paintQuizDayPicker(cachedSession.user, cachedAttempts);
      }
    }
  }

  try {
    const details = getQuizStudyDetails();
    const { sb, user } = await getCurrentUser();

    if (!canAccessQuiz(user, details)) {
      showQuizLocked();
      markPageHydrated();
      return;
    }

    const [, previousAttempt, quizResult] = await Promise.all([
      renderQuizDayPicker(sb, user),
      forceRetake ? Promise.resolve(null) : getLatestQuizAttempt(sb, user),
      sb.from('daily_quizzes').select('*').eq('quiz_date', details.studyDate).eq('published', true).maybeSingle()
    ]);

    if (previousAttempt) {
      showQuizCompleted(previousAttempt);
      markPageHydrated();
      return;
    }

    const previousResult = getElement('quizResult');
    if (previousResult) {
      previousResult.hidden = true;
      previousResult.innerHTML = '';
    }
    if (quizResult.error) throw quizResult.error;
    const quiz = quizResult.data;
    if (!quiz) {
      activeQuizQuestions = [];
      if (loading) {
        loading.hidden = false;
        loading.textContent = 'Today’s Bible quiz has not been published yet. The administrator is preparing the questions. Please check back later.';
      }
      markPageHydrated();
      return;
    }

    activeQuizQuestions = Array.isArray(quiz.questions) ? quiz.questions : [];
    if (![10,20].includes(activeQuizQuestions.length)) {
      throw new Error('Today’s published quiz is incomplete. Please contact the administrator.');
    }
    form.innerHTML = activeQuizQuestions.map((question, index) => `
      <fieldset class="card question">
        <div class="question-prompt"><b>${String(index + 1).padStart(2, '0')}.</b> ${escapeHTML(question.question)}</div>
        ${question.options.map((answer, optionIndex) => `
          <label class="answer-option"><input type="radio" name="q${index}" value="${optionIndex}" required><span class="answer-letter">${'ABCD'[optionIndex]}</span><span class="answer-text">${escapeHTML(answer)}</span></label>`).join('')}
        <small class="answer-ref" data-correct="${question.correct}" data-reference="${escapeAttribute(question.reference || details.chapter)}"></small>
      </fieldset>`).join('') + `
      <button class="primary-btn submit-quiz" type="submit" id="submitQuizButton">Submit my answers</button>`;
    form.hidden = false;
    const meta = document.querySelector('.date-pill');
    if (meta) meta.textContent = activeQuizQuestions.length + ' questions · 70% pass mark';
    if (loading) loading.hidden = true;
    quizSubmitting = false;
    markPageHydrated();
  } catch (error) {
    console.error('Daily quiz:', error);
    if (loading) { loading.hidden = false; loading.textContent = error.message || 'Unable to prepare this chapter quiz.'; }
    markPageHydrated();
  }
}

/* =========================================================
   SAVE QUIZ ATTEMPT
   ========================================================= */

export async function saveQuizAttempt(
  score,
  correct,
  passed,
  answers
) {

  const {
    sb,
    user
  } = await getCurrentUser();

  const {
    studyDate,
    chapter
  } = getQuizStudyDetails();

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

      passed,
      answers,
      questions_snapshot: activeQuizQuestions

    });

  if (error) throw error;

}


/* =========================================================
   DISPLAY QUIZ RESULTS
   ========================================================= */

function displayQuizResults(score, correct, passed, answers, savedAttempt = false) {
  if (passed && !savedAttempt) {
    showQuizCompleted();
    return;
  }
  const box = getElement('quizResult');
  const form = getElement('quizForm');
  if (!box) return;
  box.hidden = false;
  if (form) form.hidden = true;

  const review = activeQuizQuestions.map((question, index) => {
    const selected = answers[index];
    const correctAnswer = Number(question.correct);
    const isCorrect = selected === correctAnswer;
    const yourAnswer = selected === null ? 'Not answered' : `${'ABCD'[selected]} — ${question.options[selected]}`;
    const correctText = `${'ABCD'[correctAnswer]} — ${question.options[correctAnswer]}`;
    return `
      <article class="review-row ${isCorrect ? 'review-correct' : 'review-wrong'}">
        <div class="review-heading"><b>Question ${index + 1}</b><span class="review-mark ${isCorrect ? 'is-correct' : 'is-wrong'}" role="img" aria-label="${isCorrect ? 'Correct answer' : 'Incorrect answer'}">${isCorrect ? '✓' : '×'}</span></div>
        <p class="review-question">${escapeHTML(question.question)}</p>
        <p>Your answer: <strong>${escapeHTML(yourAnswer)}</strong></p>
        ${!isCorrect ? `<p class="review-correct-option">Correct option: <strong>${escapeHTML(correctText)}</strong></p>` : ''}
        <small>Bible reference: ${escapeHTML(question.reference || '')}</small>
      </article>`;
  }).join('');

  box.innerHTML = `
    <div class="quiz-modal-backdrop" role="presentation">
      <section class="quiz-modal results-modal" role="dialog" aria-modal="true" aria-labelledby="quizResultTitle">
        <button class="quiz-modal-close" type="button" aria-label="Close results">×</button>
        <div class="result-score">${score}%</div>
        <span class="result-status ${passed ? 'passed' : 'failed'}">${passed ? 'PASSED' : 'RETAKE REQUIRED'}</span>
        <h2 id="quizResultTitle">${passed ? 'You passed!' : 'Your quiz result'}</h2>
        <p class="result-summary">You got <strong>${correct} out of ${activeQuizQuestions.length}</strong> questions right. ${passed ? 'Well done! You reached the 70% pass mark.' : 'You need at least 70% to pass. Review the missed answers below.'}</p>
        <div class="answer-review-list"><h3>Answer review</h3>${review}</div>
        ${savedAttempt
          ? '<button class="primary-btn full-btn" id="resultAction" type="button">Close results</button>'
          : passed
            ? '<button class="primary-btn full-btn" id="resultAction" type="button">Return to study</button>'
            : '<button class="primary-btn full-btn" id="resultAction" type="button">Retake quiz</button>'}
      </section>
    </div>`;

  const close = () => { box.hidden = true; };
  box.querySelector('.quiz-modal-close')?.addEventListener('click', close);
  box.querySelector('#resultAction')?.addEventListener('click', () => {
    if (savedAttempt) {
      box.hidden = true;
      box.style.cssText = '';
    } else if (passed) {
      const { mi, d } = getStudyDetails();
      window.location.href = `../pages/day.html?m=${mi}&d=${d}`;
    } else {
      box.hidden = true;
      loadDailyQuiz(true);
    }
  });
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
        passed,
        answers
      );

    } catch (error) {

      console.error('Quiz result storage:', error);

      toast(
        'Your result could not be saved. Please try submitting again: ' +
        friendlyAuthError(error)
      );

      quizSubmitting = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Submit my answers';
      }
      return;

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


/* PAGE HEADER, THEME, QUICK ACTIONS AND SESSION — kept with this page. */
function setupPageShell() {
  let theme = localStorage.getItem('dw-theme') || 'light';
  const toggle = document.getElementById('themeToggle');
  const applyTheme = value => {
    theme = value;
    document.documentElement.dataset.theme = value;
    localStorage.setItem('dw-theme', value);
    syncThemeLogos(value);
    toggle?.setAttribute('aria-label', value === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    toggle?.setAttribute('aria-pressed', String(value === 'dark'));
  };
  applyTheme(theme);
  toggle?.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

  const menu = document.getElementById('quickActionsMenu');
  const backdrop = document.getElementById('quickActionsBackdrop');
  const button = document.getElementById('quickActionsToggle');
  const close = document.getElementById('quickActionsClose');
  const shut = () => {
    menu?.classList.remove('is-open');
    if (backdrop) backdrop.hidden = true;
    button?.setAttribute('aria-expanded', 'false');
    menu?.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('quick-actions-open');
  };
  const open = () => {
    menu?.classList.add('is-open');
    if (backdrop) backdrop.hidden = false;
    button?.setAttribute('aria-expanded', 'true');
    menu?.setAttribute('aria-hidden', 'false');
    document.body.classList.add('quick-actions-open');
  };
  button?.addEventListener('click', () => menu?.classList.contains('is-open') ? shut() : open());
  close?.addEventListener('click', shut);
  backdrop?.addEventListener('click', shut);
  menu?.querySelectorAll('a').forEach(link => link.addEventListener('click', shut));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') shut(); });

  const logout = document.getElementById('topLogoutButton');
  logout?.addEventListener('click', async () => {
    logout.disabled = true;
    logout.textContent = 'Logging out...';
    try {
      const sb = await getSupabase();
      const { error } = await sb.auth.signOut();
      if (error) throw error;
      window.location.replace('../index.html');
    } catch (error) {
      toast(friendlyAuthError(error));
      logout.disabled = false;
      logout.textContent = 'Log out';
    }
  });

  getSupabase().then(async sb => {
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    if (!data?.session?.user) window.location.replace('../auth/login.html');
  }).catch(error => {
    console.error('Member page session:', error);
    toast(friendlyAuthError(error));
  });
}


setupPageShell();
initQuiz();

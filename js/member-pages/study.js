
/* =========================================================
   DAILY WORD — DAILY STUDY
   File: js/features/daily-study.js

   Handles:
   - Daily chapter data
   - Chapter overview
   - Key verse
   - Study explanation
   - Six reflection questions
   - Private daily notes
   - Opening the Bible reader

   ========================================================= */

import {
  bibleRequest,
  responseArray,
  responseObject
} from '../bible/api.js';

import {
  BIBLE_TRANSLATIONS
} from '../bible/translations.js';

import {
  getSupabase,
  readCachedAuthSession
} from '../supabase.js';

import {
  escapeHTML,
  toast,
  friendlyAuthError,
  syncThemeLogos,
  markPageHydrated
} from '../helpers.js';

import {
  getStudyDetails,
  getLagosDate
} from '../bible/reading-plan.js';
import { initDailyStudy as initDailyStudyContent, getCurrentPassage as getContentPassage, getCurrentUser as getContentUser, refreshDailyStudy as refreshStudyContent } from '../features/daily-study.js?v=20261214-admin-authored-study-5';


/* =========================================================
   STATE
   ========================================================= */

let currentPassage = null;
let currentUser = null;
let loadingStudy = false;


/* =========================================================
   READING PLAN DETAILS
   ========================================================= */

function getCurrentStudy() {
  const params = new URLSearchParams(window.location.search);
  let details;

  if (!params.has('m') && !params.has('d')) {
    const today = getLagosDate();
    details = today.year === 2027
      ? getStudyDetails(`?m=${today.month - 1}&d=${today.day}`)
      : getStudyDetails();
  } else {
    // Use the exact month/day selected on the reading-plan page.
    details = getStudyDetails(window.location.search);
  }

  return {
    ...details,
    chapter: details.chapter || 'Genesis 1',
    studyDate: details.studyDate || ''
  };
}

/* =========================================================
   SUPABASE USER
   ========================================================= */

async function requireUser() {

  const sb = await getSupabase();

  const { data, error } = await sb.auth.getSession();

  if (error) throw error;

  const user = data?.session?.user || null;

  if (!user) {
    throw new Error('Please log in to continue.');
  }

  currentUser = user;

  return {
    sb,
    user
  };

}


/* =========================================================
   INITIALISE DAILY STUDY PAGE
   ========================================================= */

export function initDailyStudy() {
  if (!document.getElementById('dailyChapterOverview')) return;
  initDailyStudyContent();
}


/* =========================================================
   PUBLIC API
   ========================================================= */

export function getCurrentPassage() { return getContentPassage(); }
export function getCurrentUser() { return getContentUser(); }
export function refreshDailyStudy() { return refreshStudyContent(); }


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

  if (readCachedAuthSession()?.user) {
    markPageHydrated();
  }

  getSupabase().then(async sb => {
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    if (!data?.session?.user) {
      window.location.replace('../auth/login.html');
      return;
    }
    markPageHydrated();
  }).catch(error => {
    console.error('Member page session:', error);
    markPageHydrated();
    toast(friendlyAuthError(error));
  });
}


import { createBibleReader } from '../bible/reader.js?v=20261214-reader-translation-selection-preserve-1';
setupPageShell();
const dailyQuizLink = document.getElementById('dailyQuizLink');
if (dailyQuizLink) {
  const details = getCurrentStudy();
  dailyQuizLink.href = `quiz.html?m=${details.mi}&d=${details.d}`;
}
const reader = createBibleReader({
  getDailyChapter: () => {
    // Resolve directly from the selected plan date so the reader never
    // falls back to Genesis 1 while the chapter data is still loading.
    const assignedReference = getCurrentStudy().chapter;
    const passage = getCurrentPassage();
    const ref = passage?.reference || assignedReference || 'Genesis 1';
    const match = String(ref).match(/^(.+?)\s+(\d+)$/);
    return match
      ? { bookName: match[1], chapterNumber: match[2] }
      : { bookName: 'Genesis', chapterNumber: '1' };
  }
});
reader.init();
initDailyStudy();


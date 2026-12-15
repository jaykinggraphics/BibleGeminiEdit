
/* =========================================================
   DAILY WORD — SESSION MODULE
   File: js/auth/session.js
   ========================================================= */

import { getSupabase } from '../supabase.js';
import { friendlyAuthError, toast } from '../helpers.js';


/* =========================================================
   SHARED AUTHENTICATED USER
   ========================================================= */

let currentUser = null;

export function getCurrentUser() {
  return currentUser;
}

export function setCurrentUser(user) {
  currentUser = user || null;
}


/* =========================================================
   SESSION SETTINGS
   ========================================================= */

const IDLE_LIMIT_MS = 3 * 60 * 60 * 1000;
const IDLE_KEY = 'dw-last-activity';

let idleTimer = null;
let idleListenersStarted = false;

let activeSupabase = null;
let activeLoginUrl = null;


/* =========================================================
   SESSION ACTIVITY
   ========================================================= */

function getLastActivity() {

  const stored = Number(
    localStorage.getItem(IDLE_KEY)
  );

  return Number.isFinite(stored) && stored > 0
    ? stored
    : null;

}


function updateLastActivity() {

  localStorage.setItem(
    IDLE_KEY,
    String(Date.now())
  );

}


/* =========================================================
   EXPIRE SESSION
   ========================================================= */

async function expireSession() {

  clearTimeout(idleTimer);

  idleTimer = null;

  localStorage.removeItem(IDLE_KEY);

  currentUser = null;

  try {

    if (activeSupabase) {
      await activeSupabase.auth.signOut();
    }

  } catch (error) {

    console.error(
      'Session expiration error:',
      error
    );

  }

  if (activeLoginUrl) {

    location.replace(
      activeLoginUrl()
    );

  }

}


/* =========================================================
   RESET INACTIVITY TIMER
   ========================================================= */

function resetIdleTimer() {

  clearTimeout(idleTimer);

  const lastActivity = getLastActivity();

  if (!lastActivity) {

    updateLastActivity();

    idleTimer = setTimeout(
      expireSession,
      IDLE_LIMIT_MS
    );

    return;

  }


  const elapsed = Date.now() - lastActivity;

  const remaining = IDLE_LIMIT_MS - elapsed;


  if (remaining <= 0) {

    expireSession();

    return;

  }


  idleTimer = setTimeout(
    expireSession,
    remaining
  );

}


/* =========================================================
   RECORD USER ACTIVITY
   ========================================================= */

function markActivity() {

  if (!activeSupabase || !currentUser) return;

  updateLastActivity();

  resetIdleTimer();

}


/* =========================================================
   START INACTIVITY SESSION TIMEOUT
   ========================================================= */

export function startIdleTimeout(sb, url) {

  activeSupabase = sb;

  activeLoginUrl = () => url('login');


  /* If no activity timestamp exists, start a fresh one */

  if (!getLastActivity()) {
    updateLastActivity();
  }


  /* Register activity listeners only once */

  if (!idleListenersStarted) {

    const activityEvents = [
      'click',
      'keydown',
      'mousemove',
      'scroll',
      'touchstart'
    ];


    activityEvents.forEach(type => {

      document.addEventListener(
        type,
        markActivity,
        { passive: true }
      );

    });


    /* Synchronise activity across browser tabs */

    window.addEventListener('storage', event => {

      if (event.key === IDLE_KEY) {
        resetIdleTimer();
      }

    });


    idleListenersStarted = true;

  }


  resetIdleTimer();

}


/* =========================================================
   LOG OUT
   ========================================================= */

export async function performLogout(url) {

  try {

    const sb = await getSupabase();

    const { error } = await sb.auth.signOut();

    if (error) {
      throw error;
    }


    clearTimeout(idleTimer);

    idleTimer = null;

    localStorage.removeItem(IDLE_KEY);

    currentUser = null;

    location.replace(url('home'));


  } catch (error) {

    console.error(
      'Logout error:',
      error
    );

    toast(
      friendlyAuthError(error)
    );

  }

}


/* =========================================================
   SESSION CHECK AND PAGE PROTECTION
   ========================================================= */

export async function checkAuthentication({

  page,

  url,

  onPublicSession,

  onAuthenticated

}) {

  const isPublic =
    page === 'landing' ||
    page === 'community';

  const isAuthPage =
    ['login', 'register', 'verify'].includes(page);


  try {

    const sb = await getSupabase();

    const { data, error } = await sb.auth.getSession();

    if (error) {
      throw error;
    }


    const session = data.session;

    currentUser = session?.user || null;


    /* =====================================================
       PUBLIC PAGES
       ===================================================== */

    if (isPublic) {

      if (session) {
        startIdleTimeout(sb, url);
      }


      if (typeof onPublicSession === 'function') {

        await onPublicSession({
          sb,
          session,
          user: currentUser
        });

      }

      return;

    }


    /* =====================================================
       AUTHENTICATION PAGES
       ===================================================== */

    if (isAuthPage) {

      if (session) {

        location.replace(
          url('dashboard')
        );

        return;

      }

      return;

    }


    /* =====================================================
       PROTECTED PAGES
       ===================================================== */

    if (!session) {

      currentUser = null;

      localStorage.removeItem(IDLE_KEY);

      location.replace(
        url('login')
      );

      return;

    }


    /* Start inactivity tracking */

    startIdleTimeout(sb, url);


    /* Run authenticated page callback */

    if (typeof onAuthenticated === 'function') {

      await onAuthenticated({
        sb,
        session,
        user: currentUser
      });

    }


  } catch (error) {

    console.error(
      'Authentication check failed:',
      error
    );


    toast(
      'Unable to verify your session. Please try again.'
    );

  }

}

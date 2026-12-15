
/* =========================================================
   DAILY WORD — SHARED HELPER FUNCTIONS
   File: js/helpers.js
   ========================================================= */


/* =========================================================
   HTML TEXT ESCAPING
   ========================================================= */

export function escapeHTML(value) {

  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);

}


/* =========================================================
   HTML ATTRIBUTE ESCAPING
   ========================================================= */

export function escapeAttribute(value) {

  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);

}


/* =========================================================
   TOAST NOTIFICATIONS
   Preserves the existing Daily Word notification style.
   ========================================================= */

export function toast(message) {

  const el = document.createElement('div');

  el.className = 'toast';
  el.textContent = message;

  document.body.appendChild(el);

  setTimeout(() => {
    el.classList.add('visible');
  }, 20);

  setTimeout(() => {

    el.classList.remove('visible');

    setTimeout(() => {
      el.remove();
    }, 300);

  }, 3200);

}


/* =========================================================
   GLOBAL MESSAGE PREVIEW
   Preserves the existing previewMessage function.
   ========================================================= */

window.previewMessage = message => toast(message);


/* =========================================================
   FRIENDLY AUTHENTICATION ERROR MESSAGES
   Preserves the existing error messages.
   ========================================================= */

export function friendlyAuthError(error) {

  const message = (error?.message || '').toLowerCase();

  if (message.includes('invalid login credentials')) {
    return 'The email address or password is incorrect.';
  }

  if (message.includes('user already registered')) {
    return 'An account with this email address already exists.';
  }

  if (message.includes('password should be at least')) {
    return 'Your password must contain at least 6 characters.';
  }

  if (
    message.includes('username') ||
    message.includes('duplicate key')
  ) {
    return 'This username may already be taken. Please choose another one.';
  }

  if (message.includes('email not confirmed')) {
    return 'Please verify your email address using the six-digit code we sent you.';
  }

  if (
    message.includes('token has expired') ||
    message.includes('otp expired')
  ) {
    return 'This verification code has expired. Request a new code and try again.';
  }

  if (
    message.includes('invalid') &&
    message.includes('otp')
  ) {
    return 'The verification code is incorrect. Check the code and try again.';
  }

  if (message.includes('network')) {
    return 'A network error occurred. Check your internet connection and try again.';
  }

  return error?.message || 'Something went wrong. Please try again.';

}

export function readPageCache(namespace, scope = 'public') {
  try {
    const raw = localStorage.getItem(`dw-cache:${namespace}:${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writePageCache(namespace, scope = 'public', data) {
  try {
    localStorage.setItem(
      `dw-cache:${namespace}:${scope}`,
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function syncThemeLogos(theme = document.documentElement.dataset.theme || 'light') {
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  const logoSrc = theme === 'dark' ? '../assets/logo1.png' : '../assets/logo2.png';
  document.querySelectorAll('[data-theme-logo]').forEach(img => {
    if (img.getAttribute('src') !== logoSrc) {
      img.src = logoSrc;
    }
  });
  document.documentElement.classList.remove('dw-logo-pending');
}

export function markPageHydrated() {
  syncThemeLogos();
  document.documentElement.classList.remove('dw-hydrating', 'dw-logo-pending');
}


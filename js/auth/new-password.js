import { getSupabase } from '../supabase.js';

const $ = id => document.getElementById(id);

function applyTheme() {
  const theme = localStorage.getItem('dw-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-theme-logo]').forEach(img => {
    img.src = theme === 'dark' ? '../assets/logo1.png' : '../assets/logo2.png';
  });
}
function showError(text) {
  const el = $('newPasswordMessage');
  el.hidden = false;
  el.textContent = text;
  el.className = 'auth-message error';
}
$('themeToggle')?.addEventListener('click', () => {
  const next = (localStorage.getItem('dw-theme') || 'light') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('dw-theme', next);
  applyTheme();
});
applyTheme();

const eyeIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeOffIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a14.7 14.7 0 0 1-3.1 3.9"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.8 10.8 0 0 0 4.1-.8"/></svg>';

document.querySelectorAll('[data-toggle-password]').forEach(button => {
  const icon = button.querySelector('.password-toggle-icons');

  button.addEventListener('click', () => {
    const input = $(button.dataset.togglePassword);
    if (!input || !icon) return;

    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    icon.innerHTML = showing ? eyeOffIcon : eyeIcon;
    button.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(showing));
  });
});

const sb = await getSupabase();
const recoveryVerified = sessionStorage.getItem('dw-password-recovery-verified') === 'true';
const { data: { session } } = await sb.auth.getSession();

if (!recoveryVerified || !session?.user) {
  window.location.replace('reset-password.html');
}

$('newPasswordForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('newPassword').value;
  const confirm = $('confirmNewPassword').value;
  if (password.length < 6) {
    showError('Your password must contain at least 6 characters.');
    return;
  }
  if (password !== confirm) {
    showError('Your passwords do not match. Please check and try again.');
    $('confirmNewPassword').focus();
    return;
  }

  const button = $('saveNewPassword');
  $('newPasswordMessage').hidden = true;
  button.disabled = true;
  button.textContent = 'Updating password...';

  try {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    sessionStorage.removeItem('dw-password-recovery-verified');
    sessionStorage.removeItem('dw-recovery-email');
    $('passwordSuccessModal').hidden = false;
  } catch (error) {
    console.error('New password update failed:', error);
    showError(error?.message || 'Your password could not be changed. Please try again.');
  } finally {
    button.disabled = false;
    button.textContent = 'Reset password';
  }
});

$('returnToLogin')?.addEventListener('click', async () => {
  await sb.auth.signOut({ scope: 'local' });
  window.location.replace('login.html');
});

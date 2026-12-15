import { getSupabase } from '../supabase.js';

const $ = id => document.getElementById(id);
const email = sessionStorage.getItem('dw-recovery-email');

function applyTheme() {
  const theme = localStorage.getItem('dw-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-theme-logo]').forEach(img => {
    img.src = theme === 'dark' ? '../assets/logo1.png' : '../assets/logo2.png';
  });
}
function showError(text) {
  const el = $('otpMessage');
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

if (!email) {
  window.location.replace('reset-password.html');
} else {
  $('recoveryEmailLabel').textContent = email;
}

const sb = await getSupabase();

$('otpForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!email) return;
  const token = $('recoveryOtp').value.trim();
  const button = $('verifyOtpButton');
  $('otpMessage').hidden = true;
  button.disabled = true;
  button.textContent = 'Verifying...';

  try {
    const { data, error } = await sb.auth.verifyOtp({
      email,
      token,
      type: 'recovery'
    });
    if (error) throw error;
    if (!data?.session) throw new Error('The code could not be verified. Please request a new code.');

    sessionStorage.setItem('dw-password-recovery-verified', 'true');
    window.location.replace('new-password.html');
  } catch (error) {
    console.error('Password recovery OTP verification failed:', error);
    showError(error?.message || 'That code is incorrect or has expired. Please try again.');
    $('recoveryOtp').select();
  } finally {
    button.disabled = false;
    button.textContent = 'Verify OTP';
  }
});

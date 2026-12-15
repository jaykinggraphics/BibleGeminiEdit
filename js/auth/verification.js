
/* =========================================================
   DAILY WORD — EMAIL VERIFICATION MODULE
   File: js/auth/verification.js
   ========================================================= */

import { getSupabase } from '../supabase.js';
import { friendlyAuthError } from '../helpers.js';

const IDLE_KEY = 'dw-last-activity';

function applyVerificationTheme() {
  const theme = localStorage.getItem('dw-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-theme-logo]').forEach(img => {
    img.src = theme === 'dark' ? '../assets/logo1.png' : '../assets/logo2.png';
  });
}

document.getElementById('themeToggle')?.addEventListener('click', () => {
  const next = (localStorage.getItem('dw-theme') || 'light') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('dw-theme', next);
  applyVerificationTheme();
});
applyVerificationTheme();
const PROFILE_BUCKET = 'profile-pictures';

let registeredEmail = '';


/* =========================================================
   MESSAGES
   ========================================================= */

function showVerifyMessage(message, isError = true) {
  const box = document.getElementById('verifyMessage');

  if (!box) return;

  box.hidden = false;
  box.textContent = message;

  box.classList.toggle('error', isError);
  box.classList.toggle('success', !isError);
}


/* =========================================================
   BUTTON STATE
   ========================================================= */

function setVerifyButtonState(
  button,
  loading,
  text = 'Confirm'
) {
  if (!button) return;

  button.disabled = loading;
  button.textContent = loading ? 'Please wait...' : text;
}


/* =========================================================
   RESTORE PENDING PROFILE
   ========================================================= */

function getPendingProfile() {
  try {
    const saved = sessionStorage.getItem(
      'dw-pending-profile'
    );

    return saved ? JSON.parse(saved) : null;

  } catch (error) {
    console.error(
      'Unable to restore pending profile:',
      error
    );

    return null;
  }
}


/* =========================================================
   GET REGISTERED EMAIL
   ========================================================= */

function getRegisteredEmail() {
  const pendingProfile = getPendingProfile();

  const emailFromProfile =
    pendingProfile?.email || '';

  const emailFromStorage =
    sessionStorage.getItem('dw-pending-email') || '';

  const params = new URLSearchParams(
    window.location.search
  );

  const emailFromUrl =
    params.get('email') || '';

  // Prefer the email saved with the registration profile.
  const email =
    emailFromProfile ||
    emailFromStorage ||
    emailFromUrl;

  return String(email).trim().toLowerCase();
}


/* =========================================================
   CONVERT SAVED IMAGE TO FILE
   ========================================================= */

async function dataUrlToFile(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return null;
  }

  const response = await fetch(dataUrl);

  if (!response.ok) {
    throw new Error(
      'Unable to restore your saved profile picture.'
    );
  }

  const blob = await response.blob();

  const extension = blob.type.split('/')[1] || 'jpg';

  return new File(
    [blob],
    `profile-picture.${extension}`,
    { type: blob.type }
  );
}


/* =========================================================
   UPLOAD PROFILE PICTURE
   ========================================================= */

async function uploadProfilePicture(
  sb,
  userId,
  imageData
) {
  if (!imageData) return null;

  const file = await dataUrlToFile(imageData);

  if (!file) return null;

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp'
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error(
      'The saved profile picture has an unsupported format.'
    );
  }

  if (file.size > 2 * 1024 * 1024) {
    throw new Error(
      'Your profile picture exceeds the 2MB limit.'
    );
  }

  const extension =
    file.type === 'image/png'
      ? 'png'
      : file.type === 'image/webp'
        ? 'webp'
        : 'jpg';

  const filePath =
    `${userId}/profile-${Date.now()}.${extension}`;

  const { error } = await sb.storage
    .from(PROFILE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type
    });

  if (error) throw error;

  const { data } = sb.storage
    .from(PROFILE_BUCKET)
    .getPublicUrl(filePath);

  return data.publicUrl;
}


/* =========================================================
   SAVE USER PROFILE
   ========================================================= */

async function saveUserProfile(
  sb,
  user,
  pendingProfile
) {
  if (!user?.id) {
    throw new Error(
      'Your account could not be identified.'
    );
  }

  if (
    pendingProfile?.user_id &&
    pendingProfile.user_id !== user.id
  ) {
    throw new Error(
      'The saved registration information does not match this account.'
    );
  }

  const firstName =
    pendingProfile?.first_name ||
    user.user_metadata?.first_name ||
    '';

  const lastName =
    pendingProfile?.last_name ||
    user.user_metadata?.last_name ||
    '';

  const username =
    pendingProfile?.username ||
    user.user_metadata?.username ||
    '';

  const fullName =
    pendingProfile?.full_name ||
    user.user_metadata?.full_name ||
    `${firstName} ${lastName}`.trim();

  const age = Number(pendingProfile?.age);

  if (!firstName || !lastName || !username) {
    throw new Error(
      'Some registration information is missing. Please contact support.'
    );
  }

  if (!Number.isInteger(age) || age < 1 || age > 120) {
    throw new Error(
      'Your saved age information is missing or invalid.'
    );
  }

  // Upload the optional profile picture.
  const avatarUrl = await uploadProfilePicture(
    sb,
    user.id,
    pendingProfile?.avatar_data
  );

  // Public profile: age is not included.
  const profileData = {
    id: user.id,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    username,
    updated_at: new Date().toISOString()
  };

  if (avatarUrl) {
    profileData.avatar_url = avatarUrl;
  }

  const { error: profileError } = await sb
    .from('profiles')
    .upsert(profileData, {
      onConflict: 'id'
    });

  if (profileError) throw profileError;

  // Private profile: age is accessible only to its owner.
  const { error: privateProfileError } = await sb
    .from('private_profiles')
    .upsert(
      {
        id: user.id,
        age,
        phone_number: pendingProfile?.phone_number || user.user_metadata?.phone_number || null,
        updated_at: new Date().toISOString()
      },
      {
        onConflict: 'id'
      }
    );

  if (privateProfileError) {
    throw privateProfileError;
  }

  return true;
}


/* =========================================================
   COMPLETE PROFILE AFTER VERIFICATION
   ========================================================= */

async function completeProfile(
  sb,
  user,
  button
) {
  const pendingProfile = getPendingProfile();

  if (!pendingProfile) {
    throw new Error(
      'Your registration information could not be found. Please contact support.'
    );
  }

  await saveUserProfile(
    sb,
    user,
    pendingProfile
  );

  // Clear pending information only after profile saving succeeds.
  sessionStorage.removeItem('dw-pending-profile');
  sessionStorage.removeItem('dw-pending-email');

  localStorage.setItem(
    IDLE_KEY,
    String(Date.now())
  );

  // Show a branded success popup before automatically opening the dashboard.
  const successModal = document.getElementById('verificationSuccessModal');

  if (successModal) {
    successModal.hidden = false;
    successModal.style.display = 'flex';
  } else {
    showVerifyMessage(
      'Your account has been verified successfully. Redirecting to your dashboard...',
      false
    );
  }

  setVerifyButtonState(
    button,
    true,
    'Verified'
  );

  window.setTimeout(() => {
    const next = new URLSearchParams(window.location.search).get('next');
    window.location.replace(next === 'community' ? '../pages/community.html' : '../pages/dashboard.html');
  }, 2000);
}


/* =========================================================
   VERIFY SIX-DIGIT EMAIL OTP
   ========================================================= */

export async function handleOtpVerification(event) {
  event.preventDefault();

  const button = document.getElementById(
    'verifySubmit'
  );

  const token = String(
    document.getElementById('otpCode')?.value || ''
  ).trim();

  if (!registeredEmail) {
    showVerifyMessage(
      'Your registered email could not be retrieved. Please return to registration and try again.'
    );

    return;
  }

  if (!/^[0-9]{6}$/.test(token)) {
    showVerifyMessage(
      'Enter the six-digit verification code.'
    );

    return;
  }

  setVerifyButtonState(button, true);

  try {
    const sb = await getSupabase();

    // If OTP was already verified but profile setup failed,
    // allow the user to retry profile completion.
    const {
      data: existingSession,
      error: sessionError
    } = await sb.auth.getSession();

    if (sessionError) throw sessionError;

    if (existingSession?.session?.user) {
      const sessionUser = existingSession.session.user;

      if (
        sessionUser.email?.toLowerCase() !== registeredEmail
      ) {
        throw new Error(
          'The signed-in account does not match the registered email address.'
        );
      }

      await completeProfile(
        sb,
        sessionUser,
        button
      );

      return;
    }

    const { data, error } = await sb.auth.verifyOtp({
      email: registeredEmail,
      token,
      type: 'signup'
    });

    if (error) throw error;

    if (!data.session || !data.user) {
      throw new Error(
        'Verification was successful, but no login session was created. Please log in.'
      );
    }

    await completeProfile(
      sb,
      data.user,
      button
    );

  } catch (error) {
    console.error(
      'Email verification error:',
      error
    );

    showVerifyMessage(
      friendlyAuthError(error) ||
      error.message ||
      'Unable to verify your email. Please try again.'
    );

    setVerifyButtonState(
      button,
      false,
      'Confirm'
    );
  }
}


/* =========================================================
   RESEND EMAIL VERIFICATION CODE
   ========================================================= */

export async function handleResendCode() {
  const button = document.getElementById('resendCode');

  if (!registeredEmail) {
    showVerifyMessage(
      'Your registered email could not be retrieved. Please return to registration and try again.'
    );

    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Sending...';
  }

  try {
    const sb = await getSupabase();

    const { error } = await sb.auth.resend({
      type: 'signup',
      email: registeredEmail
    });

    if (error) throw error;

    showVerifyMessage(
      'A new verification code has been sent to your registered email address. Check your inbox.',
      false
    );

  } catch (error) {
    console.error(
      'Resend verification error:',
      error
    );

    showVerifyMessage(
      friendlyAuthError(error) ||
      error.message ||
      'Unable to resend the verification code. Please try again.'
    );

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Resend code';
    }
  }
}


/* =========================================================
   INITIALISE VERIFICATION PAGE
   ========================================================= */

export function initVerification() {
  const form = document.getElementById('verifyForm');
  const resendButton = document.getElementById('resendCode');
  const otpInput = document.getElementById('otpCode');
  const emailDisplay = document.getElementById(
    'verifyEmailDisplay'
  );

  if (!form) return;

  // Retrieve the original email from registration.
  registeredEmail = getRegisteredEmail();

  // Display the email without providing an editable field.
  if (emailDisplay) {
    emailDisplay.textContent = registeredEmail ||
      'Registered email unavailable';
  }

  if (!registeredEmail) {
    showVerifyMessage(
      'Your registered email could not be retrieved. Please return to registration and try again.'
    );
  }

  form.addEventListener(
    'submit',
    handleOtpVerification
  );

  if (resendButton) {
    resendButton.addEventListener(
      'click',
      handleResendCode
    );
  }

  if (otpInput) {
    otpInput.addEventListener('input', () => {
      otpInput.value = otpInput.value
        .replace(/\D/g, '')
        .slice(0, 6);
    });
  }
}


/* =========================================================
   START VERIFICATION MODULE
   ========================================================= */

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    initVerification
  );
} else {
  initVerification();
}

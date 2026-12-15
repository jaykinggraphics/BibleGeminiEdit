
/* =========================================================
   DAILY WORD — PROFILE
   File: js/features/profile.js
   ========================================================= */

import { getSupabase } from '../supabase.js';

import {
  toast,
  friendlyAuthError
} from '../helpers.js';


/* =========================================================
   HELPERS
   ========================================================= */

function getElement(id) {
  return document.getElementById(id);
}


async function getProfileUser() {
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
   LOAD PROFILE DETAILS
   ========================================================= */

export async function loadProfileDetails() {
  try {
    const {
      sb,
      user
    } = await getProfileUser();

    const {
      data,
      error
    } = await sb
      .from('profiles')
      .select('full_name,username,avatar_url,created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (error) throw error;

    const fullName =
      getElement('profileFullName');

    const username =
      getElement('profileUsername');

    const email =
      getElement('profileEmail');

    const avatar =
      getElement('profileAvatar');

    const createdAt =
      getElement('profileCreatedAt');


    if (fullName) {
      fullName.value =
        data?.full_name ||
        user.user_metadata?.full_name ||
        '';
    }

    if (username) {
      username.value =
        data?.username ||
        user.user_metadata?.username ||
        '';
    }

    if (email) {
      email.value = user.email || '';
    }

    if (avatar) {
      const avatarUrl = data?.avatar_url || '';

      if (avatar.tagName === 'IMG') {
        if (avatarUrl) {
          avatar.src = avatarUrl;
          avatar.hidden = false;
        } else {
          avatar.removeAttribute('src');
          avatar.hidden = true;
        }
      } else if (avatarUrl) {
        avatar.style.backgroundImage =
          `url("${avatarUrl.replace(/["\\]/g, '')}")`;
      }
    }

    if (createdAt && data?.created_at) {
      createdAt.textContent =
        new Date(data.created_at).toLocaleDateString(
          undefined,
          {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          }
        );
    }

    return data;

  } catch (error) {
    console.error('Profile loading:', error);

    toast(friendlyAuthError(error));

    return null;
  }
}


/* =========================================================
   SAVE PROFILE DETAILS
   ========================================================= */

export async function saveProfileDetails(event) {
  if (event) event.preventDefault();

  const button = getElement('saveProfile');

  const fullName =
    getElement('profileFullName')?.value.trim() || '';

  const username =
    getElement('profileUsername')?.value.trim() || '';

  if (!fullName || !username) {
    toast('Please enter your full name and username.');
    return;
  }

  /*
    Accept uppercase and lowercase letters, numbers,
    full stops, underscores, @ and hyphens.

    The stored username is canonicalised to lowercase.
  */

  if (
    username.length < 3 ||
    username.length > 30 ||
    !/^[A-Za-z0-9._@-]+$/.test(username)
  ) {
    toast(
      'Username must be 3–30 characters and can contain letters, numbers, dots, underscores, @ and hyphens.'
    );

    return;
  }

  const canonicalUsername = username.toLowerCase();

  if (button) {
    button.disabled = true;
    button.textContent = 'Saving...';
  }

  try {
    const {
      sb,
      user
    } = await getProfileUser();

    /*
      Check whether another profile already uses this username.
    */

    const {
      data: existing,
      error: checkError
    } = await sb
      .from('profiles')
      .select('id')
      .eq('username', canonicalUsername)
      .neq('id', user.id)
      .maybeSingle();

    if (checkError) throw checkError;

    if (existing) {
      toast('That username is already taken. Please choose another.');
      return;
    }

    const {
      error
    } = await sb
      .from('profiles')
      .upsert({

        id: user.id,

        full_name: fullName,

        username: canonicalUsername,

        updated_at: new Date().toISOString()

      }, {
        onConflict: 'id'
      });

    if (error) throw error;

    toast('Your profile has been updated successfully.');

    const usernameInput = getElement('profileUsername');

    if (usernameInput) {
      usernameInput.value = canonicalUsername;
    }

    await loadProfileDetails();

  } catch (error) {
    console.error('Profile update:', error);

    toast(friendlyAuthError(error));

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Save changes';
    }
  }
}


/* =========================================================
   INITIALISE PROFILE
   ========================================================= */

export function initProfile() {
  const form = getElement('profileForm');

  const button = getElement('saveProfile');

  if (form && !form.dataset.profileBound) {
    form.dataset.profileBound = 'true';

    form.addEventListener('submit', saveProfileDetails);
  }

  if (
    button &&
    button.tagName !== 'BUTTON' ||
    button?.type !== 'submit'
  ) {
    if (button && !button.dataset.profileBound) {
      button.dataset.profileBound = 'true';

      button.addEventListener('click', saveProfileDetails);
    }
  }

  if (
    getElement('profileFullName') ||
    getElement('profileUsername')
  ) {
    loadProfileDetails();
  }
}

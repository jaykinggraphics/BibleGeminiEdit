
/* =========================================================
   DAILY WORD — REGISTRATION MODULE
   File: js/auth/register.js
   ========================================================= */

import { getSupabase } from '../supabase.js';
import { friendlyAuthError } from '../helpers.js';

const IDLE_KEY = 'dw-last-activity';
const PROFILE_BUCKET = 'profile-pictures';
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

let selectedProfilePicture = null;
let selectedProfilePictureReady = Promise.resolve();
const REGISTER_PHOTO_DRAFT_KEY = 'dw-register-photo-draft';
let suggestionRequest = 0;
let phoneInput = null;
let phoneWidget = null;


/* =========================================================
   ELEMENTS
   ========================================================= */

const getElement = (id) => document.getElementById(id);


/* =========================================================
   MESSAGES
   ========================================================= */

function showRegisterMessage(message, isError = true) {
  const box = getElement('authMessage');

  if (!box) return;

  box.hidden = false;
  box.textContent = message;

  box.classList.toggle('error', isError);
  box.classList.toggle('success', !isError);
}

function clearRegisterMessage() {
  const box = getElement('authMessage');

  if (!box) return;

  box.hidden = true;
  box.textContent = '';
  box.classList.remove('error', 'success');
}


/* =========================================================
   BUTTON STATE
   ========================================================= */

function setButtonState(loading) {
  const button = getElement('authSubmit');

  if (!button) return;

  button.disabled = loading;
  button.textContent = loading
    ? 'Creating account...'
    : 'Create account';
}


/* =========================================================
   USERNAME VALIDATION
   ========================================================= */

export function validateUsername(value, email = '') {
  const username = String(value || '').trim();

  if (username.length < 3) {
    return {
      valid: false,
      message: 'Your username must contain at least 3 characters.'
    };
  }

  if (username.length > 30) {
    return {
      valid: false,
      message: 'Your username cannot exceed 30 characters.'
    };
  }

  if (!/^[A-Za-z0-9._@-]+$/.test(username)) {
    return {
      valid: false,
      message:
        'Use letters, numbers, periods, underscores, @ signs and hyphens only.'
    };
  }

  // A user's complete email address cannot be their username.
  if (
    email &&
    username.toLowerCase() === email.trim().toLowerCase()
  ) {
    return {
      valid: false,
      message:
        'You cannot use your email address as your username. Please choose a different username.'
    };
  }

  return {
    valid: true,
    username
  };
}


/* =========================================================
   USERNAME AVAILABILITY
   ========================================================= */

async function isUsernameAvailable(sb, username) {
  const { data, error } = await sb.rpc(
    'is_username_available',
    {
      candidate_username: username
    }
  );

  if (error) {
    console.error('Username availability error:', error);

    throw new Error(
      'Unable to check username availability. Please try again.'
    );
  }

  return data === true;
}


async function isEmailAvailable(sb, email) {
  const { data, error } = await sb.rpc('is_email_available', {
    candidate_email: email
  });
  if (error) {
    console.error('Email availability error:', error);
    throw new Error('Unable to check email availability. Please try again.');
  }
  return data === true;
}


/* =========================================================
   USERNAME SUGGESTIONS
   ========================================================= */

function cleanUsernamePart(value) {
  return String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '');
}

function createUsernameCandidates(firstName, lastName) {
  const first = cleanUsernamePart(firstName);
  const last = cleanUsernamePart(lastName);

  if (!first || !last) return [];

  const base = `${first}${last}`;
  const firstInitial = first.charAt(0);
  const lastInitial = last.charAt(0);

  const candidates = [
    `${first}.${last}`,
    `${first}${last}`,
    `${first}_${last}`,
    `${first}-${last}`,
    `${firstInitial}${last}`,
    `${first}${lastInitial}`,
    `${first}.${last}01`,
    `${first}_${last}01`,
    `${base}01`,
    `${base}2027`,
    `${first}${last}365`,
    `${first}.${last}2027`,
    `${first}_${last}2027`
  ];

  for (let number = 1; number <= 30; number++) {
    candidates.push(`${base}${number}`);
  }

  const uniqueCandidates = [];
  const seen = new Set();

  for (const candidate of candidates) {
    const shortened = candidate.slice(0, 30);

    if (
      shortened.length < 3 ||
      !/^[A-Za-z0-9._@-]+$/.test(shortened)
    ) {
      continue;
    }

    const comparison = shortened.toLowerCase();

    if (seen.has(comparison)) continue;

    seen.add(comparison);
    uniqueCandidates.push(shortened);
  }

  return uniqueCandidates;
}


function renderUsernameSuggestions(usernames) {
  const wrapper = getElement('usernameSuggestions');
  const list = getElement('usernameSuggestionList');
  const status = getElement('usernameSuggestionStatus');

  if (!wrapper || !list) return;

  wrapper.hidden = false;
  list.replaceChildren();

  if (usernames.length === 0) {
    if (status) {
      status.textContent =
        'No available suggestions were found. You can enter your own username.';
    }

    return;
  }

  usernames.forEach(username => {
    const button = document.createElement('button');

    button.type = 'button';
    button.className = 'username-suggestion';
    button.textContent = username;

    button.addEventListener('click', () => {
      const input = getElement('authUsername');

      if (!input) return;

      input.value = username;

      input.dispatchEvent(
        new Event('input', { bubbles: true })
      );

      clearRegisterMessage();
    });

    list.appendChild(button);
  });

  if (status) {
    status.textContent =
      'Select a suggestion or type a username of your choice.';
  }
}


async function generateUsernameSuggestions() {
  const firstName =
    getElement('authFirstName')?.value.trim() || '';

  const lastName =
    getElement('authLastName')?.value.trim() || '';

  const wrapper = getElement('usernameSuggestions');
  const status = getElement('usernameSuggestionStatus');

  const requestId = ++suggestionRequest;

  if (!firstName || !lastName) {
    if (wrapper) wrapper.hidden = true;
    return;
  }

  if (wrapper) wrapper.hidden = false;

  if (status) {
    status.textContent = 'Checking available usernames...';
  }

  try {
    const sb = await getSupabase();

    const candidates = createUsernameCandidates(
      firstName,
      lastName
    );

    const available = [];

    for (const candidate of candidates) {
      if (requestId !== suggestionRequest) return;

      const isAvailable = await isUsernameAvailable(
        sb,
        candidate
      );

      if (isAvailable) {
        available.push(candidate);
      }

      if (available.length === 5) break;
    }

    if (requestId !== suggestionRequest) return;

    renderUsernameSuggestions(available);

  } catch (error) {
    console.error('Username suggestions error:', error);

    if (requestId === suggestionRequest && status) {
      status.textContent =
        'Unable to load suggestions. You can still type your own username.';
    }
  }
}


/* =========================================================
   PASSWORD VISIBILITY
   ========================================================= */

function initializePasswordToggle(buttonId, inputId, iconId) {
  const button = getElement(buttonId);
  const input = getElement(inputId);
  const icon = getElement(iconId);

  if (!button || !input || !icon) return;

  button.setAttribute('aria-label', 'Show password');
  button.setAttribute('aria-pressed', 'false');

  button.addEventListener('click', () => {
    const showing = input.type === 'password';

    input.type = showing ? 'text' : 'password';
    icon.innerHTML = showing ? "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m3 3 18 18\"/><path d=\"M10.6 10.6a2 2 0 0 0 2.8 2.8\"/><path d=\"M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a14.7 14.7 0 0 1-3.1 3.9\"/><path d=\"M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.8 10.8 0 0 0 4.1-.8\"/></svg>" : "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>";

    button.setAttribute(
      'aria-label',
      showing ? 'Hide password' : 'Show password'
    );

    button.setAttribute(
      'aria-pressed',
      String(showing)
    );});
}


/* =========================================================
   PROFILE PICTURE
   ========================================================= */

function initializeProfilePicture() {
  const picker=getElement('authProfilePicture');
  const avatar=getElement('registerAvatar');
  const avatarImage=getElement('registerAvatarImage');
  const placeholder=getElement('registerAvatarPlaceholder');
  const modal=getElement('registerPhotoModal');
  const choice=getElement('registerPhotoChoice');
  const viewer=getElement('registerPhotoViewer');
  const viewerImage=getElement('registerPhotoViewerImage');
  const editor=getElement('registerPhotoEditor');
  const cropWindow=getElement('registerPhotoCropWindow');
  const editorImage=getElement('registerPhotoEditorImage');
  const zoom=getElement('registerPhotoZoom');
  let sourceImage=null, baseScale=1, zoomValue=1, panX=0, panY=0, drag=null, editorUrl='', previewUrl='';
  const setAvatarPhotoVisible=(hasPhoto)=>{
    avatarImage.hidden=!hasPhoto;
    placeholder.hidden=hasPhoto;
    avatar.classList.toggle('has-photo',hasPhoto);
    if(hasPhoto) avatarImage.style.display='block';
    else avatarImage.style.removeProperty('display');
  };
  const showChoice=()=>{choice.hidden=false;editor.hidden=true;viewer.hidden=true;};
  const showEditor=()=>{choice.hidden=true;editor.hidden=false;viewer.hidden=true;};
  const showViewer=()=>{
    if(!avatarImage||avatarImage.hidden||!avatarImage.src)return;
    viewerImage.src=avatarImage.src;
    choice.hidden=true;editor.hidden=true;viewer.hidden=false;
  };
  const closeModal=()=>{
    modal.hidden=true;
    document.body.classList.remove('register-photo-modal-open');
    drag=null;
    if(editorUrl){URL.revokeObjectURL(editorUrl);editorUrl='';}
  };
  const openModal=()=>{
    modal.hidden=false;
    document.body.classList.add('register-photo-modal-open');
    showChoice();
  };
  avatar?.addEventListener('click',openModal);
  modal?.querySelectorAll('[data-register-photo-close]').forEach(el=>el.addEventListener('click',closeModal));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modal.hidden)closeModal();});

  getElement('registerUploadPhoto')?.addEventListener('click',()=>picker?.click());
  getElement('registerViewPhoto')?.addEventListener('click',showViewer);
  getElement('registerBackFromPhotoView')?.addEventListener('click',showChoice);
  getElement('registerRemovePhoto')?.addEventListener('click',()=>{
    selectedProfilePicture=null;
    picker.value='';
    setAvatarPhotoVisible(false);
    avatarImage.removeAttribute('src');
    selectedProfilePictureReady=Promise.resolve();
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}
    closeModal();
    clearRegisterMessage();
  });

  function drawEditor(){
    if(!sourceImage)return;
    const size=cropWindow.clientWidth;
    const width=sourceImage.naturalWidth,height=sourceImage.naturalHeight;
    baseScale=Math.max(size/width,size/height);
    const scale=baseScale*zoomValue;
    const renderedWidth=width*scale,renderedHeight=height*scale;
    // Pan is measured from the centred position. Allow equal movement in
    // both directions, but never far enough to expose an empty area.
    const maxPanX=Math.max(0,(renderedWidth-size)/2);
    const maxPanY=Math.max(0,(renderedHeight-size)/2);
    panX=Math.max(-maxPanX,Math.min(maxPanX,panX));
    panY=Math.max(-maxPanY,Math.min(maxPanY,panY));
    editorImage.style.width=renderedWidth+'px';editorImage.style.height=renderedHeight+'px';
    editorImage.style.left=((size-renderedWidth)/2+panX)+'px';
    editorImage.style.top=((size-renderedHeight)/2+panY)+'px';
  }
  function resetCrop(){zoomValue=1;panX=0;panY=0;zoom.value='1';drawEditor();}
  function openEditor(file){
    if(editorUrl)URL.revokeObjectURL(editorUrl);
    editorUrl=URL.createObjectURL(file);
    sourceImage=new Image();
    sourceImage.onload=()=>{showEditor();requestAnimationFrame(resetCrop);};
    sourceImage.onerror=()=>showRegisterMessage('This image could not be opened. Please choose another image.');
    sourceImage.src=editorUrl;editorImage.src=editorUrl;
  }
  picker?.addEventListener('change',event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      showRegisterMessage('Please upload a JPG, PNG or WEBP image.');picker.value='';return;
    }
    if(file.size>2*1024*1024){
      showRegisterMessage('Your profile picture must not exceed 2 MB.');picker.value='';return;
    }
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}
    openModal();openEditor(file);
  });
  zoom?.addEventListener('input',()=>{
    const previous=zoomValue;zoomValue=Number(zoom.value);
    const size=cropWindow.clientWidth;
    const oldScale=baseScale*previous,newScale=baseScale*zoomValue;
    const oldW=sourceImage.naturalWidth*oldScale,oldH=sourceImage.naturalHeight*oldScale;
    const oldX=(size-oldW)/2+panX,oldY=(size-oldH)/2+panY;
    const ratio=newScale/oldScale;
    const newW=sourceImage.naturalWidth*newScale,newH=sourceImage.naturalHeight*newScale;
    panX=(size/2-(size/2-oldX)*ratio)-(size-newW)/2;
    panY=(size/2-(size/2-oldY)*ratio)-(size-newH)/2;
    drawEditor();
  });
  getElement('registerResetPhotoCrop')?.addEventListener('click',resetCrop);
  getElement('registerCancelPhotoCrop')?.addEventListener('click',()=>{picker.value='';closeModal();});
  cropWindow?.addEventListener('pointerdown',event=>{
    if(!sourceImage)return;
    drag={x:event.clientX,y:event.clientY,panX,panY};
    cropWindow.setPointerCapture(event.pointerId);
  });
  cropWindow?.addEventListener('pointermove',event=>{
    if(!drag)return;
    panX=drag.panX+event.clientX-drag.x;panY=drag.panY+event.clientY-drag.y;drawEditor();
  });
  cropWindow?.addEventListener('pointerup',()=>{drag=null;});
  cropWindow?.addEventListener('pointercancel',()=>{drag=null;});
  getElement('registerApplyPhotoCrop')?.addEventListener('click',()=>{
    if(!sourceImage)return;
    const size=600,viewSize=cropWindow.clientWidth;
    const scale=Math.max(viewSize/sourceImage.naturalWidth,viewSize/sourceImage.naturalHeight)*zoomValue;
    const renderedWidth=sourceImage.naturalWidth*scale,renderedHeight=sourceImage.naturalHeight*scale;
    const x=(viewSize-renderedWidth)/2+panX,y=(viewSize-renderedHeight)/2+panY;
    const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(sourceImage,x*size/viewSize,y*size/viewSize,renderedWidth*size/viewSize,renderedHeight*size/viewSize);
    canvas.toBlob(blob=>{
      if(!blob){showRegisterMessage('Could not prepare this image. Please try again.');return;}
      selectedProfilePicture=new File([blob],'profile-picture.jpg',{type:'image/jpeg'});
      selectedProfilePictureReady=Promise.resolve();
      if(previewUrl)URL.revokeObjectURL(previewUrl);
      previewUrl=URL.createObjectURL(blob);
      avatarImage.src=previewUrl;
      setAvatarPhotoVisible(true);
      picker.value='';
      closeModal();
      clearRegisterMessage();
    },'image/jpeg',.92);
  });
  window.addEventListener('resize',()=>{if(!modal.hidden&&!editor.hidden)drawEditor();});
}
 
function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);

    reader.onerror = () => reject(
      new Error('Unable to process your profile picture.')
    );

    reader.readAsDataURL(file);
  });
}


/* =========================================================
   PROFILE PICTURE UPLOAD
   ========================================================= */

async function uploadProfilePicture(sb, userId, file) {
  if (!file) return null;

  const extension =
    file.name.split('.').pop()?.toLowerCase() || 'jpg';

  const filePath =
    `${userId}/profile-${Date.now()}.${extension}`;

  const { error: uploadError } = await sb.storage
    .from(PROFILE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = sb.storage
    .from(PROFILE_BUCKET)
    .getPublicUrl(filePath);

  return data.publicUrl;
}


/* =========================================================
   SAVE PUBLIC PROFILE AND PRIVATE AGE
   ========================================================= */

async function saveUserProfile(sb, user, profileData, pictureFile) {
  if (!user?.id) {
    throw new Error('Unable to identify your account.');
  }

  const firstName =
    profileData.first_name ||
    user.user_metadata?.first_name ||
    '';

  const lastName =
    profileData.last_name ||
    user.user_metadata?.last_name ||
    '';

  const username =
    profileData.username ||
    user.user_metadata?.username ||
    '';

  const fullName =
    profileData.full_name ||
    `${firstName} ${lastName}`.trim();

  const age = Number(profileData.age);

  if (!firstName || !lastName || !username) {
    throw new Error(
      'Some registration details are missing. Please try again.'
    );
  }

  if (!Number.isInteger(age) || age < 1 || age > 120) {
    throw new Error('Your age information is invalid.');
  }

  let avatarUrl = null;

  if (pictureFile) {
    avatarUrl = await uploadProfilePicture(
      sb,
      user.id,
      pictureFile
    );
  }

  const publicProfile = {
    id: user.id,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    username,
    updated_at: new Date().toISOString()
  };

  if (avatarUrl) {
    publicProfile.avatar_url = avatarUrl;
  }

  const { error: profileError } = await sb
    .from('profiles')
    .upsert(publicProfile, {
      onConflict: 'id'
    });

  if (profileError) {
    throw profileError;
  }

  const { error: privateProfileError } = await sb
    .from('private_profiles')
    .upsert(
      {
        id: user.id,
        age,
        phone_number: profileData.phone_number || user.user_metadata?.phone_number || null,
        updated_at: new Date().toISOString()
      },
      {
        onConflict: 'id'
      }
    );

  if (privateProfileError) {
    throw privateProfileError;
  }
}


/* =========================================================
   VALIDATE AND COLLECT FORM DATA
   ========================================================= */

function collectRegistrationData() {
  const firstName =
    getElement('authFirstName')?.value.trim() || '';

  const lastName =
    getElement('authLastName')?.value.trim() || '';

  const username =
    getElement('authUsername')?.value.trim() || '';

  const email =
    getElement('authEmail')?.value.trim().toLowerCase() || '';

  const ageValue = getElement('authAge')?.value.trim() || '';
  const phoneValue = getElement('authPhone')?.value.trim() || '';
  const phoneNumber = phoneWidget?.getNumber() || '';

  const password =
    getElement('authPassword')?.value || '';

  const confirmPassword =
    getElement('authConfirmPassword')?.value || '';

  if (
    !firstName ||
    !lastName ||
    !username ||
    !email ||
    !ageValue ||
    !phoneValue ||
    !password ||
    !confirmPassword
  ) {
    throw new Error(
      'Please complete all the required fields.'
    );
  }

  // Validate username against the email address.
  const usernameResult = validateUsername(username, email);

  if (!usernameResult.valid) {
    throw new Error(usernameResult.message);
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  if (!phoneWidget || !phoneWidget.isValidNumber()) {
    throw new Error('Please enter a valid phone number and select the correct country code.');
  }

  const age = Number(ageValue);

  if (!Number.isInteger(age) || age < 1 || age > 120) {
    throw new Error(
      'Please enter a valid age between 1 and 120.'
    );
  }

  if (password.length < 6) {
    throw new Error(
      'Your password must contain at least 6 characters.'
    );
  }

  if (password !== confirmPassword) {
    throw new Error('Your passwords do not match.');
  }

  return {
    first_name: firstName,
    last_name: lastName,
    full_name: `${firstName} ${lastName}`,
    username: usernameResult.username,
    email,
    phone: phoneNumber,
    age,
    password
  };
}


/* =========================================================
   REGISTRATION SUBMISSION
   ========================================================= */

export async function handleRegisterSubmit(event) {
  event.preventDefault();

  clearRegisterMessage();

  let registration;

  try {
    registration = collectRegistrationData();
  } catch (error) {
    showRegisterMessage(error.message);
    return;
  }

  setButtonState(true);

  try {
    const sb = await getSupabase();

    // Check again before creating the account.
    const usernameResult = validateUsername(
      registration.username,
      registration.email
    );

    if (!usernameResult.valid) {
      throw new Error(usernameResult.message);
    }

    const available = await isUsernameAvailable(
      sb,
      registration.username
    );

    if (!available) {
      setAvailabilityStatus('usernameAvailability', 'taken', 'This username has been taken. Please choose another one.');
      setButtonState(false);
      return;
    }

    setAvailabilityStatus('usernameAvailability', 'available', 'This username is available.');

    const emailAvailable = await isEmailAvailable(sb, registration.email);
    if (!emailAvailable) {
      setAvailabilityStatus('emailAvailability', 'taken', 'This email address has already been used. Please use another email address.');
      setButtonState(false);
      return;
    }
    setAvailabilityStatus('emailAvailability', 'available', 'This email address is available.');

    let pendingPicture = null;

    if (selectedProfilePicture) {
      pendingPicture = await fileToDataURL(
        selectedProfilePicture
      );
    }

    const metadata = {
      first_name: registration.first_name,
      last_name: registration.last_name,
      full_name: registration.full_name,
      username: registration.username,
      phone_number: registration.phone
    };

    const { data, error } = await sb.auth.signUp({
      email: registration.email,
      password: registration.password,
      options: {
        data: metadata
      }
    });

    if (error) throw error;

    if (!data.user) {
      throw new Error(
        'Account creation could not be completed.'
      );
    }

    const pendingProfile = {
      user_id: data.user.id,
      first_name: registration.first_name,
      last_name: registration.last_name,
      full_name: registration.full_name,
      username: registration.username,
      phone_number: registration.phone,
      email: registration.email,
      age: registration.age,
      avatar_data: pendingPicture
    };

    sessionStorage.setItem(
      'dw-pending-profile',
      JSON.stringify(pendingProfile)
    );

    sessionStorage.setItem(
      'dw-pending-email',
      registration.email
    );

    if (data.session) {
      await saveUserProfile(
        sb,
        data.user,
        pendingProfile,
        selectedProfilePicture
      );

      sessionStorage.removeItem('dw-pending-profile');
      sessionStorage.removeItem('dw-pending-email');

      localStorage.setItem(
        IDLE_KEY,
        String(Date.now())
      );

      showRegisterMessage(
        'Your account has been created successfully. Redirecting...',
        false
      );

      const next = new URLSearchParams(window.location.search).get('next');
      window.location.replace(
        next === 'community' ? '../pages/community.html' : '../pages/dashboard.html'
      );

      return;
    }

    // Show the congratulations prompt before opening email verification.
    const successModal = getElement('registrationSuccessModal');
    if (successModal) {
      successModal.hidden = false;
      getElement('goToEmailVerification')?.focus();
    } else {
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.href =
        `verify.html?email=${encodeURIComponent(registration.email)}${next === 'community' ? '&next=community' : ''}`;
    }

  } catch (error) {
    console.error('Registration error:', error);

    const authErrorText = String(error?.message || error || '').toLowerCase();
    if (
      authErrorText.includes('username') &&
      (authErrorText.includes('duplicate') || authErrorText.includes('unique') || authErrorText.includes('taken'))
    ) {
      setAvailabilityStatus('usernameAvailability', 'taken', 'This username has been taken. Please choose another one.');
      setButtonState(false);
      return;
    }

    if (
      authErrorText.includes('already registered') ||
      authErrorText.includes('already been registered') ||
      authErrorText.includes('user already exists') ||
      authErrorText.includes('email_exists')
    ) {
      setAvailabilityStatus(
        'emailAvailability',
        'taken',
        'This email address has already been used. Please use another email address.'
      );
      setButtonState(false);
      return;
    }

    showRegisterMessage(
      friendlyAuthError(error) ||
      error.message ||
      'Unable to create your account. Please try again.'
    );

    setButtonState(false);
  }
}


/* =========================================================
   USERNAME INPUT VALIDATION
   ========================================================= */

function countryFlag(iso2) {
  return String(iso2 || '').toUpperCase().replace(/[A-Z]/g, letter =>
    String.fromCodePoint(127397 + letter.charCodeAt(0))
  );
}

function initializePhoneInput() {
  const input=getElement('authPhone'), modal=getElement('phoneCountryModal'), openButton=getElement('openPhoneCountryModal'), closeButton=getElement('closePhoneCountryModal'), search=getElement('phoneCountrySearch'), list=getElement('phoneCountryList'), flag=getElement('selectedCountryFlag'), dial=getElement('selectedCountryDialCode');
  if(!input||!window.intlTelInput)return;
  phoneInput=input;
  phoneWidget=window.intlTelInput(input,{initialCountry:'ng',nationalMode:true,separateDialCode:false,allowDropdown:false,loadUtils:()=>import('https://cdn.jsdelivr.net/npm/intl-tel-input@25.3.1/build/js/utils.js')});
  const countries=window.intlTelInput.getCountryData();
  const updateSelectedCountry=()=>{
    const selected=phoneWidget.getSelectedCountryData();
    if(flag){
      const flagImage=document.createElement('img');
      flagImage.className='country-flag-image';
      flagImage.src=`https://flagcdn.com/w40/${selected.iso2.toLowerCase()}.png`;
      flagImage.alt='';
      flagImage.setAttribute('aria-hidden','true');
      flagImage.onerror=()=>{flag.textContent=countryFlag(selected.iso2);};
      flag.replaceChildren(flagImage);
    }
    if(dial)dial.textContent='+'+selected.dialCode;
    list?.querySelectorAll('.phone-country-option').forEach(option=>{
      const active=option.dataset.iso2===selected.iso2;
      option.classList.toggle('is-selected',active);
      option.setAttribute('aria-selected',String(active));
    });
  };
  const renderCountries=(query='')=>{
    if(!list)return;
    const term=query.trim().toLocaleLowerCase();
    const matches=countries.filter(country=>{
      const name=country.name.toLocaleLowerCase(), code=String(country.dialCode||''), iso=country.iso2.toLowerCase();
      return !term||name.includes(term)||code.includes(term.replace(/^\+/,''))||iso.includes(term);
    });
    list.replaceChildren();
    if(!matches.length){const empty=document.createElement('div');empty.className='phone-country-empty';empty.textContent='No countries found. Try another search.';list.appendChild(empty);return;}
    matches.forEach(country=>{
      const option=document.createElement('button');option.type='button';option.className='phone-country-option';option.dataset.iso2=country.iso2;option.setAttribute('role','option');
      option.innerHTML='<span class="country-flag" aria-hidden="true"></span><span class="country-name"></span><span class="country-dial"></span>';
      const flagImage=document.createElement('img');
      flagImage.className='country-flag-image';
      flagImage.src=`https://flagcdn.com/w40/${country.iso2.toLowerCase()}.png`;
      flagImage.alt='';
      flagImage.setAttribute('aria-hidden','true');
      flagImage.onerror=()=>{flagImage.replaceWith(document.createTextNode(countryFlag(country.iso2)));};
      option.querySelector('.country-flag').appendChild(flagImage);
      option.querySelector('.country-name').textContent=country.name;
      option.querySelector('.country-dial').textContent='+'+country.dialCode;
      option.addEventListener('click',()=>{phoneWidget.setCountry(country.iso2);updateSelectedCountry();closeCountryModal();input.focus();});
      list.appendChild(option);
    });
    updateSelectedCountry();
  };
  function openCountryModal(){if(!modal)return;modal.hidden=false;if(search)search.value='';renderCountries();requestAnimationFrame(()=>search?.focus());}
  function closeCountryModal(){if(modal)modal.hidden=true;}
  openButton?.addEventListener('click',openCountryModal);
  closeButton?.addEventListener('click',closeCountryModal);
  modal?.querySelector('[data-close-phone-modal]')?.addEventListener('click',closeCountryModal);
  search?.addEventListener('input',()=>renderCountries(search.value));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&modal&&!modal.hidden)closeCountryModal();});
  input.addEventListener('countrychange',updateSelectedCountry);
  updateSelectedCountry();
}

function setAvailabilityStatus(elementId, state, message) {
  const element = getElement(elementId);
  if (!element) return;
  element.hidden = !message;
  element.textContent = message || '';
  element.classList.remove('checking', 'available', 'taken', 'invalid', 'check-error');
  if (state) element.classList.add(state);
}

function initializeUsernameInput() {
  const usernameInput = getElement('authUsername');
  const emailInput = getElement('authEmail');
  if (!usernameInput || !emailInput) return;

  let usernameTimer = null;
  let emailTimer = null;
  let usernameRequest = 0;
  let emailRequest = 0;

  const checkUsername = async () => {
    const value = usernameInput.value.trim();
    const email = emailInput.value.trim().toLowerCase();
    const local = validateUsername(value, email);
    const requestId = ++usernameRequest;

    if (!value) {
      setAvailabilityStatus('usernameAvailability', '', '');
      return;
    }
    if (!local.valid) {
      setAvailabilityStatus('usernameAvailability', 'invalid', local.message);
      return;
    }
    setAvailabilityStatus('usernameAvailability', 'checking', 'Checking username availability...');
    try {
      const sb = await getSupabase();
      const available = await isUsernameAvailable(sb, local.username);
      if (requestId !== usernameRequest || usernameInput.value.trim() !== value) return;
      setAvailabilityStatus('usernameAvailability', available ? 'available' : 'taken',
        available ? 'This username is available.' : 'This username has been taken. Please choose another one.');
    } catch (error) {
      console.error('Live username check failed:', error);
      if (requestId !== usernameRequest) return;
      setAvailabilityStatus('usernameAvailability', 'check-error', 'Unable to check this username right now. Please try again.');
    }
  };

  const checkEmail = async () => {
    const value = emailInput.value.trim().toLowerCase();
    const requestId = ++emailRequest;
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!value) {
      setAvailabilityStatus('emailAvailability', '', '');
      return;
    }
    if (!emailPattern.test(value)) {
      setAvailabilityStatus('emailAvailability', 'invalid', 'Please enter a valid email address.');
      return;
    }
    setAvailabilityStatus('emailAvailability', 'checking', 'Checking email availability...');
    try {
      const sb = await getSupabase();
      const available = await isEmailAvailable(sb, value);
      if (requestId !== emailRequest || emailInput.value.trim().toLowerCase() !== value) return;
      setAvailabilityStatus('emailAvailability', available ? 'available' : 'taken',
        available ? 'This email address is available.' : 'This email address has already been used. Please use another email address.');
    } catch (error) {
      console.error('Live email check failed:', error);
      if (requestId !== emailRequest) return;
      setAvailabilityStatus('emailAvailability', 'check-error', 'Unable to check this email right now. Please try again.');
    }
  };

  const scheduleUsernameCheck = () => {
    clearTimeout(usernameTimer);
    if (usernameInput.value.trim()) {
      setAvailabilityStatus('usernameAvailability', 'checking', 'Checking username availability...');
    } else {
      setAvailabilityStatus('usernameAvailability', '', '');
    }
    usernameTimer = setTimeout(checkUsername, 450);
  };
  const scheduleEmailCheck = () => {
    clearTimeout(emailTimer);
    if (emailInput.value.trim()) {
      setAvailabilityStatus('emailAvailability', 'checking', 'Checking email availability...');
    } else {
      setAvailabilityStatus('emailAvailability', '', '');
    }
    emailTimer = setTimeout(checkEmail, 450);
  };

  usernameInput.addEventListener('input', () => {
    clearRegisterMessage();
    scheduleUsernameCheck();
  });
  emailInput.addEventListener('input', () => {
    clearRegisterMessage();
    scheduleEmailCheck();
    scheduleUsernameCheck();
  });
  usernameInput.addEventListener('blur', checkUsername);
  emailInput.addEventListener('blur', checkEmail);
}

/* =========================================================
   USERNAME SUGGESTION EVENTS
   ========================================================= */

function initializeUsernameSuggestions() {
  const firstName = getElement('authFirstName');
  const lastName = getElement('authLastName');

  if (!firstName || !lastName) return;

  let suggestionTimer = null;

  const updateSuggestions = () => {
    clearTimeout(suggestionTimer);

    suggestionTimer = setTimeout(
      generateUsernameSuggestions,
      350
    );
  };

  firstName.addEventListener('input', updateSuggestions);
  lastName.addEventListener('input', updateSuggestions);
}


/* =========================================================
   INITIALISE REGISTRATION PAGE
   ========================================================= */

/* REGISTRATION THEME */
function applyRegisterTheme() {
  const theme = localStorage.getItem('dw-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-theme-logo]').forEach(img => {
    img.src = theme === 'dark' ? '../assets/logo1.png' : '../assets/logo2.png';
  });
}

function initializeRegisterTheme() {
  applyRegisterTheme();
  getElement('themeToggle')?.addEventListener('click', () => {
    const current = localStorage.getItem('dw-theme') || 'light';
    localStorage.setItem('dw-theme', current === 'dark' ? 'light' : 'dark');
    applyRegisterTheme();
  });
}

export function initRegister() {
  const form = getElement('authForm');

  if (!form) return;

  form.addEventListener(
    'submit',
    handleRegisterSubmit
  );

  initializeRegisterTheme();

  getElement('goToEmailVerification')?.addEventListener('click', () => {
    const email = sessionStorage.getItem('dw-pending-email') || '';
    const next = new URLSearchParams(window.location.search).get('next');
    window.location.href = `verify.html?email=${encodeURIComponent(email)}${next === 'community' ? '&next=community' : ''}`;
  });

  initializePhoneInput();
  initializeUsernameInput();
  initializeUsernameSuggestions();
  initializeProfilePicture();

  initializePasswordToggle(
    'togglePassword',
    'authPassword',
    'passwordEye'
  );

  initializePasswordToggle(
    'toggleConfirmPassword',
    'authConfirmPassword',
    'confirmPasswordEye'
  );
}


/* =========================================================
   START REGISTRATION MODULE
   ========================================================= */

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    initRegister
  );
} else {
  initRegister();
}

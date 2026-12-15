import { getSupabase, readCachedAuthSession } from '../supabase.js';
import {
  toast,
  friendlyAuthError,
  readPageCache,
  writePageCache,
  markPageHydrated,
  syncThemeLogos
} from '../helpers.js';

const $ = id => document.getElementById(id);
let currentUser = null;
let currentAvatarUrl = '';
let selectedPhoto = null;
let phoneWidget = null;
let originalProfile = { firstName: '', lastName: '', username: '', avatarUrl: '' };

function showProfileNotice(message, type = 'info') {
  const modal = $('profileNotice');
  const text = $('profileNoticeText');
  const mark = modal?.querySelector('.profile-notice-mark');
  if (!modal || !text || !mark) return;
  text.textContent = message;
  modal.classList.toggle('is-success', type === 'success');
  mark.innerHTML = type === 'success'
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19.5 6.8"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
  modal.hidden = false;
  document.body.classList.add('profile-notice-open');
}
function closeProfileNotice() {
  const modal = $('profileNotice');
  if (modal) modal.hidden = true;
  document.body.classList.remove('profile-notice-open');
}

function setMessage(message, type = '') {
  const el = $('profileMessage');
  if (!el) return;
  el.textContent = message;
  el.className = 'profile-message' + (type ? ' ' + type : '');
}

function paintAvatar(url) {
  const box = $('profileAvatar');
  if (!box) return;
  currentAvatarUrl = url || '';
  box.innerHTML = url
    ? '<img src="' + String(url).replace(/"/g, '&quot;') + '" alt="Your profile picture">'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
}

function applyTheme() {
  const theme = localStorage.getItem('dw-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  syncThemeLogos(theme);
  $('themeToggle')?.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  $('themeToggle')?.setAttribute('aria-pressed', String(theme === 'dark'));
}
function setupShell() {
  applyTheme();
  $('themeToggle')?.addEventListener('click', () => {
    localStorage.setItem('dw-theme', (localStorage.getItem('dw-theme') || 'light') === 'dark' ? 'light' : 'dark');
    applyTheme();
  });
  const menu = $('quickActionsMenu'), backdrop = $('quickActionsBackdrop'), toggle = $('quickActionsToggle');
  const close = () => {
    menu?.classList.remove('is-open');
    if (backdrop) backdrop.hidden = true;
    toggle?.setAttribute('aria-expanded', 'false');
    menu?.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('quick-actions-open');
  };
  toggle?.addEventListener('click', () => {
    const open = !menu?.classList.contains('is-open');
    menu?.classList.toggle('is-open', open);
    if (backdrop) backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    menu?.setAttribute('aria-hidden', String(!open));
    document.body.classList.toggle('quick-actions-open', open);
  });
  $('quickActionsClose')?.addEventListener('click', close);
  backdrop?.addEventListener('click', close);
  menu?.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  $('topLogoutButton')?.addEventListener('click', async () => {
    const button = $('topLogoutButton');
    button.disabled = true;
    button.textContent = 'Logging out...';
    try {
      const sb = await getSupabase();
      const { error } = await sb.auth.signOut();
      if (error) throw error;
      location.replace('../index.html');
    } catch (error) {
      toast(friendlyAuthError(error));
      button.disabled = false;
      button.textContent = 'Log out';
    }
  });
}

function applyProfileSnapshot(snapshot, email = '') {
  if (!snapshot) return;
  $('profileEmail').value = email || snapshot.email || '';
  $('profileFirstName').value = snapshot.firstName || '';
  $('profileLastName').value = snapshot.lastName || '';
  $('profileUsername').value = snapshot.username || '';
  originalProfile = {
    firstName: (snapshot.firstName || '').trim(),
    lastName: (snapshot.lastName || '').trim(),
    username: (snapshot.username || '').trim(),
    avatarUrl: snapshot.avatarUrl || ''
  };
  paintAvatar(snapshot.avatarUrl || '');
}

async function loadProfile() {
  const cachedSession = readCachedAuthSession();
  const cachedProfile = cachedSession?.user?.id
    ? readPageCache('profile', cachedSession.user.id)?.data
    : null;

  if (cachedSession?.user && cachedProfile) {
    applyProfileSnapshot(cachedProfile, cachedSession.user.email || '');
    markPageHydrated();
  }

  const sb = await getSupabase();
  const { data: sessionData, error: sessionError } = await sb.auth.getSession();
  if (sessionError) throw sessionError;
  currentUser = sessionData.session?.user || null;
  if (!currentUser) {
    location.replace('../auth/login.html');
    return;
  }

  const [profileRes, privateRes] = await Promise.all([
    sb.from('profiles')
      .select('first_name,last_name,full_name,username,avatar_url')
      .eq('id', currentUser.id)
      .maybeSingle(),
    sb.from('private_profiles')
      .select('phone_number')
      .eq('id', currentUser.id)
      .maybeSingle()
  ]);

  if (profileRes.error) throw profileRes.error;
  if (privateRes.error) console.warn('Private phone lookup:', privateRes.error);

  const data = profileRes.data;
  const privateData = privateRes.data;
  const meta = currentUser.user_metadata || {};
  const savedFullName = String(
    data?.full_name || meta.full_name || meta.fullName || meta.name || ''
  ).trim();
  const nameParts = savedFullName ? savedFullName.split(/\s+/) : [];
  const firstName = String(
    data?.first_name || meta.first_name || meta.firstName || meta.given_name || nameParts.shift() || ''
  ).trim();
  const lastName = String(
    data?.last_name || meta.last_name || meta.lastName || meta.family_name || nameParts.join(' ') || ''
  ).trim();
  const username = String(
    data?.username || meta.username || meta.user_name || meta.userName || ''
  ).trim();
  const avatarUrl = data?.avatar_url || meta.avatar_url || '';

  const snapshot = {
    firstName,
    lastName,
    username,
    avatarUrl,
    email: currentUser.email || ''
  };
  applyProfileSnapshot(snapshot, currentUser.email || '');
  writePageCache('profile', currentUser.id, snapshot);

  const phoneInput = $('settingsPhone');
  if (phoneInput && window.intlTelInput && !phoneWidget) {
    phoneWidget = window.intlTelInput(phoneInput, { initialCountry: 'ng', separateDialCode: true, nationalMode: true, preferredCountries: ['ng','gh','ke','za','ug','tz','rw','eg','gb','us','ca','in'], loadUtils: () => import('https://cdn.jsdelivr.net/npm/intl-tel-input@25.3.1/build/js/utils.js') });
  }
  if (phoneWidget && privateData?.phone_number) {
    phoneWidget.setNumber(privateData.phone_number);
  }
  markPageHydrated();
}

async function saveProfile(event) {
  event.preventDefault();
  const button = $('saveProfileButton');
  const firstName = $('profileFirstName').value.trim();
  const lastName = $('profileLastName').value.trim();
  const username = $('profileUsername').value.trim();
  if (username !== originalProfile.username) {
    showProfileNotice('You cannot change your username. Contact your admin to change it for you.');
    return;
  }
  const hasProfileChanges = firstName !== originalProfile.firstName ||
    lastName !== originalProfile.lastName ||
    username !== originalProfile.username ||
    Boolean(selectedPhoto);
  if (!hasProfileChanges) {
    showProfileNotice("You haven't made any changes.");
    return;
  }
  if (!firstName || !lastName || username.length < 3 || username.length > 30 || !/^[A-Za-z0-9._@-]+$/.test(username)) {
    setMessage('Enter your first name, last name and a valid username (3–30 characters).', 'error');
    return;
  }
  const firstNameChanged = firstName !== originalProfile.firstName;
  const lastNameChanged = lastName !== originalProfile.lastName;
  const profilePictureChanged = Boolean(selectedPhoto);

  button.disabled = true;
  button.textContent = 'Saving...';
  setMessage('');
  try {
    const sb = await getSupabase();
    let avatarUrl = currentAvatarUrl;
    if (selectedPhoto) {
      const ext = selectedPhoto.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = currentUser.id + '/profile-' + Date.now() + '.' + ext;
      const { error: uploadError } = await sb.storage.from('profile-pictures').upload(path, selectedPhoto, {
        cacheControl: '3600', upsert: true, contentType: selectedPhoto.type
      });
      if (uploadError) throw uploadError;
      const { data: publicData } = sb.storage.from('profile-pictures').getPublicUrl(path);
      avatarUrl = publicData.publicUrl;
    }
    const payload = {
      id: currentUser.id,
      first_name: firstName,
      last_name: lastName,
      full_name: firstName + ' ' + lastName,
      username,
      updated_at: new Date().toISOString()
    };
    if (avatarUrl) payload.avatar_url = avatarUrl;
    const { error } = await sb.from('profiles').upsert(payload, { onConflict: 'id' });
    if (error) throw error;

    // Keep auth metadata in sync as a fallback for accounts whose profile
    // row may need to be recreated later. Username and email are untouched.
    const { error: metadataError } = await sb.auth.updateUser({
      data: { first_name: firstName, last_name: lastName, full_name: firstName + ' ' + lastName }
    });
    if (metadataError) console.warn('Profile metadata sync:', metadataError);

    currentAvatarUrl = avatarUrl;
    originalProfile = { firstName, lastName, username, avatarUrl };
    writePageCache('profile', currentUser.id, {
      ...originalProfile,
      email: currentUser.email || ''
    });
    selectedPhoto = null;
    $('profilePicture').value = '';
    setMessage('');

    let successMessage = 'Your changes have been effected successfully.';
    if (profilePictureChanged && !firstNameChanged && !lastNameChanged) {
      successMessage = 'Your profile picture has been changed successfully.';
    } else if (firstNameChanged && !lastNameChanged && !profilePictureChanged) {
      successMessage = 'Your first name has been changed successfully.';
    } else if (lastNameChanged && !firstNameChanged && !profilePictureChanged) {
      successMessage = 'Your last name has been changed successfully.';
    }
    showProfileNotice(successMessage, 'success');
  } catch (error) {
    console.error('Save profile:', error);
    setMessage(friendlyAuthError(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Save changes';
  }
}

$('profileNoticeClose')?.addEventListener('click', closeProfileNotice);
$('profileNotice')?.querySelector('[data-profile-notice-close]')?.addEventListener('click', closeProfileNotice);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeProfileNotice();
});

function setupPhotoPicker() {
  const picker = $('profilePicture');
  const avatar = $('profileAvatar');
  const modal = $('photoModal');
  const choice = $('photoChoiceView');
  const preview = $('photoPreviewView');
  const editor = $('photoEditorView');
  const cropWindow = $('photoCropWindow');
  const editorImage = $('photoEditorImage');
  const zoom = $('photoZoom');
  let sourceImage = null;
  let baseScale = 1;
  let zoomValue = 1.15;
  let imageLeft = 0, imageTop = 0;
  let drag = null;
  let editorObjectUrl = '';
  const activePointers = new Map();
  let pinch = null;

  const showView = view => {
    choice.hidden = view !== 'choice';
    preview.hidden = view !== 'preview';
    editor.hidden = view !== 'editor';
    $('photoModalTitle').textContent = view === 'preview' ? 'Preview profile picture' : view === 'editor' ? 'Adjust profile picture' : 'Profile picture';
  };
  const openModal = () => { modal.hidden = false; document.body.classList.add('photo-modal-open'); showView('choice'); };
  const closeModal = () => {
    modal.hidden = true;
    document.body.classList.remove('photo-modal-open');
    drag = null;
    pinch = null;
    activePointers.clear();
  };
  avatar?.addEventListener('click', openModal);
  $('previewCurrentPhoto')?.addEventListener('click', () => {
    if (!currentAvatarUrl) {
      showProfileNotice('You have not added a profile picture yet. Please choose a profile picture.');
      return;
    }
    $('currentPhotoPreview').src = currentAvatarUrl;
    showView('preview');
  });
  $('previewBackButton')?.addEventListener('click', () => showView('choice'));
  $('chooseNewPhoto')?.addEventListener('click', () => picker?.click());
  modal?.querySelectorAll('[data-photo-close]').forEach(el => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.hidden) closeModal(); });

  function imageMetrics(level = zoomValue) {
    const size = cropWindow.clientWidth;
    baseScale = Math.max(size / sourceImage.naturalWidth, size / sourceImage.naturalHeight);
    const scale = baseScale * level;
    return {
      size,
      width: sourceImage.naturalWidth * scale,
      height: sourceImage.naturalHeight * scale
    };
  }
  function keepImageInFrame(left, top, level = zoomValue) {
    const { size, width, height } = imageMetrics(level);
    return {
      left: Math.max(size - width, Math.min(0, left)),
      top: Math.max(size - height, Math.min(0, top))
    };
  }
  function drawEditor() {
    if (!sourceImage) return;
    const { width, height } = imageMetrics();
    const bounded = keepImageInFrame(imageLeft, imageTop);
    imageLeft = bounded.left;
    imageTop = bounded.top;
    editorImage.style.width = width + 'px';
    editorImage.style.height = height + 'px';
    editorImage.style.left = imageLeft + 'px';
    editorImage.style.top = imageTop + 'px';
  }
  function resetCrop() {
    zoomValue = 1.15;
    zoom.value = '1.15';
    const { size, width, height } = imageMetrics();
    imageLeft = (size - width) / 2;
    imageTop = (size - height) / 2;
    drawEditor();
  }
  function openEditor(file) {
    if (editorObjectUrl) URL.revokeObjectURL(editorObjectUrl);
    editorObjectUrl = URL.createObjectURL(file);
    sourceImage = new Image();
    sourceImage.onload = () => {
      showView('editor');
      requestAnimationFrame(resetCrop);
    };
    sourceImage.onerror = () => setMessage('This image could not be opened. Please choose another image.', 'error');
    sourceImage.src = editorObjectUrl;
    editorImage.src = editorObjectUrl;
  }
  picker?.addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage('Please choose an image file.', 'error');
      event.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showProfileNotice('The image size is too big. Please choose an image that is 2 MB or smaller.');
      event.target.value = '';
      return;
    }
    openModal();
    openEditor(file);
  });
  zoom?.addEventListener('input', () => {
    if (!sourceImage) return;
    const previous = zoomValue;
    const next = Number(zoom.value);
    const size = cropWindow.clientWidth;
    const ratio = next / previous;
    imageLeft = size / 2 - (size / 2 - imageLeft) * ratio;
    imageTop = size / 2 - (size / 2 - imageTop) * ratio;
    zoomValue = next;
    const bounded = keepImageInFrame(imageLeft, imageTop, zoomValue);
    imageLeft = bounded.left;
    imageTop = bounded.top;
    drawEditor();
  });
  $('resetPhotoCrop')?.addEventListener('click', resetCrop);
  $('cancelPhotoCrop')?.addEventListener('click', () => { picker.value = ''; closeModal(); });

  function cropPoint(clientX, clientY) {
    const rect = cropWindow.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }
  function startDrag(point) {
    drag = { x: point.x, y: point.y, left: imageLeft, top: imageTop };
    pinch = null;
  }
  function startPinch(a, b) {
    pinch = {
      distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      zoom: zoomValue,
      left: imageLeft,
      top: imageTop
    };
    drag = null;
  }
  function moveDrag(point) {
    if (!drag) return;
    const bounded = keepImageInFrame(
      drag.left + point.x - drag.x,
      drag.top + point.y - drag.y
    );
    imageLeft = bounded.left;
    imageTop = bounded.top;
    drawEditor();
  }
  function movePinch(a, b) {
    if (!pinch) return;
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const distance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const minZoom = Number(zoom.min) || 1;
    const maxZoom = Number(zoom.max) || 3;
    const nextZoom = Math.max(minZoom, Math.min(maxZoom, pinch.zoom * distance / pinch.distance));
    const ratio = nextZoom / pinch.zoom;
    const nextLeft = center.x - (pinch.center.x - pinch.left) * ratio;
    const nextTop = center.y - (pinch.center.y - pinch.top) * ratio;
    zoomValue = nextZoom;
    zoom.value = String(nextZoom);
    const bounded = keepImageInFrame(nextLeft, nextTop, nextZoom);
    imageLeft = bounded.left;
    imageTop = bounded.top;
    drawEditor();
  }

  // Desktop uses mouse pointers. Mobile uses native touch events below so
  // one-finger movement and two-finger pinch are handled without pointer-capture
  // cancellation interrupting a drag on iOS or Android.
  cropWindow?.addEventListener('pointerdown', event => {
    if (!sourceImage || event.pointerType === 'touch' || event.button !== 0) return;
    event.preventDefault();
    try { cropWindow.setPointerCapture(event.pointerId); } catch (_) {}
    const point = cropPoint(event.clientX, event.clientY);
    activePointers.set(event.pointerId, point);
    startDrag(point);
  });
  cropWindow?.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || !activePointers.has(event.pointerId) || !sourceImage) return;
    event.preventDefault();
    moveDrag(cropPoint(event.clientX, event.clientY));
  });
  function endMousePointer(event) {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.delete(event.pointerId);
    drag = null;
    try {
      if (cropWindow.hasPointerCapture(event.pointerId)) cropWindow.releasePointerCapture(event.pointerId);
    } catch (_) {}
  }
  cropWindow?.addEventListener('pointerup', endMousePointer);
  cropWindow?.addEventListener('pointercancel', endMousePointer);

  let touchDrag = null;
  let touchPinch = null;
  const touchPoint = touch => cropPoint(touch.clientX, touch.clientY);
  function beginTouchDrag(touch) {
    const point = touchPoint(touch);
    touchDrag = { identifier: touch.identifier, x: point.x, y: point.y };
    touchPinch = null;
  }
  function beginTouchPinch(touches) {
    const first = touchPoint(touches[0]);
    const second = touchPoint(touches[1]);
    touchPinch = {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      zoom: zoomValue,
      left: imageLeft,
      top: imageTop
    };
    touchDrag = null;
  }
  cropWindow?.addEventListener('touchstart', event => {
    if (!sourceImage) return;
    event.preventDefault();
    if (event.touches.length >= 2) beginTouchPinch(event.touches);
    else if (event.touches.length === 1) beginTouchDrag(event.touches[0]);
  }, { passive: false });

  cropWindow?.addEventListener('touchmove', event => {
    if (!sourceImage) return;
    event.preventDefault();

    if (event.touches.length >= 2 && touchPinch) {
      const first = touchPoint(event.touches[0]);
      const second = touchPoint(event.touches[1]);
      const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const minZoom = Number(zoom.min) || 1;
      const maxZoom = Number(zoom.max) || 3;
      const nextZoom = Math.max(minZoom, Math.min(maxZoom, touchPinch.zoom * distance / touchPinch.distance));
      const ratio = nextZoom / touchPinch.zoom;
      const nextLeft = center.x - (touchPinch.center.x - touchPinch.left) * ratio;
      const nextTop = center.y - (touchPinch.center.y - touchPinch.top) * ratio;
      zoomValue = nextZoom;
      zoom.value = String(nextZoom);
      const bounded = keepImageInFrame(nextLeft, nextTop, nextZoom);
      imageLeft = bounded.left;
      imageTop = bounded.top;
      drawEditor();
      return;
    }

    if (event.touches.length === 1 && touchDrag) {
      let touch = null;
      for (const candidate of event.touches) {
        if (candidate.identifier === touchDrag.identifier) { touch = candidate; break; }
      }
      if (!touch) return;
      const point = touchPoint(touch);
      // Apply each finger movement incrementally. This lets the image follow
      // the finger in either vertical direction without stale start coordinates.
      const deltaX = point.x - touchDrag.x;
      const deltaY = point.y - touchDrag.y;
      const bounded = keepImageInFrame(imageLeft + deltaX, imageTop + deltaY);
      imageLeft = bounded.left;
      imageTop = bounded.top;
      touchDrag.x = point.x;
      touchDrag.y = point.y;
      drawEditor();
    }
  }, { passive: false });

  function endTouch(event) {
    if (!event.touches.length) {
      touchDrag = null;
      touchPinch = null;
    } else if (event.touches.length >= 2) {
      beginTouchPinch(event.touches);
    } else {
      beginTouchDrag(event.touches[0]);
    }
  }
  cropWindow?.addEventListener('touchend', endTouch, { passive: false });
  cropWindow?.addEventListener('touchcancel', () => {
    touchDrag = null;
    touchPinch = null;
  }, { passive: false });

  $('applyPhotoCrop')?.addEventListener('click', () => {
    if (!sourceImage) return;
    const outputSize = 600;
    const { size: viewSize, width: renderedWidth, height: renderedHeight } = imageMetrics();
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(
      sourceImage,
      imageLeft * outputSize / viewSize,
      imageTop * outputSize / viewSize,
      renderedWidth * outputSize / viewSize,
      renderedHeight * outputSize / viewSize
    );
    canvas.toBlob(blob => {
      if (!blob) { setMessage('Could not prepare this image. Please try again.', 'error'); return; }
      selectedPhoto = new File([blob], 'profile-picture.jpg', {type:'image/jpeg'});
      const previewUrl = URL.createObjectURL(blob);
      paintAvatar(previewUrl);
      setMessage('Preview applied. Tap Save changes to update your profile picture.');
      closeModal();
      picker.value = '';
      if (editorObjectUrl) { URL.revokeObjectURL(editorObjectUrl); editorObjectUrl = ''; }
    }, 'image/jpeg', .92);
  });
  window.addEventListener('resize', () => { if (!modal.hidden && !editor.hidden) drawEditor(); });
}

async function savePhoneNumber() {
  const button = $('savePhoneButton'); const status = $('securityMessage');
  try {
    if (!phoneWidget || !phoneWidget.isValidNumber()) throw new Error('Enter a valid phone number and country code.');
    button.disabled = true; button.textContent = 'Updating...';
    const sb = await getSupabase();
    const phone_number = phoneWidget.getNumber();
    const { error } = await sb.from('private_profiles').upsert({ id: currentUser.id, phone_number, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) throw error;
    status.textContent = 'Your phone number has been updated successfully.'; status.className = 'profile-message success';
  } catch (error) { status.textContent = friendlyAuthError(error) || error.message; status.className = 'profile-message error'; }
  finally { button.disabled = false; button.textContent = 'Update phone number'; }
}
async function changePassword() {
  const button = $('changePasswordButton'); const status = $('securityMessage');
  const current = $('currentPassword').value; const next = $('settingsNewPassword').value; const confirm = $('confirmSettingsPassword').value;
  try {
    if (!current || !next || !confirm) throw new Error('Complete all password fields.');
    if (next.length < 6) throw new Error('Your new password must contain at least 6 characters.');
    if (next !== confirm) throw new Error('Your new passwords do not match.');
    button.disabled = true; button.textContent = 'Changing...';
    const sb = await getSupabase();
    const { error: verifyError } = await sb.auth.signInWithPassword({ email: currentUser.email, password: current });
    if (verifyError) throw new Error('Your current password is incorrect.');
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) throw error;
    $('currentPassword').value = ''; $('settingsNewPassword').value = ''; $('confirmSettingsPassword').value = '';
    status.textContent = 'Your password has been changed successfully.'; status.className = 'profile-message success';
  } catch (error) { status.textContent = friendlyAuthError(error) || error.message; status.className = 'profile-message error'; }
  finally { button.disabled = false; button.textContent = 'Change password'; }
}

setupShell();
setupPhotoPicker();
$('savePhoneButton')?.addEventListener('click', savePhoneNumber);
$('changePasswordButton')?.addEventListener('click', changePassword);
$('profileForm')?.addEventListener('submit', saveProfile);
loadProfile().catch(error => {
  console.error('Load profile:', error);
  markPageHydrated();
  setMessage(friendlyAuthError(error), 'error');
});


import { getSupabase, readCachedAuthSession } from '../supabase.js';
import {
  toast,
  friendlyAuthError,
  readPageCache,
  writePageCache,
  markPageHydrated,
  syncThemeLogos
} from '../helpers.js';
import { todayPlanReference, PLAN_YEAR } from '../bible/reading-plan.js';

const TIME_ZONE = 'Africa/Lagos';
const PLAN_START = `${PLAN_YEAR}-01-01`;
const PLAN_END = `${PLAN_YEAR}-12-31`;
const TESTING_ACCOUNT_EMAIL = 'joshuaiyanu249@gmail.com';

let currentUser = null;

function isTestingAccount() {
  return String(currentUser?.email || '').trim().toLowerCase() === TESTING_ACCOUNT_EMAIL;
}

const $ = id => document.getElementById(id);


/* =========================================
   DATE HELPERS
========================================= */

function getLagosDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const values = {};

  parts.forEach(part => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
}

function dateFromString(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function getPlanState() {
  if (isTestingAccount()) return 'active';
  const today = getLagosDate();
  if (today < PLAN_START) return 'locked';
  if (today > PLAN_END) return 'ended';
  return 'active';
}

function isPlanAttendanceDate(value, today = getLagosDate()) {
  if (typeof value !== 'string') return false;
  if (isTestingAccount()) {
    // The authorised tester can see 2026 test records and the complete 2027 plan.
    return (value >= '2026-01-01' && value <= PLAN_END);
  }
  return value >= PLAN_START && value <= PLAN_END && value <= today;
}

function setAttendanceLockState() {
  const state = getPlanState();
  const notice = $('attendanceLockedNotice');
  const contentSections = [
    document.querySelector('.attendance-overview'),
    document.querySelector('.attendance-mark-card'),
    document.querySelector('.attendance-calendar-section'),
    document.querySelector('.attendance-history-section')
  ];
  const locked = state === 'locked';
  if (notice) notice.hidden = !locked;
  contentSections.forEach(section => {
    if (section) section.hidden = locked;
  });
  const button = $('markAttendanceButton');
  if (button && state !== 'active') {
    button.disabled = true;
    button.classList.remove('is-complete');
    button.textContent = state === 'locked'
      ? 'Attendance opens January 1, 2027'
      : 'The 2027 reading plan has ended';
  }
  return state;
}

function formatLocalDate(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}


/* =========================================
   ATTENDANCE STREAK
========================================= */

function calculateStreak(dates) {
  const recordedDates = new Set(dates || []);

  const state = getPlanState();
  if (state === 'locked') return 0;

  const today = getLagosDate();
  const anchor = state === 'ended' ? PLAN_END : today;
  const date = dateFromString(anchor);

  if (!recordedDates.has(anchor)) {
    date.setDate(date.getDate() - 1);
  }

  let streak = 0;

  while (recordedDates.has(formatLocalDate(date))) {
    streak++;
    date.setDate(date.getDate() - 1);
  }

  return streak;
}


/* =========================================
   CALENDAR AND STREAK ACHIEVEMENTS
========================================= */

let attendanceCalendarDates = [];

const STREAK_MILESTONES = [7, 30, 60, 90, 180, 365];

function calculateLongestStreak(dates) {
  const sorted = [...new Set((dates || []).filter(Boolean))].sort();
  let longest = 0, current = 0, previous = null;
  sorted.forEach(value => {
    const date = dateFromString(value);
    if (previous) {
      const expected = new Date(previous);
      expected.setDate(expected.getDate() + 1);
      current = formatLocalDate(expected) === value ? current + 1 : 1;
    } else current = 1;
    longest = Math.max(longest, current);
    previous = date;
  });
  return longest;
}

function setupAttendanceMonthPicker(select) {
  if (!select || select.dataset.customPickerReady === 'true') return;

  const wrapper = select.closest('.attendance-month-control');
  if (!wrapper) return;

  wrapper.classList.add('has-custom-month-picker');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'attendance-month-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const label = document.createElement('span');
  label.className = 'attendance-month-trigger-label';

  const chevron = document.createElement('span');
  chevron.className = 'attendance-month-trigger-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '⌄';
  trigger.append(label, chevron);

  const menu = document.createElement('div');
  menu.className = 'attendance-month-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;

  function syncPicker() {
    const selected = select.options[select.selectedIndex];
    label.textContent = selected ? selected.textContent : 'Select month';
    menu.querySelectorAll('[role="option"]').forEach(item => {
      const active = item.dataset.value === select.value;
      item.classList.toggle('is-selected', active);
      item.setAttribute('aria-selected', String(active));
    });
  }

  Array.from(select.options).forEach(option => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'attendance-month-option';
    item.setAttribute('role', 'option');
    item.dataset.value = option.value;
    item.textContent = option.textContent;
    item.addEventListener('click', () => {
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus();
    });
    menu.appendChild(item);
  });

  function closeMenu() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }

  trigger.addEventListener('click', () => {
    const opening = menu.hidden;
    menu.hidden = !opening;
    trigger.setAttribute('aria-expanded', String(opening));
  });

  document.addEventListener('click', event => {
    if (!wrapper.contains(event.target)) closeMenu();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu();
  });

  select.addEventListener('change', syncPicker);
  select.classList.add('attendance-native-month-select');
  wrapper.append(trigger, menu);
  select.dataset.customPickerReady = 'true';
  syncPicker();
}

function renderAttendanceCalendar(dates) {
  const calendar = $('attendanceYearCalendar');
  const monthSelect = $('attendanceCalendarMonth');
  const note = $('attendanceCalendarNote');
  if (!calendar || !monthSelect) return;

  const today = getLagosDate();
  attendanceCalendarDates = (dates || []).filter(date => isPlanAttendanceDate(date, today));
  const completed = new Set(attendanceCalendarDates);

  if (!monthSelect.dataset.attendanceOptionsReady) {
    const years = isTestingAccount()
      ? [...new Set([2026, PLAN_YEAR, ...attendanceCalendarDates.map(date => Number(date.slice(0, 4)))])]
          .filter(year => year >= 2026 && year <= PLAN_YEAR)
          .sort((a, b) => a - b)
      : [PLAN_YEAR];

    years.forEach(year => {
      for (let month = 0; month < 12; month++) {
        const option = document.createElement('option');
        const monthName = new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date(year, month, 1));
        option.value = year + '-' + String(month).padStart(2, '0');
        option.textContent = isTestingAccount() ? monthName + ' ' + year : monthName;
        monthSelect.appendChild(option);
      }
    });

    const defaultYear = isTestingAccount() && today.slice(0, 4) === '2026' ? 2026 : PLAN_YEAR;
    const defaultMonth = isTestingAccount() && defaultYear === 2026
      ? Number(today.slice(5, 7)) - 1
      : (getPlanState() === 'locked' ? 0 : getPlanState() === 'ended' ? 11 : Number(today.slice(5, 7)) - 1);
    monthSelect.value = defaultYear + '-' + String(defaultMonth).padStart(2, '0');
    monthSelect.dataset.attendanceOptionsReady = 'true';
    monthSelect.addEventListener('change', () => renderAttendanceCalendar(attendanceCalendarDates));
    setupAttendanceMonthPicker(monthSelect);
  }

  const [year, month] = monthSelect.value.split('-').map(Number);
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthName = new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date(year, month, 1));
  calendar.replaceChildren();

  for (let blank = 0; blank < firstDay; blank++) {
    const spacer = document.createElement('span');
    spacer.className = 'attendance-calendar-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    calendar.appendChild(spacer);
  }

  let monthCompleted = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = [year, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
    const tile = document.createElement('div');
    tile.className = 'attendance-calendar-date';
    const number = document.createElement('strong');
    number.textContent = String(day);
    tile.appendChild(number);

    if (completed.has(dateKey)) {
      tile.classList.add('is-complete');
      tile.title = 'Reading completed';
      tile.setAttribute('aria-label', monthName + ' ' + day + ': completed');
      const check = document.createElement('small');
      check.textContent = '✓';
      tile.appendChild(check);
      monthCompleted++;
    } else if (dateKey > today) {
      tile.classList.add('is-future');
      tile.title = 'Upcoming day';
      tile.setAttribute('aria-label', monthName + ' ' + day + ': upcoming');
    } else {
      tile.classList.add('is-missed');
      tile.title = 'No attendance recorded';
      tile.setAttribute('aria-label', monthName + ' ' + day + ': not recorded');
    }

    if (dateKey === today) tile.classList.add('is-today');
    calendar.appendChild(tile);
  }
  if (note) note.textContent = monthCompleted + ' of ' + daysInMonth + ' days completed in ' + monthName + ' ' + year + '.';
}

function showStreakCelebration(days) {
  const overlay = $('streakCelebration');
  const number = $('streakCelebrationNumber');
  const title = $('streakCelebrationTitle');
  const confetti = $('streakCelebrationConfetti');
  if (!overlay || !number || !title || !confetti) return;

  number.textContent = String(days);
  title.textContent = days + '-Day Reading Streak';
  confetti.replaceChildren();
  for (let i = 0; i < 46; i++) {
    const piece = document.createElement('i');
    piece.className = 'streak-confetti-piece';
    piece.style.setProperty('--confetti-x', (Math.random() * 100) + '%');
    piece.style.setProperty('--confetti-delay', (Math.random() * 1.1) + 's');
    piece.style.setProperty('--confetti-rotate', (Math.random() * 720 - 360) + 'deg');
    confetti.appendChild(piece);
  }
  overlay.hidden = false;
  document.body.classList.add('streak-celebration-open');
  $('closeStreakCelebration')?.focus();
}

function closeStreakCelebration() {
  const overlay = $('streakCelebration');
  if (!overlay) return;
  overlay.hidden = true;
  document.body.classList.remove('streak-celebration-open');
}

function setupStreakCelebration() {
  $('closeStreakCelebration')?.addEventListener('click', closeStreakCelebration);
  $('streakCelebration')?.addEventListener('click', event => {
    if (event.target.id === 'streakCelebration') closeStreakCelebration();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeStreakCelebration();
  });
}


/* =========================================
   ATTENDANCE HISTORY
========================================= */

function createAttendanceItem(record) {
  const item = document.createElement('div');
  item.className = 'attendance-item';

  const check = document.createElement('span');
  check.className = 'attendance-check';
  check.textContent = '✓';

  const details = document.createElement('div');
  details.className = 'attendance-details';

  const chapter = document.createElement('b');
  chapter.textContent = record.chapter_reference || 'Bible study';

  const date = document.createElement('small');

  if (record.study_date) {
    const parsedDate = dateFromString(record.study_date);

    date.textContent = new Intl.DateTimeFormat('en-NG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: TIME_ZONE
    }).format(parsedDate);
  }

  details.append(chapter, date);
  item.append(check, details);

  return item;
}

function displayAttendanceHistory(records) {
  const history = $('attendanceHistory');

  if (!history) return;

  history.replaceChildren();

  if (!records.length) {
    const empty = document.createElement('div');

    empty.className = 'attendance-empty';
    empty.textContent = 'No attendance has been recorded yet.';

    history.appendChild(empty);
    return;
  }

  records.forEach(record => {
    history.appendChild(createAttendanceItem(record));
  });
}


/* =========================================
   LOAD ATTENDANCE
========================================= */

function applyAttendanceRecords(records = []) {
  const today = getLagosDate();
  const planState = setAttendanceLockState();
  const validRecords = records.filter(record => isPlanAttendanceDate(record.study_date, today));
  const attendanceDates = validRecords.map(record => record.study_date);
  const count = validRecords.length;

  const rate = Math.min(100, Math.round((count / 365) * 100));
  const markedToday = planState === 'active' && attendanceDates.includes(today);
  const markButton = $('markAttendanceButton');

  if (markButton && planState === 'active') {
    markButton.disabled = markedToday;
    markButton.classList.toggle('is-complete', markedToday);
    markButton.textContent = markedToday
      ? "You've already marked your attendance"
      : 'Done – Mark My Attendance';
  }

  const streak = calculateStreak(attendanceDates);
  const countElement = $('attendanceCount');
  const rateElement = $('attendanceRate');
  const streakElement = $('attendanceStreak');

  if (countElement) countElement.textContent = `${count} / 365`;
  if (rateElement) rateElement.textContent = `${rate}%`;
  if (streakElement) streakElement.textContent = `${streak} days`;
  const longestElement = $('attendanceLongestStreakStat');
  if (longestElement) longestElement.textContent = `${calculateLongestStreak(attendanceDates)} days`;

  renderAttendanceCalendar(attendanceDates);
  displayAttendanceHistory(validRecords);
}

async function loadAttendancePage(sb, hasCache = false) {
  const history = $('attendanceHistory');

  try {
    const { data, error } = await sb
      .from('attendance')
      .select('study_date, chapter_reference, created_at')
      .eq('user_id', currentUser.id)
      .order('study_date', {
        ascending: false
      });

    if (error) throw error;

    const records = data || [];
    writePageCache('attendance', currentUser.id, records);
    applyAttendanceRecords(records);

  } catch (error) {
    console.error('Attendance loading error:', error);

    if (!hasCache) {
      if (history) {
        history.textContent =
          error.message || 'Unable to load attendance history.';
      }

      const markButton = $('markAttendanceButton');
      if (markButton) {
        markButton.disabled = true;
        markButton.textContent = 'Attendance unavailable';
        markButton.classList.remove('is-complete');
      }
      ['attendanceCount', 'attendanceRate', 'attendanceStreak'].forEach(id => {
        const element = $(id);
        if (element) element.textContent = '—';
      });
    }
    toast(friendlyAuthError(error));
  } finally {
    markPageHydrated();
  }
}


/* =========================================
   THEME
========================================= */

function setupThemeToggle() {
  const button = $('themeToggle');

  let theme = localStorage.getItem('dw-theme') || 'light';

  function applyTheme(value) {
    theme = value;

    document.documentElement.dataset.theme = theme;

    localStorage.setItem('dw-theme', theme);
    syncThemeLogos(theme);

    if (button) {
      button.setAttribute(
        'aria-label',
        theme === 'dark'
          ? 'Switch to light mode'
          : 'Switch to dark mode'
      );

      button.setAttribute(
        'aria-pressed',
        String(theme === 'dark')
      );
    }
  }

  applyTheme(theme);

  button?.addEventListener('click', () => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  });
}


/* =========================================
   QUICK ACTIONS
========================================= */

function setupQuickActions() {
  const toggle = $('quickActionsToggle');
  const menu = $('quickActionsMenu');
  const backdrop = $('quickActionsBackdrop');
  const close = $('quickActionsClose');

  if (!toggle || !menu || !backdrop || !close) return;

  function openMenu() {
    menu.classList.add('is-open');
    backdrop.hidden = false;

    toggle.classList.add('is-open');
    toggle.setAttribute('aria-expanded', 'true');

    menu.setAttribute('aria-hidden', 'false');

    document.body.classList.add('quick-actions-open');
  }

  function closeMenu() {
    menu.classList.remove('is-open');
    backdrop.hidden = true;

    toggle.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');

    menu.setAttribute('aria-hidden', 'true');

    document.body.classList.remove('quick-actions-open');
  }

  toggle.addEventListener('click', () => {
    menu.classList.contains('is-open')
      ? closeMenu()
      : openMenu();
  });

  close.addEventListener('click', closeMenu);
  backdrop.addEventListener('click', closeMenu);

  menu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', closeMenu);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu();
  });
}


/* =========================================
   LOGOUT
========================================= */

function setupLogout() {
  const button = $('logoutButton') || $('topLogoutButton');

  if (!button) return;

  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Logging out...';

    try {
      const sb = await getSupabase();

      const { error } = await sb.auth.signOut();

      if (error) throw error;

      window.location.replace('../index.html');

    } catch (error) {
      console.error('Logout error:', error);

      toast(friendlyAuthError(error));

      button.disabled = false;
      button.textContent = 'Log out';
    }
  });
}


/* =========================================
   AUTHENTICATION
========================================= */

async function checkAuthentication(hasCache = false) {
  try {
    const sb = await getSupabase();

    const {
      data,
      error
    } = await sb.auth.getSession();

    if (error) throw error;

    const user = data?.session?.user || null;

    if (!user) {
      window.location.replace('../auth/login.html');
      return;
    }

    currentUser = user;

    await loadAttendancePage(sb, hasCache);

  } catch (error) {
    console.error('Attendance authentication error:', error);
    markPageHydrated();
    toast(friendlyAuthError(error));
  }
}


/* =========================================
   INITIALIZATION
========================================= */

function showAttendanceSuccess() {
  const overlay = $('attendanceSuccessModal');
  if (!overlay) return;
  overlay.hidden = false;
  document.body.classList.add('attendance-success-open');
  $('closeAttendanceSuccess')?.focus();
}

function closeAttendanceSuccess() {
  const overlay = $('attendanceSuccessModal');
  if (!overlay) return;
  overlay.hidden = true;
  document.body.classList.remove('attendance-success-open');

  const button = $('markAttendanceButton');
  if (button) {
    button.disabled = true;
    button.textContent = "You've already marked your attendance";
    button.classList.add('is-complete');
  }
}

async function markTodayAttendance() {
  const button = $('markAttendanceButton');
  if (!button || !currentUser || button.disabled) return;
  if (!isTestingAccount() && getPlanState() !== 'active') {
    setAttendanceLockState();
    return;
  }
  button.disabled = true;
  button.textContent = 'Saving attendance...';

  try {
    const sb = await getSupabase();
    const today = getLagosDate();
    const chapter = todayPlanReference();
    const { data: existing, error: lookupError } = await sb.from('attendance')
      .select('study_date').eq('user_id', currentUser.id).eq('study_date', today).maybeSingle();
    if (lookupError) throw lookupError;

    if (existing) {
      button.disabled = true;
      button.textContent = "You've already marked your attendance";
      button.classList.add('is-complete');
      return;
    }

    const { error: insertError } = await sb.from('attendance').insert({
      user_id: currentUser.id,
      study_date: today,
      chapter_reference: chapter || 'Bible study'
    });
    if (insertError) throw insertError;

    // The database has confirmed the attendance. Never undo this saved state
    // because of a later, nonessential streak/history refresh failure.
    button.disabled = true;
    button.textContent = "You've already marked your attendance";
    button.classList.add('is-complete');
    showAttendanceSuccess();

    try {
      const { data: previousRecords, error: streakError } = await sb.from('attendance')
        .select('study_date').eq('user_id', currentUser.id).lt('study_date', today);
      if (streakError) throw streakError;
      const newStreak = calculateStreak([...(previousRecords || []).map(record => record.study_date), today]);
      if (STREAK_MILESTONES.includes(newStreak)) {
        $('closeAttendanceSuccess')?.addEventListener('click', () => showStreakCelebration(newStreak), { once: true });
      }
      await loadAttendancePage(sb);
    } catch (followUpError) {
      console.warn('Attendance saved; optional streak refresh failed:', followUpError);
    }
  } catch (error) {
    console.error('Mark attendance:', error);
    toast(friendlyAuthError(error));
    button.disabled = false;
    button.textContent = 'Done – Mark My Attendance';
  }
}

async function initAttendance() {
  setupThemeToggle();
  setupQuickActions();
  setupLogout();
  setupStreakCelebration();
  $('closeAttendanceSuccess')?.addEventListener('click', closeAttendanceSuccess);
  $('attendanceSuccessModal')?.addEventListener('click', event => {
    if (event.target.id === 'attendanceSuccessModal') closeAttendanceSuccess();
  });
  $('markAttendanceButton')?.addEventListener('click', markTodayAttendance);

  const cachedSession = readCachedAuthSession();
  const cachedRecords = cachedSession?.user?.id
    ? readPageCache('attendance', cachedSession.user.id)?.data
    : null;

  if (cachedSession?.user && Array.isArray(cachedRecords)) {
    currentUser = cachedSession.user;
    applyAttendanceRecords(cachedRecords);
    markPageHydrated();
  } else {
    const markButton = $('markAttendanceButton');
    if (markButton) {
      markButton.disabled = true;
      markButton.textContent = 'Loading attendance...';
      markButton.classList.remove('is-complete');
    }

    ['attendanceCount', 'attendanceRate', 'attendanceStreak'].forEach(id => {
      const element = $(id);
      if (element) element.textContent = '—';
    });

    const history = $('attendanceHistory');
    if (history) {
      history.innerHTML =
        '<div class="attendance-loading">Loading attendance history...</div>';
    }

    setAttendanceLockState();
  }

  await checkAuthentication(Array.isArray(cachedRecords));
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    initAttendance,
    { once: true }
  );
} else {
  initAttendance();
}

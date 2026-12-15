import { MONTHS, MONTH_STYLES, chapterAt, rangeForMonth, getPlanDayNumber, getLagosDate, isMonthAvailable, isTestAccess } from '../bible/reading-plan.js';
import { getSupabase, readCachedAuthSession } from '../supabase.js';
import { toast, friendlyAuthError, markPageHydrated, syncThemeLogos } from '../helpers.js';

const page = document.body.dataset.page;
const themeButton = document.getElementById('themeToggle');
let theme = localStorage.getItem('dw-theme') || 'light';
function applyTheme(value) {
  theme = value;
  document.documentElement.dataset.theme = value;
  localStorage.setItem('dw-theme', value);
  syncThemeLogos(value);
  themeButton?.setAttribute('aria-label', value === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  themeButton?.setAttribute('aria-pressed', String(value === 'dark'));
}
applyTheme(theme);
themeButton?.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

const menu = document.getElementById('quickActionsMenu');
const backdrop = document.getElementById('quickActionsBackdrop');
const quickButton = document.getElementById('quickActionsToggle');
const quickClose = document.getElementById('quickActionsClose');
function closeMenu() {
  menu?.classList.remove('is-open');
  if (backdrop) backdrop.hidden = true;
  quickButton?.setAttribute('aria-expanded', 'false');
  menu?.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('quick-actions-open');
}
function openMenu() {
  menu?.classList.add('is-open');
  if (backdrop) backdrop.hidden = false;
  quickButton?.setAttribute('aria-expanded', 'true');
  menu?.setAttribute('aria-hidden', 'false');
  document.body.classList.add('quick-actions-open');
}
quickButton?.addEventListener('click', () => menu?.classList.contains('is-open') ? closeMenu() : openMenu());
quickClose?.addEventListener('click', closeMenu);
backdrop?.addEventListener('click', closeMenu);
menu?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });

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

function monthHref(index) { return `month.html?m=${index}`; }
function renderMonths(email) {
  const container = document.getElementById('monthList');
  if (!container) return;
  container.innerHTML = MONTHS.map((month, index) => {
    const available = isMonthAvailable(index, email);
    const status = available ? '✓ Available' : '🔒 Locked';
    return `<a class="month-row ${available ? 'available' : 'locked'}" style="--month-gradient:linear-gradient(105deg,${MONTH_STYLES[index]})" href="${monthHref(index)}" data-month="${index}" aria-label="${month}, ${available ? 'available' : 'locked'}"><div class="month-row-main"><div class="month-title-line"><h2>${month}</h2><span class="month-status">${status}</span></div><p>${rangeForMonth(index)}</p></div><span class="month-chevron" aria-hidden="true">›</span></a>`;
  }).join('');
}
function renderDays(email = '') {
  const params = new URLSearchParams(window.location.search);
  const raw = Number(params.get('m') ?? 0);
  const monthIndex = Number.isInteger(raw) ? Math.max(0, Math.min(11, raw)) : 0;
  const month = MONTHS[monthIndex];
  const days = new Date(2027, monthIndex + 1, 0).getDate();
  const title = document.getElementById('selectedMonthTitle');
  const range = document.getElementById('selectedMonthRange');
  const container = document.getElementById('monthDays');
  if (title) title.textContent = `${month} 2027`;
  if (range) range.textContent = rangeForMonth(monthIndex);
  if (!container) return;
  const today = getLagosDate();
  const monthAvailable = isMonthAvailable(monthIndex, email);
  const todayDay = today.year === 2027 && today.month === monthIndex + 1
    ? today.day
    : (today.year > 2027 || (today.year === 2027 && today.month > monthIndex + 1) ? days : 0);
  container.innerHTML = Array.from({ length: days }, (_, offset) => {
    const day = offset + 1;
    const dayNumber = getPlanDayNumber(2027, monthIndex + 1, day);
    const reference = chapterAt(dayNumber);
    const available = isTestAccess(email) || (monthAvailable && day <= todayDay);
    const isToday = day === todayDay;
    const href = `day.html?m=${monthIndex}&d=${day}`;
    const gradient = `linear-gradient(105deg,${MONTH_STYLES[(monthIndex + offset) % MONTH_STYLES.length]})`;
    const cardContent = `<span class="day-number">${String(dayNumber).padStart(2, '0')}</span><span class="day-detail"><b>${month} ${day}</b><small>${reference}</small></span><span class="day-status">${available ? (isToday ? 'Today · Read →' : 'Available →') : '🔒 Locked'}</span>`;
    return available
      ? `<a class="day-row day-open" style="--month-gradient:${gradient}" href="${href}">${cardContent}</a>`
      : `<div class="day-row day-locked" style="--month-gradient:${gradient}" aria-disabled="true">${cardContent}</div>`;
  }).join('');
}

async function init() {
  const cachedSession = readCachedAuthSession();
  const cachedEmail = cachedSession?.user?.email || '';

  if (cachedSession?.user) {
    if (page === 'study') renderMonths(cachedEmail);
    if (page === 'month') renderDays(cachedEmail);
    markPageHydrated();
  }

  try {
    const sb = await getSupabase();
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    const user = data?.session?.user;
    if (!user) {
      window.location.replace('../auth/login.html');
      return;
    }
    const email = user.email || '';
    if (!cachedSession?.user || email !== cachedEmail) {
      if (page === 'study') renderMonths(email);
      if (page === 'month') renderDays(email);
    }
    markPageHydrated();
  } catch (error) {
    console.error('Reading plan page:', error);
    markPageHydrated();
    toast(friendlyAuthError(error));
  }
}
init();

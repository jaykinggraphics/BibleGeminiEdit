/* Shared Daily Word poster markup.
 * Both the public homepage and dashboard call this same renderer so
 * structural poster changes are made once and appear in both places.
 */
function createDailyVersePoster({
  verse,
  reference,
  full = false,
  appearance = 'dark',
  background = 'linear-gradient(145deg,#101a31 0%,#315d72 48%,#e5b96f 100%)',
  logo = 'assets/logo1.png',
  assetPrefix = ''
} = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = `${full ? 'daily-poster-full' : 'daily-verse-preview'} daily-poster-${appearance === 'light' ? 'light' : 'dark'}`;
  wrapper.style.setProperty('--daily-poster-background', background);
  if (assetPrefix) wrapper.dataset.posterAssetPrefix = assetPrefix;

  const brand = document.createElement('div');
  brand.className = 'daily-poster-brand';

  const logoImage = document.createElement('img');
  logoImage.src = logo;
  logoImage.alt = 'Daily Word';
  brand.appendChild(logoImage);

  const verseArea = document.createElement('div');
  verseArea.className = 'daily-poster-verse-area';

  const quote = document.createElement('span');
  quote.className = 'daily-poster-quote';
  quote.textContent = `“${verse || ''}”`;
  quote.dataset.verseLength = String(String(verse || '').length);

  const referenceText = document.createElement('span');
  referenceText.className = 'daily-poster-reference';
  referenceText.textContent = reference || '';

  const label = document.createElement('span');
  label.className = 'daily-poster-label';
  label.textContent = 'VERSE OF THE DAY';

  verseArea.append(quote, referenceText, label);
  wrapper.append(brand, verseArea);
  return wrapper;
}


/* One artwork selector shared by the homepage and dashboard. */
function getDailyVersePosterSvgDataUrl({ dateKey, chapterReference } = {}) {
  try {
    if (!window.VerseBG ||
        typeof window.VerseBG.entryForDay !== 'function' ||
        typeof window.VerseBG.svg !== 'function') return null;

    const parts = String(dateKey || '').split('-').map(Number);
    const year = parts[0], month = parts[1], day = parts[2];
    let dayNumber = 1;

    if (year === 2027 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      dayNumber = Math.floor(
        (Date.UTC(year, month - 1, day) - Date.UTC(2027, 0, 1)) / 86400000
      ) + 1;
    }
    if (dayNumber < 1 || dayNumber > 365) return null;

    const expected = String(chapterReference || '').trim();
    if (!expected) return null;
    const entry = expected.toLowerCase() === 'genesis 1'
      ? window.VerseBG.entryForDay(1)
      : window.VerseBG.entryForDay(dayNumber);

    if (!entry || String(entry.ref).trim() !== expected) {
      console.warn('Daily Word illustration plan mismatch:', entry?.ref, expected);
      return null;
    }

    const scene = expected.toLowerCase() === 'genesis 1' ? 'light' : entry.scene;
    const svg = window.VerseBG.svg(scene, { width: 2160, height: 2700 });
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  } catch (error) {
    console.warn('Daily Word SVG poster background:', error);
    return null;
  }
}

/* Shared action row used by the public homepage and signed-in dashboard. */
function createDailyVerseActions() {
  const actions = document.createElement('div');
  actions.className = 'daily-verse-social';
  const definitions = [
    ['like', 'Like this verse', '<path d="M20.8 8.6c0 5.4-8.8 11-8.8 11s-8.8-5.6-8.8-11A4.6 4.6 0 0 1 12 6.5a4.6 4.6 0 0 1 8.8 2.1Z"/>', 'Like'],
    ['comment', 'Comment on this verse', '<path d="M20.5 11.5a8.2 8.2 0 0 1-8.5 8.2 9.1 9.1 0 0 1-4-.9L3 20l1.4-4.5a8 8 0 0 1-1.4-4A8.2 8.2 0 0 1 11.5 3h.5a8.2 8.2 0 0 1 8.5 8.5Z"/>', 'Comment'],
    ['share', 'Share this verse', '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/>', 'Share'],
    ['more', 'More verse options', '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', 'More']
  ];
  definitions.forEach(([key, label, path, caption]) => {
    const item = document.createElement('div');
    item.className = 'daily-verse-action' + (key === 'more' ? ' daily-verse-more' : '');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.dailyAction = key;
    button.setAttribute('aria-label', label);
    button.title = caption;
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
    const count = document.createElement('span');
    count.className = 'daily-verse-action-count';
    count.id = 'dailyVerse' + key[0].toUpperCase() + key.slice(1) + 'Count';
    if (key === 'more') { count.setAttribute('aria-hidden', 'true'); count.innerHTML = '&nbsp;'; }
    else count.textContent = '0';
    const text = document.createElement('span');
    text.className = 'daily-verse-action-label';
    text.textContent = caption;
    item.append(button, count, text);
    if (key === 'more') {
      const menu = document.createElement('div');
      menu.className = 'daily-verse-more-menu';
      menu.id = 'dailyVerseMoreMenu';
      menu.innerHTML = '<button type="button" data-daily-more="chapter">Read full chapter</button><button type="button" data-daily-more="compare">Compare versions</button>';
      item.appendChild(menu);
    }
    actions.appendChild(item);
  });
  return actions;
}


function fitDailyVersePoster(poster) {
  if (!poster || !poster.isConnected) return;
  const verseArea = poster.querySelector('.daily-poster-verse-area');
  const brand = poster.querySelector('.daily-poster-brand');
  if (!verseArea || !brand) return;

  const mobile = window.matchMedia('(max-width:700px)').matches;
  const minimum = mobile ? 14 : 16;
  let size = poster.classList.contains('daily-poster-full')
    ? (mobile ? 24 : 25)
    : (mobile ? 20 : 22);
  const style = getComputedStyle(poster);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const gap = parseFloat(style.rowGap || style.gap) || 0;
  const available = Math.max(
    90,
    poster.clientHeight - brand.getBoundingClientRect().height - padding - gap * 2 - 8
  );

  for (; size >= minimum; size--) {
    poster.style.setProperty('--daily-poster-fit-size', size + 'px');
    if (verseArea.getBoundingClientRect().height <= available) break;
  }
  const dense = verseArea.getBoundingClientRect().height > available;
  poster.classList.toggle('daily-poster-dense', dense);
  if (dense) poster.style.setProperty('--daily-poster-fit-size', minimum + 'px');
}

function applyDailyVersePosterAppearance(appearance, poster) {
  const selected = appearance === 'light' ? 'light' : 'dark';
  if (!poster) return;
  poster.classList.toggle('daily-poster-light', selected === 'light');
  poster.classList.toggle('daily-poster-dark', selected === 'dark');
  const logo = poster.querySelector('.daily-poster-brand img');
  if (logo) {
    const prefix = poster.closest('[data-poster-asset-prefix]')?.dataset.posterAssetPrefix || '';
    logo.src = prefix + (selected === 'light' ? 'assets/logo2.png' : 'assets/logo1.png');
  }
  requestAnimationFrame(() => fitDailyVersePoster(poster));
}

window.createDailyVersePoster = createDailyVersePoster;
window.fitDailyVersePoster = fitDailyVersePoster;
window.applyDailyVersePosterAppearance = applyDailyVersePosterAppearance;
window.createDailyVerseActions = createDailyVerseActions;

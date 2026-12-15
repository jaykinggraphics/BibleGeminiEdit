
(() => {
'use strict';

/* =========================================
   365 BIBLE READING — HOMEPAGE JAVASCRIPT
   Independent of app.js
========================================= */

/* 1. SUPABASE CONNECTION */

const SUPABASE_URL = 'https://rziqsnbvitjjhxqofvrb.supabase.co';
const SUPABASE_KEY = 'sb_publishable_dqL3EKKl3zZdfqhpoBHqwA_WjJntbih';

let supabaseClient = null;
let supabaseClientPromise = null;
let currentUser = null;
let isPrivatePreviewMode = false;

/* Only this signed-in test account can preview the 2027 launch before it begins. */
const PRIVATE_PREVIEW_EMAILS = new Set([
    'joshuaiyanu249@gmail.com'
]);

/* 2. LOAD SUPABASE LIBRARY */

async function loadSupabaseLibrary() {
    if (window.supabase?.createClient) return;

    return new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-supabase-library]');

        if (existing) {
            if (window.supabase?.createClient) return resolve();

            existing.addEventListener('load', resolve, { once: true });
            existing.addEventListener('error', () => reject(new Error('Unable to load Supabase.')), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
        script.dataset.supabaseLibrary = 'true';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Unable to load Supabase. Check your internet connection.'));
        document.head.appendChild(script);
    });
}

/* 3. LOAD VERSE BACKGROUND ENGINE */

async function loadVerseBackground() {
    if (window.VerseBG) return;

    return new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-verse-background]');

        if (existing) {
            if (window.VerseBG) return resolve();

            existing.addEventListener('load', () => {
                if (window.VerseBG) resolve();
                else reject(new Error('Verse Background engine loaded but VerseBG was not found.'));
            }, { once: true });

            existing.addEventListener('error', () => {
                reject(new Error('Unable to load js/verse-background.js.'));
            }, { once: true });

            return;
        }

        const script = document.createElement('script');
        script.src = 'js/verse-background.js';
        script.dataset.verseBackground = 'true';

        script.onload = () => {
            if (window.VerseBG) resolve();
            else reject(new Error('Verse Background engine loaded but VerseBG was not found.'));
        };

        script.onerror = () => {
            reject(new Error('Unable to load js/verse-background.js. Check the file path.'));
        };

        document.head.appendChild(script);
    });
}



const HOMEPAGE_HERO_CACHE_KEY = 'dailyword_homepage_hero_url_v2';

function setHomepageHeroImage(url) {
    const images = [...document.querySelectorAll('[data-homepage-hero-image]')];
    if (!url) return Promise.resolve();

    return Promise.all(images.map(img => new Promise(resolve => {
        let settled = false;
        const finish = (show) => {
            if (settled) return;
            settled = true;
            if (show) img.style.visibility = 'visible';
            resolve();
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        if (img.dataset.loadedHeroUrl === url && img.complete && img.naturalWidth > 0) {
            finish(true);
            return;
        }
        img.style.visibility = 'hidden';
        img.src = url;
        if (img.complete && img.naturalWidth > 0) finish(true);
    })));
}

async function loadAdminHomepageHeroImage() {
    const images = [...document.querySelectorAll('[data-homepage-hero-image]')];
    let cachedUrl = '';

    // Paint the last successfully published image immediately on repeat visits.
    try {
        cachedUrl = String(localStorage.getItem(HOMEPAGE_HERO_CACHE_KEY) || '').trim();
    } catch (_) {}

    if (cachedUrl) {
        images.forEach(img => { img.dataset.loadedHeroUrl = cachedUrl; });
        await setHomepageHeroImage(cachedUrl);
    } else {
        images.forEach(img => {
            img.style.visibility = 'hidden';
            img.removeAttribute('src');
        });
    }

    // Revalidate quietly using direct REST so the hero image doesn't wait on supabase-js CDN initialization.
    try {
        const res = await fetch(
            `${SUPABASE_URL}/rest/v1/daily_word_site_settings?select=setting_value&setting_key=eq.homepage_hero_image_url&limit=1`,
            {
                headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${SUPABASE_KEY}`
                }
            }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = await res.json();
        const data = Array.isArray(rows) ? rows[0] : rows;

        const latestUrl = String(data?.setting_value || '').trim();
        if (!latestUrl) return;

        if (latestUrl === cachedUrl) {
            if (!cachedUrl) {
                await setHomepageHeroImage(latestUrl);
                images.forEach(img => { img.dataset.loadedHeroUrl = latestUrl; });
            }
            try { localStorage.setItem(HOMEPAGE_HERO_CACHE_KEY, latestUrl); } catch (_) {}
            return;
        }

        await setHomepageHeroImage(latestUrl);
        const loaded = images.length > 0 && images.every(img => img.complete && img.naturalWidth > 0);
        if (loaded) {
            images.forEach(img => { img.dataset.loadedHeroUrl = latestUrl; });
            try { localStorage.setItem(HOMEPAGE_HERO_CACHE_KEY, latestUrl); } catch (_) {}
        } else if (!cachedUrl) {
            images.forEach(img => { img.style.visibility = 'hidden'; });
        }
    } catch (error) {
        // Keep a previously cached image visible during a temporary network outage.
        console.warn('The homepage hero image could not be refreshed:', error.message);
    }
}
function startHomepageInactivityGuard(sb) {
    const key = 'dailyword_last_activity_v1';
    const limit = 3 * 60 * 60 * 1000;
    let timer = null;
    const path = location.pathname;
    const privatePage = path.includes('/pages/') || path.includes('/auth/');
    const logoutIfIdle = async () => {
        if (Date.now() - Number(localStorage.getItem(key) || 0) < limit) return false;
        await sb.auth.signOut({ scope: 'local' });
        if (privatePage) location.replace(path.includes('/pages/') ? '../auth/login.html' : 'login.html');
        else location.reload();
        return true;
    };
    const arm = async () => {
        clearTimeout(timer);
        const remaining = limit - (Date.now() - Number(localStorage.getItem(key) || Date.now()));
        if (remaining <= 0) { await logoutIfIdle(); return; }
        timer = setTimeout(logoutIfIdle, remaining);
    };
    const activity = () => { localStorage.setItem(key, String(Date.now())); arm(); };
    const events = ['pointerdown','pointermove','keydown','scroll','touchstart','click','input','change'];
    events.forEach(name => document.addEventListener(name, activity, {passive:true}));
    window.addEventListener('storage', event => { if (event.key === key) arm(); });
    sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session?.user) activity();
        if (event === 'SIGNED_OUT') clearTimeout(timer);
    });
    (async () => {
        const { data } = await sb.auth.getSession();
        if (!data.session) return;
        const storedLast = Number(localStorage.getItem(key) || 0);
        const signedInAt = Date.parse(data.session.user?.last_sign_in_at || '') || 0;
        if (signedInAt > storedLast) localStorage.setItem(key, String(signedInAt));
        else if (!storedLast) localStorage.setItem(key, String(Date.now()));
        if (!(await logoutIfIdle())) arm();
    })();
}

async function getSupabase() {
    if (supabaseClient) return supabaseClient;

    // Several homepage sections can request Supabase at the same time.
    // Share one in-flight initialization instead of creating duplicate clients.
    if (!supabaseClientPromise) {
        supabaseClientPromise = (async () => {
            await loadSupabaseLibrary();
            const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
            supabaseClient = client;
            startHomepageInactivityGuard(client);
            return client;
        })().catch(error => {
            supabaseClientPromise = null;
            throw error;
        });
    }

    return supabaseClientPromise;
}


/* 2. GENERAL HELPERS */

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}

function escapeAttribute(value) {
    return escapeHTML(value);
}

function showToast(message) {
    let toast = document.getElementById('indexToast');

    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'indexToast';

        Object.assign(toast.style, {
            position: 'fixed',
            bottom: '25px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: '999999',
            background: '#542407',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: '10px',
            fontSize: '14px',
            boxShadow: '0 5px 20px rgba(0,0,0,.2)',
            maxWidth: '90%',
            textAlign: 'center'
        });

        document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.hidden = false;

    clearTimeout(toast.hideTimer);
    toast.hideTimer = setTimeout(() => {
        toast.hidden = true;
    }, 3000);
}

function friendlyAuthError(error) {
    const message = (error?.message || '').toLowerCase();

    if (message.includes('network')) {
        return 'A network error occurred. Check your internet connection.';
    }

    return error?.message || 'Something went wrong. Please try again.';
}


/* 3. LIGHT AND DARK THEME */

function currentLogoPath() {
    const mode =
        document.documentElement.dataset.theme ||
        localStorage.getItem('dw-theme') ||
        'light';

    return `assets/${mode === 'dark' ? 'logo1.png' : 'logo2.png'}`;
}

function refreshThemeLogos() {
    const source = currentLogoPath();

    document.querySelectorAll('[data-theme-logo]').forEach(img => {
        img.src = source;
    });

    document.querySelectorAll('.daily-poster-brand img').forEach(img => {
        const poster = img.closest('.daily-poster-full, .daily-verse-preview');
        if (poster) updateDailyPosterLogoForBackground(poster);
    });
}

function setupTheme() {
    let theme = localStorage.getItem('dw-theme') || 'light';

    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    refreshThemeLogos();
    document.documentElement.classList.remove('dw-logo-pending');

    const button = document.getElementById('themeToggle');
    if (!button) return;

    function updateButton() {
        button.setAttribute(
            'aria-label',
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
        );

        button.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    }

    updateButton();

    button.onclick = () => {
        theme =
            document.documentElement.dataset.theme === 'dark'
                ? 'light'
                : 'dark';

        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme;
        localStorage.setItem('dw-theme', theme);

        refreshThemeLogos();
        updateButton();
    };
}


/* 4. 2027 BIBLE READING PLAN */

const books = [
    ['Genesis',50],['Exodus',40],['Leviticus',27],
    ['Numbers',36],['Deuteronomy',34],['Joshua',24],
    ['Judges',21],['Ruth',4],['1 Samuel',31],
    ['2 Samuel',24],['1 Kings',22],['2 Kings',25],
    ['1 Chronicles',29],['2 Chronicles',36],['Ezra',10],
    ['Nehemiah',13],['Esther',10],['Job',42],
    ['Psalms',150],['Proverbs',31],['Ecclesiastes',12],
    ['Song of Solomon',8],['Isaiah',66],['Jeremiah',52],
    ['Lamentations',5],['Ezekiel',48],['Daniel',12],
    ['Hosea',14],['Joel',3],['Amos',9],
    ['Obadiah',1],['Jonah',4],['Micah',7],
    ['Nahum',3],['Habakkuk',3],['Zephaniah',3],
    ['Haggai',2],['Zechariah',14],['Malachi',4],
    ['Matthew',28],['Mark',16],['Luke',24],
    ['John',21],['Acts',28],['Romans',16],
    ['1 Corinthians',16],['2 Corinthians',13],
    ['Galatians',6],['Ephesians',6],['Philippians',4],
    ['Colossians',4],['1 Thessalonians',5],
    ['2 Thessalonians',3],['1 Timothy',6],
    ['2 Timothy',4],['Titus',3],['Philemon',1],
    ['Hebrews',13],['James',5],['1 Peter',5],
    ['2 Peter',3],['1 John',5],['2 John',1],
    ['3 John',1],['Jude',1],['Revelation',22]
];

function chapterAt(number) {
    let remaining = number;

    for (const [book, count] of books) {
        if (remaining <= count) return `${book} ${remaining}`;
        remaining -= count;
    }

    return 'End of reading plan';
}

function getLagosDate() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Lagos',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric'
    }).formatToParts(new Date());

    const values = {};
    parts.forEach(part => values[part.type] = Number(part.value));

    return {
        year: values.year,
        month: values.month,
        day: values.day
    };
}

function todayPlanReference() {
    const today = getLagosDate();

    if (today.year !== 2027) return isPrivatePreviewMode ? 'Genesis 1' : null;

    const dayOfYear = Math.floor(
        (
            Date.UTC(today.year, today.month - 1, today.day) -
            Date.UTC(2027, 0, 1)
        ) / 86400000
    ) + 1;

    return dayOfYear >= 1 && dayOfYear <= 365
        ? chapterAt(dayOfYear)
        : 'Genesis 1';
}


/* 5. BIBLE API AND TRANSLATIONS */

const BIBLE_TRANSLATIONS = {
    KJV: {
        name: 'King James Version',
        id: 'de4e12af7f28f599-02'
    },
    NKJV: {
        name: 'New King James Version',
        id: '63097d2a0a2f7db3-01'
    },
    NIV: {
        name: 'New International Version',
        id: '78a9f6124f344018-01'
    },
    CEV: {
        name: 'Contemporary English Version',
        id: '555fef9a6cb31151-01'
    },
    WEB: {
        name: 'World English Bible',
        id: '9879dbb7cfe39e4d-04'
    },
    YORUBA: {
        name: 'Yoruba Bible',
        id: 'b8d1feac6e94bd74-01'
    },
    IGBO: {
        name: 'Igbo Bible',
        id: 'a36fc06b086699f1-02'
    },
    HAUSA: {
        name: 'Hausa Bible',
        id: '0ab0c764d56a715d-02'
    }
};

async function bibleRequest(payload) {
    const useDirectOnly = location.origin === 'https://365biblereading.pages.dev';
    let response;

    if (!useDirectOnly) {
        try {
            const proxyRes = await fetch('/api/bible', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (proxyRes.status !== 404 && proxyRes.status !== 405) {
                response = proxyRes;
            }
        } catch {
            // Fall back to direct Supabase edge function if proxy is unavailable.
        }
    }

    if (!response) {
        response = await fetch(`${SUPABASE_URL}/functions/v1/bible`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error('The Bible service returned an invalid response.');
    }

    if (!response.ok) {
        throw new Error(
            result.error ||
            result.message ||
            'Unable to retrieve Bible content.'
        );
    }

    return result;
}

function responseArray(result) {
    if (Array.isArray(result?.data)) return result.data;
    if (Array.isArray(result?.data?.books)) return result.data.books;
    if (Array.isArray(result?.data?.chapters)) return result.data.chapters;
    if (Array.isArray(result?.books)) return result.books;
    return [];
}

function responseObject(result) {
    return result?.data?.id
        ? result.data
        : result?.data?.chapter || result?.data || result;
}

function normalizeBookName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getChapterNumber(chapter) {
    if (!chapter) return null;

    if (chapter.number && String(chapter.number).toLowerCase() !== 'intro') {
        return String(chapter.number);
    }

    const id = String(chapter.id || '');
    const match = id.match(/\.(\d+)$/);
    if (match) return match[1];

    const reference = String(chapter.reference || '');
    const referenceMatch = reference.match(/(\d+)\s*$/);

    return referenceMatch ? referenceMatch[1] : null;
}

function getReadableChapters(chapters) {
    return chapters.filter(chapter => {
        const number = getChapterNumber(chapter);
        return number !== null && number !== '0';
    });
}

async function fetchChapterData(reference, translationKey = 'NKJV') {
    const match = String(reference || '').match(/^(.+?)\s+(\d+)$/);

    if (!match) throw new Error('The assigned Bible reference is invalid.');

    const translation =
        BIBLE_TRANSLATIONS[translationKey] ||
        BIBLE_TRANSLATIONS.NKJV;

    const booksResult = await bibleRequest({
        action: 'books',
        bibleId: translation.id
    });

    const bookList = responseArray(booksResult);

    const book = bookList.find(item =>
        normalizeBookName(item.name) === normalizeBookName(match[1])
    );

    if (!book) {
        throw new Error(`Could not find ${match[1]} in the selected Bible.`);
    }

    let chapters = Array.isArray(book.chapters) ? book.chapters : [];

    if (!chapters.length) {
        const chapterResult = await bibleRequest({
            action: 'chapters',
            bibleId: translation.id,
            bookId: book.id
        });

        chapters = responseArray(chapterResult);
    }

    const selected = getReadableChapters(chapters).find(item =>
        String(getChapterNumber(item)) === String(match[2])
    );

    if (!selected) throw new Error(`Could not find ${reference}.`);

    const contentResult = await bibleRequest({
        action: 'chapter',
        bibleId: translation.id,
        chapterId: selected.id
    });

    const chapter = responseObject(contentResult);

    if (!chapter?.content) {
        throw new Error(`The text for ${reference} could not be loaded.`);
    }

    const doc = new DOMParser().parseFromString(
        String(chapter.content),
        'text/html'
    );

    const verses = [];
    const markerSelector = 'span.v,span.verse-number,sup.verse-number';
    const markers = [...doc.querySelectorAll(markerSelector)];

    markers.forEach((marker, index) => {
        const raw =
            marker.getAttribute('data-number') ||
            marker.textContent;

        const number = Number(String(raw).trim());

        if (!Number.isFinite(number) || number < 1) return;

        const parent = marker.parentElement;
        let text = '';

        if (parent) {
            const range = doc.createRange();

            try {
                range.setStartAfter(marker);

                const next = markers
                    .slice(index + 1)
                    .find(item => item.parentElement === parent);

                if (next) {
                    range.setEndBefore(next);
                } else {
                    range.setEnd(parent, parent.childNodes.length);
                }

                text = range.toString();
            } catch {}
        }

        text = String(text).replace(/\s+/g, ' ').trim();

        if (text && !verses.some(verse => verse.number === number)) {
            verses.push({ number, text });
        }
    });

    if (!verses.length) {
        const plain = doc.body.textContent.replace(/\s+/g, ' ').trim();
        if (plain) verses.push({ number: 1, text: plain });
    }

    return {
        reference: chapter.reference || reference,
        content: chapter.content,
        verses,
        translation: translation.name
    };
}


/* =========================================
   6. DAILY VERSE CARD (shared with the dashboard)
   All poster, like/comment/share, preview, chapter and compare
   logic now lives in js/features/daily-verse-card.js — the SAME
   file the member dashboard uses.
========================================= */

const verseCard = window.createDailyVerseCard({
    showToast,
    todayPlanReference,
    getSupabase,
    friendlyAuthError,
    fetchChapterData,
    getLagosDate,
    BIBLE_TRANSLATIONS,
    assetPrefix: ''
});

const {
    ensureStyles: ensureDailyPosterStyles,
    updateLogoForBackground: updateDailyPosterLogoForBackground,
    dateKey: dailyVerseDateKey
} = verseCard;

/* LOAD THE HOMEPAGE VERSE — INSTANT CACHED POSTER */

const DAILY_VERSE_CACHE_KEY = 'dailyWord.homeVersePoster.v3';

function getCachedDailyVerse(dateKey, chapterReference) {
    try {
        const cached = JSON.parse(localStorage.getItem(DAILY_VERSE_CACHE_KEY) || 'null');
        if (!cached || cached.source !== 'admin' || cached.dateKey !== dateKey ||
            cached.chapterReference !== chapterReference ||
            typeof cached.verse !== 'string' || !cached.verse.trim() ||
            typeof cached.reference !== 'string' || !cached.reference.trim() ||
            !Number.isFinite(Number(cached.verseNumber))) {
            return null;
        }
        return {
            verse: cached.verse,
            reference: cached.reference,
            chapterReference: cached.chapterReference,
            verseNumber: Number(cached.verseNumber),
            dateKey: cached.dateKey || dateKey,
            source: 'admin'
        };
    } catch (error) {
        return null;
    }
}

function saveCachedDailyVerse(poster, dateKey) {
    try {
        localStorage.setItem(DAILY_VERSE_CACHE_KEY, JSON.stringify({
            ...poster,
            dateKey
        }));
    } catch (error) {
        // Private browsing or storage limits must not prevent the verse loading.
    }
}

function displayHomepageDailyPoster(poster) {
    const homeText = document.getElementById('homeVerseText');
    if (!homeText) return;

    const homeReference = document.getElementById('homeVerseReference');
    const card = homeText.closest('.public-verse-card');
    if (!card) return;

    // Hidden text nodes kept for compatibility with older markup.
    homeText.textContent = `“${poster.verse}”`;
    homeText.hidden = true;
    if (homeReference) {
        homeReference.textContent = poster.reference;
        homeReference.hidden = true;
    }

    // Same renderer the dashboard uses.
    verseCard.mountPoster(card, poster);
}

function displayPublicPrelaunchNotice() {
    const homeText = document.getElementById('homeVerseText');
    if (!homeText) return;

    const verseCard = homeText.closest('.public-verse-card');
    if (!verseCard) return;

    verseCard.querySelector('.daily-verse-preview')?.remove();
    verseCard.querySelector(':scope > .hero-actions')?.remove();
    homeText.classList.add('prelaunch-message');
    homeText.textContent = 'Our 365-day journey through Scripture begins January 1, 2027. Genesis 1 will be the first reading.';
    homeText.hidden = false;

    const reference = document.getElementById('homeVerseReference');
    if (reference) {
        reference.textContent = '';
        reference.hidden = true;
    }

    verseCard.dataset.verseLoading = 'false';
    verseCard.setAttribute('aria-busy', 'false');
}

async function loadHomepageVerse() {
    const homeText = document.getElementById('homeVerseText');
    if (!homeText) return;

    const cardElement = homeText.closest('.public-verse-card');
    const dateKey = dailyVerseDateKey();
    const chapterReference = todayPlanReference();
    let cachedVerse = null;

    try {
        ensureDailyPosterStyles();

        // Show today's saved poster immediately, before contacting the Bible API.
        cachedVerse = getCachedDailyVerse(dateKey, chapterReference);
        if (cachedVerse) displayHomepageDailyPoster(cachedVerse);

        // Refresh in the background so the cache stays aligned with the source.
        const freshPoster = await verseCard.fetchTodayPoster();

        saveCachedDailyVerse(freshPoster, dateKey);

        // Avoid rebuilding the poster (and resetting its interactions) if unchanged.
        if (!cachedVerse || cachedVerse.verse !== freshPoster.verse ||
            cachedVerse.reference !== freshPoster.reference) {
            displayHomepageDailyPoster(freshPoster);
        } else {
            verseCard.setPoster(freshPoster);
        }
    } catch (error) {
        // Keep a previously displayed poster visible if background refresh fails.
        if (!cachedVerse) {
            homeText.hidden = false;
            homeText.textContent = error.message || 'Unable to load today’s verse.';
            if (cardElement) {
                cardElement.dataset.verseLoading = 'false';
                cardElement.setAttribute('aria-busy', 'false');
            }
        }
        console.error('Verse of the Day:', error);
    }
}

/* 7. PUBLIC HOMEPAGE LOGIN STATUS */

async function performLogout() {
    try {
        const sb = await getSupabase();
        const { error } = await sb.auth.signOut();

        if (error) throw error;

        currentUser = null;
        location.replace('index.html');

    } catch (error) {
        showToast(friendlyAuthError(error));
    }
}

async function checkHomepageSession() {
    const sb = await getSupabase();
    const { data, error } = await sb.auth.getSession();

    if (error) throw error;

    const session = data.session;
    currentUser = session?.user || null;
    const signedInEmail = String(currentUser?.email || '').trim().toLowerCase();
    isPrivatePreviewMode = getLagosDate().year < 2027 && PRIVATE_PREVIEW_EMAILS.has(signedInEmail);

    const actions = document.getElementById('publicAuthActions');

    if (actions && session) {
        actions.innerHTML = `
            <button class="theme-toggle" id="themeToggle" type="button" aria-label="Switch colour theme">
                <span class="sun">☼</span>
                <span class="moon">☾</span>
            </button>

            <a class="primary-btn" href="pages/dashboard.html">Dashboard</a>

            <button class="secondary-btn" id="publicLogoutButton" type="button">Log out</button>
        `;

        document.getElementById('publicHeroAuthActions')?.remove();

        document.getElementById('publicLogoutButton')
            ?.addEventListener('click', performLogout);
    }

    setupTheme();
    return session;
}


/* 8. COMMUNITY REFLECTION STYLES */

function ensureCommunityStyles() {
    if (document.getElementById('communityFeatureStyles')) return;

    const style = document.createElement('style');
    style.id = 'communityFeatureStyles';

    style.textContent = `
        .community-entry {
            padding:13px 15px;
            margin:10px 0;
            border:1px solid var(--border,#eadfd2);
            border-radius:14px;
            background:var(--card,#fff);
        }

        .community-author-row {
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:12px;
            margin-bottom:8px;
        }

        .community-author-meta {
            display:flex;
            align-items:center;
            gap:10px;
            min-width:0;
        }

        .community-author-avatar {
            width:32px;
            height:32px;
            flex:0 0 32px;
            border-radius:50%;
            object-fit:cover;
            border:1px solid var(--line,#eadfd2);
            background:var(--surface,#fffdfa);
        }

        .community-author-avatar-fallback {
            display:grid;
            place-items:center;
            color:var(--blue,#78370f);
            background:var(--blue-pale,#f2e6d6);
        }

        .community-author-avatar-fallback svg {
            width:16px;
            height:16px;
            fill:none;
            stroke:currentColor;
            stroke-width:1.9;
            stroke-linecap:round;
            stroke-linejoin:round;
        }

        .community-modal-author-row {
            display:flex;
            align-items:center;
            gap:10px;
            margin:10px 0 6px;
        }

        .community-modal-author-row h2 {
            margin:0;
        }

        .community-author {
            font-weight:700;
            color:var(--ink,#26170f);
            overflow-wrap:anywhere;
        }

        .community-date,
        .community-reference {
            font-size:12px;
            color:var(--muted,#806f60);
        }

        .community-reference {
            display:inline-block;
            margin:5px 0;
            padding:5px 9px;
            border-radius:20px;
            background:var(--soft,#f2e6d6);
        }

        .community-preview {
            font-size:13px;
            line-height:1.5;
        }

        .community-actions {
            display:flex;
            flex-wrap:wrap;
            gap:8px;
            margin-top:10px;
        }

        .community-action,
        .community-open {
            border:1px solid var(--border,#eadfd2);
            background:transparent;
            color:inherit;
            border-radius:20px;
            padding:7px 12px;
            font:inherit;
            font-size:12px;
            cursor:pointer;
        }

        .community-action.active {
            background:#f2e6d6;
            border-color:#b8794e;
        }

        .community-open {
            display:inline-flex;
            margin-top:10px;
        }

        .community-modal {
            position:fixed;
            inset:0;
            z-index:99999;
            display:none;
            align-items:center;
            justify-content:center;
            padding:16px;
            background:rgba(0,0,0,.62);
        }

        .community-modal.show {
            display:flex;
        }

        .community-modal-panel {
            position:relative;
            width:min(640px,100%);
            max-height:82vh;
            overflow:auto;
            padding:22px;
            border-radius:18px;
            background:var(--card,#fff);
            color:var(--ink,#26170f);
        }

        .community-modal-close {
            position:absolute;
            right:14px;
            top:10px;
            border:0;
            background:transparent;
            color:inherit;
            font-size:28px;
            cursor:pointer;
        }

        .community-modal-content {
            white-space:pre-wrap;
            line-height:1.8;
            margin:18px 0;
        }

        .community-modal-nav {
            display:flex;
            justify-content:space-between;
            gap:12px;
            margin-top:20px;
        }

        .community-modal-owner-actions {
            display:flex;
            gap:10px;
            flex-wrap:wrap;
            margin:12px 0;
        }

        html.modal-open,
        body.modal-open {
            overflow:hidden;
        }

        html[data-theme="dark"] .community-entry,
        html[data-theme="dark"] .community-modal-panel {
            background:#2b1b12;
            color:#fff4e8;
            border-color:#5a3b28;
        }

        html[data-theme="dark"] .community-reference {
            background:#42291b;
            color:#ffe8d2;
        }

        .community-dialog {
            position:fixed;
            inset:0;
            z-index:100001;
            background:rgba(22,12,7,.68);
            backdrop-filter:blur(5px);
            -webkit-backdrop-filter:blur(5px);
            display:none;
            align-items:center;
            justify-content:center;
            padding:16px;
        }

        .community-dialog.show {
            display:flex;
        }

        .community-dialog-card {
            position:relative;
            width:min(480px,100%);
            max-height:88dvh;
            overflow-y:auto;
            background:var(--surface,#fffdfa);
            color:var(--ink,#26170f);
            border:1px solid var(--line,#e8ddd0);
            border-radius:19px;
            box-shadow:var(--shadow,0 24px 60px rgba(0,0,0,.25));
            padding:24px;
        }

        .community-dialog-card h3 {
            margin:0 36px 8px 0;
            font-size:19px;
            font-weight:800;
            color:var(--ink,#26170f);
        }

        .community-dialog-copy {
            margin:0 0 18px;
            color:var(--muted,#74675b);
            font-size:14px;
            line-height:1.65;
        }

        .community-dialog-icon {
            width:50px;
            height:50px;
            margin:0 0 14px;
            display:grid;
            place-items:center;
            border-radius:14px;
            background:var(--danger-bg,#fae9e2);
            color:var(--danger,#a64224);
            font-size:24px;
            font-weight:800;
        }

        .community-dialog-form {
            display:grid;
            gap:12px;
        }

        .community-dialog-label {
            display:grid;
            gap:6px;
            font-size:12px;
            font-weight:700;
            color:var(--muted,#74675b);
        }

        .community-dialog-form input,
        .community-dialog-form textarea {
            width:100%;
            min-width:0;
            padding:12px 13px;
            border:1px solid var(--line,#e8ddd0);
            border-radius:11px;
            background:var(--bg,#faf6ee);
            color:var(--ink,#26170f);
            font:inherit;
        }

        .community-dialog-form textarea {
            min-height:140px;
            resize:vertical;
            line-height:1.7;
        }

        .community-dialog-form input:focus,
        .community-dialog-form textarea:focus {
            outline:none;
            border-color:var(--blue,#78370f);
            box-shadow:0 0 0 3px color-mix(in srgb,var(--blue,#78370f) 18%,transparent);
        }

        .community-dialog-error {
            margin:0;
            font-size:13px;
            color:var(--danger,#a64224);
            font-weight:600;
        }

        .community-dialog-error[hidden] {
            display:none;
        }

        .community-dialog-actions {
            display:flex;
            justify-content:flex-end;
            flex-wrap:wrap;
            gap:10px;
            margin-top:18px;
        }

        .community-dialog-danger-btn {
            background:var(--danger,#a64224);
            color:#fffaf2;
            border:1px solid var(--danger,#a64224);
        }

        html[data-theme="dark"] .community-dialog-danger-btn {
            background:#9f3c28;
            border-color:#c25b45;
            color:#fff8f2;
        }

        @media(max-width:520px) {
            .community-modal-panel {
                padding:18px;
            }

            .community-dialog {
                padding:10px;
            }

            .community-dialog-card {
                padding:20px 16px;
            }
        }
    `;

    document.head.appendChild(style);
}


/* 9. PUBLIC COMMUNITY REFLECTIONS */

function getVisitorLikeId() {
    let id = localStorage.getItem('dw-community-visitor-id');

    if (!id) {
        id = crypto.randomUUID
            ? crypto.randomUUID()
            : `visitor-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        localStorage.setItem('dw-community-visitor-id', id);
    }

    return id;
}

function communityShareText(item) {
    return `${item.username || 'Reader'}: ${item.content}\n\n${item.chapter_reference || 'Bible reflection'}`;
}

let communityModalItems = [];
let communityModalIndex = 0;

async function loadCommunity() {
    const list = document.getElementById('communityList');
    if (!list) return;

    ensureCommunityStyles();

    const lagosToday = getLagosDate();
    if (lagosToday.year < 2027 && !isPrivatePreviewMode) {
        list.innerHTML = `
            <div class="empty-inline">
                Community reflections open on January 1, 2027.
                Log in or create an account to be ready for Day 1.
            </div>
        `;
        return;
    }

    try {
        const sb = await getSupabase();

        // Keep Homepage and Dashboard synced on the latest 4 public reflections.
        const { data: posts, error } = await sb
            .from('reflections')
            .select('id,user_id,content,chapter_reference,created_at')
            .eq('is_public', true)
            .order('created_at', { ascending: false })
            .limit(4);

        if (error) throw error;

        if (!posts?.length) {
            list.innerHTML = `
                <div class="empty-inline">
                    No reflections have been shared today yet.
                    Be the first to share what stood out in today's reading.
                </div>
            `;
            return;
        }

        const ids = posts.map(item => item.id);
        const users = [...new Set(posts.map(item => item.user_id))];
        const visitorId = getVisitorLikeId();

        const [authorsResult, likesResult, sessionResult] = await Promise.all([
            sb.from('profiles').select('id,username,avatar_url').in('id', users),
            sb.from('reflection_likes').select('reflection_id,user_id,visitor_id').in('reflection_id', ids),
            sb.auth.getSession()
        ]);

        if (authorsResult.error) throw authorsResult.error;
        if (likesResult.error) throw likesResult.error;

        const authorMap = new Map(
            (authorsResult.data || []).map(item => [item.id, item])
        );

        const likeRows = likesResult.data || [];
        const viewer = sessionResult.data?.session?.user?.id || null;

        currentUser = sessionResult.data?.session?.user || currentUser;

        list.innerHTML = posts.map(item => {
            const author = authorMap.get(item.user_id) || {};
            const username = author.username || 'Reader';
            const avatarUrl = author.avatar_url || '';
            const avatar = avatarUrl
                ? `<img class="community-author-avatar" src="${escapeAttribute(avatarUrl)}" alt="${escapeAttribute(username)}" loading="lazy">`
                : `<span class="community-author-avatar community-author-avatar-fallback" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg></span>`;
            const likes = likeRows.filter(like => like.reflection_id === item.id);

            const liked = viewer
                ? likes.some(like => like.user_id === viewer)
                : likes.some(like => like.visitor_id === visitorId);

            return `
                <article
                    class="community-entry"
                    data-reflection-id="${escapeAttribute(item.id)}"
                    data-user-id="${escapeAttribute(item.user_id)}"
                    data-username="${escapeAttribute(username)}"
                    data-avatar-url="${escapeAttribute(avatarUrl)}"
                    data-content="${escapeAttribute(item.content)}"
                    data-reference="${escapeAttribute(item.chapter_reference || 'Bible reflection')}"
                >
                    <div class="community-author-row">
                        <div class="community-author-meta">
                            ${avatar}
                            <b class="community-author">${escapeHTML(username)}</b>
                        </div>
                        <small class="community-date">${new Date(item.created_at).toLocaleDateString()}</small>
                    </div>

                    <span class="community-reference">${escapeHTML(item.chapter_reference || 'Bible reflection')}</span>

                    <p class="community-preview">
                        ${escapeHTML(item.content).replace(/\n/g, ' ').slice(0, 115)}
                        ${item.content.length > 115 ? '…' : ''}
                    </p>

                    <div class="community-actions">
                        <button class="community-action ${liked ? 'active' : ''}" data-community-action="like" type="button">
                            ♡ ${likes.length} Like${likes.length === 1 ? '' : 's'}
                        </button>

                        <button class="community-action" data-community-action="copy" type="button">Copy</button>

                        <button class="community-action" data-community-action="share" type="button">↗ Share</button>
                    </div>

                    <button class="community-open" type="button" data-community-open>
                        Read full reflection →
                    </button>
                </article>
            `;
        }).join('');

    } catch (error) {
        console.error('Community load:', error);
        list.textContent = friendlyAuthError(error);
    }
}


/* 10. OPEN FULL COMMUNITY REFLECTION */

function openCommunityReflection(entry) {
    const all = [...document.querySelectorAll('.community-entry[data-reflection-id]')];
    const index = all.indexOf(entry);

    if (index < 0) return;

    let modal = document.getElementById('communityReflectionModal');

    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'communityReflectionModal';
        modal.className = 'community-modal';

        modal.innerHTML = `
            <section class="community-modal-panel" role="dialog" aria-modal="true" aria-label="Community reflection">
                <button class="community-modal-close" type="button" aria-label="Close">×</button>
                <div class="community-modal-meta" id="communityModalCounter"></div>
                <div class="community-modal-author-row" id="communityModalAuthorRow">
                    <span id="communityModalAvatar"></span>
                    <h2 id="communityModalAuthor"></h2>
                </div>
                <span class="community-reference" id="communityModalReference"></span>
                <div class="community-modal-content" id="communityModalText"></div>
                <div class="community-actions" id="communityModalActions"></div>
                <div class="community-modal-owner-actions" id="communityModalOwnerActions"></div>
                <div class="community-modal-nav">
                    <button class="secondary-btn" id="communityPrev" type="button">← Previous</button>
                    <button class="secondary-btn" id="communityNext" type="button">Next →</button>
                </div>
            </section>
        `;

        document.body.appendChild(modal);

        modal.querySelector('.community-modal-close').onclick = closeCommunityReflection;

        modal.addEventListener('click', event => {
            if (event.target === modal) closeCommunityReflection();
        });

        modal.addEventListener('click', handleCommunityAction);

        modal.querySelector('#communityPrev').onclick = () => {
            showCommunityReflection(Math.max(0, communityModalIndex - 1));
        };

        modal.querySelector('#communityNext').onclick = () => {
            showCommunityReflection(
                Math.min(communityModalItems.length - 1, communityModalIndex + 1)
            );
        };
    }

    communityModalItems = all;
    showCommunityReflection(index);

    modal.classList.add('show');
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
}

function closeCommunityReflection() {
    const modal = document.getElementById('communityReflectionModal');
    if (modal) modal.classList.remove('show');

    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
}

function showCommunityReflection(index) {
    communityModalIndex = index;

    const entry = communityModalItems[index];
    const modal = document.getElementById('communityReflectionModal');

    if (!entry || !modal) return;

    modal.querySelector('#communityModalCounter').textContent =
        `Reflection ${index + 1} of ${communityModalItems.length}`;

    const modalAvatar = modal.querySelector('#communityModalAvatar');
    if (modalAvatar) {
        const avatarUrl = entry.dataset.avatarUrl || '';
        modalAvatar.innerHTML = avatarUrl
            ? `<img class="community-author-avatar" src="${escapeAttribute(avatarUrl)}" alt="${escapeAttribute(entry.dataset.username || 'Reader')}" loading="lazy">`
            : `<span class="community-author-avatar community-author-avatar-fallback" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg></span>`;
    }

    modal.querySelector('#communityModalAuthor').textContent =
        entry.dataset.username || 'Reader';

    modal.querySelector('#communityModalReference').textContent =
        entry.dataset.reference;

    modal.querySelector('#communityModalText').textContent =
        entry.dataset.content;

    modal.querySelector('#communityPrev').disabled = index === 0;
    modal.querySelector('#communityNext').disabled =
        index === communityModalItems.length - 1;

    const actions = modal.querySelector('#communityModalActions');

    actions.innerHTML = `
        <button class="community-action" data-community-action="like" type="button">♡ Like</button>
        <button class="community-action" data-community-action="copy" type="button">Copy</button>
        <button class="community-action" data-community-action="share" type="button">↗ Share</button>
    `;

    actions.dataset.reflectionId = entry.dataset.reflectionId;

    const ownerActions = modal.querySelector('#communityModalOwnerActions');

    const mine = !!currentUser && entry.dataset.userId === currentUser.id;

    ownerActions.innerHTML = mine
        ? `
            <button class="community-action" data-community-owner="edit" type="button">Edit reflection</button>
            <button class="community-action" data-community-owner="delete" type="button">Delete reflection</button>
        `
        : '';

    ownerActions.dataset.reflectionId = entry.dataset.reflectionId;
}


/* 11. COMMUNITY BUTTON ACTIONS */

async function handleCommunityAction(event) {
    const ownerButton = event.target.closest('[data-community-owner]');

    if (ownerButton) {
        await handleCommunityOwnerAction(ownerButton);
        return;
    }

    const openButton = event.target.closest('[data-community-open]');

    if (openButton) {
        const card = openButton.closest('.community-entry[data-reflection-id]');
        if (card) openCommunityReflection(card);
        return;
    }

    const button = event.target.closest('[data-community-action]');
    if (!button) return;

    const modalActions = button.closest('#communityModalActions');
    const entry = button.closest('.community-entry');

    const id =
        modalActions?.dataset.reflectionId ||
        entry?.dataset.reflectionId;

    if (!id) return;

    const source =
        entry ||
        communityModalItems.find(item => item.dataset.reflectionId === id);

    if (!source) return;

    event.stopPropagation();

    const action = button.dataset.communityAction;

    const shareText = communityShareText({
        username: source.dataset.username,
        content: source.dataset.content,
        chapter_reference: source.dataset.reference
    });

    if (action === 'copy') {
        try {
            await navigator.clipboard.writeText(shareText);
            showToast('Reflection copied.');
        } catch {
            showToast('Copy is unavailable in this browser.');
        }
        return;
    }

    if (action === 'share') {
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Bible reflection', text: shareText });
            } catch (error) {
                if (error.name !== 'AbortError') {
                    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
                }
            }
        } else {
            window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
        }
        return;
    }

    if (action === 'like') {
        try {
            const sb = await getSupabase();
            const { data: sessionData } = await sb.auth.getSession();
            const user = sessionData.session?.user || null;
            const visitorId = getVisitorLikeId();

            let query = sb
                .from('reflection_likes')
                .select('id')
                .eq('reflection_id', id);

            query = user
                ? query.eq('user_id', user.id)
                : query.eq('visitor_id', visitorId);

            const { data: existing, error: findError } = await query.maybeSingle();
            if (findError) throw findError;

            if (existing) {
                const { error } = await sb
                    .from('reflection_likes')
                    .delete()
                    .eq('id', existing.id);

                if (error) throw error;
            } else {
                const { error } = await sb
                    .from('reflection_likes')
                    .insert(
                        user
                            ? { reflection_id: id, user_id: user.id, visitor_id: null }
                            : { reflection_id: id, user_id: null, visitor_id: visitorId }
                    );

                if (error) throw error;
            }

            await loadCommunity();

            if (document.getElementById('communityReflectionModal')?.classList.contains('show')) {
                const updated = [...document.querySelectorAll('.community-entry[data-reflection-id]')];
                communityModalItems = updated;

                const newIndex = updated.findIndex(item => item.dataset.reflectionId === id);
                if (newIndex >= 0) showCommunityReflection(newIndex);
            }

        } catch (error) {
            showToast(friendlyAuthError(error));
        }
    }
}


/* 12. EDIT OR DELETE YOUR OWN REFLECTION */

function openDeleteReflectionPopup({ onConfirm }) {
    ensureCommunityStyles();
    let dialog = document.getElementById('communityDeleteDialog');
    if (dialog) dialog.remove();

    dialog = document.createElement('div');
    dialog.id = 'communityDeleteDialog';
    dialog.className = 'community-dialog show';
    dialog.innerHTML = `
        <section class="community-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="communityDeleteTitle">
            <button class="community-modal-close" type="button" data-dialog-close aria-label="Close">×</button>
            <div class="community-dialog-icon" aria-hidden="true">!</div>
            <h3 id="communityDeleteTitle">Delete reflection?</h3>
            <p class="community-dialog-copy">Are you sure you want to delete this reflection? This action cannot be undone.</p>
            <p class="community-dialog-error" id="communityDeleteError" hidden></p>
            <div class="community-dialog-actions">
                <button class="secondary-btn" type="button" data-dialog-close>Cancel</button>
                <button class="primary-btn community-dialog-danger-btn" type="button" id="communityConfirmDeleteBtn">Delete reflection</button>
            </div>
        </section>
    `;
    document.body.appendChild(dialog);

    const closeDialog = () => {
        dialog.classList.remove('show');
        dialog.remove();
    };

    dialog.addEventListener('community-dialog-cancel', closeDialog);
    dialog.addEventListener('click', event => {
        if (event.target === dialog || event.target.closest('[data-dialog-close]')) {
            closeDialog();
        }
    });

    const confirmBtn = dialog.querySelector('#communityConfirmDeleteBtn');
    const errorEl = dialog.querySelector('#communityDeleteError');

    confirmBtn?.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting...';
        if (errorEl) {
            errorEl.hidden = true;
            errorEl.textContent = '';
        }
        try {
            await onConfirm();
            closeDialog();
        } catch (error) {
            if (errorEl) {
                errorEl.textContent = friendlyAuthError(error);
                errorEl.hidden = false;
            } else {
                showToast(friendlyAuthError(error));
            }
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Delete reflection';
        }
    });
}

function openEditReflectionPopup({ reference, content, onSave }) {
    ensureCommunityStyles();
    let dialog = document.getElementById('communityEditDialog');
    if (dialog) dialog.remove();

    dialog = document.createElement('div');
    dialog.id = 'communityEditDialog';
    dialog.className = 'community-dialog show';
    dialog.innerHTML = `
        <section class="community-dialog-card" role="dialog" aria-modal="true" aria-labelledby="communityEditTitle">
            <button class="community-modal-close" type="button" data-dialog-close aria-label="Close">×</button>
            <h3 id="communityEditTitle">Edit reflection</h3>
            <p class="community-dialog-copy">Update your Bible reference or reflection message below.</p>
            <form class="community-dialog-form" id="communityEditForm">
                <label class="community-dialog-label">
                    <span>Bible reference</span>
                    <input id="communityEditReference" type="text" required placeholder="e.g. John 10:1–20" value="${escapeAttribute(reference || '')}">
                </label>
                <label class="community-dialog-label">
                    <span>Reflection</span>
                    <textarea id="communityEditContent" rows="5" required placeholder="Write your reflection...">${escapeHTML(content || '')}</textarea>
                </label>
                <p class="community-dialog-error" id="communityEditError" hidden></p>
                <div class="community-dialog-actions">
                    <button class="secondary-btn" type="button" data-dialog-close>Cancel</button>
                    <button class="primary-btn" type="submit" id="communitySaveEditBtn">Save changes</button>
                </div>
            </form>
        </section>
    `;
    document.body.appendChild(dialog);

    const closeDialog = () => {
        dialog.classList.remove('show');
        dialog.remove();
    };

    dialog.addEventListener('community-dialog-cancel', closeDialog);
    dialog.addEventListener('click', event => {
        if (event.target === dialog || event.target.closest('[data-dialog-close]')) {
            closeDialog();
        }
    });

    const form = dialog.querySelector('#communityEditForm');
    const refInput = dialog.querySelector('#communityEditReference');
    const contentInput = dialog.querySelector('#communityEditContent');
    const saveBtn = dialog.querySelector('#communitySaveEditBtn');
    const errorEl = dialog.querySelector('#communityEditError');

    refInput?.focus();

    form?.addEventListener('submit', async event => {
        event.preventDefault();
        const nextReference = refInput?.value.trim() || '';
        const nextContent = contentInput?.value.trim() || '';

        if (!nextReference || !nextContent) {
            if (errorEl) {
                errorEl.textContent = 'Both the Bible reference and reflection are required.';
                errorEl.hidden = false;
            }
            return;
        }

        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving...';
        }
        if (errorEl) {
            errorEl.hidden = true;
            errorEl.textContent = '';
        }

        try {
            await onSave({ reference: nextReference, content: nextContent });
            closeDialog();
        } catch (error) {
            if (errorEl) {
                errorEl.textContent = friendlyAuthError(error);
                errorEl.hidden = false;
            } else {
                showToast(friendlyAuthError(error));
            }
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save changes';
            }
        }
    });
}

async function handleCommunityOwnerAction(button) {
    const action = button.dataset.communityOwner;
    const modal = document.getElementById('communityReflectionModal');

    const id = modal
        ?.querySelector('#communityModalOwnerActions')
        ?.dataset.reflectionId;

    const entry =
        communityModalItems.find(item => item.dataset.reflectionId === id) ||
        [...document.querySelectorAll('.community-entry[data-reflection-id]')].find(
            item => item.dataset.reflectionId === id
        );

    const sb = await getSupabase();
    const { data: sessionData } = await sb.auth.getSession();
    if (sessionData?.session?.user) currentUser = sessionData.session.user;

    if (!entry || !currentUser || entry.dataset.userId !== currentUser.id) {
        showToast('You can only manage your own reflections.');
        return;
    }

    if (action === 'delete') {
        openDeleteReflectionPopup({
            onConfirm: async () => {
                const { data, error } = await sb
                    .from('reflections')
                    .delete()
                    .eq('id', id)
                    .eq('user_id', currentUser.id)
                    .select('id');

                if (error) throw error;
                if (!data?.length) {
                    throw new Error('Could not delete this reflection. Please refresh and try again.');
                }

                closeCommunityReflection();
                showToast('Your reflection has been deleted.');
                await loadCommunity();
            }
        });
        return;
    }

    if (action === 'edit') {
        openEditReflectionPopup({
            reference: entry.dataset.reference,
            content: entry.dataset.content,
            onSave: async ({ reference, content }) => {
                const { data, error } = await sb
                    .from('reflections')
                    .update({
                        chapter_reference: reference,
                        content
                    })
                    .eq('id', id)
                    .eq('user_id', currentUser.id)
                    .select('id');

                if (error) throw error;
                if (!data?.length) {
                    throw new Error('Could not update this reflection. Please refresh and try again.');
                }

                showToast('Your reflection has been updated.');
                await loadCommunity();

                const refreshed = [...document.querySelectorAll('.community-entry[data-reflection-id]')];
                communityModalItems = refreshed;

                const index = refreshed.findIndex(item => item.dataset.reflectionId === id);

                if (index >= 0) {
                    showCommunityReflection(index);
                } else {
                    closeCommunityReflection();
                }
            }
        });
    }
}



/* Scroll reveal: animate homepage sections as they enter the viewport. */
function setupHomepageScrollReveal() {
    const targets = document.querySelectorAll(
        '.public-verse-card, .public-features > div, .public-community, .public-footer'
    );
    if (!targets.length || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver((entries, activeObserver) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            activeObserver.unobserve(entry.target);
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });

    targets.forEach((element, index) => {
        element.classList.add('scroll-reveal');
        element.style.transitionDelay = `${Math.min(index % 3, 2) * 90}ms`;
        observer.observe(element);
    });
}


/* COMMUNITY ACCESS — visitors must authenticate before entering. */
function showExploreCommunityGate() {
    let modal = document.getElementById('exploreCommunityAuthModal');
    if (!modal) {
        const style = document.createElement('style');
        style.id = 'exploreCommunityAuthStyles';
        style.textContent = `
            #exploreCommunityAuthModal{position:fixed;inset:0;z-index:1000000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(22,13,8,.68);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
            #exploreCommunityAuthModal[hidden]{display:none!important}
            .explore-community-auth-card{position:relative;width:min(430px,100%);padding:30px 25px;text-align:center;background:#fffdfa;color:#2b1b12;border:1px solid rgba(120,55,15,.16);border-radius:19px;box-shadow:0 24px 70px rgba(0,0,0,.28)}
            .explore-community-auth-icon{width:58px;height:58px;margin:0 auto 16px;display:grid;place-items:center;border-radius:17px;background:#f2e7da;color:#78370f;font-size:29px}
            .explore-community-auth-card h2{margin:0 0 10px;font-size:22px}
            .explore-community-auth-card p{margin:0 0 22px;color:#78685b;line-height:1.65;font-size:14px}
            .explore-community-auth-card a{display:flex;align-items:center;justify-content:center;width:100%;min-height:46px;margin-top:10px;text-decoration:none}
            .explore-community-auth-card .secondary-btn{border:1px solid #d9c7b5}
            .explore-community-auth-close{position:absolute;top:12px;right:15px;border:0;background:transparent;color:inherit;font-size:28px;cursor:pointer}
            html[data-theme="dark"] .explore-community-auth-card{background:#2b1b12;color:#fff4e8;border-color:#5a3b28}
            html[data-theme="dark"] .explore-community-auth-card p{color:#d2bda9}
            html[data-theme="dark"] .explore-community-auth-icon{background:#40291b;color:#e7b98f}
            html[data-theme="dark"] .explore-community-auth-card .secondary-btn{border-color:#69472f}
        `;
        document.head.appendChild(style);
        modal = document.createElement('div');
        modal.id = 'exploreCommunityAuthModal';
        modal.hidden = true;
        modal.innerHTML = `
            <section class="explore-community-auth-card" role="dialog" aria-modal="true" aria-labelledby="exploreCommunityAuthTitle">
                <button class="explore-community-auth-close" type="button" aria-label="Close">&times;</button>
                <div class="explore-community-auth-icon" aria-hidden="true">♧</div>
                <h2 id="exploreCommunityAuthTitle">Join the Daily Word community</h2>
                <p>Visitors cannot explore the community or share reflections. Please log in to your account or register to continue.</p>
                <a class="primary-btn" href="auth/login.html?next=community">Log in</a>
                <a class="secondary-btn" href="auth/register.html?next=community">Register</a>
            </section>
        `;
        document.body.appendChild(modal);
        modal.querySelector('.explore-community-auth-close').addEventListener('click', () => { modal.hidden = true; });
        modal.addEventListener('click', event => { if (event.target === modal) modal.hidden = true; });
    }
    modal.hidden = false;
}
function setupExploreCommunityAccess() {
    const link = document.querySelector('.public-community a[href="pages/community.html"]');
    if (!link) return;
    link.addEventListener('click', async event => {
        event.preventDefault();
        try {
            const sb = await getSupabase();
            const { data, error } = await sb.auth.getSession();
            if (error) throw error;
            if (data.session?.user) {
                window.location.href = 'pages/community.html';
                return;
            }
            showExploreCommunityGate();
        } catch (error) {
            console.error('Community access check:', error);
            showExploreCommunityGate();
        }
    });
}

/* 13. START HOMEPAGE */

async function startHomepage() {
    setupTheme();
    setupHomepageScrollReveal();
    setupExploreCommunityAccess();

    // Start independent homepage resources together; wait on session before
    // enforcing pre-launch visibility on verse and community reflections.
    loadAdminHomepageHeroImage();
    const backgroundReady = loadVerseBackground();
    const sessionReady = checkHomepageSession();

    document.addEventListener('click', handleCommunityAction);

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            const authModal = document.getElementById('exploreCommunityAuthModal');
            if (authModal && !authModal.hidden) {
                authModal.hidden = true;
                return;
            }
            const activeDialog = document.querySelector('.community-dialog.show');
            if (activeDialog) {
                activeDialog.dispatchEvent(new CustomEvent('community-dialog-cancel'));
                return;
            }
            closeCommunityReflection();
        }
    });

    try {
        await sessionReady;

        if (new URLSearchParams(window.location.search).get('communityAuth') === 'required' && !currentUser) showExploreCommunityGate();

        const launchYear = getLagosDate().year;
        if (launchYear < 2027 && !isPrivatePreviewMode) {
            displayPublicPrelaunchNotice();
            await loadCommunity();
        } else {
            await backgroundReady;
            await Promise.all([loadHomepageVerse(), loadCommunity()]);
        }
    } catch (error) {
        console.error('Homepage initialization:', error);

        if (getLagosDate().year < 2027 && !isPrivatePreviewMode) {
            displayPublicPrelaunchNotice();
        }

        const list = document.getElementById('communityList');
        if (list) list.textContent = friendlyAuthError(error);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startHomepage);
} else {
    startHomepage();
}

})();

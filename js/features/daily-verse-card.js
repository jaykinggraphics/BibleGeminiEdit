/* =========================================================
   DAILY WORD — SHARED "BIBLE VERSE OF THE DAY" CARD
   File: js/features/daily-verse-card.js

   ONE implementation used by BOTH the public homepage
   (index.html) and the member dashboard (pages/dashboard.html).

   It owns everything about the card:
   - the poster (artwork, text fitting, light/dark appearance)
   - like / comment / share / more buttons and their counts
   - full-size poster preview with share, download and theme toggle
   - "Read full chapter" and "Compare versions" pop-ups
   - which verse is chosen each day (same verse on both pages)

   To change how the card looks or behaves, edit THIS file (and
   css/daily-verse-poster.css). Both pages pick the change up.

   Each page only supplies a few helpers and an assetPrefix:
     index.html          -> assetPrefix: ''
     pages/dashboard.html -> assetPrefix: '../'
   ========================================================= */

(function () {
'use strict';

window.createDailyVerseCard = function createDailyVerseCard(deps) {
    const {
        showToast,
        todayPlanReference,
        getSupabase,
        friendlyAuthError,
        fetchChapterData,
        getLagosDate,
        BIBLE_TRANSLATIONS,
        assetPrefix = ''
    } = deps || {};


    /* =========================================
       6. DAILY VERSE POSTER AND INTERACTIONS
    ========================================= */

    /*
     * Daily photographic backgrounds.
     * A stable date + reading-chapter lock gives each reading day its own
     * repeatable photograph instead of reusing one fixed image all year.
     */
    const DAILY_POSTER_THEME_TAGS = {
        genesis: 'nature,landscape,garden,stars,river',
        exodus: 'desert,mountain,wilderness,rocky-landscape',
        leviticus: 'ancient-architecture,desert,stone-temple',
        numbers: 'desert,wilderness,mountain,landscape',
        deuteronomy: 'mountain,river,wide-landscape,sunrise',
        joshua: 'mountain,valley,ancient-landscape',
        judges: 'ancient-landscape,forest,mountain',
        ruth: 'wheat-field,harvest,countryside,sunrise',
        samuel: 'ancient-city,mountain,olive-grove,landscape',
        kings: 'ancient-city,palace,desert,mountain',
        chronicles: 'ancient-architecture,stone-city,mountain',
        ezra: 'ancient-ruins,stone-architecture,desert',
        nehemiah: 'ancient-city,stone-wall,desert-landscape',
        esther: 'ancient-palace,Persian-architecture,garden',
        job: 'stormy-sky,mountain,desert,dramatic-landscape',
        psalms: 'mountain,sea,sunrise,starry-sky,river',
        proverbs: 'forest,pathway,olive-tree,sunrise',
        ecclesiastes: 'sunrise,old-tree,wide-landscape,sea',
        song: 'flower-garden,rose,greenery,sunlight',
        isaiah: 'mountain,desert,sunrise,dramatic-sky',
        jeremiah: 'ancient-city,stormy-sky,desert-landscape',
        lamentations: 'ancient-ruins,stormy-sky,stone-city',
        ezekiel: 'dramatic-sky,desert,mountain,ancient-ruins',
        daniel: 'starry-sky,mountain,ancient-city,desert',
        hosea: 'olive-grove,desert,sunrise,countryside',
        joel: 'storm-clouds,field,sunrise,landscape',
        amos: 'countryside,field,mountain,sunrise',
        obadiah: 'mountain,rocky-landscape,desert',
        jonah: 'ocean,sea,waves,coastline',
        micah: 'mountain,village,countryside,landscape',
        nahum: 'stormy-sky,mountain,ancient-ruins',
        habakkuk: 'mountain,sunrise,dramatic-sky,landscape',
        zephaniah: 'stormy-sky,ancient-city,mountain',
        haggai: 'ancient-architecture,stone-city,mountain',
        zechariah: 'ancient-city,olive-grove,desert',
        malachi: 'sunrise,ancient-architecture,landscape',
        matthew: 'galilee,olive-grove,ancient-stone-village,sea',
        mark: 'galilee,sea,rocky-shore,olive-grove',
        luke: 'ancient-village,olive-grove,landscape,sunrise',
        john: 'galilee,sea,olive-grove,starry-sky',
        acts: 'ancient-city,stone-street,mediterranean-sea',
        romans: 'mountain-path,sunrise,ancient-city',
        corinthians: 'mediterranean-sea,ancient-city,sunrise',
        galatians: 'mountain-path,green-hills,landscape',
        ephesians: 'ancient-city,stone-architecture,sunrise',
        philippians: 'mountain-path,green-hills,sunrise',
        colossians: 'mountain,forest,wide-landscape',
        thessalonians: 'sunrise,coastline,mountain-landscape',
        timothy: 'open-bible,wooden-table,sunlight',
        titus: 'mediterranean-coast,ancient-village,landscape',
        philemon: 'ancient-home,stone-architecture,sunlight',
        hebrews: 'mountain,ancient-temple,dramatic-sky',
        james: 'mountain-path,river,green-landscape',
        peter: 'sea,rocky-shore,mountain,sunrise',
        jude: 'desert,mountain,dramatic-sky',
        revelation: 'starry-sky,dramatic-clouds,ocean,night-sky'
    };

    let currentDailyPoster = null;

    function getDailyPosterThemeTags(chapterReference = '') {
        const book = String(chapterReference).trim().toLowerCase()
            .replace(/^[123]\s+/, '')
            .replace(/\s+\d+$/, '');
        const normalized = book.replace(/[^a-z]/g, '');

        for (const [key, tags] of Object.entries(DAILY_POSTER_THEME_TAGS)) {
            if (normalized === key || normalized.startsWith(key)) return tags;
        }

        return 'nature,landscape,mountain,sunrise';
    }

    function getDailyPosterBackgroundSeed(poster = currentDailyPoster) {
        const dateKey = poster?.dateKey || dailyVerseDateKey();
        const chapterReference = poster?.chapterReference || todayPlanReference();
        const identity = `${dateKey}|${chapterReference}`;

        /* A positive deterministic seed keeps the same image for the same reading day. */
        let seed = 2166136261;
        for (let i = 0; i < identity.length; i++) {
            seed ^= identity.charCodeAt(i);
            seed = Math.imul(seed, 16777619);
        }
        return (seed >>> 0) || 1;
    }

    function getDailyPosterBackgroundUrl(poster = currentDailyPoster) {
        const chapterReference = poster?.chapterReference || todayPlanReference();
        const tags = getDailyPosterThemeTags(chapterReference);
        return `https://loremflickr.com/1600/2000/${tags}?lock=${getDailyPosterBackgroundSeed(poster)}`;
    }

    /* Build the poster background from the matching 2027 reading-day SVG scene. */
    function getDailyPosterSvgDataUrl(poster = currentDailyPoster) {
        return window.getDailyVersePosterSvgDataUrl({
            dateKey: poster?.dateKey || dailyVerseDateKey(),
            chapterReference: poster?.chapterReference || todayPlanReference()
        });
    }

    function getDailyPosterSvgBackground(poster = currentDailyPoster) {
        const dataUrl = getDailyPosterSvgDataUrl(poster);
        return dataUrl ? `url("${dataUrl}")` : null;
    }

    function getDailyPosterBackgroundValue(poster = currentDailyPoster) {
        const svgBackground = getDailyPosterSvgBackground(poster);
        const chapterReference = String(
            poster?.chapterReference || todayPlanReference()
        ).trim().toLowerCase();

        /* Genesis 1 must always use its dedicated SVG art, never a stock-photo fallback. */
        if (chapterReference === 'genesis 1') {
            return svgBackground || 'linear-gradient(145deg,#101a31 0%,#315d72 48%,#e5b96f 100%)';
        }

        return svgBackground || `url("${getDailyPosterBackgroundUrl(poster)}")`;
    }

    function getDailyPosterFallbackUrl(poster = currentDailyPoster) {
        /* Even the emergency fallback is date-seeded, never one fixed photograph. */
        return `https://picsum.photos/seed/dailyword-${getDailyPosterBackgroundSeed(poster)}/1600/2000`;
    }

    const DAILY_POSTER_APPEARANCE_KEY = 'dailyWord.posterAppearance';

    function getDailyPosterAppearance() {
        return localStorage.getItem(DAILY_POSTER_APPEARANCE_KEY) === 'light'
            ? 'light'
            : 'dark';
    }

    function getDailyPosterLogo(appearance = getDailyPosterAppearance()) {
        return appearance === 'light' ? assetPrefix + 'assets/logo2.png' : assetPrefix + 'assets/logo1.png';
    }

    /* Select the logo from the actual artwork behind it, not just the theme toggle. */
    function getPosterBackgroundLuminance(image) {
        const sample = document.createElement('canvas');
        sample.width = 32;
        sample.height = 20;
        const sampleContext = sample.getContext('2d', { willReadFrequently: true });
        if (!sampleContext) return null;

        /* Sample the top-centre strip where the poster logo actually sits. */
        const sourceX = image.naturalWidth * 0.25;
        const sourceY = image.naturalHeight * 0.025;
        const sourceWidth = image.naturalWidth * 0.5;
        const sourceHeight = image.naturalHeight * 0.12;
        sampleContext.drawImage(
            image,
            sourceX, sourceY, sourceWidth, sourceHeight,
            0, 0, sample.width, sample.height
        );

        const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
        let total = 0;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            total += (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
            count++;
        }
        return count ? total / count : null;
    }

    function updateDailyPosterLogoForBackground(poster) {
        if (!poster) return;
        const logo = poster.querySelector('.daily-poster-brand img');
        if (!logo) return;

        const request = String(Number(logo.dataset.logoRequest || 0) + 1);
        logo.dataset.logoRequest = request;
        const fallbackAppearance = poster.classList.contains('daily-poster-light') ? 'light' : 'dark';
        const source = getDailyPosterSvgDataUrl(currentDailyPoster) || getDailyPosterBackgroundUrl(currentDailyPoster);
        const background = new Image();
        if (!source.startsWith('data:')) background.crossOrigin = 'anonymous';

        background.onload = () => {
            if (logo.dataset.logoRequest !== request) return;
            let luminance = null;
            try { luminance = getPosterBackgroundLuminance(background); } catch {}
            const useLightLogo = luminance === null ? fallbackAppearance === 'dark' : luminance < 0.48;
            logo.src = useLightLogo ? assetPrefix + 'assets/logo1.png' : assetPrefix + 'assets/logo2.png';
        };
        background.onerror = () => {
            if (logo.dataset.logoRequest === request) logo.src = getDailyPosterLogo(fallbackAppearance);
        };
        background.src = source;
    }

    /* Reduce long verses gradually while keeping the reference and label in the panel. */
    function fitDailyPosterText(poster) {
        if (window.fitDailyVersePoster) window.fitDailyVersePoster(poster);
    }

    function applyDailyPosterAppearance(appearance, poster = null) {
        const selected = appearance === 'light' ? 'light' : 'dark';
        localStorage.setItem(DAILY_POSTER_APPEARANCE_KEY, selected);

        const targets = poster
            ? [poster]
            : Array.from(document.querySelectorAll('.daily-poster-full, .daily-verse-preview'));

        targets.forEach(element => {
            if (window.applyDailyVersePosterAppearance) {
                window.applyDailyVersePosterAppearance(selected, element);
            }
            /* Keep the homepage's artwork-aware logo contrast on top of shared theme handling. */
            updateDailyPosterLogoForBackground(element);
        });

        const modal = document.getElementById('dailyPosterModal');
        const toggle = modal?.querySelector('#dailyPosterAppearanceToggle');
        if (toggle) {
            const switchTo = selected === 'dark' ? 'light' : 'dark';
            toggle.setAttribute('aria-label', `Switch poster to ${switchTo} appearance`);
            toggle.setAttribute('title', `Switch to ${switchTo} appearance`);
            toggle.setAttribute('aria-pressed', selected === 'dark' ? 'true' : 'false');
            toggle.innerHTML = selected === 'dark'
                ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
                : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z"/></svg>';
        }
    }

    /*
     * Curated key-verse selections.
     * Add one carefully reviewed verse number for each reading chapter.
     * Chapters not yet curated temporarily use the editorial fallback below.
     */
    const CURATED_KEY_VERSES = Object.freeze({
        'Genesis 1': 3
    });

    function selectKeyVerse(verses, chapterReference = '') {
        const curatedNumber = CURATED_KEY_VERSES[chapterReference];
        if (!Number.isInteger(curatedNumber)) return null;

        return verses.find(
            verse => Number(verse.number) === curatedNumber && verse.text
        ) || null;
    }


    /* POSTER AND INTERACTION STYLES */

    function ensureDailyPosterStyles() {
        if (document.getElementById('dailyPosterStyles')) return;

        const style = document.createElement('style');
        style.id = 'dailyPosterStyles';

        style.textContent = `
            .daily-verse-preview,
            .daily-poster-full {
                background:
                    linear-gradient(90deg,rgba(8,10,14,.06),rgba(8,10,14,.06)),
                    var(--daily-poster-background) center/cover;
            }

            .daily-verse-preview {
                position:relative;
                display:flex;
                flex-direction:column;
                justify-content:space-between;
                width:100%;
                min-height:285px;
                padding:25px;
                overflow:hidden;
                border:0;
                border-radius:15px;
                text-align:center;
                color:white;
                cursor:pointer;
                background:
                    linear-gradient(90deg,rgba(8,10,14,.06),rgba(8,10,14,.06)),
                    var(--daily-poster-background) center/cover;
                box-shadow:0 8px 25px rgba(0,0,0,.16);
            }

            .daily-poster-brand {
                display:flex;
                justify-content:center;
                align-items:center;
                width:100%;
                margin:0 auto;
            }

            .daily-poster-brand img {
                display:block;
                width:130px;
                height:52px;
                object-fit:contain;
                object-position:center;
                margin:auto;
            }

            .daily-poster-label {
                display:block;
                margin-top:20px;
                text-align:center;
                font-size:11px;
                font-weight:700;
                letter-spacing:2px;
                text-transform:uppercase;
                color:rgba(255,255,255,.95);
            }

            .daily-poster-reference {
                display:block;
                margin-top:8px;
                font-size:14px;
                font-weight:700;
                color:#fff;
                text-align:center;
            }

            .daily-poster-quote {
                display:block;
                max-width:850px;
                margin:20px auto;
                font-family:'Ranade',sans-serif !important;
                font-size:clamp(16px,2.1vw,22px);
                font-weight:500;
                line-height:1.5;
                color:#fff;
                text-align:center;
                overflow-wrap:anywhere;
                text-shadow:0 2px 12px rgba(0,0,0,.28);
            }

            .daily-poster-bottom {
                margin-top:auto;
                padding-top:20px;
            }

            .daily-poster-open-hint {
                display:none !important;
            }

            .daily-verse-social {
                display:flex;
                align-items:center;
                justify-content:center;
                gap:25px;
                padding:14px 8px 4px;
                margin:0 auto;
            }

            .daily-verse-social button {
                display:inline-flex;
                align-items:center;
                justify-content:center;
                gap:6px;
                width:40px;
                height:40px;
                padding:0;
                border:0;
                border-radius:50%;
                background:transparent;
                color:var(--ink,#26170f);
                cursor:pointer;
                font-size:21px;
                transition:background .2s,transform .2s;
            }

            .daily-verse-social button:hover {
                background:var(--soft,#f2e6d6);
                transform:translateY(-2px);
            }

            .daily-verse-social button.active {
                color:var(--blue,#78370f);
            }

            .daily-verse-social button svg {
                width:21px;
                height:21px;
                stroke:currentColor;
                fill:none;
                stroke-width:1.8;
                stroke-linecap:round;
                stroke-linejoin:round;
            }

            .daily-verse-social button span {
                font-size:12px;
            }

            .daily-verse-more {
                position:relative;
            }

            .daily-verse-more-menu {
                position:absolute;
                right:0;
                bottom:48px;
                z-index:20;
                display:none;
                min-width:190px;
                padding:7px;
                border:1px solid var(--border,#eadfd2);
                border-radius:12px;
                background:var(--card,#fff);
                box-shadow:0 8px 25px rgba(0,0,0,.14);
            }

            .daily-verse-more-menu.show {
                display:block;
            }

            .daily-verse-more-menu button {
                display:block;
                width:100%;
                height:auto;
                padding:11px 12px;
                border:0;
                border-radius:8px;
                text-align:left;
                font-size:13px;
                color:var(--ink,#26170f);
                background:transparent;
            }

            .daily-verse-more-menu button:hover {
                background:var(--soft,#f2e6d6);
            }

            .daily-feature-modal {
                position:fixed;
                inset:0;
                z-index:100002;
                display:none;
                align-items:center;
                justify-content:center;
                padding:16px;
                background:rgba(0,0,0,.68);
            }

            .daily-feature-modal.show {
                display:flex;
            }

            .daily-feature-panel {
                position:relative;
                width:min(700px,100%);
                max-height:88vh;
                overflow:auto;
                padding:24px;
                border-radius:18px;
                background:var(--card,#fff);
                color:var(--ink,#26170f);
            }

            .daily-feature-panel h2 {
                margin:0 40px 8px 0;
                font-size:21px;
            }

            .daily-feature-close {
                position:absolute;
                top:12px;
                right:14px;
                width:36px;
                height:36px;
                border:0;
                border-radius:50%;
                background:var(--soft,#f2e6d6);
                color:inherit;
                font-size:23px;
                cursor:pointer;
            }

            .daily-feature-subtitle {
                margin:0 0 18px;
                color:var(--muted,#806f60);
                font-size:13px;
            }

            .daily-feature-content {
                line-height:1.8;
                white-space:pre-wrap;
            }

            .daily-compare-item {
                padding:15px 0;
                border-bottom:1px solid var(--border,#eadfd2);
            }

            .daily-compare-item:last-child {
                border-bottom:0;
            }

            .daily-compare-version {
                display:block;
                margin-bottom:7px;
                font-size:12px;
                font-weight:700;
                color:var(--muted,#806f60);
                text-transform:uppercase;
                letter-spacing:.6px;
            }

            .daily-comment-form {
                display:flex;
                flex-direction:column;
                gap:10px;
                margin:16px 0;
            }

            .daily-comment-form textarea {
                width:100%;
                min-height:95px;
                padding:12px;
                border:1px solid var(--border,#eadfd2);
                border-radius:10px;
                background:var(--bg,#faf6ee);
                color:var(--ink,#26170f);
                font:inherit;
                resize:vertical;
            }

            .daily-comment {
                padding:13px 0;
                border-bottom:1px solid var(--border,#eadfd2);
            }

            .daily-comment-author {
                font-weight:700;
                font-size:13px;
            }

            .daily-comment-date {
                margin-left:8px;
                color:var(--muted,#806f60);
                font-size:11px;
            }

            .daily-comment-text {
                margin:7px 0 0;
                white-space:pre-wrap;
                line-height:1.6;
                font-size:14px;
            }

            .daily-chapter-verse {
                margin:0 0 12px;
                line-height:1.8;
            }

            .daily-chapter-verse strong {
                margin-right:5px;
                color:var(--muted,#806f60);
            }

            .daily-poster-modal {
                position:fixed;
                inset:0;
                z-index:100000;
                display:none;
                align-items:center;
                justify-content:center;
                padding:18px;
                background:rgba(0,0,0,.88);
            }

            .daily-poster-modal.show {
                display:flex;
            }

            .daily-poster-modal-content {
                display:flex;
                flex-direction:column;
                align-items:center;
                width:100%;
                max-width:460px;
                max-height:94vh;
            }

            .daily-poster-full {
                position:relative;
                display:flex;
                flex-direction:column;
                justify-content:space-between;
                width:100%;
                aspect-ratio:4/5;
                max-height:78vh;
                padding:30px 25px;
                overflow:hidden;
                border-radius:15px;
                color:white;
                background:
                    linear-gradient(90deg,rgba(8,10,14,.06),rgba(8,10,14,.06)),
                    var(--daily-poster-background) center/cover;
            }

            /* Dark appearance: retain the photograph with a warm chocolate-brown treatment. */
            .daily-poster-dark {
                color:#fff8ef !important;
                background:
                    linear-gradient(90deg,rgba(8,10,14,.06),rgba(8,10,14,.06)),
                    var(--daily-poster-background) center/cover !important;
            }

            .daily-poster-dark .daily-poster-quote,
            .daily-poster-dark .daily-poster-reference,
            .daily-poster-dark .daily-poster-label {
                color:#fff8ef !important;
            }

            /* Light appearance: the same photograph is softened with a warm cream overlay. */
            .daily-poster-light {
                color:#452817 !important;
                background:
                    linear-gradient(90deg,rgba(255,255,255,.05),rgba(255,255,255,.05)),
                    var(--daily-poster-background) center/cover !important;
            }

            .daily-poster-light .daily-poster-quote,
            .daily-poster-light .daily-poster-reference,
            .daily-poster-light .daily-poster-label {
                color:#452817 !important;
            }

            .daily-poster-full .daily-poster-brand img {
                width:145px;
                height:55px;
            }

            .daily-poster-full .daily-poster-quote {
                font-size:clamp(17px,3vw,22px);
                line-height:1.5;
                margin:24px auto;
            }

            .daily-poster-full .daily-poster-reference {
                font-size:15px;
            }

            .daily-poster-close {
                position:absolute;
                top:10px;
                right:12px;
                z-index:2;
                width:38px;
                height:38px;
                border:1px solid rgba(255,255,255,.4);
                border-radius:50%;
                color:white;
                background:rgba(0,0,0,.35);
                font-size:23px;
                cursor:pointer;
            }

            .daily-poster-modal-actions {
                display:flex;
                align-items:center;
                justify-content:center;
                gap:clamp(30px,8vw,48px);
                width:100%;
                margin-top:16px;
            }

            .daily-poster-modal-actions .daily-poster-icon-button {
                appearance:none;
                -webkit-appearance:none;
                display:grid;
                place-items:center;
                flex:0 0 44px;
                width:44px;
                height:44px;
                min-width:44px;
                padding:0;
                border:0;
                border-radius:0;
                background:transparent;
                color:#fff8ef;
                box-shadow:none;
                cursor:pointer;
                -webkit-tap-highlight-color:transparent;
                transition:opacity .18s ease,transform .18s ease;
            }

            .daily-poster-modal-actions .daily-poster-icon-button:hover {
                background:transparent;
                opacity:.78;
                transform:translateY(-1px);
            }

            .daily-poster-modal-actions .daily-poster-icon-button:focus-visible {
                outline:2px solid currentColor;
                outline-offset:4px;
                border-radius:6px;
            }

            .daily-poster-modal-actions .daily-poster-icon-button svg {
                display:block;
                width:25px;
                height:25px;
                fill:none;
                stroke:currentColor;
                stroke-width:1.8;
                stroke-linecap:round;
                stroke-linejoin:round;
            }

            @media (max-width:390px) {
                .daily-poster-modal-actions { gap:clamp(24px,9vw,38px); }
            }

            html[data-theme="dark"] .daily-verse-social button {
                color:#fff4e8;
            }

            html[data-theme="dark"] .daily-verse-more-menu {
                background:#2b1b12;
                border-color:#5a3b28;
            }

            html[data-theme="dark"] .daily-verse-more-menu button {
                color:#fff4e8;
            }

            html[data-theme="dark"] .daily-feature-panel {
                background:#2b1b12;
                color:#fff4e8;
            }

            /* Verse actions: icon above count/label, with no circular hover or tap surface. */
            .daily-verse-social { display:flex !important; align-items:flex-start !important; justify-content:center !important; gap:clamp(22px,5vw,42px) !important; padding:14px 8px 5px !important; }
            .daily-verse-action { display:flex; flex-direction:column; align-items:center; justify-content:flex-start; gap:5px; min-width:44px; position:relative; }
            .daily-verse-social .daily-verse-action > button { appearance:none !important; -webkit-appearance:none !important; display:flex !important; align-items:center !important; justify-content:center !important; width:34px !important; height:34px !important; min-width:34px !important; min-height:34px !important; padding:0 !important; margin:0 !important; border:0 !important; border-radius:0 !important; outline:none; background:transparent !important; box-shadow:none !important; color:var(--ink,#26170f) !important; cursor:pointer; -webkit-tap-highlight-color:transparent !important; transition:none !important; }
            .daily-verse-social .daily-verse-action > button:hover,
            .daily-verse-social .daily-verse-action > button:active,
            .daily-verse-social .daily-verse-action > button:focus,
            .daily-verse-social .daily-verse-action > button:focus-visible { background:transparent !important; box-shadow:none !important; outline:none !important; transform:none !important; }
            .daily-verse-social .daily-verse-action > button svg { display:block; width:23px !important; height:23px !important; stroke:currentColor !important; fill:none !important; stroke-width:1.9 !important; }
            .daily-verse-social .daily-verse-action > button.active { color:var(--blue,#78370f) !important; }
            .daily-verse-social .daily-verse-action > button.active svg { fill:currentColor !important; }
            .daily-verse-action-count, .daily-verse-action-label { display:block; min-height:15px; color:var(--muted,#74675b); font-size:11px; line-height:1.2; font-weight:600; text-align:center; font-variant-numeric:tabular-nums; }
            .daily-verse-action-label { font-weight:500; }
            html[data-theme="dark"] .daily-verse-social .daily-verse-action > button { color:#e7c49f !important; }
            html[data-theme="dark"] .daily-verse-social .daily-verse-action > button.active { color:#e7a96c !important; }
            html[data-theme="dark"] .daily-verse-action-count, html[data-theme="dark"] .daily-verse-action-label { color:#c7b7a5; }
            .daily-verse-more { position:relative; }
            .daily-verse-more-menu { bottom:58px !important; }
            .daily-comments-layout { display:flex; flex-direction:column; min-height:0; height:min(62vh,620px); }
            .daily-comments-layout .daily-comments-list { flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:0 4px 12px 0; }
            .daily-comments-layout .daily-comment-form { flex:0 0 auto; position:sticky; bottom:0; margin:10px 0 0; padding:12px 0 0; border-top:1px solid var(--line,#e8ddd0); background:var(--surface,#fffdfa); }
            .daily-comment-emoji-row { position:relative; display:flex; align-items:center; }
            .daily-emoji-toggle { width:38px; height:36px; border:1px solid var(--line,#e8ddd0); border-radius:9px; background:var(--bg,#faf6ee); color:var(--ink,#26170f); font-size:21px; }
            .daily-emoji-tray { position:absolute; left:0; bottom:43px; z-index:5; display:flex; flex-wrap:wrap; gap:5px; width:min(310px,90vw); padding:9px; border:1px solid var(--line,#e8ddd0); border-radius:12px; background:var(--surface,#fffdfa); box-shadow:0 8px 24px rgba(0,0,0,.16); }
            .daily-emoji-tray[hidden] { display:none; }
            .daily-emoji-tray button { border:0; background:transparent; border-radius:7px; padding:5px; font-size:21px; }
            .daily-comment-composer-row { display:flex; align-items:flex-end; gap:9px; }
            .daily-comment-composer-row textarea { flex:1; min-width:0; min-height:48px; max-height:120px; resize:vertical; }
            .daily-comment-composer-row .primary-btn { min-height:46px; padding:10px 16px; }
            .daily-comment-header { display:flex; align-items:center; gap:10px; }
            .daily-comment-avatar { flex:none; display:grid; place-items:center; width:38px; height:38px; overflow:hidden; border-radius:50%; background:var(--blue-pale,#f2e6d6); color:var(--blue,#78370f); font-weight:700; }
            .daily-comment-avatar img { width:100%; height:100%; object-fit:cover; }
            .daily-comment-details { display:flex; flex-direction:column; gap:2px; }
            .daily-comment-date { margin:0; }
            .daily-comment-like { display:inline-flex; align-items:center; gap:5px; margin-top:8px; padding:5px 8px; border:0; border-radius:8px; background:transparent; color:var(--muted,#74675b); font:inherit; font-size:12px; cursor:pointer; }
            .daily-comment-like.active { color:var(--blue,#78370f); font-weight:700; }
            .daily-comment-like:focus-visible, .daily-emoji-tray button:focus-visible { outline:2px solid var(--blue,#78370f); }
            #dailyFeatureTitle { color:var(--ink,#26170f); }
            #dailyFeatureSubtitle { color:var(--muted,#74675b); }
            html[data-theme="dark"] .daily-comments-layout .daily-comment-form { background:#2b1b12; border-color:#4a3425; }
            html[data-theme="dark"] .daily-comment-composer-row textarea { background:#1b100b; color:#fff5e8; border-color:#4a3425; }
            html[data-theme="dark"] .daily-emoji-toggle, html[data-theme="dark"] .daily-emoji-tray { background:#2b1b12; color:#fff5e8; border-color:#4a3425; }
            html[data-theme="dark"] .daily-comment-author, html[data-theme="dark"] .daily-comment-text { color:#fff5e8; }
            html[data-theme="dark"] .daily-comment-like { color:#c7b7a5; }
            html[data-theme="dark"] .daily-comment-like.active { color:#f2d9b7; }
            @media(max-width:520px) {
                .daily-verse-preview {
                    min-height:245px;
                    padding:19px;
                }

                .daily-poster-quote {
                    font-size:23px;
                }

                .daily-poster-full {
                    padding:25px 19px;
                    max-height:76vh;
                }

                .daily-poster-full .daily-poster-quote {
                    font-size:22px;
                }

                .daily-verse-social {
                    gap:19px;
                }

                .daily-feature-panel {
                    padding:19px;
                }
            }
        `;

        document.head.appendChild(style);
    }


    /* CREATE POSTER MARKUP */

    function buildDailyPosterMarkup(verse, reference, full = false) {
        const wrapper = window.createDailyVersePoster({
            verse,
            reference,
            full,
            appearance: getDailyPosterAppearance(),
            background: getDailyPosterBackgroundValue(currentDailyPoster),
            logo: getDailyPosterLogo(),
            assetPrefix
        });

        requestAnimationFrame(() => {
            fitDailyPosterText(wrapper);
            updateDailyPosterLogoForBackground(wrapper);
        });

        return wrapper;
    }

    /* POSTER MODAL */

    function ensureDailyPosterModal() {
        let modal = document.getElementById('dailyPosterModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'dailyPosterModal';
        modal.className = 'daily-poster-modal';

        modal.innerHTML = `
            <div class="daily-poster-modal-content">
                <button class="daily-poster-close" type="button" aria-label="Close poster">×</button>
                <div id="dailyPosterFullContent"></div>
                <div class="daily-poster-modal-actions" aria-label="Poster actions">
                    <button class="daily-poster-icon-button" type="button" id="dailyPosterShare" aria-label="Share poster" title="Share">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg>
                    </button>
                    <button class="daily-poster-icon-button" type="button" id="dailyPosterDownload" aria-label="Download poster" title="Download">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>
                    </button>
                    <button class="daily-poster-icon-button daily-poster-theme-toggle" type="button" id="dailyPosterAppearanceToggle" aria-label="Switch poster to dark appearance" title="Toggle poster appearance">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z"/></svg>
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.querySelector('.daily-poster-close').onclick = closeDailyPoster;
        modal.addEventListener('click', event => {
            if (event.target === modal) closeDailyPoster();
        });

        modal.querySelector('#dailyPosterShare').onclick = shareDailyPoster;
        modal.querySelector('#dailyPosterDownload').onclick = downloadDailyPoster;

        modal.querySelector('#dailyPosterAppearanceToggle').onclick = () => {
            const next = getDailyPosterAppearance() === 'dark' ? 'light' : 'dark';
            applyDailyPosterAppearance(next);
        };

        return modal;
    }

    function openDailyPoster() {
        if (!currentDailyPoster) return;

        const modal = ensureDailyPosterModal();
        const content = modal.querySelector('#dailyPosterFullContent');

        content.replaceChildren(
            buildDailyPosterMarkup(
                currentDailyPoster.verse,
                currentDailyPoster.reference,
                true
            )
        );

        applyDailyPosterAppearance(getDailyPosterAppearance(), content.querySelector('.daily-poster-full'));
        modal.classList.add('show');
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');
    }

    function closeDailyPoster() {
        const modal = document.getElementById('dailyPosterModal');
        if (modal) modal.classList.remove('show');

        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
    }


    /* POSTER CANVAS */

    function getCanvasTextLines(ctx, text, maxWidth) {
        const words = String(text).split(/\s+/);
        const lines = [];
        let line = '';

        for (const word of words) {
            const candidate = line ? `${line} ${word}` : word;

            if (ctx.measureText(candidate).width > maxWidth && line) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }

        if (line) lines.push(line);
        return lines;
    }

    function drawCanvasCenteredLines(ctx, lines, centerX, firstY, lineHeight) {
        lines.forEach((line, index) => {
            ctx.fillText(line, centerX, firstY + index * lineHeight);
        });
    }

    function createDailyPosterCanvas() {
        return new Promise((resolve, reject) => {
            if (!currentDailyPoster) {
                reject(new Error('No daily poster is available.'));
                return;
            }

            /* Export at 1.5x for improved sharpness while keeping mobile canvas size moderate. */
            const exportScale = 1.5;
            const canvas = document.createElement('canvas');
            canvas.width = 1620;
            canvas.height = 2025;

            const ctx = canvas.getContext('2d');

            if (!ctx) {
                reject(new Error('Your browser cannot create the poster.'));
                return;
            }

            /* Draw at the same 1080x1350 dimensions used by the poster layout. */
            ctx.scale(exportScale, exportScale);

            const drawPoster = async background => {
                const width = 1080;
                const height = 1350;
                const appearance = getDailyPosterAppearance();
                const isLight = appearance === 'light';
                const textColor = isLight ? '#382316' : '#fffaf4';
                const mutedColor = isLight ? '#563923' : '#f6e8d8';

                try {
                    if (document.fonts?.load) {
                        await document.fonts.load('600 48px Ranade');
                    }
                } catch {}

                ctx.fillStyle = '#30251e';
                ctx.fillRect(0, 0, width, height);

                /* Use intrinsic image dimensions. On some mobile browsers, the
                   layout width/height properties of detached Image objects can be 0. */
                const backgroundWidth = background?.naturalWidth || 0;
                const backgroundHeight = background?.naturalHeight || 0;

                if (!backgroundWidth || !backgroundHeight) {
                    throw new Error('The chapter illustration did not load correctly for export. Please try again.');
                }

                const scale = Math.max(width / backgroundWidth, height / backgroundHeight);
                const imageWidth = backgroundWidth * scale;
                const imageHeight = backgroundHeight * scale;

                ctx.drawImage(
                    background,
                    (width - imageWidth) / 2,
                    (height - imageHeight) / 2,
                    imageWidth,
                    imageHeight
                );

                /* A gentle edge shade improves contrast without hiding the illustration. */
                const edgeShade = ctx.createLinearGradient(0, 0, 0, height);
                edgeShade.addColorStop(0, 'rgba(8,10,14,.18)');
                edgeShade.addColorStop(.48, 'rgba(8,10,14,.04)');
                edgeShade.addColorStop(1, 'rgba(8,10,14,.25)');
                ctx.fillStyle = edgeShade;
                ctx.fillRect(0, 0, width, height);

                ctx.textAlign = 'center';
                ctx.textBaseline = 'alphabetic';

                /* Reserve clear space for the logo and the footer label. */
                const quote = `“${currentDailyPoster.verse}”`;
                const maxTextWidth = 820;
                let fontSize = quote.length > 260 ? 38 : quote.length > 180 ? 43 : 48;
                let lineHeight = Math.round(fontSize * 1.42);
                let lines = [];

                do {
                    ctx.font = `600 ${fontSize}px Ranade, sans-serif`;
                    lines = getCanvasTextLines(ctx, quote, maxTextWidth);
                    lineHeight = Math.round(fontSize * 1.42);
                    if (lines.length * lineHeight <= 570 || fontSize <= 24) break;
                    fontSize -= 2;
                } while (fontSize >= 24);

                const referenceFontSize = 30;
                ctx.font = `700 ${referenceFontSize}px Ranade, sans-serif`;
                const referenceLines = getCanvasTextLines(
                    ctx,
                    currentDailyPoster.reference,
                    maxTextWidth
                );

                const quoteHeight = lines.length * lineHeight;
                const referenceHeight = referenceLines.length * 42;
                const labelFontSize = 25;
                const labelHeight = 36;
                const contentHeight = quoteHeight + 28 + referenceHeight + 24 + labelHeight;
                const contentTop = Math.max(390, Math.round((height + 80 - contentHeight) / 2));
                const panelX = 90;
                const panelY = contentTop - 58;
                const panelWidth = width - 180;
                const panelHeight = contentHeight + 116;

                /* Subtle translucent panel keeps every verse readable over detailed scenes. */
                ctx.fillStyle = isLight ? 'rgba(255,248,238,.84)' : 'rgba(19,13,10,.62)';
                ctx.beginPath();
                ctx.roundRect(panelX, panelY, panelWidth, panelHeight, 28);
                ctx.fill();

                ctx.fillStyle = textColor;
                ctx.font = `600 ${fontSize}px Ranade, sans-serif`;
                const quoteFirstY = contentTop + fontSize;
                drawCanvasCenteredLines(ctx, lines, width / 2, quoteFirstY, lineHeight);

                ctx.fillStyle = mutedColor;
                ctx.font = `700 ${referenceFontSize}px Ranade, sans-serif`;
                const referenceFirstY = quoteFirstY + quoteHeight + 28;
                drawCanvasCenteredLines(ctx, referenceLines, width / 2, referenceFirstY, 42);

                ctx.fillStyle = isLight ? 'rgba(69,40,23,.98)' : 'rgba(255,248,239,.98)';
                ctx.font = `700 ${labelFontSize}px Ranade, sans-serif`;
                const labelY = referenceFirstY + referenceHeight + 30;
                ctx.fillText('VERSE OF THE DAY', width / 2, labelY);

                /* Keep the Daily Word logo centred at the top of the design. */
                const logo = new Image();
                logo.crossOrigin = 'anonymous';

                logo.onload = () => {
                    try {
                        /* Preserve the logo's original aspect ratio when exporting. */
                        const maxLogoWidth = 260;
                        const maxLogoHeight = 105;
                        const logoScale = Math.min(
                            maxLogoWidth / logo.naturalWidth,
                            maxLogoHeight / logo.naturalHeight
                        );
                        const logoWidth = logo.naturalWidth * logoScale;
                        const logoHeight = logo.naturalHeight * logoScale;
                        const logoX = (width - logoWidth) / 2;
                        const logoY = 45 + (maxLogoHeight - logoHeight) / 2;

                        ctx.drawImage(logo, logoX, logoY, logoWidth, logoHeight);
                    } catch {}
                    resolve(canvas);
                };

                logo.onerror = () => resolve(canvas);
                let useLightLogo = appearance === 'dark';
                try {
                    const luminance = getPosterBackgroundLuminance(background);
                    if (luminance !== null) useLightLogo = luminance < 0.48;
                } catch {}
                logo.src = useLightLogo ? assetPrefix + 'assets/logo1.png' : assetPrefix + 'assets/logo2.png';
            };

            /*
             * Export the exact chapter illustration through VerseBG's PNG renderer.
             * Do not use the old photo fallback here: a failed SVG render must be
             * reported instead of silently producing a poster without its artwork.
             */
            const chapterReference = String(
                currentDailyPoster?.chapterReference || todayPlanReference()
            ).trim().toLowerCase();
            const dateKey = currentDailyPoster?.dateKey || dailyVerseDateKey();
            const dateParts = String(dateKey).split('-').map(Number);
            const year = dateParts[0], month = dateParts[1], day = dateParts[2];
            let dayNumber = 1;

            if (year === 2027 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
                dayNumber = Math.floor(
                    (Date.UTC(year, month - 1, day) - Date.UTC(2027, 0, 1)) / 86400000
                ) + 1;
            }

            if (!window.VerseBG || typeof window.VerseBG.entryForDay !== 'function' ||
                typeof window.VerseBG.png !== 'function' || dayNumber < 1 || dayNumber > 365) {
                reject(new Error('The Daily Word SVG illustration is not available. Please refresh and try again.'));
                return;
            }

            const entry = chapterReference === 'genesis 1'
                ? window.VerseBG.entryForDay(1)
                : window.VerseBG.entryForDay(dayNumber);

            const expectedReference = currentDailyPoster?.chapterReference || todayPlanReference();
            if (!entry || String(entry.ref).trim().toLowerCase() !== chapterReference ||
                String(expectedReference).trim().toLowerCase() !== String(entry.ref).trim().toLowerCase()) {
                reject(new Error('The matching chapter illustration could not be identified. Please refresh and try again.'));
                return;
            }

            const sceneName = chapterReference === 'genesis 1' ? 'light' : entry.scene;

            window.VerseBG.png(sceneName, { width: 1620, height: 2025 })
                .then(blob => {
                    if (!blob) throw new Error('The SVG illustration could not be exported.');
                    const imageUrl = URL.createObjectURL(blob);
                    const background = new Image();
                    background.onload = () => {
                        URL.revokeObjectURL(imageUrl);
                        if (!background.naturalWidth || !background.naturalHeight) {
                            reject(new Error('The chapter illustration loaded without usable image dimensions.'));
                            return;
                        }
                        drawPoster(background);
                    };
                    background.onerror = () => {
                        URL.revokeObjectURL(imageUrl);
                        reject(new Error('The SVG illustration could not be loaded into the poster.'));
                    };
                    background.src = imageUrl;
                })
                .catch(error => {
                    console.error('Daily Word SVG poster export:', error);
                    reject(error);
                });
        });
    }

    async function downloadDailyPoster() {
        try {
            showToast('Preparing your poster...');

            const canvas = await createDailyPosterCanvas();

            canvas.toBlob(blob => {
                if (!blob) {
                    showToast('Unable to create the poster image.');
                    return;
                }

                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');

                link.href = url;
                link.download = 'Daily-Word-Verse-of-the-Day.png';

                document.body.appendChild(link);
                link.click();
                link.remove();

                setTimeout(() => URL.revokeObjectURL(url), 1000);
                showToast('Poster downloaded.');
            }, 'image/png');

        } catch (error) {
            console.error('Poster download:', error);
            showToast('Unable to download the poster.');
        }
    }

    async function shareDailyPoster() {
        try {
            const canvas = await createDailyPosterCanvas();
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

            if (!blob) throw new Error('Poster image could not be created.');

            const file = new File([blob], 'Daily-Word-Verse.png', { type: 'image/png' });

            const shareCaption =
                `BIBLE VERSE OF THE DAY\n\n${currentDailyPoster.verse}\n\n${currentDailyPoster.reference}\n\n${location.origin}`;

            if (navigator.share && navigator.canShare?.({ files: [file] })) {
                await navigator.share({
                    title: 'BIBLE VERSE OF THE DAY',
                    text: shareCaption,
                    files: [file]
                });
                return;
            }

            await navigator.clipboard.writeText(shareCaption);

            showToast('Verse copied. You can now share it.');

        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error('Poster sharing:', error);
                showToast('Sharing is unavailable on this browser.');
            }
        }
    }


    /* DAILY VERSE ICONS */

    function dailyVerseIcon(name) {
        const icons = {
            like: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.6c0 5.4-8.8 11-8.8 11s-8.8-5.6-8.8-11A4.6 4.6 0 0 1 12 6.5a4.6 4.6 0 0 1 8.8 2.1Z"/></svg>',
            comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.5a8.2 8.2 0 0 1-8.5 8.2 9.1 9.1 0 0 1-4-.9L3 20l1.4-4.5a8 8 0 0 1-1.4-4A8.2 8.2 0 0 1 11.5 3h.5a8.2 8.2 0 0 1 8.5 8.5Z"/></svg>',
            share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg>',
            more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>'
        };

        return icons[name] || '';
    }

    function renderDailyVerseActions(card) {
        let actions = card.querySelector('.daily-verse-social');
        if (!actions) {
            actions = window.createDailyVerseActions();
            card.appendChild(actions);
        }
        loadDailyVerseLikeState();
        loadDailyVerseCommentCount();
        loadDailyVerseShareCount();
    }

    async function loadDailyVerseShareCount() {
        const countElement = document.getElementById('dailyVerseShareCount');
        if (!countElement || !currentDailyPoster) return;
        try {
            const sb = await getSupabase();
            const { count, error } = await sb.from('daily_verse_shares')
                .select('id', { count: 'exact', head: true })
                .eq('verse_date', dailyVerseDateKey())
                .eq('verse_reference', currentDailyPoster.reference);
            if (error) throw error;
            countElement.textContent = count || 0;
        } catch (error) {
            console.warn('Daily verse share count:', error.message);
        }
    }

    async function recordDailyVerseShare() {
        if (!currentDailyPoster) return false;
        try {
            const sb = await getSupabase();
            const { data: sessionData } = await sb.auth.getSession();
            const { error } = await sb.from('daily_verse_shares').insert({
                verse_date: dailyVerseDateKey(),
                verse_reference: currentDailyPoster.reference,
                user_id: sessionData.session?.user?.id || null
            });
            if (error) throw error;
            await loadDailyVerseShareCount();
            return true;
        } catch (error) {
            console.warn('Unable to record verse share:', error.message);
            return false;
        }
    }

    function dailyVerseIdentity() {
        if (!currentDailyPoster) return null;

        return {
            reference: currentDailyPoster.reference,
            verse: currentDailyPoster.verse,
            plan_reference: currentDailyPoster.chapterReference || todayPlanReference()
        };
    }

    function dailyVerseDateKey() {
        if (currentDailyPoster?.dateKey) return currentDailyPoster.dateKey;
        const date = getLagosDate();
        if (date.year < 2027) return '2027-01-01';
        return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
    }

    async function loadDailyVerseLikeState() {
        const button = document.querySelector('[data-daily-action="like"]');
        const countElement = document.getElementById('dailyVerseLikeCount');

        if (!button || !countElement || !currentDailyPoster) return;

        try {
            const sb = await getSupabase();
            const identity = dailyVerseIdentity();

            const { count, error: countError } = await sb
                .from('daily_verse_likes')
                .select('id', { count: 'exact', head: true })
                .eq('verse_date', dailyVerseDateKey())
                .eq('verse_reference', identity.reference);

            if (countError) throw countError;

            countElement.textContent = count || 0;

            const { data: sessionData } = await sb.auth.getSession();
            const user = sessionData.session?.user;

            if (user) {
                const { data, error } = await sb
                    .from('daily_verse_likes')
                    .select('id')
                    .eq('verse_date', dailyVerseDateKey())
                    .eq('user_id', user.id)
                    .maybeSingle();

                if (error) throw error;

                button.classList.toggle('active', !!data);
            } else {
                button.classList.remove('active');
            }
        } catch (error) {
            console.warn('Daily verse likes:', error.message);
        }
    }

    async function toggleDailyVerseLike() {
        if (!currentDailyPoster) return;

        const likeButton = document.querySelector('[data-daily-action="like"]');
        if (likeButton?.dataset.busy === 'true') return;
        if (likeButton) {
            likeButton.dataset.busy = 'true';
            likeButton.disabled = true;
        }

        try {
            const sb = await getSupabase();
            const { data: sessionData } = await sb.auth.getSession();
            const user = sessionData.session?.user;

            if (!user) {
                showToast('Please log in to like the daily verse.');
                return;
            }

            const identity = dailyVerseIdentity();
            const dateKey = dailyVerseDateKey();

            const { data: existing, error: findError } = await sb
                .from('daily_verse_likes')
                .select('id')
                .eq('verse_date', dateKey)
                .eq('user_id', user.id)
                .maybeSingle();

            if (findError) throw findError;

            if (existing) {
                const { error } = await sb
                    .from('daily_verse_likes')
                    .delete()
                    .eq('id', existing.id);

                if (error) throw error;
            } else {
                const { error } = await sb
                    .from('daily_verse_likes')
                    .insert({
                        verse_date: dateKey,
                        verse_reference: identity.reference,
                        user_id: user.id
                    });

                if (error) throw error;
            }

            await loadDailyVerseLikeState();

        } catch (error) {
            console.error('Daily verse like:', error);
            showToast(friendlyAuthError(error));
        } finally {
            if (likeButton) {
                likeButton.dataset.busy = 'false';
                likeButton.disabled = false;
            }
        }
    }


    /* DAILY VERSE MODALS */

    function ensureDailyFeatureModal() {
        let modal = document.getElementById('dailyFeatureModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'dailyFeatureModal';
        modal.className = 'daily-feature-modal';

        modal.innerHTML = `
            <section class="daily-feature-panel" role="dialog" aria-modal="true">
                <button type="button" class="daily-feature-close" aria-label="Close">×</button>
                <h2 id="dailyFeatureTitle"></h2>
                <p class="daily-feature-subtitle" id="dailyFeatureSubtitle"></p>
                <div class="daily-feature-content" id="dailyFeatureContent"></div>
            </section>
        `;

        document.body.appendChild(modal);

        modal.querySelector('.daily-feature-close').onclick = closeDailyFeatureModal;

        modal.addEventListener('click', event => {
            if (event.target === modal) closeDailyFeatureModal();
        });

        return modal;
    }

    function openDailyFeatureModal(title, subtitle = '') {
        const modal = ensureDailyFeatureModal();

        modal.querySelector('#dailyFeatureTitle').textContent = title;
        const subtitleElement = modal.querySelector('#dailyFeatureSubtitle');
        subtitleElement.textContent = subtitle;
        subtitleElement.hidden = !String(subtitle || '').trim();
        modal.querySelector('#dailyFeatureContent').replaceChildren();

        modal.classList.add('show');
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');

        return modal.querySelector('#dailyFeatureContent');
    }

    function closeDailyFeatureModal() {
        const modal = document.getElementById('dailyFeatureModal');
        if (modal) modal.classList.remove('show');

        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
    }


    /* READ THE FULL CHAPTER */

    async function openDailyChapter() {
        if (!currentDailyPoster) return;

        const chapterReference =
            currentDailyPoster.chapterReference || todayPlanReference();

        const content = openDailyFeatureModal(chapterReference);

        content.textContent = 'Loading the chapter...';

        try {
            const passage = await fetchChapterData(chapterReference, 'NKJV');
            content.replaceChildren();

            passage.verses.forEach(verse => {
                const paragraph = document.createElement('p');
                paragraph.className = 'daily-chapter-verse';

                const number = document.createElement('strong');
                number.textContent = `${verse.number}.`;

                const text = document.createTextNode(` ${verse.text}`);

                paragraph.append(number, text);
                content.appendChild(paragraph);
            });

        } catch (error) {
            content.textContent = error.message || 'Unable to load this chapter.';
        }
    }


    /* COMPARE THE SAME VERSE IN ALL EIGHT VERSIONS */

    async function compareDailyVerseVersions() {
        if (!currentDailyPoster) return;

        const verseNumber = currentDailyPoster.verseNumber;
        const chapterReference =
            currentDailyPoster.chapterReference || todayPlanReference();

        const content = openDailyFeatureModal('Compare Bible versions');

        content.textContent = 'Loading Bible translations...';

        const results = await Promise.allSettled(
            Object.entries(BIBLE_TRANSLATIONS).map(async ([key, translation]) => {
                const passage = await fetchChapterData(chapterReference, key);
                const verse = passage.verses.find(item => item.number === verseNumber);

                return {
                    key,
                    text: verse?.text || 'This verse was not available in this translation.'
                };
            })
        );

        content.replaceChildren();

        results.forEach(result => {
            const item = document.createElement('div');
            item.className = 'daily-compare-item';

            const name = document.createElement('span');
            name.className = 'daily-compare-version';

            const text = document.createElement('div');

            if (result.status === 'fulfilled') {
                name.textContent = ({
                    KJV: 'KJV',
                    NKJV: 'NKJV',
                    NIV: 'NIV',
                    CEV: 'CEV',
                    WEB: 'WEB',
                    YORUBA: 'YORUBA',
                    IGBO: 'IGBO',
                    HAUSA: 'HAUSA'
                })[result.value.key] || result.value.key;
                text.textContent = result.value.text;
            } else {
                name.textContent = 'Translation unavailable';
                text.textContent = result.reason?.message || 'Unable to load this translation.';
            }

            item.append(name, text);
            content.appendChild(item);
        });
    }


    /* DAILY VERSE COMMENTS */

    const DAILY_COMMENT_EMOJIS = ['🔥','🎉','👍','👏','😂','😭','❤️','😍','🙏','🥰','🤩','😮','💯','🙌','😊'];

    async function loadDailyVerseCommentCount() {
        const el = document.getElementById('dailyVerseCommentCount');
        if (!el || !currentDailyPoster) return;
        try {
            const sb = await getSupabase();
            const { count, error } = await sb.from('daily_verse_comments')
                .select('id', { count: 'exact', head: true })
                .eq('verse_date', dailyVerseDateKey())
                .eq('verse_reference', currentDailyPoster.reference);
            if (error) throw error;
            el.textContent = count || 0;
        } catch (error) { console.warn('Comment count:', error.message); }
    }

    function makeCommentAvatar(profile) {
        const avatar = document.createElement('div');
        avatar.className = 'daily-comment-avatar';
        if (profile?.avatar_url) {
            const img = document.createElement('img');
            img.src = profile.avatar_url; img.alt = ''; img.loading = 'lazy';
            img.onerror = () => { avatar.textContent = (profile.username || 'R').charAt(0).toUpperCase(); };
            avatar.appendChild(img);
        } else avatar.textContent = (profile?.username || 'R').charAt(0).toUpperCase();
        return avatar;
    }

    async function toggleDailyCommentLike(commentId, button) {
        try {
            const sb = await getSupabase();
            const { data: sessionData } = await sb.auth.getSession();
            const user = sessionData.session?.user;
            if (!user) { showToast('Please log in to like a comment.'); return; }
            const { data: existing, error: findError } = await sb.from('daily_verse_comment_likes')
                .select('id').eq('comment_id', commentId).eq('user_id', user.id).maybeSingle();
            if (findError) throw findError;
            if (existing) {
                const { error } = await sb.from('daily_verse_comment_likes').delete().eq('id', existing.id);
                if (error) throw error;
            } else {
                const { error } = await sb.from('daily_verse_comment_likes').insert({ comment_id: commentId, user_id: user.id });
                if (error) throw error;
            }
            const { count, error } = await sb.from('daily_verse_comment_likes')
                .select('id', { count: 'exact', head: true }).eq('comment_id', commentId);
            if (error) throw error;
            button.classList.toggle('active', !existing);
            button.querySelector('[data-comment-like-count]').textContent = count || 0;
        } catch (error) { console.error('Comment like:', error); showToast(friendlyAuthError(error)); }
    }

    async function openDailyVerseComments() {
        if (!currentDailyPoster) return;
        const identity = dailyVerseIdentity();
        const content = openDailyFeatureModal('Comments (0)', `Join the conversation about ${identity.reference}`);
        content.classList.add('daily-comments-layout');

        const comments = document.createElement('div');
        comments.id = 'dailyVerseCommentsList';
        comments.className = 'daily-comments-list';
        comments.textContent = 'Loading comments...';

        const form = document.createElement('form');
        form.className = 'daily-comment-form';
        const emojiRow = document.createElement('div');
        emojiRow.className = 'daily-comment-emoji-row';
        const emojiToggle = document.createElement('button');
        emojiToggle.type = 'button'; emojiToggle.className = 'daily-emoji-toggle';
        emojiToggle.textContent = '☺'; emojiToggle.setAttribute('aria-label', 'Choose emoji');
        const emojiTray = document.createElement('div');
        emojiTray.className = 'daily-emoji-tray'; emojiTray.hidden = true;
        const textarea = document.createElement('textarea');
        textarea.maxLength = 2000; textarea.required = true;
        textarea.placeholder = 'Write a comment...'; textarea.setAttribute('aria-label', 'Write your comment');
        DAILY_COMMENT_EMOJIS.forEach(emoji => {
            const b = document.createElement('button'); b.type = 'button'; b.textContent = emoji;
            b.setAttribute('aria-label', `Insert ${emoji}`);
            b.addEventListener('click', () => {
                textarea.setRangeText(emoji, textarea.selectionStart, textarea.selectionEnd, 'end');
                textarea.focus(); emojiTray.hidden = true;
            });
            emojiTray.appendChild(b);
        });
        emojiToggle.addEventListener('click', () => { emojiTray.hidden = !emojiTray.hidden; });
        emojiRow.append(emojiToggle, emojiTray);
        const composer = document.createElement('div'); composer.className = 'daily-comment-composer-row';
        const submit = document.createElement('button'); submit.type = 'submit';
        submit.className = 'primary-btn'; submit.textContent = 'Post';
        composer.append(textarea, submit); form.append(emojiRow, composer);
        content.append(comments, form);

        form.addEventListener('submit', async event => {
            event.preventDefault();
            const text = textarea.value.trim(); if (!text) return;
            try {
                const sb = await getSupabase();
                const { data: sessionData } = await sb.auth.getSession();
                const user = sessionData.session?.user;
                if (!user) { showToast('Please log in to comment on the daily verse.'); return; }
                submit.disabled = true; submit.textContent = 'Posting...';
                const { error } = await sb.from('daily_verse_comments').insert({
                    verse_date: dailyVerseDateKey(), verse_reference: identity.reference,
                    user_id: user.id, content: text
                });
                if (error) throw error;
                textarea.value = ''; emojiTray.hidden = true;
                showToast('Your comment has been posted.');
                await loadDailyVerseComments(comments); await loadDailyVerseCommentCount();
            } catch (error) { console.error('Daily verse comment:', error); showToast(friendlyAuthError(error)); }
            finally { submit.disabled = false; submit.textContent = 'Post'; }
        });
        await loadDailyVerseComments(comments);
    }

    async function loadDailyVerseComments(container) {
        if (!currentDailyPoster) return;
        try {
            const sb = await getSupabase();
            const { data: comments, error } = await sb.from('daily_verse_comments')
                .select('id,user_id,content,created_at')
                .eq('verse_date', dailyVerseDateKey()).eq('verse_reference', currentDailyPoster.reference)
                .order('created_at', { ascending: false }).limit(100);
            if (error) throw error;
            const title = document.getElementById('dailyFeatureTitle');
            const { count: totalComments, error: totalError } = await sb.from('daily_verse_comments')
                .select('id', { count: 'exact', head: true })
                .eq('verse_date', dailyVerseDateKey())
                .eq('verse_reference', currentDailyPoster.reference);
            if (totalError) throw totalError;
            if (title) title.textContent = `Comments (${totalComments || 0})`;
            if (!comments?.length) {
                container.textContent = 'No comments yet. Be the first to share your thoughts.';
                await loadDailyVerseCommentCount(); return;
            }
            const ids = [...new Set(comments.map(c => c.user_id))];
            const [{ data: profiles, error: profileError }, { data: likes, error: likesError }] = await Promise.all([
                sb.from('profiles').select('id,username,avatar_url').in('id', ids),
                sb.from('daily_verse_comment_likes').select('id,comment_id,user_id').in('comment_id', comments.map(c => c.id))
            ]);
            if (profileError) throw profileError; if (likesError) throw likesError;
            const profileMap = new Map((profiles || []).map(p => [p.id, p]));
            const counts = new Map(), liked = new Set();
            const { data: sessionData } = await sb.auth.getSession(); const myId = sessionData.session?.user?.id;
            (likes || []).forEach(l => { counts.set(l.comment_id, (counts.get(l.comment_id) || 0) + 1); if (myId && l.user_id === myId) liked.add(l.comment_id); });
            container.replaceChildren();
            comments.forEach(comment => {
                const profile = profileMap.get(comment.user_id) || { username: 'Reader' };
                const item = document.createElement('article'); item.className = 'daily-comment';
                const header = document.createElement('div'); header.className = 'daily-comment-header';
                header.appendChild(makeCommentAvatar(profile));
                const details = document.createElement('div'); details.className = 'daily-comment-details';
                const author = document.createElement('span'); author.className = 'daily-comment-author'; author.textContent = profile.username || 'Reader';
                const date = document.createElement('span'); date.className = 'daily-comment-date'; date.textContent = new Date(comment.created_at).toLocaleDateString();
                details.append(author, date); header.appendChild(details);
                const text = document.createElement('p'); text.className = 'daily-comment-text'; text.textContent = comment.content;
                const like = document.createElement('button'); like.type = 'button';
                like.className = `daily-comment-like${liked.has(comment.id) ? ' active' : ''}`;
                like.innerHTML = `<span aria-hidden="true">♡</span> Like <span data-comment-like-count>${counts.get(comment.id) || 0}</span>`;
                like.addEventListener('click', () => toggleDailyCommentLike(comment.id, like));
                item.append(header, text, like); container.appendChild(item);
            });
            await loadDailyVerseCommentCount();
        } catch (error) { console.error('Daily verse comments:', error); container.textContent = 'Unable to load comments at this time.'; }
    }


    /* SHARE THE VERSE */

    async function shareDailyVerse() {
        if (!currentDailyPoster) return;

        const text =
            `BIBLE VERSE OF THE DAY\n\n${currentDailyPoster.verse}\n\n${currentDailyPoster.reference}\n\n${location.origin}`;

        try {
            if (navigator.share) {
                await navigator.share({
                    title: 'Daily Word — Bible Verse of the Day',
                    text
                });
                await recordDailyVerseShare();
            } else {
                await navigator.clipboard.writeText(text);
                showToast('Verse copied. You can now share it.');
            }
        } catch (error) {
            if (error.name !== 'AbortError') {
                showToast('Unable to share this verse.');
            }
        }
    }


    /* DAILY VERSE ACTION HANDLER */

    document.addEventListener('click', async event => {
        const actionButton = event.target.closest('[data-daily-action]');
        const moreButton = event.target.closest('[data-daily-more]');

        if (moreButton) {
            event.stopPropagation();

            const menu = document.getElementById('dailyVerseMoreMenu');
            menu?.classList.remove('show');

            if (moreButton.dataset.dailyMore === 'chapter') {
                await openDailyChapter();
            } else if (moreButton.dataset.dailyMore === 'compare') {
                await compareDailyVerseVersions();
            }

            return;
        }

        if (!actionButton) return;

        event.stopPropagation();

        const action = actionButton.dataset.dailyAction;

        if (action === 'like') {
            await toggleDailyVerseLike();
        }

        if (action === 'comment') {
            await openDailyVerseComments();
        }

        if (action === 'share') {
            await shareDailyVerse();
        }

        if (action === 'more') {
            const menu = document.getElementById('dailyVerseMoreMenu');
            menu?.classList.toggle('show');
        }
    });

    document.addEventListener('click', event => {
        if (!event.target.closest('.daily-verse-more')) {
            document.getElementById('dailyVerseMoreMenu')?.classList.remove('show');
        }
    });



    /* =====================================================
       SHARED PUBLIC API — same calls on every page
    ===================================================== */

    /* Fetch today's verse. Both pages call this, so they always agree. */
    async function fetchTodayPoster() {
        const date = getLagosDate();
        const actualDateKey = `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
        const planDateKey = date.year < 2027 ? '2027-01-01' : actualDateKey;
        const chapterReference = todayPlanReference() || 'Genesis 1';

        // The Verse of the Day is always selected by the admin for each day's
        // reading (never a generic fallback), shared between Homepage & Dashboard.
        const sb = await getSupabase();
        const candidateDates = date.year < 2027 && actualDateKey !== planDateKey
            ? [planDateKey, actualDateKey]
            : [planDateKey];

        let lesson = null;
        for (const studyDate of candidateDates) {
            const { data, error } = await sb
                .from('daily_studies')
                .select('study_date,chapter_reference,key_verse_reference,key_verse_text,key_verse_version,published')
                .eq('study_date', studyDate)
                .eq('published', true)
                .maybeSingle();

            if (error) throw error;
            if (data?.key_verse_text && data?.key_verse_reference) {
                lesson = data;
                break;
            }
        }

        if (!lesson) {
            throw new Error('Today’s Bible Verse of the Day has not been published yet.');
        }

        const verseMatch = String(lesson.key_verse_reference).match(/:(\d+)/);
        return {
            verse: lesson.key_verse_text,
            reference: lesson.key_verse_reference + ' (' + (lesson.key_verse_version || 'KJV') + ')',
            chapterReference: lesson.chapter_reference || chapterReference,
            verseNumber: verseMatch ? Number(verseMatch[1]) : 1,
            dateKey: lesson.study_date || planDateKey,
            source: 'admin'
        };
    }

    /* Draw the poster + action buttons inside a card element. */
    function mountDailyPoster(card, poster) {
        if (!card || !poster) return null;

        currentDailyPoster = { ...poster, dateKey: poster.dateKey || dailyVerseDateKey() };
        ensureDailyPosterStyles();

        const heading = card.querySelector('.section-heading');
        const preview = buildDailyPosterMarkup(currentDailyPoster.verse, currentDailyPoster.reference);
        preview.setAttribute('role', 'button');
        preview.setAttribute('tabindex', '0');
        preview.setAttribute('aria-label', 'Open the full Bible verse poster');
        preview.addEventListener('click', openDailyPoster);
        preview.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openDailyPoster();
            }
        });

        card.querySelector('.daily-verse-preview')?.remove();
        card.querySelectorAll('.daily-verse-loading').forEach(node => node.remove());
        card.querySelector(':scope > .hero-actions')?.remove();

        if (heading) heading.insertAdjacentElement('afterend', preview);
        else card.prepend(preview);

        renderDailyVerseActions(card);

        card.dataset.verseLoading = 'false';
        card.setAttribute('aria-busy', 'false');
        return preview;
    }

    /* Escape closes the poster and the chapter/compare pop-ups. */
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closeDailyPoster();
            closeDailyFeatureModal();
        }
    });

    return {
        ensureStyles: ensureDailyPosterStyles,
        fetchTodayPoster,
        mountPoster: mountDailyPoster,
        setPoster(poster) {
            currentDailyPoster = { ...poster, dateKey: poster.dateKey || dailyVerseDateKey() };
            return currentDailyPoster;
        },
        getPoster() { return currentDailyPoster; },
        openPoster: openDailyPoster,
        closePoster: closeDailyPoster,
        closeFeatureModal: closeDailyFeatureModal,
        selectKeyVerse,
        dateKey: dailyVerseDateKey,
        updateLogoForBackground: updateDailyPosterLogoForBackground
    };
};

})();

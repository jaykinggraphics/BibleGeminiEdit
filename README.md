# Daily Word — Bible Study Frontend Preview

This is the corrected member-facing frontend prototype. The admin dashboard is intentionally postponed.

## Open
Open `index.html` in a browser, or run `python -m http.server 8000` from this folder and visit `http://localhost:8000`.

## Public and member pages
- `index.html` — public landing page with Create Account and Log in
- `auth/register.html` — registration interface
- `auth/login.html` — login interface
- `pages/dashboard.html` — registered-user dashboard
- `pages/study.html` — monthly reading plan
- `pages/month.html` — daily list for selected month (preview uses January by default)
- `pages/day.html` — daily lesson, Bible popup, reflections, quiz and attendance
- `pages/quiz.html` — 20-question sample Genesis 1 quiz
- `pages/notes.html`, `attendance.html`, `community.html`, `profile.html`

## Assets
- `assets/Logo.png` — temporary logo placeholder; replace with final brand logo
- `assets/Logo Extension.png` — temporary favicon placeholder; replace with final favicon
- `assets/styles.css`, `assets/app.js`

## Important limitations
Frontend preview only. Authentication, profile persistence, attendance persistence, backend-enforced unlocks, real Bible translations, saved highlights/bookmarks, notes, audio reflections and quiz records are not connected. The reader includes a short KJV sample only; translation buttons are interface placeholders until authorized translation providers are configured. The lesson content and quiz shown are sample Genesis 1 material, not the complete 365-day curriculum. The displayed sample is deliberately free of fabricated member identities or profile photos. The dashboard starts with empty/zero sample statistics.

The monthly chapter ranges are calculated sequentially from the 66-book Bible chapter order for the 2027 calendar days. Actual session availability must be enforced by the backend using Africa/Lagos time after integration.


## Updated visual identity
The interface now uses the warm cream, deep brown, burnt-orange, soft-gold and espresso palette supplied in the latest design reference. Typography is configured for Renade; add a properly licensed `fonts/Renade.woff2` webfont to activate the exact typeface. See `fonts/README.txt`.


## Typography status
The incorrect/incomplete Renade font declaration has been removed. The project currently uses a stable system font stack with Georgia for editorial headings. The final font will be applied after the user selects the preferred typeface; if it is hosted by a web font provider, the provider's official embed code will be used.


## Typography
The application now loads Ranade, a sans-serif family by Indian Type Foundry, using the official Fontshare webfont CSS endpoint. The font is loaded online, so an internet connection is required for the typeface to appear; system fallback will be used if the provider is unavailable.

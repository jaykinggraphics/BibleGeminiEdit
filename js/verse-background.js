/*!
 * verse-backgrounds.js
 * 365-day Bible reading: picks today's chapter from the date, then picks an
 * illustrated background that matches the chapter's meaning.
 *
 * - No dependencies, no images to download, no cost. Scenes are drawn as SVG by code.
 * - Scenes use a 4:5 canvas, so they export cleanly at 1080 x 1350.
 *
 * QUICK USE
 *   <div id="card"> ...your verse text... </div>
 *   <script src="verse-backgrounds.js"></script>
 *   <script> VerseBG.render('#card'); </script>
 *
 * API (all on window.VerseBG)
 *   render(target, dateOrDayNumber?, {scrim:true})  draw today's scene behind the content of `target`; returns the entry
 *   today(date?)            -> { day, book, chapter, ref, scene, theme }
 *   entryForDay(n)          -> same, for day 1..365 (366 reuses day 365)
 *   svg(sceneName, {width, height})   -> SVG markup string
 *   png(sceneNameOrEntry, {width:1080, height:1350, scrim:false})  -> Promise<Blob>  (for share images)
 *   setPlan(list)           -> your own 365 chapters, e.g. ['Genesis 1-50', 'Psalm 23', 'John 1-21']
 *   setThemes(obj)          -> add or change chapter themes, e.g. { 'Psalms 91': 'refuge shelter mountain' }
 *   sceneNames              -> list of the 31 scene names
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VerseBG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 1. THE BOOKS (canonical order, chapter counts)                      */
  /* ------------------------------------------------------------------ */
  var BOOKS = [
    ['Genesis', 50], ['Exodus', 40], ['Leviticus', 27], ['Numbers', 36], ['Deuteronomy', 34],
    ['Joshua', 24], ['Judges', 21], ['Ruth', 4], ['1 Samuel', 31], ['2 Samuel', 24],
    ['1 Kings', 22], ['2 Kings', 25], ['1 Chronicles', 29], ['2 Chronicles', 36], ['Ezra', 10],
    ['Nehemiah', 13], ['Esther', 10], ['Job', 42], ['Psalms', 150], ['Proverbs', 31],
    ['Ecclesiastes', 12], ['Song of Solomon', 8], ['Isaiah', 66], ['Jeremiah', 52], ['Lamentations', 5],
    ['Ezekiel', 48], ['Daniel', 12], ['Hosea', 14], ['Joel', 3], ['Amos', 9],
    ['Obadiah', 1], ['Jonah', 4], ['Micah', 7], ['Nahum', 3], ['Habakkuk', 3],
    ['Zephaniah', 3], ['Haggai', 2], ['Zechariah', 14], ['Malachi', 4],
    ['Matthew', 28], ['Mark', 16], ['Luke', 24], ['John', 21], ['Acts', 28],
    ['Romans', 16], ['1 Corinthians', 16], ['2 Corinthians', 13], ['Galatians', 6], ['Ephesians', 6],
    ['Philippians', 4], ['Colossians', 4], ['1 Thessalonians', 5], ['2 Thessalonians', 3], ['1 Timothy', 6],
    ['2 Timothy', 4], ['Titus', 3], ['Philemon', 1], ['Hebrews', 13], ['James', 5],
    ['1 Peter', 5], ['2 Peter', 3], ['1 John', 5], ['2 John', 1], ['3 John', 1],
    ['Jude', 1], ['Revelation', 22]
  ];
  var BOOK_LOOKUP = {}, BOOK_MAX = {};
  BOOKS.forEach(function (b) { BOOK_LOOKUP[b[0].toLowerCase()] = b[0]; BOOK_MAX[b[0]] = b[1]; });
  var ALIASES = {
    'psalm': 'Psalms', 'song of songs': 'Song of Solomon', 'songs of solomon': 'Song of Solomon',
    'canticles': 'Song of Solomon', 'revelations': 'Revelation', 'apocalypse': 'Revelation'
  };
  function canon(name) {
    var k = String(name).trim().replace(/\s+/g, ' ').toLowerCase();
    return ALIASES[k] || BOOK_LOOKUP[k] || String(name).trim();
  }

  /* ------------------------------------------------------------------ */
  /* 2. DRAWING HELPERS (canvas is 400 x 500, the 4:5 shape)             */
  /* ------------------------------------------------------------------ */
  var W = 400, H = 500;

  function rng(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function stop(s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] !== undefined ? ' stop-opacity="' + s[2] + '"' : '') + '/>'; }
  function lg(id, stops) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' + stops.map(stop).join('') + '</linearGradient>'; }
  function rg(id, stops, cx, cy, r) { return '<radialGradient id="' + id + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '">' + stops.map(stop).join('') + '</radialGradient>'; }
  function bg(id) { return '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + ')"/>'; }
  function sun(id, cx, cy, r, core, halo, hr) {
    return '<defs>' + rg(id, [[0, halo, .85], [1, halo, 0]], .5, .5, .5) + '</defs><circle cx="' + cx + '" cy="' + cy + '" r="' + hr + '" fill="url(#' + id + ')"/><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + core + '"/>';
  }
  function ridge(base, amp, seed, fill, op, step) {
    op = op === undefined ? 1 : op; step = step || 40;
    var r = rng(seed), pts = [], x;
    for (x = 0; x <= W + step; x += step) pts.push([x, base + (r() - .5) * 2 * amp]);
    var d = 'M0,' + H + ' L' + pts[0][0] + ',' + pts[0][1].toFixed(1);
    for (var i = 1; i < pts.length; i++) {
      var px = pts[i - 1][0], py = pts[i - 1][1], qx = pts[i][0], qy = pts[i][1];
      d += ' Q' + px + ',' + py.toFixed(1) + ' ' + ((px + qx) / 2).toFixed(1) + ',' + ((py + qy) / 2).toFixed(1);
    }
    d += ' L' + (W + step) + ',' + H + ' Z';
    return '<path d="' + d + '" fill="' + fill + '" opacity="' + op + '"/>';
  }
  function wave(base, amp, wl, ph, fill, op) {
    op = op === undefined ? 1 : op;
    var d = 'M0,' + H + ' L0,' + (base + amp * Math.sin(ph)).toFixed(1);
    for (var x = 8; x <= W; x += 8) d += ' L' + x + ',' + (base + amp * Math.sin(x / wl * 6.2832 + ph)).toFixed(1);
    return '<path d="' + d + ' L' + W + ',' + H + ' Z" fill="' + fill + '" opacity="' + op + '"/>';
  }
  function stars(n, seed, ymax, rmin, rmax, fill, opmin) {
    var r = rng(seed), s = '';
    for (var i = 0; i < n; i++) s += '<circle cx="' + (r() * W).toFixed(1) + '" cy="' + (r() * ymax).toFixed(1) + '" r="' + (rmin + r() * (rmax - rmin)).toFixed(2) + '" fill="' + fill + '" opacity="' + (opmin + r() * (1 - opmin)).toFixed(2) + '"/>';
    return s;
  }
  function cloud(cx, cy, s, fill, op) {
    op = op === undefined ? 1 : op;
    return '<g fill="' + fill + '" opacity="' + op + '"><ellipse cx="' + cx + '" cy="' + cy + '" rx="' + 60 * s + '" ry="' + 20 * s + '"/><ellipse cx="' + (cx - 35 * s) + '" cy="' + (cy + 6 * s) + '" rx="' + 40 * s + '" ry="' + 16 * s + '"/><ellipse cx="' + (cx + 38 * s) + '" cy="' + (cy + 5 * s) + '" rx="' + 44 * s + '" ry="' + 17 * s + '"/><ellipse cx="' + (cx + 5 * s) + '" cy="' + (cy - 12 * s) + '" rx="' + 34 * s + '" ry="' + 16 * s + '"/></g>';
  }
  function rays(cx, cy, n, a0, a1, w, fill, hi, lo) {
    var s = '';
    for (var i = 0; i < n; i++) {
      var a = (a0 + (a1 - a0) * (i / (n - 1))) * Math.PI / 180;
      var x1 = cx + 900 * Math.cos(a - w), y1 = cy + 900 * Math.sin(a - w);
      var x2 = cx + 900 * Math.cos(a + w), y2 = cy + 900 * Math.sin(a + w);
      s += '<polygon points="' + cx + ',' + cy + ' ' + x1.toFixed(0) + ',' + y1.toFixed(0) + ' ' + x2.toFixed(0) + ',' + y2.toFixed(0) + '" fill="' + fill + '" opacity="' + (i % 2 ? lo : hi) + '"/>';
    }
    return s;
  }
  function tree(x, y, s, trunk, canopy) {
    return '<rect x="' + (x - 5 * s) + '" y="' + (y - 55 * s) + '" width="' + 10 * s + '" height="' + 55 * s + '" fill="' + trunk + '"/><g fill="' + canopy + '"><circle cx="' + x + '" cy="' + (y - 70 * s) + '" r="' + 32 * s + '"/><circle cx="' + (x - 24 * s) + '" cy="' + (y - 56 * s) + '" r="' + 24 * s + '"/><circle cx="' + (x + 25 * s) + '" cy="' + (y - 58 * s) + '" r="' + 25 * s + '"/><circle cx="' + (x + 4 * s) + '" cy="' + (y - 92 * s) + '" r="' + 22 * s + '"/></g>';
  }
  function ark(x, y, s, fill) {
    return '<g fill="' + fill + '"><path d="M' + (x - 80 * s) + ',' + (y - 26 * s) + ' L' + (x + 80 * s) + ',' + (y - 26 * s) + ' L' + (x + 62 * s) + ',' + y + ' L' + (x - 62 * s) + ',' + y + ' Z"/><rect x="' + (x - 45 * s) + '" y="' + (y - 52 * s) + '" width="' + 90 * s + '" height="' + 26 * s + '"/><polygon points="' + (x - 52 * s) + ',' + (y - 52 * s) + ' ' + (x + 52 * s) + ',' + (y - 52 * s) + ' ' + (x + 36 * s) + ',' + (y - 68 * s) + ' ' + (x - 36 * s) + ',' + (y - 68 * s) + '"/></g>';
  }
  function flame(x, y, s, c1, c2) {
    function p(dx, dy) { return (x + dx * s).toFixed(1) + ',' + (y + dy * s).toFixed(1); }
    return '<path d="M' + p(0, 0) + ' C' + p(-30, -10) + ' ' + p(-26, -50) + ' ' + p(-4, -92) + ' C' + p(2, -62) + ' ' + p(34, -52) + ' ' + p(26, -20) + ' C' + p(22, -6) + ' ' + p(10, 0) + ' ' + p(0, 0) + ' Z" fill="' + c1 + '"/>' +
      '<path d="M' + p(0, 0) + ' C' + p(-14, -6) + ' ' + p(-12, -30) + ' ' + p(-2, -50) + ' C' + p(2, -34) + ' ' + p(16, -28) + ' ' + p(12, -10) + ' C' + p(9, -3) + ' ' + p(4, 0) + ' ' + p(0, 0) + ' Z" fill="' + c2 + '"/>';
  }
  function palm(x, y, s, f) {
    var E = [[-48, 12], [-36, -4], [-18, -14], [18, -14], [36, -4], [48, 12]];
    var C = [[-30, -22], [-22, -34], [-8, -38], [8, -38], [22, -34], [30, -22]];
    var tx = x + 6 * s, ty = y - 90 * s;
    var p = '<path d="M' + x + ',' + y + ' Q' + (x + 10 * s) + ',' + (y - 45 * s) + ' ' + tx + ',' + ty + '" stroke="' + f + '" stroke-width="' + 5 * s + '" fill="none"/>';
    for (var i = 0; i < 6; i++) p += '<path d="M' + tx + ',' + ty + ' Q' + (tx + C[i][0] * s) + ',' + (ty + C[i][1] * s) + ' ' + (tx + E[i][0] * s) + ',' + (ty + E[i][1] * s) + '" stroke="' + f + '" stroke-width="' + 4 * s + '" fill="none" stroke-linecap="round"/>';
    return p;
  }
  function sheep(x, y, s) {
    return '<g><ellipse cx="' + x + '" cy="' + y + '" rx="' + 10 * s + '" ry="' + 6.5 * s + '" fill="#f6f3ea"/><circle cx="' + (x + 9 * s) + '" cy="' + (y - 1.5 * s) + '" r="' + 3.2 * s + '" fill="#2a2622"/><rect x="' + (x - 5 * s) + '" y="' + (y + 4 * s) + '" width="' + 1.8 * s + '" height="' + 5 * s + '" fill="#2a2622"/><rect x="' + (x + 3 * s) + '" y="' + (y + 4 * s) + '" width="' + 1.8 * s + '" height="' + 5 * s + '" fill="#2a2622"/></g>';
  }
  function cross(x, y, s, f) {
    return '<rect x="' + (x - 3 * s) + '" y="' + (y - 62 * s) + '" width="' + 6 * s + '" height="' + 62 * s + '" fill="' + f + '"/><rect x="' + (x - 17 * s) + '" y="' + (y - 48 * s) + '" width="' + 34 * s + '" height="' + 6 * s + '" fill="' + f + '"/>';
  }
  function crenels(x, y, w, f) {
    var s = '';
    for (var cx = x; cx < x + w - 8; cx += 16) s += '<rect x="' + cx + '" y="' + (y - 10) + '" width="9" height="12" fill="' + f + '"/>';
    return s;
  }
  function willow(x, y, s, seed) {
    var r = rng(seed), d = '';
    for (var i = 0; i < 22; i++) {
      var t = i / 21 * Math.PI, px = x - 62 * s + 124 * s * (t / Math.PI), py = y - 92 * s - 20 * s * Math.sin(t);
      d += '<path d="M' + px.toFixed(1) + ',' + py.toFixed(1) + ' Q' + (px + (r() - .5) * 12).toFixed(1) + ',' + (py + 42 * s).toFixed(1) + ' ' + (px + (r() - .5) * 10).toFixed(1) + ',' + (py + (70 + r() * 44) * s).toFixed(1) + '" stroke="#05070d" stroke-width="1.8" fill="none"/>';
    }
    return '<path d="M' + x + ',' + y + ' Q' + (x - 8 * s) + ',' + (y - 50 * s) + ' ' + (x + 4 * s) + ',' + (y - 92 * s) + '" stroke="#05070d" stroke-width="' + 9 * s + '" fill="none" stroke-linecap="round"/>' + d;
  }
  function olive(x, y, s) {
    return '<path d="M' + x + ',' + y + ' Q' + (x - 16 * s) + ',' + (y - 32 * s) + ' ' + (x + 8 * s) + ',' + (y - 56 * s) + '" stroke="#05070e" stroke-width="' + 11 * s + '" fill="none" stroke-linecap="round"/>' +
      '<path d="M' + (x + 4 * s) + ',' + y + ' Q' + (x + 18 * s) + ',' + (y - 28 * s) + ' ' + (x - 2 * s) + ',' + (y - 50 * s) + '" stroke="#05070e" stroke-width="' + 8 * s + '" fill="none" stroke-linecap="round"/>' +
      '<g fill="#0b1624"><ellipse cx="' + x + '" cy="' + (y - 66 * s) + '" rx="' + 44 * s + '" ry="' + 22 * s + '"/><ellipse cx="' + (x - 30 * s) + '" cy="' + (y - 54 * s) + '" rx="' + 26 * s + '" ry="' + 14 * s + '"/><ellipse cx="' + (x + 32 * s) + '" cy="' + (y - 56 * s) + '" rx="' + 28 * s + '" ry="' + 15 * s + '"/></g>' +
      '<g fill="#4a6a7a" opacity=".3"><ellipse cx="' + (x + 8 * s) + '" cy="' + (y - 76 * s) + '" rx="' + 26 * s + '" ry="' + 6 * s + '"/><ellipse cx="' + (x - 28 * s) + '" cy="' + (y - 60 * s) + '" rx="' + 14 * s + '" ry="' + 4 * s + '"/></g>';
  }

  /* ------------------------------------------------------------------ */
  /* 3. THE 31 SCENES                                                    */
  /* ------------------------------------------------------------------ */
  var SCENES = {
    light: function () {
      return '<defs>' + rg('b', [[0, '#fffbe0'], [.12, '#ffd86a'], [.38, '#b4507a'], [.75, '#2a1850'], [1, '#07081a']], .5, .38, .75) + '</defs>' +
        '<rect width="' + W + '" height="' + H + '" fill="url(#b)"/>' + rays(200, 190, 16, -180, 0, .035, '#fff3c0', .16, .1) +
        '<circle cx="200" cy="190" r="26" fill="#fffdf0"/>' + wave(425, 5, 60, 0, '#070a18') + wave(450, 4, 45, 2, '#04060f');
    },
    garden: function () {
      return '<defs>' + lg('s', [[0, '#8fd0cf'], [.55, '#f5e2b0'], [1, '#f8c987']]) + '</defs>' + bg('s') +
        sun('sn', 270, 300, 34, '#fff3c8', '#fff0b0', 120) + ridge(335, 16, 3, '#86b88f') + ridge(368, 18, 4, '#58946c') +
        '<path d="M236,372 C212,412 296,432 236,500 L338,500 C384,436 300,410 306,372Z" fill="#c4e8ea" opacity=".6"/>' +
        ridge(418, 12, 5, '#2f6a4f') + tree(96, 430, 1.1, '#2a3f2c', '#1f5a3e');
    },
    hiding: function () {
      return '<defs>' + lg('s', [[0, '#1b1232'], [.5, '#7b3552'], [.82, '#e2864c'], [1, '#f4b768']]) + '</defs>' + bg('s') +
        sun('sn', 312, 318, 32, '#ffd88e', '#ffb35c', 110) + ridge(345, 16, 11, '#3b203f') + ridge(388, 14, 12, '#23142c') + ridge(430, 10, 13, '#130b1b') +
        tree(170, 436, 1.6, '#0d0612', '#150b1d') +
        '<g fill="#e2573a"><circle cx="148" cy="322" r="4.5"/><circle cx="192" cy="338" r="4.5"/><circle cx="172" cy="296" r="4.5"/><circle cx="208" cy="312" r="4.5"/><circle cx="136" cy="346" r="4.5"/></g>' +
        '<path d="M170,438 C150,420 192,406 168,390 C146,376 190,362 170,346" fill="none" stroke="#9aa84a" stroke-width="4" stroke-linecap="round"/>';
    },
    field: function () {
      var r = rng(7), w = '';
      for (var i = 0; i < 190; i++) {
        var x = r() * W, y = 392 + r() * 110, h = 26 + r() * 42, t = (r() - .5) * 12;
        w += '<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (x + t).toFixed(1) + '" y2="' + (y - h).toFixed(1) + '" stroke="#0f0405" stroke-width="1.6"/><ellipse cx="' + (x + t).toFixed(1) + '" cy="' + (y - h - 3).toFixed(1) + '" rx="2.2" ry="5.5" fill="#0f0405"/>';
      }
      return '<defs>' + lg('s', [[0, '#12060a'], [.45, '#661a1d'], [.8, '#d1522a'], [1, '#f19a46']]) + '</defs>' + bg('s') +
        sun('sn', 200, 338, 66, '#f9b250', '#ff7a3c', 200) + ridge(372, 7, 21, '#2a0e0d') +
        '<rect y="395" width="' + W + '" height="105" fill="#1a0809"/>' + w;
    },
    forest: function () {
      var r = rng(5), far = '';
      for (var i = 0; i < 11; i++) far += '<rect x="' + (r() * W).toFixed(0) + '" y="0" width="' + (7 + r() * 9).toFixed(0) + '" height="' + H + '" fill="#6f9068" opacity=".45"/>';
      return '<defs>' + lg('s', [[0, '#f7edc4'], [1, '#a5bf88']]) + rg('g', [[0, '#fffbe2', .95], [1, '#fffbe2', 0]], .5, .5, .5) + lg('c', [[0, '#10241a', .92], [1, '#10241a', 0]]) + '</defs>' + bg('s') +
        '<circle cx="200" cy="285" r="170" fill="url(#g)"/>' + far +
        '<path d="M40,500 L360,500 L214,290 L186,290Z" fill="#ecdca0" opacity=".9"/><rect width="' + W + '" height="260" fill="url(#c)"/>' +
        '<g fill="#12281c"><rect x="10" width="52" height="' + H + '"/><rect x="92" width="26" height="' + H + '" fill="#1d3a29"/><rect x="326" width="56" height="' + H + '"/><rect x="284" width="22" height="' + H + '" fill="#1d3a29"/></g>';
    },
    storm: function () {
      return '<defs>' + lg('s', [[0, '#0e141c'], [.6, '#2b3947'], [1, '#58707f']]) + lg('sh', [[0, '#ffe9a6', .55], [1, '#ffe9a6', 0]]) + '</defs>' + bg('s') +
        '<polygon points="262,64 306,64 352,440 150,440" fill="url(#sh)"/>' +
        cloud(70, 70, 1.5, '#090d13') + cloud(205, 34, 1.8, '#0f1620') + cloud(372, 86, 1.4, '#090d13') + cloud(130, 128, 1.3, '#16202b', .9) + cloud(330, 150, 1.2, '#1b2733', .85) +
        wave(440, 5, 70, 0, '#0b1016') + ark(200, 450, 1, '#04070a') + wave(470, 4, 55, 2, '#06090d');
    },
    flood: function () {
      var r = rng(9), rain = '';
      for (var i = 0; i < 110; i++) {
        var x = r() * (W + 80), y = r() * H;
        rain += '<line x1="' + x.toFixed(0) + '" y1="' + y.toFixed(0) + '" x2="' + (x - 14).toFixed(0) + '" y2="' + (y + 36).toFixed(0) + '" stroke="#bcd6e8" stroke-opacity="' + (.18 + r() * .25).toFixed(2) + '"/>';
      }
      return '<defs>' + lg('s', [[0, '#070d14'], [1, '#26384a']]) + '</defs>' + bg('s') +
        cloud(60, 40, 1.6, '#05090e') + cloud(220, 20, 1.9, '#0a1119') + cloud(370, 50, 1.5, '#05090e') + rain +
        wave(385, 10, 70, 0, '#1d4260') + '<g transform="rotate(-5 200 380)">' + ark(200, 398, .8, '#05080c') + '</g>' +
        wave(418, 12, 90, 1.5, '#15324a') + wave(448, 10, 60, 3, '#0c2033') + wave(478, 7, 50, 4.5, '#06121e');
    },
    receding: function () {
      return '<defs>' + lg('s', [[0, '#f2c39b'], [.5, '#f9e5c6'], [.85, '#cfe4ea']]) + lg('w', [[0, '#a9d2db'], [1, '#27586d']]) + '</defs>' + bg('s') +
        sun('sn', 200, 300, 44, '#fff2cf', '#fff0c0', 130) +
        '<path d="M-20,365 L100,262 L158,326 L250,236 L330,334 L420,292 L420,372 L-20,372Z" fill="#5a8591"/>' +
        '<path d="M-20,372 L70,322 L140,360 L260,318 L340,362 L420,334 L420,380 L-20,380Z" fill="#3b6672"/>' +
        '<rect y="372" width="' + W + '" height="128" fill="url(#w)"/>' +
        '<g fill="#fff2cf"><ellipse cx="200" cy="384" rx="46" ry="3.5" opacity=".7"/><ellipse cx="200" cy="396" rx="34" ry="3" opacity=".5"/><ellipse cx="200" cy="410" rx="22" ry="2.5" opacity=".4"/></g>';
    },
    rainbow: function () {
      var cols = ['#e5483f', '#f08a32', '#f3d34a', '#5cb85c', '#3aa0d8', '#3f55c4', '#8a4fb8'];
      var arcs = cols.map(function (c, i) { var R = 250 - i * 13; return '<path d="M' + (200 - R) + ',430 A' + R + ',' + R + ' 0 0 1 ' + (200 + R) + ',430" fill="none" stroke="' + c + '" stroke-width="13" opacity=".82"/>'; }).join('');
      return '<defs>' + lg('s', [[0, '#25324d'], [.55, '#7f9fc0'], [1, '#d9e8ee']]) + '</defs>' + bg('s') +
        cloud(40, 50, 1.7, '#121a29', .95) + cloud(150, 20, 1.5, '#1a2538', .9) + cloud(30, 130, 1.2, '#1a2538', .8) +
        arcs + ridge(432, 14, 41, '#3f7a52') + ridge(468, 10, 42, '#25573a');
    },
    nations: function () {
      var r = rng(11), g = '';
      [70, 130, 195].forEach(function (radius) { g += '<circle cx="200" cy="235" r="' + radius + '" fill="none" stroke="#ffd27a" stroke-opacity=".08"/>'; });
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6 + r() * .3, d = 95 + r() * 85;
        var x = 200 + d * Math.cos(a), y = 235 + d * Math.sin(a) * 1.05;
        g += '<line x1="200" y1="235" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#ffd27a" stroke-opacity=".22"/>';
        for (var k = 0; k < 5; k++) {
          var b = r() * 6.283, e = 14 + r() * 38, px = x + e * Math.cos(b), py = y + e * Math.sin(b);
          g += '<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="#ffd27a" stroke-opacity=".18"/><circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (1.2 + r() * 1.8).toFixed(1) + '" fill="#ffd27a" opacity="' + (.5 + r() * .5).toFixed(2) + '"/>';
        }
        g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="16" fill="url(#h)"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.6" fill="#fff1c2"/>';
      }
      return '<defs>' + lg('s', [[0, '#040814'], [1, '#13223f']]) + rg('h', [[0, '#ffd27a', .6], [1, '#ffd27a', 0]], .5, .5, .5) + '</defs>' + bg('s') + stars(70, 2, 480, .4, 1, '#fff', .2) + g +
        '<circle cx="200" cy="235" r="44" fill="url(#h)"/><circle cx="200" cy="235" r="6" fill="#fff6d8"/>';
    },
    tower: function () {
      var tiers = [[110, 180, 390, 50, '#4b2e26'], [130, 140, 342, 48, '#563428'], [150, 100, 296, 46, '#613b2d'], [168, 64, 252, 44, '#6c4333'], [182, 36, 212, 40, '#78503c']];
      var t = tiers.map(function (a) { return '<rect x="' + a[0] + '" y="' + a[2] + '" width="' + a[1] + '" height="' + a[3] + '" fill="' + a[4] + '"/><rect x="' + a[0] + '" y="' + a[2] + '" width="' + a[1] + '" height="3" fill="#d9a27a" opacity=".7"/>'; }).join('');
      var r = rng(51), city = '';
      for (var x = 0; x < W; x += 14) { if (x > 90 && x < 300) continue; city += '<rect x="' + x + '" y="' + (425 - r() * 14).toFixed(0) + '" width="' + (8 + r() * 8).toFixed(0) + '" height="30" fill="#3a231c"/>'; }
      return '<defs>' + lg('s', [[0, '#2d3a55'], [.5, '#c9906a'], [1, '#f1c48d']]) + '</defs>' + bg('s') + t +
        '<path d="M190,440 L210,440 L206,212 L194,212Z" fill="#2c1a15" opacity=".35"/>' +
        cloud(200, 205, 1.3, '#f7dcc0', .92) + cloud(100, 250, .9, '#f3cfb0', .7) + cloud(310, 150, 1, '#f3cfb0', .6) + cloud(80, 90, 1.1, '#e0b79a', .5) +
        city + ridge(447, 5, 52, '#2a1912');
    },
    promise: function () {
      var r = rng(6), big = '';
      for (var i = 0; i < 16; i++) {
        var x = (r() * W).toFixed(1), y = (r() * 270).toFixed(1), s = 1.6 + r() * 1.1;
        big += '<circle cx="' + x + '" cy="' + y + '" r="' + (s * 4).toFixed(1) + '" fill="#fff7d6" opacity=".14"/><circle cx="' + x + '" cy="' + y + '" r="' + s.toFixed(1) + '" fill="#fff7d6"/>';
      }
      return '<defs>' + lg('s', [[0, '#03030c'], [.6, '#150f33'], [1, '#3a2450']]) + '</defs>' + bg('s') +
        '<ellipse cx="200" cy="170" rx="270" ry="52" transform="rotate(-28 200 170)" fill="#c9b8ff" opacity=".1"/>' +
        '<ellipse cx="210" cy="180" rx="230" ry="22" transform="rotate(-28 210 180)" fill="#e6dcff" opacity=".08"/>' +
        stars(150, 3, 330, .4, 1.4, '#fff', .35) + big +
        ridge(405, 14, 61, '#291a40') + ridge(440, 12, 62, '#180e2b') + ridge(480, 8, 63, '#0b0617') +
        '<polygon points="92,442 122,410 152,442" fill="#3a2b55"/>' + sun('f', 184, 436, 5, '#ffe2a0', '#ff9a3c', 28);
    },
    desert: function () {
      return '<defs>' + lg('s', [[0, '#e7b178'], [.45, '#f5d9a8'], [1, '#fbe8c4']]) + '</defs>' + bg('s') +
        sun('sn', 255, 175, 38, '#fff7de', '#fff0c0', 150) +
        ridge(325, 20, 71, '#e0b074') + ridge(372, 24, 72, '#c58d50') + ridge(424, 20, 73, '#9d6b3a') + ridge(470, 14, 74, '#6c4526');
    },
    mountain: function () {
      return '<defs>' + lg('s', [[0, '#86acd6'], [.55, '#f0d6b0'], [1, '#f8e7c6']]) + '</defs>' + bg('s') +
        sun('sn', 210, 170, 28, '#fffbea', '#fff0c4', 150) +
        '<path d="M-20,390 L60,310 L110,345 L170,290 L230,355 L300,300 L420,390 L420,500 L-20,500Z" fill="#8da3c6" opacity=".85"/>' +
        '<path d="M-20,440 L100,300 L148,332 L205,128 L255,240 L292,214 L420,440 L420,500 L-20,500Z" fill="#52668c"/>' +
        '<path d="M205,128 L255,240 L224,232 L214,300 L192,252 L181,196Z" fill="#6a82ab"/>' +
        '<path d="M205,128 L233,182 L216,172 L205,194 L194,170 L178,182Z" fill="#f6f8fc"/>' +
        cloud(80, 350, 1.2, '#fcefdc', .85) + cloud(330, 372, 1.3, '#fcefdc', .8) + cloud(210, 330, 1, '#fcefdc', .55) +
        ridge(458, 14, 81, '#243448');
    },
    fire: function () {
      var r = rng(91), em = '';
      for (var i = 0; i < 46; i++) em += '<circle cx="' + (60 + r() * 280).toFixed(0) + '" cy="' + (120 + r() * 300).toFixed(0) + '" r="' + (.8 + r() * 1.8).toFixed(1) + '" fill="#ffb347" opacity="' + (.3 + r() * .7).toFixed(2) + '"/>';
      return '<defs>' + lg('s', [[0, '#06030a'], [.6, '#2b0e0e'], [1, '#6c1d0a']]) + rg('gl', [[0, '#ff8a2a', .65], [1, '#ff8a2a', 0]], .5, .5, .5) + '</defs>' + bg('s') +
        '<circle cx="200" cy="390" r="250" fill="url(#gl)"/>' + em +
        flame(96, 462, 1.0, '#e8481a', '#ffb23c') + flame(312, 464, 1.1, '#e8481a', '#ffb23c') + flame(142, 458, 1.5, '#f2601a', '#ffc44a') +
        flame(262, 458, 1.7, '#f2601a', '#ffc44a') + flame(200, 452, 2.3, '#ff7a1a', '#ffe27a') + ridge(474, 8, 92, '#0b0506');
    },
    sea: function () {
      return '<defs>' + lg('s', [[0, '#17314f'], [.5, '#5a8db3'], [.82, '#f3c88e'], [1, '#f8dba6']]) + lg('w', [[0, '#3c7096'], [1, '#12304a']]) + '</defs>' + bg('s') +
        sun('sn', 210, 312, 34, '#fff4d2', '#ffd79a', 130) +
        '<rect y="316" width="' + W + '" height="' + (H - 316) + '" fill="url(#w)"/>' +
        '<g fill="#ffe3b0"><ellipse cx="210" cy="326" rx="52" ry="3" opacity=".7"/><ellipse cx="210" cy="340" rx="40" ry="2.6" opacity=".5"/><ellipse cx="210" cy="356" rx="30" ry="2.4" opacity=".4"/></g>' +
        wave(352, 5, 40, 0, '#2f628a', .85) + wave(378, 6, 60, 1, '#25496c') +
        '<path d="M82,372 L134,372 L124,386 L92,386Z" fill="#0b1622"/><path d="M107,336 L107,370" stroke="#0b1622" stroke-width="2"/><path d="M107,338 L107,368 L138,368Z" fill="#eadfc2" opacity=".92"/>' +
        wave(410, 8, 80, 2, '#193a58') + wave(452, 10, 70, 3, '#102740') + wave(486, 8, 55, 4, '#0a1a2c');
    },
    river: function () {
      var reeds = '';
      for (var i = 0; i < 7; i++) reeds += '<line x1="' + (130 + i * 5) + '" y1="496" x2="' + (126 + i * 5) + '" y2="' + (462 - (i % 3) * 8) + '"/>';
      return '<defs>' + lg('s', [[0, '#b6dbe6'], [1, '#f9eccb']]) + lg('w', [[0, '#9fd5e2'], [1, '#3f8fb0']]) + '</defs>' + bg('s') +
        sun('sn', 300, 170, 26, '#fffbe8', '#fff0c0', 100) + ridge(296, 18, 111, '#a1ca9d') + ridge(336, 16, 112, '#74ad77') +
        '<path d="M192,332 C204,352 164,372 192,396 C232,428 122,440 158,500 L330,500 C306,452 306,432 262,412 C222,392 252,362 216,332Z" fill="url(#w)"/>' +
        '<path d="M200,352 C190,370 214,382 206,398" stroke="#e6f6fa" stroke-width="2" fill="none" opacity=".7"/>' +
        '<path d="M190,440 C220,452 230,470 214,490" stroke="#e6f6fa" stroke-width="2" fill="none" opacity=".6"/>' +
        tree(52, 430, 1, '#3a4a2a', '#2f6b45') + tree(350, 440, 1.15, '#3a4a2a', '#2a6040') +
        '<g stroke="#3d6a45" stroke-width="2">' + reeds + '</g>';
    },
    pasture: function () {
      return '<defs>' + lg('s', [[0, '#7ebbe6'], [.6, '#d3eaf2'], [1, '#f8f4d8']]) + '</defs>' + bg('s') +
        cloud(90, 84, 1.1, '#ffffff', .92) + cloud(300, 58, 1.3, '#ffffff', .88) + cloud(220, 130, .8, '#ffffff', .7) +
        ridge(300, 20, 121, '#abd48c') + ridge(350, 22, 122, '#80bb6c') + ridge(410, 18, 123, '#58a051') + ridge(466, 14, 124, '#357d40') +
        sheep(120, 392, 1.1) + sheep(172, 408, .9) + sheep(296, 372, .75) + sheep(262, 430, 1.25) + sheep(88, 448, 1.5) + sheep(340, 452, 1.4) +
        '<path d="M360,420 L360,380 Q360,366 374,366" stroke="#4a3320" stroke-width="3" fill="none" stroke-linecap="round"/>';
    },
    bethlehem: function () {
      var r = rng(132), h = '';
      for (var i = 0; i < 10; i++) {
        var x = 10 + i * 38, w = 24 + r() * 10, y = 402 + r() * 16, hh = 500 - y;
        h += '<rect x="' + x + '" y="' + y.toFixed(0) + '" width="' + w.toFixed(0) + '" height="' + hh.toFixed(0) + '" fill="#0a1028"/>';
        if (r() > .25) h += '<rect x="' + (x + 6) + '" y="' + (y + 10).toFixed(0) + '" width="5" height="7" fill="#ffcf6a"/>';
        if (r() > .5) h += '<rect x="' + (x + w - 11).toFixed(0) + '" y="' + (y + 22).toFixed(0) + '" width="5" height="7" fill="#ffcf6a" opacity=".85"/>';
      }
      return '<defs>' + lg('s', [[0, '#040818'], [.7, '#162a5c'], [1, '#3a4b88']]) + '</defs>' + bg('s') + stars(110, 131, 330, .4, 1.2, '#fff', .3) +
        sun('st', 200, 128, 6, '#fff8d6', '#ffe08a', 90) +
        '<path d="M200,38 L206,122 L292,128 L206,134 L200,218 L194,134 L108,128 L194,122Z" fill="#fff4c0" opacity=".92"/>' +
        ridge(412, 10, 132, '#0d1534') + h + ridge(488, 6, 133, '#050816');
    },
    calvary: function () {
      return '<defs>' + lg('s', [[0, '#07070d'], [.45, '#2b1a2a'], [.8, '#8a3b2a'], [1, '#c9703a']]) + '</defs>' + bg('s') +
        sun('sn', 200, 300, 44, '#150a0e', '#d0602a', 190) +
        cloud(70, 120, 1.5, '#0b0810', .95) + cloud(330, 90, 1.6, '#0b0810', .95) + cloud(210, 60, 1.8, '#0e0a14', .9) +
        '<path d="M-20,500 L-20,402 Q120,372 200,362 Q290,372 420,402 L420,500Z" fill="#0a0507"/>' +
        cross(200, 368, 1.5, '#0a0507') + cross(138, 382, 1.1, '#0a0507') + cross(264, 382, 1.1, '#0a0507');
    },
    resurrection: function () {
      return '<defs>' + lg('s', [[0, '#38426f'], [.4, '#d99c8e'], [.75, '#ffd9a2'], [1, '#fff0ca']]) + lg('in', [[0, '#fff7d4'], [1, '#e9aa5c']]) + '</defs>' + bg('s') +
        rays(200, 300, 18, -170, -10, .03, '#fff3c4', .18, .1) + sun('sn', 200, 300, 48, '#fffbe9', '#fff0b4', 230) +
        '<path d="M110,500 L110,376 Q150,336 214,346 Q290,334 330,380 L346,500Z" fill="#6b5a52"/>' +
        '<path d="M170,500 L170,424 Q200,394 230,424 L230,500Z" fill="url(#in)"/>' +
        '<ellipse cx="262" cy="468" rx="30" ry="30" fill="#8d7c70" stroke="#5a4b44" stroke-width="3"/>' +
        ridge(488, 6, 141, '#3d2f26');
    },
    temple: function () {
      var cols = '';
      for (var i = 0; i < 7; i++) {
        var x = 62 + i * 45;
        cols += '<rect x="' + x + '" y="266" width="20" height="144" fill="#efe0b8"/><rect x="' + (x - 3) + '" y="262" width="26" height="8" fill="#d9c18e"/><rect x="' + (x - 3) + '" y="408" width="26" height="8" fill="#c9b17c"/><rect x="' + (x + 14) + '" y="270" width="6" height="138" fill="#c8b07a" opacity=".55"/>';
      }
      return '<defs>' + lg('s', [[0, '#2b2547'], [.5, '#c98b5a'], [1, '#f6d79a']]) + '</defs>' + bg('s') +
        rays(200, 250, 15, -165, -15, .03, '#ffe9a8', .2, .1) + sun('sn', 200, 236, 22, '#fff6d4', '#ffd98a', 180) +
        '<polygon points="52,262 200,188 348,262" fill="#e8d5a8"/><polygon points="76,258 200,196 324,258" fill="#cdb682" opacity=".55"/><rect x="52" y="262" width="296" height="16" fill="#d9c18e"/>' +
        cols + '<rect x="40" y="416" width="320" height="12" fill="#cdb682"/><rect x="26" y="428" width="348" height="12" fill="#bba56f"/><rect x="12" y="440" width="376" height="14" fill="#a58f5a"/><rect y="454" width="' + W + '" height="46" fill="#47372a"/>';
    },
    throne: function () {
      return '<defs>' + rg('b', [[0, '#fffbe8'], [.14, '#ffe08a'], [.42, '#6a3f8e'], [1, '#080a24']], .5, .4, .75) + lg('g', [[0, '#8fe0e8', .55], [1, '#1c4f7c', .9]]) + '</defs>' +
        '<rect width="' + W + '" height="' + H + '" fill="url(#b)"/>' + rays(200, 200, 20, -180, 0, .025, '#fff3c4', .16, .08) + stars(50, 171, 160, .5, 1.3, '#fff', .4) +
        '<g fill="none" stroke-width="5" opacity=".85"><circle cx="200" cy="200" r="100" stroke="#4fd6a0"/><circle cx="200" cy="200" r="112" stroke="#ffd25a"/><circle cx="200" cy="200" r="124" stroke="#8fa8ff"/></g>' +
        '<path d="M174,262 L174,176 Q200,150 226,176 L226,262Z" fill="#2a1650"/><rect x="164" y="236" width="72" height="26" fill="#2a1650"/><rect x="154" y="262" width="92" height="10" fill="#3a2270"/>' +
        '<rect y="372" width="' + W + '" height="128" fill="url(#g)"/>' + wave(380, 4, 70, 0, '#a9eaf0', .35) + wave(412, 5, 90, 1, '#5fb0d0', .3);
    },
    harvest: function () {
      var r = rng(151), w = '';
      for (var i = 0; i < 280; i++) {
        var x = r() * W, y = 352 + r() * 148, h = 24 + r() * 34, t = (r() - .5) * 8, c = r() > .5 ? '#c88a22' : '#e0aa3c';
        w += '<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (x + t).toFixed(1) + '" y2="' + (y - h).toFixed(1) + '" stroke="' + c + '" stroke-width="1.6"/><ellipse cx="' + (x + t).toFixed(1) + '" cy="' + (y - h - 3).toFixed(1) + '" rx="2.2" ry="6" fill="' + c + '"/>';
      }
      return '<defs>' + lg('s', [[0, '#f3bd6c'], [.6, '#fbe0a2'], [1, '#fdf0c8']]) + '</defs>' + bg('s') + sun('sn', 300, 196, 38, '#fffbe6', '#fff0b0', 150) +
        ridge(300, 14, 152, '#e6b85c') + ridge(340, 16, 153, '#d29e3c') + '<rect y="372" width="' + W + '" height="128" fill="#b97d22"/>' + w + ridge(496, 4, 154, '#7a4a14');
    },
    lament: function () {
      return '<defs>' + lg('s', [[0, '#0f1220'], [.6, '#2c3245'], [1, '#4b5368']]) + lg('w', [[0, '#2a3348'], [1, '#0e1220']]) + '</defs>' + bg('s') +
        sun('mn', 286, 128, 24, '#e8edf7', '#b9c4e6', 110) + cloud(90, 90, 1.4, '#10131f', .8) + cloud(330, 60, 1.3, '#10131f', .75) +
        '<rect y="388" width="' + W + '" height="112" fill="url(#w)"/><ellipse cx="286" cy="410" rx="22" ry="3.5" fill="#cbd5ee" opacity=".45"/><ellipse cx="286" cy="426" rx="14" ry="2.6" fill="#cbd5ee" opacity=".3"/>' +
        ridge(458, 6, 161, '#0a0d17') + willow(88, 464, 1.25, 162) + willow(330, 468, 1.1, 163);
    },
    walls: function () {
      var f = '#170a09';
      return '<defs>' + lg('s', [[0, '#2a1214'], [.5, '#a4462a'], [.85, '#f0a050'], [1, '#f6c070']]) + '</defs>' + bg('s') +
        cloud(70, 100, 1.5, '#2e1513', .7) + cloud(320, 70, 1.6, '#2e1513', .7) + cloud(200, 150, 1.2, '#3a1a16', .55) +
        sun('sn', 200, 340, 36, '#ffe2a8', '#ff9a40', 160) +
        '<rect x="0" y="384" width="' + W + '" height="116" fill="' + f + '"/>' + crenels(0, 384, 400, f) +
        '<rect x="30" y="296" width="76" height="130" fill="' + f + '"/>' + crenels(30, 296, 76, f) +
        '<rect x="296" y="318" width="64" height="110" fill="' + f + '"/>' + crenels(296, 318, 64, f) +
        '<path d="M68,262 L96,270 L68,278Z" fill="#b8302a"/><path d="M328,288 L352,295 L328,302Z" fill="#b8302a"/>' +
        '<path d="M68,296 L68,258 M328,318 L328,284" stroke="' + f + '" stroke-width="2"/>';
    },
    oasis: function () {
      return '<defs>' + lg('s', [[0, '#3a2a5e'], [.5, '#e08a58'], [.85, '#f8c27a'], [1, '#fbd896']]) + '</defs>' + bg('s') +
        sun('sn', 150, 312, 36, '#fff0c4', '#ffc070', 130) + ridge(338, 14, 171, '#c98c50') + ridge(384, 16, 172, '#a56c38') +
        '<ellipse cx="236" cy="428" rx="112" ry="22" fill="#6fb4c4" opacity=".88"/><ellipse cx="250" cy="424" rx="60" ry="6" fill="#bfe6ee" opacity=".6"/>' +
        ridge(466, 10, 173, '#5a3a22') + palm(366, 446, 1.2, '#1f3a22') + palm(392, 452, 1, '#1f3a22') + palm(112, 446, .9, '#1f3a22') +
        '<ellipse cx="52" cy="458" rx="28" ry="9" fill="#7a6a58"/><ellipse cx="52" cy="456" rx="21" ry="6" fill="#16222e"/>';
    },
    lamp: function () {
      var r = rng(181), b = '';
      for (var i = 0; i < 16; i++) b += '<circle cx="' + (r() * W).toFixed(0) + '" cy="' + (r() * 240).toFixed(0) + '" r="' + (6 + r() * 18).toFixed(0) + '" fill="#ffb347" opacity="' + (.05 + r() * .1).toFixed(2) + '"/>';
      return '<defs>' + rg('b', [[0, '#5a3414'], [.4, '#2a1608'], [1, '#0a0604']], .5, .52, .7) + '</defs><rect width="' + W + '" height="' + H + '" fill="url(#b)"/>' + b +
        sun('g', 250, 318, 4, '#fff2b0', '#ffb347', 190) + '<rect y="384" width="' + W + '" height="116" fill="#1a0e06"/>' +
        '<path d="M130,366 Q140,336 196,336 Q246,338 258,356 L292,350 Q300,356 286,364 Q264,378 236,382 Q196,390 156,384 Q130,380 130,366Z" fill="#b0702a"/>' +
        '<path d="M150,352 Q196,344 244,356" stroke="#d9a05a" stroke-width="2" fill="none" opacity=".7"/>' +
        flame(288, 350, .5, '#ffb347', '#fff2b0') +
        '<rect x="40" y="352" width="76" height="32" rx="16" fill="#d9bf8a"/><ellipse cx="46" cy="368" rx="6" ry="16" fill="#bfa36c"/>';
    },
    hope: function () {
      return '<defs>' + lg('s', [[0, '#5aa0d8'], [.45, '#f7c4a0'], [.8, '#ffe3a8'], [1, '#fff0c4']]) + '</defs>' + bg('s') +
        rays(200, 330, 18, -170, -10, .03, '#fff6d0', .2, .1) + sun('sn', 200, 330, 42, '#fffbe8', '#fff0b0', 200) +
        ridge(352, 16, 181, '#80b98b') + ridge(396, 18, 182, '#50986a') + ridge(440, 12, 183, '#2f7a52') + ridge(482, 8, 184, '#1c5a3e') +
        '<g stroke="#2b3a52" stroke-width="2" fill="none" stroke-linecap="round"><path d="M92,120 q8,-8 16,0 q8,-8 16,0"/><path d="M270,90 q6,-6 12,0 q6,-6 12,0"/><path d="M200,170 q5,-5 10,0 q5,-5 10,0"/></g>';
    },
    gethsemane: function () {
      return '<defs>' + lg('s', [[0, '#04060f'], [.6, '#0f1b3a'], [1, '#233560']]) + '</defs>' + bg('s') + stars(90, 191, 300, .4, 1.2, '#fff', .3) +
        sun('mn', 296, 122, 22, '#f3f1e0', '#c9d2f0', 110) + ridge(404, 12, 192, '#0a1020') + ridge(456, 10, 193, '#050813') +
        olive(104, 452, 1.4) + olive(308, 462, 1.25) +
        '<ellipse cx="206" cy="466" rx="36" ry="14" fill="#1a2236"/><path d="M176,462 Q206,450 236,462" stroke="#8aa0c8" stroke-width="2" fill="none" opacity=".4"/>';
    },
    road: function () {
      return '<defs>' + lg('s', [[0, '#78a4d6'], [.55, '#f5dcae'], [1, '#fbe9c6']]) + '</defs>' + bg('s') +
        sun('sn', 200, 288, 28, '#fff6dc', '#fff0c0', 120) + ridge(292, 12, 201, '#b9c89c') + ridge(318, 14, 202, '#8fae7a') +
        '<path d="M0,500 L0,312 L196,300 L120,500Z" fill="#9bb872"/><path d="M400,500 L400,312 L204,300 L280,500Z" fill="#a9c37b"/>' +
        '<path d="M110,500 L290,500 L208,298 L192,298Z" fill="#dcc48c"/><path d="M110,500 L192,298 M290,500 L208,298" stroke="#b79a5e" stroke-width="2"/>' +
        tree(152, 384, .38, '#4a3a22', '#4f7a3e') + tree(248, 384, .38, '#4a3a22', '#4f7a3e') + tree(124, 426, .6, '#4a3a22', '#4f7a3e') +
        tree(278, 426, .6, '#4a3a22', '#4f7a3e') + tree(66, 478, .95, '#4a3a22', '#3f6e38') + tree(336, 480, .95, '#4a3a22', '#3f6e38') +
        '<circle cx="200" cy="346" r="2.6" fill="#2a1d12"/><rect x="198" y="349" width="4" height="12" fill="#2a1d12"/><path d="M206,346 L206,362" stroke="#2a1d12" stroke-width="1.4"/>';
    }
  };
  var SCENE_NAMES = Object.keys(SCENES);

  /* ------------------------------------------------------------------ */
  /* 4. MEANING: keywords that point to each scene                       */
  /*    plain word = matches words that START with it (walk -> walked)   */
  /*    word$      = whole word only (sea$ will not match "search")      */
  /*    a phrase counts double                                           */
  /* ------------------------------------------------------------------ */
  var KEYWORDS = {
    light: ['light', 'creat', 'beginning', 'dawn', 'let there be', 'shine', 'illuminat', 'first day'],
    garden: ['eden', 'garden', 'paradise', 'sabbath', 'fruitful', 'tree of life', 'bless'],
    hiding: ['fall', 'sin$', 'sins$', 'temptation', 'tempted', 'serpent', 'shame', 'hid', 'disobey', 'forbidden', 'guilt', 'idol', 'deceiv', 'curse'],
    field: ['murder', 'jealous', 'envy', 'cain', 'abel', 'kill', 'revenge', 'slain', 'esau', 'bloodshed', 'anger'],
    forest: ['walk', 'path', 'guidance', 'follow', 'righteous', 'obey', 'obedien', 'enoch', 'way of', 'upright', 'godly', 'blameless'],
    storm: ['judgment', 'judgement', 'warning', 'wrath', 'trouble', 'trial', 'tempest', 'wicked', 'doom', 'woe', 'corrupt', 'violence', 'affliction', 'plague', 'punish', 'evil'],
    flood: ['flood', 'rain', 'deluge', 'drown', 'ark$', 'waters rise', 'overflow'],
    receding: ['recede', 'renew', 'restor', 'new beginning', 'peace', 'calm', 'after the', 'remember', 'heal', 'comfort', 'relief', 'rest$', 'refresh'],
    rainbow: ['covenant', 'rainbow', 'oath', 'sign of', 'token', 'faithful love', 'mercy', 'steadfast', 'pledge'],
    nations: ['genealog', 'nations', 'tribes', 'census', 'families', 'lineage', 'generations', 'begat', 'scatter', 'sons of'],
    tower: ['babel', 'tower', 'pride', 'proud', 'city', 'empire', 'kingdom', 'king$', 'kings$', 'babylon', 'rebel', 'build', 'arrogan', 'nebuchadnezzar'],
    promise: ['abraham', 'abram', 'faith', 'promise', 'calling', 'stars', 'isaac', 'sarah', 'trust', 'descendants', 'heir', 'offspring'],
    desert: ['wilderness', 'desert', 'wander', 'manna', 'thirst', 'hunger', 'famine', 'hagar', 'ishmael', 'dry', 'drought', 'sojourn', 'nomad'],
    mountain: ['mountain', 'sinai', 'zion', 'commandment', 'sermon', 'transfigur', 'hill', 'moriah', 'altar', 'horeb', 'summit', 'carmel', 'ten commandments'],
    fire: ['fire', 'burning', 'bush', 'flame', 'pentecost', 'refin', 'brimstone', 'sodom', 'consum', 'furnace', 'tongues of', 'coal', 'blaze'],
    sea: ['sea$', 'seas$', 'red sea', 'crossing', 'parted', 'ship', 'boat', 'jonah', 'galilee', 'fish', 'voyage', 'shipwreck', 'ocean', 'waves', 'sail', 'harbor', 'storm at sea', 'nets'],
    river: ['river', 'jordan', 'baptis', 'stream', 'nile', 'wash', 'cleans', 'spring$', 'fountain', 'euphrates', 'tigris', 'living water'],
    pasture: ['shepherd', 'sheep', 'flock', 'pasture', 'lamb', 'herd', 'cattle', 'goat', 'livestock', 'still waters', 'good shepherd', 'grazing'],
    bethlehem: ['birth of', 'born', 'nativity', 'bethlehem', 'manger', 'magi', 'wise men', 'christmas', 'messiah', 'advent', 'virgin', 'annunciation'],
    calvary: ['cross', 'crucif', 'golgotha', 'calvary', 'atone', 'passion', 'pierced', 'suffering servant', 'redeem', 'ransom', 'death of jesus'],
    resurrection: ['resurrect', 'risen', 'tomb', 'empty tomb', 'easter', 'victory over death', 'alive', 'raised', 'conquer death', 'firstfruits', 'ascension', 'new life'],
    temple: ['temple', 'worship', 'praise', 'tabernacle', 'priest', 'sanctuary', 'solomon', 'offering', 'holy place', 'dedication', 'hallelujah', 'ark of the covenant'],
    throne: ['throne', 'heaven', 'vision', 'glory of god', 'angel', 'seraph', 'cherub', 'majesty', 'reign', 'eternal', 'kingdom of god', 'lord of hosts', 'new jerusalem', 'elders'],
    harvest: ['harvest', 'grain', 'wheat', 'sower', 'seed', 'ruth', 'boaz', 'vine', 'fruit$', 'bread', 'reap', 'sow', 'provision', 'abundance', 'barley', 'gleaning', 'parable of'],
    lament: ['lament', 'mourn', 'exile', 'captivity', 'grief', 'weep', 'sorrow', 'loss', 'funeral', 'ruin', 'suffering', 'tears', 'death of', 'burial', 'despair', 'destruction', 'job$'],
    walls: ['battle', 'jericho', 'conquest', 'soldier', 'army', 'siege', 'fortress', 'walls$', 'wall$', 'enemy', 'enemies', 'warrior', 'defend', 'goliath', 'giant', 'weapon', 'rescue lot', 'victory', 'defeat'],
    oasis: ['well$', 'wells$', 'rebekah', 'rachel', 'marriage', 'betroth', 'hospitality', 'servant', 'samaritan', 'courtship', 'wife', 'bride', 'visitors', 'guest', 'feast', 'wedding'],
    lamp: ['wisdom', 'proverb', 'understanding', 'instruction', 'teach', 'law of', 'word of god', 'lamp', 'truth', 'knowledge', 'counsel', 'scripture', 'meditat', 'preacher', 'vanity', 'discipline', 'fear of the lord', 'statutes', 'precepts'],
    hope: ['joy', 'hope', 'morning', 'salvation', 'thanksgiv', 'gladness', 'grace', 'gospel', 'good news', 'rejoice', 'blessed', 'laugh', 'celebrat', 'delight', 'thankful'],
    gethsemane: ['pray', 'gethsemane', 'night watch', 'agony', 'olive', 'supplicat', 'intercede', 'intercession', 'fasting', 'vigil', 'hannah', 'daniel', 'cry out', 'petition'],
    road: ['road', 'travel', 'journey', 'paul', 'missionar', 'church', 'epistle', 'letter', 'apostle', 'emmaus', 'mission', 'disciple', 'witness', 'preach', 'race$', 'run$', 'corinth', 'antioch']
  };
  var KW = {};
  SCENE_NAMES.forEach(function (n) {
    KW[n] = (KEYWORDS[n] || []).map(function (k) {
      var exact = k.charAt(k.length - 1) === '$', t = exact ? k.slice(0, -1) : k;
      return { re: new RegExp('\\b' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (exact ? '\\b' : ''), 'i'), w: t.indexOf(' ') > -1 ? 2 : 1 };
    });
  });

  /* Fallback mood for every book when a chapter has no theme (rotates by chapter) */
  var BOOK_POOL = {
    'Genesis': ['light', 'garden', 'forest', 'promise', 'oasis', 'pasture', 'road', 'hope'],
    'Exodus': ['desert', 'sea', 'mountain', 'fire', 'temple', 'lamp'],
    'Leviticus': ['temple', 'fire', 'lamp', 'mountain'],
    'Numbers': ['desert', 'nations', 'walls', 'mountain'],
    'Deuteronomy': ['mountain', 'lamp', 'road', 'desert'],
    'Joshua': ['walls', 'river', 'nations', 'mountain'],
    'Judges': ['walls', 'storm', 'field', 'lament'],
    'Ruth': ['harvest', 'oasis', 'hope', 'road'],
    '1 Samuel': ['pasture', 'walls', 'mountain', 'lament', 'hope'],
    '2 Samuel': ['walls', 'throne', 'lament', 'hope'],
    '1 Kings': ['temple', 'tower', 'fire', 'walls', 'lament'],
    '2 Kings': ['walls', 'fire', 'lament', 'tower'],
    '1 Chronicles': ['temple', 'nations', 'throne', 'walls'],
    '2 Chronicles': ['temple', 'walls', 'tower', 'hope'],
    'Ezra': ['temple', 'road', 'nations'],
    'Nehemiah': ['walls', 'temple', 'road'],
    'Esther': ['throne', 'tower', 'hope'],
    'Job': ['storm', 'lament', 'desert', 'light', 'throne'],
    'Psalms': ['hope', 'pasture', 'mountain', 'temple', 'light', 'river', 'lament', 'gethsemane'],
    'Proverbs': ['lamp', 'forest', 'road', 'light'],
    'Ecclesiastes': ['lamp', 'lament', 'desert', 'sea'],
    'Song of Solomon': ['garden', 'harvest', 'pasture', 'hope'],
    'Isaiah': ['mountain', 'throne', 'fire', 'hope', 'lament', 'light'],
    'Jeremiah': ['lament', 'walls', 'storm', 'harvest', 'road'],
    'Lamentations': ['lament'],
    'Ezekiel': ['throne', 'desert', 'river', 'fire', 'nations'],
    'Daniel': ['throne', 'fire', 'tower', 'gethsemane'],
    'Hosea': ['harvest', 'lament', 'hope'],
    'Joel': ['fire', 'harvest', 'hope'],
    'Amos': ['harvest', 'storm', 'desert'],
    'Obadiah': ['walls', 'mountain'],
    'Jonah': ['sea', 'storm', 'hope'],
    'Micah': ['mountain', 'bethlehem', 'forest'],
    'Nahum': ['storm', 'walls'],
    'Habakkuk': ['gethsemane', 'storm', 'hope'],
    'Zephaniah': ['fire', 'storm', 'hope'],
    'Haggai': ['temple', 'harvest'],
    'Zechariah': ['road', 'bethlehem', 'mountain', 'throne'],
    'Malachi': ['temple', 'light', 'fire'],
    'Matthew': ['mountain', 'pasture', 'sea', 'bethlehem', 'calvary', 'resurrection', 'road', 'harvest'],
    'Mark': ['sea', 'road', 'desert', 'calvary', 'resurrection'],
    'Luke': ['bethlehem', 'pasture', 'road', 'harvest', 'calvary', 'resurrection'],
    'John': ['light', 'river', 'oasis', 'harvest', 'gethsemane', 'calvary', 'resurrection'],
    'Acts': ['fire', 'road', 'sea', 'temple', 'walls'],
    'Romans': ['road', 'light', 'hope', 'lamp'],
    '1 Corinthians': ['temple', 'hope', 'road', 'lamp'],
    '2 Corinthians': ['road', 'lament', 'hope'],
    'Galatians': ['road', 'harvest', 'hope'],
    'Ephesians': ['throne', 'light', 'walls', 'hope'],
    'Philippians': ['hope', 'road', 'light'],
    'Colossians': ['throne', 'light', 'lamp'],
    '1 Thessalonians': ['hope', 'road', 'throne'],
    '2 Thessalonians': ['hope', 'road', 'throne'],
    '1 Timothy': ['lamp', 'road', 'hope'],
    '2 Timothy': ['lamp', 'road', 'hope'],
    'Titus': ['lamp', 'road', 'hope'],
    'Philemon': ['road', 'hope'],
    'Hebrews': ['temple', 'desert', 'mountain', 'throne'],
    'James': ['lamp', 'road', 'sea', 'harvest'],
    '1 Peter': ['hope', 'lament', 'fire', 'lamp'],
    '2 Peter': ['hope', 'lamp', 'fire'],
    '1 John': ['light', 'lamp', 'hope'],
    '2 John': ['light', 'lamp'],
    '3 John': ['light', 'road'],
    'Jude': ['storm', 'lamp'],
    'Revelation': ['throne', 'fire', 'sea', 'storm', 'river', 'light', 'garden']
  };
  var DEFAULT_POOL = ['hope', 'light', 'road', 'mountain', 'pasture', 'garden'];

  /* ------------------------------------------------------------------ */
  /* 5. CHAPTER THEMES                                                   */
  /*    A few plain words per chapter. The engine picks the scene whose  */
  /*    keywords match best. "=scene" forces a scene by name.            */
  /*    Chapters not listed here use their book's mood (BOOK_POOL).      */
  /* ------------------------------------------------------------------ */
  var THEMES = {
    'Genesis 1': '=light',
    'Genesis 2': 'eden garden sabbath',
    'Genesis 3': 'fall sin temptation serpent shame',
    'Genesis 4': 'cain abel jealous murder',
    'Genesis 5': 'enoch walks with god genealogy of adam',
    'Genesis 6': 'wickedness warning judgment noah finds grace',
    'Genesis 7': 'flood rain waters ark',
    'Genesis 8': 'waters recede renewal god remembers noah',
    'Genesis 9': 'covenant rainbow promise',
    'Genesis 10': 'nations genealogy families',
    'Genesis 11': 'babel tower pride city',
    'Genesis 12': 'abram call promise faith',
    'Genesis 13': 'abram and lot separate herds flocks land',
    'Genesis 14': 'kings battle rescue lot melchizedek',
    'Genesis 15': 'abram stars promise covenant faith',
    'Genesis 16': 'hagar in the wilderness ishmael',
    'Genesis 17': 'covenant sign circumcision abraham sarah new names',
    'Genesis 18': '=oasis',
    'Genesis 19': 'sodom destroyed by fire and brimstone lot flees',
    'Genesis 20': '=desert',
    'Genesis 21': '=hope',
    'Genesis 22': 'moriah altar sacrifice of isaac',
    'Genesis 23': 'sarah dies burial grief',
    'Genesis 24': 'rebekah at the well servant marriage isaac',
    'Genesis 25': '=field',
    'Genesis 26': '=oasis',
    'Genesis 27': '=hiding',
    'Genesis 28': '=promise',
    'Genesis 29': 'jacob meets rachel at the well marriage laban',
    'Genesis 30': 'jacob flocks herds prosper',
    'Genesis 31': '=road',
    'Genesis 32': '=gethsemane',
    'Genesis 33': '=receding',
    'Genesis 34': 'dinah shechem anger revenge violence',
    'Genesis 35': '=temple',
    'Genesis 36': 'esau descendants genealogy nations',
    'Genesis 37': 'joseph dreams brothers jealous sold into slavery',
    'Genesis 38': '=hiding',
    'Genesis 39': 'temptation false accusation prison',
    'Genesis 40': '=gethsemane',
    'Genesis 41': 'grain seven years of abundance famine',
    'Genesis 42': '=desert',
    'Genesis 43': '=road',
    'Genesis 44': 'trial of the brothers silver cup judah pleads',
    'Genesis 45': 'joy forgiveness reunion',
    'Genesis 46': 'journey to egypt jacob reunion',
    'Genesis 47': 'provision bread in famine',
    'Genesis 48': '=receding',
    'Genesis 49': 'sons of jacob twelve tribes blessing',
    'Genesis 50': '=hope',

    'Exodus 1': 'oppression of slaves affliction in egypt',
    'Exodus 2': 'baby moses in the nile river',
    'Exodus 3': 'burning bush',
    'Exodus 7': '=storm',
    'Exodus 12': '=gethsemane',
    'Exodus 14': 'red sea crossing parted',
    'Exodus 15': '=sea',
    'Exodus 16': 'manna in the wilderness',
    'Exodus 17': 'water from the rock thirst',
    'Exodus 19': 'arrival at sinai mountain',
    'Exodus 20': 'ten commandments',
    'Exodus 24': '=mountain',
    'Exodus 32': 'golden calf idolatry',
    'Exodus 33': '=mountain',
    'Exodus 40': 'tabernacle completed',
    'Leviticus 16': 'day of atonement',
    'Deuteronomy 6': '=lamp',
    'Deuteronomy 34': '=mountain',
    'Joshua 1': 'courage crossing the jordan',
    'Joshua 3': 'crossing the jordan river',
    'Joshua 6': 'walls of jericho fall',
    'Judges 7': 'gideon three hundred men battle',
    'Ruth 1': '=road',
    'Ruth 2': 'gleaning in boaz field harvest',
    'Ruth 4': '=oasis',
    '1 Samuel 1': 'hannah prays for a son',
    '1 Samuel 3': '=gethsemane',
    '1 Samuel 16': 'david anointed shepherd boy',
    '1 Samuel 17': 'david and goliath giant',
    '2 Samuel 7': 'davidic covenant',
    '2 Samuel 11': 'david and bathsheba sin',
    '1 Kings 3': 'solomon asks for wisdom',
    '1 Kings 8': 'dedication of the temple',
    '1 Kings 18': 'elijah on carmel fire from heaven',
    '1 Kings 19': 'elijah in the wilderness',
    '2 Kings 2': 'elijah taken up chariot of fire',
    'Ezra 3': 'foundation of the temple',
    'Nehemiah 2': 'rebuilding the walls of jerusalem',
    'Job 1': 'job loses everything suffering',
    'Job 38': '=storm',
    'Job 42': 'restoration renewal',
    'Psalms 1': '=river',
    'Psalms 8': '=promise',
    'Psalms 19': '=light',
    'Psalms 22': '=calvary',
    'Psalms 23': 'the lord is my shepherd',
    'Psalms 24': '=throne',
    'Psalms 27': '=light',
    'Psalms 32': 'forgiveness blessed',
    'Psalms 42': '=river',
    'Psalms 46': '=mountain',
    'Psalms 51': '=receding',
    'Psalms 63': 'my soul thirsts in a dry land',
    'Psalms 91': '=mountain',
    'Psalms 100': 'joyful noise thanksgiving',
    'Psalms 103': '=hope',
    'Psalms 119': 'your word is a lamp to my feet',
    'Psalms 121': 'i lift my eyes to the hills',
    'Psalms 126': 'sowing in tears reaping with joy',
    'Psalms 130': '=lament',
    'Psalms 139': '=sea',
    'Psalms 150': 'praise him hallelujah',
    'Proverbs 3': '=forest',
    'Proverbs 31': '=harvest',
    'Song of Solomon 2': '=garden',
    'Isaiah 6': 'i saw the lord seated on a throne seraphim',
    'Isaiah 7': 'a virgin will conceive',
    'Isaiah 9': 'unto us a child is born',
    'Isaiah 11': '=pasture',
    'Isaiah 35': '=garden',
    'Isaiah 40': 'comfort my people renew strength',
    'Isaiah 53': 'suffering servant pierced',
    'Isaiah 55': '=river',
    'Isaiah 61': 'good news to the poor oil of joy',
    'Jeremiah 1': '=forest',
    'Jeremiah 29': '=hope',
    'Jeremiah 31': 'new covenant',
    'Lamentations 3': '=hope',
    'Ezekiel 1': 'vision of the glory of god cherubim',
    'Ezekiel 37': '=desert',
    'Ezekiel 47': '=river',
    'Daniel 3': 'fiery furnace',
    'Daniel 5': '=tower',
    'Daniel 6': 'daniel in the lions den prayer',
    'Daniel 7': 'vision of the ancient of days throne',
    'Amos 5': 'let justice roll down like a river',
    'Jonah 1': 'jonah flees storm at sea',
    'Jonah 2': '=sea',
    'Micah 5': 'ruler from bethlehem',
    'Micah 6': '=forest',
    'Habakkuk 3': 'yet i will rejoice',
    'Malachi 4': '=light',
    'Matthew 1': 'genealogy of jesus',
    'Matthew 2': 'magi follow the star bethlehem',
    'Matthew 3': 'baptism of jesus in the jordan',
    'Matthew 4': '=desert',
    'Matthew 5': 'sermon on the mount',
    'Matthew 6': 'the lord\'s prayer',
    'Matthew 13': 'parable of the sower seed',
    'Matthew 14': '=sea',
    'Matthew 17': 'transfiguration on the mountain',
    'Matthew 21': 'triumphal entry cleansing the temple',
    'Matthew 25': '=lamp',
    'Matthew 26': 'last supper gethsemane',
    'Matthew 27': 'crucifixion',
    'Matthew 28': 'resurrection',
    'Mark 4': 'storm at sea waves calmed',
    'Mark 15': 'crucifixion',
    'Mark 16': 'resurrection empty tomb',
    'Luke 1': 'annunciation mary and elizabeth',
    'Luke 2': 'birth of jesus manger',
    'Luke 10': '=road',
    'Luke 15': 'lost sheep prodigal son',
    'Luke 23': 'crucifixion',
    'Luke 24': 'road to emmaus',
    'John 1': 'the word light shines in darkness',
    'John 2': 'wedding at cana',
    'John 3': '=light',
    'John 4': '=oasis',
    'John 6': 'bread of life',
    'John 8': 'light of the world',
    'John 10': 'the good shepherd',
    'John 11': 'raising of lazarus',
    'John 14': '=road',
    'John 15': 'the true vine',
    'John 17': '=gethsemane',
    'John 19': 'crucifixion',
    'John 20': 'resurrection empty tomb',
    'John 21': '=sea',
    'Acts 1': '=resurrection',
    'Acts 2': 'pentecost tongues of fire',
    'Acts 9': 'damascus road saul',
    'Acts 16': 'midnight prayer in prison',
    'Acts 27': 'shipwreck',
    'Romans 8': '=hope',
    'Romans 12': 'living sacrifice renew your mind',
    '1 Corinthians 13': '=hope',
    '1 Corinthians 15': 'resurrection of the dead',
    '2 Corinthians 5': 'new creation',
    'Galatians 5': 'fruit of the spirit',
    'Ephesians 6': 'armor of god battle',
    'Philippians 4': '=hope',
    'Colossians 1': '=throne',
    '1 Thessalonians 4': 'the lord will come down from heaven',
    '2 Timothy 4': 'finished the race',
    'Hebrews 11': 'by faith',
    'Hebrews 12': 'run the race cloud of witnesses',
    'James 1': '=lamp',
    '1 Peter 1': '=hope',
    '1 John 1': '=light',
    '1 John 4': '=hope',
    'Revelation 1': '=throne',
    'Revelation 4': 'throne in heaven',
    'Revelation 6': '=storm',
    'Revelation 12': '=walls',
    'Revelation 19': '=oasis',
    'Revelation 21': 'new heaven new jerusalem',
    'Revelation 22': 'tree of life river of life'
  };

  /* ------------------------------------------------------------------ */
  /* 6. PICKING A SCENE                                                  */
  /* ------------------------------------------------------------------ */
  function scoreScene(text, book) {
    var pool = BOOK_POOL[book] || [], best = null, bestScore = 0, bestRank = 1e9;
    SCENE_NAMES.forEach(function (name, order) {
      var s = 0;
      KW[name].forEach(function (k) { if (k.re.test(text)) s += k.w; });
      if (!s) return;
      var p = pool.indexOf(name), rank = (p > -1 ? p : 100) + order / 1000;
      if (s > bestScore || (s === bestScore && rank < bestRank)) { best = name; bestScore = s; bestRank = rank; }
    });
    return best;
  }
  function pickScene(book, chapter) {
    var theme = THEMES[book + ' ' + chapter];
    if (theme) {
      if (theme.charAt(0) === '=') { var forced = theme.slice(1).trim(); if (SCENES[forced]) return forced; }
      else { var hit = scoreScene(theme, book); if (hit) return hit; }
    }
    var pool = BOOK_POOL[book] || DEFAULT_POOL;
    return pool[(chapter - 1) % pool.length];
  }

  /* ------------------------------------------------------------------ */
  /* 7. THE 365-DAY PLAN                                                 */
  /*    Default: Genesis 1 on January 1, then straight on, one chapter   */
  /*    a day. Replace it with your own 365 chapters using setPlan().    */
  /* ------------------------------------------------------------------ */
  var PLAN = [];

  function expand(list) {
    var out = [];
    list.forEach(function (item) {
      var m = /^\s*(.+?)\s+(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(String(item));
      if (!m) throw new Error('VerseBG: cannot read plan item "' + item + '". Use a form like "Genesis 1-50" or "Psalm 23".');
      var book = canon(m[1]), a = +m[2], b = m[3] ? +m[3] : a;
      if (BOOK_MAX[book] && b > BOOK_MAX[book] && typeof console !== 'undefined') console.warn('VerseBG: ' + book + ' has only ' + BOOK_MAX[book] + ' chapters (plan asks for ' + b + ').');
      for (var c = a; c <= b; c++) out.push({ book: book, chapter: c });
    });
    return out;
  }
  function sequentialDefault() {
    var left = 365, list = [];
    for (var i = 0; i < BOOKS.length && left > 0; i++) {
      var n = Math.min(BOOKS[i][1], left);
      list.push(BOOKS[i][0] + ' 1' + (n > 1 ? '-' + n : ''));
      left -= n;
    }
    return list;
  }
  function setPlan(list) {
    PLAN = expand(list);
    if (PLAN.length !== 365 && typeof console !== 'undefined') console.warn('VerseBG: your plan has ' + PLAN.length + ' chapters, not 365.');
    return PLAN.length;
  }
  function setThemes(obj) { for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) THEMES[k] = obj[k]; }
  setPlan(sequentialDefault());

  function dayOfYear(d) {
    return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
  }
  function entryForDay(n) {
    n = Math.max(1, Math.min(366, Math.floor(n)));
    var i = (n === 366 && PLAN.length >= 365) ? PLAN.length - 1 : (n - 1) % PLAN.length;
    var p = PLAN[i], key = p.book + ' ' + p.chapter;
    return { day: n, book: p.book, chapter: p.chapter, ref: key, scene: pickScene(p.book, p.chapter), theme: THEMES[key] || null };
  }
  function today(date) { return entryForDay(dayOfYear(date || new Date())); }

  /* ------------------------------------------------------------------ */
  /* 8. OUTPUT: svg, render into a page, png export                      */
  /* ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ */
  /* CINEMATIC STORY ART: distinct foreground subjects for every scene  */
  /* ------------------------------------------------------------------ */
  function storyLayer(name) {
    function person(x, y, scale, robe, pose) {
      pose = pose || 'open';
      var arms = pose === 'raise'
        ? '<path d="M-10 -62 Q-23 -78 -28 -101 M10 -62 Q23 -78 28 -101" fill="none" stroke="' + robe + '" stroke-width="9" stroke-linecap="round"/>'
        : pose === 'pray'
        ? '<path d="M-10 -62 Q-17 -78 -4 -91 M10 -62 Q17 -78 4 -91" fill="none" stroke="' + robe + '" stroke-width="8" stroke-linecap="round"/>'
        : pose === 'walk'
        ? '<path d="M-10 -62 Q-27 -47 -34 -28 M10 -62 Q24 -53 30 -38" fill="none" stroke="' + robe + '" stroke-width="9" stroke-linecap="round"/>'
        : '<path d="M-10 -62 Q-27 -66 -39 -48 M10 -62 Q27 -66 39 -48" fill="none" stroke="' + robe + '" stroke-width="9" stroke-linecap="round"/>';
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + scale + ')">' +
        '<ellipse cx="0" cy="-2" rx="24" ry="5" fill="#100b0a" opacity=".25"/>' +
        '<path d="M-10 -70 Q-17 -54 -22 -28 L-18 0 L18 0 L22 -28 Q17 -54 10 -70Z" fill="' + robe + '"/>' +
        '<path d="M-5 -66 L0 -18 L8 -66" fill="none" stroke="#f4d9b1" stroke-opacity=".35" stroke-width="2"/>' +
        arms +
        '<circle cx="0" cy="-83" r="9" fill="#9b6748"/>' +
        '<path d="M-9 -86 Q-8 -101 5 -98 Q13 -94 9 -83 L5 -88 Q-1 -92 -9 -86Z" fill="#302019"/>' +
        '<path d="M-13 -73 Q0 -84 13 -73 L10 -63 L-10 -63Z" fill="#c3a77c"/>' +
        '</g>';
    }
    function star(x,y,r) {
      return '<path d="M' + x + ' ' + (y-r) + ' L' + (x+r*.22) + ' ' + (y-r*.22) + ' L' + (x+r) + ' ' + y + ' L' + (x+r*.22) + ' ' + (y+r*.22) + ' L' + x + ' ' + (y+r) + ' L' + (x-r*.22) + ' ' + (y+r*.22) + ' L' + (x-r) + ' ' + y + ' L' + (x-r*.22) + ' ' + (y-r*.22) + 'Z" fill="#fff2c5"/>';
    }
    function city(x,y,scale,color) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + scale + ')" fill="' + color + '">' +
        '<path d="M0 0V-70H34V0 M30 -70L47 -88L64 -70V0 M58 0V-52H96V0 M88 -52L108 -67L128 -52V0Z"/>' +
        '<path d="M12 -58H21V-44H12ZM43 -59H52V-45H43ZM72 -39H82V-25H72ZM104 -39H114V-25H104Z" fill="#f4bd68"/>' +
        '</g>';
    }
    function boat(x,y,scale,color) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + scale + ')">' +
        '<path d="M-90 0 Q0 24 90 0 L65 27 Q0 42 -65 27Z" fill="' + color + '" stroke="#d7a66d" stroke-width="3"/>' +
        '<path d="M0 -5V-105" stroke="#4b3022" stroke-width="5"/>' +
        '<path d="M-3 -100 L-3 -12 L-62 -12Z" fill="#e9d5ad"/>' +
        '<path d="M5 -86 L5 -12 L55 -12Z" fill="#c6a779"/>' +
        '</g>';
    }
    function crossAt(x,y,scale,color) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + scale + ')" fill="' + color + '">' +
        '<path d="M-7 -100H7V0H-7Z"/><path d="M-43 -72H43V-58H-43Z"/></g>';
    }
    switch (name) {
      case 'light':
        return '<defs>' +
          '<linearGradient id="creationSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07152e"/><stop offset=".28" stop-color="#183d61"/><stop offset=".56" stop-color="#e17e65"/><stop offset=".76" stop-color="#ffd28a"/><stop offset="1" stop-color="#fff0c7"/></linearGradient>' +
          '<radialGradient id="creationHalo"><stop offset="0" stop-color="#fffde8" stop-opacity="1"/><stop offset=".24" stop-color="#fff1b6" stop-opacity=".82"/><stop offset=".62" stop-color="#ffc878" stop-opacity=".24"/><stop offset="1" stop-color="#ffc878" stop-opacity="0"/></radialGradient>' +
          '<linearGradient id="creationWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5eb4c0"/><stop offset=".42" stop-color="#247b91"/><stop offset="1" stop-color="#0b354f"/></linearGradient>' +
          '<linearGradient id="creationEarth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9bc878"/><stop offset=".48" stop-color="#477d55"/><stop offset="1" stop-color="#183f39"/></linearGradient>' +
          '<linearGradient id="creationBeam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8d7" stop-opacity=".7"/><stop offset="1" stop-color="#fff8d7" stop-opacity="0"/></linearGradient>' +
          '</defs>' +
          '<rect width="400" height="500" fill="url(#creationSky)"/>' +
          /* A dramatic opening in the darkness: light spills across the whole created world. */
          '<path d="M264 116L-35 420L105 420L286 128L210 438L258 438L294 130L340 424L402 424L318 116Z" fill="url(#creationBeam)" opacity=".32"/>' +
          '<circle cx="282" cy="156" r="142" fill="url(#creationHalo)"/>' +
          '<circle cx="282" cy="156" r="42" fill="#fff7d8"/><circle cx="282" cy="156" r="30" fill="#fffdf0"/>' +
          '<path d="M282 91V66M282 246V221M217 156H192M372 156H347M236 110L218 92M328 202L346 220M328 110L346 92M236 202L218 220" stroke="#fff6d6" stroke-width="3" stroke-linecap="round" opacity=".86"/>' +
          /* The last traces of night remain in the upper heavens. */
          '<path d="M55 73A25 25 0 1 0 88 106A21 21 0 0 1 55 73Z" fill="#dbe9f4" opacity=".92"/>' +
          star(34,150,4) + star(112,52,4) + star(154,118,3) + star(206,48,3) + star(356,58,4) + star(365,214,3) + star(120,205,3) +
          '<g fill="none" stroke="#fff4df" stroke-width="2.4" stroke-linecap="round" opacity=".88"><path d="M95 178q10 -12 20 0q10 -12 20 0"/><path d="M150 226q8 -10 16 0q8 -10 16 0"/><path d="M324 258q9 -11 18 0q9 -11 18 0"/></g>' +
          /* Layered mountains and distant islands create real depth. */
          '<path d="M0 306L48 246L82 279L137 211L184 280L226 232L278 287L326 225L400 294V390H0Z" fill="#344d63" opacity=".78"/>' +
          '<path d="M0 326L56 280L96 310L155 255L205 313L255 272L306 316L354 270L400 312V405H0Z" fill="#54776d" opacity=".88"/>' +
          '<path d="M120 255L137 211L159 260L145 250L137 238L130 252Z M310 245L326 225L346 263L329 250L321 239Z" fill="#f4dfc1" opacity=".82"/>' +
          /* Sea, coast and the first green land. */
          '<path d="M0 338Q54 320 106 340T210 337T310 326T400 337V500H0Z" fill="url(#creationWater)"/>' +
          '<path d="M0 378Q44 354 89 371T180 369T273 365T400 356" fill="none" stroke="#a9e3df" stroke-width="3" opacity=".62"/>' +
          '<path d="M0 405Q54 384 105 400T210 396T310 390T400 382" fill="none" stroke="#b8e9e3" stroke-width="2" opacity=".38"/>' +
          '<path d="M0 385Q62 352 112 380Q148 397 177 376Q216 348 250 373Q291 405 336 375Q366 357 400 370V500H0Z" fill="url(#creationEarth)"/>' +
          '<path d="M0 411Q62 383 122 409T242 402T400 397V500H0Z" fill="#2b674d"/>' +
          '<path d="M0 438Q74 410 138 436T270 429T400 420V500H0Z" fill="#194b40"/>' +
          '<path d="M40 382Q76 357 105 382Q88 396 58 397Z M280 382Q313 350 345 374Q326 396 293 397Z" fill="#b4d57b"/>' +
          /* Trees, leaves and flowering plants in the foreground. */
          tree(58,470,.88,"#563b2b","#397b4c") +
          tree(348,470,1.02,"#503a29","#2f7048") +
          '<g stroke-linecap="round" fill="none"><path d="M122 485Q110 450 91 430M122 485Q128 447 148 426M122 485Q94 466 78 461M122 485Q143 464 160 458" stroke="#a9cf72" stroke-width="4"/><path d="M91 430Q104 426 110 441Q98 446 91 430ZM148 426Q132 426 129 443Q143 447 148 426ZM78 461Q93 451 105 466Q91 475 78 461ZM160 458Q143 452 137 469Q151 476 160 458Z" fill="#a9cf72" stroke="#d4e69a" stroke-width="1.4"/><path d="M260 486Q250 456 232 444M260 486Q271 456 291 443M260 486Q239 470 222 470M260 486Q282 469 300 468" stroke="#82b96a" stroke-width="4"/><path d="M232 444Q248 439 252 455Q238 459 232 444ZM291 443Q276 440 270 457Q285 460 291 443ZM222 470Q239 459 247 476Q232 485 222 470ZM300 468Q282 460 275 478Q291 485 300 468Z" fill="#82b96a" stroke="#b8d98b" stroke-width="1.3"/></g>' +
          '<g fill="#f5d58e"><circle cx="102" cy="454" r="4"/><circle cx="146" cy="465" r="3"/><circle cx="286" cy="453" r="4"/><circle cx="238" cy="468" r="3"/></g>' +
          /* Birds above the water; fish beneath it. */
          '<g fill="none" stroke="#172c3b" stroke-width="2.8" stroke-linecap="round"><path d="M67 286q11 -13 22 0q11 -13 22 0"/><path d="M117 265q8 -10 16 0q8 -10 16 0"/><path d="M324 293q10 -12 20 0q10 -12 20 0"/></g>' +
          '<g fill="#f6d99b"><path d="M45 445q17 -14 34 0q-17 14 -34 0Z M301 438q16 -13 32 0q-16 13 -32 0Z M206 462q12 -10 24 0q-12 10 -24 0Z"/><path d="M79 445l-9 -8v16Z M333 438l-8 -7v14Z M230 462l-7 -6v12Z"/></g>' +
          '<g fill="none" stroke="#c6edf0" stroke-width="1.5" opacity=".72"><path d="M33 458h38M288 451h44M188 476h36"/></g>' +
          /* Humanity is present but kept small within the vastness of creation. */
          '<ellipse cx="199" cy="479" rx="31" ry="5" fill="#102b2c" opacity=".38"/>' +
          person(185,482,.35,"#d9b77f","open") + person(215,482,.35,"#b5c18d","open") +
          '<path d="M0 497Q100 488 200 496T400 494" fill="none" stroke="#e6d59c" stroke-width="2" opacity=".5"/>';
      case 'garden':
        return '<g>' + person(176,465,.72,'#b47b48','open') + person(224,465,.72,'#8d9b65','open') + tree(72,470,1.35,'#443a26','#3c8050') + tree(332,472,1.15,'#443a26','#4c8b54') + '<path d="M176 440Q200 414 224 440" stroke="#f4d58c" stroke-width="3" fill="none"/><circle cx="200" cy="420" r="13" fill="#e7b95d"/><path d="M200 407Q185 393 181 408Q187 420 200 420Q214 408 219 396Q205 394 200 407Z" fill="#6d9c4e"/></g>';
      case 'hiding':
        return '<g>' + tree(184,474,1.6,'#261a17','#183c2c') + person(150,474,.8,'#594638','hide') + person(248,474,.8,'#4b4138','hide') + '<path d="M118 402Q198 364 278 402" fill="none" stroke="#b7a06b" stroke-width="4" opacity=".65"/><path d="M193 396Q200 382 207 396" stroke="#c6a76a" stroke-width="2" fill="none"/></g>';
      case 'field':
        return '<g>' + person(132,476,.82,'#4a2822','walk') + person(268,476,.82,'#5a3024','open') + '<path d="M132 388L132 350M268 388L268 350" stroke="#d7a45b" stroke-width="3"/><path d="M132 352L149 365M268 352L251 365" stroke="#d7a45b" stroke-width="3"/><ellipse cx="200" cy="482" rx="92" ry="9" fill="#100707" opacity=".4"/></g>';
      case 'forest':
        return '<g>' + person(200,470,.88,'#b58a5c','walk') + '<path d="M198 388L214 314" stroke="#79512f" stroke-width="4" stroke-linecap="round"/><path d="M185 470Q200 440 215 470" fill="none" stroke="#d5bb83" stroke-width="3"/></g>';
      case 'storm':
      case 'flood':
        return '<g>' + boat(200,395,.82,'#3a261b') + person(160,385,.55,'#9d805d','raise') + person(237,386,.55,'#7e8b79','raise') + '<path d="M0 432Q80 405 160 432T320 432T480 432" stroke="#a9d2df" stroke-width="3" fill="none" opacity=".55"/></g>';
      case 'receding':
        return '<g>' + person(200,470,.72,'#b58b5d','raise') + '<path d="M0 410Q100 390 200 410T400 410" stroke="#f8e4b8" stroke-width="4" fill="none" opacity=".8"/><path d="M0 435Q100 415 200 435T400 435" stroke="#f8e4b8" stroke-width="2" fill="none" opacity=".6"/></g>';
      case 'rainbow':
        return '<g>' + person(200,474,.68,'#b38b5d','raise') + '<path d="M22 440Q200 320 378 440" fill="none" stroke="#fff0ca" stroke-width="3" opacity=".7"/>' + star(200,190,8) + '</g>';
      case 'nations':
        return '<g>' + person(200,476,.8,'#d2b27b','raise') + [74,112,288,326].map(function(x){return '<circle cx="'+x+'" cy="430" r="9" fill="#e4bd7b"/><path d="M'+(x-17)+' 478Q'+x+' 438 '+(x+17)+' 478Z" fill="#657b9c"/>';}).join('') + '</g>';
      case 'tower':
        return '<g>' + city(18,480,.85,'#3d2921') + '<path d="M150 445V170H250V445Z" fill="#9b6542" stroke="#e0b17d" stroke-width="4"/><path d="M135 170H265L245 142H155Z" fill="#c18b5e"/><path d="M170 210H230M170 260H230M170 310H230M170 360H230" stroke="#e3b989" stroke-width="7"/>' + person(112,476,.58,'#b28b64','raise') + person(286,476,.58,'#8e6a4d','raise') + '</g>';
      case 'promise':
        return '<g>' + person(200,478,.75,'#c4a16e','raise') + '<path d="M35 170Q200 60 365 170" stroke="#d9c6ff" stroke-width="2" fill="none" opacity=".6"/>' + star(200,116,12) + '</g>';
      case 'desert':
        return '<g>' + person(200,478,.92,'#b88a59','walk') + '<path d="M200 386L224 270" stroke="#5a3a23" stroke-width="5" stroke-linecap="round"/><path d="M224 270L235 257" stroke="#5a3a23" stroke-width="4"/><path d="M0 468Q100 430 200 468T400 468" fill="#a66c38" opacity=".45"/></g>';
      case 'mountain':
        return '<g>' + person(200,474,.83,'#8b7563','pray') + '<path d="M176 380L200 344L224 380" fill="none" stroke="#fff0d0" stroke-width="3"/><path d="M200 344V302" stroke="#fff0d0" stroke-width="2" opacity=".6"/></g>';
      case 'fire':
        return '<g>' + person(200,476,.82,'#d6c5a2','pray') + '<path d="M200 388Q160 340 195 300Q188 346 215 350Q245 320 226 286Q275 350 224 389Z" fill="#ffd45e" opacity=".35" stroke="#ffb23c" stroke-width="3"/></g>';
      case 'sea':
        return '<g>' + boat(200,390,.9,'#3d281b') + person(180,375,.48,'#a88a65','walk') + '<path d="M0 444Q100 414 200 444T400 444" stroke="#d8e8e5" stroke-width="3" fill="none" opacity=".6"/></g>';
      case 'river':
        return '<g>' + person(200,474,.64,'#c2a274','pray') + '<path d="M160 414Q200 390 240 414" fill="none" stroke="#d9f2ed" stroke-width="3"/><path d="M178 420Q200 408 222 420" fill="none" stroke="#d9f2ed" stroke-width="2"/></g>';
      case 'pasture':
        return '<g>' + person(200,475,.88,'#b18b60','walk') + '<path d="M225 404L236 318" stroke="#704b2d" stroke-width="4" stroke-linecap="round"/>' + sheep(154,454,.72) + sheep(270,455,.65) + '</g>';
      case 'bethlehem':
        return '<g>' + city(8,480,.9,'#17203b') + '<path d="M170 456V420Q200 380 230 420V456Z" fill="#6b4937" stroke="#d9b77c" stroke-width="3"/><path d="M182 456V432Q200 412 218 432V456Z" fill="#f6c875"/><circle cx="200" cy="421" r="12" fill="#ffe6a5" opacity=".85"/>' + person(146,480,.55,'#9d8064','pray') + person(254,480,.55,'#71836b','pray') + star(200,72,16) + '</g>';
      case 'calvary':
        return '<g>' + crossAt(200,450,1.1,'#160d0d') + crossAt(118,455,.75,'#160d0d') + crossAt(282,455,.75,'#160d0d') + person(72,480,.48,'#493a38','pray') + person(328,480,.48,'#493a38','pray') + '</g>';
      case 'resurrection':
        return '<g><path d="M105 475V365Q105 300 200 300Q295 300 295 365V475Z" fill="#211a22"/><path d="M145 475V384Q145 338 200 338Q255 338 255 384V475Z" fill="#ffe2a0"/><ellipse cx="200" cy="468" rx="42" ry="12" fill="#6e6257"/><circle cx="286" cy="440" r="28" fill="#a99a86" stroke="#e5d4b8" stroke-width="4"/><path d="M286 412Q308 435 286 468" fill="none" stroke="#594b42" stroke-width="5"/><path d="M200 332V265" stroke="#fff4d2" stroke-width="3" opacity=".7"/></g>';
      case 'temple':
        return '<g>' + city(0,480,.55,'#584333') + '<path d="M52 280L200 198L348 280Z" fill="#f0dfb9" stroke="#a9895d" stroke-width="4"/><rect x="52" y="280" width="296" height="18" fill="#b99666"/>' + [85,130,175,220,265,310].map(function(x){return '<rect x="'+x+'" y="298" width="15" height="130" fill="#e8d8b3" stroke="#a98d61" stroke-width="2"/>';}).join('') + '<rect x="40" y="428" width="320" height="16" fill="#b99666"/></g>';
      case 'throne':
        return '<g><path d="M138 420V270Q138 230 200 230Q262 230 262 270V420Z" fill="#4b2d68" stroke="#e4c77d" stroke-width="6"/><path d="M154 270Q200 220 246 270" fill="none" stroke="#f4d98d" stroke-width="8"/><rect x="128" y="410" width="144" height="22" fill="#d0ad63"/><path d="M170 250L200 210L230 250" fill="#e8cb82"/>' + star(200,158,20) + '</g>';
      case 'harvest':
        return '<g>' + person(200,478,.86,'#9c7448','walk') + '<path d="M228 394L260 348" stroke="#76502e" stroke-width="4"/><path d="M250 350Q275 342 278 362Q258 370 250 350Z" fill="#e7c36b"/><path d="M0 460Q100 435 200 460T400 460" fill="#c18a31" opacity=".45"/></g>';
      case 'lament':
        return '<g>' + person(200,476,.88,'#46536a','pray') + '<path d="M125 408Q200 380 275 408" stroke="#aab7d2" stroke-width="2" fill="none" opacity=".55"/><path d="M176 370Q200 355 224 370" stroke="#aab7d2" stroke-width="2" fill="none" opacity=".4"/></g>';
      case 'walls':
        return '<g>' + city(8,480,.72,'#271714') + '<path d="M0 388H400V500H0Z" fill="#3b241b"/><path d="M0 388H400" stroke="#d39a62" stroke-width="5"/>' + person(200,475,.72,'#b78b5c','raise') + '<path d="M200 390L200 325" stroke="#d5b16e" stroke-width="3"/><path d="M192 334L200 320L208 334" fill="#d5b16e"/></g>';
      case 'oasis':
        return '<g>' + person(200,476,.7,'#b48a5e','walk') + palm(84,468,1.35,'#253f28') + palm(330,472,1.45,'#253f28') + '<ellipse cx="200" cy="472" rx="78" ry="12" fill="#7dc0cf" stroke="#d8ebdb" stroke-width="3"/>' + '</g>';
      case 'lamp':
        return '<g><path d="M154 405Q154 378 200 378Q246 378 246 405L230 426H170Z" fill="#b17b3d" stroke="#f0c77a" stroke-width="3"/><path d="M200 378V344" stroke="#f4d18a" stroke-width="4"/><path d="M200 344Q178 326 200 296Q222 326 200 344Z" fill="#ffe9a0"/><path d="M200 300V250" stroke="#fff0bd" stroke-width="2" opacity=".5"/></g>';
      case 'hope':
        return '<g>' + person(200,478,.78,'#d2b17b','raise') + '<path d="M40 452Q200 390 360 452" fill="none" stroke="#fff1c8" stroke-width="3" opacity=".6"/><path d="M200 400V280" stroke="#fff4ce" stroke-width="2" opacity=".35"/></g>';
      case 'gethsemane':
        return '<g>' + olive(200,470,1.25) + person(200,478,.82,'#5c6174','pray') + '<ellipse cx="200" cy="468" rx="52" ry="12" fill="#080d19" opacity=".55"/><path d="M200 392Q185 370 176 352M200 392Q215 370 224 352" stroke="#d8d9e2" stroke-width="2" fill="none" opacity=".55"/></g>';
      case 'road':
        return '<g>' + person(200,478,.72,'#ad875e','walk') + '<path d="M200 420L200 330" stroke="#68482b" stroke-width="4" stroke-linecap="round"/><path d="M200 350L225 365" stroke="#68482b" stroke-width="3"/><path d="M0 470Q100 440 200 470T400 470" fill="#b79a66" opacity=".35"/></g>';
      default:
        return '';
    }
  }

  var uid = 0;
  function svg(name, opts) {
    opts = opts || {};
    if (!SCENES[name]) throw new Error('VerseBG: unknown scene "' + name + '"');
    var n = ++uid, prefix = 'vbg' + n + '-';
    var inner = SCENES[name]()
      .replace(/id="([^"]+)"/g, 'id="' + prefix + '$1"')
      .replace(/url\(#([^)]+)\)/g, 'url(#' + prefix + '$1)');

    /* Cinematic finishing: warm light, atmospheric haze, film grain and vignette.
       All original illustrations and chapter-to-scene matching are preserved. */
    var finish =
      '<defs>' +
        '<linearGradient id="' + prefix + 'grade" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#f6d6a0" stop-opacity=".06"/>' +
          '<stop offset=".42" stop-color="#8b654e" stop-opacity=".01"/>' +
          '<stop offset="1" stop-color="#100b12" stop-opacity=".07"/>' +
        '</linearGradient>' +
        '<radialGradient id="' + prefix + 'bloom" cx="50%" cy="34%" r="66%">' +
          '<stop offset="0" stop-color="#fff0c5" stop-opacity=".18"/>' +
          '<stop offset=".34" stop-color="#f8c98c" stop-opacity=".05"/>' +
          '<stop offset="1" stop-color="#f8c98c" stop-opacity="0"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + prefix + 'vignette" cx="50%" cy="44%" r="72%">' +
          '<stop offset=".42" stop-color="#090914" stop-opacity="0"/>' +
          '<stop offset=".78" stop-color="#090914" stop-opacity=".12"/>' +
          '<stop offset="1" stop-color="#05050b" stop-opacity=".32"/>' +
        '</radialGradient>' +
        '<linearGradient id="' + prefix + 'haze" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#fff0d0" stop-opacity="0"/>' +
          '<stop offset=".55" stop-color="#fff0d0" stop-opacity=".025"/>' +
          '<stop offset="1" stop-color="#f5d5a4" stop-opacity=".12"/>' +
        '</linearGradient>' +
        '<filter id="' + prefix + 'grain" x="0" y="0" width="100%" height="100%">' +
          '<feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="2" seed="19" stitchTiles="stitch"/>' +
          '<feColorMatrix type="saturate" values="0"/>' +
        '</filter>' +
      '</defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + prefix + 'grade)" pointer-events="none"/>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + prefix + 'bloom)" pointer-events="none"/>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + prefix + 'haze)" pointer-events="none"/>' +
      '<rect width="' + W + '" height="' + H + '" filter="url(#' + prefix + 'grain)" opacity=".035" style="mix-blend-mode:soft-light" pointer-events="none"/>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + prefix + 'vignette)" pointer-events="none"/> ';

    var size = opts.fill
      ? 'width="100%" height="100%"'
      : 'width="' + (opts.width || 1080) + '" height="' + (opts.height || 1350) + '"';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" ' +
      size + ' preserveAspectRatio="xMidY slice" style="display:block">' + inner + storyLayer(name) + finish + '</svg>';
  }

  var SCRIM = 'linear-gradient(to top, rgba(4,6,10,.88) 0%, rgba(4,6,10,.62) 42%, rgba(4,6,10,0) 78%)';

  function render(target, when, opts) {
    opts = opts || {};
    var el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) throw new Error('VerseBG: target not found');
    var entry = typeof when === 'number' ? entryForDay(when) : today(when);
    var old = el.querySelectorAll(':scope > .vbg-layer');
    for (var i = 0; i < old.length; i++) old[i].remove();
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.style.isolation = 'isolate';
    var layer = document.createElement('div');
    layer.className = 'vbg-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-scene', entry.scene);
    layer.style.cssText = 'position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none';
    layer.innerHTML = svg(entry.scene, { fill: true }) +
      (opts.scrim === false ? '' : '<div style="position:absolute;inset:0;background:' + SCRIM + '"></div>');
    el.insertBefore(layer, el.firstChild);
    return entry;
  }

  function png(input, opts) {
    opts = opts || {};
    var w = opts.width || 1080, h = opts.height || 1350;
    var name = typeof input === 'string' && SCENES[input] ? input : (input && input.scene) ? input.scene : today(input instanceof Date ? input : undefined).scene;
    var markup = svg(name, { width: w, height: h });

    return new Promise(function (resolve, reject) {
      var svgBlob, imageUrl, img;

      try {
        /* Blob URLs avoid the very long SVG data URLs that can fail on mobile browsers. */
        svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
        imageUrl = URL.createObjectURL(svgBlob);
        img = new Image();
      } catch (error) {
        reject(error);
        return;
      }

      function cleanup() {
        if (imageUrl) {
          URL.revokeObjectURL(imageUrl);
          imageUrl = null;
        }
      }

      img.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = w;
          c.height = h;

          var ctx = c.getContext('2d');
          if (!ctx) throw new Error('VerseBG: this browser could not create the illustration canvas.');

          ctx.drawImage(img, 0, 0, w, h);

          if (opts.scrim) {
            var g = ctx.createLinearGradient(0, h, 0, 0);
            g.addColorStop(0, 'rgba(4,6,10,.88)');
            g.addColorStop(.42, 'rgba(4,6,10,.62)');
            g.addColorStop(.78, 'rgba(4,6,10,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }

          if (typeof c.toBlob !== 'function') {
            throw new Error('VerseBG: PNG export is not supported by this browser.');
          }

          c.toBlob(function (blob) {
            cleanup();
            blob ? resolve(blob) : reject(new Error('VerseBG: could not make the PNG'));
          }, 'image/png');
        } catch (error) {
          cleanup();
          reject(error);
        }
      };

      img.onerror = function () {
        cleanup();
        reject(new Error('VerseBG: the scene could not be loaded as an image'));
      };

      img.src = imageUrl;
    });
  }

  return {
    render: render, today: today, entryForDay: entryForDay, svg: svg, png: png,
    setPlan: setPlan, setThemes: setThemes, sceneNames: SCENE_NAMES.slice(),
    _books: BOOKS, _plan: function () { return PLAN.slice(); }
  };
});

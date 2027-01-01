'use strict';
/* VERBUM app — static, no build step. Live museum/library APIs (api.js)
 * with bundled local scripture + artworks as offline fallback.
 *
 * Expected local data (produced by the data pipelines, not this file):
 *   bible/registry.json   which languages exist. Accepted shapes:
 *       ["fa","en"] | {"languages":[{"code":"fa","file":"fa.json",
 *       "name":"Persian","nativeName":"فارسی","dir":"rtl"}, ...]}
 *       | {"fa":{...},"en":{...}}
 *   bible/<lang>.json     Accepted shapes (normalised below):
 *       {"books":[{"name":"Genesis","chapters":[["verse",...],...]}, ...]}
 *       chapters may also be [{"verses":[...]}] or {"1":[...]}; a verse may
 *       be a string or {"text":"..."}; top level may be the books array, or
 *       {"verses":[{"book":0,"chapter":1,"verse":1,"text":"..."}]} (flat).
 *   artworks/manifest.json  Accepted shapes:
 *       [{"file":"artworks/x.jpg" | "x.jpg","title":"...","artist":"...",
 *         "year":1889,"safe_region":"left"|"bottom-right"|{"x":..,"y":..},
 *         "brightness":0..1 (or 0..255),"dominant_color":"#rrggbb"}, ...]
 *       or {"artworks":[...]}. Field aliases (path/src, author, luminance,
 *       dominantColor, safeRegion) are also understood.
 */
(function () {
  var LANGS = {
    fa:  { native: 'فارسی',    dir: 'rtl', ui: 'آیهٔ تازه' },
    en:  { native: 'English',  dir: 'ltr', ui: 'New verse' },
    hy:  { native: 'Հայերեն',  dir: 'ltr', ui: 'Նոր համար' },
    ar:  { native: 'العربية',  dir: 'rtl', ui: 'آية جديدة' },
    tr:  { native: 'Türkçe',   dir: 'ltr', ui: 'Yeni ayet' },
    syc: { native: 'ܣܘܪܝܝܐ',   dir: 'rtl', ui: 'ܦܣܘܩܐ ܚܕܬܐ' }
  };
  var LS = { lang: 'verbum.lang', verses: 'verbum.recentVerses', art: 'verbum.recentArt' };
  var RECENT_VERSES = 50, RECENT_ART = 20;

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    layout: $('layout'), card: $('card'), verse: $('verse'), verseText: $('verseText'),
    reference: $('reference'), status: $('status'), select: $('langSelect'),
    attribution: $('attribution'), artTitle: $('artTitle'), artArtist: $('artArtist'),
    artSource: $('artSource'),
    library: $('library'), libraryClose: $('libraryClose'), libSource: $('libSource'),
    libCategory: $('libCategory'), libQuery: $('libQuery'), libSearch: $('libSearch'),
    libStatus: $('libStatus'), libList: $('libList'), libPrev: $('libPrev'),
    libNext: $('libNext'), libPage: $('libPage'), eraRange: $('eraRange'),
    eraName: $('eraName'), weatherNote: $('weatherNote'),
    originalBlock: $('originalBlock'), originalLabel: $('originalLabel'),
    originalVerse: $('originalVerse'), originalText: $('originalText'),
    originalNote: $('originalNote'), translationLabel: $('translationLabel'),
    artLayers: [$('artA'), $('artB')]
  };

  var state = {
    registry: {},          // code -> {file, dir, native}
    lang: null,
    bible: null,           // normalised {books:[{name,chapters:[[str]]}], cum:[...], total}
    bibleCache: {},
    artworks: [],
    current: null,         // {book, chapter, verse} 0-based book, 0-based chapter/verse idx
    currentArt: null,
    history: [], historyPos: -1,
    layer: 0, busy: false, era: 'all', artSeq: 0, speaking: false,
    liveVerse: null, libPage: 1, libHasNext: false, originalSeq: 0
  };

  /* ---------- small helpers ---------- */
  function lsGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }
  function randInt(n) { // uniform in [0,n)
    if (n <= 1) return 0;
    if (window.crypto && crypto.getRandomValues) {
      var limit = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1), x;
      do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }
  function fetchJSON(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.json();
    });
  }
  function setStatus(msg) { els.status.textContent = msg || ''; }

  /* ---------- registry ---------- */
  function normaliseRegistry(data) {
    var out = {}, list = null;
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object') {
      list = data.included || data.languages || data.available || data.langs || data.items || null;
      if (!list) list = Object.keys(data).map(function (k) {
        var v = data[k]; return (v && typeof v === 'object') ? Object.assign({ code: k }, v) : k;
      });
    }
    (list || []).forEach(function (entry) {
      var code, meta = {};
      if (typeof entry === 'string') code = entry;
      else if (entry && typeof entry === 'object') {
        code = entry.code || entry.id || entry.lang || entry.language;
        meta = entry;
      }
      if (!code) return;
      code = String(code).toLowerCase();
      if (!LANGS[code]) return; // only the six VERBUM languages
      var file = meta.file || meta.path || meta.src || (code + '.json');
      if (file.indexOf('/') === -1) file = 'bible/' + file;
      var files = (Array.isArray(meta.files) && meta.files.length)
        ? meta.files.map(function (f) { return f.indexOf('/') === -1 ? 'bible/' + f : f; })
        : [file];
      out[code] = {
        file: file,
        files: files,
        dir: meta.dir || meta.direction || (meta.rtl ? 'rtl' : LANGS[code].dir),
        native: meta.nativeName || meta.native || meta.name || LANGS[code].native
      };
    });
    return out;
  }

  /* ---------- bible normalisation + cumulative index ---------- */
  function verseText(v) {
    if (typeof v === 'string') return v.trim();
    if (v && typeof v === 'object') return String(v.text || v.verse || v.content || '').trim();
    return '';
  }
  function normaliseChapters(chapters) {
    var out = [];
    if (Array.isArray(chapters)) {
      chapters.forEach(function (ch) {
        if (Array.isArray(ch)) out.push(ch.map(verseText));
        else if (ch && Array.isArray(ch.verses)) out.push(ch.verses.map(verseText));
        else if (ch && typeof ch === 'object') {
          var keys = Object.keys(ch).filter(function (k) { return /^\d+$/.test(k); })
            .sort(function (a, b) { return a - b; });
          out.push(keys.map(function (k) { return verseText(ch[k]); }));
        } else out.push([]);
      });
    } else if (chapters && typeof chapters === 'object') {
      Object.keys(chapters).filter(function (k) { return /^\d+$/.test(k); })
        .sort(function (a, b) { return a - b; })
        .forEach(function (k) {
          var ch = chapters[k];
          out.push(Array.isArray(ch) ? ch.map(verseText)
            : (ch && Array.isArray(ch.verses) ? ch.verses.map(verseText) : []));
        });
    }
    return out;
  }
  function normaliseBible(data) {
    var books = [];
    var rawBooks = Array.isArray(data) ? data
      : (data && (data.books || data.Books)) || null;
    if (rawBooks) {
      books = rawBooks.map(function (b, i) {
        if (!b || typeof b !== 'object') return { name: String(i + 1), chapters: [] };
        return {
          id: String(b.id || ''),
          name: String(b.name || b.title || b.book || b.id || (i + 1)),
          chapters: normaliseChapters(b.chapters || b.Chapters || b.chapter || [])
        };
      });
    } else if (data && Array.isArray(data.verses)) { // flat verse list
      var byBook = {};
      data.verses.forEach(function (v) {
        if (!v || typeof v !== 'object') return;
        var bi = (typeof v.book === 'number') ? v.book
          : (typeof v.bookIndex === 'number' ? v.bookIndex : 0);
        var ci = Math.max(0, (v.chapter || 1) - 1), vi = Math.max(0, (v.verse || 1) - 1);
        if (!byBook[bi]) byBook[bi] = { name: String(v.bookName || v.book_name || (bi + 1)), chapters: [] };
        var book = byBook[bi];
        while (book.chapters.length <= ci) book.chapters.push([]);
        while (book.chapters[ci].length <= vi) book.chapters[ci].push('');
        book.chapters[ci][vi] = verseText(v);
      });
      books = Object.keys(byBook).sort(function (a, b) { return a - b; })
        .map(function (k) { return byBook[k]; });
    }
    // Cumulative counts of non-empty verses, per book then per chapter,
    // so one uniform draw over [0,total) is uniform over every verse.
    var total = 0, cum = books.map(function (book) {
      var bookStart = total, chapterCum = book.chapters.map(function (ch) {
        var start = total;
        ch.forEach(function (t) { if (t) total++; });
        return start;
      });
      return { start: bookStart, chapters: chapterCum };
    });
    return { books: books, cum: cum, total: total };
  }
  function refAt(bible, n) { // n-th non-empty verse → reference (binary search)
    var lo = 0, hi = bible.books.length - 1, bi = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (bible.cum[mid].start <= n) { bi = mid; lo = mid + 1; } else hi = mid - 1;
    }
    // skip trailing empty books whose start also equals n
    while (bi + 1 < bible.books.length && bible.cum[bi + 1].start <= n) bi++;
    var chapters = bible.books[bi].chapters, starts = bible.cum[bi].chapters;
    var ci = 0; lo = 0; hi = chapters.length - 1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (starts[m] <= n) { ci = m; lo = m + 1; } else hi = m - 1;
    }
    while (ci + 1 < chapters.length && starts[ci + 1] <= n) ci++;
    var offset = n - starts[ci], seen = -1, ch = chapters[ci] || [];
    for (var vi = 0; vi < ch.length; vi++) {
      if (ch[vi] && ++seen === offset) return { book: bi, chapter: ci, verse: vi };
    }
    return { book: bi, chapter: ci, verse: 0 };
  }
  function textAt(bible, ref) {
    var book = bible && bible.books[ref.book];
    var ch = book && book.chapters[ref.chapter];
    return (ch && ch[ref.verse]) || '';
  }
  // Nearest existing (non-empty) verse to a reference, for language switches
  // where versification differs: same chapter outward, then nearby chapters/books.
  function nearestRef(bible, ref) {
    if (!bible || !bible.total) return null;
    var bi = Math.min(Math.max(ref.book, 0), bible.books.length - 1);
    for (var db = 0; db < bible.books.length; db++) {
      var candidates = db === 0 ? [bi] : [bi - db, bi + db];
      for (var c = 0; c < candidates.length; c++) {
        var b = candidates[c];
        if (b < 0 || b >= bible.books.length) continue;
        var chapters = bible.books[b].chapters;
        if (!chapters.length) continue;
        var ci0 = Math.min(Math.max(ref.chapter, 0), chapters.length - 1);
        for (var dc = 0; dc < chapters.length; dc++) {
          var chIdx = dc === 0 ? [ci0] : [ci0 - dc, ci0 + dc];
          for (var k = 0; k < chIdx.length; k++) {
            var ci = chIdx[k];
            if (ci < 0 || ci >= chapters.length) continue;
            var ch = chapters[ci];
            var vi0 = Math.min(Math.max(ref.verse, 0), Math.max(ch.length - 1, 0));
            for (var dv = 0; dv < ch.length; dv++) {
              if (ch[vi0 - dv]) return { book: b, chapter: ci, verse: vi0 - dv };
              if (ch[vi0 + dv]) return { book: b, chapter: ci, verse: vi0 + dv };
            }
          }
        }
      }
    }
    return refAt(bible, 0);
  }

  /* ---------- artworks ---------- */
  function normaliseArtworks(data) {
    var list = Array.isArray(data) ? data
      : (data && (data.artworks || data.items || data.images || data.works)) || [];
    return list.map(function (a) {
      if (!a || typeof a !== 'object') return null;
      var file = a.local_file || a.localFile || a.file || a.path || a.src ||
        a.filename || a.image || a.url;
      if (!file || /^https?:\/\//i.test(file)) return null; // local files only
      if (file.indexOf('/') === -1) file = 'artworks/' + file;
      var brightness = (a.brightness != null ? a.brightness
        : (a.luminance != null ? a.luminance : a.mean_brightness));
      if (typeof brightness === 'string') { // e.g. "dark" / "medium" / "bright"
        brightness = { dark: 0.22, dim: 0.35, medium: 0.5, mid: 0.5,
                       light: 0.72, bright: 0.85 }[brightness.trim().toLowerCase()];
      }
      if (typeof brightness === 'number' && brightness > 1) brightness = brightness / 255;
      // catalogue dates can be verbose ("from 1516 until 1520 date QS:P571,…"):
      // show just the first year, keeping a leading "c." when present.
      var year = a.year || '';
      if (!year && a.date) {
        var ym = String(a.date).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
        if (ym) year = (/^\s*(c\.|ca\.|circa)/i.test(a.date) ? 'c. ' : '') + ym[1];
      }
      return {
        id: String(a.id || file),
        file: file,
        title: String(a.title || a.name || ''),
        artist: String(a.artist || a.author || a.creator || ''),
        year: year,
        safeRegion: a.safe_region != null ? a.safe_region : a.safeRegion,
        brightness: (typeof brightness === 'number' && isFinite(brightness))
          ? Math.min(1, Math.max(0, brightness)) : null,
        dominant: a.dominant_color || a.dominantColor || a.dominant || a.color || null,
        license: String(a.license || ''), source: String(a.institution || ''),
        sourceUrl: String(a.source_page || ''), yearNum: (function () {
          var m = String(a.date || a.year || '').match(/\b(1[0-9]{3}|20[0-9]{2}|[0-9]{3})\b/);
          return m ? parseInt(m[1], 10) : null; })()
      };
    }).filter(Boolean);
  }
  function dominantRGB(d) {
    if (Array.isArray(d) && d.length >= 3) return d.slice(0, 3).map(Number);
    if (typeof d === 'string') {
      var hex = d.trim().match(/^#?([0-9a-f]{6})$/i);
      if (hex) { var n = parseInt(hex[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
      var rgb = d.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
      if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
    }
    if (d && typeof d === 'object' && d.r != null) return [+d.r, +d.g, +d.b];
    return null;
  }
  function placementClass(safe) {
    var s = '';
    if (typeof safe === 'string') s = safe.toLowerCase();
    else if (safe && typeof safe === 'object') {
      if (typeof safe.x === 'number' || typeof safe.y === 'number') {
        // centre of the safe box decides the side the card sits on
        var cx = (safe.x || 0) + (safe.w || safe.width || 0) / 2;
        var cy = (safe.y || 0) + (safe.h || safe.height || 0) / 2;
        if (cx > 1 || cy > 1) { cx /= 100; cy /= 100; } // percentages
        s = (cy < 0.38 ? 'top' : cy > 0.62 ? 'bottom' : '') +
            (cx < 0.38 ? '-left' : cx > 0.62 ? '-right' : '');
        s = s.replace(/^-/, '');
      } else {
        s = [safe.vertical || safe.v || '', safe.horizontal || safe.h || '']
          .join('-').toLowerCase();
      }
    }
    s = s.replace(/[\s_]+/g, '-').replace(/^-+|-+$/g, '');
    var known = ['left', 'right', 'top', 'bottom', 'top-left', 'top-right',
                 'bottom-left', 'bottom-right', 'center', 'centre'];
    if (known.indexOf(s) === -1) {
      if (/left/.test(s)) s = 'left';
      else if (/right/.test(s)) s = 'right';
      else if (/top/.test(s)) s = 'top';
      else if (/bottom/.test(s)) s = 'bottom';
      else s = 'center';
    }
    return (s === 'center' || s === 'centre') ? '' : 'place-' + s;
  }
  function adaptToArtwork(art) {
    var root = document.documentElement.style;
    var b = art && art.brightness != null ? art.brightness : 0.45;
    // brighter painting → deeper scrim + denser translucent card
    root.setProperty('--scrim-opacity', (0.16 + b * 0.44).toFixed(3));
    root.setProperty('--glass-bg', 'rgba(12,14,20,' + (0.34 + b * 0.26).toFixed(3) + ')');
    var rgb = art && dominantRGB(art.dominant);
    root.setProperty('--glass-tint', rgb
      ? 'rgba(' + rgb.join(',') + ',0.14)' : 'transparent');
  }
  function showArtwork(art) {
    state.currentArt = art;
    adaptToArtwork(art);
    els.layout.className = 'layout' + (art ? ' ' + placementClass(art.safeRegion) : '');
    if (!art) { els.attribution.hidden = true; return; }
    var img = new Image();
    img.onload = function () {
      var next = els.artLayers[1 - state.layer], prev = els.artLayers[state.layer];
      next.style.backgroundImage = 'url("' + art.file.replace(/"/g, '%22') + '")';
      next.classList.remove('is-zooming'); void next.offsetWidth; // restart zoom
      next.classList.add('is-visible', 'is-zooming');
      prev.classList.remove('is-visible');
      state.layer = 1 - state.layer;
    };
    img.onerror = function () {
      if (art.live) { var local = pickLocalArtwork(); if (local) showArtwork(local); }
    };
    img.src = art.file;
    els.artTitle.textContent = art.title;
    els.artArtist.textContent = [art.artist, art.year].filter(Boolean).join(' · ');
    if (els.artSource) {
      els.artSource.textContent = [art.source, art.license].filter(Boolean).join(' · ');
      els.artSource.title = art.sourceUrl || '';
    }
    els.attribution.hidden = !(art.title || art.artist);
  }
  function pickArtwork() {
    if (!state.artworks.length) return null;
    var recent = lsGet(LS.art, []);
    var pool = state.artworks.filter(function (a) { return recent.indexOf(a.id) === -1; });
    if (!pool.length) pool = state.artworks;
    var art = pool[randInt(pool.length)];
    recent = [art.id].concat(recent.filter(function (id) { return id !== art.id; }))
      .slice(0, RECENT_ART);
    lsSet(LS.art, recent);
    return art;
  }

  function pickLocalArtwork() {
    if (!state.artworks.length) return null;
    var era = window.VerbumAPI && VerbumAPI.eraById(state.era);
    var pool = state.artworks;
    if (era && era.id !== 'all') {
      var inEra = pool.filter(function (a) {
        return a.yearNum != null && a.yearNum >= era.from && a.yearNum <= era.to;
      });
      if (inEra.length) pool = inEra;
    }
    var recent = lsGet(LS.art, []);
    var fresh = pool.filter(function (a) { return recent.indexOf(a.id) === -1; });
    if (fresh.length) pool = fresh;
    var art = pool[randInt(pool.length)];
    lsSet(LS.art, [art.id].concat(recent.filter(function (id) { return id !== art.id; }))
      .slice(0, RECENT_ART));
    return art;
  }
  /* Live API artwork first (rotating museum sources); local bundle is the
     instant placeholder and the offline/error fallback. */
  function refreshArtwork() {
    var seq = ++state.artSeq;
    var local = pickLocalArtwork();
    if (local) showArtwork(local);
    if (!window.VerbumAPI || !navigator.onLine) return;
    VerbumAPI.fetchArtwork(state.era).then(function (art) {
      if (seq === state.artSeq && art) showArtwork(art);
    }).catch(function () { /* keep local artwork */ });
  }

  /* ---------- original-language text (always shown first) ---------- */
  var CANON = ['GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA',
    '1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG',
    'ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM',
    'HAB','ZEP','HAG','ZEC','MAL','MAT','MRK','LUK','JHN','ACT','ROM','1CO',
    '2CO','GAL','EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB',
    'JAS','1PE','2PE','1JN','2JN','3JN','JUD','REV'];
  var ORIGINAL_UI = {
    fa:  { ot: 'متن اصلی · عبری', nt: 'متن اصلی · یونانی',
           missing: 'متن اصلی الان در دسترس نیست؛ فقط ترجمه نشان داده می‌شود.' },
    en:  { ot: 'Original · Hebrew', nt: 'Original · Greek',
           missing: 'Original text unavailable right now — showing the translation only.' },
    hy:  { ot: 'Բնագիր · եբրայերեն', nt: 'Բնագիր · հունարեն',
           missing: 'Բնագիրը հիմա հասանելի չէ․ ցուցադրվում է միայն թարգմանությունը։' },
    ar:  { ot: 'النص الأصلي · العبرية', nt: 'النص الأصلي · اليونانية',
           missing: 'النص الأصلي غير متاح الآن؛ تُعرض الترجمة فقط.' },
    tr:  { ot: 'Orijinal · İbranice', nt: 'Orijinal · Yunanca',
           missing: 'Orijinal metin şu an kullanılamıyor; yalnızca çeviri gösteriliyor.' },
    syc: { ot: 'Original · Hebrew', nt: 'Original · Greek',
           missing: 'Original text unavailable right now — showing the translation only.' }
  };
  function originalUI() { return ORIGINAL_UI[state.lang] || ORIGINAL_UI.en; }
  function bookIdFor(ref) {
    var book = state.bible && state.bible.books[ref.book];
    if (book && CANON.indexOf(book.id) !== -1) return book.id;
    // NT-only datasets (27 books) start at Matthew.
    var offset = (state.bible && state.bible.books.length === 27) ? 39 : 0;
    return CANON[ref.book + offset] || null;
  }
  function showOriginalMissing() {
    els.originalVerse.hidden = true;
    els.originalNote.textContent = originalUI().missing;
    els.originalNote.hidden = false;
    els.card.classList.remove('has-original');
  }
  /* Fetch and show the original (Hebrew OT / Greek NT) above the
     translation. Placeholder first so the order never flips; on any
     failure the translation stands alone with an honest note. */
  function loadOriginal(bookId, chapter, verse) {
    var seq = ++state.originalSeq;
    var ui = originalUI();
    var isOT = CANON.indexOf(bookId) !== -1 && CANON.indexOf(bookId) < 39;
    els.originalLabel.textContent = isOT ? ui.ot : ui.nt;
    els.originalLabel.setAttribute('lang', state.lang || 'en');
    els.originalLabel.setAttribute('dir',
      (state.registry[state.lang] || {}).dir || (LANGS[state.lang] || {}).dir || 'ltr');
    els.originalNote.hidden = true;
    els.originalVerse.hidden = false;
    els.originalVerse.setAttribute('lang', isOT ? 'hbo' : 'grc');
    els.originalVerse.setAttribute('dir', isOT ? 'rtl' : 'ltr');
    els.originalVerse.className = 'verse verse--original';
    els.originalText.textContent = '…';
    els.card.classList.add('has-original');
    if (!bookId || !window.VerbumAPI || !VerbumAPI.fetchOriginalVerse) {
      showOriginalMissing(); return;
    }
    VerbumAPI.fetchOriginalVerse(bookId, chapter, verse).then(function (o) {
      if (seq !== state.originalSeq) return; // a newer verse won
      els.originalVerse.setAttribute('lang', o.lang);
      els.originalVerse.setAttribute('dir', o.dir);
      els.originalVerse.className = 'verse verse--original' +
        (o.text.length > 300 ? ' len-xlong' : o.text.length > 150 ? ' len-long' : '');
      els.originalText.textContent = o.text;
      els.originalLabel.textContent =
        (o.testament === 'ot' ? ui.ot : ui.nt) + ' · ' + o.source;
      els.originalNote.hidden = true;
      els.originalVerse.hidden = false;
    }).catch(function () {
      if (seq === state.originalSeq) showOriginalMissing();
    });
  }

  /* ---------- verse rendering ---------- */
  function localNum(n) {
    try { return new Intl.NumberFormat(state.lang === 'syc' ? 'en' : state.lang).format(n); }
    catch (e) { return String(n); }
  }
  function render(ref) {
    var bible = state.bible, text = textAt(bible, ref);
    var book = bible.books[ref.book];
    state.current = ref;
    var dir = (state.registry[state.lang] || {}).dir || LANGS[state.lang].dir;
    els.verse.setAttribute('lang', state.lang);
    els.verse.setAttribute('dir', dir);
    els.verse.className = 'verse' +
      (text.length > 340 ? ' len-xlong' : text.length > 170 ? ' len-long' : '');
    els.verseText.textContent = text;
    state.currentText = text;
    els.translationLabel.textContent =
      (state.registry[state.lang] || {}).native || LANGS[state.lang].native;
    els.translationLabel.setAttribute('lang', state.lang);
    els.translationLabel.setAttribute('dir', dir);
    loadOriginal(bookIdFor(ref), ref.chapter + 1, ref.verse + 1);
    els.reference.setAttribute('lang', state.lang);
    els.reference.setAttribute('dir', dir);
    els.reference.textContent = book.name + ' ' +
      localNum(ref.chapter + 1) + ':' + localNum(ref.verse + 1);
    document.title = 'VERBUM — ' + book.name + ' ' + (ref.chapter + 1) + ':' + (ref.verse + 1);
    // Deliberately no verse in the URL/storage to restore: every
    // refresh must open on a brand-new random verse and artwork.
  }
  function fadeSwap(fn) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return; }
    els.card.classList.add('is-changing');
    setTimeout(function () { fn(); els.card.classList.remove('is-changing'); }, 220);
  }
  function rememberVerse(ref) {
    var key = ref.book + '.' + ref.chapter + '.' + ref.verse;
    var recent = lsGet(LS.verses, []).filter(function (k) { return k !== key; });
    recent.unshift(key);
    lsSet(LS.verses, recent.slice(0, RECENT_VERSES));
  }
  function pickVerse() {
    var bible = state.bible;
    var recent = lsGet(LS.verses, []);
    for (var attempt = 0; attempt < 24; attempt++) {
      var ref = refAt(bible, randInt(bible.total));
      var key = ref.book + '.' + ref.chapter + '.' + ref.verse;
      if (recent.indexOf(key) === -1 || bible.total <= RECENT_VERSES) return ref;
    }
    return refAt(bible, randInt(bible.total)); // history nearly covers the canon
  }
  function newVerseAndArtwork() {
    if (state.busy || !state.bible || !state.bible.total) return;
    stopSpeaking();
    state.liveVerse = null;
    var ref = pickVerse(), art = state.currentArt;
    rememberVerse(ref);
    state.history = state.history.slice(0, state.historyPos + 1);
    state.history.push({ ref: ref, artId: art && art.id });
    state.historyPos = state.history.length - 1;
    fadeSwap(function () { render(ref); });
    refreshArtwork();
  }
  function goHistory(delta) {
    var pos = state.historyPos + delta;
    if (pos < 0 || pos >= state.history.length || !state.bible) return;
    state.historyPos = pos;
    var entry = state.history[pos];
    var ref = nearestRef(state.bible, entry.ref) || entry.ref;
    fadeSwap(function () { render(ref); });
    var art = state.artworks.filter(function (a) { return a.id === entry.artId; })[0];
    if (art) showArtwork(art);
  }

  /* ---------- language loading / switching ---------- */
  function loadBible(code) {
    if (state.bibleCache[code]) return Promise.resolve(state.bibleCache[code]);
    var files = state.registry[code].files || [state.registry[code].file];
    return Promise.all(files.map(fetchJSON)).then(function (parts) {
      var data = parts.length === 1 ? parts[0]
        : { books: parts.reduce(function (acc, p) { return acc.concat(p.books || []); }, []) };
      var bible = normaliseBible(data);
      if (!bible.total) throw new Error('No verses found in ' + state.registry[code].file);
      state.bibleCache[code] = bible;
      return bible;
    });
  }
  function switchLanguage(code, keepRef) {
    if (!state.registry[code] || state.busy) return Promise.resolve();
    stopSpeaking(); state.liveVerse = null;
    state.busy = true;
    setStatus('');
    return loadBible(code).then(function (bible) {
      state.lang = code; state.bible = bible;
      lsSet(LS.lang, code);
      els.select.value = code;
      var ref = (keepRef && state.current)
        ? nearestRef(bible, state.current)
        : pickVerse();
      if (!keepRef) {
        rememberVerse(ref);
        state.history = [{ ref: ref, artId: state.currentArt && state.currentArt.id }];
        state.historyPos = 0;
      }
      render(ref);
    }).catch(function (err) {
      setStatus('Could not load this language (' + err.message + ').');
    }).then(function () { state.busy = false; });
  }


  /* ---------- read aloud (Web Speech API) ---------- */
  var SPEECH_LANG = { fa: 'fa-IR', en: 'en-US', ar: 'ar-SA', hy: 'hy-AM',
                      tr: 'tr-TR', syc: 'syc' };
  function stopSpeaking() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    state.speaking = false;
  }
  function speakVerse() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setStatus('Read-aloud is not supported in this browser.');
      return;
    }
    if (state.speaking) { stopSpeaking(); return; }
    var text = (state.liveVerse && state.liveVerse.text) || state.currentText ||
               els.verseText.textContent;
    if (!text) return;
    var lang = (state.liveVerse && state.liveVerse.speechLang) ||
               SPEECH_LANG[state.lang] || 'en-US';
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = 0.92;
    var voices = speechSynthesis.getVoices() || [];
    var match = voices.filter(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf(lang.slice(0, 2).toLowerCase()) === 0;
    })[0];
    if (match) utter.voice = match;
    utter.onend = utter.onerror = function () { stopSpeaking(); };
    state.speaking = true;
    speechSynthesis.cancel();
    speechSynthesis.speak(utter);
  }

  /* ---------- era time-travel ---------- */
  function setEra(index) {
    if (!window.VerbumAPI) return;
    var era = VerbumAPI.ERAS[Math.max(0, Math.min(VerbumAPI.ERAS.length - 1, index))];
    state.era = era.id;
    els.eraRange.value = String(VerbumAPI.ERAS.indexOf(era));
    els.eraName.textContent = era.label;
    refreshArtwork();
  }

  /* ---------- library panel ---------- */
  function renderLiveVerse(v, speechLang) {
    stopSpeaking();
    state.liveVerse = { text: v.text, speechLang: speechLang || 'en-US' };
    els.verse.setAttribute('lang', 'en');
    els.verse.setAttribute('dir', v.dir || 'ltr');
    els.verse.className = 'verse' +
      (v.text.length > 340 ? ' len-xlong' : v.text.length > 170 ? ' len-long' : '');
    els.verseText.textContent = v.text;
    state.currentText = v.text;
    els.translationLabel.textContent = v.translation || '';
    els.translationLabel.setAttribute('dir', v.dir || 'ltr');
    if (v.bookId && v.chapter && v.verse) loadOriginal(v.bookId, v.chapter, v.verse);
    else { state.originalSeq++; showOriginalMissing(); }
    els.reference.setAttribute('dir', v.dir || 'ltr');
    els.reference.textContent = v.reference +
      (v.translation ? ' · ' + v.translation : '');
    document.title = 'VERBUM — ' + v.reference;
    els.library.hidden = true;
  }
  function loadLibrary(page) {
    if (!window.VerbumAPI) return;
    state.libPage = Math.max(1, page || 1);
    els.libStatus.textContent = 'Loading…';
    els.libList.innerHTML = '';
    VerbumAPI.fetchLibrary(els.libSource.value, els.libCategory.value,
                           els.libQuery.value.trim(), state.libPage)
      .then(function (res) {
        state.libHasNext = !!res.hasNext;
        els.libPage.textContent = String(state.libPage);
        els.libPrev.disabled = state.libPage <= 1;
        els.libNext.disabled = !state.libHasNext;
        els.libStatus.textContent = res.total
          ? res.total.toLocaleString() + ' results · page ' + state.libPage
          : 'No results.';
        res.items.forEach(function (item) {
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.href = item.url || '#'; a.target = '_blank'; a.rel = 'noopener noreferrer';
          a.textContent = item.title || 'Untitled';
          li.appendChild(a);
          var meta = [item.author, item.year, item.source, item.note]
            .filter(Boolean).join(' · ');
          if (meta) {
            var span = document.createElement('span');
            span.className = 'library-meta'; span.textContent = meta;
            li.appendChild(span);
          }
          if (item.translationId || item.bibleApiId) {
            var btn = document.createElement('button');
            btn.type = 'button'; btn.className = 'btn library-read';
            btn.textContent = 'Read a verse';
            btn.addEventListener('click', function () {
              btn.disabled = true; btn.textContent = 'Loading…';
              var promise = item.translationId
                ? VerbumAPI.fetchLiveVerse(item.translationId)
                : VerbumAPI.fetchBibleApiVerse(item.bibleApiId);
              promise.then(function (v) { renderLiveVerse(v); })
                .catch(function (err) {
                  btn.disabled = false; btn.textContent = 'Read a verse';
                  els.libStatus.textContent = 'Could not load verse: ' + err.message;
                });
            });
            li.appendChild(btn);
          }
          els.libList.appendChild(li);
        });
      })
      .catch(function (err) {
        els.libStatus.textContent = 'Library source unavailable (' + err.message +
          '). Try another source.';
        els.libPrev.disabled = state.libPage <= 1;
        els.libNext.disabled = true;
      });
  }
  function toggleLibrary(open) {
    var show = (typeof open === 'boolean') ? open : els.library.hidden;
    els.library.hidden = !show;
    if (show && !els.libList.children.length) loadLibrary(1);
    if (show) els.libQuery.focus();
  }
  function initLibrary() {
    if (window.VerbumAPI) {
      VerbumAPI.CATEGORIES.forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.id; opt.textContent = c.label;
        els.libCategory.appendChild(opt);
      });
    }
    els.libraryClose.addEventListener('click', function () { toggleLibrary(false); });
    els.libSearch.addEventListener('click', function () { loadLibrary(1); });
    els.libQuery.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') loadLibrary(1);
    });
    els.libSource.addEventListener('change', function () { loadLibrary(1); });
    els.libCategory.addEventListener('change', function () { loadLibrary(1); });
    els.libPrev.addEventListener('click', function () { loadLibrary(state.libPage - 1); });
    els.libNext.addEventListener('click', function () { loadLibrary(state.libPage + 1); });
  }

  /* ---------- time + weather theme ---------- */
  function applyTheme() {
    if (!window.VerbumAPI) return;
    document.body.dataset.period = VerbumAPI.periodForHour(new Date().getHours());
    if (els.weatherNote) els.weatherNote.textContent = document.body.dataset.period;
    VerbumAPI.fetchWeatherTheme().then(function (t) {
      document.body.dataset.period = t.period;
      document.body.dataset.weather = t.weather;
      if (els.weatherNote) {
        els.weatherNote.textContent = [t.period, t.weather,
          (t.temp != null ? t.temp + '°C' : ''), t.place].filter(Boolean).join(' · ');
      }
    }).catch(function () { /* local-time theme already applied */ });
  }

  /* ---------- init ---------- */
  function init() {
    // Strip any legacy verse hash so a refresh can never restore it.
    if (location.hash) {
      try { history.replaceState(null, '', location.pathname + location.search); }
      catch (e) { /* file:// */ }
    }
    // Artwork first, so something beautiful is on screen while text loads.
    var artPromise = fetchJSON('artworks/manifest.json')
      .then(function (data) {
        state.artworks = normaliseArtworks(data);
        refreshArtwork();
      })
      .catch(function () { adaptToArtwork(null); }); // gradient fallback

    fetchJSON('bible/registry.json').then(function (data) {
      state.registry = normaliseRegistry(data);
      var codes = Object.keys(state.registry);
      if (!codes.length) throw new Error('registry lists no known languages');
      Array.prototype.forEach.call(els.select.options, function (opt) {
        opt.disabled = !state.registry[opt.value];
        if (state.registry[opt.value]) opt.textContent = state.registry[opt.value].native;
      });
      var saved = lsGet(LS.lang, null); // language preference only, never the verse
      var initial = (saved && state.registry[saved]) ? saved
        : (state.registry.fa ? 'fa' : codes[0]);
      // switchLanguage(..., false) draws a fresh random verse (the
      // recent-verse list keeps it different from the last 50 shown),
      // and refreshArtwork() above already drew fresh artwork.
      return artPromise.then(function () {
        return switchLanguage(initial, false);
      });
    }).catch(function (err) {
      els.verseText.textContent = 'The text is not here yet.';
      els.reference.textContent = '';
      setStatus('Waiting for bible/registry.json — ' + err.message);
    });

    window.addEventListener('pageshow', function (e) {
      if (e.persisted && state.bible && state.bible.total) newVerseAndArtwork();
    });
    els.select.addEventListener('change', function () {
      switchLanguage(els.select.value, true); // preserve the reference
    });
    if (window.speechSynthesis && speechSynthesis.getVoices) speechSynthesis.getVoices();
    var eraTimer = null;
    els.eraRange.addEventListener('input', function () {
      var idx = parseInt(els.eraRange.value, 10);
      if (window.VerbumAPI) els.eraName.textContent = VerbumAPI.ERAS[idx].label;
      clearTimeout(eraTimer);
      eraTimer = setTimeout(function () { setEra(idx); }, 350);
    });
    initLibrary();
    applyTheme();
    setInterval(applyTheme, 30 * 60 * 1000);
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space' || e.key === 'Enter') {
        if (tag === 'BUTTON') return; // let the focused button do its job
        e.preventDefault(); newVerseAndArtwork();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (state.historyPos < state.history.length - 1) goHistory(1);
        else newVerseAndArtwork();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault(); goHistory(-1);
      } else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if (e.key === 'l' || e.key === 'L') toggleLibrary();
      else if (e.key === 's' || e.key === 'S') speakVerse();
      else if (e.key === 'Escape') toggleLibrary(false);
    });
    // tap / click on the artwork (not the card or controls) → new verse
    $('stage').addEventListener('click', function (e) {
      if (e.target.closest &&
          !e.target.closest('.card,.masthead,.library,.era-bar,.attribution')) {
        newVerseAndArtwork();
      }
    });

    // No service worker anymore: the old caching worker served stale
    // pages. Delete every cache and unregister any worker; if a worker
    // from before is still registered, swap in the self-destroying
    // sw.js once so it clears itself and reloads open pages fresh.
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      if ('caches' in window) {
        caches.keys().then(function (keys) {
          keys.forEach(function (key) { caches.delete(key); });
        }).catch(function () {});
      }
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        var destroyed = false;
        try { destroyed = localStorage.getItem('verbum-sw-destroyed') === '1'; } catch (e) {}
        if (regs.length && !destroyed) {
          try { localStorage.setItem('verbum-sw-destroyed', '1'); } catch (e) {}
          return navigator.serviceWorker.register('sw.js?v=10', { updateViaCache: 'none' });
        }
        regs.forEach(function (reg) { reg.unregister().catch(function () {}); });
        return null;
      }).catch(function () { /* cleanup is best effort */ });
    }
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(function () {});
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

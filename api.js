'use strict';
/* VERBUM live API layer (added at the owner's request, 2027-01-01).
 * Images and books are fetched live from public museum / library APIs so
 * new material arrives without uploading files; the bundled local artworks
 * and scripture datasets remain as offline fallback.
 * Only public-domain / CC0 image sources are used, with attribution. */
(function () {
  var TIMEOUT = 9000;

  function fetchJSON(url, opts) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, TIMEOUT);
    var init = { credentials: 'omit', headers: { 'Accept': 'application/json' } };
    if (ctrl) init.signal = ctrl.signal;
    if (opts) for (var k in opts) init[k] = opts[k];
    return fetch(url, init).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error(url.split('/')[2] + ' HTTP ' + r.status);
      return r.json();
    }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function stripHTML(s) {
    var d = document.createElement('div');
    d.innerHTML = String(s || '');
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function yearOf(s) {
    var m = String(s || '').match(/-?\b(1[0-9]{3}|20[0-9]{2}|[0-9]{3})\b/);
    return m ? parseInt(m[1], 10) : null;
  }

  /* ---------------- eras (art time-travel) ---------------- */
  var ERAS = [
    { id: 'all',        label: 'All eras',        fa: 'همه دوران‌ها', from: -10000, to: 2100 },
    { id: 'early',      label: 'Early Christian', fa: 'مسیحیت آغازین', from: 1,    to: 600,
      terms: ['early christian mosaic', 'catacomb painting', 'coptic icon', 'early christian sarcophagus', 'ravenna mosaic'] },
    { id: 'byzantine',  label: 'Byzantine',       fa: 'بیزانسی',       from: 600,  to: 1200,
      terms: ['byzantine icon', 'byzantine mosaic', 'christ pantocrator', 'theotokos icon', 'byzantine manuscript'] },
    { id: 'medieval',   label: 'Medieval',        fa: 'قرون وسطی',     from: 1200, to: 1400,
      terms: ['medieval illuminated manuscript', 'gothic altarpiece', 'medieval fresco christ', 'book of hours miniature', 'armenian illuminated manuscript'] },
    { id: 'gothic',     label: 'Gothic',          fa: 'گوتیک',         from: 1400, to: 1500,
      terms: ['gothic stained glass', 'late gothic altarpiece', 'giotto fresco', 'fra angelico', 'early netherlandish painting'] },
    { id: 'renaissance',label: 'Renaissance',     fa: 'رنسانس',        from: 1500, to: 1600,
      terms: ['raphael painting', 'michelangelo sistine', 'botticelli madonna', 'titian religious painting', 'durer engraving christ', 'el greco christ'] },
    { id: 'baroque',    label: 'Baroque',         fa: 'باروک',         from: 1600, to: 1750,
      terms: ['caravaggio painting', 'rembrandt biblical', 'rubens altarpiece', 'baroque religious painting', 'poussin biblical'] },
    { id: 'modern',     label: 'Modern',          fa: 'مدرن',          from: 1750, to: 2100,
      terms: ['christ painting 19th century', 'religious painting', 'madonna painting', 'biblical scene painting', 'stained glass church'] }
  ];
  var GENERAL_TERMS = ['christ', 'madonna and child', 'crucifixion', 'annunciation',
    'resurrection christ', 'saint painting', 'biblical scene', 'altarpiece',
    'nativity painting', 'last supper', 'angel painting', 'icon christ',
    'illuminated manuscript gospel', 'stained glass saint', 'fresco church'];
  function eraById(id) {
    for (var i = 0; i < ERAS.length; i++) if (ERAS[i].id === id) return ERAS[i];
    return ERAS[0];
  }
  function inEra(year, era) {
    if (!era || era.id === 'all' || year == null) return true;
    return year >= era.from && year <= era.to;
  }
  function termFor(era) {
    return (era && era.terms && Math.random() < 0.85) ? pick(era.terms) : pick(GENERAL_TERMS);
  }

  /* ---------------- image sources ---------------- */
  function fromMet(era) {
    var q = encodeURIComponent(termFor(era));
    return fetchJSON('https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=' + q)
      .then(function (d) {
        var ids = shuffle(d.objectIDs || []).slice(0, 6);
        if (!ids.length) throw new Error('met empty');
        var tryId = function (i) {
          if (i >= ids.length) throw new Error('met no public image');
          return fetchJSON('https://collectionapi.metmuseum.org/public/collection/v1/objects/' + ids[i])
            .then(function (o) {
              var img = o.primaryImageSmall || o.primaryImage;
              var year = yearOf(o.objectDate);
              if (!o.isPublicDomain || !img || !inEra(year, era)) return tryId(i + 1);
              return { id: 'met-' + o.objectID, file: img, title: o.title || '',
                artist: o.artistDisplayName || o.culture || '', year: o.objectDate || '',
                source: 'The Met', license: 'CC0', sourceUrl: o.objectURL || '',
                brightness: null, dominant: null, safeRegion: 'center', live: true };
            }, function () { return tryId(i + 1); });
        };
        return tryId(0);
      });
  }
  function fromCommons(era) {
    var q = encodeURIComponent(termFor(era) + ' filetype:bitmap');
    var offset = Math.floor(Math.random() * 40);
    var url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search' +
      '&gsrsearch=' + q + '&gsrnamespace=6&gsrlimit=20&gsroffset=' + offset +
      '&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=1600&format=json&origin=*';
    return fetchJSON(url).then(function (d) {
      var pages = shuffle(Object.keys((d.query && d.query.pages) || {})
        .map(function (k) { return d.query.pages[k]; }));
      for (var i = 0; i < pages.length; i++) {
        var p = pages[i], info = p.imageinfo && p.imageinfo[0];
        if (!info || !info.thumburl) continue;
        var meta = info.extmetadata || {};
        var lic = ((meta.LicenseShortName || {}).value || '').toLowerCase();
        if (lic.indexOf('public domain') === -1 && lic.indexOf('cc0') === -1) continue;
        var date = stripHTML((meta.DateTimeOriginal || {}).value || '');
        var year = yearOf(date);
        if (!inEra(year, era)) continue;
        return { id: 'commons-' + p.pageid, file: info.thumburl,
          title: p.title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
          artist: stripHTML((meta.Artist || {}).value || ''), year: date.slice(0, 40),
          source: 'Wikimedia Commons', license: stripHTML((meta.LicenseShortName || {}).value),
          sourceUrl: info.descriptionurl || '', brightness: null, dominant: null,
          safeRegion: 'center', live: true };
      }
      throw new Error('commons no PD image');
    });
  }
  function fromOpenverse(era) {
    var page = 1 + Math.floor(Math.random() * 10);
    var url = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(termFor(era)) +
      '&license=cc0,pdm&page_size=20&page=' + page;
    return fetchJSON(url).then(function (d) {
      var results = shuffle(d.results || []);
      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        var img = r.thumbnail || r.url;
        if (!img) continue;
        return { id: 'openverse-' + r.id, file: img, title: r.title || '',
          artist: r.creator || '', year: '', source: 'Openverse',
          license: (r.license || '').toUpperCase(), sourceUrl: r.foreign_landing_url || '',
          brightness: null, dominant: null, safeRegion: 'center', live: true };
      }
      throw new Error('openverse empty');
    });
  }
  function fromAIC(era) {
    var page = 1 + Math.floor(Math.random() * 8);
    var url = 'https://api.artic.edu/api/v1/artworks/search?q=' + encodeURIComponent(termFor(era)) +
      '&query%5Bterm%5D%5Bis_public_domain%5D=true' +
      '&fields=id,title,artist_title,image_id,is_public_domain,date_start,date_display' +
      '&limit=20&page=' + page;
    return fetchJSON(url).then(function (d) {
      var rows = shuffle(d.data || []);
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!r.is_public_domain || !r.image_id || !inEra(r.date_start, era)) continue;
        return { id: 'aic-' + r.id,
          file: 'https://www.artic.edu/iiif/2/' + r.image_id + '/full/1200,/0/default.jpg',
          title: r.title || '', artist: r.artist_title || '', year: r.date_display || '',
          source: 'Art Institute of Chicago', license: 'Public Domain',
          sourceUrl: 'https://www.artic.edu/artworks/' + r.id,
          brightness: null, dominant: null, safeRegion: 'center', live: true };
      }
      throw new Error('aic empty');
    });
  }
  function fromCleveland(era) {
    var skip = Math.floor(Math.random() * 200);
    var url = 'https://openaccess-api.clevelandart.org/api/artworks/?q=' +
      encodeURIComponent(termFor(era)) + '&has_image=1&cc0=1&limit=20&skip=' + skip +
      '&fields=accession_number,title,creators,creation_date,images,url,share_license_status';
    return fetchJSON(url).then(function (d) {
      var rows = shuffle(d.data || []);
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var img = r.images && ((r.images.web && r.images.web.url) ||
                               (r.images.print && r.images.print.url));
        var year = yearOf(r.creation_date);
        if (!img || !inEra(year, era)) continue;
        var creator = (r.creators && r.creators[0] && r.creators[0].description) || '';
        return { id: 'cma-' + r.accession_number, file: img, title: r.title || '',
          artist: creator, year: r.creation_date || '',
          source: 'Cleveland Museum of Art', license: 'CC0',
          sourceUrl: r.url || '', brightness: null, dominant: null,
          safeRegion: 'center', live: true };
      }
      throw new Error('cleveland empty');
    });
  }
  var IMAGE_SOURCES = [
    { name: 'met', fn: fromMet }, { name: 'commons', fn: fromCommons },
    { name: 'openverse', fn: fromOpenverse }, { name: 'aic', fn: fromAIC },
    { name: 'cleveland', fn: fromCleveland }
  ];
  var sourceCursor = Math.floor(Math.random() * IMAGE_SOURCES.length);
  /* Rotating source order; each source gets one chance, then caller falls
     back to the bundled local artworks. */
  function fetchArtwork(eraId) {
    var era = eraById(eraId);
    var order = [];
    for (var i = 0; i < IMAGE_SOURCES.length; i++) {
      order.push(IMAGE_SOURCES[(sourceCursor + i) % IMAGE_SOURCES.length]);
    }
    sourceCursor = (sourceCursor + 1) % IMAGE_SOURCES.length;
    var attempt = function (i) {
      if (i >= order.length) return Promise.reject(new Error('all image APIs failed'));
      return order[i].fn(era).catch(function () { return attempt(i + 1); });
    };
    return attempt(0);
  }

  /* ---------------- books / library ---------------- */
  var CATEGORIES = [
    { id: 'all',            label: 'All Christian books', query: 'christianity theology' },
    { id: 'translations',   label: 'Bible translations',  query: 'bible translation' },
    { id: 'apocrypha',      label: 'Apocrypha & deuterocanon', query: 'apocrypha deuterocanonical books' },
    { id: 'fathers',        label: 'Church fathers',      query: 'church fathers ante-nicene patristic' },
    { id: 'augustine',      label: 'Augustine & Aquinas', query: 'augustine aquinas confessions summa' },
    { id: 'classics',       label: 'Christian classics',  query: 'imitation of christ pilgrims progress dante milton bunyan kempis' },
    { id: 'hymnals',        label: 'Hymnals & worship',   query: 'hymnal hymns wesley worship liturgy' },
    { id: 'catechisms',     label: 'Catechisms & creeds', query: 'catechism creed confession faith' },
    { id: 'commentaries',   label: 'Commentaries',        query: 'bible commentary exegesis' },
    { id: 'theology',       label: 'Theology',            query: 'christian theology doctrine' },
    { id: 'history',        label: 'Church history',      query: 'church history christianity' },
    { id: 'devotion',       label: 'Prayer & devotion',   query: 'prayer devotion christian life' },
    { id: 'missions',       label: 'Missions & biography', query: 'missionary biography christian' }
  ];
  function categoryQuery(id, userQuery) {
    var base = '';
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) base = CATEGORIES[i].query;
    }
    return ((userQuery || '') + ' ' + base).trim() || 'christianity';
  }
  function libGutendex(q, page) {
    return fetchJSON('https://gutendex.com/books/?search=' + encodeURIComponent(q) +
      '&page=' + page).then(function (d) {
      return { total: d.count || 0, hasNext: !!d.next, items: (d.results || []).map(function (b) {
        var f = b.formats || {};
        return { title: b.title, author: (b.authors || []).map(function (a) { return a.name; }).join('; '),
          year: '', source: 'Project Gutenberg',
          url: f['text/html'] || f['text/plain; charset=utf-8'] ||
               ('https://www.gutenberg.org/ebooks/' + b.id),
          note: (b.subjects || []).slice(0, 2).join(' · ') };
      }) };
    });
  }
  function libArchive(q, page) {
    var query = '(' + q + ') AND mediatype:texts';
    var url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(query) +
      '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=date' +
      '&rows=20&page=' + page + '&output=json';
    return fetchJSON(url).then(function (d) {
      var r = d.response || {};
      return { total: r.numFound || 0, hasNext: page * 20 < (r.numFound || 0),
        items: (r.docs || []).map(function (b) {
          return { title: b.title || b.identifier,
            author: Array.isArray(b.creator) ? b.creator.join('; ') : (b.creator || ''),
            year: String(b.date || '').slice(0, 4), source: 'Internet Archive',
            url: 'https://archive.org/details/' + b.identifier, note: '' };
        }) };
    });
  }
  function libOpenLibrary(q, page) {
    var url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(q) +
      '&page=' + page + '&limit=20&fields=title,author_name,first_publish_year,key,subject';
    return fetchJSON(url).then(function (d) {
      return { total: d.numFound || 0, hasNext: page * 20 < (d.numFound || 0),
        items: (d.docs || []).map(function (b) {
          return { title: b.title, author: (b.author_name || []).join('; '),
            year: b.first_publish_year || '', source: 'Open Library',
            url: 'https://openlibrary.org' + (b.key || ''),
            note: (b.subject || []).slice(0, 2).join(' · ') };
        }) };
    });
  }
  var translationsCache = null;
  function fetchTranslations() {
    if (translationsCache) return Promise.resolve(translationsCache);
    return fetchJSON('https://bible.helloao.org/api/available_translations.json')
      .then(function (d) {
        translationsCache = (d.translations || []).map(function (t) {
          return { id: t.id, name: t.name, englishName: t.englishName || t.name,
            language: t.languageName || t.language, languageCode: t.language,
            dir: t.textDirection || 'ltr', books: t.numberOfBooks,
            apocrypha: t.numberOfApocryphalBooks || 0,
            licenseUrl: t.licenseUrl || '', website: t.website || '' };
        });
        return translationsCache;
      });
  }
  function libHelloao(q, page) {
    return fetchTranslations().then(function (all) {
      var needle = q.toLowerCase();
      var filtered = all.filter(function (t) {
        return !needle || (t.name + ' ' + t.englishName + ' ' + t.language + ' ' + t.id)
          .toLowerCase().indexOf(needle.split(' ')[0]) !== -1 ||
          q === categoryQuery('translations', '');
      });
      if (q === categoryQuery('translations', '')) filtered = all;
      var start = (page - 1) * 20;
      return { total: filtered.length, hasNext: start + 20 < filtered.length,
        items: filtered.slice(start, start + 20).map(function (t) {
          return { title: t.name + ' (' + t.id + ')', author: t.language,
            year: '', source: 'helloao Bible API', url: t.website || t.licenseUrl,
            note: t.books + ' books' + (t.apocrypha ? ' + ' + t.apocrypha + ' apocryphal' : ''),
            translationId: t.id, dir: t.dir, langName: t.language };
        }) };
    });
  }
  function libBibleApi(q, page) {
    return fetchJSON('https://bible-api.com/data').then(function (d) {
      var all = d.translations || [];
      var start = (page - 1) * 20;
      return { total: all.length, hasNext: start + 20 < all.length,
        items: all.slice(start, start + 20).map(function (t) {
          return { title: t.name + ' (' + t.identifier + ')', author: t.language,
            year: '', source: 'bible-api.com', url: t.url,
            note: t.license || '', bibleApiId: t.identifier };
        }) };
    });
  }
  var LIB_SOURCES = {
    gutendex: libGutendex, archive: libArchive, openlibrary: libOpenLibrary,
    helloao: libHelloao, bibleapi: libBibleApi
  };
  function fetchLibrary(source, categoryId, userQuery, page) {
    var fn = LIB_SOURCES[source] || libArchive;
    var q = (source === 'helloao' || source === 'bibleapi')
      ? (userQuery || categoryQuery(categoryId, ''))
      : categoryQuery(categoryId, userQuery);
    return fn(q, Math.max(1, page || 1));
  }

  /* Live verse from any helloao translation (incl. apocrypha when present). */
  function fetchLiveVerse(translationId) {
    var base = 'https://bible.helloao.org/api/' + encodeURIComponent(translationId);
    return fetchJSON(base + '/books.json').then(function (d) {
      var books = (d.books || []).concat(d.apocryphalBooks || []);
      if (!books.length) throw new Error('no books');
      var book = pick(books);
      var chapter = 1 + Math.floor(Math.random() * (book.numberOfChapters || 1));
      return fetchJSON(base + '/' + book.id + '/' + chapter + '.json').then(function (c) {
        var verses = ((c.chapter && c.chapter.content) || [])
          .filter(function (x) { return x && x.type === 'verse'; });
        if (!verses.length) throw new Error('no verses');
        var v = pick(verses);
        var text = (v.content || []).map(function (part) {
          return typeof part === 'string' ? part : (part && part.text) || '';
        }).join(' ').replace(/\s+/g, ' ').trim();
        if (!text) throw new Error('empty verse');
        return { text: text, bookId: book.id, chapter: chapter, verse: v.number,
          reference: (book.name || book.id) + ' ' + chapter + ':' + v.number,
          translation: (c.translation && c.translation.name) || translationId,
          dir: (c.translation && c.translation.textDirection) || 'ltr' };
      });
    });
  }
  function fetchBibleApiVerse(translationId) {
    // bible-api.com has no random endpoint; ask for a well-known chapter range
    // via a rotating reference pool, then pick a verse from the response.
    var refs = ['psalm+23', 'john+1', 'genesis+1', 'isaiah+40', 'matthew+5',
                'romans+8', 'ecclesiastes+3', 'proverbs+3', 'luke+15', 'revelation+21'];
    return fetchJSON('https://bible-api.com/' + pick(refs) +
      '?translation=' + encodeURIComponent(translationId || 'web')).then(function (d) {
      var v = pick(d.verses || []);
      if (!v) throw new Error('no verse');
      return { text: String(v.text || '').trim(),
        reference: v.book_name + ' ' + v.chapter + ':' + v.verse,
        translation: (d.translation_name || translationId || ''), dir: 'ltr' };
    });
  }

  /* ---------------- original-language text ----------------
     Real source texts only, both public domain (verified against
     helloao available_translations.json, 2027-01-01):
       OT  hbo_wlc  Westminster Leningrad Codex (Ancient Hebrew, PD)
       NT  grc_tis  Tischendorf Greek NT (Ancient Greek, PD)
     Never synthesised: on any failure this rejects and the UI shows
     the translation alone with an honest note. */
  var OT_BOOKS = ['GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA',
    '1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG',
    'ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM',
    'HAB','ZEP','HAG','ZEC','MAL'];
  var NT_BOOKS = ['MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL','EPH',
    'PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE','2PE',
    '1JN','2JN','3JN','JUD','REV'];
  var originalChapterCache = {};
  function fetchOriginalVerse(bookId, chapter, verse) {
    var isOT = OT_BOOKS.indexOf(bookId) !== -1;
    var isNT = NT_BOOKS.indexOf(bookId) !== -1;
    if (!isOT && !isNT) return Promise.reject(new Error('unknown book ' + bookId));
    var tid = isOT ? 'hbo_wlc' : 'grc_tis';
    // Hebrew versification differs for a few chapter boundaries
    // (verified against the API chapter verse counts):
    if (bookId === 'MAL' && chapter === 4) { chapter = 3; verse += 18; }
    else if (bookId === 'JOL' && chapter === 2 && verse >= 28) { chapter = 3; verse -= 27; }
    else if (bookId === 'JOL' && chapter === 3) { chapter = 4; }
    else if (bookId === 'JON' && chapter === 1 && verse === 17) { chapter = 2; verse = 1; }
    else if (bookId === 'JON' && chapter === 2) { verse += 1; }
    var url = 'https://bible.helloao.org/api/' + tid + '/' + bookId + '/' + chapter + '.json';
    var chapterPromise = originalChapterCache[url] ||
      (originalChapterCache[url] = fetchJSON(url).catch(function (e) {
        delete originalChapterCache[url]; throw e;
      }));
    return chapterPromise.then(function (c) {
      var verses = ((c.chapter && c.chapter.content) || [])
        .filter(function (x) { return x && x.type === 'verse' && x.number === verse; });
      if (!verses.length) throw new Error('verse not in original chapter');
      var text = (verses[0].content || []).map(function (part) {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return ''; // footnote markers / line-break objects carry no text
      }).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) throw new Error('empty original verse');
      return { text: text, testament: isOT ? 'ot' : 'nt',
        lang: isOT ? 'hbo' : 'grc', dir: isOT ? 'rtl' : 'ltr',
        source: isOT ? 'Westminster Leningrad Codex' : 'Tischendorf Greek NT',
        license: 'Public Domain', translationId: tid };
    });
  }

  /* ---------------- weather + time theme ---------------- */
  function periodForHour(h) {
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 8 && h < 17) return 'day';
    if (h >= 17 && h < 20) return 'golden';
    return 'night';
  }
  function weatherKind(code) {
    if (code == null) return 'clear';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
    if (code === 2 || code === 3 || code === 45 || code === 48) return 'cloud';
    return 'clear';
  }
  function fetchWeatherTheme() {
    var period = periodForHour(new Date().getHours());
    var fallback = { period: period, weather: 'clear', temp: null, place: 'local time' };
    var withCoords = function (lat, lon, place) {
      var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat +
        '&longitude=' + lon + '&current=temperature_2m,weather_code,is_day&timezone=auto';
      return fetchJSON(url).then(function (d) {
        var cur = d.current || {};
        return { period: period, weather: weatherKind(cur.weather_code),
          temp: (typeof cur.temperature_2m === 'number') ? Math.round(cur.temperature_2m) : null,
          place: place };
      }).catch(function () { return fallback; });
    };
    var tehran = function () { return withCoords(35.6892, 51.3890, 'Tehran'); };
    if (!navigator.geolocation) return tehran();
    var ask = function () {
      return new Promise(function (resolve) {
        var done = false;
        var finish = function (v) { if (!done) { done = true; resolve(v); } };
        try {
          navigator.geolocation.getCurrentPosition(
            function (pos) { finish(withCoords(pos.coords.latitude.toFixed(3),
                                               pos.coords.longitude.toFixed(3), 'here')); },
            function () { finish(tehran()); },
            { timeout: 4000, maximumAge: 1800000 });
        } catch (e) { finish(tehran()); }
        setTimeout(function () { finish(tehran()); }, 4500);
      });
    };
    if (navigator.permissions && navigator.permissions.query) {
      return navigator.permissions.query({ name: 'geolocation' }).then(function (p) {
        // Only use the device position when already granted; never prompt
        // uninvited — otherwise fall back to Tehran weather + local clock.
        return p.state === 'granted' ? ask() : tehran();
      }).catch(tehran);
    }
    return tehran();
  }

  window.VerbumAPI = {
    ERAS: ERAS, eraById: eraById, fetchArtwork: fetchArtwork,
    CATEGORIES: CATEGORIES, fetchLibrary: fetchLibrary,
    fetchTranslations: fetchTranslations, fetchLiveVerse: fetchLiveVerse,
    fetchBibleApiVerse: fetchBibleApiVerse, fetchOriginalVerse: fetchOriginalVerse,
    fetchWeatherTheme: fetchWeatherTheme,
    periodForHour: periodForHour
  };
})();

'use strict';
/* VERBUM service worker.
   App shell + fonts: precached. Local bible/ + artworks/: cache-first.
   Live APIs: network-first (fresh books/images), images cache-first,
   so seen material keeps working offline. */
var VERSION = 'verbum-v9';
var SHELL_CACHE = VERSION + '-shell';
var RUNTIME_CACHE = VERSION + '-runtime';

var SHELL = [
  './',
  'index.html',
  'styles.css?v=9',
  'api.js?v=9',
  'app.js?v=9',
  'manifest.webmanifest',
  'icon.svg',
  'fonts/fonts.css?v=9',
  'fonts/cormorant-garamond-400-italic-latin-ext.woff2',
  'fonts/cormorant-garamond-400-italic-latin.woff2',
  'fonts/cormorant-garamond-400-latin-ext.woff2',
  'fonts/cormorant-garamond-400-latin.woff2',
  'fonts/inter-400-latin-ext.woff2',
  'fonts/inter-400-latin.woff2',
  'fonts/noto-naskh-arabic-400-arabic.woff2',
  'fonts/noto-naskh-arabic-400-latin-ext.woff2',
  'fonts/noto-naskh-arabic-400-latin.woff2',
  'fonts/noto-sans-syriac-400-latin-ext.woff2',
  'fonts/noto-sans-syriac-400-latin.woff2',
  'fonts/noto-sans-syriac-400-syriac.woff2',
  'fonts/noto-serif-armenian-400-armenian.woff2',
  'fonts/noto-serif-armenian-400-latin-ext.woff2',
  'fonts/noto-serif-armenian-400-latin.woff2',
  'fonts/vazirmatn-400-arabic.woff2',
  'fonts/vazirmatn-400-latin-ext.woff2',
  'fonts/vazirmatn-400-latin.woff2'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) {
        // add individually so one missing file cannot sink the whole shell
        return Promise.all(SHELL.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* optional asset */ });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return (key.indexOf(VERSION) === 0) ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
     .then(function () {
       // Force open pages onto the new version immediately.
       return self.clients.matchAll({ type: 'window' }).then(function (clients) {
         clients.forEach(function (client) {
           if (client.url && client.navigate) client.navigate(client.url).catch(function () {});
         });
       });
     })
  );
});

function cacheFirst(request, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
        return response;
      });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // Live API JSON: network-first, fall back to last cached response.
    // Cross-origin artwork images: cache-first (opaque responses kept).
    if (request.destination === 'image' ||
        /\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname)) {
      event.respondWith(cacheFirst(request, RUNTIME_CACHE));
    } else {
      event.respondWith(
        fetch(request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(RUNTIME_CACHE).then(function (c) { c.put(request, copy); });
          }
          return response;
        }).catch(function () {
          return caches.match(request, { ignoreSearch: true });
        })
      );
    }
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(function () {
        return caches.match('index.html', { ignoreSearch: true });
      })
    );
    return;
  }
  var path = url.pathname;
  if (/\/(bible|artworks)\//.test(path) || /\.(?:jpe?g|png|webp|avif|gif)$/i.test(path)) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
  } else if (/\.(?:css|js|html)$/i.test(path)) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(SHELL_CACHE).then(function (c) { c.put(request, copy); });
        }
        return response;
      }).catch(function () {
        return caches.match(request, { ignoreSearch: true });
      })
    );
  } else if (/\/(fonts)\//.test(path) || /\.(?:webmanifest|svg)$/i.test(path)) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
  }
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

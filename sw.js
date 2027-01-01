'use strict';
/* VERBUM service worker.
   App shell + fonts: precached on install.
   bible/ + artworks/: runtime cache-first (large, added as they are seen),
   so a language or painting once viewed keeps working offline. */
var VERSION = 'verbum-v1';
var SHELL_CACHE = VERSION + '-shell';
var RUNTIME_CACHE = VERSION + '-runtime';

var SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'icon.svg',
  'fonts/fonts.css',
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
          return cache.add(url).catch(function () { /* optional asset */ });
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
  );
});

function cacheFirst(request, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never proxy externals

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(function () {
        return caches.match('index.html', { ignoreSearch: true });
      })
    );
    return;
  }
  var path = url.pathname;
  if (/\/(bible|artworks)\//.test(path) || /\.(?:jpe?g|png|webp|avif|gif)$/i.test(path)) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
  } else if (/\/(fonts)\//.test(path) || /\.(?:css|js|html|webmanifest|svg)$/i.test(path)) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
  }
});

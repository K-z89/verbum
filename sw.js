'use strict';
/* VERBUM cache destroyer (v10).
   The old caching service worker served stale pages, so caching is gone:
   this worker takes over once, deletes every cache, unregisters itself,
   and reloads open pages so they run fresh, uncached code. It never
   intercepts fetches and never caches anything. */
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.registration.unregister(); })
      .then(function () { return self.clients.matchAll({ type: 'window' }); })
      .then(function (clients) {
        clients.forEach(function (client) {
          if (client.url && client.navigate) client.navigate(client.url).catch(function () {});
        });
      })
      .catch(function () { /* best effort: page-side cleanup also runs */ })
  );
});

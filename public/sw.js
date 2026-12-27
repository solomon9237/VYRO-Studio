// Keeps the app's own files on the device, so that it opens at once after the first visit.
// Only files whose name changes with every release are kept, so nothing here can go out of
// date. The page itself always comes from the network.
var CACHE = 'vyro-files-1';
var MOST = 80;

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', function (event) {
  var request = event.request;
  var url = new URL(request.url);
  // The speech engine is large and is kept elsewhere.
  if (request.method !== 'GET' || url.origin !== self.location.origin || !/\/assets\/[^/]+\.(js|css|woff|webp)$/.test(url.pathname)) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(request.url).then(function (kept) {
      if (kept) return kept;
      return fetch(request).then(function (response) {
        if (response.ok) {
          var copy = response.clone();
          event.waitUntil(cache.put(request.url, copy).then(function () { return tidy(cache); }).catch(function () {}));
        }
        return response;
      });
    });
  }).catch(function () { return fetch(request); }));
});

/** Files of old releases are the first to have been added, so they are the first to go. */
function tidy(cache) {
  return cache.keys().then(function (keys) {
    return Promise.all(keys.slice(0, Math.max(0, keys.length - MOST)).map(function (key) { return cache.delete(key); }));
  });
}

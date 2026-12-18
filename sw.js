/* sw.js — precache everything on install so the app works offline from the
   first visit; network-first afterwards so updates always win. */
var CACHE = 'companion-lab-v3';
var FILES = ["./", "index.html", "manifest.json", "css/app.css", "js/app.js", "js/backup.js", "js/bench2.js", "js/calc.js", "js/core.js", "js/datalab.js", "js/design.js", "js/extra.js", "js/formulas.js", "js/history.js", "js/i18n.js", "js/icons.js", "js/library.js", "js/mathlib.js", "js/planner.js", "js/qc.js", "js/quant.js", "js/smart.js", "js/stats.js", "js/store.js", "js/ui.js", "js/units.js", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];
self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).catch(function () { }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () { });
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (m) { return m || caches.match('index.html'); });
    })
  );
});

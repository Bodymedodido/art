var CACHE = 'portfolio-3E5BB46FF1';
var CORE = ["./","index.html","manifest.webmanifest","contact.vcf","icon-192.png","fonts/inter.woff2","img/signature.png","img/artist.jpg","img/summits-in-solitude-s.jpg","img/the-last-light-s.jpg","img/memories-made-together-s.jpg","img/monument-of-stone-s.jpg","img/city-of-dreams-s.jpg","img/ochre-window-s.jpg","img/sadhu-s.jpg","img/tiger-s.jpg","img/chai-and-chess-s.jpg","img/open-sea-s.jpg"];
var EXTRA = ["img/summits-in-solitude.jpg","img/the-last-light.jpg","img/memories-made-together.jpg","img/monument-of-stone.jpg","img/city-of-dreams.jpg","img/ochre-window.jpg","img/sadhu.jpg","img/tiger.jpg","img/chai-and-chess.jpg","img/open-sea.jpg"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(CORE).then(function () {
      EXTRA.forEach(function (u) { c.add(u).catch(function () {}); });
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('portfolio-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function save(request, response) {
  if (response.ok) { var copy = response.clone(); caches.open(CACHE).then(function (c) { c.put(request, copy); }); }
  return response;
}
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Fresh page when online, saved page when not.
    e.respondWith(fetch(e.request).then(function (r) { return save(e.request, r); }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (r) { return save(e.request, r); }).catch(function () {
      // Offline and the large picture is missing: use the small one.
      return caches.match(url.pathname.replace(/\.jpg$/, '-s.jpg'));
    });
  }));
});
const CACHE = 'woerterflotte-klassendeck-v2';
const ASSETS = ['/shared/styles/learning.css', './css/design.css','./js/app.js?v=13', './js/questions.js?v=12', './', './index.html', './css/style.css?v=13', './css/style.css', './manifest.json', './assets/ship.svg',
  './js/vendor/peerjs.min.js', './js/vendor/qrcode.js', './assets/radar.svg', './assets/touch.png', './data/fremdwoerter.json',
  ...['app','ui','board','game','questions','subjects','peer-online','battle-view','pages','sounds','tutorial'].map(name => './js/' + name + '.js')];
const urls = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(path => new Request(new URL(path, self.registration.scope), {cache:'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('woerterflotte-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate') url.search = '';
  if (!urls.has(url.href)) return;
  event.respondWith(fetch(event.request, {cache:'no-cache'}).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(url.href, copy)).catch(() => {}));
    }
    return response;
  }).catch(async () => (await caches.match(url.href)) || Response.error()));
});

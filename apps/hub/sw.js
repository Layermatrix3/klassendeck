// The installed app is online-only. Never store account, invitation, API or
// navigation responses in Cache Storage; the HTTP server also sends no-store.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  // No interception of API requests, writes, cross-origin traffic or games'
  // independently scoped workers. All requests retain normal network behavior.
  if (event.request.mode === 'navigate' && event.request.method === 'GET') {
    const url = new URL(event.request.url);
    if (url.origin === self.location.origin && ['/','/einladung','/einladungen'].includes(url.pathname)) {
      event.respondWith(fetch(event.request, {cache:'no-store'}));
    }
  }
});

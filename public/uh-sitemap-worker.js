// Phase 1 only: the browser's mock sitemap. Other visitors see the static seed sitemap.
const CACHE = 'uh-live-sitemap-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
 if (event.data?.type !== 'UH_SITEMAP' || typeof event.data.xml !== 'string') return;
 event.waitUntil(caches.open(CACHE).then(cache => cache.put('/sitemap.xml', new Response(event.data.xml, {headers:{'Content-Type':'application/xml; charset=utf-8'}}))).then(() => event.ports[0]?.postMessage({ok:true})));
});
self.addEventListener('fetch', event => {
 const url = new URL(event.request.url);
 if (url.origin === self.location.origin && url.pathname === '/sitemap.xml') event.respondWith(caches.open(CACHE).then(async cache => (await cache.match('/sitemap.xml')) ?? fetch(event.request)));
});
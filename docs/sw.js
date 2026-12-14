// Service worker: appskalet fungerar offline. Datan synkas av Firebase själv.
const VERSION = 'mxnu2vdr';
const CACHE = 'foffi-' + VERSION;
const SHELL = ["./","./app.css","./app.js","./chunks/chunk-6DHFEWGX.js","./chunks/chunk-ISWPALFV.js","./chunks/chunk-PUM6ZUB5.js","./chunks/chunk-Y2DNMRPB.js","./chunks/index.esm-JZLRLQAJ.js","./chunks/index.esm-TL4UH6YI.js","./chunks/index.esm-XWMO7OBR.js","./chunks/node.browser-6LDTGH3G.js","./chunks/node.browser-ZAH4DMHD.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./index.html","./manifest.webmanifest"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('foffi-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Sidan och config hämtas från nätet först (så uppdateringar slår igenom), annars från cache.
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/config.js')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});

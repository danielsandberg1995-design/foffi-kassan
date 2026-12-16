// Service worker: appskalet fungerar offline. Datan synkas av Firebase själv.
const VERSION = 'mxqfe4rl';
const CACHE = 'foffi-' + VERSION;
const SHELL = ["./","./app.css","./app.js","./chunks/chunk-6DHFEWGX.js","./chunks/chunk-ISWPALFV.js","./chunks/chunk-PUM6ZUB5.js","./chunks/chunk-Y2DNMRPB.js","./chunks/index.esm-JZLRLQAJ.js","./chunks/index.esm-TL4UH6YI.js","./chunks/index.esm-XWMO7OBR.js","./chunks/node.browser-6LDTGH3G.js","./chunks/node.browser-ZAH4DMHD.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./index.html","./manifest.webmanifest"];
self.addEventListener('install', e => {
  // cache: 'reload' – hämta alltid färskt från servern, aldrig från webbläsarens HTTP-cache
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => fetch(new Request(u, { cache: 'reload' })).then(r => { if (r.ok) return c.put(u, r); })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('foffi-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Sidan, config och appens kod: nätet först (så uppdateringar slår igenom direkt), cache bara offline.
  const fresh = e.request.mode === 'navigate' || /\/(config\.js|app\.js|app\.css)$/.test(url.pathname);
  if (fresh) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request.mode === 'navigate' ? './' : e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : undefined))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
// Push: påminnelse om lönen (skickas från GitHub Actions, se push/)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Foffi-kassan', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'foffi', data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => 'focus' in x);
    if (c) { c.postMessage({ goto: url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});

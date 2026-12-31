/* Lets Stocki open without a connection. Always asks the network first, so a new version arrives on the next visit. */
const NAME = 'stocki-shell';
const FILES = ['./', 'index.html', 'config.js', 'iz-ui.js', 'iz-ui.css', 'iz-gate.js', 'css/app.css', 'icon.svg', 'manifest.webmanifest',
  'fonts/dm-sans-latin.woff2', 'fonts/dm-sans-latin-ext.woff2', 'fonts/syne-latin.woff2',
  'js/pre.js', 'js/app.js', 'js/ctx.js', 'js/core.js', 'js/store.js', 'js/cloud.js', 'js/demo.js', 'js/csv.js', 'js/code128.js', 'js/ui.js', 'js/charts.js', 'js/scan.js',
  'js/views/today.js', 'js/views/items.js', 'js/views/move.js', 'js/views/orders.js', 'js/views/counts.js', 'js/views/recipes.js', 'js/views/reports.js', 'js/views/setup.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;      // never touches the database traffic
  e.respondWith((async () => {
    const cache = await caches.open(NAME);
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(6000) });
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await cache.match('index.html'));
      if (hit) return hit; throw err;
    }
  })());
});

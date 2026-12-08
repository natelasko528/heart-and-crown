// Hearth & Crown service worker: the whole game plays offline once it has been opened.
// This file is a template. `vite build` (plugin hc-service-worker in vite.config.ts) writes dist/sw.js from it with
// the build's file list and a version made from the files' contents. `vite dev` never registers a worker.
//
// Update flow, built so that a running realm is never pulled out from under the player:
//  - install: every file of the new build goes into a new cache (unchanged, content-versioned files are copied
//    from the old cache instead of downloaded again). The new worker then WAITS; it does not take over.
//  - the page (src/platform.ts) asks a waiting worker to take over only at launch, while the title screen is up
//    and no realm is running, and reloads once. Otherwise the update simply waits for the next launch.
//  - activate: older caches are deleted.
//  - fetch: everything in the build is answered from the cache of the worker in charge, so the code, the art
//    and the page always come from the same build. Anything else goes to the network as usual.
const VERSION = '__HC_VERSION__';
const FILES = __HC_FILES__;
const CACHE = 'hc-' + VERSION;
const abs = u => new URL(u, self.registration.scope).href;
const versioned = u => /^static\//.test(u) || /\?v=/.test(u); // the URL changes whenever the bytes do

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const old = await Promise.all((await caches.keys()).filter(k => k.startsWith('hc-') && k !== CACHE).map(k => caches.open(k)));
    const todo = FILES.slice();
    const lane = async () => {
      for (let u; (u = todo.shift()) !== undefined;) {
        const url = abs(u);
        if (versioned(u)) { let hit = null; for (const c of old) { hit = await c.match(url); if (hit) break; } if (hit) { await cache.put(url, hit); continue; } }
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (!res.ok) throw new Error('precache ' + res.status + ' ' + u); // install fails; the browser tries again later
        await cache.put(url, res);
      }
    };
    await Promise.all([lane(), lane(), lane(), lane(), lane(), lane()]);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('hc-') && k !== CACHE) await caches.delete(k);
  })());
});

self.addEventListener('message', event => { if (event.data === 'hc-skip-waiting') self.skipWaiting(); });

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const rel = url.pathname.slice(scope.pathname.length);
  // page loads: the game page for the start URL (with or without index.html or a query), other pages by path
  const key = req.mode === 'navigate' ? abs(rel === '' || rel === 'index.html' ? 'index.html' : rel) : req.url;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key, req.mode === 'navigate' ? { ignoreSearch: true } : undefined);
    if (hit) return hit;
    return fetch(req);
  })());
});

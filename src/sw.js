// Hearth & Crown service worker: the 2D game plays offline once it has been opened. The larger extras (3D valley,
// detailed miniatures, music) are saved the first time they are used, or all at once from Settings.
// This file is a template. `vite build` (plugin hc-service-worker in vite.config.ts) writes dist/sw.js from it with
// the build's file list and a version made from the files' contents. `vite dev` never registers a worker.
//
// Update flow, built so that a running realm is never pulled out from under the player:
//  - install: every core file of the new build goes into a new cache (unchanged, content-versioned files are copied
//    from the old cache instead of downloaded again), along with the new form of each extra the old cache held, so
//    whatever was played before still plays offline. The new worker then WAITS; it does not take over.
//  - the page (src/platform.ts) asks a waiting worker to take over only at launch, while the title screen is up
//    and no realm is running, and reloads once. Otherwise the update simply waits for the next launch.
//  - activate: older caches are deleted and open pages are claimed, so their later requests are kept.
//  - fetch: everything in the build is answered from the cache of the worker in charge, so the code, the art
//    and the page always come from the same build. Anything else goes to the network as usual.
const VERSION = '__HC_VERSION__';
const FILES = __HC_FILES__;
// Extras as [url, bytes]: never part of the install.
const LAZY = __HC_LAZY__;
// CacheStorage is shared across the origin. An install under /demo/ must never
// remove another deployment or an unrelated app's caches on the same host.
const PREFIX = 'hc-' + self.registration.scope + '|';
const CACHE = PREFIX + VERSION;
const ourCache = k => k.startsWith(PREFIX) || (new URL(self.registration.scope).pathname === '/' && /^hc-[a-f0-9]{12}$/.test(k));
const abs = u => new URL(u, self.registration.scope).href;
const lazy = new Map(LAZY.map(([u, bytes]) => [abs(u), [u, bytes]]));
// The same file in another build: without the content hash in its name or query.
const stem = url => url.split('?')[0].replace(/(\/static\/[^/]+)-[\w-]{8}(\.\w+)$/, '$1$2');
const three = url => /\/static\/(scene-|buildings-|valley-[^/]*\.glb)/.test(url);
const versioned = u => /^static\//.test(u) || /\?v=/.test(u); // the URL changes whenever the bytes do

async function precache(cache, old, path) {
  const url = abs(path), immutable = versioned(path);
  if (immutable) {
    for (const previous of old) {
      const hit = await previous.match(url);
      if (hit) return cache.put(url, hit);
    }
  }
  // On first installation the page may already have downloaded the textures
  // and models. Reuse HTTP cache entries only for content-addressed files.
  for (let attempt = 0; ; attempt++) {
    let retry = true;
    try {
      const mode = immutable && !attempt ? 'force-cache' : 'reload';
      const res = await fetch(new Request(url, { cache: mode }));
      if (!res.ok) {
        retry = res.status === 408 || res.status === 429 || res.status >= 500;
        throw new Error('precache ' + res.status + ' ' + path);
      }
      await cache.put(url, res);
      return;
    } catch (err) {
      // A dropped connection can interrupt cache.put while streaming a model.
      if (!retry || attempt >= 2 || err.name === 'QuotaExceededError') throw err;
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const old = await Promise.all((await caches.keys()).filter(k => ourCache(k) && k !== CACHE).map(k => caches.open(k)));
    // Limit simultaneous model, texture and sheet transfers on phones.
    const small = [], large = [];
    for (const u of FILES) (/^miniatures\/|^static\/.*\.(?:glb|png|webp)$/.test(u) ? large : small).push(u);
    let failure;
    const lane = async queue => {
      try { while (queue.length && !failure) await precache(cache, old, queue.shift()); }
      catch (err) { failure = err; }
    };
    await Promise.all([lane(small), lane(small), lane(small), lane(small), lane(large), lane(large)]);
    // Extras the previous build had saved. The 3D valley is one piece: any part of it means all of it.
    const had = new Set();
    let solid = false;
    for (const previous of old) for (const req of await previous.keys()) { had.add(stem(req.url)); solid ||= three(req.url); }
    const again = [...lazy].filter(([url]) => had.has(stem(url)) || (solid && three(url))).map(([, [u]]) => u);
    if (!failure) await Promise.all([lane(again), lane(again)]);
    if (failure) {
      await caches.delete(CACHE);
      throw failure;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (ourCache(k) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Save extras: those the page had already fetched before this worker could see its requests ('keep'), or all of them
// ('all'). 'status' only counts. Every request is answered with the bytes still missing.
async function extras({ type, urls }, client) {
  const cache = await caches.open(CACHE);
  const missing = [];
  let left = 0, total = 0, failed = false;
  for (const [url, [path, bytes]] of lazy) {
    total += bytes;
    if (await cache.match(url)) continue;
    left += bytes;
    if (type === 'all' || (type === 'keep' && urls.includes(url))) missing.push([path, bytes]);
  }
  const tell = done => client?.postMessage({ type: 'hc-offline', left, total, done, failed });
  if (!missing.length) return tell(true);
  const lane = async () => {
    while (missing.length && !failed) {
      const [path, bytes] = missing.shift();
      try { await precache(cache, [], path); left -= bytes; tell(false); }
      catch { failed = true; }
    }
  };
  await Promise.all([lane(), lane()]);
  tell(true);
}

self.addEventListener('message', event => {
  if (event.data?.type?.startsWith('hc-')) {
    event.waitUntil(extras({ type: event.data.type.slice(3), urls: event.data.urls }, event.source));
    return;
  }
  if (event.data !== 'hc-skip-waiting') return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (tabs.some(tab => tab.id !== event.source?.id && tab.url.startsWith(self.registration.scope))) return;
    await self.skipWaiting();
  })());
});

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
    const response = await fetch(req);
    if (lazy.has(req.url) && response.status === 200 && !response.redirected) {
      try { await cache.put(req.url, response.clone()); }
      catch { /* An extra can still be used when storage is full. */ }
    }
    return response;
  })());
});

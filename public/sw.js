// Keeps Archa opening through a short outage of the network or of the hosting's front door.
// Pages are always fetched fresh; only when that fails (or hangs, or the front door answers with an error)
// is the last good copy shown, and the app then waits for the server by itself ("one sec, connecting…").
// Bundles under /b/ and /fonts/ are named by their content and never change, so they come from the cache.
// API calls and pictures are never touched.
'use strict';
const CACHE = 'archa-v1';
const PAGES = new Set(['/', '/index.html', '/play', '/tabrik']);

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') { return; }
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) { return; }
  if (r.mode === 'navigate' && PAGES.has(u.pathname)) { e.respondWith(page(r, u)); return; }
  if (/^\/(b|fonts)\//.test(u.pathname)) {
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { keep(r, res); return res; })));
  }
});

function keep(key, res) {
  if (res && res.ok && res.type === 'basic') { const c = res.clone(); caches.open(CACHE).then((x) => x.put(key, c)).catch(() => {}); }
}

function page(r, u) {
  const key = u.origin + u.pathname + u.search;
  const saved = () => caches.match(key).then((hit) => hit || caches.match(key, { ignoreSearch: true }));
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (res) => { if (!done) { done = true; clearTimeout(slow); resolve(res); } };
    // the front door hangs: after 6 s show the saved page if there is one (the network keeps trying for next time)
    const slow = setTimeout(() => { saved().then((hit) => { if (hit) { finish(hit); } }); }, 6000);
    fetch(r).then((res) => {
      if (res.ok) { keep(key, res); finish(res); return; }
      // the front door answered with an error page (502/503/504...): the saved app is better
      saved().then((hit) => finish(hit || res));
    }, () => {
      saved().then((hit) => { if (hit) { finish(hit); } else if (!done) { done = true; clearTimeout(slow); reject(new Error('offline')); } });
    });
  });
}

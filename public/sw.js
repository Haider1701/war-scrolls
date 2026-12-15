// Ember Chronicle service worker. Kept small on purpose:
// - Pages always come from the network, so you never see an old build or someone else's data.
//   If the network is down, a friendly offline page is shown instead.
// - Built files under /assets/ have a hash in their name, so they are safe to keep in a cache.
// - Nothing from the database, sign-in or /api is ever cached.
const VERSION = "ember-v1";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isCacheableAsset(url) {
  if (url.origin === self.location.origin) {
    return url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/");
  }
  return url.hostname === "fonts.gstatic.com";
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (!isCacheableAsset(url)) return; // database, auth, /api and everything else: straight to the network

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && (res.type === "basic" || res.type === "cors")) cache.put(req, res.clone());
      return res;
    }),
  );
});

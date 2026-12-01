const CACHE = "rdv-sante-v3";
const API_CACHE = "rdv-sante-api-v3";
const MAX_API_CACHE_ENTRIES = 200;
const OFFLINE_URL = "/offline";

// Pages à précacher individuellement (une URL manquante ne fait pas échouer l'installation).
const PRECACHE = [
  "/", "/offline",
  "/patient", "/patient/forum", "/patient/forum/question", "/patient/forum/form",
  "/medecin", "/medecin/forum", "/medecin/forum/question",
  "/patient/feedbacks", "/patient/feedbacks/dashboard", "/patient/feedbacks/detail", "/patient/feedbacks/form",
  "/medecin/feedbacks", "/medecin/feedbacks/dashboard", "/medecin/feedbacks/detail",
];

function isApiRequest(url) {
  return url.pathname.startsWith("/api/");
}

function isNavigation(req) {
  return req.mode === "navigate";
}

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");
}

async function pruneCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        PRECACHE.map((url) =>
          cache.add(url).catch((err) => console.warn(`SW: précache ignoré pour ${url}`, err)),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE && k !== API_CACHE).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // API GET : cache-first avec expiration, réseau en arrière-plan pour rafraîchir.
  if (isApiRequest(url)) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(API_CACHE);
        const cached = await cache.match(req);
        const networkPromise = fetch(req).then((res) => {
          if (res.ok) {
            cache.put(req, res.clone()).catch(() => {});
            void pruneCache(API_CACHE, MAX_API_CACHE_ENTRIES);
          }
          return res;
        });
        return cached || networkPromise.catch(() => cached || Response.error());
      })(),
    );
    return;
  }

  // Pages : réseau d'abord, sinon cache, sinon /offline.
  if (isNavigation(req)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(async () =>
          (await caches.match(req, { ignoreSearch: true })) ||
          (await caches.match(OFFLINE_URL)) ||
          Response.error()
        ),
    );
    return;
  }

  // Assets statiques Next.js : réseau d'abord, sinon cache.
  if (isStaticAsset(url)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || Response.error()),
    );
    return;
  }
});

// Écouter les messages du client : vider le cache API ou signaler une mutation hors-ligne.
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "CLEAR_API_CACHE") {
    e.waitUntil(caches.delete(API_CACHE));
  }
});

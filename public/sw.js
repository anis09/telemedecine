const CACHE = "rdv-sante-v2";

// Uniquement des pages qui existent : une seule URL en erreur fait échouer
// l'installation du service worker (cache.addAll est tout ou rien).
const PRECACHE = [
  "/", "/offline",
  "/patient", "/patient/forum", "/patient/forum/question", "/patient/forum/form",
  "/medecin", "/medecin/forum", "/medecin/forum/question",
  "/patient/feedbacks", "/patient/feedbacks/dashboard", "/patient/feedbacks/detail", "/patient/feedbacks/form",
  "/medecin/feedbacks", "/medecin/feedbacks/dashboard", "/medecin/feedbacks/detail",
];
 
self.addEventListener("install", (e) => {

  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));

  self.skipWaiting();

});
 
self.addEventListener("activate", (e) => {

  e.waitUntil(

    caches.keys().then((keys) =>

      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))

    )

  );

  self.clients.claim();

});
 
self.addEventListener("fetch", (e) => {

  const req = e.request;

  if (req.method !== "GET") return;

  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
 
  // Pages : réseau d'abord, sinon cache, sinon /offline

  if (req.mode === "navigate") {

    e.respondWith(

      fetch(req)

        .then((res) => {

          const copy = res.clone();

          caches.open(CACHE).then((c) => c.put(req, copy));

          return res;

        })

        .catch(

          async () =>

            (await caches.match(req, { ignoreSearch: true })) ||

            (await caches.match("/offline"))

        )

    );

    return;

  }
 
  // Hashed Next.js chunks must prefer the current deployment over an old cache.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {

    e.respondWith(

      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || Response.error())

    );

  }

});

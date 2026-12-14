/* GESTION CRÉDIT PRO — cache versionné et mise à jour contrôlée */
const CACHE_NAME = "gestion-credit-pro-v24";
const CACHE_PREFIX = "gestion-credit-pro-";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/style.css?v=26",
  "./js/main.js?v=32",
  "./js/ventes.js",
  "./icons/icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(APP_FILES.map(file => cache.add(file)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put("./index.html", response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) ||
          (await caches.match("./index.html")) ||
          Response.error();
      }
    })());
    return;
  }

  const chemin = url.pathname;
  const fichierApplication = /\.(html|js|css|webmanifest|svg)$/i.test(chemin);

  if (fichierApplication) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
          if (url.search) {
            await cache.put(chemin, response.clone());
          }
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) ||
          (await caches.match(chemin)) ||
          (await caches.match(request, { ignoreSearch: true })) ||
          Response.error();
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(request).then(async cached => {
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return Response.error();
      }
    })
  );
});

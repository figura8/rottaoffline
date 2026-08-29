/**
 * sw.js — Service Worker di FlyingWithMe.
 * Due strategie separate:
 *  1. File dell'app (HTML/CSS/JS locali + librerie da unpkg): cache-first con
 *     aggiornamento in background (stale-while-revalidate).
 *  2. Tile mappa OpenStreetMap: cache-first puro con fallback alla rete.
 */

const APP_CACHE = "flyingwithme-app-v2";
const TILE_CACHE = "flyingwithme-tiles-v1";

// App shell da precaricare all'installazione (solo file locali, così
// l'installazione non fallisce se la CDN non è raggiungibile).
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./geo.js",
  "./airports.js",
  "./opensky-fetch.js",
  "./manifest.json",
  "./icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== APP_CACHE && key !== TILE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Tile di OpenStreetMap: cache-first puro con fallback alla rete.
  if (url.hostname.includes("tile.openstreetmap.org")) {
    event.respondWith(handleTile(request));
    return;
  }

  // File dell'app (stessa origine) e librerie da unpkg: cache-first + rete in background.
  if (url.origin === self.location.origin || url.hostname.includes("unpkg.com")) {
    event.respondWith(handleAppFile(request));
    return;
  }

  // Tutto il resto (es. font): prova cache, poi rete.
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request))
  );
});

/** Strategia tile: cache-first puro, con fallback alla rete. */
async function handleTile(request) {
  const cache = await caches.open(TILE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && (response.status === 200 || response.type === "opaque")) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    // Offline e tile mai scaricata: risposta vuota per non far crashare Leaflet.
    return new Response("", { status: 204, statusText: "No Content" });
  }
}

/** Strategia app: cache-first, poi aggiornamento in background. */
async function handleAppFile(request) {
  const cache = await caches.open(APP_CACHE);
  const cached = await cache.match(request);

  const networkFetch = fetch(request)
    .then((response) => {
      if (response && (response.status === 200 || response.type === "opaque")) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);

  return cached || networkFetch;
}

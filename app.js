/**
 * app.js — Logica principale di FlyingWithMe.
 * Gestione stato, ricerca aeroporti, disegno rotta Leaflet, pre-caching delle
 * tile mappa, tracking GPS e aggiornamento HUD in tempo reale.
 */

/* ---------- Stato applicativo ---------- */
const state = {
  departure: null,      // aeroporto di partenza
  arrival: null,        // aeroporto di arrivo
  routePolyline: null,  // array di {lat, lon}
  map: null,            // istanza Leaflet
  routeLine: null,      // polilinea della rotta
  planeMarker: null,    // marker posizione aereo
  watchId: null,        // id del watcher GPS
  realFlight: null,     // tracciato reale per la rotta corrente (o null)
  realFlightPromise: null, // promise di caricamento del tracciato reale
};

const ZOOMS_TO_CACHE = [4, 5, 6, 7]; // livelli di zoom da pre-cache prima del volo
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DIAL_RADIUS = 50;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;

/* ---------- Riferimenti DOM ---------- */
const el = {
  setup: document.getElementById("screen-setup"),
  flight: document.getElementById("screen-flight"),
  form: document.getElementById("route-form"),
  departure: document.getElementById("departure"),
  arrival: document.getElementById("arrival"),
  prepareBtn: document.getElementById("prepare-btn"),
  progressContainer: document.getElementById("progress-container"),
  progressLabel: document.getElementById("progress-label"),
  progressFill: document.getElementById("progress-fill"),
  progressPercent: document.getElementById("progress-percent"),
  errorMsg: document.getElementById("error-msg"),
  map: document.getElementById("map"),
  routeLabel: document.getElementById("route-label"),
  flightSource: document.getElementById("flight-source"),
  dialProgress: document.querySelector(".dial-progress"),
  dialText: document.getElementById("dial-text"),
  hudAltitude: document.getElementById("hud-altitude"),
  hudSpeed: document.getElementById("hud-speed"),
  hudGps: document.getElementById("hud-gps"),
};

/* ---------- Inizializzazione ---------- */
document.addEventListener("DOMContentLoaded", init);

function init() {
  populateAirportList();
  registerServiceWorker();
  el.dialProgress.style.strokeDasharray = String(DIAL_CIRCUMFERENCE);
  el.dialProgress.style.strokeDashoffset = String(DIAL_CIRCUMFERENCE);
  el.form.addEventListener("submit", onFormSubmit);
}

/* ---------- Service Worker ---------- */
function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    console.warn("Service worker non supportato: pre-caching offline non disponibile.");
    return;
  }
  navigator.serviceWorker
    .register("./sw.js")
    .catch((err) => console.warn("Registrazione service worker fallita:", err));
}

/* ---------- Gestione form ---------- */
function onFormSubmit(event) {
  event.preventDefault();
  hideError();

  const departure = resolveAirport(el.departure.value);
  const arrival = resolveAirport(el.arrival.value);

  if (!departure) {
    showError("Aeroporto di partenza non trovato. Scegli un'opzione dalla lista.");
    return;
  }
  if (!arrival) {
    showError("Aeroporto di arrivo non trovato. Scegli un'opzione dalla lista.");
    return;
  }
  if (departure.iata === arrival.iata) {
    showError("Partenza e arrivo coincidono. Scegli due aeroporti diversi.");
    return;
  }

  state.departure = departure;
  state.arrival = arrival;
  state.routePolyline = buildRoutePolyline(
    departure.lat, departure.lon, arrival.lat, arrival.lon, 200
  );

  // Avvia in parallelo la ricerca del tracciato reale (se disponibile).
  state.realFlight = null;
  state.realFlightPromise = Promise.resolve(
    typeof OpenSkyFetch !== "undefined"
      ? OpenSkyFetch.findRealFlight(departure, arrival)
      : null
  )
    .then((data) => { state.realFlight = data; return data; })
    .catch((err) => {
      console.warn(
        "[opensky] Ricerca volo reale non disponibile:",
        err && err.message ? err.message : err
      );
      state.realFlight = null;
      return null;
    });

  prepareRoute();
}

/** Risolve il valore inserito in un aeroporto del database. */
function resolveAirport(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;

  // Formato datalist: "IATA — Città — Nome"
  const labelMatch = raw.match(/^([A-Za-z]{3})\s*—/);
  if (labelMatch) return findAirport(labelMatch[1]);

  const upper = raw.toUpperCase();
  const byCode = AIRPORTS.find((a) => a.iata === upper);
  if (byCode) return byCode;

  return (
    AIRPORTS.find((a) => a.city.toUpperCase() === upper) ||
    AIRPORTS.find((a) => a.name.toUpperCase().includes(upper)) ||
    null
  );
}

/* ---------- Preparazione rotta (pre-caching tile) ---------- */
async function prepareRoute() {
  el.prepareBtn.disabled = true;
  el.progressContainer.classList.remove("hidden");

  try {
    // Attende che il service worker controlli la pagina, così intercetta le
    // richieste delle tile e le salva in cache.
    await waitForServiceWorkerControl();

    const tiles = collectTiles(state.routePolyline);
    setProgress(0, "Preparazione mappa…");

    await precacheTiles(tiles, (fraction) => {
      setProgress(fraction, "Scaricamento tile mappa…");
    });

    setProgress(1, "Mappa pronta offline ✓");
    el.progressLabel.classList.add("done");
    await wait(800);

    startFlight();
  } catch (err) {
    console.error(err);
    showError("Errore durante la preparazione della rotta. Riprova.");
  } finally {
    el.prepareBtn.disabled = false;
    el.progressContainer.classList.add("hidden");
    el.progressLabel.classList.remove("done");
  }
}

function setProgress(fraction, label) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  el.progressFill.style.width = pct + "%";
  el.progressPercent.textContent = pct + "%";
  el.progressLabel.textContent = label;
}

/** Attende che il service worker prenda il controllo della pagina. */
async function waitForServiceWorkerControl(timeoutMs = 10000) {
  if (!("serviceWorker" in navigator)) return;

  const registration = await navigator.serviceWorker.ready.catch(() => null);
  if (!registration) return;
  if (navigator.serviceWorker.controller) return;

  await new Promise((resolve) => {
    const startedAt = Date.now();
    const check = () => {
      if (navigator.serviceWorker.controller) return resolve();
      if (Date.now() - startedAt > timeoutMs) return resolve();
      setTimeout(check, 100);
    };
    check();
  });
}

/** Calcola l'elenco (deduplicato) delle tile da scaricare lungo la rotta. */
function collectTiles(polyline) {
  const tiles = new Set();
  const start = polyline[0];
  const end = polyline[polyline.length - 1];

  // Punti densi lungo la rotta per non lasciare buchi tra una tile e l'altra.
  const steps = 260;

  ZOOMS_TO_CACHE.forEach((z) => {
    for (let i = 0; i <= steps; i++) {
      const p = intermediatePoint(start.lat, start.lon, end.lat, end.lon, i / steps);
      const x = lonToTileX(p.lon, z);
      const y = latToTileY(p.lat, z);
      tiles.add(TILE_URL.replace("{z}", z).replace("{x}", x).replace("{y}", y));
    }
  });

  return Array.from(tiles);
}

function lonToTileX(lon, z) {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat, z) {
  const latRad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      Math.pow(2, z)
  );
}

/** Scarica le tile con concorrenza limitata, aggiornando il progresso. */
async function precacheTiles(urls, onProgress) {
  const total = urls.length;
  if (total === 0) {
    onProgress(1);
    return;
  }

  let done = 0;
  let index = 0;
  const CONCURRENCY = 16;

  const worker = async () => {
    while (index < urls.length) {
      const url = urls[index++];
      await loadImage(url);
      done++;
      onProgress(done / total);
    }
  };

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, total) },
    () => worker()
  );
  await Promise.all(workers);
}

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = url;
  });
}

/* ---------- Schermata di volo ---------- */
function startFlight() {
  showScreen("flight");
  el.routeLabel.textContent = state.departure.iata + "  →  " + state.arrival.iata;

  initMap();
  drawRoute();
  startTracking();

  // Mostra la sorgente del tracciato (volo reale vs simulazione).
  updateFlightSource();
  if (state.realFlightPromise) {
    state.realFlightPromise.then(() => updateFlightSource());
  }
}

function initMap() {
  state.map = L.map(el.map, {
    zoomControl: true,
    attributionControl: true,
    worldCopyJump: true,
  });

  L.tileLayer(TILE_URL, {
    maxZoom: 18,
    attribution: "© OpenStreetMap",
  }).addTo(state.map);

  // Vista iniziale centrata sulla partenza.
  state.map.setView([state.departure.lat, state.departure.lon], 5);
}

function drawRoute() {
  const { departure, arrival, routePolyline } = state;

  // Polilinea della rotta.
  state.routeLine = L.polyline(
    routePolyline.map((p) => [p.lat, p.lon]),
    { color: "#F0A868", weight: 3, opacity: 0.85 }
  ).addTo(state.map);

  // Marker di partenza e arrivo.
  L.circleMarker([departure.lat, departure.lon], {
    radius: 6, color: "#0B1220", weight: 2, fillColor: "#E8EDF5", fillOpacity: 1,
  }).addTo(state.map).bindTooltip(departure.iata, { permanent: true, direction: "top" });

  L.circleMarker([arrival.lat, arrival.lon], {
    radius: 6, color: "#0B1220", weight: 2, fillColor: "#F0A868", fillOpacity: 1,
  }).addTo(state.map).bindTooltip(arrival.iata, { permanent: true, direction: "top" });

  // Adatta la vista alla rotta.
  state.map.fitBounds(state.routeLine.getBounds(), { padding: [50, 50] });

  // Marker dell'aereo (inizialmente sulla partenza).
  const planeIcon = L.divIcon({
    className: "plane-marker",
    html: planeSvg(),
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
  state.planeMarker = L.marker([departure.lat, departure.lon], {
    icon: planeIcon,
  }).addTo(state.map);
}

function planeSvg() {
  return (
    '<svg viewBox="0 0 24 24" width="30" height="30">' +
    '<path d="M12 2 L19 20 L12 16.5 L5 20 Z" fill="#F0A868" stroke="#0B1220" stroke-width="1.5"/>' +
    "</svg>"
  );
}

/* ---------- Tracking GPS ---------- */
function startTracking() {
  setGpsStatus("In attesa…");

  if (!("geolocation" in navigator)) {
    setGpsStatus("Non supportato");
    return;
  }

  state.watchId = navigator.geolocation.watchPosition(onPosition, onGpsError, {
    enableHighAccuracy: true,
    maximumAge: 1000,
    timeout: 30000,
  });
}

function onPosition(position) {
  const coords = position.coords;
  setGpsStatus("Attivo");

  state.planeMarker.setLatLng([coords.latitude, coords.longitude]);
  updatePlaneRotation(coords.latitude, coords.longitude);

  const progress = projectProgress(
    state.routePolyline, coords.latitude, coords.longitude
  );

  // Altitudine e velocità possono essere null su alcuni dispositivi.
  const altitude =
    coords.altitude != null ? Math.round(coords.altitude) + " m" : "—";
  const speed =
    coords.speed != null ? Math.round(coords.speed * 3.6) + " km/h" : "—";

  updateHud(progress, altitude, speed);
}

function onGpsError(error) {
  // 1 = permesso negato, 2 = posizione non disponibile, 3 = timeout.
  if (error.code === 1) setGpsStatus("Permesso negato");
  else if (error.code === 2) setGpsStatus("Segnale assente");
  else setGpsStatus("Timeout");
}

function setGpsStatus(text) {
  el.hudGps.textContent = text;
}

function updateHud(progress, altitude, speed) {
  const clamped = Math.max(0, Math.min(1, progress));
  el.dialProgress.style.strokeDashoffset = String(
    DIAL_CIRCUMFERENCE * (1 - clamped)
  );
  el.dialText.textContent = Math.round(clamped * 100) + "%";
  el.hudAltitude.textContent = altitude;
  el.hudSpeed.textContent = speed;
}

/** Ruota il simbolo dell'aereo verso l'aeroporto di arrivo. */
function updatePlaneRotation(lat, lon) {
  const bearing = initialBearing(lat, lon, state.arrival.lat, state.arrival.lon);
  const markerEl = state.planeMarker.getElement();
  if (markerEl) {
    const svg = markerEl.querySelector("svg");
    if (svg) svg.style.transform = "rotate(" + bearing + "deg)";
  }
}

/* ---------- Volo reale vs simulazione ---------- */
/** Aggiorna l'etichetta nell'HUD con la sorgente del tracciato. */
function updateFlightSource() {
  const f = state.realFlight;
  if (f && Array.isArray(f.points) && f.points.length > 0) {
    const date = new Date((f.firstSeen || Date.now() / 1000) * 1000);
    el.flightSource.textContent =
      "Volo reale del " +
      date.toLocaleDateString("it-IT", { day: "numeric", month: "short" }) +
      (f.callsign ? " · " + f.callsign : "");
    el.flightSource.classList.add("real");
  } else {
    el.flightSource.textContent = "Simulazione stimata";
    el.flightSource.classList.remove("real");
  }
}

/* ---------- Utility UI ---------- */
function showScreen(name) {
  el.setup.classList.toggle("hidden", name !== "setup");
  el.flight.classList.toggle("hidden", name !== "flight");
}

function showError(msg) {
  el.errorMsg.textContent = msg;
  el.errorMsg.classList.remove("hidden");
}

function hideError() {
  el.errorMsg.textContent = "";
  el.errorMsg.classList.add("hidden");
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

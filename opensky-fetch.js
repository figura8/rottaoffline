/**
 * opensky-fetch.js — Ricerca e download di tracciati di volo reali da OpenSky.
 *
 * Modulo dual-environment (Node e browser):
 *   - Node  : esegue l'autenticazione OAuth2 e le chiamate API reali, poi salva
 *             il risultato in `sample-flight-<IATA1>-<IATA2>.json`.
 *             CLI:  node opensky-fetch.js <IATA_partenza> <IATA_arrivo>
 *   - Browser: NON può parlare con OpenSky (CORS bloccato, verificato), quindi
 *             carica il JSON pre-generato per la rotta richiesta (cachato dal
 *             service worker) oppure restituisce null → fallback sintetico.
 *
 * Funzione principale: findRealFlight(fromAirport, toAirport, credentials)
 *   - cerca le partenze da `fromAirport.icao` su finestre progressive (ieri,
 *     poi ultimi 3 giorni, poi ultimi 7 — una chiamata al giorno, massimo
 *     24h ciascuna, quindi sotto il limite di 2 giorni per singola chiamata);
 *   - filtra i voli con `estArrivalAirport === toAirport.icao`;
 *   - scarica il tracciato con /tracks/all e lo converte;
 *   - restituisce null in modo pulito se non trova nulla.
 */

(function (global) {
  "use strict";

  const AUTH_URL =
    "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";
  const API_BASE = "https://opensky-network.org/api";
  const MAX_SEARCH_DAYS = 7; // massimo giorni indietro da scandire

  // haversineDistance: in Node arriva da geo.js, nel browser dal global scope.
  const haversineDistance =
    typeof module === "object" && module && module.exports
      ? require("./geo.js").haversineDistance
      : typeof global.haversineDistance === "function"
        ? global.haversineDistance
        : null;

  let tokenCache = null; // { token, expiresAt }

  function isBrowser() {
    return typeof global.window !== "undefined";
  }

  function normalizeCredentials(data) {
    const clientId = data.clientId || data.client_id;
    const clientSecret = data.clientSecret || data.client_secret;
    if (!clientId || !clientSecret) {
      throw new Error(
        "credentials.json non contiene clientId/clientSecret (né client_id/client_secret)."
      );
    }
    return { clientId, clientSecret };
  }

  /* ---------- 1. Caricamento credenziali ---------- */
  async function loadCredentials() {
    if (isBrowser()) {
      const res = await fetch("./credentials.json", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("credentials.json non raggiungibile (HTTP " + res.status + ")");
      }
      return normalizeCredentials(await res.json());
    }
    const fs = require("fs");
    const path = require("path");
    const data = JSON.parse(
      fs.readFileSync(path.join(__dirname, "credentials.json"), "utf8")
    );
    return normalizeCredentials(data);
  }

  /* ---------- 2. Autenticazione OAuth2 ---------- */
  async function getAccessToken(clientId, clientSecret) {
    const body = new URLSearchParams();
    body.set("grant_type", "client_credentials");
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);

    const response = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw httpError("Autenticazione fallita (HTTP " + response.status + ")", response.status);
    }
    const data = await response.json();
    const token = data.access_token;
    if (!token) throw new Error("La risposta token non contiene access_token.");

    const expiresIn = data.expires_in || 1800; // ~30 minuti
    tokenCache = { token, expiresAt: Date.now() + (expiresIn - 30) * 1000 };
    return token;
  }

  /** Token valido, rinnovato automaticamente se scaduto. */
  async function getValidToken(clientId, clientSecret) {
    if (tokenCache && tokenCache.token && Date.now() < tokenCache.expiresAt) {
      return tokenCache.token;
    }
    return getAccessToken(clientId, clientSecret);
  }

  /** Esegue una chiamata autenticata; su 401 rinnova il token e riprova. */
  async function withTokenRetry(fn, clientId, clientSecret) {
    let token = await getValidToken(clientId, clientSecret);
    try {
      return await fn(token);
    } catch (err) {
      if (err && err.status === 401) {
        token = await getAccessToken(clientId, clientSecret);
        return await fn(token);
      }
      throw err;
    }
  }

  /* ---------- 3. Trova il volo ---------- */
  async function findDeparture(icaoAirport, beginUnix, endUnix, token) {
    const url =
      API_BASE +
      "/flights/departure?airport=" + encodeURIComponent(icaoAirport) +
      "&begin=" + beginUnix +
      "&end=" + endUnix;

    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
    });

    if (response.status === 404) return []; // nessun volo: non è un errore
    if (!response.ok) {
      throw httpError(
        "findDeparture " + icaoAirport + " (HTTP " + response.status + ")",
        response.status
      );
    }
    return response.json();
  }

  /* ---------- 4. Scarica il tracciato ---------- */
  async function fetchTrack(icao24, timeUnix, token) {
    const url =
      API_BASE +
      "/tracks/all?icao24=" + encodeURIComponent(icao24) +
      "&time=" + timeUnix;

    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
    });

    if (response.status === 404) return null; // nessun tracciato disponibile
    if (!response.ok) {
      throw httpError(
        "fetchTrack " + icao24 + " (HTTP " + response.status + ")",
        response.status
      );
    }

    const data = await response.json();
    return Array.isArray(data.path) && data.path.length > 0 ? data.path : null;
  }

  /* ---------- 5. Conversione ---------- */
  /**
   * Trasforma i waypoint OpenSky nel formato del replay:
   * { lat, lon, altitude, speed, timestampOffsetSeconds }.
   * La velocità non è nel tracciato: viene calcolata come distanza
   * great-circle tra waypoint consecutivi diviso il tempo trascorso.
   * altitude in metri, speed in m/s (unità native di OpenSky e del GPS).
   */
  function convertOpenSkyTrack(trackPath) {
    if (!trackPath || trackPath.length === 0) return [];

    const firstTime = trackPath[0][0];
    const points = [];

    for (let i = 0; i < trackPath.length; i++) {
      const wp = trackPath[i];
      const time = wp[0];
      const lat = wp[1];
      const lon = wp[2];
      const altitude = wp[3] != null ? wp[3] : 0;

      let speed = 0;
      if (i > 0) {
        const prev = trackPath[i - 1];
        const dt = time - prev[0];
        if (
          dt > 0 &&
          prev[1] != null && prev[2] != null &&
          lat != null && lon != null &&
          haversineDistance
        ) {
          const distKm = haversineDistance(prev[1], prev[2], lat, lon);
          speed = (distKm * 1000) / dt; // km/s → m/s
        }
      }

      points.push({
        lat,
        lon,
        altitude,
        speed,
        timestampOffsetSeconds: time - firstTime,
      });
    }

    return points;
  }

  /* ---------- Utility ---------- */
  function httpError(message, status) {
    const err = new Error(message);
    err.status = status;
    return err;
  }

  /** Finestra di 24h per il giorno `daysAgo` giorni fa, in secondi Unix (UTC). */
  function dayWindow(daysAgo) {
    const now = new Date();
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo, 0, 0, 0)
    );
    const begin = Math.floor(start.getTime() / 1000);
    const end = begin + 24 * 3600 - 1; // 23:59:59 UTC
    return { begin, end };
  }

  function stageLabel(daysAgo) {
    if (daysAgo === 1) return "ieri (24h)";
    if (daysAgo <= 3) return "ultimi 3 giorni";
    return "ultimi 7 giorni";
  }

  /* ---------- Cache per rotta ---------- */
  function trackFileName(fromIata, toIata) {
    return "sample-flight-" + fromIata + "-" + toIata + ".json";
  }

  async function saveTrackCache(fromIata, toIata, result) {
    const json = JSON.stringify(result, null, 2);
    if (isBrowser()) {
      // Browser: cache locale (localStorage), sopravvive offline.
      try {
        localStorage.setItem(trackFileName(fromIata, toIata), json);
      } catch (e) { /* storage pieno o non disponibile */ }
      return;
    }
    const fs = require("fs");
    const path = require("path");
    fs.writeFileSync(path.join(__dirname, trackFileName(fromIata, toIata)), json, "utf8");
  }

  async function loadTrackCache(fromIata, toIata) {
    const file = trackFileName(fromIata, toIata);
    if (isBrowser()) {
      // 1) file pre-generato servito dallo stesso origin (cachato dal SW).
      try {
        const res = await fetch(file);
        if (res.ok) return await res.json();
      } catch (e) { /* offline */ }
      // 2) cache locale (localStorage).
      try {
        const raw = localStorage.getItem(file);
        if (raw) return JSON.parse(raw);
      } catch (e) { /* non disponibile */ }
      return null;
    }
    const fs = require("fs");
    const path = require("path");
    try {
      return JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8"));
    } catch (e) {
      return null;
    }
  }

  /* ---------- Funzione principale: trova un volo reale generico ---------- */
  async function findRealFlight(fromAirport, toAirport, credentials) {
    const fromIata = fromAirport.iata;
    const toIata = toAirport.iata;

    // Nel browser CORS blocca OpenSky: usa solo il tracciato pre-generato.
    if (isBrowser()) {
      return loadTrackCache(fromIata, toIata);
    }

    const creds = credentials || (await loadCredentials());
    const fromIcao = fromAirport.icao || fromAirport.iata;
    const toIcao = toAirport.icao || toAirport.iata;

    console.log(
      "[opensky] Cerco un volo reale " + fromIata + " (" + fromIcao + ") → " +
        toIata + " (" + toIcao + ")"
    );

    for (let daysAgo = 1; daysAgo <= MAX_SEARCH_DAYS; daysAgo++) {
      const win = dayWindow(daysAgo);

      let flights;
      try {
        flights = await withTokenRetry(
          (t) => findDeparture(fromIcao, win.begin, win.end, t),
          creds.clientId,
          creds.clientSecret
        );
      } catch (err) {
        console.log(
          "[opensky]   [" + stageLabel(daysAgo) + "] giorno -" + daysAgo + ": " + err.message
        );
        continue;
      }

      const candidates = flights.filter((f) => f.estArrivalAirport === toIcao);
      console.log(
        "[opensky]   [" + stageLabel(daysAgo) + "] giorno -" + daysAgo + ": " +
          flights.length + " voli, " + candidates.length + " verso " + toIcao
      );

      for (const candidate of candidates) {
        // Timestamp a metà volo, richiesto da /tracks/all.
        const timeMid = Math.round((candidate.firstSeen + candidate.lastSeen) / 2);

        let trackPath = null;
        try {
          trackPath = await withTokenRetry(
            (t) => fetchTrack(candidate.icao24, timeMid, t),
            creds.clientId,
            creds.clientSecret
          );
        } catch (err) {
          console.log("[opensky]   fetchTrack " + candidate.icao24 + ": " + err.message);
        }

        if (trackPath) {
          const result = {
            source: "opensky-network",
            callsign: candidate.callsign || null,
            icao24: candidate.icao24,
            origin: candidate.estDepartureAirport || fromIcao,
            destination: candidate.estArrivalAirport || toIcao,
            firstSeen: candidate.firstSeen,
            lastSeen: candidate.lastSeen,
            waypointCount: trackPath.length,
            points: convertOpenSkyTrack(trackPath),
          };
          await saveTrackCache(fromIata, toIata, result);
          console.log(
            "[opensky]   OK: callsign=" + (result.callsign || "n/d") +
              ", icao24=" + result.icao24 +
              ", waypoint=" + result.waypointCount
          );
          return result;
        }
      }
    }

    console.log(
      "[opensky] Nessun volo " + fromIata + " → " + toIata +
        " negli ultimi " + MAX_SEARCH_DAYS + " giorni."
    );
    return null;
  }

  const api = {
    loadCredentials,
    getAccessToken,
    getValidToken,
    withTokenRetry,
    findDeparture,
    fetchTrack,
    convertOpenSkyTrack,
    findRealFlight,
    trackFileName,
    saveTrackCache,
    loadTrackCache,
    dayWindow,
  };

  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  } else {
    global.OpenSkyFetch = api;
  }

  // CLI (solo Node): node opensky-fetch.js <IATA_partenza> <IATA_arrivo>
  if (typeof module === "object" && module && module.exports && require.main === module) {
    const { AIRPORTS } = require("./airports.js");
    (async () => {
      const args = process.argv.slice(2);
      if (args.length < 2) {
        console.log("Uso: node opensky-fetch.js <IATA_partenza> <IATA_arrivo>");
        console.log("Es. : node opensky-fetch.js FCO LHR");
        return;
      }
      const from = AIRPORTS.find((a) => a.iata === args[0].toUpperCase());
      const to = AIRPORTS.find((a) => a.iata === args[1].toUpperCase());
      if (!from) { console.error("Aeroporto di partenza non trovato: " + args[0]); return; }
      if (!to) { console.error("Aeroporto di arrivo non trovato: " + args[1]); return; }

      const result = await findRealFlight(from, to);
      if (result) {
        console.log("[opensky] Salvato in " + trackFileName(from.iata, to.iata));
      } else {
        console.log("[opensky] Nessun tracciato reale per " + from.iata + " → " + to.iata + ".");
      }
    })().catch((err) => {
      console.error("[opensky] Errore:", err.message);
      process.exitCode = 1;
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

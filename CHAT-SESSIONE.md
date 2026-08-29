# Chat di sessione — FlyingWithMe

> Riepilogo del lavoro svolto in questa sessione (salvato su richiesta).
> Data: 29/08/2026

## Progetto
**FlyingWithMe** — tracker di volo offline (PWA vanilla HTML/CSS/JS, nessun build).
Visualizza rotta e posizione GPS in tempo reale anche in modalità aereo.

## File del progetto
- `index.html` — schermata setup + schermata volo (Leaflet, HUD)
- `style.css` — tema dark strumentazione (navy `#0B1220`, ambra `#F0A868`)
- `app.js` — logica: mappa, GPS, pre-caching tile, integrazione volo reale
- `geo.js` — matematica great-circle (haversine, bearing, proiezione progresso)
- `airports.js` — 55 aeroporti con IATA + **ICAO**
- `opensky-fetch.js` — fetch tracciati reali da OpenSky (Node + browser)
- `sw.js` — service worker: cache-first app + cache-first tile OSM
- `manifest.json`, `icon.svg` — PWA installabile
- `credentials.json` — credenziali OpenSky (**in `.gitignore`, mai committare**)
- `sample-flight-<IATA>-<IATA>.json` — tracciati reali pre-generati per rotta

## Decisioni chiave
1. **CORS**: verificato dal browser che OpenSky blocca le richieste (`No 'Access-Control-Allow-Origin'` sul token endpoint). → Il fetch OAuth2 avviene **solo lato Node**; la PWA consuma i JSON pre-generati (cachati dal service worker).
2. **Credenziali**: `credentials.json` usa i campi `clientId` / `clientSecret` (camelCase, verificato aprendo il file).
3. **Cache per rotta**: file `sample-flight-<IATA>-<IATA>.json` (pratico perché il service worker li cache automaticamente come risorse same-origin; fallback `localStorage` nel browser).
4. **Finestre di ricerca**: progressive — ieri (24h) → ultimi 3 giorni → ultimi 7 giorni, una chiamata al giorno (≤ 2 giorni per singola chiamata).

## API OpenSky usate
- Auth OAuth2 (client credentials):
  `POST https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token`
  body: `grant_type=client_credentials&client_id=...&client_secret=...` (token ~30 min, rinnovo su 401)
- Partenze: `GET /api/flights/departure?airport=<ICAO>&begin=...&end=...`
- Tracciato (sperimentale): `GET /api/tracks/all?icao24=...&time=...`
- Waypoint: `[time, latitude, longitude, baro_altitude, true_track, on_ground]`

## Risultati dei test (console)
```
FCO → LHR : OK callsign=BAW561L , icao24=4079f7, waypoint=478
LHR → JFK : OK callsign=BAW15K  , icao24=40621c, waypoint=735
LIN → NAP : OK callsign=ITY1291 , icao24=4caefb, waypoint=161  (trovato al giorno -7)
```
Test end-to-end dal browser su FCO→LHR: HUD mostra **"Volo reale del 28 ago · BAW561L"**.

## Flusso attuale dell'app
1. "Prepara la rotta" → pre-cache tile mappa (zoom 4–7) + in parallelo `findRealFlight()`.
2. Se esiste un tracciato reale per la rotta → HUD "Volo reale del … · callsign".
3. Altrimenti → "Simulazione stimata" (fallback sintetico).

## Da fare / mancante
- `flight-profile.js` (profilo sintetico) — **non ancora creato**
- `flight-replay.js` (motore di replay) — **non ancora creato**
- Pulsante "Testa con volo simulato" — **non ancora creato**
- `state.realFlight` + etichetta HUD sono già pronti per essere consumati da questi componenti.

## Comandi utili
```bash
# server locale (service worker richiede http, non file://)
python -m http.server 8080        # Windows: `python`, non `python3`

# fetch di un tracciato reale per una rotta (Node)
node opensky-fetch.js FCO LHR
node opensky-fetch.js LIN NAP
```

## Note di sicurezza
- `credentials.json` è in `.gitignore` (verificato con `git check-ignore`).
- Il `client_secret` non viene mai esposto nel codice del browser: il fetch reale avviene solo in Node.

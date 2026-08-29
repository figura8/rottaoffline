# FlyingWithMe — Tracker di volo offline

App web (PWA) per visualizzare la rotta del proprio volo e la posizione in tempo reale, anche senza connessione internet a bordo.

## Come funziona

1. Prima del decollo, mentre sei ancora connesso, l'app scarica:
   - i dati della rotta (aeroporto di partenza e arrivo)
   - le tile della mappa lungo il tragitto previsto
2. Durante il volo, in modalità aereo, l'app usa il **GPS del telefono** (che riceve dai satelliti indipendentemente dalla rete dati) per calcolare la posizione attuale e mostrarla sulla mappa già scaricata.
3. Nessun dato viene scaricato durante il volo: tutto ciò che serve è già in cache.

## Stack tecnico

- **Frontend**: HTML, CSS e JavaScript vanilla — nessuna build necessaria
- **Mappa**: Leaflet + tile OpenStreetMap
- **Offline**: Service Worker (`sw.js`) per il caching dell'app shell e delle tile
- **Geolocalizzazione**: `navigator.geolocation.watchPosition()`
- **Calcolo rotta**: formula great-circle tra le coordinate di partenza e arrivo

## Struttura del progetto

```
index.html    # struttura: schermata setup + schermata volo
style.css     # tema visivo (dark, stile strumentazione di bordo)
app.js        # logica: mappa, GPS, pre-caching offline
geo.js        # matematica della rotta great-circle
airports.js   # database aeroporti incorporato (offline, no API)
sw.js         # service worker: cache app + cache tile mappa
manifest.json # manifest PWA (installabile su home screen)
icon.svg      # icona app
```

## Come provarla in locale

Serve un piccolo server locale (i service worker non funzionano aprendo il file direttamente da disco):

```bash
cd flyingwithme-offline
python3 -m http.server 8080
```

Poi apri `http://localhost:8080` dal telefono (stessa rete wifi) o dal browser del computer.

## Come metterla online (per uso reale prima di un volo)

Basta hosting statico: GitHub Pages, Netlify o Vercel funzionano senza configurazione, va solo caricata la cartella così com'è. Serve HTTPS (obbligatorio per geolocalizzazione e service worker su dominio pubblico).

Una volta online: apri il link sul telefono, tocca "Aggiungi a schermata Home" dal browser **prima** di andare in aeroporto, così il service worker è registrato e pronto a cachare i dati.

## Cosa è già implementato

- Great-circle route engine (`geo.js`) con calcolo distanza, bearing e proiezione della posizione sulla rotta
- Pre-caching delle tile mappa lungo la rotta a 4 livelli di zoom, prima del volo
- Tracking GPS live con `watchPosition`, aggiornamento marker/HUD
- Dial di progresso rotta, altitudine e velocità stimate dal GPS
- Fallback testuale quando altitudine/velocità non sono disponibili

## Cosa manca ancora / prossimi passi

- Database aeroporti più ampio (attualmente ~55 scali principali)
- Gestione errori GPS più granulare (es. permesso negato vs. segnale assente)
- Icone PWA in PNG multi-risoluzione per compatibilità Android più ampia
- Test reale su un volo (il comportamento di `coords.altitude` varia molto tra dispositivi)

## Limiti noti

- `coords.altitude` e `coords.speed` possono risultare `null` su alcuni telefoni ad alta quota: gestire il fallback in UI.
- Il primo fix GPS senza rete dati (niente A-GPS) può richiedere più tempo del solito: consigliato attivare il GPS qualche minuto prima di mettere il telefono in modalità aereo.
- Nessun aggiornamento live da terra (gate, ritardi) mentre sei offline: solo posizione fisica via satellite.

## Da fare prima del volo (checklist rapida)

- [ ] Aprire l'app con connessione attiva
- [ ] Inserire aeroporto di partenza e arrivo
- [ ] Aspettare il messaggio "mappa pronta offline"
- [ ] Attivare il GPS (non disattivarlo con la modalità aereo)
- [ ] Attivare la modalità aereo

/**
 * airports.js — Database aeroporti incorporato (offline, nessuna API esterna).
 * Ogni voce: codice IATA, codice ICAO, città, nome ufficiale e coordinate
 * in gradi decimali. Il codice ICAO serve per le chiamate a OpenSky Network.
 */

const AIRPORTS = [
  // Italia
  { iata: "FCO", icao: "LIRF", city: "Roma", name: "Leonardo da Vinci–Fiumicino", lat: 41.8003, lon: 12.2389 },
  { iata: "MXP", icao: "LIMC", city: "Milano", name: "Malpensa", lat: 45.6306, lon: 8.7281 },
  { iata: "LIN", icao: "LIML", city: "Milano", name: "Linate", lat: 45.4451, lon: 9.2767 },
  { iata: "VCE", icao: "LIPZ", city: "Venezia", name: "Marco Polo", lat: 45.5053, lon: 12.3519 },
  { iata: "NAP", icao: "LIRN", city: "Napoli", name: "Capodichino", lat: 40.8860, lon: 14.2908 },
  { iata: "CTA", icao: "LICC", city: "Catania", name: "Fontanarossa", lat: 37.4668, lon: 15.0664 },

  // Stati Uniti
  { iata: "JFK", icao: "KJFK", city: "New York", name: "John F. Kennedy", lat: 40.6413, lon: -73.7781 },
  { iata: "EWR", icao: "KEWR", city: "New York", name: "Newark Liberty", lat: 40.6895, lon: -74.1745 },
  { iata: "LAX", icao: "KLAX", city: "Los Angeles", name: "Los Angeles Intl", lat: 33.9416, lon: -118.4085 },
  { iata: "SFO", icao: "KSFO", city: "San Francisco", name: "San Francisco Intl", lat: 37.6213, lon: -122.3790 },
  { iata: "ORD", icao: "KORD", city: "Chicago", name: "O'Hare", lat: 41.9742, lon: -87.9073 },
  { iata: "ATL", icao: "KATL", city: "Atlanta", name: "Hartsfield-Jackson", lat: 33.6407, lon: -84.4277 },
  { iata: "MIA", icao: "KMIA", city: "Miami", name: "Miami Intl", lat: 25.7959, lon: -80.2870 },
  { iata: "BOS", icao: "KBOS", city: "Boston", name: "Logan", lat: 42.3656, lon: -71.0096 },
  { iata: "IAH", icao: "KIAH", city: "Houston", name: "George Bush Intercontinental", lat: 29.9902, lon: -95.3368 },
  { iata: "SEA", icao: "KSEA", city: "Seattle", name: "Seattle-Tacoma", lat: 47.4502, lon: -122.3088 },

  // Canada
  { iata: "YYZ", icao: "CYYZ", city: "Toronto", name: "Pearson", lat: 43.6777, lon: -79.6248 },
  { iata: "YVR", icao: "CYVR", city: "Vancouver", name: "Vancouver Intl", lat: 49.1967, lon: -123.1815 },

  // America Latina
  { iata: "MEX", icao: "MMMX", city: "Città del Messico", name: "Benito Juárez", lat: 19.4363, lon: -99.0721 },
  { iata: "GRU", icao: "SBGR", city: "San Paolo", name: "Guarulhos", lat: -23.4356, lon: -46.4731 },
  { iata: "EZE", icao: "SAEZ", city: "Buenos Aires", name: "Ezeiza", lat: -34.8222, lon: -58.5358 },
  { iata: "BOG", icao: "SKBO", city: "Bogotá", name: "El Dorado", lat: 4.7016, lon: -74.1469 },

  // Europa
  { iata: "LHR", icao: "EGLL", city: "Londra", name: "Heathrow", lat: 51.4700, lon: -0.4543 },
  { iata: "LGW", icao: "EGKK", city: "Londra", name: "Gatwick", lat: 51.1537, lon: -0.1821 },
  { iata: "CDG", icao: "LFPG", city: "Parigi", name: "Charles de Gaulle", lat: 49.0097, lon: 2.5479 },
  { iata: "AMS", icao: "EHAM", city: "Amsterdam", name: "Schiphol", lat: 52.3105, lon: 4.7683 },
  { iata: "FRA", icao: "EDDF", city: "Francoforte", name: "Francoforte sul Meno", lat: 50.0379, lon: 8.5622 },
  { iata: "MUC", icao: "EDDM", city: "Monaco di Baviera", name: "Franz Josef Strauß", lat: 48.3538, lon: 11.7861 },
  { iata: "MAD", icao: "LEMD", city: "Madrid", name: "Adolfo Suárez Madrid-Barajas", lat: 40.4983, lon: -3.5676 },
  { iata: "BCN", icao: "LEBL", city: "Barcellona", name: "El Prat", lat: 41.2974, lon: 2.0833 },
  { iata: "LIS", icao: "LPPT", city: "Lisbona", name: "Humberto Delgado", lat: 38.7742, lon: -9.1342 },
  { iata: "ZRH", icao: "LSZH", city: "Zurigo", name: "Zurigo Kloten", lat: 47.4647, lon: 8.5492 },
  { iata: "VIE", icao: "LOWW", city: "Vienna", name: "Vienna-Schwechat", lat: 48.1103, lon: 16.5697 },
  { iata: "ATH", icao: "LGAV", city: "Atene", name: "Eleftherios Venizelos", lat: 37.9364, lon: 23.9445 },
  { iata: "IST", icao: "LTFM", city: "Istanbul", name: "Istanbul Airport", lat: 41.2753, lon: 28.7519 },

  // Medio Oriente
  { iata: "DXB", icao: "OMDB", city: "Dubai", name: "Dubai Intl", lat: 25.2532, lon: 55.3657 },
  { iata: "DOH", icao: "OTHH", city: "Doha", name: "Hamad", lat: 25.2731, lon: 51.6081 },
  { iata: "AUH", icao: "OMAA", city: "Abu Dhabi", name: "Abu Dhabi Intl", lat: 24.4330, lon: 54.6511 },

  // Asia
  { iata: "HND", icao: "RJTT", city: "Tokyo", name: "Haneda", lat: 35.5494, lon: 139.7798 },
  { iata: "NRT", icao: "RJAA", city: "Tokyo", name: "Narita", lat: 35.7720, lon: 140.3929 },
  { iata: "ICN", icao: "RKSI", city: "Seoul", name: "Incheon", lat: 37.4602, lon: 126.4407 },
  { iata: "PEK", icao: "ZBAA", city: "Pechino", name: "Beijing Capital", lat: 40.0799, lon: 116.6031 },
  { iata: "PVG", icao: "ZSPD", city: "Shanghai", name: "Pudong", lat: 31.1443, lon: 121.8083 },
  { iata: "HKG", icao: "VHHH", city: "Hong Kong", name: "Hong Kong Intl", lat: 22.3080, lon: 113.9185 },
  { iata: "SIN", icao: "WSSS", city: "Singapore", name: "Changi", lat: 1.3644, lon: 103.9915 },
  { iata: "BKK", icao: "VTBS", city: "Bangkok", name: "Suvarnabhumi", lat: 13.6900, lon: 100.7501 },
  { iata: "DEL", icao: "VIDP", city: "Delhi", name: "Indira Gandhi Intl", lat: 28.5562, lon: 77.1000 },
  { iata: "BOM", icao: "VABB", city: "Mumbai", name: "Chhatrapati Shivaji", lat: 19.0896, lon: 72.8656 },

  // Oceania
  { iata: "SYD", icao: "YSSY", city: "Sydney", name: "Kingsford Smith", lat: -33.9399, lon: 151.1753 },
  { iata: "MEL", icao: "YMML", city: "Melbourne", name: "Tullamarine", lat: -37.6690, lon: 144.8410 },
  { iata: "AKL", icao: "NZAA", city: "Auckland", name: "Auckland Intl", lat: -37.0082, lon: 174.7850 },

  // Africa
  { iata: "JNB", icao: "FAOR", city: "Johannesburg", name: "O.R. Tambo", lat: -26.1367, lon: 28.2411 },
  { iata: "CPT", icao: "FACT", city: "Città del Capo", name: "Cape Town Intl", lat: -33.9715, lon: 18.6021 },
  { iata: "CAI", icao: "HECA", city: "Il Cairo", name: "Cairo Intl", lat: 30.1219, lon: 31.4056 },
  { iata: "NBO", icao: "HKJK", city: "Nairobi", name: "Jomo Kenyatta", lat: -1.3192, lon: 36.9278 },
];

/**
 * Popola l'elemento <datalist id="airport-list"> con gli aeroporti disponibili.
 */
function populateAirportList() {
  const list = document.getElementById("airport-list");
  if (!list) return;
  list.innerHTML = "";
  AIRPORTS.forEach((a) => {
    const opt = document.createElement("option");
    opt.value = `${a.iata} — ${a.city} — ${a.name}`;
    opt.dataset.iata = a.iata;
    list.appendChild(opt);
  });
}

/**
 * Restituisce l'aeroporto con il codice IATA indicato (o null se non trovato).
 */
function findAirport(code) {
  const c = String(code || "").trim().toUpperCase();
  return AIRPORTS.find((a) => a.iata === c) || null;
}

/* Esportazione per Node.js (usata dagli script di fetch offline). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { AIRPORTS, populateAirportList, findAirport };
}

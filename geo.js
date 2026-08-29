/**
 * geo.js — Matematica great-circle per la rotta di volo.
 * Coordinate in gradi decimali, angoli in gradi, distanze in chilometri.
 */

const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * Distanza great-circle tra due punti (formula di Haversine), in km.
 */
function haversineDistance(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const clamped = Math.max(0, Math.min(1, a));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

/**
 * Bearing iniziale (rotta) dal punto 1 al punto 2, in gradi [0, 360).
 */
function initialBearing(lat1, lon1, lat2, lon2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaLon = toRad(lon2 - lon1);
  const y = Math.sin(deltaLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Punto intermedio sulla rotta great-circle alla frazione f (0..1).
 */
function intermediatePoint(lat1, lon1, lat2, lon2, f) {
  const phi1 = toRad(lat1);
  const lambda1 = toRad(lon1);
  const phi2 = toRad(lat2);
  const lambda2 = toRad(lon2);

  const cosDelta = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(phi1) * Math.sin(phi2) +
        Math.cos(phi1) * Math.cos(phi2) * Math.cos(lambda2 - lambda1)
    )
  );
  const delta = Math.acos(cosDelta);

  if (delta === 0) return { lat: lat1, lon: lon1 };

  const A = Math.sin((1 - f) * delta) / Math.sin(delta);
  const B = Math.sin(f * delta) / Math.sin(delta);
  const x = A * Math.cos(phi1) * Math.cos(lambda1) + B * Math.cos(phi2) * Math.cos(lambda2);
  const y = A * Math.cos(phi1) * Math.sin(lambda1) + B * Math.cos(phi2) * Math.sin(lambda2);
  const z = A * Math.sin(phi1) + B * Math.sin(phi2);

  const phi = Math.atan2(z, Math.sqrt(x * x + y * y));
  const lambda = Math.atan2(y, x);
  return { lat: toDeg(phi), lon: toDeg(lambda) };
}

/**
 * Costruisce la polilinea della rotta come array di {lat, lon}.
 */
function buildRoutePolyline(lat1, lon1, lat2, lon2, steps = 200) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    points.push(intermediatePoint(lat1, lon1, lat2, lon2, i / steps));
  }
  return points;
}

/**
 * Proietta la posizione GPS sulla polilinea e restituisce la frazione di
 * rotta completata (0..1): distanza percorsa lungo la rotta fino al punto
 * della polilinea più vicino alla posizione attuale, divisa per il totale.
 */
function projectProgress(polyline, lat, lon) {
  if (!polyline || polyline.length < 2) return 0;

  // Punto della polilinea più vicino alla posizione attuale.
  let nearestIndex = 0;
  let nearestDist = Infinity;
  for (let i = 0; i < polyline.length; i++) {
    const d = haversineDistance(lat, lon, polyline[i].lat, polyline[i].lon);
    if (d < nearestDist) {
      nearestDist = d;
      nearestIndex = i;
    }
  }

  // Distanza lungo la rotta fino al punto più vicino.
  let distanceAlong = 0;
  for (let i = 1; i <= nearestIndex; i++) {
    distanceAlong += haversineDistance(
      polyline[i - 1].lat, polyline[i - 1].lon,
      polyline[i].lat, polyline[i].lon
    );
  }

  // Distanza totale della rotta.
  let totalDistance = 0;
  for (let i = 1; i < polyline.length; i++) {
    totalDistance += haversineDistance(
      polyline[i - 1].lat, polyline[i - 1].lon,
      polyline[i].lat, polyline[i].lon
    );
  }

  if (totalDistance === 0) return 0;
  return Math.max(0, Math.min(1, distanceAlong / totalDistance));
}

/* Esportazione per Node.js (usata dagli script di fetch offline).
   Nel browser questo blocco viene ignorato perché `module` non esiste. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    haversineDistance,
    initialBearing,
    intermediatePoint,
    buildRoutePolyline,
    projectProgress,
  };
}

// Adresse exacte et distance par la route (services publics de l'IGN, Géoplateforme — gratuits, sans clé)
import { M } from "./menu.js";

export const RESTO = { lon: 3.237258, lat: 50.175323, label: "16 Rue du Général de Gaulle 59400 Cambrai" };
const GEO = "https://data.geopf.fr/geocodage/search";
const ROUTE = "https://data.geopf.fr/navigation/itineraire";
const round1 = n => Math.round(n * 10) / 10;

export const deliveryFee = km => Math.min(M.MAX_FEE, M.BASE_FEE + Math.max(0, Math.ceil(km - 1e-9) - M.BASE_KM) * M.PRICE_PER_KM);

async function getJSON(url, ms = 5000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Distance à vol d'oiseau depuis le restaurant (km)
function crowKm(lon, lat) {
  const R = 6371, rad = d => d * Math.PI / 180;
  const dLat = rad(lat - RESTO.lat), dLon = rad(lon - RESTO.lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(RESTO.lat)) * Math.cos(rad(lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// Estimation de secours si l'itinéraire ne répond pas : vol d'oiseau × 1,3
const fallbackKm = (lon, lat) => crowKm(lon, lat) * 1.3;
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

export async function routeKm(lon, lat) {
  try {
    const u = `${ROUTE}?resource=bdtopo-osrm&profile=car&optimization=shortest&distanceUnit=kilometer&getSteps=false&getBbox=false`
      + `&start=${RESTO.lon},${RESTO.lat}&end=${lon},${lat}`;
    const r = await getJSON(u);
    if (typeof r.distance !== "number") throw new Error("itinéraire vide");
    return { km: round1(r.distance), approx: false };
  } catch {
    return { km: round1(fallbackKm(lon, lat)), approx: true };
  }
}

// Valide une adresse saisie et calcule les frais. Le serveur refait toujours ce calcul lui-même.
export async function quote(q) {
  q = String(q || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (q.length < 6) throw new Error("Indiquez votre adresse de livraison");
  let f;
  try {
    const g = await getJSON(`${GEO}?index=address&limit=20&lat=${RESTO.lat}&lon=${RESTO.lon}&q=${encodeURIComponent(q)}`);
    // On ne garde que le secteur (15 km à vol d'oiseau) ; l'adresse choisie dans la liste doit correspondre exactement
    const near = (g.features || []).filter(x => crowKm(...x.geometry.coordinates) <= 15);
    f = near.find(x => norm(x.properties.label) === norm(q)) || near.find(x => (x.properties.score ?? 0) >= 0.5);
  } catch { throw new Error("Service d'adresses indisponible, réessayez dans un instant"); }
  if (!f) throw new Error("Adresse introuvable dans notre secteur : vérifiez la rue et la ville");
  if (f.properties.type !== "housenumber") throw new Error("Indiquez le numéro de rue (ex. 12 rue Saint-Georges, Cambrai)");
  const [lon, lat] = f.geometry.coordinates;
  const { km, approx } = await routeKm(lon, lat);
  const ok = km <= M.MAX_KM;
  return { label: f.properties.label, km, approx, ok, fee: ok ? deliveryFee(km) : null };
}

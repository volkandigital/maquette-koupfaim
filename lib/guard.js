// Protection contre les fausses commandes : téléphone vérifié, anti-robots, limites, clients bloqués
import { sb } from "./server.js";

const fail = m => { throw new Error(m); };

// Numéro français : renvoie "06 12 34 56 78" ou une erreur
export function normTel(v) {
  let d = String(v || "").replace(/[\s.\-()]/g, "");
  if (d.startsWith("+33")) d = "0" + d.slice(3);
  else if (d.startsWith("0033")) d = "0" + d.slice(4);
  if (!/^0[1-9]\d{8}$/.test(d)) fail("Numéro de téléphone invalide : 10 chiffres, ex. 06 12 34 56 78");
  const rest = d.slice(2);
  if (/^(\d)\1{7}$/.test(rest) || ["12345678", "23456789", "87654321", "98765432", "01234567"].includes(rest))
    fail("Numéro de téléphone invalide : indiquez votre vrai numéro, le restaurant peut vous appeler");
  return d.replace(/(\d{2})(?=\d)/g, "$1 ");
}

// Adresse IP pseudonymisée (jamais stockée en clair)
export async function ipHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!ip) return "";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("koupfaim:" + ip));
  return [...new Uint8Array(h)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Anti-robots Cloudflare Turnstile (actif seulement si la clé secrète est configurée)
export async function checkTurnstile(env, request, token) {
  if (!env.TURNSTILE_SECRET_KEY) return;
  if (!token) fail("Vérification anti-robot manquante : rechargez la page puis réessayez");
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: String(token).slice(0, 2048) });
  const ip = request.headers.get("cf-connecting-ip"); if (ip) form.append("remoteip", ip);
  let ok = false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    ok = !!(await r.json()).success;
  } catch (e) { console.error("turnstile", e); return; }   // service indisponible : on ne bloque pas les vrais clients
  if (!ok) fail("Vérification anti-robot échouée : rechargez la page puis réessayez");
}

export const MAX_ACTIVE_UNPAID = 2;   // commandes payables sur place en cours par client
export const MAX_PER_HOUR = 6;        // commandes par heure depuis une même connexion

// Règles d'usage : client bloqué → carte obligatoire ; trop de commandes non payées en cours ; spam
export async function checkLimits(env, o, ip) {
  let g;
  try { g = await sb(env, "rpc/order_guard", { method: "POST", body: JSON.stringify({ p_tel: o.tel, p_email: o.email, p_ip: ip }) }); }
  catch (e) { console.error("order_guard", e); return; }   // contrôle indisponible : la commande passe quand même
  if (g.recent >= MAX_PER_HOUR) fail("Trop de commandes en peu de temps. Appelez-nous au 03 27 74 12 88.");
  if (o.pay !== "boutique") return;
  if (g.blocked) fail("Pour cette commande, le paiement par carte en ligne est obligatoire.");
  if (g.active >= MAX_ACTIVE_UNPAID) fail(`Vous avez déjà ${g.active} commandes en cours à régler sur place : choisissez le paiement par carte en ligne ou appelez-nous au 03 27 74 12 88.`);
}

// Roue des récompenses : tirage, codes et calcul du lot (même logique que rewardCalc dans index.html)
import { M } from "./menu.js";
import { sb } from "./server.js";

const round = n => Math.round(n * 100) / 100;
export const CODE_RE = /^KF[A-HJ-NP-Z2-9]{6}$/;

export function rewardCalc(k, ls, sub) {
  if (k === "moins5") return sub >= 15 ? { a: 5 } : { err: "15 € d'achat minimum (hors frais)" };
  if (k === "canette") { const n = ls.reduce((t, l) => t + ((l.id === "bo-canette" ? 1 : 0) + (l.dr || 0)) * l.q, 0); return n ? { a: M.SUP.canette } : { err: "ajoutez une canette à votre commande" }; }
  if (k === "dessert") { const p = Math.max(0, ...ls.map(l => Math.max(/^de-/.test(l.id) ? l.b : 0, l.dp || 0))); return p ? { a: round(Math.min(p, 3.5)) } : { err: "ajoutez un dessert à votre commande" }; }
  if (k === "sandwich") { const u = ls.filter(l => /^(sw|lb|pa)-/.test(l.id)).flatMap(l => Array(l.q).fill(l.b)); return u.length >= 2 ? { a: round(Math.min(...u)) } : { err: "il faut 2 sandwichs, libanais ou paninis dans la commande" }; }
  return { err: "lot inconnu" };
}

const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => "KF" + Array.from({ length: 6 }, () => ALPHA[rnd(ALPHA.length)]).join("");
export const spinSlice = () => rnd(M.WHEEL.length);
export const publicReward = r => r && { code: r.code, prize: r.prize, label: r.label, slice: r.slice, expires_at: r.expires_at, used: !!r.used_order };

// Récompense utilisable ? (pas expirée, commande d'origine valide, pas déjà utilisée sur une commande valide)
export async function usableReward(env, code) {
  if (!CODE_RE.test(code || "")) throw new Error("Code récompense invalide");
  const rows = await sb(env, `rewards?code=eq.${code}&select=code,prize,label,expires_at,used_order,src:orders!rewards_order_id_fkey(status),usedby:orders!rewards_used_order_fkey(status,created_at)`, { headers: { prefer: "" } });
  const r = rows[0];
  if (!r) throw new Error("Code récompense introuvable");
  if (new Date(r.expires_at) < new Date()) throw new Error("Ce code récompense a expiré");
  if (!r.src || ["annulee", "attente_paiement"].includes(r.src.status)) throw new Error("Ce code récompense n'est pas valide");
  if (r.used_order && r.usedby) {
    const stale = r.usedby.status === "annulee" || (r.usedby.status === "attente_paiement" && Date.now() - new Date(r.usedby.created_at) > 15 * 60e3);
    if (!stale) throw new Error("Ce code récompense a déjà été utilisé");
  }
  return r;
}

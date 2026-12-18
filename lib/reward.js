// Roue des récompenses : tirage côté serveur, codes à usage unique, lot ajouté gratuitement à la commande
import { M } from "./menu.js";
import { sb } from "./server.js";

export const CODE_RE = /^KF[A-HJ-NP-Z2-9]{6}$/;
export const PLAT_RE = /^(sw|lb|ta|pa|bu|as|pp|me)-|^vs-(kebab|poulet)$/;   // même liste que dans index.html
const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => "KF" + Array.from({ length: 6 }, () => ALPHA[rnd(ALPHA.length)]).join("");
export const spinSlice = () => rnd(M.WHEEL.length);
export const publicReward = r => r && { code: r.code, prize: r.prize, label: r.label, slice: r.slice, expires_at: r.expires_at };

// Lot utilisable ? (existe, pas expiré, pas déjà pris par une commande valide)
export async function usableReward(env, code) {
  if (!CODE_RE.test(code || "")) throw new Error("Code du lot invalide");
  const [r] = await sb(env, `rewards?code=eq.${code}&select=code,prize,label,expires_at,used_order,usedby:orders(status,created_at)`, { headers: { prefer: "" } });
  if (!r) throw new Error("Lot introuvable");
  if (new Date(r.expires_at) < new Date()) throw new Error("Votre lot de la roue a expiré");
  if (r.used_order && r.usedby) {
    const stale = r.usedby.status === "annulee" || (r.usedby.status === "attente_paiement" && Date.now() - new Date(r.usedby.created_at) > 15 * 60e3);
    if (!stale) throw new Error("Ce lot de la roue a déjà été utilisé");
  }
  return r;
}

// Ajoute le lot à la commande (ligne à 0 €) après vérification des règles
export async function applyReward(env, o, reward) {
  const code = String((reward && reward.code) || "").trim().toUpperCase();
  const r = await usableReward(env, code);
  if (!o.lines.some(l => PLAT_RE.test(l.id))) throw new Error("Votre lot de la roue est offert avec au moins un plat acheté : ajoutez un plat à votre commande");
  const since = new Date(Date.now() - M.REWARD_PHONE_DAYS * 864e5).toISOString();
  const prev = await sb(env, `orders?tel=eq.${encodeURIComponent(o.tel)}&reward_code=not.is.null&status=not.in.(annulee,attente_paiement)&created_at=gte.${since}&select=id&limit=1`, { headers: { prefer: "" } });
  if (prev.length) throw new Error(`Un seul lot de la roue par numéro de téléphone tous les ${M.REWARD_PHONE_DAYS} jours : vous en avez déjà profité`);
  const p = M.PRIZES[r.prize];
  const opts = [];
  if (p.ch) {
    const ch = reward.ch;
    if (!p.ch.includes(ch)) throw new Error("Choisissez le parfum de votre tiramisu offert");
    opts.push("Parfum : " + ch);
  }
  opts.push("Lot de la roue · offert");
  o.lines.push({ id: "gift-" + r.prize, n: `🎁 ${p.line} OFFERT`, opts, q: 1, u: 0 });
  o.reward_code = code; o.reward_label = r.label;
}

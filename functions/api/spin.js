// POST /api/spin {t} : 1 tour de roue offert par commande passée sur le site (tirage côté serveur)
import { json, sb } from "../../lib/server.js";
import { M } from "../../lib/menu.js";
import { newCode, spinSlice, publicReward } from "../../lib/reward.js";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestPost({ request, env }) {
  let t = "";
  try { t = ((await request.json()) || {}).t || ""; } catch (e) {}
  if (!UUID.test(t)) return json({ error: "Lien de commande invalide" }, 400);
  try {
    const [o] = await sb(env, `orders?token=eq.${t}&select=id,status,created_at`, { headers: { prefer: "" } });
    if (!o) return json({ error: "Commande introuvable" }, 404);
    if (["attente_paiement", "annulee"].includes(o.status)) return json({ error: "La roue sera disponible une fois la commande confirmée" }, 409);
    if (Date.now() - new Date(o.created_at) > 7 * 864e5) return json({ error: "Le tour de roue de cette commande a expiré" }, 409);
    const [old] = await sb(env, `rewards?order_id=eq.${o.id}&select=*`, { headers: { prefer: "" } });
    if (old) return json(publicReward(old));          // déjà tourné : même résultat
    const slice = spinSlice(), prize = M.WHEEL[slice];
    const expires_at = new Date(Date.now() + M.REWARD_DAYS * 864e5).toISOString();
    for (let i = 0; i < 5; i++) {
      try {
        const [r] = await sb(env, "rewards", { method: "POST", body: JSON.stringify({ code: newCode(), order_id: o.id, prize, label: M.PRIZES[prize].label, slice, expires_at }) });
        return json(publicReward(r));
      } catch (e) {
        if (e.code !== "23505") throw e;
        const [again] = await sb(env, `rewards?order_id=eq.${o.id}&select=*`, { headers: { prefer: "" } });
        if (again) return json(publicReward(again));   // deux clics simultanés
      }
    }
    throw new Error("code");
  } catch (e) {
    console.error("spin", e);
    return json({ error: "La roue est momentanément indisponible, réessayez dans un instant" }, 500);
  }
}

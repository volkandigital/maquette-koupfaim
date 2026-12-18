// GET /api/track?t=<jeton> : suivi d'une commande par le client (jeton secret reçu à la commande)
import { json, sb } from "../../lib/server.js";
import { publicReward } from "../../lib/reward.js";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestGet({ request, env }) {
  const t = new URL(request.url).searchParams.get("t") || "";
  if (!UUID.test(t)) return json({ error: "Lien de suivi invalide" }, 400);
  try {
    const rows = await sb(env, `orders?token=eq.${t}&select=id,num,status,mode,when_label,pre,email,lines,service,discount,reward_label,reward_amount,delivery_fee,total,pay,pay_with,paid,created_at`, { headers: { prefer: "" } });
    if (!rows.length) return json({ error: "Commande introuvable" }, 404);
    const { id, ...o } = rows[0];
    const [r] = await sb(env, `rewards?order_id=eq.${id}&select=*`, { headers: { prefer: "" } });
    return json({ ...o, reward: publicReward(r) || null });
  } catch (e) {
    console.error("track", e);
    return json({ error: "Suivi momentanément indisponible" }, 500);
  }
}

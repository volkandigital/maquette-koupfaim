// POST /api/spin : 1 tour de roue offert (pas de perdant). Tirage côté serveur.
import { json, sb } from "../../lib/server.js";
import { M } from "../../lib/menu.js";
import { ipHash } from "../../lib/guard.js";
import { newCode, spinSlice, publicReward } from "../../lib/reward.js";

export async function onRequestPost({ request, env }) {
  if (M.REWARD_END && Date.now() >= Date.parse(M.REWARD_END)) return json({ error: "Le jeu de la roue est terminé, merci à tous les participants !" }, 410);
  try {
    const ip = await ipHash(request);
    const since = new Date(Date.now() - 3600e3).toISOString();  // anti-robot : 20 tours / heure / connexion
    const recent = await sb(env, `rewards?ip=eq.${ip}&created_at=gte.${since}&select=code`, { headers: { prefer: "" } });
    if (recent.length >= 20) return json({ error: "Trop de tours d'un coup : réessayez dans un moment" }, 429);
    const slice = spinSlice(), prize = M.WHEEL[slice];
    const expires_at = new Date(Date.now() + M.REWARD_HOURS * 3600e3).toISOString();
    for (let i = 0; i < 5; i++) {
      try {
        const [r] = await sb(env, "rewards", { method: "POST", body: JSON.stringify({ code: newCode(), prize, label: M.PRIZES[prize].label, slice, ip, expires_at }) });
        return json(publicReward(r));
      } catch (e) { if (e.code !== "23505") throw e; }
    }
    throw new Error("code");
  } catch (e) {
    console.error("spin", e);
    return json({ error: "La roue est momentanément indisponible, réessayez dans un instant" }, 500);
  }
}

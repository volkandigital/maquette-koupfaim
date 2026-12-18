// GET /api/reward?code=KF... : vérifie un code récompense saisi à la main (autre appareil)
import { json } from "../../lib/server.js";
import { usableReward } from "../../lib/reward.js";

export async function onRequestGet({ request, env }) {
  const code = (new URL(request.url).searchParams.get("code") || "").trim().toUpperCase();
  try {
    const r = await usableReward(env, code);
    return json({ code: r.code, prize: r.prize, label: r.label, expires_at: r.expires_at });
  } catch (e) {
    return json({ error: e.message || "Code invalide" }, /Configuration|Supabase/.test(e.message) ? 500 : 400);
  }
}

// GET /api/health : petit appel quotidien à la base (évite la mise en pause du plan gratuit Supabase)
import { json, sb } from "../../lib/server.js";
export async function onRequestGet({ env }) {
  try { await sb(env, "settings?select=key&limit=1", { headers: { prefer: "" } }); return json({ ok: true }); }
  catch (e) { return json({ ok: false }, 500); }
}

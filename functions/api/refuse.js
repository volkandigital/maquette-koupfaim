// POST /api/refuse {id} : la cuisine refuse une commande à valider (annulation + remboursement Stripe si payée)
import { json, sb, stripe } from "../../lib/server.js";
import { sendRefusal } from "../../lib/mail.js";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vérifie que l'appel vient bien du compte cuisine (jeton Supabase + table staff)
async function staffUser(env, request) {
  const tok = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok || tok === "undefined") return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_SECRET_KEY, authorization: `Bearer ${tok}` } });
  if (!r.ok) return null;
  const u = await r.json();
  if (!u || !UUID.test(u.id || "")) return null;
  const rows = await sb(env, `staff?user_id=eq.${u.id}&select=user_id`, { headers: { prefer: "" } });
  return rows.length ? u : null;
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    if (!(await staffUser(env, request))) return json({ error: "Accès réservé à la cuisine : reconnectez la tablette" }, 401);
    const { id } = await request.json().catch(() => ({}));
    if (!UUID.test(id || "")) return json({ error: "Commande invalide" }, 400);
    const [o] = await sb(env, `orders?id=eq.${id}&status=eq.a_valider`, { method: "PATCH", body: JSON.stringify({ status: "refusee" }) });
    if (!o) return json({ error: "Commande déjà traitée" }, 409);
    let refunded = false, warning = "";
    if (o.pay === "cb" && o.paid && o.stripe_session) {
      try {
        const sr = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(o.stripe_session)}`, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
        const sess = await sr.json();
        if (!sr.ok || !sess.payment_intent) throw new Error((sess.error && sess.error.message) || "paiement introuvable");
        await stripe(env, "refunds", { payment_intent: sess.payment_intent, reason: "requested_by_customer", metadata: { order_id: o.id, num: o.num } });
        refunded = true;
      } catch (e) {
        console.error("refund", e);
        warning = `Commande refusée, mais le remboursement automatique a échoué : remboursez la commande ${o.num} depuis Stripe.`;
      }
    }
    if (o.reward_code) await sb(env, `rewards?code=eq.${encodeURIComponent(o.reward_code)}`, { method: "PATCH", body: JSON.stringify({ used_order: null, used_at: null }) }).catch(() => {});
    waitUntil(sendRefusal(env, o, refunded));
    return json({ ok: true, refunded, warning });
  } catch (e) {
    console.error("refuse", e);
    return json({ error: "Refus momentanément impossible, réessayez" }, 500);
  }
}

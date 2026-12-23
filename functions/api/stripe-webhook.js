// POST /api/stripe-webhook : Stripe confirme le paiement → la commande part en cuisine (à valider)
import { json, sb, verifyStripe } from "../../lib/server.js";
import { sendConfirmation } from "../../lib/mail.js";

export async function onRequestPost({ request, env, waitUntil }) {
  const payload = await request.text();
  if (!(await verifyStripe(payload, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET)))
    return json({ error: "Signature invalide" }, 400);
  const ev = JSON.parse(payload), s = ev.data && ev.data.object, id = s && s.metadata && s.metadata.order_id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: true, ignored: true });
  try {
    if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
      if (s.payment_status === "paid") {
        const rows = await sb(env, `orders?id=eq.${id}&status=eq.attente_paiement`, { method: "PATCH", body: JSON.stringify({ paid: true, status: "a_valider" }) });
        if (rows && rows[0]) waitUntil(sendConfirmation(env, rows[0]));   // un seul envoi, même si Stripe renvoie l'événement
      }
    } else if (ev.type === "checkout.session.expired" || ev.type === "checkout.session.async_payment_failed") {
      await sb(env, `orders?id=eq.${id}&status=eq.attente_paiement`, { method: "PATCH", body: JSON.stringify({ status: "annulee" }) });
    }
    return json({ ok: true });
  } catch (e) {
    console.error("webhook", e);
    return json({ error: "Erreur base" }, 500); // Stripe réessaiera
  }
}

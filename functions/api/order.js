// POST /api/order : enregistre la commande (prix recalculés ici) et, si paiement en ligne, crée la session Stripe Checkout
import { computeOrder } from "../../lib/order.js";
import { json, sb, stripe } from "../../lib/server.js";
import { sendConfirmation } from "../../lib/mail.js";
import { quote } from "../../lib/geo.js";
import { ipHash, checkTurnstile, checkLimits } from "../../lib/guard.js";
import { usableReward, rewardCalc } from "../../lib/reward.js";

const cents = n => Math.round(n * 100);

export async function onRequestPost({ request, env, waitUntil }) {
  let o, ip = "";
  try {
    const body = await request.json();
    await checkTurnstile(env, request, body && body.ts);
    const route = body && body.mode === "delivery" ? await quote(body.address) : null;   // adresse revérifiée ici
    o = computeOrder(body, route);
    if (body.reward) {                                   // lot de la roue utilisé sur cette commande
      const code = String(body.reward).trim().toUpperCase();
      const r = await usableReward(env, code);
      const c = rewardCalc(r.prize, o.lines, o.subtotal);
      if (c.err) throw new Error(`Récompense « ${r.label} » : ${c.err}`);
      const amount = Math.min(c.a, o.subtotal);
      Object.assign(o, { reward_code: code, reward_label: r.label, reward_amount: amount, total: Math.round((o.total - amount) * 100) / 100 });
    }
    if (o.pay === "cb" && !(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)) throw new Error("Le paiement en ligne arrive bientôt : choisissez le paiement au retrait ou à la livraison");
    ip = await ipHash(request);
    await checkLimits(env, o, ip);
  } catch (e) {
    return json({ error: e.message || "Commande invalide" }, 400);
  }
  try {
    // Numéro de commande court et unique
    let row;
    for (let i = 0; i < 5 && !row; i++) {
      const num = "KF-" + (1000 + Math.floor(Math.random() * 9000));
      try {
        [row] = await sb(env, "orders", { method: "POST", body: JSON.stringify({ ...o, ip, num, status: o.pay === "cb" ? "attente_paiement" : "recue" }) });
      } catch (e) { if (e.code !== "23505") throw e; }
    }
    if (!row) throw new Error("Numéro de commande indisponible, réessayez");
    if (o.reward_code) await sb(env, `rewards?code=eq.${o.reward_code}`, { method: "PATCH", body: JSON.stringify({ used_order: row.id, used_at: new Date().toISOString() }) });

    if (o.pay !== "cb") { waitUntil(sendConfirmation(env, row)); return json({ num: row.num, token: row.token }); }

    const origin = new URL(request.url).origin;
    const items = o.lines.map(l => ({
      quantity: l.q,
      price_data: { currency: "eur", unit_amount: cents(l.u), product_data: { name: l.n, ...(l.opts.length ? { description: l.opts.join(" · ").slice(0, 500) } : {}) } },
    }));
    items.push({ quantity: 1, price_data: { currency: "eur", unit_amount: cents(o.service), product_data: { name: "Frais de service" } } });
    if (o.delivery_fee) items.push({ quantity: 1, price_data: { currency: "eur", unit_amount: cents(o.delivery_fee), product_data: { name: `Livraison (${o.zone})` } } });
    const params = {
      mode: "payment", locale: "fr", customer_email: o.email, client_reference_id: row.num,
      success_url: `${origin}/?suivi=${row.token}`,
      cancel_url: `${origin}/?annule=${row.token}`,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      metadata: { order_id: row.id, num: row.num },
      payment_intent_data: { description: `Commande ${row.num} – Le Koup'Faim`, metadata: { order_id: row.id, num: row.num } },
    };
    items.forEach((it, i) => { params[`line_items[${i}]`] = it; });
    if (o.reward_amount) {                               // lot de la roue : bon de réduction Stripe à usage unique
      const cp = await stripe(env, "coupons", { amount_off: cents(o.reward_amount), currency: "eur", duration: "once", max_redemptions: 1, name: `Récompense ${o.reward_label}`.slice(0, 40) });
      params["discounts[0][coupon]"] = cp.id;
    }
    const session = await stripe(env, "checkout/sessions", params);
    await sb(env, `orders?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({ stripe_session: session.id }) });
    return json({ num: row.num, token: row.token, url: session.url });
  } catch (e) {
    console.error("order", e);
    return json({ error: "Le service de commande est momentanément indisponible. Appelez-nous au 03 27 74 12 88." }, 500);
  }
}

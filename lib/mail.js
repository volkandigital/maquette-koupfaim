// E-mail de confirmation de commande (support durable exigé pour la vente à distance)
// Envoyé via Resend. Sans clé RESEND_API_KEY, rien n'est envoyé (le site fonctionne quand même).

const eur = n => (Math.round(n * 100) / 100).toFixed(2).replace(".", ",") + " €";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function confirmationEmail(o, site) {
  const del = o.mode === "delivery";
  const track = `${site}/?suivi=${o.token}`;
  const row = (a, b, s = "") => `<tr><td style="padding:6px 0;${s}">${a}</td><td style="padding:6px 0;text-align:right;white-space:nowrap;${s}">${b}</td></tr>`;
  const lines = o.lines.map(l =>
    row(`<b>${l.q} × ${esc(l.n)}</b>${l.opts.length ? `<br><span style="color:#777;font-size:13px">${esc(l.opts.join(" · "))}</span>` : ""}`, eur(l.u * l.q))
  ).join("");
  const pay = o.pay === "cb"
    ? "Payée en ligne par carte bancaire."
    : `À régler ${del ? "à la livraison" : "au retrait"}${o.pay_with ? " : " + o.pay_with.toLowerCase() : ""}.`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f1ea;font-family:Arial,Helvetica,sans-serif;color:#1c1c1e">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:14px;padding:24px">
  <h1 style="margin:0 0 4px;font-size:22px;color:#e8431b">Le Koup'Faim</h1>
  <p style="margin:0 0 18px;color:#555">Merci ${esc(o.name)}, votre commande est bien reçue.</p>
  <p style="font-size:26px;font-weight:bold;margin:0">${esc(o.num)}</p>
  <p style="margin:6px 0 16px">${del ? "🛵 Livraison" : "🥡 À emporter"} · ${o.pre ? "Précommande · " : ""}prévue : <b>${esc(o.when_label)}</b>${del ? `<br>📍 ${esc(o.address)}` : "<br>📍 16 rue du Général de Gaulle, 59400 Cambrai"}</p>
  <table style="width:100%;border-collapse:collapse;font-size:15px;border-top:1px solid #eee">${lines}
   ${row("Frais de service", eur(o.service), "border-top:1px solid #eee")}
   ${+o.delivery_fee ? row("Livraison", eur(o.delivery_fee)) : ""}
   ${+o.discount ? row(`Réduction paiement ${del ? "à la livraison" : "au retrait"}`, "−" + eur(o.discount), "color:#2f7d3c") : ""}
   ${row("<b>Total TTC</b>", `<b>${eur(o.total)}</b>`, "border-top:2px solid #1c1c1e;font-size:17px")}
  </table>
  <p style="margin:16px 0">${pay}</p>
  ${o.note ? `<p style="margin:0 0 16px;color:#555">Votre note : ${esc(o.note)}</p>` : ""}
  <p style="margin:20px 0"><a href="${track}" style="background:#e8431b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;font-weight:bold;display:inline-block">Suivre ma commande</a></p>
  <p style="margin:0;color:#555">Une question ? Appelez-nous au <a href="tel:+33327741288" style="color:#e8431b">03 27 74 12 88</a>.</p>
 </div>
 <p style="font-size:12px;color:#777;line-height:1.5;margin:16px 4px">
  Vendeur : GOURAYA SAS (Le Koup'Faim), capital 1 000 €, 16 rue du Général de Gaulle, 59400 Cambrai · SIRET 802 633 644 00017 · TVA FR07802633644.<br>
  Commande passée sur ${esc(site.replace(/^https?:\/\//, ""))} le ${new Date(o.created_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}, soumise à nos <a href="${site}/#cgv" style="color:#777">conditions générales de vente</a>.
  Plats préparés à la demande : pas de droit de rétractation (art. L221-28 du Code de la consommation).
 </p>
</div></body></html>`;
  const text = [
    `Le Koup'Faim — commande ${o.num}`, "",
    `Merci ${o.name}, votre commande est bien reçue.`,
    `${del ? "Livraison" : "À emporter"} prévue : ${o.when_label}${del ? " — " + o.address : ""}`, "",
    ...o.lines.map(l => `${l.q} × ${l.n}${l.opts.length ? " (" + l.opts.join(", ") + ")" : ""} : ${eur(l.u * l.q)}`),
    `Frais de service : ${eur(o.service)}`,
    ...(+o.delivery_fee ? [`Livraison : ${eur(o.delivery_fee)}`] : []),
    ...(+o.discount ? [`Réduction : −${eur(o.discount)}`] : []),
    `Total TTC : ${eur(o.total)}`, pay, "",
    `Suivre ma commande : ${track}`, "Questions : 03 27 74 12 88", "",
    "GOURAYA SAS (Le Koup'Faim), 16 rue du Général de Gaulle, 59400 Cambrai, SIRET 802 633 644 00017.",
    "Plats préparés à la demande : pas de droit de rétractation (art. L221-28 du Code de la consommation).",
  ].join("\n");
  return { subject: `Votre commande ${o.num} — Le Koup'Faim`, html, text };
}

export async function sendConfirmation(env, o) {
  if (!env.RESEND_API_KEY || !o || !o.email) return;
  const site = env.SITE_URL || "https://lekoupfaim.fr";
  const m = confirmationEmail(o, site);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM || "Le Koup'Faim <commandes@lekoupfaim.fr>",
        to: [o.email], reply_to: env.MAIL_REPLY_TO || "contact@lekoupfaim.fr",
        subject: m.subject, html: m.html, text: m.text,
      }),
    });
    if (!r.ok) console.error("resend", r.status, await r.text());
  } catch (e) { console.error("resend", e); }
}

// E-mail au client quand la cuisine refuse sa commande
export async function sendRefusal(env, o, refunded) {
  if (!env.RESEND_API_KEY || !o || !o.email) return;
  const txt = `Bonjour ${o.name},\n\nDésolé, le restaurant ne peut pas prendre votre commande ${o.num} pour le moment.`
    + (refunded ? "\nVous êtes remboursé sur votre carte bancaire (le délai dépend de votre banque, en général quelques jours)." : "")
    + "\n\nPour toute question : 03 27 74 12 88.\n\nLe Koup'Faim, 16 rue du Général de Gaulle, 59400 Cambrai";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f1ea;font-family:Arial,Helvetica,sans-serif;color:#1c1c1e"><div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:14px;padding:24px"><h1 style="margin:0 0 12px;font-size:22px;color:#e8431b">Le Koup'Faim</h1>${txt.split("\n").map(l => l ? `<p style="margin:0 0 8px">${esc(l)}</p>` : "").join("")}</div></div></body></html>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM || "Le Koup'Faim <commandes@lekoupfaim.fr>",
        to: [o.email], reply_to: env.MAIL_REPLY_TO || "contact@lekoupfaim.fr",
        subject: `Commande ${o.num} refusée — Le Koup'Faim`, html, text: txt,
      }),
    });
    if (!r.ok) console.error("resend", r.status, await r.text());
  } catch (e) { console.error("resend", e); }
}

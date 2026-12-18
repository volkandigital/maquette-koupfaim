// Recalcul côté serveur de chaque ligne et des totaux.
// Le navigateur n'envoie que les choix (id, sel, q) : les noms, options et prix sont reconstruits ici,
// avec la même logique que la fiche produit de index.html.
import { normTel } from "./guard.js";
import { M } from "./menu.js";

const ITEMS = Object.fromEntries(M.ITEMS.map(i => [i.id, i]));
const round = n => Math.round(n * 100) / 100;
const fail = msg => { throw new Error(msg); };
const isStr = v => typeof v === "string";
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

function counts(o, allowed, max, label) {
  if (o == null) return {};
  if (typeof o !== "object" || Array.isArray(o)) fail(`${label} invalide`);
  const out = {};
  for (const [k, n] of Object.entries(o)) {
    if (!allowed.includes(k) || !Number.isInteger(n) || n < 1 || n > max) fail(`${label} invalide`);
    out[k] = n;
  }
  if (sum(out) > max) fail(`${label} : ${max} maximum`);
  return out;
}

export function buildLine(raw) {
  const it = ITEMS[raw && raw.id];
  if (!it) fail("Produit inconnu");
  if (it.p == null) fail(`Prix à confirmer pour « ${it.n} » : produit à commander au comptoir`);
  const q = raw.q;
  if (!Number.isInteger(q) || q < 1 || q > 99) fail("Quantité invalide");
  const s = raw.sel || {};
  const opts = [];
  let name = it.n, p = it.p;

  // Tacos : taille + viandes
  if (it.tacos) {
    const sz = M.TACOS_SIZES.find(x => x.k === s.size) || fail("Taille de tacos invalide");
    const meats = Array.isArray(s.meats) ? s.meats : [];
    if (meats.length !== sz.v || meats.some(m => !M.TACOS_MEATS.includes(m)))
      fail(`Choisissez ${sz.v} viande(s) pour le ${sz.n}`);
    name = sz.n; p = sz.p; opts.push("Viandes : " + [...new Set(meats)].map(m => { const n = meats.filter(x => x === m).length; return n > 1 ? `${n} × ${m}` : m; }).join(", "));
  }
  // Choix obligatoire (viande du pain pizza, parfum, boisson…)
  if (it.ch) {
    if (!isStr(s.choice) || !it.ch.o.includes(s.choice)) fail(`Choix manquant pour « ${it.n} »`);
    opts.push(`${it.ch.t} : ${s.choice}`);
  } else if (s.choice) fail("Option invalide");
  if (it.kid) {
    if (!M.DRINKS.includes(s.kidDrink)) fail("Boisson du menu manquante");
    opts.push("Boisson : " + s.kidDrink);
  }
  // Sauce incluse
  if (it.s) {
    if (!isStr(s.sauce) || !["Sans sauce", ...M.SAUCES].includes(s.sauce)) fail(`Sauce manquante pour « ${it.n} »`);
    opts.push("Sauce : " + s.sauce);
  }
  // Sauces en plus
  const xsOk = it.s || it.fr || /^(fr|tm)-/.test(it.id);
  const xs = counts(s.xs, xsOk ? M.SAUCES : [], M.MAX_SAUCES, "Suppléments sauce");
  const qtxt = o => Object.entries(o).map(([k, n]) => n > 1 ? `${n} × ${k}` : k).join(", ");
  if (Object.keys(xs).length) opts.push("+ Sauce : " + qtxt(xs));
  p += sum(xs) * M.SUP.sauce;
  // Crudités (obligatoires sur les plats concernés)
  const crudOk = !!it.s && !it.tacos && !it.kidMenu && !it.id.startsWith("vs-");
  const crud = Array.isArray(s.crud) ? s.crud : [];
  if (crud.some(x => ![...M.CRUDITES, M.NO_CRUD].includes(x)) || new Set(crud).size !== crud.length) fail("Crudités invalides");
  if (crudOk) {
    if (!crud.length) fail(`Choisissez les crudités pour « ${it.n} »`);
    if (crud.includes(M.NO_CRUD) && crud.length > 1) fail("Crudités invalides");
    opts.push(crud.includes(M.NO_CRUD) ? M.NO_CRUD : "Crudités : " + crud.join(", "));
  } else if (crud.length) fail("Option invalide");
  // Suppléments fromage / viande
  const cheese = counts(s.cheese, it.sup ? M.CHEESES : [], M.MAX_CHEESE, "Suppléments fromage");
  if (Object.keys(cheese).length) opts.push("+ Fromage : " + qtxt(cheese));
  p += sum(cheese) * M.SUP.fromage;
  const xm = counts(s.xm, it.sup ? Object.keys(M.MEAT_SUP) : [], M.MAX_XMEAT, "Suppléments viande");
  if (Object.keys(xm).length) opts.push("+ Viande : " + qtxt(xm));
  p += Object.entries(xm).reduce((a, [m, n]) => a + M.MEAT_SUP[m] * n, 0);
  // Frites à côté (tacos)
  if (s.tFries) {
    const f = (it.tacos && M.FRIES_SIDE.find(x => x.k === s.tFries)) || fail("Frites invalides");
    opts.push("+ " + f.n); p += f.p;
  }
  // Boissons en plus (autant que voulu, dans la limite de MAX_DRINKS)
  const drinks = counts(s.drinks, it.x ? [...M.DRINKS, "Eau"] : [], M.MAX_DRINKS, "Boissons");
  if (Object.keys(drinks).length) opts.push("+ Boisson : " + qtxt(drinks));
  p += Object.entries(drinks).reduce((a, [d, n]) => a + (d === "Eau" ? M.SUP.eau : M.SUP.canette) * n, 0);
  // « Envie d'un dessert ? » : desserts de la carte, un par parfum
  const desserts = counts(s.desserts, it.x ? Object.keys(DESSERT_PRICE) : [], M.MAX_DESSERTS, "Desserts");
  if (Object.keys(desserts).length) opts.push("+ Dessert : " + qtxt(desserts));
  p += Object.entries(desserts).reduce((a, [d, n]) => a + DESSERT_PRICE[d] * n, 0);
  // Champs utilisés par la roue des récompenses : prix de base, canettes et dessert pris en supplément
  const dr = Object.entries(drinks).reduce((t, [d, n]) => t + (d === "Eau" ? 0 : n), 0);
  const dp = Object.keys(desserts).reduce((m, d) => Math.max(m, DESSERT_PRICE[d]), 0);
  return { id: it.id, n: name, opts, q, u: round(p), b: it.p, dr, dp };
}

const DESSERT_PRICE = Object.fromEntries(M.ITEMS.filter(it => it.id.startsWith("de-"))
  .flatMap(it => it.ch ? it.ch.o.map(o => [`${it.n} · ${o}`, it.p]) : [[it.n, it.p]]));

const clean = (v, max) => (isStr(v) ? v.trim().replace(/[\u0000-\u001f]/g, " ") : "").slice(0, max);

// Valide la commande complète et calcule les montants. Renvoie l'objet à enregistrer.
export function computeOrder(b, route) {
  if (!b || typeof b !== "object") fail("Commande invalide");
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 80) fail("Panier vide ou trop grand");
  const mode = b.mode === "delivery" ? "delivery" : b.mode === "collect" ? "collect" : fail("Mode invalide");
  const pay = b.pay === "cb" ? "cb" : b.pay === "boutique" ? "boutique" : fail("Paiement invalide");
  const pay_with = pay === "boutique" ? (M.PAY_WITH.includes(b.payWith) ? b.payWith : fail("Choisissez votre moyen de paiement")) : "";
  const name = clean(b.name, 60), email = clean(b.email, 120).toLowerCase();
  if (!name) fail("Indiquez votre prénom");
  const tel = normTel(clean(b.tel, 25));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail("Adresse e-mail invalide");

  const lines = b.lines.map(buildLine);
  const subtotal = round(lines.reduce((a, l) => a + l.u * l.q, 0));
  let delivery_fee = 0, address = "", zone = "";
  if (mode === "delivery") {
    if (!route) fail("Indiquez votre adresse de livraison");
    if (!route.ok) fail(`Hors zone : ${String(route.km).replace(".", ",")} km, livraison jusqu'à ${M.MAX_KM} km`);
    if (subtotal < M.MIN_DELIVERY) fail(`Minimum ${M.MIN_DELIVERY} € de commande pour la livraison`);
    const extra = clean(b.addr2, 120);
    delivery_fee = route.fee;
    address = route.label + (extra ? ` (${extra})` : "");
    zone = `${String(route.km).replace(".", ",")} km${route.approx ? " (estimé)" : ""}`;
  }
  const service = M.SERVICE_FEE;
  const discount = pay === "boutique" ? Math.min(M.PAY_DISCOUNT, subtotal) : 0;
  const total = round(subtotal + delivery_fee + service - discount);
  return {
    mode, pay, pay_with, name, tel, email, address, zone,
    when_label: clean(b.when, 60) || "Dès que possible",
    pre: !!b.pre, note: clean(b.note, 300),
    lines, subtotal, service, discount, delivery_fee, total,
  };
}

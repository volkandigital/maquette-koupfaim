// Extrait la carte et les prix de index.html vers lib/menu.js
// (le serveur recalcule tous les prix à partir de ce fichier). À relancer après chaque modif de prix :
//   node scripts/build-menu.mjs
import fs from "node:fs"; import vm from "node:vm";
const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const a = html.indexOf("const SAUCES = ["), b = html.indexOf("\n];", html.indexOf("const MENU = ["));
if (a < 0 || b < 0) throw new Error("Bloc carte introuvable dans index.html");
const code = html.slice(a, b + 3) + `
;__out = {SAUCES,CRUDITES,NO_CRUD,CHEESES,MAX_CHEESE,MAX_DRINKS,MAX_DESSERTS,MEAT_SUP,MAX_SAUCES,MAX_XMEAT,DRINKS,SUP,TACOS_SIZES,FRIES_SIDE,TACOS_MEATS,
 MAX_KM,BASE_KM,BASE_FEE,PRICE_PER_KM,MAX_FEE,MIN_DELIVERY,SERVICE_FEE,PAY_DISCOUNT,PAY_WITH,REWARD_HOURS,REWARD_END,REWARD_PHONE_DAYS,PRIZES,WHEEL,
 ITEMS: MENU.flatMap(c=>c.items).map(({id,n,p,s,fr,x,sup,ch,kid,kidMenu,tacos,unit})=>({id,n,p,s,fr,x,sup,ch,kid,kidMenu,tacos,unit}))};`;
const ctx = { LS: { get: (k, d) => d, set() {} }, __out: null, cart: [], order: {} };
vm.runInNewContext(code, ctx);
const out = "// Fichier généré par scripts/build-menu.mjs — ne pas modifier à la main\nexport const M = " + JSON.stringify(ctx.__out) + ";\n";
fs.writeFileSync(new URL("../lib/menu.js", import.meta.url), out);
console.log("OK :", ctx.__out.ITEMS.length, "produits");

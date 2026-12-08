# Le Koup’Faim — site de commande en ligne

Site du kebab **Le Koup’Faim**, 16 rue du Général de Gaulle, 59400 Cambrai : carte, commande à emporter ou en livraison (Cambrésis, 15 km), paiement en ligne (Stripe) ou au retrait / à la livraison, écran cuisine en temps réel avec impression des tickets.

Réalisé par **NK Digital**.

## Organisation

| Dossier | Rôle |
|---|---|
| `public/` | Le site (une page `index.html` + photos `img/`) servi par Cloudflare Pages |
| `functions/api/` | Fonctions serveur Cloudflare : `order` (création + Stripe), `track` (suivi client), `stripe-webhook` (paiement confirmé), `health` |
| `lib/` | Code serveur partagé : recalcul des prix (`order.js`), carte générée (`menu.js`) |
| `supabase/schema.sql` | Base de données (commandes, réglages, comptes cuisine) |
| `scripts/build-menu.mjs` | Regénère `lib/menu.js` depuis la carte de `index.html` |

## Changer un prix

1. Modifier la carte dans `public/index.html` (constantes `MENU`, `SUP`, `MEAT_SUP`…).
2. Lancer `node scripts/build-menu.mjs` (le serveur recalcule tous les prix à partir de `lib/menu.js`).
3. Pousser sur `main` : Cloudflare redéploie tout seul.

## Variables d’environnement (Cloudflare Pages → Settings → Variables and secrets)

| Nom | Valeur |
|---|---|
| `SUPABASE_URL` | `https://phwxqvfvkliuumpacixc.supabase.co` |
| `SUPABASE_SECRET_KEY` | clé secrète Supabase (`sb_secret_…`) — **chiffrée** |
| `STRIPE_SECRET_KEY` | clé secrète Stripe (`sk_test_…` puis `sk_live_…`) — **chiffrée** |
| `STRIPE_WEBHOOK_SECRET` | secret du webhook Stripe (`whsec_…`) — **chiffré** |
| `RESEND_API_KEY` | clé Resend (`re_…`, envoi limité à lekoupfaim.fr) pour l'e-mail de confirmation — **chiffrée** |

Webhook Stripe : `https://lekoupfaim.pages.dev/api/stripe-webhook`, événements `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.

## Écran cuisine

`https://lekoupfaim.fr/#cuisine` sur la tablette du comptoir, connexion avec le compte cuisine (créé dans Supabase → Authentication, puis ajouté à la table `staff`). Les tickets s’impriment via l’appli Star PassPRNT (Android) sur la TSP143IIIBi.

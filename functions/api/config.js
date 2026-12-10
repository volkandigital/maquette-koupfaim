// GET /api/config : options publiques du site (paiement en ligne actif ou non)
import { json } from "../../lib/server.js";
export const onRequestGet = ({ env }) => json({ cb: !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET), ts: (env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY) || "" });

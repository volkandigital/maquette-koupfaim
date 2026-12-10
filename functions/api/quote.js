// GET /api/quote?q=<adresse> : distance par la route et frais de livraison pour une adresse
import { json } from "../../lib/server.js";
import { quote } from "../../lib/geo.js";

export async function onRequestGet({ request }) {
  try { return json(await quote(new URL(request.url).searchParams.get("q"))); }
  catch (e) { return json({ error: e.message }, 400); }
}

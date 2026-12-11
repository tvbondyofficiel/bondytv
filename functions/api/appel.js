// Appel vidéo entre inscrits (habitant avec un pro). La vidéo passe directement d'un navigateur à l'autre (WebRTC) :
// ce fichier ne sert qu'à transmettre l'offre et la réponse. Aucun coût de serveur vidéo.
// Clés KV : ap:<destinataire> appel entrant (60 s) · ar:<appelant> réponse ou fin d'appel (60 s) · ah:<moi>:<heure> cadence
import { json, session, sameOrigin, abrege } from "../_lib/tribune.js";

const ROLES = ["habitant", "association", "commerce"];
const PAR_HEURE = 12, TTL = 60, MAX_SDP = 16000;
const nomDe = (a) => (a.role === "habitant" ? abrege(a.nom) : a.structure || a.nom);
const frais = (x) => x && Date.now() - x.ts < 60000;

function sdpOk(o) { return o && o.type && /^(offer|answer)$/.test(o.type) && typeof o.sdp === "string" && o.sdp.length > 20 && o.sdp.length < MAX_SDP; }

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ connecte: false });
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ connecte: false }, 200, { "Cache-Control": "no-store" });
  const [ap, ar] = await Promise.all([env.VOTES.get("ap:" + me.id, "json"), env.VOTES.get("ar:" + me.id, "json")]);
  return json({ connecte: true, entrant: frais(ap) ? { de: ap.de, nom: ap.deNom, offre: ap.offre } : null, reponse: frais(ar) ? ar : null }, 200, { "Cache-Control": "no-store" });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ error: "non_connecte" }, 401);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  const id = String(b.id || "");
  if (!/^u[a-f0-9]{10}$/.test(id) || id === me.id) return json({ error: "requete" }, 400);
  const action = String(b.action || "");

  if (action === "appeler") {
    if (!sdpOk(b.offre) || b.offre.type !== "offer") return json({ error: "requete" }, 400);
    const cible = await env.VOTES.get("ta:" + id, "json");
    if (!cible || !cible.actif || !ROLES.includes(cible.role)) return json({ error: "destinataire" }, 404);
    if (me.role === "habitant" && cible.role === "habitant") return json({ error: "regle" }, 403);
    if (await env.VOTES.get("bl:" + id + ":" + me.id)) return json({ error: "bloque" }, 403);
    if (await env.VOTES.get("bl:" + me.id + ":" + id)) return json({ error: "tu_as_bloque" }, 403);
    // il faut avoir déjà échangé des messages
    if (!(await env.VOTES.get("mi:" + me.id + ":" + id)) && !(await env.VOTES.get("mi:" + id + ":" + me.id))) return json({ error: "pas_de_conversation" }, 403);
    const h = "ah:" + me.id + ":" + Math.floor(Date.now() / 3600000);
    const n = parseInt((await env.VOTES.get(h)) || "0", 10);
    if (n >= PAR_HEURE) return json({ error: "trop_vite" }, 429);
    const deja = await env.VOTES.get("ap:" + id, "json");
    if (frais(deja) && deja.de !== me.id) return json({ error: "occupe" }, 409);
    await env.VOTES.put(h, String(n + 1), { expirationTtl: 7200 });
    await env.VOTES.delete("ar:" + me.id);
    await env.VOTES.put("ap:" + id, JSON.stringify({ de: me.id, deNom: nomDe(me), offre: b.offre, ts: Date.now() }), { expirationTtl: TTL });
    return json({ ok: true });
  }
  if (action === "repondre") {
    const ap = await env.VOTES.get("ap:" + me.id, "json");
    if (!frais(ap) || ap.de !== id) return json({ error: "expire" }, 410);
    if (!sdpOk(b.reponse) || b.reponse.type !== "answer") return json({ error: "requete" }, 400);
    await env.VOTES.put("ar:" + id, JSON.stringify({ de: me.id, reponse: b.reponse, ts: Date.now() }), { expirationTtl: TTL });
    await env.VOTES.delete("ap:" + me.id);
    return json({ ok: true });
  }
  if (action === "raccrocher") {
    const ap = await env.VOTES.get("ap:" + me.id, "json");
    if (ap && ap.de === id) await env.VOTES.delete("ap:" + me.id);
    const mien = await env.VOTES.get("ap:" + id, "json");
    if (mien && mien.de === me.id) await env.VOTES.delete("ap:" + id);
    await env.VOTES.put("ar:" + id, JSON.stringify({ de: me.id, fin: true, ts: Date.now() }), { expirationTtl: TTL });
    return json({ ok: true });
  }
  if (action === "vu") { await env.VOTES.delete("ar:" + me.id); return json({ ok: true }); }
  return json({ error: "action" }, 400);
}

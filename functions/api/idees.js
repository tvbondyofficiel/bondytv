// Boîte à idées : les habitants proposent un sujet, les autres votent. Publication automatique si le détecteur ne voit rien d'anormal (sinon l'idée attend Mohammed). Un vote par personne et par idée.
import { analyser } from "../_lib/alerte.js";
import { sendMail } from "../_lib/mail.js";
import { json, sameOrigin, cleanLine, clean, listPrefix, newToken, modAllowed, limit, sha } from "../_lib/tribune.js";

const JOURS = 120, ttl = () => ({ expirationTtl: 60 * 60 * 24 * JOURS });
const pub = (b) => ({ id: b.id, titre: b.titre, quartier: b.quartier || "", votes: b.votes || 0 });

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ idees: [] }, 200, { "Cache-Control": "public, max-age=60" });
  const url = new URL(request.url);
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    return json({ idees: (await listPrefix(env, "id:")).sort((a, b) => b.ts - a.ts) });
  }
  const tous = (await listPrefix(env, "id:")).filter((b) => b.statut === "publie").sort((a, b) => (b.votes || 0) - (a.votes || 0) || b.ts - a.ts).slice(0, 30);
  return json({ idees: tous.map(pub) }, 200, { "Cache-Control": "public, max-age=30" });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let m;
  try { m = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }

  if (modAllowed(request, env)) {
    const cle = String(m.cle || "");
    if (!/^id:[a-z0-9-]+$/i.test(cle)) return json({ error: "requete" }, 400);
    const b = await env.VOTES.get(cle, "json");
    if (!b) return json({ error: "introuvable" }, 404);
    if (m.action === "valider") { b.statut = "publie"; await env.VOTES.put(cle, JSON.stringify(b), ttl()); return json({ ok: true }); }
    if (m.action === "retirer") { b.statut = "retire"; await env.VOTES.put(cle, JSON.stringify(b), ttl()); return json({ ok: true }); }
    if (m.action === "supprimer") { await env.VOTES.delete(cle); return json({ ok: true }); }
    return json({ error: "action" }, 400);
  }

  if (m.action === "voter") {
    const id = String(m.id || "");
    if (!/^[a-z0-9-]+$/i.test(id)) return json({ error: "requete" }, 400);
    if (!(await limit(env, request, "idee-vote", 40, 3600))) return json({ error: "trop" }, 429);
    const b = await env.VOTES.get("id:" + id, "json");
    if (!b || b.statut !== "publie") return json({ error: "introuvable" }, 404);
    const qui = await sha(env, "idv:" + (request.headers.get("CF-Connecting-IP") || "?") + "|" + (request.headers.get("User-Agent") || ""));
    const kv = "idv:" + id + ":" + qui;
    if (await env.VOTES.get(kv)) return json({ error: "deja", votes: b.votes || 0 }, 409);
    await env.VOTES.put(kv, "1", ttl());
    b.votes = (b.votes || 0) + 1;
    await env.VOTES.put("id:" + id, JSON.stringify(b), ttl());
    return json({ ok: true, votes: b.votes });
  }

  if (m.action !== "proposer") return json({ error: "action" }, 400);
  if (m.botcheck) return json({ ok: true });
  if (!(await limit(env, request, "idee-prop", 3, 86400))) return json({ error: "trop" }, 429);
  const titre = cleanLine(m.titre, 140), quartier = cleanLine(m.quartier, 60), pourquoi = clean(m.pourquoi, 800), email = cleanLine(m.email, 120);
  if (titre.length < 8) return json({ error: "titre" }, 400);
  const alertes = analyser([titre, quartier, pourquoi], 0);
  const id = Date.now() + "-" + newToken().slice(0, 6);
  const rec = { id, titre, quartier, pourquoi, email, ts: Date.now(), votes: 0, statut: alertes.length ? "attente" : "publie", alertes };
  await env.VOTES.put("id:" + id, JSON.stringify(rec), ttl());
  try {
    await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: (alertes.length ? "Idée à valider : " : "Nouvelle idée de sujet : ") + titre.slice(0, 60), text: "Idée : " + titre + "\nQuartier : " + (quartier || "non précisé") + "\nPourquoi : " + (pourquoi || "non précisé") + "\nE-mail : " + (email || "non donné") + (alertes.length ? "\n\nBloquée par le détecteur : " + alertes.join(" ; ") + "\nElle n'est pas publiée." : "\n\nElle est publiée sur la page Participer.") });
  } catch (e) {}
  return json({ ok: true, publie: !alertes.length });
}

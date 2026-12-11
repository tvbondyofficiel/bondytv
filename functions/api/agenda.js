// Agenda des associations : lecture publique, écriture réservée aux comptes « association » connectés.
import { json, session, sameOrigin, cleanLine, clean, validLink, listPrefix, newToken } from "../_lib/tribune.js";

const MAX_EVENTS = 60;
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T12:00:00Z"));
const okHeure = (h) => h === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const pub = (e) => ({ id: e.id, asso: e.structure, titre: e.titre, date: e.date, heure: e.heure || "", lieu: e.lieu || "", texte: e.texte || "", lien: e.lien || "" });

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ evenements: [] }, 200, { "Cache-Control": "public, max-age=60" });
  const url = new URL(request.url);
  const acc = url.searchParams.get("moi") === "1" ? await session(request, env) : null;
  if (url.searchParams.get("moi") === "1") {
    if (!acc) return json({ error: "non_connecte" }, 401);
    const mes = (await listPrefix(env, "ag:" + acc.id + ":")).sort((a, b) => (a.date + (a.heure || "")).localeCompare(b.date + (b.heure || "")));
    return json({ evenements: mes.map(pub) });
  }
  const today = new Date().toISOString().slice(0, 10);
  let all = await listPrefix(env, "ag:");
  const asso = url.searchParams.get("asso");
  if (asso) all = all.filter((e) => e.structure === asso);
  all = all.filter((e) => e.date >= today).sort((a, b) => (a.date + (a.heure || "")).localeCompare(b.date + (b.heure || "")));
  return json({ evenements: all.slice(0, 100).map(pub) }, 200, { "Cache-Control": "public, max-age=60" });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  const acc = await session(request, env);
  if (!acc) return json({ error: "non_connecte" }, 401);
  if (acc.role !== "association") return json({ error: "role" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }

  if (b.action === "ajouter") {
    const titre = cleanLine(b.titre, 120), date = String(b.date || ""), heure = String(b.heure || ""), lieu = cleanLine(b.lieu, 160);
    const texte = clean(b.texte, 1000);
    const lien = b.lien ? String(b.lien).trim() : "";
    if (!titre) return json({ error: "titre" }, 400);
    if (!okDate(date)) return json({ error: "date" }, 400);
    if (!okHeure(heure)) return json({ error: "heure" }, 400);
    if (lien && !validLink(lien)) return json({ error: "lien" }, 400);
    if ((await listPrefix(env, "ag:" + acc.id + ":")).length >= MAX_EVENTS) return json({ error: "trop" }, 400);
    const id = Date.now().toString(36) + newToken().slice(0, 6);
    const rec = { id, asso: acc.id, structure: acc.structure || acc.nom, titre, date, heure, lieu, texte, lien, ts: Date.now() };
    // supprimé automatiquement 60 jours après la date de l'événement
    const exp = Math.floor(Date.parse(date + "T23:59:59Z") / 1000) + 60 * 86400;
    await env.VOTES.put("ag:" + acc.id + ":" + id, JSON.stringify(rec), { expiration: Math.max(exp, Math.floor(Date.now() / 1000) + 120) });
    return json({ ok: true, id });
  }
  if (b.action === "supprimer") {
    const id = String(b.id || "").replace(/[^a-z0-9]/gi, "");
    if (!id) return json({ error: "requete" }, 400);
    await env.VOTES.delete("ag:" + acc.id + ":" + id);
    return json({ ok: true });
  }
  return json({ error: "action" }, 400);
}

// Agenda des associations : lecture publique, écriture pour les habitants, entreprises et associations connectés (publication immédiate, Bondy TV prévenu par e-mail).
import { json, session, sameOrigin, cleanLine, clean, validLink, listPrefix, newToken, modAllowed } from "../_lib/tribune.js";
import { sendMail } from "../_lib/mail.js";

const MAX_EVENTS = 60;
// Un habitant signe de son prénom et de l'initiale de son nom.
const signature = (nom) => { const m = String(nom || "").trim().split(/\s+/); return m.length > 1 ? m[0] + " " + m[m.length - 1][0].toUpperCase() + "." : m[0] || "Un habitant"; };
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T12:00:00Z"));
const okHeure = (h) => h === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const pub = (e) => ({ cle: e.cle, statut: e.statut || "attente", id: e.id, asso: e.structure, titre: e.titre, date: e.date, heure: e.heure || "", lieu: e.lieu || "", texte: e.texte || "", lien: e.lien || "" });

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ evenements: [] }, 200, { "Cache-Control": "public, max-age=60" });
  const url = new URL(request.url);
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    const tous = (await listPrefix(env, "ag:")).sort((a, b) => (a.date + (a.heure || "")).localeCompare(b.date + (b.heure || "")));
    return json({ evenements: tous.map(pub) });
  }
  const acc = url.searchParams.get("moi") === "1" ? await session(request, env) : null;
  if (url.searchParams.get("moi") === "1") {
    if (!acc) return json({ error: "non_connecte" }, 401);
    const mes = (await listPrefix(env, "ag:" + acc.id + ":")).sort((a, b) => (a.date + (a.heure || "")).localeCompare(b.date + (b.heure || "")));
    return json({ evenements: mes.map(pub) });
  }
  const debut = new Date().getUTCFullYear() + "-01-01";
  let all = await listPrefix(env, "ag:");
  const asso = url.searchParams.get("asso");
  if (asso) all = all.filter((e) => e.structure === asso);
  all = all.filter((e) => e.statut === "publie" && e.date >= debut).sort((a, b) => (a.date + (a.heure || "")).localeCompare(b.date + (b.heure || "")));
  return json({ evenements: all.slice(0, 400).map(pub) }, 200, { "Cache-Control": "public, max-age=60" });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  if (modAllowed(request, env)) {
    let m;
    try { m = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
    const cle = String(m.cle || "");
    if (!/^ag:[a-z0-9-]+:[a-z0-9]+$/i.test(cle)) return json({ error: "requete" }, 400);
    const ev = await env.VOTES.get(cle, "json");
    if (!ev) return json({ error: "introuvable" }, 404);
    if (m.action === "valider") { ev.statut = "publie"; await env.VOTES.put(cle, JSON.stringify(ev), { expiration: Math.floor(Date.parse((+ev.date.slice(0, 4) + 1) + "-01-31T23:59:59Z") / 1000) }); return json({ ok: true }); }
    if (m.action === "retirer") { await env.VOTES.delete(cle); return json({ ok: true }); }
    return json({ error: "action" }, 400);
  }
  const acc = await session(request, env);
  if (!acc) return json({ error: "non_connecte" }, 401);
  if (!["habitant", "association", "commerce"].includes(acc.role)) return json({ error: "role" }, 403);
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
    const rec = { id, asso: acc.id, structure: acc.role === "habitant" ? signature(acc.nom) : acc.structure || acc.nom, statut: "publie", titre, date, heure, lieu, texte, lien, ts: Date.now() };
    // supprimé automatiquement 60 jours après la date de l'événement
    const exp = Math.floor(Date.parse((+date.slice(0, 4) + 1) + "-01-31T23:59:59Z") / 1000);
    await env.VOTES.put("ag:" + acc.id + ":" + id, JSON.stringify(rec), { expiration: Math.max(exp, Math.floor(Date.now() / 1000) + 120) });
    await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "Nouvel événement : " + titre.slice(0, 60), text: "Un événement vient d'être publié sur bondytv.com.\n\nPar : " + rec.structure + "\nTitre : " + titre + "\nDate : " + date + (heure ? " à " + heure : "") + (lieu ? "\nLieu : " + lieu : "") + (texte ? "\n\n" + texte : "") + "\n\nPour le retirer : " + new URL(request.url).origin + "/tribune-admin.html" });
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

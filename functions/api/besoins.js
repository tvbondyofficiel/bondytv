// Offres et besoins : « Je cherche un carreleur », « Je propose mes services »… Publication automatique si le détecteur ne voit rien d'anormal (sinon validation par Mohammed), classée selon le type de compte (Habitant, Association, Auto-entrepreneur, Entreprise). Bondy TV peut retirer une annonce.
import { analyser } from "../_lib/alerte.js";
import { sendMail } from "../_lib/mail.js";
import { notifierAnnonce } from "../_lib/notif.js";
import { json, session, sameOrigin, cleanLine, clean, listPrefix, newToken, modAllowed, abrege } from "../_lib/tribune.js";

const ROLES = ["habitant", "association", "commerce"];
const TYPES = ["Je cherche", "Je propose"];
const MAX_ACTIFS = 5, JOURS = 60;
const nomDe = (a) => (a.role === "habitant" ? abrege(a.nom) : a.structure || a.nom);
const typeDe = (a) => (a.role === "habitant" ? "Habitant" : a.role === "association" ? "Association" : a.type === "autoentrepreneur" ? "Auto-entrepreneur" : "Entreprise");
const pub = (b) => ({ cle: b.cle, id: b.id, type: b.type, titre: b.titre, texte: b.texte, metier: b.metier || "", quartier: b.quartier || "", auteur: b.auteur, auteurType: b.auteurType === "Commerce" ? "Entreprise" : b.auteurType, auteurId: b.auteurId, ts: b.ts, statut: b.statut || "attente", alertes: b.alertes || [] });

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ besoins: [] }, 200, { "Cache-Control": "public, max-age=60" });
  const url = new URL(request.url);
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    return json({ besoins: (await listPrefix(env, "bs:")).sort((a, b) => b.ts - a.ts).map(pub) });
  }
  if (url.searchParams.get("moi") === "1") {
    const me = await session(request, env);
    if (!me) return json({ error: "non_connecte" }, 401);
    return json({ besoins: (await listPrefix(env, "bs:")).filter((b) => b.auteurId === me.id).sort((a, b) => b.ts - a.ts).map(pub) }, 200, { "Cache-Control": "no-store" });
  }
  const tous = (await listPrefix(env, "bs:")).filter((b) => b.statut === "publie").sort((a, b) => b.ts - a.ts).slice(0, 200);
  const ids = [...new Set(tous.map((x) => x.auteurId))], ver = {};
  await Promise.all(ids.map(async (id) => { const a = await env.VOTES.get("ta:" + id, "json"); ver[id] = !!(a && a.valide && a.role !== "habitant"); }));
  return json({ besoins: tous.map((x) => Object.assign(pub(x), { verifie: !!ver[x.auteurId] })) }, 200, { "Cache-Control": "public, max-age=60" });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let m;
  try { m = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  if (modAllowed(request, env)) {
    const cle = String(m.cle || "");
    if (!/^bs:[a-z0-9-]+$/i.test(cle)) return json({ error: "requete" }, 400);
    const b = await env.VOTES.get(cle, "json");
    if (!b) return json({ error: "introuvable" }, 404);
    const exp = { expirationTtl: 60 * 60 * 24 * JOURS };
    if (m.action === "valider") { b.statut = "publie"; b.ts = Date.now(); const envoye = !b.alerte_envoyee; b.alerte_envoyee = true; await env.VOTES.put(cle, JSON.stringify(b), exp); if (envoye) { b.alerte_envoyee = false; await notifierAnnonce(env, b); } return json({ ok: true }); }
    if (m.action === "retirer") { b.statut = "retire"; await env.VOTES.put(cle, JSON.stringify(b), exp); return json({ ok: true }); }
    if (m.action === "supprimer") { await env.VOTES.delete(cle); return json({ ok: true }); }
    return json({ error: "action" }, 400);
  }
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ error: "non_connecte" }, 401);
  if (m.action === "supprimer") {
    const cle = String(m.cle || "");
    const b = /^bs:[a-z0-9-]+$/i.test(cle) ? await env.VOTES.get(cle, "json") : null;
    if (!b || b.auteurId !== me.id) return json({ error: "introuvable" }, 404);
    await env.VOTES.delete(cle);
    return json({ ok: true });
  }
  if (m.action !== "ajouter") return json({ error: "action" }, 400);
  const type = TYPES.includes(m.type) ? m.type : "";
  const titre = cleanLine(m.titre, 100), texte = clean(m.texte, 800), metier = cleanLine(m.metier, 60), quartier = cleanLine(m.quartier, 60);
  if (!type) return json({ error: "type" }, 400);
  if (titre.length < 4) return json({ error: "titre" }, 400);
  if (texte.length < 20) return json({ error: "texte" }, 400);
  const mes = (await listPrefix(env, "bs:")).filter((b) => b.auteurId === me.id && b.statut !== "retire");
  if (mes.length >= MAX_ACTIFS) return json({ error: "trop" }, 429);
  const id = Date.now() + "-" + newToken().slice(0, 6);
  const recentes = (await listPrefix(env, "bs:")).filter((x) => x.auteurId === me.id && Date.now() - x.ts < 10 * 60 * 1000).length;
  const alertes = analyser([titre, texte, metier, quartier], recentes);
  const rec = { id, type, titre, texte, metier, quartier, auteur: nomDe(me), auteurType: typeDe(me), auteurId: me.id, ts: Date.now(), statut: alertes.length ? "attente" : "publie", alertes };
  await env.VOTES.put("bs:" + id, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * JOURS });
  if (!alertes.length) { rec.alerte_envoyee = true; await env.VOTES.put("bs:" + id, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * JOURS }); rec.alerte_envoyee = false; await notifierAnnonce(env, rec); }
  if (alertes.length) {
    try { await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "⚠ Annonce à valider : " + titre.slice(0, 60), text: "Une annonce a été bloquée par le détecteur et attend ta validation.\n\nAuteur : " + rec.auteur + " (" + rec.auteurType + ")\nTitre : " + titre + "\n\n" + texte + "\n\nRaisons de l'alerte :\n- " + alertes.join("\n- ") + "\n\nPour la publier ou la supprimer : https://bondytv.com/tribune-admin.html (section Offres et besoins)." }); } catch (e) {}
  }
  return json({ ok: true, publie: !alertes.length });
}

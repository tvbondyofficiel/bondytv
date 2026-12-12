// Petites annonces : « Je cherche un carreleur », « Je propose mes services »… Publication automatique si le détecteur ne voit rien d'anormal (sinon validation par Mohammed), classée selon le type de compte (Habitant, Association, Auto-entrepreneur, Entreprise). Bondy TV peut retirer une annonce.
import { analyser } from "../_lib/alerte.js";
import { sendMail } from "../_lib/mail.js";
import { notifierAnnonce } from "../_lib/notif.js";
import { json, session, sameOrigin, cleanLine, clean, listPrefix, newToken, modAllowed, abrege, typeFichier } from "../_lib/tribune.js";

const ROLES = ["habitant", "association", "commerce"];
const TYPES = ["Je cherche", "Je propose"];
const MAX_ACTIFS = 5, JOURS = 60;
// Espace de vente : ouvert à tous les comptes. Les ventes ne sont visibles que par les Bondynois connectés.
const VENTE = "Je vends", VENDEURS = ["habitant", "association", "commerce"], MAX_VENTES = 10, MAX_PHOTOS = 3, MAX_PHOTO = 700 * 1024;
const duree = () => ({ expirationTtl: 60 * 60 * 24 * JOURS });
// Photos envoyées en « data:image/… » ; null si l'une d'elles est refusée.
function lirePhotos(liste) {
  const out = [];
  for (const p of (Array.isArray(liste) ? liste : []).slice(0, MAX_PHOTOS)) {
    const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(p));
    if (!m || m[1].length > MAX_PHOTO * 1.37) return null;
    const u8 = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
    if (!typeFichier(u8, false)) return null;
    out.push(u8);
  }
  return out;
}
const effacerPhotos = async (env, b) => { for (let i = 0; i < MAX_PHOTOS; i++) if (i < (b.photos || 0)) await env.VOTES.delete("bsi:" + b.id + ":" + i); };
const nomDe = (a) => (a.role === "habitant" ? abrege(a.nom) : a.structure || a.nom);
const typeDe = (a) => (a.role === "habitant" ? "Habitant" : a.role === "association" ? "Association" : a.type === "autoentrepreneur" ? "Auto-entrepreneur" : "Entreprise");
const pub = (b) => ({ cle: b.cle, id: b.id, type: b.type, titre: b.titre, texte: b.texte, metier: b.metier || "", quartier: b.quartier || "", auteur: b.auteur, auteurType: b.auteurType === "Commerce" ? "Entreprise" : b.auteurType, auteurId: b.auteurId, ts: b.ts, statut: b.statut || "attente", alertes: b.alertes || [], prix: b.prix || "", photos: b.photos || 0, v: b.v || 0 });

const membre = async (request, env) => { const a = await session(request, env); return !!a && ROLES.includes(a.role); };

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ besoins: [] }, 200, { "Cache-Control": "public, max-age=60" });
  const url = new URL(request.url);
  const photo = url.searchParams.get("photo");
  if (photo !== null) {
    const n = Number(url.searchParams.get("n") || 0);
    if (!(await membre(request, env))) return new Response("Réservé aux Bondynois connectés", { status: 401 });
    const d = /^[a-z0-9-]+$/i.test(photo) && n >= 0 && n < MAX_PHOTOS ? await env.VOTES.get("bsi:" + photo + ":" + n, "arrayBuffer") : null;
    if (!d) return new Response("Introuvable", { status: 404 });
    return new Response(d, { headers: { "Content-Type": typeFichier(new Uint8Array(d), false) || "image/jpeg", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
  }
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    return json({ besoins: (await listPrefix(env, "bs:")).sort((a, b) => b.ts - a.ts).map(pub) });
  }
  if (url.searchParams.get("moi") === "1") {
    const me = await session(request, env);
    if (!me) return json({ error: "non_connecte" }, 401);
    return json({ besoins: (await listPrefix(env, "bs:")).filter((b) => b.auteurId === me.id).sort((a, b) => b.ts - a.ts).map(pub) }, 200, { "Cache-Control": "no-store" });
  }
  const connecte = await membre(request, env);
  const tous = (await listPrefix(env, "bs:")).filter((b) => b.statut === "publie" && (connecte || b.type !== VENTE)).sort((a, b) => b.ts - a.ts).slice(0, 200);
  const ids = [...new Set(tous.map((x) => x.auteurId))], ver = {};
  await Promise.all(ids.map(async (id) => { const a = await env.VOTES.get("ta:" + id, "json"); ver[id] = !!(a && a.valide && a.role !== "habitant"); }));
  return json({ besoins: tous.map((x) => Object.assign(pub(x), { verifie: !!ver[x.auteurId] })) }, 200, { "Cache-Control": "private, no-store" });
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
    if (m.action === "valider" && b.type === VENTE) {
      b.statut = "publie"; b.ts = Date.now(); b.alerte_envoyee = true;
      await env.VOTES.put(cle, JSON.stringify(b), exp);
      for (let i = 0; i < (b.photos || 0); i++) { const d = await env.VOTES.get("bsi:" + b.id + ":" + i, "arrayBuffer"); if (d) await env.VOTES.put("bsi:" + b.id + ":" + i, d, exp); }
      return json({ ok: true });
    }
    if (m.action === "valider") { b.statut = "publie"; b.ts = Date.now(); const envoye = !b.alerte_envoyee; b.alerte_envoyee = true; await env.VOTES.put(cle, JSON.stringify(b), exp); if (envoye) { b.alerte_envoyee = false; await notifierAnnonce(env, b); } return json({ ok: true }); }
    if (m.action === "retirer") { b.statut = "retire"; await env.VOTES.put(cle, JSON.stringify(b), exp); return json({ ok: true }); }
    if (m.action === "supprimer") { await effacerPhotos(env, b); await env.VOTES.delete(cle); return json({ ok: true }); }
    return json({ error: "action" }, 400);
  }
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ error: "non_connecte" }, 401);
  if (m.action === "supprimer") {
    const cle = String(m.cle || "");
    const b = /^bs:[a-z0-9-]+$/i.test(cle) ? await env.VOTES.get(cle, "json") : null;
    if (!b || b.auteurId !== me.id) return json({ error: "introuvable" }, 404);
    await effacerPhotos(env, b);
    await env.VOTES.delete(cle);
    return json({ ok: true });
  }
  if ((m.action === "ajouter" && m.type === VENTE) || m.action === "modifier") return vente(env, me, m);
  if (m.action !== "ajouter") return json({ error: "action" }, 400);
  const type = TYPES.includes(m.type) ? m.type : "";
  const titre = cleanLine(m.titre, 100), texte = clean(m.texte, 800), metier = cleanLine(m.metier, 60), quartier = cleanLine(m.quartier, 60);
  if (!type) return json({ error: "type" }, 400);
  if (titre.length < 4) return json({ error: "titre" }, 400);
  if (texte.length < 20) return json({ error: "texte" }, 400);
  const mes = (await listPrefix(env, "bs:")).filter((b) => b.auteurId === me.id && b.statut !== "retire" && b.type !== VENTE);
  if (mes.length >= MAX_ACTIFS) return json({ error: "trop" }, 429);
  const id = Date.now() + "-" + newToken().slice(0, 6);
  const recentes = (await listPrefix(env, "bs:")).filter((x) => x.auteurId === me.id && x.type !== VENTE && Date.now() - x.ts < 10 * 60 * 1000).length;
  const alertes = analyser([titre, texte, metier, quartier], recentes);
  const rec = { id, type, titre, texte, metier, quartier, auteur: nomDe(me), auteurType: typeDe(me), auteurId: me.id, ts: Date.now(), statut: alertes.length ? "attente" : "publie", alertes };
  await env.VOTES.put("bs:" + id, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * JOURS });
  if (!alertes.length) { rec.alerte_envoyee = true; await env.VOTES.put("bs:" + id, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * JOURS }); rec.alerte_envoyee = false; await notifierAnnonce(env, rec); }
  if (alertes.length) {
    try { await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "⚠ Annonce à valider : " + titre.slice(0, 60), text: "Une annonce a été bloquée par le détecteur et attend ta validation.\n\nAuteur : " + rec.auteur + " (" + rec.auteurType + ")\nTitre : " + titre + "\n\n" + texte + "\n\nRaisons de l'alerte :\n- " + alertes.join("\n- ") + "\n\nPour la publier ou la supprimer : https://bondytv.com/tribune-admin.html (section Petites annonces)." }); } catch (e) {}
  }
  return json({ ok: true, publie: !alertes.length });
}

// Créer ou modifier une annonce de vente.
async function vente(env, me, m) {
  if (!VENDEURS.includes(me.role)) return json({ error: "role" }, 403);
  const toutes = await listPrefix(env, "bs:");
  let ancien = null;
  if (m.action === "modifier") {
    const cle = String(m.cle || "");
    ancien = /^bs:[a-z0-9-]+$/i.test(cle) ? await env.VOTES.get(cle, "json") : null;
    if (!ancien || ancien.auteurId !== me.id || ancien.type !== VENTE || ancien.statut === "retire") return json({ error: "introuvable" }, 404);
  } else if (toutes.filter((b) => b.auteurId === me.id && b.type === VENTE && b.statut !== "retire").length >= MAX_VENTES) return json({ error: "trop" }, 429);
  const titre = cleanLine(m.titre, 100), texte = clean(m.texte, 800), metier = cleanLine(m.categorie, 60), quartier = cleanLine(m.quartier, 60), prix = cleanLine(m.prix, 20);
  if (titre.length < 4) return json({ error: "titre" }, 400);
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(prix)) return json({ error: "prix" }, 400);
  if (texte.length < 20) return json({ error: "texte" }, 400);
  const photos = lirePhotos(m.photos);
  if (!photos) return json({ error: "photo" }, 400);
  const id = ancien ? ancien.id : Date.now() + "-" + newToken().slice(0, 6);
  const recentes = toutes.filter((x) => x.auteurId === me.id && x.id !== id && x.type !== VENTE && Date.now() - x.ts < 10 * 60 * 1000).length;
  const alertes = analyser([titre, texte, metier, quartier], recentes);
  const nb = photos.length || (ancien ? ancien.photos || 0 : 0);
  const rec = { id, type: VENTE, titre, texte, metier, quartier, prix, photos: nb, v: Date.now(), auteur: nomDe(me), auteurType: typeDe(me), auteurId: me.id, ts: Date.now(), statut: alertes.length ? "attente" : "publie", alertes, alerte_envoyee: true };
  if (photos.length) {
    if (ancien) await effacerPhotos(env, ancien);
    for (let i = 0; i < photos.length; i++) await env.VOTES.put("bsi:" + id + ":" + i, photos[i], duree());
  } else if (nb) {
    for (let i = 0; i < nb; i++) { const d = await env.VOTES.get("bsi:" + id + ":" + i, "arrayBuffer"); if (d) await env.VOTES.put("bsi:" + id + ":" + i, d, duree()); }
  }
  await env.VOTES.put("bs:" + id, JSON.stringify(rec), duree());
  if (alertes.length) {
    try { await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "Annonce de vente à valider : " + titre.slice(0, 60), text: "Une annonce de vente attend ta validation.\n\nVendeur : " + rec.auteur + " (" + rec.auteurType + ")\nTitre : " + titre + "\nPrix : " + prix + " €\n\n" + texte + "\n\nRaisons :\n- " + alertes.join("\n- ") + "\n\nhttps://bondytv.com/tribune-admin.html (section Petites annonces)." }); } catch (e) {}
  }
  return json({ ok: true, publie: !alertes.length });
}

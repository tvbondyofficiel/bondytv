// Profils publics : photo, présentation, identifiant, notes et avis.
// Clés KV : ph:<identifiant> → id · av:<cible>:<auteur> avis · ph-img (photo dans le compte via "pic:<id>")
import { json, session, sameOrigin, clean, cleanLine, abrege, listPrefix, modAllowed } from "../_lib/tribune.js";
import { ROLES, CRITERES, typeDe, okHandle, ensureHandle } from "../_lib/profil.js";

const nomDe = (a) => (a.role === "habitant" ? abrege(a.nom) : a.structure || a.nom);
const conv = (a, b) => (a < b ? a + "_" + b : b + "_" + a);

async function stats(env, id, type) {
  const crit = CRITERES[type] || [];
  const avis = (await listPrefix(env, "av:" + id + ":")).filter((x) => x.statut === "publie").sort((a, b) => b.ts - a.ts);
  const somme = {}, nb = {};
  let tot = 0;
  avis.forEach((x) => {
    const vals = Object.values(x.notes || {});
    if (vals.length) tot += vals.reduce((a, b) => a + b, 0) / vals.length;
    Object.keys(x.notes || {}).forEach((k) => { somme[k] = (somme[k] || 0) + x.notes[k]; nb[k] = (nb[k] || 0) + 1; });
  });
  const moyenne = avis.length ? Math.round((tot / avis.length) * 10) / 10 : 0;
  const detail = crit.map((k) => ({ critere: k, note: nb[k] ? Math.round((somme[k] / nb[k]) * 10) / 10 : 0 }));
  const repartition = [5, 4, 3, 2, 1].map((n) => ({ n, c: avis.filter((x) => { const v = Object.values(x.notes || {}); return v.length && Math.round(v.reduce((a, b) => a + b, 0) / v.length) === n; }).length }));
  return { moyenne, nb: avis.length, detail, repartition, avis: avis.slice(0, 50).map((x) => ({ auteur: x.auteur, auteurType: x.auteurType, notes: x.notes, texte: x.texte, ts: x.ts })) };
}

function fiche(a) { return { id: a.id, handle: a.handle || "", nom: nomDe(a), type: typeDe(a), metier: a.metier || "", bio: a.bio || "", photo: a.photoTs ? "/api/profil?photo=" + a.id + "&v=" + a.photoTs : "", depuis: a.created || 0, verifie: !!a.valide && typeDe(a) !== "Habitant", postit: Object.assign({ fait: "", nonfait: "", possible: "" }, a.postit || {}) }; }

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  const url = new URL(request.url);
  const photo = url.searchParams.get("photo");
  if (photo) {
    if (!/^u[a-f0-9]{10}$/.test(photo)) return new Response("", { status: 404 });
    const d = await env.VOTES.get("pic:" + photo);
    if (!d) return new Response("", { status: 404 });
    const bin = Uint8Array.from(atob(d), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
  }
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    const tous = (await listPrefix(env, "av:")).sort((a, b) => b.ts - a.ts);
    return json({ avis: tous });
  }
  if (url.searchParams.get("liste") === "1") {
    const comptes = (await listPrefix(env, "ta:")).filter((a) => a.actif && ROLES.includes(a.role) && a.valide && (a.role !== "habitant" || a.annuaire));
    await Promise.all(comptes.filter((a) => !a.handle).slice(0, 80).map((a) => ensureHandle(env, a)));
    const avis = (await listPrefix(env, "av:")).filter((x) => x.statut === "publie");
    const agg = {};
    avis.forEach((x) => { const v = Object.values(x.notes || {}); if (!v.length) return; const g = (agg[x.cibleId] = agg[x.cibleId] || { t: 0, n: 0 }); g.t += v.reduce((a, b) => a + b, 0) / v.length; g.n++; });
    const gens = comptes.map((a) => { const g = agg[a.id]; return Object.assign(fiche(a), { bio: (a.bio || "").slice(0, 140), moyenne: g ? Math.round((g.t / g.n) * 10) / 10 : 0, nb: g ? g.n : 0 }); }).sort((x, y) => (y.moyenne - x.moyenne) || x.nom.localeCompare(y.nom, "fr"));
    return json({ gens }, 200, { "Cache-Control": "public, max-age=60" });
  }
  const me = await session(request, env);
  const H = { "Cache-Control": "no-store" };
  if (url.searchParams.get("moi") === "1") {
    if (!me || !ROLES.includes(me.role)) return json({ connecte: false }, 200, H);
    await ensureHandle(env, me);
    return json({ connecte: true, profil: fiche(me), annuaire: !!me.annuaire }, 200, H);
  }
  let cible = null;
  const h = (url.searchParams.get("h") || "").toLowerCase();
  const id = url.searchParams.get("id") || "";
  if (h && okHandle(h)) { const i = await env.VOTES.get("ph:" + h); cible = i ? await env.VOTES.get("ta:" + i, "json") : null; }
  else if (/^u[a-f0-9]{10}$/.test(id)) cible = await env.VOTES.get("ta:" + id, "json");
  if (!cible || !cible.actif || !ROLES.includes(cible.role) || (!(me && me.id === cible.id) && (!cible.valide || (cible.role === "habitant" && !cible.annuaire)))) return json({ error: "introuvable" }, 404);
  await ensureHandle(env, cible);
  const f = fiche(cible), type = f.type, st = await stats(env, cible.id, type);
  const annonces = (await listPrefix(env, "bs:")).filter((b) => b.auteurId === cible.id && b.statut === "publie").sort((a, b) => b.ts - a.ts).map((b) => ({ type: b.type, titre: b.titre, texte: b.texte, metier: b.metier || "", ts: b.ts }));
  let droit = { peut: false, raison: "" };
  if (!me || !ROLES.includes(me.role)) droit.raison = "connexion";
  else if (me.id === cible.id) { droit.raison = "soi"; }
  else if (!CRITERES[type]) droit.raison = "type";
  else {
    const deja = await env.VOTES.get("av:" + cible.id + ":" + me.id, "json");
    if (deja) droit.raison = "deja";
    else {
      const r = await env.VOTES.list({ prefix: "mm:" + conv(me.id, cible.id) + ":" });
      const msgs = await Promise.all(r.keys.slice(-200).map((k) => env.VOTES.get(k.name, "json")));
      const moiOK = msgs.some((m) => m && m.de === me.id), luiOK = msgs.some((m) => m && m.de === cible.id);
      if (moiOK && luiOK) droit = { peut: true, raison: "" }; else droit.raison = "echange";
    }
  }
  return json({ profil: f, criteres: CRITERES[type] || [], stats: st, annonces, droit, moi: !!me && me.id === cible.id }, 200, H);
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  if (modAllowed(request, env)) {
    const cle = String(b.cle || "");
    if (/^av:u[a-f0-9]{10}:u[a-f0-9]{10}$/.test(cle)) {
      if (b.action === "supprimer") { await env.VOTES.delete(cle); return json({ ok: true }); }
      const av = await env.VOTES.get(cle, "json");
      if (!av) return json({ error: "introuvable" }, 404);
      if (b.action === "valider") { av.statut = "publie"; await env.VOTES.put(cle, JSON.stringify(av)); return json({ ok: true }); }
      if (b.action === "refuser") { av.statut = "refuse"; await env.VOTES.put(cle, JSON.stringify(av)); return json({ ok: true }); }
    }
  }
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ error: "non_connecte" }, 401);

  if (b.action === "modifier") {
    const bio = clean(b.bio, 500);
    me.bio = bio;
    if (b.postit && typeof b.postit === "object") me.postit = { fait: clean(b.postit.fait, 220), nonfait: clean(b.postit.nonfait, 220), possible: clean(b.postit.possible, 220) };
    if (me.type === "autoentrepreneur") { const m = cleanLine(b.metier, 60); if (m.length >= 2) me.metier = m; }
    const h = String(b.handle || "").toLowerCase().trim();
    if (h && h !== me.handle) {
      if (!okHandle(h)) return json({ error: "handle" }, 400);
      if (await env.VOTES.get("ph:" + h)) return json({ error: "pris" }, 409);
      if (me.handle) await env.VOTES.delete("ph:" + me.handle);
      await env.VOTES.put("ph:" + h, me.id);
      me.handle = h;
    }
    await env.VOTES.put("ta:" + me.id, JSON.stringify(me));
    return json({ ok: true, handle: me.handle || "" });
  }
  if (b.action === "photo") {
    const d = String(b.data || "");
    const m = d.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!m || m[1].length > 160000) return json({ error: "image" }, 400);
    await env.VOTES.put("pic:" + me.id, m[1]);
    me.photoTs = Date.now();
    await env.VOTES.put("ta:" + me.id, JSON.stringify(me));
    return json({ ok: true, photo: "/api/profil?photo=" + me.id + "&v=" + me.photoTs });
  }
  if (b.action === "avis") {
    const id = String(b.cible || "");
    if (!/^u[a-f0-9]{10}$/.test(id) || id === me.id) return json({ error: "cible" }, 400);
    const cible = await env.VOTES.get("ta:" + id, "json");
    if (!cible || !cible.actif || !ROLES.includes(cible.role)) return json({ error: "cible" }, 404);
    const type = typeDe(cible), crit = CRITERES[type];
    if (!crit) return json({ error: "type" }, 400);
    if (await env.VOTES.get("av:" + id + ":" + me.id)) return json({ error: "deja" }, 409);
    const r = await env.VOTES.list({ prefix: "mm:" + conv(me.id, id) + ":" });
    const msgs = await Promise.all(r.keys.slice(-200).map((k) => env.VOTES.get(k.name, "json")));
    if (!(msgs.some((m) => m && m.de === me.id) && msgs.some((m) => m && m.de === id))) return json({ error: "echange" }, 403);
    const notes = {};
    for (const k of crit) { const v = parseInt((b.notes || {})[k], 10); if (!(v >= 1 && v <= 5)) return json({ error: "notes" }, 400); notes[k] = v; }
    const texte = clean(b.texte, 600);
    if (texte.length < 10) return json({ error: "texte" }, 400);
    await env.VOTES.put("av:" + id + ":" + me.id, JSON.stringify({ cibleId: id, cibleNom: nomDe(cible), auteurId: me.id, auteur: nomDe(me), auteurType: typeDe(me), notes, texte, ts: Date.now(), statut: "attente" }));
    return json({ ok: true });
  }
  return json({ error: "action" }, 400);
}

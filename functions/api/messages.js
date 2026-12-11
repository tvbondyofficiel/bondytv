// Messagerie entre inscrits (habitants, associations, commerces, auto-entrepreneurs).
// Clés KV : mm:<conv>:<ts>-<rand> message · mi:<moi>:<autre> résumé de conversation · bl:<moi>:<autre> blocage · sg:<ts>-<rand> signalement · mn:<moi>:<jour> nouveaux contacts du jour
import { ensureHandle } from "../_lib/profil.js";
import { json, session, sameOrigin, clean, cleanLine, abrege, listPrefix, newToken, modAllowed } from "../_lib/tribune.js";

const ROLES = ["habitant", "association", "commerce"];
const NOUVEAUX_PAR_JOUR = 10, MSG_PAR_HEURE = 60, MAX_MSG = 1000;
const MOTIFS = ["Je cherche un bénévole", "Je propose mon aide", "Je propose mes services", "Je cherche un artisan", "Partenariat", "Prêt de salle", "Question"];
const conv = (a, b) => (a < b ? a + "_" + b : b + "_" + a);
const TTL = 60 * 60 * 24 * 400;

function typeDe(a) { return a.role === "habitant" ? "Habitant" : a.role === "association" ? "Association" : a.type === "autoentrepreneur" ? "Auto-entrepreneur" : "Commerce"; }
function nomDe(a) { return a.role === "habitant" ? abrege(a.nom) : (a.structure || a.nom); }
const fiche = (a) => ({ id: a.id, handle: a.handle || "", nom: nomDe(a), type: typeDe(a), metier: a.metier || "", verifie: !!a.valide && typeDe(a) !== "Habitant" });

export async function onRequestGet({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  const url = new URL(request.url);
  if (url.searchParams.get("admin") === "1") {
    if (!modAllowed(request, env)) return json({ error: "refuse" }, 401);
    const sg = (await listPrefix(env, "sg:")).sort((a, b) => b.ts - a.ts);
    return json({ signalements: sg });
  }
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ connecte: false }, 200, { "Cache-Control": "no-store" });
  const H = { "Cache-Control": "no-store" };
  if (url.searchParams.get("annuaire") === "1") {
    const q = cleanLine(url.searchParams.get("q") || "", 60).toLowerCase();
    const bloques = new Set((await listPrefix(env, "bl:" + me.id + ":")).map((x) => x.cle.split(":")[2]));
    let all = (await listPrefix(env, "ta:")).filter((a) => a.actif && a.id !== me.id && ROLES.includes(a.role) && a.annuaire && a.valide && !bloques.has(a.id));
    await Promise.all(all.filter((a) => !a.handle).slice(0, 60).map((a) => ensureHandle(env, a)));
    const f = all.map(fiche);
    const res = f.filter((x) => !q || (x.nom + " " + x.metier + " " + x.type).toLowerCase().includes(q))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr")).slice(0, 200);
    return json({ connecte: true, moi: { id: me.id, annuaire: !!me.annuaire }, gens: res, motifs: MOTIFS }, 200, H);
  }
  const avec = url.searchParams.get("avec");
  if (avec) {
    if (!/^u[a-f0-9]{10}$/.test(avec) && !/^tel-\d{9}$/.test(avec)) return json({ error: "requete" }, 400);
    const c = conv(me.id, avec);
    const r = await env.VOTES.list({ prefix: "mm:" + c + ":" });
    const noms = r.keys.map((k) => k.name).slice(-200);
    const msgs = (await Promise.all(noms.map((n) => env.VOTES.get(n, "json")))).filter(Boolean).map((m) => ({ moi: m.de === me.id, texte: m.texte, motif: m.motif || "", ts: m.ts }));
    const res = await env.VOTES.get("mi:" + me.id + ":" + avec, "json");
    if (res && res.nl) { res.nl = 0; await env.VOTES.put("mi:" + me.id + ":" + avec, JSON.stringify(res), { expirationTtl: TTL }); }
    const autre = await env.VOTES.get("ta:" + avec, "json");
    if (autre && autre.actif && !autre.handle) await ensureHandle(env, autre);
    const chez = await env.VOTES.get("mi:" + avec + ":" + me.id, "json");
    const lu = !!chez && !chez.nl;
    const jeBloque = !!(await env.VOTES.get("bl:" + me.id + ":" + avec));
    return json({ connecte: true, avec: autre && autre.actif ? fiche(autre) : (res ? { id: avec, nom: res.nom, type: res.type, metier: "" } : null), messages: msgs, bloque: jeBloque, lu }, 200, H);
  }
  const liste = (await listPrefix(env, "mi:" + me.id + ":")).map((x) => ({ id: x.cle.split(":")[2], nom: x.nom, type: x.type, apercu: x.apercu, ts: x.ts, nl: x.nl || 0 })).sort((a, b) => b.ts - a.ts);
  return json({ connecte: true, moi: { id: me.id, nom: nomDe(me), annuaire: !!me.annuaire }, conversations: liste, nonlus: liste.reduce((n, c) => n + c.nl, 0) }, 200, H);
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  if (modAllowed(request, env)) {
    if (b.action === "classer" && /^sg:/.test(String(b.cle || ""))) { await env.VOTES.delete(b.cle); return json({ ok: true }); }
    if (b.action === "desactiver" && /^u[a-f0-9]{10}$/.test(String(b.id || ""))) {
      const a = await env.VOTES.get("ta:" + b.id, "json"); if (!a) return json({ error: "introuvable" }, 404);
      a.actif = false; await env.VOTES.put("ta:" + b.id, JSON.stringify(a)); return json({ ok: true });
    }
  }
  const me = await session(request, env);
  if (!me || !ROLES.includes(me.role)) return json({ error: "non_connecte" }, 401);
  const action = String(b.action || "");
  const id = String(b.id || "");
  const idOk = /^u[a-f0-9]{10}$/.test(id);

  if (action === "annuaire") {
    me.annuaire = !!b.on;
    await env.VOTES.put("ta:" + me.id, JSON.stringify(me));
    return json({ ok: true, annuaire: me.annuaire });
  }
  if (action === "bloquer") {
    if (!idOk) return json({ error: "requete" }, 400);
    if (b.debloquer) await env.VOTES.delete("bl:" + me.id + ":" + id); else await env.VOTES.put("bl:" + me.id + ":" + id, "1");
    return json({ ok: true });
  }
  if (action === "signaler") {
    if (!idOk) return json({ error: "requete" }, 400);
    const c = conv(me.id, id);
    const r = await env.VOTES.list({ prefix: "mm:" + c + ":" });
    const der = (await Promise.all(r.keys.slice(-8).map((k) => env.VOTES.get(k.name, "json")))).filter(Boolean).map((m) => ({ de: m.de, texte: m.texte, ts: m.ts }));
    const cible = await env.VOTES.get("ta:" + id, "json");
    await env.VOTES.put("sg:" + Date.now() + "-" + newToken().slice(0, 6), JSON.stringify({ ts: Date.now(), de: me.id, deNom: nomDe(me), contre: id, contreNom: cible ? nomDe(cible) : id, raison: cleanLine(b.raison, 300), messages: der }), { expirationTtl: 60 * 60 * 24 * 180 });
    await env.VOTES.put("bl:" + me.id + ":" + id, "1");
    return json({ ok: true });
  }
  if (action === "envoyer") {
    if (!idOk || id === me.id) return json({ error: "destinataire" }, 400);
    const texte = clean(b.texte, MAX_MSG);
    if (texte.length < 1) return json({ error: "vide" }, 400);
    const cible = await env.VOTES.get("ta:" + id, "json");
    if (!cible || !cible.actif || !ROLES.includes(cible.role)) return json({ error: "destinataire" }, 404);
    if (await env.VOTES.get("bl:" + id + ":" + me.id)) return json({ error: "bloque" }, 403);
    if (await env.VOTES.get("bl:" + me.id + ":" + id)) return json({ error: "tu_as_bloque" }, 403);
    // cadence
    const h = "mh:" + me.id + ":" + Math.floor(Date.now() / 3600000);
    const nh = parseInt((await env.VOTES.get(h)) || "0", 10);
    if (nh >= MSG_PAR_HEURE) return json({ error: "trop_vite" }, 429);
    const existe = await env.VOTES.get("mi:" + me.id + ":" + id, "json");
    if (!existe) {
      const j = "mn:" + me.id + ":" + new Date().toISOString().slice(0, 10);
      const nj = parseInt((await env.VOTES.get(j)) || "0", 10);
      if (nj >= NOUVEAUX_PAR_JOUR) return json({ error: "limite_jour" }, 429);
      await env.VOTES.put(j, String(nj + 1), { expirationTtl: 172800 });
    }
    await env.VOTES.put(h, String(nh + 1), { expirationTtl: 7200 });
    const motif = MOTIFS.includes(b.motif) ? b.motif : "";
    const ts = Date.now(), c = conv(me.id, id);
    await env.VOTES.put("mm:" + c + ":" + String(ts).padStart(14, "0") + "-" + newToken().slice(0, 4), JSON.stringify({ de: me.id, texte, motif, ts }), { expirationTtl: TTL });
    const apercu = (motif ? "[" + motif + "] " : "") + texte.slice(0, 80);
    await env.VOTES.put("mi:" + me.id + ":" + id, JSON.stringify({ nom: nomDe(cible), type: typeDe(cible), apercu: "Vous : " + apercu, ts, nl: 0 }), { expirationTtl: TTL });
    const chez = await env.VOTES.get("mi:" + id + ":" + me.id, "json");
    await env.VOTES.put("mi:" + id + ":" + me.id, JSON.stringify({ nom: nomDe(me), type: typeDe(me), apercu, ts, nl: ((chez && chez.nl) || 0) + 1 }), { expirationTtl: TTL });
    return json({ ok: true });
  }
  return json({ error: "action" }, 400);
}

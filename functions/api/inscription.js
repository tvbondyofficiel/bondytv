// Création de compte simple (association ou commerce) : nom, e-mail, téléphone, mot de passe.
// Le compte est créé tout de suite ; tout ce qui est publié ensuite est relu par Bondy TV.
import { sha as sha0, normEmail } from "../_lib/vote.js";
import { json, cleanLine, normTel, sameOrigin, limit, newToken, setCookie, SESSION_TTL } from "../_lib/tribune.js";
import { sendMail, mailOK } from "../_lib/mail.js";

export async function mdpHash(env, id, mdp) {
  const salt = (env.VOTE_SALT || env.MOD_TOKEN || "bondytv") + "|pw|" + id;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(mdp)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  if (b.botcheck) return json({ ok: true });
  if (b.action === "oubli") {
    if (!mailOK(env)) return json({ manuel: true });
    if (!(await limit(env, request, "oubli", 5, 3600))) return json({ error: "trop_de_tentatives" }, 429);
    const em = String(b.email || "").trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) {
      const id = await env.VOTES.get("te:" + (await sha0(env, "mail:" + normEmail(em))));
      const acc = id ? await env.VOTES.get("ta:" + id, "json") : null;
      if (acc && acc.actif && acc.email) {
        const t = newToken();
        await env.VOTES.put("rp:" + (await sha0(env, "rp:" + t)), id, { expirationTtl: 3600 });
        const lien = new URL(request.url).origin + "/reinitialiser.html?t=" + t;
        await sendMail(env, { to: acc.email, name: acc.nom, subject: "Nouveau mot de passe Bondy TV", text: "Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure) :\n" + lien + "\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe ne change pas.\n\nBondy TV Magazine" });
      }
    }
    return json({ ok: true }); // même réponse que le compte existe ou non
  }
  if (b.action === "reset") {
    if (!(await limit(env, request, "reset", 10, 3600))) return json({ error: "trop_de_tentatives" }, 429);
    const mdp2 = String(b.mdp || "");
    if (mdp2.length < 8 || mdp2.length > 100) return json({ error: "mdp" }, 400);
    const k = "rp:" + (await sha0(env, "rp:" + String(b.t || "")));
    const id = await env.VOTES.get(k);
    const acc = id ? await env.VOTES.get("ta:" + id, "json") : null;
    if (!acc || !acc.actif) return json({ error: "lien" }, 400);
    acc.ph = await mdpHash(env, id, mdp2); acc.ch = ""; acc.cexp = 0;
    await env.VOTES.put("ta:" + id, JSON.stringify(acc));
    await env.VOTES.delete(k);
    const token2 = newToken();
    await env.VOTES.put("ts:" + token2, id, { expirationTtl: SESSION_TTL });
    return json({ ok: true, role: acc.role }, 200, { "Set-Cookie": setCookie(token2, SESSION_TTL) });
  }
  if (!(await limit(env, request, "inscr", 5, 3600))) return json({ error: "trop_de_tentatives" }, 429);
  const structure = cleanLine(b.structure, 100);
  const email = String(b.email || "").trim();
  const tel = normTel(b.tel);
  const mdp = String(b.mdp || "");
  const auto = b.profil === "autoentrepreneur";
  const metier = auto ? cleanLine(b.metier, 60) : "";
  const role = b.profil === "commerce" || auto ? "commerce" : b.profil === "elu" ? "elu" : b.profil === "habitant" ? "habitant" : "association";
  const fonction = cleanLine(b.fonction, 120), groupe = cleanLine(b.groupe, 80);
  if (role !== "elu" && !b.majeur) return json({ error: "majeur" }, 400);
  if (structure.length < 2) return json({ error: "nom" }, 400);
  if (auto && metier.length < 2) return json({ error: "metier" }, 400);
  if (role === "habitant" && (structure.length < 3 || !b.bondy)) return json({ error: structure.length < 3 ? "nom" : "bondy" }, 400);
  if (role === "elu" && (structure.length < 3 || !fonction)) return json({ error: role === "elu" && structure.length >= 3 ? "fonction" : "nom" }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !normEmail(email)) return json({ error: "email" }, 400);
  if (!tel && String(b.tel || "").trim()) return json({ error: "tel" }, 400);
  if (mdp.length < 8 || mdp.length > 100) return json({ error: "mdp" }, 400);
  const kMail = "te:" + (await sha0(env, "mail:" + normEmail(email)));
  const kTel = tel ? "tp:" + tel.replace(/\D/g, "").slice(-9) : "";
  if ((await env.VOTES.get(kMail)) || (kTel && (await env.VOTES.get(kTel)))) return json({ error: "existe" }, 409);
  const id = "u" + newToken().slice(0, 10);
  const acc = { id, nom: structure, fonction: role === "elu" ? fonction : role === "association" ? "Association" : role === "habitant" ? "Habitant de Bondy" : auto ? "Auto-entrepreneur" : "Commerce", groupe: role === "elu" ? groupe : "", role, structure: role === "elu" || role === "habitant" ? "" : structure, tel, email, actif: true, type: auto ? "autoentrepreneur" : "", metier, annuaire: role === "habitant" ? !!b.annuaire : true, created: Date.now(), ch: "", ph: await mdpHash(env, id, mdp), nouveau: true };
  await env.VOTES.put("ta:" + id, JSON.stringify(acc));
  await env.VOTES.put(kMail, id);
  if (kTel) await env.VOTES.put(kTel, id);
  const token = newToken();
  await env.VOTES.put("ts:" + token, id, { expirationTtl: SESSION_TTL });
  if (mailOK(env)) {
    try { await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "Nouveau compte " + (role === "elu" ? "élu" : role === "habitant" ? "citoyen" : role === "association" ? "association" : auto ? "auto-entrepreneur" : "commerce") + " : " + structure, text: "Un compte vient d'être créé sur bondytv.com.\n\nNom : " + structure + "\nType : " + role + (role === "elu" ? "\nFonction : " + fonction + (groupe ? "\nGroupe : " + groupe : "") : "") + "\nE-mail : " + email + "\nTéléphone : " + tel + "\n\nVous le retrouvez dans l'administration, onglet Comptes." }); } catch (e) {}
  }
  return json({ ok: true, id }, 200, { "Set-Cookie": setCookie(token, SESSION_TTL) });
}

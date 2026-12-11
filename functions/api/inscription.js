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
  if (!(await limit(env, request, "inscr", 5, 3600))) return json({ error: "trop_de_tentatives" }, 429);
  const structure = cleanLine(b.structure, 100);
  const email = String(b.email || "").trim();
  const tel = normTel(b.tel);
  const mdp = String(b.mdp || "");
  const role = b.profil === "commerce" ? "commerce" : "association";
  if (structure.length < 2) return json({ error: "nom" }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !normEmail(email)) return json({ error: "email" }, 400);
  if (!tel) return json({ error: "tel" }, 400);
  if (mdp.length < 8 || mdp.length > 100) return json({ error: "mdp" }, 400);
  const kMail = "te:" + (await sha0(env, "mail:" + normEmail(email)));
  const kTel = "tp:" + tel.replace(/\D/g, "").slice(-9);
  if ((await env.VOTES.get(kMail)) || (await env.VOTES.get(kTel))) return json({ error: "existe" }, 409);
  const id = "u" + newToken().slice(0, 10);
  const acc = { id, nom: structure, fonction: role === "association" ? "Association" : "Commerce", groupe: "", role, structure, tel, email, actif: true, created: Date.now(), ch: "", ph: await mdpHash(env, id, mdp), nouveau: true };
  await env.VOTES.put("ta:" + id, JSON.stringify(acc));
  await env.VOTES.put(kMail, id);
  await env.VOTES.put(kTel, id);
  const token = newToken();
  await env.VOTES.put("ts:" + token, id, { expirationTtl: SESSION_TTL });
  if (mailOK(env)) {
    try { await sendMail(env, { to: "tvbondy@gmail.com", name: "Bondy TV", subject: "Nouveau compte " + (role === "association" ? "association" : "commerce") + " : " + structure, text: "Un compte vient d'être créé sur bondytv.com.\n\nNom : " + structure + "\nType : " + role + "\nE-mail : " + email + "\nTéléphone : " + tel + "\n\nVous le retrouvez dans l'administration, onglet Comptes." }); } catch (e) {}
  }
  return json({ ok: true, id }, 200, { "Set-Cookie": setCookie(token, SESSION_TTL) });
}

// Identifiant public (@nom) et critères de notation.
import { slug } from "./tribune.js";

export const ROLES = ["habitant", "association", "commerce"];
export const CRITERES = {
  "Auto-entrepreneur": ["Qualité du travail", "Respect des délais", "Prix", "Communication"],
  "Commerce": ["Accueil", "Qualité", "Prix", "Communication"],
  "Association": ["Communication", "Accueil", "Organisation"],
};
export function typeDe(a) { return a.role === "habitant" ? "Habitant" : a.role === "association" ? "Association" : a.type === "autoentrepreneur" ? "Auto-entrepreneur" : "Commerce"; }

export function okHandle(h) { return /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/.test(h); }

// Donne un identifiant à un compte qui n'en a pas encore.
export async function ensureHandle(env, acc) {
  if (acc.handle) return acc.handle;
  const nom = acc.role === "habitant" ? String(acc.nom || "").split(/\s+/).map((w, i, a) => (i === a.length - 1 && a.length > 1 ? w.charAt(0) : w)).join(" ") : (acc.structure || acc.nom);
  let base = slug(nom) || "bondynois";
  if (base.length < 3) base = base + "-bondy";
  let h = base, n = 1;
  while (await env.VOTES.get("ph:" + h)) { n++; h = base.slice(0, 26) + "-" + n; }
  await env.VOTES.put("ph:" + h, acc.id);
  acc.handle = h;
  await env.VOTES.put("ta:" + acc.id, JSON.stringify(acc));
  return h;
}

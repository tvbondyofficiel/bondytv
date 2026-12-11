// Détecteur d'anomalies pour les annonces : si quelque chose est suspect, l'annonce n'est PAS publiée
// et attend la validation de Mohammed (page Tribune admin). Sinon elle part toute seule à sa place.
import { contientInjure } from "./insultes.js";

const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const RISQUE = ["western union", "mandat cash", "bitcoin", "crypto", "casino", "paris sportifs", "gain rapide", "gagner de l'argent", "revenu garanti", "100% garanti", "pret rapide", "credit sans", "viagra", "sexe", "rencontre coquine", "escort", "arnaque", "faux papiers", "fausse facture", "travail au noir", "sans declarer", "cash uniquement", "paiement avance", "envoyez un virement", "carte cadeau", "whatsapp.com/", "t.me/", "bit.ly", "tinyurl"];

export function analyser(champs, recentes) {
  const texte = champs.filter(Boolean).join(" \n ");
  const t = norm(texte);
  const raisons = [];
  if (contientInjure(texte)) raisons.push("Mot injurieux ou menace");
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|fr|net|org|io|ru|xyz|top|info)\b)/i.test(texte)) raisons.push("Lien internet dans le texte");
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(texte)) raisons.push("Adresse e-mail dans le texte");
  if (/(?:\+?\d[\s.\-]?){9,}/.test(texte.replace(/\s{2,}/g, " "))) raisons.push("Numéro de téléphone dans le texte");
  const hit = RISQUE.filter((m) => t.indexOf(m) >= 0);
  if (hit.length) raisons.push("Mot à risque (arnaque, argent, contenu sensible) : " + hit.slice(0, 3).join(", "));
  const lettres = texte.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (lettres.length > 25 && texte.replace(/[^A-ZÀ-Ý]/g, "").length / lettres.length > 0.6) raisons.push("Texte presque tout en majuscules");
  if (/(.)\1{5,}/.test(texte) || /[!?]{4,}/.test(texte)) raisons.push("Caractères répétés (spam possible)");
  if (recentes >= 3) raisons.push("Trop d'annonces envoyées en peu de temps");
  return raisons;
}

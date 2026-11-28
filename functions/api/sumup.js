// Paiement par carte bancaire via SumUp (page de paiement hébergée par SumUp).
// Secret à ajouter dans Cloudflare Pages : SUMUP_API_KEY (clé créée dans SumUp > Paramètres > Développeurs > Clés API).
// Le montant est recalculé ici à partir de content/site.json : le client ne peut pas le changer.
// Code marchand et activation : content/site.json > boutique > sumup_code, sumup_actif.
import { json, cleanLine, sameOrigin, limit } from "../_lib/tribune.js";
import { sendMail, mailOK } from "../_lib/mail.js";

export async function onRequestPost({ request, env }) {
  if (!env.VOTES) return json({ error: "non_branche" }, 503);
  if (!sameOrigin(request)) return json({ error: "origine" }, 403);
  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "requete" }, 400); }
  if (b.botcheck) return json({ ok: true });
  if (!(await limit(env, request, "sumup", 8, 3600))) return json({ error: "trop_de_tentatives" }, 429);
  if (!env.SUMUP_API_KEY) return json({ error: "non_configure" }, 503);
  let site;
  try { const r = await env.ASSETS.fetch(new Request(new URL("/content/site.json", request.url))); site = await r.json(); } catch (e) { return json({ error: "site" }, 500); }
  const s = site.boutique || {};
  if (!s.actif || !s.sumup_actif || !/^[A-Z0-9]{4,12}$/.test(String(s.sumup_code || ""))) return json({ error: "non_configure" }, 503);
  const art = (s.articles || []).find((x) => x.id === String(b.article) && !x.cache && !x.epuise);
  if (!art) return json({ error: "article" }, 400);
  const taille = String(b.taille || "");
  if ((art.tailles || []).length && (art.tailles || []).indexOf(taille) < 0) return json({ error: "taille" }, 400);
  const qte = Math.max(1, Math.min(10, parseInt(b.quantite || "1", 10) || 1));
  const nom = cleanLine(b.nom, 80), email = cleanLine(b.email, 120), tel = cleanLine(b.telephone, 30), adr = cleanLine(b.adresse, 240);
  if (nom.length < 3) return json({ error: "nom" }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "email" }, 400);
  if (adr.length < 8) return json({ error: "adresse" }, 400);
  const amount = Math.round((Number(art.prix || 0) * qte + Number(s.frais_livraison || 0)) * 100) / 100;
  if (!(amount > 0)) return json({ error: "montant" }, 400);
  const d = new Date(), pad = (n) => String(n).padStart(2, "0");
  const suf = Array.from(crypto.getRandomValues(new Uint8Array(2))).map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const perso = art.perso && /^TP-\d{6}-[0-9A-F]{4}$/.test(String(b.perso || "")) ? String(b.perso) : "";
  const ref = perso || "BT-" + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + suf;
  const desc = art.nom + (taille ? " - taille " + taille : "") + " x" + qte + " (" + ref + ")";
  let r, j = {};
  try {
    r = await fetch("https://api.sumup.com/v0.1/checkouts", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.SUMUP_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ checkout_reference: ref + "-" + suf, amount, currency: s.devise || "EUR", merchant_code: s.sumup_code, description: desc, redirect_url: new URL("/boutique.html?merci=1", request.url).href, hosted_checkout: { enabled: true } }),
    });
    j = await r.json().catch(() => ({}));
  } catch (e) { return json({ error: "sumup" }, 502); }
  if (!r.ok || !/^https:\/\/[a-z0-9.-]*sumup\.com\//.test(String(j.hosted_checkout_url || ""))) { console.error("SumUp refus", r.status, JSON.stringify(j).slice(0, 300)); return json({ error: "sumup" }, 502); }
  const to = (site.proposer && site.proposer.email) || "";
  if (to && mailOK(env)) {
    const text = ["COMMANDE PAR CARTE (SumUp) " + ref, "Le client est envoyé vers la page de paiement SumUp : vérifie le paiement dans SumUp avant d'expédier.", "", "Article : " + art.nom + (taille ? " — taille " + taille : "") + " — quantité " + qte, "Montant : " + amount.toFixed(2).replace(".", ",") + " € (livraison comprise)", perso ? "T-shirt personnalisé : voir le mail " + perso + " (texte et image)." : "", "", "Client : " + nom, "E-mail : " + email, "Téléphone : " + (tel || "non donné"), "Adresse de livraison : " + adr].filter((x, i) => x !== "" || i > 0).join("\n");
    await sendMail(env, { to, name: "Bondy TV", subject: "Commande carte " + ref + " – " + art.nom, text, replyTo: { email, name: nom } });
  }
  return json({ ok: true, ref, url: j.hosted_checkout_url });
}

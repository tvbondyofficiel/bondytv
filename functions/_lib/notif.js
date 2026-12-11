// Alerte e-mail aux membres de la communauté (liste Brevo) quand une nouvelle annonce est publiée.
// Utilise BREVO_API_KEY, BREVO_LIST_ID et EMAIL_FROM déjà réglés dans Cloudflare. Ne bloque jamais la publication.
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function notifierAnnonce(env, b) {
  try {
    if (!env.BREVO_API_KEY || !env.BREVO_LIST_ID || !env.EMAIL_FROM) return 0;
    if (b.alerte_envoyee) return 0;
    const h = { "api-key": env.BREVO_API_KEY, accept: "application/json", "content-type": "application/json" };
    const dest = [];
    for (let off = 0; off < 2000; off += 500) {
      const r = await fetch("https://api.brevo.com/v3/contacts/lists/" + Number(env.BREVO_LIST_ID) + "/contacts?limit=500&offset=" + off, { headers: h });
      if (!r.ok) break;
      const d = await r.json();
      (d.contacts || []).forEach((c) => { if (c.email && !c.emailBlacklisted) dest.push({ email: c.email, prenom: (c.attributes && c.attributes.PRENOM) || "" }); });
      if (!d.contacts || d.contacts.length < 500) break;
    }
    if (!dest.length) return 0;
    const titre = String(b.titre || "");
    const lien = "https://www.bondytv.com/besoins.html";
    const html = (p) => `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f2ec"><table role="presentation" width="100%" style="background:#f5f2ec"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" style="max-width:560px;width:100%;background:#fff;border-top:6px solid #b8975a;font-family:Arial,Helvetica,sans-serif;color:#12141c"><tr><td align="center" style="padding:24px 24px 6px"><img src="https://www.bondytv.com/images/logo.png" width="110" alt="Bondy TV Magazine"></td></tr><tr><td style="padding:10px 32px 0;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#8a6d2f;font-weight:bold" align="center">Nouvelle annonce à Bondy</td></tr><tr><td style="padding:10px 32px 0;font-size:24px;font-weight:bold;text-transform:uppercase" align="center">${esc(titre)}</td></tr><tr><td style="padding:8px 32px 0;font-size:14px;color:#555a69" align="center">${esc(b.type)} · ${esc(b.auteur)} (${esc(b.auteurType)})${b.metier ? " · " + esc(b.metier) : ""}</td></tr><tr><td style="padding:16px 32px 0;font-size:16px;line-height:1.6">${esc(String(b.texte || "").slice(0, 400))}</td></tr><tr><td align="center" style="padding:24px 32px"><a href="${lien}" style="display:inline-block;background:#12141c;color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:14px 26px;border-radius:999px">Voir l'annonce</a></td></tr><tr><td style="padding:16px 32px 24px;font-size:12px;color:#6b6f7a;border-top:1px solid #eee7d8" align="center">Vous recevez ce message car vous faites partie de la communauté Bondy TV Magazine.<br>Pour ne plus recevoir ces alertes, répondez simplement « stop » à ce message.</td></tr></table></td></tr></table></body></html>`;
    const sender = { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME || "Bondy TV" };
    let n = 0;
    for (let i = 0; i < dest.length; i += 50) {
      const lot = dest.slice(i, i + 50);
      const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: h, body: JSON.stringify({ sender, replyTo: { email: "tvbondy@gmail.com", name: "Bondy TV" }, subject: "Nouvelle annonce à Bondy : " + titre.slice(0, 80), htmlContent: html(), messageVersions: lot.map((d) => ({ to: [{ email: d.email, name: d.prenom || d.email }] })) }) });
      if (r.ok) n += lot.length;
    }
    return n;
  } catch (e) { console.error("Alerte annonce", String(e)); return 0; }
}

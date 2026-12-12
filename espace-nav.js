/* Barre de navigation de l'espace personnel : même barre sur « Mon espace », « Messages » et « Mon profil ». */
(function () {
  var el = document.getElementById("en");
  if (!el) return;
  var st = document.createElement("style");
  st.textContent = "#en{width:100%;box-sizing:border-box;display:flex;flex-wrap:wrap;gap:6px 26px;align-items:center;max-width:1100px;margin:0 auto;padding:16px 20px 14px;font:700 16px/1.2 Barlow,Arial,sans-serif}#en a{color:#777;text-decoration:none;padding:0 0 6px;border-bottom:3px solid transparent;white-space:nowrap}#en a:hover{color:#12141c}#en a[aria-current]{color:#12141c;border-bottom-color:#b8975a}#en .sp{flex:1}#en .nb{background:#b8975a;color:#12141c;border-radius:999px;font-size:12px;font-weight:800;padding:1px 7px;margin-left:6px}";
  document.head.appendChild(st);
  var p = location.pathname.replace(/\.html$/, ""), own = p === "/profil" && !location.search;
  function link(h, t, cur, extra) { return '<a href="' + h + '"' + (cur ? ' aria-current="page"' : "") + (extra || "") + ">" + t + "</a>"; }
  function draw(j) {
    var on = j && j.connecte, role = on ? j.role || "" : "", msg = role === "habitant" || role === "association" || role === "commerce";
    var esp = role === "habitant" ? "/habitant.html" : "/habitant.html?espace=pro";
    var h = link("/", "← Accueil", false);
    if (on) {
      h += link(esp, "Mon espace", p === "/habitant");
      if (role === "association" || role === "commerce") h += link("/mes-ventes.html", "Mes ventes", p === "/mes-ventes");
      if (msg) h += link("/messagerie.html", 'Messages<span class="nb" id="en-nl" hidden></span>', p === "/messagerie") + link("/profil.html", "Mon profil", own);
    }
    h += link("/annuaire.html", "Annuaire", false);
    h += '<span class="sp"></span>' + (on ? '<a href="#" id="en-out">Se déconnecter</a>' : link("/habitant.html?espace=pro", "Se connecter", false));
    el.innerHTML = h;
    var o = document.getElementById("en-out");
    if (o) o.onclick = function (ev) { ev.preventDefault(); fetch("/api/tribune-elu", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "deconnexion" }) }).then(function () { location.href = "/"; }); };
    if (on && msg) fetch("/api/messages", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (m) { var n = m && m.nonlus || 0, b = document.getElementById("en-nl"); if (n && b) { b.hidden = false; b.textContent = n; } }).catch(function () {});
  }
  draw(null);
  fetch("/api/tribune-elu", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(draw).catch(function () {});
})();

(function(){var st=document.createElement("style");st.textContent="@media(max-width:899px){html body .bar .mini{gap:12px!important}html body .bar .mini img[src*=\"logo-bondytv-camera\"]{width:auto!important;height:auto!important;max-height:40px!important;max-width:26vw!important}html body .bar .mini img[src*=\"/images/logo.png\"]{width:auto!important;height:auto!important;max-height:30px!important;max-width:34vw!important}}";document.head.appendChild(st)})();
/* Espace de connexion du site : « Se connecter » ou, une fois connecté, le nom de la personne avec ses raccourcis. */
(function () {
  var nav = document.querySelector('nav[aria-label="Navigation du magazine"]');
  if (!nav || nav.querySelector(".cpt")) return;
  var st = document.createElement("style");
  st.textContent = "html body .bar nav .cpt>summary{border:1.5px solid #0e2a66!important;border-radius:999px;padding:4px 12px 4px 5px!important;gap:8px;color:#fff!important;background:#0e2a66!important;display:inline-flex;align-items:center;font-weight:600}html body .bar nav .cpt>summary:hover,html body .bar nav .cpt[open]>summary{background:#0e2a66!important;color:#fff!important;border-bottom-color:#0e2a66!important}html body .bar nav .cpt .cp-av{width:26px;height:26px;border-radius:50%;background:#fff!important;color:#0e2a66!important;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;flex:none}.cpt .cp-n{max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cpt .cp-b{background:#2f6bdc;color:#fff;border-radius:999px;font-size:12px;font-weight:800;padding:1px 7px;margin-left:6px}";
  document.head.appendChild(st);
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  if (!nav.querySelector(".nav-pub")) { var pub = document.createElement("a"); pub.className = "nav-home nav-pub"; pub.href = "/publicite.html"; pub.textContent = "Votre pub"; if (location.pathname.indexOf("/publicite") === 0) pub.setAttribute("aria-current", "page"); nav.appendChild(pub); }
  function put(html) { var d = document.createElement("details"); d.className = "dd cpt"; d.innerHTML = html; nav.appendChild(d); document.addEventListener("click", function (ev) { if (!d.contains(ev.target)) d.open = false; }); return d; }
  function out() { put('<summary>Se connecter</summary><div class="dd-m"><a href="/habitant.html">Habitants</a><a href="/habitant.html?espace=pro&amp;type=association">Associations</a><a href="/habitant.html?espace=pro&amp;type=commerce">Commerçants</a><a href="/habitant.html?espace=pro&amp;type=autoentrepreneur">Auto-entrepreneurs</a></div>'); }
  fetch("/api/tribune-elu", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.connecte) return out();
    var nom = j.structure || j.nom || "Mon compte", role = j.role || "", msg = role === "habitant" || role === "association" || role === "commerce";
    var esp = role === "habitant" ? "/habitant.html" : "/habitant.html?espace=pro";
    var d = put('<summary><span class="cp-av">' + esc((nom.trim().charAt(0) || "B").toUpperCase()) + '</span><span class="cp-n">' + esc(nom) + '</span></summary><div class="dd-m">' + (msg ? '<a href="/messagerie.html">Mes messages<span class="cp-b" id="cp-nl" hidden></span></a><a href="/profil.html">Mon profil</a>' : "") + '<a href="' + esp + '">Mon espace</a><a href="#" id="cp-out">Se déconnecter</a></div>');
    d.querySelector("#cp-out").onclick = function (ev) { ev.preventDefault(); fetch("/api/tribune-elu", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "deconnexion" }) }).then(function () { location.href = "/"; }); };
    if (msg) fetch("/api/messages", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (m) { var n = m && m.nonlus || 0, el = d.querySelector("#cp-nl"); if (n && el) { el.hidden = false; el.textContent = n; } }).catch(function () {});
  }).catch(out);
})();

(function () {
  var st = document.createElement("style");
  st.id = "menu-panneau-css";
  st.textContent =
    "html body .bar nav>a.nav-home:not(.nav-pub):not(#_z):not(#_y),html body .bar nav>details.dd:not(.cpt):not(#_z):not(#_y),html body .bar nav>a.nav-participer:not(#_z):not(#_y){display:none!important}" +
    "html body .bar nav>a.nav-acc-btn:not(#_z):not(#_y){background-color:#0d2a6b!important}" +
    "#mp{position:fixed;top:0;right:0;bottom:0;left:var(--mp-l,0);z-index:9998;background:#3e76d9;color:#fff;overflow-y:auto;font-family:Barlow,Arial,sans-serif;display:none}" +
    "#mp.on{display:block}" +
    "#mp .mp-h{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:22px 40px}" +
    "#mp .mp-t{display:flex;gap:12px;flex-wrap:wrap}" +
    "#mp .mp-t a,#mp .mp-x{display:inline-flex;align-items:center;background:#0d2a6b;color:#fff;border:0;border-radius:0;min-height:36px;padding:0 18px;font:600 15px Barlow,Arial,sans-serif;text-decoration:none;cursor:pointer;box-shadow:0 4px 12px rgba(18,20,28,.2)}" +
    "#mp .mp-b{padding:20px 40px 60px 120px;max-width:1100px}" +
    "#mp .mp-g{margin:0 0 42px}" +
    "#mp .mp-g>a.mp-big,#mp .mp-g>.mp-big{display:block;font:800 46px/1.1 Barlow,Arial,sans-serif;color:#fff;text-decoration:none}" +
    "#mp .mp-s{display:flex;flex-wrap:wrap;gap:8px 26px;margin-top:12px}" +
    "#mp .mp-s a{color:#fff;text-decoration:none;font:500 21px Barlow,Arial,sans-serif;border-bottom:2px solid rgba(255,255,255,.45);padding-bottom:2px}" +
    "#mp .mp-s a:hover,#mp .mp-big:hover{border-bottom-color:#fff}" +
    "@media(max-width:700px){#mp .mp-h{padding:16px 18px}#mp .mp-b{padding:10px 22px 50px}#mp .mp-g>.mp-big,#mp .mp-g>a.mp-big{font-size:32px}#mp .mp-s a{font-size:18px}}";
  document.head.appendChild(st);

  function init() {
    var bar = document.querySelector(".bar nav");
    if (!bar || document.getElementById("mp")) return;
    var rail = document.querySelector(".bt-rail");
    var railOn = function () { return rail && getComputedStyle(rail).display !== "none"; };
    var railMenu = rail && rail.querySelector('a[href="/sommaire.html"]');
    var panel = document.createElement("div");
    panel.id = "mp"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Menu");
    var railIcon = railMenu && railMenu.querySelector("svg");
    var railSvg = railIcon ? railIcon.outerHTML : "";
    var railLabel = railMenu && railMenu.querySelector("span");

    function build() {
      var nav = document.querySelector(".bar nav");
      var html = "";
      var home = nav.querySelector("a.nav-home:not(.nav-pub)");
      html += '<div class="mp-g"><a class="mp-big" href="/">Accueil &rarr;</a></div>';
      [].forEach.call(nav.querySelectorAll("details.dd:not(.cpt)"), function (d) {
        var t = d.querySelector("summary"); if (!t) return;
        var links = [].map.call(d.querySelectorAll(".dd-m a"), function (a) {
          return '<a href="' + a.getAttribute("href") + '">' + a.textContent.trim() + "</a>";
        }).join("");
        html += '<div class="mp-g"><div class="mp-big">' + t.textContent.replace(/[▾▼]/g, "").trim() + '</div><div class="mp-s">' + links + "</div></div>";
      });
      var tabs = '<a href="/montage-video.html">Montage vidéo</a><a href="/publicite.html">Votre pub</a><a href="#" id="mp-cpt">Se connecter</a>';
      panel.innerHTML = '<div class="mp-h"><button type="button" class="mp-x" aria-label="Fermer le menu">&#10005;&nbsp;Fermer</button><div class="mp-t">' + tabs + '</div></div><div class="mp-b">' + html + "</div>";
      panel.querySelector(".mp-x").onclick = close;
      panel.querySelector("#mp-cpt").onclick = function (e) {
        e.preventDefault(); close(); window.scrollTo(0, 0);
        var c = document.querySelector(".bar nav .dd.cpt"); if (c) c.open = true;
      };
    }
    function open() {
      build();
      panel.style.setProperty("--mp-l", railOn() ? "100px" : "0px");
      panel.classList.add("on"); document.documentElement.style.overflow = "hidden";
      if (railLabel) { railLabel.textContent = "Fermer"; }
      if (railIcon) railIcon.outerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    function close() {
      panel.classList.remove("on"); document.documentElement.style.overflow = "";
      if (railMenu) { railMenu.querySelector("svg").outerHTML = railSvg; if (railLabel) railLabel.textContent = "Menu"; railIcon = railMenu.querySelector("svg"); }
    }
    document.body.appendChild(panel);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    function toggle(e) { e.preventDefault(); panel.classList.contains("on") ? close() : open(); }
    if (railMenu) railMenu.addEventListener("click", toggle);
    var btn = document.createElement("a");
    btn.className = "nav-menu-btn"; btn.href = "/sommaire.html"; btn.textContent = "Menu";
    btn.addEventListener("click", toggle);
    bar.insertBefore(btn, bar.firstChild);
    var acc = document.createElement("a");
    acc.className = "nav-acc-btn"; acc.href = "/"; acc.textContent = "Accueil";
    var mont = bar.querySelector("a.nav-montage");
    bar.insertBefore(acc, mont || btn.nextSibling);
    function sync() { btn.style.setProperty("display", railOn() ? "none" : "", railOn() ? "important" : ""); }
    sync(); window.addEventListener("resize", sync);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

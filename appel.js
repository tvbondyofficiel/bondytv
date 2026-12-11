// Appel vidéo dans la messagerie : la vidéo passe directement d'un navigateur à l'autre (WebRTC), sans serveur vidéo payant.
(function () {
  var ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
  var css = '#apl{position:fixed;inset:0;z-index:9999;background:rgba(18,20,28,.86);display:none;align-items:center;justify-content:center;padding:16px;font-family:Barlow,Inter,Arial,sans-serif}#apl.on{display:flex}' +
    '#apl .cd{background:#12141c;color:#fff;border-radius:16px;border-top:4px solid #b8975a;width:min(420px,100%);padding:26px;text-align:center}' +
    '#apl .cd .a{width:84px;height:84px;border-radius:50%;background:#b8975a;color:#12141c;display:grid;place-items:center;font:800 34px "Barlow Condensed",Arial,sans-serif;margin:0 auto 12px}' +
    '#apl h3{margin:0;font:800 26px "Barlow Condensed",Arial Narrow,sans-serif;text-transform:uppercase}#apl .cd p{color:#c9ccd6;margin:6px 0 20px}' +
    '#apl .rw{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}#apl button{border:0;border-radius:999px;padding:11px 22px;font:700 15px Barlow,Inter,Arial,sans-serif;cursor:pointer;background:#2a2e42;color:#fff}#apl button.g{background:#b8975a;color:#12141c}#apl button.w{background:#fff;color:#12141c}#apl button.off{opacity:.55}' +
    '#apl .lv{width:min(960px,100%);height:min(640px,100%);display:grid;grid-template-rows:minmax(0,1fr) auto;gap:12px;background:#12141c;border-radius:16px;padding:14px;color:#fff}' +
    '#apl .vd{position:relative;background:#1d2030;border-radius:12px;border-top:3px solid #b8975a;overflow:hidden;min-height:0}#apl .vd video{width:100%;height:100%;object-fit:contain;background:#1d2030}' +
    '#apl .vd .me{position:absolute;right:12px;bottom:12px;width:22%;max-width:200px;height:auto;aspect-ratio:4/3;border-radius:8px;border:2px solid #b8975a;object-fit:cover}' +
    '#apl .vd .nm,#apl .vd .tm{position:absolute;top:12px;background:rgba(0,0,0,.55);padding:5px 12px;border-radius:999px;font-size:13px}#apl .vd .nm{left:12px}#apl .vd .tm{right:12px}' +
    '#apl .ms{color:#c9ccd6;margin:0 0 18px}.cam svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}';
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var box = document.createElement("div"); box.id = "apl"; box.setAttribute("role", "dialog"); box.setAttribute("aria-live", "polite"); document.body.appendChild(box);


  // Sonnerie (générée par le navigateur, aucun fichier)
  var R = { ctx: null, t: null };
  function bip(f1, f2, dur, vol) {
    try {
      var c = R.ctx || (R.ctx = new (window.AudioContext || window.webkitAudioContext)()); if (c.state === "suspended") c.resume();
      var g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(vol, c.currentTime + 0.03); g.gain.setValueAtTime(vol, c.currentTime + dur - 0.05); g.gain.linearRampToValueAtTime(0, c.currentTime + dur); g.connect(c.destination);
      [f1, f2].forEach(function (f) { var o = c.createOscillator(); o.type = "sine"; o.frequency.value = f; o.connect(g); o.start(); o.stop(c.currentTime + dur); });
    } catch (x) {}
  }
  function sonner(entrant) {
    stopSon();
    var jouer = function () { if (entrant) { bip(880, 1046, 0.35, 0.18); setTimeout(function () { bip(880, 1046, 0.35, 0.18); }, 450); } else bip(440, 480, 1.2, 0.08); };
    jouer(); R.t = setInterval(jouer, entrant ? 2200 : 3200);
  }
  function stopSon() { clearInterval(R.t); R.t = null; }
  var S = { pc: null, local: null, autre: null, nom: "", timer: null, poll: null, t0: 0, occupe: false, offreRecue: null };
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function api(b) { return fetch("/api/appel", b ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) } : { credentials: "same-origin" }).then(function (r) { return r.json().catch(function () { return { error: "x" }; }); }); }
  function ini(n) { return (String(n || "?").trim().charAt(0) || "?").toUpperCase(); }
  var ERR = { regle: "Les appels sont possibles entre un habitant et une association, un commerce ou un auto-entrepreneur.", bloque: "Cette personne ne peut pas recevoir votre appel.", tu_as_bloque: "Vous avez bloqué cette personne.", pas_de_conversation: "Écrivez d'abord un message avant d'appeler.", trop_vite: "Trop d'appels. Réessayez dans une heure.", occupe: "Cette personne est déjà en appel.", non_connecte: "Votre session a expiré. Reconnectez-vous." };

  function fin(msg) {
    stopSon();
    clearInterval(S.poll); clearInterval(S.timer); S.poll = S.timer = null;
    if (S.pc) { try { S.pc.close(); } catch (x) {} }
    if (S.local) S.local.getTracks().forEach(function (t) { t.stop(); });
    S.pc = S.local = S.remote = null; S.occupe = false; S.offreRecue = null;
    if (msg) { box.innerHTML = '<div class="cd"><h3>Appel terminé</h3><p>' + e(msg) + '</p><div class="rw"><button class="g" id="ok">Fermer</button></div></div>'; box.classList.add("on"); document.getElementById("ok").onclick = function () { box.classList.remove("on"); box.innerHTML = ""; }; }
    else { box.classList.remove("on"); box.innerHTML = ""; }
  }
  function carte(titre, texte, boutons) {
    box.innerHTML = '<div class="cd"><div class="a">' + e(ini(S.nom)) + '</div><h3>' + e(titre) + '</h3><p>' + texte + '</p><div class="rw">' + boutons + '</div></div>'; box.classList.add("on");
  }
  function attendreIce(pc) {
    return new Promise(function (ok) {
      if (pc.iceGatheringState === "complete") return ok();
      var f = function () { if (pc.iceGatheringState === "complete") { pc.removeEventListener("icegatheringstatechange", f); ok(); } };
      pc.addEventListener("icegatheringstatechange", f); setTimeout(ok, 4000);
    });
  }
  function media() {
    if (!navigator.mediaDevices || !window.RTCPeerConnection) return Promise.reject(new Error("nosupport"));
    return navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
  }
  function errMedia(x) { return x && x.message === "nosupport" ? "Votre navigateur ne gère pas les appels vidéo." : "Autorisez la caméra et le micro dans votre navigateur pour appeler."; }
  function nouveauPc() {
    var pc = new RTCPeerConnection({ iceServers: ICE }); S.pc = pc;
    S.local.getTracks().forEach(function (t) { pc.addTrack(t, S.local); });
    pc.ontrack = function (ev) { if (ev.streams[0]) S.remote = ev.streams[0]; var v = document.getElementById("apr"); if (v && S.remote) v.srcObject = S.remote; };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === "failed") { api({ action: "raccrocher", id: S.autre }); fin("La connexion n'a pas pu s'établir. Votre réseau ou celui de la personne bloque peut-être les appels. Écrivez-lui plutôt par message."); }
      if (pc.connectionState === "disconnected") setTimeout(function () { if (S.pc === pc && pc.connectionState === "disconnected") { api({ action: "raccrocher", id: S.autre }); fin("L'appel s'est interrompu."); } }, 6000);
    };
    return pc;
  }
  function ecranLive() {
    S.t0 = Date.now();
    box.innerHTML = '<div class="lv"><div class="vd"><video id="apr" autoplay playsinline></video><video id="apm" class="me" autoplay playsinline muted></video><span class="nm">' + e(S.nom) + '</span><span class="tm" id="apt">00:00</span></div>' +
      '<div class="rw"><button id="amic">Micro</button><button id="acam">Caméra</button><button id="asig">Signaler</button><button class="w" id="aend">Raccrocher</button></div></div>';
    box.classList.add("on"); document.getElementById("apm").srcObject = S.local; if (S.remote) document.getElementById("apr").srcObject = S.remote;
    var r = S.pc && S.pc.getReceivers && S.pc.getReceivers(); 
    document.getElementById("amic").onclick = function () { var t = S.local.getAudioTracks()[0]; if (t) { t.enabled = !t.enabled; this.classList.toggle("off", !t.enabled); this.textContent = t.enabled ? "Micro" : "Micro coupé"; } };
    document.getElementById("acam").onclick = function () { var t = S.local.getVideoTracks()[0]; if (t) { t.enabled = !t.enabled; this.classList.toggle("off", !t.enabled); this.textContent = t.enabled ? "Caméra" : "Caméra coupée"; } };
    document.getElementById("aend").onclick = function () { api({ action: "raccrocher", id: S.autre }); fin(""); };
    document.getElementById("asig").onclick = function () {
      var r = window.prompt("Pourquoi signalez-vous cette personne ? (facultatif)", ""); if (r === null) return;
      fetch("/api/messages", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "signaler", id: S.autre, raison: r }) }).then(function () { api({ action: "raccrocher", id: S.autre }); fin("Merci. Bondy TV a été prévenu. Cette personne est bloquée pour vous."); });
    };
    clearInterval(S.timer); S.timer = setInterval(function () { var s = Math.floor((Date.now() - S.t0) / 1000), el = document.getElementById("apt"); if (el) el.textContent = ("0" + Math.floor(s / 60)).slice(-2) + ":" + ("0" + (s % 60)).slice(-2); }, 1000);
    clearInterval(S.poll); S.poll = setInterval(function () { api().then(function (j) { if (j.reponse && j.reponse.fin) { api({ action: "vu" }); fin("L'autre personne a raccroché."); } }); }, 2500);
  }

  // Appeler
  function appeler(a, bloque) {
    if (S.occupe) return; if (bloque) return alert("Vous avez bloqué cette personne.");
    S.occupe = true; S.autre = a.id; S.nom = a.nom;
    carte(a.nom, "Autorisez la caméra et le micro…", '<button id="ann">Annuler</button>'); document.getElementById("ann").onclick = function () { fin(""); };
    media().then(function (flux) {
      S.local = flux; var pc = nouveauPc();
      return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () { return attendreIce(pc); }).then(function () {
        var d = pc.localDescription; return api({ action: "appeler", id: a.id, offre: { type: d.type, sdp: d.sdp } });
      });
    }).then(function (x) {
      if (!x) return; if (x.error) { fin(ERR[x.error] || "L'appel n'a pas pu partir."); return; }
      carte(a.nom, "Appel en cours…", '<button id="ann">Annuler</button>'); sonner(false);
      document.getElementById("ann").onclick = function () { api({ action: "raccrocher", id: a.id }); fin(""); };
      var n = 0; clearInterval(S.poll);
      S.poll = setInterval(function () {
        n++; if (n > 28) { api({ action: "raccrocher", id: a.id }); fin("Pas de réponse."); return; }
        api().then(function (j) {
          var r = j.reponse; if (!r || r.de !== a.id) return;
          if (r.fin) { api({ action: "vu" }); fin(n < 3 ? "La personne n'est pas disponible." : "Appel refusé ou terminé."); return; }
          if (r.reponse) { stopSon(); clearInterval(S.poll); api({ action: "vu" }); S.pc.setRemoteDescription(r.reponse).then(ecranLive).catch(function () { fin("La connexion n'a pas pu s'établir."); }); }
        });
      }, 1500);
    }).catch(function (x) { fin(errMedia(x)); });
  }

  // Répondre
  function entrant(c) {
    if (S.occupe) { api({ action: "raccrocher", id: c.de }); return; }
    S.occupe = true; S.autre = c.de; S.nom = c.nom; S.offreRecue = c.offre;
    carte(c.nom, "vous appelle en vidéo…", '<button id="aref">Refuser</button><button class="g" id="arep">Répondre</button>'); sonner(true);
    var tmo = setTimeout(function () { if (S.occupe && !S.pc) fin(""); }, 50000);
    document.getElementById("aref").onclick = function () { clearTimeout(tmo); api({ action: "raccrocher", id: c.de }); fin(""); };
    document.getElementById("arep").onclick = function () {
      clearTimeout(tmo); stopSon(); carte(c.nom, "Connexion…", "");
      media().then(function (flux) {
        S.local = flux; var pc = nouveauPc();
        return pc.setRemoteDescription(S.offreRecue).then(function () { return pc.createAnswer(); }).then(function (r) { return pc.setLocalDescription(r); }).then(function () { return attendreIce(pc); }).then(function () {
          var d = pc.localDescription; return api({ action: "repondre", id: c.de, reponse: { type: d.type, sdp: d.sdp } });
        });
      }).then(function (x) { if (!x) return; if (x.error) { fin("L'appel a déjà pris fin."); return; } ecranLive(); }).catch(function (x) { api({ action: "raccrocher", id: c.de }); fin(errMedia(x)); });
    };
  }
  setInterval(function () {
    if (document.hidden || S.occupe) return;
    api().then(function (j) { if (j && j.connecte && j.entrant && !S.occupe) entrant(j.entrant); });
  }, 5000);
  window.BTAppel = { appeler: appeler };
})();

/* Rubriques du site (les mêmes que le magazine N°2). Les anciens noms restent reconnus. */
(function () {
  var S = [
    { t: "Édito", r: ["Édito"] },
    { t: "Agenda", r: ["Agenda"] },
    { t: "Environnement", r: ["Environnement"] },
    { t: "Bondy en image", r: ["Bondy en image", "En image"] },
    { t: "Actu", r: ["Actu", "Actus", "Actualité", "Ville"] },
    { t: "Dossier", r: ["Dossier"] },
    { t: "Culture", r: ["Balades et culture", "Culture et balades", "Culture"] },
    { t: "Portrait", r: ["Portrait", "Les bons acteurs de Bondy"] },
    { t: "Sport", r: ["Sport"] },
    { t: "Commerce", r: ["Commerce", "À l'honneur", "La bonne adresse"] },
    { t: "Autrefois", r: ["Autrefois", "Histoire et fierté"] },
    { t: "Point de vue", r: ["Point de vue"] },
    { t: "Tribune", r: ["Tribune", "Paroles d'élus"] },
    { t: "Fable du mois", r: ["Fable du mois"] },
    { t: "Évadez-vous", r: ["Évadez-vous"] },
    { t: "Pratique", r: ["Pratique"] },
    { t: "Vie locale", r: ["Vie locale", "Solidarité et associations", "Témoignage", "Vie de la ville"] },
    { t: "Moment fort", r: ["Moment fort"] },
    { t: "Publicité", r: ["Publicité"] },
    { t: "Vie politique", r: ["Vie politique", "Politique", "Tribune citoyenne"] }
  ];
  window.BTV_SECTIONS = S;
  window.btvSec = function (r) { for (var i = 0; i < S.length; i++) if (S[i].r.indexOf(r) > -1) return S[i].t; return r || ""; };
})();

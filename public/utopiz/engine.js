//
// UTOPIZ — le moteur des règles (pur, isomorphe : serveur Node et navigateur).
//
// Utopiz est un jeu à deux que Motion Twin préparait pour CaféJeux et n'a
// jamais sorti. Ce qui en reste (sources/utopiz/) : un PROTOTYPE — deux tours
// qu'on monte bloc à bloc, quatre sortes de blocs avec leur prix, la pose « au
// sommet » ou « à la base », six tours de jeu, et le score : la hauteur de la
// tour — et des DESSINS complets, qui racontent la suite : un laser qui part
// d'une tour vers l'étage d'en face, des blocs qui s'abîment et s'effondrent,
// un bouton « PRÊT » par joueur, sept voyants de manche. Le combat, lui,
// n'était pas écrit. Les règles qui suivent le complètent en gardant tout ce
// que le prototype fixait (les quatre blocs, leurs prix, les deux poses, deux
// jetons et une action par manche, la tour la plus haute gagne).
//
// LA PARTIE. Sept MANCHES. À chaque manche, les deux joueurs préparent leur
// coup EN MÊME TEMPS et en secret, puis tout se résout d'un bloc :
//
//   1. LE REVENU : deux jetons, plus un par bloc Ravitaillement debout (douze
//      jetons au plus en caisse). Et les ACTIONS de la manche : une, plus une
//      par bloc Constructeur debout (quatre au plus).
//   2. LE PLAN : chaque action pose UN bloc, payé en jetons, AU SOMMET de sa
//      tour ou À SA BASE — et poser à la base soulève toute la tour d'un
//      étage. Une tour ne dépasse pas douze étages.
//   3. LA CONSTRUCTION : les deux plans se dévoilent, les blocs se posent.
//   4. LES TIRS : chaque bloc Attaque DÉJÀ CHARGÉ tire droit devant lui, sur
//      le bloc adverse du MÊME ÉTAGE (rien en face : le tir se perd). Un canon
//      se charge pendant la manche où il est posé : il tire à partir de la
//      suivante, puis à chaque manche. Tous les tirs partent ensemble — deux
//      canons chargés face à face se détruisent l'un l'autre.
//   5. LES CHUTES : un bloc touché perd un point de vie ; à zéro il est
//      détruit, et ce qu'il portait retombe d'un étage.
//
//   Attaque         2 jetons   1 point de vie    tire à chaque manche (après sa charge)
//   Défense         1 jeton    3 points de vie   encaisse
//   Ravitaillement  1 jeton    1 point de vie    +1 jeton par manche
//   Constructeur    1 jeton    1 point de vie    +1 action par manche
//
// LA FIN. Après la septième manche, LA TOUR LA PLUS HAUTE GAGNE. À hauteur
// égale, celle qui a le plus de points de vie debout ; puis le plus de jetons
// en caisse ; sinon, partie nulle.
//
// Tout l'intérêt est dans les ÉTAGES : un canon n'atteint que ce qui est à sa
// hauteur, et une pose à la base décale tout — on glisse un mur sous le feu,
// on sort un bloc fragile de la ligne de mire, on remonte son propre canon
// vers une cible. Comme les deux joueurs choisissent ensemble, il faut
// deviner : l'autre va-t-il bouger ?
//
// POURQUOI CES RÈGLES-LÀ. Elles ont été éprouvées par simulation (des robots
// qui s'affrontent — bot.js — et des stratégies à idée fixe) avant qu'un
// écran n'existe. Deux leçons, gardées ici :
//   · LA CHARGE DU CANON. Sans elle, un canon tirait dès sa pose : le seul
//     premier coup sensé était un canon, deux canons face à face
//     s'annulaient, et la partie se rejouait sept fois à vide jusqu'à la
//     nulle. Avec elle, on VOIT venir un canon une manche à l'avance — et
//     l'on a une manche pour s'en garer, ou pour s'y tromper.
//   · LE PRIX DU RAVITAILLEMENT. Le prototype le vendait deux jetons ; à ce
//     prix personne n'en posait (un bloc fragile, remboursé en deux manches).
//     À un jeton, les quatre blocs servent, à peu près à parts égales.
//   Mesuré sur des centaines de parties entre robots : des tours de sept à
//   huit étages en moyenne, huit blocs détruits par partie, une pose sur deux
//   à la base, moins d'une nulle sur dix — et le robot le plus fin bat le
//   moyen près de neuf fois sur dix : le jeu récompense la lecture.
//
// LE MOTEUR. Un état se décrit en clair (JSON), `resoudre(etat, plans)` rend
// l'état suivant et la liste des ÉVÉNEMENTS de la manche, dans l'ordre où
// l'écran les joue. Rien d'aléatoire : mêmes plans, même manche — le client
// rejoue ce que le serveur a résolu.
//
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.Utopiz = root.Utopiz || {}).engine = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Les quatre blocs (les lettres sont celles du protocole et des plans).
  var BLOCS = {
    A: { nom: "attaque", cout: 2, pv: 1 },
    D: { nom: "defense", cout: 1, pv: 3 },
    S: { nom: "ravitaillement", cout: 1, pv: 1 },
    B: { nom: "constructeur", cout: 1, pv: 1 },
  };
  var TYPES = ["A", "D", "S", "B"];

  var REGLES = {
    manches: 7,
    jetonsParManche: 2,     // le revenu de base
    jetonsParRavitaillement: 1,
    jetonsMax: 12,          // la caisse
    actionsDeBase: 1,
    actionsMax: 4,
    hauteurMax: 12,
  };

  function compter(tour, t) {
    var n = 0;
    for (var i = 0; i < tour.length; i++) if (tour[i].t === t) n++;
    return n;
  }
  function copier(etat) {
    return {
      manche: etat.manche,
      tours: etat.tours.map(function (tour) { return tour.map(function (b) { return b.neuf ? { t: b.t, pv: b.pv, neuf: true } : { t: b.t, pv: b.pv }; }); }),
      jetons: etat.jetons.slice(),
      finie: !!etat.finie,
      gagnant: etat.gagnant === undefined ? null : etat.gagnant,
    };
  }

  /** L'état de départ : deux socles nus, le revenu de la première manche en caisse. */
  function nouvellePartie() {
    return { manche: 1, tours: [[], []], jetons: [REGLES.jetonsParManche, REGLES.jetonsParManche], finie: false, gagnant: null };
  }

  /** Les actions du joueur `j` pour la manche en cours (une, plus une par Constructeur). */
  function actionsDe(etat, j) {
    return Math.min(REGLES.actionsMax, REGLES.actionsDeBase + compter(etat.tours[j], "B"));
  }
  /** Ce que la prochaine manche lui rapportera, sa tour restant telle quelle. */
  function revenuDe(etat, j) {
    return REGLES.jetonsParManche + REGLES.jetonsParRavitaillement * compter(etat.tours[j], "S");
  }
  /** Les points de vie debout (le premier départage). */
  function pvDe(etat, j) {
    var n = 0, tour = etat.tours[j];
    for (var i = 0; i < tour.length; i++) n += tour[i].pv;
    return n;
  }

  /**
   * Un plan, remis au propre et vérifié : rend { ok, plan, cout } ou
   * { ok:false, erreur }. Un plan est une liste de poses { t, bas } — `t` l'un
   * des quatre blocs, `bas` vrai pour une pose à la base. Vide : on passe.
   */
  function validerPlan(etat, j, plan) {
    if (etat.finie) return { ok: false, erreur: "partie-finie" };
    if (!Array.isArray(plan)) return { ok: false, erreur: "plan-illisible" };
    var propre = [], cout = 0;
    for (var i = 0; i < plan.length; i++) {
      var p = plan[i];
      if (!p || !BLOCS[p.t]) return { ok: false, erreur: "bloc-inconnu" };
      propre.push({ t: p.t, bas: !!p.bas });
      cout += BLOCS[p.t].cout;
    }
    if (propre.length > actionsDe(etat, j)) return { ok: false, erreur: "trop-d-actions" };
    if (cout > etat.jetons[j]) return { ok: false, erreur: "pas-assez-de-jetons" };
    if (etat.tours[j].length + propre.length > REGLES.hauteurMax) return { ok: false, erreur: "tour-trop-haute" };
    return { ok: true, plan: propre, cout: cout };
  }

  /** Le vainqueur d'un état final : 0, 1, ou -1 (nulle) — et ce qui a départagé. */
  function departager(etat) {
    var h = [etat.tours[0].length, etat.tours[1].length];
    if (h[0] !== h[1]) return { gagnant: h[0] > h[1] ? 0 : 1, raison: "hauteur" };
    var pv = [pvDe(etat, 0), pvDe(etat, 1)];
    if (pv[0] !== pv[1]) return { gagnant: pv[0] > pv[1] ? 0 : 1, raison: "solidite" };
    if (etat.jetons[0] !== etat.jetons[1]) return { gagnant: etat.jetons[0] > etat.jetons[1] ? 0 : 1, raison: "jetons" };
    return { gagnant: -1, raison: "nulle" };
  }

  /**
   * RÉSOUT UNE MANCHE. `plans` : [planDuJoueur0, planDuJoueur1], déjà validés
   * (un plan refusé par `validerPlan` vaut un plan vide). Rend
   * { etat, evenements } sans toucher à l'état reçu.
   *
   * Les événements, dans l'ordre où l'écran les joue :
   *   { e:"pose",   j, t, bas, etage }          un bloc se pose (étage d'arrivée)
   *   { e:"tir",    j, etage, cible, pv }       un canon chargé tire ; `cible` : la lettre
   *                                              du bloc touché ou null (dans le vide) ;
   *                                              `pv` : ce qu'il lui reste
   *   { e:"chute",  j, etages:[…] }             les étages détruits de la tour j
   *                                              (numérotés AVANT qu'elle ne retombe)
   *   { e:"manche", n, jetons:[a,b], revenus:[a,b] }   la manche suivante s'ouvre
   *   { e:"fin",    gagnant, raison }           la partie est finie
   */
  function resoudre(etat, plans) {
    var s = copier(etat), ev = [], j, i;
    if (s.finie) return { etat: s, evenements: ev };
    var propres = [0, 1].map(function (k) {
      var v = validerPlan(s, k, (plans && plans[k]) || []);
      return v.ok ? v : { plan: [], cout: 0 };
    });

    // 3. La construction : pose après pose, les deux tours en même temps.
    for (j = 0; j < 2; j++) s.jetons[j] -= propres[j].cout;
    var rangs = Math.max(propres[0].plan.length, propres[1].plan.length);
    for (i = 0; i < rangs; i++) {
      for (j = 0; j < 2; j++) {
        var p = propres[j].plan[i];
        if (!p) continue;
        var bloc = { t: p.t, pv: BLOCS[p.t].pv, neuf: true };   // `neuf` : posé cette manche-ci
        if (p.bas) s.tours[j].unshift(bloc); else s.tours[j].push(bloc);
        ev.push({ e: "pose", j: j, t: p.t, bas: p.bas, etage: p.bas ? 0 : s.tours[j].length - 1 });
      }
    }

    // 4. Les tirs : tous ensemble, d'après les tours telles qu'elles sont bâties.
    var touches = [[], []];              // touches[j] : les étages de la tour j qui encaissent
    for (j = 0; j < 2; j++) {
      var moi = s.tours[j], lui = s.tours[1 - j];
      for (i = 0; i < moi.length; i++) {
        if (moi[i].t !== "A" || moi[i].neuf) continue;        // (un canon posé cette manche se charge)
        var cible = lui[i] || null;
        if (cible) touches[1 - j].push(i);
        ev.push({ e: "tir", j: j, etage: i, cible: cible ? cible.t : null, pv: cible ? cible.pv - 1 : null });
      }
    }
    // 5. Les chutes.
    for (j = 0; j < 2; j++) {
      var detruits = [];
      touches[j].forEach(function (etage) {
        var b = s.tours[j][etage];
        b.pv -= 1;
        if (b.pv <= 0) detruits.push(etage);
      });
      if (detruits.length) {
        s.tours[j] = s.tours[j].filter(function (b) { return b.pv > 0; });
        ev.push({ e: "chute", j: j, etages: detruits });
      }
    }

    // Ce qui est debout n'est plus neuf : les canons de cette manche sont chargés.
    for (j = 0; j < 2; j++) s.tours[j].forEach(function (b) { delete b.neuf; });
    // La manche suivante, ou la fin.
    if (s.manche >= REGLES.manches) {
      var d = departager(s);
      s.finie = true;
      s.gagnant = d.gagnant;
      ev.push({ e: "fin", gagnant: d.gagnant, raison: d.raison });
    } else {
      s.manche += 1;
      var revenus = [revenuDe(s, 0), revenuDe(s, 1)];
      for (j = 0; j < 2; j++) s.jetons[j] = Math.min(REGLES.jetonsMax, s.jetons[j] + revenus[j]);
      ev.push({ e: "manche", n: s.manche, jetons: s.jetons.slice(), revenus: revenus });
    }
    return { etat: s, evenements: ev };
  }

  /** L'abandon (ou le forfait) du joueur `j` : l'autre gagne, la partie s'arrête là. */
  function abandonner(etat, j, raison) {
    var s = copier(etat);
    s.finie = true;
    s.gagnant = 1 - j;
    return { etat: s, evenements: [{ e: "fin", gagnant: 1 - j, raison: raison || "abandon" }] };
  }

  /**
   * LE TEMPS QUE PREND UNE MANCHE À L'ÉCRAN (millisecondes) : les poses rang
   * par rang, la salve, les effondrements. L'écran s'y tient pour jouer les
   * événements ; le serveur s'en sert pour ne pas faire courir l'horloge de la
   * manche suivante pendant que les joueurs regardent encore celle-ci. Une
   * seule mesure, ici, pour que les deux soient d'accord.
   */
  var TEMPS = { pose: 1000, soulevement: 320, tirs: 1050, chutes: 420, souffle: 500 };
  function dureeDeResolution(evenements) {
    var poses = [0, 0], bas = false, tirs = false, chutes = false;
    (evenements || []).forEach(function (e) {
      if (e.e === "pose") { poses[e.j]++; if (e.bas) bas = true; }
      else if (e.e === "tir") tirs = true;
      else if (e.e === "chute") chutes = true;
    });
    var rangs = Math.max(poses[0], poses[1]);
    return rangs * (TEMPS.pose + (bas ? TEMPS.soulevement : 0)) + (tirs ? TEMPS.tirs : 0) + (chutes ? TEMPS.chutes : 0) + TEMPS.souffle;
  }

  // ── Le protocole : un plan et une tour en une courte chaîne ────────────────
  // Un plan : une lettre par pose, minuscule pour la base — « Ad » : une Attaque
  // au sommet, puis une Défense à la base. Une tour : de la base au sommet, une
  // lettre et ses points de vie — « D3A1S1 ».
  function planEnTexte(plan) {
    return (plan || []).map(function (p) { return p.bas ? p.t.toLowerCase() : p.t; }).join("");
  }
  function planDepuisTexte(texte) {
    var out = [];
    String(texte || "").split("").forEach(function (c) {
      var t = c.toUpperCase();
      if (BLOCS[t]) out.push({ t: t, bas: c !== t });
    });
    return out;
  }
  function tourEnTexte(tour) {
    return tour.map(function (b) { return b.t + b.pv; }).join("");
  }
  function tourDepuisTexte(texte) {
    var out = [], m, re = /([ADSB])(\d)/g;
    while ((m = re.exec(String(texte || ""))) !== null) out.push({ t: m[1], pv: Number(m[2]) });
    return out;
  }
  function etatEnTexte(etat) {
    return [etat.manche, tourEnTexte(etat.tours[0]), tourEnTexte(etat.tours[1]), etat.jetons[0], etat.jetons[1],
      etat.finie ? (etat.gagnant === null ? "x" : etat.gagnant) : ""].join("|");
  }
  function etatDepuisTexte(texte) {
    var p = String(texte || "").split("|");
    var fin = p[5] !== undefined && p[5] !== "";
    return { manche: Number(p[0]) || 1, tours: [tourDepuisTexte(p[1]), tourDepuisTexte(p[2])],
      jetons: [Number(p[3]) || 0, Number(p[4]) || 0], finie: fin, gagnant: fin ? (p[5] === "x" ? null : Number(p[5])) : null };
  }

  return {
    BLOCS: BLOCS, TYPES: TYPES, REGLES: REGLES,
    nouvellePartie: nouvellePartie, copier: copier, compter: compter,
    actionsDe: actionsDe, revenuDe: revenuDe, pvDe: pvDe,
    validerPlan: validerPlan, resoudre: resoudre, departager: departager, abandonner: abandonner,
    TEMPS: TEMPS, dureeDeResolution: dureeDeResolution,
    planEnTexte: planEnTexte, planDepuisTexte: planDepuisTexte,
    tourEnTexte: tourEnTexte, tourDepuisTexte: tourDepuisTexte,
    etatEnTexte: etatEnTexte, etatDepuisTexte: etatDepuisTexte,
  };
});

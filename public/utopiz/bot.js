//
// UTOPIZ — le robot (pur, isomorphe : il joue dans la page contre un joueur
// seul, et sert aux bancs d'essai des règles).
//
// Les deux joueurs choisissent EN MÊME TEMPS : il n'y a pas de « meilleur
// coup » sans deviner celui d'en face. Le robot fait donc ce que ferait un bon
// joueur — il dresse ses plans possibles, ceux de l'adversaire, résout chaque
// rencontre avec le vrai moteur, et note ce qu'il en sort :
//
//   · LA NOTE D'UN ÉTAT : on laisse les canons tirer jusqu'à la dernière
//     manche sans plus rien bâtir (ce qui est debout aujourd'hui sera-t-il
//     encore là ?), et l'on ajoute ce que chacun pourra encore poser avec ses
//     jetons et ses actions à venir. C'est un écart de hauteurs espéré.
//   · LE CHOIX : il prête à l'adversaire les plans qui l'arrangent le plus
//     (sans le croire infaillible), et prend le plan qui s'en sort le mieux
//     contre ce mélange — avec un grain de hasard pour ne pas être lisible.
//
// `niveau` (0 à 1) règle la finesse : au plus bas, il regarde peu de plans et
// se trompe souvent ; au plus haut, il les regarde tous et joue serré.
//
(function (root, factory) {
  var E = (typeof require !== "undefined") ? require("./engine.js") : (root.Utopiz && root.Utopiz.engine);
  var api = factory(E);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.Utopiz = root.Utopiz || {}).bot = api;
})(typeof self !== "undefined" ? self : this, function (E) {
  "use strict";

  var COUT_MOYEN = 1.4;       // ce qu'un bloc coûte « en moyenne » quand on bâtit pour la hauteur
  var POIDS_A_VENIR = 0.75;   // un bloc pas encore posé vaut moins qu'un bloc debout (il peut tomber)

  /**
   * Tous les plans que le joueur `j` peut jouer cette manche, sans doublon :
   * l'ordre entre une pose à la base et une pose au sommet ne change pas la
   * tour, on ne garde donc que « les poses à la base, puis celles au sommet ».
   */
  function plansPossibles(etat, j) {
    var actions = E.actionsDe(etat, j), jetons = etat.jetons[j];
    var place = E.REGLES.hauteurMax - etat.tours[j].length;
    var max = Math.min(actions, place);
    var out = [[]];
    // Les suites de blocs de longueur n, dans la limite des jetons…
    function suites(n, budget, prefixe, rendre) {
      if (!n) { rendre(prefixe); return; }
      for (var k = 0; k < E.TYPES.length; k++) {
        var t = E.TYPES[k], c = E.BLOCS[t].cout;
        if (c <= budget) suites(n - 1, budget - c, prefixe.concat(t), rendre);
      }
    }
    for (var n = 1; n <= max; n++) {
      suites(n, jetons, [], function (s) {
        // … et, pour chacune, combien des premiers vont à la base (0 à n).
        for (var b = 0; b <= n; b++) {
          out.push(s.map(function (t, i) { return { t: t, bas: i < b }; }));
        }
      });
    }
    return out;
  }

  /** La note d'un état pour le joueur `j` : l'écart de hauteurs qu'il peut en espérer. */
  function noter(etat, j) {
    if (etat.finie) {
      if (etat.gagnant === j) return 50;
      if (etat.gagnant === 1 - j) return -50;
      return 0;
    }
    // Les canons tirent jusqu'au bout ; on compte au passage les jetons et les actions à venir.
    var s = etat, jetons = [s.jetons[0], s.jetons[1]], actions = [0, 0], k;
    for (var garde = 0; garde < 10 && !s.finie; garde++) {
      for (k = 0; k < 2; k++) actions[k] += E.actionsDe(s, k);
      var avant = s.jetons.slice();
      s = E.resoudre(s, [[], []]).etat;
      if (!s.finie) for (k = 0; k < 2; k++) jetons[k] += s.jetons[k] - avant[k];
    }
    var valeur = [0, 0];
    for (k = 0; k < 2; k++) {
      var h = s.tours[k].length;
      var aVenir = Math.min(actions[k], Math.floor(jetons[k] / COUT_MOYEN), E.REGLES.hauteurMax - h);
      valeur[k] = h + POIDS_A_VENIR * Math.max(0, aVenir) + 0.02 * E.pvDe(s, k);
    }
    return valeur[j] - valeur[1 - j];
  }

  // Un échantillon d'au plus `n` plans (le plan vide y reste toujours).
  function echantillon(plans, n, rng) {
    if (plans.length <= n) return plans;
    var reste = plans.slice(1), out = [plans[0]];
    while (out.length < n && reste.length) out.push(reste.splice(Math.floor(rng() * reste.length), 1)[0]);
    return out;
  }

  /**
   * LE PLAN DU ROBOT pour le joueur `j`. `niveau` de 0 (débutant) à 1 (serré) ;
   * `rng` : un tirage dans [0,1[ (Math.random par défaut).
   */
  function choisir(etat, j, niveau, rng) {
    rng = rng || Math.random;
    niveau = Math.max(0, Math.min(1, niveau === undefined ? 0.7 : niveau));
    var miens = echantillon(plansPossibles(etat, j), Math.round(12 + niveau * 388), rng);
    var siens = echantillon(plansPossibles(etat, 1 - j), Math.round(6 + niveau * 114), rng);
    if (miens.length <= 1) return miens[0] || [];
    // Le tableau des rencontres.
    var v = miens.map(function (m) {
      return siens.map(function (o) {
        var plans = j === 0 ? [m, o] : [o, m];
        return noter(E.resoudre(etat, plans).etat, j);
      });
    });
    // Ce que l'adversaire jouera, à peu près : plus un plan l'arrange (en moyenne
    // sur mes réponses), plus il pèse.
    var finesse = 0.4 + 2.6 * niveau;
    var poids = siens.map(function (o, c) {
      var somme = 0;
      for (var l = 0; l < miens.length; l++) somme += v[l][c];
      return Math.exp(-finesse * (somme / miens.length));
    });
    var total = poids.reduce(function (a, b) { return a + b; }, 0) || 1;
    var notes = miens.map(function (m, l) {
      var esperance = 0, pire = Infinity;
      for (var c = 0; c < siens.length; c++) { esperance += poids[c] * v[l][c]; if (v[l][c] < pire) pire = v[l][c]; }
      // Un peu de prudence (le pire cas), et le bruit d'un joueur qui hésite.
      return esperance / total + 0.15 * pire + (rng() - 0.5) * (1 - niveau) * 3;
    });
    // Parmi les meilleurs (à un cheveu près), au hasard : un robot qu'on ne lit pas.
    var meilleur = -Infinity;
    notes.forEach(function (n) { if (n > meilleur) meilleur = n; });
    var marge = 0.12 + (1 - niveau) * 0.5;
    var bons = [];
    notes.forEach(function (n, l) { if (n >= meilleur - marge) bons.push(l); });
    return miens[bons[Math.floor(rng() * bons.length)]];
  }

  return { plansPossibles: plansPossibles, noter: noter, choisir: choisir };
});

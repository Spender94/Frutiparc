// Mini Corridor — contrôle d'une partie côté serveur (Node.js, sans dépendance)
//
// Principe : le score est TOUJOURS enregistré et la réponse au joueur est TOUJOURS la même.
// Ce contrôle tourne ensuite en arrière-plan ; s'il trouve quelque chose, la partie est
// signalée dans le panel admin. Le joueur n'en sait rien.
//
//   const { verify } = require('./tools/verify.js');
//   const v = verify({
//     score,            // score reçu du jeu
//     stats,            // objet stats reçu du jeu (submitScore(score, stats))
//     serverElapsed,    // secondes mesurées PAR LE SERVEUR entre onGameStart et la réception du score
//     expectedSeed,     // graine fournie par le serveur pour cette partie (facultatif mais recommandé)
//   });
//   // v = { suspect: true|false, level: 'ok'|'a_verifier'|'triche_probable', reasons: [...], details: {...} }
//
// Ligne de commande (test manuel) : node verify.js partie.json
//   partie.json = { "score": 5511, "stats": {...}, "serverElapsed": 130.4, "expectedSeed": "..." }
'use strict';
const { replay } = require('./replay.js');

// Seuils, à ajuster après quelques semaines de données réelles
const T = {
  maxPointsPerSec: 45.6,     // plafond théorique : 1,9 point par image Flash × 24
  networkMarginSec: 5,       // marge fixe pour le réseau (départ + envoi du score)
  clockMarginRatio: 0.05,    // marge proportionnelle sur le chronomètre
  exitAnimSec: 8,            // durée max de l'animation de sortie du vaisseau après validation
  manyPauses: 10,            // au-delà, on regarde la partie
  shortPauseMs: 1500,        // une pause plus courte que ça est « très courte »
  manyShortPauses: 5,
};

function verify({ score, stats, serverElapsed, expectedSeed }) {
  const reasons = [], details = {};
  let level = 0; // 0 ok, 1 à vérifier, 2 triche probable
  const flag = (lv, msg) => { reasons.push(msg); level = Math.max(level, lv); };

  if (!stats || !stats.replay || !Array.isArray(stats.replay.tm)) {
    flag(2, 'statistiques absentes ou illisibles');
    return out();
  }

  // 1. Graine : doit être celle que le serveur a fournie
  if (expectedSeed != null && String(stats.seed) !== String(expectedSeed))
    flag(2, `graine différente de celle fournie par le serveur (${stats.seed})`);

  // 2. Replay : le score doit être reproductible
  let r;
  try { r = replay(stats); } catch (e) { flag(2, 'replay impossible : ' + e.message); return out(); }
  details.replay = r;
  if (r.result !== 'valide') flag(2, `la partie rejouée ne se termine pas par une validation (${r.result})`);
  if (r.score !== score) flag(2, `score annoncé ${score}, score rejoué ${r.score}`);

  // 3. Vraisemblance du score
  const sim = r.simTime;
  details.simTime = sim;
  if (score > T.maxPointsPerSec * sim + 1) flag(2, `score trop élevé pour ${sim.toFixed(1)} s de jeu`);

  // 4. Ralentissement : chronomètre serveur vs temps de jeu + pauses
  const pauseSec = (stats.pauses || []).reduce((a, p) => a + p[1], 0) / 1000;
  details.pauseSec = pauseSec;
  if (typeof serverElapsed === 'number') {
    const allowed = (sim + pauseSec) * (1 + T.clockMarginRatio) + T.networkMarginSec + T.exitAnimSec;
    const ratio = serverElapsed / Math.max(sim + pauseSec, 0.001);
    details.serverElapsed = serverElapsed; details.allowedElapsed = +allowed.toFixed(2); details.ratio = +ratio.toFixed(3);
    if (serverElapsed > allowed) flag(ratio > 1.3 ? 2 : 1, `partie plus lente que le temps réel (×${ratio.toFixed(2)})`);
    // Horloge du navigateur incohérente avec celle du serveur (trucage d'horloge)
    if (typeof stats.clientTime === 'number' && serverElapsed > (stats.clientTime + pauseSec) * (1 + T.clockMarginRatio) + T.networkMarginSec)
      flag(1, 'horloge du navigateur plus lente que celle du serveur');
    // Temps de jeu supérieur au temps réel : statistiques forgées
    if (sim > serverElapsed + T.networkMarginSec) flag(2, 'temps de jeu supérieur au temps réel');
  } else flag(1, 'chronomètre serveur absent : contrôle de vitesse impossible');

  // 5. Pauses
  const pauses = stats.pauses || [];
  const short = pauses.filter(p => p[1] < T.shortPauseMs).length;
  details.pauses = pauses.length; details.shortPauses = short;
  if (pauses.length > T.manyPauses) flag(1, `${pauses.length} pauses`);
  if (short >= T.manyShortPauses) flag(1, `${short} pauses très courtes (possible jeu image par image)`);

  return out();

  function out() {
    const lv = ['ok', 'a_verifier', 'triche_probable'][level];
    return { suspect: level > 0, level: lv, reasons, details };
  }
}

module.exports = { verify, thresholds: T };

if (require.main === module) {
  const input = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(verify(input), null, 2));
}

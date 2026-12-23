// Poulpi — contrôle d'une partie côté serveur (Node.js, sans dépendance)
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
//   partie.json = { "score": 399, "stats": {...}, "serverElapsed": 101.2, "expectedSeed": "..." }
'use strict';
const { replay, R: rules } = require('../src/core.js');

// Seuils, à ajuster après quelques semaines de données réelles
const T = {
  networkMarginSec: 5,       // marge fixe pour le réseau (départ + envoi du score)
  clockMarginRatio: 0.05,    // marge proportionnelle sur le chronomètre
  slowReviewRatio: 3,        // partie 3 fois plus longue en temps réel qu'en temps de jeu : « à vérifier » (jeu ralenti ?)
  maxFrames: 40 * 3600 * 3,  // 3 heures de jeu : au-delà, on ne rejoue pas
};

function verify({ score, stats, serverElapsed, expectedSeed }) {
  const reasons = [], details = {};
  let level = 0; // 0 ok, 1 à vérifier, 2 triche probable
  const flag = (lv, msg) => { reasons.push(msg); level = Math.max(level, lv); };
  const out = () => ({ suspect: level > 0, level: ['ok', 'a_verifier', 'triche_probable'][level], reasons, details });

  if (!stats || typeof stats.inp !== 'string') { flag(2, 'statistiques absentes ou illisibles'); return out(); }
  if (stats.inp.length > T.maxFrames) { flag(1, 'partie trop longue pour être rejouée (' + stats.inp.length + ' images)'); return out(); }

  // 1. Graine : doit être celle que le serveur a fournie
  if (expectedSeed != null && String(stats.seed) !== String(expectedSeed))
    flag(2, `graine différente de celle fournie par le serveur (${stats.seed})`);

  // 2. Replay : le score doit être reproductible
  let r;
  try { r = replay(stats); } catch (e) { flag(2, 'replay impossible : ' + e.message); return out(); }
  details.replay = r;
  if (r.result !== 'fin') flag(2, 'le replay ne va pas jusqu\'à la fin de la partie');
  else if (r.score !== score) flag(2, `score annoncé ${score}, score rejoué ${r.score}`);
  if (r.frames !== stats.inp.length) flag(1, `${stats.inp.length - r.frames} image(s) en trop après la fin de la partie`);

  // 3. Chronomètre : une partie ne peut pas durer moins longtemps, en vrai, que son temps de jeu
  if (serverElapsed != null) {
    details.serverElapsed = serverElapsed; details.simTime = r.simTime;
    const mini = r.simTime * (1 - T.clockMarginRatio) - T.networkMarginSec;
    if (serverElapsed < mini) flag(2, `partie de ${r.simTime.toFixed(1)} s jouée en ${serverElapsed.toFixed(1)} s (jeu accéléré)`);
    else if (serverElapsed > r.simTime * T.slowReviewRatio + 60) flag(1, `partie de ${r.simTime.toFixed(1)} s jouée en ${serverElapsed.toFixed(1)} s (jeu ralenti ?)`);
  }
  return out();
}

module.exports = { verify, thresholds: T, rules };

if (require.main === module) {
  const p = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(verify(p), null, 2));
}

// Mini Corridor 2 — contrôle d'une partie côté serveur (Node.js, sans dépendance)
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
const { replay, R: rules } = require('../src/core.js');

// Seuils, à ajuster après quelques semaines de données réelles
const T = {
  maxPointsPerSec: 45.6,     // plafond théorique hors multiplicateur : 1,9 point par image Flash × 24
  networkMarginSec: 5,       // marge fixe pour le réseau (départ + envoi du score)
  clockMarginRatio: 0.05,    // marge proportionnelle sur le chronomètre
  pauseReviewSec: 120,       // au-delà de 2 min de pause déclarée, une partie qui en dépend est signalée « à vérifier »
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
  { const want = stats.mode === 'classique' ? 'valide' : 'fin'; // Challenge : destruction du vaisseau ; Classique : validation par le joueur
    if (r.result !== want) flag(2, `la partie rejouée ne se termine pas comme déclaré (${r.result}, attendu ${want})`); }
  if (stats.replay.tm.length !== r.frames) flag(2, `replay plus long que la partie (${stats.replay.tm.length} images pour ${r.frames} jouées)`);
  if (typeof stats.hits === 'number' && stats.hits !== r.hits) flag(2, `contacts déclarés ${stats.hits}, contacts rejoués ${r.hits}`);
  if (r.score !== score) flag(2, `score annoncé ${score}, score rejoué ${r.score}`);

  // 3. Vraisemblance du score
  const sim = r.simTime;
  details.simTime = sim;
  // plafond : vitesse de gain maximale × multiplicateur atteint en fin de partie
  if (score > T.maxPointsPerSec * (r.lineMult || rules.LINE_MULT0) * sim + 1) flag(2, `score trop élevé pour ${sim.toFixed(1)} s de jeu`);

  // 4. Ralentissement : chronomètre serveur vs temps de jeu simulé
  if (typeof serverElapsed === 'number') {
    // Pauses : le temps déclaré par le jeu (stats.pauseTime) s'ajoute au temps permis. C'est une déclaration du navigateur :
    // elle ne peut pas être vérifiée, donc une partie qui n'entre dans les temps que grâce à elle est signalée « à vérifier »
    // dès que la pause dépasse T.pauseReviewSec ou la durée de jeu elle-même.
    const pauseTime = typeof stats.pauseTime === 'number' && stats.pauseTime > 0 ? stats.pauseTime : 0;
    const noPause = sim * (1 + T.clockMarginRatio) + T.networkMarginSec, allowed = noPause + pauseTime;
    if (pauseTime > 0) { Object.assign(details, { pauses: stats.pauses, pauseTime });
      if (serverElapsed > noPause && serverElapsed <= allowed && (pauseTime > T.pauseReviewSec || pauseTime > sim))
        flag(1, `durée expliquée seulement par ${stats.pauses} pause(s) déclarée(s), ${pauseTime.toFixed(0)} s au total`); }
    const ratio = serverElapsed / Math.max(sim, 0.001);
    Object.assign(details, { serverElapsed, allowedElapsed: +allowed.toFixed(2), ratio: +ratio.toFixed(3) });
    if (serverElapsed > allowed) flag(ratio > 1.3 ? 2 : 1, `partie plus lente que le temps réel (×${ratio.toFixed(2)})`);
    // horloge du navigateur plus lente que celle du serveur (trucage d'horloge)
    if (typeof stats.clientTime === 'number' && serverElapsed > stats.clientTime * (1 + T.clockMarginRatio) + T.networkMarginSec + pauseTime)
      flag(1, 'horloge du navigateur plus lente que celle du serveur');
    // temps de jeu supérieur au temps réel : statistiques forgées
    if (sim > serverElapsed + T.networkMarginSec) flag(2, 'temps de jeu supérieur au temps réel');
  } else flag(1, 'chronomètre serveur absent : contrôle de vitesse impossible');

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

// Mini Corridor 2 — rejoue une partie côté serveur (Node.js, sans dépendance)
//
// Les règles viennent de ../src/core.js, le même fichier que celui chargé par le navigateur :
// il n'y a aucune copie des règles à maintenir ici.
//
//   const { replay } = require('./tools/replay.js');
//   const r = replay(stats);   // { result: 'fin' | 'incomplet', score, simTime, frames, hits, squeezes, lineMult, shield }
//
// Ligne de commande : node tools/replay.js partie.json   (fichier JSON = l'objet stats reçu du jeu)
'use strict';
const { replay, R } = require('../src/core.js');
module.exports = { replay, rules: R };

if (require.main === module) {
  const stats = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(replay(stats), null, 2));
}

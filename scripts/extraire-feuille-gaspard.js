'use strict';
/*
 * LES DESSINS DE « LA FEUILLE DE GASPARD » — sortis des SWF d'origine.
 *
 *   node scripts/extraire-feuille-gaspard.js
 *
 * L'accessoire des 200 jours (feuilleGaspard.js) n'invente pas son dessin : il
 * reprend celui des années 2000, au tracé près.
 *   · le chapeau-feuille est celui que porte Gaspard, l'hôte du Parc : la forme
 *     73 de public/fbouille/famille23.swf, sans ses mèches rousses, et l'envers
 *     de la feuille, derrière la tête (forme 2) ;
 *   · les papillons sont ceux de Kaluga : le corps (forme 534) et les ailes
 *     (formes 523 et 526, une par espèce) de Games/kaluga/full.swf.
 *
 * Ce script les relit avec notre lecteur de SWF et les range dans
 * feuilleGaspard.dessins.json, que le serveur charge sans avoir à rouvrir un
 * SWF. À ne relancer que pour changer de papillon ou de morceau.
 */
const fs = require('node:fs');
const path = require('node:path');
const Swf = require('../public/js/bouille-swf.js');

const RACINE = path.join(__dirname, '..');
const SORTIE = path.join(RACINE, 'feuilleGaspard.dessins.json');

async function lire(fichier) {
  const b = fs.readFileSync(path.join(RACINE, fichier));
  return Swf.lire(await Swf.decompresser(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
}
/** Les aplats d'une forme, dans l'ordre où elle les peint. */
const aplats = (defs, id, garder) => defs.formes.get(id).couches
  .filter((c, i) => !garder || garder.includes(i))
  .map((c) => ({ rgb: c.rgb, d: c.d }));

async function extraire() {
  const gaspard = await lire('public/fbouille/famille23.swf');
  const kaluga = await lire('Games/kaluga/full.swf');
  return {
    // 0-2 et 9-12 sont les cheveux de Gaspard : chacun garde les siens.
    feuille: aplats(gaspard, 73, [3, 4, 5, 6, 7, 8]),
    envers: aplats(gaspard, 2, [0, 1]),
    papillon: {
      corps: aplats(kaluga, 534),
      orange: aplats(kaluga, 523),
      rose: aplats(kaluga, 526),
    },
  };
}

module.exports = { extraire, SORTIE };
if (require.main === module) {
  extraire().then((d) => {
    fs.writeFileSync(SORTIE, JSON.stringify(d, null, 1) + '\n');
    console.log(path.relative(RACINE, SORTIE), fs.statSync(SORTIE).size, 'octets');
  }).catch((e) => { console.error(e); process.exit(1); });
}

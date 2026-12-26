/*
 * Un fond d'écran n'est pas un accessoire de vitrine.
 *
 * « Garnir le rayon » reconnaissait ses articles à leur seul numéro (900000 et
 * plus). Un fond ajouté depuis l'admin prenait le plus grand numéro de la
 * boutique, plus un : après une première vitrine il tombait dans cette plage,
 * et la suivante le retirait de la vente. Un fond ne quitte le rayon que si
 * l'admin le désactive.
 *
 * L'ajout d'un fond demande une base : on fait donc tourner ici le vrai code
 * de la vitrine, extrait de server.js, sur un petit catalogue.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const FPBouille = require('../public/js/bouille-palette.js');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const debut = SRC.indexOf('const VITRINE_TAILLE = ');
const fin = SRC.indexOf("// ── Admin : la vitrine de secours ──", debut);
const B62 = '0123456789abcdefghijklmnopqrstuvwxyz';
const ANNUAIRE = Array.from({ length: 30 }, (_, i) => ({
  pseudo: 'f' + i, bouille: '0004060h0407000' + B62[1 + (i % 16)] + '00' + '0' + B62[i] + '0' + B62[(i * 7) % 36] + '00',
}));

function boutique(packs) {
  assert.ok(debut > 0 && fin > debut, 'le code de la vitrine se retrouve dans server.js');
  return new Function('FPBouille', 'SHOP_PACKS', 'TROMBINOSCOPE', `
    const process = { env: {} }, console = { log() {} };
    const MOD_ACCESSORY_SUFFIX9 = '30i0e0j03', ANIM_ACCESSORY_SUFFIX9 = '30y0t0j00';
    const ARTICLE_MAISON_ID_BASE = 700000;
    const normalizeBouilleState = (b) => b;
    ${SRC.slice(debut, fin)}
    return { tournerLaVitrine, vitrineEtat, prochainIdFond };`)(FPBouille, packs, ANNUAIRE);
}

test('la vitrine ne retire jamais un fond, même numéroté dans sa plage', () => {
  const packs = [{ id: 208, name: 'Utopiz', wallpaperId: 'utopiz' }];
  const b = boutique(packs);
  assert.ok(b.tournerLaVitrine().ok);
  const ancien = { id: 900010, name: 'Fond ajouté avant le correctif', suffix9: '000000000', wallpaperId: 'ancien' };
  const coupe = { id: 900011, name: 'Fond désactivé', suffix9: '000000000', wallpaperId: 'coupe', disabled: true };
  packs.push(ancien, coupe);

  const r = b.tournerLaVitrine();
  assert.ok(r.ok);
  assert.ok(!ancien.disabled, 'le fond reste en vente');
  assert.equal(coupe.disabled, true, 'celui que l’admin a désactivé le reste');
  assert.equal(r.retires.length, 10, 'les dix accessoires d’avant, eux, sortent');
  assert.equal(b.vitrineEtat().enRayon.length, 10, 'le fond ne compte pas parmi les accessoires');
  assert.equal(new Set(packs.map((p) => p.id)).size, packs.length, 'aucun numéro en double');
});

test('un nouveau fond prend un numéro hors des plages réservées', () => {
  const packs = [{ id: 208 }];
  const b = boutique(packs);
  assert.equal(b.prochainIdFond(), 300);
  packs.push({ id: 312 }, { id: 700004 }, { id: 900025 });
  assert.equal(b.prochainIdFond(), 313);
  // … ni dans la plage du CODE (600000 – 700000) : la console (640001) et ses cartouches y sont.
  // Un fond y prenait 640003, et la cartouche Zibal, arrivée ensuite au même numéro, disparaissait.
  packs.push({ id: 640001 }, { id: 640002 });
  assert.equal(b.prochainIdFond(), 313);
  assert.match(SRC, /function nouvelArticleFond\(id, name, price\) \{\s*const newId = prochainIdFond\(\);/,
    'l’ajout d’un fond s’en sert');
});

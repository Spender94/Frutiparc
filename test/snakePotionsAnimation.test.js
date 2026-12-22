// Le liquide des potions de Frutisnake : deux couches (clair et foncé) qui
// ondulent. La couche foncée manquait sur le premier tiers de la boucle, et la
// potion clignotait.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { lireMorphs, versSvg } = require(path.join(ROOT, 'scripts/lib/swf-morph.js'));
const SPRITES = path.join(ROOT, 'public/snake3/sprites');

test('les six morphs du liquide se lisent, aucun n\'est vide', () => {
  const m = lireMorphs(path.join(ROOT, 'Games/snake3/snake3.swf'));
  for (const id of [403, 404, 405, 406, 407, 408]) {
    for (const t of [0, 0.5, 1]) assert.match(versSvg(m.get(id), t), /<path d="M/, `morph ${id} à ${t}`);
  }
});

test('chaque image de chaque potion porte ses deux couches de liquide', () => {
  const { clips } = JSON.parse(fs.readFileSync(path.join(SPRITES, 'sprites.json'), 'utf8'));
  const potions = [['options', [6, 9, 10, 11, 15, 20, 25, 26, 37]], ['slot', [3, 5, 6, 7, 9, 10, 11, 12, 14]]];
  for (const [cle, ids] of potions) {
    for (const id of ids) {
      const { anim } = clips[cle].frames[id];
      assert.strictEqual(anim.length, 15);
      for (const { fichier } of anim) {
        const svg = fs.readFileSync(path.join(SPRITES, fichier), 'utf8');
        assert.match(svg, /fill="#ffffff"/, fichier + ' : liquide clair');
        assert.match(svg, /fill="#666666"/, fichier + ' : liquide foncé');
      }
    }
  }
});

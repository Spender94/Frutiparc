'use strict';
/*
 * FRUTISNAKE — LES POTIONS POUR DALTONIENS (rendu.js, option du menu).
 *
 * Neuf potions, une seule fiole : l'option écrit la couleur sous chacune. Éteinte, rien ne se dessine en plus ; allumée, les neuf
 * y passent, au sol et dans leur case, et les autres options restent nues.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const S = path.join(__dirname, '..', 'public/snake3');
const R = require(path.join(S, 'rendu.js'));
const bonus = fs.readFileSync(path.join(S, 'bonus.js'), 'utf8');
const partie = fs.readFileSync(path.join(S, 'partie.js'), 'utf8');

// Un contexte qui note ce qu'on y écrit.
function espion() {
  const dit = { textes: [], traits: 0 };
  const ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : (...a) => {
      if (k === 'fillText') dit.textes.push(a[0]);
      if (k === 'stroke' || k === 'strokeText') dit.traits++;
    }),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { ctx, dit };
}

test('chaque potion du jeu a son nom, et la bonne case', () => {
  // Les numéros se lisent dans le moteur : case N → new B.PotionX → super(game, slot).
  const vues = {};
  for (const m of partie.matchAll(/case (\d+):(?:(?!case \d)[\s\S])*?new B\.(Potion\w+)\(/g)) vues[m[1]] = m[2];
  assert.equal(Object.keys(vues).length, 9);
  assert.deepEqual(Object.keys(R.POTIONS), Object.keys(vues));
  for (const [id, classe] of Object.entries(vues)) {
    const slot = Number(new RegExp('class ' + classe + ' [\\s\\S]*?super\\(game, (\\d+)').exec(bonus)[1]);
    assert.equal(R.POTIONS[id].slot, slot, classe);
    assert.equal(classe.toLowerCase(), 'potion' + R.POTIONS[id].nom.replace('marron', 'fuca'));
  }
});

test('éteinte au départ ; allumée, le nom paraît dans la case', () => {
  assert.equal(R.potionsLisibles, false);
  const a = espion();
  R.dessinerCasePotion(a.ctx, 9, 30, 30);
  assert.deepEqual(a.dit, { textes: [], traits: 0 }, 'éteinte : rien de plus');
  R.reglerPotions(true);
  assert.equal(R.potionsLisibles, true);
  for (const p of Object.values(R.POTIONS)) {
    const e = espion();
    R.dessinerCasePotion(e.ctx, p.slot, 30, 30);
    assert.deepEqual(e.dit, { textes: [p.nom], traits: 1 }, 'le nom, et rien d’autre');
  }
  const autre = espion();
  R.dessinerCasePotion(autre.ctx, 1, 30, 30);         // les ciseaux
  assert.equal(autre.dit.traits, 0, 'les autres cases restent nues');
  R.reglerPotions(false);
});

test('les textes ont leur anglais', () => {
  const en = fs.readFileSync(path.join(S, 'lang/en.js'), 'utf8');
  for (const p of Object.values(R.POTIONS)) assert.ok(en.includes("'snake3.potion." + p.nom + "'"), p.nom);
  assert.ok(en.includes("'snake3.options.potions'"));
});

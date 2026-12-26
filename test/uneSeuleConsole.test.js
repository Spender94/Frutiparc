'use strict';
/*
 * UNE SEULE CONSOLE À LA FOIS (public/bureau-frutiz.js). Tant qu'un jeu occupe
 * la Frusion ou la Mini-Frusion, l'autre ne se montre pas et ne prend rien ; un
 * dépôt qui passerait outre est refusé, sans rien dire.
 *
 * Les deux consoles vivent dans la fermeture du bureau : on lit leur code.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'bureau-frutiz.js'), 'utf8');
const corps = (nom) => {
  const i = SRC.indexOf(nom + ' = function');
  assert.ok(i > 0, nom);
  return SRC.slice(i, SRC.indexOf('\n  };', i));
};

test('ce qui occupe une console : un disque dedans, une cartouche engagée', () => {
  assert.match(SRC, /function frusionOccupee\(\) \{ return !!frusion\.disque; \}/);
  assert.match(SRC, /function miniOccupee\(\) \{ return !!mini\.cartouche && !mini\.ejectee; \}/);
});

test('un disque tourne : la Mini-Frusion reste cachée et ne prend pas de cartouche', () => {
  assert.match(corps('mini.suivre'), /var montree = frusionOccupee\(\) \? false/);
  assert.match(corps('mini.vise'), /frusionOccupee\(\)\) return false/);
  assert.match(corps('mini.deposer'), /info\.type !== 'cartouche' \|\| frusionOccupee\(\)\) return false/);
  assert.match(corps('mini.lancer'), /frusionOccupee\(\)\) return;/);
});

test('une cartouche joue : la Mini-Frusion reste devant, la Frusion ne s’ouvre ni ne prend de disque', () => {
  assert.match(corps('mini.suivre'), /: miniOccupee\(\) \? true/);
  assert.match(SRC, /frusion\.onStartDragDisc = function \(\) \{ if \(!this\.disque && !this\.ouvert && !miniOccupee\(\)\) this\.openSlot\(\); \};/);
  assert.match(corps('frusion.vise'), /miniOccupee\(\)\) return false/);
  assert.match(corps('frusion.deposer'), /!this\.ouvert \|\| miniOccupee\(\)\) return false/);
  assert.match(corps('frusion.lancer'), /if \(miniOccupee\(\)\) return;/);
});

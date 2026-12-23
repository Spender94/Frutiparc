'use strict';
// Statistiques de l'admin : « Ce que font les connectés » dit aussi QUI, dans
// une bulle au survol.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const lire = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const page = lire('public/admin.html');
const source = page.slice(page.indexOf('function statsBarres('), page.indexOf('// Des barres DANS L\'ORDRE'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const statsBarres = new Function('esc', source + '; return statsBarres;')(esc);

test('chaque activité porte la liste de ses joueurs', () => {
  const h = statsBarres({ swapou: 2, ailleurs: 1 }, (k) => k.toUpperCase(), { swapou: ['Anaïs', '<b>x'], ailleurs: ['Bob'] });
  assert.match(h, /SWAPOU \(2\)<\/b><span>Anaïs<\/span><span>&lt;b>x<\/span>/);
  assert.equal((h.match(/class="st-barre avec-qui" tabindex="0"/g) || []).length, 2);
});
test('sans liste (les salons), la barre reste comme avant', () => {
  assert.doesNotMatch(statsBarres({ pomme: 3 }, (k) => k), /st-qui|avec-qui|tabindex/);
});
test('le serveur donne les pseudos, dans la route réservée aux statistiques', () => {
  const s = lire('server.js');
  const route = s.slice(s.indexOf("app.get('/api/admin/stats', adminScope('stats')"));
  assert.match(route.slice(0, 1800), /joueurs\[jeu\][\s\S]*getDisplayName\(nom\)[\s\S]*activites, joueurs, salons/);
});

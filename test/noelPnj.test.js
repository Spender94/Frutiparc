'use strict';
/*
 * LES PERSONNAGES EN TENUE DE NOËL (23 décembre 2026) — Gaspard, mdamirma et
 * Gromelin portent un bonnet, dans le light seulement.
 *
 *   mdamirma  bouille ordinaire : le bonnet aux petits pompons (9, variante 1) ;
 *   Gaspard   une bouille ordinaire qui lui ressemble, bonnet vert à bande de
 *             fourrure (variante 3), et ses taches de rousseur par-dessus ;
 *   Gromelin  sa tête redessinée par Sykka, bonnet compris (famille13-noel.swf),
 *             chargée à la place de l'originale, qui reste intacte.
 *
 * Le Flash garde les bouilles de toujours.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SERVEUR = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
const DESSINS = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources/noel/pnj.json'), 'utf8'));

test('les tenues : trois personnages, chacun la sienne', () => {
  assert.match(SERVEUR, /const NOEL_PNJ = true;/);
  assert.match(SERVEUR, /gaspard: \{ etat: '0000080r00000l09030g0Q0Q', acc: 'noelgaspard' \},/);
  assert.match(SERVEUR, /mdamirma: \{ etat: '0004060h04070009010m0Q0Q' \},/);
  assert.match(SERVEUR, /gromelin: \{ etat: '0d00000100000000000m0Q0Q' \},/);
  // Vingt-quatre caractères, famille 0, accessoire 9 (le bonnet) : variante 3 pour Gaspard, 1 pour Irma.
  for (const [etat, variante, couleur] of [['0000080r00000l09030g0Q0Q', '03', '0g'], ['0004060h04070009010m0Q0Q', '01', '0m']]) {
    assert.equal(etat.length, 24);
    assert.equal(etat.slice(0, 2), '00', 'une bouille ordinaire');
    assert.equal(etat.slice(14, 16), '09', 'le bonnet');
    assert.equal(etat.slice(16, 18), variante);
    assert.equal(etat.slice(18, 20), couleur, 'vert pour Gaspard, rouge pour Irma');
    assert.equal(etat.slice(20), '0Q0Q', 'la fourrure blanche');
  }
});

test('le Flash garde leurs bouilles de toujours', () => {
  assert.match(SERVEUR, /Gaspard: \{ x: 9999999, f: '0n0000000000000000000000' \},/);
  for (const b of ['0n0000000000000000000000', '0004060h040700030j070008', '0d0000010000000000000000']) {
    assert.ok(SERVEUR.includes("fbouille: '" + b + "'"), b);
  }
  // hardcodedMeAttrs (le XML du SWF) lit toujours HARDCODED_FRUTIZ, pas la tenue.
  assert.match(SERVEUR, /return `x="\$\{d\.x\}" f="\$\{escapeXml\(d\.f\)\}"`;/);
});

test('les dessins : les taches de rousseur de Gaspard', () => {
  assert.ok(DESSINS.rousseur.length >= 8, 'des taches sur les deux joues');
  for (const p of DESSINS.rousseur) {
    assert.equal(typeof p.d, 'string');
    assert.match(p.fill, /^rgb\(/);
  }
  const xs = DESSINS.rousseur.map((p) => Number(/^M(-?[\d.]+)/.exec(p.d)[1]));
  assert.ok(xs.some((x) => x < 40) && xs.some((x) => x > 44), 'des deux côtés du nez');
});

test('Gromelin : sa tête de fête à la place de l’originale, scripts repris, bonnet teint', async () => {
  const Swf = require('../public/js/bouille-swf.js');
  const lire = async (nom) => Swf.lire(await Swf.decompresser(new Uint8Array(fs.readFileSync(path.join(ROOT, 'public/fbouille', nom))).buffer));
  const origine = await lire('famille13.swf'), neuf = await lire('famille13-noel.swf');
  const scripts = (p) => p.images.reduce((n, im) => n + im.filter((o) => o.t === 'script').length, 0);
  // Le fichier d'origine n'a pas bougé (il a ses scripts) ; le neuf n'en a aucun.
  assert.ok(scripts(origine.racine) >= 1 && scripts(origine.sprites.get(100)) >= 20);
  assert.equal([...neuf.sprites.values()].reduce((n, p) => n + scripts(p), scripts(neuf.racine)), 0);
  // La table de reprise : chaque clip scripté d'origine a son jumeau, image pour image.
  const VIG = fs.readFileSync(path.join(ROOT, 'public/js/bouille-vignette.js'), 'utf8');
  const table = JSON.parse(/13: \{ scripts: (\{[^}]+\}) \}/.exec(VIG)[1].replace(/(\d+):/g, '"$1":'));
  const avecScripts = [...origine.sprites.entries()].filter(([, p]) => scripts(p)).map(([id]) => id);
  assert.deepEqual(avecScripts.sort((a, b) => a - b), Object.keys(table).map(Number).filter(Boolean).sort((a, b) => a - b));
  for (const [de, vers] of Object.entries(table)) {
    const a = Number(de) ? origine.sprites.get(Number(de)) : origine.racine;
    const b = vers ? neuf.sprites.get(vers) : neuf.racine;
    assert.ok(a && b, de + ' → ' + vers);
    assert.equal(a.n, b.n, 'même nombre d’images : ' + de);
    assert.deepEqual(a.labels, b.labels);
  }
  // Le bonnet, à même la tête, sous les noms d'époque.
  const noms = new Set();
  for (const p of neuf.sprites.values()) for (const im of p.images) for (const o of im) if (o.nom) noms.add(o.nom);
  for (const n of ['col', 'col2', 'col3', 'ca']) assert.ok(noms.has(n), n);
  assert.match(SERVEUR, /const NOEL_PNJ_FAMILLES = \{ 13: 'famille13-noel\.swf' \};/);
  assert.match(VIG, /chargements\[n\] = Promise\.all\(\[chargerFamille\(n\), variantes\(\), prunelles\(\), maquillage\(\)\]\)/);
  const MOT = fs.readFileSync(path.join(ROOT, 'public/js/bouille-moteur.js'), 'utf8');
  assert.match(MOT, /if \(!tete \|\| tete\.enfantNomme\('c'\) \|\| !tete\.enfantNomme\('col2'\)\) continue;/);
});

test('le branchement : la bouille, la route des accessoires, l’icône de Gaspard', () => {
  assert.match(SERVEUR, /const tenue = noelPnjTenue\(user, username\);\s+if \(tenue && tenue\.etat\) base = tenue\.etat;/);
  assert.match(SERVEUR, /const acc = \(tenue && tenue\.acc\) \|\| \(\(id && accessoiresMaison\[id\]\) \? id : ''\);/);
  assert.match(SERVEUR, /const a = noelPnjAccessoire\(req\.params\.id\) \|\| accessoiresMaison\[req\.params\.id\];/);
  assert.match(SERVEUR, /app\.get\('\/api\/light\/pnj-bouilles'/);
  assert.match(JS, /fetch\('\/api\/light\/pnj-bouilles'\)/);
  assert.match(JS, /var GS_BOUILLE = '0n0000000000000000000000';/, 'hors saison, la bouille de toujours');
});

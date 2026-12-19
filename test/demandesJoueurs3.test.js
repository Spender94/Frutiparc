/*
 * LES DEMANDES DES JOUEURS, TROISIÈME LOT DE DÉCEMBRE 2026.
 *
 * Des retouches qui tiennent chacune en quelques lignes : le lien des logs
 * qui revient quand on rouvre un salon, les pictos qui portent le numéro que
 * le joueur leur donne (Mini-Wave) et la taille de leur dessin (les aliments
 * de Pixiz), la carte de la forêt qui s'ouvre sur le dernier relais, le
 * créateur d'un niveau de Jama dans la liste, les pictos montrés dans
 * l'inventaire du bureau, le courrier à plusieurs et le nombre de messages
 * sous le pseudo, au forum.
 *
 * Tout se lit dans les sources : aucun serveur n'est lancé ici.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SERVEUR = lire('server.js');
const LIGHT = lire('public/light.html');

test('logs : la fenêtre d\'un salon qu\'on referme rend son lien « messages précédents »', () => {
  const corps = /function fermerCadreSalon\(salon\) \{([\s\S]*?)\n  \}/.exec(LIGHT);
  assert.ok(corps, 'fermerCadreSalon est là');
  for (const memoire of ['histoMontre', 'animsMontre', 'sujetMontre']) {
    assert.match(corps[1], new RegExp('delete ' + memoire + '\\[salon\\]'),
      memoire + ' est oublié avec la fenêtre, comme à chaque entrée');
  }
});

test('Mini-Wave : le premier monstre et la première mission portent le numéro 1', () => {
  assert.match(SERVEUR, /name: `Monstre \$\{i \+ 1\}`/);
  assert.match(SERVEUR, /fr: 'Monstre \{n\}', p: \{ n: i \+ 1 \}/, 'le nom traduit suit le même numéro');
  assert.match(SERVEUR, /name: `Mission \$\{i \+ 1\}`/);
  // Les identifiants et les images, eux, ne bougent pas : rien à migrer.
  assert.match(SERVEUR, /GAME_ITEM_INFO\[`\$bads\$\{i\}`\]/);
  assert.match(SERVEUR, /titem\/gif\/mis\$\{i\}\.gif/);
});

test('Pixiz : un aliment porte la taille de son dessin, et se range du petit au grand', () => {
  // food_{n*3+1} est l'aliment entier, +3 le dernier morceau — celui qu'on
  // gagne au premier repas.
  assert.match(SERVEUR, /const variant = \['grand', 'moyen', 'petit'\]\[i % 3\]/);
  const boucle = /for \(const i of (Array\.from\(\{ length: 57 \}[^\n]*?)\) \{\n  const id = 300 \+ i;/.exec(SERVEUR);
  assert.ok(boucle, 'la boucle des aliments');
  const ordre = Function('return ' + boucle[1])();
  assert.deepStrictEqual(ordre.slice(0, 6), [2, 1, 0, 5, 4, 3], 'petit, moyen, grand — aliment après aliment');
  assert.deepStrictEqual(ordre.slice().sort((a, b) => a - b), Array.from({ length: 57 }, (_, k) => k),
    'les 57 pictos y sont, une fois chacun');
  // Le premier palier donne toujours le même identifiant (cf. minipixizObjets).
  assert.match(SERVEUR, /if \(count >= 1\)\s+addIfNew\(`\$pixiz_food\$\{300 \+ n \* 3 \+ 2\}`\)/);
});

test('Pixiz : la carte de la forêt s\'ouvre sur le dernier relais gagné', () => {
  const JEU = lire('public/minipixiz/game.js');
  assert.match(JEU, /const sMax = Math\.max\(0, \(16 \+ \(o\.relais \|\| \[\]\)\.length \* 108\) - SCENE\);/);
  assert.match(JEU, /defile: -sMax,/, 'le chariot part du bas de la pile');
  assert.doesNotMatch(JEU, /defile: 0,\s*\n\s*sMax/);
});

test('Jama : la liste des niveaux nomme leur créateur', () => {
  const ECRANS = lire('public/jamajama/ecrans.js');
  assert.match(ECRANS, /const AUTEUR_X = \d+;/);
  assert.match(ECRANS, /if \(n\.auteur\) \{[\s\S]*?ctx\.fillText\(nom, AUTEUR_X, [\d.]+\);/);
  // Le titre passe d'abord : le pseudo se raccourcit, puis se tait.
  assert.match(ECRANS, /while \(nom\.length > 3 && ctx\.measureText\(nom\)\.width > place\)/);
  assert.match(ECRANS, /if \(ctx\.measureText\(nom\)\.width <= place\)/);
});

test('inventaire du bureau : un picto se montre lui-même dans sa case', () => {
  const BUREAU = lire('public/bureau-frutiz.js');
  assert.match(BUREAU, /function dessinPicto\(item\) \{/);
  assert.match(BUREAU, /img\.src = '\/api\/picto\/' \+ item;/);
  assert.match(BUREAU, /dessin: picto \? dessinPicto\(picto\[1\]\) : dessinStandard\('ico_pictoForum'\)/,
    'la galerie « Voir tous mes pictos » garde l\'icône d\'origine');
  // L'adresse d'où sort l'identifiant est bien celle que le serveur écrit.
  assert.match(SERVEUR, /\/picto-view\.html\?item=\$\{encodeURIComponent\(itemName\)\}/);
  assert.match(BUREAU, /img\.onerror = function \(\) \{/, 'image introuvable : retour à l\'icône');
});

test('fruti-mails : le gabarit dit qu\'on peut écrire à plusieurs', () => {
  assert.match(LIGHT, /id="mail-a"[^>]*placeholder="Pseudos, séparés par des virgules"[^>]*maxlength="400"/);
  assert.match(LIGHT, /placeholder:light\.mailDestinataires/);
  assert.match(lire('public/i18n/en/light.js'), /'light\.mailDestinataires':/);
  // Le serveur découpait déjà la liste, à la virgule comme au point-virgule.
  assert.match(SERVEUR, /function parseRecipients\(toRaw\) \{\s*\n\s*return String\(toRaw \|\| ''\)\s*\n\s*\.split\(\/\[,;\]\/\)/);
});

test('forum : le nombre de messages s\'écrit sous le pseudo', () => {
  const FORUM = lire('public/fb/index.html');
  assert.match(FORUM, /<div class="nb-messages">' \+ T\.n\('forum\.nbMessages', Number\(p\.postCount\) \|\| 0,/);
  assert.match(FORUM, /\.post \.post-author \.nb-messages \{/);
  assert.match(lire('public/i18n/en/forum.js'), /'forum\.nbMessages': \{ one: '\{n\} post', other: '\{n\} posts' \}/);
  assert.match(SERVEUR, /postCount: postCounts\[p\.author_username\] \|\| 0,/, 'le serveur le compte');
});

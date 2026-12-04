'use strict';
/*
 * CE QUI NE CHANGE PAS NE SE REDEMANDE PAS.
 *
 * « On m'informe que le mode light est plus lent que le mode flash/Ruffle. »
 * Il l'était, et pour une raison qui n'a rien à voir avec le portage lui-même.
 *
 * `express.static` sans options pose `Cache-Control: max-age=0`. Le navigateur
 * garde bien le fichier, mais REDEMANDE au serveur, à chaque chargement, s'il
 * a changé : une requête, une réponse « 304 Non modifié », zéro octet utile —
 * et il faut la faire pour chacun. Le bureau light en faisait deux cent
 * quatre-vingts.
 *
 * Relevé au banc (Chromium, octets réellement passés sur le réseau, second
 * chargement avec le cache déjà chaud) :
 *
 *     avant   303 réponses, 303 vont au serveur, dont 280 revalidations
 *     après   303 réponses, 280 servies par le CACHE, 23 vont au serveur
 *
 * Les 23 qui restent sont la page, ses scripts, sa feuille de style et les
 * appels d'API : eux DOIVENT être frais. Sur la boucle locale l'écart se lit à
 * peine ; chez un joueur, chaque aller-retour vaut sa latence — à 40 ms et six
 * connexions parallèles, 280 revalidations font près de deux secondes avant que
 * le bureau paraisse, à chaque visite. Au téléphone, en 4G, le double.
 *
 * Ruffle, lui, avait déjà `maxAge: '7d', immutable` sur son moteur. On ne fait
 * qu'accorder aux dessins du portage ce qu'on accordait au lecteur Flash.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SERVEUR = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

test('les dossiers d’artefacts se gardent une semaine', () => {
  assert.match(SERVEUR, /const CACHE_ARTEFACTS = \{ maxAge: '7d', immutable: true \};/);
  for (const [route, dossier] of [
    ["'/frutiz/sprites'", "'public', 'frutiz', 'sprites'"],
    ["'/frutiz/fontes'", "'public', 'frutiz', 'fontes'"],
    ["'/snake3/fontes'", "'public', 'snake3', 'fontes'"],
    // Les 1 229 dessins de Frutisnake étaient restés sur le montage général.
    // Mesuré depuis le bureau light, à 40 ms d'aller-retour : 1 214 requêtes
    // et 8,5 s avant l'arène, à froid comme à chaud — puis, une fois gardés
    // sept jours, 1 176 servis du cache et l'arène en 1,8 s.
    ["'/snake3/sprites'", "'public', 'snake3', 'sprites'"],
    // Frutisnake 2 VK : 112 fichiers et 13 Mo redemandés à chaque lancement du
    // disque. Son code porte son empreinte dans son nom, ses ressources un `?v=`
    // (test suivant).
    ["'/snake2vk/assets'", "'public', 'snake2vk', 'assets'"],
  ]) {
    const re = new RegExp('app\\.use\\(' + route.replace(/[/]/g, '\\/')
      + ',\\s*\\n?\\s*express\\.static\\(path\\.join\\(__dirname, ' + dossier
      + '\\), CACHE_ARTEFACTS\\)\\);');
    assert.match(SERVEUR, re, 'montage manquant ou sans cache : ' + route);
  }
  // `/fb` prend le même cache — mais il ne contient pas QUE des artefacts, d'où
  // sa forme à part (le test suivant dit laquelle, et pourquoi).
  assert.match(SERVEUR,
    /app\.use\('\/fb', express\.static\(path\.join\(__dirname, 'public', 'fb'\), \{\s*\n\s*\.\.\.CACHE_ARTEFACTS,/,
    'les dessins du forum gardent leur semaine');
});

test('Frutisnake 2 VK demande ses ressources avec la version du build', () => {
  // Gardées une semaine sans revalidation, elles ne se renouvellent qu'en
  // changeant d'adresse : le jeu y ajoute `?v=` et l'empreinte des ressources
  // du build (sources/snake2vk, src/game/assetUrl.ts). Sans elle, un dessin corrigé
  // n'arriverait pas aux joueurs qui ont déjà l'ancien.
  const dossier = path.join(ROOT, 'public', 'snake2vk', 'assets');
  const code = fs.readdirSync(dossier).filter((f) => /^index-.*\.js$/.test(f));
  assert.strictEqual(code.length, 1, 'un seul point d’entrée du jeu');
  assert.match(fs.readFileSync(path.join(dossier, code[0]), 'utf8'), /v=[0-9a-f]{10}/);
  // La page, elle, désigne le code du build courant : elle reste hors du cache.
  const page = fs.readFileSync(path.join(ROOT, 'public', 'snake2vk', 'index.html'), 'utf8');
  assert.ok(page.includes(`/snake2vk/assets/${code[0]}`), 'la page charge ce code-là');
});

test('… sauf ce que public/fb contient d’ENGENDRÉ : le forum et sa feuille de nuit', () => {
  // Deux fichiers y vivent qui ne sortent d'aucun SWF : `index.html`, le forum
  // lui-même, et `nuit.css`, sa feuille de nuit — engendrée depuis le thème de
  // jour par scripts/generer-nuit.js, donc refaite chaque fois qu'on y touche.
  //
  // Or `immutable` ne dit pas « garde-le une semaine », il dit « NE REDEMANDE
  // PAS, même si on recharge » : trois passes de nuit ont été livrées sans que
  // rien ne change à l'écran du joueur, rechargement compris — les dossiers du
  // forum restaient gris, les pastilles blanches.
  const i = SERVEUR.indexOf("app.use('/fb', express.static(");
  const bloc = SERVEUR.slice(i, SERVEUR.indexOf('}));', i) + 4);
  assert.match(bloc, /setHeaders: \(res, chemin\) => \{/);
  // C'est l'EXTENSION qui décide, pas les deux noms de fichier : le prochain
  // non-artefact déposé là sera couvert sans qu'on y pense.
  assert.match(bloc, /\/\\\.\(css\|html\)\$\/i\.test\(chemin\)/);
  assert.match(bloc, /res\.setHeader\('Cache-Control', 'public, max-age=0'\)/);
});

// Le montage général de public/ — celui qui sert la page, ses scripts et sa
// feuille. Il porte `setHeaders: tailleReelle`, qui n'est PAS un réglage de
// cache : il annonce la taille du fichier sur le disque pour les jauges de
// chargement des portages (cf. test/bkiwiPrechargeur.test.js).
const MONTAGE_GENERAL = /app\.use\(express\.static\(path\.join\(__dirname, 'public'\)(, \{ setHeaders: tailleReelle \})?\)\);/;

test('ils sont montés AVANT le montage général', () => {
  // `express.static(public)` sert les mêmes fichiers sans cache : monté avant,
  // il gagnerait, et les en-têtes ne serviraient à rien.
  const iArtefacts = SERVEUR.indexOf('app.use(\'/frutiz/sprites\'');
  const m = MONTAGE_GENERAL.exec(SERVEUR);
  assert.ok(iArtefacts > 0 && m, 'les deux montages doivent exister');
  assert.ok(iArtefacts < m.index,
    'les dossiers d’artefacts passent avant le montage général');
});

test('la page et ses scripts, eux, restent frais', () => {
  // Ils doivent pouvoir changer à chaque déploiement : aucun cache long ne
  // doit les couvrir. Le montage général ne porte donc AUCUN réglage de
  // cache — tout au plus l'en-tête de taille, qui ne change rien à la
  // fraîcheur.
  const m = MONTAGE_GENERAL.exec(SERVEUR);
  assert.ok(m, 'le montage général de public/ doit exister');
  assert.ok(!/maxAge|immutable|Cache-Control/.test(m[0]), 'et rester sans cache : ' + m[0]);
  // Et rien ne met light.html, les scripts ou la feuille sous CACHE_ARTEFACTS.
  const montages = SERVEUR.match(
    /app\.use\('[^']+',\s*express\.static\(path\.join\(__dirname, [^)]*\)[^;]*?CACHE_ARTEFACTS/g) || [];
  for (const m of montages) {
    assert.ok(!/'public'\)/.test(m), 'le dossier public entier ne doit pas être figé');
    assert.ok(!/light\.html|bureau-frutiz/.test(m), 'ni la page ni ses scripts : ' + m);
  }
  assert.strictEqual(montages.length, 6, 'six dossiers, pas un de plus');
});

test('la compression des textes est toujours là', () => {
  // Les 421 Ko du premier chargement sont déjà du gzip : la page fait 446 Ko
  // en clair et 137 sur le réseau. C'est l'autre moitié du travail, et elle
  // était déjà faite — on vérifie qu'elle le reste.
  assert.match(SERVEUR, /app\.use\(compression\(\{/);
  assert.match(SERVEUR, /threshold: 1024,/);
});

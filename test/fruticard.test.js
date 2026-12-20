'use strict';
/*
 * LES FRUTICARDS — `Standard.getFrutiCardLines` (main.swf 0x5c370), portée.
 *
 * « Il s'agit des informations relatives aux jeux complets. Par exemple sur
 *   snake : combien de fruits ramassés, records... etc sur Burning Kiwi il me
 *   semble que les visuels des coupes apparaissent (à confirmer). »
 *
 * Confirmé : les coupes sont là, quatre, aux images 1 à 4 de `/sd/bkiwi_cup.swf`.
 *
 * Ce fichier ne teste pas « ça marche » mais « c'est bien ÇA » : chaque
 * assertion tient une valeur relevée dans le bytecode — une largeur, un ordre,
 * une faute d'orthographe d'époque —, de sorte qu'une retouche qui s'en écarte
 * se voie. Les offsets cités renvoient à `scratchpad/main-disasm.txt`.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FC = require(path.join(ROOT, 'fruticard.js'));
const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
const SERVEUR = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// Aplatit une carte pour interroger ses textes et ses images.
function textes(lignes) {
  const out = [];
  (function marche(ls) {
    (ls || []).forEach((l) => {
      if (!l || typeof l !== 'object') return;
      if (l.list) marche(l.list);
      else if (l.lineList) marche(l.lineList);
      else if (l.type === 'text') out.push(l.param.text);
    });
  })(lignes);
  return out;
}
function images(lignes) {
  const out = [];
  (function marche(ls) {
    (ls || []).forEach((l) => {
      if (!l || typeof l !== 'object') return;
      if (l.type === 'url') out.push(l);
      if (l.list) marche(l.list);
      if (l.lineList) marche(l.lineList);
    });
  })(lignes);
  return out;
}

/* ── LE DÉCOR COMMUN ──────────────────────────────────────────────────────── */

test('getTitleLine : deux espaces de 14, deux filets de 2, le texte au style 2', () => {
  // 0x5b60d. La largeur par défaut est `titre.length × 10`.
  const t = FC.getTitleLine('voitures');
  assert.deepStrictEqual(t.list.map((x) => x.type),
    ['spacer', 'line', 'text', 'line', 'spacer']);
  assert.strictEqual(t.list[0].width, 14);
  assert.strictEqual(t.list[4].width, 14);
  assert.strictEqual(t.list[1].size, 2);
  assert.strictEqual(t.list[2].width, 80);           // 8 lettres × 10
  assert.strictEqual(t.list[2].param.sid, 2);
  assert.strictEqual(t.list[2].param.textFormat.align, 'center');
  // La marge des filets : `getMargin()` puis y.min = 8, y.ratio = 1.
  assert.deepStrictEqual(t.list[1].param.margin, { y: { min: 8, ratio: 1 } });
  // Une largeur donnée l'emporte.
  assert.strictEqual(FC.getTitleLine('x', 200).list[2].width, 200);
});

test('getRecordLines : un titre, la valeur centrée sur 200, dix pixels d’air', () => {
  // 0x609e9 — TROIS lignes, pas une.
  const r = FC.getRecordLines('meileur score', '4210 points');
  assert.strictEqual(r.length, 3);
  assert.strictEqual(r[1].list[1].width, 200);
  assert.strictEqual(r[1].list[1].param.textFormat.align, 'center');
  assert.deepStrictEqual(r[2], { height: 10 });
});

test('les deux lignes de score : 160+60 large, 58+20 étroite', () => {
  // 0x6043b et 0x60563. La valeur est TOUJOURS à droite.
  const s = FC.getSimpleScoreLine('meilleur score :', 42);
  assert.deepStrictEqual(s.list.map((x) => x.width), [undefined, 160, 60, undefined]);
  assert.strictEqual(s.list[2].param.textFormat.align, 'right');
  const w = FC.getWildScoreLine('force', 7);
  assert.deepStrictEqual(w.list.map((x) => x.width), [58, 20]);
});

test('le chronomètre d’époque : minutes ’ secondes ’’ centièmes', () => {
  // `ext.util.MTNumber.getTimeStr(ms, "'", "''")`.
  assert.strictEqual(FC.tempsStr(0), "0'00''00");
  assert.strictEqual(FC.tempsStr(65432), "1'05''43");
  assert.strictEqual(FC.tempsStr(600000), "10'00''00");
});

test('getKalugaModeLines se TAIT quand elle n’a rien à dire', () => {
  // 0x6064b : un niveau à 0 ou à 600000 ne compte pas, et un tableau réduit à
  // son seul titre est jeté (`length == 1` → `new Array()`).
  assert.deepStrictEqual(FC.getKalugaModeLines('chrono', { $level: [] }, 'time'), []);
  assert.deepStrictEqual(
    FC.getKalugaModeLines('chrono', { $level: [{ $s: 0 }, { $s: 600000 }] }, 'time'), []);
  const l = FC.getKalugaModeLines('olympique',
    { $level: [{ $name: 'plantapomme', $t: 2, $s: 412 }] }, 'cm');
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(textes(l), ['olympique', 'plantapomme', '412 cm']);
  // Le tzongre : image `$t + 1` de `kaluga_tz`.
  assert.strictEqual(images(l)[0].param.param.frame, 3);
  assert.strictEqual(images(l)[0].src, '/fb/sd/kaluga_tz_nalika.png');
});

/* ── LES SEPT CARTES ──────────────────────────────────────────────────────── */

test('Grapiz et Frutibandas n’ont PAS de carte', () => {
  // Leur branche (0x5d4e8) retombe sur le retour commun : rien.
  assert.strictEqual(FC.aUneCarte('grapiz'), false);
  assert.strictEqual(FC.aUneCarte('bandas'), false);
  assert.deepStrictEqual(FC.lignes('grapiz', {}, 'x'), []);
  assert.strictEqual(FC.aUneCarte('bkiwi'), true);
});

test('Burning Kiwi : les quatre coupes, les cinq voitures, les circuits', () => {
  const carte = FC.lignes('bkiwi', {
    $wss: true, $ws: false, $wcs: false, $wc: true,
    $ac: [true, false, false, false, false],
    // `$ts` est indexé par le RANG du circuit, pas par un nom : 0x5caad lit
    // `card.$ts[i]` où `i` est le compteur de la boucle des six circuits.
    $ts: { 0: { $fcLap: 61230, $fcTotal: 187400, $lapCar: 1, $totalCar: 4 } },
  }, 'Zorro');
  const im = images(carte);
  // Les coupes viennent EN PREMIER, images 1 à 4, dans l'ordre des clés
  // ["$wss","$ws","$wcs","$wc"] — celui du bytecode, à l'envers de la poussée.
  assert.deepStrictEqual(im.slice(0, 4).map((x) => x.src), [
    '/fb/sd/bkiwi_cup_1.png', '/fb/sd/bkiwi_cup_2.png',
    '/fb/sd/bkiwi_cup_3.png', '/fb/sd/bkiwi_cup_4.svg',
  ]);
  // `available` suit la clé : gagnée pleine, pas gagnée effacée.
  assert.deepStrictEqual(im.slice(0, 4).map((x) => x.param.param.available),
    [true, false, false, true]);
  // Les voitures : le même 20/100 que le SWF pose sur ses écussons.
  const voitures = im.slice(4, 9);
  assert.deepStrictEqual(voitures.map((x) => x.param.param.data[0]), FC.ECURIES_BKIWI);
  assert.deepStrictEqual(voitures.map((x) => x.param.param._alpha), [100, 20, 20, 20, 20]);
  assert.strictEqual(voitures[0].src, '/fb/sd/bkiwi_car_ultra-orange.png');
  // Le circuit joué donne DEUX lignes — le tour puis la course — chacune avec
  // la voiture qui l'a faite.
  const t = textes(carte);
  assert.ok(t.includes('green hill'), 'le circuit joué est titré');
  assert.ok(t.includes('meilleur tour :') && t.includes('meilleur course :'));
  assert.ok(t.includes(FC.tempsStr(61230)) && t.includes(FC.tempsStr(187400)));
  // …et les cinq autres circuits, jamais courus, ne paraissent pas.
  assert.ok(!t.includes('solstice'), 'un circuit sans $fcLap fini est sauté');
});

test('Frutisnake : les points ramassés, la collection, le plus gros fruit', () => {
  // `$fruits` est INDEXÉ PAR FRUIT. On en découvre quatre, dont un pourri.
  const f = [];
  [3, 42, 288, 331].forEach((id) => { f[id] = FC.pointsFruit(id); });
  const t = textes(FC.lignes('snake3', { $fruits: f, $record: 48210 }, 'Zorro'));
  // Le premier texte additionne les POINTS, il ne compte pas les fruits.
  const somme = 15 + 220 + 8800 - 2750;
  assert.strictEqual(t[0], 'Zorro a ramassé ' + somme + ' fruits !');
  // La faute est d'époque : « meileur », un seul L.
  assert.ok(t.includes('meileur score'), '« meileur » avec un seul L');
  assert.ok(t.includes('48210 points'));
  assert.ok(t.includes('4 sur 322 ont été découverts'));
  // Le pourcentage colle son « % » au chiffre — c'est `getTimeStr` du pauvre :
  // `round(n/322*1000)/10 + "%"`, puis « ( … ) » autour.
  assert.ok(t.includes('( 1.2% )'), 'le % est collé : ' + t.join(' | '));
  // Le plus gros : 288 (les pourris, au-delà de 300, ne comptent pas).
  assert.ok(t.includes('le plus gros fruit') && t.includes('8800 points'));
});

test('le barème des fruits est celui du jeu', () => {
  // `Const.fruit_points` (public/snake3/const.js) et le bytecode (0x5cf13)
  // disent la même chose ; le serveur en a besoin pour garnir `$fruits`.
  const C = require(path.join(ROOT, 'public/snake3/const.js'));
  for (const id of [0, 1, 40, 41, 90, 91, 150, 151, 220, 221, 260, 261, 300, 321, 342]) {
    assert.strictEqual(FC.pointsFruit(id), C.fruit_points(id), 'fruit ' + id);
  }
});

test('Swapou : les sept persos en cercle, les verrouillés à l’image i+10', () => {
  const carte = FC.lignes('swapou2',
    { $chars: [true, false, true, false, false, false, false],
      $record: 900, $classic_record: 400, $swap: 12 }, 'Zorro');
  const im = images(carte);
  assert.strictEqual(im.length, 7);
  assert.deepStrictEqual(im.map((x) => x.param.param.frame), [0, 11, 2, 13, 14, 15, 16]);
  // Le cercle : rayon 60, centre (0, 80), premier angle −2 radians.
  assert.strictEqual(Math.round(im[0].dx), Math.round(Math.cos(-2) * 60));
  assert.strictEqual(Math.round(im[0].dy), Math.round(80 + Math.sin(-2) * 60));
  const t = textes(carte);
  assert.deepStrictEqual(t, ['personnages', 'normal', '900 points',
    'classic', '400 points', 'swaps', '12 swaps', 'combos', 'pas encore de combo']);
});

test('Swapou : la fiche compte les combos réussis, palier par palier', () => {
  // `$combos[n]` : le nombre de fois où le nom de combo n est tombé (TItem.addCombo).
  const carte = FC.lignes('swapou2',
    { $chars: [true, true], $record: 0, $classic_record: 0, $swap: 0,
      $combos: [7, null, 2, 0, 0, 0, 0, 0, 0, 0, 1] }, 'Zorro');
  const t = textes(carte);
  const i = t.indexOf('combos');
  assert.ok(i > 0, 'la rubrique est là');
  assert.deepStrictEqual(t.slice(i), ['combos', 'confiture de fraise', '× 7',
    'tarte aux fruits rouges', '× 2', 'cocktail swapolotof', '× 1'],
  'seuls les combos réussis, dans l’ordre des paliers, avec leur compte');
});

test('MotionBall : le cinquième donjon se glisse au MILIEU', () => {
  // `list.splice(5, 0, tuile, spacer)` — un choix d'époque, pas une coquille.
  const carte = FC.lignes('mb2', {
    $dungeons_done: [true, false, false, false, true],
    $records: [[{ $t: 1234, $c: true }, { $t: 999 }]],
    $classic_score: 17,
  }, 'Zorro');
  const im = images(carte);
  assert.deepStrictEqual(im.map((x) => x.param.nom),
    ['1_done', '2', '5_done', '3', '4']);
  assert.strictEqual(im[0].src, '/sd/mb2/1_done.png');
  const t = textes(carte);
  // Le premier record NON challenge de la course jaune, et lui seul.
  assert.ok(t.includes('jaune') && t.includes(FC.tempsStr(9990)));
  assert.ok(!t.includes(FC.tempsStr(12340)), 'un temps `$c` ne compte pas');
  assert.ok(t.includes('17 niveaux'));
});

test('Kaluga : les modes qui ont servi, et le panier', () => {
  const carte = FC.lignes('kaluga', {
    $classic: { $s: 3200, $t: 1 },
    $trial: { $tria: { $s: 0 }, $hept: { $s: 900, $t: 2 },
      $list: [{ $tz: [{ $s: 120 }, { $s: 340 }] }] },
    $stat: { $fruit: 4096 },
  }, 'Zorro');
  const t = textes(carte);
  assert.ok(t.includes('épreuve') && t.includes('essai') && t.includes('3200 pts'));
  assert.ok(t.includes('heptathlon') && t.includes('900 pts'));
  assert.ok(!t.includes('triathlon'), 'un mode à 0 ne paraît pas');
  assert.ok(t.includes('olympique') && t.includes('lancer de vers') && t.includes('340 cm'));
  assert.ok(t.includes('panier') && t.includes('4096 fruits !'));
  // Le panier suit `floor(fruits^0.3)`.
  const panier = images(carte).filter((x) => x.param.url === 'kaluga_panier')[0];
  assert.strictEqual(panier.param.param.frame, Math.floor(Math.pow(4096, 0.3)));
  assert.deepStrictEqual(panier.param.min, { w: 160, h: 130 });
});

test('MiniWave : une section vide REPREND son titre', () => {
  // `if (empty) lines.pop()` — deux fois, pour « bonus » et « spécial ».
  const vide = textes(FC.lignes('miniwave',
    { $lvl: 3, $ship: [1, 0], $arcade: { $bestScore: 12, $bestLevel: 4 },
      $cons: { $bonus: [0, 0] }, $letter: 0, $survival: 0, $time: 0,
      $badsKill: [] }, 'Zorro'));
  assert.ok(!vide.includes('bonus') && !vide.includes('spécial'));
  assert.ok(vide.includes('arcade') && vide.includes('tableau de chasse'));
  const plein = textes(FC.lignes('miniwave',
    { $lvl: 3, $ship: [1, 1], $arcade: {}, $cons: { $bonus: [80, 0] },
      $letter: 5, $survival: 0, $time: 0,
      $badsKill: [7, 3, 0] }, 'Zorro'));
  assert.ok(plein.includes('bonus') && plein.includes('mission 1 :') && plein.includes('80 %'));
  assert.ok(plein.includes('spécial') && plein.includes('mode lettre'));
  // Le tableau de chasse s'arrête à `length − 1` : le dernier ne sort jamais.
  assert.ok(plein.includes('Fraise-bouclier') && plein.includes('Orangeonaute'));
  assert.strictEqual(FC.MINIWAVE_BADS.length, 51);
  assert.strictEqual(FC.MINIWAVE_BADS[0], 'Fraise-bouclier');
  assert.strictEqual(FC.MINIWAVE_BADS[50], 'Letter-monster');
});

test('MiniPixiz : le grade, la fée courante, les statistiques', () => {
  const carte = FC.lignes('minipixiz', {
    $stat: { $run: 900, $forestMax: 4, $treeMax: 2, $misNum: 3,
      $item: [1, null, 3], $eat: [null, 2], $game: [12, 0, 5], $kill: [9, 1, 0, 0, 0] },
    $dungeon: { $lvl: 2, $loop: 1 },
    $time: { $d: 41 }, $diam: 2, $star: 1, $current: 0,
    $faerie: [{ $name: 'Zia', $level: 3, $skin: [2, 1, 4, 6],
      $carac: [10, 11, 12, 13, 14, 15], $spell: [0, 5] }],
  }, 'Zorro');
  const t = textes(carte);
  // `floor(min(900^0.16, 8))` = 3 → « Chercheur en esoterisme ».
  assert.strictEqual(t[0], FC.MINIPIXIZ_GRADES[Math.floor(Math.min(Math.pow(900, 0.16), 8))]);
  assert.ok(t.includes('Zia ( niveau 4 )'), 'le niveau est affiché +1');
  assert.ok(t.includes('force') && t.includes('mana'));
  assert.ok(t.includes('record forêt') && t.includes('niv. 5'), '+1 sur la forêt');
  assert.ok(t.includes('record arbre creux') && t.includes('niv. 2'), 'rien sur l’arbre');
  assert.ok(t.includes('donjons terminés') && t.includes('7'), '2 + 1×5');
  assert.ok(t.includes('objets différents') && t.includes('plats différents'));
  assert.ok(t.includes('parties forêts') && t.includes('parties donjon'));
  assert.ok(!t.includes('parties bassin'), 'un lieu jamais joué ne paraît pas');
  assert.ok(t.includes('diablotin') && t.includes('furie'));
});

/* ── LE SERVEUR ───────────────────────────────────────────────────────────── */

test('la fiche liste les jeux, et une route rend la carte', () => {
  assert.match(SERVEUR, /const FCard = require\('\.\/fruticard\.js'\);/);
  assert.match(SERVEUR, /const FCARD_DESSINABLES = FCARD_GAMES\.filter\(\(g\) => FCard\.aUneCarte\(g\)\);/);
  assert.match(SERVEUR, /fcards: FCARD_DESSINABLES\.map\(\(g\) => \(\{ id: g, nom: FCard\.nomJeu\(g\) \}\)\)/);
  assert.match(SERVEUR, /app\.get\('\/api\/light\/fruticard', async \(req, res\) => \{/);
  assert.match(SERVEUR, /lignes: FCard\.lignes\(jeu, carte, getDisplayName\(u\), contexte\),/);
  // La sauvegarde vient des MÊMES trois sources que `fcardgetpublicslot`.
  assert.match(SERVEUR, /if \(!FCard\.aUneCarte\(jeu\)\) return res\.status\(400\)\.json\(\{ ok: false, error: 'jeu' \}\);/);
  assert.match(SERVEUR, /carte = JSON\.parse\(patchSlot0\(u, jeu, brut, ctx\)\) \|\| \{\};/);
});

test('`patchSlot0` garnit `$fruits` PAR FRUIT', () => {
  // Une liste dense d'identifiants faisait dire « 5 fruits ramassés » à un
  // joueur qui en avait des milliers, et trompait « le plus gros fruit ».
  assert.match(SERVEUR, /saved\.\$fruits = \[\];\s*\n\s*for \(const id of trouves\) \{\s*\n\s*if \(id >= 0 && id < 343\) saved\.\$fruits\[id\] = FCard\.pointsFruit\(id\);/);
  /* Et Burning Kiwi garnit SES SIX CIRCUITS, indexés par leur rang.
     On les garnissait sous les clés `$t0`…`$t5`, que le SWF ne lit pas — il
     demande `card.$ts[i]` (0x5caad) —, et seulement avec `$bc`/`$bl`, les
     champs du TABLEAU DES SCORES, là où la carte veut `$fcLap` et `$fcTotal`.
     Les six circuits ne paraissaient donc jamais. Les deux temps sont les deux
     classements du jeu : `challenge` chronomètre LE TOUR, `classic` LA COURSE. */
  assert.match(SERVEUR, /if \(!saved\.\$ts\[t\] \|\| typeof saved\.\$ts\[t\] !== 'object'\) saved\.\$ts\[t\] = \{\};/);
  assert.match(SERVEUR, /if \(piste\.\$fcLap === undefined && rkL && Number\(rkL\.score\) > 0\) piste\.\$fcLap = Number\(rkL\.score\);/);
  assert.match(SERVEUR, /if \(piste\.\$fcTotal === undefined && rkC && Number\(rkC\.score\) > 0\) piste\.\$fcTotal = Number\(rkC\.score\);/);
  // L'écurie vient du PREMIER champ des données annexes du classement.
  assert.match(SERVEUR, /if \(piste\.\$lapCar === undefined\) piste\.\$lapCar = ecurieDe\(rkL\);/);
  assert.match(SERVEUR, /if \(piste\.\$totalCar === undefined\) piste\.\$totalCar = ecurieDe\(rkC\);/);
  // Une sauvegarde déjà garnie sous l'ancienne clé est reprise, pas perdue.
  assert.match(SERVEUR, /const vieux = saved\.\$ts\[`\$t\$\{t\}`\];/);
});

/* ── LE LIGHT ─────────────────────────────────────────────────────────────── */

test('la section « Fruticard ! » est là, après les scores du jour', () => {
  // 0x5b040 : médailles, scores du jour, PUIS les cartes.
  const f = /} else if \(ficheEtat\.onglet === "scores"\) \{[\s\S]*?\n    \} else if \(ficheEtat\.onglet === "bonus"\)/.exec(LIGHT);
  assert.ok(f, 'l’onglet Scores doit exister');
  assert.ok(f[0].indexOf('Scores du jour') < f[0].indexOf('Fruticard !'),
    'les cartes viennent après les scores du jour');
  assert.match(f[0], /var cartes = \(d\.scores && d\.scores\.fcards\) \|\| \[\];/);
  assert.match(f[0], /b\.textContent = g\.nom \|\| g\.id;/);
});

test('la carte REMPLACE la page, et éteint les onglets', () => {
  // `onFrutiCard` (0x612cc) pose un `pageObj` neuf précédé du seul
  // `getMenuLine("queDalle")` : aucune catégorie en surbrillance.
  assert.match(LIGHT, /if \(ficheEtat\.carte\) \{[\s\S]*?b\.classList\.remove\("actif"\);[\s\S]*?page\.appendChild\(dessinerCarte\(ficheEtat\.carte\)\);/);
  // …et un onglet la quitte.
  assert.match(LIGHT, /if \(onglet\) \{ f\.onglet = onglet; f\.carte = null; renderFiche\(\); return; \}/);
});

test('le dessinateur parle le vocabulaire de `cpDocument`', () => {
  const f = /function dessinerLignes\(lignes, dans\) \{[\s\S]*?\n  \}/.exec(LIGHT);
  assert.ok(f, 'dessinerLignes doit exister');
  // Les six formes du bytecode : rangée, colonne, texte, image, filet, blanc.
  assert.match(f[0], /if \(l\.list\) \{/);
  assert.match(f[0], /if \(l\.type === "page"\) \{/);
  assert.match(f[0], /if \(l\.type === "text"\) \{/);
  assert.match(f[0], /if \(l\.type === "url"\) \{/);
  assert.match(f[0], /if \(l\.type === "line"\) \{/);
  assert.match(f[0], /if \(l\.type === "spacer" \|\| l\.big !== undefined\) \{/);
  // `sid` 2 = le style des titres.
  assert.match(f[0], /Number\(l\.param && l\.param\.sid\) === 2 \? " fc-titre" : ""/);
  // CHAQUE NŒUD EMPORTE SA FICHE D'ÉPOQUE. La largeur ne se déduit pas du
  // contenu : elle se CALCULE (`poserCarte`), à partir de `width`, `min.w` et
  // `big`. Le dessinateur ne fait donc que poser le DOM et garder la ligne.
  assert.match(f[0], /r\._fc = l;/);
  assert.match(f[0], /col\._fc = l;/);
  assert.match(f[0], /t\._fc = l;/);
  assert.match(f[0], /boite\._fc = l;/);
  // Une bibliothèque pas encore extraite laisse la PLACE, pas une image cassée.
  assert.match(f[0], /im\.onerror = function \(\) \{ im\.remove\(\); \};/);
  // Et l'écart assumé est nommé.
  assert.match(LIGHT, /ÉCART ASSUMÉ : l'époque ne NOMME pas la carte/);
});

test('la rangée des coupes tient dans le document, et se centre', () => {
  /* LA MESURE MANQUANTE. Les quatre coupes ne sortent d'aucun extracteur —
     elles sont dans le dépôt depuis toujours — et n'avaient donc pas de
     largeur : la mise en page retombait sur le `min.w` de la ligne, trente
     pixels, là où les dessins font 37, 64, 48 et 64.

     La rangée réservait ainsi quatre cases de 30 et répartissait le reste en
     espaces élastiques : les coupes 2 et 3 se chevauchaient, la quatrième
     sortait du document, et l'ensemble paraissait poussé d'une trentaine de
     pixels vers la droite. (À la largeur d'époque, 324, la dernière finit
     pile au bord ; nos 308 ne le pardonnent pas.) */
  const carte = FC.lignes('bkiwi', { $wss: true, $ws: true, $wcs: true, $wc: true }, 'Zorro');
  const coupes = images(carte).slice(0, 4);
  assert.deepStrictEqual(coupes.map((x) => x.w), [37, 64, 48, 64]);
  assert.deepStrictEqual(coupes.map((x) => x.h), [69, 80, 73, 79]);
  // Le `min.w` d'époque reste ce qu'il est : c'est la mise en page qui prend
  // désormais le plus grand des deux.
  assert.deepStrictEqual(coupes.map((x) => x.param.min.w), [30, 30, 30, 30]);

  /* Et la rangée, posée à 308, ne déborde plus. On rejoue les deux passes de
     `updateLine` sur la ligne telle que la carte la décrit. */
  const rangee = carte.find((l) => l.list && l.list.some((x) => x.type === 'url'));
  const W = 308;
  const voulue = (f) => {
    const min = (f.param && f.param.min) || f.min || {};
    const w = Number(f.width) || 0;
    if (min.w === undefined || min.w === null) return w;
    return Math.max(Number(min.w) || 0, w, Number(f.w) || 0);
  };
  let total = 0, gros = 0;
  for (const f of rangee.list) { total += voulue(f); gros += Number(f.big) || 0; }
  const reste = W - total;
  let x = 0;
  const poses = [];
  for (const f of rangee.list) {
    let w = voulue(f);
    if (f.big !== undefined && reste > 0 && gros) w += (Number(f.big) || 0) / gros * reste;
    if (f.type === 'url') poses.push({ g: x, d: x + f.w });
    x += w;
  }
  assert.equal(poses.length, 4);
  assert.ok(poses[3].d <= W, 'la quatrième coupe tient : ' + poses[3].d.toFixed(1) + ' ≤ ' + W);
  for (let i = 1; i < 4; i++) {
    assert.ok(poses[i].g >= poses[i - 1].d, 'les coupes ' + i + ' et ' + (i + 1) + ' ne se chevauchent pas');
  }
  /* L'écart de GAUCHE vaut le double de celui de droite : c'est le bytecode
     (`spacer big:2` devant la rangée, `big:1` entre les coupes et derrière). */
  const gauche = poses[0].g, droite = W - poses[3].d;
  assert.ok(Math.abs(gauche - 2 * droite) < 0.01,
    'marge gauche ' + gauche.toFixed(1) + ' = 2 × ' + droite.toFixed(1));
});

test('`DocPage.updateLine`, au chiffre près — le partage des largeurs', () => {
  /* 0x661c6, désassemblé :
       passe 1  w = (min.w défini) ? max(min.w, width) : width  ;  total += w
                gros += big
       reste = pos.w − total   ;  libre = pos.w
       passe 2  w = min(libre, width)  ;  si min.w : w = max(min.w, w)
                si big et reste > 0 et gros ≠ 0 : w += big / gros × reste
                on pose à cur.x  ;  cur.x += w  ;  libre −= w */
  const p = /function poserCarte\(hote, largeur\) \{[\s\S]*?\n  \}/.exec(LIGHT);
  assert.ok(p, 'poserCarte doit exister');
  assert.match(p[0], /var reste = largeur - total;/);
  assert.match(p[0], /var libre = largeur;/);
  // BORNÉ PAR CE QUI RESTE : c'est ce qui tronque une rangée trop longue au
  // lieu d'élargir la fenêtre.
  assert.match(p[0], /var w = Math\.min\(libre, Number\(f\.width\) \|\| 0\);/);
  assert.match(p[0], /w = Math\.max\(Number\(min\.w\) \|\| 0, w, Number\(f\.w\) \|\| 0\);/);
  assert.match(p[0], /reste > 0 && gros !== 0/);
  assert.match(p[0], /w \+= \(Number\(f\.big\) \|\| 0\) \/ gros \* reste;/);
  assert.match(p[0], /libre -= w;/);
  /* ÉCART ASSUMÉ : la LARGEUR DU DESSIN entre dans le calcul. D'époque,
     `updateLine` s'exécute avant que le petit SWF de la ligne soit chargé et
     ne connaît que le `min.w` écrit dans la carte ; le light, lui, sait la
     taille du dessin avant de poser quoi que ce soit. Sans cela, les coupes de
     Burning Kiwi (37 à 64 de large pour un `min.w` de 30) se chevauchaient et
     débordaient du document. Seulement là où un `min.w` est ÉCRIT : une ligne
     qui n'en a pas garde sa largeur nulle, comme d'époque. */
  assert.match(p[0], /w = Math\.max\(Number\(min\.w\) \|\| 0, w, Number\(f\.w\) \|\| 0\);/);
  const lv = /function largeurVoulue\(f\) \{[\s\S]*?\n  \}/.exec(LIGHT)[0];
  assert.match(lv, /if \(min\.w === undefined \|\| min\.w === null\) return w;/);
  assert.match(lv, /return Math\.max\(Number\(min\.w\) \|\| 0, w, Number\(f && f\.w\) \|\| 0\);/);
  // Une colonne rejoue la règle chez elle, dans la case qu'elle a reçue.
  assert.match(p[0], /if \(c\.classList\.contains\("fc-colonne"\)\) poserCarte\(c, w\);/);
  /* LA HAUTEUR : `getLineHeight` (0x66537) prend `line.height` s'il est donné,
     sinon le plus grand des composants — et `updateLine` mesure CHACUN d'eux,
     le dessin d'une ligne `url` compris, une fois chargé. Chaque hauteur se
     compte À SA PLACE : un dessin poussé de `dy` occupe jusqu'à `dy + h`. */
  const h = /function hauteurRangee\(r, enfants\) \{[\s\S]*?\n  \}/.exec(LIGHT);
  assert.ok(h, 'hauteurRangee doit exister');
  assert.match(h[0], /var h = Number\(f\.height\) \|\| 0;/);
  assert.match(h[0], /var dy = parseFloat\(c\.style\.marginTop\) \|\| 0;/);
  assert.match(h[0], /if \(min\.h !== undefined && min\.h !== null\) h = Math\.max\(h, \(Number\(min\.h\) \|\| 0\) \+ dy\);/);
  assert.match(h[0], /if \(e\.h > 0\) h = Math\.max\(h, Number\(e\.h\) \+ dy\);/);
});

test('les titres portent l’encre du CORPS, pas celle des onglets', () => {
  /* `Standard.getDocStyle` (0x49894) bâtit les styles du document à partir du
     `colorSet` de la fenêtre. La fiche est en `frSheet`, dont `color[0]` est
     le VERT — et les deux styles que les fruticards emploient y puisent :

        s[1] (corps)  color = green.overdark #335511, size 11
        s[2] (titres) color = green.overdark #335511, size 12, bold

     Le portage peignait les titres en #842929 (pink.darkest, l'encre des
     onglets) : c'est l'écart qu'on voyait entre le rendu Flash et le nôtre. */
  assert.match(LIGHT, /\.fiche-fcard \.fc-titre \{ font-weight: bold; font-size: 12px; \}/);
  assert.match(LIGHT, /\.fiche-fcard \{[\s\S]{0,160}color: #335511;/);
  assert.doesNotMatch(LIGHT, /\.fc-titre \{[^}]*#842929/);
});

test('les dessins déjà sortis du SWF sont sur le disque', () => {
  const attendus = ['bkiwi_cup_1.png', 'bkiwi_cup_2.png', 'bkiwi_cup_3.png',
    'bkiwi_cup_4.svg', 'bkiwi_car_ultra-orange.png', 'swapou_char_0.png',
    'swapou_char_inconnu.png', 'kaluga_tz_nalika.png'];
  for (const f of attendus) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/sd', f)), f + ' manque');
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public/sd/mb2/1_done.png')));
});

test('les bibliothèques composées de `/sd/` sont sorties du SWF', () => {
  // Ce ne sont pas des feuilles à une forme par image : `award` promène un
  // `sub` sur sa PROPRE image, `faeries` superpose un portrait et son ombre.
  // `scripts/extract-fruticard-sd.js` les aplatit état par état et écrit un
  // manifeste ; `resoudre` s'y adresse. Un état de trop (l'époque en demande
  // plus qu'il n'y a d'images) retombe sur la dernière image, comme le
  // `gotoAndStop` d'AVM1.
  const cas = [
    ['miniwave_rank', { frame: 0 }], ['miniwave_rank', { frame: 20 }],
    ['miniwave_ship', { frame: 0 }], ['miniwave_ship', { frame: 14 }],
    ['miniwave_bads', { frame: 41 }], ['kaluga_panier', { frame: 3 }],
    ['minipixiz_spell', { frame: 12 }], ['minipixiz_faeries', { frame: 1 }],
    ['minipixiz_award', { frame: 3, shade: 0 }],   // le troisième diamant
    ['minipixiz_award', { frame: 3, shade: 1 }],   // le même, éteint
    ['minipixiz_award', { num: 4, shade: 0 }],     // l'étoile, gagnée
    ['minipixiz_award', { num: 0, shade: 1 }],     // l'étoile, éteinte
  ];
  for (const [lib, p] of cas) {
    const src = FC.resoudre(lib, p);
    const dit = lib + ' ' + JSON.stringify(p);
    assert.ok(src, dit + ' : pas d’adresse');
    assert.ok(fs.existsSync(path.join(ROOT, 'public', src)), dit + ' → ' + src + ' manque');
  }
  // Le serrage, nommément : `miniwave_rank` va de l'état 1 à l'état 21 (soit
  // `10 + frame` pour douze grades). Un `$lvl` aberrant reste sur le dernier.
  assert.strictEqual(FC.resoudre('miniwave_rank', { frame: 11 }),
    FC.resoudre('miniwave_rank', { frame: 99 }));
});

test('un dessin porte sa taille et son ÉCART À L’ORIGINE', () => {
  /* `DocPage.updateLine` charge le SWF dans un clip et lui pose `_x`/`_y` :
     c'est l'ORIGINE du dessin qui atterrit sur `dx`/`dy`, jamais son coin.
     Une bibliothèque ne dessine pas forcément à partir de (0,0) — le panier de
     Kaluga commence à droite et en bas de la sienne, les personnages de Swapou
     sont CENTRÉS dessus. Une `<img>`, elle, se pose par son coin : sans cet
     écart, le cercle de Swapou penchait vers le bas-droit d'un demi-personnage.

     La taille compte aussi : les vignettes rendues sous Ruffle sortent à DEUX
     FOIS leur taille (rendu ×4, réduit à ×2, pour les écrans denses). Posées à
     la taille du FICHIER, la voiture de Burning Kiwi s'affichait à 40 px pour
     un dessin de 20 — « trop grosses » d'un côté, « floues » de l'autre. */
  const l = FC.urlLigne('swapou_chars', { param: { frame: 0 } }, { dx: 10, dy: 20 });
  assert.ok(l.w > 0 && l.h > 0, 'la taille logique voyage avec la ligne');
  assert.ok(l.ox < 0 && l.oy < 0, 'un dessin centré a un écart négatif : '
    + JSON.stringify({ ox: l.ox, oy: l.oy }));
  // Le dessin est CENTRÉ à peu de chose près sur l'origine : son écart vaut
  // grosso modo la moitié de sa taille, en négatif.
  assert.ok(Math.abs(l.oy + l.h / 2) < 2, 'centré verticalement sur l’origine');
  // Une voiture, elle, part de son coin : pas d'écart du tout.
  const v = FC.urlLigne('bkiwi_team', { param: { data: ['ultra orange'] } }, {});
  assert.strictEqual(v.ox, undefined);
  assert.strictEqual(v.w, 20, 'la voiture fait vingt pixels, pas quarante');
});

test('Swapou prend ses personnages à la bonne bibliothèque', () => {
  /* La carte tire son cercle de `/sd/swapou_chars.swf`. Ses images 20 à 26
     reposent le même personnage sous une transformation de couleur —
     multiplicateurs (0,0,0), addition (114,153,40) : un aplat vert, celui-là
     même du médaillon, donc un médaillon VIDE. C'est ça, un personnage pas
     encore découvert.

     On les prenait à `swapou_score_chars`, la bibliothèque du TABLEAU DES
     SCORES : vingt pixels de côté (étirés à quarante-huit sur la fiche, d'où
     le flou) et un état « inconnu » qui est une CROIX ROUGE. Quatre croix dans
     le cercle, là où l'époque montre quatre silhouettes. */
  assert.strictEqual(FC.resoudre('swapou_chars', { frame: 3 }), '/fb/sd/swapou_carte_3.png');
  assert.strictEqual(FC.resoudre('swapou_chars', { frame: 13 }), '/fb/sd/swapou_carte_v3.png');
  for (let i = 0; i <= 6; i++) {
    for (const n of ['swapou_carte_' + i, 'swapou_carte_v' + i]) {
      assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/sd', n + '.png')), n + ' manque');
    }
  }
  // Et le tableau des scores garde LES SIENS : deux bibliothèques, deux jeux
  // de dessins (`vignetteSd` du light s'adresse toujours aux premiers).
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/sd/swapou_char_inconnu.png')));
  assert.match(LIGHT, /"swapou_char_inconnu" : "swapou_char_" \+ \(f - 2\)/);
});

test('le panier de Kaluga est PHOTOGRAPHIÉ, pas aplati', () => {
  /* Son osier — la corbeille et son anse — est un BITMAP (`DefineBitsJPEG3`,
     le seul du fichier) : l'aplatisseur, qui remonte des formes vectorielles,
     n'en sortait que les fruits et l'ombre, fendus en deux par le vide où
     passe l'anse. Un tas de fraises flottant au-dessus d'une flaque verte. */
  const src = FC.resoudre('kaluga_panier', { frame: 7 });
  assert.strictEqual(src, '/fb/sd/kaluga_panier_17.png');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', src)));
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'public/fb/sd/kaluga_panier_17.svg')), false,
    'l’aplatissement incomplet ne traîne plus');
  // Les deux extracteurs se partagent le manifeste : l'aplatisseur ne doit
  // plus prétendre au panier ni aux personnages de Swapou.
  const APL = fs.readFileSync(path.join(ROOT, 'scripts/extract-fruticard-sd.js'), 'utf8');
  assert.doesNotMatch(APL, /\{ lib: 'kaluga_panier', swf:/);
  assert.doesNotMatch(APL, /\{ lib: 'swapou_chars', swf:/);
});

test('le light pose le dessin à l’écart près', () => {
  const bloc = LIGHT.slice(LIGHT.indexOf('if (l.type === "url") {'),
    LIGHT.indexOf('if (l.type === "line") {'));
  assert.match(bloc, /var mx = \(Number\(l\.dx\) \|\| 0\) \+ \(Number\(l\.ox\) \|\| 0\);/);
  assert.match(bloc, /var my = \(Number\(l\.dy\) \|\| 0\) \+ \(Number\(l\.oy\) \|\| 0\);/);
  assert.match(bloc, /if \(mx\) boite\.style\.marginLeft = mx \+ "px";/);
  assert.match(bloc, /if \(my\) boite\.style\.marginTop = my \+ "px";/);
  // Et la taille LOGIQUE, pas celle du fichier.
  assert.match(bloc, /if \(l\.w > 0 && l\.h > 0\) \{ im\.style\.width = l\.w \+ "px"; im\.style\.height = l\.h \+ "px"; \}/);
});

test('la Luz n’a pas de dessin : la ligne garde sa place, vide', () => {
  // `public/swf/sd/minipixiz_luz.swf` est un fichier VIDE de 17 octets — comme
  // `insertDisc.swf` et `mb2_ball.swf`. Il n'y a rien à en tirer : la carte
  // d'époque réserve la hauteur et n'affiche rien.
  assert.strictEqual(FC.resoudre('minipixiz_luz', { star: 3 }), null);
  assert.ok(fs.statSync(path.join(ROOT, 'public/swf/sd/minipixiz_luz.swf')).size < 32);
});

test('la fée emporte ses trois couleurs, le décalage `setColor` d’époque', () => {
  // `setColor(pic.f.k*, col1)` pose `{ra:100, rb:r−255, …}` : un DÉCALAGE par
  // canal, pas un remplissage. Le dessin sort du SWF en clair, ses groupes
  // marqués `t1`/`t2`/`t3` ; la ligne emporte les couleurs, le light filtre.
  const carte = FC.lignes('minipixiz', {
    $stat: { $run: 1 }, $current: 0,
    $faerie: [{ $name: 'Zéphyr', $level: 2, $skin: [0, 0xFF8080, 0x4040FF, 0xFFFFFF],
      $carac: [1, 2, 3, 4, 5, 6], $spell: [] }],
  }, 'moi');
  const fee = images(carte).find((l) => l.param.url === 'minipixiz_faeries');
  assert.ok(fee, 'la fée courante doit être dessinée');
  assert.deepStrictEqual(fee.teintes, [0xFF8080, 0x4040FF, 0xFFFFFF]);
  assert.ok(/minipixiz_faeries_1\.svg$/.test(fee.src), fee.src);
  // Le dessin marque bien les trois groupes que `setColor` repeint.
  const svg = fs.readFileSync(path.join(ROOT, 'public/fb/sd/minipixiz_faeries_1.svg'), 'utf8');
  for (const c of ['t1', 't2', 't3']) assert.ok(svg.includes('class="' + c + '"'), c);
});

test('l’étoile de MiniPixiz porte son nombre, et le light le pose', () => {
  // `if (num != null) award.field.text = int(num)` : un champ texte qui n'existe
  // QUE sur l'image « étoile gagnée » (l'étoile éteinte est une silhouette nue).
  const carte = FC.lignes('minipixiz', { $stat: {}, $star: 7, $diam: 2 }, 'moi');
  const etoile = images(carte).find((l) => l.param.param && l.param.param.num !== undefined);
  assert.ok(etoile, 'l’étoile doit être dessinée');
  assert.strictEqual(etoile.param.param.num, 7);
  assert.strictEqual(etoile.param.param.shade, 0);      // gagnée : pas éteinte
  assert.match(LIGHT, /if \(pp\.num !== undefined && pp\.num !== null && Number\(pp\.shade\) !== 1\)/);
  assert.match(LIGHT, /\.fiche-fcard \.fc-nombre \{/);
});

test('le light coud la fée dans la page pour la teinter', () => {
  // Une `<img>` ne se teinte pas : il faut le SVG dans le document. Et ses
  // identifiants sont locaux au fichier — recousus tels quels, deux fées se
  // prendraient les masques l'une de l'autre.
  assert.match(LIGHT, /function teinterDessin\(boite, l\) \{/);
  assert.match(LIGHT, /if \(l\.src && l\.teintes\) \{\n\s+teinterDessin\(boite, l\);/);
  assert.match(LIGHT, /id="\$1-' \+ n \+ '"/);
  assert.match(LIGHT, /url\\\(#\(\[\^\)\]\+\)\\\)/);
  // Le décalage : (col − 255) / 255 sur chaque canal, en sRGB comme Flash.
  assert.match(LIGHT, /\(\(v - 255\) \/ 255\)\.toFixed\(4\)/);
  assert.match(LIGHT, /"color-interpolation-filters", "sRGB"/);
});

test('la fée est ENTIÈRE : le masque du document ne suit pas la matrice', () => {
  /* Le masque de cent pixels était posé sur le groupe qui porte DÉJÀ sa
     matrice. En SVG, `mask` s'évalue dans l'espace utilisateur établi par la
     transformation de l'élément qui le référence : le cadre partait donc avec
     la pièce. Les cheveux de la fée, placés à (50, 48), ne gardaient que le
     quart bas-droit de leur dessin — six fées chauves. Le masque va désormais
     sur un groupe ENGLOBANT, sans transformation.

     La vérité terrain est le rendu Ruffle de `minipixiz_faeries.swf` : la fée 1
     a une chevelure pleine qui encadre le visage. */
  const gen = fs.readFileSync(path.join(ROOT, 'scripts/extract-fruticard-sd.js'), 'utf8');
  assert.match(gen, /if \(d\.sousMasque\) el = `<g mask="url\(#mq\$\{d\.sousMasque\}\)">` \+ el \+ '<\/g>';/);
  assert.doesNotMatch(gen, /\(d\.sousMasque \? ` mask="url/);

  for (let i = 1; i <= 6; i++) {
    const svg = fs.readFileSync(path.join(ROOT, 'public/fb/sd/minipixiz_faeries_' + i + '.svg'), 'utf8');
    // Un groupe masqué n'a plus de matrice à lui, et la matrice n'a plus de
    // masque : les deux ne se mélangent plus.
    assert.doesNotMatch(svg, /<g transform="matrix\([^"]*\)"[^>]*mask="url\(#mq/,
      'fée ' + i + ' : masque et matrice sur le même groupe');
    assert.match(svg, /<g mask="url\(#mq\d+\)"><g transform=/, 'fée ' + i);
  }
  // Les cheveux (`k0`, forme 18) sont bien la chevelure entière et non une
  // mèche : 8 remplissages, 70,5 × 99,5 dans le SWF.
  const f1 = fs.readFileSync(path.join(ROOT, 'public/fb/sd/minipixiz_faeries_1.svg'), 'utf8');
  const t1 = /<g class="t1"><g mask="url\(#mq\d+\)"><g transform="matrix\(0\.9984,0,0,0\.9988,50\.1612,48\.5282\)">([\s\S]*?)<\/g><\/g><\/g>/.exec(f1);
  assert.ok(t1, 'le groupe des cheveux doit être là, la découpe AU-DESSUS de la matrice');
  assert.strictEqual((t1[1].match(/<path /g) || []).length, 8,
    'les huit remplissages de la forme 18 — une mèche seule n’en aurait qu’un');
});

test('la fruticard ne défile pas de côté et n’élargit RIEN', () => {
  /* `DocPage.updateLine` (0x661c6) borne chaque case à ce qui RESTE de la
     largeur du document : une rangée trop longue voit sa queue se replier sur
     zéro, et le masque coupe. La fiche garde donc ses dimensions — sur le
     bureau comme au téléphone.

     Le portage tirait la poignée de la fenêtre à la place du joueur
     (`largeurCarte`), si bien que la carte de Mini-Pixiz faisait passer la
     fiche de 324 à plus de 600 : c'est l'écart que le relevé montrait. */
  const CSS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
  assert.match(CSS, /body\.bureau-frutiz \.fiche-boite \.fiche-fcard \{ overflow: hidden; \}/);
  assert.match(LIGHT, /\.fiche-fcard \{[\s\S]*?overflow: hidden;/);
  assert.doesNotMatch(LIGHT, /function largeurCarte\(/);
  assert.doesNotMatch(LIGHT, /carte\.style\.width = "max-content";/);
  // Une case d'image ne mesure PAS son dessin : sans `min.w` elle fait zéro et
  // le dessin déborde. Rien à remesurer quand un fichier arrive en retard.
  assert.doesNotMatch(LIGHT, /function recalerCarte\(/);
  assert.match(LIGHT, /LA CASE D'UN DESSIN NE LE CONTIENT PAS/);
  assert.match(LIGHT, /\.fiche-fcard \.fc-image \{ overflow: visible; \}/);
  // La largeur du document suit la fenêtre — `cp.Document.updateSize` est
  // rappelé à chaque `onResize` d'époque, on s'abonne à la taille de la page.
  assert.match(LIGHT, /function calerCarte\(carte\) \{/);
  assert.match(LIGHT, /new ResizeObserver\(poser\)/);
  // Et hors carte, la fiche retrouve les 324 d'époque.
  assert.match(LIGHT, /ficheRacine\(\)\.style\.width = "";/);
});

test('l’ascenseur de la fiche est le `sb.Round` d’époque, pas la gélule du mobile', () => {
  /* La fiche du bureau est une fenêtre : son ascenseur doit être celui du SWF
     — glissière plate #ADE76B cerclée #94DB39, curseur BLANC cerclé #DDDDDD.
     Les règles du mobile posaient un `background-image` en dégradé et une
     marge que celles du bureau ne redisaient pas : le curseur sortait vert. */
  assert.match(LIGHT, /body:not\(\.bureau-frutiz\) \.fiche-page::-webkit-scrollbar \{/);
  assert.match(LIGHT, /body:not\(\.bureau-frutiz\) \.fiche-page::-webkit-scrollbar-thumb \{/);
  assert.match(LIGHT, /@supports not selector\(::-webkit-scrollbar\) \{\n\s+body:not\(\.bureau-frutiz\) \.fiche-page \{/);
  const CSS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
  // Le raccourci `background` remet l'image à `none` ; `margin: 0` chasse celle
  // de la gélule.
  assert.match(CSS, /::-webkit-scrollbar-thumb \{\n\s+min-height: 16px; min-width: 16px;\n\s+background: #FFFFFF; background-clip: padding-box; margin: 0;/);
  assert.match(CSS, /::-webkit-scrollbar-track \{\n\s+background: var\(--asc-glissiere\); background-clip: padding-box; margin: 0;/);
});

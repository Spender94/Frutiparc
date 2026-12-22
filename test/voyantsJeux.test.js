/*
 * Les VOYANTS de jeu — l'icône à côté du pseudo d'un joueur en pleine partie.
 *
 * Le bureau les tient depuis toujours : le serveur diffuse un code INTERNE
 * dans la chaîne de statut (quatre caractères base 62 : absence, JEU sur
 * deux, émote). Ce code est un INDEX dans StatusMng.internalList — lu dans le
 * bytecode de main.swf :
 *
 *   [ ∅, forum, bkiwi, mb2, swapou2, snake3, bandas, grapiz, kaluga,
 *     miniwave ]
 *
 * — et l'affichage fait gotoAndStop(nom) sur la feuille d'icônes (clip 246),
 * dont chaque image porte l'ÉTIQUETTE de son jeu. Les étiquettes disent vrai
 * (bandas = le béret, grapiz = la bille, swapou2 = la grappe, miniwave = le
 * vaisseau) ; la vieille règle « code + 3 » était une coïncidence qui donnait
 * au mobile le bolide de Burning Kiwi pour Grapiz et la tomate de Costomate
 * pour Frutibandas.
 *
 * Ce fichier garde trois choses :
 *   1. la table serveur — dont la fée de Minipixiz, absente de la liste
 *      d'origine (pas d'icône possible au bureau, le mobile la montre) ;
 *   2. les chemins qui allument et éteignent le voyant (natifs et matchs) ;
 *   3. l'affichage mobile — les PNG extraits PAR ÉTIQUETTE de la même
 *      feuille, et le code de light.html qui les pose à côté des pseudos.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const serveur = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const light = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');

test('la table du bureau suit internalList, et l\'extracteur suit les étiquettes', () => {
  // Les codes = les index d'internalList (main.swf) : ils ne bougent pas.
  for (const [jeu, code] of [['bandas', 6], ['grapiz', 7], ['swapou2', 4],
    ['miniwave', 9], ['bkiwi', 2], ['mb2', 3], ['snake3', 5], ['kaluga', 8]]) {
    assert.match(serveur, new RegExp(jeu + ':\\s*' + code + ','), jeu + ' → ' + code);
  }
  // Minipixiz et Mini-Fever sont HORS liste d'origine (elle s'arrête à
  // miniwave = 9) : leurs codes 12 et 13 sont branchés au bureau par les deux
  // rustines DoInitAction, et le serveur le dit.
  assert.match(serveur, /minipixiz:\s*12,/, 'minipixiz → interne 12');
  assert.match(serveur, /minifever:\s*13,/, 'minifever → interne 13');
  assert.match(serveur, /jamajama:\s*14,/, 'jamajama → interne 14');
  assert.match(serveur, /zibal:\s*15,/, 'zibal → interne 15');
  assert.match(serveur, /corridor:\s*16,/, 'corridor → interne 16');
  assert.match(serveur, /utopiz:\s*17,/, 'utopiz → interne 17');
  assert.match(serveur, /OUTSIDE the SWF's original internalList/);
  // L'extracteur choisit les images PAR ÉTIQUETTE — la source de vérité du
  // gotoAndStop(nom) du SWF — plus jamais par décalage.
  const extracteur = fs.readFileSync(
    path.join(ROOT, 'scripts/extract-voyants-jeux.js'), 'utf8');
  assert.match(extracteur, /etiquettesDuClip\(SWF, 246\)/);
  for (const [jeu, etiquette] of [['bandas', 'bandas'], ['grapiz', 'grapiz'],
    ['swapou', 'swapou2'], ['miniwave', 'miniwave'], ['minipixiz', 'minipixiz']]) {
    assert.match(extracteur,
      new RegExp("jeu: '" + jeu + "', etiquette: '" + etiquette + "'"),
      jeu + ' ← étiquette ' + etiquette);
  }
});

test('main.swf porte les rustines qui branchent la fée et les cerises au bureau', () => {
  // internalList s'arrête à miniwave (index 9) dans la classe compilée : les
  // patchs appendent des DoInitAction après celui de StatusMng —
  // _global.StatusMng.internalList[12] = "minipixiz" (la fée-papillon), puis
  // [13] = "minifever" (les cerises, dont l'image est greffée à la feuille).
  const zlib = require('zlib');
  const raw = fs.readFileSync(path.join(ROOT, 'legacy/main.swf'));
  const corps = zlib.inflateSync(raw.slice(8));
  const graineDe = (index) => Buffer.concat([
    Buffer.from([0x96, 14, 0, 0]), Buffer.from('internalList'), Buffer.from([0]),
    Buffer.from([0x4e]),                          // getMember
    Buffer.from([0x96, 5, 0, 7, index, 0, 0, 0]), // push int <index>
  ]);
  // Et elles sont LISIBLES et EXÉCUTÉES AU CHARGEMENT : en marchant les tags,
  // chaque graine doit tomber dans un DoInitAction (code 59). Les deux pièges
  // déjà rencontrés : un en-tête 0x33F tronqué en octet (tag End long —
  // lecteurs stricts arrêtés, rustine jamais exécutée), et un DoAction
  // ordinaire (la classe vit sur l'image 10 de 23, qu'un gotoAndStop peut ne
  // jamais afficher — l'init action, elle, s'exécute au chargement, vérifié
  // sous Ruffle par une balise /api/diag : icone12=minipixiz).
  const nbits = (corps[0] >> 3) & 0x1f;
  const debut = Math.ceil((5 + nbits * 4) / 8) + 4;
  const initsParSprite = new Map();
  let o = debut;
  while (o < corps.length) {
    const hdr = corps.readUInt16LE(o), code = hdr >> 6;
    let len = hdr & 0x3f, hs = 2;
    if (len === 0x3f) { len = corps.readUInt32LE(o + 2); hs = 6; }
    if (code === 59) {
      const id = corps.readUInt16LE(o + hs);
      initsParSprite.set(id, (initsParSprite.get(id) || 0) + 1);
    }
    if (code === 0) break;
    o += hs + len;
  }
  const porteurs = new Set();
  // (Zibal, 15 : comme la fée, son image était déjà sur la feuille — étiquette
  // « zibal » —, seule la liste manquait : patch-main-statusmng-zibal.js.)
  // (MiniCorridor, 16 : de même — patch-main-statusmng-corridor.js.)
  for (const [index, nom] of [[12, 'minipixiz'], [13, 'minifever'], [14, 'jamajama'], [15, 'zibal'], [16, 'corridor']]) {
    const graine = graineDe(index);
    let n = 0, i = 0;
    while ((i = corps.indexOf(graine, i)) >= 0) { n++; i++; }
    assert.equal(n, 1, 'l\'injection [' + index + ']=' + nom + ' est là, une seule fois');
    let porteur = -1, sprite = -1;
    o = debut;
    while (o < corps.length) {
      const hdr = corps.readUInt16LE(o), code = hdr >> 6;
      let len = hdr & 0x3f, hs = 2;
      if (len === 0x3f) { len = corps.readUInt32LE(o + 2); hs = 6; }
      if (corps.slice(o + hs, o + hs + len).indexOf(graine) >= 0) {
        porteur = code;
        sprite = corps.readUInt16LE(o + hs);
        break;
      }
      if (code === 0) break;
      o += hs + len;
    }
    assert.equal(porteur, 59, nom + ' : la graine vit dans un DoInitAction atteignable');
    // Un seul DoInitAction par sprite fait foi : le porteur doit être le seul,
    // et chaque rustine a le SIEN (le second réutiliserait un sprite déjà pris
    // et ne s'exécuterait jamais).
    assert.equal(initsParSprite.get(sprite), 1,
      nom + ' : le sprite porteur (' + sprite + ') n\'a que cette init action');
    assert.ok(!porteurs.has(sprite), nom + ' : un porteur à soi');
    porteurs.add(sprite);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/patch-main-statusmng-minipixiz.js')),
    'le patch de la fée est rejouable');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/patch-main-statusmng-minifever.js')),
    'celui des cerises aussi');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/patch-main-statusmng-jamajama.js')),
    'et celui du fantôme de JamaJama');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/patch-main-statusmng-zibal.js')),
    'et celui de la boule de Zibal');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/patch-main-statusmng-corridor.js')),
    'et celui du vaisseau de Mini-Corridor');
});

test('JamaJama : son image à la feuille d\'icônes, son battement, son voyant mobile', () => {
  // L'image 38 du clip 246 porte l'étiquette « jamajama », après « minifever ».
  const extracteur = fs.readFileSync(path.join(ROOT, 'scripts/extract-voyants-jeux.js'), 'utf8');
  const fn = extracteur.match(/function etiquettesDuClip[\s\S]*?\n}\n/)[0];
  const etiquettes = new Function('fs', 'require', fn + '; return etiquettesDuClip;')(fs, require)(
    path.join(ROOT, 'legacy/main.swf'), 246);
  assert.equal(etiquettes.minifever, 37);
  assert.equal(etiquettes.jamajama, 38, 'le fantôme suit les cerises');
  assert.equal(etiquettes.zibal, 7, 'la boule de Zibal, elle, était là depuis l\'origine');
  assert.equal(etiquettes.corridor, 24, 'le vaisseau de Mini-Corridor aussi');
  // Le portage bat comme les autres jeux : c'est ce qui l'allume.
  const page = fs.readFileSync(path.join(ROOT, 'public/jamajama/index.html'), 'utf8');
  assert.match(page, /<script src="\/js\/eject-watch\.js" data-jeu="jamajama"><\/script>/);
  assert.match(serveur, /swfName: 'jamajama'/, 'la clé du battement est le swfName du disque');
  // Le mobile lit le code 14, sous son nom, avec son image.
  assert.match(light, /13: "minifever", 14: "jamajama", 15: "zibal", 16: "corridor", 17: "utopiz" \};/);
  assert.match(light, /jamajama: "JamaJama", zibal: "Zibal", corridor: "Mini-Corridor",\s+utopiz: "Utopiz" \};/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/voyant_jamajama.png')));
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/assets-jamajama/voyant-34.png')));
});

test('le serveur sait traduire le code interne en nom de jeu', () => {
  assert.match(serveur, /STATUS_INTERNAL_JEU/, 'la table inverse existe');
  assert.match(serveur, /statusInternalOf/, 'et la lecture du code d\'un joueur');
  // La vue « tout le site » du mobile porte le jeu de chacun.
  assert.match(serveur, /o\.jeu = jeu;/, '/api/light/online expose `jeu`');
});

test('les jeux natifs ont leur balise « je joue »', () => {
  assert.match(serveur, /app\.post\('\/api\/light\/jeu-en-cours'/, 'la route existe');
  assert.match(serveur, /JEUX_NATIFS_VOYANT/, 'et ne prend que les jeux connus');
  // Les six jeux jouables nativement.
  assert.match(serveur, /'bandas', 'grapiz', 'swapou2', 'miniwave', 'minipixiz', 'minifever'/,
    'bandas, grapiz, swapou, miniwave, minipixiz, minifever');
  // Les clients solo l'appellent au départ et à l'arrêt.
  for (const fichier of ['public/minipixiz/index.html', 'public/miniwave/index.html',
    'public/minifever/index.html']) {
    const t = fs.readFileSync(path.join(ROOT, fichier), 'utf8');
    assert.match(t, /jeu-en-cours/, fichier + ' porte la balise');
    assert.match(t, /sendBeacon/, fichier + ' éteint à la fermeture de l\'onglet');
    assert.match(t, /direEnPartie\(true\)/, fichier + ' : allumée au départ');
    assert.match(t, /direEnPartie\(false\)/, fichier + ' : éteinte à la fin');
  }
  const swapou = fs.readFileSync(path.join(ROOT, 'public/swapou/game.js'), 'utf8');
  assert.match(swapou, /direEnPartie/, 'swapou aussi');
  const ecrans = fs.readFileSync(path.join(ROOT, 'public/swapou/screens.js'), 'utf8');
  assert.match(ecrans, /direEnPartie\(true\)/, 'allumée au départ d\'un mode');
  assert.match(ecrans, /direEnPartie\(false\)/, 'éteinte au retour au menu');
});

test('les matchs Grapiz et Frutibandas allument le voyant côté serveur', () => {
  // Le match qui part allume ; le résultat éteint chaque humain.
  const grapiz = serveur.indexOf('const grapizNet = new GrapizNet');
  const bandas = serveur.indexOf('const bandasNet = new BandasNet');
  for (const [nom, debut] of [['grapiz', grapiz], ['bandas', bandas]]) {
    // La fenêtre tient les deux crochets du bloc (`onMatch` et `onResult`) et
    // s'arrête bien avant le suivant, à près de huit mille caractères de là.
    const bloc = serveur.slice(debut, debut + 3000);
    assert.match(bloc, new RegExp("marquerEnPartie\\(u, '" + nom + "'\\)"),
      nom + ' : allumé quand le match se forme');
    assert.match(bloc, /marquerFinDePartie\(p\.id\)/,
      nom + ' : éteint au résultat');
  }
});

// ── L'EXHAUSTIVITÉ : AUCUNE ACTIVITÉ SANS VOYANT ─────────────────────────
//
// Le mobile n'en connaissait que six sur onze : Burning Kiwi, MotionBall,
// Frutisnake, Kaluga et le forum n'avaient AUCUN voyant — le serveur envoyait
// bien leur code, le client ne savait pas le lire et n'affichait rien. Le
// travers venait d'une table recopiée à la main, que les tests figeaient au
// lieu de la confronter à celle du serveur. On les confronte donc.

/** La table `nom → code` du serveur, lue dans la source. */
function frameServeur() {
  const bloc = /const STATUS_INTERNAL_FRAME = \{([\s\S]*?)\n\};/.exec(serveur);
  assert.ok(bloc, 'STATUS_INTERNAL_FRAME se lit dans server.js');
  const t = {};
  for (const m of bloc[1].matchAll(/^\s*(\w+):\s*(\d+),/gm)) t[m[1]] = Number(m[2]);
  return t;
}
/** Une table `{clé: "valeur"}` du client, lue dans la source. */
function tableClient(nom) {
  const bloc = new RegExp('var ' + nom + ' = \\{([\\s\\S]*?)\\};').exec(light);
  assert.ok(bloc, nom + ' se lit dans light.html');
  const t = {};
  for (const m of bloc[1].matchAll(/(\w+):\s*"([^"]+)"/g)) t[m[1]] = m[2];
  return t;
}

test('chaque activité du bureau a son voyant sur mobile, et son dessin', () => {
  const FRAME = frameServeur();
  const JEU = tableClient('VOYANTS_JEU');
  const NOM = tableClient('VOYANTS_NOM');
  const ALIAS = { swapou2: 'swapou' };
  assert.ok(Object.keys(FRAME).length >= 11, 'onze activités au moins : ' + Object.keys(FRAME).length);

  for (const [nomSwf, code] of Object.entries(FRAME)) {
    const cle = ALIAS[nomSwf] || nomSwf;
    assert.equal(JEU[code], cle, `le code ${code} (${nomSwf}) est connu du mobile`);
    assert.ok(NOM[cle], `« ${cle} » a un nom affichable`);
    const f = path.join(ROOT, 'public/fb/voyant_' + cle + '.png');
    assert.ok(fs.existsSync(f), 'voyant_' + cle + '.png existe');
    assert.ok(fs.statSync(f).size > 800, 'et porte un vrai dessin (' + cle + ')');
  }
  // Et rien d'inventé côté client : chaque code affiché vient bien du serveur.
  const codesServeur = new Set(Object.values(FRAME).map(String));
  for (const code of Object.keys(JEU)) {
    assert.ok(codesServeur.has(code), 'le code ' + code + ' existe côté serveur');
  }
});

test('le mobile pose le voyant à côté des pseudos', () => {
  // La chaîne de statut est lue au format du bureau : base 62, le jeu au milieu.
  assert.match(light, /decode62\(String\(s\)\.substring\(1, 3\)\)/, 'les deux caractères du jeu');
  // Mémorisée à l'arrivée de la liste ET des traces — les deux formes.
  assert.match(light, /rememberStatut\(uname, attr\(frag, "s"\)\)/, 'depuis la liste du salon');
  assert.match(light, /rememberStatut\(attr\(zf, "u"\), attr\(zf, "s"\)\)/, 'depuis les traces imbriquées');
  assert.match(light, /rememberStatut\(attr\(xml, "u"\), attr\(xml, "s"\)\)/, 'et les traces directes');
  // Et posée dans la ligne, pour le salon comme pour tout le site.
  // srcVoyant : /fb/voyant_<jeu>.png, plus le `?v=` d'un voyant redessiné.
  assert.match(light, /return "\/fb\/voyant_" \+ k \+ "\.png" \+ \(VOYANT_VERSION\[k\]/, 'l\'icône vient des PNG extraits');
  assert.match(light, /vj\.src = srcVoyant\(jeu\);/);
  assert.match(light, /vj\.title = libelleActivite\(jeu\)/, 'avec l\'activité en infobulle');
  // Lire le forum n'est pas jouer : même emplacement, autre phrase.
  assert.match(light, /jeu === "forum" \? T\("light\.litLeForum", "Lit le forum"\) : T\("light\.joueA", "Joue à \{jeu\}", \{ jeu: VOYANTS_NOM\[jeu\] \}\)/,
    'le forum a sa propre formule');
  assert.match(light, /\.u \.voyant \{/, 'et son style');
});


// ── Le voyant sur la FICHE ───────────────────────────────────────────────
//
// L'en-tête de la fiche ne montrait qu'un point de présence : connecté, ou pas.
// C'est déjà ce que dit la liste des connectés. Le voyant de jeu, lui, dit ce
// qu'on ne lit nulle part ailleurs sur la fiche — qu'il est AU MILIEU d'une
// partie. Un animateur sur le point de redémarrer le serveur veut le savoir
// avant, pas après.

test('la fiche publie le jeu en cours, lu sur la socket du joueur', () => {
  assert.match(serveur, /const jeu = enLigne \? \(STATUS_INTERNAL_JEU\[statusInternalOf\(u\)\] \|\| ''\) : '';/,
    'la fiche lit le code comme la liste des connectés');
  assert.match(serveur, /^\s*jeu,$/m, 'et le publie dans sa réponse');
  // Hors ligne, pas de jeu : une socket fermée ne joue à rien.
  assert.match(serveur, /const jeu = enLigne \?/, 'le voyant suppose la présence');
});

test('le voyant remplace le point de présence, sans l\'écraser', () => {
  // Le voyant de la fiche se peint à part du reste (`peindreStatutFiche`) et
  // sur la MÊME table que le carnet et les salons : une fiche laissée ouverte
  // suivait sinon le statut qu'elle avait à l'ouverture, pour toujours (cf.
  // test/statutsVivants.test.js).
  assert.match(light, /function peindreStatutFiche\(\) \{[\s\S]*?var s = statutDe\(ficheEtat\.pseudo\);/);
  assert.match(light, /st\.src = srcVoyant\(s\.jeu\);/,
    'la même icône que la liste des connectés');
  assert.match(light, /st\.title = s\.jeu === "forum" \? T\("light\.litLeForum", "Lit le forum"\) : T\("light\.enPartie", "En partie — \{jeu\}", \{ jeu: VOYANTS_NOM\[s\.jeu\] \}\);/,
    'et elle dit à quoi il joue — ou qu\'il lit le forum');
  // Sans partie, le point revient — et il dit lui aussi ce qu'il montre. Ce
  // sont les DESSINS DE LA BANDE `status` (#222) que le carnet pose déjà :
  // image 1 la pastille saumon (hors ligne), image 2 la verte. La fiche
  // prenait pour « absent » le FOND de l'icône (#216), un cadre vide — un
  // joueur hors ligne n'avait donc pas de pastille du tout.
  assert.match(light, /st\.src = "\/frutiz\/sprites\/sl-presence-" \+ \(s\.enLigne \? "1" : "0"\) \+ "\.svg";/);
  assert.match(light, /st\.title = s\.enLigne \? T\("light\.enLigne", "En ligne"\) : T\("light\.horsLigne", "Hors ligne"\);/);
  // Le voyant de JEU remplit le cadre — c'est lui, l'icône ; la pastille, elle,
  // n'en occupe que le centre (cf. le test de la taille, plus bas).
  assert.match(light, /\.fiche-nom-ligne \.statut\.en-partie \{ width: 18px; height: 18px; padding: 1\.5px; \}/);
});

test('Swapou retrouve son voyant : swapou2 côté SWF, swapou côté assets', () => {
  // L'internalList du SWF nomme le jeu « swapou2 » (le second opus) ; les
  // icônes du mobile s'appellent « voyant_swapou ». Sans alias, le client
  // cherchait VOYANTS_NOM['swapou2'] — qui n'existe pas —, et un joueur de
  // Swapou n'avait aucun voyant dans la vue « tout le site ».
  assert.match(serveur, /const STATUS_JEU_ALIAS = \{ swapou2: 'swapou' \};/);
  assert.match(serveur, /\.map\(\(\[nom, code\]\) => \[code, STATUS_JEU_ALIAS\[nom\] \|\| nom\]\)\);/);
  // Le client, lui, ne connaît que « swapou » — des deux côtés, même mot.
  assert.ok(/var VOYANTS_NOM = \{[\s\S]*?swapou: "Swapou"/.test(light), 'le client dit « swapou »');
  assert.ok(!/VOYANTS_NOM\s*=\s*\{[\s\S]*?swapou2/.test(light), 'le client ignore « swapou2 »');
  // Et la table code → nom, rejouée depuis la source du serveur.
  const FRAME = frameServeur();
  const ALIAS = { swapou2: 'swapou' };
  const table = Object.fromEntries(Object.entries(FRAME)
    .map(([nom, code]) => [code, ALIAS[nom] || nom]));
  assert.equal(table[4], 'swapou', 'le code 4 sort « swapou »');
  assert.equal(table[6], 'bandas');
  assert.equal(table[12], 'minipixiz');
  assert.equal(table[13], 'minifever');
  assert.equal(table[14], 'jamajama');
  // Le forum est publié lui aussi : le bureau montre son icône, le mobile
  // doit pouvoir en faire autant (avec sa propre phrase).
  assert.equal(table[1], 'forum', 'le forum a repris sa place');
  // Chaque nom publié a bien son PNG.
  for (const nom of Object.values(table)) {
    const f = path.join(ROOT, 'public/fb/voyant_' + nom + '.png');
    assert.ok(fs.existsSync(f), 'voyant_' + nom + '.png existe');
  }
});

/* ── LA TAILLE DES VOYANTS, ET LA COULEUR DU POINT ÉTEINT ──────────────────
 *
 * Deux relevés contre main.swf.
 *
 * LA TAILLE. Le voyant ne s'ajoute pas au point de présence : il PREND SA
 * PLACE (`UserSlot.onStatusObj` fait `icon.gotoAndStop("internal")` sur le
 * même clip `status`), et donc sa taille — le cadre d'époque fait dix-sept
 * pixels, liseré compris. Le portage lui en donnait vingt-deux « pour lui
 * rendre ses proportions » : il ressortait d'un cinquième au-dessus de la
 * pastille qu'il remplace et débordait de la ligne du pseudo.
 *
 * LA COULEUR. La bande `status` (#222) a trois images, et
 * `ico.gotoAndStop(presence + 1)` choisit : image 1 la pastille SAUMON
 * `#E3756A` (présence 0), image 2 la VERTE `#ADE76B` (présence 1), image 3
 * une grise que le carnet n'utilise pas. La fiche prenait pour « absent » le
 * FOND de l'icône (#216) — le carré arrondi vide au liseré `#CCCCCC` —,
 * c'est-à-dire le cadre et non le voyant : un joueur hors ligne n'avait pas
 * de pastille du tout, juste un trou gris.
 *
 * ET LA PASTILLE NE FAIT PAS LE CADRE. Changer de dessin a changé sa taille
 * sans que personne ne touche à la règle : l'ancien `statut_present.png`
 * était une PLANCHE de 58 × 54 où la pastille n'occupait que 25 × 24, et
 * `object-fit: contain` la ramenait donc à 7,8 px dans sa case de dix-huit.
 * Le SVG de la bande, lui, est cadré au ras de la pastille — au même
 * dix-huit, elle se dessinait plus de deux fois trop grosse. La marge
 * intérieure lui rend le cadre que la planche portait avec elle : huit
 * pixels, exactement ce que le carnet latéral pose déjà.
 */

test('le voyant fait la taille du point qu’il remplace, et le point éteint est rouge', () => {
  // La CASE ne bouge pas — dix-sept d'époque, dix-huit dans la ligne du pseudo.
  assert.match(light, /\.fiche-nom-ligne \.statut \{\s*\n\s*width: 18px; height: 18px; box-sizing: border-box; padding: 5px;\s*\n\s*object-fit: contain; flex: 0 0 auto;/);
  // Et derrière la pastille, LE CADRE d'époque (forme #216, dix-sept, liseré
  // gris) — celui que la fiche Flash montre et que le carnet pose déjà.
  assert.match(light, /\.fiche-nom-ligne \.statut \{[^}]*background: url\('\/frutiz\/sprites\/sl-icone-fond\.svg'\) center center \/ 17px 17px no-repeat;/);
  // Le DESSIN de la pastille, lui, retombe à huit : 18 − 2 × 5. (Mesuré au
  // navigateur : case 18 × 18, dessin 8 × 8, ligne du pseudo intacte.)
  // Le voyant de jeu remplit le cadre moins son liseré : quinze dans dix-sept.
  assert.match(light, /\.fiche-nom-ligne \.statut\.en-partie \{ width: 18px; height: 18px; padding: 1\.5px; \}/);
  // Et c'est la taille que la bande des contacts pose, elle, sans détour.
  const cbureau = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
  assert.match(cbureau, /--etat: url\('\/frutiz\/sprites\/sl-presence-0\.svg'\);/);
  assert.match(cbureau, /background: var\(--etat\) center center \/ 8px 8px no-repeat/);
  // Les lignes de scores du jour portent le même voyant, à seize.
  assert.match(light, /\.fiche-jour \.jeu-ico \{ width: 16px; height: 16px;/);
  // Les trois dessins de la bande de présence existent, et le saumon est
  // bien un DESSIN (deux formes composées) et non le cadre vide.
  for (const n of ['sl-presence-0', 'sl-presence-1', 'sl-presence-2']) {
    const p = path.join(ROOT, 'public/frutiz/sprites/' + n + '.svg');
    assert.ok(fs.existsSync(p), n + '.svg manque');
  }
  const saumon = fs.readFileSync(path.join(ROOT, 'public/frutiz/sprites/sl-presence-0.svg'), 'utf8');
  assert.match(saumon, /#E3756A/i, 'la pastille éteinte est saumon, pas un cadre gris');
  const vert = fs.readFileSync(path.join(ROOT, 'public/frutiz/sprites/sl-presence-1.svg'), 'utf8');
  assert.match(vert, /#ADE76B/i, 'et la pastille allumée est verte');
  // Chaque image de la bande #222 porte le REFLET blanc (#219) par-dessus la
  // pastille : la verte et la grise sortaient sans lui — plates, ce n'était
  // pas la pastille du bureau Flash.
  const reflet = /fill="#ffffff"/;
  assert.match(saumon, reflet, 'la saumon a son reflet');
  assert.match(vert, reflet, 'la verte aussi');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/frutiz/sprites/sl-presence-2.svg'), 'utf8'), reflet, 'et la grise');
  // Le carnet latéral les pose déjà : une seule source pour les deux endroits.
  const bureau = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
  assert.match(bureau, /sl-presence-0\.svg/);
  assert.match(bureau, /sl-presence-1\.svg/);
});

test('un voyant redessiné porte le même numéro de version au bureau et au light', () => {
  const table = (src) => (/var VOYANT_VERSION = (\{[^}]*\});/.exec(src) || [])[1];
  const bureau = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
  assert.ok(table(light), 'la table du light existe');
  assert.equal(table(bureau), table(light));
  for (const f of fs.readdirSync(path.join(ROOT, 'sources/voyants')).filter((n) => n.endsWith('.png'))) {
    assert.match(table(light), new RegExp('\\b' + f.slice(0, -4) + ': \\d'), f + ' a son numéro');
  }
});

test('chaque jeu dont la page bat a un code de statut', () => {
  // Utopiz battait (eject-watch.js) sans que le serveur lui connaisse de code :
  // le battement était ignoré, et personne ne voyait qu'on y jouait.
  const FRAME = frameServeur();
  const JEUX = fs.readdirSync(path.join(ROOT, 'public'), { withFileTypes: true });
  let vus = 0;
  for (const d of JEUX) {
    const page = path.join(ROOT, 'public', d.name, 'index.html');
    if (!d.isDirectory() || !fs.existsSync(page)) continue;
    const m = /eject-watch\.js" data-jeu="([^"]+)"/.exec(fs.readFileSync(page, 'utf8'));
    if (!m) continue;
    vus++;
    assert.ok(FRAME[m[1]], `${d.name} : « ${m[1]} » a un code dans STATUS_INTERNAL_FRAME`);
  }
  assert.ok(vus >= 3, 'des pages battent : ' + vus);
  // Frutisnake et Swapou ne battaient pas : on ne les voyait pas en jeu.
  for (const [dossier, jeu] of [['snake3', 'snake3'], ['swapou', 'swapou2']]) {
    assert.match(fs.readFileSync(path.join(ROOT, 'public', dossier, 'index.html'), 'utf8'),
      new RegExp(`eject-watch\\.js" data-jeu="${jeu}"`), dossier + ' bat');
  }
});

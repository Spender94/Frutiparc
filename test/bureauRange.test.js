'use strict';
/*
 * LE BUREAU SE RANGE, LES CONTACTS ONT LEUR VISAGE, LES ICÔNES LA MÊME TAILLE.
 *
 * Trois demandes d'un même passage, et trois défauts qui se voyaient tous du
 * premier coup d'œil sur le bureau :
 *
 *   1. Un bureau remué pendant des mois restait en désordre. On garde tout ce
 *      qui y est posé — frutiz, disques, dossiers — mais la DISPOSITION repart
 *      de la grille à chaque connexion.
 *
 *   2. Les bouilles du carnet et de la liste noire s'affichaient en « sac à
 *      patates », à demi transparentes. Deux causes : le serveur ne donnait la
 *      bouille qu'aux comptes CHARGÉS EN MÉMOIRE, et la feuille pâlissait les
 *      absents.
 *
 *   3. Trois tuiles de la rangée — contacts, liste noire, corbeille —
 *      retombaient sur la contrainte générique de 42 px et ressortaient d'un
 *      bon tiers plus grosses que leurs voisines.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');

/* ── 1. LE RANGEMENT ──────────────────────────────────────────────────────── */

// `rangerBureau` sort du fichier livré et tourne sur un bureau en carton : on
// veut son EFFET, pas sa forme.
function chargerRangerBureau(bureau) {
  const debut = SRV.indexOf('function rangerBureau(username, user) {');
  assert.ok(debut >= 0, 'rangerBureau introuvable dans server.js');
  const fin = SRV.indexOf('\n}\n', debut);
  const corps = SRV.slice(debut, fin + 2);
  const persistes = [];
  // eslint-disable-next-line no-new-func
  const faire = new Function('ensureDesktopItems', 'desktopPersist',
    corps + '\nreturn rangerBureau;')(
    () => bureau, (u) => persistes.push(u));
  return { faire, persistes };
}

test('ranger un bureau : on garde TOUT, on n’oublie que les places', () => {
  const bureau = [
    { u: 'alice', t: 'contact', x: 300, y: 40 },
    { u: 'snake3', t: 'disc', x: 12, y: 200 },
    { u: 'mesTrucs', t: 'folder' },                 // déjà sans place
    { u: 'chat', t: 'tuile', x: 500, y: 500 },      // une rubrique déplacée
  ];
  const { faire, persistes } = chargerRangerBureau(bureau);
  assert.strictEqual(faire('alice', {}), true, 'il y avait à ranger');
  // Les OBJETS restent, tous, et dans leur ordre : c'est lui qui décide de la
  // case que `getNextAvailablePos` leur donnera, donc la disposition est stable
  // d'un rechargement à l'autre.
  assert.deepStrictEqual(bureau.map((o) => o.u), ['alice', 'snake3', 'mesTrucs']);
  // Plus une seule coordonnée : `dessinerObjetsBureau` les redistribue.
  assert.ok(bureau.every((o) => o.x === undefined && o.y === undefined),
    'aucune place ne survit : ' + JSON.stringify(bureau));
  // La tuile de rubrique, elle, retourne dans sa rangée — l'absence d'entrée
  // vaut « à sa place native » (cf. `reposerTuiles`).
  assert.deepStrictEqual(persistes, ['alice'], 'le rangement est écrit une fois');
});

test('un bureau déjà rangé n’est pas réécrit', () => {
  const bureau = [{ u: 'alice', t: 'contact' }, { u: 'snake3', t: 'disc' }];
  const { faire, persistes } = chargerRangerBureau(bureau);
  assert.strictEqual(faire('alice', {}), false);
  assert.deepStrictEqual(persistes, [], 'rien à écrire, rien d’écrit');
});

test('le rangement se fait à CHAQUE CHARGEMENT — un F5 range aussi', () => {
  /* Le bureau ne lit cette route qu'à son MONTAGE : `chargerObjetsBureau` est
     appelée une seule fois. Une lecture vaut donc un chargement de page, et
     ranger à chaque lecture, c'est ranger à chaque F5 comme à chaque
     connexion. En cours de session rien ne relit la route : une icône
     déplacée reste où on l'a mise. */
  const route = SRV.slice(SRV.indexOf("app.get('/api/light/bureau/objets'"),
    SRV.indexOf("app.post('/api/light/bureau/objets'"));
  assert.match(route, /if \(rangerBureau\(username, user\)\) \{/);
  // Plus de garde-fou par session : il ne rangeait qu'à la première lecture.
  assert.doesNotMatch(SRV, /bureauxRanges/);
  // Et le bureau ne lit bien cette route qu'une fois, à son montage.
  assert.equal((JS.match(/chargerObjetsBureau\(\);/g) || []).length, 1,
    'un seul appel : le montage');
});

test('reposerTuiles : une tuile sans place retrouve sa rangée', () => {
  // Le rangement efface les entrées de tuile ; côté client, l'absence d'entrée
  // laisse la tuile où la grille la met. Rien à « remettre », donc.
  const r = JS.slice(JS.indexOf('function reposerTuiles(grille, bureau)'),
    JS.indexOf('function rendreIconesDeplacables'));
  assert.match(r, /for \(var go in tuilesPosees\)/);
  assert.match(r, /var t = grille\.querySelector\('\.home-tile\[data-go="' \+ go \+ '"\]'\)/);
  assert.match(r, /if \(!t\) continue;/);
});

test('l’espaceur d’une tuile partie garde SON RANG dans la rangée', () => {
  /* La rangée est une boîte flexible ordonnée par `order` : le DOM garde
     l'ordre du mobile, la feuille du bureau impose celui d'époque. Un
     espaceur nu vaut `order: 0` et se posait donc EN TÊTE, pas dans la case
     libérée — traîner le forum poussait les six tuiles d'avant d'une case
     vers la droite. Il prend maintenant l'`order` de la tuile qu'il remplace. */
  assert.match(JS, /trou\.style\.order = getComputedStyle\(tuile\)\.order;/);
  // Un seul endroit fabrique l'espaceur : les deux chemins (le glissé et le
  // remontage au chargement) passent par lui.
  assert.equal((JS.match(/className = 'home-trou'/g) || []).length, 1);
  assert.equal((JS.match(/espaceurDeTuile\(/g) || []).length, 3,
    'la fabrique, plus ses deux appels');
  // Et les `order` de la feuille sont bien ceux de l'ordre d'époque.
  assert.match(CSS, /home-tile\[data-go="mail"\]\s*\{ order: 0; \}/);
  assert.match(CSS, /home-tile\[data-go="forum"\]\s*\{ order: 3; \}/);
});

/* ── 2. LES BOUILLES DU CARNET ────────────────────────────────────────────── */

test('un contact ABSENT a quand même son visage', () => {
  /* `UserSlot` tient la bouille de `onStatusObj` et la passe telle quelle à
     `createDragIcon`. On ne la donnait qu'aux comptes présents en mémoire —
     ceux connectés depuis le démarrage du serveur : un carnet de trente
     contacts n'en montrait que trois ou quatre vrais visages, les autres
     tombant sur la bouille par défaut. `bouilleOf` sait pourtant se rabattre
     sur `bouilleCache`, que le démarrage remplit depuis la base. */
  const route = SRV.slice(SRV.indexOf("app.get('/api/light/contacts'"),
    SRV.indexOf("app.get('/api/light/contacts'") + 4000);
  assert.match(route, /const compte = users\[local\] \|\| users\[getDisplayName\(local\)\] \|\| null;/);
  assert.match(route, /o\.bouille = bouilleOf\(compte, String\(local\)\.toLowerCase\(\)\);/);
  assert.doesNotMatch(route, /if \(compte\) o\.bouille =/,
    'plus de bouille conditionnée à la présence en mémoire');
});

test('le raccourci de bureau d’un contact suit la même règle', () => {
  const f = SRV.slice(SRV.indexOf('function bureauObjetEnrichi(user, it)'),
    SRV.indexOf('\n}\n', SRV.indexOf('function bureauObjetEnrichi(user, it)')));
  assert.match(f, /const compte = users\[local\] \|\| users\[getDisplayName\(local\)\] \|\| null;/);
  assert.match(f, /desc: \[adresse, bouilleOf\(compte, String\(local\)\.toLowerCase\(\)\)\]/);
});

test('une bouille ne s’éteint pas : la présence se lit sur la PASTILLE', () => {
  // `but.Icon.display` remplace l'icône d'un contact par sa frutibouille et
  // n'y touche plus. Le portage pâlissait les absents à 55 %.
  assert.doesNotMatch(CSS,
    /\.ex-slot-contact:not\(\.en-ligne\) \.ex-bouille \{ opacity: \.55; \}/);
  assert.match(CSS, /UNE BOUILLE NE S'ÉTEINT PAS/);
});

test('un dossier du bureau porte le dossier jaune, pas une image morte', () => {
  // « ico_folder » n'existe dans aucune feuille : l'image ne se chargeait pas
  // et un dossier posé sur le bureau n'avait aucun dessin.
  assert.match(JS, /if \(o\.type === 'folder'\) return dessinStandard\('ico_dossier_default'\);/);
  assert.doesNotMatch(JS, /dessinStandard\('ico_folder'\)/);
  const sprites = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'public/frutiz/sprites/explorateur.json'), 'utf8'));
  const noms = Array.isArray(sprites) ? sprites.map((s) => s.nom || s.name)
    : Object.keys(sprites.pieces || sprites);
  assert.ok(noms.includes('ico_dossier_default'),
    'le dessin demandé existe bien dans la feuille');
});

/* ── 3. LA TAILLE DES TUILES ──────────────────────────────────────────────── */

test('les trois dossiers de la rangée ont la taille de leurs voisins', () => {
  /* Leurs dessins sortent de la même feuille que le courrier et l'historique
     (`fileIcon.swf`, `ico_dossier_*`) et suivent donc la même règle : 0,60 de
     leur taille native. Sans contrainte propre ils retombaient sur le 42 × 42
     générique, et devenaient les trois plus grosses icônes de la rangée. */
  const regle = (go) => new RegExp(
    'home-tile\\[data-go="' + go + '"\\]\\s*\\.ico img \\{ max-width: (\\d+)px; max-height: (\\d+)px; \\}');
  const lire = (go) => {
    const m = regle(go).exec(CSS);
    assert.ok(m, 'pas de contrainte pour « ' + go + ' »');
    return [Number(m[1]), Number(m[2])];
  };
  assert.deepStrictEqual(lire('contacts'), [35, 26]);
  assert.deepStrictEqual(lire('noire'), [31, 35]);
  assert.deepStrictEqual(lire('corbeille'), [31, 35]);
  // Aucune ne dépasse les tuiles déjà réglées de la rangée.
  const bornes = ['courrier', 'chat', 'scores', 'shop', 'trombi']
    .map((go) => { const m = regle(go).exec(CSS); return m ? Number(m[1]) : 0; })
    .filter(Boolean);
  const max = Math.max(...bornes);
  for (const go of ['contacts', 'noire', 'corbeille']) {
    assert.ok(lire(go)[0] <= max, go + ' reste dans la rangée');
  }
});

/*
 * ── Trois retours du 21 décembre ─────────────────────────────────────────────
 *   - « Lien externe » est une question : elle ne se range pas en onglet ;
 *   - les icônes de base posées se calent sur la grille du bureau, et y
 *     prennent leur case ;
 *   - le pied d'onglet garde son dessin de nuit malgré son `?v=2`.
 */
test('« Lien externe » ne se réduit pas en onglet', () => {
  const lx = JS.slice(JS.indexOf('lienext:'), JS.indexOf('gaspard:'));
  assert.match(lx, /sansOnglet: true/);
});

test('les icônes de base se calent sur la grille du bureau', () => {
  assert.match(JS, /function calerTuile\(t\)/);
  const lacher = JS.slice(JS.indexOf('var lacher = function (e2)'), JS.indexOf('retenirTuile(tuile);'));
  assert.match(lacher, /calerTuile\(tuile\);/);
  assert.doesNotMatch(lacher, /\+ ICONE_SAUT_[XY]/, 'plus de saut d’époque avant le calage');
  assert.match(JS, /querySelectorAll\('\.home-tile\.posee'\)\.forEach\(calerTuile\)/);
  // Et elles prennent leur case : un dossier ne se pose pas dessous.
  const cases = JS.slice(JS.indexOf('function casesPrises('), JS.indexOf('function rangerDansGrille('));
  assert.match(cases, /caseDeTuile\(t\)/);
});

test('une icône de base peut reprendre une place vide de la rangée du haut', () => {
  const src = /function placeDansRangee\(t, d2\) \{[\s\S]*?\n  \}/.exec(JS)[0];
  const trou = (left, width) => ({ left, width, getBoundingClientRect() { return { left, top: 106, width }; } });
  const place = (trous, x, y, d2) => new Function('$', src + '; return placeDansRangee;')(() => ({
    getBoundingClientRect: () => ({ left: 0, top: 0 }), querySelectorAll: () => trous,
  }))({ style: { left: x + 'px', top: y + 'px' } }, d2);
  const a = trou(91, 76), b = trou(395, 76);
  assert.equal(place([a, b], 380, 112, 1e5), b, 'la plus proche');
  assert.equal(place([a, b], 380, 300, 100), null, 'une case du bureau plus proche l’emporte');
  assert.equal(place([trou(91, 0)], 91, 106, 1e5), null, 'une rangée cachée n’a pas de place');
  // De retour chez elle, elle n'a plus de position à retenir.
  assert.match(JS, /delete tuilesPosees\[go\];\s*ecrireObjetBureau\(\{ action: 'remove', uid: go \}\);/);
});

test('le nom d’un dossier n’a pas de halo, et suit l’icône qu’on déplace', () => {
  const regle = /\.fb-raccourci \.fb-r-lbl \{[^}]*\}/.exec(CSS)[0];
  assert.doesNotMatch(regle, /text-shadow/);
  assert.match(JS, /suit\.className = 'fb-glisse-nom';/);
});

test('mode nuit : le pied d’onglet garde son dessin malgré le ?v=', () => {
  const nuit = fs.readFileSync(path.join(ROOT, 'public/nuit.css'), 'utf8');
  const regle = nuit.slice(nuit.indexOf('body.bureau-frutiz .ot-pied {'));
  assert.match(regle.slice(0, 200), /onglet_pied-nuit\.svg/);
  assert.doesNotMatch(regle.slice(0, 200), /--nuit-chassis/);
  const gen = fs.readFileSync(path.join(ROOT, 'scripts/generer-nuit.js'), 'utf8');
  assert.match(gen, /const sansCache = /);
});

/*
 * « Ne plus afficher » sur l'avertissement des liens externes : la préférence
 * de compte `chat_link_warn` (id 19, rubrique Chat), qu'on rallume dans les
 * Réglages du téléphone ou dans « Mes préférences » du bureau.
 */
test('liens externes : « Ne plus afficher », et la préférence qui le rallume', () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(SRV, /\{ id: 19, type: 'b', name: 'chat_link_warn',\s+def: 'Y' \}/);
  assert.match(SRV, /chat_link_warn:\s+\{ label: 'Avertir avant un lien externe'/);
  // La case, et ce qu'elle écrit.
  assert.match(LIGHT, /T\("light\.lienNePlusAfficher", "Ne plus afficher"\)/);
  assert.match(LIGHT, /plusCase\.addEventListener\("change", function \(\) \{ ecrirePrefLiens\(!plusCase\.checked\); \}\);/);
  assert.match(LIGHT, /prefs: \{ chat_link_warn: oui \? "Y" : "N" \}/);
  // Éteint, le lien s'ouvre sans détour.
  assert.match(LIGHT, /if \(PREFS_CHAT\.avertirLiens\) avertirLienExterne\(href\);\s+else ouvrirLienExterne\(href\);/);
  // La carte des Réglages, et le bureau qui la repose.
  assert.match(LIGHT, /id="reg-carte-liens"/);
  assert.match(LIGHT, /majLiens\(\);/);
  assert.match(JS, /avertirLiens: valeurs\.chat_link_warn !== 'N'/);
  const EN = fs.readFileSync(path.join(ROOT, 'public/i18n/en/light.js'), 'utf8');
  for (const k of ['lienNePlusAfficher', 'liensTitre', 'liensTexte', 'liensAvertir']) {
    assert.match(EN, new RegExp("'light\\." + k + "':"));
  }
});

/*
 * « Vidéo YouTube » : le logo, et pas d'avertissement — mais pour YouTube
 * seulement, ni ses imitations ni ses pages de renvoi.
 */
test('salons : un lien YouTube s\'ouvre sans avertissement, ses imitations non', () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const src = /var HOTES_YOUTUBE = [\s\S]*?\n  \}\n/.exec(LIGHT)[0];
  const lienYoutube = new Function(`${src}; return lienYoutube;`)();
  for (const a of ['https://www.youtube.com/watch?v=abc', 'https://youtu.be/abc?t=3', 'https://m.youtube.com/shorts/x',
    'https://music.youtube.com/watch?v=a', 'https://YOUTUBE.com/@chaine']) {
    assert.ok(lienYoutube(new URL(a)), a);
  }
  for (const a of ['https://youtube.com.piege.fr/watch', 'https://fauxyoutube.com/', 'https://youtube.com@piege.fr/',
    'https://www.youtube.com/redirect?q=https://piege.fr', 'https://piege.fr/?u=youtube.com', 'https://youtube.com:8443/']) {
    assert.ok(!lienYoutube(new URL(a)), a);
  }
  assert.match(LIGHT, /classList\.add\("youtube"\)[\s\S]{0,260}function \(\) \{ ouvrirLienExterne\(u\.href\); \}/);
});

// « Afficher l'image » : le petit tableau, reconnu à la terminaison de l'adresse. Un
// clic la montre dans une fenêtre du parc, comme l'aperçu d'un pack.
test('salons : un lien d\'image a son tableau, et s\'ouvre dans le parc', () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const lienImage = new Function(`${/function lienImage\(u\) \{.*\}/.exec(LIGHT)[0]}; return lienImage;`)();
  for (const a of ['https://x.fr/a.jpg', 'https://x.fr/a.PNG?w=200', 'https://x.fr/b/c.webp#z']) assert.ok(lienImage(new URL(a)), a);
  for (const a of ['https://x.fr/', 'https://x.fr/?f=a.jpg', 'https://x.fr/a.jpg.exe', 'https://png.fr/a']) assert.ok(!lienImage(new URL(a)), a);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/frutiz/sprites/ico_wallpaper.svg')));
  assert.match(LIGHT, /classList\.add\("image"\)[\s\S]{0,300}montrerImageSalon\(u\.href\)/);
  assert.match(LIGHT, /img\.referrerPolicy = "no-referrer"/, 'le site de l\'image ne sait pas d\'où l\'on vient');
  assert.match(LIGHT, /img\.onerror = [\s\S]{0,420}suivreLienExterne\(href\)/, 'ce qui n\'est pas une image repasse par le lien ordinaire');
  assert.match(JS, /image:\s+\{ panneau: '#im-panel',[^}]*sansOnglet: true/);
});

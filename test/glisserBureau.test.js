'use strict';
/*
 * LE GLISSER-DÉPOSER VERS LE BUREAU (mode Frutiz du light)
 *
 * D'époque le bureau est un DOSSIER comme un autre. `FPDesktop` s'abonne à
 * `fileMng` sur l'uid « root » et tient sa liste d'`IconFileBox` ; y déposer
 * quelque chose passe par `onDrop` :
 *
 *     si l'uid est déjà dans ma liste  → on le REPOSITIONNE
 *     sinon si ico.uid == "new"        → fileMng.make(ico, "root", {pos})
 *     sinon si Key.isDown(17)          → fileMng.copy(…)     ← Ctrl = copier
 *     sinon                            → fileMng.move(…)
 *
 * Le geste lui-même a deux formes selon d'où l'on tire. Un FICHIER passe par
 * `IconFileBox.pressIcon`, qui arme un contrôle toutes les 25 ms et n'appelle
 * `createDragIcon` qu'au-delà de `dragDistMin = 4`. Un CONTACT du carnet, lui,
 * n'a pas de seuil : `UserSlot.initButtons` branche `createDragIcon` sur
 * `onDragOut`, et ce qu'il emporte porte l'uid « new » — d'où la création.
 *
 * La grille est celle de `cp.DragIconList` : `gridSpace = icon.size.large + 4`
 * (84), marge 18/12, `getNextAvailablePos` en balayage ligne par ligne,
 * `updateIcons` qui pose `_x = pos.x` sans animation.
 *
 * Côté serveur, le revival tenait DÉJÀ ce bureau pour le client Flash —
 * `user.desktopItems`, que `/ff/mv` remplit et que `desktopNodesXml` sert en
 * XML. Le mode Frutiz du light lit et écrit LE MÊME : un disque posé depuis le
 * light quitte « Mes disques » côté Flash aussi. Un objet, une place.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const JS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

test('le bureau reçoit ce qui n’a pas trouvé de dropBox', () => {
  // `listener.dragIconMouse.onMouseUp` : sans cible porteuse d'un `dropBox`,
  // c'est `desktop.onDrop` qui est appelé.
  assert.match(JS, /quoi === 'bureau' \|\| \(!boite && surLeBureau\(cible\)\)\) pris = deposerSurBureau/);
  assert.match(JS, /function surLeBureau\(el\) \{[\s\S]*?closest\('#bureau'\)[\s\S]*?!el\.closest\('\.fen'\)/);
  assert.match(JS, /bureau\.setAttribute\('data-depot', 'bureau'\);/);
});

test('les trois branches d’onDrop, Ctrl compris', () => {
  // Déjà du bureau → on repositionne, et rien d'autre.
  assert.match(JS, /var dedans = objetDeLIcone\(info\);[\s\S]{0,400}?\n\s*if \(dedans && !ctrl\) \{/);
  assert.match(JS, /ecrireObjetBureau\(\{ action: 'move', uid: dedans\.uid, parent: 'root', pos: dedans\.pos \}\)/);
  // Un contact ne porte pas le même identifiant selon d'où on l'attrape : le
  // bureau le range sous son ADRESSE, la fenêtre du carnet sous son nom court.
  // Sans cette résolution, reposer sur le bureau un frutiz qui y était déjà
  // repartait en création, et `creerObjetBureau` la refusait en doublon.
  const parIcone = /function objetDeLIcone\(info\) \{[\s\S]*?\n  \}/.exec(JS)[0];
  assert.match(parIcone, /if \(info\.type !== 'contact'\) return null;/);
  assert.match(parIcone, /var adresse = \(info\.desc \|\| \[\]\)\[0\];/);
  assert.match(parIcone, /trouverObjet\(adresse\)/);
  // `Key.isDown(17)` : la touche Ctrl est relue à chaque pas et au lâcher.
  assert.match(JS, /glisseur\.ctrl = !!\(e\.ctrlKey \|\| e\.metaKey\);/);
  assert.match(JS, /var ctrl = glisseur\.ctrl;\s+\/\/ `Key\.isDown\(17\)`/);
});

test('la grille de cp.DragIconList : 84, marge 18/12, balayage ligne par ligne', () => {
  assert.match(JS, /var GRILLE_PAS = 84;\s+\/\/ icon\.size\.large \(80\) \+ 4/);
  assert.match(JS, /var GRILLE_MX = 18, GRILLE_MY = 12;/);
  // `getNextAvailablePos` : y à l'extérieur, x à l'intérieur.
  const libre = /function caseLibreBureau\(parent\) \{[\s\S]*?\n  \}/.exec(JS)[0];
  assert.match(libre, /for \(var y = 0; y < g\.yMax; y\+\+\) \{\s*\n\s*for \(var x = 0; x < g\.xMax; x\+\+\)/);
  // `fitInGrid` : hors cadre, on revient par pas ENTIERS de gridSpace.
  const ranger = /function rangerDansGrille\(pos, parent, sauf\) \{[\s\S]*?\n  \}/.exec(JS)[0];
  assert.match(ranger, /while \(x > \(xMax - 1\) \* GRILLE_PAS_X\) x -= GRILLE_PAS_X;/);
  assert.match(ranger, /while \(y > \(yMax - 1\) \* GRILLE_PAS\) y -= GRILLE_PAS;/);
  // Et calée au milieu de la case la plus proche, pour un bureau rangé.
  assert.match(ranger, /var cx = Math\.min\(Math\.round\(Math\.max\(0, x\) \/ GRILLE_PAS_X\), xMax - 1\);/);
  assert.match(ranger, /var cy = Math\.min\(Math\.round\(Math\.max\(0, y\) \/ GRILLE_PAS\), yMax - 1\);/);
  // Une icône par case : une case prise renvoie à la plus proche de libre
  // (sinon un nouveau dossier disparaissait sous l'ancien).
  assert.match(ranger, /var g = casesPrises\(parent \|\| 'root', sauf\);/);
  assert.match(ranger, /if \(g\.prises\[cx \+ ':' \+ cy\]\) \{/);
  // L'icône glissée est centrée sur le curseur : c'est son coin qu'on cale.
  assert.match(JS, /x: Math\.round\(x - app\.left - grilleMX\(\) - GRILLE_PAS_X \/ 2\),/);
  // Les COLONNES sont celles de la rangée du haut : son pas (76) et son départ.
  assert.match(JS, /var GRILLE_PAS_X = 76;/);
  assert.match(JS, /d\.style\.left = \(grilleMX\(\) \+ o\.pos\.x\) \+ 'px';/);
});

test('un contact du carnet part sur onDragOut, sans seuil, avec l’uid « new »', () => {
  const attraper = /function attraperContact\(b, c\) \{[\s\S]*?\n  \}/.exec(JS)[0];
  // Pas de `dragDistMin` ici : on part dès que le curseur QUITTE le bouton.
  assert.doesNotMatch(attraper, /DIST_MIN_GLISSER/);
  assert.match(attraper, /if \(e\.clientX >= boite\.left && e\.clientX <= boite\.right/);
  assert.match(attraper, /uid: 'new', type: 'contact',/);
  assert.match(attraper, /desc: \[c\.pseudo \+ '@frutiparc\.com', c\.bouille \|\| ''\]/);
  // Le slot RESTE en place — c'est un raccourci qu'on crée, pas un déménagement.
  assert.match(attraper, /glisseur\.source = null;\s+\/\/ le slot RESTE en place/);
  /* Et le serveur donne la bouille du contact, comme `onStatusObj` d'époque —
     y compris pour un contact ABSENT. On ne la donnait qu'aux comptes chargés
     en mémoire, c'est-à-dire à ceux qui s'étaient connectés depuis le dernier
     démarrage ; les autres arrivaient sans bouille et le carnet les dessinait
     en sac à patates. `bouilleOf` se rabat sur `bouilleCache`, que le
     démarrage remplit avec toutes les bouilles de la base. */
  assert.match(SRV, /o\.bouille = bouilleOf\(compte, String\(local\)\.toLowerCase\(\)\);/);
});

test('un fichier, lui, attend d’avoir bougé de plus de dragDistMin', () => {
  assert.match(JS, /var DIST_MIN_GLISSER = 4;\s+\/\/ IconFileBox\.dragDistMin/);
  assert.match(JS, /if \(d <= DIST_MIN_GLISSER\) return;/);
  assert.match(JS, /el\.style\.visibility = 'hidden'; *\/\/ `path\._visible = false`/);
});

test('le raccourci : bouille pour un contact, jaquette pour un disque, sans étiquette', () => {
  // `but.Icon.display` : un contact devient un `frutibouille`, `icoRatio` 1.
  assert.match(JS, /function dessinObjet\(o\) \{[\s\S]*?if \(o\.type === 'disc'\) return dessinDisque/);
  assert.match(JS, /return dessinBouille\(o\.desc\[1\] \|\| ''\);/);
  // `but.icon.Full` ne met pas d'étiquette sur un disque.
  assert.match(JS, /if \(o\.type !== 'disc' && o\.type !== 'cartouche'\) \{\s+\/\/ `but\.icon\.Full` ne met pas d'étiquette/);
  // La case fait 80, le dessin 37 (r4), l'étiquette la moitié basse.
  assert.match(CSS, /\.fb-raccourci \{[\s\S]*?width: 80px; height: 80px;/);
  assert.match(CSS, /\.fb-raccourci \.ex-bouille \{ width: 37px; height: 37px; \}/);
  assert.match(CSS, /\.fb-raccourci \.fb-r-lbl \{[\s\S]*?top: 41px; width: 74px;/);
  // Et la même graisse que les tuiles de la rangée : le pseudo d'une bouille
  // posée sur le bureau n'est pas en gras.
  assert.match(CSS, /\.fb-raccourci \.fb-r-lbl \{[\s\S]*?font: 400 11px Verdana/);
  assert.match(CSS, /\.home-tile \.lbl \{\s*\n\s*font: normal 11px Verdana/);
  // Le disque : 63 px de côté, 7 sous le haut de la case.
  assert.match(CSS, /\.fb-raccourci \.ex-disque \{[\s\S]*?top: 7px;[\s\S]*?width: 63px; height: 63px;/);
});

test('le clic : la fiche pour un contact, RIEN pour un disque', () => {
  const racc = /function raccourciBureau\(o\) \{[\s\S]*?\n    return d;\n  \}/.exec(JS)[0];
  // Un contact ouvre sa fiche — SAUF Gaspard, que `openFunctions.as` renvoie
  // sur `chatNow`, donc sur sa propre fenêtre (cf. test/gaspardIcone).
  assert.match(racc, /if \(estGaspard\(o\.name \|\| o\.desc\[0\]\)\) ouvrirGaspard\(\);\s*\n\s*else ouvrirFiche\(o\.name \|\| o\.desc\[0\]\);/);
  assert.match(racc, /else if \(o\.type === 'folder'\) ouvrirDossierBureau\(o\);/);
  // Aucune branche pour « disc » : d'époque `openFunctions.as` a la sienne en
  // commentaire, et le clic d'un disque ne fait rien.
  assert.doesNotMatch(racc, /o\.type === 'disc'\) *(?:ouvrir|lancer|jouer)/);
  // Et le clic de FIN DE GESTE n'ouvre rien (`IconFileBox.dragEnd`).
  assert.match(racc, /if \(Date\.now\(\) - dernierDepot < 250\) \{ ev\.stopPropagation\(\); return; \}/);
  assert.match(JS, /dernierDepot = Date\.now\(\);\s*\n\s*if \(pris\) \{/);
});

test('le serveur partage LE MÊME bureau que le client Flash', () => {
  // Pas de second magasin : on lit et on écrit `user.desktopItems`.
  assert.match(SRV, /app\.get\('\/api\/light\/bureau\/objets'/);
  assert.match(SRV, /app\.post\('\/api\/light\/bureau\/objets'/);
  // (Les positions des TUILES vivent dans la même liste, sous le type `tuile` :
  // on les écarte des objets, sans quoi le bureau dessinerait un raccourci en
  // plus de la tuile qu'il a déjà.)
  assert.match(SRV, /const tout = ensureDesktopItems\(user\);\s*\n\s*const objets = tout\s*\n\s*\.filter\(\(it\) => it && it\.t !== 'tuile' && \(it\.t !== 'cartouche' \|\| aCartouche\(username, it\.u\)\)\)\s*\n\s*\.map\(\(it\) => bureauObjetEnrichi\(user, it\)\)/);
  assert.match(SRV, /desktopAdd\(username, user, uid, type, pos, \{ parent \}\);/);
  // La POSITION, que le modèle d'origine ne retenait pas.
  assert.match(SRV, /if \(Number\.isFinite\(x\) && Number\.isFinite\(y\) && x >= 0 && y >= 0 && x < 4000 && y < 4000\)/);
  // Un disque posé quitte « Mes disques » : c'est déjà ce que fait le
  // catalogue, et il le fait sur la même liste.
  assert.match(SRV, /if \(desktopHasDisc\(user, id\)\) continue;/);
  // Le client Flash ne voit ni les dossiers du portage ni ce qu'ils tiennent.
  assert.match(SRV, /if \(it\.p \|\| it\.t === 'folder'\) continue;/);
});

test('un dossier du bureau est un dropBox, et jeter un dossier emporte son contenu', () => {
  // `IconFileBox.onDrop` : si je suis un dossier, la cible c'est MON uid.
  assert.match(JS, /if \(o\.type === 'folder'\) \{ d\.setAttribute\('data-depot', 'dossier'\); \}/);
  assert.match(JS, /else if \(quoi === 'dossier'\) pris = deposerDansDossier\(info, boite\.getAttribute\('data-uid'\)\);/);
  // Un dossier ne se range ni dans lui-même, ni dans ce qu'il contient.
  assert.match(JS, /o = trouverObjet\(o\.parent\), n\+\+\) \{\s*\n\s*if \(o\.uid === dedans\.uid\) return false;/);
  assert.match(SRV, /if \(uid === parent\) return res\.status\(400\)\.json\(\{ ok: false, error: 'boucle' \}\);/);
  // `fileMng.remove` descend l'arbre.
  const code = /function desktopRemoveTree\(username, user, uid\) \{[\s\S]*?\n\}/.exec(SRV)[0];
  const jeter = new Function('ensureDesktopItems', 'desktopPersist', code + '; return desktopRemoveTree;')(
    (u) => u.desktopItems, () => {});
  const user = { desktopItems: [
    { u: 'a', t: 'folder', p: 'disccollector' }, { u: 'b', t: 'folder', p: 'a' },
    { u: 'snake3', t: 'disc', p: 'b' }, { u: 'kaluga', t: 'disc', p: 'a' },
    { u: 'c', t: 'folder' }, { u: 'mb2', t: 'disc', p: 'c' },
  ] };
  jeter('x', user, 'a');
  assert.deepEqual(user.desktopItems.map((it) => it.u), ['c', 'mb2']);
});

test('« Mes disques » a ses dossiers jaunes, des objets du bureau rangés là', () => {
  assert.match(JS, /creerObjetBureau\(\{ type: 'folder', desc: \[\], name: nom\.slice\(0, 40\) \}, parent, /);
  // Ils s'ouvrent sur place, et la fenêtre range dans le dossier qu'elle montre.
  assert.match(JS, /if \(ouvert && dossierJaune\(ouvert\)\) return deposerDansDossier\(info, ouvert\);/);
  assert.match(JS, /monter\.setAttribute\('data-depot', dessus \? 'dossier' : 'tuile'\);/);
  assert.match(JS, /return o\.type === 'folder' && o\.parent === 'disccollector';/);
});

test('une cartouche se pose sur le bureau comme un disque', () => {
  // Même largeur qu'un disque, dans la fenêtre comme sur le bureau.
  assert.match(CSS, /\.ex-cartouche \{\s*\n\s*position: absolute; left: 50%; top: 14\.3px; width: 63px;/);
  assert.match(CSS, /\.fb-raccourci \.ex-disque \{[^}]*width: 63px;/);
  // La mini-Frusion d'abord ; ailleurs, le chemin commun à toutes les icônes.
  assert.match(JS, /else if \(info\.type === 'cartouche' && mini\.vise\(x, y\)\) pris = inseree = mini\.deposer\(info, x, y\);/);
  assert.match(JS, /if \(info\.type === 'cartouche' && !inseree\) mini\.vider\(info\);/);
  // Une seule à la fois : posée ou jouée, elle n'est plus dans sa boîte.
  assert.match(JS, /return k !== mini\.cartouche && !trouverObjet\('cart_' \+ k\.jeu\);/);
  assert.match(JS, /if \(o\.type === 'cartouche'\) return mini\.tient\(o\);/);
  // Le serveur connaît les mêmes cartouches que la page, et les garde.
  const jeux = [...JS.slice(JS.indexOf('var CARTOUCHES = ['), JS.indexOf('function dessinCartouche'))
    .matchAll(/jeu: '(\w+)'/g)].map((m) => 'cart_' + m[1]);
  const srv = /const CARTOUCHES_BUREAU = \{([^}]*)\}/.exec(SRV)[1];
  assert.deepEqual([...srv.matchAll(/(cart_\w+):/g)].map((m) => m[1]), jeux);
  // Chacune a son illustration , et toutes lancent un vrai jeu.
  for (const u of jeux) assert.ok(fs.existsSync(path.join(ROOT, 'public/frutiz/cartouches', u.slice(5) + '.webp')), u);
  assert.deepEqual(jeux, ['cart_corridor', 'cart_zibal', 'cart_poulpi', 'cart_costomate']);
  assert.doesNotMatch(JS, /factice/i);
  assert.match(SRV, /\['contact', 'folder', 'cartouche'\]\.includes\(it\.t\) \? it\.t : 'disc'/);
  // Le client Flash n'en voit rien.
  assert.match(SRV, /if \(it\.t === 'cartouche'\) continue;/);
});

test('rien de tout cela ne touche le mobile', () => {
  // Chaque règle ajoutée reste sous `body.bureau-frutiz`.
  const debut = CSS.indexOf('LES RACCOURCIS DU BUREAU');
  assert.ok(debut > 0, 'le bloc des raccourcis manque');
  const bloc = CSS.slice(debut);
  const mauvaises = [...bloc.matchAll(/^([.#a-zA-Z][^{\n]*)\{/gm)]
    .map((m) => m[1].trim())
    .filter((s) => !/^body\.bureau-frutiz/.test(s) && !/^@/.test(s));
  assert.deepStrictEqual(mauvaises, [], 'des règles échappent au cloisonnement mobile');
  // Et le light n'a pas été touché pour cette fonction.
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.doesNotMatch(LIGHT, /fb-raccourci|deposerSurBureau|GRILLE_PAS/);
});

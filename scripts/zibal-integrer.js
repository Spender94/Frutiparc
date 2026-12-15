#!/usr/bin/env node
'use strict';
/*
 * ZIBAL — du jeu de Sykka7 à la page du parc.
 *
 *   node scripts/zibal-integrer.js            écrit public/zibal/game.js et assets.js
 *   node scripts/zibal-integrer.js --verifier  ne touche à rien : dit si public/zibal est à jour
 *
 * « Zibal 2 » est une reproduction en JavaScript pur (canvas 2D, sans moteur)
 * de Zibal, le jeu de Frutiparc 1, écrite par Sykka7 et publiée sur itch.io.
 * Ses fichiers sont gardés TELS QUELS dans sources/zibal-itch/jeu/ (voir
 * NOTES.md à côté : d'où ils viennent, ce qu'ils contiennent). Le parc ne les
 * réécrit pas : il y pose une courte liste de RETOUCHES, toutes ici, chacune
 * ancrée sur une ligne précise du fichier d'origine.
 *
 * POURQUOI UN SCRIPT, ET PAS UNE COPIE MODIFIÉE À LA MAIN. Le jeu est un
 * prototype, son auteur le fait évoluer. Quand une nouvelle version sort, on
 * remplace sources/zibal-itch/jeu/ et l'on relance ce script : une retouche
 * dont l'ancre a bougé s'arrête net en la nommant — on la recale, au lieu de
 * chercher à la main ce que le parc avait changé dans quatre mille lignes.
 *
 * CE QUE LES RETOUCHES FONT (et rien d'autre — la mécanique du jeu, ses
 * réglages, ses dessins restent ceux de l'auteur) :
 *
 *   · L'HÔTE. La page du parc (public/zibal/index.html) pose `ZIBAL_HOTE`
 *     avant de charger le jeu. Le jeu lui remet les commandes quand il est
 *     prêt (`pret(api)`), lui confie son menu (`menu(note)`), et le prévient
 *     d'une grotte finie (`grotteFinie(run)`) et d'une mort (`mort(run)`).
 *   · LE DÉFI DU JOUR (`run.defi`) : des grottes générées comme les autres,
 *     mais qui ne se sauvegardent pas, se chronomètrent à l'horloge réelle
 *     (onglet caché compris : c'est elle que le serveur recoupe), et se
 *     jouent sans les boutons de test.
 *   · LES LANGUES : les textes passent par T() (/js/i18n.js). Le français
 *     reste écrit dans le code, l'anglais vit dans public/zibal/lang/en.js.
 *     (`T` est déjà pris dans le jeu — le profil du personnage — d'où `TR`.)
 *   · LES OUTILS DE TEST de l'auteur (l'objet `window.ZIBAL`, les paramètres
 *     d'adresse ?dark, ?magnet, ?gen=…) ne répondent plus que sur un poste
 *     local : sur le site, c'est le menu qui lance les parties.
 */
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const SOURCE = path.join(RACINE, 'sources/zibal-itch/jeu');
const SORTIE = path.join(RACINE, 'public/zibal');

/*
 * Une retouche : { nom, cherche, remplace, fois = 1 }. `cherche` est un texte
 * EXACT du fichier d'origine, qui doit s'y trouver `fois` fois — ni plus, ni
 * moins — sans quoi le script s'arrête.
 */
const RETOUCHES = [
  {
    nom: 'l’hôte et les langues',
    cherche: "(() => {\n'use strict';\n",
    remplace: `(() => {
'use strict';

// [Frutiparc] La page du parc pose ZIBAL_HOTE avant ce fichier (voir scripts/zibal-integrer.js).
const HOTE = window.ZIBAL_HOTE || {};
// [Frutiparc] Les textes : T() du parc (/js/i18n.js) s'il est là, sinon le français écrit ici.
// (\`T\` désigne plus bas le profil du personnage : d'où TR.)
const gabarit = (fr, p) => String(fr).replace(/\\{(\\w+)\\}/g, (m, k) => (p && k in p ? p[k] : m));
const TR = (cle, fr, p) => (typeof window.T === 'function' ? window.T(cle, fr, p) : gabarit(fr, p));
const TRN = (cle, n, formes, p) => (typeof window.T === 'function' && typeof window.T.n === 'function'
  ? window.T.n(cle, n, formes, p) : gabarit(n > 1 ? formes.other : formes.one, Object.assign({ n }, p)));
`,
  },

  // ── Les textes du jeu ────────────────────────────────────────────────────
  {
    nom: 'le nom d’un papillon attrapé',
    cherche: 'showMsg(BFLY[b.type].name, 60);',
    remplace: "showMsg(TR('zibal.papillon.' + b.type, BFLY[b.type].name), 60);",
  },
  {
    nom: 'le titre de la grotte qui commence',
    cherche: "showMsg((run.kind === 'classic' ? 'Grotte ' + (run.n + 1) + ' / ' + A.caves.length : run.kind === 'rise' ? 'Eau qui monte n° ' + (run.n + 1) : run.kind === 'sky' ? 'Grands espaces n° ' + (run.n + 1) : 'Grotte générée n° ' + (run.n + 1)) + (L.dark ? ' · grotte sombre' : ''), 80);",
    remplace: "showMsg((run.defi ? TR('zibal.titre.defi', 'Grotte du jour {n} / {total}', { n: run.n + 1, total: run.grottes })\n"
      + "    : run.kind === 'classic' ? TR('zibal.titre.classique', 'Grotte {n} / {total}', { n: run.n + 1, total: A.caves.length })\n"
      + "    : run.kind === 'rise' ? TR('zibal.titre.eau', 'Eau qui monte n° {n}', { n: run.n + 1 })\n"
      + "    : run.kind === 'sky' ? TR('zibal.titre.espaces', 'Grands espaces n° {n}', { n: run.n + 1 })\n"
      + "    : TR('zibal.titre.generee', 'Grotte générée n° {n}', { n: run.n + 1 }))\n"
      + "    + (L.dark ? TR('zibal.titre.sombre', ' · grotte sombre') : ''), 80);",
  },
  {
    nom: 'Poulpi sauvé',
    cherche: "showMsg('Tu as sauvé Poulpi !', 150);",
    remplace: "showMsg(TR('zibal.msg.sauve', 'Tu as sauvé {nom} !', { nom: 'Poulpi' }), 150);",
  },
  {
    nom: 'escargot attrapé',
    cherche: "showMsg('Escargot attrapé !', 60);",
    remplace: "showMsg(TR('zibal.msg.escargot', 'Escargot attrapé !'), 60);",
  },
  {
    nom: 'tzongre sauvé',
    cherche: "showMsg('Tu as sauvé ' + (TZONGRES[who] || TZONGRES.kaluga).name + ' !', 150);",
    remplace: "showMsg(TR('zibal.msg.sauve', 'Tu as sauvé {nom} !', { nom: (TZONGRES[who] || TZONGRES.kaluga).name }), 150);",
  },
  {
    nom: 'passage secret',
    cherche: "showMsg(c.secret.kind === 'short' ? 'Un passage secret !' : 'Une cachette !', 70);",
    remplace: "showMsg(c.secret.kind === 'short' ? TR('zibal.msg.passage', 'Un passage secret !') : TR('zibal.msg.cachette', 'Une cachette !'), 70);",
  },
  {
    nom: 'fruits restants',
    cherche: "showMsg(left ? left + ' fruit' + (left > 1 ? 's' : '') + ' restant' + (left > 1 ? 's' : '') : 'Le portail est ouvert !', 50);",
    remplace: "showMsg(left ? TRN('zibal.msg.fruits', left, { one: '{n} fruit restant', other: '{n} fruits restants' }) : TR('zibal.msg.portail', 'Le portail est ouvert !'), 50);",
  },
  {
    nom: 'bébés sauvés',
    cherche: "showMsg((c.babies.length > 1 ? c.babies.length + ' bébés sauvés ! ' : 'Bébé sauvé ! ') + saved + ' / ' + L.babyTotal, 55);",
    remplace: "showMsg(TRN('zibal.msg.bebes', c.babies.length, { one: 'Bébé sauvé !', other: '{n} bébés sauvés !' }) + ' ' + saved + ' / ' + L.babyTotal, 55);",
  },
  {
    nom: 'bébés noyés',
    cherche: "showMsg(c.babies.length > 1 ? 'Oh non… ' + c.babies.length + ' bébés se sont noyés' : 'Oh non… un bébé s\\'est noyé', 70);",
    remplace: "showMsg(TRN('zibal.msg.noyes', c.babies.length, { one: 'Oh non… un bébé s’est noyé', other: 'Oh non… {n} bébés se sont noyés' }), 70);",
  },
  {
    nom: 'l’eau monte',
    cherche: "showMsg('L\\'eau monte !', 60);",
    remplace: "showMsg(TR('zibal.msg.eau', 'L’eau monte !'), 60);",
  },
  {
    nom: 'chargement de la grotte',
    cherche: "ctx.fillText('Chargement de la grotte…', canvas.width / 2, canvas.height / 2);",
    remplace: "ctx.fillText(TR('zibal.chargementGrotte', 'Chargement de la grotte…'), canvas.width / 2, canvas.height / 2);",
  },
  {
    nom: 'les étiquettes des outils de test',
    cherche: "const tags = [G.freeCam && 'Caméra libre : flèches / ZQSD ou glisser', G.god && 'Invincible'].filter(Boolean);",
    remplace: "const tags = [G.freeCam && TR('zibal.test.camera', 'Caméra libre : flèches / ZQSD ou glisser'), G.god && TR('zibal.test.invincible', 'Invincible')].filter(Boolean);",
  },
  {
    nom: 'l’écran d’erreur',
    cherche: "ui.innerHTML = '<div class=\"card\"><h1>Zibal <span>2</span></h1><p class=\"note\">Oups, un problème est survenu.</p>'\n"
      + "    + '<p style=\"font-size:13px;opacity:.8\">' + msg + '</p><div class=\"btns\"><button id=\"reload\">Recharger</button></div></div>';",
    remplace: "ui.innerHTML = '<div class=\"card\"><h1>Zibal <span>2</span></h1><p class=\"note\">' + TR('zibal.erreur', 'Oups, un problème est survenu.') + '</p>'\n"
      + "    + '<p style=\"font-size:13px;opacity:.8\">' + msg + '</p><div class=\"btns\"><button id=\"reload\">' + TR('zibal.recharger', 'Recharger') + '</button></div></div>';",
  },
  {
    nom: 'la grotte impossible à créer',
    cherche: "openMenu('Cette grotte n\\'a pas pu être créée (' + (err && err.message ? err.message : err) + '). Essaie une autre graine.');",
    remplace: "openMenu(TR('zibal.grotteImpossible', 'Cette grotte n’a pas pu être créée ({erreur}). Essaie une autre graine.', { erreur: String(err && err.message ? err.message : err).replace(/[<>&]/g, '') }));",
  },
  {
    nom: 'le chargement du jeu',
    cherche: "ui.innerHTML = '<div class=\"card\"><h1>Zibal <span>2</span></h1><p>Chargement…</p></div>';",
    remplace: "ui.innerHTML = '<div class=\"card\"><h1>Zibal <span>2</span></h1><p>' + TR('zibal.chargement', 'Chargement…') + '</p></div>';",
  },

  // ── Le défi du jour ──────────────────────────────────────────────────────
  {
    nom: 'les boutons de test, hors défi seulement (affichage)',
    cherche: 'if (TEST_BTNS) {   // outils de test : caméra libre et invincible (allumés = fond doré)',
    remplace: 'if (TEST_BTNS && !(G.run && G.run.defi)) {   // outils de test : caméra libre et invincible (allumés = fond doré) — [Frutiparc] pas dans le défi du jour',
  },
  {
    nom: 'les boutons de test, hors défi seulement (toucher)',
    cherche: "  if (TEST_BTNS && Math.hypot(x - (bx - 124), y - 22) < 19) return 'freecam';\n  if (TEST_BTNS && Math.hypot(x - (bx - 162), y - 22) < 19) return 'god';",
    remplace: "  if (G.run && G.run.defi) return null;   // [Frutiparc] pas d'outils de test dans le défi du jour\n"
      + "  if (TEST_BTNS && Math.hypot(x - (bx - 124), y - 22) < 19) return 'freecam';\n  if (TEST_BTNS && Math.hypot(x - (bx - 162), y - 22) < 19) return 'god';",
  },
  {
    nom: 'le chrono du défi : l’horloge réelle',
    cherche: "  if (G.mode === 'play' && G.run) {\n    G.run.timeMs = (G.run.timeMs || 0) + dt;",
    remplace: "  if (G.run && G.run.defi) {\n"
      + "    // [Frutiparc] Le défi du jour se chronomètre à l'HORLOGE RÉELLE, du premier instant de jeu au\n"
      + "    // dernier portail : chargements, menu et onglet caché compris. C'est ce temps-là que le serveur\n"
      + "    // peut recouper avec sa propre horloge.\n"
      + "    if (G.run.t0 == null && G.mode === 'play') { G.run.t0 = now; if (HOTE.depart) { try { HOTE.depart(G.run); } catch (e) {} } }\n"
      + "    if (G.run.t0 != null && !G.run.fini) G.run.timeMs = now - G.run.t0;\n"
      + "  } else if (G.mode === 'play' && G.run) {\n    G.run.timeMs = (G.run.timeMs || 0) + dt;",
  },
  {
    nom: 'le défi ne se sauvegarde pas',
    cherche: "function saveProgress() {\n",
    remplace: "function saveProgress() {\n  if (G.run.defi) return;   // [Frutiparc] le défi du jour ne se reprend pas, et n'écrase pas la partie libre\n",
  },
  {
    nom: 'une grotte finie : l’hôte peut reprendre la main',
    cherche: "function nextLevelOrEnd() {\n",
    remplace: "function nextLevelOrEnd() {\n"
      + "  // [Frutiparc] la fin du défi du jour : l'hôte affiche le temps et l'envoie\n"
      + "  if (HOTE.grotteFinie && HOTE.grotteFinie(G.run) === true) { G.mode = 'menu'; return; }\n",
  },
  {
    nom: 'une mort : l’hôte la compte',
    cherche: "  z.life = 0; z.dead = 1; z.vx = 0; z.vy = 0;\n",
    remplace: "  z.life = 0; z.dead = 1; z.vx = 0; z.vy = 0;\n  if (HOTE.mort) { try { HOTE.mort(G.run); } catch (e) {} }   // [Frutiparc]\n",
  },

  // ── Le menu et le démarrage ──────────────────────────────────────────────
  {
    nom: 'le menu est celui du parc',
    cherche: "function openMenu(note) {\n  if (G.mode === 'play' && G.run && isGenLike(G.run.kind)) saveProgress();   // le chrono ne doit jamais reculer\n  G.mode = 'menu';\n",
    remplace: "function openMenu(note) {\n  if (G.mode === 'play' && G.run && isGenLike(G.run.kind)) saveProgress();   // le chrono ne doit jamais reculer\n  G.mode = 'menu';\n"
      + "  if (HOTE.menu) { HOTE.menu(note); return; }   // [Frutiparc] le menu de la page du parc (le défi du jour y est)\n",
  },
  {
    nom: 'les outils de débogage et les commandes de l’hôte',
    cherche: "  // accès de débogage depuis la console\n  window.ZIBAL = { G, S, CHARS, get T() { return T; }, startLevel, generatedLevel, populate, rng, hurt };\n  const q = new URLSearchParams(location.search);\n",
    remplace: "  // accès de débogage depuis la console — [Frutiparc] sur un poste local seulement\n"
      + "  if (HOTE.local || !window.ZIBAL_HOTE) window.ZIBAL = { G, S, CHARS, get T() { return T; }, startLevel, generatedLevel, populate, rng, hurt };\n"
      + "  // [Frutiparc] Les commandes remises à la page du parc : lancer une partie, reprendre celle en cours.\n"
      + "  if (HOTE.pret) HOTE.pret({\n"
      + "    demarrer(run) {\n"
      + "      if (run.defi) { G.god = false; G.freeCam = false; G.camDrag = null; }   // le défi se joue sans outils de test\n"
      + "      G.run = run; ui.style.display = 'none';\n"
      + "      try { canvas.focus({ preventScroll: true }); } catch (err) {}\n"
      + "      return startLevel();\n"
      + "    },\n"
      + "    reprendre() {\n"
      + "      if (!G.run || !G.level || !G.zibal) return false;\n"
      + "      ui.style.display = 'none'; G.mode = 'play';\n"
      + "      try { canvas.focus({ preventScroll: true }); } catch (err) {}\n"
      + "      return true;\n"
      + "    },\n"
      + "    quitter() { G.run = null; G.mode = 'menu'; },\n"
      + "    partie: () => G.run,\n"
      + "    sauvegardes: () => ({ gen: store.get('gen', null), rise: store.get('rise', null), sky: store.get('sky', null) }),\n"
      + "    tete: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(A.head.svg),\n"
      + "    ui, canvas,\n"
      + "  });\n"
      + "  // [Frutiparc] Les paramètres d'adresse de l'auteur (?dark, ?magnet, ?gen=…) : sur un poste local seulement.\n"
      + "  const q = new URLSearchParams(HOTE.local || !window.ZIBAL_HOTE ? location.search : '');\n",
  },
];

const ENTETE = `/*
 * [Frutiparc] FICHIER PRODUIT par scripts/zibal-integrer.js — ne pas l'éditer.
 *
 * C'est « Zibal 2 », de Sykka7 (https://sykka7.itch.io/5ibal2), gardé tel quel
 * dans sources/zibal-itch/jeu/game.js, avec les retouches du parc : elles sont
 * marquées [Frutiparc] et décrites, une par une, dans le script. Pour changer
 * quelque chose ici, on change le script (ou la source) et on le relance.
 */
`;

function integrer() {
  let js = fs.readFileSync(path.join(SOURCE, 'game.js'), 'utf8');
  for (const r of RETOUCHES) {
    const fois = r.fois || 1;
    const vues = js.split(r.cherche).length - 1;
    if (vues !== fois) {
      throw new Error(`retouche « ${r.nom} » : l'ancre se trouve ${vues} fois dans game.js (attendu : ${fois}). `
        + 'Le jeu a changé à cet endroit : recaler la retouche dans scripts/zibal-integrer.js.');
    }
    js = js.split(r.cherche).join(r.remplace);
  }
  return { 'game.js': ENTETE + js, 'assets.js': fs.readFileSync(path.join(SOURCE, 'assets.js'), 'utf8') };
}

const fichiers = integrer();
const verifier = process.argv.includes('--verifier');
let ecarts = 0;
for (const [nom, contenu] of Object.entries(fichiers)) {
  const cible = path.join(SORTIE, nom);
  const actuel = fs.existsSync(cible) ? fs.readFileSync(cible, 'utf8') : null;
  if (actuel === contenu) { console.log(`${nom} : à jour`); continue; }
  ecarts++;
  if (verifier) { console.log(`${nom} : N'EST PAS à jour (relancer scripts/zibal-integrer.js)`); continue; }
  fs.mkdirSync(SORTIE, { recursive: true });
  fs.writeFileSync(cible, contenu);
  console.log(`${nom} : écrit (${Buffer.byteLength(contenu)} octets)`);
}
console.log(`${RETOUCHES.length} retouches posées.`);
if (verifier && ecarts) process.exit(1);

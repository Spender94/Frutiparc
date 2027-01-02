/*
 * Minipixiz — client de rendu (canvas) et commandes.
 *
 * Le moteur (engine.js) ne dessine rien : il joue la partie et annonce ce qui
 * arrive. Ce fichier écoute, pose les dessins extraits du SWF, et transforme les
 * appuis en commandes. Il ne décide d'aucune règle.
 *
 * ── L'aire ──
 *
 * La grille fait 8 × 17 cases de 16 px, mais l'aire visible n'en montre que
 * 132 × 240. C'est voulu : marginUp vaut -32, donc les deux premières lignes
 * sont AU-DESSUS du cadre. Elles servent d'antichambre à la pièce qui descend —
 * et c'est pour ça que la partie s'arrête quand la ligne 2, la première visible,
 * est occupée.
 *
 * ── La teinte ──
 *
 * Les dessins du SWF sont en niveaux de gris ; le jeu les colore à l'exécution
 * par une transformation de couleur de Flash (Mc.setColor puis modColor) :
 *
 *     sortie = source + (couleur - 255) + 25
 *
 * C'est un DÉCALAGE, pas une multiplication : le gris clair devient une teinte
 * claire, le gris foncé une teinte foncée, et le relief du dessin est conservé.
 * On refait le calcul une fois par (dessin, couleur) au chargement, et on garde
 * le résultat — dix-sept images pour huit couleurs, c'est vite fait.
 */
'use strict';

(function () {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window`.
const coffre = window.MinipixizCoffre || window;
const E = coffre.MinipixizEngine;
// Les touches et les appuis SIMULÉS par un script ne jouent pas (cf.
// js/garde-entrees.js) ; sans la garde (les bacs à sable des tests), tout passe.
const Garde = window.GardeEntrees || { vraie() { return true; } };
const CONCENTRATION = (coffre.MinipixizFee && coffre.MinipixizFee.CARAC.CONCENTRATION) || 4;
const BASE = '/minipixiz/';
const TS = E.TS;

// LES LANGUES (/js/i18n.js, chargé en tête de page) : ce que le client écrit
// lui-même sur le canevas, et les répliques de la fée. FPI18n est cherché à
// CHAQUE appel ; sans lui (les bacs à sable des tests), le français.
function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = window.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}
const majuscule = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
/*
 * La CADENCE du jeu d'origine — quarante images par seconde, pas trente.
 *
 * Tout le code de miniTroll compte en `Timer.tmod`, un multiplicateur qui vaut
 * 1 quand une image dure ce qu'elle doit durer. Reste à savoir combien : le
 * compteur de mise au point de `Manager.update` le dit sans ambiguïté —
 *
 *     Log.print(">>>" + Math.round(400/Timer.tmod)/10)      // = 40 / tmod
 *
 * — tmod = 1 affiche « 40 ». Et les trois SWF livrés (minipixiz.swf, full.swf,
 * root.swf) portent bien 40 dans leur en-tête. Le portage avançait à trente :
 * chaque chute, chaque sort, chaque particule prenait un tiers de temps de plus
 * qu'au bureau. C'est ce qui donnait au jeu son air pâteux à côté du Flash.
 */
/*
 * Timer — la cadence du jeu, lue dans le bytecode de root.swf.
 *
 * Il n'y a pas de `Timer.mt` dans les sources : c'est une classe de la
 * bibliothèque de Motion-Twin, compilée dans le SWF. Ses constantes s'y
 * retrouvent telles quelles (Timer_wantedFPS, Timer_maxDeltaTime,
 * Timer_tmod_factor), et son `update` se lit ainsi :
 *
 *     deltaT = (getTimer() - oldTime) / 1000            en SECONDES
 *     oldTime = getTimer()
 *     if( deltaT < maxDeltaTime ){
 *         calc_tmod = calc_tmod*tmod_factor + (1-tmod_factor)*deltaT*wantedFPS
 *     }else{
 *         deltaT = 1/wantedFPS
 *     }
 *     tmod = calc_tmod
 *
 * Deux choses en découlent, et le portage se trompait sur les deux.
 *
 * D'ABORD LA CADENCE. `wantedFPS` vaut TRENTE-DEUX, pas quarante. Les quarante
 * de l'en-tête du SWF disent à quelle fréquence Flash REDESSINE ; `tmod`, lui,
 * ramène tout à une image de 1/32 de seconde. Une pièce qui tombe de 0,0315
 * case par unité descend donc à 1,008 case par seconde — exactement ce qu'un
 * joueur a chronométré sur le premier niveau. Le portage comptait quarante
 * unités par seconde : vingt-cinq pour cent trop vite.
 *
 * ENSUITE LA RÉGULARITÉ. `tmod` n'est pas le temps écoulé mais sa MOYENNE
 * GLISSANTE, à 95 %. Une image un peu longue ne fait pas bondir le plateau ;
 * elle infléchit à peine la cadence, et la suivante la ramène. C'est de là que
 * vient la douceur du jeu d'origine, et une image trop longue (plus d'une demi-
 * seconde) est simplement PERDUE — le jeu ne rattrape jamais son retard.
 */
const IPS = 32;                       // Timer.wantedFPS
// Le panneau d'expérience (Aventure.setPanel) et la gerbe s'ouvrent sur le
// même ressort : vit += clamp(écart × 0,1, ±10), frottement 0,75. Le panneau
// se pose à 80 % (panel.trg = 80), et se referme à zéro avant de disparaître.
const PANNEAU_EXP_ECHELLE = 80;
const TMOD_LISSAGE = 0.95;            // Timer.tmod_factor
const TMOD_SAUT = 0.5;                // Timer.maxDeltaTime, en secondes

// L'aire de JEU : les deux lignes d'antichambre restent hors cadre.
const LARGEUR = E.LARGEUR;            // 132
const HAUTEUR = E.HAUTEUR;            // 240
const LIGNES_CACHEES = 2;

// ── L'écran, tel que le jeu le compose ────────────────────────────────────
//
// La scène fait 240 × 240 (Cs.mcw / Cs.mch), pas 132 : le plateau occupe la
// gauche et la fée sa colonne à droite. base/Aventure.updatePos :
//
//     game._x = 0 ; game._y = 0
//     var m = 4 ; var x = 132+m ; var y = m
//     pour chaque élément d'interface : _x = x+mx ; _y = y+my
//                                       y += height + margin + m*0.75
//
// et l'ordre de interList vient de initFaerieInterface : le portrait, le mana,
// la vie. D'où les trois positions ci-dessous, calculées une fois pour toutes.
const SCENE = 240;
const MARGE = 4;
const COLONNE_X = LARGEUR + MARGE;    // 136
//
// `inter.margin` s'ajoute à la hauteur : le donjon et l'arc-en-ciel donnent 10
// au portrait (`intFace.margin = 10`), ce qui pousse le mana et la vie d'autant.
function pilerInterface(margeFace) {
  const m = margeFace || 0;
  return {
    portrait: { x: COLONNE_X, y: MARGE, l: 100, h: 70 },
    mana: { x: COLONNE_X, y: MARGE + 70 + m + 3, l: 100, h: 6 },
    vie: { x: COLONNE_X, y: MARGE + 70 + m + 3 + 6 + 3, l: 100, h: 18 },
  };
}
const INTER = pilerInterface(0);
const ECART_COEUR = 14;               // inter.Life : un cœur tous les 14 px
const ECART_MANA = 6;                 // inter.Mana : une goutte tous les 6 px
// L'expérience en forêt (dessinerExperience) : sous la dernière rangée de
// cœurs, du bleu des lettres de la fiche, et une jauge de soixante pixels.
const XP_SOUS_COEURS = 16;
const XP_COULEUR = 'rgb(73,116,186)';
const XP_JAUGE = { l: 60, h: 4, fond: 'rgba(255,255,255,.7)', plein: 'rgb(110,190,255)' };
// À LA LIGNE. Le jeu d'origine plafonnait les caractéristiques à sept : au
// plus quatorze gouttes (7 × 2) et sept cœurs, et chaque rangée tenait dans
// ses cent pixels. Une fée qui continue de monter en a seize, dix-huit… et la
// rangée sortait du cadre, les gouttes de trop invisibles. Passé quatorze
// gouttes — ou sept cœurs —, on revient à la ligne ; ce qui est dessous
// descend d'autant.
const MANA_PAR_LIGNE = 14;
const COEURS_PAR_LIGNE = 7;
function lignesInterface(fee) {
  if (!fee) return { mana: 1, vie: 1, decalVie: 0, decalBas: 0 };
  const mana = Math.max(1, Math.ceil(fee.manaMax() / MANA_PAR_LIGNE));
  const vie = Math.max(1, Math.ceil(fee.vieMax() / COEURS_PAR_LIGNE));
  const decalVie = (mana - 1) * ECART_MANA;
  return { mana, vie, decalVie, decalBas: decalVie + (vie - 1) * ECART_COEUR };
}

// inter.Life.setHealth ne met à l'échelle que le sous-clip `c` du cœur — le
// cœur rouge, pas son fond. Dans l'export, c'est la DERNIÈRE pièce de
// l'image 2 (l'image 1 n'a que le fond) : on en fait un dessin à part, mémoïsé
// sur le sprite, pour le fondre seul.
//
// ATTENTION à la clé : `coeur` est dans ECHELLE_PIXEL, où rendre() IGNORE le
// paramètre de taille (k = 1). Garder la clé du parent dessinait le cœur à
// taille pleine, décalé par la compensation de centrage — un cœur qui
// débordait de son contour au lieu de fondre dedans. La clé dédiée rend à
// l'échelle demandée : les coordonnées de la pièce sont déjà en pixels, et
// taille/100 est exactement le facteur du _xscale du fichier.
function coeurSeul(sCoeur) {
  if (sCoeur.__seul !== undefined) return sCoeur.__seul;
  const f2 = sCoeur.etats.find((e) => e.frame === 2);
  sCoeur.__seul = (f2 && f2.pieces.length > 1)
    ? { nom: sCoeur.nom + ' (plein)', cle: 'coeurQuiFond',
      etats: [{ frame: 1, pieces: [f2.pieces[f2.pieces.length - 1]] }] }
    : null;
  return sCoeur.__seul;
}
// Le centre du cœur rouge (12,3 × 11,35 posé en 0 ; −0,15) : le point fixe de
// la fonte.
const COEUR_CENTRE = { x: 6.15, y: 5.53 };

// inter.Face.updateImage — le cadre du portrait n'occupe pas toute la boîte :
//
//     mc._xscale = mc._yscale = height          // 70 %
//     mc._x = (width - height) * align          // 22,5 px, ou 30 s'il y a un aperçu
//
// C'est ce qui laisse la place, à sa gauche, à la colonne des pièces à venir.
const FACE_ECHELLE = 0.70;
const FACE_ALIGN = 0.75;              // align passe à 1 quand la fée voit venir
// inter.Face.setFaerie : `nextLimit = floor(carac[WISDOM] * 0.5)`. La sagesse de
// la fée décide COMBIEN de pièces à venir le joueur voit — zéro pour une fée
// ordinaire, une à partir de deux points, et ainsi de suite.
const NEXT_ZONE = { x: 18, y: 120, taille: 10 };

// Le cadre de la forêt (base/Forest.initSkin) : trois images d'un même clip,
// posées à trois profondeurs — l'image 3 DERRIÈRE le plateau, l'image 2 devant,
// l'image 1 par-dessus tout. C'est cet empilement qui donne l'impression de
// jouer entre des racines.
// Le panneau de fin de l'arbre creux : sa place et son échelle dans la scène,
// et les images laissées au « Game Over » avant qu'il ne jaillisse. Le décor
// remonte de `monte` pixels pour que le titre reste lisible au-dessus.
const FIN_ARBRE = { y: 189.5, k: 1.15, haut: 1.06, monte: 18, attente: 25 };
const CADRE_FOND = 3, CADRE_MILIEU = 2, CADRE_DESSUS = 1;

// L'arbre creux : la plaque du score en (2,2), et l'escargot en x = 38. Le champ
// de la plaque est centré dans une boîte qui va de 1,95 à 61,25 — son milieu
// tombe donc à 31,6 du coin de la plaque — et sa ligne de base à 13.
const SCORE_ARBRE = { x: 2, y: 2, cx: 31.6, base: 13, couleur: 'rgb(104,69,34)' };
const ESCARGOT_X = 38;
const ASCENSEUR_X = 8;                // base/Dungeon : `elevator._x = 8`
// Les six roues du treuil, telles que `mcWheelSystem` et `mcWheelSystemBack`
// les posent — place et taille. Les deux assemblages sont accrochés en x = 0.
const ROUES_DEVANT = [
  { x: 8, y: 2.9, k: 1 }, { x: 135.95, y: -24.45, k: 0.5 }, { x: 115.25, y: 6.4, k: 0.5 },
];
const ROUES_FOND = [
  { x: 90.15, y: 23.85, k: 1.5 }, { x: 0.25, y: -25.65, k: 0.8 }, { x: 46.9, y: -36.15, k: 0.5 },
];
// inter.Wheel — la roue de l'arc-en-ciel : 80 × 80, `mx = 10`, son moyeu en
// (42, 42), douze flammes à quarante-deux pixels, et le lot au centre à 40 %.
const ROUE_LOT = { x: COLONNE_X + 10, cx: 42, cy: 42, rayon: 42, flammes: 12, lot: 40 };
// base/Rainbow.initStep(23) : `item._xscale = 20` — le lot remonte en petit.
const PRIX_ECHELLE = 20;
// Frog.mt — chez Ornegon : les barres à x = 99 depuis y = 12, le curseur entre
// 17 et 133 autour du centre 75 ; le salut dans la bulle, le nom du sort en bas.
// Mission.mt — chez Gromelin : la récompense dans son alvéole (le clip `slot`
// à 174,193, l'objet à 50 %), et la bulle au-dessus de la porte ouverte.
const RECOMPENSE = { x: 174, y: 193 };
const BULLE_PORTE = { x: 60, y: 40 };
const ORNEGON = { barreX: 99, barreY: 12, centre: 75,
  texteX: 47, texteY: 82, texteL: 80, nomX: 163, nomY: 222 };
// LE BOUTON DE SORTIE CHEZ ORNEGON. Partout ailleurs, le coin entier (50 px)
// fait sortir : rien d'autre ne s'y trouve. Ici les barres de sort descendent
// jusqu'au coin quand la fée en connaît beaucoup — régler la dernière
// ramenait à la clairière. La zone s'en tient donc à la croix dessinée
// (mcButQuit : 9 px à (228, 229)), avec une marge pour le doigt, et les
// barres passent AVANT elle.
const ORNEGON_QUITTER = { x: SCENE - 22, y: SCENE - 20 };

// Le bleu de la nuit, et la force du voile (Menu.setNight). Le coefficient de
// nuit vaut zéro à minuit, un demi à midi : |nc - 0.5| × 2 donne donc zéro en
// plein jour et un au cœur de la nuit.
// L'heure ne teinte JAMAIS l'écran de jeu : dans l'original, seul le menu
// bleuit ses plans (Menu.setNight) et le bassin change l'image de son fond —
// la forêt est la même à midi et à minuit.

// ── Chargement ────────────────────────────────────────────────────────────
const images = new Map();

function charger(manifeste, surAvancee) {
  const fichiers = new Set();
  for (const [cle, s] of Object.entries(manifeste)) {
    // rendre() en a besoin pour l'ancrage. Un dessin DÉRIVÉ (la fée parée,
    // accessoires.js) porte déjà celle de son modèle.
    if (!s.cle) s.cle = cle;
    for (const e of s.etats) {
      for (const p of e.pieces) fichiers.add(p.fichier);
      // Le dessin d'un masque partiel sert de pochoir : il faut le charger comme
      // les autres, même s'il ne se voit jamais.
      for (const m of (e.masquesPartiels || [])) if (m.fichier) fichiers.add(m.fichier);
    }
  }
  const liste = [...fichiers];
  let faits = 0;
  return Promise.all(liste.map((f) => new Promise((resoudre) => {
    const img = new Image();
    const fini = () => { faits++; if (surAvancee) surAvancee(faits / liste.length); resoudre(); };
    img.onload = () => { images.set(f, img); fini(); };
    img.onerror = fini;                // une pièce manquante ne bloque pas la partie
    img.src = BASE + 'sprites/' + f;
  })));
}

// ── Teinture ──────────────────────────────────────────────────────────────
const teintes = new Map();

// ── La densité de trame ───────────────────────────────────────────────────
//
// La scène se PENSE en 240 × 240, mais elle s'AFFICHE plus grande : trois fois
// sur un bureau, dpr compris sur un téléphone. Les dessins sont des SVG — ils
// savent être nets à toutes les tailles — mais les caches de rendre() étaient
// tramés à l'échelle logique, puis étirés par le navigateur : c'est ce qui
// rendait le jeu « pixellisé et flou » sur grand écran, et de moins en moins
// en rétrécissant la fenêtre. Les caches se trament donc à DENSITE pixels
// physiques par unité de scène, et se REPOSENT à leur taille logique (lw/lh).
//
// Quatre au plus : au-delà l'œil ne suit plus, et la teinture au pixel
// (teinter) paierait le carré de la densité pour rien.
let DENSITE = 1;

function poserDensite(d) {
  const v = Math.max(1, Math.min(4, Math.ceil(Number(d) || 1)));
  if (v === DENSITE) return DENSITE;
  DENSITE = v;
  // Les caches sont tramés à l'ancienne densité : tout est à refaire. Les
  // clés n'ont pas besoin de porter la densité, puisqu'on vide au changement.
  teintes.clear();
  peintes.clear();
  return DENSITE;
}

// ── Où se pose un dessin ──────────────────────────────────────────────────
//
// Les dessins ne partagent pas tous la même origine, et la différence vient du
// jeu, pas de l'extraction.
//
// Le jeton est deux clips : `token` (#41) porte le contour, et il place son
// clip intérieur (#32) en 50,50 — l'art de #32 est donc centré sur son propre
// zéro. Aplatis, les dix-sept états occupent exactement 0..100 : la CASE. Les
// autres éléments du plateau (pierre, cellule, bombe) suivent la même règle.
//
// Mais Token.mt accroche la perle et l'étoile DANS le clip intérieur :
//
//     bm = Std.attachMC( Std.cast(skin).skin, "mcBlackMarble", 5 )
//
// leur zéro est donc le CENTRE de la case, pas son coin. Sans ce décalage
// elles se posaient au coin haut-gauche, à cheval sur la case d'à côté.
//
// Enfin, un dessin peut légitimement déborder de sa case — le halo de l'objet
// s'étend de -30 à 130. Flash ne coupait rien ; on rend donc dans un canevas à
// la taille du dessin, et on rend aussi le décalage à appliquer.
const ANCRE_CENTRE = new Set(['marble', 'star']);

// Les habitants du plateau ne sont pas à la même échelle que ses cases.
// Element.mt les met à l'échelle de la case :
//
//     setScale(game.ts)   →   skin._xscale = skin._yscale = 16
//
// donc leurs 100 unités valent 16 px. L'impy, lui, est accroché sans échelle
// (Imp.mt : `dm.attach("imp", …)`), et son dessin est déjà en pixels : 20 × 24,
// une case et demie. Le réduire à 100 unités le rendrait minuscule.
// Le portrait et son cadre, eux, sont dessinés sur cent unités comme le reste :
// inter.Face les met à l'échelle (`_xscale = height`), donc ils suivent la règle
// commune. Ne restent en pixels que les dessins accrochés SANS échelle.
const ECHELLE_PIXEL = new Set(['imp', 'coeur', 'mana', 'fee']);

// Token.updateSkin : `Mc.setColor(downcast(skin).skin, …)` — la couleur ne
// touche que la PEAU du jeton (le clip `skin`, et son enfant sur l'armure).
// Le rebord anonyme posé au-dessus — le liseré clair des billes — reste tel
// quel : c'est lui qui les fait briller. Teindre tout le canevas éteignait
// ce reflet, et les billes paraissaient plates.
function partiesJeton(couleur) {
  return { skin: couleur, 'skin.d': couleur };
}

// Mc.setPic : la fée n'a pas une couleur mais trois, et chaque morceau du
// portrait sait laquelle lui revient.
//
//     setColor( pic.f.k0/k1/k2,        skin.col1 )   les cheveux
//     setColor( pic.f.o0.p/o1.p/cloth, skin.col2 )   les yeux et la robe
//     setColor( pic.f.w0/w1,           skin.col3 )   les ailes
//
// Sans ça, toutes les fées se ressemblent — or c'est leur apparence unique qui
// fait qu'on s'y attache.
// `prefixe` sert quand le portrait n'est pas seul mais imbriqué dans un
// panneau : dans invFace, les mêmes morceaux s'appellent « pic.f.k0 ».
function partiesDeFee(couleurs, prefixe) {
  const p = prefixe || '';
  const t = {};
  for (const n of ['f.k0', 'f.k1', 'f.k2']) t[p + n] = couleurs[0];
  for (const n of ['f.o0.p', 'f.o1.p', 'f.cloth']) t[p + n] = couleurs[1];
  for (const n of ['f.w0', 'f.w1']) t[p + n] = couleurs[2];
  return t;
}

// CXFORMWITHALPHA : sortie = source × mult / 256 + add, par canal. C'est la
// transformation que Flash a POSÉE dans le fichier, à ne pas confondre avec
// celle que le jeu applique à l'exécution (teinter).
function transformer(g, x, y, l, h, cx) {
  if (l <= 0 || h <= 0) return;
  const d = g.getImageData(x, y, l, h);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    px[i] = Math.max(0, Math.min(255, px[i] * cx[0] / 256 + cx[4]));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1] * cx[1] / 256 + cx[5]));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2] * cx[2] / 256 + cx[6]));
    px[i + 3] = Math.max(0, Math.min(255, px[i + 3] * cx[3] / 256 + cx[7]));
  }
  g.putImageData(d, x, y);
}

// Mc.setPercentColor : sortie = source × (100-prc)/100 + (prc/100) × couleur.
function fondre(g, x, y, l, h, prc, couleur) {
  if (l <= 0 || h <= 0) return;
  const k = Math.max(0, Math.min(100, prc)) / 100;
  const d = g.getImageData(x, y, l, h);
  const px = d.data;
  const cr = ((couleur >> 16) & 0xFF) * k;
  const cv = ((couleur >> 8) & 0xFF) * k;
  const cb = (couleur & 0xFF) * k;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    px[i] = Math.max(0, Math.min(255, px[i] * (1 - k) + cr));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1] * (1 - k) + cv));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2] * (1 - k) + cb));
  }
  g.putImageData(d, x, y);
}

// Applique la teinte de Flash à une zone de canevas.
// Mc.setColor + modColor(1, ajout) : un décalage additif, borné. L'ajout vaut
// 25 par défaut (l'éclat des jetons) ; la perle et l'étoile, attachées DANS le
// clip teinté et éclaircies en plus (bmEnlight, +100), montent à 125.
function teinter(g, x, y, l, h, couleur, ajout) {
  if (l <= 0 || h <= 0) return;
  const a = 255 - ((ajout === undefined) ? 25 : ajout);
  const d = g.getImageData(x, y, l, h);
  const px = d.data;
  const dr = ((couleur >> 16) & 0xFF) - a;
  const dv = ((couleur >> 8) & 0xFF) - a;
  const db = (couleur & 0xFF) - a;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    px[i] = Math.max(0, Math.min(255, px[i] + dr));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + dv));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + db));
  }
  g.putImageData(d, x, y);
}

// ── Le dessin VIF ─────────────────────────────────────────────────────────
//
// `rendre` met en cache un dessin fini : parfait pour une bille, impossible
// pour une particule, qui tourne et grandit à chaque image. Ce qui vole se
// dessine donc directement, avec sa matrice — et ce qui coûte cher, la teinte,
// se met en cache une fois par (fichier, couleur) au lieu d'une fois par image.
const peintes = new Map();
const PAUSE_CONSIGNE = 'Appuyez sur P pour continuer';   // la bande sous « Pause » (minipixiz.pause.consigne)
// Au doigt il n'y a pas de P : le bouton pause de la page, ou le plateau
// lui-même, lèvent la pause (voir brancherCommandes et brancherToucher).
const PAUSE_CONSIGNE_TACTILE = 'Touchez l\'écran pour continuer';   // minipixiz.pause.consigneTactile
/*
 * LE VOILE DE PAUSE. Le jeu d'origine (Manager.setPause) teint la scène vers la
 * lavande 0x938DC3, jusqu'à 90 % : un aplat clair sur tout l'écran, qui
 * éblouissait. L'Arbre creux l'a quitté le premier (novembre 2026 : « l'idée
 * est de voir à travers ») ; les joueurs l'ont demandé aussi pour la forêt, et
 * il vaut maintenant partout.
 *
 * Un violet de nuit, à 55 % : la pause laisse regarder la grille figée, et
 * c'est accepté. Le plateau reste net — chaque bille garde sa couleur et sa
 * forme, la colonne des pièces à venir se lit — à un peu moins de la moitié de
 * son éclat. En chiffres (clarté L*) :
 *   · chacune des huit couleurs de bille se détache du creux noir du tronc
 *     d'au moins 18 points, contre 7 sous la lavande ;
 *   · le blanc le plus vif retombe à 53, sous l'aplat lavande (65) ;
 *   · « Pause » et sa consigne, en blanc, gardent au moins 4:1 de contraste
 *     sur ce que le plateau a de plus clair (3:1 suffit à un texte de cette
 *     taille). À 40 %, ce contraste tombait à 2,5:1 ; à 65 %, les billes
 *     violettes se détachaient à peine du creux du tronc (14 points).
 *
 * Le fondu d'entrée est celui d'origine, à l'échelle de ce plafond (`max`) :
 * la moitié à la première image, les trois quarts à la deuxième.
 */
const VOILE_PAUSE = { r: 24, g: 20, b: 42, max: 55 };
const SUPER = 4;                       // le rendu tramé est fait plus grand que
                                       // nature : la matrice l'agrandit souvent

function imagePeinte(fichier, couleur, melange, cx) {
  const cle = fichier + '/' + couleur + '/'
    + (melange ? Math.round(melange.prc / 5) * 5 + ',' + melange.couleur : '')
    + (cx ? '/' + cx.join(',') : '');
  const deja = peintes.get(cle);
  if (deja) return deja;
  const img = images.get(fichier);
  if (!img) return null;
  const l = Math.max(1, Math.ceil((img.naturalWidth || img.width || 1) * SUPER));
  const h = Math.max(1, Math.ceil((img.naturalHeight || img.height || 1) * SUPER));
  const c = document.createElement('canvas');
  c.width = l; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, l, h);
  if (cx) transformer(g, 0, 0, l, h, cx);
  if (couleur !== undefined && couleur !== null) teinter(g, 0, 0, l, h, couleur);
  if (melange && melange.prc > 0) fondre(g, 0, 0, l, h, melange.prc, melange.couleur);
  peintes.set(cle, c);
  return c;
}

// La silhouette d'un fichier peint : la même découpe, remplie de la couleur du
// voile. Une par (fichier, teinte, couleur) — le fondu qui s'anime n'invente
// plus de canevas.
function silhouettePeinte(fichier, teinte, cx, couleur) {
  const cle = fichier + '/' + teinte + '/' + (cx ? cx.join(',') : '') + '/sil' + couleur;
  const deja = peintes.get(cle);
  if (deja) return deja;
  const base = (teinte === undefined || teinte === null) && !cx
    ? images.get(fichier) : imagePeinte(fichier, teinte, null, cx);
  if (!base) return null;
  const l = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
  const c = document.createElement('canvas');
  c.width = l; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(base, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#' + ('00000' + (couleur >>> 0).toString(16)).slice(-6);
  g.fillRect(0, 0, l, h);
  peintes.set(cle, c);
  return c;
}

// Une déformation posée sur un clip INTERMÉDIAIRE : elle tourne et met à
// l'échelle autour de l'origine de ce clip, exprimée dans le repère de la pièce
// qu'on dessine. C'est ainsi que Flash anime une aile — le battement est sur
// `w0.w`, pas sur le dessin lui-même.
function appliquerDeform(ctx, t) {
  ctx.translate(t.p[0], t.p[1]);
  if (t.r) ctx.rotate(t.r * Math.PI / 180);
  if (t.sx !== 1 || t.sy !== 1) ctx.scale(t.sx, t.sy);
  ctx.translate(-t.p[0], -t.p[1]);
}

/**
 * Dessine un état de sprite tel quel, à l'échelle et à l'angle demandés.
 *
 * `o` : { x, y, sx, sy, rot, alpha, couleur, parties, melange, deform }
 * — sx/sy/alpha en pourcentage, rot en degrés, comme dans Flash.
 */
function poserVif(ctx, sprite, frame, o) {
  if (!sprite || !sprite.etats.length) return;
  let etat = sprite.etats.find((e) => e.frame === frame);
  if (!etat) {
    // Un clip qu'on fait JOUER déroule ses images ; s'il en manque une, on
    // prend la dernière avant elle plutôt que de sauter au début.
    for (const e of sprite.etats) if (e.frame <= frame) etat = e;
    if (!etat) etat = sprite.etats[0];
  }
  const sx = (o.sx === undefined ? 100 : o.sx) / 100;
  const sy = (o.sy === undefined ? 100 : o.sy) / 100;
  if (sx === 0 || sy === 0) return;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.rot) ctx.rotate(o.rot * Math.PI / 180);
  ctx.scale(sx, sy);
  if (o.alpha !== undefined && o.alpha < 100) ctx.globalAlpha *= Math.max(0, o.alpha / 100);
  for (const p of etat.pieces) {
    let teinte = o.couleur;
    if (o.parties && p.nom !== undefined && o.parties[p.nom] !== undefined) {
      teinte = o.parties[p.nom];
    }
    const brut = (teinte === undefined || teinte === null) && !p.cx;
    const img = brut ? images.get(p.fichier) : imagePeinte(p.fichier, teinte, null, p.cx);
    if (!img) continue;
    // Le mélange animé (le fondu d'une particule vers sa fadeCouleur) se pose
    // en VOILE — la silhouette de la couleur à l'alpha du pourcentage — au
    // lieu d'être cuit dans un canevas neuf à chaque pas. Même remède que
    // rendre() : c'est ce qui rendait les explosions coûteuses.
    const voile = (o.melange && o.melange.prc > 0)
      ? silhouettePeinte(p.fichier, teinte, p.cx, o.melange.couleur) : null;
    const k = voile ? Math.min(100, o.melange.prc) / 100 : 0;
    const d = o.deform ? o.deform(p.nom) : null;
    ctx.save();
    if (p.m && p.vb) {
      ctx.transform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4], p.m[5]);
      if (d) for (const t of d) appliquerDeform(ctx, t);
      ctx.drawImage(img, p.vb[0], p.vb[1], p.vb[2], p.vb[3]);
      if (voile) {
        const a = ctx.globalAlpha;
        ctx.globalAlpha = a * k;
        ctx.drawImage(voile, p.vb[0], p.vb[1], p.vb[2], p.vb[3]);
        ctx.globalAlpha = a;
      }
    } else {
      ctx.drawImage(img, p.x, p.y, p.w, p.h);
      if (voile) {
        const a = ctx.globalAlpha;
        ctx.globalAlpha = a * k;
        ctx.drawImage(voile, p.x, p.y, p.w, p.h);
        ctx.globalAlpha = a;
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

// ── La fée et l'impy, en vol ──────────────────────────────────────────────
//
// Leurs deux clips ont exactement la même charpente : deux ailes en trois
// niveaux (w0 → w → w) et un corps en trois morceaux. Les nombres ci-dessous
// sont l'ORIGINE de chaque clip intermédiaire, lue dans root.swf et exprimée
// dans le repère du dessin qu'elle porte : c'est le point autour duquel
// People.moveWings fait battre et pencher.
//
// Les placements du fichier sont en TWIPS ; les pièces extraites, en pixels.
// D'où la division par vingt — sans elle, tourner la tête l'enverrait à cinq
// pixels du corps.
const TWIP = 1 / 20;
const pv = (x, y) => [x * TWIP, y * TWIP];
const PIVOT_AILE_W = pv(0, 0);         // w0.w — le battement
const PIVOT_AILE = pv(-5, 0);          // w0   — la perspective
const PIVOT_CORPS = {
  'body.corps': pv(0, 11), 'body.corps.m': pv(2, -10), 'body.corps.col': pv(-12, -98),
  'body.epaule': pv(-4, 18), 'body.epaule.m': pv(-1, 44), 'body.epaule.col': pv(-11, 3),
  'body.tete': pv(9, 115), 'body.tete.kami': pv(9, 117), 'body.tete.col': pv(9, 124),
};

// People.moveWings, traduit en gestes de dessin.
function deformationsDeVol(pe) {
  const a = pe.aile;
  return (nom) => {
    if (nom === 'w0.w.w' || nom === 'w1.w.w') {
      const sens = (nom === 'w0.w.w') ? 1 : -1;
      return [
        { p: PIVOT_AILE, sx: Math.abs(100 + sens * a.ecart) / 100, sy: 1, r: 0 },
        { p: PIVOT_AILE_W, sx: 1, sy: 1, r: a.rot },
        { p: PIVOT_AILE_W, sx: a.xs / 100, sy: (100 - 80 * a.yi) / 100, r: 0 },
      ];
    }
    const piv = PIVOT_CORPS[nom];
    return piv ? [{ p: piv, sx: 1, sy: 1, r: pe.penchePart }] : null;
  };
}

// Faerie.setColor : les cheveux, la robe, les ailes — trois couleurs tirées de
// la fiche, et c'est ce qui fait qu'on reconnaît SA fée du premier coup d'œil.
function partiesDeCorps(couleurs) {
  return {
    'body.tete.kami': couleurs[0],
    'body.corps.m': couleurs[1],
    'body.epaule.m': couleurs[1],
    'w0.w.w': couleurs[2],
    'w1.w.w': couleurs[2],
  };
}

// Imp.setSkin : la peau puis les ailes, selon le rang (Cs.impColorList).
function partiesDImpy(couleurs) {
  return {
    'body.tete.col': couleurs[0],
    'body.corps.col': couleurs[0],
    'body.epaule.col': couleurs[0],
    'w0.w.w': couleurs[1],
    'w1.w.w': couleurs[1],
  };
}

/**
 * Rend un état de sprite pour une case de `taille` px.
 *
 * `couleur` non définie = le dessin d'origine, en gris. Un nombre teinte avec
 * l'éclat des jetons (+25) ; `{ col, ajout }` règle l'éclat — la perle et
 * l'étoile, éclaircies en plus par bmEnlight, passent par là.
 * `parties` associe un chemin de clip nommé à une couleur — c'est ce que fait
 * Mc.setPic pour la fée, qui n'a pas une teinte mais trois.
 *
 * Renvoie { c, dx, dy } : le canevas, et où le poser depuis le coin de la case.
 */
function rendre(sprite, frame, taille, couleur, parties, tranche, rotations, melange) {
  // Ce qui tourne SANS CESSE (`rotations.vif` : les ailes du moulin) ne se met
  // pas en cache angle par angle — il s'en gardait un canevas par image, pour
  // toujours. Un seul canevas, redessiné à chaque fois.
  const vif = !!(rotations && rotations.vif);
  const cleRot = rotations ? '/' + (vif ? 'vif' : JSON.stringify(rotations)) : '';
  // Un MÉLANGE (setPercentColor) qui s'anime — le blanchiment des billes à la
  // destruction monte de 0 à 100 en dix images — frappait le cache une fois
  // par pas : chaque pas fabriquait un canevas neuf et repassait tous les
  // pixels (fondre). C'était LE petit accroc senti à chaque cascade. On ne
  // cuit plus le mélange dans le dessin : on rend la BASE (en cache, une
  // fois), une SILHOUETTE de la couleur (en cache, une fois), et le fondu
  // devient un simple drawImage à alpha — mathématiquement le même résultat,
  // sortie = source × (1−k) + couleur × k.
  if (melange && melange.prc > 0) {
    const base = rendre(sprite, frame, taille, couleur, parties, tranche, rotations, null);
    const cleSil = sprite.nom + '/' + frame + '/' + taille + '/'
      + ((couleur && typeof couleur === 'object') ? couleur.col : couleur)
      + (parties ? '/' + JSON.stringify(parties) : '')
      + (tranche ? '/' + tranche : '')
      + cleRot
      + '/sil' + melange.couleur;
    let sil = teintes.get(cleSil);
    if (!sil || vif) {
      const c = sil ? sil.c : document.createElement('canvas');
      c.width = base.c.width; c.height = base.c.height;
      const g = c.getContext('2d');
      g.drawImage(base.c, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#' + ('00000' + (melange.couleur >>> 0).toString(16)).slice(-6);
      g.fillRect(0, 0, c.width, c.height);
      sil = { c, dx: base.dx, dy: base.dy };
      teintes.set(cleSil, sil);
    }
    return { c: base.c, dx: base.dx, dy: base.dy, lw: base.lw, lh: base.lh,
      voile: { c: sil.c, alpha: Math.min(100, melange.prc) / 100 } };
  }
  const colNum = (couleur && typeof couleur === 'object') ? couleur.col : couleur;
  const colAjout = (couleur && typeof couleur === 'object') ? couleur.ajout : undefined;
  const cle = sprite.nom + '/' + frame + '/' + taille + '/'
    + (colNum === undefined ? 'gris' : colNum + (colAjout !== undefined ? '+' + colAjout : ''))
    + (parties ? '/' + JSON.stringify(parties) : '')
    + (tranche ? '/' + tranche : '')
    + cleRot;
  const dejaLa = teintes.get(cle);
  if (dejaLa && !vif) return dejaLa;

  const complet = sprite.etats.find((e) => e.frame === frame) || sprite.etats[0];
  let etat = complet;

  // Une TRANCHE coupe le dessin en deux au clip nommé, pour qu'on puisse
  // glisser quelque chose entre les deux — c'est ainsi que le jeu pose le
  // portrait de la fée : `Std.attachMC(skin.cadre.pic, "picFace", 10)`. Le fond
  // et le passe-partout du cadre sont SOUS le portrait, le liseré est DESSUS ;
  // tout dessiner d'un bloc cacherait la fée derrière le passe-partout.
  //
  //   '<pic'  les pièces d'avant
  //   'pic'   les pièces jusqu'à `pic` incluse
  //   '>pic'  celles d'après
  //
  // Le cadre du canevas reste celui du dessin ENTIER : les deux moitiés doivent
  // se superposer exactement.
  if (tranche && complet) {
    const signe = tranche.charAt(0);
    const apres = signe === '>';
    const avant = signe === '<';
    const nom = (apres || avant) ? tranche.slice(1) : tranche;
    // Le nom est un CHEMIN de clips ("cadre.pic") : on accepte le suffixe, pour
    // que l'appelant n'ait pas à connaître toute la hiérarchie — et le PRÉFIXE,
    // parce qu'un clip dont on veut la place peut n'apparaître que par ses
    // enfants (le portrait de l'inventaire ne pose que des « pic.f… »).
    const vise = (p) => p.nom && (p.nom === nom
      || p.nom.slice(-(nom.length + 1)) === '.' + nom
      || p.nom.indexOf(nom + '.') === 0
      || p.nom.indexOf('.' + nom + '.') >= 0);
    const premier = complet.pieces.findIndex(vise);
    let dernier = -1;
    for (let i = complet.pieces.length - 1; i >= 0; i--) {
      if (vise(complet.pieces[i])) { dernier = i; break; }
    }
    const morceaux = (premier < 0) ? ((apres || avant) ? [] : complet.pieces)
      : apres ? complet.pieces.slice(dernier + 1)
        : avant ? complet.pieces.slice(0, premier)
          : complet.pieces.slice(0, dernier + 1);
    etat = { frame: complet.frame, pieces: morceaux, masques: complet.masques,
      masquesPartiels: complet.masquesPartiels };
  }
  const k = ECHELLE_PIXEL.has(sprite.cle) ? 1 : taille / 100;
  // Le cache se trame à la densité de l'écran (voir poserDensite) : `k` reste
  // l'échelle LOGIQUE du dessin, `kd` son échelle en pixels physiques. Le
  // rendu déclare ses cotes logiques (dx/dy/lw/lh) — c'est à elles que
  // poserRendu le repose, et le navigateur n'a plus rien à étirer.
  const kd = k * DENSITE;
  const zero = ANCRE_CENTRE.has(sprite.cle) ? 50 : 0;
  const masques = (etat && etat.masques) || [];

  // Le cadre du dessin, dans le repère de la case. Un masque RÉTRÉCIT le
  // dessin : rien ne dépasse de la découpe, ce n'est donc pas la peine de
  // préparer un canevas plus grand.
  let x0 = 0, y0 = 0, x1 = 100, y1 = 100;
  if (complet && complet.pieces.length) {
    x0 = y0 = Infinity; x1 = y1 = -Infinity;
    for (const p of complet.pieces) {
      x0 = Math.min(x0, p.x + zero); y0 = Math.min(y0, p.y + zero);
      x1 = Math.max(x1, p.x + zero + p.w); y1 = Math.max(y1, p.y + zero + p.h);
      // Une pièce qui tourne balaie tout un disque : de quoi la loger à tout
      // angle, sans en rogner le bout.
      if (vif && p.m && p.vb && rotations[p.nom] !== undefined) {
        const [a, b, e, d, px, py] = p.m, v = p.vb;
        const rayon = Math.hypot(Math.max(Math.abs(v[0]), Math.abs(v[0] + v[2])),
          Math.max(Math.abs(v[1]), Math.abs(v[1] + v[3])));
        const rx = rayon * Math.hypot(a, e), ry = rayon * Math.hypot(b, d);
        x0 = Math.min(x0, px + zero - rx); y0 = Math.min(y0, py + zero - ry);
        x1 = Math.max(x1, px + zero + rx); y1 = Math.max(y1, py + zero + ry);
      }
    }
    for (const m of masques) {
      x0 = Math.max(x0, m.x + zero); y0 = Math.max(y0, m.y + zero);
      x1 = Math.min(x1, m.x + zero + m.w); y1 = Math.min(y1, m.y + zero + m.h);
    }
  }
  const dx = Math.floor(x0 * kd), dy = Math.floor(y0 * kd);
  const l = Math.max(1, Math.ceil(x1 * kd) - dx), h = Math.max(1, Math.ceil(y1 * kd) - dy);

  const c = dejaLa ? dejaLa.c : document.createElement('canvas');
  c.width = l;
  c.height = h;
  const g = c.getContext('2d');
  if (etat) {
    // Poser une pièce : la matrice du placement, mise à l'échelle de la case.
    // C'est elle qui retourne les ailes et étire les cadres — un simple coin
    // plus une taille perdrait les deux.
    const poser = (dest, p, img) => {
      const m = p.m, vb = p.vb;
      dest.save();
      if (m && vb) {
        dest.setTransform(m[0] * kd, m[1] * kd, m[2] * kd, m[3] * kd,
          (m[4] + zero) * kd - dx, (m[5] + zero) * kd - dy);
        // Une ROTATION vive, autour du point d'accroche de la pièce. Le jeu s'en
        // sert pour les deux aiguilles des cadrans de faim et de moral :
        //     mc.h0.h._rotation = 180 + ($hunger/20)*180
        // Elles ne sont pas dessinées penchées, elles TOURNENT.
        const a = rotations && p.nom ? rotations[p.nom] : undefined;
        if (a !== undefined) {
          // Le point d'accroche EST l'origine du dessin : la matrice l'a déjà
          // posé à sa place (m[4], m[5]). S'en décaler encore faisait tourner
          // les ailes du moulin autour d'un point à côté de leur axe.
          dest.rotate(a * Math.PI / 180);
        }
        dest.drawImage(img, vb[0], vb[1], vb[2], vb[3]);
      } else {
        dest.drawImage(img, (p.x + zero) * kd - dx, (p.y + zero) * kd - dy, p.w * kd, p.h * kd);
      }
      dest.restore();
    };

    // Un masque PARTIEL ne découpe qu'une tranche du dessin — la sienne. Le
    // médaillon du panneau de l'inventaire s'arrête au portrait ; le fond du
    // panneau, ses deux boutons et sa pastille de niveau vivent au-dessus de lui
    // et doivent rester entiers. Le pousser en fenêtre du canevas, comme un
    // masque qui prend tout, rognait le panneau à son médaillon.
    //
    // Et c'est bien le DESSIN du masque qui découpe, pas son cadre : celui du
    // médaillon est un disque, s'en tenir à son carré laisserait dépasser les
    // quatre coins du portrait.
    const partiels = new Map();
    for (const m of (etat.masquesPartiels || [])) partiels.set(m.num, m);
    const decouper = (dest, m) => {
      const img = images.get(m.fichier);
      dest.globalCompositeOperation = 'destination-in';
      if (img) poser(dest, m, img);
      else {
        dest.setTransform(1, 0, 0, 1, 0, 0);
        dest.fillStyle = '#000';
        dest.fillRect((m.x + zero) * kd - dx, (m.y + zero) * kd - dy, m.w * kd, m.h * kd);
      }
      dest.globalCompositeOperation = 'source-over';
    };

    for (const p of etat.pieces) {
      const img = images.get(p.fichier);
      if (!img) continue;
      const t = (parties && p.nom !== undefined) ? parties[p.nom] : undefined;
      const coupe = p.msq ? partiels.get(p.msq) : null;
      if (t === undefined && !p.cx && !coupe) { poser(g, p, img); continue; }
      // Une pièce teintée se dessine SEULE sur un calque, se teinte là — où
      // elle est la seule à porter des pixels opaques — puis se colle. Teinter
      // son rectangle sur le dessin commun repeindrait ce qu'il y a dessous :
      // la chevelure de la fée couvre presque tout son portrait, et sa couleur
      // aurait débordé sur le visage. Le même calque sert de plan de découpe.
      const calque = document.createElement('canvas');
      calque.width = l; calque.height = h;
      const gc = calque.getContext('2d');
      poser(gc, p, img);
      if (coupe) decouper(gc, coupe);
      // La transformation de couleur du fichier d'abord — c'est celle que Flash
      // avait déjà appliquée — puis la teinte demandée par le jeu.
      if (p.cx) transformer(gc, 0, 0, l, h, p.cx);
      if (t !== undefined) teinter(gc, 0, 0, l, h, t);
      g.drawImage(calque, 0, 0);
    }
  }
  if (colNum !== undefined) teinter(g, 0, 0, l, h, colNum, colAjout);
  // Cotes LOGIQUES du rendu : le canevas est tramé DENSITE fois plus grand,
  // il se repose à lw × lh — voir poserDensite.
  const rendu = { c, dx: dx / DENSITE, dy: dy / DENSITE, lw: l / DENSITE, lh: h / DENSITE };
  teintes.set(cle, rendu);
  return rendu;
}

// Pose un rendu à la case (x, y), en pixels logiques : le canevas du cache est
// tramé plus dense (poserDensite), il reprend ici sa taille déclarée. Le VOILE
// — le fondu vers une couleur (setPercentColor) — se pose par-dessus, à
// l'alpha du pourcentage.
function poserRendu(ctx, r, x, y) {
  ctx.drawImage(r.c, x + r.dx, y + r.dy, r.lw, r.lh);
  if (r.voile) {
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * r.voile.alpha;
    ctx.drawImage(r.voile.c, x + r.dx, y + r.dy, r.lw, r.lh);
    ctx.globalAlpha = a;
  }
}

/*
 * L'ÉTOILE de `slotMask` (forme 1208 du SWF), relevée telle quelle.
 *
 * Une étoile à cinq branches aux sommets arrondis, pointe en haut, décrite
 * autour de son point d'ancrage — celui que `fadeSlot` pose au centre de la
 * scène. Ses coordonnées sont celles de l'échelle 100 %, où elle déborde
 * largement d'une scène de 240 : c'est voulu, le masque grandit jusqu'à
 * 113 % avant d'être retiré.
 */
const ETOILE = `M 17.7 -298.05 Q 25.55 -292.3 28.55 -283.05 L 80.6 -122.9
  L 248.95 -122.9 Q 258.6 -122.9 266.5 -117.15 Q 274.4 -111.45 277.45 -102.15
  Q 280.5 -92.9 277.5 -83.65 Q 274.45 -74.45 266.6 -68.6 L 130.4 30.35
  L 182.45 190.5 Q 185.45 199.75 182.45 209 Q 179.4 218.25 171.55 224
  Q 163.65 229.75 153.95 229.75 Q 144.25 229.75 136.3 224.05 L 0 125.05
  L -136.2 224.05 Q -144.2 229.8 -153.9 229.8 Q -163.6 229.75 -171.5 224
  Q -179.4 218.25 -182.4 209 Q -185.4 199.75 -182.35 190.5 L -130.35 30.35
  L -266.55 -68.6 Q -274.45 -74.45 -277.45 -83.65 Q -280.5 -92.9 -277.45 -102.15
  Q -274.4 -111.45 -266.5 -117.15 Q -258.6 -122.9 -248.95 -122.9 L -80.55 -122.9
  L -28.5 -283.05 Q -25.5 -292.3 -17.6 -298.05 Q -9.75 -303.8 0.05 -303.8
  Q 9.8 -303.8 17.7 -298.05 Z`;

// Le tracé, une fois pour toutes : [type, …nombres].
const ETOILE_TRAITS = (() => {
  const jetons = ETOILE.trim().split(/[\s,]+/);
  const traits = [];
  for (let i = 0; i < jetons.length;) {
    const t = jetons[i++];
    if (t === 'Z') { traits.push(['Z']); continue; }
    const n = t === 'Q' ? 4 : 2;
    const v = [];
    for (let k = 0; k < n; k++) v.push(parseFloat(jetons[i++]));
    traits.push([t, ...v]);
  }
  return traits;
})();

function tracerEtoile(g, cx, cy, k) {
  g.beginPath();
  for (const t of ETOILE_TRAITS) {
    if (t[0] === 'M') g.moveTo(cx + t[1] * k, cy + t[2] * k);
    else if (t[0] === 'L') g.lineTo(cx + t[1] * k, cy + t[2] * k);
    else if (t[0] === 'Q') {
      g.quadraticCurveTo(cx + t[1] * k, cy + t[2] * k, cx + t[3] * k, cy + t[4] * k);
    } else g.closePath();
  }
}

/**
 * Manager.fadeSlot — l'IRIS, la transition du jeu : le nouvel écran se révèle
 * dans une ÉTOILE qui grandit depuis le point touché et glisse vers le centre,
 * bordée d'un halo lui aussi en étoile. `checkFade` : prc += 0,2 par image puis
 * ×1,2 — vingt-quatre images, six dixièmes de seconde.
 *
 * On photographie l'ANCIEN écran, on le pose sur le nouveau, et on y perce le
 * trou qui grandit. Passé cent pour cent, le masque est retiré d'un coup : les
 * derniers coins d'ancien écran, entre les branches, disparaissent d'un bloc —
 * c'est ce que fait le jeu d'origine, `removeMovieClip` sans fondu.
 *
 * Le halo est `slotMaskLight` : la MÊME étoile deux fois, sous le nouvel écran,
 * donc visible seulement en débordement — blanche pleine à 1,109 fois le
 * masque, blanche à moitié transparente à 1,213 fois.
 */
class Iris {
  constructor(source, x, y) {
    // La photographie garde la TAILLE RÉELLE de l'écran source (tramé plus
    // dense que 240 depuis poserDensite) : la réduire à 240 rendait l'ancien
    // écran flou pendant les six dixièmes de seconde de la transition.
    this.d = Math.max(1, ((source && source.width) || SCENE) / SCENE);
    this.img = document.createElement('canvas');
    this.img.width = SCENE * this.d;
    this.img.height = SCENE * this.d;
    this.img.getContext('2d').drawImage(source, 0, 0, SCENE * this.d, SCENE * this.d);
    this.tampon = document.createElement('canvas');
    this.tampon.width = SCENE * this.d;
    this.tampon.height = SCENE * this.d;
    this.prc = 0;
    this.x = (x === undefined || x === null) ? SCENE / 2 : x;
    this.y = (y === undefined || y === null) ? SCENE / 2 : y;
  }

  /** Dessine une image de la transition ; rend faux quand elle est finie. */
  dessiner(ctx, tmod) {
    this.prc += 0.2 * tmod;
    this.prc *= Math.pow(1.2, tmod);
    // `mask._x = 120·c + x0·(1−c)` : l'étoile part du point touché et glisse
    // vers le centre à mesure qu'elle grandit.
    const c = this.prc / 100;
    const cx = SCENE / 2 * c + this.x * (1 - c);
    const cy = SCENE / 2 * c + this.y * (1 - c);
    const k = Math.max(0, c);
    const g = this.tampon.getContext('2d');
    // Le tampon est à la densité de la photo : on y travaille en coordonnées
    // logiques (240) sous cette base, l'étoile et le halo restent nets.
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, SCENE, SCENE);
    g.drawImage(this.img, 0, 0, SCENE, SCENE);
    // Le halo, sur l'ancien écran : la grande étoile à demi transparente, puis
    // la moyenne, pleine. Le trou percé juste après en découpera le cœur.
    if (k > 0.01) {
      g.fillStyle = 'rgba(255,255,255,0.5)';
      tracerEtoile(g, cx, cy, k * 1.213);
      g.fill();
      g.fillStyle = '#ffffff';
      tracerEtoile(g, cx, cy, k * 1.109);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      tracerEtoile(g, cx, cy, k);
      g.fill();
    }
    ctx.drawImage(this.tampon, 0, 0, SCENE, SCENE);
    // `if( fadePrc > 100 ) removeMovieClip()` — l'image de l'excès est bien
    // dessinée, puis tout s'efface d'un coup.
    return this.prc <= 100;
  }
}

// Le dessin de CETTE fée : celui du jeu, ou le même avec sa parure
// (accessoires.js). Sans ce module (les tests), celui du jeu.
function dessinDeFee(sprites, cle, fs) {
  const A = coffre.MinipixizAccessoires;
  return A ? A.dessinDe(sprites, cle, fs) : sprites[cle];
}

/**
 * Une fée ou un impy, peint sur n'importe quel canevas.
 *
 * Les deux partagent le même clip : ce n'est pas un scénario qui les anime,
 * c'est le code — l'inclinaison, le battement d'ailes, la déformation du vol,
 * la teinte de leurs trois couleurs. La clairière s'en sert aussi, pour la fée
 * qui suit le pointeur.
 */
function dessinerCreatureSur(ctx, s, pe) {
  const fee = !!pe.fi;
  const sprite = fee ? dessinDeFee(s, 'fee', pe.fi.fs) : s.imp;
  if (!sprite) return;
  // L'aura de charge : elle grandit avec la vitesse, et dit qu'un choc arrive.
  if (pe.charge > 0 && s.mcDashAura) {
    poserVif(ctx, s.mcDashAura, 1,
      { x: pe.x, y: pe.y, rot: pe.chargeAngle, alpha: pe.charge });
  }
  const couleurs = fee ? pe.apparence().couleurs : pe.couleurs;
  const parties = fee ? partiesDeCorps(couleurs) : partiesDImpy(couleurs);
  // POW_INVISIBILITY : elle ne se voit qu'à quarante pour cent, et les démons
  // la manquent d'autant.
  const invisible = fee && pe.fi.pouvoirs
    && pe.fi.pouvoirs[coffre.MinipixizCombat.POUVOIR.INVISIBILITE];
  poserVif(ctx, sprite, pe.spinSpeed !== null ? Math.min(24, pe.corps) : 1, {
    x: pe.x, y: pe.y, rot: pe.penche, alpha: invisible ? 40 : 100,
    parties, melange: pe.melange, deform: pe.spinSpeed !== null ? null : deformationsDeVol(pe),
  });
  /*
   * People.updateStatus — le panonceau au-dessus de la tête.
   *
   *     frame = null
   *     pour chaque i de status : si status[i], frame = i+1
   *     mcStatus.gotoAndStop(frame)
   *
   * Le DERNIER état vrai gagne, et les identifiants ne sont pas contigus :
   * silence 0, poison 1, puis moral 10, soin 11, engourdie 12, malade 13 — donc
   * les images 1, 2, 11, 12, 13, 14 de `mcPeopleStatus`. L'image 12 est la CROIX
   * ROUGE : `Slot.initCursor` appelle `showStatus()` sur la fée qui suit le
   * pointeur, et une fée sans cœur la porte dans la clairière comme au sac.
   *
   * Le portage avait les constantes et le dessin extrait, mais n'appelait ni ne
   * posait rien : une fée à bout de forces avait exactement l'air d'une fée en
   * pleine santé.
   */
  if (s.mcPeopleStatus && pe.statut) {
    let image = null;
    for (let i = 0; i < pe.statut.length; i++) if (pe.statut[i]) image = i + 1;
    if (image !== null) poserVif(ctx, s.mcPeopleStatus, image, { x: pe.x, y: pe.y });
  }
}

// Les particules d'un champ, sur n'importe quel canevas — la clairière a les
// siennes (la poussière d'étoiles que la fée sème en volant).
function dessinerPartsSur(ctx, s, liste) {
  for (const p of liste) {
    poserVif(ctx, s[p.lien], p.joue ? p.frame + Math.floor(p.age) : p.frame, {
      x: p.x, y: p.y, sx: p.sx, sy: p.sy, rot: p.rot, alpha: p.sa,
      couleur: p.couleur === null ? undefined : p.couleur, melange: p.melange,
    });
  }
}

// Coupe un texte aux espaces pour tenir dans une largeur — les champs du jeu
// enveloppent leurs phrases, le canevas ne sait pas le faire seul.
function decouperTexte(ctx, texte, largeur) {
  const lignes = [];
  for (const brut of String(texte).split('\n')) {
    let ligne = '';
    for (const mot of brut.split(' ')) {
      const essai = ligne ? ligne + ' ' + mot : mot;
      if (ctx.measureText(essai).width > largeur && ligne) {
        lignes.push(ligne);
        ligne = mot;
      } else {
        ligne = essai;
      }
    }
    lignes.push(ligne);
  }
  return lignes;
}

// ── Les liaisons d'un jeton (Group.draw) ──────────────────────────────────
// L'image dit à quels voisins DU MÊME GROUPE le jeton est relié : haut 1,
// droite 2, bas 4, gauche 8, plus un. C'est ce qui fait qu'un groupe se lit
// comme une seule tache et non comme quatre carrés.
const DIRS = [{ x: 0, y: -1, v: 1 }, { x: 1, y: 0, v: 2 }, { x: 0, y: 1, v: 4 }, { x: -1, y: 0, v: 8 }];

function imageJeton(jeu, e) {
  if (e.special === E.SPECIAL.ARMURE) return 20;
  if (!e.groupe) return 1;
  let frame = 1;
  for (const d of DIRS) {
    const v = jeu.element(e.px + d.x, e.py + d.y);
    if (v && v.groupe === e.groupe) frame += d.v;
  }
  return frame;
}

// ── Le mode daltonien ─────────────────────────────────────────────────────
// Deux réglages INDÉPENDANTS, au moulin (index.html) : les couleurs adaptées et
// les symboles. L'un, l'autre, les deux ou aucun. Propres à l'appareil.
//
// Une autre PALETTE pour les huit couleurs. Celle d'origine confond le jaune et
// le vert, le rouge et l'orange : vus par un daltonien, certains pions y sont
// presque identiques. Celle-ci est calculée : l'écart entre deux pions reste net
// pour les trois daltonies (protan, deutan, tritan) comme pour une vue
// ordinaire, et les premières couleurs, qu'on voit le plus, sont les plus
// éloignées (test/minipixizPauseFenetre.test.js refait la mesure).
//
// On remplace les valeurs DANS E.COULEURS : le plateau, la pièce, l'aperçu, les
// yeux, les éclats et les sorts y lisent tous leur teinte au moment de dessiner.
// Le moteur ne connaît que le RANG d'une couleur : ni la partie ni son rejeu ne
// changent.
const CLE_DALTONIEN = 'fp_minipixiz_daltonien';   // les couleurs adaptées
const CLE_SYMBOLES = 'fp_minipixiz_symboles';
// LE RELAIS FAVORI de la carte de la forêt : le niveau de la pancarte marquée
// d'une étoile, sur laquelle la carte s'ouvre. Rien, ou un relais qu'on n'a
// pas (encore) : elle s'ouvre sur le dernier gagné.
const CLE_RELAIS_FAVORI = 'fp_minipixiz_relais_favori';
function lireRelaisFavori() {
  try {
    const v = localStorage.getItem(CLE_RELAIS_FAVORI);
    return v === null || v === '' || !isFinite(Number(v)) ? null : Number(v);
  } catch (e) { return null; }
}
function ecrireRelaisFavori(niveau) {
  try {
    if (niveau === null) localStorage.removeItem(CLE_RELAIS_FAVORI);
    else localStorage.setItem(CLE_RELAIS_FAVORI, String(niveau));
  } catch (e) { /* mode privé : le temps de la visite */ }
}
// La carte de la forêt : la bande du bas (le champ « aller au niveau »), que
// les pancartes ne recouvrent pas, et l'étoile de chaque pancarte.
const CARTE_BANDE = 28;
// L'étoile est CELLE DU JEU, telle que l'inventaire la montre : son alvéole
// (`invPetiteCase`, image 2 — l'étoile en creux) et, sur le relais favori,
// l'étoile dorée dedans (`invEtoile`). Agrandies une fois et demie ; `ox, oy`
// ramènent le centre de l'alvéole sur le point voulu, `sx, sy` celui de
// l'étoile dans son alvéole (Inventory.initExtraDisplay : -2,85 ; -0,3).
const CARTE_ETOILE = { dx: 22, dy: 22, echelle: 150, ox: 2.95, oy: 0.25, sx: -2.85, sy: -0.3 };
function texteJeu(cle, fr) {
  const I = (typeof window !== 'undefined') && window.FPI18n;
  return I && I.T ? I.T(cle, fr) : fr;
}
const COULEURS_ORIGINE = E.COULEURS.slice();
const COULEURS_DALTONIEN = [0xCC4400, 0xEEEE66, 0x0044FF, 0x220088, 0x660000, 0x22AAEE, 0x00EEFF, 0xCCAA66];
function appliquerPalette(daltonien) {
  (daltonien ? COULEURS_DALTONIEN : COULEURS_ORIGINE).forEach((c, i) => { E.COULEURS[i] = c; });
}
function lireReglage(cle) {
  try { return localStorage.getItem(cle) === '1'; } catch (e) { return false; }
}
function ecrireReglage(cle, oui) {
  try { localStorage.setItem(cle, oui ? '1' : '0'); } catch (e) { /* mode privé : le temps de la partie */ }
}

// LES SYMBOLES : une forme par couleur, dans l'ordre de E.COULEURS. Ni étoile ni
// disque plein : l'étoile et la perle sont déjà des pions spéciaux. Chaque forme
// tient dans un carré de côté 2 centré sur zéro.
const SYMBOLES = [
  (c) => { c.moveTo(0, -1); c.lineTo(1, 0.8); c.lineTo(-1, 0.8); c.closePath(); },        // triangle
  (c) => { c.rect(-0.8, -0.8, 1.6, 1.6); },                                              // carré
  (c) => { c.arc(0, 0, 0.95, 0, 6.2832); c.moveTo(0.42, 0); c.arc(0, 0, 0.42, 6.2832, 0, true); }, // anneau
  (c) => { croix(c); },                                                                  // plus
  (c) => { c.moveTo(0, -1.1); c.lineTo(0.8, 0); c.lineTo(0, 1.1); c.lineTo(-0.8, 0); c.closePath(); }, // losange
  (c) => { c.rotate(Math.PI / 4); croix(c); },                                            // croix
  (c) => { c.rect(-1, -0.36, 2, 0.72); },                                                // barre
  (c) => {                                                                               // cœur
    c.moveTo(0, 1);
    c.bezierCurveTo(-1.5, -0.1, -0.9, -1.3, 0, -0.5);
    c.bezierCurveTo(0.9, -1.3, 1.5, -0.1, 0, 1);
    c.closePath();
  },
];
function croix(c) {
  const a = 0.33;
  c.moveTo(-a, -1); c.lineTo(a, -1); c.lineTo(a, -a); c.lineTo(1, -a); c.lineTo(1, a); c.lineTo(a, a);
  c.lineTo(a, 1); c.lineTo(-a, 1); c.lineTo(-a, a); c.lineTo(-1, a); c.lineTo(-1, -a); c.lineTo(-a, -a);
  c.closePath();
}
// Blanc cerné de sombre : lisible sur les deux palettes. `taille` est le côté de
// la case ; `coin` le range en haut à droite (en bas, l'herbe
// cache la dernière rangée), quand le centre est déjà pris (la
// perle, l'étoile, la pupille d'un œil).
function dessinerSymbole(ctx, rang, x, y, taille, coin) {
  const forme = SYMBOLES[rang];
  if (!forme) return;
  const r = taille * (coin ? 0.15 : 0.21);
  ctx.save();
  ctx.translate(x + taille * (coin ? 0.76 : 0.5), y + taille * (coin ? 0.26 : 0.5));
  ctx.scale(r, r);
  ctx.beginPath();
  forme(ctx);
  ctx.lineJoin = 'round';
  ctx.lineWidth = coin ? 0.8 : 0.6;
  ctx.strokeStyle = 'rgba(20, 12, 40, .85)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill('evenodd');
  ctx.restore();
}

// ── Particules ────────────────────────────────────────────────────────────
const couleurCss = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0');
const eclats = [];
function eclater(x, y, n, couleur, vitesse) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28;
    const v = vitesse * (0.4 + Math.random() * 0.6);
    eclats.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, t: 8 + Math.random() * 12, c: couleur });
  }
}
function bougerEclats(ctx, tmod) {
  for (let i = eclats.length - 1; i >= 0; i--) {
    const p = eclats[i];
    p.x += p.vx * tmod; p.y += p.vy * tmod; p.vy += 0.3 * tmod; p.t -= tmod;
    if (p.t <= 0) { eclats.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, p.t / 6);
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
}

const borner01 = (v) => Math.max(0, Math.min(1, v));
const nombreSur = (v, n) => Math.max(0, Math.min(Math.floor(Number(v) || 0), n - 1));

// ── Le client ─────────────────────────────────────────────────────────────
/*
 * LES COMMANDES, EN LECTURE SEULE POUR LE MOTEUR. Le moteur lisait ses quatre
 * commandes dans un objet ordinaire, `jeu.entree`, que le client remplissait :
 * qui tenait la partie y écrivait « gauche » sans toucher au clavier, et la
 * garde des entrées (js/garde-entrees.js), qui ne voit que les événements,
 * n'en savait rien. Le moteur reçoit désormais une VUE : quatre accesseurs
 * sans écriture sur les commandes du client, gelée et vissée sur la partie
 * (`jeu.entree` ne se remplace plus). Les commandes elles-mêmes restent dans
 * le client, que la page ne montre à personne.
 */
const VUES = new WeakMap();
function vueDesCommandes(entree) {
  let v = VUES.get(entree);
  if (!v) {
    v = Object.freeze(Object.defineProperties({}, {
      gauche: { enumerable: true, get() { return entree.gauche; } },
      droite: { enumerable: true, get() { return entree.droite; } },
      bas: { enumerable: true, get() { return entree.bas; } },
      tourner: { enumerable: true, get() { return entree.tourner; } },
    }));
    VUES.set(entree, v);
  }
  return v;
}
function brancherCommandes(jeu, entree) {
  if (!jeu) return;
  const v = vueDesCommandes(entree);
  if (jeu.entree === v) return;        // la même partie, rebranchée
  Object.defineProperty(jeu, 'entree', { value: v, writable: false, configurable: false, enumerable: true });
}

class Client {
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.sprites = o.sprites;
    this.surEvenement = o.surEvenement || null;
    this.entree = { gauche: false, droite: false, bas: false, tourner: false };
    this.dernier = 0;
    this.reste = 0;
    // La fée qui accompagne la partie, et l'heure qu'il est dans le jeu.
    this.fee = o.fee || null;
    this.bassin = null;
    this.lieu = null;
    this.champ = null;
    this.coefNuit = (o.coefNuit === undefined) ? 0.5 : o.coefNuit;
    this.daltonien = lireReglage(CLE_DALTONIEN);
    this.symboles = lireReglage(CLE_SYMBOLES);
    appliquerPalette(this.daltonien);
    this.poserPref(o.pref || null);
    this.brancherCommandes(o.racine || document);
    // La carte de la forêt suit la souris (base/Forest.update) et se touche :
    // on garde la position du pointeur dans le repère de la scène.
    this.pointeur = null;
    const suivre = (cx, cy) => {
      const r = this.canvas.getBoundingClientRect();
      this.pointeur = { x: (cx - r.left) / this.echelle, y: (cy - r.top) / this.echelle };
    };
    this.canvas.addEventListener('mousemove', (ev) => suivre(ev.clientX, ev.clientY));
    this.canvas.addEventListener('touchmove', (ev) => {
      if (ev.touches[0]) suivre(ev.touches[0].clientX, ev.touches[0].clientY);
    }, { passive: true });
    this.canvas.addEventListener('mousemove', () => {
      if (!this.ornegon || !this.pointeur) return;
      const z = (this.ornegon.zones || []).find((q) => this.pointeur.x >= q.x
        && this.pointeur.x <= q.x + q.l && this.pointeur.y >= q.y
        && this.pointeur.y <= q.y + q.h);
      this.ornegon.survole = z ? z.sid : null;
    });
    // initExpSlot pose un `onRollOver` sur chaque case du panneau de montée de
    // niveau : le nom passe dans `fieldName`, et une bulle donne la description.
    // Sous le voile de pause, le survol ne désigne rien : la case, son nom et
    // sa description restent ceux d'avant la pause.
    this.canvas.addEventListener('mousemove', () => {
      if (!this.evolution || !this.pointeur || this.pause) return;
      const c = this.casesEvolutionEcran().find((q) => Math.abs(this.pointeur.x - q.x) <= q.r
        && Math.abs(this.pointeur.y - q.y) <= q.r);
      this.evolution.survole = c ? c.i : null;
    });
    this.canvas.addEventListener('mouseleave', () => { this.pointeur = null; });
    // La molette fait défiler la carte de la forêt (l'original ne suivait que
    // la souris) : un cran, une pancarte environ.
    this.canvas.addEventListener('wheel', (ev) => {
      if (!this.carteForet || this.pause || ev.ctrlKey) return;
      ev.preventDefault();
      this.roulerCarteForet(ev.deltaY * (ev.deltaMode === 1 ? 36 : ev.deltaMode === 2 ? SCENE : 1));
    }, { passive: false });
    // CHEZ ORNEGON, LES BARRES SE GLISSENT. Appuyer sur une barre y porte le
    // curseur, qui suit ensuite le doigt (ou la souris) tant qu'on appuie —
    // un vrai curseur, plutôt que cinq pixels par clic. Le clic qui suit le
    // lâcher est avalé : il pousserait encore le curseur de cinq pixels.
    this.canvas.addEventListener('pointerdown', (ev) => {
      if (!this.ornegon) return;
      suivre(ev.clientX, ev.clientY);
      if (!this.saisirBarreOrnegon(this.pointeur.x, this.pointeur.y, ev.pointerId)) return;
      try { this.canvas.setPointerCapture(ev.pointerId); } catch (e) { /* pas de capture : tant pis */ }
      ev.preventDefault();
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      const g = this.ornegon && this.ornegon.glisse;
      if (!g || g.id !== ev.pointerId) return;
      suivre(ev.clientX, ev.clientY);
      this.glisserBarreOrnegon(this.pointeur.x);
    });
    const lacher = (ev) => {
      const or = this.ornegon;
      if (!or || !or.glisse || or.glisse.id !== ev.pointerId) return;
      or.glisse = null;
      or.avalerClic = true;
    };
    this.canvas.addEventListener('pointerup', lacher);
    this.canvas.addEventListener('pointercancel', lacher);
    this.brancherToucher();
    this.brancherCarteAuDoigt();
    this.canvas.addEventListener('click', (ev) => {
      if (!this.carteForet && !this.nouvelle && !this.ornegon && !this.gromelin
        && !this.evolution && !this.finArbre) return;
      // SOUS LE VOILE, RIEN NE RÉPOND. La pause se pose aussi sur le panneau
      // de montée de niveau (P y est permis : une partie est ouverte), et le
      // clic passait au travers — on choisissait sa caractéristique sous le
      // voile. Seule la pause elle-même se lève : P, Échap, le bouton, ou le
      // doigt sur le plateau (brancherToucher).
      if (this.pause) return;
      suivre(ev.clientX, ev.clientY);
      if (this.evolution) { this.clicEvolution(this.pointeur.x, this.pointeur.y); return; }
      if (this.gromelin) {
        this.clicGromelin(this.pointeur.x, this.pointeur.y);
        return;
      }
      if (this.ornegon) {
        this.clicOrnegon(this.pointeur.x, this.pointeur.y);
        return;
      }
      if (this.finArbre) { this.clicFinArbre(); return; }
      if (this.nouvelle) {
        // Le bouton de sortie, au coin — News.tryToQuit.
        if (this.pointeur.x > SCENE - 50 && this.pointeur.y > SCENE - 50) {
          const n = this.nouvelle;
          this.nouvelle = null;
          if (n.surFermer) n.surFermer();
        }
        return;
      }
      this.clicCarteForet(this.pointeur.x, this.pointeur.y);
    });
    this.redimensionner();
    window.addEventListener('resize', () => this.redimensionner());
    window.addEventListener('orientationchange', () => setTimeout(() => this.redimensionner(), 120));
    /*
     * LE FLOU DU RETOUR. Le jeu vit dans une fenêtre du bureau ; quand on la
     * quitte pour lire une notification, son cadre change de taille — parfois
     * jusqu'à rien — et `resize` calcule une échelle FRACTIONNAIRE (ou nulle)
     * pour cette taille-là. Au retour, le cadre reprend ses mesures, mais
     * la fenêtre du jeu, elle, ne reçoit pas toujours de `resize` : l'échelle
     * de l'aller restait, et le jeu était « tout flou » jusqu'au prochain
     * calcul — la fin de la série. On écoute donc aussi le cadre lui-même
     * (ResizeObserver), le retour au premier plan, et l'on ne retient jamais
     * la mesure d'un cadre caché.
     */
    const parent = this.canvas.parentElement;
    if (typeof ResizeObserver === 'function' && parent) {
      try { new ResizeObserver(() => this.redimensionner()).observe(parent); } catch (e) { /* sans lui, resize suffit */ }
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.redimensionner(); });
    window.addEventListener('focus', () => this.redimensionner());
    window.addEventListener('pageshow', () => this.redimensionner());
    // Et l'aller : la fenêtre passe derrière, la partie se met en pause.
    window.addEventListener('blur', () => this.pauseAuto());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pauseAuto(); });
  }

  nouvellePartie(opts) {
    opts = opts || {};
    eclats.length = 0;
    this.bassin = null;
    this.lieu = null;
    this.cine = null;
    this.carteForet = null;
    this.nouvelle = null;
    this.nouvelleEnAttente = null;
    this.finArbre = null;
    this.dialogue = null;
    this.ornegon = null;
    this.gromelin = null;
    this.evolution = null;
    this.pause = false;
    this.commencerOuverture((opts.niveau || 0) + 1);
    if (opts.fee !== undefined) this.fee = opts.fee;
    if (opts.coefNuit !== undefined) this.coefNuit = opts.coefNuit;
    // Forest.launch : le même isReadyForBattle décide de l'interface ET de la
    // fée en vol — fatiguée, la partie entière la tient pour absente, et la
    // colonne de droite garde son cadre vide.
    if (this.fee && !this.fee.preteAuCombat()) this.fee = null;
    this.jeu = new E.Jeu(Object.assign({}, opts, { onEvent: (n, d) => this.annonce(n, d) }));
    brancherCommandes(this.jeu, this.entree);
    // Le champ — la fée, les impys, les tirs. Il existe MÊME SANS fée : le jeu
    // d'origine garde toujours son terrain, et une cellule cassée y lâche son
    // impy que la fée soit là ou non (ImpCell.blast → Cs.game.addImp).
    const Combat = coffre.MinipixizCombat;
    this.champ = Combat ? new Combat.Champ(this.jeu, { fee: this.fee || null }) : null;
    this.dernier = 0;
    this.reste = 0;
    return this.jeu;
  }

  /**
   * Le BASSIN (bassin.js) — l'autre mode. Il apporte sa propre partie, son
   * aire de 240 sur 240 et sa bulle ; le client se contente de le dessiner et
   * de lui passer les commandes.
   */
  nouveauBassin(opts) {
    const B = coffre.MinipixizBassin;
    if (!B) return null;
    eclats.length = 0;
    this.lieu = null;
    this.cine = null;
    this.carteForet = null;
    this.nouvelle = null;
    this.nouvelleEnAttente = null;
    this.finArbre = null;
    this.dialogue = null;
    this.ornegon = null;
    this.gromelin = null;
    this.evolution = null;
    this.pause = false;
    this.ouverture = null;             // le bassin s'ouvre sur sa bulle, pas sur la gerbe
    // Les événements passent par `annonce` pour les effets de dessin, puis vont
    // au gestionnaire DU BASSIN — pas à celui de la forêt. L'écraser envoyait
    // la fin d'une partie de bassin au code des courses, qui affichait son
    // écran « PERDU » pendant que personne ne ramenait au menu.
    this.bassin = new B.Bassin(Object.assign({}, opts || {},
      { surEvenement: (n, d) => this.annonce(n, d, opts && opts.surEvenement) }));
    this.jeu = this.bassin.jeu;
    this.champ = this.bassin.champ;
    brancherCommandes(this.jeu, this.entree);
    this.dernier = 0;
    this.reste = 0;
    return this.bassin;
  }

  /**
   * Un LIEU (lieux.js) — le donjon, l'arbre creux, l'arc-en-ciel. Comme le
   * bassin, chacun apporte sa partie et ses règles ; le client le dessine et
   * lui passe les commandes.
   */
  nouveauLieu(classe, opts) {
    const X = coffre.MinipixizLieux;
    if (!X || !X[classe]) return null;
    eclats.length = 0;
    this.bassin = null;
    this.cine = null;
    this.carteForet = null;
    this.nouvelle = null;
    this.nouvelleEnAttente = null;
    this.finArbre = null;
    this.ornegon = null;
    this.gromelin = null;
    this.evolution = null;
    this.dialogue = null;
    this.pause = false;
    // Même chose qu'au bassin : les événements du lieu vont au gestionnaire du
    // LIEU, une fois les effets de dessin servis.
    this.lieu = new X[classe](Object.assign({}, opts || {},
      { surEvenement: (n, d) => this.annonce(n, d, opts && opts.surEvenement) }));
    // Les lieux descendent tous de l'aventure : chacun s'ouvre sur son bouquet.
    this.commencerOuverture((this.lieu.level || 0) + 1);
    this.jeu = this.lieu.jeu;
    this.champ = this.lieu.champ;
    brancherCommandes(this.jeu, this.entree);
    // La fée qui PARLE est celle qui JOUE — et c'est le lieu qui le sait.
    // On ne remplaçait la fiche que si le lieu en avait une : l'arbre creux,
    // qui se joue sans fée, gardait celle de la dernière course, et elle
    // commentait les cascades et saluait les objets depuis nulle part (le
    // retour des joueurs : « la fée qui parle en mode challenge »). Pas de
    // fée au lieu, pas de bulle — comme Game.mt, qui ne fait réagir que
    // faerieList[0].
    this.fee = this.lieu.fi || null;
    this.dernier = 0;
    this.reste = 0;
    return this.lieu;
  }

  /**
   * base/Forest.initCheckpoint — la carte de la forêt.
   *
   * Une pancarte par relais gagné (mcCheckpointPicture, une image chacune),
   * empilées tous les 108 pixels dans un chariot qui suit la souris, et le
   * bouton de sortie dans le coin. Elle ne s'affiche que si un relais existe :
   * sinon la course part directement (le jeu fait pareil).
   *
   * @param {object} o  { relais: [{niveau, nom}], surChoix(niveau), surQuitter() }
   */
  ouvrirCarteForet(o) {
    this.bassin = null;
    this.lieu = null;
    this.jeu = null;
    this.champ = null;
    this.cine = null;
    this.ouverture = null;
    this.ornegon = null;
    this.gromelin = null;
    this.evolution = null;
    this.nouvelle = null;
    this.pause = false;
    // Le chariot s'ouvre sur le relais FAVORI (celui que le joueur a marqué
    // d'une étoile), et sans favori sur le DERNIER relais gagné : à haut
    // niveau on repart presque toujours du plus loin, et il fallait laisser
    // défiler toute la pile (108 pixels par pancarte, une douzaine par
    // seconde) pour l'atteindre. Les premiers restent là, en remontant.
    // La bande du bas (CARTE_BANDE) n'est pas à la liste : elle défile au-dessus.
    const relais = o.relais || [];
    const sMax = Math.max(0, (16 + relais.length * 108) - (SCENE - CARTE_BANDE));
    const favori = lireRelaisFavori();
    this.carteForet = {
      relais,
      surChoix: o.surChoix || null,
      surQuitter: o.surQuitter || null,
      defile: -sMax,
      sMax,
      zones: [],
      favori: relais.some((r) => r.niveau === favori) ? favori : null,
    };
    if (this.carteForet.favori !== null) this.allerAuRelais(this.carteForet.favori);
    this.poserChampCarte();
    return this.carteForet;
  }

  fermerCarteForet() { this.carteForet = null; this.poserChampCarte(); }

  // La pancarte de ce relais en haut de la carte (ou aussi haut que la pile le
  // permet). La carte cesse alors de suivre la souris : on vient de choisir.
  allerAuRelais(niveau) {
    const c = this.carteForet;
    const i = c ? c.relais.findIndex((r) => r.niveau === niveau) : -1;
    if (i < 0) return false;
    c.aLaMain = true;
    c.elan = 0;
    c.defile = Math.max(-c.sMax, Math.min(-(i * 108), 0));
    return true;
  }

  // « ALLER AU NIVEAU » : le relais dont la tranche contient ce niveau — 46
  // mène à la pancarte 41 (niveaux 41 à 60). Plus loin que le dernier relais
  // gagné : le dernier. Rend le niveau affiché de la pancarte, ou null.
  allerAuNiveau(n) {
    const c = this.carteForet;
    n = Math.floor(Number(n));
    if (!c || !c.relais.length || !(n >= 1)) return null;
    let cible = c.relais[0];
    for (const r of c.relais) if (r.niveau + 1 <= n && r.niveau >= cible.niveau) cible = r;
    this.allerAuRelais(cible.niveau);
    c.vise = { niveau: cible.niveau, t: 0 };       // la pancarte clignote un instant
    return cible.niveau + 1;
  }

  // L'étoile d'une pancarte : une seule à la fois ; la retoucher l'enlève.
  basculerFavori(niveau) {
    const c = this.carteForet;
    if (!c) return;
    c.favori = c.favori === niveau ? null : niveau;
    ecrireRelaisFavori(c.favori);
  }

  /*
   * LE CHAMP « ALLER AU NIVEAU », en bas de la carte. Un VRAI champ de saisie,
   * posé sur la toile : au téléphone il ouvre le clavier des chiffres, ce
   * qu'un dessin ne ferait pas. Il n'accepte que des chiffres, téléporte à
   * chaque frappe, et n'existe que tant que la carte est ouverte.
   */
  poserChampCarte() {
    if (typeof document === 'undefined') return;
    let ch = this.champCarte;
    if (!this.carteForet) {
      if (ch) { ch.blur(); ch.style.display = 'none'; ch.value = ''; }
      return;
    }
    if (!ch) {
      ch = document.body && document.createElement ? document.createElement('input') : null;
      // Pas de vraie page (un banc d'essai) : la carte se passe du champ.
      if (!ch || !ch.style || !ch.addEventListener) return;
      this.champCarte = ch;
      ch.type = 'text';
      ch.inputMode = 'numeric';
      ch.autocomplete = 'off';
      ch.maxLength = 4;
      ch.id = 'carte-niveau';
      ch.style.cssText = 'position:fixed;z-index:4;box-sizing:border-box;margin:0;padding:0 4px;text-align:center;'
        + 'border:1px solid #2a5a34;border-radius:4px;background:#f2ffe9;color:#12421f;'
        + 'font:bold 12px "Trebuchet MS",Verdana,sans-serif;outline-offset:1px;';
      ch.addEventListener('input', () => {
        const chiffres = ch.value.replace(/\D+/g, '');
        if (chiffres !== ch.value) ch.value = chiffres;
        if (chiffres) this.allerAuNiveau(chiffres);
      });
      // Les touches du jeu (pause, flèches) ne doivent pas répondre à la saisie.
      ['keydown', 'keyup', 'keypress'].forEach((t) => ch.addEventListener(t, (ev) => {
        ev.stopPropagation();
        if (t === 'keydown' && (ev.key === 'Enter' || ev.key === 'Escape')) ch.blur();
      }));
      ch.addEventListener('focus', () => { if (this.carteForet) this.carteForet.aLaMain = true; });
      document.body.appendChild(ch);
    }
    ch.setAttribute('aria-label', texteJeu('minipixiz.carte.aller', 'Aller au niveau'));
    ch.placeholder = '…';
    ch.style.display = '';
    this.placerChampCarte();
  }

  // Le champ suit la toile (taille de la fenêtre, pause).
  placerChampCarte() {
    const ch = this.champCarte;
    if (!ch || !this.carteForet) return;
    const r = this.canvas.getBoundingClientRect(), k = r.width / SCENE;
    if (!(k > 0)) return;
    const cle = k.toFixed(3) + ':' + Math.round(r.left) + ':' + Math.round(r.top) + ':' + (this.pause ? 1 : 0);
    if (ch._place === cle) return;
    ch._place = cle;
    ch.style.left = (r.left + 122 * k) + 'px';
    ch.style.top = (r.top + (SCENE - CARTE_BANDE + 5) * k) + 'px';
    ch.style.width = (58 * k) + 'px';
    ch.style.height = ((CARTE_BANDE - 10) * k) + 'px';
    ch.style.fontSize = Math.max(11, 11 * k) + 'px';
    ch.style.visibility = this.pause ? 'hidden' : 'visible';
  }

  // Qui se sert de la molette (ou du doigt) garde la main : le chariot cesse
  // de suivre la souris jusqu'à la prochaine ouverture, sinon il repartirait aussitôt de
  // lui-même, et la pancarte visée fuirait sous le pointeur.
  roulerCarteForet(d) {
    const c = this.carteForet;
    if (!c || !d) return;
    c.aLaMain = true;
    c.elan = 0;
    c.defile = Math.max(-c.sMax, Math.min(c.defile - d, 0));
  }

  dessinerCarteForet(ctx, tmod) {
    const s = this.sprites, c = this.carteForet;
    // Le fond de la carte est un décor plein cadre ; le cadre de la forêt vit
    // derrière lui, comme dans le jeu (la carte s'attache dans l'écran de la
    // forêt, par-dessus son décor).
    if (s.carteForet) poserRendu(ctx, rendre(s.carteForet, 1, 100), 0, 0);
    else { ctx.fillStyle = '#1c3a24'; ctx.fillRect(0, 0, SCENE, SCENE); }

    // Le chariot suit la souris : dy = (souris − 120) × 0,1 par image.
    if (this.pointeur && c.sMax > 0 && !c.aLaMain) {
      const dy = (this.pointeur.y - SCENE * 0.5) * 0.1 * tmod;
      c.defile = Math.max(-c.sMax, Math.min(c.defile - dy, 0));
    }
    // L'élan d'un coup de doigt : la liste file encore, et ralentit.
    if (c.elan) {
      c.defile = Math.max(-c.sMax, Math.min(c.defile + c.elan * tmod, 0));
      c.elan *= Math.pow(0.97, tmod);
      if (Math.abs(c.elan) < 0.3 || c.defile === 0 || c.defile === -c.sMax) c.elan = 0;
    }

    c.zones = [];
    const etoiles = [];
    if (c.vise && (c.vise.t += tmod) > 40) c.vise = null;
    for (let i = 0; i < c.relais.length; i++) {
      const r = c.relais[i];
      const x = 8, y = 8 + i * 108 + c.defile;
      if (y > SCENE - CARTE_BANDE || y < -120) continue;
      if (s.relaisImage) {
        const frame = Math.min(i + 1, s.relaisImage.etats.length);
        poserRendu(ctx, rendre(s.relaisImage, frame, 100), x, y);
      }
      // Les deux champs de la pancarte : le grand numéro vert (fonte de titre,
      // 110 px dans le jeu) et le nom du relais au-dessus.
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 96px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = 'rgb(32,149,64)';
      ctx.fillText(String(r.niveau + 1), x + 167, y + 96);
      ctx.font = 'bold 13px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = 'rgb(189,240,199)';
      ctx.fillText(r.nom || '', x + 167, y + 16);
      ctx.textBaseline = 'top';
      c.zones.push({ niveau: r.niveau, x: 0, y, l: SCENE, h: 108 });
      // La pancarte où « aller au niveau » vient de mener : un liseré qui s'éteint.
      if (c.vise && c.vise.niveau === r.niveau) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - c.vise.t / 40);
        ctx.strokeStyle = '#fff6a8';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 2, y + 2, SCENE - 2 * x - 4, 100);
        ctx.restore();
      }
      // L'ÉTOILE, dans le coin : pleine sur le relais favori, en creux ailleurs.
      const E = CARTE_ETOILE, ke = E.echelle / 100;
      const ex = x + E.dx, ey = y + E.dy, px = ex + E.ox * ke, py = ey + E.oy * ke;
      if (s.invPetiteCase) poserRendu(ctx, rendre(s.invPetiteCase, 2, E.echelle), px, py);
      if (c.favori === r.niveau && s.invEtoile) poserRendu(ctx, rendre(s.invEtoile, 1, E.echelle), px + E.sx * ke, py + E.sy * ke);
      etoiles.push({ etoile: true, niveau: r.niveau, x: ex - 16, y: ey - 16, l: 32, h: 32 });
    }
    // Les étoiles se touchent AVANT leur pancarte.
    for (const z of etoiles) c.zones.push(z);

    // LA BANDE DU BAS : « Aller au niveau », et son champ (un vrai champ de
    // saisie, posé dessus — `poserChampCarte`). Les pancartes passent dessous.
    ctx.fillStyle = 'rgba(16,52,26,0.94)';
    ctx.fillRect(0, SCENE - CARTE_BANDE, SCENE, CARTE_BANDE);
    ctx.fillStyle = 'rgb(84,170,104)';
    ctx.fillRect(0, SCENE - CARTE_BANDE, SCENE, 1);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = 'rgb(189,240,199)';
    ctx.fillText(texteJeu('minipixiz.carte.aller', 'Aller au niveau'), 116, SCENE - CARTE_BANDE / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    c.zones.push({ bande: true, x: 0, y: SCENE - CARTE_BANDE, l: SCENE, h: CARTE_BANDE });
    this.placerChampCarte();

    // Le bouton de sortie, accroché au coin bas-droit (Slot.initButQuit). Le
    // survoler déplie son étiquette (image 2), comme dans le jeu.
    this.dessinerBoutonQuitter(ctx);
    c.zones.push({ quitter: true, x: SCENE - 46, y: SCENE - 46, l: 46, h: 46 });
  }

  clicCarteForet(x, y) {
    const c = this.carteForet;
    if (!c) return;
    // Le bouton de sortie d'abord : il est par-dessus les pancartes.
    for (let i = c.zones.length - 1; i >= 0; i--) {
      const z = c.zones[i];
      if (x < z.x || x > z.x + z.l || y < z.y || y > z.y + z.h) continue;
      if (z.quitter) { if (c.surQuitter) c.surQuitter(); return; }
      if (z.bande) return;                                    // la bande du bas ne lance rien
      if (z.etoile) { this.basculerFavori(z.niveau); return; }
      if (c.surChoix) c.surChoix(z.niveau);
      return;
    }
  }

  // LA CARTE AU DOIGT : la liste suit le doigt, et garde son élan quand il la
  // lâche. Un toucher bref choisit la pancarte (le clic que le navigateur en
  // tire) ; un glissement, ou le doigt qui arrête une liste encore lancée, ne
  // choisit rien : `preventDefault` retient ce clic.
  brancherCarteAuDoigt() {
    let d = null;
    const haut = (t) => t.clientY / this.echelle;
    this.canvas.addEventListener('touchstart', (ev) => {
      const c = this.carteForet;
      if (!c || this.pause || d) return;
      const t = ev.changedTouches[0];
      d = { id: t.identifier, carte: c, y0: haut(t), y: haut(t), quand: ev.timeStamp, v: 0, glisse: !!c.elan };
      c.aLaMain = true;
      c.elan = 0;
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (ev) => {
      const t = d && [...ev.changedTouches].find((q) => q.identifier === d.id);
      if (!t || d.carte !== this.carteForet) return;
      ev.preventDefault();
      const y = haut(t);
      if (!d.glisse && Math.abs(y - d.y0) <= 6) return;
      d.glisse = true;
      const dt = Math.max(1, ev.timeStamp - d.quand);
      d.v = d.v * 0.4 + 0.6 * (y - d.y) / dt * (1000 / IPS);   // par image
      this.roulerCarteForet(d.y - y);
      d.y = y;
      d.quand = ev.timeStamp;
    }, { passive: false });
    const lacher = (ev) => {
      if (!d || ![...ev.changedTouches].some((q) => q.identifier === d.id)) return;
      const g = d;
      d = null;
      if (!g.glisse) return;
      ev.preventDefault();
      // Le doigt s'est arrêté avant de se lever : pas d'élan.
      if (g.carte === this.carteForet && ev.type === 'touchend' && ev.timeStamp - g.quand < 80) g.carte.elan = g.v;
    };
    this.canvas.addEventListener('touchend', lacher, { passive: false });
    this.canvas.addEventListener('touchcancel', lacher, { passive: false });
  }

  annonce(nom, d, cible) {
    // V0.38 du jeu : « Les fées mortes ne parlent plus ». La fée du client
    // s'éteint À L'INSTANT de la mort — sans ça, l'ambiance (un mot toutes
    // les ~500 images), le salut des objets qui décollent et le bravo de fin
    // de niveau parlaient d'outre-tombe jusqu'au niveau suivant, pendant
    // qu'aucune fée ne volait. L'interface, elle, suit déjà faerieList.
    if (nom === 'feeMorte') {
      this.fee = null;
      this.dialogue = null;
    }
    // Aventure.initStep(2) : le niveau gagné, la fée s'exclame en s'envolant.
    if (nom === 'finPartie' && d && d.gagne) {
      this.react((coffre.MinipixizLangue || {}).END_CHEER, 'END_CHEER');
    }
    // base/Tree.gameOver : un record vaut mieux qu'un panneau de défaite — le
    // jeu montre alors l'écran de nouvelle à la place du « Game Over ».
    if (nom === 'record' && d && d.score !== undefined) {
      this.nouvelleEnAttente = { genre: 'record', score: d.score };
    }
    // Base.gameOver — perdre ne pose pas de question : l'écran vire au noir,
    // le panneau s'affiche une centaine d'images, puis `tryToClose` ramène à
    // la clairière. On lance ici le fondu ; `dessinerCine` fera le reste et
    // émettra « rideau » quand il sera temps de partir.
    if (nom === 'finPartie' && d && !d.gagne && !this.cine && !this.nouvelle) {
      if (this.nouvelleEnAttente) {
        const attente = this.nouvelleEnAttente;
        this.nouvelleEnAttente = null;
        this.ouvrirNouvelle(Object.assign(attente, {
          surFermer: () => this.annonce('rideau', {}, cible || null),
        }));
      } else {
        this.cine = { phase: 1, prc: 1, cible: cible || null };
      }
    }
    // Un lieu qui enchaîne ses niveaux (le donjon) remonte une partie neuve :
    // il faut la reprendre, sans quoi on continuerait de dessiner l'ancienne.
    // L'événement arrive une fois le nouveau moteur en place (lieux.js), la
    // fée comprise. Et le niveau s'annonce sur son bouquet, comme à l'entrée :
    // base/Aventure.initStep(0) rejoue initBouquet à CHAQUE niveau du donjon.
    if (nom === 'niveauDonjon' && this.lieu) {
      this.jeu = this.lieu.jeu;
      this.champ = this.lieu.champ;
      brancherCommandes(this.jeu, this.entree);
      this.fee = this.lieu.fi || null;
      this.commencerOuverture(((d && d.niveau) || 0) + 1);
    }
    /*
     * base/Dungeon.initStep(21-22) — LE DONJON VAINCU. Le diamant tombe du
     * ciel jusqu'au milieu de l'aire dans une gerbe de rayons, puis un éclair
     * blanc, et la clairière (Manager.fadeSlot("menu")). Au deuxième tour du
     * donjon il n'y a plus de diamant : l'éclair seul. Le portage rentrait à la
     * clairière sans rien montrer — « je termine des donjons mais rien ne se
     * passe » : la fiche avait bien son diamant, mais personne ne l'avait vu
     * tomber. `dessinerCine` joue la scène et envoie « rideau » à la fin, comme
     * pour la défaite ; c'est là que la page rentre.
     */
    if (nom === 'donjonGagne') {
      const diamant = (d && d.diamant !== null && d.diamant !== undefined) ? Number(d.diamant) : null;
      this.cine = { phase: 'diamant', diamant, x: SCENE * 0.5, y: -20, vity: 0.5, rayons: [], flash: null, cible: cible || null };
    }
    // Les marges sont celles de la PARTIE, pas du module : l'arbre creux décale
    // son aire de quarante-huit pixels pour laisser la place au tronc.
    const px = (gx) => (this.jeu ? this.jeu.posX(gx + 0.5) : E.MARGE_GAUCHE + (gx + 0.5) * TS);
    const py = (gy) => (this.jeu ? this.jeu.posY(gy + 0.5) : E.MARGE_HAUT + (gy + 0.5) * TS);
    switch (nom) {
      case 'etoile': eclater(px(d.x), py(d.y), 24, '#ffffff', 3.2); break;
      case 'pierreCassee': eclater(px(d.x), py(d.y), 10, '#d8d2bb', 2.4); break;
      case 'pierreEntamee': eclater(px(d.x), py(d.y), 4, '#d8d2bb', 1.6); break;
      case 'armureBrisee': eclater(px(d.x), py(d.y), 6, '#ffffff', 2); break;
      // ImpCell.blast : le PENTACLE s'imprime au sol et dix RAYONS de lumière
      // jaillissent — étirés en longueur (xscale 20..320), penchés au hasard,
      // tournant à peine. C'est la signature de la capsule qui lâche son démon.
      case 'impyLibere': {
        if (!this.champ) break;
        const pen = this.champ.nouvellePart('partPentacle');
        pen.x = px(d.x); pen.y = py(d.y);
        pen.fondu = [1];
        pen.timer = 16;
        pen.init();
        for (let i = 0; i < 10; i++) {
          const p = this.champ.nouvellePart('partRay');
          p.x = px(d.x); p.y = py(d.y);
          p.timer = 10 + Math.random() * 10;
          p.vitr = Math.random() * 2;
          p.rot = Math.random() * 360;
          p.init();
          p.sx = 20 + Math.random() * 300;   // _xscale seul : le rayon s'étire
        }
        break;
      }
      // Bomb.blast : QUATORZE boules de flammes en couronne, à poids NÉGATIF —
      // elles flottent vers le haut, chacune démarrant son clip à une image
      // différente — et le clip d'explosion au centre. (Le jeu écrit deux fois
      // vitx : les flammes n'ont pas d'élan vertical propre, on garde la
      // bizarrerie.)
      case 'bombe': {
        if (!this.champ) break;
        const bx = px(d.x), by = py(d.y);
        for (let i = 0; i < 14; i++) {
          const p = this.champ.nouvellePart('partFlameBall');
          const a = Math.random() * 6.28;
          p.x = bx + Math.cos(a) * (TS / 2);
          p.y = by + Math.sin(a) * (TS / 2);
          p.vitx = Math.cos(a) * (Math.random() * 2);
          p.poids = -(0.2 + Math.random() * 0.3);
          p.flGrav = true;
          p.timer = 8 + Math.random() * 20;
          p.echelle = 100 + Math.random() * 100;
          p.joue = true;
          p.frame = 1 + Math.floor((1 - i / 14) * 6);
          p.fondu = [1];
          p.init();
        }
        const bp = this.champ.nouvellePart('partBombEplosion');
        bp.x = bx; bp.y = by;
        bp.joue = true;
        bp.init();
        break;
      }
      /*
       * Element.explode — l'élément vole en éclats. Trois sorts seulement le
       * déclenchent (Mass, LightBolt, Dig, plus Eye.blast), JAMAIS la
       * destruction d'un paquet de couleur : celle-là blanchit et s'efface.
       *
       * Token.fxCrystal : dix éclats de cristal aux couleurs de la bille
       * (teintés et éclaircis), qui tournoient en retombant.
       */
      case 'eclats': {
        if (!this.champ || d.et !== E.E.JETON) break;
        const couleur = E.COULEURS[d.type] || E.COULEURS[0];
        for (let i = 0; i < 10; i++) {
          const p = this.champ.nouvellePart('partElementCrystal');
          p.x = px(d.x); p.y = py(d.y);
          const a = Math.random() * 6.28;
          const v = 2 + Math.random() * 6;
          p.vitx = Math.cos(a) * v;
          p.vity = Math.sin(a) * v;
          p.vitr = (Math.random() * 2 - 1) * 10;
          p.timer = 5 + Math.random() * 10;
          p.echelle = 20 + Math.random() * 50;
          p.rot = Math.random() * 360;
          p.couleur = couleur;
          p.init();
        }
        break;
      }
      // Item.initActiveStep : la fée salue l'objet qui décolle (reactItem) —
      // et les trous de ses tables sont ses silences.
      case 'objetEnvol': {
        if (this.fee && this.fee.salutObjet) {
          const texte = this.enrichir(this.fee.salutObjet(d.type));
          if (texte) this.parler(texte);
        }
        break;
      }
      /*
       * base/Rainbow.update(22) — la vague qui efface le plateau.
       *
       * Trois traits de lumière par bille, jetés autour de son centre, étirés
       * en longueur et penchés à quarante-cinq degrés : ils filent tous dans
       * le même sens que la vague, en haut à droite. `vitx = -vitesse` et
       * `vity = +vitesse` avec une vitesse SIGNÉE — la moitié part donc à
       * rebours, et c'est ce qui donne l'éclaboussure.
       */
      case 'balaiLumiere': {
        if (!this.champ) break;
        for (let i = 0; i < 3; i++) {
          const p = this.champ.nouvellePart('partHoriLight');
          const a = Math.random() * 6.28;
          p.x = px(d.x) + Math.cos(a) * 4;
          p.y = py(d.y) + Math.sin(a) * 4;
          const v = (Math.random() * 2 - 1) * 10;
          p.vitx = -v;
          p.vity = v;
          p.timer = 10 + Math.random() * 10;
          p.rot = -45;
          p.init();
          p.sx = 100 + Math.random() * 200;
        }
        break;
      }
      // Eye.blast : l'onde et les éclats sombres de sa couleur.
      case 'oeilDetruit':
        eclater(px(d.x), py(d.y), 14, couleurCss(E.COULEURS[d.couleur] || 0xffffff), 3);
        break;
      // Eye.initEffect : le rayon et la boule qui file vers la ponte.
      case 'oeilPond':
        eclater(px(d.deX), py(d.deY), 8, '#ffffff', 2.2);
        eclater(px(d.x), py(d.y), 10, couleurCss(E.COULEURS[d.couleur] || 0xffffff), 2.6);
        break;
      // Game.checkFallStats : le seul écho d'une cascade est la VOIX de la fée.
      case 'score': this.reactCombo(d.gagne); break;
      default: break;
    }
    const dest = cible || this.surEvenement;
    if (dest) dest(nom, d);
  }

  // La boucle. Une mise à jour par image rendue, du `tmod` de Timer (voir IPS).
  demarrer() {
    if (this.raf) return;
    // Timer.calc_tmod part à 1 : la première image vaut une image pleine, et la
    // moyenne glissante s'installe ensuite.
    if (this.tmod === undefined) this.tmod = 1;
    /**
     * Une image de jeu, avec le `tmod` FRACTIONNAIRE de l'original.
     *
     * Le portage avançait par pas ENTIERS : quarante `update(1)` par seconde,
     * pris sur les images du navigateur. Sur un écran de soixante hertz cela
     * donne deux tiers de pas par image — donc la cadence 1, 1, 0, 1, 1, 0. Le
     * plateau saute une image sur trois : c'est le « stutter » remonté, et
     * c'est aussi ce qui rendait le glissement gauche-droite si nerveux (0,35
     * case, 0,35, puis rien) alors que la ROTATION, elle, ne dépend pas du
     * temps et paraissait inchangée.
     *
     * Flash ne faisait pas ça : `Manager.update` tourne UNE fois par image
     * rendue, et `Timer.tmod` vaut la fraction de temps écoulée. On revient à
     * ce modèle. La vitesse moyenne ne change pas — c'est la régularité qui
     * change, et c'est tout ce que le joueur ressent.
     *
     * Le pas reste borné : une image très longue (onglet réveillé) sauterait
     * les collisions si on l'avalait d'un coup, donc on la découpe.
     */
    this.avancerDe = (cible, tmodTotal) => {
      const MAX = 1.5;                 // au-delà, on découpe : rien ne traverse
      let reste = Math.max(0, tmodTotal), fait = 0;
      let garde = 0;
      while (reste > 0.0001 && garde++ < 12) {
        const pas = Math.min(reste, MAX);
        cible.update(pas);
        reste -= pas;
        fait += pas;
      }
      return fait;
    };

    const boucle = (t) => {
      this.raf = requestAnimationFrame(boucle);
      // `nouvellePartie` remet l'horloge à zéro pour qu'un long chargement ne
      // compte pas comme du temps de jeu. Le portage en profitait pour SAUTER
      // l'image : il repartait avant même de dessiner, si bien qu'à chaque
      // changement de niveau l'écran gardait le plateau fini une image de plus,
      // juste avant que le bouquet n'annonce le niveau. C'est le « mini lag »
      // remonté. On repart de zéro, mais on dessine.
      if (!this.dernier) this.dernier = t;
      const dt = (t - this.dernier) / 1000;
      this.dernier = t;
      // Timer.update, au mot près : la moyenne glissante, et l'image trop
      // longue qu'on laisse tomber au lieu de la rattraper. Une image de zéro
      // — celle qui suit la remise à zéro — garde le `tmod` précédent, comme
      // Flash garde son `calc_tmod`.
      if (dt > 0 && dt < TMOD_SAUT) {
        this.tmod = this.tmod * TMOD_LISSAGE + (1 - TMOD_LISSAGE) * dt * IPS;
      }
      this.reste += this.tmod;
      let pas = 0;
      this.piloterAuDoigt();
      const mode = this.bassin || this.lieu;
      if (this.pause) {
        this.reste = 0;
      } else if (this.cine && this.cine.phase === 2) {
        // Base.initStep(11) : au noir complet, `game.kill()`. Plus rien ne bouge
        // sous le panneau de fin.
        this.reste = 0;
      } else if (this.nouvelle) {
        this.reste = 0;
      } else if (this.evolution) {
        // Aventure.tryToCloseGame appelle `game.kill()` AVANT d'ouvrir le
        // panneau d'expérience : rien ne tourne dessous. Le portage laissait le
        // plateau vivre sa vie derrière — les billes tombaient, la manette le
        // pilotait toujours, et on pouvait perdre la partie en choisissant sa
        // caractéristique.
        this.reste = 0;
      } else if (this.ouverture) {
        // Le bouquet d'abord : le plateau attend que la gerbe se referme
        // (Aventure.initStep(1) ne lance le jeu qu'après).
        this.reste = 0;
      } else if (this.transition && this.transition.phase === 'envol' && this.champ) {
        // Aventure.update, étape 2 : la partie est finie, mais la fée — et
        // tout ce qui vole — continue de bouger jusqu'à sortir par le haut.
        pas = this.avancerDe(this.champ, this.reste); this.reste = 0;
      } else if (mode) {
        pas = this.avancerDe(mode, this.reste); this.reste = 0;
      } else if (this.jeu) {
        pas = this.avancerDe(this.jeu, this.reste); this.reste = 0;
      } else {
        this.reste = 0;
      }
      // Game.update, étape JEU : toutes les ~cinq cents images, si personne ne
      // parle déjà, la fée regarde autour d'elle et dit un mot.
      if (pas && this.jeu && this.jeu.step === E.ETAPE.JEU && this.fee
        && !this.dialogue && Math.random() * 500 < pas) {
        this.ambiance();
      }
      // Le décor bat au même `tmod` que le jeu : Manager.update le pose une
      // fois par image, et tout le monde lit la même valeur.
      this.dessiner(this.tmod);
    };
    this.raf = requestAnimationFrame(boucle);
  }

  // Manager.fadeSlot : le nouvel écran s'ouvre dans l'iris — le cercle qui
  // grandit depuis le point touché. On photographie l'écran qu'on quitte.
  irisDepuis(source, x, y) {
    if (source) this.iris = new Iris(source, x, y);
  }

  dessiner(tmod) {
    this.majTransition(tmod);
    this.dessinerScene(tmod);
    this.dessinerFinArbre(this.ctx, tmod);
    this.dessinerPause(this.ctx, tmod);
    this.majBoutonPause();
    if (this.iris && !this.iris.dessiner(this.ctx, tmod)) this.iris = null;
  }

  dessinerScene(tmod) {
    const ctx = this.ctx, jeu = this.jeu;
    ctx.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
    ctx.clearRect(0, 0, SCENE, SCENE);
    const s = this.sprites;
    if (this.gromelin) { this.dessinerGromelin(ctx, tmod); return; }
    if (this.ornegon) { this.dessinerOrnegon(ctx); return; }
    if (this.evolution) { this.dessinerEvolution(ctx, tmod); return; }
    if (this.nouvelle) { this.dessinerNouvelle(ctx); return; }
    // La carte fermée par un autre chemin (une partie lancée, le menu) : son champ s'en va.
    if (!this.carteForet && this.champCarte && this.champCarte.style.display !== 'none') this.poserChampCarte();
    if (this.carteForet) { this.dessinerCarteForet(ctx, tmod); return; }
    if (this.bassin) { this.dessinerBassin(ctx, tmod); this.dessinerCine(ctx, tmod); return; }
    if (this.lieu) {
      this.dessinerLieu(ctx, tmod);
      this.dessinerDialogue(ctx, tmod);
      this.dessinerOuverture(ctx, tmod);
      this.dessinerCine(ctx, tmod);
      return;
    }

    // 1. LE FOND — l'image 3 du cadre, posée sous le plateau (DP_SKIN_DOWN).
    //    C'est le vert profond des racines : sans lui, le plateau flotte.
    if (s.cadre) poserRendu(ctx, rendre(s.cadre, CADRE_FOND, 100), 0, 0);
    else { ctx.fillStyle = '#241c3a'; ctx.fillRect(0, 0, LARGEUR, HAUTEUR); }

    if (jeu) {
      for (const e of jeu.eList) this.dessinerElement(ctx, e, e.px, e.py);
      // La pièce en cours flotte entre deux cases : elle a ses propres positions.
      if (jeu.piece) for (const c of jeu.piece.cases()) this.poser(ctx, c.e, c.x, c.y);
      // Puis tout ce qui vole. L'ordre est celui des profondeurs de Flash :
      // les particules derrière, les créatures, les tirs devant.
      this.dessinerVol(ctx);
      this.dessinerActifs(ctx);
      bougerEclats(ctx, tmod);
    }

    // 2. LE MONTANT — l'image 2, devant le plateau (DP_SKIN_MIDDLE) : c'est le
    //    panneau de la colonne de droite, où vit la fée.
    if (s.cadre) poserRendu(ctx, rendre(s.cadre, CADRE_MILIEU, 100), 0, 0);

    // 3. L'INTERFACE (DP_INTER), puis le feuillage qui passe par-dessus tout.
    if (jeu) this.dessinerInterface(ctx, tmod);
    if (s.cadre) poserRendu(ctx, rendre(s.cadre, CADRE_DESSUS, 100), 0, 0);

    // 4. LA NUIT NOIRE d'un impy : elle éteint TOUT, interface comprise, et ne
    //    laisse qu'un rond autour de la pièce. C'est pour ça qu'elle vient ici,
    //    après le reste.
    this.dessinerNuitNoire(ctx);

    // 5. La bulle de la fée, le bouquet d'ouverture, et s'il faut mourir, le
    //    rideau par-dessus tout.
    this.dessinerDialogue(ctx, tmod);
    this.dessinerOuverture(ctx, tmod);
    this.dessinerCine(ctx, tmod);
  }

  /**
   * Aventure.initStep(2) — le niveau est gagné : la fée file vers le haut de
   * l'écran (trg = milieu, −30 ; flForceWay, plus d'esquive), par-dessus le
   * plateau qui reste tel quel. Aventure.update, étape 2 : au bout d'au moins
   * vingt images, et une fois la fée sortie (y < −10) ou tombée, `endGame`
   * — ici `apres` : le panneau d'expérience sur le cadre vide, ou
   * directement le niveau suivant et sa gerbe.
   */
  commencerEnvol(apres) {
    const f = this.champ && this.champ.faerieList && this.champ.faerieList[0];
    if (f && !f.flDeath && this.jeu) {
      f.flForceWay = true;
      f.trg = { x: this.jeu.largeur * 0.5, y: -30 };
    }
    this.transition = { phase: 'envol', t: 0, fee: f || null, apres: apres || null };
  }

  majTransition(tmod) {
    const tr = this.transition;
    if (!tr) return;
    // Un autre écran a pris la main (partie perdue, lieu, bassin, nouvelle) :
    // l'envol n'a plus lieu d'être.
    if (this.lieu || this.bassin || this.cine || this.nouvelle) { this.transition = null; return; }
    /*
     * EN PAUSE, L'ENVOL ATTEND. « Lorsqu'on fait pause pendant l'animation de
     * fin de niveau, la pause se retire toute seule pour passer au niveau
     * suivant. » Manager.update ne fait plus tourner le slot tant que flPause
     * tient : l'étape 2 d'Aventure, fée et compte d'images compris, se fige
     * avec le reste. Ici la fée se figeait bien (la boucle ne fait plus de
     * pas), mais ce compte-ci vit dans le DESSIN, qui tourne en pause : il
     * courait jusqu'à 110 images, `apres` ouvrait le niveau suivant, et
     * nouvellePartie levait au passage la pause que le joueur venait de
     * poser. Le niveau suivant attend donc la reprise.
     */
    if (this.pause) return;
    tr.t += tmod;
    const f = tr.fee;
    const partie = !f || f.flDeath || f.y < -10;
    // Une fée coincée ne retient pas la suite plus de trois secondes et demie.
    if ((tr.t >= 20 && partie) || tr.t > 110) {
      this.transition = null;
      if (tr.apres) tr.apres();
    }
  }


  /**
   * Frog.mt — chez ORNEGON. La grenouille demande à la fée ses sorts préférés :
   * une barre par sort appris, un curseur par barre, et chaque réglage écrit
   * `$spellCoef` — le goût qui pèse dans le choix des sorts en pleine partie.
   * Les barres sont de vrais curseurs : on appuie, le curseur vient au doigt
   * et le suit tant qu'on glisse (voir saisirBarreOrnegon). Un simple clic
   * sans appui le pousse encore de cinq pixels, comme l'original.
   *
   * @param {object} o  { fee, surFermer }
   */
  ouvrirOrnegon(o) {
    this.finArbre = null;
    this.bassin = null;
    this.lieu = null;
    this.jeu = null;
    this.champ = null;
    this.cine = null;
    this.ouverture = null;
    this.nouvelle = null;
    this.dialogue = null;
    this.pause = false;
    this.carteForet = null;
    const fee = o.fee;
    // UNE BARRE PAR SORT, pas par apprentissage. Un sort appris deux fois (le
    // tirage de setNextLevelUp peut retomber sur un sort déjà su, voir
    // Fee.sortsConnus) est deux fois dans `$spell` : Frog.initSpellBars
    // dessinait deux barres pour un seul goût, `$spellCoef[sid]`. La fiche
    // garde ses deux entrées ; c'est l'affichage qui n'en montre qu'une.
    const tous = fee && fee.sortsConnus ? fee.sortsConnus().map((x) => x.sid)
      : (fee && fee.sorts ? fee.sorts : []);
    const sorts = tous
      .filter((sid, i) => sid !== null && sid !== undefined && sid < 20 && tous.indexOf(sid) === i);
    this.ornegon = {
      fee,
      sorts,
      surFermer: o.surFermer || null,
      survole: null,
      // Le curseur garde SA position en pixels : le goût n'est écrit qu'en
      // dixièmes, et le recalculer à chaque image le ferait revenir en
      // arrière — cinq pixels n'y changent pas toujours un dixième.
      positions: {},
    };
    for (const sid of sorts) {
      this.ornegon.positions[sid] = ORNEGON.centre + ((this.coefDuSort(sid) / 10) - 1) * 58;
    }
    return this.ornegon;
  }

  dessinerOrnegon(ctx) {
    const s = this.sprites, or = this.ornegon;
    if (s.ecranOrnegon) poserRendu(ctx, rendre(s.ecranOrnegon, 1, 100), 0, 0);
    else { ctx.fillStyle = '#1c3a24'; ctx.fillRect(0, 0, SCENE, SCENE); }

    // Le salut de la grenouille (fieldFrog) — dix pixels, rouge sombre, dans
    // la bulle de gauche.
    const fee = or.fee;
    ctx.font = 'bold 9px Verdana, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgb(126,16,1)';
    const salut = decouperTexte(ctx,
      T('minipixiz.ornegon.salut', 'Salut,\n{nom} !\nDis-moi quels sont tes sorts préférés...',
        { nom: fee ? fee.fs.$name : '' }),
      ORNEGON.texteL);
    let sy = ORNEGON.texteY;
    for (const l of salut) { ctx.fillText(l, ORNEGON.texteX, sy); sy += 11; }

    // Frog.initSpellBars : les barres à x = 99 depuis y = 12, serrées si la
    // fée sait beaucoup de sorts.
    or.zones = [];
    const n = or.sorts.length;
    const pas = Math.min(20, (SCENE - 22) / Math.max(1, n));
    let y = ORNEGON.barreY;
    for (const sid of or.sorts) {
      if (s.barreSort) poserRendu(ctx, rendre(s.barreSort, 1, 100), ORNEGON.barreX, y);
      if (s.sortSymbole && s.sortSymbole.etats.some((e) => e.frame === sid + 1)) {
        poserRendu(ctx, rendre(s.sortSymbole, sid + 1, 100), ORNEGON.barreX, y);
      }
      const bx = or.positions[sid];
      if (s.curseurSort) poserRendu(ctx, rendre(s.curseurSort, 1, 100), ORNEGON.barreX + bx, y);
      or.zones.push({ sid, x: ORNEGON.barreX + 10, y: y - 9, l: 130, h: Math.max(18, pas),
        curseur: bx });
      y += pas;
    }

    // Le nom du sort visé (fieldSpell), en blanc au bas.
    if (or.survole !== null && or.survole !== undefined) {
      const X = coffre.MinipixizSorts;
      const sort = X && X.nouveauSort(or.survole);
      if (sort) {
        ctx.font = 'bold 14px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(sort.nom(), ORNEGON.nomX, ORNEGON.nomY);
      }
    }
    this.dessinerBoutonQuitter(ctx, ORNEGON_QUITTER);
  }

  coefDuSort(sid) {
    const fs = this.ornegon.fee.fs;
    if (!Array.isArray(fs.$spellCoef)) fs.$spellCoef = [];
    if (fs.$spellCoef[sid] === null || fs.$spellCoef[sid] === undefined) {
      fs.$spellCoef[sid] = 10;
    }
    return fs.$spellCoef[sid];
  }

  /*
   * Le curseur d'une barre, porté en `bx` (pixels depuis le début de la
   * barre, entre 17 et 133 comme Frog.clickBar) ; le goût s'en déduit comme
   * dans Frog.release : c = 1 + (bx − 75)/58, gardé en dixièmes (0 à 20).
   */
  placerCurseurOrnegon(sid, bx) {
    const or = this.ornegon;
    bx = Math.max(17, Math.min(133, bx));
    or.positions[sid] = bx;
    this.coefDuSort(sid);
    or.fee.fs.$spellCoef[sid] = Math.floor((1 + (bx - ORNEGON.centre) / 58) * 10);
  }

  saisirBarreOrnegon(x, y, id) {
    const or = this.ornegon;
    const barre = (or.zones || []).find((z) => x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h);
    if (!barre) return false;
    or.glisse = { sid: barre.sid, id };
    // Au doigt, pas de survol : le nom du sort s'affiche pendant qu'on règle.
    or.survole = barre.sid;
    this.placerCurseurOrnegon(barre.sid, x - ORNEGON.barreX);
    return true;
  }

  glisserBarreOrnegon(x) {
    const or = this.ornegon;
    if (!or || !or.glisse) return;
    this.placerCurseurOrnegon(or.glisse.sid, x - ORNEGON.barreX);
  }

  clicOrnegon(x, y) {
    const or = this.ornegon;
    if (or.avalerClic) { or.avalerClic = false; return; }
    const barre = (or.zones || []).find((z) => x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h);
    if (!barre && x >= ORNEGON_QUITTER.x && y >= ORNEGON_QUITTER.y) {
      const f = or.surFermer;
      this.ornegon = null;
      this.gromelin = null;
      this.evolution = null;
      if (f) f();
      return;
    }
    for (const z of (barre ? [barre] : [])) {
      if (x < z.x || x > z.x + z.l || y < z.y || y > z.y + z.h) continue;
      // Frog.clickBar : cinq pixels vers le doigt, entre 17 et 133 — le clic
      // sans appui préalable (le glisser l'a déjà réglé sinon).
      const local = x - ORNEGON.barreX;
      const bx = or.positions[z.sid];
      this.placerCurseurOrnegon(z.sid, local < bx ? bx - 5 : bx + 5);
      return;
    }
  }

  /**
   * Mission.mt — chez GROMELIN. On toque, la porte s'ouvre (ou pas), Gromelin
   * parle, et s'il a du travail on entre : le panneau des missions — titre,
   * énoncé, difficulté, récompense, les flèches pour en changer —, puis le
   * panneau d'envoi où l'on coche les fées et où la chance de succès s'affiche.
   * Valider scelle la mission et referme la porte.
   *
   * @param {object} o
   *   carte       la fiche (les missions y sont, l'envoi y écrit)
   *   dial        les répliques de l'accueil, avec les marqueurs openDoor /
   *               closeDoor / gotoMission de Mission.init
   *   fees        les fiches des fées en bocal, prêtes à partir
   *   surFermer   () → retour à la clairière
   *   surAccepter (résultat) → la mission est scellée, la fiche a changé
   */
  ouvrirChezGromelin(o) {
    this.finArbre = null;
    this.bassin = null;
    this.lieu = null;
    this.jeu = null;
    this.champ = null;
    this.cine = null;
    this.ouverture = null;
    this.nouvelle = null;
    this.dialogue = null;
    this.ornegon = null;
    this.gromelin = null;
    this.evolution = null;
    this.pause = false;
    this.carteForet = null;
    this.gromelin = {
      carte: o.carte,
      dial: (o.dial || []).slice(),
      fees: o.fees || [],
      surFermer: o.surFermer || null,
      surAccepter: o.surAccepter || null,
      frame: 1,
      etape: 1,                        // 1 dialogue, 2 panneau, 4 envoi, 11 rideau
      porteOuverte: false,
      bulle: null,
      timer: 0,
      index: 0,
      coches: [],
      zones: [],
    };
    return this.gromelin;
  }

  avancerGromelin(tmod) {
    const g = this.gromelin;
    if (g.bulle) {
      g.bulle.timer -= tmod;
      if (g.bulle.timer <= 0) g.bulle = null;
      return;
    }
    if (g.etape === 11) {
      g.timer -= tmod;
      if (g.timer < 0 && g.surFermer) { const f = g.surFermer; this.gromelin = null; f(); }
      return;
    }
    if (g.etape !== 1 || !g.dial.length) return;
    const d = g.dial[0];
    if (d.time > 0) { d.time -= tmod; return; }
    g.dial.shift();
    // Mission.playDial : les marqueurs pilotent la porte et la suite.
    if (d.txt === 'openDoor') { g.frame = 2; g.porteOuverte = true; return; }
    if (d.txt === 'closeDoor') { g.frame = 1; g.etape = 11; g.timer = 16; return; }
    if (d.txt === 'gotoMission') { g.frame = 3; g.etape = 2; return; }
    g.bulle = { texte: d.txt, timer: 18 + d.txt.length * 1.9 };
  }

  dessinerGromelin(ctx, tmod) {
    const s = this.sprites, g = this.gromelin;
    this.avancerGromelin(tmod);
    if (!this.gromelin) return;        // la porte vient de se refermer
    g.zones = [];
    if (s.ecranMission) poserRendu(ctx, rendre(s.ecranMission, g.frame, 100), 0, 0);
    else { ctx.fillStyle = '#2a1c10'; ctx.fillRect(0, 0, SCENE, SCENE); }

    const M = coffre.MinipixizMissions;
    if (g.etape === 2 || g.etape === 4) {
      const infos = g.carte.$mission || [];
      const info = infos[g.index];
      if (!g.decrit || g.decrit.index !== g.index) {
        g.decrit = info ? Object.assign({ index: g.index },
          M.decrireDansLaLangue ? M.decrireDansLaLangue(info) : M.decrire(info)) : null;
      }
      // Les flèches (s0/s1) : dans le fichier, le « bouton » est le RAIL doré
      // lui-même — le clip 994 n'est que la bande de 26 × 192 posée à 16,75 et
      // 223,25 (frame 3 de `mission`), sans le moindre glyphe par-dessus. La
      // zone doit donc couvrir le rail que le joueur voit, du haut en bas —
      // c'est là qu'il touche pour feuilleter les six missions du jour.
      g.zones.push({ quoi: 'avant', x: 3.75, y: 37.75, l: 26, h: 192 });
      g.zones.push({ quoi: 'apres', x: 210.25, y: 37.75, l: 26, h: 192 });
      if (g.etape === 2 && info) this.dessinerFlechesGromelin(ctx, g, infos.length);
      // Ceinture : le panneau ne doit JAMAIS rester muet. `accueil` refuse
      // désormais d'ouvrir sur une liste vide, mais une fiche ancienne ou une
      // offre disparue en cours de route mènerait ici, devant un parchemin nu
      // dont rien ne dit s'il est vide ou gelé.
      if (!info && g.etape === 2) {
        ctx.textBaseline = 'top';
        ctx.textAlign = 'center';
        ctx.font = '10px Verdana, Arial, sans-serif';
        ctx.fillStyle = 'rgb(81,61,47)';
        for (const [k, l] of decouperTexte(ctx,
          T('minipixiz.gromelin.rienAProposer', 'Gromelin n\'a plus rien à proposer aujourd\'hui. Repassez demain.'), 160).entries()) {
          ctx.fillText(l, SCENE * 0.5, 90 + k * 12);
        }
        ctx.textAlign = 'left';
      }
      if (g.decrit && g.etape === 2) {
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        // fieldTitle — seize pixels (fontHeight 320), écru rgb(239,230,216),
        // aligné à GAUCHE dans sa boîte posée en (5,75 ; 5,95), large de 234.
        ctx.font = 'bold 16px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
        ctx.fillStyle = 'rgb(239,230,216)';
        let ty = 5.95;
        for (const l of decouperTexte(ctx, g.decrit.titre, 230)) {
          ctx.fillText(l, 5.75, ty); ty += 17;
        }
        // fieldDesc — dix pixels, brun, boîte en (36,45 ; 48,3) large de 165 ;
        // displayMission recentre son _y autour de 96 selon la hauteur.
        ctx.font = '10px Verdana, Arial, sans-serif';
        ctx.fillStyle = 'rgb(81,61,47)';
        const lignes = decouperTexte(ctx, g.decrit.enonce, 160);
        let dy = 96 - (lignes.length * 11) * 0.5;
        for (const l of lignes) { ctx.fillText(l, 36.45, dy); dy += 11; }
        // fieldInfo — même boîte à gauche, sous l'énoncé (36,6 ; 171,45).
        const L = coffre.MinipixizLangue;
        const rang = (L.MISSION_DIF_RANK || [])[info[0]] || '';
        const type = L.MISSION[info[1]] ? (L.dansLaLangue ? L.dansLaLangue('MISSION', [info[1], 'type'])
          : L.MISSION[info[1]].type) : '';
        const inf = [T('minipixiz.mission.type', 'type: {type}', { type: type || '' }),
          T('minipixiz.mission.difficulte', 'difficulté: {rang}', { rang }),
          T('minipixiz.mission.duree', 'durée: {n} jours', { n: info[2] })];
        let iy = 173.4;
        for (const l of inf) { ctx.fillText(l, 36.6, iy); iy += 11; }
        // La récompense, dans son alvéole, à moitié de taille.
        const I = coffre.MinipixizInventaire;
        const dp = I && I.dessinObjet(info[3]);
        if (dp && s[dp.cle]) {
          poserRendu(ctx, rendre(s[dp.cle], dp.frame, 50, undefined, dp.parties),
            RECOMPENSE.x, RECOMPENSE.y);
        }
        // butAccept — un bouton-TEXTE (DefineEditText 1000), sans plaque :
        // « accepter la mission! » en rgb(213,185,151), boîte de 125 posée en
        // (57,3 ; 223,3), texte au ras de sa gouttière.
        ctx.fillStyle = 'rgb(213,185,151)';
        ctx.fillText(T('minipixiz.mission.accepter', 'accepter la mission!'), 59.3, 225.3);
        g.zones.push({ quoi: 'accepter', x: 57.3, y: 223.3, l: 125.5, h: 16 });
      }
    }

    if (g.etape === 4) {
      // Le panneau d'envoi. La frame 4 RETIRE le titre de la mission et pose à
      // sa place l'en-tête statique (EditText 1004, écru, en 10,1 ; 6,9) — ses
      // deux lignes sont celles du fichier, coupure comprise.
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.font = '10px Verdana, Arial, sans-serif';
      ctx.fillStyle = 'rgb(239,230,216)';
      ctx.fillText(T('minipixiz.mission.selectionner', 'selectionner une ou plusieurs fées'), 10.1, 8.9);
      ctx.fillText(T('minipixiz.mission.pourCetteMission', 'pour cette mission'), 10.1, 20.9);
      // Une ligne par fée en bocal, sa case à cocher, et la chance de succès
      // qui bouge à chaque coche.
      for (let i = 0; i < g.fees.length; i++) {
        const y = 54 + i * 16;
        if (s.caseMission) {
          poserRendu(ctx, rendre(s.caseMission, g.coches[i] ? 2 : 1, 100), 40, y);
        }
        ctx.fillStyle = 'rgb(91,71,53)';
        ctx.fillText(g.fees[i].$name, 44, y + 2);
        g.zones.push({ quoi: 'coche', i, x: 40, y: y - 2, l: 156, h: 16 });
      }
      // « chance de succes: » (EditText 1009 en 36,55 ; 202,95) et le
      // pourcentage (fieldPrc, EditText 1010 en 120,65 ; 202,9) — deux champs
      // alignés à gauche, comme dans le fichier.
      ctx.fillStyle = 'rgb(91,71,53)';
      ctx.fillText(T('minipixiz.mission.chance', 'chance de succes:'), 36.55, 204.95);
      const cochees = g.fees.filter((f, i) => g.coches[i]);
      const prc = cochees.length
        ? Math.floor(M.chances(g.carte.$mission[g.index], cochees, g.carte) * 100) : 0;
      ctx.fillText(prc + '%', 120.65, 204.9);
      // butAccept de la frame 4 — même bouton-texte, même boîte.
      ctx.fillStyle = 'rgb(213,185,151)';
      ctx.fillText(T('minipixiz.mission.valider', 'valider la mission'), 59.3, 224.8);
      g.zones.push({ quoi: 'valider', x: 57.3, y: 222.8, l: 125.5, h: 16 });
    }

    // La bulle de Gromelin — sans portrait ; avant l'ouverture elle vient du
    // coin (les coups frappés), ensuite de la porte.
    if (g.bulle) {
      this.dessinerBulleTexte(ctx, g.bulle.texte,
        g.porteOuverte ? BULLE_PORTE.x : 8, g.porteOuverte ? BULLE_PORTE.y : 8,
        g.porteOuverte);
    }
    this.dessinerBoutonQuitter(ctx);
  }

  /*
   * LES FLÈCHES DES RAILS. Le rail doré suffit au bureau — la main de Flash
   * s'y allume au survol —, mais rien ne le DIT : au doigt, sans survol, le
   * joueur ne devinait pas qu'on y feuillette les six missions du jour (« pas
   * de flèches à gauche et à droite pour naviguer entre les missions chez
   * Gromelin »). On y pose donc la flèche du jeu lui-même, celle qui fait
   * défiler les objets à ranger au sac (flecheExtra, l'aile gauche
   * retournée), au milieu de chaque rail, et seulement s'il y a une mission
   * de ce côté-là — comme elle. La zone touchée reste le rail entier.
   */
  dessinerFlechesGromelin(ctx, g, n) {
    const s = this.sprites;
    const y = 37.75 + 192 * 0.5;
    for (const [sens, x] of [[-1, 3.75 + 13], [1, 210.25 + 13]]) {
      const visible = sens < 0 ? g.index > 0 : g.index < n - 1;
      if (!visible) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sens, 1);
      // Une ombre brune sous l'aile blanche : sur l'or du rail, le blanc seul
      // se perdait.
      ctx.fillStyle = 'rgba(81,61,47,0.55)';
      ctx.beginPath();
      ctx.moveTo(-3.6, -10.6);
      ctx.lineTo(8.6, 0);
      ctx.lineTo(-3.6, 10.6);
      ctx.closePath();
      ctx.fill();
      if (s.flecheExtra) poserRendu(ctx, rendre(s.flecheExtra, 1, 100), 0, 0);
      ctx.restore();
    }
  }

  // Le corps d'une bulle de dialogue, sans locuteur — Gromelin parle derrière
  // sa porte.
  dessinerBulleTexte(ctx, texte, x, y, pointe) {
    ctx.font = '9px Verdana, Arial, sans-serif';
    const w = Math.min(Math.max(70, texte.length * 3), 130);
    const lignes = decouperTexte(ctx, texte, w - 8);
    const h = lignes.length * 11 + 8;
    const arrondi = (px, py, pw, ph, r, couleur) => {
      ctx.fillStyle = couleur;
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.arcTo(px + pw, py, px + pw, py + ph, r);
      ctx.arcTo(px + pw, py + ph, px, py + ph, r);
      ctx.arcTo(px, py + ph, px, py, r);
      ctx.arcTo(px, py, px + pw, py, r);
      ctx.fill();
    };
    arrondi(x - 2, y - 2, w + 4, h + 4, 8, '#AB9CC9');
    arrondi(x, y, w, h, 4, '#E7E3F0');
    if (pointe) {
      ctx.fillStyle = '#E7E3F0';
      ctx.beginPath();
      ctx.moveTo(x + 18, y + h - 1);
      ctx.lineTo(x + 30, y + h - 1);
      ctx.lineTo(x + 22, y + h + 10);
      ctx.fill();
    }
    ctx.fillStyle = 'rgb(108,89,159)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let ty = y + 4;
    for (const l of lignes) { ctx.fillText(l, x + w / 2, ty); ty += 11; }
  }

  clicGromelin(x, y) {
    const g = this.gromelin;
    // Une bulle en cours se laisse presser : le clic l'écourte.
    if (g.bulle) { g.bulle.timer = Math.min(g.bulle.timer, 6); return; }
    if (x > SCENE - 50 && y > SCENE - 50) {
      const f = g.surFermer;
      this.gromelin = null;
      if (f) f();
      return;
    }
    const M = coffre.MinipixizMissions;
    for (const z of (g.zones || [])) {
      if (x < z.x || x > z.x + z.l || y < z.y || y > z.y + z.h) continue;
      const n = (g.carte.$mission || []).length;
      if (z.quoi === 'avant') { g.index = Math.max(0, g.index - 1); return; }
      if (z.quoi === 'apres') { g.index = Math.min(n - 1, g.index + 1); return; }
      if (z.quoi === 'accepter') { g.etape = 4; g.frame = 4; g.coches = []; return; }
      if (z.quoi === 'coche') { g.coches[z.i] = !g.coches[z.i]; return; }
      if (z.quoi === 'valider') {
        const cochees = g.fees.filter((f, i) => g.coches[i]);
        if (!cochees.length) return;
        const resultat = M.accepter(g.carte, g.index, cochees);
        if (g.surAccepter) g.surAccepter(resultat);
        // Mission.validate → quit() : la porte se referme sur le marché conclu.
        const f = g.surFermer;
        this.gromelin = null;
        if (f) f();
        return;
      }
    }
  }

  /**
   * Manager.setPause — la pause. Le voile violet monte vite (pauseAlpha part de
   * −90 et se divise par deux à chaque image), le panneau s'affiche, et plus
   * rien ne bouge. Elle ne vaut que pendant une partie : les écrans d'attente
   * n'ont rien à suspendre.
   */
  basculerPause() {
    if (!this.pause && !this.peutPauser()) return;
    this.pause = !this.pause;
    if (this.pause) this.pauseAlpha = -90;
  }

  peutPauser() {
    return !!((this.jeu || this.bassin || this.lieu)
      && !this.cine && !this.nouvelle && !this.carteForet);
  }

  /**
   * LE BOUTON PAUSE DE LA PAGE. Au téléphone il n'y a ni P ni Échap : la
   * manette porte donc un bouton qui fait EXACTEMENT ce que fait P —
   * basculerPause, rien d'autre. La pause ne s'écrit pas dans le journal de
   * l'Arbre creux (rejeu.js) : pendant qu'elle dure le moteur ne fait aucun
   * pas, et le serveur ne rejoue que des pas. Une pause au doigt est donc
   * aussi invisible au rejeu qu'une pause au clavier.
   *
   * Son libellé suit l'état, quelle que soit la voie qui l'a changé (P, le
   * bouton, le plateau touché, ou la fenêtre passée derrière) ; il se retire
   * quand il n'y a rien à suspendre (classe `inerte`).
   */
  majBoutonPause() {
    const b = this.boutonPause;
    if (!b) return;
    const etat = this.pause ? 'pause' : (this.peutPauser() ? 'jeu' : 'inerte');
    if (etat === this.etatBoutonPause) return;
    this.etatBoutonPause = etat;
    b.textContent = this.pause ? T('minipixiz.pause.reprendre', '▶ reprendre') : T('minipixiz.pause.bouton', '❚❚ pause');
    b.setAttribute('aria-pressed', this.pause ? 'true' : 'false');
    b.setAttribute('aria-label', this.pause ? T('minipixiz.pause.reprendreLaPartie', 'Reprendre la partie')
      : T('minipixiz.pause.mettreEnPause', 'Mettre en pause'));
    if (b.classList) b.classList.toggle('inerte', etat === 'inerte');
  }

  // Un appareil sans clavier ni souris fine : le panneau dit de toucher.
  auDoigt() {
    try {
      return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) { return false; }
  }

  /**
   * LA PAUSE QUAND LA FENÊTRE PASSE DERRIÈRE. Le jeu vit dans une fenêtre du
   * bureau (ou un onglet) : le joueur clique le chat d'à côté, passe à une
   * autre fenêtre, cache l'onglet — et les billes tombaient sans lui. On pose
   * alors la pause de P, au panneau près, et rien d'autre : pas de reprise
   * au retour, il repart par P ou Échap comme d'une pause qu'il aurait prise.
   *
   * Seulement en pleine partie : pas sur une partie finie, le panneau
   * d'expérience, chez Ornegon ou Gromelin, la carte de la forêt — ces écrans
   * attendent déjà le joueur. Tous les modes (forêt, bassin, lieux) sont
   * solo : aucun n'est exclu.
   *
   * L'ENVOL de fin de niveau, lui, compte comme la partie : il n'attend
   * personne, il enchaîne sur le niveau suivant, dont les billes tomberaient
   * sans le joueur. Il était exclu tant que la pause ne lui survivait pas
   * (nouvellePartie la levait au bout de l'envol) ; maintenant qu'il l'attend
   * (majTransition), la fenêtre qui passe derrière le fige comme le reste.
   *
   * Et dans tous les cas, on LÂCHE tout : le `keyup` d'une flèche tenue part
   * vers l'autre fenêtre, et la pièce filerait seule au retour.
   */
  pauseAuto() {
    const en = this.entree;
    if (en) en.gauche = en.droite = en.bas = en.tourner = false;
    this.doigt = null;
    this.pulseTourner = 0;
    this.finPulseTourner = false;
    this.aideEnfoncee = false;
    this.pauseEnfoncee = false;
    if (this.pause) return false;
    // Pendant l'envol, la partie du niveau fini est close (`termine`) : c'est
    // l'envol qui tient lieu de partie.
    const envol = !!(this.transition && this.transition.phase === 'envol');
    const enPartie = (this.jeu || this.bassin || this.lieu)
      && (envol || !(this.jeu && this.jeu.termine))
      && !this.cine && !this.nouvelle && !this.carteForet
      && !this.evolution && !this.ornegon && !this.gromelin;
    if (!enPartie) return false;
    this.basculerPause();
    return this.pause;
  }

  dessinerPause(ctx, tmod) {
    if (!this.pause) return;
    this.pauseAlpha *= Math.pow(0.5, tmod);
    // Mc.setPercentColor(slot, prc, …) : un fondu linéaire vers le violet — un
    // aplat de cette couleur, à cette opacité, qui monte à son plafond en
    // quelques images.
    const v = VOILE_PAUSE;
    const prc = Math.min(v.max, v.max * (1 + this.pauseAlpha / 90));
    ctx.fillStyle = 'rgba(' + v.r + ',' + v.g + ',' + v.b + ',' + (prc / 100).toFixed(3) + ')';
    ctx.fillRect(0, 0, SCENE, SCENE);
    // Le panneau porte déjà le mot, en pleins et déliés — et une BANDE sous
    // lui (x 42…193, y 123…134), le champ de texte de mcPause dans root.swf.
    // Un champ de texte ne s'exporte pas en dessin : la bande restait vide, et
    // « appuyez sur P pour continuer » n'était plus visible. On l'écrit ici.
    if (this.sprites.panPause) {
      poserRendu(ctx, rendre(this.sprites.panPause, 1, 100), 0, 0);
      ctx.save();
      ctx.font = 'bold 8px Verdana, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.auDoigt() ? T('minipixiz.pause.consigneTactile', PAUSE_CONSIGNE_TACTILE)
        : T('minipixiz.pause.consigne', PAUSE_CONSIGNE), 117.35, 128.5);
      ctx.restore();
    }
  }

  /**
   * FaerieInfo.react / speak — la fée PARLE. Une bulle arrondie près de son
   * portrait, le temps de lire (18 images + 1,9 par lettre), une seule à la
   * fois. Sa rangée d'HUMEUR décide de ce qu'elle dit — et les trous de la
   * rangée sont ses silences.
   */
  /**
   * FaerieInfo.reactCombo — ce que le jeu d'origine fait d'une cascade.
   *
   * `Game.checkFallStats` additionne les maillons pondérés par leur rang
   * (`fs.list[i] × (i+1)`) et passe la somme à `faerieList[0].fi.reactCombo` :
   * au-delà de seize, la fée félicite ; au-delà de trente-six, elle s'emballe.
   * Sous seize, elle ne dit rien — et dans TOUS les cas, pas un chiffre ne
   * s'affiche. Les deux répliques se choisissent dans la rangée de son humeur,
   * si bien qu'une fée aigrie sait aussi bien dénigrer le coup que l'applaudir.
   */
  reactCombo(somme) {
    const L = coffre.MinipixizLangue || {};
    if (somme > 36) this.react(L.SUPER_COMBO_CHEER, 'SUPER_COMBO_CHEER');
    else if (somme > 16) this.react(L.COMBO_CHEER, 'COMBO_CHEER');
  }

  // \`nom\` : la table de langue.js d'où viennent les rangées. La rangée et la
  // ligne se tirent dans la table FRANÇAISE (ses trous sont les silences de
  // la fée) ; la ligne se lit ensuite au même rang dans la langue du joueur.
  react(rangees, nom) {
    const fee = this.fee;
    if (!fee || !rangees) return;
    const h = nombreSur(fee.fs.$humor, rangees.length);
    const rang = rangees[h];
    if (!rang || !rang.length) return;
    const j = Math.floor(Math.random() * rang.length);
    const L = coffre.MinipixizLangue;
    const brut = (nom && L && L.dansLaLangue) ? L.dansLaLangue(nom, [h, j]) : rang[j];
    const texte = this.enrichir(brut);
    if (texte) this.parler(texte);
  }

  // FaerieInfo.getRichStr — les mots à trous du dialogue.
  enrichir(str) {
    if (str === null || str === undefined) return null;
    const fee = this.fee;
    const L = coffre.MinipixizLangue || {};
    const O = coffre.MinipixizObjets;
    if (L.CLOUD_SHAPE && str.indexOf('$cloud') >= 0) {
      const k = Math.floor(Math.random() * L.CLOUD_SHAPE.length);
      str = str.split('$cloud').join(L.dansLaLangue ? L.dansLaLangue('CLOUD_SHAPE', [k]) : L.CLOUD_SHAPE[k]);
    }
    str = str.split('$name').join(fee.fs.$name);
    if (str.indexOf('$other') >= 0) {
      // Une autre fée de la fiche — et sans compagne, le silence.
      const liste = ((fee.carte || {}).$faerie || []).filter((f) => f && f !== fee.fs);
      if (!liste.length) return null;
      str = str.split('$other').join(liste[Math.floor(Math.random() * liste.length)].$name);
    }
    const gout = (quel) => {
      const l = ((fee.fs.$taste || [])[quel]) || [];
      const id = l.length ? 300 + l[Math.floor(Math.random() * l.length)] * 3 : 300;
      const it = O && O.info(id);
      return (it && it.nom) || T('minipixiz.fee.brioche', 'de la brioche');
    };
    if (str.indexOf('$like') >= 0) str = str.split('$like').join(gout(0));
    if (str.indexOf('$dislike') >= 0) str = str.split('$dislike').join(gout(1));
    return str;
  }

  parler(texte) {
    if (this.dialogue) return;         // Manager.slot.dial : une bulle à la fois
    this.dialogue = { texte: String(texte), timer: 18 + String(texte).length * 1.9 };
  }

  /**
   * FaerieInfo.reactAmbience — le bavardage de jeu. Toutes les ~cinq cents
   * images, la fée regarde le plateau : presque vide, elle sent la fin ; des
   * démons, elle crie ; trop plein, elle s'inquiète ; sinon, elle papote.
   */
  ambiance() {
    const L = coffre.MinipixizLangue || {};
    const jeu = this.jeu;
    if (!jeu || !jeu.coefRemplissage) return;
    let nom = 'AMBIANCE_NORMAL', rnd = 3;
    const c = jeu.coefRemplissage();
    if (c < 0.1) { nom = 'AMBIANCE_FINISH'; rnd = 3; }
    if (this.champ && this.champ.impList.length > 0) { nom = 'AMBIANCE_BATTLE'; rnd = 1; }
    if (c > 0.5) { nom = 'AMBIANCE_STRESS'; rnd = 2; }
    if (Math.floor(Math.random() * rnd) === 0) this.react(L[nom], nom);
  }

  dessinerDialogue(ctx, tmod) {
    const d = this.dialogue;
    if (!d) return;
    d.timer -= tmod;
    if (d.timer <= 0) { this.dialogue = null; return; }
    // Dialog.setSkin + Aventure.attachDialog, à la géométrie près : la largeur
    // suit le texte, la bulle s'accroche vers (190, 64) et sa pointe la relie
    // au portrait.
    ctx.font = '9px Verdana, Arial, sans-serif';
    const w = Math.min(Math.max(70, d.texte.length * 3), 130);
    const lignes = decouperTexte(ctx, d.texte, w - 8);
    const h = lignes.length * 11 + 8;
    const x = Math.min(190 - w * 0.5, SCENE - w - 4);
    const y = 64;
    const arrondi = (px, py, pw, ph, r, couleur) => {
      ctx.fillStyle = couleur;
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.arcTo(px + pw, py, px + pw, py + ph, r);
      ctx.arcTo(px + pw, py + ph, px, py + ph, r);
      ctx.arcTo(px, py + ph, px, py, r);
      ctx.arcTo(px, py, px + pw, py, r);
      ctx.fill();
    };
    arrondi(x - 2, y - 2, w + 4, h + 4, 8, '#AB9CC9');
    arrondi(x, y, w, h, 4, '#E7E3F0');
    // La pointe, vers le haut — c'est de là que vient la voix.
    const px = Math.min(x + w - 14, 190 - 6);
    ctx.fillStyle = '#E7E3F0';
    ctx.beginPath();
    ctx.moveTo(px, y + 1);
    ctx.lineTo(px + 12, y + 1);
    ctx.lineTo(px + 9, y - 9);
    ctx.fill();
    ctx.fillStyle = 'rgb(108,89,159)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let ty = y + 4;
    for (const l of lignes) { ctx.fillText(l, x + w / 2, ty); ty += 11; }
    // Et RIEN d'autre. Le médaillon de la parleuse — `Dialog.setPic`, qui
    // accroche « mcDialogPicture » à quarante-quatre pixels sur la gauche — n'a
    // qu'un seul appelant dans tout le jeu : `Menu.attachDialog`, la clairière,
    // où la fée n'a pas de cadre à elle et où la pointe est justement masquée.
    // En partie, `Aventure.attachDialog` ne pose que le panneau et sa pointe,
    // qu'il vise sur x = 190 — le cadre du portrait. Redessiner la fée à côté
    // de sa propre bulle doublait ce que la pointe désignait déjà.
  }

  /**
   * News.setNews — l'écran des bonnes nouvelles : un relais gagné (avec la
   * photo du lieu) ou un record à l'arbre creux. Il attend qu'on le quitte par
   * son bouton, et alors seulement la clairière revient.
   *
   * @param {object} o  { genre: 'relais'|'record', numero, nom, score, surFermer }
   */
  ouvrirNouvelle(o) {
    this.cine = null;
    this.ouverture = null;
    this.nouvelle = o || {};
  }

  /**
   * base/Aventure.initExpPanel — LA MONTÉE DE NIVEAU.
   *
   * `tryToCloseGame` est appelé à la fin de CHAQUE niveau qui n'est pas un
   * multiple de vingt : la partie s'arrête, et si la fée a de quoi monter
   * (`getNextExpLimit() <= $exp`), le jeu ouvre ce panneau AVANT d'enchaîner.
   * Deux cases, et il faut choisir : un point de caractéristique, ou le sort
   * que `setNextLevelUp` lui a réservé. `$next` porte les deux depuis sa
   * naissance ; l'icône se lit dans la bande `evolution`, à l'image `n+1`
   * pour la caractéristique et `n+11` pour le sort.
   *
   * Rien de tout cela n'existait dans le portage : l'expérience s'accumulait
   * sans jamais rien donner, et l'affichage la bornait à 99,9 % pour cacher
   * qu'elle dépassait depuis longtemps.
   *
   * @param {object} o  { fi, surChoix(choix) }
   */
  ouvrirEvolution(o) {
    this.cine = null;
    this.ouverture = null;
    // Aventure.setPanel : le panneau jaillit sur le ressort de la gerbe
    // jusqu'à 80 %, et se refermera à zéro après le choix.
    this.evolution = Object.assign({ survole: null, sc: 0, vit: 0, trg: PANNEAU_EXP_ECHELLE,
      sortie: false, choix: null }, o || {});
  }

  // Les cases à l'ÉCRAN : le panneau est dessiné à son échelle du moment
  // (80 % au repos), autour du centre de la scène.
  casesEvolutionEcran() {
    const e = this.evolution;
    const k = Math.max(0, ((e && e.sc) || 0) / 100);
    return this.casesEvolution().map((c) => ({
      i: c.i,
      x: SCENE * 0.5 + (c.x - SCENE * 0.5) * k,
      y: SCENE * 0.5 + (c.y - SCENE * 0.5) * k,
      r: 30 * k,
    }));
  }

  // initExpSlot : `mc._x = (i*2-1) × 46`, `mc._y = 15`, dans un panneau centré.
  casesEvolution() {
    return [0, 1].map((i) => ({
      i,
      x: SCENE * 0.5 + (i * 2 - 1) * 46,
      y: SCENE * 0.5 + 15,
    }));
  }

  clicEvolution(x, y) {
    const e = this.evolution;
    if (!e) return;
    for (const c of this.casesEvolutionEcran()) {
      if (Math.abs(x - c.x) > c.r || Math.abs(y - c.y) > c.r) continue;
      // Un choix impossible (pas de sort à apprendre) ne compte pas.
      if (c.i === 1 && (e.fi.fs.$next[1] === null || e.fi.fs.$next[1] === undefined)) return;
      if (e.sortie) return;
      // initExpSlot.onPress : `fi.levelUp(i)` puis `panel.trg = 0` — le
      // panneau se referme, et la suite ne se joue qu'une fois refermé
      // (movePanel : `_xscale < 0` → removeMovieClip → tryToCloseGame).
      e.sortie = true;
      e.trg = 0;
      e.choix = c.i;
      return;
    }
  }

  dessinerEvolution(ctx, tmod) {
    const s = this.sprites, e = this.evolution;
    const fi = e.fi;
    // Aventure.movePanel : le ressort de la gerbe, vers 80 % puis vers zéro.
    tmod = tmod || 1;
    const ds = e.trg - e.sc;
    e.vit += Math.max(-10, Math.min(ds * 0.1, 10)) * tmod;
    e.vit *= Math.pow(0.75, tmod);
    e.sc += e.vit * tmod;
    if (e.sortie && e.sc < 0) {
      this.evolution = null;
      if (e.surChoix) e.surChoix(e.choix);
      return;
    }
    // Dessous : en forêt, le cadre VIDE — tryToCloseGame a fait `game.kill()`,
    // le plateau n'est plus là ; ailleurs (donjon), le voile sombre d'avant.
    if (!this.lieu && s.cadre) {
      poserRendu(ctx, rendre(s.cadre, CADRE_FOND, 100), 0, 0);
      poserRendu(ctx, rendre(s.cadre, CADRE_MILIEU, 100), 0, 0);
      poserRendu(ctx, rendre(s.cadre, CADRE_DESSUS, 100), 0, 0);
    } else {
      ctx.fillStyle = 'rgba(12,20,10,.55)';
      ctx.fillRect(0, 0, SCENE, SCENE);
    }
    const k = Math.max(0.01, e.sc / 100);
    ctx.save();
    ctx.translate(SCENE * 0.5, SCENE * 0.5);
    ctx.scale(k, k);
    ctx.translate(-SCENE * 0.5, -SCENE * 0.5);
    this.dessinerPanneauEvolution(ctx, s, e, fi);
    ctx.restore();
  }

  dessinerPanneauEvolution(ctx, s, e, fi) {
    if (s.expPanneau) {
      const r = rendre(s.expPanneau, 1, 100);
      poserRendu(ctx, r, SCENE * 0.5, SCENE * 0.5);
    }
    const S = coffre.MinipixizSorts;
    const F = coffre.MinipixizFee;
    const noms = [null, null];
    const resumes = [null, null];
    for (const c of this.casesEvolution()) {
      const n = fi.fs.$next[c.i];
      const vide = (n === null || n === undefined);
      if (s.expChoix) poserRendu(ctx, rendre(s.expChoix, 1, 100), c.x, c.y);
      // `mc.e.gotoAndStop(n+1+i*10)` — et 60, hors de la bande, quand il n'y a
      // rien à offrir : la case reste nue.
      if (!vide && s.expIcone) {
        poserRendu(ctx, rendre(s.expIcone, n + 1 + c.i * 10, 100), c.x, c.y);
      }
      // `setNextLevelUp` ne réserve un sort que s'il en existe un que la fée ne
      // connaît pas, à sa portée et dans ses moyens de mana — au premier niveau,
      // souvent aucun. La case reste nue, comme dans le jeu ; mais une case nue
      // ET muette, sur laquelle on tape sans effet, ne se distingue pas d'un
      // écran gelé. On dit donc qu'il n'y a rien là.
      if (vide) continue;
      if (c.i === 0) {
        noms[0] = T('minipixiz.evolution.plusUn', '+1 en {carac}', {
          carac: (F && F.NOM_CARAC[n] && (F.nomCarac ? F.nomCarac(n) : F.NOM_CARAC[n])) || '?' });
        resumes[0] = (F && F.RESUME_CARAC[n] && (F.resumeCarac ? F.resumeCarac(n) : F.RESUME_CARAC[n])) || null;
      } else {
        // `initExpSlot` lit le nom sur le SORT lui-même — `Spell.newSpell(n)
        // .getName()` — et sa description en bulle (`Mc.makeHint`, 120 px).
        // Le portage cherchait un champ `nom` dans la table de tirage, qui n'en
        // porte pas : il retombait toujours sur « un nouveau sort », et le
        // joueur ne savait pas ce qu'on lui offrait.
        const sort = S && S.nouveauSort ? S.nouveauSort(n, null) : null;
        noms[1] = (sort && sort.nom && sort.nom()) || T('minipixiz.evolution.nouveauSort', 'un nouveau sort');
        resumes[1] = (sort && sort.description && sort.description()) || null;
      }
    }
    // expPanel.fieldName : « Faites votre choix ! », REMPLACÉ au survol par le
    // nom de ce qu'on désigne, et rendu au rollOut (initExpSlot.onRollOver).
    // Rien d'autre ne s'écrit sans survol — c'est le jeu d'origine, et c'est ce
    // que les joueurs ont redemandé. Au doigt, le premier appui sur une case
    // vaut survol (voir brancherToucher), le suivant confirme.
    const sv = this.evolution.survole;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    // L'illustration est chargée : sans liseré, le texte s'y perd.
    const ecrire = (t, x, y) => {
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(24,12,40,.85)';
      ctx.strokeText(t, x, y);
      ctx.fillStyle = '#ffeeb8';
      ctx.fillText(t, x, y);
    };
    ctx.font = 'bold 9px Verdana, Arial, sans-serif';
    ecrire((sv === null || sv === undefined ? null : noms[sv]) || T('minipixiz.evolution.choix', 'Faites votre choix !'),
      SCENE * 0.5, SCENE * 0.5 - 38);
    // La case sans offre garde sa note grise : nue, muette et sans survol, on
    // la prendrait pour un écran gelé.
    ctx.font = 'bold 8px Verdana, Arial, sans-serif';
    for (const c of this.casesEvolution()) {
      if (noms[c.i] || c.i !== 1) continue;
      for (const [k, ligne] of decouperTexte(ctx, T('minipixiz.evolution.rien', 'rien à apprendre'), 84).entries()) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(24,12,40,.7)';
        ctx.strokeText(ligne, c.x, c.y + 34 + k * 9);
        ctx.fillStyle = 'rgba(255,238,184,.5)';
        ctx.fillText(ligne, c.x, c.y + 34 + k * 9);
      }
    }

    // `Mc.makeHint(mc, …, 120)` — la bulle du jeu d'origine, qui dit CE QUE
    // fait le point de caractéristique ou le sort. Elle SUIT le survol, elle
    // ne s'affiche pas d'office : sans case désignée, la bande du bas reste
    // vide.
    if (sv !== null && sv !== undefined && resumes[sv]) {
      // La bulle vit à l'échelle de la SCÈNE, pas du panneau qui rétrécit.
      ctx.save();
      ctx.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
      ctx.font = '8px Verdana, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const lignes = decouperTexte(ctx, resumes[sv], 212);
      // Le bas de la scène, sous les deux cases : la bande commence assez haut
      // pour tenir quatre lignes sans jamais mordre sur les noms.
      let y = SCENE - 8 - lignes.length * 9;
      for (const ligne of lignes) { ecrire(ligne, SCENE * 0.5, y); y += 9; }
      ctx.restore();
    }
    ctx.textAlign = 'left';
  }

  dessinerNouvelle(ctx) {
    const s = this.sprites, n = this.nouvelle;
    const relais = n.genre === 'relais';
    const m = this.monteeFinArbre();
    if (s.nouvelle && m > 0) {
      // Le tableau du record se serre vers le haut, au-dessus du panneau.
      const k = 1 - 0.06 * m;
      poserRendu(ctx, rendre(s.nouvelle, 1, 100), 0, 0);   // le fond vert, plein cadre
      ctx.save();
      ctx.translate(SCENE / 2 * (1 - k), -6 * m);
      ctx.scale(k, k);
      poserRendu(ctx, rendre(s.nouvelle, 2, 100), 0, 0);
      ctx.restore();
    } else if (s.nouvelle) poserRendu(ctx, rendre(s.nouvelle, relais ? 1 : 2, 100), 0, 0);
    else { ctx.fillStyle = '#1c3a24'; ctx.fillRect(0, 0, SCENE, SCENE); }
    if (relais && s.nouvelleImage) {
      // Le plan pose la photo à 130 % (ancre `pic` de l'écran).
      const a = (s.nouvelle && s.nouvelle.ancrages && s.nouvelle.ancrages.pic)
        || { x: 51, y: 14, k: 1.3 };
      const frame = Math.max(1, Math.min(n.numero || 1, s.nouvelleImage.etats.length));
      poserRendu(ctx, rendre(s.nouvelleImage, frame, 100 * (a.k || 1)), a.x, a.y);
    }
    // La fin de l'arbre creux pose son panneau à cette place : il dit le record.
    if (this.finArbre) return;
    // field0 — vingt pixels, vert pâle, centré. Les mots du jeu, tels quels.
    const texte = relais
      ? T('minipixiz.nouvelle.relais', 'Felicitations vous avez atteint {nom} !!', { nom: n.nom || '' })
      : T('minipixiz.nouvelle.record', 'Bravo vous avez etabli un nouveau record !!\n{score} points!',
        { score: n.score || 0 });
    ctx.font = 'bold 15px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgb(200,242,201)';
    let y = relais ? 166 : 158;
    for (const ligne of decouperTexte(ctx, texte, 205)) {
      ctx.fillText(ligne, 122, y);
      y += 17;
    }
    this.dessinerBoutonQuitter(ctx);
  }

  /**
   * LA FIN DE L'ARBRE CREUX. Le SWF n'y disait pas le score hors record ; on
   * emprunte la pierre de son panneau de question (Slot.attachChoice,
   * « panChoice »), posée au bas du « Game Over » ou de l'écran de record : les
   * points, le rythme, le classement. Un clic la ferme et ramène au menu.
   *
   * @param {object} o  { score, record, rythme, classement, surFermer }
   *   Le texte `classement` se change en route : le serveur répond après
   *   l'ouverture (direFinArbre).
   */
  ouvrirFinArbre(o) {
    this.finArbre = Object.assign({ sc: 0, vit: 0, attente: FIN_ARBRE.attente }, o || {});
  }

  direFinArbre(champs) {
    if (this.finArbre) Object.assign(this.finArbre, champs);
  }

  // Rien ne répond tant que le panneau n'est pas posé : le joueur qui cliquait
  // encore pour tourner sa pièce ne le ferme pas sans avoir lu.
  clicFinArbre() {
    const f = this.finArbre;
    if (!f || f.attente > 0 || f.sc < 95) return;
    this.finArbre = null;
    this.nouvelle = null;
    this.cine = null;
    if (f.surFermer) f.surFermer();
  }

  // De 0 (le décor à sa place) à 1 (remonté), au pas du ressort du panneau.
  monteeFinArbre() {
    const f = this.finArbre;
    return f ? Math.max(0, Math.min(1, f.sc / 100)) : 0;
  }

  dessinerFinArbre(ctx, tmod) {
    const f = this.finArbre, s = this.sprites;
    if (!f) return;
    // Sous le fondu au noir de la défaite, on attend le « Game Over ».
    if (!this.nouvelle && !(this.cine && this.cine.phase === 2)) return;
    tmod = tmod || 1;
    if (f.attente > 0) { f.attente -= tmod; return; }
    // Le ressort des autres panneaux du jeu (Aventure.movePanel).
    f.vit += Math.max(-10, Math.min((100 - f.sc) * 0.1, 10)) * tmod;
    f.vit *= Math.pow(0.75, tmod);
    f.sc += f.vit * tmod;
    const k = FIN_ARBRE.k * Math.max(0.01, f.sc / 100);
    ctx.save();
    ctx.translate(SCENE / 2, FIN_ARBRE.y);
    ctx.scale(k, k);
    ctx.save();
    ctx.scale(1, FIN_ARBRE.haut);
    if (s.panChoix) poserRendu(ctx, rendre(s.panChoix, 1, 100), 0, 0);
    else { ctx.fillStyle = '#cdd0ed'; ctx.fillRect(-78, -38, 156, 76); }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#34306b';
    const ecrire = (texte, y, corps) => {
      if (!texte) return;
      ctx.font = corps + 'px Atlantis, Verdana, sans-serif';
      const l = ctx.measureText(texte).width;
      if (l > 142) ctx.font = (corps * 142 / l).toFixed(2) + 'px Atlantis, Verdana, sans-serif';
      ctx.fillText(texte, 0, y);
    };
    const points = f.score > 1
      ? T('minipixiz.fin.points', '{score} points', { score: f.score })
      : T('minipixiz.fin.point', '{score} point', { score: f.score });
    ecrire(f.record ? T('minipixiz.fin.record', 'Record ! {points}', { points }) : points, -11, 18);
    ecrire(f.rythme, 7.5, 11);
    ecrire(f.classement, 24, 11);
    ctx.restore();
  }

  dessinerBoutonQuitter(ctx, zone) {
    const s = this.sprites;
    if (!s.boutonQuitter) return;
    const p = this.pointeur;
    const z = zone || { x: SCENE - 46, y: SCENE - 46 };
    const dessus = p && p.x > z.x && p.y > z.y;
    poserRendu(ctx, rendre(s.boutonQuitter, dessus ? 2 : 1, 100), SCENE, SCENE);
  }

  /**
   * Aventure.initBouquet — l'ouverture d'un niveau. La gerbe jaillit d'un
   * point (ressort : vit += écart×0,1, frottement 0,75), porte le numéro du
   * niveau, tient quarante images puis se referme ; alors seulement les pièces
   * tombent. Pendant ce temps, rien ne bouge — le plateau attend.
   */
  commencerOuverture(numero) {
    this.ouverture = { sc: 1, vit: 0, trg: 100, tenue: 40, numero };
  }

  dessinerOuverture(ctx, tmod) {
    const o = this.ouverture;
    if (!o) return;
    const ds = o.trg - o.sc;
    o.vit += Math.max(-10, Math.min(ds * 0.1, 10)) * tmod;
    o.vit *= Math.pow(0.75, tmod);
    o.sc += o.vit * tmod;
    if (o.trg === 100) {
      o.tenue -= tmod;
      if (o.tenue < 0) o.trg = 0;
    } else if (o.sc < 1) {
      this.ouverture = null;
      return;
    }
    const jeu = this.jeu;
    const cx = jeu ? (jeu.margeGauche + jeu.largeur) * 0.5 : SCENE / 2;
    const cy = jeu ? jeu.hauteur * 0.5 : SCENE / 2;
    const k = Math.max(0.01, o.sc / 100);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    if (this.sprites.bouquet) {
      poserRendu(ctx, rendre(this.sprites.bouquet, 1, 100), 0, 0);
    }
    // panel.field : le numéro du niveau, en gros, au cœur de la gerbe — le
    // champ #166 du SWF, Atlantis 90 px, violet #88549E, centré dans sa boîte
    // de 124 × 94 (−59, −33.5).
    ctx.font = '90px Atlantis, "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(136,84,158)';
    ctx.fillText(String(o.numero), 1.15, 13.3);
    ctx.textBaseline = 'top';
    ctx.restore();
  }

  /**
   * Base.gameOver, en deux temps : le fondu au noir (flashInfo prc 1 → 100,
   * ×1,1 par image), puis le panneau « Game Over » pendant une centaine
   * d'images. À dix images de la fin, `tryToClose` — ici l'événement `rideau`,
   * que la page écoute pour rouvrir la clairière.
   */
  dessinerCine(ctx, tmod) {
    const c = this.cine;
    if (!c) return;
    if (c.phase === 'diamant') { this.dessinerDiamant(ctx, c, tmod); return; }
    if (c.phase === 1) {
      c.prc = Math.min(100, c.prc * Math.pow(1.1, tmod));
      ctx.fillStyle = 'rgba(0,0,0,' + (c.prc / 100).toFixed(3) + ')';
      ctx.fillRect(0, 0, SCENE, SCENE);
      if (c.prc >= 100) { c.phase = 2; c.timer = 100; }
      return;
    }
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SCENE, SCENE);
    // Le panneau est un tableau plein cadre : la forêt sous un ciel violet.
    //
    // Il est DÉJÀ dessiné aux dimensions de la scène (240 × 240 unités, comme
    // les `cadre…`), pas sur les cent unités des habitants du plateau. Le
    // rendre à `SCENE` le prenait pour un pourcentage — 240 % — et le posait
    // en plus au centre : on ne voyait qu'un quart du coin haut-gauche d'un
    // panneau de 576 pixels, poussé dans le bas de l'écran. D'où le « rendu
    // étrange » du Game Over. Échelle 100, coin en (0,0).
    if (this.sprites.panPerdu) {
      const r = rendre(this.sprites.panPerdu, 1, 100);
      const d = FIN_ARBRE.monte * this.monteeFinArbre();
      if (d > 0) {
        // L'herbe du bas s'étire pour couvrir ce que la montée découvre.
        const y0 = 170, f = (SCENE - y0 + d) / (SCENE - y0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y0 - d - 0.5, SCENE, SCENE - y0 + d + 0.5);
        ctx.clip();
        ctx.translate(0, y0 - d - y0 * f);
        ctx.scale(1, f);
        poserRendu(ctx, r, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, SCENE, y0 - d);
        ctx.clip();
      }
      poserRendu(ctx, r, 0, -d);
      if (d > 0) ctx.restore();
    }
    // Le panneau de l'arbre creux attend son clic : la clairière aussi.
    if (this.finArbre) return;
    c.timer -= tmod;
    if (c.timer <= 10 && !c.dit) {
      c.dit = true;
      this.annonce('rideau', {}, c.cible);
    }
  }

  /**
   * base/Dungeon.initStep(21) et lightDiam — la chute du diamant.
   *
   * Le diamant (mcDiamant, image = rang + 1 : chaque rang a sa teinte, comme
   * les cinq de l'inventaire) descend d'un demi-pixel par image, sa lueur
   * (partFlipGlow à 40 %) l'accompagne, et trois RAYONS par image jaillissent
   * de lui — tournés au hasard, longs de 20 à 120, qui s'éteignent en quinze à
   * vingt-cinq images. Arrivé au milieu de l'aire (initStep(22)), il s'arrête
   * et l'éclair blanc monte (prc × 1,1 par image) ; plein, c'est la sortie.
   */
  dessinerDiamant(ctx, c, tmod) {
    const s = this.sprites;
    if (c.diamant !== null && !c.flash) {
      c.y += c.vity * tmod;
      for (let i = 0; i < 3; i++) {
        c.rayons.push({ x: c.x, y: c.y, vy: c.vity, rot: Math.random() * 360,
          vitr: (Math.random() * 2 - 1) * 10, longueur: 20 + Math.random() * 100,
          t: 15 + Math.random() * 10, t0: 25 });
      }
      if (c.y > SCENE * 0.5) c.flash = { prc: 1 };
    } else if (!c.flash) {
      c.flash = { prc: 1 };              // deuxième tour : pas de diamant, l'éclair seul
    }
    if (c.diamant !== null) {
      for (let i = c.rayons.length - 1; i >= 0; i--) {
        const r = c.rayons[i];
        r.t -= tmod;
        if (r.t <= 0) { c.rayons.splice(i, 1); continue; }
        if (!c.flash) r.y += r.vy * tmod;
        r.rot += r.vitr * tmod;
        ctx.save();
        ctx.globalAlpha = Math.min(1, r.t / r.t0) * 0.8;
        ctx.translate(r.x, r.y);
        ctx.rotate(r.rot * Math.PI / 180);
        ctx.strokeStyle = '#fff8c0';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r.longueur, 0); ctx.stroke();
        ctx.restore();
      }
      if (s.partFlipGlow) poserRendu(ctx, rendre(s.partFlipGlow, 1, 40), c.x, c.y);
      if (s.invDiamant) poserRendu(ctx, rendre(s.invDiamant, Math.min(5, Math.max(1, c.diamant + 1)), 250), c.x, c.y);
    }
    if (c.flash) {
      c.flash.prc = Math.min(100, c.flash.prc * Math.pow(1.1, tmod));
      ctx.fillStyle = 'rgba(255,255,255,' + (c.flash.prc / 100).toFixed(3) + ')';
      ctx.fillRect(0, 0, SCENE, SCENE);
      if (c.flash.prc >= 100 && !c.dit) {
        c.dit = true;
        this.annonce('rideau', {}, c.cible);
      }
    }
  }

  /**
   * La scène du bassin. Pas de colonne d'interface : l'aire occupe les 240
   * pixels, et le fond est le même dégradé d'heure que le menu — base/Fountain
   * pose `sub.bg.gotoAndStop(nuit×100 + 1)`, c'est-à-dire la même centaine
   * d'images de ciel, vue depuis le fond de l'eau.
   */
  dessinerBassin(ctx, tmod) {
    const jeu = this.jeu, s = this.sprites, bassin = this.bassin;
    const heure = Math.round(borner01(this.coefNuit) * 100);
    const ciel = s['ciel' + heure] || s.ciel0;
    if (ciel) poserRendu(ctx, rendre(ciel, 1, SCENE), 0, 0);
    else { ctx.fillStyle = '#12365a'; ctx.fillRect(0, 0, SCENE, SCENE); }
    // Le décor du lieu par-dessus le ciel : c'est lui qui met l'eau et la roche.
    if (s.cadreBassin) poserRendu(ctx, rendre(s.cadreBassin, 3, 100), 0, 0);

    for (const e of jeu.eList) this.dessinerElement(ctx, e, e.px, e.py);
    if (jeu.piece) for (const c of jeu.piece.cases()) this.poser(ctx, c.e, c.x, c.y);
    this.dessinerVol(ctx);
    // La bulle et sa prisonnière, par-dessus tout : c'est l'objectif, il ne
    // faut jamais la perdre de vue.
    if (bassin.bulle) this.dessinerBulle(ctx, bassin.bulle);
    bougerEclats(ctx, tmod);
    // Rien d'écrit ici non plus : `base/Fountain.mt` n'a pas un seul champ de
    // texte, et le bassin partage le checkFallStats de tout le monde.
  }

  /**
   * La scène d'un lieu. Chacun a son cadre — interfaceDungeon, interfaceTree,
   * interfaceRainbow — bâti comme celui de la forêt : trois images pour trois
   * profondeurs, le fond dessous et le feuillage dessus.
   */
  dessinerLieu(ctx, tmod) {
    const jeu = this.jeu, s = this.sprites, lieu = this.lieu;
    const cadre = s[lieu.cadre || 'cadre'];
    if (cadre) poserRendu(ctx, rendre(cadre, CADRE_FOND, 100), 0, 0);
    else { ctx.fillStyle = '#241c3a'; ctx.fillRect(0, 0, SCENE, SCENE); }

    // Les fruits du multiplicateur pendent DERRIÈRE le tronc (`dm.under`), et
    // les roues du fond du donjon tournent derrière la grille (DP_UNDER).
    this.dessinerFruits(ctx);
    this.dessinerAscenseur(ctx, false);

    for (const e of jeu.eList) this.dessinerElement(ctx, e, e.px, e.py);
    if (jeu.piece) for (const c of jeu.piece.cases()) this.poser(ctx, c.e, c.x, c.y);
    this.dessinerVol(ctx);
    this.dessinerActifs(ctx);
    bougerEclats(ctx, tmod);

    // L'escargot est posé à DP_SKIN_MIDDLE, comme le montant du tronc, mais
    // avant lui : il grimpe DERRIÈRE l'écorce. Le plancher du donjon et ses
    // roues de devant, eux, sont à DP_SPRITE_FRONT — au-dessus des jetons.
    this.dessinerEscargot(ctx);
    this.dessinerAscenseur(ctx, true);
    this.dessinerLotQuiMonte(ctx);
    if (cadre) poserRendu(ctx, rendre(cadre, CADRE_MILIEU, 100), 0, 0);
    if (this.champ && this.champ.faerieList.length) this.dessinerInterface(ctx, tmod);
    const col = lieu.colonneSuivantes;
    if (col) this.dessinerSuivantes(ctx, col.x, col.y, col.echelle, col.image, col.nombre, tmod);
    this.dessinerEnteteLieu(ctx);
    if (cadre) poserRendu(ctx, rendre(cadre, CADRE_DESSUS, 100), 0, 0);
    this.dessinerNuitNoire(ctx);
  }

  /**
   * base/Rainbow.initStep(23) — le lot monte du bas de la scène.
   *
   * Le plateau vient d'être balayé ; l'objet gagné remonte au centre de l'aire,
   * en petit (vingt pour cent), avec sa lueur (`partFlipGlow`). Quand il
   * s'immobilise, le lieu ferme la partie.
   */
  dessinerLotQuiMonte(ctx) {
    const lieu = this.lieu;
    if (!lieu || !lieu.etat) return;
    const e = lieu.etat();
    const lot = e.sortie && e.sortie.lot;
    if (!lot || e.prix === null || e.prix === undefined) return;
    const O = coffre.MinipixizInventaire;
    const d = O && O.dessinObjet ? O.dessinObjet(e.prix) : null;
    if (!d || !this.sprites[d.cle]) return;
    const x = this.jeu.margeGauche + lot.x;
    const y = this.jeu.margeHaut + lot.y;
    if (this.sprites.partFlipGlow) {
      poserRendu(ctx, rendre(this.sprites.partFlipGlow, 1, 40), x, y);
    }
    poserRendu(ctx, rendre(this.sprites[d.cle], d.frame, PRIX_ECHELLE, undefined, d.parties), x, y);
  }

  /**
   * inter.Face.newPiece — la colonne des pièces à venir (`mcNext`).
   *
   * Les pièces y entrent par le bas (`piece._y = 120`) et remontent vers leur
   * place, `(i+1) × 100/(n+1)`. Un masque borde la colonne : sans lui, on les
   * verrait passer par-dessous. Deux endroits s'en servent — le portrait de la
   * fée en aventure, et le tronc de l'arbre creux, qui la montre toujours.
   *
   * @param {number} x,y   le coin du clip mcNext
   * @param {number} k     son échelle (0,70 en aventure, 0,84 dans l'arbre)
   * @param {number} frame son image (`setSkin`)
   * @param {number} n     combien de pièces
   */
  dessinerSuivantes(ctx, x, y, k, frame, n, tmod) {
    const s = this.sprites, jeu = this.jeu;
    if (!s.suivante || !jeu) return;
    poserRendu(ctx, rendre(s.suivante, frame, 100 * k), x, y);
    const zx = x + NEXT_ZONE.x * k;
    const zy = y + NEXT_ZONE.y * k;
    const ec = 100 / (n + 1);
    /*
     * inter.Face.update — LA COLONNE GLISSE, elle ne se repose pas.
     *
     *     var ec = 100/(pieceList.length+1)
     *     for( var i=0; i<pieceList.length; i++ ){
     *         var mc = pieceList[i];
     *         var dy = (i+1)*ec - mc._y
     *         mc._y += dy*0.1*Timer.tmod
     *     }
     *
     * Chaque pièce va vers sa place d'un dixième du chemin par image, et une
     * pièce NEUVE entre par le bas (`newPiece` : `piece._y = 120`, sous la
     * colonne). Quand la pièce du dessus est consommée, `removeNext` décale la
     * file : les autres remontent d'un cran EN GLISSANT, et une nouvelle monte
     * du bas. C'est de là que vient l'impression de billes qui arrivent l'une
     * derrière l'autre.
     *
     * Le portage posait chacune directement à sa place : à chaque pièce jouée,
     * toute la colonne sautait d'un cran. On garde donc la hauteur de chaque
     * pièce, attachée à la LISTE elle-même — le moteur ne fait que `shift()`,
     * les listes gardent leur identité, et une carte faible les oublie d'elle-
     * même quand elles sortent.
     */
    if (!this.suivantesY) this.suivantesY = new WeakMap();
    const pas = (tmod === undefined ? 1 : tmod);
    const etat = s.suivante.etats.find((e) => e.frame === frame) || s.suivante.etats[0];
    const decoupe = (etat.masquesPartiels || [])[0];
    ctx.save();
    if (decoupe) {
      ctx.beginPath();
      ctx.rect(x + decoupe.x * k, y + decoupe.y * k, decoupe.w * k, decoupe.h * k);
      ctx.clip();
    }
    for (let i = 0; i < n; i++) {
      const liste = jeu.nextList[i];
      if (!liste) continue;
      let py = this.suivantesY.get(liste);
      if (py === undefined) py = NEXT_ZONE.y;      // newPiece : elle entre par le bas
      py += ((i + 1) * ec - py) * 0.1 * pas;
      this.suivantesY.set(liste, py);
      const dy = (py - NEXT_ZONE.y) * k;
      // inter.Face.newPiece pose chaque bille à `ei.x × size` depuis un x FIXE
      // (18), et centre l'élément sur ce point (`ei.e.x = -0.5 × size`). Le
      // portage, lui, ramenait la pièce sur le coin de sa propre boîte
      // (`o.x - xMin`) et oubliait le demi-décalage : les pièces sortaient donc
      // décalées d'une demi-case vers la droite, et celles dont les coordonnées
      // ne partent pas de zéro se retrouvaient hors du masque — d'où l'aperçu
      // rogné sur le côté.
      for (const o of liste) {
        poserRendu(ctx, rendre(s.token, 1, NEXT_ZONE.taille * k, undefined,
          partiesJeton(E.COULEURS[o.e.type] || E.COULEURS[0])),
        zx + (o.x - 0.5) * NEXT_ZONE.taille * k,
        zy + dy + (o.y - 0.5) * NEXT_ZONE.taille * k);
        if (this.symboles) {
          dessinerSymbole(ctx, o.e.type, zx + (o.x - 0.5) * NEXT_ZONE.taille * k,
            zy + dy + (o.y - 0.5) * NEXT_ZONE.taille * k, NEXT_ZONE.taille * k);
        }
      }
    }
    ctx.restore();
  }

  /**
   * base/Dungeon.initElevator — le plancher qui monte, et son treuil.
   *
   * `mcElevator` en x = 8, `mcWheelSystem` et `mcWheelSystemBack` en x = 0, tous
   * trois à la hauteur du sol. Six roues, chacune à son rapport : trois devant
   * la grille, trois derrière.
   *
   * @param {boolean} devant vrai pour DP_SPRITE_FRONT, faux pour DP_UNDER
   */
  dessinerAscenseur(ctx, devant) {
    const s = this.sprites;
    const e = this.lieu.etat();
    if (e.ascenseur === undefined) return;
    const y = e.ascenseur;
    const rot = e.rotations || [0, 0, 0, 0, 0, 0];
    const poserRoue = (r, angle, base) => {
      if (!s.roue) return;
      // La roue tourne au CANEVAS, pas au rendu : un dessin par angle aurait
      // rempli le cache d'une image par battement d'horloge.
      const rendu = rendre(s.roue, 1, 100 * r.k);
      ctx.save();
      ctx.translate(r.x, base + r.y);
      ctx.rotate(angle * Math.PI / 180);
      ctx.drawImage(rendu.c, rendu.dx, rendu.dy, rendu.lw, rendu.lh);
      ctx.restore();
    };
    const jeu = devant ? ROUES_DEVANT : ROUES_FOND;
    const de = devant ? 0 : 3;
    if (devant && s.ascenseur) poserRendu(ctx, rendre(s.ascenseur, 1, 100), ASCENSEUR_X, y);
    // `ws._y` et `wsb._y` sont posés à `Cs.mch` UNE fois dans initElevator, et
    // `onNewTurn` ne relève que `elevator._y`. Le treuil ne monte donc pas avec
    // le plancher : il reste au bas de la salle, et c'est le câble qui se
    // raccourcit.
    for (let i = 0; i < jeu.length; i++) poserRoue(jeu[i], rot[de + i], HAUTEUR);
  }

  // base/Tree.initEscargot — l'escargot grimpe le long du tronc à mesure que le
  // chronomètre tourne : `esc._y = 240 - (timer/1000)*220`. C'est LUI qui
  // annonce la prochaine accélération, et c'est la seule horloge du mode.
  dessinerEscargot(ctx) {
    const e = this.lieu.etat();
    if (e.escargot === undefined || !this.sprites.escargot) return;
    poserRendu(ctx, rendre(this.sprites.escargot, 1, 100), ESCARGOT_X, e.escargot);
  }

  // base/Tree.multiUp — les fruits du multiplicateur, au bout de leur élastique.
  dessinerFruits(ctx) {
    const s = this.sprites;
    const l = (this.lieu.etat().fruits) || [];
    if (!l.length || !s.multiFruit) return;
    for (const p of l) {
      const r = rendre(s.multiFruit, p.image, 100);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot * Math.PI / 180);
      ctx.drawImage(r.c, r.dx, r.dy, r.lw, r.lh);
      ctx.restore();
    }
  }

  /**
   * Ce que le lieu affiche en propre.
   *
   * L'arbre creux a sa PLAQUE (base/Tree.initScore) : `panScore` en (2,2), dont
   * le champ est centré, en Berlin Sans 18 et brun.
   *
   * L'arc-en-ciel a sa ROUE (inter.Wheel), douze flammes en couronne autour du
   * lot à gagner. Chaque flamme éteinte est une pièce de moins à poser.
   *
   * Le donjon, lui, n'affiche RIEN : ni son rang, ni son niveau. On le sent
   * monter, on ne le lit pas.
   */
  dessinerEnteteLieu(ctx) {
    const s = this.sprites;
    const e = this.lieu.etat();
    if (e.multi !== undefined && s.panScore) {
      poserRendu(ctx, rendre(s.panScore, 1, 100), SCORE_ARBRE.x, SCORE_ARBRE.y);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 15px "Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = SCORE_ARBRE.couleur;
      ctx.fillText(String(e.score), SCORE_ARBRE.x + SCORE_ARBRE.cx,
        SCORE_ARBRE.y + SCORE_ARBRE.base);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      return;
    }
    if (e.roue === undefined || !s.roueLot) return;

    // inter.Wheel — la roue vient après le portrait, le mana et la vie dans la
    // pile de `updatePos`, avec `mx = 10`. En fin de partie elle s'en va vers
    // la droite (Rainbow.initStep(21)) : `sortie.roueX` est son décalage.
    const boite = pilerInterface(this.lieu.margeFace);
    const x = ROUE_LOT.x + ((e.sortie && e.sortie.roueX) || 0);
    const y = boite.vie.y + boite.vie.h + 3 + lignesInterface(this.fee).decalBas;
    if (x > SCENE) return;
    poserRendu(ctx, rendre(s.roueLot, 1, 100), x, y);

    // Le lot, au centre de la roue, au tiers et demi de sa taille.
    const O = coffre.MinipixizInventaire;
    const d = O && e.prix !== null && e.prix !== undefined ? O.dessinObjet(e.prix) : null;
    if (d && s[d.cle]) {
      poserRendu(ctx, rendre(s[d.cle], d.frame, ROUE_LOT.lot, undefined, d.parties),
        x + ROUE_LOT.cx, y + ROUE_LOT.cy);
    }

    // `addFlame` : une flamme par douzième de compte, posée sur le cercle en
    // partant du haut et en tournant à l'envers.
    if (!s.flamme) return;
    const n = Math.ceil((e.roue / 100) * ROUE_LOT.flammes);
    for (let i = 0; i < n; i++) {
      const a = (1 - (i / ROUE_LOT.flammes)) * 6.28 - 1.57;
      poserRendu(ctx, rendre(s.flamme, 1, 100),
        x + ROUE_LOT.cx + Math.cos(a) * ROUE_LOT.rayon,
        y + ROUE_LOT.cy + Math.sin(a) * ROUE_LOT.rayon);
    }
  }

  dessinerBulle(ctx, b) {
    const s = this.sprites;
    const F = coffre.MinipixizFee;
    if (s.fee && b.fs && F) {
      const a = new F.Fee(b.fs, null, null).apparence();
      poserVif(ctx, s.fee, 1, {
        x: b.x, y: b.y + 2, sx: b.sx * 0.8, sy: b.sy * 0.8,
        parties: partiesDeCorps(a.couleurs),
      });
    }
    if (s.mcFaerieBubble) {
      poserVif(ctx, s.mcFaerieBubble, 1, { x: b.x, y: b.y, sx: b.sx, sy: b.sy });
    }
  }

  // spell/imp/Night : Manager.setNightMask masque tout le slot, puis le trou
  // s'ouvre (mask._xscale = 100 - scale). On refait le geste : un voile noir,
  // dans lequel le clip du masque perce une ouverture.
  dessinerNuitNoire(ctx) {
    const n = this.jeu && this.jeu.nuit;
    if (!n || !(n.prc > 0)) return;
    // Le voile suit la densité de l'écran (poserDensite) : tramé à 240, il
    // ressortait flou sur grand écran — et son OUVERTURE avec lui.
    const D = DENSITE;
    if (!this.calqueNuit || this.calqueNuit.width !== SCENE * D) {
      this.calqueNuit = document.createElement('canvas');
      this.calqueNuit.width = SCENE * D;
      this.calqueNuit.height = SCENE * D;
    }
    const g = this.calqueNuit.getContext('2d');
    g.setTransform(D, 0, 0, D, 0, 0);
    g.clearRect(0, 0, SCENE, SCENE);
    g.fillStyle = '#000';
    g.fillRect(0, 0, SCENE, SCENE);
    if (n.ouverture > 0 && this.sprites.nuit) {
      g.globalCompositeOperation = 'destination-out';
      poserVif(g, this.sprites.nuit, 1,
        { x: n.x, y: n.y, sx: n.ouverture * 2.2, sy: n.ouverture * 2.2 });
      g.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, n.prc / 100);
    ctx.drawImage(this.calqueNuit, 0, 0, SCENE, SCENE);
    ctx.restore();
    // mcBlackRing : le liseré sombre qui borde l'ouverture.
    if (n.ouverture > 0 && this.sprites.mcBlackRing) {
      poserVif(ctx, this.sprites.mcBlackRing, 1,
        { x: n.x, y: n.y, sx: n.ouverture * 2.2, sy: n.ouverture * 2.2 });
    }
  }

  // ── Ce qui vole (combat.js) ──
  dessinerVol(ctx) {
    const jeu = this.jeu, s = this.sprites;
    if (!jeu.partList) return;
    for (const p of jeu.partList) {
      poserVif(ctx, s[p.lien], p.joue ? p.frame + Math.floor(p.age) : p.frame, {
        x: p.x, y: p.y, sx: p.sx, sy: p.sy, rot: p.rot, alpha: p.sa,
        couleur: p.couleur === null ? undefined : p.couleur, melange: p.melange,
      });
    }
    // Aventure.initStep(1) : la fée ne naît qu'une fois la gerbe refermée —
    // pendant l'ouverture, elle n'est pas encore là.
    const feeAVenir = this.ouverture && this.champ && this.champ.faerieList;
    for (const pe of jeu.pList) {
      if (feeAVenir && feeAVenir.indexOf(pe) >= 0) continue;
      this.dessinerCreature(ctx, pe);
    }
    // Un TIR déroule ses images comme une particule : sous Flash, un clip à
    // plusieurs images joue, il n'y a pas à le demander. On le figeait sur sa
    // première — la boule de la Clametorche (partFlameBall, treize images : la
    // bille qui prend feu) restait une bille de lumière au lieu de retomber en
    // flammes. Les tirs shot* ne bronchent pas : absents de la table IMAGES,
    // leur `joue` reste faux, et ceux qui pilotent leur image à la main
    // (l'orbe du démon, la sphère) gardent la leur.
    for (const t of jeu.shotList) {
      poserVif(ctx, s[t.lien], t.joue ? t.frame + Math.floor(t.age) : t.frame, {
        x: t.x, y: t.y, sx: t.sx, sy: t.sy, rot: t.rot, alpha: t.sa, melange: t.melange,
      });
    }
    // spell/imp/Bind : les FILS PARALYSANTS se voient — un trait blanc d'un
    // pixel à 75 %, du démon vers chaque bille de la pièce. À moins de 80 px
    // le fil a du MOU : la courbe s'affaisse d'autant (Cs.game.line du SWF).
    for (const sort of (jeu.sList || [])) {
      if (!sort.fils || !sort.fils.length || !sort.lanceur) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const f of sort.fils) {
        ctx.moveTo(sort.lanceur.x, sort.lanceur.y);
        const dx = f.x - sort.lanceur.x, dy = f.y - sort.lanceur.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const lim = 80;
        if (dist < lim) {
          const cx = (f.x + sort.lanceur.x) * 0.5;
          const cy = (f.y + sort.lanceur.y) * 0.5 + (lim * 0.5) * (1 - dist / lim);
          ctx.quadraticCurveTo(cx, cy, f.x, f.y);
        } else {
          ctx.lineTo(f.x, f.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Une fée ou un impy : le même clip, animé par le code — pas par un scénario.
  // Le corps du dessin vit hors de la classe : la clairière a sa propre fée
  // (sp.pe.Cursor) et son propre canevas, et doit pouvoir la peindre pareil.
  dessinerCreature(ctx, pe) { dessinerCreatureSur(ctx, this.sprites, pe); }

  // L'étape ACTIF, vue du client — la tête de liste vit, le dessin suit :
  //
  //   · l'OBJET qui s'envole sème une étoile par image (Item.activeUpdate) —
  //     posée au hasard dans un rayon de douze pixels, couleur tirée au sort
  //     et éclaircie (setColor + modColor 180), qui retombe derrière lui ;
  //   · l'ŒIL qui vient de pondre tient son RAYON (Eye.activeUpdate) — le
  //     trait qui s'affine d'image en image (partSlash, yscale × 0.8) et la
  //     boule de sa couleur qui file vers la perle (partEyeBall, BALL_SPEED).
  dessinerActifs(ctx) {
    const jeu = this.jeu;
    if (!jeu || jeu.step !== E.ETAPE.ACTIF) return;
    const e = jeu.activeList[0];
    if (!e) return;
    if (e.et === E.E.OBJET) {
      const a = Math.random() * 6.28;
      const d = Math.random() * 12;
      eclats.push({
        x: jeu.posX(e.px) + TS / 2 + Math.cos(a) * d,
        y: jeu.posY(e.py) + (e.decalY || 0) + TS / 2 + Math.sin(a) * d,
        vx: 0, vy: -0.2, t: 5 + Math.random() * 15,
        c: 'hsl(' + Math.floor(Math.random() * 360) + ', 95%, 75%)',
      });
      return;
    }
    if (e.et === E.E.OEIL && e.rayon) {
      const cx = jeu.posX(e.px) + TS / 2;
      const cy = jeu.posY(e.py) + TS / 2;
      const lg = E.Oeil.VITESSE_BOULE * e.rayon.t;
      const bx = cx + Math.cos(e.rayon.ang) * lg;
      const by = cy + Math.sin(e.rayon.ang) * lg;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(0.4, 6 * Math.pow(0.8, e.rayon.t));
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(bx, by); ctx.stroke();
      ctx.fillStyle = couleurCss(E.COULEURS[e.color] || 0xffffff);
      ctx.beginPath(); ctx.arc(bx, by, 3.5, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(bx, by, 1.6, 0, 6.29); ctx.fill();
      ctx.restore();
    }
  }

  dessinerElement(ctx, e, gx, gy) {
    // Idem : c'est la partie qui sait où sa grille commence. S'en remettre aux
    // constantes du module posait la pile de l'arbre creux quarante-quatre
    // pixels à gauche de la pièce qui venait de la former.
    this.poser(ctx, e, this.jeu.posX(gx), this.jeu.posY(gy));
  }

  // Pose un élément à un point en pixels. C'est le seul endroit qui sait à quoi
  // ressemble chaque espèce.
  poser(ctx, e, x0, y0) {
    // Un sort peut soulever une bille, la faire glisser, l'effacer ou la blanchir
    // sans jamais toucher sa case : tout cela se lit ici.
    const x = x0 + (e.decalX || 0);
    const y = y0 + (e.decalY || 0);
    // Mc.modColor(1, n) pour l'éclat blanc de l'échange, setPercentColor pour le
    // tremblement de terre : les deux sont le même fondu vers une couleur. On
    // l'arrondit au dixième, sans quoi le cache des teintes enflerait d'une
    // entrée par image.
    let melange = null;
    const blanc = Math.round(Math.max(e.eclat || 0, e.melange ? e.melange.prc : 0) / 10) * 10;
    if (blanc > 0) {
      melange = { prc: Math.min(100, blanc), couleur: e.melange ? e.melange.couleur : 0xFFFFFF };
    } else if (this.bassin && this.bassin.teinteElements) {
      // Base.elementColor, posé par sp.Element.updateSkin sur CHAQUE élément à
      // sa naissance. Un seul mode s'en sert : le bassin, qui teinte tout le
      // plateau de seize pour cent de bleu — c'est ce qui met les billes sous
      // l'eau au lieu de les poser devant un décor d'eau.
      //
      // Et c'est bien un « sinon » : la destruction remplace la transformation
      // du clip (`new Color(e.skin).setTransform`), elle ne s'y ajoute pas. Une
      // bille qui blanchit perd donc son bleu, là-bas comme ici.
      melange = this.bassin.teinteElements;
    }
    const pale = e.alpha !== undefined && e.alpha < 100;
    if (pale) { ctx.save(); ctx.globalAlpha = Math.max(0, e.alpha / 100); }
    this.poserBrut(ctx, e, x, y, melange);
    if (pale) ctx.restore();
  }

  poserBrut(ctx, e, x, y, melange) {
    const s = this.sprites;
    switch (e.et) {
      case E.E.JETON: {
        const frame = this.jeu ? imageJeton(this.jeu, e) : 1;
        const couleur = E.COULEURS[e.type] || E.COULEURS[0];
        poserRendu(ctx,
          rendre(s.token, frame, TS, undefined, partiesJeton(couleur), null, null, melange), x, y);
        // Les marques se posent par-dessus : la perle noire et l'étoile.
        // Token.setSpecial les attache DANS le clip teinté (attachMC sur
        // skin.skin) et les éclaircit (bmEnlight, +100) : leur noyau prend la
        // couleur de la bille — sortie = source + couleur − 130.
        if (e.special === E.SPECIAL.PERLE && s.marble) {
          poserRendu(ctx, rendre(s.marble, 1, TS, { col: couleur, ajout: 125 }), x, y);
        }
        if (e.special === E.SPECIAL.ETOILE && s.star) {
          poserRendu(ctx, rendre(s.star, 1, TS, { col: couleur, ajout: 125 }), x, y);
        }
        // Le symbole s'efface avec le pion qui blanchit.
        if (this.symboles && !(e.eclat > 50)) {
          dessinerSymbole(ctx, e.type, x, y, TS,
            e.special === E.SPECIAL.PERLE || e.special === E.SPECIAL.ETOILE);
        }
        break;
      }
      case E.E.PIERRE:
        // stone : trois images, de la plus intacte à la plus fendue.
        poserRendu(ctx, rendre(s.stone, Math.max(1, Math.min(3, e.life)), TS), x, y);
        break;
      case E.E.CELLULE: {
        // ImpCell.setLevel : la boule (`ball`) et son occupant (`bz`) prennent
        // les couleurs du rang du démon — c'est à sa teinte qu'on lit sa force.
        const Cb = coffre.MinipixizCombat;
        const paire = Cb && Cb.COULEURS_IMPY
          ? Cb.COULEURS_IMPY[Math.min(e.level || 0, Cb.COULEURS_IMPY.length - 1)] : null;
        poserRendu(ctx, rendre(s.impCell, 1, TS, undefined,
          paire ? { ball: paire[0], bz: paire[1] } : null), x, y);
        break;
      }
      case E.E.BOMBE:
        poserRendu(ctx, rendre(s.bomb, 1, TS), x, y);
        break;
      case E.E.BOULE: {
        /*
         * sp/el/FireBall — `link = "fireball"`, et sp.Element.init fait
         * `skin = game.dm.attach(link, d)`. Rien de plus : c'est un clip
         * ordinaire, il vit tant que la boule attend son souffle.
         *
         * Le portage n'avait pas ce cas du tout. `poserBrut` tombait sur son
         * `default: break` et ne dessinait RIEN — la boule était bien là, elle
         * comptait dans la grille et partait en projectile au bon moment, mais
         * le joueur voyait un trou au centre de la croix. C'est le « les boules
         * de feu n'avaient pas de skin » remonté du bassin.
         *
         * Les images 1 à 16 sont la pulsation de la flamme, en aller-retour
         * (shapes 281→289→282). La DIX-SEPTIÈME, elle, ne s'affiche JAMAIS :
         * dans root.swf elle retire la boule et la flamme (seul ch280 reste)
         * et porte l'action `gotoAndPlay(1)` — octets 81 02 00 00 00 06 du
         * DoAction du sprite 290. Sous Flash, l'action s'exécute en ENTRANT
         * dans l'image, avant tout rendu : la tête de lecture repart à 1 et
         * l'image 17 n'est jamais peinte. Le portage la jouait comme les
         * autres — la boule disparaissait une pointe de seconde à chaque
         * cycle, le « sprite qui clignote » remonté du bassin.
         */
        const n = s.fireball ? s.fireball.etats.length - 1 : 0;
        let f = 1;
        if (n > 1) {
          const t = Math.floor(((this.jeu && this.jeu.horloge) || 0) - (e.ne || 0));
          f = 1 + ((t % n) + n) % n;
        }
        poserRendu(ctx, rendre(s.fireball, f, TS, undefined, null, null, null, melange), x, y);
        break;
      }
      case E.E.OBJET: {
        // sp/el/Item : la bulle, et le dessin de l'objet posé en son centre
        // (Item.setType → it.getPic, attaché en 50,50).
        poserRendu(ctx, rendre(s.elItem, 1, TS), x, y);
        const I = coffre.MinipixizInventaire;
        const d = I ? I.dessinObjet(e.type) : null;
        if (d && s[d.cle]) {
          poserRendu(ctx, rendre(s[d.cle], d.frame, TS, undefined, d.parties),
            x + TS / 2, y + TS / 2);
        }
        break;
      }
      case E.E.OEIL: {
        // Le clip `eye` du jeu : le halo, la boule `col` teintée de sa couleur,
        // et la pupille `center` que la charge fait grossir —
        // Eye.updateLight : 20 + light×40 pour cent.
        const teinte = E.COULEURS[e.color] || E.COULEURS[0];
        const etat = s.eye && (s.eye.etats.find((q) => q.frame === 1) || s.eye.etats[0]);
        // LA PUPILLE BAT. Dans le SWF, le clip `center` a deux images — la
        // grande pupille (shape758), la petite (shape972) — et pas de stop() :
        // il les alterne à chaque image du lecteur (40 par seconde), par-dessus
        // la charge. On la choisit à l'horloge du jeu (en 1/32 s), ramenée aux
        // 40 images par seconde du SWF, depuis la naissance de l'œil.
        const nP = s.eye ? s.eye.etats.length : 1;
        const tP = Math.floor((((this.jeu && this.jeu.horloge) || 0) - (e.ne || 0)) * 40 / 32);
        const fP = 1 + ((tP % nP) + nP) % nP;
        const etatP = (s.eye && s.eye.etats.find((q) => q.frame === fP)) || etat;
        const pupille = etatP && etatP.pieces.find((p) => p.nom === 'center');
        if (etat && pupille) {
          poserRendu(ctx, rendre(s.eye, 1, TS, undefined, { col: teinte }, '<center'), x, y);
          const img = images.get(pupille.fichier);
          if (img) {
            const k = TS / 100;
            const charge = (20 + Math.min(2, e.lumiere || 0) * 40) / 100;
            ctx.save();
            ctx.translate(x + pupille.m[4] * k, y + pupille.m[5] * k);
            ctx.scale(k * charge, k * charge);
            ctx.drawImage(img, pupille.vb[0], pupille.vb[1], pupille.vb[2], pupille.vb[3]);
            ctx.restore();
          }
        } else {
          // Sans le clip (vieux manifeste), l'ancien dépannage : un jeton marqué.
          poserRendu(ctx, rendre(s.token, 1, TS, undefined, partiesJeton(teinte)), x, y);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(x + TS / 2, y + TS / 2, 4, 0, 6.28); ctx.fill();
          ctx.fillStyle = '#1a1030';
          ctx.beginPath(); ctx.arc(x + TS / 2, y + TS / 2, 2, 0, 6.28); ctx.fill();
        }
        // L'œil vise SA couleur : il en porte aussi le symbole.
        if (this.symboles) dessinerSymbole(ctx, e.color, x, y, TS, true);
        break;
      }
      default:
        break;
    }
  }

  // La colonne de droite : le portrait de la fée, son mana, sa vie, et sous
  // elle la pièce suivante et l'objectif du niveau.
  dessinerInterface(ctx, tmod) {
    const s = this.sprites;
    const fee = this.fee;

    // SANS FÉE, RIEN. `base/Forest.launch` — comme Dungeon.init et
    // Rainbow.init — n'appelle `initFaerieInterface()` que sous
    // `fi.isReadyForBattle()` : le cadre du portrait, la goutte de mana et les
    // cœurs sont créés ENSEMBLE, à ce moment-là, ou jamais. Partir sans fée
    // (ou la laisser endormie, malade, à bout de moral) laisse la colonne de
    // droite nue — le montant de bois, lui, reste : c'est `interfaceRacine`,
    // une peau du décor posée à part, et non un morceau de cette interface.
    if (!fee) return;

    // La PEAU de l'interface : la forêt garde la première, le donjon prend la
    // deuxième, l'arc-en-ciel la troisième — et ces deux-là ajoutent en plus dix
    // pixels sous le portrait (`intFace.margin = 10`).
    const peau = (this.lieu && this.lieu.peau) || 1;
    const suf = peau > 1 ? String(peau) : '';
    const boite = pilerInterface((this.lieu && this.lieu.margeFace) || 0);
    const sCadre = s['interFace' + suf] || s.interFace;
    const sMana = s['mana' + suf] || s.mana;
    const sCoeur = s['coeur' + suf] || s.coeur;

    // ── LE PORTRAIT (inter.Face) ──
    // Combien de pièces à venir la fée laisse-t-elle voir ? Sa concentration en
    // décide, et c'est aussi ce qui décale son portrait vers la droite.
    const voitVenir = Math.floor((fee.carac[CONCENTRATION] || 0) * 0.5);
    const align = voitVenir > 0 ? 1 : FACE_ALIGN;
    const cx = boite.portrait.x + (boite.portrait.l - boite.portrait.l * FACE_ECHELLE) * align;
    const cy = boite.portrait.y;
    const t = boite.portrait.l * FACE_ECHELLE;

    // La colonne des pièces à venir, sous le cadre : elle n'existe que si la fée
    // est assez concentrée pour l'offrir.
    if (voitVenir > 0) {
      this.dessinerSuivantes(ctx, boite.portrait.x, cy, FACE_ECHELLE, peau, voitVenir, tmod);
    }

    // Le portrait se glisse ENTRE le passe-partout du cadre et son liseré, et
    // le masque du cadre le découpe : c'est mot pour mot ce que fait
    // `Std.attachMC(skin.cadre.pic, "picFace", 10)`.
    if (sCadre) {
      const fond = rendre(sCadre, 1, t, undefined, null, 'pic');
      poserRendu(ctx, fond, cx, cy);
      if (fee && s.portrait) {
        const a = fee.apparence();
        ctx.save();
        ctx.beginPath();
        // Le cadre de découpe en cotes LOGIQUES (lw × lh) — `fond.c` est le
        // canevas du cache, tramé DENSITE fois plus grand depuis la netteté
        // desktop : prendre sa taille en pixels physiques ouvrait la fenêtre
        // deux fois trop grand, et le portrait débordait du cadre.
        ctx.rect(cx + fond.dx, cy + fond.dy, fond.lw, fond.lh);
        ctx.clip();
        // gotoAndStop(skin.num + 1) : six corps, six images.
        poserRendu(ctx, rendre(dessinDeFee(s, 'portrait', fee.fs), a.num + 1, t, undefined,
          partiesDeFee(a.couleurs)), cx, cy);
        ctx.restore();
      }
      poserRendu(ctx, rendre(sCadre, 1, t, undefined, null, '>pic'), cx, cy);
    }

    // ── LE MANA (inter.Mana) ── une goutte tous les six pixels, centrées —
    // et à la ligne toutes les quatorze (voir lignesInterface).
    const lignes = lignesInterface(fee);
    if (fee && sMana) {
      const max = fee.manaMax();
      for (let i = 0; i < max; i++) {
        const ligne = Math.floor(i / MANA_PAR_LIGNE);
        const n = Math.min(MANA_PAR_LIGNE, max - ligne * MANA_PAR_LIGNE);
        const m = (boite.mana.l - ECART_MANA * n) * 0.5;
        poserRendu(ctx, rendre(sMana, i < fee.fs.$mana ? 2 : 1, 100),
          boite.mana.x + m + ECART_MANA * (i - ligne * MANA_PAR_LIGNE) - 1, boite.mana.y + ligne * ECART_MANA);
      }
    }

    // ── LA VIE (inter.Life) ── un cœur tous les quatorze, à la ligne tous les
    // sept, sous les rangées de mana.
    if (fee && sCoeur) {
      const max = fee.vieMax();
      // inter.Life.setHealth : le cœur COURANT rétrécit avec la santé qui
      // reste — échelle 10 + santé × 0,9 % — car chaque cœur encaisse CENT
      // points avant de céder (Faerie.harm). Sans lui, la vie semblait tomber
      // d'un bloc : six tirs d'impy mineur sans que rien ne bouge, puis un
      // cœur entier au septième. La santé vit sur la fée du CHAMP.
      const mf = this.champ && this.champ.faerieList && this.champ.faerieList[0];
      const vie = Math.max(0, Math.floor(Number(fee.fs.$life) || 0));
      for (let i = 0; i < max; i++) {
        const ligne = Math.floor(i / COEURS_PAR_LIGNE);
        const n = Math.min(COEURS_PAR_LIGNE, max - ligne * COEURS_PAR_LIGNE);
        const m = (boite.vie.l - ECART_COEUR * n) * 0.5;
        const x = boite.vie.x + m + ECART_COEUR * (i - ligne * COEURS_PAR_LIGNE) - 1;
        const y = boite.vie.y + lignes.decalVie + ligne * ECART_COEUR;
        if (i === vie - 1 && mf && !mf.flDeath && mf.health < 100) {
          // Le fond du cœur (image 1), puis le cœur rouge seul, fondu sur
          // place — c'est le sous-clip `c` que le fichier met à l'échelle.
          poserRendu(ctx, rendre(sCoeur, 1, 100), x, y);
          const plein = coeurSeul(sCoeur);
          if (plein) {
            // Arrondi au pour cent : le rendu est mémoïsé par taille, et la
            // régénération (POW_REGENERATE_LIFE) glisse en continu.
            const prc = Math.round(10 + Math.max(0, mf.health) * 0.9);
            // L'échelle du renderer part du coin du dessin : on recale pour
            // que le cœur fonde autour de son centre, comme le clip `c`.
            poserRendu(ctx, rendre(plein, 1, prc),
              x + COEUR_CENTRE.x * (1 - prc / 100), y + COEUR_CENTRE.y * (1 - prc / 100));
          } else {
            poserRendu(ctx, rendre(sCoeur, 2, 100), x, y);
          }
          continue;
        }
        poserRendu(ctx, rendre(sCoeur, i < vie ? 2 : 1, 100), x, y);
      }
    }

    // ── L'EXPÉRIENCE, en forêt ── Le jeu d'origine ne la montrait qu'au
    // bureau, dans l'infobulle de la pastille de niveau (« niveau 3
    // (42.3 %) ») : en pleine course, on ne savait pas si la montée était
    // pour ce niveau-ci ou pour dans dix. Une ligne sous les cœurs, et une
    // jauge fine : c'est la colonne de la fée, elle a la place. La forêt
    // seulement — le donjon et l'arc-en-ciel ne nourrissent pas la fée
    // d'expérience à chaque niveau, et y empilent leur propre interface.
    if (fee && !this.lieu) this.dessinerExperience(ctx, fee, boite, lignes);

    // Et c'est TOUT. `base/Aventure.initFaerieInterface` ne construit que ces
    // trois éléments-là — le portrait, le mana, la vie. Le nom de la fée, la
    // rangée des couleurs restantes, une deuxième boîte « pièce suivante » et le
    // score n'existent nulle part à l'écran : `inter.Score` est déclaré mais
    // jamais instancié, et la pièce à venir se lit DANS le cadre du portrait
    // (mcNext), quand la concentration de la fée la laisse voir.
    //
    // Et aucun NOMBRE ne vole non plus au milieu du plateau : une cascade ne
    // s'annonce que par la voix de la fée (voir `reactCombo`), une couleur
    // épuisée par rien du tout — `Game.updatecolorList` lève un simple drapeau
    // interne, `flColorKill`, qui ne sert qu'à couper la recharge de mana du
    // tour (`Aventure.getManaReplenishCoef`).
  }

  /*
   * « XP 42 % » centré sous la dernière rangée de cœurs, puis la jauge. Le
   * chiffre vient de Fee.pourcentExp — le même calcul que la montée de
   * niveau (getNextExpLimit) — et suit la fée VIVANTE : chaque niveau franchi
   * (`incExp`) le fait avancer aussitôt. À 100 %, le panneau de choix
   * s'ouvrira à la fin du niveau en cours ; au plafond, plus de jauge.
   */
  dessinerExperience(ctx, fee, boite, lignes) {
    const prc = fee.pourcentExp ? fee.pourcentExp() : null;
    const cx = boite.vie.x + boite.vie.l * 0.5;
    const y = boite.vie.y + lignes.decalBas + XP_SOUS_COEURS;
    ctx.save();
    ctx.font = 'bold 9px Verdana, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = XP_COULEUR;
    ctx.fillText(prc === null ? T('minipixiz.xp.max', 'niveau max') : T('minipixiz.xp.prc', 'XP {prc} %', { prc }), cx, y);
    if (prc !== null) {
      const x0 = cx - XP_JAUGE.l * 0.5, y0 = y + 12;
      ctx.fillStyle = XP_JAUGE.fond;
      ctx.fillRect(x0, y0, XP_JAUGE.l, XP_JAUGE.h);
      ctx.fillStyle = XP_JAUGE.plein;
      ctx.fillRect(x0, y0, XP_JAUGE.l * prc / 100, XP_JAUGE.h);
      ctx.strokeStyle = XP_COULEUR;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(x0, y0, XP_JAUGE.l, XP_JAUGE.h);
      // Les points eux-mêmes, dessous : « 6509/89565 ».
      const pts = fee.pointsExp ? fee.pointsExp() : null;
      if (pts) {
        ctx.font = '8px Verdana, Arial, sans-serif';
        ctx.fillStyle = XP_COULEUR;            // pas le bleu clair de la jauge
        ctx.fillText(pts.acquis + '/' + pts.limite, cx, y0 + XP_JAUGE.h + 2);
      }
    }
    ctx.restore();
  }

  // La scène est carrée (240 × 240, Cs.mcw × Cs.mch) : on l'agrandit du facteur
  // qui tient à l'écran, entier tant que possible — les dessins font 16 px, un
  // facteur fractionnaire les rendrait flous.
  redimensionner() {
    const parent = this.canvas.parentElement || document.body;
    // Un cadre caché (l'onglet en arrière-plan, la fenêtre repliée) mesure
    // zéro : ce n'est pas une taille, on garde la dernière vraie.
    if (document.hidden || !parent.clientWidth || !parent.clientHeight) return;
    const dispo = Math.min(parent.clientWidth / SCENE, parent.clientHeight / SCENE);
    if (!(dispo > 0) || !isFinite(dispo)) return;
    const entier = Math.floor(dispo);
    const k = (entier >= 1 && entier / dispo >= 0.8) ? entier : dispo;
    this.echelle = k;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    // Le tampon couvre les pixels PHYSIQUES de la surface affichée — pas
    // seulement SCENE × dpr : sur un bureau où k vaut 3, l'ancien tampon de
    // 240 était étiré trois fois par le navigateur, d'où le « pixellisé et
    // flou » d'autant plus fort que la fenêtre était grande. `nettete` est
    // l'échelle écran complète ; les caches de rendre() suivent (poserDensite).
    this.nettete = k * this.dpr;
    this.canvas.width = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.height = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.style.width = (SCENE * k) + 'px';
    this.canvas.style.height = (SCENE * k) + 'px';
    poserDensite(this.nettete);
  }

  // ── Commandes ──
  // Clavier pour le bureau, quatre zones tactiles pour le téléphone. Le jeu
  // d'origine se joue aux flèches (Cm.pref.$key) ; on garde ça, plus ZQSD.
  /**
   * Le jeu AU DOIGT — la pièce se joue sur le plateau même, comme les Tetris
   * de téléphone :
   *
   *   tapoter        → la pièce pivote (une impulsion de `tourner`)
   *   glisser        → elle SUIT le doigt, colonne par colonne : on vise la
   *                    colonne du doigt et le moteur y glisse à sa vitesse
   *   tirer en bas   → la descente rapide, qui pose la pièce en arrivant
   *
   * On ne pilote pas la pièce directement : on écrit dans `entree`, comme le
   * clavier et la manette. C'est le moteur qui glisse, refuse un mur, refuse
   * une rotation impossible — le doigt n'a pas de passe-droit.
   */
  brancherToucher() {
    this.doigt = null;
    const scene = (t) => {
      const r = this.canvas.getBoundingClientRect();
      return { x: (t.clientX - r.left) / this.echelle, y: (t.clientY - r.top) / this.echelle };
    };
    // Les écrans qui se posent PAR-DESSUS le plateau gardent leurs clics : le
    // doigt n'y pilote pas la pièce. La liste doit rester celle du gestionnaire
    // de `click` plus haut — le panneau d'évolution y manquait, et comme
    // `touchstart` appelle `preventDefault()`, le navigateur ne synthétisait
    // même plus le clic : au téléphone, la montée de niveau était un cul-de-sac
    // où plus rien ne répondait. À la souris, elle marchait.
    const enJeu = () => this.jeu && !this.carteForet && !this.nouvelle && !this.ornegon
      && !this.gromelin && !this.evolution && !this.pause && !this.cine;

    this.canvas.addEventListener('touchstart', (ev) => {
      if (!Garde.vraie(ev)) return;     // un doigt fabriqué par un script
      // En pause, toucher le plateau la LÈVE — c'est ce que dit le panneau au
      // doigt, et c'est le geste qu'on fait en revenant à l'appli. Rien d'autre :
      // ce toucher-là ne pivote pas la pièce, et n'atteint pas ce qui est sous
      // le voile. Ce test passait APRÈS celui du panneau de montée de niveau :
      // en pause sur le panneau, le doigt y désignait une case, et le clic
      // synthétisé la choisissait. `preventDefault` n'en synthétise aucun.
      if (this.pause) {
        ev.preventDefault();
        this.basculerPause();
        this.majBoutonPause();
        return;
      }
      // Le panneau de montée de niveau n'a pas de survol au doigt : le PREMIER
      // appui sur une case la désigne — son nom dans le bandeau, sa
      // description en bas, comme au passage de la souris — et l'appui suivant
      // sur la même case confirme (le clic synthétisé fait alors le choix).
      if (this.evolution) {
        const t0 = ev.changedTouches[0];
        if (!t0) return;
        const p = scene(t0);
        const c = this.casesEvolutionEcran().find((q) => Math.abs(p.x - q.x) <= q.r
          && Math.abs(p.y - q.y) <= q.r);
        if (c && this.evolution.survole !== c.i) {
          ev.preventDefault();         // pas de clic synthétisé : pas de choix
          this.evolution.survole = c.i;
        } else if (!c) {
          this.evolution.survole = null;
        }
        return;
      }
      if (!enJeu()) return;            // les écrans gardent leurs clics
      const t = ev.changedTouches[0];
      if (this.doigt) return;          // un seul doigt pilote
      ev.preventDefault();
      const p = scene(t);
      this.doigt = {
        id: t.identifier,
        x0: p.x, y0: p.y, x: p.x, y: p.y,
        depart: Date.now(),
        bouge: false,
        piece: this.jeu.piece || null,
        colonne0: this.jeu.piece ? this.jeu.piece.x : 0,
        cible: null,
      };
    }, { passive: false });

    this.canvas.addEventListener('touchmove', (ev) => {
      if (!Garde.vraie(ev)) return;
      const d = this.doigt;
      if (!d) return;
      const t = [...ev.changedTouches].find((q) => q.identifier === d.id);
      if (!t) return;
      ev.preventDefault();
      const p = scene(t);
      d.x = p.x; d.y = p.y;
      if (Math.abs(p.x - d.x0) > 6 || Math.abs(p.y - d.y0) > 6) d.bouge = true;
      // La colonne visée suit le doigt depuis la prise : un cran par case.
      d.cible = d.colonne0 + Math.round((p.x - d.x0) / TS);
    }, { passive: false });

    const lacher = (ev) => {
      const d = this.doigt;
      if (!d) return;
      const t = [...ev.changedTouches].find((q) => q.identifier === d.id);
      if (!t) return;
      ev.preventDefault();
      this.doigt = null;
      this.entree.gauche = false;
      this.entree.droite = false;
      this.entree.bas = false;
      // Un toucher bref et immobile : la pièce pivote.
      if (!d.bouge && Date.now() - d.depart < 400 && ev.type !== 'touchcancel') {
        this.pulseTourner = 2;
      }
    };
    this.canvas.addEventListener('touchend', lacher, { passive: false });
    this.canvas.addEventListener('touchcancel', lacher, { passive: false });

    // Cm.pref.$mouse — le MODE SOURIS du jeu d'origine : la pièce se joue au
    // pointeur (clic bref = tourner, glisser = suivre la colonne, tirer vers
    // le bas = la descente rapide). On rejoue exactement le chemin du doigt.
    this.canvas.addEventListener('mousedown', (ev) => {
      if (!Garde.vraie(ev)) return;
      if (!(this.pref && this.pref.$mouse)) return;
      if (!enJeu() || this.doigt) return;
      ev.preventDefault();
      const p = scene(ev);
      this.doigt = {
        id: 'souris',
        x0: p.x, y0: p.y, x: p.x, y: p.y,
        depart: Date.now(),
        bouge: false,
        piece: this.jeu.piece || null,
        colonne0: this.jeu.piece ? this.jeu.piece.x : 0,
        cible: null,
      };
    });
    this.canvas.addEventListener('mousemove', (ev) => {
      if (!Garde.vraie(ev)) return;
      const d = this.doigt;
      if (!d || d.id !== 'souris') return;
      const p = scene(ev);
      d.x = p.x; d.y = p.y;
      if (Math.abs(p.x - d.x0) > 6 || Math.abs(p.y - d.y0) > 6) d.bouge = true;
      d.cible = d.colonne0 + Math.round((p.x - d.x0) / TS);
    });
    const lacherSouris = (ev) => {
      const d = this.doigt;
      if (!d || d.id !== 'souris') return;
      this.doigt = null;
      this.entree.gauche = false;
      this.entree.droite = false;
      this.entree.bas = false;
      if (!d.bouge && Date.now() - d.depart < 400 && ev.type !== 'mouseleave') {
        this.pulseTourner = 2;
      }
    };
    this.canvas.addEventListener('mouseup', lacherSouris);
    this.canvas.addEventListener('mouseleave', lacherSouris);
  }

  // Une image de pilotage au doigt, avant que le moteur ne lise `entree`.
  piloterAuDoigt() {
    if (this.pulseTourner > 0) {
      this.entree.tourner = true;
      if (--this.pulseTourner === 0) this.finPulseTourner = true;
    } else if (this.finPulseTourner) {
      this.entree.tourner = false;
      this.finPulseTourner = false;
    }
    const d = this.doigt;
    if (!d || !this.jeu) return;
    const piece = this.jeu.piece;
    if (!piece) { this.entree.gauche = this.entree.droite = this.entree.bas = false; return; }
    // Une pièce neuve sous le doigt : on repart d'elle, sans lâcher la prise.
    if (piece !== d.piece) {
      d.piece = piece;
      d.colonne0 = piece.x;
      d.x0 = d.x;
      d.y0 = d.y;
      d.cible = null;
      this.entree.bas = false;
      return;
    }
    // Tirer vers le bas déclenche la descente rapide ; remonter la coupe.
    this.entree.bas = (d.y - d.y0) > TS * 1.5;
    // Et la pièce court après la colonne du doigt, à sa vitesse à elle.
    if (d.cible === null) return;
    const ou = piece.x + piece.cx;
    this.entree.droite = d.cible > ou + 0.35;
    this.entree.gauche = d.cible < ou - 0.35;
  }

  // Cm.pref.$key — les CINQ touches du jeu, remappables au moulin comme dans
  // l'original (Option.mt) : gauche, droite, tourner, descendre, sort. Les
  // codes sont ceux de Key.getCode, identiques aux keyCode du navigateur.
  // C'est ici que le joueur historique retrouve son sort sur ESPACE.
  // Les deux réglages du moulin : ils agissent tout de suite et se retiennent.
  reglerCouleurs(oui) {
    this.daltonien = !!oui;
    appliquerPalette(this.daltonien);
    ecrireReglage(CLE_DALTONIEN, this.daltonien);
  }

  reglerSymboles(oui) {
    this.symboles = !!oui;
    ecrireReglage(CLE_SYMBOLES, this.symboles);
  }

  // Les huit pions tels qu'ils seront en jeu, pour l'aperçu du moulin.
  dessinerApercuPions(ctx, taille) {
    E.COULEURS.forEach((c, i) => {
      poserRendu(ctx, rendre(this.sprites.token, 1, taille, undefined, partiesJeton(c)), i * taille, 0);
      if (this.symboles) dessinerSymbole(ctx, i, i * taille, 0, taille);
    });
  }

  poserPref(p) {
    this.pref = p || null;
    this.prefRoles = {};
    const roles = ['gauche', 'droite', 'tourner', 'bas', 'sort'];
    const cles = (p && p.$key) || [];
    for (let i = 0; i < roles.length; i++) {
      if (cles[i]) this.prefRoles[cles[i]] = roles[i];
    }
  }

  brancherCommandes(racine) {
    const touches = {
      ArrowLeft: 'gauche', ArrowRight: 'droite', ArrowDown: 'bas', ArrowUp: 'tourner',
      q: 'gauche', d: 'droite', s: 'bas', z: 'tourner', a: 'gauche', w: 'tourner',
      ' ': 'tourner',
    };
    if (!this.prefRoles) this.prefRoles = {};
    window.addEventListener('keydown', (ev) => {
      if (!Garde.vraie(ev)) return;     // une touche fabriquée par un script
      if (this.captureTouche) return;   // le moulin écoute : rien ne joue
      // Manager.update : P ou Échap mettent en PAUSE — un voile violet, le
      // panneau, et plus rien ne bouge jusqu'au prochain appui.
      if (ev.key === 'p' || ev.key === 'P' || ev.key === 'Escape') {
        if (!this.pauseEnfoncee) { this.pauseEnfoncee = true; this.basculerPause(); }
        ev.preventDefault();
        return;
      }
      // Les touches du moulin d'abord : elles PRIMENT sur les commodités du
      // port (sinon remapper espace vers le sort le laisserait tourner).
      const role = this.prefRoles[ev.keyCode];
      if (role === 'sort') {
        // Game.update : seul le premier appui compte (flHelpRelease).
        if (!this.aideEnfoncee) { this.aideEnfoncee = true; this.appelerFee(); }
        ev.preventDefault();
        return;
      }
      if (role) { this.entree[role] = true; ev.preventDefault(); return; }
      // Cm.pref.$key[4] — la touche d'AIDE. Le jeu d'origine n'écoute que le
      // premier appui (flHelpRelease) : rester appuyé n'enchaîne pas les sorts.
      if (ev.key === 'Control' || ev.key === 'Shift' || ev.key === 'e') {
        if (!this.aideEnfoncee) { this.aideEnfoncee = true; this.appelerFee(); }
        ev.preventDefault();
        return;
      }
      const k = touches[ev.key];
      if (k) { this.entree[k] = true; ev.preventDefault(); }
    });
    window.addEventListener('keyup', (ev) => {
      if (!Garde.vraie(ev)) return;
      if (this.prefRoles[ev.keyCode] === 'sort'
        || ev.key === 'Control' || ev.key === 'Shift' || ev.key === 'e') this.aideEnfoncee = false;
      if (ev.key === 'p' || ev.key === 'P' || ev.key === 'Escape') this.pauseEnfoncee = false;
    });
    window.addEventListener('keyup', (ev) => {
      if (!Garde.vraie(ev)) return;
      const role = this.prefRoles[ev.keyCode];
      if (role && role !== 'sort') { this.entree[role] = false; ev.preventDefault(); return; }
      const k = touches[ev.key];
      if (k) { this.entree[k] = false; ev.preventDefault(); }
    });
    const boutons = racine.querySelectorAll('[data-cmd]');
    Array.prototype.forEach.call(boutons, (b) => {
      const cmd = b.getAttribute('data-cmd');
      const on = (ev) => { if (!Garde.vraie(ev)) return; ev.preventDefault(); this.entree[cmd] = true; b.classList.add('on'); };
      const off = (ev) => { ev.preventDefault(); this.entree[cmd] = false; b.classList.remove('on'); };
      b.addEventListener('touchstart', on, { passive: false });
      b.addEventListener('touchend', off, { passive: false });
      b.addEventListener('touchcancel', off, { passive: false });
      b.addEventListener('mousedown', on);
      b.addEventListener('mouseup', off);
      b.addEventListener('mouseleave', off);
    });
    const aide = racine.querySelector('[data-cmd-aide]');
    if (aide) {
      const appel = (ev) => { if (!Garde.vraie(ev)) return; ev.preventDefault(); this.appelerFee(); };
      aide.addEventListener('touchstart', appel, { passive: false });
      aide.addEventListener('mousedown', appel);
    }
    // Le bouton pause : le P de ceux qui n'ont pas de clavier (majBoutonPause).
    // `touchstart` empêche le clic synthétisé, qui basculerait une seconde fois.
    const pause = racine.querySelector('[data-cmd-pause]');
    this.boutonPause = pause || null;
    this.etatBoutonPause = null;
    if (pause) {
      const basculer = (ev) => { if (!Garde.vraie(ev)) return; ev.preventDefault(); this.basculerPause(); this.majBoutonPause(); };
      pause.addEventListener('touchstart', basculer, { passive: false });
      pause.addEventListener('mousedown', basculer);
      this.majBoutonPause();
    }
  }

  /**
   * La fée a changé — elle a mangé, on lui a donné un objet, on en a choisi une
   * autre. Faerie.setInfo relit la fiche : ses caractéristiques, sa maniabilité
   * et ses sorts en dépendent, et un globe posé dans le sac du joueur doit se
   * sentir tout de suite.
   */
  poserFee(fi) {
    this.fee = fi;
    if (this.champ && this.champ.faerieList[0] && fi) this.champ.faerieList[0].poserInfo(fi);
  }

  // Le joueur appelle sa fée. Elle ne lancera son sort qu'au bout du tour —
  // c'est ce délai qui fait qu'on appelle en prévision, pas en réaction.
  //
  // En pause, elle ne s'appelle pas. Game.update ne sonde la touche d'aide
  // qu'à l'étape JEU, et Manager ne fait plus tourner Game pendant la pause :
  // l'appui n'était pas lu. Le portage l'écoutait quand même — la touche, et
  // surtout le bouton ✦ de la manette, à côté du plateau voilé : la fée était
  // appelée sous le voile, et son sort partait à la reprise.
  appelerFee() {
    if (this.pause) return false;
    if (!this.jeu || this.jeu.termine) return false;
    return this.jeu.appelerAide();
  }
}

/**
 * Le portrait d'une fée, seul, dans son cadre — pour l'inventaire, où on la
 * regarde en face au lieu de la voir du coin de l'œil pendant la partie.
 *
 * @returns {HTMLCanvasElement}
 */
function portraitDeFee(sprites, fee, taille) {
  const c = document.createElement('canvas');
  c.width = taille; c.height = taille;
  const g = c.getContext('2d');
  if (!sprites.interFace) return c;
  const fond = rendre(sprites.interFace, 1, taille, undefined, null, 'pic');
  g.drawImage(fond.c, fond.dx, fond.dy, fond.lw, fond.lh);
  if (fee && sprites.portrait) {
    const a = fee.apparence();
    g.save();
    g.beginPath();
    g.rect(fond.dx, fond.dy, fond.lw, fond.lh);
    g.clip();
    const p = rendre(dessinDeFee(sprites, 'portrait', fee.fs), a.num + 1, taille, undefined,
      partiesDeFee(a.couleurs));
    g.drawImage(p.c, p.dx, p.dy, p.lw, p.lh);
    g.restore();
  }
  const dessus = rendre(sprites.interFace, 1, taille, undefined, null, '>pic');
  g.drawImage(dessus.c, dessus.dx, dessus.dy, dessus.lw, dessus.lh);
  return c;
}

// Une ligne de cœurs ou de gouttes, comme inter.Life / inter.Mana.
function jauge(sprites, cle, plein, max, ecart) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, ecart * max + 4);
  c.height = ecart + 10;
  const g = c.getContext('2d');
  const s = sprites[cle];
  if (!s) return c;
  for (let i = 0; i < max; i++) {
    const r = rendre(s, i < plein ? 2 : 1, 100);
    g.drawImage(r.c, ecart * i + r.dx, r.dy + 2, r.lw, r.lh);
  }
  return c;
}

coffre.MinipixizClient = {
  Client, Iris, charger, rendre, poserRendu, poserVif, imagePeinte, imageJeton, images,
  portraitDeFee, jauge, partiesDeFee, partiesDeCorps, partiesDImpy, deformationsDeVol,
  dessinerCreatureSur, dessinerPartsSur,
  fondre, teinter, poserDensite,
  LARGEUR, HAUTEUR, LIGNES_CACHEES, SCENE, COLONNE_X, INTER, ECART_COEUR, ECART_MANA,
  MANA_PAR_LIGNE, COEURS_PAR_LIGNE, lignesInterface,
};

})();

/*
 * MiniFever — le RENDU.
 *
 * Le moteur ne connaît que des positions ; ce fichier les dessine. Il charge le
 * manifeste sorti du SWF (sprites.json et ses tracés SVG), pose chaque objet de
 * la scène à sa profondeur, et tient la boucle — un pas d'UNE image nominale,
 * comme les quarante images par seconde du jeu d'origine.
 *
 * Le décor d'une épreuve est le clip du mini-jeu lui-même (`gameBasket`…), posé
 * au fond ; les acteurs viennent par-dessus.
 */
'use strict';

(function (racine) {

const sousNode = (typeof module !== 'undefined' && module.exports);
const E = sousNode ? require('./engine.js') : racine.MinifeverEngine;
// Les appuis SIMULÉS par un script ne jouent pas (cf. js/garde-entrees.js).
// Sous Node (les tests), pas de garde : les événements y sont de simples objets.
const Garde = (!sousNode && racine.GardeEntrees) || { vraie() { return true; } };
const { LARGEUR, HAUTEUR, IPS, TMOD_LISSAGE, TMOD_SAUT, CADENCE_FLASH } = E;
const IMAGE_FLASH = 1 / CADENCE_FLASH;

/*
 * LES LANGUES. Dans la page, /js/i18n.js est chargé (FPI18n) et l'anglais vit
 * dans /minifever/lang/en.js ; sous Node (les tests), il n'y a que le
 * français, gabarit rempli. Les noms des épreuves et des paliers se
 * traduisent à l'AFFICHAGE : jeux.js et engine.js gardent les leurs, que le
 * serveur relit.
 */
const I18N = (!sousNode && racine.FPI18n) || null;
function tr(cle, fr, p) {
  if (I18N) return I18N.T(cle, fr, p);
  return String(fr).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
const nomEpreuve = (jeu) => tr('minifever.jeu.' + jeu.cle, jeu.nom);

const images = new Map();          // fichier SVG → Image
let manifeste = null;
let baseDessins = '/minifever/sprites/';

/*
 * LES PICTOS DES ÉPREUVES — le dessin qui NOMME un mini-jeu.
 *
 * La console de l'entre-deux-épreuves montrait le symbole `gameX` brut, c'est
 * à dire le DÉCOR NU : la salle vide, sans un seul acteur. La moitié des
 * épreuves s'y réduisait à un aplat de couleur — le renvoi un rectangle rouge,
 * la bombe un rectangle vert, le taquin un rectangle brun — et la photo, dont
 * le décor est un fond noir, ne montrait rien du tout. Pendant le tirage,
 * regarder défiler des rectangles n'apprend rien de l'épreuve qui vient.
 *
 * Les pictos, eux, existent déjà : scripts/make-minifever-pictos.js recoud le
 * décor ET ses acteurs en un SVG par épreuve (le panier avec son ballon, le
 * maillet avec sa bestiole…). C'est le dessin de l'album ; c'est donc lui que
 * la console doit montrer. Une seule source, un seul dessin.
 *
 * DÉCEMBRE 2026 : les pictos sont devenus des CARTES — le cadre, l'illustration
 * entière et le nom, en SVG, trois par épreuve (fv/cartes/cartes.py) : bronze,
 * argent, or (le meilleur fruit des défis). Les autres cadres — crème (rien
 * de gagné), vert et gris (les onglets des défis) — sont tracés ici, autour de
 * l'illustration reprise d'une des cartes.
 * Le nom du fichier se déduit de la clef : `gameJumpFish` → `jumpfish_or.svg`.
 */
const pictos = new Map();          // `clef|variante` → Image (ou null si absent)
let basePictos = '/minifever/pictos/';
const VARIANTES = [null, 'bronze', 'argent', 'or'];
// La carte d'une épreuve dans sa géométrie (fv/cartes/cartes.py) : côté, marge, vignette.
const CARTE = { T: 103, M: 6, V: 91 };
const fichierPicto = (cle, variante) => String(cle || '').replace(/^game/, '').toLowerCase() + '_' + (variante || 'or') + '.svg';
/** La carte d'une épreuve dans une variante : l'image si elle est là, sinon on la demande. */
function carte(cle, variante) {
  const k = cle + '|' + variante;
  if (pictos.has(k)) return pictos.get(k);
  pictos.set(k, null);
  if (typeof Image === 'undefined') return null;
  const im = new Image();
  im.onload = () => { if (im.naturalWidth) pictos.set(k, im); };
  im.src = basePictos + fichierPicto(cle, variante);
  return null;
}

/** Charge le manifeste et tous ses dessins. `surAvance` suit le chargement. */
function charger(base, surAvance) {
  base = base || '/minifever/sprites/';
  baseDessins = base;
  return fetch(base + 'sprites.json', { cache: 'force-cache' })
    .then((r) => r.json())
    .then((m) => {
      manifeste = m;
      const fichiers = new Set();
      for (const s of Object.values(m)) for (const e of s.etats) for (const p of e.pieces) fichiers.add(p.fichier);
      const liste = [...fichiers];
      let faits = 0;
      return Promise.all(liste.map((f) => new Promise((res) => {
        const im = new Image();
        im.onload = im.onerror = () => {
          images.set(f, im.naturalWidth ? im : null);
          if (surAvance) surAvance(++faits / liste.length);
          res();
        };
        im.src = base + f;
      }))).then(() => m);
    });
}

/**
 * Le texte des écrans (menu, console, pause) : la police de la console entre
 * les épreuves, Trebuchet MS en gras. `txt` posé sur sa ligne de base en y ;
 * o : { fond, contour, epais (contour, en pixels ; 0 = aucun), maigre, maj }.
 */
function texteFever(ctx, txt, x, y, taille, align, o) {
  o = o || {};
  txt = String(txt);
  if (o.maj) txt = txt.toUpperCase();
  ctx.save();
  ctx.font = (o.maigre ? '' : 'bold ') + taille + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = align || 'left';
  ctx.lineJoin = 'round';
  if (o.epais) { ctx.lineWidth = o.epais; ctx.strokeStyle = o.contour || '#ffffff'; ctx.strokeText(txt, x, y); }
  ctx.fillStyle = o.fond || '#6b4a1f';
  ctx.fillText(txt, x, y);
  ctx.restore();
}

/*
 * LES FRUITS DES DÉFIS, par épreuve : { cle: masque } (bit 1 cerise, 2 banane,
 * 4 pomme). La page les tient (stockage du navigateur) et les passe ici.
 */
let etoiles = {};
function fixerEtoiles(o) { etoiles = o || {}; }
const aEtoile = (cle, niveau) => !!((etoiles[cle] || 0) & (1 << (niveau - 1)));
/** Le meilleur fruit gagné à une épreuve : 0 (aucun) à 3 (la pomme). */
function meilleurFruit(cle) { const m = etoiles[cle] || 0; return m & 4 ? 3 : (m & 2 ? 2 : (m & 1 ? 1 : 0)); }

// Les cadres : crème (rien encore), puis bronze, argent, or — en dégradés à
// reflets (bandes claires et sombres en biais) pour l'effet métal.
const METAUX = [
  { reflets: ['#f6e9b4', '#e8d590'], trait: '#b48a4a', texte: '#6b4a1f' },
  { reflets: ['#6e3a14', '#d9935a', '#f7c9a0', '#a8622c', '#e5a874', '#7a4319'], trait: '#4f270b', texte: '#fff1e2', ombre: '#3a1c06' },
  { reflets: ['#6f7883', '#dfe4ea', '#ffffff', '#9aa3ad', '#eef1f4', '#7c8590'], trait: '#4a525c', texte: '#2a3038', ombre: '#ffffff' },
  { reflets: ['#8a6000', '#e9be3c', '#fff2a8', '#c08a12', '#f6d669', '#8f6406'], trait: '#6a4500', texte: '#4a2f00', ombre: '#fff6c8' },
  // les onglets d'un fruit : vert (validé), gris (pas encore)
  { reflets: ['#6fc24a', '#4f9e2f'], trait: '#2f6b17', texte: '#ffffff', ombre: '#2f6b17' },
  { reflets: ['#d6d6d6', '#b4b4b4'], trait: '#8c8c8c', texte: '#5e5e5e' },
];
const CADRE_VALIDE = 4, CADRE_A_FAIRE = 5;
// Les fruits (mcFruit, sym544) : leurs images (les têtes), le centre visuel
// du dessin et sa plus grande dimension — pour les poser centrés, à la taille
// voulue. 1 cerise, 2 banane, 3 pomme.
// (centres et boîtes MESURÉS au pixel sur le dessin rendu)
const FRUIT_DEFI = [null,
  { images: [10], cx: 0, cy: 23.5, w: 76, h: 83 },      // de face, les deux cerises écartées
  { images: [4, 5, 6], cx: -5, cy: -10, w: 82, h: 132 },
  { images: [1, 2], cx: 6.5, cy: -7.5, w: 83, h: 77 }];
FRUIT_DEFI.forEach((f) => { if (f) f.d = Math.max(f.w, f.h); });
/** Le fruit, centré en (x, y), tenant dans une boîte L × H. */
function poserFruitBoite(ctx, niveau, x, y, L, H, variante) {
  const f = FRUIT_DEFI[niveau];
  if (!f) return;
  poserFruit(ctx, niveau, x, y, Math.min(L / f.w, H / f.h) * f.d, variante);
}
function poserFruit(ctx, niveau, x, y, taille, variante) {
  const f = FRUIT_DEFI[niveau];
  if (!f) return;
  const k = taille / f.d;
  const im = f.images[(variante || 0) % f.images.length];
  poser(ctx, 'sym544', im, x - f.cx * k, y - f.cy * k, k, k, 0, 1);
}
/** Le fruit des vies d'un palier du Challenge : cerise (normal), banane (difficile), pomme (infernal). */
function fruitPalier(palier) { return palier === 1 ? 1 : (palier === 2 ? 2 : 3); }

/**
 * Le picto d'une épreuve dans son cadre — le même partout (grilles, réglage,
 * fiche du défi, console entre les jeux) : la vignette carrée ENTIÈRE, et sous
 * elle, dans le cadre, le NOM de l'épreuve. Le cadre prend le métal du
 * meilleur fruit des défis, et ce fruit se pose en médaillon, toujours au
 * coin haut-droit. Le nom est écrit ici, pas cuit dans l'image : il suit la
 * langue. (x, y) le coin, `t` la largeur ; la hauteur vaut t + le bandeau.
 */
function hauteurCadre(t) { return t + 11 * t / 51.5; }
function cadrePicto(ctx, jeu, x, y, t, nivImpose) {
  const k = t / 51.5;                       // 1 = la case de la grille
  const m = Math.max(3, 3 * k), v = t - 2 * m, hb = 11 * k, h = t + hb;
  const niv = nivImpose !== undefined ? nivImpose : (jeu ? meilleurFruit(jeu.cle) : 0);
  // La carte SVG toute faite ; tant qu'elle n'est pas chargée, le même cadre
  // tracé ici, sur le décor nu du jeu.
  if (jeu && VARIANTES[niv]) {
    const im = carte(jeu.cle, VARIANTES[niv]);
    if (im) { ctx.drawImage(im, x, y, t, h); return; }
  }
  // Sinon le cadre tracé, et dedans l'illustration d'une carte déjà chargée.
  let illu = null;
  if (jeu) for (const v of ['or', 'argent', 'bronze']) { const im = pictos.get(jeu.cle + '|' + v); if (im) { illu = im; break; } }
  if (jeu && !illu) carte(jeu.cle, 'or');
  const M = METAUX[niv];
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x + t, y + h);
  M.reflets.forEach((c, i) => g.addColorStop(i / (M.reflets.length - 1), c));
  ctx.fillStyle = g;
  ctx.strokeStyle = M.trait;
  ctx.lineWidth = Math.min(2.2, 1.5 * Math.sqrt(k));
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, t, h, 6 * k); else ctx.rect(x, y, t, h);
  ctx.fill();
  ctx.stroke();
  if (niv >= 1 && niv <= 3) {
    // le liseré clair à l'intérieur du bord : le métal accroche la lumière
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(0.6, 0.8 * k);
    ctx.beginPath();
    const e = 1.4 * k;
    if (ctx.roundRect) ctx.roundRect(x + e, y + e, t - 2 * e, h - 2 * e, 5 * k); else ctx.rect(x + e, y + e, t - 2 * e, h - 2 * e);
    ctx.stroke();
  }
  // la vignette, entière
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x + m, y + m, v, v, 4 * k); else ctx.rect(x + m, y + m, v, v);
  ctx.clip();
  if (illu) {
    const ech = illu.naturalWidth / CARTE.T;
    ctx.drawImage(illu, CARTE.M * ech, CARTE.M * ech, CARTE.V * ech, CARTE.V * ech, x + m, y + m, v, v);
  } else if (jeu) {
    ctx.translate(x + m, y + m); ctx.scale(v / LARGEUR, v / HAUTEUR);
    poser(ctx, jeu.cle, 1, 0, 0, 1, 1, 0, 1);
  }
  ctx.restore();
  ctx.strokeStyle = M.trait;
  ctx.lineWidth = Math.max(0.6, 0.7 * k);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x + m, y + m, v, v, 4 * k); else ctx.rect(x + m, y + m, v, v);
  ctx.stroke();
  // le nom, dans le bas du cadre
  if (jeu) {
    const nom = nomEpreuve(jeu).toUpperCase();
    let taille = hb * 0.72;
    ctx.font = 'bold ' + taille + 'px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(nom).width, wMax = v - 2 * k;
    if (w > wMax) taille *= wMax / w;
    texteFever(ctx, nom, x + t / 2, y + m + v + (h - m - v) / 2 + taille * 0.36 - 0.3 * k, taille, 'center', M.ombre ? { fond: M.texte, contour: M.ombre, epais: Math.max(1, 1.6 * k) } : { fond: M.texte });
  }
  ctx.restore();
}

/**
 * Les pictos des épreuves, chargés à part — un par clef du catalogue.
 *
 * Ils ne sont PAS dans le manifeste : ce sont des dessins de plateforme
 * (comme les monstres de MiniWave), pas des symboles du SWF. On les charge
 * donc à côté, sans bloquer la partie : un picto qui manque laisse la console
 * retomber sur le décor du jeu, comme avant.
 */
function chargerPictos(catalogue, base) {
  basePictos = base || basePictos;
  // D'avance : la carte que la grille montrera (crème, ou le métal du meilleur
  // fruit) ; les autres variantes viennent à la demande.
  const cles = (catalogue || []).map((j) => j.cle).filter(Boolean);
  return Promise.all(cles.map((cle) => new Promise((res) => {
    const v = VARIANTES[meilleurFruit(cle)] || 'or';
    const k = cle + '|' + v;
    if (pictos.has(k)) return res();
    pictos.set(k, null);
    const im = new Image();
    im.onload = im.onerror = () => { if (im.naturalWidth) pictos.set(k, im); res(); };
    im.src = basePictos + fichierPicto(cle, v);
  })));
}

/**
 * Les mesures dont le moteur a besoin : nombre d'images et boîte du dessin.
 * C'est elle qui tient lieu de `getBounds()` — les mini-jeux s'en servent pour
 * savoir où finit un dessin. Elle prend un manifeste en argument pour rester
 * vérifiable hors navigateur.
 */
function mesures(m) {
  const out = {};
  for (const [cle, s] of Object.entries(m || manifeste || {})) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // La boîte se lit sur la première image DESSINÉE — une pellicule peut
    // commencer ou finir sur une image-clé vide (le souffle de Gather).
    const e = s.etats.find((t) => t.pieces.length) || s.etats[0];
    for (const p of e.pieces) {
      const ox = p.o ? p.o[0] : -p.w / 2;
      const oy = p.o ? p.o[1] : -p.h / 2;
      for (const [cx, cy] of [[ox, oy], [ox + p.w, oy], [ox, oy + p.h], [ox + p.w, oy + p.h]]) {
        const X = p.m[0] * cx + p.m[2] * cy + p.m[4];
        const Y = p.m[1] * cx + p.m[3] * cy + p.m[5];
        x0 = Math.min(x0, X); x1 = Math.max(x1, X);
        y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
    }
    out[cle] = {
      // Le NUMÉRO de la dernière image, pas le compte d'états : une pellicule
      // clairsemée (images-clés tenues) va au-delà de ses états.
      nbImages: s.etats[s.etats.length - 1].frame,
      boite: isFinite(x0) ? { x0, y0, x1, y1 } : { x0: -10, y0: -10, x1: 10, y1: 10 },
    };
    // La chaîne de l'œil (sym673_pupille) : la partie linéaire du chemin des
    // placements jusqu'à l'œil, par image — le jeu s'en sert pour traduire le
    // décalage du regard en décalage écran.
    if (s.etats.some((e) => e.lin)) out[cle].lins = s.etats.map((e) => e.lin || null);
    if (s.contour) out[cle].contour = s.contour;   // la forme de collision (grotte)
  }
  return out;
}

/*
 * Les MASQUES — `skin.setMask(mc)` des sources.
 *
 * Un Mc qui porte `masque: 'sym202'` ne se dessine QUE dans la forme de ce
 * symbole (l'ingrédient de la marmite disparaît dans la soupe en passant la
 * courbe du bord). La forme vient du SVG extrait : ses chemins, posés dans les
 * coordonnées du symbole — ici celles de la scène, le masque s'accrochant en
 * (0,0) — deviennent un Path2D que la toile applique en découpe. Le fichier se
 * lit à la première demande ; d'ici là, le Mc se dessine entier, comme un clip
 * Flash avant son setMask.
 *
 * Un masque qui BOUGE s'écrit `masque: { cle, x, y, sx, sy }` — la forme du
 * symbole, posée là : le carré du trampoline suit la ligne du mur, la fenêtre
 * capsule de Tubulo se pose sur chaque case.
 *
 * Un masque qui GRANDIT porte des `enfants: [{ cle, x, y, sx, sy, rot }]` —
 * les clips que le jeu accroche DANS le masque, aux coordonnées locales du
 * masque (Std.attachMC(mask, …) d'époque) : chaque morsure de la pomme est
 * une forme de plus dans la découpe, et le tout suit la position et la
 * rotation du masque.
 */
const masques = new Map();         // clé de symbole → Path2D (null : en cours)

function cheminMasque(cle) {
  if (masques.has(cle)) return masques.get(cle);
  masques.set(cle, null);
  const s = manifeste && manifeste[cle];
  if (!s) return null;
  Promise.all(s.etats[0].pieces.map((p) => fetch(baseDessins + p.fichier, { cache: 'force-cache' })
    .then((r) => r.text()).then((t) => ({ p, t }))))
    .then((morceaux) => {
      const chemin = new Path2D();
      for (const { p, t } of morceaux) {
        const M = new DOMMatrix(p.m);
        for (const m of t.matchAll(/\bd="([^"]+)"/g)) chemin.addPath(new Path2D(m[1]), M);
      }
      masques.set(cle, chemin);
    })
    .catch(() => { masques.delete(cle); });
  return null;
}

/**
 * Pose un dessin (une image d'un symbole) sur la toile.
 *
 * L'image demandée se résout comme dans le lecteur : la dernière IMAGE-CLÉ
 * atteinte tient jusqu'à la suivante. Une image-clé vide ne dessine rien —
 * c'est ainsi que la bouffée du souffle s'éteint au milieu de sa pellicule.
 */
/*
 * LA TEINTE D'UN CLIP FEVER (Col.setColor, Col.setPercentColor…) : une
 * transformation de couleur [rm, gm, bm, ro, go, bo] — sortie = entrée × m +
 * o, par composante. La toile ne sait pas la poser ; on réécrit donc les
 * couleurs du SVG de la pièce (remplissages, traits, dégradés), une fois par
 * teinte, et l'on garde l'image teintée. Le temps qu'elle se charge, la pièce
 * se pose sans teinte.
 */
/*
 * LA PLUIE DE FRUITS de fin d'épreuve gagnée (majFruits) : DÉSACTIVÉE pour
 * tester si elle cause des ralentissements. Remettre `true` pour la
 * retrouver ; rien d'autre ne change (effet de rendu seul, hors rejeu).
 */
const FRUITS_TRANSITION = false;

const teintes = new Map();          // fichier|teinte → Image (null : en cours)
const textesSvg = new Map();        // fichier → Promise<texte>
function imageTeinte(fichier, cx) {
  const cle = fichier + '|' + cx.join(',');
  if (teintes.has(cle)) return teintes.get(cle);
  teintes.set(cle, null);
  if (typeof fetch === 'undefined' || typeof Blob === 'undefined') return null;
  if (!textesSvg.has(fichier)) textesSvg.set(fichier, fetch(baseDessins + fichier, { cache: 'force-cache' }).then((r) => r.text()));
  textesSvg.get(fichier).then((t) => {
    const c = (v, i) => Math.max(0, Math.min(255, Math.round(v * cx[i] + cx[i + 3])));
    const svg = t.replace(/#([0-9a-f]{6})\b/gi, (m0, h) => {
      const n = parseInt(h, 16);
      return '#' + [c(n >> 16, 0), c((n >> 8) & 255, 1), c(n & 255, 2)].map((v) => v.toString(16).padStart(2, '0')).join('');
    });
    const im = new Image();
    im.onload = () => teintes.set(cle, im);
    im.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  }).catch(() => {});
  return null;
}

/*
 * LES DESSINS DES JEUX FEVER, EN IMAGES TOUTES FAITES. Leurs SVG sont lourds
 * (dégradés, images de fond embarquées, centaines de tracés) : les poser
 * tels quels obligeait le navigateur à les redessiner à CHAQUE image, d'où
 * les ralentissements. Chaque pièce est donc rendue une fois dans une toile,
 * à la taille où elle s'affiche (arrondie à la puissance de deux au-dessus,
 * 1024 px de côté au plus), puis reposée comme une simple image.
 *
 * LE PRÉCHARGEMENT : dès que la console présente un jeu Fever (ou qu'on le
 * choisit à l'entraînement), ses pièces sont préparées par petits lots, entre
 * deux images — elles sont prêtes quand l'épreuve commence. Pendant la partie,
 * une pièce affichée plus grand ou plus petit qu'au préchargement reprend
 * l'image la plus proche et la bonne taille se prépare en tâche de fond :
 * jamais d'arrêt sur image. Les images des jeux qui ne sont ni en cours ni
 * annoncés sont libérées (la mémoire reste celle d'un ou deux jeux).
 */
const bitmaps = new Map();          // fichier|teinte → Map(palier → toile)
const aPreparer = [];               // [fichier, image, palier, w, h, teinte]
let preparation = null;
function palierFever(e, p) {
  let palier = Math.pow(2, Math.ceil(Math.log2(Math.max(0.25, e))));
  const cote = Math.max(p.w, p.h);
  if (cote * palier > 1024) palier = 1024 / cote;
  return palier;
}
function rendreBitmap(fichier, im, palier, w, h, cx) {
  const cle = fichier + '|' + (cx ? cx.join(',') : '');
  let m = bitmaps.get(cle);
  if (!m) { m = new Map(); bitmaps.set(cle, m); }
  if (m.has(palier)) return m.get(palier);
  const b = document.createElement('canvas');
  b.width = Math.max(1, Math.ceil(w * palier));
  b.height = Math.max(1, Math.ceil(h * palier));
  b.getContext('2d').drawImage(im, 0, 0, b.width, b.height);
  m.set(palier, b);
  return b;
}
function lancerPreparation() {
  if (preparation || !aPreparer.length || typeof document === 'undefined') return;
  preparation = setTimeout(function lot() {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    while (aPreparer.length && (typeof performance !== 'undefined' ? performance : Date).now() - t0 < 6) {
      const [f, im, pal, w, h, cx] = aPreparer.shift();
      rendreBitmap(f, im, pal, w, h, cx);
    }
    preparation = aPreparer.length ? setTimeout(lot, 0) : null;
  }, 0);
}
function bitmapFever(ctx, p, im, cx) {
  const t = ctx.getTransform ? ctx.getTransform() : null;
  const e = t ? Math.sqrt(Math.abs(t.a * t.d - t.b * t.c)) : 2;
  const palier = palierFever(e, p);
  const m = bitmaps.get(p.fichier + '|' + (cx ? cx.join(',') : ''));
  if (m && m.size) {
    if (m.has(palier)) return m.get(palier);
    // l'image la plus proche, et la bonne taille en tâche de fond
    let mieux = null, dMieux = Infinity;
    for (const [k, b] of m) { const d = Math.abs(Math.log2(k / palier)); if (d < dMieux) { dMieux = d; mieux = b; } }
    if (!aPreparer.some((x) => x[0] === p.fichier && x[2] === palier && x[5] === cx)) {
      aPreparer.push([p.fichier, im, palier, p.w, p.h, cx]);
      lancerPreparation();
    }
    return mieux;
  }
  if (typeof document === 'undefined') return im;
  return rendreBitmap(p.fichier, im, palier, p.w, p.h, cx);
}
/*
 * SUR ORDINATEUR (souris : pointeur fin, pas d'écran tactile), la mémoire ne
 * compte pas : TOUS les jeux Fever se préparent dès le lancement, en tâche de
 * fond, et rien n'est libéré. Sur mobile, seuls l'annoncé et l'en-cours.
 */
const TOUT_PRECHARGER = typeof window !== 'undefined' && !!window.matchMedia
  && window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(any-pointer: coarse)').matches;

/** Préparer les pièces d'un ou deux jeux Fever (l'annoncé, l'en-cours) ; libérer les autres. */
function prechaufferFever(jeux, pixels, liberer = true) {
  const garder = new Set();
  for (const jeu of jeux) {
    if (!jeu || !jeu.dessins || !manifeste) continue;
    const z = (jeu.zoom || 1) * pixels;
    for (const cle of jeu.dessins) {
      const s = manifeste[cle];
      if (!s) continue;
      for (const e of s.etats) for (const p of e.pieces) {
        garder.add(p.fichier);
        const im = images.get(p.fichier);
        if (!im) continue;
        const pal = palierFever(z * Math.sqrt(Math.abs(p.m[0] * p.m[3] - p.m[1] * p.m[2])), p);
        const m = bitmaps.get(p.fichier + '|');
        if (m && m.has(pal)) continue;
        if (aPreparer.some((x) => x[0] === p.fichier && x[2] === pal && !x[5])) continue;
        aPreparer.push([p.fichier, im, pal, p.w, p.h, null]);
      }
    }
  }
  if (liberer) for (const k of [...bitmaps.keys()]) if (!garder.has(k.slice(0, k.indexOf('|')))) bitmaps.delete(k);
  lancerPreparation();
}

function poser(ctx, cle, image, x, y, sx, sy, rot, alpha, mat, cx) {
  const s = manifeste && manifeste[cle];
  if (!s) return;
  let etat = null;
  for (const e of s.etats) {
    if (e.frame > image) break;
    etat = e;
  }
  etat = etat || s.etats[0];
  if (!etat.pieces.length) return;
  ctx.save();
  // `mat` : la matrice entière d'un clip Fever (rotation, échelles ET biais
  // des placements AS3, que x/y/échelle/rotation ne savent pas dire).
  if (mat) ctx.transform(mat[0], mat[1], mat[2], mat[3], x, y);
  else {
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  }
  if (alpha !== undefined && alpha !== 1) ctx.globalAlpha *= alpha;
  for (const p of etat.pieces) {
    const imT = cx && imageTeinte(p.fichier, cx);
    let im = imT || images.get(p.fichier);
    if (!im) continue;
    ctx.save();
    ctx.transform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4], p.m[5]);
    if (p.fichier.startsWith('fever/') || p.fichier.startsWith('gfx/')) im = bitmapFever(ctx, p, im, imT ? cx : null);
    ctx.drawImage(im, p.o ? p.o[0] : -p.w / 2, p.o ? p.o[1] : -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  ctx.restore();
}

class Client {
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.socle = null;
    this.raf = null;
    this.dernier = 0;
    this.attente = 0;              // le temps accumulé vers la prochaine image Flash
    this.derniereImage = 0;
    this.tmod = 1;                 // Timer.tmod, initialisé à 1 comme dans le SWF
    this.echelle = 1;
    this.surEvenement = o.surEvenement || null;
    this.enPause = false;          // la partie figée, fenêtre plus devant (cf. pauser)
    this.redimensionner();
    window.addEventListener('resize', () => this.redimensionner());
    // Le cadre bouge aussi SANS que la fenêtre bouge : le bandeau se
    // remplit après le premier tour (« chargement… » puis trois lignes), le
    // panneau du light s'ouvre, le téléphone pivote. On observe donc la
    // boîte elle-même — sans quoi la scène, mesurée trop tôt, déborde.
    if (typeof ResizeObserver === 'function' && this.canvas.parentElement) {
      this.observateur = new ResizeObserver(() => this.redimensionner());
      this.observateur.observe(this.canvas.parentElement);
    }
    this.brancher();
  }

  /*
   * La scène est carrée (240 × 240, Cs.mcw × Cs.mch) et elle prend TOUT le
   * cadre : sur un téléphone de 390 px, elle fait 390 de large.
   *
   * Minipixiz, lui, s'agrandit d'un facteur ENTIER tant qu'il peut — ses
   * dessins font seize pixels, une fraction les rendrait flous. Mini-Fever
   * n'a pas ce souci : son art est VECTORIEL (des chemins SVG), il s'affine
   * en grandissant au lieu de pixelliser. On prend donc le facteur juste,
   * fraction comprise, et la toile reçoit autant de pixels que l'écran en a
   * vraiment (le facteur × la densité, plafonnée à trois) ; tout le tracé se
   * fait ensuite en coordonnées de SCÈNE grâce à `pixels`, la transformation
   * posée en tête de chaque image.
   */
  redimensionner() {
    const parent = this.canvas.parentElement || document.body;
    const k = Math.min((parent.clientWidth || LARGEUR) / LARGEUR,
      (parent.clientHeight || HAUTEUR) / HAUTEUR);
    this.echelle = k;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.pixels = k * this.dpr;
    this.canvas.width = Math.max(1, Math.round(LARGEUR * this.pixels));
    this.canvas.height = Math.max(1, Math.round(HAUTEUR * this.pixels));
    this.canvas.style.width = (LARGEUR * k) + 'px';
    this.canvas.style.height = (HAUTEUR * k) + 'px';
  }

  /** La position d'un événement, ramenée au repère de la scène (240 × 240). */
  versScene(ev) {
    const r = this.canvas.getBoundingClientRect();
    const cx = (ev.clientX !== undefined) ? ev.clientX : (ev.touches && ev.touches[0] ? ev.touches[0].clientX : 0);
    const cy = (ev.clientY !== undefined) ? ev.clientY : (ev.touches && ev.touches[0] ? ev.touches[0].clientY : 0);
    return { x: (cx - r.left) / (r.width || 1) * LARGEUR, y: (cy - r.top) / (r.height || 1) * HAUTEUR };
  }

  brancher() {
    // Au doigt comme à la souris, la POSITION compte autant que l'appui : la
    // moitié des mini-jeux vise avec `_xmouse`. Un appui pose donc aussi le
    // pointeur, sans quoi le premier tour de boucle jouerait à côté.
    const deplacer = (ev) => {
      if (!this.socle) return;
      const p = this.versScene(ev);
      this.socle.bouger(p.x, p.y);
    };
    // Un pointeur fabriqué par un script ne vise pas et n'appuie pas. (Le
    // relâchement, lui, n'est pas gardé : le light nous envoie un `blur` de
    // sa main quand l'onglet change, et lâcher n'a jamais fait gagner.)
    const bouger = (ev) => { if (Garde.vraie(ev)) deplacer(ev); };
    const bas = (ev) => {
      if (!Garde.vraie(ev)) return;
      if (ev.cancelable) ev.preventDefault();
      // Figée, la partie ne prend pas cet appui pour un coup : il la RELANCE,
      // et c'est tout — sinon le panier tirerait, la grenouille sauterait.
      if (this.enPause) { deplacer(ev); this.choixPause(this.versScene(ev)); return; }
      deplacer(ev);
      if (this.finArcade(this.socle)) { this.choixFinArcade(this.versScene(ev)); return; }
      if (this.socle) {
        // Doigt ou souris ? Certains jeux en tiennent compte : Tubulo vise la
        // case VISIBLE au doigt (pas de survol pour guider la main), le
        // maillet la tête la plus proche, le point à point élargit son
        // couloir. pointerType peut être VIDE (la spécification l'autorise
        // quand le navigateur ne sait pas) : dans le doute, un écran qui n'a
        // qu'un pointeur grossier est un écran tactile.
        this.socle.flTactile = ev.pointerType
          ? ev.pointerType !== 'mouse'
          : (String(ev.type).startsWith('touch')
            || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
        this.socle.click();
      }
    };
    const haut = (ev) => {
      if (ev && ev.cancelable) ev.preventDefault();
      if (this.socle) this.socle.relache();
    };
    if (window.PointerEvent) {
      this.canvas.addEventListener('pointerdown', bas);
      window.addEventListener('pointermove', bouger);
      window.addEventListener('pointerup', haut);
      window.addEventListener('pointercancel', haut);
    } else {
      this.canvas.addEventListener('touchstart', bas, { passive: false });
      this.canvas.addEventListener('touchmove', bouger, { passive: false });
      window.addEventListener('touchend', haut);
      this.canvas.addEventListener('mousedown', bas);
      window.addEventListener('mousemove', bouger);
      window.addEventListener('mouseup', haut);
    }
    // Une fenêtre qui part ne rend jamais le doigt levé.
    window.addEventListener('blur', haut);
    /*
     * …ET LA PARTIE SE FIGE. Le jeu d'origine n'a PAS de pause (aucune touche,
     * aucun bouton : tout se joue à la souris, sous une barre de temps).
     * Quand la fenêtre n'est plus devant — le chat d'à côté, une autre
     * fenêtre du bureau, l'onglet quitté au light (qui nous envoie alors un
     * `blur`), une autre application — l'épreuve continuait de filer sans
     * personne, et la vie partait. On pose donc la pause la plus petite qui
     * soit : plus aucune image de jeu, un voile, et un appui sur la scène
     * pour reprendre. Rien ne repart tout seul au retour.
     */
    window.addEventListener('blur', () => this.pauser());
    // Échap : la pause à la demande (et Échap encore pour reprendre).
    window.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
      if (this.enPause) this.reprendre(); else if (!this.pauser()) return;
      ev.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { haut(); this.pauser(); }
    });
    // Le FOCUS, que l'appui ne donne plus : `preventDefault` sur pointerdown
    // annule aussi le transfert de focus vers le cadre du light (comme dans
    // Mini-Wave). Sans focus, pas de `blur` à recevoir quand le joueur clique
    // ailleurs — la pause ne viendrait jamais. On le réclame donc à l'appui.
    const reprendreFocus = () => { try { window.focus(); } catch (e) { /* refusé */ } };
    for (const ev of ['pointerdown', 'touchstart', 'mousedown']) {
      window.addEventListener(ev, reprendreFocus, { capture: true, passive: true });
    }
    // L'appui long d'Android ouvre un menu contextuel ET coupe le flux de
    // pointeurs (pointercancel) : viser en restant appuyé — panier, fusée,
    // arrosage — devenait une loterie au doigt.
    this.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    // La molette fait défiler la grille de l'entraînement (engine.Menu.molette).
    this.canvas.addEventListener('wheel', (ev) => {
      if (!this.socle || typeof this.socle.molette !== 'function') return;
      ev.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      this.socle.molette(ev.deltaY * HAUTEUR / (r.height || HAUTEUR) * (ev.deltaMode === 1 ? 16 : 1));
    }, { passive: false });
  }

  nouvellePartie(Mode, catalogue, opt) {
    // L'écran de fin du Challenge : ce que la page apprend du serveur.
    this.messageFin = '';          // le sort du score (enregistré, au classement…)
    this.pointsFin = null;         // les points comptés par le serveur
    this.socle = new Mode(Object.assign({
      mesures: mesures(),
      catalogue,
      surEvenement: (n, d) => { if (this.surEvenement) this.surEvenement(n, d); },
    }, opt || {}));
    this.socle.demarrer();
    this.enPause = false;
    this.dernier = 0;
    this.attente = 0;
    this.derniereImage = 0;
    this.etoiles = 0;
    this.fruits = [];
    return this.socle;
  }

  demarrer() {
    if (this.raf) return;
    const boucle = (t) => {
      this.raf = requestAnimationFrame(boucle);
      if (!this.dernier) { this.dernier = t; this.attente = 0; this.derniereImage = t; return; }
      this.attente += (t - this.dernier) / 1000;
      this.dernier = t;
      // La boucle du LECTEUR, comme Mini-Wave : la racine du SWF appelle son
      // update UNE fois par image Flash (la boucle gotoAndPlay des images 6-7),
      // à la cadence de l'en-tête — et Timer.update en tire un tmod
      // FRACTIONNAIRE (≈ 32/40 = 0,8 sur une machine à l'aise), la moyenne
      // glissante du temps réel entre images exécutées. En retard, Flash saute
      // des images, il ne les rattrape pas : l'excédent est perdu.
      if (this.attente >= IMAGE_FLASH) {
        this.attente = Math.min(this.attente - IMAGE_FLASH, IMAGE_FLASH);
        const ecart = (t - this.derniereImage) / 1000;
        this.derniereImage = t;
        if (ecart > 0 && ecart < TMOD_SAUT) {
          this.tmod = this.tmod * TMOD_LISSAGE + (1 - TMOD_LISSAGE) * ecart * IPS;
        }
        // En pause, l'horloge suit (tmod reste juste) mais le jeu ne bouge pas.
        if (this.socle && !this.socle.termine && !this.enPause) this.socle.update(this.tmod);
        if (this.socle && !this.enPause) this.majFruits(this.tmod);
        // les jeux Fever annoncé et en cours : leurs dessins se préparent d'avance
        if (this.socle) {
          const s = this.socle;
          const enCours = s.jeu && (s.catalogue || []).find((j) => s.jeu instanceof j.Classe);
          if (TOUT_PRECHARGER) {
            // ordinateur : tout le catalogue, une fois (et à chaque changement de taille)
            if (!this.feverToutPret || this.feverToutPret !== this.pixels) {
              this.feverToutPret = this.pixels;
              prechaufferFever((s.catalogue || []).filter((j) => j.dessins), this.pixels, false);
            }
          } else if (s.suivant !== this.feverAnnonce || enCours !== this.feverEnCours) {
            this.feverAnnonce = s.suivant;
            this.feverEnCours = enCours;
            prechaufferFever([s.suivant, enCours], this.pixels);
          }
        }
      }
      this.dessiner();
    };
    this.raf = requestAnimationFrame(boucle);
  }
  arreter() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; }

  /*
   * La pause — seulement une partie qui SE JOUE : une épreuve, ou la console
   * de l'arcade entre deux (elle enchaîne seule vers l'épreuve suivante).
   * Pas l'écran d'accueil, pas l'écran de fin du fever, pas une partie close.
   */
  pauser() {
    const s = this.socle;
    if (this.enPause || !s || s.estMenu || s.ecranFin || s.termine) return false;
    this.enPause = true;
    return true;
  }
  reprendre() { this.enPause = false; }
  /** Les deux boutons de la pause (même géométrie que dessinerPause). */
  choixPause(p) {
    const dedans = (y) => Math.abs(p.x - LARGEUR / 2) <= BOUTONS_PAUSE.L / 2 && Math.abs(p.y - y) <= BOUTONS_PAUSE.H / 2;
    if (dedans(BOUTONS_PAUSE.menu)) {
      this.enPause = false;
      if (this.surEvenement) this.surEvenement('menu', {});
      return;
    }
    // « Reprendre », ou un appui ailleurs : on repart (comme avant).
    this.reprendre();
  }

  dessiner() {
    const ctx = this.ctx;
    // La toile porte les pixels de l'écran ; tout le tracé, lui, se fait en
    // coordonnées de SCÈNE (240 × 240) — cf. redimensionner.
    ctx.setTransform(this.pixels, 0, 0, this.pixels, 0, 0);
    ctx.clearRect(0, 0, LARGEUR, HAUTEUR);
    const s = this.socle;
    if (!s) return;

    // L'écran d'accueil (Menu.mt reconstruit) : le mouvement vient du moteur,
    // le dessin est d'ici — cf. dessinerMenu.
    if (s.estMenu) { this.dessinerMenu(ctx, s); return; }

    // GameOver.mt : l'écran de fin — le clip `gameOver` du SWF plein cadre, et
    // la pomme (sym544, quinze images) qui joue sa grimace une fois.
    if (s.ecranFin) {
      poser(ctx, 'gameOver', 1, 0, 0, 1, 1, 0, 1);
      // Les cerises, posées pour que leur CENTRE VISUEL tombe au milieu : leur
      // origine est décalée dans le dessin (boîte -34,7..48,7 × -45,7..31,3).
      poser(ctx, 'sym544', Math.floor(s.pomme), 113, 127, 1, 1, 0, 1);
      this.dessinerFondu(ctx, s);
      return;
    }

    if (s.jeu) {
      const jeu = s.jeu;
      ctx.save();
      ctx.translate(jeu.decalX || 0, jeu.decalY || 0);
      // Le décor : le clip du mini-jeu, posé au fond. Flash l'accrochait en
      // (0,0) — ses dessins couvrent la scène depuis le coin, pas depuis le
      // centre, et certains débordent (le terrain de basket monte à -391, le
      // niveau de la grenouille file à 1524 sur la droite).
      if (s.suivant) poser(ctx, s.suivant.cle, 1, 0, 0, 1, 1, 0, 1);
      for (const mc of jeu.scene.ordre()) {
        // Un Mc peut porter un DESSIN à main levée au lieu d'une pellicule —
        // le clip vide où Trampoline trace son filet (dm.empty + lineTo).
        if (mc.dessin) { if (mc.dessin.length) this.dessinerTraits(ctx, mc.dessin); continue; }
        let decoupe = mc.masque ? cheminMasque(typeof mc.masque === 'string' ? mc.masque : mc.masque.cle) : null;
        if (decoupe && typeof mc.masque === 'object') {
          const m = mc.masque;
          let M = new DOMMatrix().translate(m.x || 0, m.y || 0);
          if (m.rot) M = M.rotate(m.rot);
          M = M.scale(m.sx === undefined ? 1 : m.sx, m.sy === undefined ? 1 : m.sy);
          const place = new Path2D();
          place.addPath(decoupe, M);
          // Les enfants du masque : leurs formes s'ajoutent à la découpe,
          // posées dans le repère du masque (position, rotation et échelle
          // du parent comprises).
          for (const en of (m.enfants || [])) {
            const forme = cheminMasque(en.cle);
            if (!forme) continue;
            let M2 = M.translate(en.x || 0, en.y || 0);
            if (en.rot) M2 = M2.rotate(en.rot);
            M2 = M2.scale(en.sx === undefined ? 1 : en.sx, en.sy === undefined ? 1 : en.sy);
            place.addPath(forme, M2);
          }
          decoupe = place;
        }
        if (decoupe) {
          ctx.save();
          ctx.clip(decoupe);
          this.poserMc(ctx, mc);
          ctx.restore();
        } else {
          this.poserMc(ctx, mc);
        }
      }
      // Le VOILE BLANC d'un jeu (Mc.setPColor(this, 0xFFFFFF, p) — le flash de
      // l'appareil photo) : chaque pixel = dessin×p + blanc×(1-p). Il couvre
      // la scène du jeu, pas la barre de temps, accrochée au-dessus.
      if (jeu.blancEcran > 0) {
        ctx.globalAlpha = Math.min(1, jeu.blancEcran);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // La barre de temps — mcTimerBar (sym547) tel que Base.initGameTimer la
      // pose : à gauche, à 50 % d'alpha, au-dessus de la scène (profondeur 12).
      // Sa PREMIÈRE pièce est le cadre ; la SECONDE est le remplissage, dont
      // updateGameTimer réduit `_yscale` — accroché en haut, il se vide donc
      // par le bas.
      if (s.flTimer) this.dessinerBarre(ctx, Math.max(0, Math.min(1, s.timer / s.timerMax)));
      // (plus de croix de sortie : elle gênait certains jeux — Échap ouvre la pause)
      if (s.estDefi) this.dessinerSerie(ctx, s);
    } else {
      this.dessinerConsole(ctx, s);
    }

    this.dessinerFondu(ctx, s);
    this.dessinerFruits(ctx);
    if (this.finArcade(s)) this.dessinerFinArcade(ctx, s);
    if (this.enPause) this.dessinerPause(ctx);
  }

  /** Une partie de Challenge (arcade) close : l'écran de fin et ses deux boutons. */
  finArcade(s) { return !!(s && s.termine && !s.estMenu && !s.estEntrainement && s.palier !== undefined); }

  /*
   * LA FIN D'UNE PARTIE DE CHALLENGE : un voile sur la dernière console, le
   * bilan (épreuves remportées, points au barème), et deux boutons —
   * « Recommencer » (le même palier) et « Menu principal ».
   */
  dessinerFinArcade(ctx, s) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    const n = s.niveau || 0;
    texteFever(ctx, s.gagnee && !s.sansPlafond ? tr('minifever.finTitreGagne', 'Mode terminé !') : tr('minifever.finTitre', 'Partie terminée'),
      LARGEUR / 2, 62, 20, 'center', { fond: s.gagnee ? '#3f9a2a' : '#d94f2b', epais: 5, maj: true });
    const mult = (multiplicateurs && Number(multiplicateurs[s.palier])) || (1 + s.palier);
    texteFever(ctx, tr(n > 1 ? 'minifever.finEpreuves' : 'minifever.finEpreuve', n > 1 ? '{n} épreuves remportées' : '{n} épreuve remportée', { n }),
      LARGEUR / 2, 90, 12, 'center');
    // Les points : ceux du serveur dès qu'il a répondu, sinon le compte du
    // barème (10 par épreuve remportée × le multiplicateur du palier).
    const pts = this.pointsFin != null ? this.pointsFin : n * 10 * mult;
    texteFever(ctx, tr('minifever.finPoints', '{p} pts', { p: pts }),
      LARGEUR / 2, 114, 20, 'center', { fond: '#d94f2b', epais: 4 });
    // Le sort du score, en petit, sur une ou deux lignes.
    if (this.messageFin) {
      ctx.save();
      ctx.font = '9px "Trebuchet MS", sans-serif';
      const lignes = [];
      let l = '';
      for (const m of String(this.messageFin).split(' ')) {
        const t = l ? l + ' ' + m : m;
        if (ctx.measureText(t).width > 220 && l) { lignes.push(l); l = m; } else l = t;
      }
      if (l) lignes.push(l);
      ctx.restore();
      lignes.slice(0, 3).forEach((t, i) => texteFever(ctx, t, LARGEUR / 2, 131 + i * 11, 9, 'center', { fond: '#7a6a50', maigre: true }));
    }
    const B = BOUTONS_FIN;
    for (const [y, nom] of [[B.rejouer, tr('minifever.finRejouer', 'Recommencer')], [B.menu, tr('minifever.pauseMenu', 'Menu principal')]]) {
      ctx.fillStyle = 'rgba(255,248,228,0.95)';
      ctx.strokeStyle = '#b48a4a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(LARGEUR / 2 - B.L / 2, y - B.H / 2, B.L, B.H, 9); else ctx.rect(LARGEUR / 2 - B.L / 2, y - B.H / 2, B.L, B.H);
      ctx.fill();
      ctx.stroke();
      texteFever(ctx, nom, LARGEUR / 2, y + 5, 15, 'center', { maj: true });
    }
  }

  /** Un appui sur l'écran de fin du Challenge. */
  choixFinArcade(p) {
    const B = BOUTONS_FIN, s = this.socle;
    const dedans = (y) => Math.abs(p.x - LARGEUR / 2) <= B.L / 2 && Math.abs(p.y - y) <= B.H / 2;
    if (!this.surEvenement) return;
    if (dedans(B.rejouer)) this.surEvenement('mode', { mode: 'arcade', palier: s.palier });
    else if (dedans(B.menu)) this.surEvenement('menu', {});
  }

  /*
   * LES FRUITS — la transition d'une épreuve GAGNÉE (Manager.genFruit et
   * Manager.moveFruit des sources).
   *
   * Pendant les seize images qui suivent un setWin(true), Game.update lance
   * un fruit une fois sur deux (dix au plus en l'air) : mcFruit (sym544,
   * quinze fruits, un par image — gotoAndStop au hasard), jailli du bas de la
   * scène vers sa moitié centrale, vitesse au dixième de la distance, en
   * toupie, retourné une fois sur deux. Ils retombent (gravité 0,5,
   * frottement 0,99), se repoussent deux à deux sous soixante pixels, et
   * disparaissent sous le bord. Manager les accrochait à la RACINE
   * (profondeur 12), au-dessus de l'épreuve : le fondu blanc ne les couvre
   * pas, et ils finissent leur vol par-dessus la console ou l'épreuve
   * suivante.
   *
   * C'est un effet de RENDU : il ne tire pas sur le hasard du socle (rng, la
   * graine que le serveur rejoue) mais sur Math.random, et le moteur n'en
   * sait rien — une épreuve rejouée reste la même.
   */
  majFruits(tmod) {
    if (!FRUITS_TRANSITION) return;
    const s = this.socle;
    if (!this.fruits) this.fruits = [];
    const f = this.fruits;
    const jeu = s && s.jeu;
    if (jeu && jeu.etapePrincipale === 2 && jeu.gagnant === true
      && Math.floor(Math.random() * 2) === 0 && f.length < 10) this.lancerFruit();
    if (!f.length) return;
    const frict = Math.pow(0.99, tmod);
    const grav = 0.5;
    for (let i = 0; i < f.length; i++) {
      const o = f[i];
      o.vity += grav;
      o.vitx *= frict;
      o.vity *= frict;
      o.vitr *= 0.95;
      o.x += o.vitx * tmod;
      o.y += o.vity * tmod;
      o.rot += o.vitr * tmod;
      if (o.vity > 0 && o.y - o.h > HAUTEUR) { f.splice(i--, 1); continue; }
      for (const o2 of f) {
        if (o2 === o) continue;
        const dx = o.x - o2.x, dy = o.y - o2.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const lim = 60;
        if (d < lim) {
          const a = Math.atan2(dy, dx);
          const c = (1 - d / lim) * 2;
          o.vitx += Math.cos(a) * c;
          o.vity += Math.sin(a) * c;
          o2.vitx -= Math.cos(a) * c;
          o2.vity -= Math.sin(a) * c;
        }
      }
    }
  }

  /** Manager.genFruit, ligne à ligne. */
  lancerFruit() {
    const m = manifeste && manifeste.sym544;
    if (!m) return;
    const hasard = (n) => Math.floor(Math.random() * n);
    const mes = mesures({ sym544: m }).sym544;
    const h = mes.boite.y1 - mes.boite.y0;
    const o = { x: hasard(LARGEUR), y: HAUTEUR + h * 0.5 + 10, h };
    const tx = LARGEUR * 0.25 + hasard(Math.round(LARGEUR * 0.5));
    const ty = HAUTEUR * 0.25 + hasard(Math.round(HAUTEUR * 0.5));
    const a = Math.atan2(ty - o.y, tx - o.x);
    const puissance = Math.sqrt((tx - o.x) * (tx - o.x) + (ty - o.y) * (ty - o.y)) * 0.1;
    o.vitx = Math.cos(a) * puissance;
    o.vity = Math.sin(a) * puissance;
    o.vitr = Math.random() * 32;
    o.rot = 0;
    o.sx = hasard(2) * 2 - 1;
    o.image = hasard(mes.nbImages) + 1;
    this.fruits.push(o);
  }

  dessinerFruits(ctx) {
    if (!this.fruits || !this.fruits.length) return;
    for (const o of this.fruits) poser(ctx, 'sym544', o.image, o.x, o.y, o.sx, 1, o.rot, 1);
  }

  /*
   * L'écran de pause : NOIR, le mot, et comment repartir. Un voile à 50 %
   * laissait voir l'épreuve figée — la pause devenait un temps de réflexion
   * illimité (les pistons, le memory, la marmite se résolvaient à l'arrêt).
   * Retour des joueurs (novembre 2026) : « un écran noir quand elle est
   * enclenchée ». La pause reste permise ; elle ne montre plus rien.
   */
  dessinerPause(ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    texteFever(ctx, tr('minifever.pause', 'Pause'), LARGEUR / 2, 88, 30, 'center', { fond: '#d94f2b', epais: 5, maj: true });
    const B = BOUTONS_PAUSE;
    for (const [y, nom] of [[B.reprendre, tr('minifever.pauseReprendre', 'Reprendre')], [B.menu, tr('minifever.pauseMenu', 'Menu principal')]]) {
      ctx.fillStyle = 'rgba(255,248,228,0.95)';
      ctx.strokeStyle = '#b48a4a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(LARGEUR / 2 - B.L / 2, y - B.H / 2, B.L, B.H, 9); else ctx.rect(LARGEUR / 2 - B.L / 2, y - B.H / 2, B.L, B.H);
      ctx.fill();
      ctx.stroke();
      texteFever(ctx, nom, LARGEUR / 2, y + 5, 15, 'center', { maj: true });
    }
    texteFever(ctx, tr('minifever.pauseEchap', 'Échap : reprendre'), LARGEUR / 2, 222, 10, 'center', { fond: '#9a9a9a', maigre: true });
  }

  /**
   * Un Mc, avec sa teinte éventuelle. `blanchi` (0..1) est le setPColor blanc
   * des sources : sortie = dessin × (1-b) + blanc × b. La toile ne sait pas
   * teinter en posant, alors le Mc passe par un tampon — dessiné seul, blanchi
   * sur place (source-atop), reporté.
   */
  poserMc(ctx, mc) {
    if (!mc.blanchi) {
      poser(ctx, mc.cle, mc.image, mc.x, mc.y, mc.sx, mc.sy, mc.rot, mc.alpha, mc.mat, mc.cx);
      return;
    }
    // Le tampon suit la densité de la toile, sinon la teinte reviendrait
    // floue sur un écran agrandi.
    if (!this.tampon) {
      this.tampon = document.createElement('canvas');
      this.tamponCtx = this.tampon.getContext('2d');
      this.tamponPixels = 0;
    }
    if (this.tamponPixels !== this.pixels) {
      this.tampon.width = Math.max(1, Math.round(LARGEUR * this.pixels));
      this.tampon.height = Math.max(1, Math.round(HAUTEUR * this.pixels));
      this.tamponPixels = this.pixels;
    }
    const t = this.tamponCtx;
    t.setTransform(this.pixels, 0, 0, this.pixels, 0, 0);
    t.clearRect(0, 0, LARGEUR, HAUTEUR);
    poser(t, mc.cle, mc.image, mc.x, mc.y, mc.sx, mc.sy, mc.rot, mc.alpha, mc.mat, mc.cx);
    t.save();
    t.globalCompositeOperation = 'source-atop';
    t.globalAlpha = Math.min(1, mc.blanchi);
    t.fillStyle = '#fff';
    t.fillRect(0, 0, LARGEUR, HAUTEUR);
    t.restore();
    ctx.drawImage(this.tampon, 0, 0, LARGEUR, HAUTEUR);
  }

  /**
   * L'API de dessin d'AS2, rejouée : une liste de commandes posée par le jeu
   * — ['style', épaisseur, couleur, alpha%], ['fond', couleur, alpha%],
   * ['aller', x, y], ['ligne', x, y], ['courbe', cx, cy, x, y], ['fin'].
   * Comme dans le lecteur, le fond se remplit et le trait se tire par-dessus.
   */
  dessinerTraits(ctx, commandes) {
    ctx.save();
    let chemin = null, trait = null, fond = null;
    const finir = () => {
      if (!chemin) return;
      if (fond) {
        ctx.globalAlpha = fond.alpha / 100;
        ctx.fillStyle = fond.couleur;
        ctx.fill(chemin);
      }
      if (trait) {
        ctx.globalAlpha = trait.alpha / 100;
        ctx.strokeStyle = trait.couleur;
        ctx.lineWidth = trait.epaisseur;
        ctx.stroke(chemin);
      }
      chemin = null;
    };
    const teinte = (c) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');
    for (const c of commandes) {
      switch (c[0]) {
        case 'style': trait = { epaisseur: c[1], couleur: teinte(c[2]), alpha: c[3] }; break;
        case 'fond': fond = { couleur: teinte(c[1]), alpha: c[2] }; break;
        case 'aller': if (!chemin) chemin = new Path2D(); chemin.moveTo(c[1], c[2]); break;
        case 'ligne': if (chemin) chemin.lineTo(c[1], c[2]); break;
        case 'courbe': if (chemin) chemin.quadraticCurveTo(c[1], c[2], c[3], c[4]); break;
        case 'fin': finir(); break;
        default: break;
      }
    }
    finir();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /*
   * L'ÉCRAN D'ACCUEIL (engine.Menu) — le mouvement vient du moteur, le
   * dessin est d'ici. Les personnages et les fruits sont ceux du jeu (mcFruit,
   * sym544) ; les vignettes de l'entraînement sont les pictos des épreuves ;
   * le reste (titre, cases crème, flèches) est le trait du portage.
   */
  dessinerMenu(ctx, s) {
    // Le fond : la scène blanche, qui verdit doucement vers le bas.
    const g = ctx.createLinearGradient(0, 0, 0, HAUTEUR);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#e4f4cf');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    // Les fruits qui sautent, derrière tout, couche par couche (du fond vers l'avant).
    for (const f of s.fruits) poser(ctx, 'sym544', f.image, f.x, f.y, f.sx * f.k, f.k, f.rot, f.alpha);

    if (s.ecran === 'accueil') this.menuAccueil(ctx, s);
    else if (s.ecran === 'challenge') {
      this.menuEntete(ctx, tr('minifever.menuChallenge', 'Challenge'), tr('minifever.menuChoixPalier', 'choisis ta difficulté'));
      // La règle des points, sous les paliers.
      texteFever(ctx, tr('minifever.menuRegle', 'épreuve remportée = 10 pts × le multiplicateur'), LARGEUR / 2, 210, 8.5, 'center', { maigre: true });
    }
    else if (s.ecran === 'entrainement' || s.ecran === 'defis') this.menuGrille(ctx, s);
    else if (s.ecran === 'reglage') this.menuReglage(ctx, s);
    else if (s.ecran === 'defi') this.menuDefi(ctx, s);

    for (const c of s.dList) this.menuCase(ctx, c, s);
    for (const c of s.mList) this.menuCase(ctx, c, s);
    if (s.ecran === 'accueil') this.menuPersos(ctx, s, true);
  }

  /**
   * L'accueil : le titre de gfx.fla (« Mini Fever », son trait graffiti) et
   * le trio derrière les cases — banane, pomme, banane en miroir — qui se
   * balancent, sautillent et changent de tête.
   */
  menuAccueil(ctx, s) {
    const k = Math.max(0, s.titre.sc) / 100;
    // Un halo blanc doux derrière le trio, pour le détacher du fond.
    const h = ctx.createRadialGradient(LARGEUR / 2, 120, 10, LARGEUR / 2, 120, 125);
    h.addColorStop(0, 'rgba(255,255,255,0.9)');
    h.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = h;
    ctx.fillRect(0, 30, LARGEUR, HAUTEUR - 30);
    this.menuPersos(ctx, s, false);
    if (k <= 0.01) return;
    ctx.save();
    ctx.translate(LARGEUR / 2, 33);
    ctx.scale(k, k);
    // Une ombre portée légère sous le titre.
    ctx.globalAlpha = 0.18;
    poser(ctx, 'gxTitre', 1, 2, 3, 0.8, 0.8, 0, 1);
    ctx.globalAlpha = 1;
    poser(ctx, 'gxTitre', 1, 0, 0, 0.8, 0.8, 0, 1);
    ctx.restore();
  }

  /** Les personnages de l'accueil : ceux du fond, ou ceux du premier plan (`devant`). */
  menuPersos(ctx, s, devant) {
    const k = Math.max(0, s.titre.sc) / 100;
    const ordre = s.persos.filter((p) => !!p.devant === devant).sort((a, b) => a.z - b.z);
    for (const p of ordre) {
      const e = 0.82 + 0.18 * k;
      const rot = p.r + Math.sin(s.t * 0.035 + p.ph) * 3;
      const y = p.y + p.saut * 2 + Math.sin(s.t * 0.05 + p.ph) * 1.5;
      poser(ctx, p.cle || 'sym544', p.image, p.x, y + (1 - k) * 60, p.s * e * (p.miroir ? -1 : 1), p.s * e, rot, Math.min(1, k * 1.5));
    }
  }

  menuEntete(ctx, titre, sous) {
    texteFever(ctx, titre, LARGEUR / 2, 30, 20, 'center', { fond: '#d94f2b', epais: 5, maj: true });
    if (sous) texteFever(ctx, sous, LARGEUR / 2, 45, 9, 'center', { maigre: true });
  }

  /** Une case crème — glissante, ou escamotée (échelle). */
  menuCase(ctx, c, s) {
    const k = c.echelle / 100;
    if (k <= 0.01) return;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(k, k);
    const L = c.L, H = c.H;
    if (c.petit) {
      // Le chevron est DESSINÉ, pas écrit : le « ‹ » de la police est si menu qu'on ne
      // voyait que le mot, décalé à droite. Chevron et mot sont centrés ENSEMBLE.
      const mot = String(tr('minifever.menuRetour', '‹ retour')).replace(/^[‹<\s]+/, '');
      ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
      const lm = ctx.measureText(mot).width, ch = 4, ecart = 4;
      const x0 = -(ch + ecart + lm) / 2;
      ctx.strokeStyle = '#8a6a35';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x0 + ch, -3.5); ctx.lineTo(x0, 0.5); ctx.lineTo(x0 + ch, 4.5);
      ctx.stroke();
      texteFever(ctx, mot, x0 + ch + ecart, 4, 11, 'left', { fond: '#8a6a35' });
      ctx.restore();
      ctx.textAlign = 'left';
      return;
    }
    ctx.fillStyle = c.id === 'go' ? 'rgba(255,236,170,0.95)' : 'rgba(255,248,228,0.93)';
    ctx.strokeStyle = '#b48a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-L / 2, -H / 2, L, H, 9); else ctx.rect(-L / 2, -H / 2, L, H);
    ctx.fill();
    ctx.stroke();
    let nom;
    if (c.id === 'palier') nom = tr('minifever.palier' + c.palier, c.nom);
    else if (c.id === 'challenge') nom = tr('minifever.menuChallenge', 'Challenge');
    else if (c.id === 'entrainement') nom = tr('minifever.menuEntrainement', 'Entraînement');
    else if (c.id === 'defis') nom = tr('minifever.menuDefis', 'Défis');
    else if (c.id === 'go') nom = tr('minifever.menuGo', 'C\'est parti !');
    else nom = c.nom;
    if (c.id === 'defiNiveau') {
      // Un fruit à gagner : le fruit, son nom et le palier, la difficulté, et
      // la coche s'il est déjà gagné.
      const d = E.DEFIS[c.niveau - 1];
      const fait = s.choix && aEtoile(s.choix.cle, c.niveau);
      poserFruit(ctx, c.niveau, -L / 2 + 14, 0, 15);
      texteFever(ctx, tr('minifever.palier' + c.niveau, d.palier), 0, 4.5, 13, 'center', { maj: true });
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = fait ? '#3f9a2a' : '#c8b88a';
      ctx.fillStyle = fait ? '#e2f5d4' : 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(L / 2 - 13, 0, 7, 0, 6.2832); ctx.fill(); ctx.stroke();
      if (fait) {
        ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(L / 2 - 16.5, 0.2); ctx.lineTo(L / 2 - 14, 2.8); ctx.lineTo(L / 2 - 9.5, -2.8); ctx.stroke();
      }
    } else if (c.sous !== undefined) {
      texteFever(ctx, nom, -30, 5, 14, 'center', { maj: true });
      // À droite : le multiplicateur de points (rouge), puis les vies — le
      // nombre et la pomme qui fait un clin d'œil (mcFruit, image 3).
      const mult = (multiplicateurs && Number(multiplicateurs[c.palier])) || (1 + c.palier);
      texteFever(ctx, '×' + mult, L / 2 - 50, 5, 13, 'center', { fond: '#d94f2b' });
      texteFever(ctx, c.sous, L / 2 - 20, 5, 13, 'right');
      poserFruit(ctx, fruitPalier(c.palier), L / 2 - 11, 0, 13);
    } else {
      texteFever(ctx, nom, 0, 5, 14, 'center', { maj: true });
    }
    ctx.restore();
    ctx.textAlign = 'left';
  }

  /** L'entraînement : les épreuves en grille de quatre, qui défile. */
  menuGrille(ctx, s) {
    const haut = s.hautGrille();
    const onglet = s.ecran === 'defis' ? (s.onglet || 0) : -1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, haut - 4, LARGEUR, HAUTEUR - haut + 4);
    ctx.clip();
    s.catalogue.forEach((jeu, i) => {
      const c = s.cellule(i);
      if (c.y > HAUTEUR || c.y + c.h < haut - 4) return;
      // Aux défis, un onglet de fruit montre ce fruit seul : vert s'il est
      // validé, gris sinon.
      // L'onglet Tous : le métal du meilleur fruit, gris si rien n'est gagné.
      const niv = onglet > 0 ? (aEtoile(jeu.cle, onglet) ? CADRE_VALIDE : CADRE_A_FAIRE)
        : (onglet === 0 ? (meilleurFruit(jeu.cle) || CADRE_A_FAIRE) : undefined);
      cadrePicto(ctx, jeu, c.x, c.y, c.l, niv);
    });
    ctx.restore();
    // L'ascenseur, à droite, quand la grille dépasse.
    const max = s.defilMax();
    if (max > 0) {
      const hVue = HAUTEUR - haut, hTot = hVue + max;
      const hB = Math.max(16, hVue * hVue / hTot);
      const yB = haut + (hVue - hB) * (s.defil / max);
      ctx.fillStyle = 'rgba(107,74,31,0.35)';
      ctx.fillRect(LARGEUR - 4, yB, 3, hB);
    }
    // L'en-tête par-dessus : le titre et le retour.
    const g = ctx.createLinearGradient(0, 0, 0, haut);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, 'rgba(255,255,255,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LARGEUR, haut - 4);
    if (s.ecran === 'defis') {
      this.menuEntete(ctx, tr('minifever.menuDefis', 'Défis'), null);
      // le compte : tous les fruits, ou ceux de l'onglet
      let n = 0;
      for (const j of s.catalogue) for (let i = 1; i <= 3; i++) if ((onglet === 0 || onglet === i) && aEtoile(j.cle, i)) n++;
      const tot = s.catalogue.length * (onglet === 0 ? 3 : 1);
      texteFever(ctx, n + '/' + tot, LARGEUR - 8, 27, 9, 'right', { fond: '#8a6a35' });
      // les onglets
      const O = E.ONGLETS;
      const noms = [tr('minifever.ongletTous', 'Tous')].concat(E.DEFIS.map((d) => tr('minifever.fruit.' + d.nom, d.nom)));
      noms.forEach((nom, i) => {
        const x = O.x0 + i * O.l, actif = i === onglet;
        ctx.fillStyle = actif ? '#f0e0a0' : 'rgba(240,224,160,0.45)';
        if (i === 0) ctx.strokeStyle = '#b48a4a';
        else {
          // le cadre de l'onglet d'un fruit : son métal (bronze, argent, or)
          const gm = ctx.createLinearGradient(x, O.y, x + O.l, O.y + O.h);
          METAUX[i].reflets.forEach((c, j, a) => gm.addColorStop(j / (a.length - 1), c));
          ctx.strokeStyle = gm;
        }
        ctx.lineWidth = i === 0 ? (actif ? 1.5 : 1) : (actif ? 2.2 : 1.6);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x + 1, O.y, O.l - 2, O.h, [5, 5, 0, 0]); else ctx.rect(x + 1, O.y, O.l - 2, O.h);
        ctx.fill(); ctx.stroke();
        if (i === 0) texteFever(ctx, nom, x + O.l / 2, O.y + O.h / 2 + 3, 8.5, 'center', { maj: true, fond: actif ? '#6b4a1f' : '#9c8457' });
        else {
          // les onglets des fruits : le fruit lui-même (pâli s'il n'est pas choisi)
          ctx.save();
          ctx.globalAlpha = actif ? 1 : 0.55;
          poserFruitBoite(ctx, i, x + O.l / 2, O.y + O.h / 2 + 0.6, 14, 10.5);
          ctx.restore();
        }
      });
      ctx.fillStyle = '#b48a4a';
      ctx.fillRect(O.x0, O.y + O.h - 0.75, LARGEUR - 2 * O.x0, 1.5);
    } else this.menuEntete(ctx, tr('minifever.menuEntrainement', 'Entraînement'), null);
    texteFever(ctx, '‹', 10, 27, 18, 'left', { fond: '#8a6a35' });
  }

  /** La fiche d'un défi : le picto, le verdict au retour, et les trois fruits. */
  menuDefi(ctx, s) {
    const jeu = s.choix;
    if (!jeu) return;
    this.menuEntete(ctx, nomEpreuve(jeu), null);
    const t = 74, x = LARGEUR / 2 - t / 2, y = 38;
    cadrePicto(ctx, jeu, x, y, t);
    const r = s.retourDefi;
    if (r) {
      const d = E.DEFIS[r.niveau - 1];
      const txt = r.gagne
        ? tr('minifever.defiReussi', '{palier} réussi !', { palier: tr('minifever.palier' + r.niveau, d.palier) })
        : (d.serie > 1
          ? tr('minifever.defiRate', 'raté à la manche {n} sur {max} — retente ta chance', { n: (r.manches || 0) + 1, max: d.serie })
          : tr('minifever.defiRateUn', 'raté — retente ta chance'));
      texteFever(ctx, txt, LARGEUR / 2, 140, 10, 'center', { fond: r.gagne ? '#3f9a2a' : '#d94f2b', maj: !!r.gagne });
    }
  }

  /** Le réglage : l'épreuve choisie, sa difficulté. */
  menuReglage(ctx, s) {
    const jeu = s.choix;
    if (!jeu) return;
    const R = E.REGLAGE;
    this.menuEntete(ctx, nomEpreuve(jeu), null);
    const t = 74, x = LARGEUR / 2 - t / 2, y = 38;
    cadrePicto(ctx, jeu, x, y, t);
    // La difficulté : ◀ 30 % ▶, et les neuf témoins de la console.
    texteFever(ctx, tr('minifever.menuDifficulte', 'difficulté'), LARGEUR / 2, R.y - 14, 10, 'center', { maigre: true });
    texteFever(ctx, s.dif + ' %', LARGEUR / 2, R.y + 7, 18, 'center');
    const fleche = (cx, sens, actif) => {
      ctx.fillStyle = actif ? '#ffd23e' : '#eee3c0';
      ctx.strokeStyle = '#b48a4a';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, R.y, 12, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.fillStyle = actif ? '#6b4a1f' : '#c8b88a';
      ctx.beginPath();
      ctx.moveTo(cx + sens * 5, R.y); ctx.lineTo(cx - sens * 3, R.y - 6); ctx.lineTo(cx - sens * 3, R.y + 6);
      ctx.closePath(); ctx.fill();
    };
    fleche(R.moins, -1, s.dif > 0);
    fleche(R.plus, 1, s.dif < 100);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = (s.dif / 10 > i) ? '#f0a020' : '#e8dcb8';
      ctx.fillRect(LARGEUR / 2 - 50 + i * 10, R.y + 14, 8, 4);
    }
    ctx.textAlign = 'left';
  }

  /** Un défi : la série en cours — cinq ronds, pleins pour les manches gagnées, au bord droit. */
  dessinerSerie(ctx, s) {
    ctx.save();
    const n = s.serie, x0 = LARGEUR - 8, y0 = 10;
    if (n <= 1) return;
    for (let i = 0; i < n; i++) {
      const y = y0 + i * 9;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = i < s.gagnes ? '#f0a020' : 'rgba(255,255,255,0.75)';
      ctx.strokeStyle = '#6b4a1f';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x0, y, 3, 0, 6.2832); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  /** La croix de l'entraînement, en haut à droite : retour à l'accueil. */
  dessinerSortie(ctx) {
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(LARGEUR - 12, 12, 9, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = '#6b4a1f';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(LARGEUR - 16, 8); ctx.lineTo(LARGEUR - 8, 16);
    ctx.moveTo(LARGEUR - 8, 8); ctx.lineTo(LARGEUR - 16, 16);
    ctx.stroke();
    ctx.restore();
  }

  dessinerBarre(ctx, c) {
    const b = manifeste && manifeste.sym547;
    if (!b) return;
    const pieces = b.etats[0].pieces;
    ctx.save();
    ctx.globalAlpha = 0.5;                       // tbar._alpha = 50
    pieces.forEach((p, i) => {
      const im = images.get(p.fichier);
      if (!im) return;
      ctx.save();
      ctx.transform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4], p.m[5]);
      if (i > 0) ctx.scale(1, c);                // tbar.b._yscale = c*100
      ctx.drawImage(im, p.o ? p.o[0] : -p.w / 2, p.o ? p.o[1] : -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    ctx.restore();
  }

  /** Base.updateFade : blanc gagné, rouge perdu, sur toute la scène. */
  dessinerFondu(ctx, s) {
    const f = s.fondu;
    if (f.prc >= 100) return;
    const col = f.couleur;
    ctx.globalAlpha = 1 - f.prc / 100;
    ctx.fillStyle = 'rgb(' + ((col >> 16) & 255) + ',' + ((col >> 8) & 255) + ',' + (col & 255) + ')';
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    ctx.globalAlpha = 1;
  }

  /*
   * L'entre-deux-épreuves : le verdict, le niveau, les vies, la jauge de
   * difficulté et la vignette du jeu qui vient.
   *
   * Attention — c'est le SEUL écran de ce portage qui ne sorte pas du SWF. Le
   * build de développement ne contient ni `mcConsole`, ni `bgStar`, ni
   * `menuBubble` : les modes n'y étaient pas compilés, donc leurs dessins n'ont
   * pas été embarqués. On en garde la STRUCTURE — Arcade.attachConsole() : le
   * numéro de niveau au centre, les vies en bulles autour, neuf témoins de
   * difficulté, la vignette du prochain jeu qui défile pendant le tirage — sans
   * pouvoir en garder le trait.
   */
  dessinerConsole(ctx, s) {
    /*
     * À L'IMAGE DE L'ENTRAÎNEMENT (décembre 2026) : le fond blanc qui verdit,
     * le titre rouge cerné de blanc, la vignette encadrée de crème et la
     * jauge de difficulté du réglage. Les vies sont de petites tomates de
     * Fever (les pommes rieuses de mcFruit, trois têtes mêlées) ; les vies
     * perdues restent en ombre.
     */
    const g = ctx.createLinearGradient(0, 0, 0, HAUTEUR);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#e4f4cf');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);

    // La vignette du prochain jeu. Pendant le tirage elle saute d'un jeu à
    // l'autre — le « toss » d'Arcade.updateVignette().
    const cat = (s.tirables ? s.tirables() : s.catalogue) || [];
    let vue = s.suivant;
    if (s.etape === 2 && cat.length) {
      const i = (cat.indexOf(s.suivant) + Math.ceil(s.toss)) % cat.length;
      vue = cat[(i + cat.length) % cat.length];
    }

    // Le titre : le verdict de l'épreuve jouée, puis le nom de celle qui vient.
    let titre = '', coul = '#d94f2b';
    if (s.etape === 1) {
      titre = s.verdict ? tr('minifever.gagne', 'gagné !') : tr('minifever.rate', 'raté !');
      coul = s.verdict ? '#3f9a2a' : '#d94f2b';
    } else if (vue) titre = nomEpreuve(vue);
    // Le verdict (vert ou rouge), puis le nom de l'épreuve qui vient.
    texteFever(ctx, titre, LARGEUR / 2, 30, 20, 'center', { fond: coul, epais: 5, maj: true });
    // Le niveau atteint (sans plafond, l'objectif passé : on le rappelle).
    const lvl = s.info ? s.info.lvl : '?';
    // Sans plafond (la règle du site), on joue jusqu'à la dernière vie : pas de « sur 40 ».
    texteFever(ctx, s.sansPlafond
      ? tr('minifever.niveau', 'Niveau {n}', { n: (s.niveau || 0) + 1 })
      : tr('minifever.niveauSur', 'Niveau {n} sur {lvl}', { n: (s.niveau || 0) + 1, lvl }), LARGEUR / 2, 46, 11, 'center');

    // La vignette, dans son cadre crème (comme au réglage de l'entraînement).
    const t = 72, x = LARGEUR / 2 - t / 2, y = 52;
    cadrePicto(ctx, vue, x, y, t);

    // Les vies : une rangée de tomates, bien alignée ; les perdues en ombre.
    const max = Math.max(s.info ? s.info.vies : 0, s.vies || 0);
    const n = Math.max(0, s.vies || 0);
    const pas = 21, y0 = 158;      // à mi-chemin entre la vignette et la difficulté
    for (let i = 0; i < max; i++) {
      const bx = LARGEUR / 2 + (i - (max - 1) / 2) * pas;
      const fruit = fruitPalier(s.palier);
      if (i < n) { poserFruit(ctx, fruit, bx, y0, 18, i); continue; }
      // Une vie perdue : la tomate rendue d'abord, opaque, dans une petite
      // toile, puis posée pâle d'un bloc — sinon chaque calque du dessin
      // prendrait la transparence à part et l'on verrait les couches.
      const k = this.pixels || 1, c = 24;
      this.tomates = this.tomates || {};
      const cle = fruit + '|' + i % 3 + '|' + k;
      let t = this.tomates[cle];
      if (!t && typeof document !== 'undefined') {
        t = document.createElement('canvas');
        t.width = t.height = Math.ceil(c * 2 * k);
        const tc = t.getContext('2d');
        tc.setTransform(k, 0, 0, k, 0, 0);
        poserFruit(tc, fruit, c, c, 18, i);
        this.tomates[cle] = t;
      }
      if (t) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.drawImage(t, bx - c, y0 - c, c * 2, c * 2);
        ctx.restore();
      }
    }

    // L'indicateur de difficulté : son nom, le pourcentage, la jauge.
    const dif = Math.round(s.dif || 0);
    texteFever(ctx, tr('minifever.difficulteConsole', 'Difficulté'), LARGEUR / 2, 182, 10, 'center', { maigre: true });
    texteFever(ctx, dif + ' %', LARGEUR / 2, 202, 18, 'center');
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = (dif / 10 > i) ? '#f0a020' : '#e8dcb8';
      ctx.fillRect(LARGEUR / 2 - 50 + i * 10, 209, 8, 4);
    }
    ctx.textAlign = 'left';
  }
}

// etatPrechargement() : où en est la préparation des dessins Fever (pour la console du navigateur).
const etatPrechargement = () => ({ toutPrecharger: TOUT_PRECHARGER, enAttente: aPreparer.length,
  dessins: bitmaps.size, images: [...bitmaps.values()].reduce((t, m) => t + m.size, 0) });
// Les multiplicateurs de points des paliers (le barème du jour, que la page
// reçoit du serveur) : à défaut, 1 + le palier, comme le serveur.
const BOUTONS_FIN = { L: 160, H: 30, rejouer: 172, menu: 210 };
const BOUTONS_PAUSE = { L: 160, H: 30, reprendre: 132, menu: 172 };
let multiplicateurs = null;
const fixerMultiplicateurs = (m) => { multiplicateurs = Array.isArray(m) ? m.slice() : null; };
const API = { Client, charger, fixerMultiplicateurs, fixerEtoiles, chargerPictos, mesures, poser, images, pictos, fichierPicto, etatPrechargement };

if (sousNode) module.exports = API;
else racine.MinifeverClient = API;

})(typeof window !== 'undefined' ? window : globalThis);

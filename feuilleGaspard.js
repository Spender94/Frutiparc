'use strict';
/*
 * LA FEUILLE DE GASPARD — l'accessoire des 200 jours de connexion d'affilée.
 *
 * L'IDÉE. Gaspard tient le Parc et voit passer tout le monde. À qui vient deux
 * cents jours sans en manquer un, il donne son chapeau : la feuille qu'il porte
 * depuis toujours. Et les papillons de Kaluga viennent s'y poser, à tour de
 * rôle — un orange, puis un rose.
 *
 * POURQUOI CES DESSINS-LÀ. Un premier essai (un nid, un oiseau) était joli mais
 * ne venait de nulle part. Ici tout sort des SWF d'origine, au tracé près
 * (feuilleGaspard.dessins.json, tiré par scripts/extraire-feuille-gaspard.js).
 * Le seul morceau ajouté est le pli de droite, que les mèches de Gaspard
 * cachaient, et un fond sous la feuille : quelques aplats, dans ses verts.
 *
 * CE QUE C'EST, TECHNIQUEMENT. Une VARIANTE d'accessoire (cf. l'en-tête de
 * public/js/bouille-variante.js) : une image de plus au rouleau d'un type
 * d'époque, qui s'encode dans la bouille de 24 caractères comme les autres. Les
 * variantes se publient d'habitude depuis l'admin, à partir d'un SVG ; celle-ci
 * vient du CODE, parce qu'un cadeau de fidélité ne peut pas dépendre de ce que
 * quelqu'un pense à déposer. Le serveur l'inscrit au catalogue au démarrage
 * (installerFeuille, server.js).
 *
 * POURQUOI ELLE VA À TOUT LE MONDE. Gaspard et nos bouilles partagent le même
 * gabarit de tête : la feuille a d'emblée la bonne taille (reste à l'asseoir un
 * peu plus bas, cf. SUR_LA_TETE). Et elle est du type 3 (la casquette) : chaque
 * coiffure du site est déjà redessinée pour tenir sous une casquette — le dessus
 * s'efface, la frange et les longueurs restent —, et la casquette se pose au
 * MÊME endroit sur les 63.
 *
 * SES COULEURS SONT LES SIENNES. Aucun tracé ne porte de niveau : la feuille de
 * Gaspard est verte, c'est à cela qu'on la reconnaît. Les trois couleurs de
 * l'article restent donc à zéro, et n'y changeraient rien.
 */
const DESSINS = require('./feuilleGaspard.dessins.json');

const rond = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const rgb = (c, force) => 'rgb(' + c.map((v) => Math.round(v * (force || 1))).join(',') + ')';
/** Deux transformations [a, b, c, d, e, f] à la suite. */
const puis = (A, B) => [
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
].map(rond);

// ── La feuille ─────────────────────────────────────────────────────────────

/*
 * OÙ ELLE SE POSE. Sur Gaspard, ses mèches rousses bouchent le dessous du bord.
 * Nos coiffures « sous casquette », elles, sont coupées à plat là où la visière
 * les cache, plus bas que ce bord : posée telle quelle, la feuille laissait voir
 * la coupe, et un bout de crâne nu au-dessus d'une frange qui flottait.
 * Elle descend donc de 5,5, se redresse de 4° et gagne un peu de hauteur pour
 * que son sommet, lui, ne bouge pas. Réglé à la mesure sur les 63 coiffures : ni
 * frange coupée sous le bord, ni cheveu ni crâne au-dessus.
 * (Le visage a son origine au milieu de la scène de 100 × 100.)
 */
const PIVOT = [50, 30], DESCEND = 5.5, REDRESSE = -4, HAUSSE = 1.18;
const SUR_LA_TETE = (() => {
  const a = REDRESSE * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  return puis([cos, sin, -sin * HAUSSE, cos * HAUSSE, PIVOT[0], PIVOT[1] + DESCEND],
    [1, 0, 0, 1, 50 - PIVOT[0], 50 - PIVOT[1]]);
})();
/** Un point donné dans le repère d'origine (le visage en 50, 50), sur la feuille posée. */
const surLaFeuille = (x, y) => puis(SUR_LA_TETE, [1, 0, 0, 1, x - 50, y - 50]).slice(4);
const FILET = 'rgb(81,125,19)', OMBRE = 'rgb(106,150,24)', VERT = 'rgb(121,188,29)';

function laFeuille() {
  const pose = (d, fill) => ({ d, fill, m: SUR_LA_TETE });
  return [
    // L'envers, DERRIÈRE la tête et les cheveux : sans lui, on voyait le fond
    // entre la joue et le pan de droite.
    ...DESSINS.envers.map((c) => Object.assign(pose(c.d, rgb(c.rgb)), { avant: false })),
    // Un fond, juste en deçà du contour : les aplats d'un SWF se touchent sans se
    // recouvrir, et l'on devinait les cheveux dans le fil qui les sépare.
    pose('M-61 -34.6L-57.5 -31.9L-54 -30.2L-50 -29.9L-42 -31L-33.4 -32.8L-24.3 -36L-9.4 -41.5L3 -43.3L18.5 -42.2'
      + 'L46.8 -35L50.3 -33.6L49.4 -29.9L40.7 -29.1L40.2 -14.4L40.9 -6L43.8 2.8L48.5 12.2L51.2 15.4L58 22.6L47 21.9'
      + 'L41.6 20.9L38.7 16.2L35.6 2.6L20 -1.8L-6 -11.5L-20.5 -15.3L-38 -16.3L-44.4 -17.4L-47.6 -21.9L-53.2 -28.1Z', VERT),
    // Le revers, à droite : son contour d'abord, sous la feuille d'origine…
    pose('M33.4 .6Q34 10.4 37.1 16.9Q38.9 21 41 22.3L47.4 23.1L50 17.6L48.5 14.8Z', FILET),
    ...DESSINS.feuille.map((c) => pose(c.d, rgb(c.rgb))),
    // … puis ce que les mèches découpaient : l'envers, le bord du pli, et à
    // gauche le bas du bord, qui s'arrêtait net.
    pose('M34.8 2.6Q38 4.4 41 7.8L48.6 15.6L49.2 18.8L44 19.6L38.9 17.6Q35.5 10.5 34.8 2.6Z', OMBRE),
    pose('M32.6 2.2Q36.4 3.5 39.3 6.4Q44.6 11.4 49 17L48.4 14.9Q44.2 9.4 40.1 5.4Q37.4 2.5 34.1 .5Z', FILET),
    pose('M-45 -17.2Q-41 -16.7 -38 -16.3Q-30 -15.6 -20 -15.1L-20 -14.5Q-31 -14.9 -38 -15.1Q-42 -15.6 -45 -16.5Z', FILET),
  ];
}

// ── Les papillons ──────────────────────────────────────────────────────────

/** Le tour d'une aile (le premier contour de son filet), et le milieu de sa surface. */
const silhouette = (aile) => aile[0].d.slice(0, aile[0].d.indexOf('Z') + 1);
const DEDANS = [0.86, 0, 0, 0.86, -0.2, -1.6];

/**
 * Un papillon de Kaluga, tourné vers la gauche comme le visage.
 * L'époque le montait ainsi : le corps, l'aile de devant, et la même aile
 * derrière, assombrie. Une aile qui bat s'écrase sur le corps : [cisaille,
 * hauteur]. `simple` : l'aile de derrière sans ses motifs — en vol, à deux
 * vingt-quatrièmes l'image, personne ne les voit, et la pellicule y gagne.
 */
function lePapillon({ espece, x, y, rot = 10, k = 0.9, devant, derriere, simple }) {
  const a = (rot + REDRESSE) * Math.PI / 180, cos = Math.cos(a) * k, sin = Math.sin(a) * k;
  const corps = puis([cos, sin, -sin, cos, ...surLaFeuille(x, y)], [-1, 0, 0, 1, 0, 0]);
  const aile = DESSINS.papillon[espece];
  const mDerriere = puis(corps, [1, 0, -derriere[0], derriere[1], -0.15, 0.1]);
  const mDevant = puis(corps, [1, 0, -devant[0], devant[1], 0.15, 0.3]);
  const NUIT = 205 / 256;              // l'ombre de l'aile de derrière, à l'époque
  const fond = simple
    ? [{ d: silhouette(aile), rgb: aile[0].rgb }, { d: silhouette(aile), rgb: aile[1].rgb, m: DEDANS }]
    : aile;
  return [
    ...fond.map((c) => ({ d: c.d, fill: rgb(c.rgb, NUIT), m: c.m ? puis(mDerriere, c.m) : mDerriere })),
    ...DESSINS.papillon.corps.map((c) => ({ d: c.d, fill: rgb(c.rgb), m: corps })),
    ...aile.map((c) => ({ d: c.d, fill: rgb(c.rgb), m: mDevant })),
  ];
}

// ── La pellicule ───────────────────────────────────────────────────────────
// L'orange est posé, bat des ailes deux fois, s'en va. Un instant la feuille est
// seule, puis le rose arrive, se pose, repart à son tour. Treize secondes ; la
// première image est aussi celle des vignettes immobiles.
const ICI = { x: 65, y: 27 };
const HAUTES = { devant: [0, 1.1], derriere: [0.55, 0.95] };
const MI = { devant: [-0.1, 0.8], derriere: [0.52, 0.74], simple: true };
const OUVERTES = { devant: [-0.2, 0.46], derriere: [0.42, 0.5], simple: true };
const BASSES = { devant: [-0.15, -0.55], derriere: [0.3, -0.62], simple: true };
const pose = (espece, ailes) => Object.assign({ espece }, ICI, ailes);
const vol = (espece, ailes, x, y, rot) => Object.assign({ espece, x, y, rot }, ailes, { simple: true });
/** [tenue en vingt-quatrièmes de seconde, le papillon — ou rien] */
const FILM = [
  [60, pose('orange', HAUTES)],
  [3, pose('orange', MI)], [4, pose('orange', OUVERTES)], [3, pose('orange', MI)],
  [36, pose('orange', HAUTES)],
  [2, pose('orange', MI)], [3, pose('orange', OUVERTES)], [2, pose('orange', MI)],
  [18, pose('orange', HAUTES)],
  [2, vol('orange', BASSES, 61, 23, 22)], [2, vol('orange', HAUTES, 52, 20, 20)],
  [2, vol('orange', BASSES, 41, 13, 26)], [2, vol('orange', HAUTES, 27, 13, 20)],
  [2, vol('orange', BASSES, 11, 4, 24)],
  [20, null],
  [2, vol('rose', BASSES, 99, 6, -18)], [2, vol('rose', HAUTES, 90, 19, -14)],
  [2, vol('rose', BASSES, 80, 19, -6)], [2, vol('rose', HAUTES, 71, 25, 4)],
  [64, pose('rose', HAUTES)],
  [3, pose('rose', MI)], [4, pose('rose', OUVERTES)], [3, pose('rose', MI)],
  [44, pose('rose', HAUTES)],
  [2, vol('rose', BASSES, 60, 23, 22)], [2, vol('rose', HAUTES, 47, 19, 20)],
  [2, vol('rose', BASSES, 31, 10, 26)], [2, vol('rose', HAUTES, 12, 12, 20)],
  [20, null],
  [2, vol('orange', BASSES, 97, 7, -18)], [2, vol('orange', HAUTES, 85, 20, -12)],
  [2, vol('orange', BASSES, 74, 21, 2)],
];

/** La variante complète, au format du catalogue : { type, paths, anim, … }. */
function varianteFeuille() {
  const paths = laFeuille();
  FILM.forEach(([, papillon], k) => {
    if (papillon) for (const p of lePapillon(papillon)) paths.push(Object.assign(p, { image: k + 1 }));
  });
  return { famille: 0, type: 3, coiffureRef: 8, paths, anim: { durees: FILM.map((i) => i[0]) } };
}

module.exports = {
  varianteFeuille,
  // Le nombre d'images d'origine du rouleau des casquettes dans famille0.swf :
  // l'index le plus bas qu'une variante maison puisse y prendre.
  BASE_CASQUETTES: 38,
};

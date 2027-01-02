'use strict';
/*
 * LA FEUILLE DE GASPARD — l'accessoire des 200 jours de connexion d'affilée.
 *
 * L'IDÉE. Gaspard tient le Parc et voit passer tout le monde. À qui vient deux
 * cents jours sans en manquer un, il donne son chapeau : la feuille qu'il porte
 * depuis toujours. Et les papillons de Kaluga viennent s'y poser à tour de rôle,
 * un orange, un rose : ils se croisent, se tournent autour, et l'un prend la place
 * de l'autre.
 *
 * POURQUOI CES DESSINS-LÀ. Un premier essai (un nid, un oiseau) était joli mais
 * ne venait de nulle part. Ici tout sort des SWF d'origine, au tracé près
 * (feuilleGaspard.dessins.json, tiré par scripts/extraire-feuille-gaspard.js).
 * Ce que les mèches rousses de Gaspard cachaient est complété : le bord du pli de
 * droite, le creux de l'envers, et un fond sous la feuille, dans ses verts.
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

/*
 * L'ARRIÈRE, RESSERRÉ. Hausser la feuille allongeait aussi sa pointe de droite :
 * elle tombait bien plus bas que celle de Gaspard. Sous la ligne du bord, chaque
 * point remonte donc, et rentre vers la tête, d'autant plus qu'il est bas : rien
 * ne bouge en haut, et le tracé ne casse nulle part entre les deux.
 * (Dans le repère du visage, comme les dessins.)
 */
const PLI = { y: -5, x: 30, monte: 0.55, doux: 8, rentre: 0.011 };
const resserrer = (d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (tout, a, b) => {
  const x = +a, y = +b, bas = y - PLI.y;
  if (bas <= 0) return tout;
  return rond(x - Math.max(0, x - PLI.x) * PLI.rentre * bas) + ' '
    + rond(y - PLI.monte * (Math.hypot(bas, PLI.doux) - PLI.doux));
});

const FILET = 'rgb(81,125,19)', OMBRE = 'rgb(106,150,24)', VERT = 'rgb(121,188,29)';
/** Les contours d'un aplat, un par un ; et ceux de la pointe arrière, sous le bord. */
const contours = (d) => d.match(/M[^Z]*Z/g);
const enPointe = (c) => [...c.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].every((m) => +m[1] > 4);

function laFeuille() {
  const pose = (d, fill) => ({ d: resserrer(d), fill, m: SUR_LA_TETE });
  const derriere = (d, fill) => Object.assign(pose(d, fill), { avant: false });
  const [ombre, ...reste] = DESSINS.feuille;
  const [contourEnvers, envers] = DESSINS.envers;
  return [
    // L'envers passe DERRIÈRE la tête et les cheveux, comme chez Gaspard : sans
    // lui, on voyait le fond entre la joue et la pointe de droite. Son bord du
    // bas, que les mèches rousses cachaient, se creuse pour filer vers elle.
    derriere(contourEnvers.d.replace('L43.2 21.7L7.1 15.8', 'L48 11L57 23.8L47.05 22.75Q31 14.6 7.1 15.8'), FILET),
    derriere(envers.d.replace('L8.4 15.2', 'L47.6 21.5Q32 13.2 8.4 15.2'), OMBRE),
    // Un fond, juste en deçà du contour : les aplats d'un SWF se touchent sans se
    // recouvrir, et l'on devinait les cheveux dans le fil qui les sépare.
    pose('M-61 -34.6L-57.5 -31.9L-54 -30.2L-50 -29.9L-42 -31L-33.4 -32.8L-24.3 -36L-9.4 -41.5L3 -43.3L18.5 -42.2'
      + 'L46.8 -35L50.3 -33.6L49.4 -29.9L40.7 -29.1L40.2 -14.4L40.9 -6L43.8 2.8L48.5 12.2L51.2 15.4L58 22.6L52 19.6'
      + 'L49.3 16L46.4 12L40 5.6L35.6 2L20 -1.8L-6 -11.5L-20.5 -15.3L-38 -16.3L-44.4 -17.4L-47.6 -21.9L-53.2 -28.1Z', VERT),
    // La feuille d'origine, moins l'ombre de la pointe : découpée au ras des
    // mèches de Gaspard, elle aurait dentelé nos cheveux longs. L'envers y suffit.
    pose(contours(ombre.d).filter((c) => !enPointe(c)).join(''), rgb(ombre.rgb)),
    ...reste.map((c) => pose(c.d, rgb(c.rgb))),
    // Ce que les mèches découpaient encore : le bord du pli, et à gauche le bas
    // du bord, qui s'arrêtait net.
    pose('M32.6 2.2Q36.4 3.5 39.3 6.4Q44.6 11.4 49 17L48.4 14.9Q44.2 9.4 40.1 5.4Q37.4 2.5 34.1 .5Z', FILET),
    pose('M-45 -17.2Q-41 -16.7 -38 -16.3Q-30 -15.6 -20 -15.1L-20 -14.5Q-31 -14.9 -38 -15.1Q-42 -15.6 -45 -16.5Z', FILET),
  ];
}

// ── Les papillons ──────────────────────────────────────────────────────────

/** Le tour d'une aile (le premier contour de son filet), et le milieu de sa surface. */
const silhouette = (aile) => aile[0].d.slice(0, aile[0].d.indexOf('Z') + 1);
const DEDANS = [0.86, 0, 0, 0.86, -0.2, -1.6];

/**
 * Un papillon de Kaluga, tourné vers la gauche comme le visage (ou vers la
 * droite, quand il vole par là).
 * L'époque le montait ainsi : le corps, l'aile de devant, et la même aile
 * derrière, assombrie. Une aile qui bat s'écrase sur le corps : [cisaille,
 * hauteur]. `simple` : l'aile de derrière sans ses motifs — en vol, à deux
 * vingt-quatrièmes l'image, personne ne les voit, et la pellicule y gagne.
 */
function lePapillon({ espece, x, y, rot = 10, k = 0.9, versLaDroite, devant, derriere, simple }) {
  const a = (rot + REDRESSE) * Math.PI / 180, cos = Math.cos(a) * k, sin = Math.sin(a) * k;
  const corps = puis([cos, sin, -sin, cos, ...surLaFeuille(x, y)], [versLaDroite ? 1 : -1, 0, 0, 1, 0, 0]);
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
// Un papillon est posé et bat des ailes. Il s'envole ; l'autre arrive, ils se
// tournent autour au-dessus du chapeau, le premier s'en va, le second se pose.
// Puis on recommence, les rôles échangés : l'orange, le rose, l'orange…
//
// POURQUOI TANT DE MOUVEMENT. Le premier film tenait la pose les quatre
// cinquièmes du temps : sur un avatar de soixante pixels, personne ne voyait
// qu'il était animé. Trente-deux images, c'est le plafond du catalogue ; la
// première est aussi celle des vignettes immobiles.
const ICI = { x: 65, y: 27 };
const HAUTES = { devant: [0, 1.1], derriere: [0.55, 0.95] };
const MI = { devant: [-0.1, 0.8], derriere: [0.52, 0.74], simple: true };
const OUVERTES = { devant: [-0.2, 0.46], derriere: [0.42, 0.5], simple: true };
const BASSES = { devant: [-0.15, -0.55], derriere: [0.3, -0.62], simple: true };
/** [vingt-quatrièmes de seconde, les ailes] d'un papillon posé. */
const POSE = [[26, HAUTES], [3, MI], [5, OUVERTES], [3, MI], [14, HAUTES]];
/**
 * La ronde, image par image : [x, y] de celui qui part, puis de celui qui vient.
 * Toujours en face l'un de l'autre, et jamais plus haut que le cadre de l'avatar
 * ne le permet, ailes levées.
 */
const RONDE = [
  [[61, 23], null],
  [[53, 19], [100, 14]],
  [[44, 16], [89, 20]],
  [[37, 21], [76, 18]],
  [[42, 29], [62, 18]],
  [[57, 30], [45, 16]],
  [[63, 22], [37, 22]],
  [[57, 18], [43, 29]],
  [[43, 13], [59, 30]],
  [[27, 17], [67, 28]],
  [[10, 9], [67, 23]],
];
const TIC = 3;                          // la tenue de chaque image de la ronde
/** Un papillon en vol à l'image `k` : les ailes battent, le corps suit la route. */
function enVol(espece, route, k, decalage) {
  const ici = route[k];
  if (!ici) return null;
  const avant = route[k - 1] || ici, apres = route[k + 1] || ici;
  const dx = apres[0] - avant[0], dy = apres[1] - avant[1];
  const versLaDroite = dx > 4 && k < route.length - 1;   // il se retourne pour se poser
  // Il pique ou se cabre selon la pente, sans jamais basculer.
  const pente = Math.max(-22, Math.min(22, Math.atan2(dy, Math.abs(dx) + 6) * 40));
  const ailes = (k + decalage) % 2 ? HAUTES : BASSES;
  return Object.assign({ espece, x: ici[0], y: ici[1], k: 0.8, versLaDroite, rot: versLaDroite ? pente - 6 : 10 - pente },
    ailes, { simple: true });
}
const pose = (espece) => POSE.map(([t, ailes]) => [t, [Object.assign({ espece }, ICI, ailes)]]);
const ronde = (part, vient) => {
  const sa = RONDE.map((p) => p[0]), la = RONDE.map((p) => p[1]);
  return RONDE.map((_, k) => [TIC, [enVol(part, sa, k, 0), enVol(vient, la, k, 1)].filter(Boolean)]);
};
/** [tenue, les papillons de l'image] */
const FILM = [...pose('orange'), ...ronde('orange', 'rose'), ...pose('rose'), ...ronde('rose', 'orange')];

/** La variante complète, au format du catalogue : { type, paths, anim, … }. */
function varianteFeuille() {
  const paths = laFeuille();
  FILM.forEach(([, papillons], k) => {
    for (const p of papillons.flatMap(lePapillon)) paths.push(Object.assign(p, { image: k + 1 }));
  });
  return { famille: 0, type: 3, coiffureRef: 8, paths, anim: { durees: FILM.map((i) => i[0]) } };
}

module.exports = {
  varianteFeuille,
  // Le nombre d'images d'origine du rouleau des casquettes dans famille0.swf :
  // l'index le plus bas qu'une variante maison puisse y prendre.
  BASE_CASQUETTES: 38,
};

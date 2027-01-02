'use strict';
/*
 * LE COW-BORÉAL — le chapeau de cowboy, sous une aurore boréale.
 *
 * L'IDÉE : LE CROISEMENT. Deux accessoires d'époque que tout le monde connaît,
 * mariés : la forme du chapeau de cowboy (accessoire 4) et la toile de la
 * casquette au dégradé qui bouge (accessoire 3, variante 25). Rien n'est inventé
 * de leur dessin (chapeauBoreal.dessins.json, tiré de famille0.swf par
 * scripts/extraire-chapeau-boreal.js) ; ce qui est neuf, c'est la rencontre.
 *
 * LA RECETTE DE LA CASQUETTE, relevée calque par calque et refaite ici :
 *   1. le chapeau en niveaux de gris, teint de la première couleur ;
 *   2. deux halos de lumière, teints des deux autres, qui TOURNENT en sens
 *      opposés derrière un masque à la forme du chapeau : c'est de leur
 *      rencontre que naît le dégradé, jamais deux fois le même ;
 *   3. les ombres, reposées par-dessus, sans quoi un halo efface le relief ;
 *   4. un semis d'éclats, clairs et sombres ;
 *   5. des reflets ;
 *   6. et le trait, par-dessus tout, pour qu'il reste net.
 *
 * CE QUI A DÛ CHANGER. Les éclats de la casquette suivaient sa calotte : ils sont
 * resemés un à un sur le chapeau, couchés dans le sens du bord. Les reflets sont
 * redessinés, parce qu'un reflet épouse une forme. Et la vitesse des halos est
 * fixe, là où la casquette la tire au sort : le bord du chapeau passe devant ET
 * derrière la tête, le motif est donc posé deux fois, et les deux doivent tourner
 * du même pas pour que le raccord ne se voie jamais.
 *
 * POURQUOI IL VA À TOUT LE MONDE. C'est une variante de plus du chapeau de cowboy
 * (type 4) : les 63 coiffures du site sont déjà redessinées pour tenir dessous.
 *
 * Le serveur l'inscrit au catalogue au démarrage (installerVarianteLivree,
 * server.js), et le vend en plusieurs teintes, au prix des accessoires d'origine.
 */
const DESSINS = require('./chapeauBoreal.dessins.json');

const rond = (v, k) => { const x = Math.round(v * k) / k; return Object.is(x, -0) ? 0 : x; };
const BLANC = 'rgb(255,255,255)', NOIR = 'rgb(0,0,0)';

// ── Les halos ──────────────────────────────────────────────────────────────

// Le pivot est au creux du bord : chaque halo passe de la calotte aux deux ailes.
const PIVOT = [49, 40], TAILLE_HALO = 1.1;
// 3 et 4 degrés par tic : un tour en 5 s et en 3 s ¾, le même ciel toutes les 15 s.
// Les angles de départ font une belle vignette immobile : une lumière de chaque côté.
const HALOS = [
  { slot: 3, depart: 20, vite: 3 },
  { slot: 2, depart: 190, vite: -4 },
];
function halos(masque) {
  return HALOS.map((h) => {
    const r = h.depart * Math.PI / 180, c = rond(TAILLE_HALO * Math.cos(r), 1e4), s = rond(TAILLE_HALO * Math.sin(r), 1e4);
    return {
      d: DESSINS.halo.d, fill: BLANC, degrade: DESSINS.halo.degrade, slot: h.slot,
      m: [c, s, rond(-s, 1e4), c, PIVOT[0], PIVOT[1]],
      tourne: { x: PIVOT[0], y: PIVOT[1], vite: h.vite },
      decoupe: masque,
    };
  });
}

// ── Le relief ──────────────────────────────────────────────────────────────

const OMBRE = 0.13;
// Le tombant du bord, à droite : il passe derrière la tête, l'ombre aussi.
const TOMBANT = 'M85 19Q92 24 97 34Q101 45 99.5 55Q97.5 63 88 70L72 66L80 55Q87 53 88.6 46Q91 34 85 19Z';
// Le dessous du bord, le long du front.
const DESSOUS = 'M36 36Q56 34.4 67 40Q77 46 83 58L77 50.4Q70 41.5 58 37.6Q40 33.6 13 42.6Q24 36.8 36 36Z';
const REFLETS = [
  // la calotte : une lune à gauche, son cœur plus vif, et le dessus de la bosse
  ['M23 25Q24.6 16.5 30.6 9.2Q35.4 9.4 39.4 7.4Q33.4 12.4 31 18.4Q29.4 22.6 29.4 25.4Q26 26.2 23 25Z', 0.3],
  ['M25 23.4Q26.6 16.6 31 11.4Q34 11 36 10Q31.4 14.6 29.2 20Q28.2 22.4 27.9 24.2Q26.2 24.2 25 23.4Z', 0.28],
  ['M41.6 7Q48 2.8 56.4 3.4Q60.6 5.6 61 10.4Q52.4 5.8 41.6 7Z', 0.34],
  // le bord : une longue coulée, son fil, et l'aile relevée de gauche
  ['M12.6 27.4Q27 33.4 42 27.2Q56 20.4 70 19.4Q82 19.8 91.4 31Q81 24.4 68.6 24.2Q54.4 24.6 42.4 30.6Q25 38.4 12.6 27.4Z', 0.26],
  ['M32 31.6Q42.6 28 54 23.4Q62.4 20.7 72 20.8Q62 22.6 53 26.2Q42 31.4 32 31.6Z', 0.34],
  ['M1.4 19.6Q3.4 17.6 6 20.4Q9.6 24 12.4 26.2Q11.6 29.4 11.8 33.4Q6 27 1.4 19.6Z', 0.3],
];

// ── Le semis ───────────────────────────────────────────────────────────────

/** Un tracé en polygones, dans la scène. */
function polygones(p) {
  const T = p.d.match(/[MLQZ]|-?[\d.]+(?:e-?\d+)?/g), m = p.m, S = [];
  const pt = (x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  let c = null, op = 'M', i = 0, x = 0, y = 0;
  while (i < T.length) {
    if (/[MLQZ]/.test(T[i])) op = T[i++];
    if (op === 'Z') continue;
    if (op === 'Q') {
      const [a, b, u, v] = T.slice(i, i + 4).map(Number); i += 4;
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        c.push(pt((1 - t) ** 2 * x + 2 * t * (1 - t) * a + t * t * u, (1 - t) ** 2 * y + 2 * t * (1 - t) * b + t * t * v));
      }
      x = u; y = v;
    } else {
      x = +T[i++]; y = +T[i++];
      if (op === 'M') { c = []; S.push(c); op = 'L'; }
      c.push(pt(x, y));
    }
  }
  return S;
}
function dedans(S, x, y) {
  let r = false;
  for (const p of S) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[i], [c, d] = p[j];
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r;
    }
  }
  return r;
}

// Le fil du bord, d'une aile à l'autre : un éclat posé là se couche dans son sens.
const FIL = [[1, 20], [7, 36], [20, 36], [35, 32], [52, 26], [68, 25], [82, 33], [90, 45], [90, 62]];
function sensDuBord(x, y) {
  let mieux = 1e9, sens = 0;
  for (let i = 1; i < FIL.length; i++) {
    const [p, q] = [FIL[i - 1], FIL[i]], u = q[0] - p[0], v = q[1] - p[1];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * u + (y - p[1]) * v) / (u * u + v * v)));
    const e = Math.hypot(x - p[0] - t * u, y - p[1] - t * v);
    if (e < mieux) { mieux = e; sens = Math.atan2(v, u); }
  }
  return sens;
}
// Au-dessus du bord : la calotte, qui nous fait face. Ses éclats ne sont pas couchés.
const surLaCalotte = (x, y) => x > 21 && x < 80 && y < (x > 55 ? Math.max(13, 22.5 - (x - 50) * 0.25) : 22.5 - (x - 50) * 0.25);

const DEVANT = DESSINS.devant, DERRIERE = DESSINS.derriere;
// Dans chaque lot : le clair, l'ombre et le trait, reconnus à leur gris.
const TRAIT = 'rgb(136,136,136)', MI_OMBRE = 'rgb(221,221,221)';
const pleins = (L) => L.filter((p) => p.fill !== TRAIT);

/** Les éclats, tirés au sort mais toujours pareil : une graine, un semis. */
function semer() {
  let g = 7;
  const alea = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
  const face = pleins(DEVANT).map(polygones), dos = pleins(DERRIERE).map(polygones);
  const surFace = (x, y) => face.some((S) => dedans(S, x, y));
  const surChapeau = (x, y) => surFace(x, y) || dos.some((S) => dedans(S, x, y));
  const LARGE = 1.1;                             // jamais à cheval sur le trait
  const aLAise = (x, y) => surChapeau(x, y) && [0, 1, 2, 3, 4, 5, 6, 7]
    .every((k) => surChapeau(x + LARGE * Math.cos(k * Math.PI / 4), y + LARGE * Math.sin(k * Math.PI / 4)));
  const pris = [];
  const lot = (combien, ecart, formes) => {
    const r = { face: '', dos: '' };
    let n = 0;
    for (let essai = 0; essai < 6000 && n < combien; essai++) {
      const x = -3 + alea() * 105, y = alea() * 68;
      if (!aLAise(x, y) || pris.some((q) => Math.hypot(q[0] - x, q[1] - y) < ecart)) continue;
      pris.push([x, y]); n++;
      const forme = formes[Math.floor(alea() * formes.length)], haut = surLaCalotte(x, y);
      const k = (haut ? 0.95 : 1.02) * (0.7 + alea() * 0.5), couche = haut ? 0.95 : 0.62;
      const t = alea() * 2 * Math.PI, s = haut ? 0 : sensDuBord(x, y);
      r[surFace(x, y) ? 'face' : 'dos'] += 'M' + forme.map(([a, b]) => {
        const u = (a * Math.cos(t) - b * Math.sin(t)) * k, v = (a * Math.sin(t) + b * Math.cos(t)) * k * couche;
        return rond(x + u * Math.cos(s) - v * Math.sin(s), 100) + ' ' + rond(y + u * Math.sin(s) + v * Math.cos(s), 100);
      }).join('L') + 'Z';
    }
    return r;
  };
  return { clairs: lot(96, 3.9, DESSINS.eclatsClairs), sombres: lot(36, 3.1, DESSINS.eclatsSombres) };
}

// ── Le tout ────────────────────────────────────────────────────────────────

/** Le motif, posé sur un lot de pièces : derrière la tête (`dos`), ou devant. */
function toile(pieces, semis, cote) {
  const masque = cote === 'dos' ? 'boreal-dos' : 'boreal-face';
  const aplat = (d, fill, alpha, m) => ({ d, fill, alpha, ...(m ? { m } : {}), decoupe: masque });
  return [
    ...pieces.map((p) => ({ d: p.d, fill: p.fill, m: p.m, slot: 1 })),
    ...pieces.map((p) => ({ d: p.d, fill: NOIR, m: p.m, decoupe: masque, estDecoupe: true })),
    ...halos(masque),
    ...pieces.filter((p) => p.fill === MI_OMBRE).map((p) => aplat(p.d, NOIR, OMBRE, p.m)),
    aplat(TOMBANT, NOIR, 0.12),
    ...(cote === 'dos' ? [] : [aplat(DESSOUS, NOIR, 0.12)]),
    aplat(semis.clairs[cote], BLANC, 0.36),
    aplat(semis.sombres[cote], NOIR, 0.12),
    ...(cote === 'dos' ? [] : REFLETS.map(([d, alpha]) => aplat(d, BLANC, alpha))),
    ...pieces.filter((p) => p.fill === TRAIT).map((p) => ({ d: p.d, fill: p.fill, m: p.m, slot: 1 })),
  ].filter((p) => p.d).map((p) => (cote === 'dos' ? { ...p, avant: false } : p));
}

// Le chapeau de cowboy a quatorze variantes d'époque (famille 0).
const BASE_COWBOYS = 14;

/** La variante, telle que le catalogue la garde. Toujours la même. */
function varianteBoreale() {
  const semis = semer();
  return {
    famille: 0, type: 4, coiffureRef: 8,
    paths: [...toile(DERRIERE, semis, 'dos'), ...toile(DEVANT, semis, 'face')],
  };
}

/*
 * SES TEINTES, une par article : trois couleurs de la palette du site, le feutre
 * puis les deux lumières. L'ordre est un contrat (le numéro de l'article en
 * dépend) : on en ajoute à la fin, on n'en insère pas.
 */
const TEINTES = [
  { nom: 'Aurore', couleurs: '0s0O0B', texte: 'Nuit violette, lueurs turquoise et rose : le ciel du Grand Nord, version rodéo.' },
  { nom: 'Couchant', couleurs: '070k0t', texte: 'Cuir brun, or et rose : le soleil se couche dessus à toute heure.' },
  { nom: 'Braise', couleurs: '0m0w0t', texte: 'Rouge, orange et jaune : il couve, il rougeoie, il ne brûle personne.' },
  { nom: 'Lagon', couleurs: '0P0e0t', texte: 'Turquoise et vert tendre, avec un rayon de soleil qui passe.' },
  { nom: 'Prairie', couleurs: '0K0t0f', texte: 'Herbe fraîche et boutons d’or, pour garder les troupeaux de fruits.' },
  { nom: 'Givre', couleurs: '0Q0A0n', texte: 'Blanc de neige, rose et bleu glacé : un cowboy qui a pris froid.' },
];

// Le second paragraphe de leur fiche, commun à toutes.
const HISTOIRE = 'Un soir d’aurore boréale, le chapeau de cowboy a croisé la casquette aux mille lueurs. '
  + 'Depuis, ses couleurs tournent toutes seules, et elles ne s’arrêtent jamais.';

module.exports = { varianteBoreale, BASE_COWBOYS, TEINTES, HISTOIRE };

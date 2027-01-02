'use strict';
/*
 * LA POSE DU CRÂNE sur chacun des six visages du jeu (repère du portrait : 0 à
 * 100). Mesurée à la main sur les dessins d'origine, une fois pour toutes : un
 * nouvel accessoire de tête n'a pas à la refaire.
 *
 *   x, y, r                 le centre et le rayon du tour de tête
 *   lacet, bascule, roulis  l'orientation de la tête, en degrés
 *   arc                     d'où à où l'anneau se voit (0 = le devant)
 *   rang       la pièce du portrait AVANT laquelle l'accessoire se glisse
 *   cheveux    les pièces de chevelure où tombe son ombre, et où l'on prend
 *              les mèches
 *   meches     [haut, passage, bas, largeur] : celles qui repassent par-dessus
 *   oreille    la pièce à reposer devant, et la zone où la reprendre
 */
module.exports = [
  {
    x: 53.5,
    y: 31,
    r: 32.5,
    lacet: 24,
    bascule: 27,
    roulis: -11,
    echelle: 0.95,
    arc: [-75, 78],
    rang: 15,
    cheveux: [13],
    meches: [
      [[44, 4], [37.5, 16], [37, 37], 3.4],
      [[64, 5], [63, 17], [60, 33], 2.6],
      [[74, 6], [84, 16], [85.5, 32], 2.8],
    ],
  },
  {
    x: 41,
    y: 33,
    r: 27.5,
    lacet: -20,
    bascule: 32,
    roulis: 9,
    echelle: 0.95,
    arc: [-80, 27],
    rang: 15,
    cheveux: [14, 12],
    meches: [[[35, 4], [24.5, 12], [14, 28], 2.8]],
  },
  {
    x: 48,
    y: 33,
    r: 36,
    lacet: -14,
    bascule: 27,
    roulis: 4,
    echelle: 1,
    arc: [-82, 88],
    rang: 13,
    cheveux: [11, 2],
    meches: [
      [[35, 3], [24.5, 14], [18, 35], 3.2],
      [[52, 8], [50, 20], [54, 36], 2.8],
      [[66, 8], [78, 22], [80, 42], 3.4],
    ],
  },
  {
    x: 45,
    y: 34,
    r: 33,
    lacet: -24,
    bascule: 30,
    roulis: 3,
    echelle: 0.97,
    arc: [-88, 68],
    rang: 14,
    cheveux: [12],
    meches: [
      [[43, 8], [32.5, 16], [25, 33], 2.8],
      [[64, 13], [55.5, 19], [45, 33], 2.6],
    ],
    oreille: { piece: 13, zone: 'M61 0L100 0L100 60L61 60Z' },
  },
  {
    x: 58,
    y: 34,
    r: 33,
    lacet: 18,
    bascule: 30,
    roulis: 2,
    echelle: 0.95,
    arc: [-74, 88],
    rang: 10,
    cheveux: [8],
    meches: [
      [[52, 5], [42, 18], [36, 40], 3.2],
      [[74, 8], [62, 21], [48, 42], 3],
      [[78, 8], [87, 20], [90, 40], 2.8],
    ],
  },
  {
    x: 51,
    y: 35,
    r: 36,
    lacet: 0,
    bascule: 28,
    roulis: 0,
    echelle: 1,
    arc: [-98, 98],
    rang: 15,
    cheveux: [13],
    meches: [
      [[38, 5], [27, 20], [19, 42], 3.4],
      [[53, 11], [60, 24], [63, 42], 2.8],
      [[68, 6], [82, 22], [87, 44], 3.2],
    ],
  },
];

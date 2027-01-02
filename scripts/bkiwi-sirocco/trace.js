'use strict';
/*
 * SIROCCO — le tracé, à la main.
 *
 * Le vent souffle d'ouest en est, d'un bout à l'autre du circuit. C'est lui
 * qui donne leur caractère aux quatre temps du tour :
 *
 *   1. LA LIGNE DU VENT (en haut) : plein est, vent dans le dos. On y va plus
 *      vite que la voiture ne sait aller — et il faut freiner au bout.
 *   2. LA DESCENTE (à droite) : plein sud, vent de côté. Les dunes arrivent
 *      par la droite du pilote, le vent pousse vers l'autre bord.
 *   3. LES AIGUILLES (en bas) : plein ouest, vent de face, entre les rochers.
 *      Lent, serré, à l'abri par moments.
 *   4. LES DEUX VALLÉES (au milieu et à gauche) : on remonte, on redescend, on
 *      remonte. Entre les deux premières, LA PASSE coupe l'épingle du haut —
 *      tant que la dune ne l'a pas bouchée.
 *
 * x vers la droite, y vers le bas, l : la largeur de la route, en pixels.
 */
const MONDE = { l: 2270, h: 2150 };
const MARGE = 58;                 // de la route au mur : ce qu'on peut mordre sur le sable

const AXE = [
  { x: 593, y: 347, l: 116 },
  { x: 860, y: 303, l: 111 },
  { x: 1152, y: 330, l: 109 },
  { x: 1453, y: 296, l: 111 },
  { x: 1742, y: 284, l: 116 },
  { x: 1906, y: 326, l: 113 },
  { x: 1958, y: 462, l: 106 },
  { x: 1866, y: 612, l: 100 },
  { x: 1786, y: 782, l: 102 },
  { x: 1889, y: 955, l: 107 },
  { x: 1993, y: 1127, l: 109 },
  { x: 2009, y: 1342, l: 107 },
  { x: 1940, y: 1539, l: 102 },
  { x: 1804, y: 1622, l: 93 },
  { x: 1676, y: 1544, l: 87 },
  { x: 1628, y: 1398, l: 86 },
  { x: 1508, y: 1318, l: 86 },
  { x: 1400, y: 1402, l: 86 },
  { x: 1428, y: 1556, l: 87 },
  { x: 1480, y: 1712, l: 91 },
  { x: 1388, y: 1842, l: 96 },
  { x: 1206, y: 1876, l: 98 },
  { x: 1078, y: 1772, l: 98 },
  { x: 1058, y: 1608, l: 102 },
  { x: 1132, y: 1441, l: 104 },
  { x: 1156, y: 1256, l: 104 },
  { x: 1126, y: 1050, l: 100 },
  { x: 1092, y: 860, l: 93 },
  { x: 1002, y: 748, l: 87 },
  { x: 868, y: 776, l: 87 },
  { x: 786, y: 940, l: 96 },
  { x: 745, y: 1144, l: 104 },
  { x: 779, y: 1333, l: 104 },
  { x: 817, y: 1522, l: 104 },
  { x: 771, y: 1699, l: 104 },
  { x: 650, y: 1806, l: 106 },
  { x: 473, y: 1804, l: 106 },
  { x: 330, y: 1691, l: 106 },
  { x: 282, y: 1516, l: 100 },
  { x: 372, y: 1364, l: 91 },
  { x: 500, y: 1230, l: 87 },
  { x: 456, y: 1068, l: 89 },
  { x: 296, y: 974, l: 95 },
  { x: 230, y: 800, l: 102 },
  { x: 244, y: 602, l: 107 },
  { x: 370, y: 430, l: 113 },
];

// La Passe : de la première vallée à la deuxième, sans monter à l'épingle.
const PASSE = [
  { x: 1137, y: 1376, l: 90 },
  { x: 1101, y: 1257, l: 88 },
  { x: 1015, y: 1180, l: 84 },
  { x: 903, y: 1163, l: 84 },
  { x: 814, y: 1216, l: 88 },
  { x: 784, y: 1324, l: 92 },
];

/*
 * LES DUNES QUI AVANCENT. Chacune borde la route du côté du vent ; son front
 * suit le bord, avec ses lobes, et glisse vers l'est au fil de la course.
 *   y0, y1   : de quelle ordonnée à quelle ordonnée elle tient la route ;
 *   x        : où chercher le bord ouest de la route (près de cet abscisse) ;
 *   recul    : de combien elle est en retrait au départ ;
 *   avance   : de combien de pixels elle aura glissé à la fin ;
 *   lobes    : la découpe du front [fréquence, profondeur, phase] ;
 *   portance : à quel point son sable porte une voiture (1 : comme le bas-côté).
 * La Passe a la sienne, qui GONFLE en descendant dessus (`enfle`, d'un centre à
 * l'autre) : grande ouverte au premier tour, un trou de souris au deuxième,
 * bouchée au troisième — et là, le raccourci coûte plus cher que l'épingle.
 */
const DUNES = [
  { nom: 'd0', y0: 705, y1: 920, x: 1815, recul: 16, avance: 74, lobes: [1.5, 15, 0.4], fond: 190 },
  { nom: 'd1', y0: 1109, y1: 1428, x: 1987, recul: 20, avance: 84, lobes: [2.5, 17, 1.2], fond: 230 },
  { nom: 'd2', y0: 894, y1: 1092, x: 1092, recul: 14, avance: 68, lobes: [1.5, 13, 2.1], fond: 120 },
  { nom: 'd3', y0: 1410, y1: 1686, x: 808, recul: 18, avance: 78, lobes: [2, 16, 0.2], fond: 130 },
  { nom: 'd4', y0: 1410, y1: 1600, x: 292, recul: 16, avance: 70, lobes: [1.5, 14, 2.6], fond: 170 },
  { nom: 'd5', y0: 593, y1: 877, x: 236, recul: 20, avance: 80, lobes: [2.5, 15, 0.9], fond: 160 },
  { nom: 'd6', enfle: [0.34, 0.76], de: [915, 1083], vers: [936, 1144], rx: 200, ry: 112, lobes: [3, 9, 0.5], portance: 0.5 },
];

// Le vent : sa direction (vers l'est, à peine rabattu vers le sud).
const VENT = { x: 0.985, y: 0.174 };

module.exports = { MONDE, MARGE, AXE, PASSE, DUNES, VENT };

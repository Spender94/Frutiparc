'use strict';
/*
 * SIROCCO — le décor : ce qui est posé à la main, et ce qui se sème.
 *
 * Les circuits d'origine ne sont pas décorés au hasard : les cailloux suivent
 * le bord de la route comme une bordure, les gros objets se tiennent en
 * retrait, et de loin en loin une pièce unique fait repère — la bulle
 * Frutiparc, le bigorneau, la maison-noisette. On garde cette règle. Les
 * pièces uniques sont placées ici une à une ; le reste se sème le long des
 * bords, par quartiers, avec une graine fixe.
 */
const { hasard } = require('./geometrie');

// Ce qui fait repère : [objet, x, y, angle, échelle].
const REPERES = [
  // la ligne du vent : les bulles de Frutiparc, à demi prises dans le sable
  ['bulleFrutiparc', 1015, 482, 0, 1],
  ['bulleOrange', 1109, 447, 0, 1],
  ['bulleTurquoise', 1072, 519, 0, 1],
  ['bulleOrange', 1557, 172, 0, 1],
  // l'explorateur (objets.js) : ce qu'il a perdu, tour après tour, de la ligne
  // de départ au pied de la pastèque
  ['boussole', 1330, 456, 0, 1], ['chapeau', 1962, 838, 0, 1], ['gourde', 1684, 1284, 0, 1],
  ['tranche', 1302, 1790, 0, 1], ['pasteque', 1246, 1712, 0, 1],
  // ce qui pousse et ce qui passe : au cœur du circuit, là où l'œil se pose
  ['figuierNain', 2150, 560, 0, 1], ['cactusBoule', 1480, 470, 0, 1], ['cactusNain', 1545, 500, 0, 1],
  ['figuier', 720, 560, 0, 1], ['cactusJaune', 800, 610, 0, 1], ['dattier', 1560, 880, 0, 1],
  ['virevoltant', 1420, 880, 0, 1], ['virevoltant', 190, 1000, 0, 1],
  ['scarabee', 1260, 470, 0, 1], ['scarabee', 1236, 1968, 0, 1], ['scarabee', 2094, 1150, 0, 1],
  // le premier virage : ce qui reste d'un abri
  ['muret', 1969, 258, 38, 1], ['muret', 2036, 351, 66, 1], ['muret', 2057, 456, 92, 1],
  // la descente : un fossile, le tuyau qui n'amène plus d'eau
  ['nautile', 1737, 1015, 0, 1],
  ['tuyau', 1785, 1221, 8, 1], ['tuyau', 1662, 1202, 8, 1],
  // les aiguilles
  ['rocher', 1543, 1566, 0, 1], ['aiguille', 1560, 1668, 0, 1], ['falaise', 1634, 1729, 0, 1],
  ['paire', 1266, 1318, 0, 1], ['bloc', 1566, 1802, 0, 1], ['aiguille', 1730, 1440, 0, 1], ['rocher', 1806, 1467, 0, 1],
  // entre les deux vallées
  ['coquille', 936, 1338, -12, 1], ['bulleFrutiparc', 950, 1444, 0, 0.72], ['branche', 1006, 1322, 30, 1],
  ['figuier', 940, 900, 0, 1],
  // l'épingle
  ['rocher', 1022, 636, 0, 1], ['cristaux', 1126, 728, 0, 1], ['cristalRose', 1160, 800, 0, 1], ['cristalOr', 860, 688, 0, 1],
  // la grande courbe du bas
  ['dattes', 660, 1700, 0, 1], ['nautile', 640, 1934, 140, 1], ['branche', 470, 1940, -24, 1],
  // la remontée de gauche
  ['muret', 566, 1150, 84, 1], ['muret', 562, 1268, 112, 1], ['coquille', 163, 1204, 20, 1],
  ['bulleOrange', 169, 1099, 0, 1], ['cristaux', 361, 688, 0, 1],
  ['falaise', 404, 593, 0, 1],
];

// Les tubes qui enjambent la route, comme à Green Hill : [symbole, x, y].
// L'angle se prend sur la route, qu'ils croisent d'équerre.
const TUBES = [['tubeYellow', 1900, 972], ['tubeYellow', 322, 1452]];

// Les dunes du paysage, immobiles : [x, y, rayon].
const PAYSAGE = [
  [1342, 654, 150], [1531, 602, 110], [1204, 843, 120], [654, 654, 140], [516, 843, 110],
  [2133, 963, 90], [2167, 1290, 100], [2116, 654, 90], [2133, 1703, 120], [1875, 1815, 130], [1634, 1926, 120], [2047, 1952, 110],
  [129, 258, 110], [284, 181, 90], [860, 155, 90], [1273, 172, 80], [2081, 172, 90], [103, 1342, 80], [120, 1892, 110], [361, 2004, 110],
  [705, 2004, 110], [929, 1944, 90], [998, 2064, 70], [550, 1342, 70], [1479, 1015, 120], [1342, 1187, 90], [1686, 826, 90],
  [77, 654, 70], [929, 1634, 70],
];

// Par quartier : ce qui borde, ce qui se tient en retrait, et les densités.
const MENUS = ['caillou', 'cailloutis', 'galet', 'rond', 'touffe', 'cube', 'cristalNain', 'buissonNain'];
const QUARTIERS = [
  { nom: 'vent', de: 0, a: 0.17, bord: ['caillou', 'cailloutis', 'galet', 'cube', 'touffe', 'rond', 'cactusNain'], fond: ['bloc', 'paire', 'buisson', 'falaise', 'rocher', 'cactusJaune'] },
  { nom: 'descente', de: 0.17, a: 0.36, bord: ['cailloutis', 'caillou', 'cristalNain', 'galet', 'rond'], fond: ['aiguille', 'cristalOr', 'bloc', 'cristalRose', 'paire'] },
  { nom: 'aiguilles', de: 0.36, a: 0.52, bord: ['cube', 'rond', 'aiguille', 'galet', 'caillou', 'cailloutis'], fond: ['rocher', 'aiguille', 'bloc', 'falaise', 'paire'] },
  { nom: 'vallees', de: 0.52, a: 0.8, bord: ['touffe', 'caillou', 'cailloutis', 'buissonNain', 'galet', 'cactusNain'], fond: ['buisson', 'bloc', 'grosBuisson', 'paire', 'figuierNain', 'aiguille'] },
  { nom: 'remontee', de: 0.8, a: 1.01, bord: ['cailloutis', 'galet', 'cactusNain', 'touffe', 'cristalNain', 'caillou'], fond: ['bloc', 'buisson', 'cristalOr', 'rocher', 'paire', 'cactusBoule', 'buisson', 'figuierNain'] },
];

/*
 * Le semis. `axe` : la route ; `champ` : la distance à la route ; `tailles` :
 * la taille de chaque objet sur la planche ; `evite` : des disques à laisser
 * libres (les repères, l'oasis). Rien ne mord sur la chaussée, rien ne se
 * chevauche : un objet qui ne trouve pas sa place n'est pas posé.
 */
function semer({ axe, champ, tailles, evite, monde }) {
  const al = hasard(20041), poses = [], libres = evite.map((e) => e.slice());
  const long = axe[axe.length - 1].s;
  const rayon = (o) => Math.min(tailles[o][2], tailles[o][3]) * 0.5;
  const tenter = (o, x, y, ang) => {
    const r = rayon(o), R = Math.max(tailles[o][2], tailles[o][3]) * 0.46;
    if (x < R || y < R || x > monde.l - R || y > monde.h - R) return false;
    if (champ(x, y) < r * 0.86 + 5) return false;
    for (const e of libres) if (Math.hypot(e[0] - x, e[1] - y) < (e[2] + r) * 0.92) return false;
    libres.push([x, y, r]); poses.push([o, x, y, ang, 1]);
    return true;
  };
  const tirer = (l) => l[Math.floor(al() * l.length)];
  const quartier = (p) => QUARTIERS.find((q) => p.s / long >= q.de && p.s / long < q.a) || QUARTIERS[0];
  // D'abord les gros, en retrait ; puis la bordure, serrée mais pas régulière.
  for (let s = 0; s < long; s += 74) {
    const p = axe.reduce((m, q) => (Math.abs(q.s - s) < Math.abs(m.s - s) ? q : m));
    for (const cote of [-1, 1]) {
      if (al() < 0.42) continue;
      const o = tirer(quartier(p).fond), d = p.l / 2 + rayon(o) + 16 + al() * al() * 130;
      tenter(o, p.x + p.nx * cote * d + (al() - 0.5) * 40, p.y + p.ny * cote * d + (al() - 0.5) * 40, 0);
    }
  }
  for (let s = 0; s < long; s += 21) {
    const p = axe.reduce((m, q) => (Math.abs(q.s - s) < Math.abs(m.s - s) ? q : m));
    for (const cote of [-1, 1]) {
      if (al() < 0.46) continue;
      const o = tirer(quartier(p).bord), d = p.l / 2 + rayon(o) + 8 + al() * al() * 70;
      tenter(o, p.x + p.nx * cote * d, p.y + p.ny * cote * d, 0);
    }
  }
  // Le désert, plus loin : quelques touffes et cailloux épars.
  for (let i = 0; i < 260; i++) {
    const x = al() * monde.l, y = al() * monde.h;
    if (champ(x, y) < 130) continue;
    if (al() < 0.5) tenter(tirer(MENUS), x, y, 0);
  }
  return poses;
}

// Les creux du sable et les accidents de la route : sans encombrement.
function marquer({ axe, champ, monde }) {
  const al = hasard(77), sable = [], route = [], tirer = (l) => l[Math.floor(al() * l.length)];
  for (let i = 0; i < 420; i++) {
    const x = 60 + al() * (monde.l - 120), y = 60 + al() * (monde.h - 120);
    if (champ(x, y) > 44) sable.push([tirer(['ride1', 'ride2', 'ride3']), x, y, 0, 1]);
  }
  for (let i = 0, s = 90; s < axe[axe.length - 1].s - 60; i++, s += 90 + al() * 190) {
    const p = axe.reduce((m, q) => (Math.abs(q.s - s) < Math.abs(m.s - s) ? q : m));
    const d = (al() - 0.5) * (p.l - 64);
    route.push([tirer(['gravier', 'nid', 'fissure', 'ornieres', 'gravier']), p.x + p.nx * d, p.y + p.ny * d, 0, 1]);
  }
  return { sable, route };
}

// Les feux : ils ne brillent que la nuit (attachTrack éclaircit le clip `lights`).
const FEUX = [
  [533, 284], [602, 447], [1152, 258], [1156, 411], [1789, 215], [1992, 344], [1832, 482], [1729, 800], [1892, 774],
  [2107, 1342], [1901, 1410], [1789, 1522], [1711, 1668], [1462, 1273], [1307, 1385], [1522, 1729], [1204, 1789], [998, 1668],
  [1238, 1256], [943, 851], [963, 697], [671, 1144], [886, 1548], [559, 1729], [249, 1772], [370, 1462], [542, 1204], [404, 912], [146, 800], [344, 559],
];

module.exports = { REPERES, TUBES, PAYSAGE, FEUX, semer, marquer };

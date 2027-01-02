'use strict';
/*
 * LES MATIÈRES — de quoi composer des accessoires de forêt : la fleur, la
 * feuille, la fraise, le bouton.
 *
 * Leurs tons viennent du jeu : ceux de la pâquerette du portrait 2 (shape515)
 * pour les fleurs, ceux de la « Couronne gauloise » (g/shape285) pour les
 * feuilles. Chaque dessin tient dans un carré d'une unité, le cœur ou le pied
 * en 0,0 ; `t` le pose, `graine` en fait une petite variante, `e` est
 * l'épaisseur du contour.
 */
const { tourner, compo, appl, encrer, hasard } = require('./trait.js');

const TON = {
  fleur: {
    trait: '#836501',
    base: '#ffffff',
    ombre: '#dddddd',
    creux: '#a9a08a',
    coeur: '#ffcc00',
    coeurOmbre: '#ff9900',
    coeurClair: '#ffe873',
  },
  feuille: { trait: '#3b4410', fond: '#6a8420', base: '#8fb52c', clair: '#aad43f', eclat: '#d0ea86' },
  fraise: {
    trait: '#6a0a0c',
    fond: '#a5121a',
    base: '#e4261f',
    clair: '#ff6a4a',
    eclat: '#ffffff',
    grain: '#ffd75a',
    grainOmbre: '#8f0d14',
  },
  blanche: {
    trait: '#8a1f26',
    fond: '#f0808a',
    base: '#ffc9c6',
    clair: '#fff0ea',
    eclat: '#ffffff',
    grain: '#ffe38a',
    grainOmbre: '#d9536a',
  },
  liane: { trait: '#3f2c0c', fond: '#7a5a1e', base: '#a98232', clair: '#d7b45c' },
  gland: {
    trait: '#3a2208',
    fond: '#a5631a',
    base: '#d9922e',
    eclat: '#ffe0a0',
    cupule: '#8a6a35',
    cupuleOmbre: '#614618',
    cupuleClair: '#b8965a',
  },
};

// ── La fleur de fraisier : cinq pétales ronds, cinq sépales qui dépassent ──
function fleur(c, t, graine, e) {
  const h = hasard(graine),
    T = TON.fleur,
    petales = [],
    ombres = [];
  const sep = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 72 + 36 + (h() - 0.5) * 12,
      u = tourner(a);
    sep.push(
      [
        ['M', -0.13, -0.55],
        ['Q', -0.1, -0.85, 0.02, -1.02 - h() * 0.08],
        ['Q', 0.13, -0.82, 0.15, -0.55],
        ['Z'],
      ].map((p) => appl(p, u)),
    );
  }
  encrer(c, sep, t, TON.feuille.trait, e * 0.9);
  for (const s of sep) c.chemin(s, t, { fond: TON.feuille.clair });
  for (let i = 0; i < 5; i++) {
    const a = i * 72 + (h() - 0.5) * 9,
      u = tourner(a),
      l = 0.435 + h() * 0.04,
      H = 0.97 + h() * 0.06,
      n = (h() - 0.5) * 0.1;
    petales.push(
      [
        ['M', -0.12, -0.2],
        ['C', -0.34, -0.36, -l - 0.05, -0.58, -l + 0.03, -0.78],
        ['C', -l + 0.1, -0.95, -0.2, -H - 0.02, n, -H + 0.05],
        ['C', 0.2, -H - 0.03, l - 0.08, -0.95, l - 0.01, -0.76],
        ['C', l + 0.06, -0.56, 0.33, -0.35, 0.12, -0.2],
        ['Z'],
      ].map((p) => appl(p, u)),
    );
    // La facette d'ombre : du côté opposé à la lumière (elle vient d'en haut à
    // gauche), d'autant plus large que le pétale lui tourne le dos.
    const k = 0.5 + (0.5 * (1 - Math.cos(((a - 315) * Math.PI) / 180))) / 2;
    ombres.push(
      [
        ['M', 0.02, -0.24],
        ['L', 0.1, -0.5],
        ['L', l - 0.13 - 0.16 * k, -0.74 + 0.1 * k],
        ['L', l - 0.1, -0.93 + 0.06 * k],
        ['C', l + 0.04, -0.82, l + 0.05, -0.56, 0.33, -0.35],
        ['L', 0.12, -0.2],
        ['Z'],
      ].map((p) => appl(p, u)),
    );
    if (k > 0.7)
      ombres.push(
        [
          ['M', -0.04, -0.24],
          ['L', -0.14, -0.42],
          ['L', -0.05, -0.6],
          ['L', 0.1, -0.5],
          ['L', 0.06, -0.24],
          ['Z'],
        ].map((p) => appl(p, u)),
      );
  }
  encrer(c, petales, t, T.trait, e);
  petales.forEach((p, i) => {
    c.chemin(p, t, { fond: T.base, trait: T.ombre, largeur: e * 0.16 });
  });
  ombres.forEach((p) => c.chemin(p, t, { fond: T.ombre }));
  // Les pétales se recouvrent : un trait court, du cœur vers le creux.
  for (let i = 0; i < 5; i++) {
    const u = tourner(i * 72 + 36);
    c.chemin(
      [['M', -0.035, -0.28], ['L', 0, -0.68], ['L', 0.035, -0.28], ['Z']].map((p) => appl(p, u)),
      t,
      { fond: T.creux },
    );
  }
  const R = 0.31,
    co = [];
  for (let i = 0; i < 9; i++) {
    const a = (i * 40 * Math.PI) / 180,
      q = R * (i % 2 ? 1.08 : 0.95);
    co.push([i ? 'L' : 'M', Math.sin(a) * q, -Math.cos(a) * q]);
  }
  co.push(['Z']);
  c.chemin(co, t, { fond: T.coeur, trait: T.trait, largeur: e * 0.42 });
  c.chemin(
    [
      ['M', -0.02, 0.02],
      ['L', 0.1, -0.1],
      ['L', 0.26, -0.06],
      ['L', 0.24, 0.14],
      ['L', 0.08, 0.28],
      ['L', -0.1, 0.26],
      ['Z'],
    ],
    t,
    { fond: T.coeurOmbre },
  );
  c.chemin([['M', -0.2, -0.06], ['L', -0.12, -0.2], ['L', 0.02, -0.22], ['L', -0.08, -0.1], ['Z']], t, {
    fond: T.coeurClair,
  });
}
// ── La foliole : dentée, pliée sur sa nervure ─────────────────────────────
function contourFoliole(larg, dents, graine) {
  const h = hasard(graine),
    g = [],
    d = [];
  const prof = (k) => Math.sin(Math.PI * Math.pow(k, 0.78)) * larg * (1 - 0.12 * k);
  for (let i = 1; i <= dents; i++) {
    const k = i / (dents + 0.55),
      j = 0.05 + h() * 0.02;
    g.push([-prof(k) - j, -k - 0.02, -prof(k + 0.035) + 0.015, -k - 0.045]);
    d.push([prof(k) + j, -k - 0.02, prof(k + 0.035) - 0.015, -k - 0.045]);
  }
  const gauche = [
    ['M', 0, 0],
    ['Q', -larg * 0.5, -0.03, g[0][0], g[0][1]],
  ];
  for (let i = 0; i < g.length; i++) {
    if (i) gauche.push(['Q', g[i - 1][2] - 0.05, g[i - 1][3] - 0.05, g[i][0], g[i][1]]);
    gauche.push(['L', g[i][2], g[i][3]]);
  }
  gauche.push(['Q', -0.07, -0.99, 0, -1.03]);
  const droite = [
    ['M', 0, 0],
    ['Q', larg * 0.5, -0.03, d[0][0], d[0][1]],
  ];
  for (let i = 0; i < d.length; i++) {
    if (i) droite.push(['Q', d[i - 1][2] + 0.05, d[i - 1][3] - 0.05, d[i][0], d[i][1]]);
    droite.push(['L', d[i][2], d[i][3]]);
  }
  droite.push(['Q', 0.07, -0.99, 0, -1.03]);
  return [
    [...gauche, ['Z']],
    [...droite, ['Z']],
  ];
}
function foliole(c, t, graine, e, larg = 0.36) {
  const T = TON.feuille,
    [g, d] = contourFoliole(larg, 4, graine);
  // Quelle moitié prend la lumière ? Celle dont le bord regarde en haut à gauche.
  const nx = -t[0],
    ny = -t[1],
    lumG = nx * -0.6 + ny * -0.8 > 0;
  const [cl, so] = lumG ? [g, d] : [d, g],
    s = lumG ? -1 : 1;
  encrer(c, [g, d], t, T.trait, e);
  c.chemin(so, t, { fond: T.base });
  c.chemin(cl, t, { fond: T.clair });
  c.chemin(
    [
      ['M', 0, -0.04],
      ['L', -s * larg * 0.55, -0.3],
      ['L', -s * larg * 0.3, -0.42],
      ['L', -s * larg * 0.72, -0.6],
      ['L', -s * larg * 0.25, -0.68],
      ['L', -s * larg * 0.3, -0.84],
      ['L', 0, -0.98],
      ['Z'],
    ],
    t,
    { fond: T.fond },
  );
  c.chemin(
    [
      ['M', s * 0.03, -0.3],
      ['L', s * larg * 0.62, -0.47],
      ['L', s * larg * 0.52, -0.6],
      ['L', s * 0.03, -0.46],
      ['Z'],
    ],
    t,
    { fond: T.eclat },
  );
  c.chemin(
    [
      ['M', s * 0.03, -0.58],
      ['L', s * larg * 0.48, -0.72],
      ['L', s * larg * 0.34, -0.8],
      ['L', s * 0.03, -0.7],
      ['Z'],
    ],
    t,
    { fond: T.eclat },
  );
  c.chemin([['M', -0.018, 0], ['L', 0.018, 0], ['L', 0, -0.95], ['Z']], t, {
    fond: T.trait,
    trait: T.trait,
    largeur: e * 0.18,
  });
}
function trefle(c, t, graine, e) {
  foliole(c, compo(t, tourner(-62, 0.8)), graine + 1, e, 0.38);
  foliole(c, compo(t, tourner(62, 0.8)), graine + 2, e, 0.38);
  foliole(c, compo(t, tourner(0, 1)), graine + 3, e, 0.4);
}

// ── La fraise des bois ────────────────────────────────────────────────────
function fraise(c, t, graine, e, T = TON.fraise) {
  const corps = [
    ['M', 0, -0.42],
    ['C', 0.3, -0.58, 0.54, -0.34, 0.46, 0.02],
    ['C', 0.4, 0.32, 0.17, 0.62, 0, 0.66],
    ['C', -0.18, 0.62, -0.42, 0.32, -0.47, 0.02],
    ['C', -0.54, -0.34, -0.3, -0.58, 0, -0.42],
    ['Z'],
  ];
  encrer(c, [corps], t, T.trait, e);
  c.chemin(corps, t, { fond: T.base });
  c.chemin(
    [
      ['M', 0.2, -0.5],
      ['C', 0.48, -0.5, 0.54, -0.24, 0.46, 0.02],
      ['C', 0.4, 0.32, 0.17, 0.62, 0, 0.66],
      ['C', -0.1, 0.63, -0.2, 0.54, -0.28, 0.42],
      ['L', -0.02, 0.4],
      ['L', 0.16, 0.16],
      ['L', 0.2, -0.1],
      ['L', 0.32, -0.3],
      ['Z'],
    ],
    t,
    { fond: T.fond },
  );
  c.chemin(
    [
      ['M', -0.38, -0.28],
      ['L', -0.22, -0.4],
      ['L', -0.12, -0.24],
      ['L', -0.22, 0.02],
      ['L', -0.36, 0.16],
      ['L', -0.42, -0.05],
      ['Z'],
    ],
    t,
    { fond: T.clair },
  );
  c.chemin([['M', -0.33, -0.2], ['L', -0.24, -0.28], ['L', -0.2, -0.18], ['L', -0.3, -0.02], ['Z']], t, {
    fond: T.eclat,
  });
  for (const [x, y, s] of [
    [-0.06, -0.12, 1],
    [0.12, 0.1, 1],
    [-0.14, 0.2, 1],
    [0.3, -0.1, 0.8],
    [0.03, 0.4, 0.9],
    [-0.31, 0.25, 0.7],
    [0.27, 0.24, 0.7],
    [0.1, -0.28, 0.8],
  ]) {
    c.chemin(
      [
        ['M', x - 0.03 * s, y - 0.045 * s],
        ['L', x + 0.06 * s, y - 0.02 * s],
        ['L', x + 0.05 * s, y + 0.09 * s],
        ['L', x - 0.03 * s, y + 0.07 * s],
        ['Z'],
      ],
      t,
      { fond: T.grainOmbre },
    );
    c.chemin(
      [
        ['M', x, y - 0.06 * s],
        ['Q', x + 0.045 * s, y, x, y + 0.055 * s],
        ['Q', x - 0.045 * s, y, x, y - 0.06 * s],
        ['Z'],
      ],
      t,
      { fond: T.grain },
    );
  }
  const col = [];
  for (const [a, l] of [
    [-96, 0.42],
    [-52, 0.4],
    [0, 0.34],
    [50, 0.4],
    [94, 0.42],
  ])
    col.push(
      [['M', -0.1, 0], ['Q', -0.13, l * 0.5, 0.03, l], ['Q', 0.13, l * 0.5, 0.1, 0], ['Z']].map((p) =>
        appl(p, tourner(-a, 1, 0, -0.47)),
      ),
    );
  const tige = [
    ['M', -0.05, -0.45],
    ['Q', -0.05, -0.7, 0.05, -0.86],
    ['L', 0.14, -0.82],
    ['Q', 0.05, -0.66, 0.05, -0.45],
    ['Z'],
  ];
  encrer(c, [...col, tige], t, TON.feuille.trait, e * 0.8);
  c.chemin(tige, t, { fond: TON.feuille.base });
  col.forEach((p, i) => c.chemin(p, t, { fond: i > 2 ? TON.feuille.base : TON.feuille.clair }));
}
// Le bouton : une fleur encore fermée dans ses sépales.
function bouton(c, t, graine, e) {
  const p = [
    ['M', -0.3, 0],
    ['C', -0.5, -0.35, -0.28, -0.8, 0.02, -0.92],
    ['C', 0.3, -0.78, 0.48, -0.35, 0.3, 0],
    ['Z'],
  ];
  encrer(c, [p], t, TON.fleur.trait, e);
  c.chemin(p, t, { fond: '#ffffff' });
  c.chemin(
    [['M', 0.02, -0.9], ['C', 0.3, -0.78, 0.48, -0.35, 0.3, 0], ['L', 0.06, 0], ['L', 0.14, -0.45], ['Z']],
    t,
    { fond: TON.fleur.ombre },
  );
  const s = [
    [-0.3, -0.5],
    [0, -0.58],
    [0.3, -0.5],
  ].map(([x, y]) => [
    ['M', x * 0.9 - 0.17, 0.02],
    ['Q', x * 1.35 - 0.12, y * 0.5, x * 1.15, y],
    ['Q', x + 0.17, y * 0.5, x * 0.9 + 0.17, 0.02],
    ['Z'],
  ]);
  encrer(c, s, t, TON.feuille.trait, e * 0.8);
  s.forEach((q, i) => c.chemin(q, t, { fond: i === 2 ? TON.feuille.base : TON.feuille.clair }));
}

// ── La feuille de chêne : trois lobes ronds de chaque côté, le pied en 0,0 ──
function feuilleChene(c, t, e) {
  const T = TON.feuille;
  // Un côté ; l'autre est son reflet, un rien plus étroit.
  const bord = (s) => [
    ['M', 0, 0.02],
    ['Q', s * 0.05, -0.1, s * 0.1, -0.14],
    ['C', s * 0.3, -0.06, s * 0.36, -0.26, s * 0.17, -0.32],
    ['C', s * 0.4, -0.27, s * 0.5, -0.52, s * 0.21, -0.57],
    ['C', s * 0.4, -0.56, s * 0.42, -0.82, s * 0.15, -0.81],
    ['C', s * 0.17, -0.97, s * 0.06, -1.03, 0, -1.02],
    ['Z'],
  ];
  const g = bord(-1),
    d = bord(0.94);
  const lumG = t[0] * 0.6 + t[1] * 0.8 > 0,
    s = lumG ? -1 : 0.94;
  encrer(c, [g, d], t, T.trait, e);
  c.chemin(lumG ? d : g, t, { fond: T.base });
  c.chemin(lumG ? g : d, t, { fond: T.clair });
  const o = lumG ? 0.94 : -1;
  for (const [y, l] of [
    [-0.16, 0.2],
    [-0.38, 0.27],
    [-0.62, 0.22],
  ]) {
    c.chemin(
      [['M', 0, y + 0.08], ['L', o * l, y - 0.03], ['L', o * l * 0.75, y - 0.14], ['L', 0, y - 0.1], ['Z']],
      t,
      {
        fond: T.fond,
      },
    );
    c.chemin(
      [
        ['M', s * 0.03, y - 0.02],
        ['L', s * l, y - 0.06],
        ['L', s * l * 0.8, y - 0.15],
        ['L', s * 0.03, y - 0.12],
        ['Z'],
      ],
      t,
      {
        fond: T.eclat,
      },
    );
  }
  c.chemin([['M', -0.025, 0], ['L', 0.025, 0], ['L', 0, -0.93], ['Z']], t, {
    fond: T.trait,
    trait: T.trait,
    largeur: e * 0.16,
  });
}

// ── Le gland : la tête en bas, sa cupule écaillée en haut ─────────────────
function gland(c, t, e) {
  const T = TON.gland;
  const noix = [
    ['M', -0.4, -0.05],
    ['C', -0.46, 0.4, -0.26, 0.78, 0, 0.94],
    ['C', 0.26, 0.78, 0.46, 0.4, 0.4, -0.05],
    ['Z'],
  ];
  const cupule = [
    ['M', -0.53, 0.06],
    ['C', -0.6, -0.36, -0.3, -0.58, 0, -0.58],
    ['C', 0.3, -0.58, 0.6, -0.36, 0.53, 0.06],
    ['Q', 0, 0.24, -0.53, 0.06],
    ['Z'],
  ];
  const queue = [
    ['M', -0.07, -0.5],
    ['Q', -0.06, -0.76, 0.06, -0.9],
    ['L', 0.17, -0.84],
    ['Q', 0.07, -0.7, 0.08, -0.5],
    ['Z'],
  ];
  encrer(c, [noix, cupule, queue], t, T.trait, e);
  c.chemin(noix, t, { fond: T.base });
  c.chemin(
    [['M', 0.1, 0.05], ['L', 0.4, -0.05], ['C', 0.46, 0.4, 0.26, 0.78, 0, 0.94], ['L', 0.16, 0.5], ['Z']],
    t,
    { fond: T.fond },
  );
  c.chemin([['M', -0.3, 0.2], ['L', -0.15, 0.22], ['L', -0.12, 0.5], ['L', -0.2, 0.58], ['Z']], t, {
    fond: T.eclat,
  });
  c.chemin(queue, t, { fond: T.cupule });
  c.chemin(cupule, t, { fond: T.cupule });
  c.chemin(
    [
      ['M', 0.12, -0.57],
      ['C', 0.36, -0.54, 0.6, -0.34, 0.53, 0.06],
      ['Q', 0.36, 0.13, 0.14, 0.15],
      ['L', 0.24, -0.16],
      ['Z'],
    ],
    t,
    { fond: T.cupuleOmbre },
  );
  for (const [x, y] of [
    [-0.3, -0.3],
    [-0.04, -0.4],
    [-0.38, -0.06],
    [-0.12, -0.16],
    [0.14, -0.26],
    [0.1, 0.03],
    [0.34, -0.06],
  ])
    c.chemin([['M', x - 0.1, y], ['Q', x, y - 0.13, x + 0.1, y], ['Q', x, y + 0.06, x - 0.1, y], ['Z']], t, {
      fond: x > 0.1 ? T.cupule : T.cupuleClair,
    });
}

module.exports = { TON, fleur, foliole, trefle, fraise, bouton, feuilleChene, gland };

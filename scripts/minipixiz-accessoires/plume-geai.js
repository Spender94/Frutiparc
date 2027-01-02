'use strict';
/*
 * LA PLUME DE GEAI BLEU — le deuxième accessoire des fées (401).
 *
 * Une grande plume azur barrée de noir, au bout blanc ; une petite, duveteuse,
 * derrière elle ; et au pied, pour cacher la tige et tenir le tout, deux
 * feuilles de chêne et un gland — l'arbre du geai, qui y cache ses glands.
 *
 * La plume n'est pas un dessin qu'on tourne : elle POUSSE le long d'une courbe.
 * Chaque visage dit la sienne (PORT) — où elle sort des cheveux, par où elle
 * passe, où elle finit — et les barbes, les barres et les ombres suivent.
 */
const { Calque, compo, tourner, encrer, ruban, hasard, TRAIT } = require('./trait.js');
const { TON, feuilleChene, gland } = require('./matieres.js');
const POSES = require('./poses.js');

const AZUR = {
  trait: '#0e1b45',
  base: '#38a0fb',
  clair: '#83d0ff',
  eclat: '#e2f7ff',
  fond: '#2474de',
  creux: '#1a56b4',
  barre: '#15245a',
  blanc: '#ffffff',
  blancOmbre: '#cddcf0',
  tige: { trait: '#3b4a78', base: '#efe6cf', clair: '#ffffff' },
};
// La petite : le gris rosé du ventre de l'oiseau, avec un bout d'ardoise.
const GRIS = {
  ...AZUR,
  trait: '#33405f',
  base: '#dfe8f6',
  clair: '#ffffff',
  eclat: '#ffffff',
  fond: '#a9b9d6',
  creux: '#8a9cbf',
  barre: '#4c6ea8',
  blanc: '#5b8fd8',
  blancOmbre: '#3b66ad',
};
const DUVET = { trait: '#4a5a80', base: '#f4f8ff', ombre: '#b4c3dd' };

// ── La ligne : une courbe, parcourue à vitesse constante ──────────────────
function ligne([a, b, c]) {
  const en = (t) => [
    (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0],
    (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1],
  ];
  const cumul = [0];
  let avant = a;
  for (let i = 1; i <= 80; i++) {
    const p = en(i / 80);
    cumul.push(cumul[i - 1] + Math.hypot(p[0] - avant[0], p[1] - avant[1]));
    avant = p;
  }
  const longueur = cumul[80];
  const point = (k) => {
    if (k <= 0 || k >= 1) {
      // Au-delà des bouts : tout droit.
      const u = k <= 0 ? [b[0] - a[0], b[1] - a[1]] : [c[0] - b[0], c[1] - b[1]],
        l = Math.hypot(u[0], u[1]) || 1,
        d = (k <= 0 ? k : k - 1) * longueur,
        o = k <= 0 ? a : c;
      return [o[0] + (u[0] / l) * d, o[1] + (u[1] / l) * d];
    }
    const but = k * longueur;
    let i = 1;
    while (cumul[i] < but) i++;
    return en((i - 1 + (but - cumul[i - 1]) / (cumul[i] - cumul[i - 1])) / 80);
  };
  const normale = (k) => {
    const p = point(Math.max(0, k - 0.01)),
      q = point(Math.min(1, k + 0.01)),
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  };
  return { point, normale, longueur };
}

/*
 * UNE PLUME. `large` : la demi-largeur de l'étendard ; `barres` : où tombent
 * les barres ; `fentes` : où les barbes se séparent (jamais sur une barre) ;
 * `bout` : où commence la pointe blanche.
 */
const NUL = [1, 0, 0, 1, 0, 0];
const lisse = (pts) => {
  // Une ligne douce par les milieux : deux fois moins de points, et pas de facettes.
  const d = [['M', pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length - 1; i++) {
    if (pts[i].vif) d.push(['L', pts[i][0], pts[i][1]]);
    else if (pts[i + 1].vif) d.push(['Q', pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
    else
      d.push(['Q', pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
  }
  const f = pts[pts.length - 1];
  d.push(['L', f[0], f[1]]);
  return d;
};
function plume(c, courbe, o) {
  const T = o.tons || AZUR,
    L = ligne(courbe),
    e = o.trait || TRAIT,
    debut = o.debut === undefined ? 0.2 : o.debut,
    pente = o.pente || 0.13,
    bout = o.bout || 0.86;
  const galbe = (k) => {
    const q = Math.max(0, Math.min(1, (k - debut) / (1 - debut)));
    return (Math.pow(q, 0.5) * Math.pow(1 - Math.pow(q, 5), 0.62)) / 0.78;
  };
  // Un point de l'étendard : la barbe qui part de la tige en `k`, suivie
  // jusqu'à `s` (0 : la tige, ±1 : le bord). Elle file vers la pointe.
  const sur = (k, s) => {
    const a = Math.abs(s),
      q = Math.min(1, k + pente * Math.pow(a, 1.25)),
      p = L.point(q),
      n = L.normale(q),
      w = o.large * galbe(q) * (s > 0 ? 1.08 : 0.92) * s;
    return [p[0] + n[0] * w, p[1] + n[1] * w];
  };
  // Le côté qui prend la lumière (elle vient d'en haut à gauche).
  const m = L.normale(0.6),
    jour = m[0] * -0.6 + m[1] * -0.8 > 0 ? 1 : -1;

  const cote = (s) => {
    const pts = [],
      fentes = (o.fentes || []).filter((f) => f[1] === s * jour).map((f) => f[0]),
      tige = [];
    // Le bord, serré vers la pointe : c'est là qu'il tourne.
    const n = o.pas || 20,
      au = (i) => debut - pente + (1 - debut) * (1 - Math.pow(1 - i / n, 1.7));
    for (let i = 0; i <= n; i++) {
      const k = au(i),
        f = fentes.find((q) => q >= (au(i - 1) + k) / 2 && q < (k + au(i + 1)) / 2);
      if (f !== undefined) {
        const a = sur(f - 0.012, s),
          b = sur(f - 0.004, s * 0.4),
          d = sur(f + 0.03, s * 1.02);
        for (const p of [a, b, d]) p.vif = true;
        pts.push(a, b, d);
      } else pts.push(sur(k, s));
    }
    for (let i = 8; i >= 0; i--) tige.push(L.point(debut + ((1 - debut) * i) / 8));
    for (const p of tige) p.vif = true;
    return [...lisse([...pts, ...tige]), ['Z']];
  };
  // Une bande entre deux barbes, de `s1` à `s2` ; elle peut s'ouvrir vers le bord.
  const bande = (s, k1, k2, s1, s2, ouvre = 0) => {
    const g = [],
      d = [];
    for (let i = 0; i <= 4; i++) {
      const a = i / 4,
        q = (s1 + (s2 - s1) * a) * s;
      g.push(sur(k1 - ouvre * a, q));
      d.push(sur(k2 + ouvre * a, q));
    }
    // Le long du bord, elle en suit la courbe.
    for (let i = 1; i < 8; i++) g.push(sur(k1 - ouvre + ((k2 - k1 + 2 * ouvre) * i) / 8, s2 * s));
    return [...[...g, ...d.reverse()].map((p, i) => [i ? 'L' : 'M', p[0], p[1]]), ['Z']];
  };

  // Le duvet du pied : des mèches rondes, de part et d'autre de la tige.
  if (o.duvet) {
    const h = hasard(o.graine || 1),
      flocons = [];
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1,
        k = debut - 0.1 + i * 0.021,
        p = L.point(k),
        n = L.normale(k),
        t = [n[1], -n[0]],
        l = o.duvet * (0.85 + h() * 0.45),
        u = 0.55 + h() * 0.5,
        v = [n[0] * s * l + t[0] * l * u, n[1] * s * l + t[1] * l * u],
        g = [-v[1] * 0.3, v[0] * 0.3];
      flocons.push([
        ['M', p[0], p[1]],
        ['Q', p[0] + v[0] * 0.45 + g[0], p[1] + v[1] * 0.45 + g[1], p[0] + v[0], p[1] + v[1]],
        ['Q', p[0] + v[0] * 0.6 - g[0], p[1] + v[1] * 0.6 - g[1], p[0], p[1]],
        ['Z'],
      ]);
    }
    encrer(c, flocons, NUL, DUVET.trait, e * 0.8);
    flocons.forEach((f, i) =>
      c.chemin(f, NUL, { fond: (i % 2 ? 1 : -1) === jour ? DUVET.base : DUVET.ombre }),
    );
  }

  const clair = cote(jour),
    sombre = cote(-jour);
  encrer(c, [clair, sombre], NUL, T.trait, e);
  c.chemin(sombre, NUL, { fond: T.fond });
  c.chemin(clair, NUL, { fond: T.base });
  const barres = o.barres || [];
  // Entre deux barres, l'azur s'éclaircit vers la pointe.
  barres.forEach((b, i) => {
    const suite = i + 1 < barres.length ? barres[i + 1] : bout,
      l = suite - b;
    c.chemin(bande(jour, b + l * 0.28, b + l * 0.62, 0.16, 0.97), NUL, { fond: T.clair });
    if (i % 2 === 0) c.chemin(bande(jour, b + l * 0.34, b + l * 0.5, 0.45, 0.86), NUL, { fond: T.eclat });
    c.chemin(bande(-jour, b + l * 0.3, b + l * 0.66, 0.3, 0.97), NUL, { fond: T.base });
    c.chemin(bande(-jour, b - l * 0.3, b, 0.05, 0.6), NUL, { fond: T.creux });
  });
  // La pointe blanche, et le trait d'encre qui la borde.
  c.chemin(bande(jour, bout - pente * 0.2, 1, 0, 1), NUL, { fond: T.blanc });
  c.chemin(bande(-jour, bout - pente * 0.2, 1, 0, 1), NUL, { fond: T.blancOmbre });
  const ep = o.barre || 0.014;
  for (const s of [jour, -jour]) {
    for (const b of barres)
      c.chemin(bande(s, b - ep * 0.5, b + ep * 0.5, 0.1, 1, ep * 0.75), NUL, { fond: T.barre });
    c.chemin(bande(s, bout - pente * 0.2 - ep * 2.6, bout - pente * 0.2, 0.02, 1, ep * 0.5), NUL, {
      fond: T.barre,
    });
  }
  // La tige : ivoire, qui s'affine.
  const pts = [];
  for (let i = 0; i <= 18; i++) pts.push(L.point(-0.02 + (0.97 * i) / 18));
  ruban(c, pts, (k) => (o.tige || 1.5) * (1 - 0.82 * k), T.tige, e * 0.5);
}

const BARRES = [0.3, 0.405, 0.51, 0.615, 0.72];
const FENTES = [
  [0.49, 1],
  [0.7, -1],
  [0.81, 1],
];
const grande = (c, courbe, large, plus) =>
  plume(c, courbe, { large, barres: BARRES, fentes: FENTES, duvet: large * 0.95, graine: 3, ...plus });
const petite = (c, courbe, large, plus) =>
  plume(c, courbe, {
    large,
    tons: GRIS,
    debut: 0.16,
    bout: 0.8,
    barres: [0.34, 0.56],
    fentes: [[0.46, -1]],
    barre: 0.02,
    tige: 1,
    ...plus,
  });

// L'agrafe : deux feuilles de chêne et un gland, posés sur la tige.
function agrafe(c, [x, y], tour, t, e) {
  const ici = compo([1, 0, 0, 1, x, y], tourner(tour));
  feuilleChene(c, compo(ici, tourner(-72, t * 1.12, -0.1 * t, 0.1 * t)), e);
  feuilleChene(c, compo(ici, tourner(64, t, 0.1 * t, 0.1 * t)), e);
  gland(c, compo(ici, tourner(-14, t * 0.62, 0, 0)), e);
}

/*
 * COMMENT CHACUNE LA PORTE. `courbe` : le pied, le tirant, la pointe de la
 * grande plume ; `petite` : ceux de la petite ; `agrafe` : [angle, taille].
 * Glissée au-dessus de l'oreille, et jamais trop au bord : le médaillon du sac
 * est rond, il en mangerait la pointe. La deuxième a déjà sa pâquerette : la
 * plume y pend, le long de la mèche.
 */
const PORT = [
  {
    courbe: [
      [36, 38],
      [21, 25],
      [25, 4],
    ],
    petite: [
      [36, 37],
      [21, 31],
      [13, 17],
    ],
    agrafe: [-28, 9],
  },
  {
    courbe: [
      [67, 27],
      [86, 34],
      [76, 69],
    ],
    petite: [
      [67, 27],
      [88, 29],
      [89, 50],
    ],
    agrafe: [120, 8.5],
  },
  {
    courbe: [
      [74, 39],
      [85, 24],
      [75, 4],
    ],
    petite: [
      [74, 38],
      [89, 32],
      [92, 15],
    ],
    agrafe: [14, 9],
  },
  {
    courbe: [
      [62, 39],
      [53, 22],
      [66, 4],
    ],
    petite: [
      [62, 38],
      [50, 30],
      [45, 15],
    ],
    agrafe: [-16, 9],
  },
  {
    courbe: [
      [33, 41],
      [18, 26],
      [27, 4],
    ],
    petite: [
      [33, 40],
      [17, 34],
      [11, 19],
    ],
    agrafe: [-24, 9],
  },
  {
    courbe: [
      [74, 39],
      [87, 24],
      [76, 4],
    ],
    petite: [
      [74, 38],
      [90, 32],
      [93, 16],
    ],
    agrafe: [18, 9],
  },
];
// Rien ne repasse par-dessus : l'agrafe se pose SUR les cheveux.
const poses = POSES.map((p, i) => ({ ...p, meches: [], ...PORT[i] }));

function composer(pose) {
  const c = new Calque();
  petite(c, pose.petite, 3.85);
  grande(c, pose.courbe, 6.2);
  agrafe(c, pose.courbe[0], pose.agrafe[0], pose.agrafe[1], TRAIT);
  return c;
}

/*
 * EN VOL, dans le repère de la tête (couronne-fraises.js dit pourquoi) : la
 * grande plume seule, deux barres fines, et deux feuilles à son pied. Elle dépasse
 * franchement de la chevelure — à cette taille, c'est la silhouette qui parle.
 */
function enVol() {
  const c = new Calque(3),
    e = 0.2;
  plume(
    c,
    [
      [1.75, -0.7],
      [3.5, -2.6],
      [2.5, -5.9],
    ],
    {
      large: 1.12,
      trait: e,
      pas: 12,
      debut: 0.14,
      bout: 0.79,
      barres: [0.36, 0.58],
      barre: 0.032,
      tige: 0.3,
    },
  );
  for (const [tour, t, ton] of [
    [-78, 1.15, 'base'],
    [40, 1.1, 'clair'],
  ]) {
    const T = compo([1, 0, 0, 1, 1.75, -0.75], tourner(tour, t)),
      d = [['M', 0, 0.14], ['Q', -0.66, -0.42, 0, -1.1], ['Q', 0.66, -0.42, 0, 0.14], ['Z']];
    encrer(c, [d], T, TON.feuille.trait, e);
    c.chemin(d, T, { fond: TON.feuille[ton] });
  }
  return c;
}

// L'ICÔNE du sac : les deux plumes et leur agrafe, en grand.
function icone() {
  const c = new Calque(),
    e = 1.5;
  petite(
    c,
    [
      [-14, 22],
      [-34, 6],
      [-31, -24],
    ],
    8.2,
    { trait: e, tige: 2.2 },
  );
  grande(
    c,
    [
      [-14, 22],
      [-20, -14],
      [22, -42],
    ],
    13,
    { trait: e, tige: 3.2 },
  );
  agrafe(c, [-14, 23], 12, 19, e);
  return c;
}

module.exports = { type: 401, poses, composer, enVol, icone };

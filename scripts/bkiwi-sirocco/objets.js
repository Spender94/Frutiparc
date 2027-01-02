'use strict';
/*
 * SIROCCO — LES DÉCORS INÉDITS, modelés à l'atelier (atelier.js).
 *
 * Motion-Twin n'a jamais dessiné le désert : la planche du circuit est faite
 * d'objets pris aux autres univers (planche.js). Ceux d'ici sont neufs. Ils
 * suivent la règle des planches d'origine, où un kart passe entre des jouets et
 * des fruits plus grands que lui — sur la plage de Mistral kiwi, un enfant a
 * laissé son seau et sa pelle. Ici, c'est UN EXPLORATEUR qui est passé : on
 * trouve sa boussole, puis son chapeau, sa gourde (une rondelle de kiwi), et le
 * quartier de pastèque qu'il n'a pas fini. Autour, ce qui pousse et vit au
 * désert ; le cactus, lui, était déjà sur teaserDesert.jpg.
 *
 * Chaque fonction rend un objet à peindre ; les variantes (taille, fleurs,
 * sens) sont des paramètres, et tout est tiré de graines : deux passages
 * donnent la même image.
 */
const A = require('./atelier');
const { Objet, rampe, hasard, mel, borne, lisse, bruit, norm } = A;
const PI = Math.PI,
  TAU = 2 * PI;
const uni =
  (r) =>
  ({ t }) =>
    r(t);
const VERT = rampe('#2c5418', '#5f9a34', '#a9d05c', '#f0f8b4'),
  VERTF = rampe('#21430f', '#467a24', '#7fb043', '#d4ea90');
const SOLEIL = rampe('#c2660c', '#f4b32a', '#ffe070', '#fffbd4');
const ROSE = rampe('#96205c', '#e0528f', '#ff9fc0', '#fff0f4'),
  JAUNE = rampe('#b86d06', '#f0b21c', '#ffe060', '#fffbd0');
const sableAu =
  (y0, pente, bosses = 3, maxi = 99) =>
  (x, y) =>
    Math.min(maxi, (y - y0) * pente + bosses * (bruit(x * 0.2 + 3, y * 0.2) + 0.5 * bruit(x * 0.55, y * 0.55 + 9) - 0.75));
const EPINE = rampe('#b08a4e', '#eed7a0', '#fff6d8', '#ffffff');

function fleur(
  ob,
  c,
  ax,
  r,
  petale,
  coeur,
  rangs = [
    [10, 1, 0.5],
    [8, 0.68, 0.95],
  ],
) {
  const z = norm(ax),
    x = norm(Math.abs(z[0]) > 0.8 ? [z[2], 0, -z[0]] : [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]]),
    y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  rangs.forEach(([n, l, leve], k) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + k * 0.4,
        d = [0, 1, 2].map((q) => x[q] * Math.cos(a) + y[q] * Math.sin(a)),
        t = [0, 1, 2].map((q) => -x[q] * Math.sin(a) + y[q] * Math.cos(a));
      ob.surface(
        8,
        6,
        (u, v) => {
          const w = (v - 0.5) * 2,
            lar = r * 0.34 * l * Math.pow(Math.sin(PI * Math.pow(u, 0.72) * 0.94 + 0.06), 0.8),
            av = r * l * u,
            h = r * (leve * u * 0.75 - 0.35 * u * u) + Math.abs(w) * lar * 0.35;
          return [0, 1, 2].map((q) => c[q] + d[q] * av + t[q] * w * lar + z[q] * h);
        },
        petale,
        { double: true },
      );
    }
  });
  ob.ovale(
    [0, 1, 2].map((q) => c[q] + z[q] * r * 0.16),
    x.map((q) => q * r * 0.22),
    y.map((q) => q * r * 0.22),
    z.map((q) => q * r * 0.16),
    coeur,
    8,
  );
}

function cactusBoule({ R = 38, cotes = 17, fleurs = 4, graine = 3, aplat = 0.86, jaune = false } = {}) {
  const ob = new Objet(),
    h = hasard(graine);
  const c0 = [0, 0, R * 0.42];
  const cote = (f) => Math.pow(Math.abs(Math.cos((f * cotes) / 2)), 0.75); // 1 sur la crête
  const f = (th, ph) => {
    const s = Math.sin(th),
      k = 1 + (cote(ph) - 0.55) * 0.2 * Math.pow(s, 0.8),
      creux = 1 - 0.2 * Math.exp(-th * th * 9);
    const r = R * k * creux;
    return [c0[0] + r * s * Math.cos(ph), c0[1] + r * s * Math.sin(ph), c0[2] + R * aplat * creux * Math.cos(th) * (0.96 + 0.04 * k)];
  };
  const peau = ob.matiere({
    peau: ({ t, v }) => {
      const k = cote(v * TAU);
      return mel(VERTF(t * (0.55 + 0.45 * k)), VERT(t + 0.08 * k), lisse(0.2, 0.85, k));
    },
    arete: 0.1,
    trait: '#25330f',
  });
  ob.surface(40, cotes * 14, (u, v) => f(u * 2.1 + 0.001, v * TAU), peau);
  const ep = ob.matiere({ peau: uni(EPINE), trait: '#7d5a2a', brosse: 0, arete: 0, fondu: true, saut: 99, sansOmbre: true, sansTrait: true });
  const laine = ob.matiere({ peau: uni(rampe('#a98c52', '#e6d29a', '#fff4d0', '#ffffff')), brosse: 0, fondu: true, saut: 99, trait: '#7d5a2a' });
  for (let i = 0; i < cotes; i++)
    for (let k = 0; k < 6; k++) {
      const ph = ((i * 2) / cotes) * PI,
        th = 0.36 + k * 0.27 + (i % 2) * 0.1;
      if (th > 1.75) continue;
      const p = f(th, ph),
        n = norm([p[0] - c0[0], p[1] - c0[1], (p[2] - c0[2]) / aplat]);
      ob.ovale(p, [(1.15 * R) / 38, 0, 0], [0, (1.15 * R) / 38, 0], [0, 0, 0.9], laine, 5);
      for (let j = 0; j < 5; j++) {
        const a = (j * TAU) / 5 + h() * 0.7,
          e1 = norm([-n[1], n[0], 0.001]),
          e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]],
          lg = (R * 0.13 + 1.6) * (0.8 + h() * 0.5),
          d = [0, 1, 2].map((q) => n[q] * 0.62 + (e1[q] * Math.cos(a) + e2[q] * Math.sin(a)) * 0.9);
        ob.tube(
          [
            [...p, 0.42],
            [p[0] + d[0] * lg, p[1] + d[1] * lg, p[2] + d[2] * lg, 0.12],
          ],
          ep,
          4,
        );
      }
    }
  if (fleurs) {
    const pet = ob.matiere({
        peau: ({ t, u }) => (jaune ? mel(SOLEIL(t * 0.8), SOLEIL(t + 0.16), u) : mel(ROSE(t * 0.85), ROSE(t + 0.14), u)),
        trait: jaune ? '#8a4a08' : '#7c1a48',
        saut: 1.1,
        brosse: 0.05,
      }),
      co = ob.matiere({ peau: uni(JAUNE), trait: '#8a5205' });
    for (let i = 0; i < fleurs; i++) {
      const a = -0.5 + (i * TAU) / fleurs + h() * 0.3,
        d = fleurs === 1 ? 0 : 0.3;
      const p = f(d, a),
        r = R * (fleurs === 1 ? 0.5 : 0.31) * (0.9 + h() * 0.25);
      fleur(ob, [p[0], p[1], p[2] + 1], [Math.cos(a) * d * 1.3, Math.sin(a) * d * 1.3, 1], r, pet, co);
    }
  }
  ob.sable = sableAu(R * 0.4, 0.14, 5);
  ob.grains = 1.1;
  return ob;
}

// La boussole : un boîtier de laiton, une rose des vents, et le verre des bulles.
function boussole({ R = 33 } = {}) {
  const ob = new Objet(),
    LAITON = rampe('#7a4712', '#d6982f', '#fbd873', '#fffbe0');
  const la = ob.matiere({ peau: uni(LAITON), brillant: [20, 1], arete: 0.45, brosse: 0.02, trait: '#4a2a0c' });
  const h = 9,
    prof = [
      [R * 0.97, 0],
      [R * 1.0, 2],
    ];
  for (let i = 0; i <= 10; i++) {
    const a = (PI * i) / 10;
    prof.push([R * 0.9 + Math.cos(a) * R * 0.11, h - 4 + Math.sin(a) * 5.2]);
  }
  const ligne = (t) => {
    const k = Math.min(prof.length - 2, Math.floor(t * (prof.length - 1))),
      s = t * (prof.length - 1) - k;
    return [A.mix(prof[k][0], prof[k + 1][0], s), A.mix(prof[k][1], prof[k + 1][1], s)];
  };
  const penche = (p) => {
    const a = 0.16,
      y = p[1] * Math.cos(a) + p[2] * Math.sin(a) * 0,
      z = p[2] - p[1] * Math.sin(a);
    return [p[0], y, z + 1.5];
  };
  ob.surface(
    56,
    96,
    (u, v) => {
      const [r, z] = ligne(u),
        a = -v * TAU;
      return penche([r * Math.cos(a), r * Math.sin(a), z]);
    },
    la,
    { envers: true, double: true },
  );
  const CREME = rampe('#8f6f3c', '#e3c98c', '#f4e3b4', '#fff6da'),
    ROUGE = rampe('#7d1512', '#d83a28', '#ff8a66', '#ffe0d0'),
    BLEU = rampe('#1b3a52', '#3d7ba0', '#8cc6de', '#f0fbff');
  const r0 = R * 0.82;
  const cad = ob.matiere({
    brosse: 0.04,
    trait: '#4a2a0c',
    peau: ({ t, p }) => {
      const x = p[0],
        y = p[1] / Math.cos(0.16),
        r = Math.hypot(x, y) / r0,
        a = Math.atan2(x, -y);
      let c = CREME(t);
      const dent = (k, lo, la2) => {
        const q = Math.round(a / (TAU / k)) * (TAU / k),
          d = Math.abs(a - q) * r;
        return r < lo && d < la2 * (1 - r / lo) * 1.1 && r > 0.02 ? (a - q > 0 ? 2 : 1) : 0;
      };
      const g = Math.abs(((((a / (TAU / 32)) % 1) + 1.5) % 1) - 0.5) * (TAU / 32) * r * r0;
      if (r > 0.84 && r < 0.95 && g < 0.5) c = mel(c, [96, 62, 30], 0.75);
      if (Math.abs(r - 0.8) < 0.022) c = mel(c, [150, 104, 50], 0.7);
      const d2 = dent(8, 0.56, 0.3);
      if (d2) c = d2 === 1 ? LAITON(t * 0.62) : LAITON(t * 0.95);
      const q = Math.round(a / (PI / 2)) * (PI / 2),
        d4 = Math.abs(a - q) * r,
        lo = 0.78;
      if (r < lo && d4 < 0.34 * (1 - r / lo)) c = a - q > 0 ? BLEU(t * 0.55) : BLEU(t);
      return c;
    },
  });
  ob.surface(
    20,
    64,
    (u, v) => {
      const a = -v * TAU;
      return penche([u * r0 * Math.cos(a), u * r0 * Math.sin(a), h - 3]);
    },
    cad,
    { envers: true },
  );
  const ro = ob.matiere({ peau: uni(ROUGE), trait: '#5c0f0c', arete: 0.5 }),
    gr = ob.matiere({ peau: uni(rampe('#5b5a66', '#b5b4c2', '#f0f0fa', '#ffffff')), trait: '#33323c', arete: 0.5 });
  const an = -PI / 2 + 0.62;
  for (const [s, m] of [
    [1, ro],
    [-1, gr],
  ])
    for (const c of [1, -1])
      ob.surface(
        6,
        2,
        (u, v) => {
          const w = (1 - u) * 4.2 * v * c,
            d = u * r0 * 0.74 * s;
          return penche([Math.cos(an) * d - Math.sin(an) * w, Math.sin(an) * d + Math.cos(an) * w, h - 0.6 + (1 - v) * 1.4 * (1 - u)]);
        },
        m,
        { double: true },
      );
  ob.ovale(penche([0, 0, h]), [2.6, 0, 0], [0, 2.6, 0], [0, 0, 1.6], la, 8);
  // la bélière, l'anneau
  ob.ovale(penche([0, -R - 2, 5]), [4.6, 0, 0], [0, 4, 0], [0, 0, 4], la, 10);
  const an2 = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * TAU;
    an2.push([Math.sin(a) * 8.5, -R - 13.5 + Math.cos(a) * 8.5, 5 + Math.cos(a) * 1.4, 1.7]);
  }
  ob.tube(an2, la, 10);
  ob.sable = (x, y) => (y * 0.8 - x * 0.6 - 25) * 0.8 + 5 * (bruit(x * 0.2 + 3, y * 0.2) - 0.5) + 2 * bruit(x * 0.6, y * 0.6);
  // le verre : les mêmes éclats que les bulles de Green Hill
  ob.verre = [
    [-R * 0.36, -R * 0.44, 8.6, 6.2, -0.7, 0.95],
    [R * 0.02, -R * 0.62, 2.7, 2.4, 0, 0.95],
    [R * 0.46, R * 0.3, 4.2, 5.4, 0.7, 0.85],
  ];
  ob.verreZ = penche([0, 0, h])[2];
  return ob;
}

// La gourde-kiwi : une gourde d'explorateur, en rondelle de kiwi.
function gourde({ R = 36 } = {}) {
  const ob = new Objet();
  const PEAU = rampe('#4c2f12', '#8f6230', '#c79a5c', '#f6dcae'),
    CHAIR = rampe('#3f7a10', '#84c52c', '#c6ec6a', '#f8ffd8'),
    COEUR = rampe('#a9a85a', '#eef0b0', '#fffee0', '#ffffff');
  const incl = -0.3,
    poser = (x, y, z) => [x, y * Math.cos(incl) - z * Math.sin(incl) * 0.2, z + y * Math.sin(incl) * 0.55 + 7];
  const flanc = ob.matiere({ peau: ({ t, u, v }) => PEAU(t + 0.16 * (bruit(v * 160, u * 60) - 0.5)), brosse: 0.14, trait: '#3a2210' });
  const face = ob.matiere({
    brillant: [18, 0.5],
    trait: '#3a2210',
    peau: ({ t, p, u, v }) => {
      const r = u,
        a = v * TAU,
        fibres = bruit(a * 9, r * 2.2) - 0.5;
      let c = CHAIR(t + 0.2 * fibres * lisse(0.25, 0.5, r));
      c = mel(c, CHAIR(t * 0.6), lisse(0.84, 0.99, r) * 0.7);
      c = mel(COEUR(t), c, lisse(0.2, 0.36, r + 0.05 * Math.sin(a * 5) + 0.06 * fibres));
      const k = 22,
        q = Math.round(a / (TAU / k)),
        dec = (q % 2) * 0.09,
        da = (a - (q * TAU) / k) * r * R,
        dr = (r - 0.5 - dec) * R;
      if ((da / 1.15) ** 2 + (dr / 2.3) ** 2 < 1) c = da < -0.3 && dr < 0 ? [96, 84, 60] : [34, 26, 12];
      return c;
    },
  });
  const ep = 13;
  ob.surface(
    16,
    72,
    (u, v) => {
      const a = -v * TAU,
        r = u * R * 0.9;
      return poser(r * Math.cos(a), r * Math.sin(a), ep + 2.6 * (1 - u * u));
    },
    face,
    { envers: true },
  );
  ob.surface(
    18,
    72,
    (u, v) => {
      const a = -v * TAU,
        b = (u - 0.5) * PI * 1.1,
        r = R * 0.88 + Math.cos(b) * R * 0.13;
      return poser(r * Math.cos(a), r * Math.sin(a), Math.sin(b) * ep);
    },
    flanc,
    { double: true },
  );
  const METAL = rampe('#57606e', '#a9b4c2', '#e6eef6', '#ffffff'),
    me = ob.matiere({ peau: uni(METAL), brillant: [22, 0.9], trait: '#30343c', arete: 0.4 }),
    OR = ob.matiere({ peau: uni(rampe('#8a3a10', '#e8792a', '#ffb86a', '#fff2dc')), brillant: [20, 0.7], trait: '#5a2408' });
  const ax = norm([0.55, -0.83, 0]),
    pt = (d, z) => {
      const q = poser(ax[0] * d, ax[1] * d, z);
      return q;
    };
  const cyl = (d0, d1, r0, r1, m) =>
    ob.tube(
      [
        [...pt(d0, 1), r0],
        [...pt(d1, 1), r1],
      ],
      m,
      20,
    );
  cyl(R * 0.96, R * 1.2, 7.4, 6.6, me);
  cyl(R * 1.18, R * 1.5, 8.4, 7.6, OR);
  {
    const e = pt(R * 1.5, 1);
    ob.ovale(
      e,
      ax.map((q) => q * 2.2),
      [-ax[1] * 7.6, ax[0] * 7.6, 0],
      [0, 0, 7.6],
      OR,
      12,
    );
  }
  // la sangle, tombée dans le sable
  const CUIR = rampe('#421a0c', '#7e3319', '#a9502b', '#e29a6c'),
    cuir = ob.matiere({
      trait: '#3a150a',
      brosse: 0.05,
      peau: ({ t, u, v }) => {
        const pt2 = Math.abs(v - 0.5) > 0.3 && Math.abs(v - 0.5) < 0.4 && (u * 44) % 1 < 0.55;
        return pt2 ? [232, 190, 130] : CUIR(t * 0.9);
      },
    });
  const ruban = (pts, l) => {
    const n = pts.length - 1,
      cat = (t) => {
        const k = Math.min(n - 1, Math.floor(t * n)),
          q = t * n - k,
          g = (i) => pts[borne(i, 0, n)];
        return [0, 1, 2].map((c) => {
          const a = g(k - 1)[c],
            b = g(k)[c],
            d = g(k + 1)[c],
            e = g(k + 2)[c];
          return 0.5 * (2 * b + (d - a) * q + (2 * a - 5 * b + 4 * d - e) * q * q + (3 * b - a - 3 * d + e) * q * q * q);
        });
      };
    ob.surface(
      n * 8,
      6,
      (u, v) => {
        const p = cat(u),
          a = cat(Math.min(1, u + 0.01)),
          b = cat(Math.max(0, u - 0.01)),
          t = norm([a[0] - b[0], a[1] - b[1], 0]),
          w = (v - 0.5) * l;
        return [p[0] - t[1] * w, p[1] + t[0] * w, p[2] + 1.1 * (1 - 4 * (v - 0.5) * (v - 0.5))];
      },
      cuir,
      { double: true },
    );
  };
  ruban(
    [
      [R * 0.9, -R * 0.1, 8],
      [R * 1.28, R * 0.02, 4],
      [R * 1.52, R * 0.42, 1.6],
      [R * 1.34, R * 0.95, 1.5],
      [R * 0.8, R * 1.28, 1.6],
      [R * 0.1, R * 1.42, 1.4],
      [-R * 0.6, R * 1.46, 1.3],
      [-R * 1.2, R * 1.2, 1.5],
      [-R * 1.42, R * 0.66, 1.6],
      [-R * 1.24, R * 0.2, 4],
      [-R * 0.9, R * 0.06, 8],
    ],
    6.4,
  );
  ob.sable = (x, y) =>
    Math.hypot(x, y) < R * 1.06
      ? (y * 0.75 + x * 0.6 - R * 0.72) * 0.9 + 5 * (bruit(x * 0.2 + 3, y * 0.2) - 0.5) + 2 * bruit(x * 0.6, y * 0.6)
      : 4.6 * Math.exp(-(((x + R * 0.1) / 15) ** 2)) * (0.7 + 0.5 * bruit(x * 0.4, y * 0.4)) - 1.4;
  ob.grains = 1;
  return ob;
}

// Le chapeau de paille.
function chapeau({ R = 44 } = {}) {
  const ob = new Objet(),
    PAILLE = rampe('#8a5a1c', '#dcae52', '#f8dd94', '#fffbe2');
  const tresse = (r, a) => {
    const rg = r / 2.6,
      k = Math.floor(rg),
      f = rg - k,
      n = Math.max(8, Math.round(r * 1.5)),
      b = Math.abs((((((a / TAU) * n + k * 0.5) % 1) + 1) % 1) - 0.5) * 2;
    return (Math.sin(f * PI) - 0.6) * 0.34 + (b - 0.5) * 0.2;
  };
  const pa = ob.matiere({ trait: '#5e3c12', brosse: 0.08, peau: ({ t, u, v }) => PAILLE(t + tresse(u * R, v * TAU)) }),
    ru = ob.matiere({ trait: '#5c1510', peau: uni(rampe('#7a1712', '#d2402c', '#f58a68', '#ffe4d6')), saut: 1.2 });
  const Rc = R * 0.47,
    Hc = R * 0.46;
  const bordZ = (r, a) => 3 + ((r - Rc) / (R - Rc)) * (2.2 * Math.sin(a * 2 + 0.6) + 1.6 * Math.sin(a * 3 - 1)) + 2.6 * lisse(0.72, 1, r / R);
  ob.surface(
    70,
    120,
    (u, v) => {
      const a = -v * TAU,
        r = u * R;
      if (r > Rc) return [r * Math.cos(a) * 1.04, r * Math.sin(a), bordZ(r, a)];
      const k = r / Rc,
        mur = k > 0.84 ? 1 - (k - 0.84) / 0.16 : 1,
        pince = 0.3 * Math.exp(-(((r * Math.cos(a)) / (Rc * 0.3)) ** 2)) * lisse(0.9, 0.2, (Math.abs(r * Math.sin(a) + 2) / Rc) * 0.8);
      const z = 3 + Hc * (k > 0.84 ? Math.pow(mur, 0.55) * 0.9 : 0.9 + 0.1 * Math.cos(((k / 0.84) * PI) / 2)) - Hc * pince * (k < 0.84 ? 1 : mur);
      const rr = k > 0.84 ? Rc * (0.84 + (0.16 * (k - 0.84)) / 0.16) : r;
      return [rr * Math.cos(a) * 1.04, rr * Math.sin(a), z];
    },
    pa,
    { envers: true },
  );
  ob.surface(
    6,
    90,
    (u, v) => {
      const a = -v * TAU,
        r = Rc * (1.05 - 0.07 * u) + 0.6;
      return [r * Math.cos(a) * 1.04, r * Math.sin(a), bordZ(Rc, a) + 0.4 + u * Hc * 0.42];
    },
    ru,
  );
  const e = [Rc * 0.98, Rc * 0.42, 8];
  for (const [dx, dy] of [
    [13, 7],
    [6, 15],
  ])
    ob.surface(
      8,
      3,
      (u, v) => [e[0] + dx * u - dy * 0.22 * (v - 0.5) * (1 + u), e[1] + dy * u + dx * 0.3 * (v - 0.5) * (1 + u), 7.5 - 2.4 * u + Math.sin(u * 5) * 0.8],
      ru,
      { double: true },
    );
  ob.ovale(e, [2.6, 0, 0], [0, 3, 0], [0, 0, 2.4], ru, 8);
  ob.sable = (x, y) => (y * 0.85 - x * 0.55 - R * 0.86) * 0.7 + 5 * (bruit(x * 0.2 + 3, y * 0.2) - 0.5) + 2.4 * bruit(x * 0.6, y * 0.6) + 1;
  return ob;
}

// Le quartier de pastèque, et le fruit entier.
const ECORCE = rampe('#1d3f12', '#3d7a26', '#7db348', '#eaf7b8'),
  ECORCEC = rampe('#4a6a1c', '#9ec24a', '#d8ea8c', '#fdffdc'),
  PULPE = rampe('#98161a', '#ec4440', '#ff8f78', '#fff0e4');
const rayures = (a, l) => {
  const s = (a * 9) / TAU,
    k = s - Math.floor(s) + 0.16 * Math.sin(l * 9 + Math.floor(s) * 2.1) + 0.3 * (bruit(l * 9, a * 7) - 0.5);
  return lisse(0.24, 0.34, Math.abs(k - 0.5));
};
function pasteque({ R = 30 } = {}) {
  const ob = new Objet(),
    ec = ob.matiere({ peau: ({ t, u, v }) => mel(ECORCEC(t), ECORCE(t), rayures(v * TAU, u)), brillant: [16, 0.75], trait: '#1c2c0c', graine: 4 });
  const q = norm([0.9, -0.42, 0]),
    w = [-q[1], q[0], 0],
    c = [0, 0, R * 0.66];
  ob.surface(
    36,
    72,
    (u, v) => {
      const th = u * PI,
        f = v * TAU,
        s = Math.sin(th) * R * (1 - 0.03 * Math.cos(f * 9)),
        x = Math.cos(th) * R * 1.24;
      return [0, 1, 2].map((k) => c[k] + q[k] * x + w[k] * s * Math.cos(f) + (k === 2 ? 1 : 0) * s * 0.94 * Math.sin(f));
    },
    ec,
  );
  const ti = ob.matiere({ peau: uni(rampe('#4a5a16', '#8aa238', '#c8dc78', '#ffffe0')), trait: '#2f3a10' }),
    b = [0, 1, 2].map((k) => c[k] + q[k] * R * 1.2);
  ob.tube(
    [
      [...b, 2.2],
      [b[0] + 6, b[1] - 1, b[2] + 1, 1.8],
      [b[0] + 12, b[1] + 4, b[2] - 5, 1.5],
      [b[0] + 13, b[1] + 12, 3, 1.3],
      [b[0] + 6, b[1] + 17, 1.4, 1.1],
      [b[0] + 2, b[1] + 12, 1.4, 1],
      [b[0] + 8, b[1] + 9, 1.6, 0.8],
    ],
    ti,
    7,
  );
  ob.sable = (x, y) => (x > R * 0.95 ? 0.2 : 2 + (y - R * 0.3) * 0.16 - x * 0.05 + 6 * (bruit(x * 0.17 + 3, y * 0.17) - 0.5) + 2 * bruit(x * 0.6, y * 0.6));
  return ob;
}
function tranche({ R = 38 } = {}) {
  const ob = new Objet(),
    ec = ob.matiere({ peau: ({ t, u, v }) => mel(ECORCEC(t), ECORCE(t), rayures(v * 2.4 + 0.2, u)), brillant: [16, 0.5], trait: '#1c2c0c' });
  const pu = ob.matiere({
    brillant: [10, 0.35],
    trait: '#5e120c',
    peau: ({ t, u, v, p }) => {
      let c = PULPE(t + 0.12 * (bruit(v * 30, u * 12) - 0.5));
      const k = lisse(0.82, 0.88, u);
      c = mel(c, rampe('#a8b070', '#e8efb8', '#fbffe6', '#ffffff')(t), k);
      c = mel(c, ECORCE(t * 1.1), lisse(0.94, 0.965, u));
      for (const rg of [0.44, 0.66]) {
        const n = rg < 0.5 ? 5 : 8,
          q = (Math.floor(v * n) + 0.5 + (rg > 0.5 ? 0.12 : -0.1)) / n,
          dx = (v - q) * u * R * PI,
          dr = (u - rg) * R;
        if ((dx / 1.25) ** 2 + (dr / 2.2) ** 2 < 1) c = dx < -0.2 && dr < -0.3 ? [126, 92, 74] : [44, 20, 12];
      }
      return c;
    },
  });
  // posée sur son écorce, la pulpe offerte au ciel et au sud
  const rot = (x, y, z) => {
    const a = -0.28;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
  };
  // deux demi-disques qui se rejoignent sur l'arête, l'écorce entre eux
  const P = (x, d, cote) => {
    const ep = 15 * (1 - d / (R * 1.05));
    return rot(x, 0, 0).map((q, k) => (k === 2 ? d * 0.62 + 2 : q + (k === 1 ? cote * ep * 0.9 + d * -0.52 : 0)));
  };
  ob.surface(
    40,
    60,
    (u, v) => {
      const a = v * PI,
        x = -Math.cos(a) * R * u,
        d = R - Math.sin(a) * R * u;
      return P(x, d, 1);
    },
    pu,
    { double: true },
  );
  ob.surface(
    8,
    60,
    (u, v) => {
      const a = v * PI,
        x = -Math.cos(a) * R,
        d = R - Math.sin(a) * R;
      return P(x, d, 1 - 2 * u);
    },
    ec,
    { double: true },
  );
  ob.surface(
    20,
    60,
    (u, v) => {
      const a = v * PI,
        x = -Math.cos(a) * R * u,
        d = R - Math.sin(a) * R * u;
      return P(x, d, -1);
    },
    pu,
    { double: true },
  );
  ob.sable = (x, y) => 2.2 + 4.5 * (bruit(x * 0.17 + 8, y * 0.17) - 0.4) + 1.6 * bruit(x * 0.6, y * 0.6);
  ob.grains = 0.6;
  return ob;
}

// Le figuier de Barbarie.
function figuier({ graine = 5, e = 1, miroir = false } = {}) {
  const ob = new Objet(miroir),
    h = hasard(graine);
  const V1 = rampe('#2b5228', '#5f9650', '#a6cf82', '#eefad0'),
    V2 = rampe('#35591c', '#77a23a', '#bcd96c', '#f6fcc4');
  const ep = ob.matiere({ peau: uni(EPINE), trait: '#7d5a2a', brosse: 0, arete: 0, fondu: true, saut: 99, sansOmbre: true, sansTrait: true });
  const fr = [
      ['#7a1030', '#cf2f4e', '#ff8a86', '#fff0ea'],
      ['#8a2a08', '#e8702a', '#ffb870', '#fff6dc'],
    ].map((c) => ob.matiere({ peau: uni(rampe(...c)), brillant: [14, 0.7], trait: '#4e0d1c', saut: 1.2 })),
    co = ob.matiere({ peau: uni(rampe('#4a5c1c', '#9aae4a', '#d8e08a', '#ffffe0')), trait: '#3a3a10', fondu: true });
  const raquette = (b, dir, face, l, w, sorte) => {
    // b : le pied ; dir : vers où elle pousse ; face : sa normale
    dir = norm(dir);
    const k = dir[0] * face[0] + dir[1] * face[1] + dir[2] * face[2];
    face = norm(face.map((q, i) => q - dir[i] * k));
    const t = [dir[1] * face[2] - dir[2] * face[1], dir[2] * face[0] - dir[0] * face[2], dir[0] * face[1] - dir[1] * face[0]];
    const R0 = sorte ? V2 : V1,
      m = ob.matiere({ trait: '#22350f', graine: h() * 50, arete: 0.5, saut: 1.4, peau: ({ t: T, u, v }) => R0(T) });
    const larg = (s) => w * Math.pow(Math.sin(PI * Math.pow(borne(s), 0.8)), 0.62) * (0.86 + 0.2 * s),
      pt = (s, c, z) => [0, 1, 2].map((i) => b[i] * e + (dir[i] * l * s + t[i] * c + face[i] * z) * e);
    ob.surface(
      26,
      28,
      (u, v) => {
        const a = v * TAU,
          c = Math.cos(a),
          s = Math.sin(a),
          lg = larg(0.015 + u * 0.97);
        return pt(u, c * lg, s * (1.2 + 3.4 * Math.pow(Math.sin(PI * (0.03 + u * 0.94)), 0.5)) * Math.pow(Math.abs(s), 0.2));
      },
      m,
    );
    for (let i = 1; i < 6; i++)
      for (let j = -3; j <= 3; j++) {
        const s = i / 6 + 0.02,
          c = (j + (i % 2) * 0.5) * w * 0.36;
        if (Math.abs(c) > larg(s) * 0.84) continue;
        const p = pt(s, c, 4.5);
        ob.ovale(p, [0.85, 0, 0], [0, 0.85, 0], [0, 0, 0.8], ep, 4);
        for (let q = 0; q < 2; q++) {
          const d = [0, 1, 2].map((z) => face[z] * 2.4 + (h() - 0.5) * 5);
          ob.tube(
            [
              [...p, 0.36],
              [p[0] + d[0], p[1] + d[1], p[2] + d[2], 0.1],
            ],
            ep,
            4,
          );
        }
      }
    return {
      pt,
      larg,
      dir,
      t,
      face,
      bord: (a) => {
        const s = 0.5 + 0.5 * Math.cos(a),
          c = Math.sin(a) * larg(borne(s, 0.02, 0.985));
        return pt(s, c, 0);
      },
      vers: (a) => norm([0, 1, 2].map((i) => dir[i] * Math.cos(a) + t[i] * Math.sin(a))),
    };
  };
  const fruit = (r, a, m = 0) => {
    const p = r.bord(a),
      d = r.vers(a),
      x = norm([-d[1], d[0], 0.01]),
      y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]],
      g = (5 + h() * 1.2) * e,
      c = [0, 1, 2].map((i) => p[i] + d[i] * g * 0.95);
    ob.ovale(
      c,
      x.map((q) => q * g * 0.72),
      y.map((q) => q * g * 0.72),
      d.map((q) => q * g * 1.1),
      fr[m],
      12,
    );
    ob.ovale(
      c.map((q, i) => q + d[i] * g * 1.02),
      x.map((q) => q * g * 0.4),
      y.map((q) => q * g * 0.4),
      d.map((q) => q * g * 0.14),
      co,
      6,
    );
  };
  // Chaque raquette naît du bord de sa mère, un peu en dedans et par-devant.
  const fille = (m, a, dir, face, l, w, so, av = 1.5) => {
    const p = m.bord(a),
      c = m.pt(0.5, 0, 0);
    return raquette(
      [0, 1, 2].map((i) => (p[i] + (c[i] - p[i]) * 0.1 + m.face[i] * av) / e),
      dir,
      face,
      l,
      w,
      so,
    );
  };
  const F = [-0.1, 0.5, 0.86];
  const a = raquette([0, 16, -6], [0.04, -0.66, 0.75], F, 50, 23, 0);
  const d2 = fille(a, 1.75, [-0.9, -0.1, 0.42], [-0.15, 0.4, 0.9], 36, 15.5, 1, -1),
    g2 = fille(a, -1.7, [0.92, 0.0, 0.38], [0.15, 0.4, 0.9], 39, 16.5, 0, -1);
  const d1 = fille(a, 0.62, [-0.52, -0.66, 0.54], [-0.1, 0.5, 0.86], 42, 18, 1),
    g1 = fille(a, -0.55, [0.58, -0.64, 0.5], [0.12, 0.5, 0.86], 40, 17.5, 0, 2.4);
  const h1 = fille(d1, 0.35, [-0.2, -0.8, 0.56], [0, 0.5, 0.86], 29, 13, 0),
    d3 = fille(g1, -0.5, [0.8, -0.44, 0.42], [0.15, 0.4, 0.9], 27, 12, 1);
  for (const [r, l] of [
    [g1, [0.35, 0.85]],
    [h1, [-0.6, 0, 0.6]],
    [d3, [-0.55, 0.1, 0.7]],
    [d2, [-0.25, 0.4]],
    [g2, [0.3, -0.35]],
    [d1, []],
  ])
    l.forEach((q, i) => fruit(r, q, (i + l.length) % 3 === 0 ? 1 : 0));
  ob.sable = (x, y) => 2 + 4 * (bruit(x * 0.17 + 8, y * 0.17) - 0.4) + 1.6 * bruit(x * 0.6, y * 0.6);
  return ob;
}

// Le dattier, vu d'en haut : une étoile de palmes, et son ombre.
function dattier({ n = 11, Lg = 88, graine = 8, H = 50 } = {}) {
  const ob = new Objet(),
    h = hasard(graine);
  const P1 = rampe('#2f4a10', '#6d8f24', '#b4cc4e', '#f4f8b0'),
    P2 = rampe('#3c4a10', '#8a9a2c', '#ccd868', '#fbfbc4'),
    NERV = rampe('#6a5a1c', '#b8a848', '#eee49a', '#ffffe0');
  const tr = ob.matiere({ trait: '#3a2410', peau: ({ t, u }) => rampe('#4e3016', '#94683a', '#cfa06a', '#f8dcb0')(t + 0.3 * (Math.abs(((u * 9) % 1) - 0.5) - 0.25)) });
  const pied = [-20, 40],
    cime = [0, 0, H];
  ob.tube(
    [
      [pied[0], pied[1], -4, 8],
      [pied[0] * 0.8, pied[1] * 0.72, H * 0.35, 6.6],
      [pied[0] * 0.4, pied[1] * 0.35, H * 0.72, 6],
      [0, 0, H, 6],
    ],
    tr,
    14,
  );
  const palmes = [];
  for (let i = 0; i < n; i++) palmes.push([(i / n) * TAU + (h() - 0.5) * 0.24, 1, 0]);
  for (let i = 0; i < 6; i++) palmes.push([(i / 6) * TAU + 0.4 + (h() - 0.5) * 0.3, 0.6, 1]);
  for (const [a, k, haut] of palmes) {
    const lg = Lg * k * (0.88 + h() * 0.2),
      courb = (h() - 0.5) * 0.5,
      m = ob.matiere({ peau: ({ t, u }) => (haut ? P2 : P1)(t + 0.12 * (0.5 - u)), trait: '#2c330c', saut: 1.6, brosse: 0.06, arete: 0.12, ombrage: 0.6 }),
      ne = ob.matiere({ peau: uni(NERV), trait: '#4e4414', fondu: true, saut: 99, brosse: 0 });
    const C = (s) => {
      const b = a + courb * s * s,
        r = lg * (s - 0.1 * s * s * s);
      return [cime[0] + Math.cos(b) * r, cime[1] + Math.sin(b) * r, cime[2] + (haut ? 16 : 8) * Math.sin(s * PI * 0.62) - (haut ? 12 : 26) * s * s * s];
    };
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push([...C(i / 6), 1.3 * (1 - i / 7)]);
    ob.tube(pts, ne, 6);
    const N = Math.round(lg / 4.3);
    for (let i = 1; i <= N; i++)
      for (const c of [-1, 1]) {
        const s = 0.1 + (0.89 * i) / N,
          p = C(s),
          q = C(Math.min(1, s + 0.02)),
          d = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]),
          t = norm([-d[1] * c, d[0] * c, 0]),
          ll = (7 + lg * 0.15) * Math.pow(Math.sin(PI * (0.14 + 0.76 * s)), 0.7) * (0.85 + h() * 0.3),
          av = 0.75 + 1.1 * s + (h() - 0.5) * 0.24;
        const dd = norm([t[0] + d[0] * av, t[1] + d[1] * av, d[2] * av - 0.05]),
          w = [-dd[1], dd[0], 0];
        ob.surface(
          5,
          2,
          (u, v) => {
            const lar = (v - 0.5) * 3.1 * Math.pow(Math.sin(PI * (0.14 + 0.86 * u)), 0.8);
            return [p[0] + dd[0] * ll * u + w[0] * lar, p[1] + dd[1] * ll * u + w[1] * lar, p[2] + dd[2] * ll * u - ll * 0.34 * u * u - Math.abs(v - 0.5) * 1.2];
          },
          m,
          { double: true },
        );
      }
  }
  const da = ob.matiere({ peau: uni(rampe('#6a2a08', '#c4641c', '#f4a850', '#fff2d0')), brillant: [14, 0.8], trait: '#4a1e08', saut: 0.9 });
  for (const [ax, ay] of [
    [-0.3, 1],
    [0.95, 0.35],
    [-1, 0.1],
  ])
    for (let i = 0; i < 15; i++) {
      const s = h(),
        g = 2.5;
      const x = ax * (9 + s * 9) + (h() - 0.5) * 9,
        y = ay * (9 + s * 9) + (h() - 0.5) * 9,
        z = H + 9 - s * 9 + h() * 4;
      ob.ovale([x, y, z], [g * 0.8, 0, 0], [0, g * 0.8, 0.6], [0, 0.4, g], da, 7);
    }
  ob.sable = (x, y) => 1 + 3 * (bruit(x * 0.17 + 8, y * 0.17) - 0.4);
  return ob;
}

// Le virevoltant : une boule de brindilles.
function virevoltant({ R = 24, graine = 11 } = {}) {
  const ob = new Objet(),
    h = hasard(graine),
    m = [
      ['#8a6028', '#cf9f55', '#f2d08c', '#fff6d6'],
      ['#9a7232', '#e4bd72', '#fde6ac', '#fffdec'],
      ['#6e4c20', '#ab7c3c', '#dcb06c', '#f8e4b8'],
    ].map((c) => ob.matiere({ peau: uni(rampe(...c)), trait: '#3c2810', saut: 3, brosse: 0.03, arete: 0.2, ombrage: 0.8 }));
  for (let i = 0; i < 46; i++) {
    const z = norm([h() - 0.5, h() - 0.5, h() - 0.5]),
      x = norm([-z[1], z[0], 0.02]),
      y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]],
      a0 = h() * TAU,
      am = 1.4 + h() * 2,
      r = R * (0.62 + 0.38 * Math.sqrt(h())),
      cap = (h() - 0.5) * 0.9,
      pts = [],
      r0 = 0.55 + h() * 0.6;
    for (let k = 0; k <= 5; k++) {
      const a = a0 + (am * k) / 5,
        q = r * (1 + 0.1 * Math.sin(k * 2.3 + i));
      pts.push(
        [0, 1, 2]
          .map((c) => (x[c] * Math.cos(a) + y[c] * Math.sin(a)) * q * Math.cos(cap) + z[c] * q * Math.sin(cap) + (c === 2 ? R * 0.96 : 0))
          .concat(r0 * (1 - k / 7)),
      );
    }
    ob.tube(pts, m[i % 3], 5);
  }
  return ob;
}

// Le scarabée, petit bijou du désert.
function scarabee({ e = 1, ang = 0.5 } = {}) {
  const ob = new Objet(),
    BL = rampe('#0c3a52', '#1f8fa8', '#6fe0d8', '#f4fffa'),
    no = ob.matiere({ peau: uni(rampe('#1c1a24', '#3c4052', '#8c96ac', '#f0f4ff')), trait: '#14121a', brillant: [16, 0.7] });
  const r = (x, y, z) => [(x * Math.cos(ang) - y * Math.sin(ang)) * e, (x * Math.sin(ang) + y * Math.cos(ang)) * e, z * e];
  const el = ob.matiere({
    brillant: [18, 1],
    trait: '#08283a',
    arete: 0.2,
    peau: ({ t, p }) => {
      const a = (p[0] / e) * Math.cos(ang) + (p[1] / e) * Math.sin(ang),
        b = (-p[0] / e) * Math.sin(ang) + (p[1] / e) * Math.cos(ang);
      let c = BL(t + 0.08 * Math.sin(Math.abs(a) * 2.6));
      if (Math.abs(a) < 0.45 && b > -3) c = BL(t * 0.25);
      return c;
    },
  });
  const ov = (x, y, z, a, b, c, m) =>
    ob.surface(
      20,
      32,
      (u, v) => {
        const t = u * PI,
          f = -v * TAU,
          s = Math.sin(t);
        return r(x + a * s * Math.cos(f), y + b * s * Math.sin(f), z + c * Math.cos(t));
      },
      m,
      { envers: true },
    );
  ov(0, 4, 4, 8.4, 10.5, 6.6, el);
  const pr = ob.matiere({ peau: uni(rampe('#123a30', '#2a9a6c', '#8ceaa4', '#f8fff0')), brillant: [18, 1], trait: '#08283a' });
  ov(0, -7.2, 3.6, 7, 4.8, 5, pr);
  ov(0, -12.4, 3, 4, 3, 3.2, no);
  for (const s of [-1, 1]) {
    for (const [y0, x1, y1, x2, y2] of [
      [-6, 11, -11, 13, -15.5],
      [1, 13.5, 0, 16.5, 3],
      [7, 12.5, 11, 14, 16],
    ])
      ob.tube(
        [
          [...r(s * 5, y0, 3), 1.2 * e],
          [...r(s * x1, y1, 3.6), 1 * e],
          [...r(s * x2, y2, 0.4), 0.55 * e],
        ],
        no,
        6,
      );
    ob.tube(
      [
        [...r(s * 2, -14.5, 3), 0.7 * e],
        [...r(s * 4.5, -18, 3.4), 0.5 * e],
        [...r(s * 7.2, -18.6, 3), 0.8 * e],
      ],
      no,
      5,
    );
  }
  return ob;
}

// Trois dattes tombées.
function dattes() {
  const ob = new Objet(),
    m = ob.matiere({
      peau: ({ t, v, u }) => rampe('#5a2208', '#b4581c', '#eda050', '#fff0cc')(t + 0.1 * (bruit(v * 14, u * 5) - 0.5)),
      brillant: [16, 0.8],
      trait: '#451a08',
    }),
    co = ob.matiere({ peau: uni(rampe('#7a5a20', '#cfa850', '#f6e09c', '#ffffe8')), trait: '#4a3410' });
  for (const [x, y, a, g] of [
    [-9, 2, 0.5, 1],
    [7, -4, 2.1, 1.05],
    [5, 9, -0.25, 0.92],
  ]) {
    const d = [Math.cos(a), Math.sin(a), 0],
      w = [-d[1], d[0], 0];
    ob.ovale(
      [x, y, 4.4 * g],
      w.map((q) => q * 5 * g),
      [0, 0, 4.8 * g],
      d.map((q) => q * 8.6 * g),
      m,
      16,
    );
    ob.ovale(
      [x + d[0] * 8.3 * g, y + d[1] * 8.3 * g, 4.6 * g],
      w.map((q) => q * 2 * g),
      [0, 0, 2 * g],
      d.map((q) => q * 1.1 * g),
      co,
      6,
    );
  }
  return ob;
}

module.exports = {
  cactusJaune: () => cactusBoule({ R: 29, cotes: 13, fleurs: 1, graine: 21, aplat: 0.95, jaune: true }),
  figuierNain: () => figuier({ graine: 14, e: 0.72, miroir: true }),
  cactusBoule: () => cactusBoule(),
  cactusNain: () => cactusBoule({ R: 15, cotes: 11, fleurs: 1, graine: 9 }),
  figuier: () => figuier(),
  dattier: () => dattier(),
  pasteque: () => pasteque(),
  tranche: () => tranche(),
  boussole: () => boussole(),
  gourde: () => gourde(),
  chapeau: () => chapeau(),
  virevoltant: () => virevoltant(),
  scarabee: () => scarabee(),
  dattes: () => dattes(),
};

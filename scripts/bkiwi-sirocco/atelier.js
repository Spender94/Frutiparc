'use strict';
/*
 * L'ATELIER — peindre un objet de décor comme Motion-Twin peignait les siens.
 *
 * Un objet est modelé en surfaces (un tour de potier, une feuille, un tube),
 * vu d'un peu au sud, éclairé d'en haut à gauche — la lumière des planches
 * d'origine. Puis il est PEINT : chaque matière a sa rampe (ombre, base, clair,
 * éclat), des coups de brosse en biais, un filet blanc sur les arêtes, un trait
 * brun d'un pixel autour, et une ombre plate, sans flou, vers la droite.
 *
 * Repère : x vers la droite, y vers le bas (le sud), z vers le haut. 1 = 1 px.
 *
 * Node seul, sans dépendance. Rien n'est tiré au hasard sans graine : le même
 * objet donne toujours la même image. Les objets sont dans objets.js ; c'est
 * planche.js qui les peint et les range sur la planche du circuit.
 */
const zlib = require('zlib');
const INCL = (30 * Math.PI) / 180,
  CI = Math.cos(INCL),
  SI = Math.sin(INCL);
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const L = norm([-0.5, -0.42, 0.78]); // vers la lumière
const VUE = [0, SI, CI]; // vers l'œil
const hasard = (g) => {
  let s = g >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a + (b - a) * t,
  borne = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lisse = (a, b, v) => {
  const t = borne((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mel = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
// Un bruit de valeur, doux.
const H = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const bruit = (x, y) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    u = x - X,
    v = y - Y,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return mix(mix(H(X, Y), H(X + 1, Y), a), mix(H(X, Y + 1), H(X + 1, Y + 1), a), b);
};

// Une rampe : [ombre, base, clair, éclat] — ou des paires [t, couleur].
const rampe = (...c) => {
  const r = c.map(hex),
    T = [0, 0.46, 0.8, 1];
  return (t) => {
    t = borne(t);
    let i = 1;
    while (i < r.length - 1 && T[i] < t) i++;
    return mel(r[i - 1], r[i], (t - T[i - 1]) / (T[i] - T[i - 1]));
  };
};

class Objet {
  constructor(miroir) {
    this.miroir = miroir;
    this.tris = [];
    this.mats = [];
  }
  matiere(m) {
    this.mats.push(m);
    return this.mats.length - 1;
  }
  // Une surface f(u, v) → [x, y, z], quadrillée nu × nv.
  surface(nu, nv, f, mat, o = {}) {
    if (this.miroir) {
      const g = f;
      f = (u, v) => {
        const p = g(u, v);
        return [-p[0], p[1], p[2]];
      };
      o = Object.assign({}, o, { envers: !o.envers });
    } // l'objet retourné, la lumière non
    const P = [],
      N = [],
      e = 1e-3;
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = i / nu,
          v = j / nv,
          p = f(u, v);
        const a = f(Math.min(1, u + e), v),
          b = f(Math.max(0, u - e), v),
          c = f(u, Math.min(1, v + e)),
          d = f(u, Math.max(0, v - e));
        const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
          dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        if (Math.hypot(...n) < 1e-9) n = o.pole || [0, 0, 1];
        n = norm(n);
        if (o.envers) n = n.map((q) => -q);
        P.push(p);
        N.push(n);
      }
    const id = (i, j) => i * (nv + 1) + j;
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = id(i, j),
          b = id(i + 1, j),
          c = id(i + 1, j + 1),
          d = id(i, j + 1);
        for (const t of [
          [a, b, c],
          [a, c, d],
        ])
          this.tris.push({
            p: t.map((k) => P[k]),
            n: t.map((k) => N[k]),
            uv: t.map((k) => [Math.floor(k / (nv + 1)) / nu, (k % (nv + 1)) / nv]),
            mat,
            double: !!o.double,
          });
      }
    return this;
  }
  // Un ellipsoïde posé par une matrice de repère (axes a, b, c déjà à l'échelle).
  ovale(c, a, b, d, mat, n = 20) {
    return this.surface(
      n,
      n * 2,
      (u, v) => {
        const t = u * Math.PI,
          f = v * 2 * Math.PI,
          s = Math.sin(t),
          x = s * Math.cos(f),
          y = s * Math.sin(f),
          z = Math.cos(t);
        return [0, 1, 2].map((k) => c[k] + a[k] * x + b[k] * y + d[k] * z);
      },
      mat,
    );
  }
  // Un tube le long d'une ligne de points [x, y, z, rayon].
  tube(pts, mat, cotes = 8) {
    const cat = (t) => {
      const n = pts.length - 1,
        k = Math.min(n - 1, Math.floor(t * n)),
        s = t * n - k,
        g = (i) => pts[borne(i, 0, n)];
      return pts[0].map((_, q) => {
        const a = g(k - 1)[q],
          b = g(k)[q],
          c = g(k + 1)[q],
          d = g(k + 2)[q];
        return 0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s * s * s);
      });
    };
    return this.surface(
      (pts.length - 1) * (pts.length > 2 ? 6 : 1),
      cotes,
      (u, v) => {
        const p = cat(u),
          a = cat(Math.min(1, u + 0.01)),
          b = cat(Math.max(0, u - 0.01)),
          t = norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
        const r = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
        const x = norm([t[1] * r[2] - t[2] * r[1], t[2] * r[0] - t[0] * r[2], t[0] * r[1] - t[1] * r[0]]),
          y = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]];
        const f = -v * 2 * Math.PI,
          c = Math.cos(f) * p[3],
          s = Math.sin(f) * p[3];
        return [p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s];
      },
      mat,
    );
  }
}

function peindre(ob) {
  const S = 4,
    marge = 10; // peint quatre fois plus grand, puis réduit
  // le cadre : l'objet et son ombre
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  const voir = (x, y, r = 0) => {
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  };
  for (const t of ob.tris)
    for (const p of t.p)
      if (p[2] >= 0) {
        voir(p[0], p[1] * CI - p[2] * SI);
        voir(p[0] - (L[0] / L[2]) * p[2], (p[1] - (L[1] / L[2]) * p[2]) * CI);
      }
  x0 = Math.floor(x0 - marge);
  y0 = Math.floor(y0 - marge);
  x1 = Math.ceil(x1 + marge);
  y1 = Math.ceil(y1 + marge);
  const l = x1 - x0,
    h = y1 - y0,
    W = l * S,
    HH = h * S,
    n = W * HH;
  const prof = new Float32Array(n).fill(-1e9),
    mat = new Int16Array(n).fill(-1),
    B = {
      nx: new Float32Array(n),
      ny: new Float32Array(n),
      nz: new Float32Array(n),
      u: new Float32Array(n),
      v: new Float32Array(n),
      X: new Float32Array(n),
      Y: new Float32Array(n),
      Z: new Float32Array(n),
    };
  // la carte d'ombre : vue depuis la lumière
  const e1 = norm([L[2], 0, -L[0]]),
    e2 = [L[1] * e1[2] - L[2] * e1[1], L[2] * e1[0] - L[0] * e1[2], L[0] * e1[1] - L[1] * e1[0]];
  const SO = 3,
    RO = 900,
    demi = RO / 2,
    om = new Float32Array(RO * RO).fill(-1e9);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const remplir = (A, C, D, larg, haut, f) => {
    const ax = A[0],
      ay = A[1],
      aire = (C[0] - ax) * (D[1] - ay) - (D[0] - ax) * (C[1] - ay);
    if (Math.abs(aire) < 1e-9) return;
    const bx0 = Math.max(0, Math.floor(Math.min(ax, C[0], D[0]))),
      bx1 = Math.min(larg - 1, Math.ceil(Math.max(ax, C[0], D[0]))),
      by0 = Math.max(0, Math.floor(Math.min(ay, C[1], D[1]))),
      by1 = Math.min(haut - 1, Math.ceil(Math.max(ay, C[1], D[1])));
    for (let y = by0; y <= by1; y++)
      for (let x = bx0; x <= bx1; x++) {
        const px = x + 0.5,
          py = y + 0.5,
          b = ((px - ax) * (D[1] - ay) - (D[0] - ax) * (py - ay)) / aire,
          c = ((C[0] - ax) * (py - ay) - (px - ax) * (C[1] - ay)) / aire,
          a = 1 - b - c;
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
        f(y * larg + x, a, b, c);
      }
  };
  for (const t of ob.tris) {
    const q = t.p.map((p) => [(p[0] - x0) * S, (p[1] * CI - p[2] * SI - y0) * S, p[1] * SI + p[2] * CI]);
    remplir(q[0], q[1], q[2], W, HH, (i, a, b, c) => {
      const z = a * t.p[0][2] + b * t.p[1][2] + c * t.p[2][2];
      if (z < 0) return;
      if (ob.sable && z < ob.sable(a * t.p[0][0] + b * t.p[1][0] + c * t.p[2][0], a * t.p[0][1] + b * t.p[1][1] + c * t.p[2][1])) return;
      const d = a * q[0][2] + b * q[1][2] + c * q[2][2];
      if (d <= prof[i]) return;
      let N = [0, 1, 2].map((k) => a * t.n[0][k] + b * t.n[1][k] + c * t.n[2][k]);
      const f = dot(N, VUE);
      if (f < 0) {
        if (t.double) N = N.map((v) => -v);
        else if (f < -0.25) return;
      }
      N = norm(N);
      prof[i] = d;
      mat[i] = t.mat;
      B.nx[i] = N[0];
      B.ny[i] = N[1];
      B.nz[i] = N[2];
      B.u[i] = a * t.uv[0][0] + b * t.uv[1][0] + c * t.uv[2][0];
      B.v[i] = a * t.uv[0][1] + b * t.uv[1][1] + c * t.uv[2][1];
      B.X[i] = a * t.p[0][0] + b * t.p[1][0] + c * t.p[2][0];
      B.Y[i] = a * t.p[0][1] + b * t.p[1][1] + c * t.p[2][1];
      B.Z[i] = z;
    });
    if (ob.mats[t.mat].sansOmbre) continue;
    const r = t.p.map((p) => [dot(p, e1) * SO + demi, dot(p, e2) * SO + demi, dot(p, L)]);
    remplir(r[0], r[1], r[2], RO, RO, (i, a, b, c) => {
      if (a * t.p[0][2] + b * t.p[1][2] + c * t.p[2][2] < 0) return;
      const d = a * r[0][2] + b * r[1][2] + c * r[2][2];
      if (d > om[i]) om[i] = d;
    });
  }
  const eclaire = (p, biais, r) => {
    const u = dot(p, e1) * SO + demi,
      v = dot(p, e2) * SO + demi,
      d = dot(p, L) + biais;
    let s = 0,
      k = 0;
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const X = Math.round(u + i * r),
          Y = Math.round(v + j * r);
        k++;
        if (X < 0 || Y < 0 || X >= RO || Y >= RO || om[Y * RO + X] <= d) s++;
      }
    return s / k;
  };
  const TRAIT = hex('#4a2f18');
  const R = new Float32Array(n * 4); // couleur prémultipliée
  // l'occlusion : ce qui dépasse autour, à 3 et 7 px
  const occ = (i, x, y) => {
    let s = 0;
    for (const [r, w] of [
      [2.2, 0.6],
      [5.5, 0.4],
    ])
      for (let k = 0; k < 10; k++) {
        const a = k * 0.628 + r,
          X = Math.round(x + Math.cos(a) * r * S),
          Y = Math.round(y + Math.sin(a) * r * S);
        if (X < 0 || Y < 0 || X >= W || Y >= HH) continue;
        const j = Y * W + X;
        if (mat[j] < 0) continue;
        const d = prof[j] - prof[i];
        s += (w / 10) * borne((d - 0.5) / r) * (d < r * 4 ? 1 : 0.4);
      }
    return s;
  };
  for (let y = 0; y < HH; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        sx = x / S + x0,
        sy = y / S + y0;
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      // le sol : l'ombre portée, plate
      const nu = eclaire([sx, sy / CI, 0.02], 0.35, 0.8),
        aO = (1 - nu) * 0.25;
      r = 30 * aO;
      g = 14 * aO;
      b = 4 * aO;
      a = aO;
      if (mat[i] >= 0) {
        const M = ob.mats[mat[i]],
          N = [B.nx[i], B.ny[i], B.nz[i]],
          p = [B.X[i], B.Y[i], B.Z[i]],
          u = B.u[i],
          v = B.v[i];
        const lum = M.sansOmbre ? 1 : eclaire([p[0] + N[0] * 0.5, p[1] + N[1] * 0.5, p[2] + N[2] * 0.5], 0.7, 1.3);
        const d = dot(N, L),
          ao = occ(i, x, y);
        // la lumière du peintre : enveloppante, un peu en aplats, brossée en biais
        let t = 0.5 + 0.5 * d;
        t = lisse(0.12, 1.02, t);
        t *= mix(M.ombrage === undefined ? 0.52 : M.ombrage, 1, lum);
        t *= 1 - 0.75 * ao;
        t += 0.1 * (1 - lisse(0, 0.5, t)) * borne(N[0] * 0.7 + N[1] * 0.5); // le rebond, du côté de l'ombre
        const br = bruit((sx + sy) * 0.55 + (M.graine || 0), (sx - sy) * 0.07) - 0.5,
          br2 = bruit(sx * 0.16 + 31, sy * 0.16) - 0.5;
        t += (M.brosse === undefined ? 0.11 : M.brosse) * br + 0.07 * br2;
        t = mix(t, (Math.floor(t * 6) + lisse(0.25, 0.75, t * 6 - Math.floor(t * 6))) / 6, 0.45);
        // l'arête : là où la normale tourne vite, un filet clair (ou un creux)
        let ar = 0;
        const q = Math.round(S * 0.8);
        if (x > q && y > q && x < W - q && y < HH - q) {
          const g1 = i + q,
            g0 = i - q,
            h1 = i + q * W,
            h0 = i - q * W;
          if (mat[g1] === mat[i] && mat[g0] === mat[i] && mat[h1] === mat[i] && mat[h0] === mat[i]) ar = B.nx[g1] - B.nx[g0] + (B.ny[h1] - B.ny[h0]);
        }
        const ari = M.arete === undefined ? 0.3 : M.arete;
        t += ari * borne(ar - 0.12, 0, 1) * (0.35 + 0.65 * lum) * (d > -0.1 ? 1 : 0.35) - ari * 0.9 * borne(-ar - 0.12, 0, 1);
        let c = M.peau({ t, u, v, p, n: N, sx, sy, lum });
        if (M.brillant) {
          const HV = norm([L[0] + VUE[0], L[1] + VUE[1], L[2] + VUE[2]]),
            sp = Math.pow(borne(dot(N, HV)), M.brillant[0]) * M.brillant[1] * lum;
          c = mel(c, [255, 255, 246], borne(lisse(0.25, 0.75, sp) * M.brillant[1]));
        }
        // les contours intérieurs : un objet devant un autre
        let bord = 0;
        const z = Math.round(S * 0.6);
        for (const k of [-z, z, -z * W, z * W]) {
          const j = i + k;
          if (j < 0 || j >= n) continue;
          if (mat[j] >= 0 && prof[j] - prof[i] > (M.saut || 2.2)) bord = Math.max(bord, 0.55);
          else if (mat[j] >= 0 && mat[j] !== mat[i] && !M.fondu && !ob.mats[mat[j]].fondu) bord = Math.max(bord, 0.25);
        }
        if (bord) c = mel(c, M.trait ? hex(M.trait) : TRAIT, bord);
        r = c[0];
        g = c[1];
        b = c[2];
        a = 1;
      }
      R[i * 4] = r;
      R[i * 4 + 1] = g;
      R[i * 4 + 2] = b;
      R[i * 4 + 3] = a;
      if (a === 1 && mat[i] >= 0) R[i * 4 + 3] = 2; // marqué : de l'objet
    }
  // le trait : un filet sombre à cheval sur le bord
  const ext = 0.62 * S,
    int = 0.45 * S,
    K = Math.ceil(ext),
    fini = new Float32Array(n * 4);
  const creteDe = (i) => ob.sable && mat[i] >= 0 && B.Z[i] - Math.max(0, ob.sable(B.X[i], B.Y[i])) < 1.1;
  const TR = (i) => {
    if (creteDe(i)) return [250, 230, 184];
    const m = mat[i] >= 0 && ob.mats[mat[i]].trait;
    return m ? hex(m) : TRAIT;
  };
  for (let y = 0; y < HH; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        plein = R[i * 4 + 3] === 2;
      let m = 1e9,
        mj = -1;
      for (let v = -K; v <= K; v++)
        for (let u = -K; u <= K; u++) {
          const X = x + u,
            Y = y + v;
          if (X < 0 || Y < 0 || X >= W || Y >= HH) continue;
          const j = Y * W + X;
          if ((R[j * 4 + 3] === 2) !== plein) {
            const d = u * u + v * v;
            if (d < m) {
              m = d;
              mj = j;
            }
          }
        }
      m = Math.sqrt(m);
      let r = R[i * 4],
        g = R[i * 4 + 1],
        b = R[i * 4 + 2],
        a = plein ? 1 : R[i * 4 + 3];
      const f = 0.8 * (plein ? borne(1.2 - m / int) : borne(1.3 - m / ext));
      if (f > 0 && mj >= 0 && !(ob.mats[mat[plein ? i : mj]] || {}).sansTrait) {
        const T = TR(plein ? i : mj);
        r = mix(r, T[0], f);
        g = mix(g, T[1], f);
        b = mix(b, T[2], f);
        a = mix(a, 1, f);
      }
      fini[i * 4] = r;
      fini[i * 4 + 1] = g;
      fini[i * 4 + 2] = b;
      fini[i * 4 + 3] = a;
    }
  // les grains : ceux que le vent a laissés sur l'objet et à son pied
  if (ob.sable) {
    const al = hasard(12),
      pied = [];
    for (let y = 1; y < HH - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (R[i * 4 + 3] === 2 && creteDe(i) && R[(i + W) * 4 + 3] !== 2) pied.push(i);
      }
    const nb = Math.round((pied.length / S) * (ob.grains || 1.5));
    for (let k = 0; k < nb; k++) {
      const i = pied[Math.floor(al() * pied.length)],
        cx = (i % W) + (al() - 0.5) * 9 * S,
        cy = Math.floor(i / W) + (al() * al() * 1.5 - 0.95) * 8 * S,
        r = (0.36 + al() * 0.42) * S,
        c = al() < 0.66 ? [255, 240, 204] : [140, 88, 42],
        f = 0.6 + al() * 0.35;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(HH - 1, cy + r); y++)
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++)
          if (Math.hypot(x - cx, y - cy) < r) {
            const q = (y * W + x) * 4,
              a = fini[q + 3],
              A = f + a * (1 - f);
            for (let u = 0; u < 3; u++) fini[q + u] = a > 0.999 ? mix(fini[q + u], c[u], f) : c[u] * f + fini[q + u] * (1 - f);
            fini[q + 3] = A;
          }
    }
  }
  // réduit à l'échelle du jeu (filtre en cloche : le flouté léger des JPEG)
  const im = new Uint8ClampedArray(l * h * 4),
    ray = S * 0.95;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < l; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        w = 0;
      const cx = (x + 0.5) * S,
        cy = (y + 0.5) * S;
      for (let Y = Math.max(0, Math.floor(cy - ray)); Y < Math.min(HH, cy + ray); Y++)
        for (let X = Math.max(0, Math.floor(cx - ray)); X < Math.min(W, cx + ray); X++) {
          const q = Math.hypot(X + 0.5 - cx, Y + 0.5 - cy) / ray;
          if (q >= 1) continue;
          const k = (1 - q) * (1 - q * 0.5),
            i = (Y * W + X) * 4;
          r += fini[i] * k;
          g += fini[i + 1] * k;
          b += fini[i + 2] * k;
          a += fini[i + 3] * k;
          w += k;
        }
      const q = (y * l + x) * 4;
      a /= w;
      r /= w;
      g /= w;
      b /= w;
      if (a > 0.004) {
        im[q] = r / a;
        im[q + 1] = g / a;
        im[q + 2] = b / a;
        im[q + 3] = a * 255;
      }
    }
  // le verre : des éclats francs posés par-dessus, comme sur les bulles de Green Hill
  for (const [vx, vy, ra, rb, ang, f] of ob.verre || []) {
    const X0 = vx - x0,
      Y0 = vy * CI - ob.verreZ * SI - y0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < l; x++) {
        let s = 0;
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 4; i++) {
            const dx = x + (i + 0.5) / 4 - X0,
              dy = y + (j + 0.5) / 4 - Y0,
              u = dx * Math.cos(ang) + dy * Math.sin(ang),
              v = -dx * Math.sin(ang) + dy * Math.cos(ang);
            if ((u / ra) ** 2 + (v / rb) ** 2 < 1) s++;
          }
        s = (s / 16) * f;
        const q = (y * l + x) * 4;
        for (let k = 0; k < 3; k++) im[q + k] = mix(im[q + k], 255, s);
      }
  }
  return rogner({ l, h, im });
}

// Le plus petit cadre qui contienne tout ce qui se voit.
function rogner({ l, h, im }) {
  let x0 = l,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < l; x++)
      if (im[(y * l + x) * 4 + 3]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  const L2 = x1 - x0 + 1,
    H2 = y1 - y0 + 1,
    out = new Uint8ClampedArray(L2 * H2 * 4);
  for (let y = 0; y < H2; y++) out.set(im.subarray(((y + y0) * l + x0) * 4, ((y + y0) * l + x0 + L2) * 4), y * L2 * 4);
  return { l: L2, h: H2, im: out };
}

// Un PNG, sans dépendance.
function png({ l, h, im }) {
  const crc = (b) => {
    let c = ~0;
    for (const o of b) {
      c ^= o;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const bloc = (t, d) => {
    const q = Buffer.concat([Buffer.from(t), d]),
      s = Buffer.alloc(8 + q.length);
    s.writeUInt32BE(d.length, 0);
    q.copy(s, 4);
    s.writeUInt32BE(crc(q), 4 + q.length);
    return s;
  };
  const e = Buffer.alloc(13);
  e.writeUInt32BE(l, 0);
  e.writeUInt32BE(h, 4);
  e[8] = 8;
  e[9] = 6;
  const brut = Buffer.alloc((l * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(im.buffer, y * l * 4, l * 4).copy(brut, y * (l * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloc('IHDR', e),
    bloc('IDAT', zlib.deflateSync(brut, { level: 9 })),
    bloc('IEND', Buffer.alloc(0)),
  ]);
}
module.exports = { Objet, peindre, png, rampe, hasard, hex, mix, mel, borne, lisse, bruit, norm, CI, SI };

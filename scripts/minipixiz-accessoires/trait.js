'use strict';
/*
 * LE TRAIT — les outils des accessoires de fées (Mini-Pixiz).
 *
 * Tout accessoire est DESSINÉ ici, en code, dans la manière du jeu d'origine :
 *   · des aplats, trois ou quatre tons par matière, jamais de dégradé ;
 *   · des ombres ANGULEUSES (des facettes), la lumière venant d'en haut à
 *     gauche ;
 *   · un contour foncé de la couleur de la matière, plus gras en bas à droite.
 *
 * Ce fichier ne sait rien des fraises ni des fées : un calque où poser des
 * formes, des transformations, un contour, un ruban, et l'ANNEAU qui pose une
 * couronne sur un crâne vu de trois quarts.
 */

const hasard = (g) => () => {
  g = (g + 0x6d2b79f5) | 0;
  let t = Math.imul(g ^ (g >>> 15), 1 | g);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ── Un calque : des formes, et le cadre qu'elles occupent ─────────────────
const arrondi = (v, finesse) => {
  const k = 10 ** finesse,
    n = Math.round(v * k) / k;
  return n === 0 ? 0 : n;
};
class Calque {
  // `finesse` : les décimales gardées (deux pour un portrait de cent unités,
  // trois pour la fée en vol, qui n'en fait que vingt).
  constructor(finesse = 2) {
    this.finesse = finesse;
    this.formes = [];
    this.b = [1e9, 1e9, -1e9, -1e9];
  }
  voir(x, y, m) {
    const b = this.b;
    b[0] = Math.min(b[0], x - m);
    b[1] = Math.min(b[1], y - m);
    b[2] = Math.max(b[2], x + m);
    b[3] = Math.max(b[3], y + m);
  }
  // `d` : [['M',x,y],['C',…],['Q',…],['L',…],['Z']] en repère local, `t` : affine.
  // style : { fond, trait, largeur, opacite, decal: [dx, dy], encre }.
  chemin(d, t, style) {
    const [dx, dy] = style.decal || [0, 0],
      marge = (style.trait ? style.largeur : 0) / 2 + 0.3;
    const points = d.map((c) => appl(c, t));
    for (const c of points) for (let i = 1; i < c.length; i += 2) this.voir(c[i] + dx, c[i + 1] + dy, marge);
    this.formes.push({ points, style });
  }
  /*
   * La SILHOUETTE du dessin : ses contours encrés, un par forme. C'est elle qui
   * fait son ombre et ses découpes — `couleur` la peint d'un ton uni, sans elle
   * il ne reste que le tracé (pour un clipPath, qui ignore les styles). Une
   * décimale de moins : on n'en verra que le bord, dans une ombre.
   */
  silhouette(couleur) {
    return this.formes
      .filter((f) => f.style.encre)
      .map((f) =>
        this.trace(
          couleur
            ? { points: f.points, style: { ...f.style, fond: couleur, trait: couleur } }
            : { points: f.points, style: { decal: f.style.decal, nu: true } },
          this.finesse - 1,
        ),
      )
      .join('');
  }
  trace({ points, style }, finesse = this.finesse) {
    const n = (v) => arrondi(v, finesse);
    let s = '';
    for (const c of points) {
      s += c[0];
      for (let i = 1; i < c.length; i++) s += (i > 1 ? ' ' : '') + n(c[i]);
    }
    // Le décalage s'écrit en `translate` : les deux encres d'une forme et son
    // aplat gardent ainsi le MÊME tracé, que la compression ne paie qu'une fois.
    return (
      `<path d="${s}"` +
      (style.nu ? '' : ` fill="${style.fond || 'none'}"`) +
      (style.trait
        ? ` stroke="${style.trait}" stroke-width="${arrondi(style.largeur, this.finesse)}" stroke-linejoin="round" stroke-linecap="round"`
        : '') +
      (style.decal
        ? ` transform="translate(${style.decal.map((v) => arrondi(v, this.finesse)).join(' ')})"`
        : '') +
      '/>'
    );
  }
  get cadre() {
    const b = this.b;
    return [b[0], b[1], b[2] - b[0], b[3] - b[1]].map((v) => arrondi(v, this.finesse));
  }
  svg() {
    const v = this.cadre;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.join(' ')}" width="${v[2]}" height="${v[3]}">${this.formes.map((f) => this.trace(f)).join('')}</svg>`;
  }
}

// ── Les transformations : [a, b, c, d, e, f], comme dans un fichier SVG ───
const compo = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const tourner = (deg, e = 1, x = 0, y = 0) => {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a) * e,
    s = Math.sin(a) * e;
  return [c, s, -s, c, x, y];
};
// Une commande de tracé (['C', x1, y1, …]), passée par une transformation.
function appl(c, u) {
  if (c[0] === 'Z') return c;
  const r = [c[0]];
  for (let i = 1; i < c.length; i += 2)
    r.push(u[0] * c[i] + u[2] * c[i + 1] + u[4], u[1] * c[i] + u[3] * c[i + 1] + u[5]);
  return r;
}

const TRAIT = 1.0; // l'épaisseur du contour, en centièmes de portrait
// Le contour : la silhouette au trait, puis la même décalée vers l'ombre — c'est
// ce qui donne le plein et le délié des dessins du jeu.
function encrer(c, formes, t, couleur, e = TRAIT) {
  const style = { fond: couleur, trait: couleur, largeur: e * 1.15 };
  for (const f of formes) {
    c.chemin(f, t, style);
    c.chemin(f, t, { ...style, decal: [e * 0.22, e * 0.3], encre: true });
  }
}

// ── Les rubans : la liane tressée et les vrilles, d'une épaisseur variable ─
function ruban(c, pts, larg, T, e) {
  const g = [],
    d = [],
    m = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = -(b[1] - a[1]) / L,
      ny = (b[0] - a[0]) / L,
      w = larg(i / (pts.length - 1)) / 2;
    g.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    d.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
    const s = nx * -0.5 + ny * -0.85 > 0 ? 1 : -1;
    m.push([pts[i][0] + nx * w * 0.42 * s, pts[i][1] + ny * w * 0.42 * s, w]);
  }
  const poly = (l) => [...l.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]), ['Z']],
    I = [1, 0, 0, 1, 0, 0];
  const corps = poly([...g, ...d.reverse()]);
  encrer(c, [corps], I, T.trait, e);
  c.chemin(corps, I, { fond: T.base });
  c.chemin(
    m.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]),
    I,
    { trait: T.clair, largeur: Math.max(0.16, larg(0.4) * 0.3) },
  );
}
const spirale = (x, y, dir, taille, sens) => {
  const pts = [];
  for (let i = 0; i <= 34; i++) {
    const k = i / 34,
      a = dir + sens * (k * k * 6.6),
      pas = taille * (0.075 * (1 - k * 0.86));
    const q = pts.length ? pts[pts.length - 1] : [x, y];
    pts.push(pts.length ? [q[0] + Math.cos(a) * pas, q[1] + Math.sin(a) * pas] : q);
  }
  return pts;
};

// ── L'anneau ──────────────────────────────────────────────────────────────
function anneau(pose) {
  const rad = Math.PI / 180,
    { x, y, r, lacet = 0, bascule = 20, roulis = 0, prof = 1, haut = 1 } = pose,
    cp = Math.cos(bascule * rad),
    sp = Math.sin(bascule * rad),
    cy = Math.cos(lacet * rad),
    sy = Math.sin(lacet * rad),
    cr = Math.cos(roulis * rad),
    sr = Math.sin(roulis * rad);
  // (droite, haut, vers nous) → écran, et la profondeur.
  const proj = ([a, b, d]) => {
    const b1 = b * cp + d * sp,
      d1 = -b * sp + d * cp,
      a2 = a * cy + d1 * sy,
      d2 = -a * sy + d1 * cy,
      X = a2,
      Y = -b1 * haut;
    return [X * cr - Y * sr, X * sr + Y * cr, d2];
  };
  return {
    proj,
    point(th, dh = 0, dr = 0) {
      const a = th * rad,
        R = 1 + dr / r,
        p = proj([Math.sin(a) * r * R, dh, Math.cos(a) * r * prof * R]);
      return [x + p[0], y + p[1], p[2]];
    },
    // Le repère d'une fleur collée à l'anneau, qui regarde dehors et un peu en l'air.
    repere(th, dh, dr, taille, leve = 0.35, tour = 0, ecrase = 0.5) {
      const a = th * rad,
        l = Math.hypot(1, leve),
        n = [Math.sin(a) / l, leve / l, Math.cos(a) / l],
        up = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]],
        lu = Math.hypot(...up),
        u = up.map((v) => v / lu),
        s = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]];
      const S = proj(s),
        U = proj(u),
        P = this.point(th, dh, dr);
      let m = [S[0], S[1], -U[0], -U[1]]; // y local vers le bas
      // On n'écrase pas au-delà de `ecrase` : une fleur vue par la tranche ne se lit plus.
      const det = Math.abs(m[0] * m[3] - m[1] * m[2]);
      if (det < ecrase) {
        const k = (ecrase - det) / (1 - det + 1e-6),
          L = Math.atan2(m[1] - m[2], m[0] + m[3]);
        m = [
          m[0] * (1 - k) + Math.cos(L) * k,
          m[1] * (1 - k) + Math.sin(L) * k,
          m[2] * (1 - k) - Math.sin(L) * k,
          m[3] * (1 - k) + Math.cos(L) * k,
        ];
      }
      return compo([m[0] * taille, m[1] * taille, m[2] * taille, m[3] * taille, P[0], P[1]], tourner(tour));
    },
  };
}

module.exports = { Calque, compo, tourner, appl, encrer, ruban, spirale, anneau, hasard, TRAIT };

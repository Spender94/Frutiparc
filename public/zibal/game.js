/*
 * [Frutiparc] FICHIER PRODUIT par scripts/zibal-integrer.js — ne pas l'éditer.
 *
 * C'est « Zibal 2 », de Sykka7 (https://sykka7.itch.io/5ibal2), gardé tel quel
 * dans sources/zibal-itch/jeu/game.js, avec les retouches du parc : elles sont
 * marquées [Frutiparc] et décrites, une par une, dans le script. Pour changer
 * quelque chose ici, on change le script (ou la source) et on le relance.
 */
/* Zibal 2 — prototype navigateur (JS + Canvas, sans moteur)
 * Mécanique portée de Zibal.hx (Fever, Motion Twin) + règles de Zibal 1 (Frutiparc) :
 * 4 pattes-ressorts, on relance toujours la plus ancienne, gravité, vie qui baisse
 * selon la violence des chocs, fruits à ramasser pour ouvrir le portail, monstres à ne pas réveiller.
 */
(() => {
'use strict';

// [Frutiparc] La page du parc pose ZIBAL_HOTE avant ce fichier (voir scripts/zibal-integrer.js).
const HOTE = window.ZIBAL_HOTE || {};
// [Frutiparc] Les textes : T() du parc (/js/i18n.js) s'il est là, sinon le français écrit ici.
// (`T` désigne plus bas le profil du personnage : d'où TR.)
const gabarit = (fr, p) => String(fr).replace(/\{(\w+)\}/g, (m, k) => (p && k in p ? p[k] : m));
const TR = (cle, fr, p) => (typeof window.T === 'function' ? window.T(cle, fr, p) : gabarit(fr, p));
const TRN = (cle, n, formes, p) => (typeof window.T === 'function' && typeof window.T.n === 'function'
  ? window.T.n(cle, n, formes, p) : gabarit(n > 1 ? formes.other : formes.one, Object.assign({ n }, p)));

// ------------------------------------------------------------------ réglages
const FPS = 40;                 // cadence d'origine des jeux Fever
const STEP = 1000 / FPS;
// Réglages communs + un profil par personnage (choisi dans le menu).
const BASE = {
  legMax: 320,                  // portée max d'un fil (nouveau : sinon il repart)
  radius: 5,                    // rayon de collision (l'original ne testait que le centre)
  maxSpeed: 14,
  seedDamage: 14,
  wakeRadius: 70,
  noiseRadius: 170,             // un gros choc réveille les monstres proches
  noiseImpact: 4,
  restRatio: 0, reel: 0, minRest: 0,
  legDamp: 0,                   // amortisseur dans l'axe de chaque fil tendu (part de la vitesse retirée par image)
};
const CHARS = {
  // Zibal : le classique de Zibal.hx. Lourd, précis, pattes-ressorts tendues jusqu'au mur, fragile.
  orange: Object.assign({}, BASE, {
    name: 'Zibal', hue: null,
    blurb: 'Lourd et précis. Ses pattes-ressorts le tirent jusqu\'au mur. Fragile : chaque choc fait mal.',
    gravity: 0.40,              // zibal.weight (0.3 d'origine) : Zibal plus lourd
    friction: 0.95,             // zibal.frict d'origine
    legK: 0.011,                // force = distance * 0.011 (0.01 dans updateFoot) : la tension reste dominante
    legDamp: 0,                 // amortisseur dans l'axe des fils : désactivé (testé à 0,06)
    legMax: 210,                // portée max d'un fil (320 avant) : des fils plus courts, moins d'élan
    legPullMax: 130,            // au-delà de cette distance la force n'augmente plus (évite l'effet lance-pierre)
    legSpeed: 20,               // FOOT_SPEED
    restitution: 0.2,
    touchDamage: 0.3,           // frottement contre la paroi, par frame
    impactThreshold: 1.2,
    impactDamage: 5,            // par unité de vitesse au-delà du seuil (recalé sur le poids plus élevé)
    legNext: [[24, 1, -0.07], [3, 1, -0.02]],    // [inutilisé, rouge du bout] : la patte qui va lâcher part de l'orange normal
    shade: 'rgba(184, 79, 0, 0.6)',      // ombre interne : orange brûlé
    castShade: '184, 79, 0',             // ombre sur la base des pattes
  }),
  // Zibelle : pattes élastiques (longueur au repos qui se rétracte), légère, garde son élan, rebondit.
  pink: Object.assign({}, BASE, {
    name: 'Zibelle', hue: 328,
    blurb: 'Légère et rebondissante. Ses pattes élastiques se rétractent doucement : on joue avec l\'élan et les balancements. Encaisse mieux les chocs.',
    gravity: 0.2,
    friction: 0.968,
    legK: 0.022,
    legPullMax: 80,
    legSpeed: 26,
    legMax: 260,
    restRatio: 0.6,             // au contact, le fil se règle à 60 % de la distance…
    reel: 0.35,                 // …puis se rétracte de 0,35 px par image…
    minRest: 28,                // …jusqu'à 28 px
    restitution: 0.55,
    maxSpeed: 12,
    touchDamage: 0.35,
    impactThreshold: 2.4,
    impactDamage: 3.5,
    legNext: [[318, 0.95, -0.06], [340, 1, -0.04]],
    shade: 'rgba(176, 42, 108, 0.55)',
    castShade: '176, 42, 108',
  }),
};
// Version de présentation (presentation.html) : Zibal seul, grottes générées seulement.
const CFG = window.ZIBAL_CONFIG || {};
if (CFG.presentation) delete CHARS.pink;
let T = CHARS.orange;

const A = window.ZIBAL_ASSETS;

// Recolore un SVG : les tons orangés prennent la teinte voulue (luminosité et saturation conservées).
function tintSvg(svg, hue, satMul = 0.85, lightAdd = 0.08, hMin = 10, hMax = 55, sMin = 0.35) {
  const hsl = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s2 = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s2, l];
  };
  return svg.replace(/rgb\((\d+),(\d+),(\d+)\)/g, (m, r, g, b) => {
    const [h, sat, l] = hsl(+r, +g, +b);
    if (sat < sMin || h < hMin || h > hMax) return m;
    return 'hsl(' + hue + ',' + Math.round(Math.min(1, sat * satMul) * 100) + '%,' + Math.round(clamp(l + lightAdd, 0.1, 0.78) * 100) + '%)';
  });
}
const tinted = (a, hue, satMul, lightAdd) => hue == null ? a : Object.assign({}, a, { svg: tintSvg(a.svg, hue, satMul, lightAdd) });
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');

// ------------------------------------------------------------------ outils
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const store = {
  get(k, d) { try { const v = localStorage.getItem('zibal2.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('zibal2.' + k, JSON.stringify(v)); } catch (e) {} },
};

function loadImage(svg) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => { console.warn('image non chargée'); res(null); };   // ne bloque jamais le démarrage
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

const SPRITE_SCALE = 3;
async function sprite(a) {
  const img = await loadImage(a.svg);
  const s = SPRITE_SCALE;
  const c = document.createElement('canvas');
  c.width = Math.ceil(a.w * s); c.height = Math.ceil(a.h * s);
  if (img) c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { c, x: a.x, y: a.y, w: a.w, h: a.h, s, img };
}
function draw(sp, x, y, rot = 0, sx = 1, sy = sx, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(sx / sp.s, sy / sp.s);
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.drawImage(sp.c, sp.x * sp.s, sp.y * sp.s);
  ctx.restore();
}

// ------------------------------------------------------------------ bruit (grottes générées)
function valueNoise(r, cell) {
  const tab = new Float32Array(256 * 256);
  for (let i = 0; i < tab.length; i++) tab[i] = r();
  const sm = t => t * t * (3 - 2 * t);
  return (x, y) => {
    x /= cell; y /= cell;
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const g = (i, j) => tab[((j & 255) << 8) | (i & 255)];
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), xf), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), xf), yf);
  };
}

// Bruit de gradient (type Perlin), domaine tourné : formes organiques sans bords alignés sur la grille.
function gradNoise(r, cell) {
  const perm = new Uint8Array(512), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const GX = [], GY = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + 0.2; GX.push(Math.cos(a)); GY.push(Math.sin(a)); }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const rot = 0.61 + r(), ca = Math.cos(rot), sa = Math.sin(rot), ox = r() * 256, oy = r() * 256;
  return (x0, y0) => {
    const x = (x0 * ca - y0 * sa) / cell + ox, y = (x0 * sa + y0 * ca) / cell + oy;
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const g = (i, j, dx, dy) => { const h = perm[(perm[(xi + i) & 255] + yi + j) & 511] & 15; return GX[h] * dx + GY[h] * dy; };
    const u = fade(xf), v = fade(yf);
    const n = lerp(lerp(g(0, 0, xf, yf), g(1, 0, xf - 1, yf), u), lerp(g(0, 1, xf, yf - 1), g(1, 1, xf - 1, yf - 1), u), v);
    return clamp(n * 0.9 + 0.5, 0, 1);
  };
}

// ------------------------------------------------------------------ niveaux
const PAL = {
  bg: [58, 49, 24], bg2: [70, 59, 29],
  rock: [165, 140, 65], rockMid: [133, 113, 52], rockDark: [113, 96, 45],
  grass: [115, 177, 52], grassDark: [96, 148, 44],
};

// Résolution du décor : 2x si possible, plafonnée à ~8 Mpx pour ménager la mémoire des canvas (Safari / mobiles).
function artScaleFor(w, h) { return Math.max(1, Math.min(2, Math.sqrt(8e6 / (w * h)))); }
// Libère tout de suite la mémoire des canvas d'un niveau (sinon certains navigateurs saturent et affichent du noir).
function freeLevel(L) {
  if (!L) return;
  for (const c of [L.art, L.backdrop]) if (c && c.width) { c.width = 0; c.height = 0; }
}
function makeBackdrop(w, h, seed) {
  const c = document.createElement('canvas');
  const s = 0.5; // fond basse résolution, étiré
  c.width = Math.ceil(w * s); c.height = Math.ceil(h * s);
  const g = c.getContext('2d');
  const im = g.createImageData(c.width, c.height);
  const n = valueNoise(rng(seed ^ 0x9e37), 40);
  for (let y = 0, p = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, p += 4) {
    const v = n(x, y), t = clamp((v - 0.52) / 0.1, 0, 1);
    im.data[p] = lerp(PAL.bg[0], PAL.bg2[0], t); im.data[p + 1] = lerp(PAL.bg[1], PAL.bg2[1], t); im.data[p + 2] = lerp(PAL.bg[2], PAL.bg2[2], t); im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

// Grottes de Zibal 1 : on rend le décor vectoriel, la roche opaque = mur.
async function classicLevel(i) {
  const a = A.caves[i];
  const img = await loadImage(a.svg);
  if (!img) throw new Error('décor de la grotte ' + (i + 1) + ' illisible');
  const w = Math.round(a.w), h = Math.round(a.h);
  const RS = artScaleFor(w, h);
  const art = document.createElement('canvas');
  art.width = w * RS; art.height = h * RS;
  art.getContext('2d').drawImage(img, 0, 0, art.width, art.height);
  const m = document.createElement('canvas');
  m.width = w; m.height = h;
  const mg = m.getContext('2d', { willReadFrequently: true });
  mg.drawImage(img, 0, 0, w, h);
  const d = mg.getImageData(0, 0, w, h).data;
  const solid = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) solid[p] = d[p * 4 + 3] > 140 ? 1 : 0;
  return { kind: 'classic', index: i, w, h, solid, art, artScale: RS, backdrop: makeBackdrop(w, h, i + 1) };
}

// Grottes générées : vers de terre qui creusent + bruit, rendu dans la palette d'origine.
function generatedLevel(seed, n, opts = {}) {
  const r = rng(seed);
  const G = 8;
  const W = opts.sky ? SKY_GEN.w(n) : opts.rise ? RISE_GEN.w(n) : Math.min(900 + n * 110, 2400), H = opts.sky ? SKY_GEN.h(n) : opts.rise ? RISE_GEN.h(n) : Math.min(640 + n * 70, 1500);
  const gw = Math.ceil(W / G) + 1, gh = Math.ceil(H / G) + 1;
  const field = new Float32Array(gw * gh);
  const carve = (cx, cy, rad) => {
    const x0 = Math.max(0, Math.floor((cx - rad) / G)), x1 = Math.min(gw - 1, Math.ceil((cx + rad) / G));
    const y0 = Math.max(0, Math.floor((cy - rad) / G)), y1 = Math.min(gh - 1, Math.ceil((cy + rad) / G));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x * G - cx, dy = y * G - cy;
      const v = 1 - Math.sqrt(dx * dx + dy * dy) / rad;
      const k = y * gw + x;
      if (v > field[k]) field[k] = v;
    }
  };
  let style, pts;
  if (opts.sky) {
    // Grands espaces : une immense salle d'air, bordée de roche, où flottent des îles rocheuses (dessus plat, dessous en pointe).
    // Les îles sont semées à distance de patte les unes des autres (échantillonnage de Poisson) : jamais de vide infranchissable.
    style = 'sky';
    field.fill(0.95);
    const stamp = (cx, cy, rx, ry) => {   // une boule de roche (ellipse) dans le champ
      const x0 = Math.max(0, Math.floor((cx - rx) / G)), x1 = Math.min(gw - 1, Math.ceil((cx + rx) / G));
      const y0 = Math.max(0, Math.floor((cy - ry) / G)), y1 = Math.min(gh - 1, Math.ceil((cy + ry) / G));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = (x * G - cx) / rx, dy = (y * G - cy) / ry, v = 1 - Math.sqrt(dx * dx + dy * dy);
        if (v > 0) { const k = y * gw + x; field[k] = Math.min(field[k], 0.95 - v * 1.6); }
      }
    };
    const margin = 120, safe = { x: margin + 30, y: H * (0.35 + r() * 0.3) };   // un coin d'air dégagé près du bord gauche (départ)
    pts = [safe];
    const isl = [], sp = SKY_GEN.spacing;
    for (let t = 0; t < 3000 && isl.length < 200; t++) {
      const x = margin + r() * (W - 2 * margin), y = margin + 20 + r() * (H - 2 * margin - 40);
      if (Math.hypot(x - safe.x, y - safe.y) < 120) continue;
      if (isl.some(o => Math.hypot((o.x - x) * 0.8, o.y - y) < sp[0])) continue;
      isl.push({ x, y });
    }
    for (const o of isl) {
      const rx = SKY_GEN.rx[0] + r() * (SKY_GEN.rx[1] - SKY_GEN.rx[0]), ry = rx * (0.3 + r() * 0.15);
      stamp(o.x, o.y, rx, ry);                                                           // le corps de l'île
      stamp(o.x + (r() - 0.5) * rx * 0.6, o.y - ry * 0.25, rx * (0.5 + r() * 0.3), ry * 0.8); // bosse au-dessus
      let px = o.x, py = o.y + ry * 0.4, pr = rx * 0.7;                                   // dessous en pointe, qui s'effile
      for (let k = 0; k < 3 && pr > 10; k++) { py += pr * 0.45; px += (r() - 0.5) * pr * 0.4; stamp(px, py, pr, pr * 0.75); pr *= 0.6; }
      o.rx = rx;
    }
    // la roche du pourtour : quelques gros reliefs qui sortent du sol, du plafond et des murs
    for (let i = 0, nb = Math.round((W + H) / 260); i < nb; i++) {
      const side = Math.floor(r() * 4), t = 0.1 + r() * 0.8, R = 50 + r() * 70;
      const x = side < 2 ? t * W : side === 2 ? 0 : W, y = side < 2 ? (side === 0 ? 0 : H) : t * H;
      if (Math.hypot(x - safe.x, y - safe.y) < R + 110) continue;
      stamp(x, y, R * (side < 2 ? 1.3 : 0.9), R * (side < 2 ? 1 : 1.3));
    }
  } else if (!opts.rise) {
    // style de la grotte : galeries étroites, grandes cavernes ouvertes, ou un mélange
    const roll = r();
    style = n === 0 ? 'mixed' : roll < 0.4 ? 'open' : roll < 0.72 ? 'mixed' : 'narrow';
    const ST = {
      open:   { ch: [140, 90], tun: [56, 100], shrink: 0.02, caverns: 2 + Math.floor(n / 3) },
      mixed:  { ch: [95, 75],  tun: [34, 70],  shrink: 0.03, caverns: 1 },
      narrow: { ch: [70, 55],  tun: [30, 62],  shrink: 0.04, caverns: 0 },
    }[style];
    const margin = 110;
    const rp = () => ({ x: margin + r() * (W - 2 * margin), y: margin + r() * (H - 2 * margin) });
    // points de passage : du bord gauche vers le bord droit, en zigzag
    const k = Math.min(3 + Math.floor(n / 2), 8);
    pts = [];
    for (let i = 0; i <= k; i++) {
      const t = i / k;
      pts.push({ x: margin + t * (W - 2 * margin) + (r() - 0.5) * 80, y: margin + r() * (H - 2 * margin) });
    }
    const narrow = clamp(1 - n * ST.shrink, 0.6, 1);
    let rad = 40;
    const worm = (a, b, rmin, rmax) => {
      let x = a.x, y = a.y, ang = Math.atan2(b.y - y, b.x - x);
      for (let s = 0; s < 600; s++) {
        const want = Math.atan2(b.y - y, b.x - x);
        let da = want - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        ang += da * 0.15 + (r() - 0.5) * 0.7;
        x += Math.cos(ang) * 9; y += Math.sin(ang) * 9;
        x = clamp(x, margin, W - margin); y = clamp(y, margin, H - margin);
        rad = clamp(rad + (r() - 0.5) * 8, rmin, rmax);
        carve(x, y, rad);
        if (Math.hypot(b.x - x, b.y - y) < 20) break;
      }
    };
    for (let i = 0; i < pts.length; i++) {
      carve(pts[i].x, pts[i].y, (ST.ch[0] * 0.75 + r() * ST.ch[1]) * (i === 0 || i === pts.length - 1 ? 1 : narrow));
      if (i > 0) worm(pts[i - 1], pts[i], ST.tun[0] * narrow + 8, ST.tun[1] * narrow + 8);
    }
    // grandes cavernes (où flottent les plateformes herbeuses)
    for (let i = 0; i < ST.caverns; i++) {
      const p = pts[1 + Math.floor(r() * Math.max(1, pts.length - 2))];
      const R0 = Math.min(150 + r() * 110, Math.min(W, H) * 0.32);
      carve(p.x, p.y, R0);
      carve(p.x + (r() - 0.5) * R0, p.y + (r() - 0.5) * R0 * 0.6, R0 * 0.8);
    }
    // galeries secondaires (culs-de-sac, où l'on cache des fruits)
    const branches = 1 + Math.floor(r() * 2) + Math.floor(n / 3);
    for (let i = 0; i < branches; i++) {
      const a = pts[1 + Math.floor(r() * (pts.length - 2))] || pts[0];
      worm(a, rp(), 26, 50);
      carve(a.x, a.y, 40);
    }
  } else {
    // Grotte verticale (mode « eau qui monte ») : départ en bas, portail en haut. Deux couloirs qui serpentent
    // et communiquent par endroits (plusieurs chemins), des salles, et des poches latérales peu profondes :
    // jamais de longue descente pour aller chercher un fruit pendant que l'eau monte.
    style = r() < 0.5 ? 'open' : 'mixed';
    const roomy = style === 'open', margin = 100, levels = RISE_GEN.levels(H), step = (H - 2 * margin) / levels;
    const lane = side => {
      const out = [];
      for (let i = 0; i <= levels; i++) {
        const zig = (i + side) % 2 ? 0.8 : 0.2, mid = i === 0 || i === levels;
        out.push({ x: margin + (mid ? 0.5 : zig + (r() - 0.5) * 0.3) * (W - 2 * margin),
                   y: H - margin - i * step + (mid ? 0 : (r() - 0.5) * step * 0.35) });
      }
      return out;
    };
    const A = lane(0), B = lane(1);
    B[0] = A[0]; B[levels] = A[levels];
    pts = A;
    let rad = 36;
    const wormV = (a, b, rmin, rmax) => {
      let x = a.x, y = a.y, ang = Math.atan2(b.y - y, b.x - x);
      for (let s = 0; s < 600; s++) {
        const want = Math.atan2(b.y - y, b.x - x);
        let da = want - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        ang += da * 0.18 + (r() - 0.5) * 0.7;
        x += Math.cos(ang) * 9; y += Math.sin(ang) * 9;
        x = clamp(x, margin, W - margin); y = clamp(y, margin, H - margin);
        rad = clamp(rad + (r() - 0.5) * 8, rmin, rmax);
        carve(x, y, rad);
        if (Math.hypot(b.x - x, b.y - y) < 20) break;
      }
    };
    for (let i = 0; i <= levels; i++) {
      carve(A[i].x, A[i].y, (roomy ? 72 : 58) + r() * 40);
      if (i > 0 && i < levels) carve(B[i].x, B[i].y, (roomy ? 62 : 50) + r() * 34);
      if (i > 0) { wormV(A[i - 1], A[i], 36, roomy ? 72 : 58); wormV(B[i - 1], B[i], 32, roomy ? 64 : 52); }
      if (i > 0 && i < levels && r() < 0.45) wormV(A[i], B[i], 30, 50);   // passage entre les deux couloirs
    }
    // grandes salles (plateformes flottantes, points d'accroche en plein vide)
    for (let c = 0, nc = roomy ? 2 + Math.floor(levels / 5) : 1; c < nc; c++) {
      const lv = 1 + Math.floor(r() * (levels - 1)), p = (r() < 0.5 ? A : B)[lv];
      const R0 = Math.min(120 + r() * 90, W * 0.3);
      carve(p.x, p.y, R0); carve(p.x + (r() - 0.5) * R0, p.y + (r() - 0.5) * R0 * 0.6, R0 * 0.8);
    }
    // poches latérales : sur le côté ou vers le haut, à peine plus bas que leur entrée
    for (let i = 0, np = 2 + Math.floor(levels / 2); i < np; i++) {
      const lv = 1 + Math.floor(r() * (levels - 1)), a = (r() < 0.5 ? A : B)[lv];
      const t = { x: clamp(a.x + (r() < 0.5 ? -1 : 1) * (110 + r() * 150), margin, W - margin), y: clamp(a.y - r() * 150 + RISE_GEN.pocketDip, margin, H - margin) };
      wormV(a, t, 24, 44); carve(t.x, t.y, 38 + r() * 14);
    }
  }
  // relief
  const nz = valueNoise(r, 7);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const kk = y * gw + x;
    field[kk] += (nz(x, y) - 0.5) * 0.55;
    const e = Math.min(x, y, gw - 1 - x, gh - 1 - y) * G;   // distance au bord en px
    if (e < 70) field[kk] -= (1 - e / 70) * 0.9 + (nz(x + 99, y) * 0.3);
    if (x < 2 || y < 2 || x > gw - 3 || y > gh - 3) field[kk] = -1;
  }
  const TH = 0.28;
  // une seule poche d'air : on rebouche (dans le champ) tout ce qui n'est pas relié au départ
  {
    const seen = new Uint8Array(gw * gh), q = [];
    const s0 = Math.round(pts[0].y / G) * gw + Math.round(pts[0].x / G);
    seen[s0] = 1; q.push(s0);
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % gw;
      for (const n2 of [p - 1, p + 1, p - gw, p + gw]) {
        if (n2 < 0 || n2 >= gw * gh || Math.abs((n2 % gw) - x) > 1 || seen[n2] || field[n2] <= TH) continue;
        seen[n2] = 1; q.push(n2);
      }
    }
    for (let k = 0; k < gw * gh; k++) if (!seen[k] && field[k] > TH) field[k] = TH - 0.05;
  }
  // pas de micro-blocs : un îlot de roche qui ne touche aucune paroi et fait moins de ~80 x 80 px redevient de l'air
  let islets = 0;
  {
    const lab = new Uint8Array(gw * gh), q = [];
    for (let s0 = 0; s0 < gw * gh; s0++) {
      if (lab[s0] || field[s0] > TH) continue;
      q.length = 0; q.push(s0); lab[s0] = 1; let border = false;
      for (let i = 0; i < q.length; i++) {
        const p = q[i], x = p % gw, y = (p / gw) | 0;
        if (x === 0 || y === 0 || x === gw - 1 || y === gh - 1) border = true;
        for (const n2 of [p - 1, p + 1, p - gw, p + gw]) {
          if (n2 < 0 || n2 >= gw * gh || lab[n2] || field[n2] > TH || Math.abs((n2 % gw) - x) > 1) continue;
          lab[n2] = 1; q.push(n2);
        }
      }
      if (!border && q.length < (opts.sky ? 14 : 100)) { islets++; for (const p of q) field[p] = TH + 0.06; }
    }
  }
  const w = W, h = H, RS = artScaleFor(W, H);
  // Ombrage façon décors de Zibal 1 : deux tons seulement. Le brun foncé colle aux parois sur une
  // épaisseur très variable, la roche claire forme de gros blocs arrondis plus loin, plus quelques
  // longues veines effilées. Tout est calculé sur la distance réelle à la galerie, puis flouté.
  const dist = new Float32Array(gw * gh);
  for (let k = 0; k < gw * gh; k++) dist[k] = field[k] > TH ? 0 : 1e6;
  const D1 = 1, D2 = Math.SQRT2;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const k = y * gw + x; let v = dist[k];
    if (x > 0) v = Math.min(v, dist[k - 1] + D1);
    if (y > 0) { v = Math.min(v, dist[k - gw] + D1); if (x > 0) v = Math.min(v, dist[k - gw - 1] + D2); if (x < gw - 1) v = Math.min(v, dist[k - gw + 1] + D2); }
    dist[k] = v;
  }
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) {
    const k = y * gw + x; let v = dist[k];
    if (x < gw - 1) v = Math.min(v, dist[k + 1] + D1);
    if (y < gh - 1) { v = Math.min(v, dist[k + gw] + D1); if (x < gw - 1) v = Math.min(v, dist[k + gw + 1] + D2); if (x > 0) v = Math.min(v, dist[k + gw - 1] + D2); }
    dist[k] = v;
  }
  const big = gradNoise(r, 11), lobe = gradNoise(r, 19), vein = gradNoise(r, 15), taper = gradNoise(r, 8);
  const lightF = new Float32Array(gw * gh), veinF = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const k = y * gw + x, d = dist[k] * G;
    // épaisseur d'ombre le long des parois : de ~6 px à ~170 px selon l'endroit
    let lf = d - (6 + 165 * Math.pow(big(x, y), 2.2));
    // grandes langues d'ombre au cœur de la roche, qui séparent les blocs clairs
    const lo = lobe(x + 57, y);
    if (lo > 0.56) lf = Math.min(lf, (0.56 - lo) * 900);
    lightF[k] = lf;
    const t = clamp((taper(x + 31, y) - 0.4) * 3, 0, 1);              // les veines s'effilent aux bouts
    veinF[k] = d < 30 ? -1 : 0.04 * t - Math.abs(vein(x, y) - 0.5);
  }
  const edge = f => { for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (x < 1 || y < 1 || x > gw - 2 || y > gh - 2) f[y * gw + x] = -1; };
  blurGrid(lightF, gw, gh, 2, 3); edge(lightF);
  blurGrid(veinF, gw, gh, 1, 2); edge(veinF);
  const caves = isoPath(field, gw, gh, G, TH);
  let fossils = [];
  const art = document.createElement('canvas');
  art.width = w * RS; art.height = h * RS;
  const g = art.getContext('2d');
  g.scale(RS, RS);
  const rgb = c => 'rgb(' + c + ')';
  g.fillStyle = rgb(PAL.rockMid); g.fillRect(0, 0, w, h);
  g.fillStyle = rgb(PAL.rock); g.fill(isoPath(lightF, gw, gh, G, 0, 3000).path, 'evenodd');
  g.fillStyle = rgb(PAL.rockMid); g.fill(isoPath(veinF, gw, gh, G, 0, 400).path, 'evenodd');
  // galeries : on troue la roche
  g.globalCompositeOperation = 'destination-out';
  g.fill(caves.path, 'evenodd');
  g.globalCompositeOperation = 'source-over';
  const fAt = (px, py) => {
    const fx = clamp(px / G, 0, gw - 1.001), fy = clamp(py / G, 0, gh - 1.001), xi = fx | 0, yi = fy | 0, tx = fx - xi, ty = fy - yi, k0 = yi * gw + xi;
    return lerp(lerp(field[k0], field[k0 + 1], tx), lerp(field[k0 + gw], field[k0 + gw + 1], tx), ty);
  };
  const airAt = (px, py, m = 0.03) => fAt(px, py) > TH + m;
  // fossiles pris dans la roche (squelettes de Pioupiouz) : jamais au bord d'une galerie
  const decor = [];   // décors dessinés en vectoriel à l'affichage (net à toute taille), dans l'ordre
  {
    const rf = rng((seed * 4099 + 71) >>> 0);   // tirage à part : ne change pas le reste de la grotte
    const kinds = FOSSIL.kinds.filter(k => S.props[k[0]]), tw = kinds.reduce((t, k) => t + k[1], 0);
    const n = !tw || rf() >= FOSSIL.chance ? 0 : 1 + (w * h > 2.5e6 && rf() < 0.5 ? 1 : 0);
    const placed = [];
    for (let k = 0, tries = 0; k < n && tries < 120; tries++) {
      let pick = rf() * tw, kd = kinds[0];
      for (const k2 of kinds) if ((pick -= k2[1]) < 0) { kd = k2; break; }
      const sp = S.props[kd[0]], sc = kd[2] + rf() * (kd[3] - kd[2]);
      const hw = sp.w * sc / 2 + FOSSIL.margin, hh = sp.h * sc / 2 + FOSSIL.margin;
      const x = hw + rf() * (w - 2 * hw), y = hh + rf() * (h - 2 * hh), flip = rf() < 0.5, rot = (rf() - 0.5) * 0.5;
      let ok = !placed.some(o => Math.abs(o.x - x) < hw + o.hw && Math.abs(o.y - y) < hh + o.hh);
      for (let yy = y - hh; yy <= y + hh && ok; yy += 6) for (let xx = x - hw; xx <= x + hw; xx += 6) if (fAt(xx, yy) > TH - 0.01) { ok = false; break; }
      if (!ok) continue;
      decor.push({ sp, x, y, rot, sc, flip, rock: true });
      placed.push({ x, y, hw, hh, kind: kd[0] }); k++;
    }
    fossils = placed;
  }
  // bordure intérieure de la roche, en aplat comme le reste du décor : bande brune foncée de largeur variable le long des galeries.
  // Sous l'herbe, elle commence sous la dalle verte et en épouse la forme (gd : point de paroi -> épaisseur d'herbe).
  const drawInnerBorder = gd => {
    const rb = rng((seed * 7919 + 13) >>> 0);   // tirage à part : ne change pas les grottes existantes
    const wN = gradNoise(rb, 60);
    const rockClip = new Path2D(); rockClip.rect(0, 0, w, h); rockClip.addPath(caves.path);
    g.save(); g.clip(rockClip, 'evenodd'); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const loop of caves.loops) {
      const m = loop.length; if (m < 6) continue;
      const pts = [];
      for (let i = 0; i < m; i++) {
        const p0 = loop[i], x = p0[0], y = p0[1];
        const d0 = gd.get(p0) || 0;                                       // épaisseur de l'herbe posée sur ce point
        const bw = INNER.w[0] + (INNER.w[1] - INNER.w[0]) * clamp((wN(x, y) - 0.2) / 0.6, 0, 1);
        pts.push({ x, y, bw: bw + d0 });
      }
      // bande foncée : trait centré sur la paroi, deux fois plus large, dont seule la moitié côté roche reste
      g.strokeStyle = 'rgb(' + INNER.dark + ')';
      for (let i = 0; i < m; i++) {
        const a = pts[i], b = pts[(i + 1) % m];
        g.lineWidth = a.bw + b.bw; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
    }
    // liseré brun plus foncé tout au bord du terrain (l'herbe le recouvre là où elle est posée)
    g.strokeStyle = 'rgb(' + EDGE_RIM.color + ')'; g.lineWidth = EDGE_RIM.w * 2; g.stroke(caves.path);
    g.restore();
  };
  // contours des galeries avec normale (vers l'air) : sols et plafonds
  const floors = [], ceilings = [];
  for (const loop of caves.loops) {
    const m = loop.length;
    let fr = null, cr = null;
    for (let i = 0; i < m; i++) {
      const a0 = loop[(i - 2 + m) % m], a1 = loop[(i + 2) % m], p0 = loop[i];
      const dx = a1[0] - a0[0], dy = a1[1] - a0[1], l = Math.hypot(dx, dy) || 1;
      let nx = -dy / l, ny = dx / l;
      if (fAt(p0[0] + nx * 4, p0[1] + ny * 4) < TH) { nx = -nx; ny = -ny; }
      const pt = { x: p0[0], y: p0[1], nx, ny, src: p0 };
      if (ny < -0.62) { if (!fr) floors.push(fr = []); fr.push(pt); } else fr = null;
      if (ny > 0.6) { if (!cr) ceilings.push(cr = []); cr.push(pt); } else cr = null;
    }
  }
  // plateformes herbeuses flottantes (découpées dans les décors de Zibal 1), solides
  const islands = [];
  const nIsl = { open: 2 + Math.floor(r() * 3), mixed: 1 + Math.floor(r() * 2), narrow: Math.floor(r() * 2), sky: 3 + Math.floor(r() * 3) }[style];
  for (let i = 0, tries = 0; i < nIsl && S.islands.length && tries < 400; tries++) {
    const im = S.islands[Math.floor(r() * S.islands.length)];
    const sc = 0.55 + r() * 0.45, iw = im.w * sc, ih = im.h * sc;
    const cx = 60 + r() * (w - 120), cy = 60 + r() * (h - 120), M = 30;
    let ok = true;
    for (let yy = cy - ih / 2 - M; yy <= cy + ih / 2 + M && ok; yy += 8)
      for (let xx = cx - iw / 2 - M; xx <= cx + iw / 2 + M; xx += 8) if (!airAt(xx, yy, 0.05)) { ok = false; break; }
    for (const o of islands) if (Math.abs(o.x - cx) < (o.w + iw) / 2 + 40 && Math.abs(o.y - cy) < (o.h + ih) / 2 + 40) ok = false;
    if (!ok) continue;
    islands.push({ im, x: cx, y: cy, w: iw, h: ih, sc, flip: r() < 0.5 }); i++;
  }
  const drawIsland = (ctx2, o) => {   // masque de collision ; l'affichage passe par la couche décor
    ctx2.save(); ctx2.translate(o.x, o.y); ctx2.scale((o.flip ? -1 : 1) * o.sc / o.im.s, o.sc / o.im.s);
    ctx2.drawImage(o.im.c, o.im.x * o.im.s, o.im.y * o.im.s); ctx2.restore();
  };
  // herbe en dalles épaisses (dessus clair, lèvre foncée, bouts arrondis), comme les plateformes d'origine
  const slab = (run, thick, lift, col) => {
    const m = run.length; g.fillStyle = col; g.beginPath();
    for (let i = 0; i < m; i++) {
      const t = Math.pow(Math.sin(Math.PI * (i / (m - 1))), 0.4), p = run[i];
      g.lineTo(p.x + p.nx * lift * t, p.y + p.ny * lift * t);
    }
    for (let i = m - 1; i >= 0; i--) {
      const t = Math.pow(Math.sin(Math.PI * (i / (m - 1))), 0.4), p = run[i];
      g.lineTo(p.x - p.nx * thick * t, p.y - p.ny * thick * t);
    }
    g.closePath(); g.fill();
  };
  const grassRuns = [], grassDepth = new Map();
  for (const run of floors) {
    if (run.length < 5) continue;
    const len = Math.hypot(run[run.length - 1].x - run[0].x, run[run.length - 1].y - run[0].y);
    const th = Math.min(11 + r() * 11, 7 + len * 0.14);
    grassRuns.push([run, th]);
    const m = run.length;
    for (let i = 0; i < m; i++) grassDepth.set(run[i].src, (th + GRASS_RIM.w) * Math.pow(Math.sin(Math.PI * (i / (m - 1))), 0.4));
  }
  drawInnerBorder(grassDepth);   // la bordure passe sous l'herbe
  for (const [run, th] of grassRuns) {
    slab(run, th + GRASS_RIM.w, 3, 'rgb(' + GRASS_RIM.color + ')');   // liseré vert foncé sous l'herbe
    slab(run, th, 3, rgb(PAL.grassDark));
    slab(run, th * 0.55, 3, rgb(PAL.grass));
  }
  for (const o of islands) decor.push({ sp: o.im, x: o.x, y: o.y, rot: 0, sc: o.sc, flip: o.flip, island: true });
  // masque de collision (1 px = 1 unité monde) : roche + plateformes, puis les décors acceptés
  const mc = document.createElement('canvas'); mc.width = w; mc.height = h;
  const mg = mc.getContext('2d', { willReadFrequently: true });
  mg.fillRect(0, 0, w, h); mg.globalCompositeOperation = 'destination-out'; mg.fill(caves.path, 'evenodd');
  mg.globalCompositeOperation = 'source-over';
  for (const o of islands) drawIsland(mg, o);  // les plateformes sont solides
  // Carte grossière du passage (cases de 4 px) : une case est praticable si aucune roche à moins de 8 px.
  const C = 4, cw = Math.ceil(w / C), chh = Math.ceil(h / C), DIL = 2;
  const Bk = new Uint8Array(cw * chh), Pa = new Uint8Array(cw * chh);
  {
    const d0 = mg.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d0[(y * w + x) * 4 + 3] > 127) Bk[((y / C) | 0) * cw + ((x / C) | 0)] = 1;
  }
  const computeP = (x0, y0, x1, y1) => {
    let lost = 0;
    for (let y = Math.max(0, y0); y <= Math.min(chh - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(cw - 1, x1); x++) {
      let ok = 1;
      for (let j = -DIL; j <= DIL && ok; j++) for (let i = -DIL; i <= DIL; i++) {
        const xx = x + i, yy = y + j;
        if (xx < 0 || yy < 0 || xx >= cw || yy >= chh || Bk[yy * cw + xx]) { ok = 0; break; }
      }
      const k = y * cw + x; if (Pa[k] && !ok) lost++; Pa[k] = ok;
    }
    return lost;
  };
  computeP(0, 0, cw - 1, chh - 1);
  let startCell = -1;
  {
    const sx = (pts[0].x / C) | 0, sy = (pts[0].y / C) | 0;
    for (let rr = 0; rr < 30 && startCell < 0; rr++) for (let j = -rr; j <= rr && startCell < 0; j++) for (let i = -rr; i <= rr; i++) {
      const xx = sx + i, yy = sy + j; if (xx >= 0 && yy >= 0 && xx < cw && yy < chh && Pa[yy * cw + xx]) { startCell = yy * cw + xx; break; }
    }
  }
  const seen = new Int32Array(cw * chh), qq = new Int32Array(cw * chh); let mark = 0;
  const reach = () => {
    mark++; let qh = 0, qt = 0, cnt = 0; if (startCell < 0) return 0;
    qq[qt++] = startCell; seen[startCell] = mark;
    while (qh < qt) {
      const p = qq[qh++], x = p % cw; cnt++;
      if (x > 0 && Pa[p - 1] && seen[p - 1] !== mark) { seen[p - 1] = mark; qq[qt++] = p - 1; }
      if (x < cw - 1 && Pa[p + 1] && seen[p + 1] !== mark) { seen[p + 1] = mark; qq[qt++] = p + 1; }
      if (p >= cw && Pa[p - cw] && seen[p - cw] !== mark) { seen[p - cw] = mark; qq[qt++] = p - cw; }
      if (p < cw * (chh - 1) && Pa[p + cw] && seen[p + cw] !== mark) { seen[p + cw] = mark; qq[qt++] = p + cw; }
    }
    return cnt;
  };
  let reachable = reach();
  // éléments de décor : solides, sans se superposer ni couper le chemin
  const stamp = (ctx2, sp, x, y, rot, sc, flip) => {
    ctx2.save(); ctx2.translate(x, y); ctx2.rotate(rot); ctx2.scale((flip ? -1 : 1) * sc / sp.s, sc / sp.s);
    ctx2.drawImage(sp.c, sp.x * sp.s, sp.y * sp.s); ctx2.restore();
  };
  const taken = [];
  const tmp = document.createElement('canvas'), tg = tmp.getContext('2d', { willReadFrequently: true });
  const tryPlace = (sp, x, y, rot, sc, flip) => {
    const ca = Math.cos(rot), sa = Math.sin(rot), fx = flip ? -1 : 1;
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    for (const [u, v] of [[sp.x, sp.y], [sp.x + sp.w, sp.y], [sp.x, sp.y + sp.h], [sp.x + sp.w, sp.y + sp.h]]) {
      const px = u * sc * fx, py = v * sc, X = x + px * ca - py * sa, Y = y + px * sa + py * ca;
      bx0 = Math.min(bx0, X); by0 = Math.min(by0, Y); bx1 = Math.max(bx1, X); by1 = Math.max(by1, Y);
    }
    bx0 = Math.floor(bx0) - 1; by0 = Math.floor(by0) - 1; bx1 = Math.ceil(bx1) + 1; by1 = Math.ceil(by1) + 1;
    if (bx0 < 0 || by0 < 0 || bx1 >= w || by1 >= h) return false;
    for (const t of taken) if (bx0 < t.x1 && bx1 > t.x0 && by0 < t.y1 && by1 > t.y0) return false;
    const tw = bx1 - bx0, th2 = by1 - by0;
    tmp.width = tw; tmp.height = th2;
    stamp(tg, sp, x - bx0, y - by0, rot, sc, flip);
    const al = tg.getImageData(0, 0, tw, th2).data;
    const under = mg.getImageData(bx0, by0, tw, th2).data;
    let overlap = 0, area = 0;
    const cells = new Set();
    for (let j = 0; j < th2; j++) for (let i = 0; i < tw; i++) {
      const o = (j * tw + i) * 4 + 3;
      if (al[o] > 127) { area++; if (under[o] > 127) overlap++; cells.add((((by0 + j) / C) | 0) * cw + (((bx0 + i) / C) | 0)); }
    }
    // seul le pied peut mordre la roche ; pas de superposition avec les plateformes
    if (!area || overlap / area > 0.18) return false;
    for (const o of islands) if (bx0 < o.x + o.w / 2 && bx1 > o.x - o.w / 2 && by0 < o.y + o.h / 2 && by1 > o.y - o.h / 2) return false;
    // chemin : tout ce qui était accessible doit le rester, hors la place prise par le décor
    const added = [];
    for (const k of cells) if (!Bk[k]) { Bk[k] = 1; added.push(k); }
    const cx0 = ((bx0 / C) | 0) - DIL - 1, cy0 = ((by0 / C) | 0) - DIL - 1, cx1 = ((bx1 / C) | 0) + DIL + 1, cy1 = ((by1 / C) | 0) + DIL + 1;
    const backup = [];
    for (let yy = Math.max(0, cy0); yy <= Math.min(chh - 1, cy1); yy++) for (let xx = Math.max(0, cx0); xx <= Math.min(cw - 1, cx1); xx++) backup.push(Pa[yy * cw + xx]);
    const lost = computeP(cx0, cy0, cx1, cy1);
    const now = reach();
    if (now < reachable - lost) {
      for (const k of added) Bk[k] = 0;
      let bi = 0;
      for (let yy = Math.max(0, cy0); yy <= Math.min(chh - 1, cy1); yy++) for (let xx = Math.max(0, cx0); xx <= Math.min(cw - 1, cx1); xx++) Pa[yy * cw + xx] = backup[bi++];
      return false;
    }
    reachable = now;
    decor.push({ sp, x, y, rot, sc, flip, box: { x0: bx0, y0: by0, x1: bx1, y1: by1 } });
    stamp(mg, sp, x, y, rot, sc, flip);
    taken.push({ x0: bx0 - 4, y0: by0 - 4, x1: bx1 + 4, y1: by1 + 4 });
    return true;
  };
  const clearAbove = (p, hgt) => { for (let k = 14; k < hgt; k += 10) if (!airAt(p.x + p.nx * k, p.y + p.ny * k, 0.01)) return false; return true; };
  const wideEnough = (x, y, half) => airAt(x - half, y, 0.01) && airAt(x + half, y, 0.01);
  const FLOOR_PROPS = [['flowerWhite', 20, 0.9, 1.1], ['flowerPink', 14, 0.8, 1], ['flowerOrange', 12, 0.6, 0.85], ['pebble', 16, 0.7, 1.1],
    ['sprout', 12, 0.6, 0.9], ['bigSprout', 6, 0.5, 0.75], ['egg', 5, 0.7, 0.9], ['mushroom', 7, 0.6, 0.9],
    // de Pioupiouz : fleurs, crânes, os, dents, tombes
    ['dandelion', 7, 0.4, 0.55], ['clover', 4, 0.38, 0.5], ['fireFlower', 4, 0.45, 0.6], ['lily', 3, 0.38, 0.5],
    ['yellowFlower', 4, 0.45, 0.6], ['blueFlower', 4, 0.45, 0.6], ['daisy', 5, 0.42, 0.55],
    ['skull', 2, 0.5, 0.65], ['skullOne', 3, 0.8, 1], ['skullTwo', 3, 0.8, 1], ['skullPile', 1, 0.5, 0.65], ['bone', 3, 0.45, 0.6],
    ['teeth', 2, 0.35, 0.45], ['tooth', 2, 0.4, 0.5], ['toothB', 2, 0.45, 0.55], ['grave', 2, 0.9, 1.1],
  ].filter(p => S.props[p[0]]);
  const totalW = FLOOR_PROPS.reduce((a2, p) => a2 + p[1], 0);
  let mushrooms = 0, rejected = 0;
  for (const run of floors) for (let i = 3; i < run.length - 3; i += 10) {
    if (r() > 0.35) continue;
    let pick = r() * totalW, def = FLOOR_PROPS[0];
    for (const d2 of FLOOR_PROPS) { if ((pick -= d2[1]) < 0) { def = d2; break; } }
    let [name, , s0, s1] = def;
    if (name === 'mushroom' && mushrooms >= 2) name = 'flowerWhite';
    const sp = S.props[name], sc = s0 + r() * (s1 - s0), p = run[i];
    const big = name === 'mushroom' || name === 'bigSprout';
    const hh = sp.h * sc, hw = sp.w * sc / 2;
    if (!clearAbove(p, hh + (big ? 70 : 20))) continue;
    if (big && !wideEnough(p.x, p.y - hh * 0.6, hw + 25)) continue;
    const rot = clamp(Math.atan2(p.nx, -p.ny), -0.35, 0.35);
    if (!tryPlace(sp, p.x - p.nx * 3, p.y - p.ny * 3, rot, sc, r() < 0.5)) { rejected++; continue; }
    if (name === 'mushroom') mushrooms++;
    // de temps en temps, un petit essaim de lucioles autour du décor
    i += Math.ceil(sp.w * sc / 3);
  }
  for (const run of ceilings) for (let i = 3; i < run.length - 3; i += 14) {
    if (r() > 0.3) continue;
    const sp = S.props.root, sc = 0.55 + r() * 0.45, p = run[i];
    if (!clearAbove(p, sp.h * sc + 30)) continue;
    if (tryPlace(sp, p.x - p.nx * 6, p.y - p.ny * 6, 0, sc, r() < 0.5)) i += 20; else rejected++;
  }
  // ---- terrains spéciaux (tirage à part : ne change pas le reste de la grotte) ----
  // roche lisse : les pattes glissent dessus ; roche friable : cède si on y reste accroché ; stalactites : tombent au passage
  const slickSegs = [], crumbs = [], stalacs = [], falls = [];
  {
    const rs = rng((seed * 5413 + 97) >>> 0), st0 = pts[0];
    const near = (x, y, o, d) => Math.hypot(x - o.x, y - o.y) < d;
    const inTaken = (x, y, mm) => taken.some(t => x > t.x0 - mm && x < t.x1 + mm && y > t.y0 - mm && y < t.y1 + mm);
    const inIsland = (x, y, mm) => islands.some(o => Math.abs(o.x - x) < o.w / 2 + mm && Math.abs(o.y - y) < o.h / 2 + mm);
    const inMap = (x, y, mm) => x > mm && y > mm && x < w - mm && y < h - mm;
    const wallPts = [];   // tous les points de paroi, avec normale vers l'air
    let perim = 0;
    const loopsN = caves.loops.map(loop => {
      const m = loop.length, out = [];
      for (let i = 0; i < m; i++) {
        const a0 = loop[(i - 2 + m) % m], a1 = loop[(i + 2) % m], p0 = loop[i];
        const dx = a1[0] - a0[0], dy = a1[1] - a0[1], l = Math.hypot(dx, dy) || 1;
        let nx = -dy / l, ny = dx / l;
        if (fAt(p0[0] + nx * 4, p0[1] + ny * 4) < TH) { nx = -nx; ny = -ny; }
        const q = { x: p0[0], y: p0[1], nx, ny };
        out.push(q); wallPts.push(q);
        perim += Math.hypot(loop[(i + 1) % m][0] - p0[0], loop[(i + 1) % m][1] - p0[1]);
      }
      return out;
    });
    // roche lisse : tronçons de parois (jamais les sols herbeux), loin du départ
    let slickLen = 0;
    const slickMax = perim * SLICK.share * (opts.rise ? 0.6 : 1);
    for (const L2 of loopsN) {
      const m = L2.length; if (m < 30) continue;
      let i = Math.floor(rs() * m), walked = 0;
      while (walked < m && slickLen < slickMax) {
        const gap = SLICK.gap[0] + rs() * (SLICK.gap[1] - SLICK.gap[0]), want = SLICK.len[0] + rs() * (SLICK.len[1] - SLICK.len[0]);
        // avance de « gap » px
        for (let d = 0; d < gap && walked < m; walked++) { const a = L2[i % m], b = L2[(i + 1) % m]; d += Math.hypot(b.x - a.x, b.y - a.y); i++; }
        const valid = a => (opts.rise ? Math.abs(a.ny) < 0.6 : a.ny > -0.5)   // pas de sol ; eau qui monte : seulement les côtés
          && !near(a.x, a.y, st0, 230) && !inTaken(a.x, a.y, 6) && !inIsland(a.x, a.y, 10) && inMap(a.x, a.y, 30);
        while (walked < m && !valid(L2[i % m])) { i++; walked++; }   // premier point qui convient
        const seg = []; let len = 0;
        for (; len < want && walked < m && valid(L2[i % m]); i++, walked++) {
          const a = L2[i % m], b = L2[(i + 1) % m];
          seg.push(a); len += Math.hypot(b.x - a.x, b.y - a.y);
        }
        const ok = len >= SLICK.len[0] * 0.8;
        if (ok && rs() < SLICK.chance) { slickSegs.push(seg); slickLen += len; }
      }
    }
    const nearSlick = (x, y, d) => slickSegs.some(sg => sg.some(q => Math.hypot(q.x - x, q.y - y) < d));
    // roche friable : blocs arrondis à cheval sur la paroi (côtés et plafonds)
    const nCrumb = Math.min(FRIABLE.max, Math.round((FRIABLE.base + n * FRIABLE.perLevel) * Math.sqrt(w * h / 1.2e6)));
    for (let t = 0; t < 400 && crumbs.length < nCrumb && wallPts.length; t++) {
      const q = wallPts[Math.floor(rs() * wallPts.length)];
      const rad = FRIABLE.r[0] + rs() * (FRIABLE.r[1] - FRIABLE.r[0]);
      if (q.ny < -0.5) continue;                                              // pas au sol
      const cx = q.x - q.nx * rad * 0.5, cy = q.y - q.ny * rad * 0.5;
      if (!inMap(cx, cy, rad + 90) || near(cx, cy, st0, 220) || inTaken(cx, cy, rad + 8) || inIsland(cx, cy, rad + 12) || nearSlick(cx, cy, rad + 30)) continue;
      if (crumbs.some(c => Math.hypot(c.x - cx, c.y - cy) < 170)) continue;
      const poly = [], nv = 10, ph = rs() * 6.28;
      for (let k = 0; k < nv; k++) { const a = ph + (k + (rs() - 0.5) * 0.5) / nv * Math.PI * 2, rr = rad * (k % 2 ? 0.7 + rs() * 0.2 : 0.92 + rs() * 0.25); poly.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      // fissures (dans la roche seulement) : les premières sont déjà là, les autres apparaissent sous le poids
      const cracks = [];
      for (let k = 0; k < 7; k++) {
        let x = cx + (rs() - 0.5) * rad * 0.6, y = cy + (rs() - 0.5) * rad * 0.6, a = rs() * 6.28; const line = [[x, y]];
        for (let st = 0; st < 4; st++) {
          a += (rs() - 0.5) * 1.3; const nx2 = x + Math.cos(a) * (5 + rs() * 5), ny2 = y + Math.sin(a) * (5 + rs() * 5);
          if (fAt(nx2, ny2) > TH - 0.02 || Math.hypot(nx2 - cx, ny2 - cy) > rad * 0.85) break;
          line.push([x = nx2, y = ny2]);
        }
        if (line.length > 1) cracks.push(line);
      }
      const pebbles = Array.from({ length: 7 }, () => { const a = rs() * 6.28, rr = rs() * rad * 0.7; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.2 + rs() * 1.8]; });
      crumbs.push({ x: cx, y: cy, r: rad, poly, cracks, pebbles, t: 0, broken: false, nx: q.nx, ny: q.ny });
    }
    // stalactites : au plafond, avec du vide en dessous
    const nSt = Math.min(STALAC.max, STALAC.base + Math.floor(n / 2));
    for (const run of ceilings) for (let i = 2; i < run.length - 2 && stalacs.length < nSt; i += 6) {
      const q = run[i];
      if (q.ny < 0.8 || rs() > STALAC.chance) continue;
      if (near(q.x, q.y, st0, 170) || inTaken(q.x, q.y, 14) || inIsland(q.x, q.y, 14) || nearSlick(q.x, q.y, 24) || !inMap(q.x, q.y, 30)) continue;
      if (crumbs.some(c => Math.hypot(c.x - q.x, c.y - q.y) < c.r + 26) || stalacs.some(o => Math.abs(o.x - q.x) < 70 && Math.abs(o.y - q.y) < 120)) continue;
      const len = STALAC.len[0] + rs() * (STALAC.len[1] - STALAC.len[0]), sw = STALAC.w[0] + rs() * (STALAC.w[1] - STALAC.w[0]);
      let clear = true; for (let k = 6; k < len + 120 && clear; k += 8) if (!airAt(q.x, q.y + k, 0.02) || !airAt(q.x - sw / 2, q.y + k + 4, 0.0) || !airAt(q.x + sw / 2, q.y + k + 4, 0.0)) clear = false;
      if (!clear) continue;
      // forme : deux flancs un peu irréguliers, pointe légèrement décalée
      const tip = (rs() - 0.5) * sw * 0.3, side = k2 => [0.3, 0.55, 0.8].map(f => [(-sw / 2 * (1 - f) + tip * f) * k2 + (rs() - 0.5) * 2, len * f]);
      stalacs.push({ x: q.x, y: q.y - 5, len: len + 5, w: sw, tip, L: side(1), R: side(-1), state: 'hang', t: 0, dy: 0, vy: 0 });
      i += 10;
    }

    // ---- cascades (grottes générées) : plafond -> bassin naturel au sol ----
    if (FALLS.on && !opts.rise) {
      const rf = rng((seed * 3571 + 11) >>> 0);
      const floorAt = (x, y0, y1) => { for (let y = y0; y < y1; y++) if (fAt(x, y) <= TH) return y; return -1; };
      const cands = [];
      // candidats : les creux du sol (là où l'eau s'accumule naturellement), avec le plafond juste au-dessus
      const dips = [];
      for (const run of floors) for (let i = 0; i < run.length; i++) {
        const p0 = run[i]; let low = true;
        for (let k = Math.max(0, i - 14); k <= Math.min(run.length - 1, i + 14) && low; k++) if (run[k].y > p0.y + 0.01) low = false;
        if (!low || (dips.length && Math.hypot(dips[dips.length - 1].fx - p0.x, dips[dips.length - 1].fy - p0.y) < 40)) continue;
        let yy = p0.y - 6; while (yy > 4 && fAt(p0.x, yy) > TH) yy--;
        if (yy > 4) dips.push({ x: p0.x, y: yy, fx: p0.x, fy: p0.y });
      }
      // un creux sur deux tiré en premier, puis les plafonds au hasard
      for (const d of dips) cands.push(d, d, d);
      for (const run of ceilings) for (let i = 2; i < run.length - 2; i += 5) if (run[i].ny > 0.8) cands.push(run[i]);
      const fMax = G.forceFalls ? 4 : FALLS.max;
      for (let t = 0; t < (G.forceFalls ? 600 : 420) && falls.length < fMax && cands.length; t++) {
        const q = cands[Math.floor(rf() * cands.length)];
        if (rf() > (G.forceFalls ? 1 : FALLS.chance)) continue;
        let fw = FALLS.w[0] + rf() * (FALLS.w[1] - FALLS.w[0]); const x = q.x, top = q.y;
        const hitY = floorAt(x, top + 6, top + FALLS.h[1] + 1);
        if (hitY < 0 || hitY - top < FALLS.h[0]) continue;
        // colonne libre sur toute la hauteur
        // colonne libre : si le filet ne passe pas, on l'amincit (jusqu'à la largeur mini)
        const colOk = w2 => { for (let y = top + 8; y < hitY - 14; y += 6) if (!airAt(x - w2 * 0.42, y, 0) || !airAt(x + w2 * 0.42, y, 0)) return false; return true; };
        while (fw > FALLS.w[0] && !colOk(fw)) fw -= 4;
        const ok = colOk(fw);
        if (!ok || !inMap(x, top, 60) || near(x, hitY, st0, 260) || inIsland(x, (top + hitY) / 2, 30)) continue;
        if (taken.some(b => b.x1 > x - fw / 2 && b.x0 < x + fw / 2 && b.y1 > top - 4 && b.y0 < hitY - 40)) continue;   // rien dans le rideau (au fond, une plante sous l'eau, ça va)
        if (crumbs.some(c => Math.abs(c.x - x) < c.r + 40 && c.y > top - 40 && c.y < hitY + 40)) continue;
        if (falls.some(f => Math.abs(f.x - x) < 260)) continue;
        // bassin : on cherche le niveau d'eau le plus haut qui reste fermé — de chaque côté, on avance jusqu'à heurter
        // la roche à ce niveau (le rebord), et partout entre les deux le fond doit être proche (pas de trou qui file)
        const basin = py => {
          const side = sgn => {
            for (let dx = 2; dx <= FALLS.halfPool; dx += 3) {
              const xx = x + sgn * dx;
              if (fAt(xx, py) <= TH) return dx;                        // rebord atteint
              const fl = floorAt(xx, py, py + FALLS.maxDepth + 1);
              if (fl < 0) return -1;                                   // le sol plonge : l'eau fuirait
            }
            return -1;                                                 // pas de rebord assez près
          };
          const l = side(-1), r = side(1);
          return l > 0 && r > 0 && l + r >= fw + 16 ? [l, r] : null;
        };
        let poolY = -1, bl = 0, br = 0;
        for (let d = FALLS.maxDepth; d >= FALLS.shallow; d -= 2) { const b = basin(hitY - d); if (b) { poolY = hitY - d; [bl, br] = b; break; } }
        let dug = null, bottom = hitY;
        if (poolY >= 0 && hitY - poolY < FALLS.minDepth) {
          // creux naturel trop peu profond pour les poissons : on le creuse au fond
          const rx = Math.max(fw / 2 + 12, Math.min(bl, br) - 2), ry = FALLS.minDepth + 4 + rf() * 8;
          let thick = true;
          for (const u of [-0.8, -0.4, 0, 0.4, 0.8]) if (fAt(x + u * rx, poolY + ry * Math.sqrt(1 - u * u) + 16) > TH) thick = false;
          if (thick && inMap(x, poolY, rx + 40)) { dug = { rx, ry, cy: poolY - 1 }; bottom = Math.max(hitY, poolY + ry); }
          else poolY = -1;
        }
        if (poolY < 0 && FALLS.dig && !dug) {
          // pas de creux naturel : sur un sol assez plat, on creuse un bassin en demi-ellipse
          const rx = fw / 2 + 30 + rf() * 22, ry = FALLS.minDepth + 4 + rf() * 10, fl = [];
          for (let dx = -rx; dx <= rx + 0.1; dx += 6) { const fy = floorAt(x + dx, hitY - 30, hitY + 30); if (fy < 0) break; fl.push(fy); }
          if (fl.length >= Math.floor(rx * 2 / 6) + 1 && Math.max(...fl) - Math.min(...fl) <= 20) {
            const py = Math.max(fl[0], fl[fl.length - 1]) + 2;   // sous le plus bas des deux bords
            let thick = true;
            for (const u of [-0.8, -0.4, 0, 0.4, 0.8]) if (fAt(x + u * rx, py + ry * Math.sqrt(1 - u * u) + 16) > TH) thick = false;   // il reste de la roche dessous
            if (thick && inMap(x, py, rx + 40) && !taken.some(b => b.x1 > x - rx - 4 && b.x0 < x + rx + 4 && b.y1 > py - 40 && b.y0 < py + ry + 4)) {
              dug = { rx, ry, cy: py - 1 }; poolY = py; bl = br = rx; bottom = py + ry;
            }
          }
        }
        if (poolY < 0 || poolY - top < 45) continue;
        // l'eau doit rester enfermée : toute l'eau sous la surface, dans le cadre du bassin, forme une seule poche
        // qui ne touche ni les côtés ni le bas du cadre (sinon elle coulerait sous un surplomb)
        {
          const S = 2, gx0 = x - bl - 6, gx1 = x + br + 6, gy0 = poolY + 1, gy1 = poolY + FALLS.maxDepth + 14;
          const nx = Math.ceil((gx1 - gx0) / S), ny = Math.ceil((gy1 - gy0) / S), cell = new Uint8Array(nx * ny);
          let air = 0;
          const inDug = (px, py) => dug && py >= dug.cy && ((px - x) / dug.rx) ** 2 + ((py - dug.cy) / dug.ry) ** 2 < 1;
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const px = gx0 + i * S, py = gy0 + j * S; if (fAt(px, py) > TH || inDug(px, py)) { cell[j * nx + i] = 1; air++; } }
          const si = Math.round((x - gx0) / S), st = [];
          if (!cell[si]) continue;
          let seen = 0, leak = false; cell[si] = 2; st.push(si);
          while (st.length) {
            const c = st.pop(), i = c % nx, j = (c / nx) | 0; seen++;
            if (i === 0 || i === nx - 1 || j === ny - 1) leak = true;
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const i2 = i + di, j2 = j + dj; if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue;
              const c2 = j2 * nx + i2; if (cell[c2] === 1) { cell[c2] = 2; st.push(c2); }
            }
          }
          if (FALLS.sealed && (leak || seen < air)) continue;
        }
        const fish = [];
        const nf = FISH.perFall[0] + Math.floor(rf() * (FISH.perFall[1] - FISH.perFall[0] + 1));
        for (let k = 0; k < nf; k++) fish.push({ x: x + (rf() - 0.5) * fw, y: poolY + 8, vx: (rf() - 0.5), vy: 0, tx: x, ty: poolY + 8, state: 'swim',
          t: Math.floor(FISH.wait[0] * 0.5 + rf() * FISH.wait[1]), c: Math.floor(rf() * FISH_HUES.length), sc: 0.85 + rf() * 0.3, hitCd: 0 });
        let dugPath = null;
        if (dug) {
          // creusement : retiré du masque de collision et de l'image, bordé de brun foncé dans la roche restante
          dugPath = new Path2D(); dugPath.moveTo(x - dug.rx, dug.cy); dugPath.ellipse(x, dug.cy, dug.rx, dug.ry, 0, Math.PI, 0, true); dugPath.closePath();
          mg.save(); mg.globalCompositeOperation = 'destination-out'; mg.fill(dugPath); mg.restore();
          const rk = new Path2D(); rk.rect(0, 0, w, h); rk.addPath(caves.path);
          g.save(); g.clip(rk, 'evenodd'); g.lineJoin = 'round';
          g.strokeStyle = 'rgb(' + INNER.dark + ')'; g.lineWidth = 18; g.stroke(dugPath);
          g.strokeStyle = 'rgb(' + EDGE_RIM.color + ')'; g.lineWidth = EDGE_RIM.w * 2; g.stroke(dugPath);
          g.restore();
          g.save(); g.globalCompositeOperation = 'destination-out'; g.fill(dugPath); g.restore();
        }
        // pas de décor dans le lagon : on retire ceux qui y trempent (et leur place dans le masque de collision, côté air)
        const wet = d => d.box && !d.rock && !d.island && d.box.x1 > x - bl + 2 && d.box.x0 < x + br - 2 && d.box.y1 > poolY + 2 && d.box.y0 < bottom + 4;
        const drown = decor.filter(wet);
        if (drown.length) {
          mg.save(); const airClip = new Path2D(); airClip.addPath(caves.path); mg.clip(airClip, 'evenodd');
          mg.globalCompositeOperation = 'destination-out';
          for (const d of drown) { mg.fillRect(d.box.x0 - 1, d.box.y0 - 1, d.box.x1 - d.box.x0 + 2, d.box.y1 - d.box.y0 + 2); decor.splice(decor.indexOf(d), 1); }
          mg.restore();
        }
        // à la place, une ou deux petites têtes de mort au fond de l'eau
        const skulls = ['skullOne', 'skullTwo', 'skull'].filter(k => S.props[k]);
        const inDug2 = (px, py) => dug && py >= dug.cy && ((px - x) / dug.rx) ** 2 + ((py - dug.cy) / dug.ry) ** 2 < 1;
        const nSk = skulls.length ? (rf() < 0.75 ? 1 : 0) + (rf() < 0.35 ? 1 : 0) : 0;
        for (let k = 0, tries = 0; k < nSk && tries < 16; tries++) {
          const sx = x - bl + 12 + rf() * (bl + br - 24);
          if (Math.abs(sx - x) < fw * 0.35) continue;                      // pas sous le rideau
          let fy = -1; for (let yy = poolY + 4; yy < poolY + FALLS.maxDepth + 20; yy++) if (fAt(sx, yy) <= TH && !inDug2(sx, yy)) { fy = yy; break; }
          if (fy < poolY + 18) continue;                                    // assez d'eau au-dessus
          const wetAt = (px, py) => fAt(px, py) > TH || inDug2(px, py);
          if (!wetAt(sx - 10, fy - 5) || !wetAt(sx + 10, fy - 5) || !wetAt(sx, fy - 14)) continue;   // entièrement dans l'eau, pas contre la paroi
          const sp = S.props[skulls[Math.floor(rf() * skulls.length)]], sc = 0.32 + rf() * 0.14;
          decor.push({ sp, x: sx, y: fy + 2, rot: (rf() - 0.5) * 0.5, sc, flip: rf() < 0.5, pool: true });
          k++;
        }
        falls.push({ x, top: top - 3, w: fw, poolY, bottom, x0: x - bl, x1: x + br, fish, ph: rf() * 100, bubbles: [], rings: [], dug: dugPath });
      }
    }
    // désactivées pour l'instant (SLICK.on / STALAC.on) : calculées quand même, pour que les blocs friables gardent leur place
    if (!SLICK.on) slickSegs.length = 0;
    if (!STALAC.on) stalacs.length = 0;
    // rendu figé dans l'image du niveau (dans la roche seulement)
    const rockClip = new Path2D(); rockClip.rect(0, 0, w, h); rockClip.addPath(caves.path);
    g.save(); g.clip(rockClip, 'evenodd'); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const sg of slickSegs) {
      const path = (off) => { g.beginPath(); sg.forEach((q, j) => { const x = q.x - q.nx * off, y = q.y - q.ny * off; j ? g.lineTo(x, y) : g.moveTo(x, y); }); };
      path(0); g.strokeStyle = 'rgb(' + SLICK.dark + ')'; g.lineWidth = SLICK.depth * 2; g.stroke();
      path(0); g.strokeStyle = 'rgb(' + SLICK.mid + ')'; g.lineWidth = SLICK.depth * 2 - 7; g.stroke();
      path(SLICK.depth * 0.45); g.strokeStyle = 'rgba(' + SLICK.shine + ',0.8)'; g.lineWidth = 1.6; g.setLineDash([14, 9, 4, 9]); g.stroke(); g.setLineDash([]);
      path(0); g.strokeStyle = 'rgb(' + SLICK.rim + ')'; g.lineWidth = 5; g.stroke();
    }
    for (const c of crumbs) {
      const pp = new Path2D(); c.poly.forEach((q, j) => j ? pp.lineTo(q[0], q[1]) : pp.moveTo(q[0], q[1])); pp.closePath(); c.path = pp;
      g.save(); g.clip(pp);
      g.fillStyle = 'rgb(' + FRIABLE.fill + ')'; g.fill(pp);
      for (const [x, y, rr] of c.pebbles) { g.fillStyle = 'rgb(' + FRIABLE.pebble + ')'; g.beginPath(); g.arc(x, y, rr, 0, 6.29); g.fill();
        g.fillStyle = 'rgba(' + FRIABLE.light + ',0.8)'; g.beginPath(); g.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.45, 0, 6.29); g.fill(); }
      g.strokeStyle = 'rgb(' + FRIABLE.crack + ')'; g.lineWidth = 1.2;
      for (const line of c.cracks.slice(0, 2)) { g.beginPath(); line.forEach((q, j) => j ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); }
      g.strokeStyle = 'rgb(' + INNER.dark + ')'; g.lineWidth = 4; g.stroke(pp);
      g.strokeStyle = 'rgb(' + EDGE_RIM.color + ')'; g.lineWidth = EDGE_RIM.w * 2; g.stroke(caves.path);
      g.restore();
    }
    g.restore();
  }
  // halo sombre diffus autour du terrain, côté air (~3 px) : ombre de la silhouette, glissée sous le décor
  {
    const hc = document.createElement('canvas'); hc.width = art.width; hc.height = art.height;
    const hg = hc.getContext('2d'), off = hc.width + 50;
    const sil = document.createElement('canvas'); sil.width = art.width; sil.height = art.height;
    const sg = sil.getContext('2d'); sg.drawImage(art, 0, 0); sg.scale(RS, RS);
    for (const d of decor) if (!d.rock && (!opts.dark || d.island)) stamp(sg, d.sp, d.x, d.y, d.rot, d.sc, d.flip);   // grotte sombre : pas d'ombre de décor qui trahirait sa forme
    hg.shadowColor = 'rgba(' + HALO.rgb + ',' + HALO.alpha + ')'; hg.shadowBlur = HALO.blur * RS; hg.shadowOffsetX = off;
    for (let i = 0; i < HALO.passes; i++) hg.drawImage(sil, -off, 0);
    sil.width = sil.height = 0;
    const ag = art.getContext('2d'); ag.save(); ag.setTransform(1, 0, 0, 1, 0, 0);
    ag.globalCompositeOperation = 'destination-over'; ag.drawImage(hc, 0, 0); ag.restore();
    hc.width = hc.height = 0;
  }
  const propCount = taken.length;
  const md = mg.getImageData(0, 0, w, h).data;
  mc.width = mc.height = 0; tmp.width = tmp.height = 0;
  const solid = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) solid[p] = md[p * 4 + 3] > 127 ? 1 : 0;
  if (SECRET.on && crumbs.length) placeSecrets(seed, w, h, solid, crumbs, taken, falls);
  let slick = null;
  if (slickSegs.length) {
    const sc2 = document.createElement('canvas'); sc2.width = w; sc2.height = h;
    const sg2 = sc2.getContext('2d', { willReadFrequently: true }); sg2.lineCap = 'round'; sg2.lineJoin = 'round'; sg2.lineWidth = (SLICK.depth + 4) * 2;
    for (const sg of slickSegs) { sg2.beginPath(); sg.forEach((q, j) => j ? sg2.lineTo(q.x, q.y) : sg2.moveTo(q.x, q.y)); sg2.stroke(); }
    const sd = sg2.getImageData(0, 0, w, h).data; sc2.width = sc2.height = 0;
    slick = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (solid[p] && sd[p * 4 + 3] > 60) slick[p] = 1;
  }
  // emplacements au plafond / au sol, pour les bestioles posées plus tard (chauves-souris, champignons, toiles)
  const spots = { ceil: [], floor: [] };
  for (const run of ceilings) for (let i = 2; i < run.length - 2; i += 4) if (run[i].ny > 0.8) spots.ceil.push({ x: run[i].x, y: run[i].y });
  for (const run of floors) for (let i = 2; i < run.length - 2; i += 4) if (run[i].ny < -0.8) spots.floor.push({ x: run[i].x, y: run[i].y });
  return { spots, slick, slickSegs, crumbs, stalacs, falls, kind: opts.sky ? 'sky' : opts.rise ? 'rise' : 'gen', seed, n, style, w, h, solid, art, artScale: RS, backdrop: makeBackdrop(w, h, seed), islands: islands.length, props: propCount, rejected, propBoxes: taken, islets, fossils, decor, airPath: opts.rise ? caves.path : null, cavePath: caves.path };
}

// ------------------------------------------------------------------ mode « eau qui monte »
// Génération : largeur, hauteur (px) selon le niveau, nombre d'étages, descente max d'une poche latérale,
// descente max tolérée pour aller chercher un fruit (sous le point le plus haut déjà atteint).
// Grands espaces (mode à part, plus facile) : taille de la salle selon le niveau, écart entre îles (min, px), largeur des îles
const SKY_GEN = { w: n => Math.min(1500 + n * 120, 3000), h: n => Math.min(950 + n * 70, 1700), spacing: [165], rx: [50, 110] };
const RISE_GEN = {
  w: n => Math.min(820 + n * 30, 1100), h: n => Math.min(2000 + n * 220, 4200),
  levels: H => Math.max(5, Math.round((H - 200) / 300)), pocketDip: 60, fruitDip: 150, cageGap: 90,
};
// Eau : départ sous Zibal (px), attente avant la montée (images), vitesse de base (px par image à 40/s).
// Elle accompagne Zibal : au-delà de `follow.target` px sous lui, elle ajoute `follow.k` px/image par px d'écart
// (plafond `follow.max`). Plus il prend d'avance, plus elle rattrape vite ; en montée régulière elle se cale
// à quelques centaines de px sous lui.
// dans l'eau : freinage, poussée vers le haut, perte de vie par image.
const RISE = {
  startGap: 140, delay: FPS * 4, speed: n => 0.55 + Math.min(n, 10) * 0.05, follow: { target: 200, k: 0.015, max: 6 },
  drag: 0.9, buoy: 0.32,
  // respiration (0-100) : se vide sous l'eau en ~2,5 s, se remplit vite à l'air ; à 0, Zibal se noie (perte de vie par image)
  breath: { drain: 1, refill: 3, choke: 2.2 },
  // séchage (100 = trempé) : sèche en ~5 s ; tant qu'il est mouillé, Zibal est plus lourd (jusqu'à +25 %) et goutte
  wet: { dry: 0.5, weight: 0.25 },
  color: { top: 'rgba(70,160,230,0.38)', deep: 'rgba(20,70,150,0.62)', line: 'rgba(200,236,255,0.9)' },
  // seconde couche, au tout premier plan (devant la roche aussi) : décalage sous la surface, couleurs
  front: { offset: 7, tint: 'rgba(40,140,235,0.55)', tintDeep: 'rgba(20,90,215,0.85)', sheen: 'rgba(170,220,255,0.12)', line: 'rgba(225,245,255,0.75)' },
};
const isGenLike = kind => kind === 'gen' || kind === 'rise' || kind === 'sky';
// Bébés Zibal en cage (mode eau qui monte, à la place des fruits) : teinte de chaque couleur (null = orange d'origine),
// couleur des flèches et des repères, taille du bébé, rayon pour libérer une cage
const BABY = {
  colors: [[30, '#d9a066'], [335, '#d48fb2'], [208, '#82a9cf'], [100, '#93b77d'], [268, '#a995c8'], [46, '#d8c27c'], [172, '#7fbfb6']],
  sat: 0.5, light: 0.05, shake: 9,   // secousse de l'écran à l'ouverture d'une cage (même échelle que les chocs)   // teintes adoucies (saturation réduite, un peu éclaircies)
  breath: FPS * 2.5,       // sous l'eau, une cage fermée tient ~2,5 s avant que ses bébés ne se noient
  scale: 0.54, grab: 30, perCage: [2, 4],
  hop: { vy: [1.6, 3.4], vx: [0.4, 1.1], wait: [2, 9], grav: 0.32, half: 17 },   // sauts dans la cage : élan vertical et latéral aléatoires, pause au sol (images), demi-largeur utile
};

// Fossiles dans la roche (raptor) : probabilité par grotte, échelle, marge minimale à la galerie (px)
const FOSSIL = { chance: 0.6, margin: 16,
  kinds: [['raptor', 3, 0.55, 0.75], ['raptorPart', 2, 0.5, 0.7], ['trexHead', 2, 0.35, 0.5], ['fossil', 2, 0.45, 0.6]] };   // nom, poids, échelle min, max
// Liseré brun foncé au bord du terrain : épaisseur en px, couleur
const EDGE_RIM = { w: 3, color: '78,65,29' };
// Liseré vert foncé sous les dalles d'herbe : épaisseur en px, couleur
const GRASS_RIM = { w: 3, color: '68,108,32' };
// Bordure intérieure (aplat) : largeur de bande [min, max] en px, couleur
const INNER = { w: [7, 16], dark: '100,84,38' };
// Halo du terrain (grottes générées) : couleur, opacité, flou en px monde, nombre de passes (densité)
const HALO = { rgb: '0,0,0', alpha: 0.35, blur: 1, passes: 2 };
// roche lisse : pierre polie gris-bleu où les pattes ne tiennent pas (part max du pourtour, longueur / écart des tronçons en px)
const SLICK = { on: false, share: 0.1, len: [70, 150], gap: [200, 520], chance: 0.55, depth: 16,
  dark: '70,78,92', mid: '112,124,140', shine: '225,235,250', rim: '52,58,70' };
// roche friable : blocs qui cèdent après time images d'accroche (2 pattes = 2 fois plus vite)
const FRIABLE = { base: 1.5, perLevel: 0.35, max: 6, r: [20, 30], time: 60,
  fill: '178,152,90', pebble: '138,116,58', light: '214,192,132', crack: '72,60,26', debris: ['#a68a4e', '#857134', '#c6a868'] };
// stalactites : déclenchées quand Zibal passe dessous (trig : écart x, hauteur max) ; tremblent puis tombent
const STALAC = { on: false, base: 2, max: 8, chance: 0.22, len: [32, 56], w: [15, 24], trig: [42, 300], shake: 22, grav: 0.45, vmax: 14, dmg: 8 };
// papillon Lila : aimante les fruits pendant dur images, dans un rayon (px), à une vitesse qui monte en approchant
// endurance : s'use quand Zibal tient à 0 ou 1 fil, stable à 2, remonte à 3 ou 4 ; elle règle la portée des fils
// time : secondes à un seul fil avant d'être épuisé ; regen : secondes pour remonter à fond (3-4 fils) ;
// floor : portée épuisé, en part de legMax ; bonus : +50 % de réserve par papillon vert (max maxBonus)
// relaunch : coût d'un « lâcher puis retirer » depuis un seul fil (part de la réserve)
// cascades : un filet d'eau tombe du plafond dans un petit bassin ; des poissons en sautent (grottes générées seulement)
const FALLS = { on: true, curtain: false,   // curtain : la chute d'eau elle-même (rideau, brume, embruns) — coupée pour l'essai, les lagons restent
  max: 2, chance: 1, sealed: true, dig: true, h: [45, 520], w: [26, 62], halfPool: 150, minDepth: 42, maxDepth: 76, shallow: 9,   // minDepth : 2,5 poissons empilés (33 px × 0,5 × 2,5)
 
  color: '110,185,232', light: '190,228,252', foam: '235,248,255', pool: ['rgba(70,150,205,0.55)', 'rgba(30,80,140,0.75)'] };
// poissons : sautent jusqu'à jump (part de la hauteur de la cascade), toutes les wait images ; dmg en touchant Zibal
// dmg : dégâts fixes d'une morsure (bouclier d'abord, puis vie) ; les poissons coupent aussi les fils qu'ils traversent
// huntH : hauteur max au-dessus du lagon où un papillon se fait gober
// sprite du poisson de Poulpi (25 images) : nage 3-19, gueule qui s'ouvre 20-24, morsure qui claque 0-2.
// FISH_HUES : teinte (null = bleu d'origine), saturation ×, clarté + ; scale : taille du sprite (51×33 px d'origine)
const FISH_SPR = { swim: [3, 19], bite: [20, 21, 22, 23, 24, 24, 24, 0, 1, 2], snap: 7, scale: 0.5 };
const FISH_HUES = [[null, 1, 0], [18, 1.7, 0.02], [340, 1.5, 0.04], [140, 1.2, 0], [275, 1.3, 0.04], [45, 1.8, 0.06]];
const FISH = { huntH: 200, perFall: [1, 2], jump: [0.5, 0.85], wait: [60, 150], grav: 0.32, dmg: 33, hit: 15,
  maxJump: 0.85 };   // jamais plus haut que 85 % de la cascade
// Poulpi (easter egg, sprite de poulpi.swf) : caché au fond d'un lagon, on l'attrape avec une patte (grappin).
// Il débloquera plus tard un trophée sur le site : l'événement « zibal:trophy » est déjà envoyé à la capture.
// chance : probabilité par grotte à lagon (0 = jamais, pour l'instant) ; seeds : graines où il est toujours là ; ?poulpi le force.
// everyPool : un Poulpi dans chaque lagon (test en cours ; à repasser à false pour la version rare)
const POULPI = { everyPool: true, chance: 0, seeds: [], scale: 0.5, grabR: 18, pull: 6,
  idle: [0, 10], swim: [23, 32], dizzy: [34, 51], rest: [30, 90], speed: 1.7, dash: 0.55,
  spark: 0, sparkStep: 5, glow: '255,205,60' };   // dash : élan de chaque coup de propulsion ; sparkStep : une paillette tous les n px parcourus   // paillettes dorées (0 = jaune des papillons) et halo doré : c'est un trophée
// chauves-souris (grottes sombres) : colonies au plafond ; trig = un fil planté à moins de trig px les fait s'envoler,
// zTrig = Zibal qui passe tout près ; fly = durée du vol (images) ; carry = durée pendant laquelle une chauve-souris emporte un papillon
const BATS = { on: true, colonies: [2, 3], per: [5, 8], trig: 110, zTrig: 80, fly: [170, 280], speed: 4.2, carry: 80,
  // gêne (sans dégât ni fil coupé) : une chauve-souris en vol qui passe à moins de hitR px de Zibal le bouscule (push px/image),
  // puis attend hitCd images ; dans un rayon de lure px, la nuée a tendance à foncer sur lui (lureW = part de l'attirance)
  hitR: 15, push: 1.8, hitCd: 45, lure: 130, lureW: 0.35 };
// champignons luminescents (grottes sombres) : s'allument au contact (touch px) et restent allumés ; light = rayon de lumière
// lucioles (grottes sombres) : essaims qui flottent en l'air ; à moins de trig px de Zibal elles le suivent un moment (follow, en images,
// chacune ±30 %) et agrandissent son halo (jusqu'à +boost quand full lucioles le suivent) ; si Zibal file à plus de scare px/image,
// elles prennent peur et s'égaillent ; une fois revenues chez elles, elles attendent rest images avant de repartir
const FIREFLY = { on: true, swarms: [2, 3], per: [9, 14], trig: 95, follow: 900, boost: 0.4, full: 10, scare: 8.5, scareRate: 0.05,
  rest: 600, color: '215,255,120',
  // les plus grosses (big : part de l'essaim) ont de petites ailes translucides qui battent : très discret, juste de quoi animer l'essaim
  big: 0.3, bigSize: 1.45, wing: 0.55, wingAlpha: 0.28,
  // prédateurs et vent : windTear = force de vent (0-1) au-delà de laquelle une luciole qui suit Zibal peut être arrachée (windRate par image) ;
  // les chauves-souris en vol foncent sur une luciole à moins de batHunt px (batW = part de l'attirance), la gobent à moins de batEat px, puis sont repues batRest images ;
  // les poissons sautent sur celles qui passent au-dessus de leur lagon (fishRate : chance par image, pour qu'elles ne soient pas toutes gobées)
  windTear: 0.45, windRate: 0.02, batHunt: 110, batW: 0.5, batEat: 9, batRest: 150, fishRate: 0.04 };
// escargots (décor vivant, repris de Baling) : rampent sur les sols, font demi-tour devant un vide, une pente trop raide ou l'eau.
// Une patte ou le fil collant les attrape (aucun effet pour l'instant : événement zibal:catch, pour un futur haut fait)
// cycle : durée d'un pas (images) ; amp : amplification de l'interpolation de mouvement d'origine (pied qui s'étire, coquille qui bascule) ;
// step : distance parcourue par pas, gagnée quand la coquille rejoint le pied étiré (reptation, pas de glissade) ;
// climb : marche franchissable (px) ; probe : distance à laquelle il tâte le terrain devant lui
const SNAIL = { on: true, count: [3, 5], scale: 0.85, cycle: 60, amp: 2.2, step: 7, climb: 7, probe: 6, fall: 0.25, rest: [120, 400], grabR: 14 };
// courants d'air : quelques couloirs de vent (pas dans toute la grotte) qui poussent Zibal ; ça gêne, ce n'est pas une tempête.
// force : poussée max en vol (px/image², la gravité vaut 0,4) ; hold : poussée en plus par fil accroché ; gust : la force va et vient par rafales (min, max) sur period images ;
// len, wid : taille du couloir ; open : part d'air minimale dans le couloir ; up : part de courants ascendants
const AIR = { on: true, count: [1, 2], chance: 0.75, force: 0.24, hold: 0.9, gust: [0.25, 1], period: [60, 110], len: [260, 420], wid: [100, 160],
  open: 0.8, up: 0.25, wisps: 16, leaves: 3 };
// passages secrets derrière les blocs friables : quand le bloc casse, il dévoile une cavité, un conduit qui mène à une cavité,
// ou un raccourci qui débouche ailleurs dans la grotte. Vides pour l'instant (des objets bonus viendront plus tard).
// tunnel : rayon du conduit ; cav : rayon de la cavité ; duct : longueur d'un conduit ; short : longueur max d'un raccourci ; margin : roche à garder autour
const SECRET = { on: true, chance: 0.6, tunnel: [13, 16], cav: [22, 34], duct: [90, 190], short: 320, margin: 9 };
const SHROOMS = { on: true, clusters: [7, 12], per: [2, 4], touch: 34, light: 60,
  colors: [['120,255,215', '40,150,130'], ['205,160,255', '110,70,170'], ['150,225,255', '60,125,185']] };
// fil collant (clic droit) : blanc translucide comme dans Kaluga ; recharge seulement s'il s'est collé à une paroi
// moveTol : il disparaît dès que Zibal s'écarte de plus de moveTol px de l'endroit où il l'a tendu
const STICKY = { range: 280, speed: 22, cooldown: 4 * 40, life: 7 * 40, alpha: 0.85, catchR: 14, moveTol: 10 };
// Kaluga (easter egg) : empêtré dans une toile d'araignée, dans un coin ; on le sauve comme Poulpi (patte ou fil collant)
// who : les tzongres possibles (un tiré au hasard par toile)
const KALUGA = { on: true, everyLevel: true, who: ['kaluga', 'gomola', 'makulo', 'piwali', 'nalika'], chance: 0, seeds: [], webR: 46, scale: 0.67, wingScale: 0.7, flapEvery: [200, 400], flapLen: 40,   // battement de 1 s toutes les 5 à 10 s (le futur son « bzz » signalera sa présence, sans tourner en boucle)
  grabR: 18, spark: 0, sparkRate: 0.35 };
// les tzongres (mouches de Kaluga) qu'on peut trouver empêtrés dans une toile : tête, décalage de la tête, ailes, ornement
const TZONGRES = {
  kaluga: { name: 'Kaluga', body: 'body', off: [-0.05, -2.4] },          // vert
  gomola: { name: 'Gomola', body: 'bodyGomola', off: [0.1, -0.5] },     // bleu
  makulo: { name: 'Makulo', body: 'bodyMakulo', off: [0, 0] },          // noir
  piwali: { name: 'Piwali', body: 'bodyPiwali', off: [0.1, -0.5] },     // orange
  nalika: { name: 'Nalika', body: 'bodyNalika', off: [0, 0], wings: 'wingsNalika', bow: ['bowNalika', -0.25, -2.7] },   // rose
};
const LEVEL_HEAL = 50;   // vie rendue en passant à la grotte suivante (sur 100)
const STAMINA = { time: 4, regen: 2, floor: 0.45, bonus: 0.5, maxBonus: 3, chance: 0.35, relaunch: 0.15 };
const stamCap = z => STAMINA.time * (1 + STAMINA.bonus * (z.stamBonus || 0));
const legRange = z => T.legMax * lerp(STAMINA.floor, 1, clamp(z.stam / stamCap(z), 0, 1));
const MAGNET = { dur: 60 * FPS, radius: 260, speed: [1.6, 7], chance: 0.4 };

// Marching squares : contours fermés de {v > th}, puis courbes lissées (points milieux + quadratiques).
function isoPath(f, gw, gh, G, th, minArea = 0) {
  const key = (x, y) => Math.round(x * 64) + ',' + Math.round(y * 64);
  const segs = new Map(); // départ -> [arrivée]
  const ip = (a, b) => (th - a) / (b - a);
  for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) {
    const a = f[y * gw + x], b = f[y * gw + x + 1], c = f[(y + 1) * gw + x + 1], d = f[(y + 1) * gw + x];
    const idx = (a > th ? 8 : 0) | (b > th ? 4 : 0) | (c > th ? 2 : 0) | (d > th ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const T = [x + ip(a, b), y], R = [x + 1, y + ip(b, c)], B = [x + ip(d, c), y + 1], L = [x, y + ip(a, d)];
    const add = (p, q) => { const k = key(p[0], p[1]); (segs.get(k) || segs.set(k, []).get(k)).push([p, q]); };
    switch (idx) { // orienté : l'intérieur (> th) à droite
      case 1: add(B, L); break; case 2: add(R, B); break; case 3: add(R, L); break;
      case 4: add(T, R); break; case 5: { const m = (a + b + c + d) / 4 > th; if (m) { add(T, L); add(B, R); } else { add(T, R); add(B, L); } break; }
      case 6: add(T, B); break; case 7: add(T, L); break; case 8: add(L, T); break;
      case 9: add(B, T); break; case 10: { const m = (a + b + c + d) / 4 > th; if (m) { add(R, T); add(L, B); } else { add(L, T); add(R, B); } break; }
      case 11: add(R, T); break; case 12: add(L, R); break; case 13: add(B, R); break; case 14: add(L, B); break;
    }
  }
  const loops = [];
  for (const [k0, list] of segs) {
    while (list.length) {
      const [p, q0] = list.pop();
      const loop = [p]; let q = q0, guard = 0;
      while (guard++ < 1e6) {
        const kq = key(q[0], q[1]);
        if (kq === k0 && loop.length > 1) break;
        loop.push(q);
        const nx = segs.get(kq);
        if (!nx || !nx.length) break;
        q = nx.pop()[1];
      }
      if (loop.length > 2) {
        let pts = loop.map(([x, y]) => [x * G, y * G]);
        if (minArea && Math.abs(polyArea(pts)) < minArea) continue;
        pts = chaikin(chaikin(pts));
        loops.push(pts);
      }
    }
  }
  const path = new Path2D();
  for (const lp of loops) smoothClosed(path, lp);
  return { path, loops };
}
function polyArea(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
function chaikin(p) {
  const out = [], n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}
function blurGrid(f, gw, gh, rad, passes) {
  const tmp = new Float32Array(f.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let s = 0, c = 0;
      for (let i = -rad; i <= rad; i++) { const xx = x + i; if (xx >= 0 && xx < gw) { s += f[y * gw + xx]; c++; } }
      tmp[y * gw + x] = s / c;
    }
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let s = 0, c = 0;
      for (let i = -rad; i <= rad; i++) { const yy = y + i; if (yy >= 0 && yy < gh) { s += tmp[yy * gw + x]; c++; } }
      f[y * gw + x] = s / c;
    }
  }
}

function smoothClosed(ctx, pts) {
  const n = pts.length, m = i => { const a = pts[(i + n) % n], b = pts[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const s0 = m(0); ctx.moveTo(s0[0], s0[1]);
  for (let i = 1; i <= n; i++) { const c = pts[i % n], e = m(i); ctx.quadraticCurveTo(c[0], c[1], e[0], e[1]); }
  ctx.closePath();
}
function smoothOpen(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) { const c = pts[i], n = pts[i + 1]; ctx.quadraticCurveTo(c[0], c[1], (c[0] + n[0]) / 2, (c[1] + n[1]) / 2); }
  const l = pts[pts.length - 1]; ctx.lineTo(l[0], l[1]);
}

function keepLargestAir(solid, w, h, prefer) {
  const lab = new Int32Array(w * h).fill(-1);
  let best = -1, bestSize = 0, id = 0;
  const q = new Int32Array(w * h);
  const sizes = [];
  for (let s = 0; s < w * h; s++) {
    if (solid[s] || lab[s] >= 0) continue;
    let qh = 0, qt = 0; q[qt++] = s; lab[s] = id; let size = 0;
    while (qh < qt) {
      const p = q[qh++]; size++;
      const x = p % w;
      if (x > 0 && !solid[p - 1] && lab[p - 1] < 0) { lab[p - 1] = id; q[qt++] = p - 1; }
      if (x < w - 1 && !solid[p + 1] && lab[p + 1] < 0) { lab[p + 1] = id; q[qt++] = p + 1; }
      if (p >= w && !solid[p - w] && lab[p - w] < 0) { lab[p - w] = id; q[qt++] = p - w; }
      if (p < w * (h - 1) && !solid[p + w] && lab[p + w] < 0) { lab[p + w] = id; q[qt++] = p + w; }
    }
    sizes.push(size);
    if (size > bestSize) { bestSize = size; best = id; }
    id++;
  }
  for (let p = 0; p < w * h; p++) if (!solid[p] && lab[p] !== best) solid[p] = 1;
}

// Analyse : dégagement autour de chaque case, chemin le plus long, placement des objets.
function populate(L, r, nFruits, nMonsters, nButterflies = 0, opts = {}) {
  const C = 4, gw = Math.floor(L.w / C), gh = Math.floor(L.h / C);
  const blocked = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let b = 0;
    for (let j = 0; j < C && !b; j++) for (let i = 0; i < C; i++) if (L.solid[(y * C + j) * L.w + x * C + i]) { b = 1; break; }
    blocked[y * gw + x] = b;
  }
  if (L.falls) for (const f of L.falls) {   // rien ne naît dans un lagon (ni juste au-dessus de la surface)
    for (let y = Math.max(0, Math.floor((f.poolY - 26) / C)); y < Math.min(gh, Math.ceil((f.poolY + FALLS.maxDepth + 20) / C)); y++)
      for (let x = Math.max(0, Math.floor((f.x0 - 8) / C)); x < Math.min(gw, Math.ceil((f.x1 + 8) / C)); x++) blocked[y * gw + x] = 1;
  }
  // distance au mur (en cases), BFS 8-voisins
  const clr = new Int16Array(gw * gh).fill(-1);
  let q = [];
  for (let k = 0; k < gw * gh; k++) if (blocked[k]) { clr[k] = 0; q.push(k); }
  const N8 = [-1, 1, -gw, gw, -gw - 1, -gw + 1, gw - 1, gw + 1];
  for (let qi = 0; qi < q.length; qi++) {
    const p = q[qi], x = p % gw;
    for (const d of N8) {
      const n2 = p + d, x2 = n2 % gw;
      if (n2 < 0 || n2 >= gw * gh || Math.abs(x2 - x) > 1 || clr[n2] >= 0) continue;
      clr[n2] = clr[p] + 1; q.push(n2);
    }
  }
  const geo = (src, minClr) => {
    const dist = new Int32Array(gw * gh).fill(-1);
    const qq = [src]; dist[src] = 0;
    for (let qi = 0; qi < qq.length; qi++) {
      const p = qq[qi], x = p % gw;
      for (const d of N8.slice(0, 4)) {
        const n2 = p + d, x2 = n2 % gw;
        if (n2 < 0 || n2 >= gw * gh || Math.abs(x2 - x) > 1 || dist[n2] >= 0 || clr[n2] < minClr) continue;
        dist[n2] = dist[p] + 1; qq.push(n2);
      }
    }
    return dist;
  };
  const MIN = 3; // 12 px de dégagement pour passer
  const roomy = [];
  for (let k = 0; k < gw * gh; k++) if (clr[k] >= 6) roomy.push(k);
  const seedCell = roomy[Math.floor(r() * roomy.length)];
  let d0 = geo(seedCell, MIN);
  const far = (dist, minC) => { let b = -1, bv = -1; for (let k = 0; k < dist.length; k++) if (dist[k] > bv && clr[k] >= minC) { bv = dist[k]; b = k; } return b; };
  let startC, dS, doorC;
  if (opts.sky) {
    // grands espaces : départ et portail jamais en plein vide (une prise à portée de patte), aux deux bouts de la salle
    const farIn = (dist, lo, hi) => { let b = -1, bv = -1; for (let k = 0; k < dist.length; k++) if (dist[k] > bv && clr[k] >= lo && clr[k] <= hi) { bv = dist[k]; b = k; } return b; };
    startC = farIn(d0, 6, 18); if (startC < 0) startC = far(d0, 6);
    dS = geo(startC, MIN);
    doorC = farIn(dS, 9, 30); if (doorC < 0) doorC = far(dS, 6);
  } else if (!opts.rise) {
    startC = far(d0, 6);
    dS = geo(startC, MIN);
    doorC = far(dS, 9); if (doorC < 0) doorC = far(dS, 6);
  } else {
    // eau qui monte : départ tout en bas, portail tout en haut
    const pick = (minC, low) => { let b = -1; for (let k = 0; k < gw * gh; k++) if (d0[k] >= 0 && clr[k] >= minC && (b < 0 || (low ? k > b : k < b))) b = k; return b; };
    startC = pick(6, true);
    dS = geo(startC, MIN);
    doorC = -1; for (const mc of [9, 6]) { for (let k = 0; k < gw * gh && doorC < 0; k++) if (dS[k] >= 0 && clr[k] >= mc) doorC = k; if (doorC >= 0) break; }
  }
  const cx = k => (k % gw) * C + C / 2, cy = k => Math.floor(k / gw) * C + C / 2;
  const maxD = dS[doorC];
  L.start = { x: cx(startC), y: cy(startC) };
  // pas de stalactite au-dessus ni autour du point de départ (le départ n'est connu qu'ici)
  if (L.stalacs) L.stalacs = L.stalacs.filter(t => Math.hypot(t.x - L.start.x, t.y - L.start.y) > 200
    && !(t.y < L.start.y && Math.abs(t.x - L.start.x) < STALAC.trig[0] + 60 && L.start.y - t.y < STALAC.trig[1] + 80));
  // pas de cascade ni de bassin autour du point de départ
  if (L.falls) L.falls = L.falls.filter(f => {
    const dx = Math.max(f.x0 - 40 - L.start.x, 0, L.start.x - f.x1 - 40), dy = Math.max(f.top - 40 - L.start.y, 0, L.start.y - f.bottom - 50);
    return Math.hypot(dx, dy) > 90;
  });
  L.door = { x: cx(doorC), y: cy(doorC) };
  // eau qui monte : pour chaque case, de combien faut-il redescendre sous le point le plus haut déjà atteint
  // pour y arriver (au mieux, depuis le départ). Les fruits ne vont que là où cette descente reste courte.
  let dip = null;
  if (opts.rise) {
    const best = new Int32Array(gw * gh).fill(-1), buckets = Array.from({ length: gh }, () => []);
    const row = k => (k / gw) | 0;
    best[startC] = row(startC); buckets[row(startC)].push(startC);
    for (let b = gh - 1; b >= 0; b--) {
      const bk = buckets[b];
      for (let i = 0; i < bk.length; i++) {
        const p = bk[i]; if (best[p] !== b) continue;
        const x = p % gw;
        for (const d of N8.slice(0, 4)) {
          const n2 = p + d;
          if (n2 < 0 || n2 >= gw * gh || Math.abs((n2 % gw) - x) > 1 || clr[n2] < MIN) continue;
          const nb = Math.min(b, row(n2));
          if (nb > best[n2]) { best[n2] = nb; buckets[nb].push(n2); }
        }
      }
    }
    dip = new Int32Array(gw * gh);
    for (let k = 0; k < gw * gh; k++) dip[k] = best[k] < 0 ? 1e6 : row(k) - best[k];
    L.dip = { C, gw, dip };
  }
  // fruits : échantillonnage « le plus loin possible » parmi les cases atteignables
  // fruits loin des parois : au moins 32 px de dégagement (on assouplit si la grotte est trop étroite)
  let cand = [];
  const snapped = new Map();
  const snapCage = (x, y0, feetMin = 2) => {
    let y = y0;
    while (y < y0 + 14 && !L.solid[Math.round(y + 21) * L.w + Math.round(x)]) y++;
    if (!L.solid[Math.round(y + 21) * L.w + Math.round(x)]) return -1;                 // sol trop loin sous la case
    // appui : terrain sous au moins deux points de la base (gauche et droite), pas plus de 6 px plus bas
    let feet = 0; for (const dx of [-16, 16]) for (let d = 0; d <= 6; d++) if (L.solid[Math.round(y + 21 + d) * L.w + Math.round(x + dx)]) { feet++; break; }
    return feet >= feetMin ? y : -1;
  };
  // passes de plus en plus souples ; pour les cages, si la grotte offre trop peu de places, on assouplit d'abord la descente
  // tolérée, puis l'appui (un seul côté sur le sol) — jamais la règle « pas sur un décor »
  const passes = opts.rise ? [[8, 0], [6, 0], [4, 0], [4, 1], [4, 2]] : [[8, 0], [6, 0], [4, 0]];
  for (const [minC, relax] of passes) {
    cand = [];
    snapped.clear();
    const dipMax = RISE_GEN.fruitDip * (1 + relax);
    for (let k = 0; k < gw * gh; k++) {
      if (!(dS[k] > maxD * 0.12 && (!dip || dip[k] * C <= dipMax))) continue;
      if (!opts.rise) { if (clr[k] >= minC) cand.push(k); continue; }
      // eau qui monte : des cages posées au sol, avec de la place au-dessus (sol 16 à 24 px sous la case)
      if (clr[k] < 4 || clr[k] > 6) continue;
      const below = k + gw * clr[k], up = k - gw * 9;
      if (!(below < gw * gh && blocked[below] && up >= 0 && clr[up] >= Math.max(5, minC - 2))) continue;
      // on pose la cage (bas à 21 px du centre) : elle doit toucher le sol tout de suite (pas de glissade le long d'une pente),
      // sur toute sa largeur, et jamais sur ni contre un élément de décor (fleur, crâne, champignon…)
      const px = cx(k), py = snapCage(px, cy(k), relax >= 2 ? 1 : 2);
      if (py < 0) continue;
      if ((L.propBoxes || []).some(b => px + 30 > b.x0 && px - 30 < b.x1 && py + 26 > b.y0 && py - 45 < b.y1)) continue;
      snapped.set(k, py);
      cand.push(k);
    }
    if (cand.length > nFruits * (opts.rise ? 12 : 40)) break;
  }
  const chosen = [L.start, L.door];
  L.fruits = [];
  for (let i = 0; i < nFruits && cand.length; i++) {
    let best = null, bv = -1;
    for (let t = 0; t < 400; t++) {
      const k = cand[Math.floor(r() * cand.length)];
      const p = { x: cx(k), y: cy(k) };
      let m = 1e9; for (const c of chosen) m = Math.min(m, Math.hypot(c.x - p.x, c.y - p.y));
      if (m > bv) { bv = m; best = p; }
    }
    // cages : jamais l'une sur l'autre. Si le tirage tombe trop près d'une autre cage, on cherche dans toutes les places
    // possibles celle qui en est le plus loin ; s'il n'y en a vraiment aucune, on en pose une de moins.
    if (opts.rise) {
      const gapTo = p => Math.min(...L.fruits.map(f => Math.hypot(f.x - p.x, f.y - p.y)), 1e9);
      if (gapTo(best) < RISE_GEN.cageGap) {
        let alt = null, av = -1;
        for (const k of cand) { const p = { x: cx(k), y: cy(k) }, g = gapTo(p); if (g > av) { av = g; alt = p; } }
        if (!alt || av < RISE_GEN.cageGap) continue;
        best = alt;
      }
    }
    chosen.push(best);
    if (opts.rise) best = { x: best.x, y: snapped.get(Math.floor(best.y / C) * gw + Math.floor(best.x / C)) ?? best.y };   // cage posée au sol
    L.fruits.push({ x: best.x, y: best.y, type: i % 4, got: false, bob: r() * 6.28 });
  }
  // monstres : posés au sol, loin du départ
  L.monsters = [];
  const floor = [];
  for (let k = 0; k < gw * gh; k++) {
    if (dS[k] < 0 || clr[k] < 4 || clr[k] > 6) continue;
    const below = k + gw * clr[k];
    if (below < gw * gh && blocked[below] && clr[k + gw * (clr[k] - 1)] === 1) floor.push(k);
  }
  for (let i = 0; i < nMonsters && floor.length; i++) {
    let best = null, bv = -1;
    for (let t = 0; t < 300; t++) {
      const k = floor[Math.floor(r() * floor.length)];
      const p = { x: cx(k), y: cy(k) };
      if (Math.hypot(p.x - L.start.x, p.y - L.start.y) < 230) continue;
      if (Math.hypot(p.x - L.door.x, p.y - L.door.y) < 60) continue;
      let m = 1e9; for (const mo of L.monsters) m = Math.min(m, Math.hypot(mo.x - p.x, mo.y - p.y));
      for (const f of L.fruits) m = Math.min(m, Math.hypot(f.x - p.x, f.y - p.y) * 3);
      if (m > bv) { bv = m; best = p; }
    }
    if (!best) break;
    // descend jusqu'au sol exact
    let y = best.y; while (y < L.h - 1 && !L.solid[Math.round(y + 13) * L.w + Math.round(best.x)]) y++;
    L.monsters.push({ x: best.x, y, state: 'sleep', t: 0, anim: 0, calm: 0 });
  }
  // papillons : dans les espaces dégagés, loin du départ, un type différent chacun
  L.butterflies = [];
  const bfTypes = BF_POOL.slice().sort(() => r() - 0.5);
  // Lila (aimant à fruits) : tirage à part, jamais dans l'eau qui monte (pas de fruits)
  if (!opts.rise && nFruits > 0 && nButterflies > 0) {
    const rm = rng((((L.seed !== undefined ? L.seed : (L.index + 1) * 977) * 6151) + 29) >>> 0);
    if (G.forceMagnet || rm() < MAGNET.chance) bfTypes[nButterflies > 1 && rm() < 0.5 ? 1 : 0] = 'magnet';
  }
  // papillon vert (endurance +50 %) : tirage à part, dans tous les modes, jamais à la place de Lila
  if (nButterflies > 0) {
    const re = rng((((L.seed !== undefined ? L.seed : (L.index + 1) * 977) * 7919) + 53) >>> 0);
    if (G.forceStamina || re() < STAMINA.chance) {
      let i = nButterflies > 1 && re() < 0.5 ? 1 : 0;
      if (bfTypes[i] === 'magnet') i = nButterflies > 1 ? 1 - i : -1;
      if (i >= 0) bfTypes[i] = 'stamina';
    }
  }
  for (let i = 0; i < nButterflies && i < bfTypes.length; i++) {
    let best = null;
    for (let t = 0; t < 300 && !best; t++) {
      const k = cand.length ? cand[Math.floor(r() * cand.length)] : -1;
      if (k < 0 || clr[k] < 8) continue;
      const p = { x: cx(k), y: cy(k) };
      if (Math.hypot(p.x - L.start.x, p.y - L.start.y) < 160) continue;
      best = p;
    }
    if (!best) break;
    L.butterflies.push(newButterfly(best.x, best.y, bfTypes[i], r));
  }
  // garde-fou : aucun monstre au fond d'un lagon
  if (L.falls) L.monsters = L.monsters.filter(m => !L.falls.some(f => m.x > f.x0 - 6 && m.x < f.x1 + 6 && m.y > f.poolY - 20 && m.y < f.poolY + FALLS.maxDepth + 30));
  placePoulpi(L);
}

// ------------------------------------------------------------------ lucioles (ambiance)
// ------------------------------------------------------------------ papillons (vol porté de Kaluga, Butterfly.as)
// wing  = image du symbole d'aile de Kaluga   (0 jaune, 1 orange, 2 vert, 3 violet, 4 rose, 5 lavande, 6 bleu, 7 rouge)
// spark = paillettes de Kaluga (ordre différent) (0 jaune, 1 orange, 2 vert, 3 violet, 4 rose, 5 lavande, 6 rouge, 7 turquoise)
const BFLY = {
  heal:   { name: 'Soins à 100 % !',       color: '#ff6699', rgb: '255,102,153', wing: 4, spark: 4 },
  shield: { name: 'Bouclier !',            color: '#8448c1', rgb: '170,110,255', wing: 3, spark: 3 },
  door:   { name: 'Le portail s\'ouvre !',  color: '#f20000', rgb: '255,60,40',   wing: 7, spark: 6 },
  star:   { name: 'Invincible 10 s !',     color: '#ffcc00', rgb: '255,210,40',  wing: 0, spark: 0 },
  magnet: { name: 'Aimant à fruits 60 s !', color: '#d6bdff', rgb: '214,189,255', wing: 5, spark: 5 },   // « Lila »
  stamina: { name: 'Endurance +50 % !',    color: '#7fdc5a', rgb: '127,220,90',  wing: 2, spark: 2 },   // vert
};
const BF_POOL = ['heal', 'shield', 'door', 'star'];   // tirage d'origine (Lila est ajouté à part, sans changer les niveaux)
const BF = { speed: 0.15 * 0.55, flySpeed: 40, frict: 0.982, flap: 0.55, radius: 6, catchR: 17 };
function newButterfly(x, y, type, r = Math.random) {
  return { x, y, vx: 0, vy: 0, type, sens: r() < 0.5 ? -1 : 1, fly: r() * 628, flyMod: 0, wScale: 0, wing: 1, rot: 0 };
}
function updateButterfly(b) {
  const rnd = () => Math.random() * 2 - 1;
  // battement d'ailes : la phase avance par à-coups, chaque battement donne une poussée verticale
  b.flyMod += 2 * rnd(); b.flyMod *= BF.frict;
  b.fly = (b.fly + BF.flySpeed + Math.min(0, b.flyMod)) % 628;
  const sw = Math.cos((b.fly - 314) / 100) * 100;
  b.vy += (sw - b.wScale) / 20 * BF.flap;
  b.wScale = sw; b.wing = sw / 100; b.wing2 = (sw + Math.random() * 20 - 10) / 100;
  // dérive dans le sens courant + beaucoup d'aléatoire : vol vif et imprévisible
  b.vx += BF.speed * b.sens * 1.2 + BF.speed * 2.5 * rnd();
  b.vy += BF.speed * b.sens * 0.4 + BF.speed * 2.5 * rnd() - 0.02;
  b.vx *= BF.frict; b.vy *= BF.frict;
  // murs : on essaie chaque axe séparément, on rebondit et on change de sens
  const hit = (x, y) => solidAt(x, y) || solidAt(x + BF.radius, y) || solidAt(x - BF.radius, y) || solidAt(x, y + BF.radius) || solidAt(x, y - BF.radius);
  if (hit(b.x + b.vx, b.y)) { b.vx = -b.vx * 0.6; b.sens = -b.sens; } else b.x += b.vx;
  if (hit(b.x, b.y + b.vy)) { b.vy = -b.vy * 0.6; } else b.y += b.vy;
  b.rot = clamp(b.vy * 4 * b.sens, -40, 40) * Math.PI / 180;
  if (Math.random() < 1 / 300) b.sens = -b.sens;
  // paillettes
  // traînée scintillante : plusieurs paillettes par image, de tailles différentes
  for (let i = 0, n = Math.random() < 0.75 ? 1 : 2; i < n; i++) sparkle(b.x + (Math.random() - 0.5) * 6, b.y + (Math.random() - 0.5) * 6,
    b.vx * 0.3 + (Math.random() - 0.5) * 0.8, b.vy * 0.3 + (Math.random() - 0.5) * 0.8 + 0.2, BFLY[b.type].spark, 0.08 + Math.random() * 0.24, 20 + Math.random() * 25);
}
// spButterfly de Kaluga : aile arrière (w1), corps, aile avant (w2) ; _yscale des ailes = battement
function drawButterfly(b) {
  const K = S.kbf; if (!K) return;
  const wing = K.wings[BFLY[b.type].wing], Ly = K.layout, SC = 0.95 * 0.4;   // taille réduite de 60 %
  // halo lumineux de sa couleur, qui pulse
  const col = BFLY[b.type].rgb, pulse = 1 + 0.18 * Math.sin(G.frame * 0.25 + b.fly * 0.01), R0 = 15 * pulse;
  const hg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, R0);
  hg.addColorStop(0, 'rgba(' + col + ',0.75)'); hg.addColorStop(0.35, 'rgba(' + col + ',0.35)'); hg.addColorStop(1, 'rgba(' + col + ',0)');
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(b.x, b.y, R0, 0, 6.29); ctx.fill(); ctx.restore();
  ctx.save();
  ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.scale(b.sens * SC, SC);
  const part = (sp, m, ys) => {
    let [a, bb, c, d, tx, ty] = m;
    if (ys !== undefined) { const k = ys / (Math.hypot(c, d) || 1); c *= k; d *= k; }
    ctx.save(); ctx.transform(a, bb, c, d, tx, ty); ctx.scale(1 / sp.s, 1 / sp.s);
    ctx.drawImage(sp.c, sp.x * sp.s, sp.y * sp.s); ctx.restore();
  };
  part(wing, Ly.w1, b.wing);
  part(K.body, Ly.body);
  part(wing, Ly.w2, b.wing2 !== undefined ? b.wing2 : b.wing);
  ctx.restore();
}
function sparkle(x, y, vx, vy, col, size, life) {
  G.parts.push({ x, y, vx, vy, spark: col, size, t: life, t0: life, spin: Math.random() * 6.28, grav: 0.02 });
}
function catchButterfly(b) {
  const z = G.zibal;
  if (b.type === 'heal') z.life = 100;
  if (b.type === 'shield') z.shield = 100;
  if (b.type === 'door') G.door.open = true;
  if (b.type === 'star') z.invul = 10 * FPS;
  if (b.type === 'magnet') z.magnet = MAGNET.dur;
  if (b.type === 'stamina') { z.stamBonus = Math.min(STAMINA.maxBonus, (z.stamBonus || 0) + 1); z.stam = stamCap(z); }
  showMsg(TR('zibal.papillon.' + b.type, BFLY[b.type].name), 60);
  for (let i = 0; i < 34; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 3;
    sparkle(b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp - 1, BFLY[b.type].spark, 0.12 + Math.random() * 0.22, 25 + Math.random() * 20);
  }
}

// ------------------------------------------------------------------ état du jeu
const G = {
  mode: 'menu', level: null, zibal: null, legs: [], next: 0, seeds: [], parts: [],
  cam: { x: 0, y: 0, shake: 0 }, view: { w: 600, h: 400, zoom: 1, dpr: 1 },
  aim: { x: 0, y: 0 }, pointerDown: false, wantShoot: false,
  run: null, frame: 0, msg: null, msgT: 0,
};
let S = null; // sprites

function solidAt(x, y) {
  const L = G.level; x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= L.w || y >= L.h) return 1;
  return L.solid[y * L.w + x];
}

let loadingId = 0;
async function startLevel() {
  const run = G.run, myId = ++loadingId;
  G.msg = null;
  freeLevel(G.level); G.level = null;
  G.mode = 'loading';
  render();                                              // affiche « Chargement… » tout de suite
  await new Promise(r => setTimeout(r, 0));
  let L;
  try {
  if (run.kind === 'classic') {
    L = await classicLevel(run.n);
    populate(L, rng(1000 + run.n), 3 + Math.min(run.n, 4), Math.floor(run.n * 0.75), 1 + (run.n % 2));
  } else if (run.kind === 'rise') {
    const seed = (run.seed * 31 + run.n * 7919 + 0x51ce) >>> 0;
    L = generatedLevel(seed, run.n, { rise: true, dark: isDarkRun(run) });
    const pr = rng(seed ^ 0x77aa11);
    populate(L, pr, 3 + Math.min(Math.floor(run.n / 2), 4), Math.min(Math.floor(run.n / 2), 5), 1 + (pr() < 0.45 ? 1 : 0), { rise: true });
    L.water = { y: L.start.y + RISE.startGap, t: 0, bubbles: [] };
    // pas de fruits : des cages avec des bébés Zibal, aux mêmes endroits ; facultatives, le portail est ouvert d'emblée
    // plusieurs bébés par cage, couleurs mélangées au hasard
    const br = rng((seed * 131 + 17) >>> 0), nc = BABY.colors.length;
    L.cages = L.fruits.map(f => {
      const n = BABY.perCage[0] + Math.floor(br() * (BABY.perCage[1] - BABY.perCage[0] + 1));
      const babies = Array.from({ length: n }, (_, j) => ({ c: Math.floor(br() * nc), ph: br() * 6.28, hx: (j - (n - 1) / 2) * (24 / Math.max(1, n - 1)) * (n > 1 ? 1 : 0), hy: 0, vx: 0, vy: 0, wait: Math.floor(br() * 12) }));
      return { x: f.x, y: f.y, babies, c: babies[0].c, got: false };
    });
    L.babyTotal = L.cages.reduce((t, c) => t + c.babies.length, 0);
    L.fruits = [];
  } else if (run.kind === 'sky') {
    // grands espaces : îles flottantes, peu de monstres, jamais sombre
    const seed = (run.seed * 17 + run.n * 7919 + 0x5b1e) >>> 0;
    L = generatedLevel(seed, run.n, { sky: true });
    const pr = rng(seed ^ 0x3c3c3c);
    populate(L, pr, 4 + Math.min(Math.floor(run.n / 2), 4), Math.min(Math.floor(run.n / 3), 3), 2 + (pr() < 0.5 ? 1 : 0), { sky: true });
  } else {
    const seed = (run.seed + run.n * 7919) >>> 0;
    L = generatedLevel(seed, run.n, isDarkRun(run) ? { dark: true } : {});
    const pr = rng(seed ^ 0xabcdef);
    populate(L, pr, 3 + Math.min(Math.floor(run.n / 2), 5), Math.min(Math.floor(run.n / 2), 6), 1 + (pr() < 0.45 ? 1 : 0));
  }
  } catch (err) {
    console.error('Génération impossible', err);
    freeLevel(L);
    if (myId !== loadingId) return;
    openMenu(TR('zibal.grotteImpossible', 'Cette grotte n’a pas pu être créée ({erreur}). Essaie une autre graine.', { erreur: String(err && err.message ? err.message : err).replace(/[<>&]/g, '') }));
    return;
  }
  if (myId !== loadingId) { freeLevel(L); return; }       // une autre demande est arrivée entre-temps
  G.level = L;
  T = CHARS[G.charId] || CHARS.orange;
  Object.assign(S, S.chars[G.charId] || S.chars.orange);
  // statuts hérités du niveau précédent (vie, bouclier, invincibilité en cours) ; nouvelle partie = à neuf.
  // Mort ou recommencer : on repart des statuts qu'on avait en entrant dans ce niveau.
  const st = G.run.status || { life: 100, shield: 0, invul: 0, magnet: 0 };
  G.zibal = { x: L.start.x, y: L.start.y, vx: 0, vy: 0, breath: 100, wet: 0, life: st.life, shield: st.shield, invul: st.invul, magnet: st.magnet || 0, stamBonus: st.stamBonus || 0, hurt: 0, dead: 0, win: 0, rot: 0 };
  G.zibal.stam = stamCap(G.zibal);   // chaque grotte commence en pleine forme
  G.seeds = []; G.parts = [];
  G.door = { frame: 0, open: !!L.cages };
  G.freed = [];
  G.next = 0;
  G.legs = [];
  for (let i = 0; i < 4; i++) {
    const a = ((i / 4) + 0.125) * Math.PI * 2;
    const leg = { state: 'idle', x: L.start.x, y: L.start.y, a };
    // fils de départ : jamais sur un bloc friable ni sur la roche lisse (on décale un peu l'angle si besoin)
    for (const da of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.42, -0.42, 0.56, -0.56, 0.7, -0.7]) {
      let x = L.start.x, y = L.start.y, hit = -1;
      for (let t = 0; t < 400; t++) { x += Math.cos(a + da); y += Math.sin(a + da); if (solidAt(x, y)) { hit = t; break; } }
      if (hit < 0) continue;
      const bad = crumbAt(L, x, y) >= 0 || (L.slick && L.slick[Math.round(y) * L.w + Math.round(x)]);
      if (bad) continue;   // aucun angle sain : ce fil reste libre
      leg.state = 'anchor'; leg.x = x; leg.y = y; leg.rest = hit * T.restRatio; leg.crumb = crumbAt(L, x, y);
      break;
    }
    G.legs.push(leg);
  }
  resize();   // le champ de vue dépend du type de partie
  G.cam.x = G.zibal.x - G.view.w / 2; G.cam.y = G.zibal.y - G.view.h / 2;
  G.camFocus = null;
  G.mode = 'play';
  // grotte sombre : une grotte générée sur DARK.every (ou ?dark dans l'adresse) ; on ne voit bien qu'autour de Zibal
  L.dark = isDarkRun(run);
  G.sticky = null; G.stickyCd = 0;
  placeCritters(L);
  showMsg((run.defi ? TR('zibal.titre.defi', 'Grotte du jour {n} / {total}', { n: run.n + 1, total: run.grottes })
    : run.kind === 'classic' ? TR('zibal.titre.classique', 'Grotte {n} / {total}', { n: run.n + 1, total: A.caves.length })
    : run.kind === 'rise' ? TR('zibal.titre.eau', 'Eau qui monte n° {n}', { n: run.n + 1 })
    : run.kind === 'sky' ? TR('zibal.titre.espaces', 'Grands espaces n° {n}', { n: run.n + 1 })
    : TR('zibal.titre.generee', 'Grotte générée n° {n}', { n: run.n + 1 }))
    + (L.dark ? TR('zibal.titre.sombre', ' · grotte sombre') : ''), 80);
}

function showMsg(t, d) { G.msg = t; G.msgT = d; }

// ------------------------------------------------------------------ mise à jour
function shoot() {
  const z = G.zibal;
  if (G.legs.some(l => l.state === 'fly')) return;
  const leg = G.legs[G.next];
  if (z.relaunch) {   // lâché d'un seul fil puis retiré en vol : -15 % d'endurance
    z.relaunch = false;
    if (!G.legs.some(l => l.state === 'anchor')) { z.stam = Math.max(0, z.stam - STAMINA.relaunch * stamCap(z)); z.stamHit = 16; }
  }
  leg.state = 'fly'; leg.a = Math.atan2(G.aim.y - z.y, G.aim.x - z.x);
  leg.x = z.x; leg.y = z.y; leg.len = 0;
}

function hurt(amount, shake) {
  const z = G.zibal;
  if (z.dead || z.win || z.invul > 0 || G.god) return;   // G.god : bouton de test « invincible »
  if (z.shield > 0) {                       // le bouclier encaisse avant la vie
    const a = Math.min(z.shield, amount); z.shield -= a; amount -= a;
  }
  z.life -= amount; z.hurt = 6;
  G.cam.shake = Math.max(G.cam.shake, shake);
  if (z.life <= 0) die();
}

// ------------------------------------------------------------------ cascades et poissons
// L'eau des bassins se comporte comme celle de l'eau qui monte : freine, porte, coupe le souffle, mouille.
function waterContact(z, under, bubbles) {
  if (z.dead || z.win) return;
  if (under) {
    z.vx *= RISE.drag; z.vy = z.vy * RISE.drag - RISE.buoy;
    z.breath = Math.max(0, z.breath - RISE.breath.drain);
    if (z.breath <= 0) hurt(RISE.breath.choke, 0);
    z.wet = 100;
    if (bubbles && G.frame % (z.breath > 0 ? 4 : 2) === 0) bubbles.push({ x: z.x + (Math.random() - 0.5) * 10, y: z.y - 6, r: 1 + Math.random() * 2.2, v: 0.8 + Math.random(), ph: Math.random() * 6 });
  } else {
    z.breath = Math.min(100, z.breath + RISE.breath.refill);
    if (z.wet > 0) {
      const k = z.wet / 100;
      z.vy += T.gravity * RISE.wet.weight * k;
      z.wet = Math.max(0, z.wet - RISE.wet.dry);
      if (Math.random() < 0.15 + 0.75 * k) G.parts.push({
        x: z.x + (Math.random() - 0.5) * 14, y: z.y + 2 + Math.random() * 5,
        vx: z.vx * 0.3 + (Math.random() - 0.5) * 0.6, vy: Math.max(0, z.vy * 0.3) + Math.random() * 0.5,
        r: 0.5 + k * (0.9 + Math.random() * 1.3), t: 14 + Math.random() * 12, c: 'rgba(175,220,255,0.9)', drop: true,
      });
    }
  }
}
function poolSurfaceY(f, x) {
  const t = G.frame / FPS;
  return f.poolY + Math.sin(x * 0.05 + t * 1.3 + f.ph) * 0.45 + Math.sin(x * 0.019 - t * 0.8) * 0.35;   // eau calme (pas le flot de l'eau qui monte)
}
function inPool(f, x, y) { return x > f.x0 && x < f.x1 && y > poolSurfaceY(f, x) && y < f.bottom + 40 && !solidAt(x, y); }
// fond du bassin sous x (premier solide sous la surface)
function poolFloor(f, x) { for (let y = f.poolY + 2; y < f.bottom + 40; y += 2) if (solidAt(x, y)) return y; return f.bottom; }
function fishSwimTarget(f, fi) {
  const x = f.x0 + 12 + Math.random() * (f.x1 - f.x0 - 24), fl = poolFloor(f, x);
  fi.tx = x; fi.ty = clamp(f.poolY + 6 + Math.random() * Math.max(0, fl - f.poolY - 12), f.poolY + 5, Math.max(f.poolY + 5, fl - 6));
}
function updateFalls(L, z) {
  const alive = !z.dead && !z.win;
  let under = false;
  for (const f of L.falls) {
    const H = f.poolY - f.top;
    if (inPool(f, z.x, z.y)) under = true;
    // l'eau qui tombe pousse Zibal vers le bas
    if (FALLS.curtain && alive && Math.abs(z.x - f.x) < f.w / 2 + 4 && z.y > f.top && z.y < f.poolY) z.vy += 0.16;
    // embruns au pied de la cascade
    if (FALLS.curtain && Math.random() < 0.55) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 1 + Math.random() * 2.4;
      G.parts.push({ x: f.x + (Math.random() - 0.5) * f.w, y: f.poolY - 1, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 0.9 + Math.random() * 1.4, t: 16 + Math.random() * 10, c: 'rgba(' + FALLS.foam + ',0.9)' });
    }
    // bulles du bassin
    if (Math.random() < 0.25) f.bubbles.push({ x: f.x + (Math.random() - 0.5) * f.w, y: f.poolY + 4 + Math.random() * (f.bottom - f.poolY), r: 0.6 + Math.random() * 1.4, v: 0.3 + Math.random() * 0.5, ph: Math.random() * 6 });
    for (const b of f.bubbles) { b.y -= b.v; b.x += Math.sin(G.frame * 0.15 + b.ph) * 0.3; }
    f.bubbles = f.bubbles.filter(b => b.y > f.poolY + 1);
    if (f.bubbles.length > 60) f.bubbles.splice(0, f.bubbles.length - 60);
    // un papillon passe au-dessus du lagon : un poisson encore dans l'eau surgit pour le gober
    if (f.huntCd > 0) f.huntCd--;
    else for (const b of huntTargets(L)) {
      if (b.caught || b.x < f.x0 + 4 || b.x > f.x1 - 4 || b.y > f.poolY - 6 || f.poolY - b.y > Math.min(FISH.huntH, (f.poolY - f.top) * FISH.maxJump - 12)) continue;
      const fi = f.fish.filter(o => o.state !== 'jump').sort((a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x))[0];
      if (!fi) break;
      // saut visé : sommet un peu au-dessus du papillon, à son aplomb
      const hgt = fi.y - b.y + 12, vy = -Math.sqrt(2 * FISH.grav * hgt), tUp = -vy / FISH.grav;
      fi.state = 'jump'; fi.bite = 0; fi.prey = b; fi.vy = vy; fi.vx = clamp((b.x + b.vx * tUp * 0.5 - fi.x) / tUp, -3, 3);
      splash(fi.x, f.poolY, 9); f.rings.push({ x: fi.x, t: 0 }); f.huntCd = 50;
      break;
    }
    for (const fi of f.fish) {
      if (fi.hitCd > 0) fi.hitCd--;
      if (fi.state === 'jump' && fi.prey) {
        const b = fi.prey;
        if (b.caught) fi.prey = null;
        else if (Math.hypot(b.x - fi.x, b.y - fi.y) < 16 * fi.sc) {   // gobé !
          fi.prey = null; fi.gulp = 14; fi.bite = FISH_SPR.snap * 2;   // la gueule claque
          if (b.bl !== undefined) eatFirefly(b);   // une luciole
          else {
            b.caught = true;
            for (let i = 0; i < 34; i++) {   // même gerbe de paillettes que quand Zibal attrape un papillon
              const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 3;
              sparkle(b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp - 1, BFLY[b.type].spark, 0.12 + Math.random() * 0.22, 25 + Math.random() * 20);
            }
          }
        }
      }
      if (fi.gulp > 0) fi.gulp--;
      const px = fi.x, py = fi.y;
      if (fi.state === 'swim' || fi.state === 'go') {
        // nage tranquille d'un point à l'autre du bassin, puis file vers la cascade pour sauter
        if (fi.state === 'swim' && --fi.t <= 0) { fi.state = 'go'; fi.tx = f.x + (Math.random() - 0.5) * f.w * 0.5; fi.ty = f.poolY + 6; }
        const dx = fi.tx - fi.x, dy = fi.ty - fi.y, d = Math.hypot(dx, dy) || 1, sp = fi.state === 'go' ? 1.8 : 0.7;
        fi.vx += (dx / d * sp - fi.vx) * 0.08; fi.vy += (dy / d * sp * 0.6 - fi.vy) * 0.08;
        fi.x += fi.vx; fi.y += fi.vy + Math.sin(G.frame / 7 + fi.sc * 9) * 0.15;
        fi.x = clamp(fi.x, f.x0 + 8, f.x1 - 8);
        fi.y = clamp(fi.y, f.poolY + 4, Math.max(f.poolY + 4, poolFloor(f, fi.x) - 5));   // reste dans l'eau
        if (fi.state === 'swim' && d < 6) fishSwimTarget(f, fi);
        if (fi.state === 'go' && Math.abs(fi.x - fi.tx) < 6) {
          const hgt = Math.min(H * FISH.maxJump, H * (FISH.jump[0] + Math.random() * (FISH.jump[1] - FISH.jump[0])) + 9);
          fi.state = 'jump'; fi.bite = 0; fi.vy = -Math.sqrt(2 * FISH.grav * hgt); fi.vx = (f.x - fi.x) * 0.02 + (Math.random() - 0.5) * 0.5;
          splash(fi.x, f.poolY, 8); f.rings.push({ x: fi.x, t: 0 });
        }
      } else {
        fi.vy += FISH.grav; fi.x += fi.vx; fi.y += fi.vy; fi.bite = (fi.bite || 0) + 1;
        if (fi.vy > -1.5 && fi.bite < FISH_SPR.snap * 2) fi.bite = FISH_SPR.snap * 2;   // au sommet : ça claque
        if (fi.vy > 0 && fi.y > f.poolY + 6) {   // retombe dans le bassin, puis reprend sa nage
          fi.state = 'swim'; fi.t = Math.floor(FISH.wait[0] + Math.random() * (FISH.wait[1] - FISH.wait[0]));
          fi.vy *= 0.25; fi.prey = null; fishSwimTarget(f, fi);
          splash(fi.x, f.poolY, 11); f.rings.push({ x: fi.x, t: 0 });
        }
      }
      if (!alive) continue;
      // les fils que le poisson traverse sont coupés net
      G.legs.forEach(l => {
        if (l.state === 'idle') return;
        if (segDist(px, py, fi.x, fi.y, z.x, z.y, l.x, l.y) < 7 * fi.sc) {
          l.state = 'idle';
          for (let i = 0; i < 6; i++) G.parts.push({ x: fi.x, y: fi.y, vx: (Math.random() - 0.5) * 2.5, vy: (Math.random() - 0.7) * 2, r: 1.2, t: 16, c: S.fur || '#ff9900' });
        }
      });
      // morsure : la moitié de la vie restante
      if (!fi.hitCd && Math.hypot(fi.x - z.x, fi.y - z.y) < FISH.hit * fi.sc + 4) {
        fi.hitCd = 40; hurt(FISH.dmg, 7);   // dégâts fixes : le bouclier encaisse d'abord, puis la vie
        z.vx += Math.sign(z.x - fi.x || 1) * 3; z.vy += fi.vy * 0.4;
      }
    }
    for (const r of f.rings) r.t++;
    f.rings = f.rings.filter(r => r.t < 40);
  }
  if (L.falls.length) waterContact(z, under, under ? L.falls.find(f => inPool(f, z.x, z.y)).bubbles : null);
}
function splash(x, y, n) {
  for (let i = 0; i < n; i++) G.parts.push({ x: x + (Math.random() - 0.5) * 8, y, vx: (Math.random() - 0.5) * 2.4, vy: -1.2 - Math.random() * 2.2, r: 1.3 + Math.random(), t: 20, c: 'rgba(' + FALLS.foam + ',0.9)' });
}
function drawFish(fi) {
  const jumping = fi.state === 'jump';
  const a = jumping ? Math.atan2(fi.vy, fi.vx || 0.0001) : clamp(fi.vy * 0.4, -0.5, 0.5) * (fi.vx < 0 ? -1 : 1);
  const flip = !jumping && fi.vx < 0 ? -1 : 1;
  const k = FISH_SPR.scale * fi.sc;
  if (S.fish) {
    // nage : images 3-19 en boucle ; en saut : la gueule s'ouvre en montant, claque au sommet (ou en gobant)
    let fr;
    if (jumping || fi.gulp > 0) { const B = FISH_SPR.bite; fr = B[Math.min(B.length - 1, Math.floor((fi.bite || 0) / 2))]; if (fi.bite >= B.length * 2) fr = FISH_SPR.swim[0]; }
    else { const [a0, a1] = FISH_SPR.swim; fr = a0 + Math.floor(G.frame / 3 + fi.sc * 17) % (a1 - a0 + 1); }
    // en saut vers la gauche, l'angle dépasse 90° : on retourne le sprite à la verticale pour garder le dos en haut
    const up = jumping && Math.cos(a) < 0 ? -1 : 1;
    draw(S.fish[fi.c % S.fish.length][fr], fi.x, fi.y, a, k * flip, k * up);
    return;
  }
  ctx.save(); ctx.translate(fi.x, fi.y); ctx.rotate(a); ctx.scale(k * flip * 2, k * 2);
  ctx.fillStyle = '#4a7a9f'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0, 0, 6.29); ctx.fill();
  ctx.restore();
}
function fallVisible(f) {
  const v = G.view;
  return !(f.x1 + 60 < G.cam.x || f.x0 - 60 > G.cam.x + v.w || f.bottom + 40 < G.cam.y || f.top - 20 > G.cam.y + v.h);
}
// le rideau d'eau, dessiné AVANT la roche : il sort de derrière le plafond, son origine reste cachée
function drawFallsBack(L) {
  if (!FALLS.curtain) return;
  for (let f of L.falls) {
    if (!fallVisible(f)) continue;
    const t = G.frame + f.ph, hw = f.w / 2, yb = f.poolY + 2, top0 = f.top;
    f = Object.assign({}, f, { top: top0 - 26 });
    const shape = new Path2D();   // un peu plus étroit au départ, s'évase en tombant, bords qui ondulent
    shape.moveTo(f.x - hw * 0.8, f.top);
    for (let y = f.top; y <= yb; y += 8) shape.lineTo(f.x - hw * (0.8 + 0.2 * (y - f.top) / (yb - f.top)) + Math.sin(y * 0.09 - t * 0.35) * 1.2, y);
    for (let y = yb; y >= f.top; y -= 8) shape.lineTo(f.x + hw * (0.8 + 0.2 * (y - f.top) / (yb - f.top)) + Math.sin(y * 0.08 - t * 0.3 + 2) * 1.2, y);
    shape.closePath();
    const gr = ctx.createLinearGradient(f.x - hw, 0, f.x + hw, 0);
    gr.addColorStop(0, 'rgba(' + FALLS.color + ',0.35)'); gr.addColorStop(0.18, 'rgba(' + FALLS.color + ',0.62)');
    gr.addColorStop(0.5, 'rgba(' + FALLS.light + ',0.7)'); gr.addColorStop(0.82, 'rgba(' + FALLS.color + ',0.62)'); gr.addColorStop(1, 'rgba(' + FALLS.color + ',0.35)');
    ctx.fillStyle = gr; ctx.fill(shape);
    ctx.save(); ctx.clip(shape); ctx.lineCap = 'round';
    // filets d'eau qui défilent, plus clairs au centre
    const n = Math.round(f.w / 6);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5, off = u * f.w, cen = 1 - Math.abs(u) * 1.6;
      ctx.strokeStyle = 'rgba(' + FALLS.foam + ',' + (0.18 + 0.32 * Math.max(0, cen)) + ')'; ctx.lineWidth = 1.2 + (k % 3) * 0.7;
      ctx.setLineDash([14 + (k * 7) % 18, 10 + (k * 5) % 16]); ctx.lineDashOffset = -(t * (6 + (k * 3) % 5) + k * 37);
      ctx.beginPath(); ctx.moveTo(f.x + off * 0.85, f.top); ctx.lineTo(f.x + off, yb); ctx.stroke();
    }
    ctx.setLineDash([]);
    // ombre des bords
    ctx.fillStyle = 'rgba(20,60,110,0.22)'; ctx.fillRect(f.x - hw - 2, f.top, 4, yb - f.top); ctx.fillRect(f.x + hw - 2, f.top, 4, yb - f.top);
    ctx.restore();
  }
}
// les poissons (devant la roche, derrière l'eau du lagon)
function drawFalls(L) {
  for (const f of L.falls) if (fallVisible(f)) for (const fi of f.fish) drawFish(fi);
  if (L.poulpis) for (const p of L.poulpis) drawPoulpi(L, false, p);
}
// l'eau des bassins et la brume au pied des cascades (devant Zibal, comme l'eau qui monte)
function drawPools(L) {
  const T2 = G.frame / FPS, F = RISE.front;
  for (const f of L.falls) {
    if (!fallVisible(f)) continue;
    const t = G.frame + f.ph, yb = f.poolY + FALLS.maxDepth + 14, x0 = f.x0, x1 = f.x1;   // même cadre que la vérification d'étanchéité
    const top = x => poolSurfaceY(f, x);
    const paint = () => {
    // masse d'eau, mêmes couleurs que l'eau qui monte
    ctx.beginPath(); ctx.moveTo(x0, yb);
    for (let x = x0; x <= x1 + 4; x += 4) ctx.lineTo(x, top(x));
    ctx.lineTo(x1 + 4, yb); ctx.closePath();
    const gr = ctx.createLinearGradient(0, f.poolY, 0, f.poolY + 90);
    gr.addColorStop(0, RISE.color.top); gr.addColorStop(1, RISE.color.deep);
    ctx.fillStyle = gr; ctx.fill();
    // seconde couche (teinte « couleur », comme le premier plan de l'eau qui monte)
    ctx.save(); ctx.beginPath(); ctx.moveTo(x0, yb);
    for (let x = x0; x <= x1 + 4; x += 4) ctx.lineTo(x, top(x) + 4);
    ctx.lineTo(x1 + 4, yb); ctx.closePath();
    const g2 = ctx.createLinearGradient(0, f.poolY, 0, f.poolY + 80);
    g2.addColorStop(0, F.tint); g2.addColorStop(1, F.tintDeep);
    ctx.globalCompositeOperation = 'color'; ctx.fillStyle = g2; ctx.fill();
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = F.sheen; ctx.fill();
    ctx.restore();
    // reflets sous la surface
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      for (let x = x0; x <= x1 + 6; x += 6) { const y = top(x) + 5 + i * 7 + Math.sin(x * 0.07 + T2 * (1.7 + i * 0.5) + i * 2) * 1.5; x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.strokeStyle = 'rgba(150,210,255,' + (0.1 - i * 0.03) + ')'; ctx.lineWidth = 2.4 - i * 0.6; ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // bulles
    ctx.strokeStyle = 'rgba(220,240,255,0.65)'; ctx.lineWidth = 0.8;
    for (const b of f.bubbles) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.28); ctx.stroke(); }
    // ronds dans l'eau : chute continue + sauts de poissons
    ctx.lineWidth = 1.2;
    if (FALLS.curtain) for (let k = 0; k < 3; k++) {
      const ph = ((t / 40 + k / 3) % 1), rx = f.w * 0.55 + ph * (f.x1 - f.x0) * 0.35;
      ctx.strokeStyle = 'rgba(' + FALLS.foam + ',' + (0.5 * (1 - ph)) + ')';
      ctx.beginPath(); ctx.ellipse(f.x, f.poolY + 1.5, rx, 1.6 + ph * 1.5, 0, 0, 6.29); ctx.stroke();
    }
    for (const r of f.rings) {
      const ph = r.t / 40; ctx.strokeStyle = 'rgba(' + FALLS.foam + ',' + (0.6 * (1 - ph)) + ')';
      ctx.beginPath(); ctx.ellipse(r.x, f.poolY + 1.5, 4 + ph * 22, 1 + ph * 1.5, 0, 0, 6.29); ctx.stroke();
    }
    // ligne de surface et éclats
    ctx.beginPath(); for (let x = x0; x <= x1 + 4; x += 4) { const y = top(x); x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.strokeStyle = RISE.color.line; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 4; i++) {
      const x = x0 + ((i * 47.3 + T2 * 9 * (i % 2 ? 1 : -1)) % (x1 - x0) + (x1 - x0)) % (x1 - x0), a = 0.5 + 0.5 * Math.sin(T2 * 3 + i * 1.7);
      if (a < 0.3) continue; ctx.globalAlpha = a; ctx.fillRect(x - 2.5, top(x) + 2, 5, 1.1);
    }
      ctx.globalAlpha = 1;
    };
    // passe 1 : la partie de la grotte ; passe 2 : le creux creusé dans la roche (bassin artificiel)
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, f.poolY - 8, x1 - x0, yb - f.poolY + 8); ctx.clip();
    if (L.cavePath) ctx.clip(L.cavePath, 'evenodd');
    paint(); ctx.restore();
    if (f.dug) {
      ctx.save(); ctx.clip(f.dug);
      const rk = new Path2D(); rk.rect(0, 0, L.w, L.h); if (L.cavePath) rk.addPath(L.cavePath); ctx.clip(rk, 'evenodd');
      paint(); ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.restore();
    // bouillonnement et brume au point d'impact : écume qui roule, nuages qui montent et s'élargissent
    if (!FALLS.curtain) continue;
    const bx = f.x, by = f.poolY;
    ctx.fillStyle = 'rgba(' + FALLS.foam + ',0.85)';
    for (let k = 0; k < 7; k++) {
      const u = (k + 0.5) / 7 - 0.5, ph = (t * 0.06 + k * 0.37) % 1;
      ctx.beginPath(); ctx.ellipse(bx + u * f.w * 1.15, by + 0.5 - Math.sin(ph * Math.PI) * 2.5, 2.6 + Math.sin(ph * Math.PI) * 3.4, 1.8 + Math.sin(ph * Math.PI) * 2, 0, 0, 6.29); ctx.fill();
    }
    for (let k = 0; k < 6; k++) {
      const ph = ((t / 70) + k / 6) % 1, side = (k % 2 ? 1 : -1) * (0.2 + (k % 3) * 0.18);
      const mx = bx + side * f.w * (0.6 + ph * 0.9), my = by - 3 - ph * (18 + f.w * 0.4), mr = f.w * 0.28 + ph * f.w * 0.55;
      const a = 0.32 * Math.sin(ph * Math.PI);
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, 'rgba(' + FALLS.foam + ',' + a + ')'); mg.addColorStop(0.6, 'rgba(' + FALLS.foam + ',' + (a * 0.45) + ')'); mg.addColorStop(1, 'rgba(' + FALLS.foam + ',0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.29); ctx.fill();
    }
  }
}

// ------------------------------------------------------------------ Poulpi (easter egg)
function placePoulpi(L) {
  L.poulpis = [];
  if (!L.falls || !L.falls.length || L.seed === undefined) return;
  const rp = rng(((L.seed * 2711) + 389) >>> 0);   // tirage à part
  const all = POULPI.everyPool || G.forcePoulpi;
  if (!(all || POULPI.seeds.includes(L.seed) || rp() < POULPI.chance)) return;
  const pools = all ? L.falls : [L.falls[Math.floor(rp() * L.falls.length)]];
  for (const f of pools) {
    const x = f.x0 + 14 + rp() * (f.x1 - f.x0 - 28);
    // fond du lagon sous x (la grotte n'est pas encore la grotte courante : on lit son masque directement)
    let fl = f.bottom; for (let y = Math.ceil(f.poolY + 2); y < f.bottom + 40; y++) if (L.solid[y * L.w + Math.round(x)]) { fl = y; break; }
    L.poulpis.push({ f, x, y: Math.max(f.poolY + 14, fl - 12), vx: 0, vy: 0, state: 'idle', t: 40 + rp() * 80, tx: x, ty: 0, face: 1, anim: 0 });
  }
}
function updatePoulpi(L, z, p) {
  if (p.state === 'gone') return;
  const f = p.f; p.anim++;
  // trophée : traînée de paillettes dorées le long de son chemin (posées là où il est passé, elles flottent à peine)
  const lx = p.lx === undefined ? p.x : p.lx, ly = p.ly === undefined ? p.y : p.ly;
  p.trail = (p.trail || 0) + Math.hypot(p.x - lx, p.y - ly);
  for (; p.trail >= POULPI.sparkStep; p.trail -= POULPI.sparkStep) {
    const u = Math.random();
    sparkle(lx + (p.x - lx) * u + (Math.random() - 0.5) * 6, ly + (p.y - ly) * u + (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 0.15, -0.05 - Math.random() * 0.1, POULPI.spark, 0.2 + Math.random() * 0.25, 30 + Math.random() * 24);
  }
  if (Math.random() < 0.12) sparkle(p.x + (Math.random() - 0.5) * 14, p.y + (Math.random() - 0.5) * 12, 0, -0.08, POULPI.spark, 0.16 + Math.random() * 0.18, 28);   // un peu même à l'arrêt
  p.lx = p.x; p.ly = p.y;
  if (p.state === 'hooked') {   // ramené au bout du fil, tout étourdi
    const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy) || 1;
    p.x += dx / d * Math.min(POULPI.pull, d); p.y += dy / d * Math.min(POULPI.pull, d);
    if (d < 16 && !z.dead) catchPoulpi(L, z, p);
    return;
  }
  if (p.state === 'idle') {
    // au repos il ne reste pas figé : il dérive un peu, monte et descend, se balance
    p.vx = p.vx * 0.94 + Math.sin(p.anim / 23 + p.f.x) * 0.02; p.vy *= 0.94;
    p.x += p.vx; p.y += p.vy + Math.sin(p.anim / 11) * 0.45;
    if (--p.t <= 0) {   // part nager vers un autre coin du lagon
      p.state = 'swim'; p.tx = f.x0 + 14 + Math.random() * (f.x1 - f.x0 - 28);
      p.ty = f.poolY + 12 + Math.random() * Math.max(0, poolFloor(f, p.tx) - 12 - f.poolY - 12); p.anim = 0;
    }
  } else {
    const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy) || 1;
    // propulsion par à-coups (un coup toutes les 18 images), avec un peu de zigzag : il file puis glisse
    if (p.anim % 18 === 1) { const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.9; p.vx += Math.cos(a) * POULPI.speed * POULPI.dash * 2; p.vy += Math.sin(a) * POULPI.speed * POULPI.dash * 2; }
    p.vx += dx / d * 0.06; p.vy += dy / d * 0.06;
    const sp = Math.hypot(p.vx, p.vy); if (sp > POULPI.speed) { p.vx *= POULPI.speed / sp; p.vy *= POULPI.speed / sp; }
    p.vx *= 0.95; p.vy *= 0.95;
    p.x += p.vx; p.y += p.vy;
    if (Math.abs(p.vx) > 0.15) p.face = p.vx > 0 ? -1 : 1;   // les images de nage regardent à gauche
    if (d < 10 || p.anim > 240) { p.state = 'idle'; p.t = POULPI.rest[0] + Math.random() * (POULPI.rest[1] - POULPI.rest[0]); p.anim = 0; }
  }
  p.x = clamp(p.x, f.x0 + 14, f.x1 - 14);
  // les bords du lagon sont souvent en pente : il reste à distance de la paroi, entièrement dans l'eau
  for (let i = 0; i < 20 && solidAt(p.x + 13, p.y - 2); i++) p.x -= 1;
  for (let i = 0; i < 20 && solidAt(p.x - 13, p.y - 2); i++) p.x += 1;
  p.y = clamp(p.y, f.poolY + 14, Math.max(f.poolY + 14, poolFloor(f, p.x) - 10));
}
// une patte lancée qui le touche l'agrippe : c'est le grappin (testé à chaque pas de la patte)
function poulpiGrab(L, leg) {
  const z = G.zibal;
  if (z.dead || z.win) return false;
  const p = L.poulpis.find(o => o.state !== 'hooked' && o.state !== 'gone' && Math.hypot(leg.x - o.x, leg.y - o.y) < POULPI.grabR);
  if (!p) return false;
  leg.state = 'idle'; p.state = 'hooked'; p.anim = 0;
  splash(p.x, p.f.poolY, 10); G.cam.shake = Math.max(G.cam.shake, 3);
  return true;
}
function catchPoulpi(L, z, p) {
  p.state = 'gone';
  for (let i = 0; i < 70; i++) {   // grande gerbe multicolore
    const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 4;
    sparkle(p.x, p.y, Math.cos(a) * sp, Math.sin(a) * sp - 1.2, i % 8, 0.14 + Math.random() * 0.26, 30 + Math.random() * 25);
  }
  G.cam.shake = Math.max(G.cam.shake, 8);
  showMsg(TR('zibal.msg.sauve', 'Tu as sauvé {nom} !', { nom: 'Poulpi' }), 150);
  G.poulpiCaught = true;
  // trophée (pas encore branché) : le site pourra écouter cet événement
  try { window.dispatchEvent(new CustomEvent('zibal:trophy', { detail: { id: 'poulpi', seed: L.seed, level: G.run && G.run.n } })); } catch (e) {}
}
// halo doré discret (en mode « lighter », il éclaire un peu l'eau autour de lui)
function poulpiGlow(p, k = 1) {
  const R = 17, cy = p.y + 1;   // halo fixe (pas de pulsation), centré sur son corps
  const g = ctx.createRadialGradient(p.x, cy, 0, p.x, cy, R);
  g.addColorStop(0, 'rgba(' + POULPI.glow + ',' + (0.38 * k) + ')'); g.addColorStop(0.5, 'rgba(' + POULPI.glow + ',' + (0.14 * k) + ')'); g.addColorStop(1, 'rgba(' + POULPI.glow + ',0)');
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, cy, R, 0, 6.29); ctx.fill(); ctx.restore();
}
function drawPoulpi(L, over, p, noGlow) {
  if (p.state === 'gone' || !S.poulpi) return;
  const z = G.zibal;
  if (over) {   // repasse légère par-dessus l'eau : son rouge reste reconnaissable sous la teinte bleue
    if (p.state === 'hooked' || p.y < p.f.poolY) return;
    poulpiGlow(p, 0.7); ctx.save(); ctx.globalAlpha = 0.4; drawPoulpi(L, false, p, true); ctx.restore(); return;   // halo d'abord : il reste derrière lui
  }
  if (p.state === 'hooked') {   // le fil qui le ramène
    ctx.strokeStyle = S.fur || '#ff9900'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  if (!noGlow) poulpiGlow(p);
  const seq = p.state === 'hooked' || p.state === 'swim' ? POULPI.swim : POULPI.idle;   // ramené : il nage au bout du fil (plus d'yeux en croix ; POULPI.dizzy n'est plus utilisé)
  const fr = seq[0] + Math.floor(p.anim / 3) % (seq[1] - seq[0] + 1);
  const k = POULPI.scale, fx = p.state === 'swim' ? p.face : 1;
  // balancement et « respiration » (léger écrasement / étirement) pour qu'il ne paraisse jamais figé
  const sway = p.state === 'hooked' ? Math.sin(p.anim / 3) * 0.3 : Math.sin(p.anim / 14) * 0.12 + clamp(p.vy * 0.15, -0.25, 0.25) * -fx;
  const br = 1 + Math.sin(p.anim / 7) * 0.05;
  draw(S.poulpi[fr], p.x, p.y, sway, k * fx * (2 - br), k * br);
}

// ------------------------------------------------------------------ chauves-souris, champignons, fil collant, Kaluga
function critRng(L, k) { return rng((((L.seed !== undefined ? L.seed : (L.index + 1) * 977) * k) + 7) >>> 0); }
// hauteur de la surface d'un lagon (ou de l'eau qui monte) au-dessus de x ; Infinity s'il n'y en a pas
function waterTop(L, x) {
  let t = L.water ? L.water.y : Infinity;
  for (const f of L.falls || []) if (x > f.x0 - 6 && x < f.x1 + 6) t = Math.min(t, f.poolY);
  return t;
}
function inLagoon(L, x, y, m = 0) { return !!(L.falls && L.falls.some(f => x > f.x0 - m && x < f.x1 + m && y > f.poolY - 30 - m && y < f.poolY + FALLS.maxDepth + 30)); }
function placeCritters(L) {
  L.bats = []; L.shrooms = []; L.webs = []; L.fireflies = []; L.snails = []; L.winds = []; G.ffBoost = 0;
  if (!L.spots) return;
  // ---- courants d'air : quelques couloirs dans les grands espaces, loin du départ
  if (AIR.on && L.seed !== undefined) {
    const r = critRng(L, 9203);
    const n = r() < AIR.chance ? AIR.count[0] + Math.floor(r() * (AIR.count[1] - AIR.count[0] + 1)) : 0;
    for (let t = 0; t < 400 && L.winds.length < n; t++) {
      const x = 40 + r() * (L.w - 80), y = 40 + r() * (L.h - 80);
      if (solidAt2(L, x, y) || Math.hypot(x - L.start.x, y - L.start.y) < 260 || inLagoon(L, x, y, 60)) continue;
      const up = r() < AIR.up, a = up ? -Math.PI / 2 + (r() - 0.5) * 0.5 : (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.6;
      const len = AIR.len[0] + r() * (AIR.len[1] - AIR.len[0]), wid = AIR.wid[0] + r() * (AIR.wid[1] - AIR.wid[0]);
      if (L.winds.some(o => Math.hypot(o.x - x, o.y - y) < (o.len + len) / 2 + 40)) continue;
      const ca = Math.cos(a), sa = Math.sin(a); let air = 0, tot = 0;
      for (let u = -0.5; u <= 0.5; u += 0.1) for (let v = -0.5; v <= 0.5; v += 0.25) { tot++; const px = x + ca * u * len - sa * v * wid, py = y + sa * u * len + ca * v * wid; if (!solidAt2(L, px, py) && py < waterTop(L, px) - 10) air++; }
      if (air / tot < AIR.open) continue;
      const wisps = [];
      for (let i = 0; i < AIR.wisps + AIR.leaves; i++) wisps.push({ u: r() - 0.5, v: (r() - 0.5) * 0.8, l: 10 + r() * 16, s: 0.7 + r() * 0.6, leaf: i >= AIR.wisps, rot: r() * 6.28, c: r() < 0.5 ? '120,160,60' : '150,110,50' });
      L.winds.push({ x, y, a, ca, sa, len, wid, ph: r() * 6.28, period: AIR.period[0] + r() * (AIR.period[1] - AIR.period[0]), g: 0, wisps });
    }
  }
  // ---- escargots : sur les sols, hors de l'eau
  if (SNAIL.on && S.snails) {
    const r = critRng(L, 8123), fs = L.spots.floor;
    const n = SNAIL.count[0] + Math.floor(r() * (SNAIL.count[1] - SNAIL.count[0] + 1));
    for (let t = 0; t < 200 && L.snails.length < n && fs.length; t++) {
      const q = fs[Math.floor(r() * fs.length)];
      let gy = q.y - 10; while (gy < q.y + 20 && !solidAt2(L, q.x, gy)) gy++;
      if (!solidAt2(L, q.x, gy) || solidAt2(L, q.x, gy - 12) || gy > waterTop(L, q.x) - 6 || inLagoon(L, q.x, gy, 20)
        || L.snails.some(o => Math.hypot(o.x - q.x, o.y - gy) < 120) || Math.hypot(L.door.x - q.x, L.door.y - gy) < 60) continue;
      L.snails.push({ x: q.x, y: gy, kind: Math.floor(r() * S.snails.length), dir: r() < 0.5 ? -1 : 1, ang: 0, ph: Math.floor(r() * SNAIL.cycle), state: 'walk', rest: 0 });
    }
  }
  const S0 = L.start, far = (x, y, d) => Math.hypot(x - S0.x, y - S0.y) > d;
  const decorAt = (x, y, m) => (L.decor || []).some(d => d.box && x > d.box.x0 - m && x < d.box.x1 + m && y > d.box.y0 - m && y < d.box.y1 + m);
  // ---- chauves-souris : colonies pendues au plafond (grottes sombres)
  if (BATS.on && L.dark) {
    const r = critRng(L, 4421), cs = L.spots.ceil;
    const n = BATS.colonies[0] + Math.floor(r() * (BATS.colonies[1] - BATS.colonies[0] + 1));
    for (let t = 0; t < 200 && L.bats.length < n && cs.length; t++) {
      const q = cs[Math.floor(r() * cs.length)];
      if (!far(q.x, q.y, 220) || L.bats.some(c => Math.hypot(c.x - q.x, c.y - q.y) < 260) || inLagoon(L, q.x, q.y, 20) || decorAt(q.x, q.y + 10, 8)) continue;
      const bats = [], k = BATS.per[0] + Math.floor(r() * (BATS.per[1] - BATS.per[0] + 1));
      for (let i = 0; i < k; i++) {
        // une place au plafond, à ±40 px : on descend depuis la roche jusqu'à l'air
        const hx = q.x + (r() - 0.5) * 80; let hy = q.y - 12;
        while (hy < q.y + 30 && solidAt2(L, hx, hy)) hy++;
        if (!solidAt2(L, hx, hy - 2)) continue;   // pas de plafond juste au-dessus
        bats.push({ hx, hy: hy + 5, x: hx, y: hy + 5, vx: 0, vy: 0, state: 'hang', ph: r() * 6.28, sc: 0.8 + r() * 0.4, carry: null });
      }
      if (bats.length >= 3) L.bats.push({ x: q.x, y: q.y, bats, state: 'hang', t: 0, cx: q.x, cy: q.y + 60 });
    }
  }
  // ---- champignons luminescents : bouquets sur les sols (grottes sombres)
  if (SHROOMS.on && L.dark) {
    const r = critRng(L, 5813), fs = L.spots.floor;
    const n = SHROOMS.clusters[0] + Math.floor(r() * (SHROOMS.clusters[1] - SHROOMS.clusters[0] + 1));
    for (let t = 0; t < 300 && L.shrooms.length < n && fs.length; t++) {
      const q = fs[Math.floor(r() * fs.length)];
      if (L.shrooms.some(c => Math.hypot(c.x - q.x, c.y - q.y) < 110) || inLagoon(L, q.x, q.y, 10) || decorAt(q.x, q.y - 6, 4)) continue;
      const c = SHROOMS.colors[Math.floor(r() * SHROOMS.colors.length)], items = [];
      const k = SHROOMS.per[0] + Math.floor(r() * (SHROOMS.per[1] - SHROOMS.per[0] + 1));
      for (let i = 0; i < k; i++) {
        const dx = (i - (k - 1) / 2) * (5 + r() * 4) + (r() - 0.5) * 3;
        let gy = q.y - 8; while (gy < q.y + 14 && !solidAt2(L, q.x + dx, gy)) gy++;   // posé sur le sol, même en pente
        items.push({ dx, gy, h: 5 + r() * 9, r: 3 + r() * 3.5, lean: (r() - 0.5) * 0.35 });
      }
      L.shrooms.push({ x: q.x, y: q.y, items, c, lit: false, glow: 0, ph: r() * 6.28 });
    }
  }
  // ---- lucioles : essaims en suspension au-dessus des sols (grottes sombres)
  if (FIREFLY.on && L.dark) {
    const r = critRng(L, 7351), fs = L.spots.floor;
    const n = FIREFLY.swarms[0] + Math.floor(r() * (FIREFLY.swarms[1] - FIREFLY.swarms[0] + 1));
    for (let t = 0; t < 300 && L.fireflies.length < n && fs.length; t++) {
      const q = fs[Math.floor(r() * fs.length)], hx = q.x, hy = q.y - 50 - r() * 50;
      if (!far(hx, hy, 300) || inLagoon(L, hx, hy, 30) || L.fireflies.some(w => Math.hypot(w.x - hx, w.y - hy) < 400)) continue;
      let free = true;   // de l'air tout autour de l'essaim
      for (let a = 0; a < 8 && free; a++) for (const d of [15, 35]) if (solidAt2(L, hx + Math.cos(a * 0.785) * d, hy + Math.sin(a * 0.785) * d)) { free = false; break; }
      if (!free) continue;
      const k = FIREFLY.per[0] + Math.floor(r() * (FIREFLY.per[1] - FIREFLY.per[0] + 1)), flies = [];
      for (let i = 0; i < k; i++) {
        const a = r() * 6.28, d = r() * 28;
        flies.push({ x: hx + Math.cos(a) * d, y: hy + Math.sin(a) * d, vx: 0, vy: 0, state: 'home', t: 0, ph: r() * 6.28, bl: 0.6 + r() * 0.8,
          orb: 22 + r() * 30, spin: (r() < 0.5 ? -1 : 1) * (0.015 + r() * 0.02), wob: r() * 6.28,
          big: r() < FIREFLY.big, wf: r() * 6.28, hd: r() * 6.28 });
      }
      L.fireflies.push({ x: hx, y: hy, flies, rest: 0, lit: 1 });
    }
  }
  // ---- toile d'araignée dans un coin, avec Kaluga empêtré (grottes générées, test : une par grotte)
  if (KALUGA.on && L.seed !== undefined && !(G.run && G.run.kind === 'classic')) {
    const r = critRng(L, 6907), cs = L.spots.ceil;
    if (KALUGA.everyLevel || KALUGA.seeds.includes(L.seed) || r() < KALUGA.chance) {
      let best = null;
      for (let t = 0; t < 260; t++) {
        const q = cs[Math.floor(r() * cs.length)]; if (!q) break;
        const R = KALUGA.webR * (0.9 + r() * 0.25), cx = q.x + (r() - 0.5) * 30, cy = q.y + R * 0.75;
        if (solidAt2(L, cx, cy) || !far(cx, cy, 260) || inLagoon(L, cx, cy, 30) || decorAt(cx, cy, R * 0.6) || L.bats.some(c => Math.hypot(c.x - cx, c.y - cy) < 150)
          || L.fruits.some(f => Math.hypot(f.x - cx, f.y - cy) < R + 16) || Math.hypot(L.door.x - cx, L.door.y - cy) < R + 60) continue;
        // rayons : on cherche où ils s'accrochent à la roche ; il en faut au moins 4 accrochés, dont un plafond et un côté
        const nR = 9, rays = [], a0 = r() * 6.28; let held = 0, up = false, side = false;
        for (let i = 0; i < nR; i++) {
          const a = a0 + i / nR * Math.PI * 2 + (r() - 0.5) * 0.25; let d = 0, hit = false;
          for (; d < R * 1.7; d += 2) if (solidAt2(L, cx + Math.cos(a) * d, cy + Math.sin(a) * d)) { hit = true; break; }
          rays.push({ a, d: hit ? d : R * (0.75 + r() * 0.2), hit });
          if (hit) { held++; if (Math.sin(a) < -0.5) up = true; if (Math.abs(Math.cos(a)) > 0.7) side = true; }
        }
        if (held >= 4 && up && side && (!best || held > best.held)) best = { cx, cy, R, rays, held };
        if (best && best.held >= 6) break;
      }
      if (best) {
        const turns = 7, spiral = [];
        for (let i = 0; i < turns; i++) spiral.push(0.22 + i / turns * 0.78 + (r() - 0.5) * 0.04);
        L.webs.push({ x: best.cx, y: best.cy, R: best.R, rays: best.rays, spiral,
          kaluga: { who: KALUGA.who[Math.floor(r() * KALUGA.who.length)], x: best.cx + (r() - 0.5) * 6, y: best.cy + (r() - 0.5) * 6, state: 'stuck', anim: 0, vx: 0, vy: 0 } });
      }
    }
  }
}
function solidAt2(L, x, y) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= L.w || y >= L.h || L.solid[y * L.w + x] === 1; }

function updateCritters(L, z) {
  const alive = !z.dead && !z.win;
  // ---- chauves-souris
  for (const col of L.bats || []) {
    if (col.state === 'hang') {
      const near = (alive && Math.hypot(z.x - col.x, z.y - col.y) < BATS.zTrig)
        || G.legs.some(l => l.state === 'anchor' && Math.hypot(l.x - col.x, l.y - col.y) < BATS.trig)
        || (G.sticky && G.sticky.state === 'stuck' && Math.hypot(G.sticky.x - col.x, G.sticky.y - col.y) < BATS.trig)
        || (L.fireflies || []).some(sw => sw.flies.some(f => !f.dead && f.state !== 'home' && Math.hypot(f.x - col.x, f.y - col.y) < BATS.trig));   // des lucioles passent : le repas réveille la colonie
      if (near) {
        col.state = 'fly'; col.t = BATS.fly[0] + Math.random() * (BATS.fly[1] - BATS.fly[0]); col.cx = col.x; col.cy = col.y + 70;
        for (const b of col.bats) if (b.state === 'hang') { b.state = 'fly'; b.vx = (Math.random() - 0.5) * 4; b.vy = 1 + Math.random() * 2; }
      }
    } else if (col.state === 'fly') {
      // le centre de la nuée erre autour du nid
      col.cx += Math.sin(G.frame / 37 + col.x) * 2.2; col.cy += Math.cos(G.frame / 29 + col.y) * 1.6;
      col.cx = clamp(col.cx, col.x - 200, col.x + 200); col.cy = clamp(col.cy, col.y + 20, Math.min(col.y + 220, waterTop(L, col.cx) - 40));
      if (solidAt2(L, col.cx, col.cy)) { col.cx += (col.x - col.cx) * 0.2; col.cy += (col.y + 70 - col.cy) * 0.2; }
      if (--col.t <= 0) { col.state = 'back'; for (const b of col.bats) if (b.state === 'fly') b.state = 'back'; }
    } else if (col.bats.every(b => b.state === 'hang' || b.state === 'stuck')) col.state = 'hang';
    for (const b of col.bats) {
      b.ph += 0.55;
      if (b.state === 'hang' || b.state === 'stuck') { if (b.state === 'stuck' && !(G.sticky && G.sticky.state === 'stuck')) b.state = 'back'; continue; }
      let tx, ty;
      if (b.state === 'fly') {   // tourbillon autour du centre, un peu de désordre
        const a = Math.atan2(b.y - col.cy, b.x - col.cx) + 0.9, R = 40 + 30 * Math.sin(b.ph * 0.07);
        tx = col.cx + Math.cos(a) * R; ty = col.cy + Math.sin(a) * R * 0.6;
        if (alive && Math.hypot(z.x - b.x, z.y - b.y) < BATS.lure) { tx += (z.x - tx) * BATS.lureW; ty += (z.y - ty) * BATS.lureW; }   // elles foncent sur Zibal
        // chasse : la luciole la plus proche les attire davantage que Zibal ; à portée, elle est gobée
        if (!b.eatCd || --b.eatCd <= 0) {
          let pr = null, pd = FIREFLY.batHunt;
          for (const sw of L.fireflies || []) for (const f of sw.flies) { if (f.dead) continue; const d = Math.hypot(f.x - b.x, f.y - b.y); if (d < pd) { pd = d; pr = f; } }
          if (pr) {
            tx += (pr.x - tx) * FIREFLY.batW; ty += (pr.y - ty) * FIREFLY.batW;
            if (pd < FIREFLY.batEat) { eatFirefly(pr); b.eatCd = FIREFLY.batRest; }   // repue un moment
          }
        }
      } else { tx = b.hx; ty = b.hy; }
      const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1;
      b.vx += dx / d * 0.5 + (Math.random() - 0.5) * 0.9; b.vy += dy / d * 0.5 + (Math.random() - 0.5) * 0.9;
      const sp = Math.hypot(b.vx, b.vy), mx = BATS.speed * b.sc; if (sp > mx) { b.vx *= mx / sp; b.vy *= mx / sp; }
      if (solidAt2(L, b.x + b.vx * 2, b.y)) b.vx = -b.vx; if (solidAt2(L, b.x, b.y + b.vy * 2)) b.vy = -b.vy;
      b.x += b.vx; b.y += b.vy;
      { const wt = waterTop(L, b.x); if (b.y > wt - 10) { b.y = wt - 10; b.vy = -Math.abs(b.vy) - 0.4; } }   // jamais sous l'eau
      // collision avec Zibal : une bousculade, ni dégât ni fil coupé
      if (b.hitCd > 0) b.hitCd--;
      else if (alive && b.state === 'fly') {
        const ex = z.x - b.x, ey = z.y - b.y, ed = Math.hypot(ex, ey);
        if (ed < BATS.hitR) {
          const nx = ed ? ex / ed : 0, ny = ed ? ey / ed : -1;
          z.vx += nx * BATS.push + b.vx * 0.25; z.vy += ny * BATS.push + b.vy * 0.25;
          b.vx = -nx * BATS.speed; b.vy = -ny * BATS.speed - 1; b.hitCd = BATS.hitCd;
          G.cam.shake = Math.max(G.cam.shake, 1.5);
          for (let i = 0; i < 5; i++) G.parts.push({ x: b.x + nx * 6, y: b.y + ny * 6, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.6, r: 1 + Math.random(), t: 16, c: 'rgba(60,45,70,0.8)' });
          // c'est là qu'un petit couinement pourra se jouer
        }
      }
      if (b.state === 'back' && d < 5) { b.state = 'hang'; b.x = b.hx; b.y = b.hy; b.vx = b.vy = 0; }
      // en passant, une chauve-souris peut emporter un papillon un moment
      if (b.carry) { b.carry.hold = { x: b.x, y: b.y + 9 }; if (--b.carryT <= 0 || b.state !== 'fly') { b.carry.hold = null; b.carry.vy = -2; b.carry = null; } }
      else if (b.state === 'fly') for (const bf of L.butterflies || []) if (!bf.hold && !bf.caught && Math.hypot(bf.x - b.x, bf.y - b.y) < 12) { b.carry = bf; b.carryT = BATS.carry; break; }
    }
  }
  // ---- escargots
  for (const sn of L.snails || []) {
    if (sn.state === 'gone') continue;
    if (sn.state === 'hooked') {
      const dx = z.x - sn.x, dy = z.y - sn.y, d = Math.hypot(dx, dy) || 1; sn.ph += 3;
      sn.x += dx / d * Math.min(POULPI.pull, d); sn.y += dy / d * Math.min(POULPI.pull, d); sn.ang += 0.25 * sn.dir;
      if (d < 16 && !z.dead) catchSnail(L, sn);
      continue;
    }
    // sol qui se dérobe (bloc friable…) : il tombe ; enfoncé : il remonte
    if (!solidAt2(L, sn.x, sn.y) && !solidAt2(L, sn.x, sn.y + 1)) { sn.vy = Math.min(6, (sn.vy || 0) + SNAIL.fall); sn.y += sn.vy; if (sn.y > waterTop(L, sn.x)) sn.state = 'gone'; continue; }
    sn.vy = 0;
    for (let k = 0; k < SNAIL.climb && solidAt2(L, sn.x, sn.y - 1); k++) sn.y--;
    if (sn.rest > 0) { sn.rest--; continue; }   // petite pause, immobile
    if (Math.random() < 0.0012) { sn.rest = SNAIL.rest[0] + Math.random() * (SNAIL.rest[1] - SNAIL.rest[0]); continue; }
    // reptation : la vitesse suit le cycle (il avance surtout quand le pied s'étire)
    const ph0 = sn.ph; sn.ph = (sn.ph + 1) % SNAIL.cycle;
    const u = sn.ph / SNAIL.cycle, v = SNAIL.step / SNAIL.cycle * (1 - Math.cos((u - 0.25) * Math.PI * 2));   // nulle quand le pied s'étire, maximale quand la coquille le rejoint
    const ahead = sn.x + sn.dir * SNAIL.probe, ga = snailGround(L, ahead, sn.y);
    if (ga === null || ga > waterTop(L, ahead) - 4 || inLagoon(L, ahead, ga, 6)) {   // vide, mur ou eau : demi-tour
      sn.dir = -sn.dir; sn.turns = (sn.turns || 0) + 1;
      if (sn.turns > 2) { sn.rest = 300; sn.turns = 0; } else sn.rest = 40;   // coincé des deux côtés : il attend
      continue;
    }
    const nx = sn.x + sn.dir * v, gy = snailGround(L, nx, sn.y);
    if (gy === null) { sn.ph = ph0; continue; }
    if (Math.abs(nx - sn.tx0) > 12 || sn.tx0 === undefined) { sn.turns = 0; sn.tx0 = nx; }
    sn.x = nx; sn.y = gy;
    const g1 = snailGround(L, sn.x - 5, sn.y), g2 = snailGround(L, sn.x + 5, sn.y);
    if (g1 !== null && g2 !== null) sn.ang += (Math.atan2(g2 - g1, 10) - sn.ang) * 0.08;   // il épouse la pente
  }
  // ---- lucioles
  let ff = 0;
  const zsp = Math.hypot(z.vx || 0, z.vy || 0);
  for (const w of L.fireflies || []) {
    if (w.rest > 0) w.rest--;
    if (w.flies.some(f => f.dead)) w.flies = w.flies.filter(f => !f.dead);   // mangées par une chauve-souris ou un poisson
    const home = w.flies.filter(f => f.state === 'home').length;
    w.lit += ((w.flies.length ? home / w.flies.length : 0) - w.lit) * 0.05;
    // Zibal passe près de l'essaim : celles qui sont chez elles le suivent
    if (alive && w.rest <= 0 && home > 0 && Math.hypot(z.x - w.x, z.y - w.y) < FIREFLY.trig) {
      for (const f of w.flies) if (f.state === 'home') { f.state = 'follow'; f.t = FIREFLY.follow * (0.7 + Math.random() * 0.6); }
      for (let i = 0; i < 8; i++) G.parts.push({ x: w.x + (Math.random() - 0.5) * 30, y: w.y + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, r: 0.8 + Math.random() * 0.6, t: 25, c: 'rgba(' + FIREFLY.color + ',0.9)' });
    }
    for (const f of w.flies) {
      f.ph += 0.05 * f.bl; f.wob += 0.07;
      let tx, ty, acc, damp;
      if (f.state === 'follow') {
        f.t--;
        if (!alive || f.t <= 0) f.state = 'back';
        else if (zsp > FIREFLY.scare && Math.random() < FIREFLY.scareRate) {   // trop vite : elle prend peur
          f.state = 'flee'; f.t = 40; const a = Math.atan2(f.y - z.y, f.x - z.x) + (Math.random() - 0.5);
          f.vx = Math.cos(a) * 3; f.vy = Math.sin(a) * 3;
        }
        ff++;
        const a = f.ph * 0.6 + G.frame * f.spin;
        tx = z.x + Math.cos(a) * f.orb; ty = z.y - 6 + Math.sin(a) * f.orb * 0.7; acc = 0.06; damp = 0.9;
      }
      if (f.state === 'flee') { if (--f.t <= 0) f.state = 'back'; f.vx *= 0.96; f.vy *= 0.96; f.x += f.vx; f.y += f.vy; const wt = waterTop(L, f.x); if (f.y > wt - 8) { f.y = wt - 8; f.vy = -Math.abs(f.vy); } continue; }
      if (f.state === 'back') {
        tx = w.x; ty = w.y; acc = 0.03; damp = 0.93;
        if (Math.hypot(f.x - w.x, f.y - w.y) < 25) { f.state = 'home'; w.rest = FIREFLY.rest; }
      }
      if (f.state === 'home') { tx = w.x + Math.cos(f.wob * 0.5 + f.ph) * 24; ty = w.y + Math.sin(f.wob * 0.37) * 16; acc = 0.02; damp = 0.94; }
      f.vx = (f.vx + (tx - f.x) * acc * 0.1 + (Math.random() - 0.5) * 0.25) * damp;
      f.vy = (f.vy + (ty - f.y) * acc * 0.1 + (Math.random() - 0.5) * 0.25) * damp;
      const sp = Math.hypot(f.vx, f.vy), mx = f.state === 'follow' ? 12 : 2.5;
      if (sp > mx) { f.vx *= mx / sp; f.vy *= mx / sp; }
      f.x += f.vx; f.y += f.vy;
      { const wt = waterTop(L, f.x); if (f.y > wt - 8) { f.y = wt - 8; f.vy = -Math.abs(f.vy) * 0.5; } }   // jamais sous l'eau
    }
  }
  const ffT = FIREFLY.boost * Math.min(1, ff / FIREFLY.full);
  G.ffBoost = (G.ffBoost || 0) + (ffT - (G.ffBoost || 0)) * 0.03;   // le halo grandit et rétrécit en douceur
  // ---- champignons : ils s'allument au contact et restent allumés
  for (const c of L.shrooms || []) {
    if (!c.lit && ((alive && Math.hypot(z.x - c.x, z.y - (c.y - 8)) < SHROOMS.touch) || G.legs.some(l => l.state === 'anchor' && Math.hypot(l.x - c.x, l.y - c.y) < 26))) {
      c.lit = true;
      for (let i = 0; i < 10; i++) G.parts.push({ x: c.x + (Math.random() - 0.5) * 14, y: c.y - 8, vx: (Math.random() - 0.5) * 1.2, vy: -0.5 - Math.random() * 1.2, r: 1 + Math.random(), t: 30, c: 'rgba(' + c.c[0] + ',0.9)' });
    }
    if (c.lit) { c.glow = Math.min(1, c.glow + 0.04); if (Math.random() < 0.05) G.parts.push({ x: c.x + (Math.random() - 0.5) * 16, y: c.y - 10, vx: (Math.random() - 0.5) * 0.3, vy: -0.25 - Math.random() * 0.3, r: 0.8 + Math.random() * 0.8, t: 50, c: 'rgba(' + c.c[0] + ',0.8)' }); }
  }
  // ---- Kaluga dans sa toile
  for (const w of L.webs || []) {
    const k = w.kaluga; if (!k || k.state === 'gone') continue;
    k.anim++;
    if (k.flapT === undefined) k.flapT = 40 + Math.random() * 80;   // premier battement assez vite
    // début d'un battement : c'est là que jouera le son de Kaluga (à brancher)
    if (k.flap > 0) k.flap--; else if (--k.flapT <= 0) { k.flap = KALUGA.flapLen; k.flapT = KALUGA.flapEvery[0] + Math.random() * (KALUGA.flapEvery[1] - KALUGA.flapEvery[0]); }
    if (Math.random() < KALUGA.sparkRate) sparkle(k.x + (Math.random() - 0.5) * 18, k.y + (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 0.3, -0.15 - Math.random() * 0.2, KALUGA.spark, 0.18 + Math.random() * 0.25, 30 + Math.random() * 20);
    if (k.state === 'hooked') {
      const dx = z.x - k.x, dy = z.y - k.y, d = Math.hypot(dx, dy) || 1;
      k.x += dx / d * Math.min(POULPI.pull, d); k.y += dy / d * Math.min(POULPI.pull, d);
      if (d < 16 && !z.dead) rescueKaluga(L, w);
    }
  }
  // ---- fil collant
  updateSticky(L, z);
}
// sol sous un escargot : la première roche entre y - climb et y + climb ; null = vide ou paroi trop raide
// sol sous x, autour de la hauteur y : null si une paroi se dresse (roche à y - climb) ou s'il n'y a pas de sol à moins de climb px
function snailGround(L, x, y) {
  if (solidAt2(L, x, y - SNAIL.climb)) return null;
  for (let yy = Math.round(y - SNAIL.climb) + 1; yy <= y + SNAIL.climb; yy++) if (solidAt2(L, x, yy)) return yy;
  return null;
}
function hookSnail(L, leg) {
  const z = G.zibal; if (z.dead || z.win) return false;
  const sn = (L.snails || []).find(o => o.state !== 'hooked' && o.state !== 'gone' && Math.hypot(leg.x - o.x, leg.y - (o.y - 6)) < SNAIL.grabR);
  if (!sn) return false;
  if (leg.state !== undefined) leg.state = 'idle';
  sn.state = 'hooked'; sn.rest = 0;
  for (let i = 0; i < 6; i++) G.parts.push({ x: sn.x, y: sn.y, vx: (Math.random() - 0.5) * 2, vy: -Math.random() * 2, r: 1.2, t: 18, c: 'rgba(120,95,60,0.8)' });
  return true;
}
function catchSnail(L, sn) {
  sn.state = 'gone';
  for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2; sparkle(sn.x, sn.y, Math.cos(a) * sp, Math.sin(a) * sp - 0.8, i % 8, 0.1 + Math.random() * 0.15, 20 + Math.random() * 15); }
  showMsg(TR('zibal.msg.escargot', 'Escargot attrapé !'), 60);
  try { window.dispatchEvent(new CustomEvent('zibal:catch', { detail: { id: 'snail', kind: sn.kind, seed: L.seed, level: G.run && G.run.n } })); } catch (e) {}
}
function drawSnails(L) {
  const z = G.zibal, k = SNAIL.scale;
  for (const sn of L.snails || []) {
    if (sn.state === 'gone') continue;
    const sp = S.snails[sn.kind];
    if (sn.state === 'hooked') { ctx.strokeStyle = S.fur || '#ff9900'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(sn.x, sn.y - 6); ctx.stroke(); }
    // interpolation de mouvement d'origine (30 images), lue en continu et amplifiée autour de la pose de départ
    const t = (sn.ph / SNAIL.cycle) * 30, f0 = Math.floor(t) % 30, f1 = (f0 + 1) % 30, w = t - Math.floor(t);
    ctx.save(); ctx.translate(sn.x, sn.y); ctx.rotate(sn.ang); ctx.scale(k * sn.dir, k); ctx.translate(0, -sp.foot);
    for (const pt of sp.parts) {
      const a = pt.m[f0], b = pt.m[f1], o = pt.m[0], m = [];
      for (let i = 0; i < 6; i++) m.push(o[i] + (a[i] + (b[i] - a[i]) * w - o[i]) * SNAIL.amp);
      ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]); draw(pt.sp, 0, 0); ctx.restore();
    }
    ctx.restore();
  }
}
function hookKaluga(L, leg) {
  const z = G.zibal; if (z.dead || z.win) return false;
  for (const w of L.webs || []) {
    const k = w.kaluga;
    if (k && k.state === 'stuck' && Math.hypot(leg.x - k.x, leg.y - k.y) < KALUGA.grabR) {
      if (leg.state !== undefined) leg.state = 'idle';
      k.state = 'hooked'; k.anim = 0; w.torn = true;
      for (let i = 0; i < 14; i++) G.parts.push({ x: k.x, y: k.y, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, r: 1, t: 26, c: 'rgba(255,255,255,0.8)' });   // fils de la toile qui cèdent
      G.cam.shake = Math.max(G.cam.shake, 3);
      return true;
    }
  }
  return false;
}
function rescueKaluga(L, w) {
  const k = w.kaluga; k.state = 'gone';
  for (let i = 0; i < 70; i++) { const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 4; sparkle(k.x, k.y, Math.cos(a) * sp, Math.sin(a) * sp - 1.2, i % 8, 0.14 + Math.random() * 0.26, 30 + Math.random() * 25); }
  G.cam.shake = Math.max(G.cam.shake, 8);
  const who = k.who || 'kaluga';
  showMsg(TR('zibal.msg.sauve', 'Tu as sauvé {nom} !', { nom: (TZONGRES[who] || TZONGRES.kaluga).name }), 150);
  try { window.dispatchEvent(new CustomEvent('zibal:trophy', { detail: { id: who, seed: L.seed, level: G.run && G.run.n } })); } catch (e) {}
}

// ---- fil collant (clic droit) : blanc translucide comme dans Kaluga
function shootSticky() {
  const z = G.zibal;
  if (z.dead || z.win || G.stickyCd > 0 || (G.sticky && G.sticky.state !== 'stuck')) return;
  G.sticky = { state: 'fly', a: Math.atan2(G.aim.y - z.y, G.aim.x - z.x), x: z.x, y: z.y, len: 0, t: 0, prey: null };
}
function updateSticky(L, z) {
  if (G.stickyCd > 0) G.stickyCd--;
  const st = G.sticky; if (!st) return;
  if (st.state === 'fly') {
    const dx = Math.cos(st.a), dy = Math.sin(st.a);
    for (let s = 0; s < STICKY.speed; s++) {
      st.x += dx; st.y += dy; st.len++;
      // ce qu'il touche en vol se colle et revient vers Zibal
      const f = L.fruits.find(o => !o.got && Math.hypot(o.x - st.x, o.y - st.y) < STICKY.catchR);
      if (f) { st.state = 'reel'; st.prey = { o: f }; break; }
      const b = (L.butterflies || []).find(o => !o.caught && Math.hypot(o.x - st.x, o.y - st.y) < STICKY.catchR);
      if (b) { st.state = 'reel'; st.prey = { o: b, bf: true }; break; }
      if ((L.poulpis && L.poulpis.length && poulpiGrab(L, st)) || hookKaluga(L, st) || hookSnail(L, st)) { G.sticky = null; return; }
      if (solidAt(st.x, st.y)) {   // collé à la paroi : il reste tendu un moment, et la recharge commence
        st.state = 'stuck'; st.x0 = z.x; st.y0 = z.y; st.t = STICKY.life; G.stickyCd = STICKY.cooldown;
        for (let i = 0; i < 6; i++) G.parts.push({ x: st.x, y: st.y, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, r: 1, t: 18, c: 'rgba(255,255,255,0.8)' });
        break;
      }
      if (st.len > STICKY.range) { G.sticky = null; return; }   // raté : pas de recharge
    }
  } else if (st.state === 'reel') {
    const o = st.prey.o, dx = z.x - st.x, dy = z.y - st.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(9, d);
    st.x += dx / d * sp; st.y += dy / d * sp;
    if (st.prey.bf) o.hold = { x: st.x, y: st.y }; else { o.x = st.x; o.y = st.y; }
    if (d < 12 || o.caught || o.got) { if (st.prey.bf) o.hold = null; G.sticky = null; }
  } else if (st.state === 'stuck') {
    // tendu entre Zibal et la paroi : il disparaît dès que Zibal bouge
    if (Math.hypot(z.x - st.x0, z.y - st.y0) > STICKY.moveTol || z.dead) { G.sticky = null; return; }
    // un papillon ou un fruit qui le touche s'y colle : le fil se rétracte aussitôt et ramène sa prise
    const touch = o => segDist(z.x, z.y, st.x, st.y, o.x, o.y, o.x, o.y) < 6;
    const b = (L.butterflies || []).find(o => !o.caught && !o.hold && touch(o));
    const f = !b && L.fruits.find(o => !o.got && touch(o));
    if (b || f) {
      const o = b || f, dx = st.x - z.x, dy = st.y - z.y, l2 = dx * dx + dy * dy || 1, u = clamp(((o.x - z.x) * dx + (o.y - z.y) * dy) / l2, 0, 1);
      st.state = 'reel'; st.x = z.x + dx * u; st.y = z.y + dy * u; st.prey = b ? { o: b, bf: true } : { o: f };
      return;
    }
    if (--st.t <= 0) G.sticky = null;
  }
}
// le fil collant a le même dessin que les pattes, en blanc translucide (copie éclaircie et désaturée du sprite de patte)
let whiteLegSrc = null, whiteLeg = null;
function stickySprite() {
  if (whiteLegSrc !== S.leg) {
    whiteLegSrc = S.leg; const c = document.createElement('canvas'); c.width = S.leg.c.width; c.height = S.leg.c.height;
    const g = c.getContext('2d'); g.filter = 'grayscale(1) brightness(2.4)'; g.drawImage(S.leg.c, 0, 0);
    whiteLeg = Object.assign({}, S.leg, { c });
  }
  return whiteLeg;
}
function drawSticky(L) {
  const st = G.sticky, z = G.zibal; if (!st || !S.leg) return;
  const fade = st.state === 'stuck' ? Math.min(1, st.t / 30) : 1;
  const a = Math.atan2(st.y - z.y, st.x - z.x), d = Math.hypot(st.y - z.y, st.x - z.x);
  ctx.save(); ctx.globalAlpha = STICKY.alpha * fade;
  draw(stickySprite(), z.x, z.y, a, d / 10, 1);
  ctx.restore();
}

function drawBat(b) {
  const c1 = '#2b2030', c2 = '#4d3d58';
  ctx.save(); ctx.translate(b.x, b.y); ctx.scale(b.sc, b.sc);
  if (b.state === 'hang' || b.state === 'stuck') {
    // pendue tête en bas, ailes repliées, se balance un peu
    ctx.rotate(Math.sin(b.ph * 0.05) * 0.12 + (b.state === 'stuck' ? Math.sin(b.ph) * 0.3 : 0));
    ctx.fillStyle = c1; ctx.beginPath(); ctx.moveTo(0, -5); ctx.quadraticCurveTo(6, -2, 4, 6); ctx.quadraticCurveTo(0, 9, -4, 6); ctx.quadraticCurveTo(-6, -2, 0, -5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-3, 6); ctx.lineTo(-4, 10); ctx.lineTo(-1, 7.5); ctx.moveTo(3, 6); ctx.lineTo(4, 10); ctx.lineTo(1, 7.5); ctx.fill();   // oreilles (en bas)
    ctx.fillStyle = 'rgba(255,220,140,0.7)'; ctx.fillRect(-2.2, 5, 1.2, 1); ctx.fillRect(1, 5, 1.2, 1);
  } else {
    const fl = Math.sin(b.ph), sx = b.vx < 0 ? -1 : 1;
    ctx.scale(sx, 1);
    ctx.fillStyle = c2;
    for (const s of [-1, 1]) {   // ailes qui battent
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 6, -6 - fl * 6, s * 13, -2 - fl * 8);
      ctx.lineTo(s * 10, 1 - fl * 3); ctx.lineTo(s * 7, 0 - fl * 2); ctx.lineTo(s * 4, 2); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = c1; ctx.beginPath(); ctx.ellipse(0, 0.5, 3.2, 4, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-2, -3); ctx.lineTo(-2.6, -6.5); ctx.lineTo(-0.6, -4); ctx.moveTo(2, -3); ctx.lineTo(2.6, -6.5); ctx.lineTo(0.6, -4); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,140,0.75)'; ctx.fillRect(-1.6, -1.5, 1.1, 1); ctx.fillRect(0.6, -1.5, 1.1, 1);
  }
  ctx.restore();
}
// proies des poissons : les papillons, et de temps en temps une luciole (fishRate) pour ne pas vider les essaims d'un coup
function huntTargets(L) {
  const t = L.butterflies ? L.butterflies.slice() : [];
  if (L.fireflies && Math.random() < FIREFLY.fishRate) for (const sw of L.fireflies) for (const f of sw.flies) if (!f.dead) t.push(f);
  return t;
}
// une luciole se fait gober : petit éclat vert-jaune qui s'éteint
function eatFirefly(f) {
  if (f.dead) return;
  f.dead = true; f.caught = true;
  for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, sp = 0.5 + Math.random() * 1.6; G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 0.7 + Math.random() * 0.7, t: 14 + Math.random() * 10, c: 'rgba(' + FIREFLY.color + ',0.9)' }); }
}
function drawFireflies(L) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const w of L.fireflies || []) for (const f of w.flies) {
    if (f.dead) continue;
    // clignotement de luciole : un éclat, puis une longue pause à peine visible
    const b = Math.pow(Math.max(0, Math.sin(f.ph)), 3), a = 0.18 + 0.82 * b, sz = f.big ? FIREFLY.bigSize : 1;
    if (f.big) {   // ailes : deux voiles translucides derrière le corps, qui battent vite
      f.wf += FIREFLY.wing;
      const sp = Math.hypot(f.vx, f.vy);
      if (sp > 0.15) { const df = (Math.atan2(f.vy, f.vx) - f.hd + Math.PI * 3) % (Math.PI * 2) - Math.PI; f.hd += clamp(df, -0.08, 0.08); }   // tourne doucement vers sa direction
      const fl = 0.5 + 0.5 * Math.sin(f.wf);
      ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.translate(f.x, f.y); ctx.rotate(f.hd);
      ctx.fillStyle = 'rgba(225,240,255,' + FIREFLY.wingAlpha * (0.6 + 0.4 * a) + ')';
      for (const sd of [-1, 1]) {
        ctx.save(); ctx.rotate(sd * (2.2 - 0.6 * fl)); ctx.beginPath(); ctx.ellipse(2.1, 0, 2.3, 0.5 + 0.9 * fl, 0, 0, 6.29); ctx.fill(); ctx.restore();
      }
      ctx.restore();
    }
    const R = (3 + 5 * b) * sz, gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
    gr.addColorStop(0, 'rgba(' + FIREFLY.color + ',' + (0.55 * a) + ')'); gr.addColorStop(1, 'rgba(' + FIREFLY.color + ',0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,220,' + (0.3 + 0.7 * a) + ')'; ctx.beginPath(); ctx.arc(f.x, f.y, 0.9 * sz, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function drawShrooms(L, over) {
  for (const c of L.shrooms || []) {
    if (!over) {   // les champignons eux-mêmes (sous le voile : on ne les voit que dans la lumière)
      for (const m of c.items) {
        const bx = c.x + m.dx, by = m.gy;
        ctx.save(); ctx.translate(bx, by); ctx.rotate(m.lean);
        ctx.fillStyle = '#d9d2c0'; ctx.fillRect(-0.9, -m.h, 1.8, m.h + 1);
        ctx.fillStyle = 'rgb(' + c.c[1] + ')'; ctx.beginPath(); ctx.ellipse(0, -m.h, m.r, m.r * 0.62, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(-m.r * 0.35, -m.h - m.r * 0.3, m.r * 0.18, 0, 6.29); ctx.fill();
        ctx.restore();
      }
      continue;
    }
    // par-dessus le voile : éteints, une lueur à peine visible ; allumés, ils brillent
    const g = c.glow, base = 0.1 + 0.9 * g;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(c.x, c.y - 8, 0, c.x, c.y - 8, 18 + 22 * g);
    gr.addColorStop(0, 'rgba(' + c.c[0] + ',' + (0.12 + 0.45 * g) + ')'); gr.addColorStop(1, 'rgba(' + c.c[0] + ',0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(c.x, c.y - 8, 18 + 22 * g, 0, 6.29); ctx.fill();
    for (const m of c.items) {
      ctx.save(); ctx.translate(c.x + m.dx, m.gy); ctx.rotate(m.lean);
      ctx.fillStyle = 'rgba(' + c.c[0] + ',' + (0.25 * base) + ')'; ctx.beginPath(); ctx.ellipse(0, -m.h, m.r, m.r * 0.62, 0, Math.PI, 0); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
function drawKaluga(k) {
  const P = S.kalugaParts, sc = KALUGA.scale, hooked = k.state === 'hooked', tz = TZONGRES[k.who] || TZONGRES.kaluga;
  // immobile dans la toile ; elle ne se débat que pendant ses battements d'ailes
  // battement façon insecte : vibration rapide et serrée, pas de grand coup d'aile
  const fl = !hooked && k.flap > 0, wob = hooked ? Math.sin(k.anim / 2) * 0.3 : fl ? (k.anim % 2 ? 0.04 : -0.04) : 0;
  ctx.save(); ctx.translate(k.x + (fl ? (k.anim % 2 ? 0.5 : -0.5) : 0), k.y); ctx.rotate(wob);
  if (k.flap > 0 || hooked) {   // battement : ailes 237 haute et basse superposées, translucides, qui alternent à chaque image (flou de vibration)
    const ws = sc * KALUGA.wingScale, odd = k.anim % 2;
    for (const [w, a] of [[P.up, odd ? 0.75 : 0.35], [P.down, odd ? 0.35 : 0.75]]) {
      ctx.save(); ctx.globalAlpha *= a; draw(w, 1, -1, 0, ws, ws); draw(w, -1, -1, 0, -ws, ws); ctx.restore();
    }
  } else draw(P[tz.wings || 'wings'], 0, 0, 0, sc, sc);
  draw(P[tz.body], tz.off[0] * sc, tz.off[1] * sc, 0, sc, sc);
  draw(P['eyes' + tz.name] || P.eyes, 0, 0, 0, sc, sc);
  if (tz.bow) draw(P[tz.bow[0]], tz.bow[1] * sc, tz.bow[2] * sc, 0, sc, sc);
  ctx.restore();
}
function drawWebs(L) {
  for (const w of L.webs || []) {
    const k = w.kaluga, rip = w.torn;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.9;
    // rayons
    for (const r of w.rays) { ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(w.x + Math.cos(r.a) * r.d, w.y + Math.sin(r.a) * r.d); ctx.stroke(); }
    // spirale : de rayon en rayon, un peu affaissée ; déchirée au centre une fois Kaluga libéré
    ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.7;
    const n = w.rays.length;
    for (const sp of w.spiral) {
      if (rip && sp < 0.5) continue;
      ctx.beginPath(); let started = false;
      for (let i = 0; i <= n; i++) {
        const r = w.rays[i % n], rr = Math.min(r.d, w.R) * sp;
        if (rr >= r.d - 2) { started = false; continue; }
        const x = w.x + Math.cos(r.a) * rr, y = w.y + Math.sin(r.a) * rr;
        if (!started) { ctx.moveTo(x, y); started = true; }
        else { const r0 = w.rays[(i - 1) % n], rr0 = Math.min(r0.d, w.R) * sp, px = w.x + Math.cos(r0.a) * rr0, py = w.y + Math.sin(r0.a) * rr0; ctx.quadraticCurveTo((px + x) / 2 * 0.92 + w.x * 0.08, (py + y) / 2 * 0.92 + w.y * 0.08 + 1, x, y); }
      }
      ctx.stroke();
    }
    ctx.restore();
    if (k && k.state !== 'gone' && S.kalugaParts) {
      // halo doré derrière, puis Kaluga (taille de Zibal) qui se débat ; de temps en temps un battement d'ailes
      const R = 14, gr = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, R);
      gr.addColorStop(0, 'rgba(255,205,60,0.35)'); gr.addColorStop(0.5, 'rgba(255,205,60,0.13)'); gr.addColorStop(1, 'rgba(255,205,60,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(k.x, k.y, R, 0, 6.29); ctx.fill(); ctx.restore();
      drawKaluga(k);
    }
  }
}

// ------------------------------------------------------------------ terrains spéciaux
function clearLine(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
  for (let i = 1; i < n; i++) if (solidAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}
function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// force d'un courant d'air en (x, y) : 0 hors du couloir, fondu doux aux bords et aux extrémités
function windAt(w, x, y) {
  const dx = x - w.x, dy = y - w.y, u = (dx * w.ca + dy * w.sa) / w.len, v = (-dx * w.sa + dy * w.ca) / w.wid;
  if (Math.abs(u) > 0.5 || Math.abs(v) > 0.5) return 0;
  return darkFall((0.5 - Math.abs(u)) / 0.15) * darkFall((0.5 - Math.abs(v)) / 0.2);
}
function updateWinds(L, z) {
  for (const w of L.winds || []) {
    // rafales : la force monte et redescend doucement
    w.ph += Math.PI * 2 / w.period;
    // rafale : montée rapide, pic, puis retombée (forme pointue), avec un léger frémissement
    const gs = Math.pow(0.5 + 0.5 * Math.sin(w.ph), 1.6);
    w.g = AIR.gust[0] + (AIR.gust[1] - AIR.gust[0]) * gs * (0.88 + 0.12 * Math.sin(w.ph * 4.3));
    if (!z.dead && !z.win && z.y < waterTop(L, z.x)) {
      // accroché, les fils-ressorts encaissent presque tout : le vent pousse plus fort par fil tendu (hold), pour qu'on le sente quand même
      let na = 0; for (const l of G.legs) if (l.state === 'anchor') na++;
      const k = windAt(w, z.x, z.y) * w.g * AIR.force * (1 + AIR.hold * Math.min(na, 3));
      if (k) { z.vx += w.ca * k; z.vy += w.sa * k; }
    }
    // les lucioles sont des poids plume : le vent les bouscule, et une rafale forte arrache celles qui suivent Zibal
    for (const sw of L.fireflies || []) for (const f of sw.flies) {
      if (f.dead) continue;
      const q = windAt(w, f.x, f.y) * w.g; if (!q) continue;
      f.vx += w.ca * q * 0.5; f.vy += w.sa * q * 0.5;
      if (f.state === 'follow' && q > FIREFLY.windTear && Math.random() < FIREFLY.windRate) {
        f.state = 'flee'; f.t = 50 + Math.random() * 30; f.vx = w.ca * 3.5 + (Math.random() - 0.5); f.vy = w.sa * 3.5 + (Math.random() - 0.5);
      }
    }
    for (const b of L.butterflies || []) { if (b.caught || b.hold) continue; const k = windAt(w, b.x, b.y) * w.g * AIR.force * 0.6; if (k) { b.x += w.ca * k * 8; b.y += w.sa * k * 8; } }
    for (const p of w.wisps) { p.u += (0.004 + 0.006 * w.g) * p.s; if (p.u > 0.5) { p.u = -0.5; p.v = (Math.random() - 0.5) * 0.8; } p.rot += 0.08 * p.s * w.g; }
  }
}
function drawWinds(L) {
  ctx.save(); ctx.lineCap = 'round';
  for (const w of L.winds || []) for (const p of w.wisps) {
    const fade = darkFall((0.5 - Math.abs(p.u)) / 0.2) * darkFall((0.5 - Math.abs(p.v)) / 0.15);
    if (fade <= 0.02) continue;
    const x = w.x + w.ca * p.u * w.len - w.sa * p.v * w.wid, y = w.y + w.sa * p.u * w.len + w.ca * p.v * w.wid;
    const wob = Math.sin(p.rot * 1.3 + p.v * 9) * 2.5;
    if (p.leaf) {   // une petite feuille emportée
      ctx.save(); ctx.translate(x - w.sa * wob, y + w.ca * wob); ctx.rotate(p.rot); ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = 'rgb(' + p.c + ')'; ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 1.6, 0, 0, 6.29); ctx.fill(); ctx.restore();
      continue;
    }
    // un filet d'air : trait clair légèrement courbé, plus long et plus visible pendant les rafales
    const l = p.l * (0.6 + 0.6 * w.g);
    ctx.strokeStyle = 'rgba(235,240,255,' + (0.22 * fade * (0.4 + 0.6 * w.g)) + ')'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x - w.ca * l, y - w.sa * l);
    ctx.quadraticCurveTo(x - w.ca * l * 0.5 - w.sa * wob, y - w.sa * l * 0.5 + w.ca * wob, x, y); ctx.stroke();
  }
  ctx.restore();
}
// ---- passages secrets : tracés à la génération (dans la roche, invisibles), creusés quand le bloc friable casse
function placeSecrets(seed, w, h, solid, crumbs, taken, falls) {
  const rq = rng((seed * 6151 + 29) >>> 0), M = SECRET.margin;
  const rand = (a) => a[0] + rq() * (a[1] - a[0]);
  const S_ = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h || solid[y * w + x] === 1; };
  const rock = (x, y, r) => { if (!S_(x, y)) return false; for (let a = 0; a < 16; a++) if (!S_(x + Math.cos(a * 0.3927) * r, y + Math.sin(a * 0.3927) * r)) return false; return true; };
  const zone = (x, y, r) => x > r + 24 && y > r + 24 && x < w - r - 24 && y < h - r - 24
    && !taken.some(t => x > t.x0 - r && x < t.x1 + r && y > t.y0 - r && y < t.y1 + r)
    && !falls.some(f => x > f.x0 - r - 40 && x < f.x1 + r + 40 && y > f.top - 60 && y < f.poolY + 140);
  const used = [];   // cercles déjà pris (autres passages, autres blocs)
  const free = (x, y, r) => !used.some(([ux, uy, ur]) => Math.hypot(ux - x, uy - y) < ur + r + 24)
    && !crumbs.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + 20 && o !== cur);
  let cur = null;
  for (const c of crumbs) {
    if (rq() >= SECRET.chance) continue;
    cur = c;
    const a0 = Math.atan2(-(c.ny || 0), -(c.nx || 0));   // vers l'intérieur de la roche
    const order = ['pocket', 'duct', 'short'], k0 = Math.floor(rq() * 3);
    let done = null;
    for (let t = 0; t < 3 && !done; t++) {
      const kind = order[(k0 + t) % 3];
      for (let tries = 0; tries < 6 && !done; tries++) {
        const tr = rand(SECRET.tunnel), cs = [];
        let x = c.x, y = c.y, a = a0 + (rq() - 0.5) * 0.6, ok = true, exit = null;
        const near = (px, py) => Math.hypot(px - c.x, py - c.y) < c.r * 1.05 + tr;   // collé au bloc : l'ouverture
        const step = () => { x += Math.cos(a) * 6; y += Math.sin(a) * 6; };
        if (kind === 'pocket' || kind === 'duct') {
          const R = rand(SECRET.cav), L = kind === 'pocket' ? c.r * 0.5 + R * 0.9 : rand(SECRET.duct);
          for (let d = 0; d < L; d += 6) { if (kind === 'duct') a += (rq() - 0.5) * 0.35; step(); cs.push([x, y, tr]); }
          x += Math.cos(a) * R * 0.5; y += Math.sin(a) * R * 0.5;
          cs.push([x, y, R]);
          for (let j = 0; j < 2; j++) { const b = a + (rq() - 0.5) * 2.4, d = R * (0.4 + rq() * 0.3); cs.push([x + Math.cos(b) * d, y + Math.sin(b) * d, R * (0.55 + rq() * 0.25)]); }   // cavité irrégulière
          for (const [px, py, r] of cs) if (!near(px, py) && (!rock(px, py, r + M) || !zone(px, py, r) || !free(px, py, r))) { ok = false; break; }
        } else {
          for (let d = 0; d < SECRET.short; d += 6) {
            a += (rq() - 0.5) * 0.15; step();
            if (d > c.r + 50 && !S_(x, y)) { exit = [x, y]; break; }
            cs.push([x, y, tr]);
          }
          if (!exit) ok = false;
          else {
            // débouche dans un vrai espace (pas une fente), loin du bloc, hors des lagons
            const fx = exit[0] + Math.cos(a) * 30, fy = exit[1] + Math.sin(a) * 30;
            if (S_(fx, fy) || Math.hypot(exit[0] - c.x, exit[1] - c.y) < 120 || !zone(exit[0], exit[1], 20)) ok = false;
            cs.push([exit[0], exit[1], tr], [exit[0] + Math.cos(a) * 6, exit[1] + Math.sin(a) * 6, tr]);
            const tail = Math.ceil((tr + M) / 6) + 1;   // les derniers cercles approchent la sortie : roche non exigée
            for (let j = 0; ok && j < cs.length - 2 - tail; j++) { const [px, py, r] = cs[j]; if (!near(px, py) && (!rock(px, py, r + M) || !zone(px, py, r) || !free(px, py, r))) ok = false; }
          }
        }
        if (ok) done = { kind, circles: cs.map(([px, py, r]) => [Math.round(px * 10) / 10, Math.round(py * 10) / 10, Math.round(r * 10) / 10]), end: exit || [x, y] };
      }
    }
    if (done) { c.secret = done; used.push(...done.circles); }
  }
  cur = null;
}
// le passage se creuse : roche retirée, bordure sombre comme autour du bloc, et le décor du fond apparaît
function openSecret(L, c) {
  const cs = c.secret.circles, RS = L.artScale, pad = 12;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, r] of cs) { x0 = Math.min(x0, x - r - pad); y0 = Math.min(y0, y - r - pad); x1 = Math.max(x1, x + r + pad); y1 = Math.max(y1, y + r + pad); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(L.w - 1, Math.ceil(x1)); y1 = Math.min(L.h - 1, Math.ceil(y1));
  const inside = (x, y) => cs.some(([cx, cy, r]) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const mk = document.createElement('canvas'); mk.width = bw; mk.height = bh;
  const mg = mk.getContext('2d'), id = mg.createImageData(bw, bh);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.solid[y * L.w + x] && !inside(x + 0.5, y + 0.5)) id.data[((y - y0) * bw + x - x0) * 4 + 3] = 255;
  mg.putImageData(id, 0, 0);
  const rc = document.createElement('canvas'); rc.width = Math.ceil(bw * RS); rc.height = Math.ceil(bh * RS);
  const rg = rc.getContext('2d'); rg.scale(RS, RS); rg.translate(-x0, -y0);
  const disks = (add) => { rg.beginPath(); for (const [x, y, r] of cs) { rg.moveTo(x + r + add, y); rg.arc(x, y, r + add, 0, 6.29); } rg.fill('nonzero'); };
  rg.fillStyle = 'rgb(' + INNER.dark + ')'; disks(7);
  rg.fillStyle = 'rgb(' + EDGE_RIM.color + ')'; disks(EDGE_RIM.w);
  rg.setTransform(1, 0, 0, 1, 0, 0); rg.globalCompositeOperation = 'destination-in'; rg.imageSmoothingEnabled = true;
  rg.drawImage(mk, 0, 0, rc.width, rc.height);
  const ag = L.art.getContext('2d'); ag.save(); ag.setTransform(1, 0, 0, 1, 0, 0);
  ag.drawImage(rc, Math.round(x0 * RS), Math.round(y0 * RS));
  ag.setTransform(RS, 0, 0, RS, 0, 0); ag.globalCompositeOperation = 'destination-out';
  ag.beginPath(); for (const [x, y, r] of cs) { ag.moveTo(x + r, y); ag.arc(x, y, r, 0, 6.29); } ag.fill('nonzero'); ag.restore();
  mk.width = mk.height = rc.width = rc.height = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x + 0.5, y + 0.5)) { L.solid[y * L.w + x] = 0; if (L.slick) L.slick[y * L.w + x] = 0; }
  c.secret.open = true;
  showMsg(c.secret.kind === 'short' ? TR('zibal.msg.passage', 'Un passage secret !') : TR('zibal.msg.cachette', 'Une cachette !'), 70);
  try { window.dispatchEvent(new CustomEvent('zibal:secret', { detail: { kind: c.secret.kind, seed: L.seed, level: G.run && G.run.n } })); } catch (e) {}
}
function crumbAt(L, x, y) {
  if (!L.crumbs) return -1;
  for (let i = 0; i < L.crumbs.length; i++) { const c = L.crumbs[i]; if (!c.broken && Math.hypot(c.x - x, c.y - y) < c.r * 1.3 && inPoly(c.poly, x, y)) return i; }
  return -1;
}
// roche lisse : la patte ricoche et revient, petites étincelles froides
function slip(leg, dx, dy) {
  leg.state = 'idle';
  for (let i = 0; i < 6; i++) {
    const a = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.6, v = 1 + Math.random() * 2;
    G.parts.push({ x: leg.x - dx * 2, y: leg.y - dy * 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1.3, t: 14, c: 'rgb(' + SLICK.shine + ')' });
  }
}
function updateCrumbs(L) {
  L.crumbs.forEach((c, ci) => {
    if (c.broken) return;
    let n = 0; for (const l of G.legs) if (l.state === 'anchor' && l.crumb === ci) n++;
    if (!n) return;
    c.t += n;
    // poussière qui tombe, de plus en plus fournie
    if (Math.random() < 0.15 + 0.5 * c.t / FRIABLE.time) G.parts.push({ x: c.x + (Math.random() - 0.5) * c.r, y: c.y + (Math.random() - 0.2) * c.r * 0.6, vx: (Math.random() - 0.5) * 0.6, vy: Math.random() * 0.5, r: 1 + Math.random(), t: 22, c: FRIABLE.debris[Math.floor(Math.random() * 3)] });
    if (c.t > FRIABLE.time * 0.6) G.cam.shake = Math.max(G.cam.shake, 1.2);
    if (c.t >= FRIABLE.time) breakCrumb(L, c, ci);
  });
}
function breakCrumb(L, c, ci) {
  c.broken = true;
  const x0 = Math.max(0, Math.floor(c.x - c.r * 1.3)), y0 = Math.max(0, Math.floor(c.y - c.r * 1.3));
  const x1 = Math.min(L.w - 1, Math.ceil(c.x + c.r * 1.3)), y1 = Math.min(L.h - 1, Math.ceil(c.y + c.r * 1.3));
  // bordure sombre autour du trou, seulement sur la roche restante : masque de la roche avant la casse
  const RS = L.artScale, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const mk = document.createElement('canvas'); mk.width = bw; mk.height = bh;
  const mg = mk.getContext('2d'), id = mg.createImageData(bw, bh);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.solid[y * L.w + x] && !inPoly(c.poly, x + 0.5, y + 0.5)) id.data[((y - y0) * bw + x - x0) * 4 + 3] = 255;
  mg.putImageData(id, 0, 0);
  const rc = document.createElement('canvas'); rc.width = Math.ceil(bw * RS); rc.height = Math.ceil(bh * RS);
  const rg = rc.getContext('2d'); rg.scale(RS, RS); rg.translate(-x0, -y0); rg.lineJoin = 'round';
  rg.strokeStyle = 'rgb(' + INNER.dark + ')'; rg.lineWidth = 14; rg.stroke(c.path);
  rg.strokeStyle = 'rgb(' + EDGE_RIM.color + ')'; rg.lineWidth = EDGE_RIM.w * 2; rg.stroke(c.path);
  rg.setTransform(1, 0, 0, 1, 0, 0); rg.globalCompositeOperation = 'destination-in'; rg.imageSmoothingEnabled = true;
  rg.drawImage(mk, 0, 0, rc.width, rc.height);
  const ag = L.art.getContext('2d'); ag.save(); ag.setTransform(1, 0, 0, 1, 0, 0);
  ag.drawImage(rc, Math.round(x0 * RS), Math.round(y0 * RS));
  ag.setTransform(RS, 0, 0, RS, 0, 0); ag.globalCompositeOperation = 'destination-out'; ag.fill(c.path); ag.restore();
  mk.width = mk.height = rc.width = rc.height = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inPoly(c.poly, x + 0.5, y + 0.5)) { L.solid[y * L.w + x] = 0; if (L.slick) L.slick[y * L.w + x] = 0; }
  (L.holes = L.holes || []).push(c.path);
  if (c.secret && !c.secret.open) openSecret(L, c);
  for (const l of G.legs) if (l.state === 'anchor' && l.crumb === ci) l.state = 'idle';
  // ce qui était posé dessus retombe au sol
  const settle = (o, foot) => { let k = 0; while (k++ < 400 && o.y + foot < L.h - 1 && !solidAt(o.x, o.y + foot)) o.y++; };
  for (const m of L.monsters) if (Math.hypot(m.x - c.x, m.y - c.y) < c.r + 30) settle(m, 13);
  if (L.cages) for (const cg of L.cages) if (!cg.got && Math.hypot(cg.x - c.x, cg.y - c.y) < c.r + 40) settle(cg, 21);
  // éboulis
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * 6.28, rr = Math.random() * c.r * 0.8;
    G.parts.push({ x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2.5, r: 1.5 + Math.random() * 2.5, t: 40 + Math.random() * 20, c: FRIABLE.debris[i % 3], drop: true });
  }
  G.cam.shake = Math.max(G.cam.shake, 6);
}
// fissures qui gagnent le bloc pendant qu'on y est accroché
function drawCrumbs(L) {
  for (const c of L.crumbs) {
    if (c.broken || c.t <= 0) continue;
    const k = c.t / FRIABLE.time, nShow = 2 + Math.ceil(k * (c.cracks.length - 2));
    ctx.save(); ctx.clip(c.path); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(' + FRIABLE.crack + ',' + (0.6 + 0.4 * k) + ')'; ctx.lineWidth = 1.2 + k * 1.2;
    const jx = k > 0.6 ? (Math.random() - 0.5) * k * 1.6 : 0;
    for (const line of c.cracks.slice(0, nShow)) { ctx.beginPath(); line.forEach((q, j) => j ? ctx.lineTo(q[0] + jx, q[1]) : ctx.moveTo(q[0] + jx, q[1])); ctx.stroke(); }
    ctx.restore();
  }
}
// stalactites
function stalacSeg(s) { return [s.x, s.y + s.dy, s.x + s.tip, s.y + s.dy + s.len]; }
function segDist(ax, ay, bx, by, cx, cy, dx, dy) {
  const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
  const d1 = cross(bx - ax, by - ay, cx - ax, cy - ay), d2 = cross(bx - ax, by - ay, dx - ax, dy - ay);
  const d3 = cross(dx - cx, dy - cy, ax - cx, ay - cy), d4 = cross(dx - cx, dy - cy, bx - cx, by - cy);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  const pd = (px, py, x0, y0, x1, y1) => { const vx = x1 - x0, vy = y1 - y0, l2 = vx * vx + vy * vy || 1, t = clamp(((px - x0) * vx + (py - y0) * vy) / l2, 0, 1); return Math.hypot(px - x0 - vx * t, py - y0 - vy * t); };
  return Math.min(pd(ax, ay, cx, cy, dx, dy), pd(bx, by, cx, cy, dx, dy), pd(cx, cy, ax, ay, bx, by), pd(dx, dy, ax, ay, bx, by));
}
function shatterStalac(L, s, x, y, big) {
  s.state = 'gone';
  for (let i = 0; i < (big ? 16 : 10); i++) G.parts.push({ x: x + (Math.random() - 0.5) * s.w * 0.6, y: y - Math.random() * 6, vx: (Math.random() - 0.5) * 3.2, vy: -1 - Math.random() * 2.5, r: 1.3 + Math.random() * 2, t: 30 + Math.random() * 20, c: FRIABLE.debris[i % 3], drop: true });
  G.cam.shake = Math.max(G.cam.shake, big ? 4 : 2.5);
}
function updateStalacs(L, z) {
  const alive = !z.dead && !z.win;
  for (const s of L.stalacs) {
    if (s.state === 'gone') continue;
    if (s.state === 'hang') {
      const dy = z.y - s.y;
      if (alive && Math.abs(z.x - s.x) < STALAC.trig[0] && dy > 0 && dy < STALAC.trig[1] && clearLine(s.x, s.y + s.len + 2, z.x, z.y)) {
        s.state = 'shake'; s.t = 0;
      }
      continue;
    }
    if (s.state === 'shake') {
      if (++s.t % 5 === 0) G.parts.push({ x: s.x + (Math.random() - 0.5) * s.w, y: s.y + 4, vx: (Math.random() - 0.5) * 0.5, vy: 0.5, r: 1, t: 20, c: FRIABLE.debris[1] });
      if (s.t >= STALAC.shake) { s.state = 'fall'; s.vy = 0; }
      continue;
    }
    // chute : on balaie le trajet de l'image, pour ne rien traverser
    const [ax, ay] = stalacSeg(s);
    s.vy = Math.min(s.vy + STALAC.grav, STALAC.vmax); s.dy += s.vy;
    const [, , bx, by] = stalacSeg(s);
    // les fils touchés sont coupés net
    if (alive) G.legs.forEach(l => {
      if (l.state === 'idle') return;
      if (segDist(ax, ay, bx, by, z.x, z.y, l.x, l.y) < s.w * 0.35) {
        l.state = 'idle';
        const t = clamp((s.x - z.x) / ((l.x - z.x) || 1e-6), 0, 1), cxp = z.x + (l.x - z.x) * t, cyp = z.y + (l.y - z.y) * t;
        for (let i = 0; i < 7; i++) G.parts.push({ x: cxp, y: cyp, vx: (Math.random() - 0.5) * 2.5, vy: (Math.random() - 0.7) * 2, r: 1.2, t: 16, c: S.fur || '#ff9900' });
      }
    });
    if (alive && segDist(ax, ay, bx, by, z.x, z.y, z.x, z.y) < 13) { hurt(STALAC.dmg, 7); shatterStalac(L, s, z.x, z.y - 8, false); continue; }
    if (L.water && by > L.water.y) {   // dans l'eau : plouf
      for (let i = 0; i < 8; i++) G.parts.push({ x: bx, y: L.water.y, vx: (Math.random() - 0.5) * 2.5, vy: -1.5 - Math.random() * 2, r: 1.5, t: 18, c: 'rgba(190,230,255,0.9)' });
      s.state = 'gone'; continue;
    }
    // sol : on cherche le premier point solide sur la pointe
    for (let yy = Math.max(ay + s.len * 0.5, by - s.vy - 1); yy <= by; yy += 2) if (solidAt(bx, yy)) { shatterStalac(L, s, bx, yy, true); break; }
    if (s.y + s.dy > L.h + 50) s.state = 'gone';
  }
}
function drawStalacs(L) {
  const v = G.view;
  for (const s of L.stalacs) {
    if (s.state === 'gone') continue;
    if (s.x < G.cam.x - 40 || s.x > G.cam.x + v.w + 40 || s.y + s.dy > G.cam.y + v.h + 60 || s.y + s.dy + s.len < G.cam.y - 40) continue;
    const jx = s.state === 'shake' ? Math.sin(s.t * 2.1) * 1.2 : 0;
    ctx.save(); ctx.translate(s.x + jx, s.y + s.dy);
    const body = new Path2D(); body.moveTo(-s.w / 2, 0);
    for (const q of s.L) body.lineTo(q[0], q[1]);
    body.lineTo(s.tip, s.len);
    for (let i = s.R.length - 1; i >= 0; i--) body.lineTo(s.R[i][0], s.R[i][1]);
    body.lineTo(s.w / 2, 0); body.closePath();
    ctx.fillStyle = 'rgb(' + PAL.rock + ')'; ctx.fill(body);
    ctx.save(); ctx.clip(body);
    ctx.fillStyle = 'rgb(' + PAL.rockMid + ')'; ctx.beginPath(); ctx.moveTo(-s.w, -2); ctx.lineTo(-s.w * 0.05, -2); ctx.lineTo(s.tip, s.len + 2); ctx.lineTo(-s.w, s.len + 2); ctx.fill();
    ctx.fillStyle = 'rgb(' + INNER.dark + ')'; ctx.fillRect(-s.w, -2, s.w * 2, 6);   // racine, dans la bordure foncée de la roche
    ctx.restore();
    ctx.strokeStyle = 'rgb(' + EDGE_RIM.color + ')'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke(body);
    ctx.restore();
  }
}

function die() {
  const z = G.zibal;
  if (G.god) { z.life = Math.max(1, z.life); return; }
  // mort façon Spyro : il se tourne vers nous, petit saut, puis chute sans fin devant le décor
  z.life = 0; z.dead = 1; z.vx = 0; z.vy = 0;
  if (HOTE.mort) { try { HOTE.mort(G.run); } catch (e) {} }   // [Frutiparc]
  if (G.run && isGenLike(G.run.kind)) saveProgress();
  for (const l of G.legs) l.state = 'idle';
}

function update() {
  G.frame++;
  if (G.msgT > 0) G.msgT--;
  if (G.mode !== 'play') return;
  const L = G.level, z = G.zibal;

  if (z.dead) {
    z.dead++;
    if (z.dead === 2) z.vy = DEATH.hop;                                   // petit saut, tout de suite
    if (z.dead > 1) { z.vy = Math.min(z.vy + DEATH.grav, 14); z.y += z.vy; }   // puis chute, sans collision
    if (z.dead > DEATH.end) { startLevel(); return; }
  } else if (z.win) {
    // chute à travers le trou : happé vers le centre au début, puis il tombe en s'éloignant derrière la roche
    z.win++;
    const pullIn = z.win < 12 ? 0.12 : 0.02;
    z.vx += (L.door.x - z.x) * pullIn; z.vy += (L.door.y - z.y) * pullIn;
    z.vx *= 0.8; z.vy = z.vy * 0.8 + (z.win > 8 ? 0.9 : 0);
    z.x += z.vx * 0.5; z.y += z.vy * 0.5;
    z.spin += 0.12 + z.win * 0.006;
    if (z.win > 55) { if (L.cages) G.run.saved = (G.run.saved || 0) + babiesSaved(L);
      G.run.status = { life: Math.min(100, Math.max(1, z.life) + LEVEL_HEAL), shield: z.shield, invul: z.invul, magnet: z.magnet, stamBonus: z.stamBonus }; G.run.n++; saveProgress(); nextLevelOrEnd(); return; }
  } else {
    if (G.wantRelease) {
      // se lâcher alors qu'on ne tient qu'à un fil : le prochain tir en plein vol coûtera de l'endurance
      if (G.legs.filter(l => l.state === 'anchor').length === 1) z.relaunch = true;
      for (const l of G.legs) l.state = 'idle'; G.wantRelease = false; G.wantShoot = false;
    }
    if (G.wantShoot) { shoot(); G.wantShoot = false; }
    if (G.wantSticky) { shootSticky(); G.wantSticky = false; }
    // pattes
    for (let i = 0; i < 4; i++) {
      const leg = G.legs[i];
      if (leg.state === 'fly') {
        const dx = Math.cos(leg.a), dy = Math.sin(leg.a);
        for (let s = 0; s < T.legSpeed; s++) {
          leg.x += dx; leg.y += dy; leg.len++;
          if (L.poulpis && L.poulpis.length && poulpiGrab(L, leg)) break;
          if (L.webs && L.webs.length && hookKaluga(L, leg)) break;
          if (L.snails && L.snails.length && hookSnail(L, leg)) break;   // easter egg : Kaluga dans sa toile   // easter egg : la patte attrape Poulpi
          if (solidAt(leg.x, leg.y)) {
            if (L.slick && L.slick[Math.round(leg.y) * L.w + Math.round(leg.x)]) { slip(leg, dx, dy); break; }   // roche lisse : ça glisse
            leg.state = 'anchor'; leg.rest = leg.len * T.restRatio; leg.crumb = crumbAt(L, leg.x, leg.y); G.next = (G.next + 1) % 4; break;
          }
          if (leg.len > legRange(z)) { leg.state = 'idle'; break; }   // portée réduite par la fatigue
        }
      } else if (leg.state === 'anchor') {
        const dx = leg.x - z.x, dy = leg.y - z.y, d = Math.hypot(dx, dy);
        const rest = leg.rest || 0;
        if (rest > T.minRest) leg.rest = Math.max(T.minRest, rest - T.reel);
        if (d > rest && d > 0) {
          const pull = Math.min(d - rest, T.legPullMax) * T.legK; // ne tire que s'il est tendu
          z.vx += dx / d * pull;
          z.vy += dy / d * pull;
          if (T.legDamp) {   // amortisseur : freine le mouvement dans l'axe du fil, pas le balancement de côté
            const vp = (z.vx * dx + z.vy * dy) / d;
            z.vx -= dx / d * vp * T.legDamp; z.vy -= dy / d * vp * T.legDamp;
          }
        }
      }
    }
    if (L.crumbs) updateCrumbs(L);
    if (L.winds && L.winds.length) updateWinds(L, z);
    // endurance : 0-1 fil = fatigue, 2 = stable, 3-4 = récupération
    { let na = 0; for (const l of G.legs) if (l.state === 'anchor') na++;
      if (na <= 1) z.stam = Math.max(0, z.stam - 1 / FPS);
      else if (na >= 3) z.stam = Math.min(stamCap(z), z.stam + stamCap(z) / (STAMINA.regen * FPS)); }
    z.vy += T.gravity;
    z.vx *= T.friction; z.vy *= T.friction;
    const sp = Math.hypot(z.vx, z.vy);
    if (sp > T.maxSpeed) { z.vx *= T.maxSpeed / sp; z.vy *= T.maxSpeed / sp; }
    z.x += z.vx; z.y += z.vy;
    collide(z);
    if (z.hurt > 0) z.hurt--;
    z.blinkK = blinkAmount(z);   // clignement, au rythme fixe du jeu

    // aimant (papillon Lila) : les fruits en vue filent vers Zibal
    if (z.magnet > 0) {
      z.magnet--;
      for (const f of L.fruits) {
        if (f.got) continue;
        const dx = z.x - f.x, dy = z.y - f.y, d = Math.hypot(dx, dy);
        if (d > MAGNET.radius || (!f.pulled && !clearLine(f.x, f.y, z.x, z.y))) continue;
        f.pulled = true;
        const sp = lerp(MAGNET.speed[1], MAGNET.speed[0], d / MAGNET.radius);
        f.x += dx / d * Math.min(sp, d); f.y += dy / d * Math.min(sp, d);
        if (Math.random() < 0.35) sparkle(f.x + (Math.random() - 0.5) * 10, f.y + (Math.random() - 0.5) * 10, 0, 0, BFLY.magnet.spark, 0.08 + Math.random() * 0.12, 16);
      }
    }
    // fruits
    for (const f of L.fruits) if (!f.got && Math.hypot(f.x - z.x, f.y - z.y) < 22) {
      f.got = true;
      z.life = Math.min(100, z.life + 10);
      G.parts.push({ x: f.x, y: f.y - 10, vx: 0, vy: -0.6, r: 0, t: 35, text: '+10', c: '#c9f08a' });
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, r: 2, t: 20, c: '#fff6a0' }); }
      const left = L.fruits.filter(ff => !ff.got).length;
      if (!left) G.door.open = true; // le portail s'ouvre dès le dernier fruit mangé
      showMsg(left ? TRN('zibal.msg.fruits', left, { one: '{n} fruit restant', other: '{n} fruits restants' }) : TR('zibal.msg.portail', 'Le portail est ouvert !'), 50);
    }
    // cages : on libère le bébé en touchant la cage
    if (L.cages) for (const c of L.cages) if (!c.got && !c.lost && Math.hypot(c.x - z.x, c.y - z.y) < BABY.grab) {
      c.got = true;
      G.cam.shake = Math.max(G.cam.shake, BABY.shake);   // la cage se brise : secousse
      const saved = babiesSaved(L);
      // ils jaillissent de la cage en éventail
      c.babies.forEach((b, j) => G.freed.push({ x: c.x + b.hx, y: c.y + 21 - 4 - 7 * BABY.scale - b.hy, vx: b.hx * 0.08 + (Math.random() - 0.5) * 1.5, vy: -3 - Math.random() * 1.5, t: -j * 4, c: b.c, s: BABY.scale }));
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; G.parts.push({ x: c.x, y: c.y, vx: Math.cos(a) * 2.2, vy: Math.sin(a) * 2.2 - 0.5, r: 2, t: 22, c: BABY.colors[c.babies[i % c.babies.length].c][1] }); }
      showMsg(TRN('zibal.msg.bebes', c.babies.length, { one: 'Bébé sauvé !', other: '{n} bébés sauvés !' }) + ' ' + saved + ' / ' + L.babyTotal, 55);
    }
    // portail
    // sortie validée dès que Zibal est à 10 % à l'intérieur du cercle du portail
    const dd = Math.hypot(L.door.x - z.x, L.door.y - z.y);
    if (G.door.open && G.door.frame >= 12 && dd < PORTAL_R * 0.9) {
      z.win = 1; z.spin = z.rot + HEAD_OFFSET; for (const l of G.legs) l.state = 'idle';
    }
  }
  if (G.door.open && G.door.frame < 17) G.door.frame++;
  if (L.water) updateWater(L, z);
  if (L.stalacs) updateStalacs(L, z);
  if (L.falls) updateFalls(L, z);
  if (L.poulpis) for (const p of L.poulpis) updatePoulpi(L, z, p);
  updateCritters(L, z);

  // papillons
  if (z.invul > 0) z.invul--;
  for (const b of L.butterflies || []) {
    if (b.frozen) continue;   // (outil de test : papillon figé)
    updateButterfly(b);
    if (b.hold) { b.x = b.hold.x; b.y = b.hold.y; b.vx = b.vy = 0; }   // emporté par une chauve-souris, pris dans un fil collant
    if (L.water && b.y > L.water.y - 14) { b.vy -= 0.6; b.y = Math.min(b.y, L.water.y - 4); }   // ils fuient l'eau
    if (L.falls) for (const f of L.falls) if (b.x > f.x0 - 6 && b.x < f.x1 + 6 && b.y > f.poolY - 14 && b.y < f.poolY + FALLS.maxDepth + 20) { b.vy -= 0.6; b.y = Math.min(b.y, f.poolY - 4); }   // ni dans les lagons
    if (!z.dead && !z.win && Math.hypot(b.x - z.x, b.y - z.y) < BF.catchR) { b.caught = true; catchButterfly(b); }
  }
  if (L.butterflies) L.butterflies = L.butterflies.filter(b => !b.caught);
  // monstres
  for (const m of L.monsters) {
    if (L.water && m.y > L.water.y) { m.state = 'sleep'; continue; }   // sous l'eau : il dort
    const d = Math.hypot(m.x - z.x, m.y - z.y);
    if (m.state === 'sleep') {
      if (!z.dead && d < T.wakeRadius) wake(m);
    } else {
      m.t++;
      m.calm = d > 240 ? m.calm + 1 : 0;
      if (m.calm > FPS * 6) { m.state = 'sleep'; continue; }
      const cyc = m.t % 70;
      m.anim = cyc < 30 ? Math.floor(cyc / 2) : 7;
      if (cyc === 2 && !z.dead) spit(m);
    }
  }
  // pépins
  for (const s of G.seeds) {
    s.vy += 0.03; s.x += s.vx; s.y += s.vy; s.t--;
    if (solidAt(s.x, s.y) || (L.water && s.y > L.water.y)) s.t = 0;
    if (!z.dead && !z.win && Math.hypot(s.x - z.x, s.y - z.y) < T.radius + 4) { s.t = 0; hurt(T.seedDamage, 6); z.vx += s.vx * 0.6; z.vy += s.vy * 0.6; }
  }
  G.seeds = G.seeds.filter(s => s.t > 0);
  for (const p of G.parts) {
    if (p.spark !== undefined) { p.vx *= 0.94; p.vy = p.vy * 0.94 + p.grav; } else p.vy += 0.15;   // les paillettes flottent
    p.x += p.vx; p.y += p.vy; p.t--;
    if (p.drop && solidAt(p.x, p.y)) p.t = 0;   // les gouttes s'arrêtent au sol
  }
  G.parts = G.parts.filter(p => p.t > 0);
  if (L.cages) for (const c of L.cages) {
    if (c.got) continue;
    if (c.lost) { c.lostT++; continue; }
    // l'eau recouvre la cage : les bébés paniquent, puis se noient s'ils restent dessous trop longtemps
    const sub = L.water && L.water.y < c.y + 4;
    c.under = sub ? (c.under || 0) + 1 : Math.max(0, (c.under || 0) - 3);
    if (sub && G.frame % 5 === 0) L.water.bubbles.push({ x: c.x + (Math.random() - 0.5) * 30, y: c.y, r: 0.8 + Math.random() * 1.5, v: 0.6 + Math.random() * 0.6, ph: Math.random() * 6 });
    if (c.under > BABY.breath) {
      c.lost = true; c.lostT = 0;
      showMsg(TRN('zibal.msg.noyes', c.babies.length, { one: 'Oh non… un bébé s’est noyé', other: 'Oh non… {n} bébés se sont noyés' }), 70);
      continue;
    }
  }
  if (L.cages) for (const c of L.cages) if (!c.got && !c.lost) for (const b of c.babies) {
    // sautillent de gauche à droite, hauteur de saut au hasard, rebond sur les barreaux
    const H = BABY.hop;
    if (b.hy <= 0 && b.vy >= 0) {
      b.hy = 0; b.vy = 0; b.vx = 0;
      if (--b.wait <= (c.under ? 4 : 0)) {   // sous l'eau : ils s'agitent davantage
        b.vy = -(H.vy[0] + Math.random() * (H.vy[1] - H.vy[0]));
        b.vx = (Math.random() < 0.5 ? -1 : 1) * (H.vx[0] + Math.random() * (H.vx[1] - H.vx[0]));
        if (Math.abs(b.hx) > H.half * 0.6) b.vx = -Math.sign(b.hx) * Math.abs(b.vx);   // repart vers le milieu
        b.wait = H.wait[0] + Math.floor(Math.random() * (H.wait[1] - H.wait[0]));
      }
    } else {
      b.vy += H.grav; b.hy -= b.vy; b.hx += b.vx;
      if (Math.abs(b.hx) > H.half) { b.hx = Math.sign(b.hx) * H.half; b.vx = -b.vx * 0.6; }
    }
  }
  if (G.freed) {
    for (const b of G.freed) {
      b.t++; if (b.t < 0) continue;
      if (b.t < 12) { b.vy += 0.3; b.x += b.vx; b.y += b.vy; continue; }   // petit bond hors de la cage
      // puis ils filent vers Zibal et se cachent dans sa fourrure (ils rapetissent en arrivant)
      const dx = z.x - b.x, dy = z.y - b.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(d, 2 + (b.t - 12) * 0.35);
      b.x += dx / d * sp; b.y += dy / d * sp;
      b.s = BABY.scale * clamp(d / 26, 0, 1);
      if (d < 5 || b.t > 160) {
        b.done = true;
        for (let i = 0; i < 4; i++) G.parts.push({ x: z.x + (Math.random() - 0.5) * 12, y: z.y + (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 1.6, vy: -Math.random() * 1.5, r: 1.6, t: 14, c: BABY.colors[b.c][1] });
      }
    }
    G.freed = G.freed.filter(b => !b.done);
  }

  // caméra libre (test) : flèches / ZQSD / WASD ou glisser ; elle ne suit plus Zibal
  if (G.freeCam) {
    const K = G.keys, sp = 12 / G.view.zoom * (K.has('shift') ? 2.5 : 1);
    if (K.has('arrowleft') || K.has('q') || K.has('a')) G.cam.x -= sp;
    if (K.has('arrowright') || K.has('d')) G.cam.x += sp;
    if (K.has('arrowup') || K.has('z') || K.has('w')) G.cam.y -= sp;
    if (K.has('arrowdown') || K.has('s')) G.cam.y += sp;
    G.cam.x = clamp(G.cam.x, -200, L.w - G.view.w + 200); G.cam.y = clamp(G.cam.y, -200, L.h - G.view.h + 200);
    G.camFocus = null;
    if (G.cam.shake > 0) G.cam.shake *= 0.85;
    return;
  }
  // à la mort, la caméra reste figée : on regarde Zibal tomber hors de l'écran
  if (z.dead) { if (G.cam.shake > 0) G.cam.shake *= 0.85; return; }
  // caméra : quand Zibal est suspendu, elle vise sa position d'équilibre (là où il finira immobile)
  // et ignore les oscillations élastiques ; en chute libre elle le suit en douceur.
  const v = G.view;
  let fx = z.x, fy = z.y, speed = 0.12;
  const eq = !z.dead && !z.win ? restPoint(z) : null;
  if (eq) {
    fx = eq.x; fy = eq.y; speed = 0.07;
    // garde-fou : Zibal reste toujours dans le cadre, même pendant un grand balancement
    const mx = v.w * 0.32, my = v.h * 0.3;
    fx = clamp(fx, z.x - mx, z.x + mx); fy = clamp(fy, z.y - my, z.y + my);
  }
  if (L.water) fy -= RISE_LOOKUP;
  G.camFocus = G.camFocus || { x: fx, y: fy };
  G.camFocus.x = lerp(G.camFocus.x, fx, speed); G.camFocus.y = lerp(G.camFocus.y, fy, speed);
  let tx = G.camFocus.x - v.w / 2, ty = G.camFocus.y - v.h / 2;
  tx = L.w <= v.w ? (L.w - v.w) / 2 : clamp(tx, 0, L.w - v.w);
  ty = L.h <= v.h ? (L.h - v.h) / 2 : clamp(ty, 0, L.h - v.h);
  G.cam.x = lerp(G.cam.x, tx, 0.25); G.cam.y = lerp(G.cam.y, ty, 0.25);
  if (G.cam.shake > 0) G.cam.shake *= 0.85;
}

// Position où Zibal s'immobiliserait avec les pattes accrochées actuelles : traction des pattes = poids.
// Quelques itérations de relaxation (gère le plafond de traction et les longueurs au repos de Zibelle).
function restPoint(z) {
  const legs = G.legs.filter(l => l.state === 'anchor');
  if (!legs.length) return null;
  let x = 0, y = 0;
  for (const l of legs) { x += l.x; y += l.y; }
  x /= legs.length; y /= legs.length;
  y += T.gravity / (legs.length * T.legK);
  for (let it = 0; it < 12; it++) {
    let fx = 0, fy = T.gravity;
    for (const l of legs) {
      const dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy), rest = Math.max(T.minRest || 0, l.rest || 0);
      if (d > rest && d > 0) { const p = Math.min(d - rest, T.legPullMax) * T.legK; fx += dx / d * p; fy += dy / d * p; }
    }
    const k = 1 / (legs.length * T.legK);
    x += fx * k * 0.8; y += fy * k * 0.8;
  }
  return { x, y };
}

function wake(m) {
  if (m.state !== 'sleep') return;
  m.state = 'awake'; m.t = 0; m.calm = 0;
  G.parts.push({ x: m.x, y: m.y - 22, vx: 0, vy: -1, r: 0, t: 30, text: '!' });
}

function spit(m) {
  const z = G.zibal;
  const base = Math.atan2(z.y - m.y, z.x - m.x);
  for (let i = 0; i < 8; i++) {
    const a = base + (i / 8) * Math.PI * 2;
    const s = i === 0 ? 3.4 : 2.4;
    G.seeds.push({ x: m.x, y: m.y - 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 160 });
  }
}

const RING = Array.from({ length: 16 }, (_, i) => [Math.cos(i / 16 * Math.PI * 2), Math.sin(i / 16 * Math.PI * 2)]);
function collide(z) {
  let nx = 0, ny = 0, hit = 0;
  for (const [cx, cy] of RING) if (solidAt(z.x + cx * T.radius, z.y + cy * T.radius)) { nx -= cx; ny -= cy; hit++; }
  if (!hit) return;
  let n = Math.hypot(nx, ny);
  if (n < 1e-6) { nx = -z.vx; ny = -z.vy; n = Math.hypot(nx, ny) || 1; }
  nx /= n; ny /= n;
  for (let k = 0; k < 14; k++) {
    let any = false;
    for (const [cx, cy] of RING) if (solidAt(z.x + cx * T.radius, z.y + cy * T.radius)) { any = true; break; }
    if (!any) break;
    z.x += nx; z.y += ny;
  }
  const vn = z.vx * nx + z.vy * ny;
  if (vn < 0) {
    const impact = -vn;
    z.vx -= (1 + T.restitution) * vn * nx; z.vy -= (1 + T.restitution) * vn * ny;
    const tx = -ny, ty = nx, vt = z.vx * tx + z.vy * ty;
    z.vx -= vt * 0.2 * tx; z.vy -= vt * 0.2 * ty;
    const dmg = T.touchDamage + Math.max(0, impact - T.impactThreshold) * T.impactDamage;
    hurt(dmg, impact > 3 ? impact : 0);
    if (impact > 2) for (let i = 0; i < Math.min(8, impact * 2); i++) {
      G.parts.push({ x: z.x - nx * T.radius, y: z.y - ny * T.radius, vx: nx * Math.random() * 2 + (Math.random() - 0.5) * 2, vy: ny * Math.random() * 2 - Math.random(), r: 1.5, t: 18, c: '#a58c41' });
    }
    if (impact > T.noiseImpact) for (const m of G.level.monsters) if (Math.hypot(m.x - z.x, m.y - z.y) < T.noiseRadius) wake(m);
  } else {
    hurt(T.touchDamage * 0.4, 0);
  }
}

// ------------------------------------------------------------------ rendu
function render() {
  const v = G.view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgb(' + PAL.bg + ')';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (G.mode === 'loading') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold ' + Math.round(18 * G.view.dpr * G.view.hudZoom) + 'px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TR('zibal.chargementGrotte', 'Chargement de la grotte…'), canvas.width / 2, canvas.height / 2); ctx.textBaseline = 'alphabetic';
    return;
  }
  if (G.mode !== 'play' || !G.level) return;
  const L = G.level, z = G.zibal;
  const k = v.zoom * v.dpr;
  const sh = G.cam.shake;
  const cx = Math.round((G.cam.x + (Math.random() - 0.5) * sh) * k) / k, cy = Math.round((G.cam.y + (Math.random() - 0.5) * sh) * k) / k;
  ctx.setTransform(k, 0, 0, k, -cx * k, -cy * k);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(L.backdrop, 0, 0, L.w, L.h);

  // portail (dans la roche, sous le décor pour l'effet « trou »)
  drawPortal(L.door.x, L.door.y);
  if (z.win) {
    // derrière la roche : visible seulement à travers le trou, il rapetisse en s'éloignant
    ctx.save();
    ctx.beginPath(); ctx.arc(L.door.x, L.door.y, PORTAL_R - 2, 0, 6.28); ctx.clip();
    const sc = Math.max(0.15, 1 - z.win / 50);
    drawBody(S.head, z.x, z.y, z.spin, sc);
    ctx.restore();
  }
  if (L.falls) drawFallsBack(L);
  ctx.drawImage(L.art, 0, 0, L.w, L.h);
  drawDecor(L, k);
  if (L.crumbs) drawCrumbs(L);
  if (L.stalacs) drawStalacs(L);
  drawShrooms(L, false); drawWebs(L); if (S.snails) drawSnails(L); if (L.winds) drawWinds(L);
  for (const col of L.bats || []) for (const b of col.bats) drawBat(b);
  drawSticky(L);
  if (L.falls) drawFalls(L);

  // fruits
  for (const f of L.fruits) if (!f.got) {
    if (f.pulled) {
      const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 18);
      gr.addColorStop(0, 'rgba(' + BFLY.magnet.rgb + ',0.55)'); gr.addColorStop(1, 'rgba(' + BFLY.magnet.rgb + ',0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, 18, 0, 6.29); ctx.fill(); ctx.restore();
    }
    draw(S.fruits[f.type], f.x, f.y + Math.sin(G.frame / 12 + f.bob) * 2, 0, 0.75);
  }
  if (L.cages) for (const c of L.cages) drawCage(c);
  if (G.freed) for (const b of G.freed) if (b.t >= 0 && b.s > 0.02) draw(S.babies[b.c], b.x, b.y, Math.sin(b.t * 0.4) * 0.3, b.s, b.s);
  // monstres
  for (const m of L.monsters) {
    if (m.state === 'sleep') {
      draw(S.monsterSleep, m.x, m.y + 1, 0, 1, 1 + Math.sin(G.frame / 15) * 0.04);
    } else draw(S.monsterAwake[m.anim], m.x, m.y - 2, 0, 0.75);
  }
  // pépins
  for (const s of G.seeds) draw(S.seed, s.x, s.y, 0, 0.8);
  // paillettes d'abord, papillons par-dessus
  if (S.kbf) for (const p of G.parts) {
    if (p.spark === undefined) continue;
    const sp = S.kbf.sparkles[p.spark], k = p.t / (p.t0 || 30);           // 1 -> 0 sur la durée de vie
    const tw = 0.55 + 0.45 * Math.abs(Math.sin(G.frame * 0.7 + p.spin * 5)); // scintillement
    const sz = (p.size || 0.3) * k;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    draw(sp, p.x, p.y, p.spin + G.frame * 0.15, sz, sz, tw); ctx.restore();
  }
  for (const b of L.butterflies || []) drawButterfly(b);

  // pattes puis tête
  if (z.win) {
    // déjà passé par le trou (dessiné plus haut, sous la roche)
  } else if (!z.dead) {
    // fils : celui qui sera relancé au prochain clic passe de l'orange au rouge
    G.legs.forEach((leg, i) => {
      if (leg.state === 'idle') return;
      const a = Math.atan2(leg.y - z.y, leg.x - z.x), d = Math.hypot(leg.y - z.y, leg.x - z.x);
      if (i === G.next && leg.state === 'anchor') {
        drawNextLeg(z.x, z.y, a, d);
      } else draw(S.leg, z.x, z.y, a, d / 10, 1);
    });
    const baseAngles = G.legs.filter(l => l.state !== 'idle').map(l => Math.atan2(l.y - z.y, l.x - z.x));
    if (baseAngles.length) drawLegBasesShaded(S.legBase, z.x, z.y, baseAngles);
    const aimA = Math.atan2(G.aim.y - z.y, G.aim.x - z.x);
    z.rot = aimA;
    if (z.invul > 0 && (z.invul > 2 * FPS || (G.frame & 4))) {
      const pr = 1 + 0.12 * Math.sin(G.frame / 4), g2 = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, 22 * pr);
      g2.addColorStop(0, 'rgba(255,230,90,0.75)'); g2.addColorStop(1, 'rgba(255,210,60,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(z.x, z.y, 22 * pr, 0, 6.29); ctx.fill();
    }
    if (z.magnet > 0 && (z.magnet > 3 * FPS || (G.frame & 4))) {
      ctx.save(); ctx.strokeStyle = 'rgba(' + BFLY.magnet.rgb + ',0.5)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) { const ph = ((G.frame / 30 + i / 2) % 1); ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(z.x, z.y, 14 + ph * 16, 0, 6.29); ctx.stroke(); }
      ctx.restore();
    }
    drawBody(S.head, z.x, z.y, aimA + HEAD_OFFSET, 1);
    drawEyelid(z.x, z.y, aimA + HEAD_OFFSET, 1, z.blinkK || 0, S.fur || '#ff9900');
  } else {
    // face à l'écran : petit « pop » pendant qu'il se tourne, puis il rapetisse en tombant
    const t = z.dead, sc = (t < 10 ? 1 + 0.12 * Math.sin(Math.PI * t / 10) : 1) * Math.max(0.75, 1 - t * 0.004);
    drawFace(z.x, z.y, sc);
  }
  for (const p of G.parts) {
    if (p.spark !== undefined) continue;   // paillettes : dessinées derrière les papillons
    if (p.text) { ctx.fillStyle = p.c || '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.text, p.x, p.y + p.t * -0.5); continue; }
    ctx.globalAlpha = Math.min(1, p.t / 10); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (L.falls && L.falls.length) drawPools(L);
  if (L.poulpis) for (const p of L.poulpis) drawPoulpi(L, true, p);
  if (L.water) { drawWater(L); drawWaterFront(L); }
  if (L.dark) { drawDark(L, z, k, cx, cy); if (L.shrooms || L.fireflies) { ctx.save(); ctx.setTransform(k, 0, 0, k, -cx * k, -cy * k); drawShrooms(L, true); drawFireflies(L); ctx.restore(); } }
  // portée des fils (visible dès que Zibal fatigue) et viseur (rougit hors de portée)
  if (!z.dead && !z.win) {
    const fr = clamp(z.stam / stamCap(z), 0, 1), R = legRange(z);
    if (z.stamHit > 0) z.stamHit--;
    if (fr < 0.98 || z.stamHit > 0) {
      const tired = Math.min(1, 1 - fr + (z.stamHit || 0) / 16 * 0.6);
      ctx.save(); ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,' + Math.round(255 - 140 * tired) + ',' + Math.round(255 - 190 * tired) + ',' + (0.12 + 0.3 * tired) + ')';
      ctx.beginPath(); ctx.arc(z.x, z.y, R, 0, 6.29); ctx.stroke(); ctx.restore();
    }
    const out = Math.hypot(G.aim.x - z.x, G.aim.y - z.y) > R;
    ctx.strokeStyle = out ? 'rgba(255,110,80,0.75)' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1 / v.zoom;
    ctx.beginPath(); ctx.arc(G.aim.x, G.aim.y, 5, 0, 6.28); ctx.stroke();
    if (G.stickyCd > 0) {   // recharge du fil collant : arc blanc qui se remplit autour du viseur
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6 / v.zoom;
      ctx.beginPath(); ctx.arc(G.aim.x, G.aim.y, 9, -Math.PI / 2, -Math.PI / 2 + (1 - G.stickyCd / STICKY.cooldown) * Math.PI * 2); ctx.stroke();
    }
  }
  drawHud();
}
// Décors vectoriels : chaque SVG est redessiné à la résolution réelle de l'écran (par paliers d'une demi-octave,
// gardés en cache), au lieu d'être figé dans l'image du niveau : ils restent nets quelle que soit la taille du jeu.
function decorImage(sp, scale) {
  const b = Math.min(12, Math.max(0.5, Math.pow(2, Math.ceil(Math.log2(scale) * 2) / 2)));
  sp.cache = sp.cache || {};
  if (!sp.cache[b]) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(sp.w * b)); c.height = Math.max(1, Math.ceil(sp.h * b));
    const g = c.getContext('2d');
    if (sp.img) g.drawImage(sp.img, 0, 0, c.width, c.height); else g.drawImage(sp.c, 0, 0, c.width, c.height);
    sp.cache[b] = { c, b };
  }
  return sp.cache[b];
}
function drawDecor(L, k) {
  if (!L.decor) return;
  const v = G.view, x0 = G.cam.x - 20, y0 = G.cam.y - 20, x1 = G.cam.x + v.w + 20, y1 = G.cam.y + v.h + 20;
  for (const d of L.decor) {
    const sp = d.sp, r = Math.max(sp.w, sp.h) * d.sc * 1.5;
    if (d.x + r < x0 || d.x - r > x1 || d.y + r < y0 || d.y - r > y1) continue;
    // grotte sombre : les décors (pas les plateformes, qui font partie du terrain) restent cachés dans le noir
    // et apparaissent en fondu quand Zibal s'approche
    let alpha = 1;
    if (L.dark && !d.island && G.zibal) {
      // la lumière de Zibal et celle des papillons dévoilent les décors
      // même masque que le voile ; racine pour compenser le voile qui assombrit déjà : on les devine dès le bord du halo
      const seen = (lx, ly, R, inner) => Math.sqrt(darkClear(Math.hypot(d.x - lx, d.y - ly), R, inner));
      alpha = G.zibal.dead ? seen(G.zibal.x, G.zibal.y, DARK.radius * 0.6, 0.2) : seen(G.zibal.x, G.zibal.y, zRadius(), DARK.inner);
      for (const b of L.butterflies || []) if (alpha < 1) alpha = Math.max(alpha, seen(b.x, b.y, DARK.lights.butterfly, DARK.inner));
      if (alpha <= 0.01) continue;
    }
    const im = decorImage(sp, d.sc * k);
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(d.x, d.y); if (d.rot) ctx.rotate(d.rot);
    ctx.scale((d.flip ? -1 : 1) * d.sc / im.b, d.sc / im.b);
    ctx.drawImage(im.c, sp.x * im.b, sp.y * im.b); ctx.restore();
  }
}
// ------------------------------------------------------------------ grotte sombre
// Un voile sombre couvre la grotte ; Zibal porte une aura de lumière (légère respiration), le portail, les papillons
// et les fruits / cages éclairent un peu autour d'eux. Le voile n'est pas totalement opaque et les contours du terrain
// restent tracés faiblement : on devine toujours la forme de la grotte.
const DARK = {
  every: 2, veil: 'rgba(8,5,2,0.86)',   // every: 2 = une grotte sur deux (la 2e, la 4e…), 1 = toutes
  // aura de Zibal : un masque fixe (plus de respiration). Clair jusqu'à inner × radius, puis fondu doux (courbe en S)
  // jusqu'à radius : les décors suivent exactement le même masque, on les devine de loin au lieu de les voir surgir
  radius: 210, inner: 0.22, flicker: 0,
  lights: { door: 75, butterfly: 80, pickup: 30 }, edge: 'rgba(255,228,170,0.16)', edgeW: 1.4,
  edgeClear: 1.05,   // contours effacés jusqu'à 1,05 × l'aura (ils n'apparaissent que dans le noir)
};
const isDarkRun = run => run.kind !== 'classic' && run.kind !== 'sky' && (G.forceDark || run.n % DARK.every === DARK.every - 1);
let darkCv = null, edgeCv = null;
// profil du masque : 0 (noir) -> 1 (clair), en S pour un fondu progressif
// rayon de l'aura de Zibal (agrandie par les lucioles qui le suivent)
const zRadius = () => DARK.radius * (1 + (G.ffBoost || 0));
const darkFall = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
// part de lumière à une distance d d'une source de rayon R (même profil que le trou dans le voile)
const darkClear = (d, R, inner) => darkFall((R - d) / (R * (1 - inner)));
function drawDark(L, z, k, cx, cy) {
  if (!darkCv) darkCv = document.createElement('canvas');
  if (darkCv.width !== canvas.width || darkCv.height !== canvas.height) { darkCv.width = canvas.width; darkCv.height = canvas.height; }
  const g = darkCv.getContext('2d'), t = G.frame / FPS;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, darkCv.width, darkCv.height);
  g.fillStyle = DARK.veil; g.fillRect(0, 0, darkCv.width, darkCv.height);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, inner, a, gg = g) => {
    const sx = (x - cx) * k, sy = (y - cy) * k, R = r * k;
    if (sx < -R || sy < -R || sx > darkCv.width + R || sy > darkCv.height + R) return;
    const gr = gg.createRadialGradient(sx, sy, R * inner, sx, sy, R);
    for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, 'rgba(0,0,0,' + (a * darkFall(1 - i / 8)) + ')');   // fondu en S, comme les décors
    gg.fillStyle = gr; gg.fillRect(sx - R, sy - R, R * 2, R * 2);
  };
  if (!z.dead) hole(z.x, z.y, zRadius(), DARK.inner, 1);   // aura fixe (agrandie par les lucioles)
  else hole(z.x, z.y, DARK.radius * 0.6, 0.2, 0.8);
  hole(L.door.x, L.door.y, DARK.lights.door * (G.door.open ? 1.15 : 0.8), 0.25, G.door.open ? 0.9 : 0.6);
  for (const b of L.butterflies || []) hole(b.x, b.y, DARK.lights.butterfly, DARK.inner, 0.95);
  for (const f of L.fruits) if (!f.got) hole(f.x, f.y, DARK.lights.pickup, 0.2, 0.55);
  if (L.cages) for (const c of L.cages) if (!c.got && !c.lost) hole(c.x, c.y - 6, DARK.lights.pickup * 1.3, 0.2, 0.5);
  for (const w of L.fireflies || []) if (w.lit > 0.02) hole(w.x, w.y, 34, 0.1, 0.35 * w.lit);   // essaim au repos : une faible lueur
  for (const c of L.shrooms || []) if (c.glow > 0) hole(c.x, c.y - 8, SHROOMS.light * (0.6 + 0.4 * c.glow), 0.2, 0.8 * c.glow);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(darkCv, 0, 0);
  // contours du terrain : seulement dans le noir complet, effacés franchement (et un peu au-delà) autour de la lumière de Zibal
  if (L.cavePath) {
    if (!edgeCv) edgeCv = document.createElement('canvas');
    if (edgeCv.width !== canvas.width || edgeCv.height !== canvas.height) { edgeCv.width = canvas.width; edgeCv.height = canvas.height; }
    const e = edgeCv.getContext('2d');
    e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'source-over'; e.clearRect(0, 0, edgeCv.width, edgeCv.height);
    e.setTransform(k, 0, 0, k, -cx * k, -cy * k);
    e.strokeStyle = DARK.edge; e.lineWidth = DARK.edgeW; e.stroke(L.cavePath);
    e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'destination-out';
    if (!z.dead) hole(z.x, z.y, zRadius() * DARK.edgeClear, 0.82, 1, e);
    hole(L.door.x, L.door.y, DARK.lights.door * 1.4, 0.8, 1, e);
    for (const b of L.butterflies || []) hole(b.x, b.y, DARK.lights.butterfly * DARK.edgeClear, 0.82, 1, e);
    ctx.drawImage(edgeCv, 0, 0);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ eau qui monte
const RISE_LOOKUP = 50;   // la caméra regarde un peu plus haut (px)
function updateWater(L, z) {
  const Wt = L.water; Wt.t++;
  if (Wt.t === RISE.delay) showMsg(TR('zibal.msg.eau', 'L’eau monte !'), 60);
  if (Wt.t > RISE.delay && !z.win) {
    let sp = RISE.speed(G.run.n);
    const gap = Wt.y - z.y;   // distance de Zibal à la surface (positif : l'eau est sous lui)
    if (!z.dead && gap > RISE.follow.target) sp = Math.min(RISE.follow.max, sp + (gap - RISE.follow.target) * RISE.follow.k);
    Wt.y = Math.max(-40, Wt.y - sp);
  }
  if (!z.dead && !z.win) {
    if (z.y > Wt.y) {
      // sous l'eau : freiné, poussé vers le haut ; il retient sa respiration, puis se noie
      z.vx *= RISE.drag; z.vy = z.vy * RISE.drag - RISE.buoy;
      z.breath = Math.max(0, z.breath - RISE.breath.drain);
      if (z.breath <= 0) hurt(RISE.breath.choke, 0);
      z.wet = 100;
      if (G.frame % (z.breath > 0 ? 4 : 2) === 0) Wt.bubbles.push({ x: z.x + (Math.random() - 0.5) * 10, y: z.y - 6, r: 1 + Math.random() * 2.2, v: 0.8 + Math.random(), ph: Math.random() * 6 });
    } else {
      z.breath = Math.min(100, z.breath + RISE.breath.refill);
      if (z.wet > 0) {
        // mouillé : plus lourd (en dégradé jusqu'au sec) et il laisse tomber des gouttelettes
        const k = z.wet / 100;
        z.vy += T.gravity * RISE.wet.weight * k;
        z.wet = Math.max(0, z.wet - RISE.wet.dry);
        if (Math.random() < 0.15 + 0.75 * k) G.parts.push({
          x: z.x + (Math.random() - 0.5) * 14, y: z.y + 2 + Math.random() * 5,
          vx: z.vx * 0.3 + (Math.random() - 0.5) * 0.6, vy: Math.max(0, z.vy * 0.3) + Math.random() * 0.5,
          r: 0.5 + k * (0.9 + Math.random() * 1.3), t: 14 + Math.random() * 12, c: 'rgba(175,220,255,0.9)', drop: true,
        });
      }
    }
  }
  // bulles d'ambiance dans la partie visible
  const v = G.view;
  if (Wt.y < G.cam.y + v.h && Math.random() < 0.35) {
    const y0 = Math.max(Wt.y + 8, G.cam.y);
    Wt.bubbles.push({ x: G.cam.x + Math.random() * v.w, y: y0 + Math.random() * (G.cam.y + v.h - y0 + 40), r: 0.6 + Math.random() * 1.8, v: 0.35 + Math.random() * 0.7, ph: Math.random() * 6 });
  }
  for (const b of Wt.bubbles) { b.y -= b.v; b.x += Math.sin(G.frame * 0.15 + b.ph) * 0.3; }
  Wt.bubbles = Wt.bubbles.filter(b => b.y > Wt.y + 1 && b.y > G.cam.y - 20);
  if (Wt.bubbles.length > 260) Wt.bubbles.splice(0, Wt.bubbles.length - 260);
}
function waterSurfaceY(Wt, x) {
  const t = G.frame / FPS;
  return Wt.y + Math.sin(x * 0.035 + t * 2.4) * 2 + Math.sin(x * 0.012 - t * 1.4) * 3;
}
function drawWater(L) {
  const Wt = L.water, v = G.view, x0 = G.cam.x - 20, x1 = G.cam.x + v.w + 20, yb = G.cam.y + v.h + 20;
  if (Wt.y > yb) return;
  const t = G.frame / FPS;
  const body = () => {
    ctx.beginPath(); ctx.moveTo(x0, yb);
    for (let x = x0; x <= x1 + 6; x += 6) ctx.lineTo(x, waterSurfaceY(Wt, x));
    ctx.lineTo(x1 + 6, yb); ctx.closePath();
    const gr = ctx.createLinearGradient(0, Wt.y, 0, Wt.y + 320);
    gr.addColorStop(0, RISE.color.top); gr.addColorStop(1, RISE.color.deep);
    ctx.fillStyle = gr; ctx.fill();
  };
  // trous laissés par la roche friable : hors de la grotte d'origine, on les remplit à part
  if (L.holes && L.airPath) for (const hp of L.holes) {
    ctx.save(); ctx.clip(hp); const rk = new Path2D(); rk.rect(0, 0, L.w, L.h); rk.addPath(L.airPath); ctx.clip(rk, 'evenodd'); body(); ctx.restore();
  }
  ctx.save();
  if (L.airPath) ctx.clip(L.airPath, 'evenodd');   // l'eau ne remplit que la grotte, la roche reste sèche
  // masse d'eau translucide, plus sombre en profondeur
  body();
  // reflets : bandes claires qui ondulent sous la surface
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    const off = 10 + i * 16;
    for (let x = x0; x <= x1 + 8; x += 8) {
      const y = waterSurfaceY(Wt, x) + off + Math.sin(x * 0.05 + t * (1.7 + i * 0.5) + i * 2) * 3;
      x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(150,210,255,' + (0.1 - i * 0.025) + ')'; ctx.lineWidth = 3 - i * 0.6; ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  // ligne de surface
  ctx.beginPath();
  for (let x = x0; x <= x1 + 6; x += 6) { const y = waterSurfaceY(Wt, x); x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  ctx.strokeStyle = RISE.color.line; ctx.lineWidth = 1.8; ctx.stroke();
  // petits éclats sur la surface
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 9; i++) {
    const x = x0 + ((i * 97.3 + t * 18 * (i % 2 ? 1 : -1)) % (x1 - x0) + (x1 - x0)) % (x1 - x0);
    const a = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7);
    if (a < 0.3) continue;
    ctx.globalAlpha = a; ctx.fillRect(x - 3, waterSurfaceY(Wt, x) + 2, 6, 1.2);
  }
  ctx.globalAlpha = 1;
  // bulles
  ctx.strokeStyle = 'rgba(220,240,255,0.65)'; ctx.lineWidth = 0.8;
  for (const b of Wt.bubbles) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.28); ctx.stroke(); }
  ctx.restore();
}
// essaim du HUD : décalage x, y, échelle, couleur, phase (rang du fond d'abord, puis le devant, plus gros)
const HUD_SWARM = [[-8, -3, 0.34, 2, 0], [-1, -5, 0.34, 4, 1], [6, -3, 0.34, 1, 2],
  [-11, 3, 0.37, 6, 3], [-4, 3, 0.4, 3, 4], [3, 3, 0.4, 0, 5], [10, 3, 0.37, 5, 6]];
function babiesSaved(L) { return L.cages.reduce((t, c) => t + (c.got ? c.babies.length : 0), 0); }
// Cage à oiseau : socle à pieds, corps à barreaux, dôme dont les barreaux se rejoignent sous un pommeau et un anneau,
// bandeaux de métal, cadenas doré à l'avant. Les bébés sautillent derrière les barreaux. Libérée : cadenas tombé,
// porte ouverte (deux barreaux écartés). Noyés : bébés gris qui s'effacent.
const CAGE = {
  w: 48, body: 26, dome: 15, nb: 7,
  iron: '#4b3e31', ironDark: '#2f261e', ironLight: 'rgba(255,236,200,0.32)', brass: '#c9a24a', brassDark: '#7a5f22',
};
function drawCage(c) {
  const x = c.x, bot = c.y + 21, K = CAGE, w = K.w, hw = w / 2;
  const base = bot - 5, rim = base - K.body, apex = rim - K.dome;   // y du haut du socle, du haut du corps, du sommet du dôme
  const t = G.frame / FPS;
  ctx.save();
  // ombre au sol
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, bot + 1, hw + 4, 3, 0, 0, 6.28); ctx.fill();
  // fond de cage très légèrement assombri (donne du volume)
  ctx.fillStyle = 'rgba(20,12,4,0.18)';
  ctx.beginPath(); ctx.moveTo(x - hw, base); ctx.lineTo(x - hw, rim); ctx.quadraticCurveTo(x - hw, apex, x, apex); ctx.quadraticCurveTo(x + hw, apex, x + hw, rim); ctx.lineTo(x + hw, base); ctx.closePath(); ctx.fill();
  ctx.restore();
  // les bébés, derrière les barreaux
  if (!c.got) for (const b of c.babies) {
    if (c.lost) {
      const k = clamp(1 - c.lostT / 60, 0, 1); if (k <= 0) continue;
      draw(S.babyLost, x + b.hx, base - 7 * BABY.scale + (1 - k) * 2, 0.4 * (b.hx > 0 ? 1 : -1), BABY.scale, BABY.scale * 0.85, k);
      continue;
    }
    const sq = b.hy <= 0 ? 1.14 : 1 - Math.min(0.1, Math.abs(b.vy) * 0.03);       // écrasé au sol, étiré en l'air
    const by = base - 2 - 7 * BABY.scale - b.hy, bx = x + b.hx;
    draw(S.babies[b.c], bx, by, b.vx * 0.15, BABY.scale * sq, BABY.scale / sq);
    if (Math.sin(t * 1.3 + b.ph * 3) > 0.82) {   // « à l'aide ! »
      ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText('!', bx + 0.6, by - 9.4);
      ctx.fillStyle = '#fff3c4'; ctx.fillText('!', bx, by - 10);
    }
  }
  ctx.save();
  ctx.lineCap = 'round';
  // barreaux : droits sur le corps, puis courbés vers le sommet du dôme
  const open = c.got, mid = (CAGE.nb - 1) / 2, door = i => open && Math.abs(i - mid) <= 1;
  const bar = (i, col, lw, off) => {
    const u = i / (K.nb - 1), bx = x - hw + u * w + off;
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
    if (door(i)) {   // porte ouverte : barreaux du milieu écartés vers l'extérieur, en bas seulement
      const dx = (i - mid) * 6;
      if (i === mid) { ctx.moveTo(bx, rim + 1); ctx.lineTo(bx, rim + 4); }
      else { ctx.moveTo(bx, rim + 1); ctx.quadraticCurveTo(bx + dx * 1.6, (rim + base) / 2, bx + dx * 0.6, base - 1); }
    } else { ctx.moveTo(bx, base - 1); ctx.lineTo(bx, rim); }
    // partie dôme : du haut du corps jusqu'au pommeau
    ctx.moveTo(bx, rim); ctx.quadraticCurveTo(bx, apex + (rim - apex) * Math.abs(u - 0.5) * 0.9, x + off * 0.3, apex + 2);
    ctx.stroke();
  };
  for (let i = 0; i < K.nb; i++) bar(i, K.ironDark, 2.1, 0);
  for (let i = 0; i < K.nb; i++) bar(i, K.iron, 1.2, 0);
  for (let i = 0; i < K.nb; i++) if (!door(i)) bar(i, K.ironLight, 0.6, -0.5);   // reflet
  // bandeaux : bord du dôme et milieu du corps
  const band = (y, h) => {
    ctx.fillStyle = K.iron; ctx.strokeStyle = K.ironDark; ctx.lineWidth = 1;
    roundRect(x - hw - 1.5, y - h / 2, w + 3, h, h / 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = K.ironLight; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x - hw + 2, y - h / 2 + 1.1); ctx.lineTo(x + hw - 2, y - h / 2 + 1.1); ctx.stroke();
  };
  band(rim, 3.6);
  band(rim + K.body * 0.55, 2.4);
  // socle : plateau arrondi, liseré clair, petits pieds
  ctx.fillStyle = K.ironDark;
  for (const fx of [-hw + 4, hw - 4]) { roundRect(x + fx - 3, bot - 2, 6, 3, 1.5); ctx.fill(); }
  const g2 = ctx.createLinearGradient(0, base - 1, 0, bot);
  g2.addColorStop(0, '#6d5a45'); g2.addColorStop(1, '#3a2f24');
  ctx.fillStyle = g2; ctx.strokeStyle = K.ironDark; ctx.lineWidth = 1.2;
  roundRect(x - hw - 4, base - 1.5, w + 8, 6, 3); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,236,200,0.3)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x - hw - 1, base); ctx.lineTo(x + hw + 1, base); ctx.stroke();
  // pommeau et anneau d'accroche
  ctx.fillStyle = K.iron; ctx.strokeStyle = K.ironDark; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(x, apex + 1, 4.5, 2.6, 0, 0, 6.28); ctx.fill(); ctx.stroke();
  ctx.lineWidth = 2.2; ctx.strokeStyle = K.ironDark; ctx.beginPath(); ctx.arc(x, apex - 4.5, 3.6, 0, 6.28); ctx.stroke();
  ctx.lineWidth = 1.2; ctx.strokeStyle = K.iron; ctx.beginPath(); ctx.arc(x, apex - 4.5, 3.6, 0, 6.28); ctx.stroke();
  // cadenas doré sur la porte (tombé une fois la cage ouverte)
  if (!open) {
    const ly = rim + K.body * 0.55 + 5, sw = Math.sin(t * 3 + c.x) * 0.06;
    ctx.save(); ctx.translate(x, ly - 4); ctx.rotate(sw); ctx.translate(-x, -(ly - 4));
    ctx.strokeStyle = K.brassDark; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, ly - 1, 2.6, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = K.brass; ctx.strokeStyle = K.brassDark; ctx.lineWidth = 1;
    roundRect(x - 3.6, ly - 1, 7.2, 6, 1.4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = K.brassDark; ctx.beginPath(); ctx.arc(x, ly + 1.6, 0.9, 0, 6.28); ctx.fill(); ctx.fillRect(x - 0.4, ly + 1.6, 0.8, 2);
    ctx.fillStyle = 'rgba(255,245,200,0.55)'; ctx.fillRect(x - 2.8, ly - 0.2, 1.2, 3.5);
    ctx.restore();
  }
  ctx.restore();
}

// Seconde couche d'eau, au tout premier plan : ses propres vagues, plus lentes et plus amples, devant toute la scène
function drawWaterFront(L) {
  const Wt = L.water, v = G.view, x0 = G.cam.x - 20, x1 = G.cam.x + v.w + 20, yb = G.cam.y + v.h + 20, F = RISE.front;
  if (Wt.y + F.offset > yb) return;
  const t = G.frame / FPS;
  const sy = x => Wt.y + F.offset + Math.sin(x * 0.022 - t * 1.6 + 1.3) * 3.2 + Math.sin(x * 0.051 + t * 2.9) * 1.4;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x0, yb);
  for (let x = x0; x <= x1 + 6; x += 6) ctx.lineTo(x, sy(x));
  ctx.lineTo(x1 + 6, yb); ctx.closePath();
  // teinte bleue qui garde la luminosité de ce qui est dessous (mode « couleur »), puis un léger voile clair
  const gr = ctx.createLinearGradient(0, Wt.y, 0, Wt.y + 260);
  gr.addColorStop(0, F.tint); gr.addColorStop(1, F.tintDeep);
  ctx.globalCompositeOperation = 'color'; ctx.fillStyle = gr; ctx.fill();
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = F.sheen; ctx.fill();
  ctx.beginPath();
  for (let x = x0; x <= x1 + 6; x += 6) { const y = sy(x); x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  ctx.strokeStyle = F.line; ctx.lineWidth = 2.2; ctx.stroke();
  // écume légère sur la crête
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 6; i++) {
    const x = x0 + ((i * 131.7 - t * 11 * (i % 2 ? 1 : -1)) % (x1 - x0) + (x1 - x0)) % (x1 - x0);
    const a = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 2.3);
    if (a < 0.35) continue;
    ctx.globalAlpha = a; ctx.fillRect(x - 5, sy(x) - 1.5, 10, 1.4);
  }
  ctx.restore();
}
// HUD : jauge verticale à droite (hauteur de la grotte, eau, Zibal, portail) et alerte quand l'eau approche hors écran
function drawWaterHud(L, z, W, H) {
  const Wt = L.water, hz = G.view.hudZoom;
  const top = 52, bot = H - 14, x = W - 14, gy = y => top + clamp(y / L.h, 0, 1) * (bot - top);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(x - 4, top - 4, 8, bot - top + 8, 4); ctx.fill();
  const wy = gy(Wt.y);
  ctx.fillStyle = 'rgba(90,175,240,0.9)'; roundRect(x - 2.5, wy, 5, Math.max(0, bot - wy), 2.5); ctx.fill();
  ctx.fillStyle = G.door.open ? '#9be36a' : '#ffe9a8'; ctx.beginPath(); ctx.arc(x, gy(L.door.y), 3.5, 0, 6.28); ctx.fill();
  for (const f of L.fruits) if (!f.got) { ctx.fillStyle = '#ffd23c'; ctx.fillRect(x - 9, gy(f.y) - 1, 3, 2); }
  if (L.cages) for (const c of L.cages) if (!c.got && !c.lost) { ctx.fillStyle = BABY.colors[c.c][1]; ctx.fillRect(x - 10, gy(c.y) - 1.5, 4, 3); }
  ctx.fillStyle = S.fur || '#ff9900'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, gy(z.y), 4, 0, 6.28); ctx.fill(); ctx.stroke();
  // l'eau approche par le bas, hors de l'écran : bandeau bleu qui s'intensifie
  const sy = (Wt.y - G.cam.y) * G.view.zoom / hz;
  if (sy > H && Wt.t > RISE.delay) {
    const a = clamp(1 - (sy - H) / (260 * G.view.zoom / hz), 0, 1) * (0.55 + 0.15 * Math.sin(G.frame / 6));
    if (a > 0.02) {
      const g2 = ctx.createLinearGradient(0, H - 46, 0, H);
      g2.addColorStop(0, 'rgba(60,150,230,0)'); g2.addColorStop(1, 'rgba(60,150,230,' + a + ')');
      ctx.fillStyle = g2; ctx.fillRect(0, H - 46, W, 46);
    }
  }
}

const HEAD_OFFSET = Math.PI / 2;
const DEATH = { hop: -5.5, grav: 0.3, end: 100 };   // images à 40/s : saut immédiat puis chute
// Œil de profil dans le dessin de tête (mêmes coordonnées pour tous les coloris, les sprites étant recolorés).
const EYE = { x: -1.2, y: -4.85, rx: 4.6, ry: 2.35 };
const BLINK = { every: [100, 200], dur: 8, double: 0.25 };   // en images (40/s)
// Paupière de la couleur de la fourrure qui descend sur l'œil : k = 0 ouvert, 1 fermé.
function drawEyelid(x, y, rot, sc, k, fur) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
  ctx.beginPath(); ctx.ellipse(EYE.x, EYE.y, EYE.rx, EYE.ry, 0, 0, 6.29); ctx.clip();
  const top = EYE.y - EYE.ry - 0.5, edge = top + (EYE.ry * 2 + 1) * k;   // bord de la paupière
  ctx.fillStyle = fur; ctx.fillRect(EYE.x - EYE.rx - 1, top - 1, EYE.rx * 2 + 2, edge - top + 1);
  ctx.strokeStyle = 'rgba(90,40,0,0.7)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.moveTo(EYE.x - EYE.rx, edge); ctx.lineTo(EYE.x + EYE.rx, edge); ctx.stroke();
  ctx.restore();
}
function blinkAmount(z) {
  if (z.blinkIn === undefined) z.blinkIn = BLINK.every[0] + Math.random() * (BLINK.every[1] - BLINK.every[0]);
  if (z.blinkT > 0) {
    z.blinkT--;
    if (!z.blinkT) z.blinkIn = Math.random() < BLINK.double ? 6 : BLINK.every[0] + Math.random() * (BLINK.every[1] - BLINK.every[0]);
    return Math.sin(Math.PI * (BLINK.dur - z.blinkT) / BLINK.dur);
  }
  if (--z.blinkIn <= 0) z.blinkT = BLINK.dur;
  return 0;
}
// Zibal vu de face : la tête sans rotation (œil en haut), l'œil de profil recouvert de fourrure,
// et un œil centré dans le même style que l'original.
function drawFace(x, y, sc) {
  drawBody(S.head, x, y, 0, sc);
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  ctx.fillStyle = S.fur || '#ff9900';
  ctx.beginPath(); ctx.ellipse(-1.2, -4.85, 5.6, 2.9, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#9b9b9b'; ctx.beginPath(); ctx.ellipse(0.35, -0.9, 4.1, 4.7, 0, 0, 6.29); ctx.fill();   // ombre de l'œil
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(0, -1.2, 3.8, 4.4, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#111111'; ctx.beginPath(); ctx.ellipse(0, -1.0, 1.6, 2.2, 0, 0, 6.29); ctx.fill();     // pupille, regard vers nous
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0.55, -1.9, 0.6, 0, 6.29); ctx.fill();
  ctx.restore();
}
// Ombrage de Zibal : l'ombre interne est toujours du côté opposé à l'œil ; couleur = teinte du perso en plus foncé.
const SHADE = { offset: 2.6, blur: 1.5 };   // offset = profondeur de l'ombre vers l'œil
const shadeCv = document.createElement('canvas'), shadeCx = shadeCv.getContext('2d');
const maskCv = document.createElement('canvas'), maskCx = maskCv.getContext('2d');
const HAS_FILTER = 'filter' in shadeCx;
function drawBody(sp, x, y, rot, sc, alpha = 1, eyeDir = rot - HEAD_OFFSET) {
  const k = sp.s;                                  // on travaille à la résolution du sprite
  const R0 = Math.ceil(Math.hypot(sp.w, sp.h) * 0.5 * sc * k) + 12;
  const size = R0 * 2;
  if (shadeCv.width !== size) { shadeCv.width = shadeCv.height = maskCv.width = maskCv.height = size; }
  const body = (c, dx, dy) => {
    c.save(); c.translate(R0 + dx, R0 + dy); c.rotate(rot); c.scale(sc, sc);
    c.drawImage(sp.c, sp.x * k, sp.y * k); c.restore();
  };
  // croissant d'ombre = corps privé du corps décalé vers la lumière, flouté, puis recoupé au corps
  shadeCx.clearRect(0, 0, size, size);
  shadeCx.globalCompositeOperation = 'source-over';
  shadeCx.fillStyle = T.shade; shadeCx.fillRect(0, 0, size, size);
  // le corps décalé vers l'œil « éclaire » ce côté : l'ombre reste à l'opposé
  const ox = Math.cos(eyeDir) * SHADE.offset * k * sc, oy = Math.sin(eyeDir) * SHADE.offset * k * sc;
  shadeCx.globalCompositeOperation = 'destination-out';
  if (HAS_FILTER) shadeCx.filter = 'blur(' + (SHADE.blur * k * sc).toFixed(1) + 'px)';
  body(shadeCx, ox, oy);
  if (HAS_FILTER) shadeCx.filter = 'none';
  shadeCx.globalCompositeOperation = 'destination-in';
  body(shadeCx, 0, 0);
  shadeCx.globalCompositeOperation = 'source-over';
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.translate(x, y); ctx.scale(1 / k, 1 / k);
  ctx.save(); ctx.rotate(rot); ctx.scale(sc, sc); ctx.drawImage(sp.c, sp.x * k, sp.y * k); ctx.restore();
  ctx.drawImage(shadeCv, -R0, -R0);
  ctx.restore();
}
// ombre douce que le corps projette sur la base des pattes
// Patte qui va lâcher : le même dessin que les autres, orange d'origine sur le premier quart puis dégradé jusqu'au rouge vif au bout.
const nextCv = document.createElement('canvas'), nextCx = nextCv.getContext('2d');
function drawNextLeg(x, y, a, d) {
  const A0 = S.legNextA, B0 = S.legNextB, k = A0.s, sx = d / 10;
  const W = Math.max(2, Math.ceil(A0.w * sx * k)), H = Math.ceil(A0.h * k);
  if (nextCv.width < W || nextCv.height < H) { nextCv.width = Math.max(nextCv.width, W); nextCv.height = Math.max(nextCv.height, H); }
  nextCx.clearRect(0, 0, nextCv.width, nextCv.height);
  nextCx.globalCompositeOperation = 'source-over';
  nextCx.drawImage(B0.c, 0, 0, W, H);                       // rouge…
  nextCx.globalCompositeOperation = 'destination-in';       // …qui apparaît progressivement le long du fil
  const g = nextCx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.25, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); // orange 0-25 %, puis dégradé jusqu'au rouge à 100 %
  nextCx.fillStyle = g; nextCx.fillRect(0, 0, W, H);
  nextCx.globalCompositeOperation = 'destination-over';     // orange foncé dessous
  nextCx.drawImage(S.leg.c, 0, 0, W, H);                   // même orange que les autres pattes
  nextCx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(1 / k, 1 / k);
  ctx.drawImage(nextCv, 0, 0, W, H, A0.x * sx * k, A0.y * k, W, H);
  ctx.restore();
}
// (dessinée uniquement sur les bases des pattes, jamais sur le décor)
const castCv = document.createElement('canvas'), castCx = castCv.getContext('2d');
function drawLegBasesShaded(sp, x, y, angles) {
  const k = sp.s, R0 = Math.ceil(Math.hypot(sp.w, sp.h) * k) + 4, size = R0 * 2;
  if (castCv.width !== size) castCv.width = castCv.height = size;
  castCx.clearRect(0, 0, size, size);
  castCx.globalCompositeOperation = 'source-over';
  for (const a of angles) { castCx.save(); castCx.translate(R0, R0); castCx.rotate(a); castCx.drawImage(sp.c, sp.x * k, sp.y * k); castCx.restore(); }
  castCx.globalCompositeOperation = 'source-atop';
  const c = T.castShade, R1 = 13.5 * k;
  const g = castCx.createRadialGradient(R0, R0 + k, 4 * k, R0, R0 + k, R1);
  g.addColorStop(0, 'rgba(' + c + ',0.85)'); g.addColorStop(0.55, 'rgba(' + c + ',0.45)'); g.addColorStop(1, 'rgba(' + c + ',0)');
  castCx.fillStyle = g; castCx.fillRect(0, 0, size, size);
  castCx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(x, y); ctx.scale(1 / k, 1 / k); ctx.drawImage(castCv, -R0, -R0); ctx.restore();
} // dans le SWF l'œil est dessiné en haut de la tête

const PORTAL_R = 31;
function drawPortal(x, y) {
  const f = G.door.frame;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, PORTAL_R, 0, 6.28); ctx.clip();
  draw(S.portal[f], x, y);
  ctx.restore();
  if (!G.door.open) {
    // petit halo pour qu'on repère la sortie
    ctx.strokeStyle = 'rgba(255,240,180,' + (0.25 + 0.15 * Math.sin(G.frame / 10)) + ')';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 33, 0, 6.28); ctx.stroke();
  }
}

const HUD_BTN = { r: 15, pad: 10 };
const TEST_BTNS = true;   // boutons de test « caméra libre » et « invincible » (false pour les masquer)
function drawHud() {
  const v = G.view, k = v.dpr * v.hudZoom;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const W = canvas.width / k;
  const L = G.level, z = G.zibal;
  // bloc haut-gauche : fruits, puis barres de vie / bouclier (demi-hauteur), chrono à droite du bloc
  let x = 10;
  for (const f of L.fruits) { draw(S.fruits[f.type], x + 8, 15, 0, 0.32, 0.32, f.got ? 1 : 0.28); x += 18; }
  if (L.cages) {   // bébés sauvés / bébés à sauver
    // petit essaim de bébés de toutes les couleurs, qui se trémoussent
    for (const [dx, dy, sc, ci, i] of HUD_SWARM) {
      const bob = Math.sin(G.frame / 7 + i * 1.9) * 1.2, tilt = Math.sin(G.frame / 11 + i) * 0.18;
      draw(S.babies[ci % S.babies.length], x + 18 + dx, 16 + dy + bob, tilt, sc);
    }
    ctx.font = 'bold 14px "Trebuchet MS", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const txt = babiesSaved(L) + ' / ' + L.babyTotal;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(txt, x + 41, 17.5);
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(txt, x + 40, 16.5); ctx.textBaseline = 'alphabetic';
    x += 44 + ctx.measureText(txt).width;
  }
  const bar = (y, val, sp) => {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(10, y, 108, 10, 4); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(14, y + 2, 100 * Math.max(0, val) / 100, 6); ctx.clip();
    draw(sp, 14, y + 2.5, 0, 1, 0.5);
    ctx.restore();
  };
  let yB = 28;
  bar(yB, z.life, S.bar); yB += 13;
  if (z.shield > 0) { bar(yB, z.shield, S.barGrey); yB += 13; }   // bouclier : même barre que la vie, en gris
  if (L.water || (L.falls && L.falls.length)) {   // eau (qui monte ou bassins) : respiration (bleue) et séchage (bleu pâle), seulement quand elles servent
    const icon = (y, drop) => {
      ctx.fillStyle = drop ? 'rgba(190,230,255,0.95)' : 'rgba(120,200,255,0.95)'; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath();
      if (drop) { ctx.moveTo(126, y - 1); ctx.quadraticCurveTo(130.5, y + 4.5, 126, y + 8.5); ctx.quadraticCurveTo(121.5, y + 4.5, 126, y - 1); }
      else ctx.arc(126, y + 5, 3.6, 0, 6.28);
      ctx.fill(); ctx.stroke();
    };
    if (z.breath < 100) { bar(yB, z.breath, S.barBreath); icon(yB, false); yB += 13; }
    if (z.wet > 0) { bar(yB, z.wet, S.barWet); icon(yB, true); yB += 13; }
  }
  // effets en cours : aile du papillon + secondes restantes
  let yI = yB + 9;
  for (const [tm, wing, col] of [[z.invul, 0, '#ffd23c'], [z.magnet, 5, BFLY.magnet.color]]) {
    if (!(tm > 0)) continue;
    if (S.kbf) draw(S.kbf.wings[wing], 21, yI + 6, 0, 0.7, 0.7);
    ctx.fillStyle = col; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(tm / FPS) + ' s', 33, yI); ctx.textBaseline = 'alphabetic';
    yI += 20;
  }
  // chrono MM:SS:ccc
  {
    const ms = Math.floor((G.run && G.run.timeMs) || 0), mm = Math.floor(ms / 60000), ss = Math.floor(ms / 1000) % 60, cc = ms % 1000;
    const txt = String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0') + ':' + String(cc).padStart(3, '0');
    const tx = Math.max(x, 118) + 12;
    ctx.font = 'bold 14px ui-monospace, Menlo, Consolas, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(tx - 6, 6, tw + 12, 20, 6); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(txt, tx, 16.5); ctx.textBaseline = 'alphabetic';
  }
  // flèche discrète vers le portail ouvert quand il est hors de l'écran ; plus petites et colorées vers les cages
  if (!z.win) {
    const Hh = canvas.height / k;
    if (L.cages) for (const c of L.cages) if (!c.got && !c.lost) edgeArrow(c.x, c.y, W, Hh, BABY.colors[c.c][1], 0.62);
    if (FRUIT_ARROWS.on) for (const f of L.fruits) if (!f.got) edgeArrow(f.x, f.y, W, Hh, FRUIT_ARROWS.colors[f.type % FRUIT_ARROWS.colors.length], FRUIT_ARROWS.size);   // fruits hors champ, à la couleur du fruit
    if (G.door.open) edgeArrow(L.door.x, L.door.y, W, Hh, '#ffe9a8', 1);
  }
  if (L.water) drawWaterHud(L, z, W, canvas.height / k);
  // boutons
  const bx = W - HUD_BTN.pad - HUD_BTN.r;
  hudBtn(bx, 22, '≡'); hudBtn(bx - 38, 22, '↺'); hudBtn(bx - 76, 22, '⤓');
  if (TEST_BTNS && !(G.run && G.run.defi)) {   // outils de test : caméra libre et invincible (allumés = fond doré) — [Frutiparc] pas dans le défi du jour
    hudBtn(bx - 124, 22, '◎', G.freeCam); hudBtn(bx - 162, 22, '∞', G.god);
    const tags = [G.freeCam && TR('zibal.test.camera', 'Caméra libre : flèches / ZQSD ou glisser'), G.god && TR('zibal.test.invincible', 'Invincible')].filter(Boolean);
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'right';
    tags.forEach((t, i) => { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(t, bx - 104, 52 + i * 14); ctx.fillStyle = '#ffe9a8'; ctx.fillText(t, bx - 105, 51 + i * 14); });
  }
  if (G.msg && G.msgT > 0) {
    ctx.globalAlpha = Math.min(1, G.msgT / 12);
    ctx.font = 'bold 18px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(G.msg, W / 2 + 1, 61);
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(G.msg, W / 2, 60);
    ctx.globalAlpha = 1;
  }
}
// petites flèches colorées vers les fruits hors de l'écran, comme pour les cages de bébés (une couleur par fruit : pêche, banane, vert, violet)
const FRUIT_ARROWS = { on: true, size: 0.62, colors: ['#ff9a6a', '#ffd84a', '#8fd65a', '#b77ce0'] };
// flèche au bord de l'écran, dans la direction d'un point du monde hors champ
function edgeArrow(wx, wy, W, H, color, size) {
  const v2 = G.view, hz = v2.hudZoom;
  const px = (wx - G.cam.x) * v2.zoom / hz, py = (wy - G.cam.y) * v2.zoom / hz, m = 34 * (0.7 + 0.3 * size);
  if (px >= -10 && py >= -10 && px <= W + 10 && py <= H + 10) return;
  const cx = W / 2, cy = H / 2, a = Math.atan2(py - cy, px - cx);
  // point sur le bord intérieur du cadre (marge m), dans la direction de la cible
  const tx = Math.cos(a), ty = Math.sin(a);
  const sx = tx ? ((tx > 0 ? W - m : m) - cx) / tx : Infinity, sy = ty ? ((ty > 0 ? H - m : m) - cy) / ty : Infinity;
  const t = Math.min(sx, sy), ax = cx + tx * t, ay = cy + ty * t;
  const pulse = 0.55 + 0.25 * Math.sin(G.frame / 8 + wx * 0.01);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(a); ctx.scale(size, size); ctx.globalAlpha = pulse;
  ctx.fillStyle = color; ctx.strokeStyle = 'rgba(40,25,0,0.6)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -8); ctx.lineTo(-2, 0); ctx.lineTo(-6, 8); ctx.closePath();
  ctx.stroke(); ctx.fill(); ctx.restore();
}
function hudBtn(x, y, t, on) {
  ctx.fillStyle = on ? 'rgba(255,200,60,0.9)' : 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(x, y, HUD_BTN.r, 0, 6.28); ctx.fill();
  ctx.fillStyle = on ? '#3a2a08' : '#ffe9a8'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y + 1); ctx.textBaseline = 'alphabetic';
}
function hudHit(px, py) {
  const v = G.view, W = canvas.width / (v.dpr * v.hudZoom);
  const x = px / v.hudZoom, y = py / v.hudZoom;
  const bx = W - HUD_BTN.pad - HUD_BTN.r;
  if (Math.hypot(x - bx, y - 22) < 19) return 'menu';
  if (Math.hypot(x - (bx - 38), y - 22) < 19) return 'restart';
  if (Math.hypot(x - (bx - 76), y - 22) < 19) return 'release';
  if (G.run && G.run.defi) return null;   // [Frutiparc] pas d'outils de test dans le défi du jour
  if (TEST_BTNS && Math.hypot(x - (bx - 124), y - 22) < 19) return 'freecam';
  if (TEST_BTNS && Math.hypot(x - (bx - 162), y - 22) < 19) return 'god';
  return null;
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

// ------------------------------------------------------------------ entrées
function toWorld(px, py) { return { x: G.cam.x + px / G.view.zoom, y: G.cam.y + py / G.view.zoom }; }
let lastPointer = { x: 0, y: 0 };
canvas.addEventListener('pointermove', e => {
  if (G.camDrag && G.freeCam && (e.buttons || e.pointerType === 'touch')) {
    G.cam.x -= (e.offsetX - G.camDrag.x) / G.view.zoom; G.cam.y -= (e.offsetY - G.camDrag.y) / G.view.zoom;
    G.camDrag = { x: e.offsetX, y: e.offsetY };
  }
  lastPointer = { x: e.offsetX, y: e.offsetY };
});
window.addEventListener('pointerup', () => { G.camDrag = null; });
G.keys = new Set();
window.addEventListener('keyup', e => G.keys.delete(e.key.toLowerCase()));
// le canvas doit pouvoir reprendre le clavier : preventDefault() bloquerait sinon le focus,
// et Espace / R / Échap ne marcheraient plus après un clic hors du jeu (page intégrée dans un cadre).
canvas.tabIndex = 0;
canvas.style.outline = 'none';
canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { window.focus(); canvas.focus({ preventScroll: true }); } catch (err) {}
  lastPointer = { x: e.offsetX, y: e.offsetY };
  if (G.mode !== 'play') return;
  const h = hudHit(e.offsetX, e.offsetY);
  if (h === 'menu') return openMenu();
  if (h === 'restart') return startLevel();
  if (h === 'release') { G.wantRelease = true; return; }
  if (h === 'freecam') { G.freeCam = !G.freeCam; return; }
  if (h === 'god') { G.god = !G.god; return; }
  if (G.freeCam) { G.camDrag = { x: e.offsetX, y: e.offsetY }; return; }   // caméra libre : on glisse pour se déplacer
  const w = toWorld(e.offsetX, e.offsetY); G.aim = w;
  if (e.button === 2) { G.wantSticky = true; return; }   // clic droit : fil collant
  G.wantShoot = true;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  G.keys.add(e.key.toLowerCase());
  if (G.freeCam && e.key.startsWith('Arrow')) e.preventDefault();
  if (G.mode !== 'play') return;
  if (e.key === 'r' || e.key === 'R') startLevel();
  if (e.key === 'Escape') openMenu();
  if (e.key === ' ') { G.wantRelease = true; e.preventDefault(); }
});

// ------------------------------------------------------------------ écran / boucle
let sizeKey = '';
const CAM_GEN = 1.25;   // recul de la caméra dans les grottes générées (+25 % de champ)
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  sizeKey = window.innerWidth + 'x' + window.innerHeight + '@' + dpr;
  if (window.innerWidth < 2 || window.innerHeight < 2) return;   // cadre pas encore dimensionné : on réessaiera
  // écran fixe en 4:3 (600 × 450 unités du monde), le plus grand possible dans la fenêtre
  const VW = 600, VH = 450;
  let w = window.innerWidth, h = Math.round(w * VH / VW);
  if (h > window.innerHeight) { h = window.innerHeight; w = Math.round(h * VW / VH); }
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  // grottes générées / eau qui monte : caméra reculée (on voit CAM_GEN fois plus large) ; niveaux d'origine inchangés
  const f = G.run && isGenLike(G.run.kind) ? CAM_GEN : 1;
  const zoom = w / (VW * f);
  G.view = { w: VW * f, h: VH * f, zoom, dpr, hudZoom: clamp(w / 640, 0.75, 2) };
}
window.addEventListener('resize', resize);
const saveNow = () => { if (G.mode === 'play' && G.run && isGenLike(G.run.kind)) saveProgress(); };
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

let acc = 0, last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  try { frame(now); } catch (err) { showFatal(err); }
}
function frame(now) {
  // la taille du cadre peut changer sans événement « resize » (pages intégrées comme itch.io) : on vérifie à chaque image
  if (sizeKey !== window.innerWidth + 'x' + window.innerHeight + '@' + Math.min(window.devicePixelRatio || 1, 2) || !canvas.width) resize();
  const dt = Math.min(now - last, 250);
  acc += dt; last = now;
  // chrono général de la partie (classement à niveau égal) : tourne pendant tout le jeu, morts comprises ; pause au menu
  if (G.run && G.run.defi) {
    // [Frutiparc] Le défi du jour se chronomètre à l'HORLOGE RÉELLE, du premier instant de jeu au
    // dernier portail : chargements, menu et onglet caché compris. C'est ce temps-là que le serveur
    // peut recouper avec sa propre horloge.
    if (G.run.t0 == null && G.mode === 'play') { G.run.t0 = now; if (HOTE.depart) { try { HOTE.depart(G.run); } catch (e) {} } }
    if (G.run.t0 != null && !G.run.fini) G.run.timeMs = now - G.run.t0;
  } else if (G.mode === 'play' && G.run) {
    G.run.timeMs = (G.run.timeMs || 0) + dt;
    if (isGenLike(G.run.kind) && (G.saveT = (G.saveT || 0) + dt) > 5000) { G.saveT = 0; saveProgress(); }
  }
  while (acc >= STEP) {
    if (G.mode === 'play') G.aim = toWorld(lastPointer.x, lastPointer.y);
    update(); acc -= STEP;
  }
  render();
}

// une erreur ne doit jamais laisser un écran noir : on l'affiche avec un bouton pour recharger
let fatalShown = false;
function showFatal(err) {
  console.error(err);
  if (fatalShown) return; fatalShown = true;
  const msg = String((err && (err.message || (err.reason && err.reason.message))) || err || 'erreur inconnue').replace(/[<>&]/g, '');
  ui.innerHTML = '<div class="card"><h1>Zibal <span>2</span></h1><p class="note">' + TR('zibal.erreur', 'Oups, un problème est survenu.') + '</p>'
    + '<p style="font-size:13px;opacity:.8">' + msg + '</p><div class="btns"><button id="reload">' + TR('zibal.recharger', 'Recharger') + '</button></div></div>';
  ui.style.display = 'flex';
  document.getElementById('reload').onclick = () => location.reload();
}
window.addEventListener('error', e => showFatal(e.error || e.message));
window.addEventListener('unhandledrejection', e => showFatal(e.reason));

// ------------------------------------------------------------------ menu
function saveProgress() {
  if (G.run.defi) return;   // [Frutiparc] le défi du jour ne se reprend pas, et n'écrase pas la partie libre
  if (G.run.kind === 'classic') store.set('classic', Math.max(store.get('classic', 0), G.run.n));
  else store.set(G.run.kind, { seed: G.run.seed, n: G.run.n, status: G.run.status, timeMs: G.run.timeMs || 0, saved: G.run.saved || 0 });
}
function nextLevelOrEnd() {
  // [Frutiparc] la fin du défi du jour : l'hôte affiche le temps et l'envoie
  if (HOTE.grotteFinie && HOTE.grotteFinie(G.run) === true) { G.mode = 'menu'; return; }
  if (G.run.kind === 'classic' && G.run.n >= A.caves.length) {
    G.mode = 'menu'; openMenu('Bravo ! Les 8 grottes de Zibal 1 sont terminées. Les grottes générées t\'attendent.');
    return;
  }
  startLevel();
}
function openMenu(note) {
  if (G.mode === 'play' && G.run && isGenLike(G.run.kind)) saveProgress();   // le chrono ne doit jamais reculer
  G.mode = 'menu';
  if (HOTE.menu) { HOTE.menu(note); return; }   // [Frutiparc] le menu de la page du parc (le défi du jour y est)
  const best = store.get('classic', 0), gen = store.get('gen', null), rise = store.get('rise', null), sky = store.get('sky', null);
  ui.innerHTML = `
    <div class="card">
      <img class="logo" src="${'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tinted(A.head, (CHARS[G.charId] || CHARS.orange).hue).svg)}" alt="">
      <h1>Zibal <span>2</span></h1>
      ${note ? `<p class="note">${note}</p>` : ''}
      ${CFG.presentation ? '' : `<p>${Object.keys(CHARS).length > 1 ? 'Choisis ta boule de poils, lance ses 4 pattes' : 'Lance tes 4 pattes'} sur les parois et balance-toi jusqu'à la sortie.<br>
      Ramasse tous les fruits, ne cogne pas trop fort, et ne réveille pas les monstres.</p>`}
      ${Object.keys(CHARS).length < 2 ? '' : `<div class="chars">${Object.keys(CHARS).map(id => `
        <button class="char${id === G.charId ? ' sel' : ''}" data-c="${id}" aria-pressed="${id === G.charId}">
          <img src="${'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tinted(A.head, CHARS[id].hue).svg)}" alt="">
          <b>${CHARS[id].name}</b><small>${CHARS[id].blurb}</small>
        </button>`).join('')}
      </div>`}
      <div class="btns">
        ${CFG.presentation ? '' : `<button data-a="classic">Grottes de Zibal 1<small>${Math.min(best, A.caves.length)} / ${A.caves.length} terminées</small></button>`}
        ${CFG.presentation ? `<button data-a="gen">Jouer</button><button data-a="rise">Eau qui monte<small>${rise ? 'reprendre au n° ' + (rise.n + 1) : 'grimpe avant d\'être rattrapé'}</small></button>` : `<button data-a="gen">Grottes générées<small>${gen ? 'reprendre au n° ' + (gen.n + 1) : 'une nouvelle grotte à chaque niveau'}</small></button>`}
        <button data-a="sky">Grands espaces<small>${sky ? 'reprendre au n° ' + (sky.n + 1) : 'des îles flottantes dans le vide'}</small></button>
      </div>
      <div class="row">
        <label>Graine <input id="seed" value="${gen ? gen.seed : Math.floor(Math.random() * 1e6)}" inputmode="numeric"></label>
        <button class="small" data-a="newgen">Nouvelle partie générée</button>
        ${CFG.presentation ? '<button class="small" data-a="newrise">Nouvelle partie « Eau qui monte »</button>' : ''}
        <button class="small" data-a="newsky">Nouvelle partie « Grands espaces »</button>
      </div>
      <p class="help">Clic / tap : lancer la patte la plus ancienne vers le viseur · Espace : lâcher Zibal · R : recommencer · Échap : menu</p>
    </div>`;
  ui.style.display = 'flex';
  ui.querySelectorAll('button[data-c]').forEach(b => b.onclick = () => {
    G.charId = b.dataset.c; store.set('char', G.charId);
    ui.querySelectorAll('button[data-c]').forEach(o => { o.classList.toggle('sel', o === b); o.setAttribute('aria-pressed', o === b); });
    ui.querySelector('.logo').src = b.querySelector('img').src;
  });
  ui.querySelectorAll('button[data-a]').forEach(b => b.onclick = () => {
    const a = b.dataset.a;
    const seedIn = parseInt(document.getElementById('seed').value, 10) || 1;
    if (a === 'classic') G.run = { kind: 'classic', n: Math.min(best, A.caves.length - 1) };
    if (a === 'gen') G.run = gen ? { kind: 'gen', seed: gen.seed, n: gen.n, status: gen.status, timeMs: gen.timeMs || 0 } : { kind: 'gen', seed: seedIn, n: 0, timeMs: 0 };
    if (a === 'newgen') G.run = { kind: 'gen', seed: seedIn, n: 0, timeMs: 0 };
    if (a === 'rise') G.run = rise ? { kind: 'rise', seed: rise.seed, n: rise.n, status: rise.status, timeMs: rise.timeMs || 0, saved: rise.saved || 0 } : { kind: 'rise', seed: seedIn, n: 0, timeMs: 0 };
    if (a === 'newrise') G.run = { kind: 'rise', seed: seedIn, n: 0, timeMs: 0 };
    if (a === 'sky') G.run = sky ? { kind: 'sky', seed: sky.seed, n: sky.n, status: sky.status, timeMs: sky.timeMs || 0 } : { kind: 'sky', seed: seedIn, n: 0, timeMs: 0 };
    if (a === 'newsky') G.run = { kind: 'sky', seed: seedIn, n: 0, timeMs: 0 };
    ui.style.display = 'none';
    try { canvas.focus({ preventScroll: true }); } catch (err) {}
    startLevel();
  });
}

// ------------------------------------------------------------------ démarrage
(async function boot() {
  ui.innerHTML = '<div class="card"><h1>Zibal <span>2</span></h1><p>' + TR('zibal.chargement', 'Chargement…') + '</p></div>';
  ui.style.display = 'flex';
  resize();
  const one = a => sprite(a), many = l => Promise.all(l.map(sprite));
  const charSprites = async (hue, nx) => ({
    head: await one(tinted(A.head, hue)), leg: await one(tinted(A.leg, hue)), legBase: await one(tinted(A.legBase, hue)),
    legNextA: await one(tinted(A.leg, nx[0][0], nx[0][1], nx[0][2])), legNextB: await one(tinted(A.leg, nx[1][0], nx[1][1], nx[1][2])),
    debris: await many(A.debris.map(d => tinted(d, hue))),
  });
  S = {
    seed: await one(A.seed), bar: await one(A.bar), barGrey: await one(tinted(A.bar, 0, 0, 0.02)), barBreath: await one(tinted(A.bar, 205, 0.95, 0.04)), barWet: await one(tinted(A.bar, 195, 0.45, 0.16)), monsterSleep: await one(A.monsterSleep),
    fruits: await many(A.fruits), monsterAwake: await many(A.monsterAwake), portal: await many(A.portal),
    chars: {},
  };
  for (const id in CHARS) S.chars[id] = await charSprites(CHARS[id].hue, CHARS[id].legNext);
  S.props = {};
  for (const k in A.props) S.props[k] = await one(A.props[k]);
  if (A.kbutterfly) S.kbf = {
    wings: await many(A.kbutterfly.wings), body: await one(A.kbutterfly.body),
    sparkles: await many(A.kbutterfly.sparkles), layout: A.kbutterfly.layout,
  };
  S.islands = await many(A.islands);   // plateformes vectorielles
  S.babies = await many(BABY.colors.map(([hue]) => tinted(A.head, hue, BABY.sat, BABY.light)));
  S.babyLost = await one(tinted(A.head, 30, 0.04, 0.12));   // bébé noyé : gris
  if (A.poulpi) S.poulpi = await many(A.poulpi);
  if (A.snails) { S.snails = []; for (const o of A.snails) { const parts = []; for (const p of o.parts) parts.push({ sp: await one(p.sp), m: p.m }); S.snails.push({ parts, foot: o.foot }); } }
  if (A.kalugaParts) { S.kalugaParts = {}; for (const k in A.kalugaParts) S.kalugaParts[k] = await one(A.kalugaParts[k]); }
  if (A.fishPoulpi) S.fish = await Promise.all(FISH_HUES.map(([hue, sm, la]) => many(A.fishPoulpi.map(a =>
    hue == null ? a : Object.assign({}, a, { svg: tintSvg(a.svg, hue, sm, la, 185, 230, 0.2) })))));
  G.charId = store.get('char', 'orange');
  if (!CHARS[G.charId]) G.charId = 'orange';
  for (const id in S.chars) {
    const h = S.chars[id].head, c = h.c.getContext('2d').getImageData(Math.round((0 - h.x) * h.s), Math.round((3 - h.y) * h.s), 1, 1).data;
    S.chars[id].fur = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }
  Object.assign(S, S.chars[G.charId]);
  // accès de débogage depuis la console — [Frutiparc] sur un poste local seulement
  if (HOTE.local || !window.ZIBAL_HOTE) window.ZIBAL = { G, S, CHARS, get T() { return T; }, startLevel, generatedLevel, populate, rng, hurt };
  // [Frutiparc] Les commandes remises à la page du parc : lancer une partie, reprendre celle en cours.
  if (HOTE.pret) HOTE.pret({
    demarrer(run) {
      if (run.defi) { G.god = false; G.freeCam = false; G.camDrag = null; }   // le défi se joue sans outils de test
      G.run = run; ui.style.display = 'none';
      try { canvas.focus({ preventScroll: true }); } catch (err) {}
      return startLevel();
    },
    reprendre() {
      if (!G.run || !G.level || !G.zibal) return false;
      ui.style.display = 'none'; G.mode = 'play';
      try { canvas.focus({ preventScroll: true }); } catch (err) {}
      return true;
    },
    quitter() { G.run = null; G.mode = 'menu'; },
    partie: () => G.run,
    sauvegardes: () => ({ gen: store.get('gen', null), rise: store.get('rise', null), sky: store.get('sky', null) }),
    tete: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(A.head.svg),
    ui, canvas,
  });
  // [Frutiparc] Les paramètres d'adresse de l'auteur (?dark, ?magnet, ?gen=…) : sur un poste local seulement.
  const q = new URLSearchParams(HOTE.local || !window.ZIBAL_HOTE ? location.search : '');
  if (q.has('dark')) G.forceDark = true;
  if (q.has('magnet')) G.forceMagnet = true;
  if (q.has('stamina')) G.forceStamina = true;
  if (q.has('falls')) G.forceFalls = true;
  if (q.has('poulpi')) G.forcePoulpi = true;   // test : Poulpi dans un lagon de chaque grotte qui en a   // test : plus de cascades (jusqu'à 4 par grotte, dès qu'un bassin s'y prête)   // test : papillon vert dans chaque grotte   // test : papillon Lila dans chaque grotte à fruits   // test : toutes les grottes générées sont sombres
  if (q.has('char') && CHARS[q.get('char')]) G.charId = q.get('char');
  if (q.has('rise') && CFG.presentation) { G.run = { kind: 'rise', seed: +q.get('rise') || 1, n: +(q.get('n') || 0), timeMs: 0 }; ui.style.display = 'none'; await startLevel(); }
  else if (q.has('sky')) { G.run = { kind: 'sky', seed: +q.get('sky') || 1, n: +(q.get('n') || 0), timeMs: 0 }; ui.style.display = 'none'; await startLevel(); }
  else if (q.has('gen')) { G.run = { kind: 'gen', seed: +q.get('gen') || 1, n: +(q.get('n') || 0) }; ui.style.display = 'none'; await startLevel(); }
  else if (q.has('cave') && !CFG.presentation) { G.run = { kind: 'classic', n: +q.get('cave') || 0 }; ui.style.display = 'none'; await startLevel(); }
  else openMenu();
  requestAnimationFrame(loop);
})().catch(showFatal);
})();

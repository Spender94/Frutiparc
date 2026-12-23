'use strict';
/* ==========================================================================
   Mini-moteur Flash (sous-ensemble utilisé par costo.swf)
   - formes vectorielles (aplats, dégradés, bitmap), textes statiques
   - timelines de sprites (PlaceObject2 précalculés), labels, scripts de frame
   - profondeurs Flash : timeline = depth-16384, script = depth >= 0
   - transformations _x/_y/_xscale/_yscale/_rotation/_width/_height
   ========================================================================== */
const STAGE_W = 600, STAGE_H = 500, FPS = 24;
const TL_OFFSET = -16384;

/* ---------- maths matrices [a,b,c,d,tx,ty] ---------- */
function mmul(p, c) { // p * c (c appliqué en premier)
  return [
    p[0] * c[0] + p[2] * c[1], p[1] * c[0] + p[3] * c[1],
    p[0] * c[2] + p[2] * c[3], p[1] * c[2] + p[3] * c[3],
    p[0] * c[4] + p[2] * c[5] + p[4], p[1] * c[4] + p[3] * c[5] + p[5]
  ];
}
function minv(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
function tlMatrix(m) { return [m[0], m[1], m[2], m[3], m[4] / 20, m[5] / 20]; }
function bboxTransform(b, m) { // b = [xmin,xmax,ymin,ymax]
  if (!b) return null;
  const pts = [[b[0], b[2]], [b[1], b[2]], [b[0], b[3]], [b[1], b[3]]];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5];
    if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
  }
  return [x0, x1, y0, y1];
}
function bboxUnion(a, b) {
  if (!a) return b; if (!b) return a;
  return [Math.min(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])];
}
const twip = v => v; // (Flash arrondit au twip ; inutile ici et source de dérive à haute fréquence)

/* ---------- transformations de couleur ---------- */
// cx = [rm,gm,bm,am, ra,ga,ba,aa]  (multiplicateurs en fraction, additions en 0..255)
function cxFromTL(c) {
  if (!c) return null;
  const [m, a] = c;
  return [m[0] / 256, m[1] / 256, m[2] / 256, m[3] / 256, a[0], a[1], a[2], a[3]];
}
function cxMul(p, c) { // c appliqué d'abord, puis p
  if (!p) return c; if (!c) return p;
  return [c[0] * p[0], c[1] * p[1], c[2] * p[2], c[3] * p[3],
    c[4] * p[0] + p[4], c[5] * p[1] + p[5], c[6] * p[2] + p[6], c[7] * p[3] + p[7]];
}
const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;
function colStr(c, cx) {
  let r = c[0], g = c[1], b = c[2], a = c[3];
  if (cx) {
    r = clamp255(r * cx[0] + cx[4]); g = clamp255(g * cx[1] + cx[5]);
    b = clamp255(b * cx[2] + cx[6]); a = clamp255(a * cx[3] + cx[7]);
  }
  return `rgba(${r | 0},${g | 0},${b | 0},${(a / 255).toFixed(4)})`;
}

/* ---------- compilation des caractères ---------- */
const IMAGES = {};
const shapeCache = {};
function compileShape(id) {
  if (shapeCache[id]) return shapeCache[id];
  const s = LIB.shapes[id];
  if (!s) return null;
  const draws = s.d.map(d => {
    const path = new Path2D(d.p);
    if (d.l) return { line: d.l, path };
    const f = d.f, o = { fill: f, path };
    if (d.clip) o.clip = new Path2D(d.clip);
    if (f.t !== 0) {
      const M = f.t >= 0x40
        ? [f.m[0] / 20, f.m[1] / 20, f.m[2] / 20, f.m[3] / 20, f.m[4] / 20, f.m[5] / 20]
        : [f.m[0], f.m[1], f.m[2], f.m[3], f.m[4] / 20, f.m[5] / 20];
      const inv = minv(M);
      if (inv) {
        o.M = M; o.ipath = new Path2D();
        o.ipath.addPath(path, new DOMMatrix(inv));
      }
    }
    return o;
  });
  return (shapeCache[id] = { b: s.b, draws });
}
const glyphCache = {};
function glyphPath(fontId, gi) {
  const k = fontId + ':' + gi;
  if (!glyphCache[k]) glyphCache[k] = new Path2D(LIB.fonts[fontId].g[gi]);
  return glyphCache[k];
}
const gradCache = new Map();
function gradientFor(ctx, f, cx) {
  const key = f.g.join() + '|' + f.t + '|' + (cx ? cx.join() : '');
  let g = gradCache.get(key);
  if (g) return g;
  g = f.t === 0x10 ? ctx.createLinearGradient(-819.2, 0, 819.2, 0)
    : ctx.createRadialGradient(0, 0, 0, 0, 0, 819.2);
  for (const st of f.g) g.addColorStop(st[0] / 255, colStr(st.slice(1), cx));
  if (gradCache.size > 400) gradCache.clear();
  gradCache.set(key, g);
  return g;
}
const patCache = {};

/* ---------- objets d'affichage ---------- */
let SERIAL = 1e6;
class DisplayObject {
  constructor(charId) {
    this.charId = charId;
    this.m = [1, 0, 0, 1, 0, 0];
    this.cx = null;
    this.parent = null;
    this.depth = 0;
    this._name = null;
    this.serial = 0;
    this.scripted = false;
    this.removed = false;
    this._visible = true;
  }
  get _x() { return this.m[4]; }
  set _x(v) { this.m[4] = twip(v); this.scripted = true; }
  get _y() { return this.m[5]; }
  set _y(v) { this.m[5] = twip(v); this.scripted = true; }
  _decomp() {
    const [a, b, c, d] = this.m;
    const sx = Math.hypot(a, b);
    let sy = Math.hypot(c, d);
    if (a * d - b * c < 0) sy = -sy;
    return { sx, sy, rot: Math.atan2(b, a) };
  }
  _comp(p) {
    const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
    this.m[0] = cs * p.sx; this.m[1] = sn * p.sx;
    this.m[2] = -sn * p.sy; this.m[3] = cs * p.sy;
    this.scripted = true;
  }
  get _rotation() { return Math.atan2(this.m[1], this.m[0]) * 180 / Math.PI; }
  set _rotation(v) {
    v = ((v % 360) + 540) % 360 - 180; // normalisation Flash -180..180
    const p = this._decomp(); p.rot = v * Math.PI / 180; this._comp(p);
  }
  get _xscale() { return this._decomp().sx * 100; }
  set _xscale(v) { const p = this._decomp(); p.sx = v / 100; this._comp(p); }
  get _yscale() { return this._decomp().sy * 100; }
  set _yscale(v) { const p = this._decomp(); p.sy = v / 100; this._comp(p); }
  get _height() { const b = bboxTransform(this.localBounds(), this.m); return b ? b[3] - b[2] : 0; }
  set _height(v) {
    const lb = this.localBounds(); if (!lb) return;
    const h = lb[3] - lb[2]; if (!h) return;
    const p = this._decomp(); p.sy = (p.sy < 0 ? -1 : 1) * v / h; this._comp(p);
  }
  get _width() { const b = bboxTransform(this.localBounds(), this.m); return b ? b[1] - b[0] : 0; }
  set _width(v) {
    const lb = this.localBounds(); if (!lb) return;
    const w = lb[1] - lb[0]; if (!w) return;
    const p = this._decomp(); p.sx = v / w; this._comp(p);
  }
  get _parent() { return this.parent; }
  localBounds() { return null; }
  render() { }
}

class ShapeObj extends DisplayObject {
  localBounds() { const s = LIB.shapes[this.charId]; return s ? s.b : null; }
  render(ctx, M, cx, view) {
    const sh = compileShape(this.charId); if (!sh) return;
    drawShape(ctx, sh, M, cx, view);
  }
}
function drawShape(ctx, sh, M, cx, view) {
  const k = view.k;
  ctx.setTransform(M[0] * k, M[1] * k, M[2] * k, M[3] * k, M[4] * k + view.ox, M[5] * k + view.oy);
  const scale = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) * k || 1;
  for (const d of sh.draws) {
    if (d.line) {
      ctx.strokeStyle = colStr(d.line.c, cx);
      ctx.lineWidth = Math.max(d.line.w / 20, 1 / scale);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(d.path);
      continue;
    }
    const f = d.fill;
    if (d.clip) { // pupille ajoutée : découpée à la forme du blanc de l'œil
      ctx.save(); ctx.clip(d.clip, 'evenodd'); ctx.fillStyle = colStr(f.c, cx); ctx.fill(d.path, 'evenodd'); ctx.restore(); continue;
    }
    if (f.t === 0) { ctx.fillStyle = colStr(f.c, cx); ctx.fill(d.path, 'evenodd'); continue; }
    if (!d.M) continue;
    ctx.save();
    ctx.transform(d.M[0], d.M[1], d.M[2], d.M[3], d.M[4], d.M[5]);
    if (f.t >= 0x40) {
      const img = IMAGES[f.b];
      if (img) {
        if (!patCache[f.b]) patCache[f.b] = ctx.createPattern(img, 'no-repeat');
        ctx.fillStyle = patCache[f.b];
        ctx.imageSmoothingEnabled = !(f.t & 2);
        ctx.fill(d.ipath, 'evenodd');
      }
    } else {
      ctx.fillStyle = gradientFor(ctx, f, cx);
      ctx.fill(d.ipath, 'evenodd');
    }
    ctx.restore();
  }
}

class TextObj extends DisplayObject {
  localBounds() { const t = LIB.texts[this.charId]; return bboxTransform(t.b, tlMatrix(t.m)); }
  render(ctx, M, cx, view) {
    const t = LIB.texts[this.charId];
    const TM = mmul(M, tlMatrix(t.m)), k = view.k;
    for (const r of t.r) {
      ctx.fillStyle = colStr(r.c, cx);
      const s = r.h / 1024;
      for (const [gi, x] of r.g) {
        const G = mmul(TM, [s, 0, 0, s, x, r.y]);
        ctx.setTransform(G[0] * k, G[1] * k, G[2] * k, G[3] * k, G[4] * k + view.ox, G[5] * k + view.oy);
        ctx.fill(glyphPath(r.font, gi));
      }
    }
  }
}

// Champ texte dynamique (police système, comme dans le Player d'origine : pas de contours embarqués)
class EditTextObj extends DisplayObject {
  localBounds() { return LIB.edittexts[this.charId].b; }
  value() {
    const e = LIB.edittexts[this.charId];
    let o = this.parent;
    const parts = e.var.split('.');
    for (let i = 0; i < parts.length && o != null; i++) {
      const p = parts[i];
      o = p === '_parent' ? o.parent : (p === 'main' && o.isRoot ? o.main : o[p]);
    }
    return o == null ? '' : String(o);
  }
  render(ctx, M, cx, view) {
    const e = LIB.edittexts[this.charId];
    const txt = e.var ? this.value() : (e.text || '');
    if (!txt) return;
    const k = view.k, F = LIB.fonts[e.font];
    const al = e.align || 0;
    // police embarquée avec métriques : rendu vectoriel exact
    if (F && F.adv && F.g.length) {
      const idx = [...txt].map(ch => F.codes.indexOf(ch.charCodeAt(0)));
      if (idx.some(i => i >= 0)) { // caractères absents de la police : non dessinés, comme dans Flash
        const s = e.h / 1024; // unités police -> px
        let w = 0; const pos = [];
        for (const i of idx) { pos.push(w); w += i >= 0 ? F.adv[i] * s : e.h * 0.3; }
        const x0 = al === 2 ? e.b[1] - 2 - w : al === 1 ? (e.b[0] + e.b[1] - w) / 2 : e.b[0] + 2;
        const base = e.b[2] + 2 + (F.asc || 900) * s;
        ctx.fillStyle = colStr(e.c, cx);
        const gs = e.h / 51.2;
        idx.forEach((gi, n) => {
          if (gi < 0 || !F.g[gi]) return;
          const G = mmul(M, [gs, 0, 0, gs, x0 + pos[n], base]);
          ctx.setTransform(G[0] * k, G[1] * k, G[2] * k, G[3] * k, G[4] * k + view.ox, G[5] * k + view.oy);
          ctx.fill(glyphPath(e.font, gi));
        });
        return;
      }
    }
    ctx.setTransform(M[0] * k, M[1] * k, M[2] * k, M[3] * k, M[4] * k + view.ox, M[5] * k + view.oy);
    ctx.fillStyle = colStr(e.c, cx);
    ctx.font = `${e.h}px Verdana,sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = al === 2 ? 'right' : al === 1 ? 'center' : 'left';
    const x = al === 2 ? e.b[1] - 2 : al === 1 ? (e.b[0] + e.b[1]) / 2 : e.b[0] + 2;
    ctx.fillText(txt, x, e.b[2] + 2);
  }
}

class ButtonObj extends DisplayObject {
  constructor(charId) { super(charId); this.state = 1; this.onRelease = null; }
  recs(stateMask) { return LIB.buttons[this.charId].filter(r => r.states & stateMask); }
  localBounds() {
    let b = null;
    for (const r of this.recs(8)) b = bboxUnion(b, bboxTransform(charBounds(r.id), tlMatrix(r.m)));
    return b;
  }
  hit(x, y, W) { // W = matrice monde (coordonnées de la scène)
    for (const r of this.recs(8)) {
      const RM = mmul(W, tlMatrix(r.m)), inv = minv(RM); if (!inv) continue;
      const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
      const sh = LIB.shapes[r.id] && compileShape(r.id);
      if (sh) { for (const d of sh.draws) if (d.fill && HIT_CTX.isPointInPath(d.path, lx, ly, 'evenodd')) return true; continue; }
      const b = charBounds(r.id);
      if (b && lx >= b[0] && lx <= b[1] && ly >= b[2] && ly <= b[3]) return true;
    }
    return false;
  }
  render(ctx, M, cx, view) {
    this.worldM = M;
    for (const r of this.recs(this.state)) {
      const o = createChar(r.id);
      o.render(ctx, mmul(M, tlMatrix(r.m)), cx, view);
    }
  }
}
const HIT_CTX = document.createElement('canvas').getContext('2d');
function charBounds(id) {
  if (LIB.shapes[id]) return LIB.shapes[id].b;
  if (LIB.texts[id]) { const t = LIB.texts[id]; return bboxTransform(t.b, tlMatrix(t.m)); }
  return null;
}

class MovieClip extends DisplayObject {
  constructor(charId) {
    super(charId);
    this.def = charId != null ? (charId === 'root' ? LIB.root : charId === 'root2' ? LIB.root2 : LIB.sprites[charId]) : null;
    this.frame = -1;
    this.playing = true;
    this.children = new Map();
    this.totalFrames = this.def ? this.def.frames.length : 1;
  }
  get _currentframe() { return this.frame + 1; }
  stop() { this.playing = false; }
  play() { this.playing = true; }
  gotoAndStop(f) { this.playing = false; this._goto(f); }
  gotoAndPlay(f) { this.playing = true; this._goto(f); }
  _goto(f) {
    if (typeof f === 'string') { f = this.def.labels[f]; if (f == null) return; }
    else f = f - 1;
    this.gotoFrame(f);
  }
  gotoFrame(f) { // 0-based, exécute le script de frame
    if (!this.def) return;
    f = Math.max(0, Math.min(this.totalFrames - 1, f));
    this.frame = f;
    this.applyFrame(f);
    runFrameScript(this);
  }
  init() { if (this.def) this.gotoFrame(0); }
  tick() {
    if (this.removed) return;
    if (this.playing && this.def && this.totalFrames > 1) {
      const n = this.frame + 1 >= this.totalFrames ? 0 : this.frame + 1;
      this.gotoFrame(n);
    }
    for (const c of [...this.children.values()]) if (c instanceof MovieClip && !c.removed) c.tick();
  }
  applyFrame(f) {
    const state = this.def.frames[f];
    const want = new Map();
    for (const o of state) want.set(o.depth + TL_OFFSET, o);
    for (const [d, c] of [...this.children]) {
      if (d >= 0) continue;
      const o = want.get(d);
      if (!o || o.s !== c.serial) this.removeChildAt(d);
    }
    for (const [d, o] of want) {
      let c = this.children.get(d);
      if (c) {
        if (!c.scripted) c.m = tlMatrix(o.m);
        c.cx = cxFromTL(o.cx);
        if (c instanceof ShapeObj) c.charId = o.id;
      } else {
        c = createChar(o.id);
        c.serial = o.s;
        c.m = tlMatrix(o.m);
        c.cx = cxFromTL(o.cx);
        this.addChildAt(c, d, o.name);
      }
    }
  }
  addChildAt(c, d, name) {
    if (this.children.has(d)) this.removeChildAt(d);
    c.parent = this; c.depth = d; c._name = name || null;
    this.children.set(d, c);
    if (name) this[name] = c;
    if (c instanceof MovieClip) c.init();
    return c;
  }
  removeChildAt(d) {
    const c = this.children.get(d); if (!c) return;
    c.removed = true;
    this.children.delete(d);
    if (c._name && this[c._name] === c) delete this[c._name];
  }
  attachMovie(linkage, name, depth) {
    const id = LIB.exports[linkage]; if (id == null) return null;
    return this.addChildAt(createChar(id), depth, name);
  }
  createEmptyMovieClip(name, depth) { return this.addChildAt(new MovieClip(null), depth, name); }
  removeMovieClip() { if (this.parent && this.depth >= 0) this.parent.removeChildAt(this.depth); }
  localBounds() {
    let b = null;
    for (const c of this.children.values()) b = bboxUnion(b, bboxTransform(c.localBounds(), c.m));
    return b;
  }
  render(ctx, M, cx, view) {
    const keys = [...this.children.keys()].sort((a, b) => a - b);
    // interpolation entre deux images de la timeline (rendu plus fluide que 24 i/s)
    let next = null;
    if (view.frac > 0 && this.playing && this.def && this.frame + 1 < this.totalFrames) next = this.def.frames[this.frame + 1];
    for (const d of keys) {
      const c = this.children.get(d);
      if (!c._visible) continue;
      let m = c.m, ccx = c.cx;
      if (next && d < 0 && !c.scripted) {
        const o = next.find(o => o.depth + TL_OFFSET === d);
        if (o && o.s === c.serial) {
          const t = view.frac, nm = tlMatrix(o.m);
          m = m.map((v, i) => v + (nm[i] - v) * t);
          const ncx = cxFromTL(o.cx);
          if (ccx || ncx) {
            const A = ccx || [1, 1, 1, 1, 0, 0, 0, 0], B = ncx || [1, 1, 1, 1, 0, 0, 0, 0];
            ccx = A.map((v, i) => v + (B[i] - v) * t);
          }
        }
      }
      c.render(ctx, mmul(M, m), cxMul(cx, ccx), view);
    }
  }
}

function createChar(id) {
  if (LIB.sprites[id]) return new MovieClip(id);
  if (LIB.shapes[id]) return new ShapeObj(id);
  if (LIB.texts[id]) return new TextObj(id);
  if (LIB.edittexts[id]) return new EditTextObj(id);
  if (LIB.buttons[id]) return new ButtonObj(id);
  return new DisplayObject(id);
}

/* ---------- scripts de frame des sprites (transcrits du bytecode AS1) ---------- */
const FRAME_SCRIPTS = {
  15: { 5: mc => mc.stop() },                         // splash2
  18: { 36: mc => mc.stop() },                        // splash
  26: { 35: mc => mc.removeMovieClip() },             // sang
  29: { 0: mc => mc.stop(), 44: mc => mc.removeMovieClip() },
  34: { 0: mc => mc.stop() },                         // yeux
  48: { 0: mc => mc.stop() },                         // tapis
  60: { 7: mc => mc.stop(), 19: mc => mc.removeMovieClip(), 25: mc => mc.gotoFrame(7) }, // note
  108: {                                              // scoreAnim
    0: mc => mc.stop(),
    8: mc => { mc.compt = 30; },
    10: mc => {
      mc.compt -= mc._parent._parent.tickTmod;
      if (mc.compt > 0) { mc.playing = true; mc.gotoFrame(mc.frame - 1); }
    }
  }
};
let EXTRA_SCRIPTS = {}; // root / main, fournis par le jeu
function runFrameScript(mc) {
  const t = EXTRA_SCRIPTS[mc.charId] || FRAME_SCRIPTS[mc.charId];
  const fn = t && t[mc.frame];
  if (fn) fn(mc);
}

/* ---------- audio ---------- */
const SFX = {
  ctx: null, buffers: {},
  async load(sounds) {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    await Promise.all(Object.entries(sounds).map(async ([name, b64]) => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      try {
        this.buffers[name] = await new Promise((res, rej) => this.ctx.decodeAudioData(bin.buffer, res, rej));
      } catch (e) { console.warn('son', name, e); }
    }));
  },
  unlock() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); },
  play(name) {
    const b = this.buffers[name]; if (!b || !this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.master); s.start();
  },
  setMuted(m) { if (this.master) this.master.gain.value = m ? 0 : 1; }
};

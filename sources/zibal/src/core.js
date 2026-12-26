// Zibal — LE jeu : le lecteur de scénarios du SWF et ses scripts, portés ligne à ligne.
//
// Ce fichier ne dessine rien et ne touche pas à la page : il tient la liste d'affichage (les clips,
// leurs images, leurs positions) et exécute l'ActionScript d'origine. src/game.js le dessine et lui
// passe le clavier et la souris. Il se charge aussi sous Node (tests).
//
// D'où viennent les scripts : sources/zibal/NOTES.md. Les noms (init, main, moveBase, updateCorde,
// tir, checkCol, monsterMove…) et les variables sont ceux du jeu.
(function (g, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique(require('./assets.js'));
  else g.ZibalCore = fabrique(g.ZIBAL_ASSETS);
})(typeof self !== 'undefined' ? self : this, function (A) {
  'use strict';

  const PI = Math.PI;
  const L = A.liaisons;
  // Le film tourne à 24 images/s : c'est le pas de ses SCÉNARIOS (intro, portail, monstres, menu).
  // Les règles, elles, sont écrites pour n'importe quelle cadence — chaque vitesse y est multipliée
  // par `tmod`, le temps réellement écoulé. On les fait donc tourner à 60 pas/s : mêmes trajectoires,
  // affichage plus fluide. (NOTES.md : « Cadence ».)
  const R = { W: A.l, H: A.h, IMAGE_MS: 1000 / A.cadence, PAS_MS: 1000 / 60, SHIFT: 16, ESPACE: 32, GAUCHE: 37, HAUT: 38, DROITE: 39, BAS: 40 };
  R.K = R.PAS_MS / R.IMAGE_MS;                       // ce que vaut un pas, en images du film (0,4)

  // ---------- matrices ----------
  const IDENT = [1, 0, 0, 1, 0, 0];
  const mul = (P, E) => [P[0] * E[0] + P[2] * E[1], P[1] * E[0] + P[3] * E[1], P[0] * E[2] + P[2] * E[3], P[1] * E[2] + P[3] * E[3],
    P[0] * E[4] + P[2] * E[5] + P[4], P[1] * E[4] + P[3] * E[5] + P[5]];
  function inverse(m) {
    const det = m[0] * m[3] - m[1] * m[2];
    if (!det) return null;
    return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
  }
  const twip = (v) => Math.round(v * 20) / 20;       // Flash range les positions en vingtièmes de pixel
  const ATTACHE = 100000;                             // les clips attachés par script passent au-dessus du scénario
  const num = (v) => (typeof v === 'number' && v === v ? v : 0);   // Flash 6 : undefined vaut 0 dans un calcul

  // ---------- le point est-il dans le dessin ? (hitTest(x, y, true)) ----------
  // Chaque aplat d'une forme est un chemin « M L Q Z » rempli en pair-impair : on compte les arêtes
  // qu'une demi-droite horizontale croise. Les arêtes sont rangées par bandes de hauteur, pour
  // n'en lire que quelques-unes par point (un décor en compte des milliers).
  const BANDE = 24;
  const RE_CMD = /([MLQZ])([^MLQZ]*)/g;
  function aretes(d) {
    const out = []; let x = 0, y = 0, sx = 0, sy = 0, ouvert = false, m;
    const fermer = () => { if (ouvert && (x !== sx || y !== sy)) out.push([x, y, null, null, sx, sy]); ouvert = false; };
    RE_CMD.lastIndex = 0;
    while ((m = RE_CMD.exec(d))) {
      const v = m[2].trim() ? m[2].trim().split(/[ ,]+/).map(Number) : [];
      if (m[1] === 'M') { fermer(); x = sx = v[0]; y = sy = v[1]; ouvert = true; }
      else if (m[1] === 'L') { for (let i = 0; i + 1 < v.length; i += 2) { out.push([x, y, null, null, v[i], v[i + 1]]); x = v[i]; y = v[i + 1]; } }
      else if (m[1] === 'Q') { for (let i = 0; i + 3 < v.length; i += 4) { out.push([x, y, v[i], v[i + 1], v[i + 2], v[i + 3]]); x = v[i + 2]; y = v[i + 3]; } }
      else { fermer(); x = sx; y = sy; }
    }
    fermer();
    return out;
  }
  function indexer(f) {
    if (f.ix) return f.ix;
    f.ix = [];
    for (const op of f.ops) {
      if (!op.f || op.m) continue;
      const bandes = new Map(); let y0 = Infinity, y1 = -Infinity, x1 = -Infinity;
      for (const s of aretes(op.d)) {
        const lo = Math.min(s[1], s[5], s[2] === null ? s[1] : s[3]), hi = Math.max(s[1], s[5], s[2] === null ? s[1] : s[3]);
        if (lo < y0) y0 = lo; if (hi > y1) y1 = hi;
        x1 = Math.max(x1, s[0], s[4], s[2] === null ? s[0] : s[2]);
        for (let b = Math.floor(lo / BANDE); b <= Math.floor(hi / BANDE); b++) { if (!bandes.has(b)) bandes.set(b, []); bandes.get(b).push(s); }
      }
      f.ix.push({ bandes, y0, y1, x1 });
    }
    return f.ix;
  }
  function dansForme(f, x, y) {
    y += 1.234567e-6;                                 // jamais pile sur un sommet (ils sont au centième)
    for (const o of indexer(f)) {
      if (y < o.y0 || y > o.y1 || x > o.x1) continue;
      const segs = o.bandes.get(Math.floor(y / BANDE));
      if (!segs) continue;
      let n = 0;
      for (const s of segs) {
        if (s[2] === null) {
          if ((s[1] > y) !== (s[5] > y) && s[0] + (y - s[1]) / (s[5] - s[1]) * (s[4] - s[0]) > x) n++;
          continue;
        }
        const a = s[1] - 2 * s[3] + s[5], b = 2 * (s[3] - s[1]), c = s[1] - y;
        const en = (t) => { if (t >= 0 && t < 1) { const u = 1 - t; if (u * u * s[0] + 2 * u * t * s[2] + t * t * s[4] > x) n++; } };
        if (Math.abs(a) < 1e-12) { if (b) en(-c / b); continue; }
        const disc = b * b - 4 * a * c;
        if (disc < 0) continue;
        const r = Math.sqrt(disc);
        en((-b + r) / (2 * a)); if (r) en((-b - r) / (2 * a));
      }
      if (n & 1) return true;
    }
    return false;
  }

  // « Remplacer le caractère » d'une profondeur (un placement qui déplace ET nomme un caractère) : le
  // nouveau garde la matrice et les couleurs de l'ancien, s'il n'apporte pas les siennes. C'est ainsi
  // que le film change de dessin d'une image à l'autre (les titres du menu, les fruits, la gueule du rôdeur).
  function remplace(op, cur) {
    const o = Object.assign({}, op);
    if (!op.m && cur.m) o.m = cur.m.slice();
    if (op.cx === undefined && cur.cx) o.cx = cur.cx;
    return o;
  }

  // ---------- un clip ----------
  // Ses champs internes commencent par « _ » ; `v` porte les variables que l'ActionScript lui pose
  // (mc.id, mc.vitx, mc.dodo…), pour qu'elles ne se confondent pas avec eux.
  class MC {
    constructor(st, id, parent, cle, nom) {
      this._st = st; this._id = id; this._parent = parent; this._cle = cle; this.name = nom || null;
      this._def = A.clips[id] || { n: 1, lab: {}, f: [[]] };
      this.kids = new Map();
      this.frame = 0; this.playing = true; this.removed = false;
      this.m = IDENT.slice(); this.cx = null; this.k = 0; this.visible = true; this.alpha = 100;
      this._scripted = false; this.tl = false; this._dec = null; this.masque = null;
      this.v = {};
    }
    _debut() { this._appliquer(this._def.f[0]); this.frame = 1; this._st.file.push([this, 1]); }

    // --- scénario ---
    _poser(op) {
      const estClip = !!A.clips[op.c];
      const noeud = estClip ? new MC(this._st, op.c, this, op.p, op.n) : { c: op.c, feuille: true, name: op.n || null, visible: true, survol: false };
      noeud.m = op.m ? op.m.slice() : IDENT.slice(); noeud.cx = op.cx || null; noeud.k = op.k || 0; noeud.tl = true; noeud.c = op.c;
      if (op.r !== undefined) noeud.r = op.r;
      this.kids.set(op.p, noeud);
      if (estClip) { noeud._debut(); if (op.dep) noeud._aller(op.dep); }
      return noeud;
    }
    _oter(cle) {
      const n = this.kids.get(cle);
      if (!n) return;
      this.kids.delete(cle);
      if (!n.feuille) n._detruire(); else n.removed = true;
    }
    _detruire() { this.removed = true; for (const n of this.kids.values()) { if (!n.feuille) n._detruire(); else n.removed = true; } this.kids.clear(); }
    _appliquer(ops) {
      for (const op of ops) {
        if (op.x !== undefined) { const n = this.kids.get(op.x); if (n && n.tl) this._oter(op.x); continue; }
        const cur = this.kids.get(op.p);
        if (op.mv && cur && op.c === undefined) {
          if (op.m && !cur._scripted) cur.m = op.m.slice();
          if (op.cx !== undefined) cur.cx = op.cx;
          if (op.r !== undefined) cur.r = op.r;
        } else if (op.c !== undefined) {
          const o = op.mv && cur ? remplace(op, cur) : op;
          if (cur) this._oter(op.p);
          this._poser(o);
        }
      }
    }
    // la liste d'affichage qu'aurait l'image f, sans rien créer
    _plan(f) {
      const plan = new Map();
      for (let i = 0; i < f; i++) {
        for (const op of this._def.f[i]) {
          if (op.x !== undefined) { plan.delete(op.x); continue; }
          const cur = plan.get(op.p);
          if (op.mv && cur && op.c === undefined) {
            const n = Object.assign({}, cur); if (op.m) n.m = op.m; if (op.cx !== undefined) n.cx = op.cx; if (op.r !== undefined) n.r = op.r; plan.set(op.p, n);
          } else if (op.c !== undefined) plan.set(op.p, op.mv && cur ? remplace(op, cur) : op);
        }
      }
      return plan;
    }
    _aller(f) {
      f = Math.max(1, Math.min(this._def.n, f));
      if (f === this.frame) return;
      if (f === this.frame + 1) this._appliquer(this._def.f[f - 1]);
      else {
        const plan = this._plan(f);
        for (const [cle, n] of [...this.kids]) {
          if (!n.tl) continue;
          const p = plan.get(cle);
          if (p && p.c === n.c) { if (p.m && !n._scripted) n.m = p.m.slice(); n.cx = p.cx || null; if (p.r !== undefined) n.r = p.r; plan.delete(cle); }
          else this._oter(cle);
        }
        for (const p of plan.values()) this._poser(p);
      }
      this.frame = f;
      this._st.file.push([this, f]);
    }
    _avancer() { this._aller(this.frame >= this._def.n ? 1 : this.frame + 1); }
    _image(l) { if (typeof l === 'number') return l; const f = this._def.lab[l]; return f === undefined ? this.frame : f; }

    // --- l'ActionScript d'un clip ---
    play() { this.playing = true; }
    stop() { this.playing = false; }
    gotoAndPlay(l) { this.playing = true; this._aller(this._image(l)); }
    gotoAndStop(l) { this.playing = false; this._aller(this._image(l)); }
    ch(nom) { let r; for (const n of this.kids.values()) if (n.name === nom) r = n; return r; }
    attachMovie(liaison, nom, profondeur) {
      if (L[liaison] === undefined) return undefined;       // nom de liaison inconnu : Flash ne fait rien
      const cle = ATTACHE + profondeur;
      if (this.kids.has(cle)) this._oter(cle);
      const mc = new MC(this._st, L[liaison], this, cle, nom);
      this.kids.set(cle, mc);
      mc._debut();
      return mc;
    }
    createEmptyMovieClip(nom, profondeur) {
      const cle = ATTACHE + profondeur;
      if (this.kids.has(cle)) this._oter(cle);
      const mc = new MC(this._st, -1, this, cle, nom);
      this.kids.set(cle, mc);
      mc.frame = 1;
      return mc;
    }
    removeMovieClip() {
      if (this.removed) return;
      if (this._parent && this._parent.kids.get(this._cle) === this) this._parent.kids.delete(this._cle);
      this._detruire();
    }
    setMask(mc) { this.masque = mc; }

    // --- position, échelle, rotation ---
    _decompose() {
      if (!this._dec) {
        const m = this.m;
        this._dec = { sx: Math.sqrt(m[0] * m[0] + m[1] * m[1]), sy: Math.sqrt(m[2] * m[2] + m[3] * m[3]),
          rot: m[1] === 0 && m[0] >= 0 ? 0 : Math.atan2(m[1], m[0]) * 180 / PI };
      }
      return this._dec;
    }
    _recompose() {
      const t = this._dec, a = t.rot * PI / 180, s = Math.sin(a), c = Math.cos(a);
      this.m[0] = t.sx * c; this.m[1] = t.sx * s; this.m[2] = -t.sy * s; this.m[3] = t.sy * c;
      this._scripted = true;
    }
    get _x() { return this.m[4]; }
    set _x(v) { if (v === v && v !== Infinity && v !== -Infinity) { this.m[4] = twip(v); this._scripted = true; } }
    get _y() { return this.m[5]; }
    set _y(v) { if (v === v && v !== Infinity && v !== -Infinity) { this.m[5] = twip(v); this._scripted = true; } }
    get _xscale() { return this._decompose().sx * 100; }
    set _xscale(v) { if (v === v) { this._decompose().sx = v / 100; this._recompose(); } }
    get _yscale() { return this._decompose().sy * 100; }
    set _yscale(v) { if (v === v) { this._decompose().sy = v / 100; this._recompose(); } }
    get _rotation() { return this._decompose().rot; }
    set _rotation(v) {
      if (v !== v) return;
      v = v % 360; if (v > 180) v -= 360; else if (v < -180) v += 360;
      this._decompose().rot = v; this._recompose();
    }
    get _width() { const b = this.bornes('parent'); return b ? b[2] - b[0] : 0; }
    get _height() { const b = this.bornes('parent'); return b ? b[3] - b[1] : 0; }
    set _height(v) {
      if (v !== v) return;
      const b = this.bornes('soi');
      if (!b || b[3] - b[1] <= 0) return;
      this._decompose().sy = v / (b[3] - b[1]); this._recompose();
    }
    set _width(v) {
      if (v !== v) return;
      const b = this.bornes('soi');
      if (!b || b[2] - b[0] <= 0) return;
      this._decompose().sx = v / (b[2] - b[0]); this._recompose();
    }
    get _alpha() { return this.alpha; }
    set _alpha(v) { if (v === v) this.alpha = v; }

    // --- bornes et contacts ---
    monde() { let M = this.m, p = this._parent; while (p) { M = mul(p.m, M); p = p._parent; } return M; }
    bornes(repere) {
      const acc = [Infinity, Infinity, -Infinity, -Infinity];
      const M = repere === 'scene' ? this.monde() : repere === 'parent' ? this.m : IDENT;
      bornesDe(this, M, acc);
      return acc[0] === Infinity ? null : acc;
    }
    // hitTest(clip) : les deux rectangles se touchent-ils ?
    hitTest(autre) {
      if (!autre || autre.removed || this.removed) return false;
      const a = this.bornes('scene'), b = autre.bornes('scene');
      return !!(a && b && a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]);
    }
    // hitTest(x, y, forme) : un point de la scène ; forme = vrai, dans le dessin ; faux, dans son rectangle
    hitTestPoint(x, y, forme) {
      if (this.removed) return false;
      if (!forme) { const b = this.bornes('scene'); return !!(b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]); }
      return pointDans(this, this.monde(), x, y);
    }
    localToGlobal(p) { const M = this.monde(); const x = M[0] * p.x + M[2] * p.y + M[4], y = M[1] * p.x + M[3] * p.y + M[5]; p.x = x; p.y = y; }
    globalToLocal(p) { const M = inverse(this.monde()); if (!M) return; const x = M[0] * p.x + M[2] * p.y + M[4], y = M[1] * p.x + M[3] * p.y + M[5]; p.x = x; p.y = y; }
  }

  const cleForme = (n) => (n.r !== undefined ? n.c + '_' + n.r : n.c);
  function rectDe(n) {
    const f = A.formes[cleForme(n)];
    if (f) return f;
    const ch = A.champs[n.c];
    if (ch) return { b: [ch.r[0], ch.r[1], ch.r[0] + ch.r[2], ch.r[1] + ch.r[3]] };
    const bt = A.boutons[n.c];
    if (bt) { const rec = bt.rec.find((r) => r.e & 1) || bt.rec[0]; const ff = rec && A.formes[rec.c]; if (ff) return ff; }
    return null;
  }
  function bornesDe(mc, M, acc) {
    for (const n of mc.kids.values()) {
      const MM = mul(M, n.m);
      if (!n.feuille) { bornesDe(n, MM, acc); continue; }
      const r = rectDe(n);
      if (!r) continue;
      const Mf = r.m ? mul(MM, r.m) : MM, b = r.b;
      for (let i = 0; i < 4; i++) {
        const px = i & 1 ? b[2] : b[0], py = i & 2 ? b[3] : b[1];
        const X = Mf[0] * px + Mf[2] * py + Mf[4], Y = Mf[1] * px + Mf[3] * py + Mf[5];
        if (X < acc[0]) acc[0] = X; if (Y < acc[1]) acc[1] = Y; if (X > acc[2]) acc[2] = X; if (Y > acc[3]) acc[3] = Y;
      }
    }
  }
  function pointDans(mc, M, x, y) {
    for (const n of mc.kids.values()) {
      const MM = mul(M, n.m);
      if (!n.feuille) { if (pointDans(n, MM, x, y)) return true; continue; }
      const f = A.formes[cleForme(n)];
      if (!f || f.texte) continue;
      const inv = inverse(MM);
      if (!inv) continue;
      const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
      if (lx < f.b[0] || lx > f.b[2] || ly < f.b[1] || ly > f.b[3]) continue;
      if (dansForme(f, lx, ly)) return true;
    }
    return false;
  }

  // ---------- la scène ----------
  // options : { niveauMax, hasard(), surProgres(niveauMax), surDebut({ mode, niveau }),
  //             surFin({ mode: 'challenge', niveaux, temps, detail } | { mode: 'entrainement', niveau, victoire, temps }),
  //             menuOrigine, zapper, meilleursTemps, surQuitter(),
  //             temps: [ms | null × niveaux], rangs: [{ rang, sur } | null × niveaux], surGrille() }
  // LE MENU DU PARC a deux écrans : l'ACCUEIL (« Challenge », « Entraînement ») et la GRILLE de l'entraînement,
  // une case par niveau ouvert, avec le meilleur temps du joueur et son rang parmi les autres (`temps`,
  // `rangs` : donnés par la page, qui les tient du serveur). Le Challenge part sur un décompte 3, 2, 1.
  // LES DEUX MODES (ajoutés au jeu d'origine, qui n'avait que « Jouer ») :
  //   · CHALLENGE : on part du premier niveau et les niveaux s'enchaînent sans repasser par le menu ; la
  //     partie s'arrête à la première mort (ou au bout du dernier niveau). Elle vaut le nombre de niveaux
  //     franchis, puis le temps mis à les franchir (le chrono du jeu, cumulé).
  //   · ENTRAÎNEMENT : un niveau au choix parmi ceux déjà atteints en Challenge (`niveauMax`), chronométré.
  // `menuOrigine` rend le menu du SWF (« Jouer », « Quitter », et avec `zapper` / `meilleursTemps` ses autres entrées).
  function creerScene(options) {
    const o = options || {};
    const st = { time: 0, reste: 0, file: [], touches: new Set(), enJeu: false, o, hasard: o.hasard || Math.random, g: null, main: null };
    st.reglage = reglagePropre(o.touches);            // { gauche: 'ArrowLeft', … } : la touche de chaque action
    st.root = new MC(st, 0, null, 0, null);
    st.root._debut();
    vider(st);
    return st;
  }
  function vider(st) {
    let garde = 0;
    while (st.file.length) {
      const [mc, f] = st.file.shift();
      if (mc.removed || mc.frame !== f) continue;
      const s = SCRIPTS[mc._id];
      if (s && s[f]) s[f].call(mc, st);
      if (++garde > 100000) throw new Error('boucle de scripts');
    }
  }
  function collecter(mc, liste) {
    liste.push(mc);
    const cles = [...mc.kids.keys()].sort((a, b) => a - b);
    for (const c of cles) { const n = mc.kids.get(c); if (!n.feuille) collecter(n, liste); }
    return liste;
  }
  // une image du film : toutes les têtes de lecture avancent, puis les scripts de l'image s'exécutent
  function image(st) {
    for (const mc of collecter(st.root, [])) if (!mc.removed && mc.playing && mc._def.n > 1) mc._avancer();
    vider(st);
  }
  // un pas du jeu (1/60 s) : le film avance à sa cadence, les règles à chaque pas
  function pas(st) {
    st.time += R.PAS_MS;
    st.reste += R.PAS_MS;
    while (st.reste >= R.IMAGE_MS - 1e-9) { st.reste -= R.IMAGE_MS; image(st); }
    if (st.enJeu) {
      if (st.g.decompte > 0) decompter(st); else main(st);
      vider(st);
    }
  }
  // LE DÉCOMPTE : 3, 2, 1 par-dessus le niveau, immobile ; le chrono ne part qu'après. Au départ du
  // Challenge (son premier niveau) comme de chaque niveau d'entraînement.
  const DECOMPTE_MS = 3000;
  function decompter(st) {
    // (profondeurs au-dessus de tout : les clips attachés par le jeu sont rangés à partir de 100000)
    const g = st.g, main = st.main;
    g.decompte -= R.PAS_MS;
    main.kids.delete(300000); main.kids.delete(300001); main.kids.delete(300002);
    if (g.decompte > 0) {
      const n = String(Math.ceil(g.decompte / 1000));
      // un voile sombre sur le niveau : le chiffre se lit quel que soit le décor derrière lui
      main.kids.set(300000, { c: 0, feuille: true, name: null, visible: true, survol: false, m: [1, 0, 0, 1, 0, 0], cx: null, k: 0, tl: false,
        voile: { w: g.mcw, h: g.mch } });
      main.kids.set(300001, texteLibre(n, 130, g.mcw / 2 + 4, 124, '#3a2c0c'));
      main.kids.set(300002, texteLibre(n, 130, g.mcw / 2, 120));
    } else {
      g.decompte = 0;
      g.oldTimer = getTimer(st);                      // le temps du décompte n'entre pas dans celui du niveau
    }
  }

  // ---------- LES TOUCHES, réglables (menu « Options ») ----------
  // Cinq actions, chacune sa touche — le nom que le navigateur lui donne (`KeyboardEvent.key`, les lettres en
  // minuscules). Le jeu, lui, ne connaît que ses six codes d'origine (R.GAUCHE…) : la page traduit.
  const ACTIONS = [
    { cle: 'gauche', code: R.GAUCHE, nom: 'Rotation \u00e0 gauche', defaut: 'ArrowLeft' },
    { cle: 'droite', code: R.DROITE, nom: 'Rotation \u00e0 droite', defaut: 'ArrowRight' },
    { cle: 'tir', code: R.ESPACE, nom: 'Lancer la patte', defaut: ' ' },
    { cle: 'haut', code: R.HAUT, nom: 'Se l\u00e2cher', defaut: 'ArrowUp' },
    { cle: 'vol', code: R.SHIFT, nom: 'Voler (maintenir)', defaut: 'Shift' },
  ];
  const normTouche = (k) => { k = String(k === undefined || k === null ? '' : k); if (k === 'Spacebar') k = ' '; return k.length === 1 ? k.toLowerCase() : k; };
  // Un réglage toujours complet et sans doublon ; ce qui manque ou ne tient pas debout reprend sa touche d'origine.
  function reglagePropre(brut) {
    const b = brut && typeof brut === 'object' ? brut : {};
    const out = {}, prises = new Set();
    for (const a of ACTIONS) {
      const k = typeof b[a.cle] === 'string' && b[a.cle].length >= 1 && b[a.cle].length <= 24 ? normTouche(b[a.cle]) : '';
      if (k && k !== 'Escape' && !prises.has(k)) { out[a.cle] = k; prises.add(k); }
    }
    for (const a of ACTIONS) {
      if (out[a.cle]) continue;
      let k = a.defaut;
      if (prises.has(k)) k = ACTIONS.map((x) => x.defaut).find((d) => !prises.has(d));
      out[a.cle] = k; prises.add(k);
    }
    return out;
  }
  const NOMS_TOUCHES = { ArrowLeft: 'Fl\u00e8che gauche', ArrowRight: 'Fl\u00e8che droite', ArrowUp: 'Fl\u00e8che haut', ArrowDown: 'Fl\u00e8che bas',
    ' ': 'Espace', Shift: 'Maj', Control: 'Ctrl', Alt: 'Alt', Meta: 'Cmd', Enter: 'Entr\u00e9e', Tab: 'Tab', Backspace: 'Retour arri\u00e8re', CapsLock: 'Verr. maj' };
  const nomTouche = (k) => NOMS_TOUCHES[k] || (k.length === 1 ? k.toUpperCase() : k);
  // le code du jeu pour une touche du clavier (0 : aucune action)
  function codeTouche(st, key) {
    const k = normTouche(key);
    for (const a of ACTIONS) if (st.reglage[a.cle] === k) return a.code;
    // « Bas » ne sert qu'en vol (Maj + flèches, un reste de mise au point) : pas de ligne au menu, il
    // reste sur la flèche du bas tant qu'aucune action ne l'a prise.
    return k === 'ArrowDown' ? R.BAS : 0;
  }
  // Une touche vient d'être enfoncée pendant que le menu Options en attend une : elle devient celle de
  // l'action choisie (Échap annule). Si une autre action l'avait, les deux échangent leurs touches.
  // Rend vrai si la touche a été prise par le réglage.
  function regler(st, key) {
    const g = st.g;
    if (!g || st.enJeu || g.ecran !== 'options' || g.attente === undefined || g.attente === null) return false;
    const a = ACTIONS[g.attente], k = normTouche(key);
    g.attente = null;
    if (k && k !== 'Escape' && a) {
      const autre = ACTIONS.find((x) => x !== a && st.reglage[x.cle] === k);
      if (autre) st.reglage[autre.cle] = st.reglage[a.cle];
      st.reglage[a.cle] = k;
      if (st.o.surTouches) st.o.surTouches(Object.assign({}, st.reglage));
    }
    redireMenu(st);
    return true;
  }

  const getTimer = (st) => st.time;
  const random = (st, n) => (n >= 1 ? Math.floor(st.hasard() * Math.floor(n)) : 0);
  const bas = (st, code) => st.touches.has(code);

  // ---------- les niveaux (image 1 du clip « main ») ----------
  // f : les fruits, s : la sortie (le portail), id : l'image du décor, x/y : le départ, m : les monstres.
  const niveaux = () => [
    { f: [], s: { y: 193, x: 345 }, id: 1, y: 298, x: 500, nom: 'En route !' },
    { f: [], s: { y: 133, x: 105 }, id: 3, y: 283, x: 677, nom: 'Le voyage continue' },
    { f: [{ y: 305, x: 450 }], s: { y: 260, x: 282 }, id: 1, y: 198, x: 147, nom: 'Ca se complique...' },
    { f: [{ y: 713, x: 1021 }, { y: 493, x: 560 }], s: { y: 491, x: 731 }, id: 5, y: 839, x: 1351, nom: 'Sinatra' },
    { f: [{ y: 148, x: 520 }], s: { y: 228, x: 181 }, id: 2, y: 228, x: 181, nom: 'Cent fois' },
    { f: [{ y: 491, x: 645 }, { y: 1001, x: 329 }], s: { y: 958, x: 198 }, id: 4, y: 187, x: 323, nom: 'Le contortioniste' },
    { m: [{ y: 173, x: 230, t: 1 }], f: [{ y: 286, x: 691 }, { y: 127, x: 112 }], s: { y: 320, x: 273 }, id: 3, y: 293, x: 511, nom: 'chut!!!' },
    { f: [], s: { y: 302, x: 524 }, id: 7, y: 820, x: 598, nom: 'Saturnin' },
    { f: [{ y: 166, x: 204 }, { y: 317, x: 1305 }, { y: 845, x: 1343 }, { y: 770, x: 498 }], s: { y: 700, x: 524 }, id: 5, y: 448, x: 725, nom: 'Prosper' },
    { f: [{ y: 617, x: 1143 }, { y: 179, x: 2022 }, { y: 476, x: 1855 }], s: { y: 590, x: 2421 }, id: 6, y: 187, x: 250, nom: 'La grande traversée' },
    { m: [{ y: 362, x: 719, t: 1 }], f: [{ y: 544, x: 785 }, { y: 306, x: 517 }], s: { y: 174, x: 207 }, id: 7, y: 174, x: 207, nom: 'Des roses rouges' },
    { m: [{ y: 264, x: 1073, t: 1 }, { y: 247, x: 1214, t: 1 }], f: [{ y: 267, x: 149 }, { y: 583, x: 2423 }], s: { y: 549, x: 1133 }, id: 6, y: 549, x: 1133, nom: 'Guardians' },
    { f: [], s: { y: 2013, x: 512 }, id: 8, y: 112, x: 104, nom: 'Le puit du singe' },
    { m: [{ vity: 3, vitx: 0, y: 241, x: 627, t: 2 }], f: [{ y: 270, x: 700 }], s: { y: 120, x: 124 }, id: 3, y: 266, x: 332, nom: 'Diane refuse' },
  ];

  // image 1 du clip « main » : ses constantes et son état de départ
  function definir(st, mc) {
    const derniere = niveaux().length - 1;
    const g = st.g = {
      dp_monster: 650, dp_monster_max: 100, dp_decor: 600, dp_tir: 1450, dp_tir_max: 100, dp_base: 400, dp_corde: 395, dp_fruit: 360, dp_portail: 390,
      mcw: 600, mch: 400,
      skipList: [], skipMax: 2,
      bestTime: [{ b: 16000, p: 32000 }, { b: 24000, p: 48000 }, { b: 20000, p: 36000 }, { b: 43500, p: 72000 }],
      niveauMax: Math.max(0, Math.min(derniere, Math.floor(num(st.o.niveauMax)))),
      niveauList: niveaux(),
      tmod: 0, tnum: 0,                               // jamais posés avant de servir : 0, comme dans Flash 6
    };
    g.niveau = g.niveauMax;
    g.ecran = 'accueil';
    g.temps = Array.isArray(st.o.temps) ? st.o.temps.slice() : [];
    g.rangs = Array.isArray(st.o.rangs) ? st.o.rangs.slice() : [];
    g.decompte = 0;
    st.main = mc;
  }

  // ---------- le jeu ----------
  function init(st) {
    const g = st.g, main = st.main, niv = g.niveauList[g.niveau];
    g.friction = 0.95;
    g.gravite = 1;
    g.cordeLong = 30;
    g.cordeLimit = 4;
    g.vitrot = 5;
    g.puissance = 20;
    g.cordeMax = 200;
    g.vie = 100;
    g.rayon = 9;
    g.cordeList = [];
    g.fruitList = [];
    g.pris = 0;                                       // les fruits ramassés dans CE niveau (points du Challenge)
    g.particuleList = [];
    for (let i = 0; i < niv.f.length; i++) g.fruitList[i] = { x: niv.f[i].x, y: niv.f[i].y };
    g.monsterList = [];
    for (let i = 0; niv.m && i < niv.m.length; i++) g.monsterList[i] = niv.m[i];
    g.interface = main.attachMovie('interface', 'interface', 200);
    const m = g.m = main.createEmptyMovieClip('m', 100);
    m.attachMovie('decor', 'decor', g.dp_decor);
    m.ch('decor').gotoAndStop(niv.id);
    m.createEmptyMovieClip('b', g.dp_base);
    m.attachMovie('corps', 'b', g.dp_base);           // « corps » n'existe pas dans la bibliothèque : le clip vide reste
    m.ch('b')._x = niv.x;
    m.ch('b')._y = niv.y;
    m.ch('b').attachMovie('tete', 'tete', 100);
    m.ch('b').attachMovie('lumiere', 'lum', 101);
    for (let i = 0; i < g.cordeLimit; i++) addCorde(st);
    for (let i = 0; i < g.cordeList.length; i++) tir(st, i / g.cordeList.length * 2 * 3.141592653589793 - 0.7853981633974483, 100);
    if (g.fruitList.length > 0) {
      for (let i = 0; i < g.fruitList.length; i++) {
        g.fruitList[i].id = i;
        const mc = m.attachMovie('fruit', 'fruit' + i, g.dp_fruit + i);
        mc._x = g.fruitList[i].x;
        mc._y = g.fruitList[i].y;
        mc.gotoAndStop(i + 1);
      }
      g.portailOpen = false;
    } else {
      g.portailOpen = true;
      const p = m.attachMovie('portail', 'portail', g.dp_portail);
      p._x = niv.s.x;
      p._y = niv.s.y;
    }
    initMonster(st);
    g.focus = m.ch('b');
    g.mapscale = 100;
    m._xscale = g.mapscale;
    m._yscale = g.mapscale;
    g.down = 0;
    g.running = true;
    g.time = 0;
    g.lag = 50 * R.K;                                 // 50 ms pour un film à 24 images/s : la même avance, à notre pas
    g.oldTimer = getTimer(st);
    g.endCompt = null;
    g.victory = false;
    g.vity = 0;
    g.vitx = 0;
    g.flCogne = false;
    if (st.o.surDebut && !(g.mode === 'challenge' && g.niveau > 0)) st.o.surDebut({ mode: g.mode || 'origine', niveau: g.niveau });
  }

  function main(st) {
    const g = st.g;
    if (g.running) control(st);
    moveBase(st);
    if (g.running) {
      updateCorde(st);
      checkCol(st);
      if (g.down > 0) g.down = g.down - g.tmod;
      monsterMove(st);
    } else {
      endLoop(st);
      if (!st.enJeu) return;                          // retour au menu : la partie n'existe plus
    }
    moveParticule(st);
    recalMap(st);
    updateInterface(st);
  }

  function moveBase(st) {
    const g = st.g, b = g.m.ch('b');
    if (!b) return;                                   // Zibal a éclaté : plus rien à déplacer
    g.oldx = b._x;
    g.oldy = b._y;
    if (!g.flCogne) {
      g.vity = g.vity + g.gravite * g.tmod;
      g.vitx = g.vitx * Math.pow(g.friction, g.tmod);
      g.vity = g.vity * Math.pow(g.friction, g.tmod);
    } else {
      g.flCogne = false;
    }
    b._x = b._x + g.vitx * g.tmod;
    b._y = b._y + g.vity * g.tmod;
  }

  function endLoop(st) {
    const g = st.g, b = g.m.ch('b');
    g.endCompt = g.endCompt - g.tmod;
    if (g.victory) {
      if (b) { b._xscale = g.endCompt * 2; b._yscale = g.endCompt * 2; }
    } else {
      g.m._alpha = g.endCompt * 4;
    }
    if (!(g.endCompt > 0)) {
      // En Challenge, un niveau franchi mène tout droit au suivant.
      if (g.mode === 'challenge' && g.victory && g.faits < g.niveauList.length) {
        cleanGame(st);
        g.niveau = g.faits;
        init(st);
      } else gotoMenu(st);
    }
  }

  function updateCorde(st) {
    const g = st.g, b = g.m.ch('b');
    for (let i = 0; i < g.cordeList.length; i++) {
      const mc = g.cordeList[i];
      if (mc.aff) {
        const difx = mc.x - b._x;
        const dify = mc.y - b._y;
        const a = Math.atan2(dify, difx);
        const distance = Math.sqrt(difx * difx + dify * dify);
        if (mc.acc) {
          if (distance > g.cordeLong) {
            const difference = distance - g.cordeLong;
            g.vitx = g.vitx + g.tmod * Math.cos(a) * difference / 70;
            g.vity = g.vity + g.tmod * Math.sin(a) * difference / 70;
          }
        } else if (!mc.retour) {
          const d = Math.round(g.puissance);
          for (let ii = 0; ii <= d; ii++) {
            mc.x = mc.x + mc.vitx * g.tmod / d;
            mc.y = mc.y + mc.vity * g.tmod / d;
            checkLineCol(st, mc);
            if (mc.retour) break;
          }
          if (!mc.retour && distance > g.cordeMax) mc.retour = 1;
        } else {
          mc.retour = mc.retour + g.tmod;
          if (!(mc.retour < 9)) {
            removeCorde(st, i);
          } else {
            // Le film rapproche la patte de 1/(9 - retour) du chemin à CHAQUE IMAGE (une droite, en huit
            // images). À notre pas, la même droite : tmod/(9 - retour) du chemin restant.
            const part = Math.min(1, g.tmod / (9 - mc.retour));
            mc.x = mc.x - difx * part;
            mc.y = mc.y - dify * part;
          }
        }
        const angle = a / 0.017453292519943295;
        const id = mc.id;
        const pb = b.ch('pb' + id), p = b.ch('p' + id);
        if (pb) pb._rotation = angle;
        if (p) {
          p._rotation = angle;
          p.ch('p')._width = distance;
          if (i === g.currentCorde && g.cordeList.length === g.cordeLimit) p.ch('p').gotoAndStop(2);
          else p.ch('p').gotoAndStop(1);
        }
      }
    }
  }

  // le point (x, y) du niveau est-il dans le décor ?
  function col(st, x, y) {
    const m = st.g.m, decor = m.ch('decor');
    return !!decor && decor.hitTestPoint(x + m._x, y + m._y, true);
  }

  function recal(st, mc) {
    const g = st.g;
    do {
      mc.x = mc.x - mc.vitx / g.puissance;
      mc.y = mc.y - mc.vity / g.puissance;
    } while (col(st, mc.x, mc.y));
  }

  function tir(st, a /* , p */) {
    const g = st.g, b = g.m.ch('b');
    g.down = 20;
    const vx = Math.cos(a) * g.puissance;
    const vy = Math.sin(a) * g.puissance;
    if (g.cordeList.length < g.cordeLimit) addCorde(st);
    const c = g.cordeList[g.currentCorde];
    if (c) {
      c.x = b._x + vx;
      c.y = b._y + vy;
      c.vitx = vx;
      c.vity = vy;
      c.acc = false;
      c.retour = false;
    }
    g.previousCorde = g.currentCorde;
    g.currentCorde++;
    if (!(g.currentCorde < g.cordeList.length)) g.currentCorde = 0;
  }

  function addCorde(st) {
    const g = st.g, b = g.m.ch('b');
    let idNum = 0;
    while (!freeId(st, idNum)) idNum++;
    g.currentCorde = g.cordeList.length;
    b.attachMovie('patte', 'p' + idNum, 10 + idNum);
    b.attachMovie('patte_base', 'pb' + idNum, 50 + idNum);
    g.cordeList.push({ id: idNum, aff: true });
  }

  function removeCorde(st, n) {
    const g = st.g, b = g.m.ch('b'), c = g.cordeList[n];
    if (!c) return;
    const id = c.id;
    const p = b && b.ch('p' + id), pb = b && b.ch('pb' + id);
    if (p) p.removeMovieClip();
    if (pb) pb.removeMovieClip();
    g.cordeList.splice(n, 1);
  }

  function recalMap(st) {
    const g = st.g, m = g.m, decor = m.ch('decor');
    if (g.focus) {
      m._x = Math.max(Math.min((0 - g.focus._x) * (g.mapscale / 100) + g.mcw / 2, 0), 0 - (decor._width - g.mcw));
      m._y = Math.max(Math.min((0 - g.focus._y) * (g.mapscale / 100) + g.mch / 2, 0), 0 - (decor._height - g.mch));
    }
    m._xscale = g.mapscale;
    m._yscale = g.mapscale;
  }

  function control(st) {
    const g = st.g, tete = g.m.ch('b').ch('tete');
    if (bas(st, R.SHIFT)) {
      // Majuscule + flèches : Zibal vole (un reste de mise au point, gardé tel quel). Le film ajoute
      // 0,5 à chaque image ; ici, la même poussée par seconde.
      if (bas(st, R.GAUCHE)) g.vitx = g.vitx - 0.5 * R.K;
      if (bas(st, R.DROITE)) g.vitx = g.vitx + 0.5 * R.K;
      if (bas(st, R.HAUT)) g.vity = g.vity - 0.5 * R.K;
      if (bas(st, R.BAS)) g.vity = g.vity + 0.5 * R.K;
    } else {
      if (bas(st, R.GAUCHE)) tete._rotation = tete._rotation - g.vitrot * g.tmod;
      if (bas(st, R.DROITE)) tete._rotation = tete._rotation + g.vitrot * g.tmod;
      if (bas(st, R.ESPACE) && !(g.down > 0)) tir(st, (tete._rotation - 90) * 0.017453292519943295, g.puissance);
      if (bas(st, R.HAUT)) cleanCorde(st);
    }
  }

  function checkCol(st) {
    const g = st.g, m = g.m;
    let b = m.ch('b');
    if (col(st, b._x, b._y)) {
      g.flCogne = true;
      b._x = g.oldx;
      b._y = g.oldy;
      g.vitx = g.vitx * -1;
      g.vity = g.vity * -1;
      const dam = Math.sqrt(g.vitx * g.vitx + g.vity * g.vity) * 6;
      if (damage(st, dam)) return;
    }
    for (let i = 0; i < g.fruitList.length; i++) {
      const mc = g.fruitList[i];
      const difx = mc.x - b._x;
      const dify = mc.y - b._y;
      if (Math.abs(difx) + Math.abs(dify) < 38) crunch(st, i);
    }
    for (let i = 0; i < g.monsterList.length; i++) {
      const mc = g.monsterList[i].path;
      b = m.ch('b');
      if (!b) break;
      const c = mc.ch('m') && mc.ch('m').ch('col');
      if (c && c.hitTestPoint(b._x + m._x, b._y + m._y, false)) mc.v.collide();
    }
    b = m.ch('b');
    const portail = m.ch('portail');
    if (b && g.portailOpen && portail && portail.ch('col').hitTest(b.ch('tete'))) passerPortail(st);
  }
  // Zibal entre dans le portail : le niveau est gagné.
  function passerPortail(st) {
    const g = st.g, m = g.m, b = m.ch('b'), portail = m.ch('portail');
    if (!g.running || !b) return;
    g.running = false;
    g.endCompt = 50;
    valide(st, g.niveau);
    cleanCorde(st);
    g.victory = true;
    if (portail) {
      const masque = m.attachMovie('mask', 'mask', g.dp_portail + 1);
      masque._x = portail._x;
      masque._y = portail._y;
      b.setMask(masque);
    }
    g.focus = null;
    finNiveau(st, true);
  }

  function checkLineCol(st, mc) {
    const g = st.g, m = g.m;
    for (let li = 0; li < g.monsterList.length; li++) {
      const mc2 = g.monsterList[li].path;
      if (mc2.hitTestPoint(mc.x + m._x, mc.y + m._y, false)) {
        const c = mc2.ch('m') && mc2.ch('m').ch('col');
        if (c && c.hitTestPoint(mc.x + m._x, mc.y + m._y, true)) {
          mc2.v.touche(mc);
          return;
        }
      }
    }
    if (col(st, mc.x, mc.y)) {
      recal(st, mc);
      mc.acc = true;
    }
  }

  function crunch(st, n) {
    const g = st.g, m = g.m;
    const fr = m.ch('fruit' + g.fruitList[n].id);
    if (fr) fr.removeMovieClip();
    g.fruitList.splice(n, 1);
    g.pris++;
    if (g.fruitList.length === 0) {
      const p = m.attachMovie('portail', 'portail', g.dp_portail);
      p._x = g.niveauList[g.niveau].s.x;
      p._y = g.niveauList[g.niveau].s.y;
      g.portailOpen = true;
    }
  }

  function damage(st, d) {
    const g = st.g;
    g.vie = Math.max(g.vie - d, 0);
    if (!(g.vie > 0)) {
      gameOver(st);
      return true;
    }
    return false;
  }

  function gameOver(st) {
    const g = st.g;
    const deja = !g.running;
    g.running = false;
    g.focus = null;
    cleanCorde(st);
    g.running = false;
    g.endCompt = 50;
    if (!deja) finNiveau(st, false);
  }

  // Un niveau vient de finir (portail atteint, ou mort) : les comptes de chaque mode.
  function finNiveau(st, victoire) {
    const g = st.g, temps = Math.round(g.time);
    if (g.mode === 'challenge') {
      if (victoire) { g.detail.push(temps); g.total += temps; g.faits++; }
      if (victoire && g.faits < g.niveauList.length) return;        // la partie continue
      // Les fruits du niveau où l'on tombe comptent aussi (cf. progression).
      const fruits = victoire ? 0 : g.pris;
      const progres = progression(g.faits, fruits);
      g.bilan = progres > 0
        ? 'Challenge : ' + progressionLisible(progres) + (g.faits > 0 ? ' en ' + toTime(g.total) : '')
        : 'Challenge : niveau 1 \u00e0 0 %';
      g.info = '';
      if (st.o.surFin) st.o.surFin({ mode: 'challenge', niveaux: g.faits, temps: g.total, detail: g.detail.slice(), fruits, progres, pourcent: lireProgression(progres).pourcent });
    } else if (g.mode === 'entrainement') {
      g.bilan = victoire ? 'Entra\u00eenement : ' + toTime(temps) : '';
      g.info = '';
      if (st.o.surFin) st.o.surFin({ mode: 'entrainement', niveau: g.niveau, victoire, temps });
    } else if (st.o.surFin) st.o.surFin({ mode: 'origine', niveau: victoire ? g.joue : g.niveau, victoire, temps });
  }

  /*
   * LA PROGRESSION DU CHALLENGE : le niveau atteint, et le POURCENTAGE fait de CE niveau (pas du jeu
   * entier — demande de Sykka). Le jeu comme le serveur comptent ici :
   *   · chaque niveau FRANCHI vaut la même part (14 niveaux : un peu plus de 7 % chacun) ;
   *   · dans le niveau où l'on TOMBE, chaque fruit ramassé vaut une fraction de la part de ce
   *     niveau : `pris / (fruits + 1)` — le portail est la dernière étape.
   * Le classement va à la plus grande progression, puis, à progression égale, au TEMPS le plus court
   * (celui des niveaux franchis : le niveau où l'on tombe n'y entre pas, mourir tôt ne gagne rien).
   * Pour rester en nombres entiers, la progression se compte en UNITÉS : 60 par niveau (60 se
   * divise par 1, 2, 3, 4 et 5 — aucun niveau n'a plus de quatre fruits).
   */
  const NIVEAUX = niveaux();
  const PROGRES = { parNiveau: 60, total: 60 * NIVEAUX.length };
  /** Les unités de progression : `franchis` niveaux, puis `fruits` ramassés dans le suivant. */
  function progression(franchis, fruits) {
    const n = Math.min(NIVEAUX.length, Math.max(0, Math.trunc(Number(franchis) || 0)));
    const suivant = NIVEAUX[n];
    let u = n * PROGRES.parNiveau;
    if (suivant) {
      const k = Math.min(suivant.f.length, Math.max(0, Math.trunc(Number(fruits) || 0)));
      u += Math.round(k * PROGRES.parNiveau / (suivant.f.length + 1));
    }
    return u;
  }
  /** Ce que disent des unités : les niveaux franchis, et le pourcentage fait du niveau suivant (où l'on est tombé). */
  function lireProgression(unites) {
    const u = Math.min(PROGRES.total, Math.max(0, Math.trunc(Number(unites) || 0)));
    return { niveaux: Math.floor(u / PROGRES.parNiveau), pourcent: Math.floor((u % PROGRES.parNiveau) * 100 / PROGRES.parNiveau) };
  }
  /** « niveau 3 à 50 % », ou « jeu terminé ». */
  function progressionLisible(unites) {
    const p = lireProgression(unites);
    return p.niveaux >= NIVEAUX.length ? 'jeu termin\u00e9' : 'niveau ' + (p.niveaux + 1) + ' \u00e0 ' + p.pourcent + ' %';
  }

  function cleanCorde(st) {
    const g = st.g;
    const iMax = g.cordeList.length;
    for (let i = 0; i < iMax; i++) removeCorde(st, 0);
  }

  function cleanGame(st) {
    const g = st.g;
    if (g.m) g.m.removeMovieClip();
    if (g.interface) g.interface.removeMovieClip();
  }

  function gotoMenu(st) {
    cleanGame(st);
    st.enJeu = false;
    if (st.g.niveau > st.g.niveauMax) st.g.niveau = st.g.niveauMax;
    st.main.gotoAndStop(17);                          // l'image « menu » ; le film y reste à l'arrêt
  }

  function updateInterface(st) {
    const g = st.g, barre = g.interface.ch('barre');
    const dif = g.vie * 6 - barre._width;
    barre._width = barre._width + dif / 10 * g.tmod;
    g.clag = getTimer(st) - g.oldTimer;
    g.oldTimer = getTimer(st);
    g.lag = 0.95 * g.lag + g.clag * 0.05;
    g.tmod = g.lag * 24 / 1000;
    g.time = g.time + g.clag;
    if (g.running) g.interface.v.time = toTime(g.mode === 'challenge' ? g.total + g.time : g.time);
  }

  function freeId(st, n) {
    const g = st.g;
    for (let gfi = 0; gfi < g.cordeList.length; gfi++) if (g.cordeList[gfi].id === n) return false;
    return true;
  }

  function toTime(t) {
    t = Math.round(t);                                // getTimer rend des millisecondes entières
    let minute = String(Math.floor(t / 60000));
    let seconde = String(Math.floor((t - minute * 60000) / 1000));
    let milliseconde = String(t - (minute * 60000 + seconde * 1000));
    while (minute.length < 2) minute = '0' + minute;
    while (seconde.length < 2) seconde = '0' + seconde;
    while (milliseconde.length < 3) milliseconde = '0' + milliseconde;
    return minute + "'" + seconde + '"' + milliseconde;
  }

  function valide(st, niv) {
    const g = st.g;
    g.joue = niv;
    const derniere = g.niveauList.length - 1;
    if (g.mode === 'entrainement') return;            // s'entraîner n'ouvre rien
    if (g.mode === 'challenge') {
      // Le niveau suivant est ATTEINT : il s'ouvre à l'entraînement.
      const atteint = Math.min(niv + 1, derniere);
      if (atteint > g.niveauMax) { g.niveauMax = atteint; sendInfos(st); }
      return;
    }
    if (g.niveauMax === niv) {
      // Passé le dernier niveau, le jeu d'origine avance sur un niveau qui n'existe pas : on s'arrête au dernier.
      if (g.niveauMax < derniere) g.niveauMax++;
      g.niveau = g.niveauMax;
    }
    for (let i = 0; i < g.skipList.length; i++) {
      if (g.niveau === g.skipList[i]) { g.skipList.splice(i, 1); break; }
    }
    sendInfos(st);
  }
  // sendInfos() : appelé par le jeu, absent du fichier — l'ancien parc y gardait la progression.
  function sendInfos(st) { if (st.o.surProgres) st.o.surProgres(st.g.niveauMax); }

  // ---------- le menu ----------
  function menuInit(st) { updateMenu(st); }

  function menuLoop(st) {
    if (random(st, 50) === 0) {
      const z = st.main.ch('map') && st.main.ch('map').ch('zibal');
      if (z) z.play();
    }
  }

  // Ce que l'image du menu pose d'elle-même (flèches, nom du niveau, jokers) : montré ou caché d'un bloc.
  // La profondeur 1 est le fond brun : il reste.
  function fixes(st, visible) {
    for (const [cle, n] of st.main.kids) if (cle > 1 && cle < 100) n.visible = visible;
  }
  const TITRES = { 6: 'Challenge', 7: 'Entra\u00eenement', 8: 'Retour', 9: 'Options', 10: 'Touches d\u2019origine' };
  function titrer(mc) {
    // Pas de dessin d'origine pour ces titres (la fonte du menu n'a pas leurs lettres) : ils sont
    // écrits avec l'autre fonte du jeu, celle des noms de niveaux.
    const titre = mc.ch('titre');
    titre.stop();
    titre.kids.set(1, texteLibre(TITRES[mc.v.id], 26, 0, -13));
    const zone = mc.kids.get(3);                      // la zone sensible, à la hauteur de ces lettres plus grandes
    if (zone) { zone.m = zone.m.slice(); zone.m[3] = 0.72; }
    mc.stop();
  }
  function rangLisible(r) { return (r.rang === 1 ? '1er' : r.rang + 'e') + ' sur ' + r.sur; }
  // L'APERÇU D'UN NIVEAU, comme celui du menu d'origine : le décor réduit, Zibal à son départ et les fruits
  // à leur place — ici tenu dans une boîte (x, y, l, h), centré.
  function apercu(st, nom, profondeur, niv, x, y, l, h) {
    const map = st.main.attachMovie('decor', nom, profondeur);
    map.gotoAndStop(niv.id);
    map._height = h;
    map._xscale = map._yscale;
    if (map._width > l) { map._width = l; map._yscale = map._xscale; }
    map._x = x + (l - map._width) / 2;
    map._y = y + (h - map._height) / 2;
    // Zibal et les fruits gardent, par rapport au décor, la taille qu'ils ont sur la grande carte du
    // menu d'origine (haute de 165) : la vignette est cette carte en petit, rien n'y déborde.
    const e = 100 / (map._xscale / 100) * (map._height / 165);
    for (let i = 0; i < niv.f.length; i++) {
      const mc = map.attachMovie('fruit', 'fruit' + i, 10 + i);
      mc._x = niv.f[i].x;
      mc._y = niv.f[i].y;
      mc._xscale = mc._yscale = e * 0.3;
      mc.gotoAndStop(i + 1);
    }
    const z = map.attachMovie('mapZibal', 'zibal', 1);
    z._x = niv.x;
    z._y = niv.y;
    z._xscale = z._yscale = e;
    return map;
  }
  // LA GRILLE DE L'ENTRAÎNEMENT : une CARTE par niveau ouvert — l'aperçu du niveau, son nom, le meilleur
  // temps du joueur et son rang ; un clic sur la carte lance le niveau.
  // (`pasV` : l'écart entre deux rangées laisse la place au numéro qui dépasse de chaque carte.)
  const GRILLE = { colonnes: 5, l: 110, h: 84, pas: 5, pasV: 16, haut: 34, vue: 40 };
  const NUMEROS = ATTACHE + 5000;                      // au-dessus des aperçus (ATTACHE + 300 + i)
  function grille(st) {
    const g = st.g, main = st.main;
    cleanMenu(st);
    fixes(st, false);
    main.kids.set(1190, texteLibre('Entra\u00eenement', 22, g.mcw / 2, 4));
    const n = g.niveauMax + 1, G = GRILLE;
    const gauche = (g.mcw - (G.colonnes * G.l + (G.colonnes - 1) * G.pas)) / 2;
    for (let i = 0; i < n; i++) {
      const x = gauche + (i % G.colonnes) * (G.l + G.pas), y = G.haut + Math.floor(i / G.colonnes) * (G.h + G.pasV);
      const cle = 1200 + i * 6, cx = x + G.l / 2, t = g.temps[i], r = g.rangs[i];
      main.kids.set(cle, { c: 0, feuille: true, name: null, visible: true, survol: false, m: [1, 0, 0, 1, x, y], cx: null, k: 0, tl: false,
        zone: { w: G.l, h: G.h, niveau: i } });
      // L'aperçu tient dans un SOUS-CADRE opaque : au survol, la carte s'éclaire, pas le fond du visuel.
      main.kids.set(cle + 2, { c: 0, feuille: true, name: null, visible: true, survol: false, m: [1, 0, 0, 1, x + 4, y + 4], cx: null, k: 0, tl: false,
        cadre: { w: G.l - 8, h: G.vue + 4 } });
      apercu(st, 'carte' + i, 300 + i, g.niveauList[i], x + 6, y + 6, G.l - 12, G.vue);
      main.kids.set(cle + 1, texteSimple(g.niveauList[i].nom, 10, cx, y + 51, '#f29d33'));
      // Le NUMÉRO du niveau, en grand dans la fonte du jeu, à cheval sur le coin de la carte : il
      // dépasse du cadre, avec son ombre — et passe PAR-DESSUS l'aperçu (d'où ses clés, au-delà).
      main.kids.set(NUMEROS + i * 2, texteLibre(i + 1, 36, x + 12, y - 7, '#2a1f08'));
      main.kids.set(NUMEROS + i * 2 + 1, texteLibre(i + 1, 36, x + 9, y - 10, '#f29d33'));
      if (t > 0) {
        main.kids.set(cle + 3, texteSimple(toTime(t), 11, cx, y + 62));
        if (r && r.rang > 0) main.kids.set(cle + 4, texteSimple(rangLisible(r), 9, cx, y + 74, '#ffe9a8'));
      } else main.kids.set(cle + 3, texteSimple('pas encore de temps', 9, cx, y + 66, '#c9b98a'));
    }
    if (g.bilan) main.kids.set(1100, texteSimple(g.bilan, 14, g.mcw / 2, 320));
    if (g.info) main.kids.set(1101, texteSimple(g.info, 13, g.mcw / 2, 338, '#f29d33'));
    const mc = main.attachMovie('bouton_interface', 'bouton0', 1000);
    mc._x = g.mcw / 2;
    mc._y = 378;
    mc.v.id = 8;
    titrer(mc);
  }
  // LE MENU « OPTIONS » : les cinq touches du jeu. Un clic sur une ligne, puis la touche voulue.
  const OPTIONS = { l: 340, h: 28, pas: 5, haut: 62 };
  function options(st) {
    const g = st.g, main = st.main, O = OPTIONS;
    cleanMenu(st);
    fixes(st, false);
    main.kids.set(1190, texteLibre('Options', 24, g.mcw / 2, 6));
    main.kids.set(1191, texteSimple(g.attente === null || g.attente === undefined
      ? 'Clique une action, puis appuie sur la touche voulue' : 'Appuie sur une touche (\u00c9chap pour annuler)', 12, g.mcw / 2, 38, '#ffe9a8'));
    const x = (g.mcw - O.l) / 2;
    ACTIONS.forEach((a, i) => {
      const y = O.haut + i * (O.h + O.pas), cle = 1200 + i * 6, attend = g.attente === i;
      main.kids.set(cle, { c: 0, feuille: true, name: null, visible: true, survol: false, m: [1, 0, 0, 1, x, y], cx: null, k: 0, tl: false,
        zone: { w: O.l, h: O.h, action: i, choisie: attend } });
      main.kids.set(cle + 1, texteSimple(a.nom, 14, x + 95, y + 6));
      main.kids.set(cle + 2, texteSimple(attend ? '...' : nomTouche(st.reglage[a.cle]), 14, x + 255, y + 6, attend ? '#ffe9a8' : '#f29d33'));
    });
    [[10, 300], [8, 340]].forEach(([id, y], i) => {
      const mc = main.attachMovie('bouton_interface', 'bouton' + i, 1000 + i);
      mc._x = g.mcw / 2;
      mc._y = y + 26;
      mc.v.id = id;
      titrer(mc);
    });
  }

  function updateMenu(st) {
    const g = st.g, main = st.main, niv = g.niveauList[g.niveau];
    if (!st.o.menuOrigine) {
      if (g.ecran === 'grille') return grille(st);
      if (g.ecran === 'options') return options(st);
      for (let cle = 1190; cle < 1300; cle++) main.kids.delete(cle);
      // « Retour » depuis l'entraînement : les aperçus et les numéros des cartes partent avec la grille.
      for (let i = 0; i < 120; i++) main.kids.delete(NUMEROS + i);
      for (let i = 0; i < 60; i++) { const carte = main.ch('carte' + i); if (carte) carte.removeMovieClip(); }
      fixes(st, true);
    }
    const map = main.attachMovie('decor', 'map', 100);
    map.gotoAndStop(niv.id);
    map._height = 165;
    map._xscale = map._yscale;
    map._x = (g.mcw - map._width) / 2;
    map._y = 5;
    const f = niv.f;
    for (let i = 0; i < f.length; i++) {
      const mc = map.attachMovie('fruit', 'fruit' + i, 10 + i);
      mc._x = f[i].x;
      mc._y = f[i].y;
      mc._xscale = 100 / (map._xscale / 100) * 0.3;
      mc._yscale = 100 / (map._xscale / 100) * 0.3;
      mc.gotoAndStop(i + 1);
    }
    const z = map.attachMovie('mapZibal', 'zibal', 1);
    z._x = niv.x;
    z._y = niv.y;
    z._xscale = 100 / (map._xscale / 100);
    z._yscale = 100 / (map._yscale / 100);
    main.v.nom = st.o.menuOrigine ? niv.nom : '';      // l'accueil du parc ne choisit pas de niveau : ni nom, ni flèches
    const t1 = main.ch('t1'), t2 = main.ch('t2'), joker = main.ch('joker');
    if (t2) t2.visible = !!st.o.menuOrigine && g.niveau !== g.niveauMax;
    if (t1) t1.visible = !!st.o.menuOrigine && g.niveau !== 0;
    if (joker) joker.visible = false;
    for (let i = 0; i < g.skipList.length; i++) {
      if (g.niveau === g.skipList[i]) { if (joker) joker.visible = true; break; }
    }
    main.v.skipAff = g.skipMax - g.skipList.length;
    // Les entrées du menu d'origine : 1 jouer, 2 zapper, 3 équiper zibal, 4 meilleurs temps, 5 quitter.
    // L'accueil du parc n'en garde aucune : 6 challenge, 7 entraînement (qui ouvre la grille ; 8 en revient).
    const boutonList = [];
    if (st.o.menuOrigine) {
      boutonList.push(1);
      if (st.o.zapper && g.niveau === g.niveauMax && g.skipMax - g.skipList.length > 0 && !(joker && joker.visible)) boutonList.push(2);
      if (g.itemList && g.itemList.length > 0) boutonList.push(3);
      if (st.o.meilleursTemps) boutonList.push(4);
      boutonList.push(5);
    } else boutonList.push(6, 7, 9);
    for (let i = 0; i < 6; i++) {
      if (i < boutonList.length) {
        const mc = main.attachMovie('bouton_interface', 'bouton' + i, 1000 + i);
        mc._x = g.mcw / 2;
        mc._y = 254 + i * 22;
        mc.v.id = boutonList[i];
        if (mc.v.id > 5) {
          mc._y = 246 + i * 28;                       // trois entrées : Challenge, Entraînement, Options
          titrer(mc);
        } else { mc.ch('titre').gotoAndStop(mc.v.id); mc.stop(); }
      } else {
        const mc = main.ch('bouton' + i);
        if (mc) mc.removeMovieClip();
      }
    }
    if (!st.o.zapper) {
      for (const cle of [7, 8, 10]) { const n = main.kids.get(cle); if (n) n.visible = false; }   // « JOKER RESTANT », « ( joker ) », leur compte
    }
    // Sous le menu : le bilan de la dernière partie, et ce que la page a à en dire (rang, record).
    main.kids.delete(1100); main.kids.delete(1101);
    if (!st.o.menuOrigine) {
      if (g.bilan) main.kids.set(1100, texteSimple(g.bilan, 17, g.mcw / 2, 332));
      if (g.info) main.kids.set(1101, texteSimple(g.info, 15, g.mcw / 2, 356, '#f29d33'));
    }
  }

  // Une ligne de texte libre, centrée en (x, y), dans la fonte embarquée des noms de niveaux.
  function texteLibre(t, taille, x, y, couleur) {
    return { c: 0, feuille: true, name: null, visible: true, survol: false, m: [1, 0, 0, 1, x, y], cx: null, k: 0, tl: false,
      libre: { t: String(t), taille, couleur: couleur || '#ffffff' } };
  }
  // La même ligne dans une police ORDINAIRE, lisible en petit : tout ce qui n'est pas un titre
  // (cartes de l'entraînement, lignes du menu Options, bilan d'une partie).
  function texteSimple(t, taille, x, y, couleur) {
    const n = texteLibre(t, taille, x, y, couleur);
    n.libre.simple = true;
    return n;
  }
  // la page dit ce qu'il advient de la dernière partie (« 3e du jour », « record battu »)
  function informer(st, texte) {
    if (!st.g) return;
    st.g.info = String(texte || '');
    redireMenu(st);
  }
  function redireMenu(st) {
    if (!st.enJeu && st.main && st.main.frame >= 17 && st.main.frame <= 19) updateMenu(st);
  }
  // la page donne les meilleurs temps d'entraînement du joueur, et leur rang parmi les autres
  function renseigner(st, temps, rangs) {
    if (!st.g) return;
    if (Array.isArray(temps)) st.g.temps = temps.slice();
    if (Array.isArray(rangs)) st.g.rangs = rangs.slice();
    redireMenu(st);
  }

  function cleanMenu(st) {
    const main = st.main;
    const map = main.ch('map');
    if (map) map.removeMovieClip();
    main.kids.delete(1100); main.kids.delete(1101);
    for (let cle = 1190; cle < 1300; cle++) main.kids.delete(cle);
    for (let i = 0; i < 120; i++) main.kids.delete(NUMEROS + i);
    for (let i = 0; i < 60; i++) {
      const mc = main.ch('bouton' + i); if (mc) mc.removeMovieClip();
      const carte = main.ch('carte' + i); if (carte) carte.removeMovieClip();
    }
  }

  // ---------- les monstres ----------
  function initMonster(st) {
    const g = st.g, m = g.m;
    let mc;                                           // les fonctions ci-dessous lisent CE `mc` : le dernier monstre posé
    for (let i = 0; i < g.monsterList.length; i++) {
      const t = g.monsterList[i].t;
      mc = m.attachMovie('monster', 'monster' + i, g.dp_monster + i);
      mc._x = g.monsterList[i].x;
      mc._y = g.monsterList[i].y;
      mc.gotoAndStop(t);
      g.monsterList[i].id = i;
      g.monsterList[i].path = mc;
      mc.v.t = t;
      const moi = mc;
      if (t === 1) {                                  // le dormeur : une patte le réveille, il tire
        mc.v.dodo = true;
        mc.v.cadence = g.monsterList[i].c;
        mc.v.cadence = 50;
        mc.v.touche = function (patte) {
          moi.v.dodo = false;
          moi.v.down = moi.v.cadence;
          moi.ch('m').gotoAndStop(2);
          if (patte) patte.retour = 1;
        };
        mc.v.collide = function () {
          gameOver(st);
          const b = m.ch('b');
          if (b) b.removeMovieClip();
          explosionZibal(st, mc._x, mc._y, 12);
        };
      } else if (t === 2) {                           // le rôdeur : il coupe la patte qui le touche
        mc.v.vitx = g.monsterList[i].vitx;
        mc.v.vity = g.monsterList[i].vity;
        mc.v.touche = function (patte) {
          patte.retour = 1;
          removeCorde(st, g.previousCorde);
          g.cordeLimit--;
          explosionCorde(st, patte);
        };
        mc.v.collide = function () {
          casseCorde(st);
          const b = m.ch('b');
          if (b) b.removeMovieClip();
          gameOver(st);
        };
      }
    }
  }

  function monsterMove(st) {
    const g = st.g, m = g.m, b = m.ch('b');
    if (!b) return;
    for (let i = 0; i < g.monsterList.length; i++) {
      const mc = g.monsterList[i].path;
      if (mc.v.t === 1) {
        if (mc.v.dodo) {
          if (g.portailOpen) mc.v.touche();
        } else {
          let difx = mc._x - b._x;
          const dify = mc._y - b._y;
          mc._xscale = Math.min(Math.max(difx * 70, -100), 100);
          if (difx < 0) difx = difx * -1;
          const a = Math.atan2(dify, difx);
          const tete = mc.ch('m').ch('tete');
          if (tete) tete._rotation = a / 0.017453292519943295;
          mc.v.down = mc.v.down - g.tmod;
          if (!(mc.v.down > 0)) {
            mc.v.down = mc.v.cadence;
            const point = { y: tete ? tete._y : 0, x: tete ? tete._x : 0 };
            mc.localToGlobal(point);
            m.globalToLocal(point);
            const shot = monsterShot(st, 1, point.x, point.y, Math.atan2(b._y - mc._y, b._x - mc._x));
            shot.v.degat = 40;
            shot.v.cogne = true;
            shot._x = shot._x + shot.v.vitx;
            shot._y = shot._y + shot.v.vity;
          }
        }
      } else if (mc.v.t === 2) {
        mc.v.oldx = mc._x;
        mc.v.oldy = mc._y;
        mc._x = mc._x + mc.v.vitx * g.tmod;
        mc._y = mc._y + mc.v.vity * g.tmod;
        if (col(st, mc._x, mc._y)) {
          mc.v.vitx = mc.v.vitx * -1;
          mc.v.vity = mc.v.vity * -1;
          mc._x = mc.v.oldx;
          mc._y = mc.v.oldy;
        }
      }
    }
  }

  function monsterShot(st, t, x, y, a, f) {
    const g = st.g, m = g.m;
    if (f == null) f = 5;
    if (a == null) a = 40;
    g.tnum = (g.tnum + 1) % g.dp_tir_max;
    const mc = m.attachMovie('tir', 'tir' + g.tnum, g.dp_tir + g.tnum);
    mc._x = x;
    mc._y = y;
    mc.v.vitx = Math.cos(a) * f;
    mc.v.vity = Math.sin(a) * f;
    mc.v.mShot = true;
    mc.gotoAndStop(t);
    g.particuleList.push(mc);
    return mc;
  }

  function explosionZibal(st, x, y, nb) {
    const g = st.g, m = g.m;
    for (let i = 0; i < nb; i++) {
      g.tnum = (g.tnum + 1) % g.dp_tir_max;
      const mc = m.attachMovie('debris_zibal', 'particule' + g.tnum, g.dp_tir + g.tnum);
      mc._x = x;
      mc._y = y;
      mc._rotation = random(st, 360);
      mc.v.vitx = (random(st, 101) - 50) / 10;
      mc.v.vity = (0 - random(st, 100)) / 10;
      mc.v.vitrot = 10 + random(st, 20);
      mc.gotoAndStop(random(st, 2) + 1);
      mc._xscale = 50 + random(st, 100);
      mc._yscale = 50 + random(st, 100);
      mc.v.gravite = 0.5;
      mc.v.time = 32;
      mc.v.fade = 8;
      mc.v.friction = true;
      g.particuleList.push(mc);
    }
  }

  function explosionCorde(st, patte) {
    const g = st.g, m = g.m, b = m.ch('b');
    if (!b) return;
    const difx = patte.x - b._x;
    const dify = patte.y - b._y;
    const a = Math.atan2(dify, difx);
    const distance = Math.sqrt(difx * difx + dify * dify);
    const step = Math.round(distance / 20);
    const stepx = difx / step;
    const stepy = dify / step;
    for (let i = 0; i < step; i++) {
      g.tnum = (g.tnum + 1) % g.dp_tir_max;
      const mc = m.attachMovie('debris_zibal', 'particule' + g.tnum, g.dp_tir + g.tnum);
      mc._x = b._x + stepx * i;
      mc._y = b._y + stepy * i;
      mc._rotation = a / 0.017453292519943295;
      mc.v.vitx = (random(st, 41) - 20) / 10;
      mc.v.vity = (random(st, 41) - 20) / 10;
      mc.v.vitrot = random(st, 40) / 10;
      mc.gotoAndStop(3);
      mc.v.gravite = 0.5;
      mc.v.time = 32;
      mc.v.fade = 8;
      mc.v.friction = true;
      g.particuleList.push(mc);
    }
  }

  function casseCorde(st) {
    const g = st.g;
    for (let cci = 0; cci < g.cordeList.length; cci++) explosionCorde(st, g.cordeList[cci]);
  }

  function moveParticule(st) {
    const g = st.g, m = g.m;
    for (let i = 0; i < g.particuleList.length; i++) {
      const mc = g.particuleList[i];
      if (mc.removed) continue;                       // remplacé à sa profondeur : Flash n'y lit plus rien
      let death = false;
      if (mc.v.friction) {
        const tfriction = Math.pow(g.friction, g.tmod);
        mc.v.vitx = mc.v.vitx * tfriction;
        mc.v.vity = mc.v.vity * tfriction;
        mc.v.vitrot = mc.v.vitrot * tfriction;
      }
      if (mc.v.gravite) mc.v.vity = mc.v.vity + g.gravite * g.tmod * mc.v.gravite;
      mc._x = mc._x + mc.v.vitx * g.tmod;
      mc._y = mc._y + mc.v.vity * g.tmod;
      mc._rotation = mc._rotation + num(mc.v.vitrot) * g.tmod;
      if (mc.v.cogne && col(st, mc._x, mc._y)) death = true;
      const b = m.ch('b');
      if (mc.v.mShot && b && mc.hitTest(b.ch('tete'))) {
        death = true;
        if (damage(st, mc.v.degat)) return;
      }
      if (mc.v.time) {
        mc.v.time = mc.v.time - g.tmod;
        if (!(mc.v.time > 0)) death = true;
        if (mc.v.fade && mc.v.time < mc.v.fade) mc._alpha = 100 * (mc.v.time / mc.v.fade);
      }
      if (death) {
        killParticule(st, i);
        i--;
      }
    }
  }

  function killParticule(st, n) {
    const g = st.g;
    g.particuleList[n].removeMovieClip();
    g.particuleList.splice(n, 1);
  }

  // ---------- les scripts d'image ----------
  const SCRIPTS = {
    22: { 18() { this.stop(); } },                                  // le portail s'ouvre, et reste ouvert
    34: { 1() { this.stop(); } },                                   // Zibal sur la carte : cligne quand le menu le lui dit
    58: { 1() { this.stop(); } },                                   // le dormeur : 1 endormi, 2 réveillé
    105: { 1() { this.stop(); } },                                  // le décor : une image par carte
    121: {
      1(st) { definir(st, this); },
      5(st) { st.g.compt = 40; },
      9(st) { if (st.g.compt-- > 0) this.gotoAndPlay(this.frame - 1); },
      17(st) { st.enJeu = false; menuInit(st); },
      18(st) { menuLoop(st); },
      19() { this.gotoAndPlay(this.frame - 1); },
      27(st) { init(st); },
      // Images 28 et 29 du film : main(), puis retour à l'image 28. Ici le film s'arrête sur l'image 28
      // et c'est pas() qui appelle main(), à chaque pas.
      28(st) {
        this.stop(); st.enJeu = true;
        // au lancement seulement : du Challenge (pas entre deux niveaux), et de chaque niveau d'entraînement
        if ((st.g.mode === 'challenge' && st.g.faits === 0) || st.g.mode === 'entrainement') st.g.decompte = DECOMPTE_MS;
      },
    },
  };

  // ---------- souris et clavier du menu (les boutons du film) ----------
  // Bouton 45 (dans « bouton_interface ») : survol → image 2, sortie → image 1, clic → l'entrée du menu.
  // Boutons 115 et 116 (t1, t2) : niveau précédent / suivant, au clic comme aux flèches gauche / droite.
  function agir(st, clip, noeud) {
    const g = st.g, main = st.main;
    const lancer = (mode) => {
      g.mode = mode;
      g.faits = 0; g.total = 0; g.detail = []; g.bilan = ''; g.info = '';
      fixes(st, true);
      main.gotoAndPlay('jeu');
      cleanMenu(st);
    };
    if (noeud.zone && noeud.zone.action !== undefined) {   // une ligne des Options : on attend sa touche
      g.attente = g.attente === noeud.zone.action ? null : noeud.zone.action;
      updateMenu(st);
    } else if (noeud.zone) {                          // une carte de la grille : ce niveau, à l'entraînement
      if (noeud.zone.niveau <= g.niveauMax) { g.niveau = noeud.zone.niveau; lancer('entrainement'); }
    } else if (noeud.c === 45) {
      const id = clip.v.id;
      if (id === 1) {
        g.mode = 'origine';
        main.gotoAndPlay('jeu');
        cleanMenu(st);
      } else if (id === 2) {
        g.skipList.push(g.niveau);
        if (g.niveau === g.niveauMax) g.niveauMax++;
        updateMenu(st);
      } else if (id === 5) {
        if (st.o.surQuitter) st.o.surQuitter();       // sans action dans le fichier d'origine
      } else if (id === 6) {
        g.niveau = 0;
        lancer('challenge');
      } else if (id === 7) {
        g.ecran = 'grille'; g.bilan = ''; g.info = '';
        updateMenu(st);
        if (st.o.surGrille) st.o.surGrille();         // la page en profite pour redemander les rangs
      } else if (id === 8) {
        g.ecran = 'accueil'; g.bilan = ''; g.info = ''; g.attente = null;
        updateMenu(st);
      } else if (id === 9) {
        g.ecran = 'options'; g.bilan = ''; g.info = ''; g.attente = null;
        updateMenu(st);
      } else if (id === 10) {                         // les touches d'origine
        st.reglage = reglagePropre(null); g.attente = null;
        if (st.o.surTouches) st.o.surTouches(Object.assign({}, st.reglage));
        updateMenu(st);
      }
    } else if (noeud.c === 115) { g.niveau--; updateMenu(st); }
    else if (noeud.c === 116) { g.niveau++; updateMenu(st); }
    vider(st);
  }
  function boutonSous(st, x, y) {
    let trouve = null;
    (function chercher(mc, M) {
      if (!mc.visible) return;
      const cles = [...mc.kids.keys()].sort((a, b) => a - b);
      for (const cle of cles) {
        const n = mc.kids.get(cle), MM = mul(M, n.m);
        if (!n.feuille) { chercher(n, MM); continue; }
        if (n.zone && n.visible) {                   // une case de la grille : son rectangle
          const inv = inverse(MM);
          if (inv) {
            const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
            if (lx >= 0 && lx <= n.zone.w && ly >= 0 && ly <= n.zone.h) trouve = { clip: mc, noeud: n };
          }
          continue;
        }
        const bt = A.boutons[n.c];
        if (!bt || !n.visible) continue;
        for (const rec of bt.rec) {
          if (!(rec.e & 8)) continue;                 // l'état « zone sensible »
          const f = A.formes[rec.c], inv = inverse(mul(MM, rec.m));
          if (!f || !inv) continue;
          const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
          if (lx >= f.b[0] && lx <= f.b[2] && ly >= f.b[1] && ly <= f.b[3]) trouve = { clip: mc, noeud: n };
        }
      }
    })(st.root, st.root.m);
    return trouve;
  }
  // la souris est en (x, y) ; rend vrai si elle survole un bouton
  function survol(st, x, y) {
    const b = x === null ? null : boutonSous(st, x, y);
    if (st.sous && (!b || b.noeud !== st.sous.noeud)) {
      st.sous.noeud.survol = false;
      if (st.sous.noeud.c === 45 && !st.sous.clip.removed) st.sous.clip.gotoAndStop(1);
    }
    if (b && (!st.sous || b.noeud !== st.sous.noeud)) {
      b.noeud.survol = true;
      if (b.noeud.c === 45) b.clip.gotoAndStop(2);
    }
    st.sous = b;
    vider(st);
    return !!b;
  }
  function clic(st, x, y) {
    survol(st, x, y);
    if (st.sous) { agir(st, st.sous.clip, st.sous.noeud); survol(st, x, y); }
  }
  // une touche vient d'être enfoncée : les boutons t1 / t2 l'écoutent (keyPress), s'ils sont visibles
  function touche(st, code) {
    const main = st.main;
    if (!main || st.enJeu || code !== R.GAUCHE && code !== R.DROITE) return;
    const n = main.ch(code === R.GAUCHE ? 't1' : 't2');
    if (n && n.visible && !n.removed) agir(st, main, n);
  }

  return { R, A, MC, mul, inverse, creerScene, image, pas, vider, survol, clic, touche, cleForme, dansForme, toTime, niveaux, informer, renseigner,
    PROGRES, progression, lireProgression, progressionLisible, ACTIONS, reglagePropre, codeTouche, regler, nomTouche,
    tuer: gameOver, gagner: passerPortail };                                 // pour les tests : la mort, sans attendre un monstre
});

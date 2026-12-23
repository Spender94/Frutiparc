// Poulpi — cœur du jeu : le lecteur de scénarios, les scripts d'image et les règles.
//
// Ce fichier est LA seule définition du jeu : le navigateur (src/game.js, qui ne fait que
// dessiner, écouter le clavier et jouer les sons) et le serveur (tools/replay.js, tools/verify.js)
// chargent ce même fichier. Il n'y a rien à recopier.
//
// Trois parties :
//   1. un petit lecteur de scénarios Flash (liste d'affichage par profondeur, images,
//      étiquettes, gotoAndPlay, attachMovie, hitTest, _width/_height…) qui rejoue les
//      scénarios du SWF d'origine (src/assets.js) ;
//   2. les scripts d'image, portés du .fla à leur image exacte (cf. NOTES.md) ;
//   3. les règles : inc/code.as, inc/mainProgram.as et le minuteur timer-v3.as, ligne à ligne.
//
// Tout est déterministe : une horloge virtuelle (25 ms par image, le SWF tourne à 40 images/s),
// un tirage à graine, et aucune fonction dont le dernier chiffre varie d'un navigateur à
// l'autre (Math.pow, Math.sin, Math.cos sont remplacés par dpow, dsin, dcos : + − × ÷ seulement).
// Une partie rejouée donne donc exactement le même résultat sur le serveur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./assets.js'));
  else root.PoulpiCore = factory(root.POULPI_ASSETS);
})(typeof self !== 'undefined' ? self : this, function (A) {
  'use strict';

  const R = {
    GAME: 'poulpi',
    RULES: 1,              // version des règles : à incrémenter à chaque changement de gameplay
    W: 500, H: 500,
    FRAME_MS: 25,          // une image Flash (40 images/s)
    UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, SPACE: 16,   // bits d'une entrée
  };
  const L = A.liaisons;

  // ---------- calcul déterministe ----------
  const LN2 = 0.6931471805599453;
  function dexp(x) {
    let k = 0;
    while (x > 0.35) { x -= LN2; k++; }
    while (x < -0.35) { x += LN2; k--; }
    let t = 1, s = 1;
    for (let i = 1; i < 20; i++) { t = t * x / i; s += t; }
    while (k > 0) { s *= 2; k--; }
    while (k < 0) { s /= 2; k++; }
    return s;
  }
  // ln(1+u) par la série de atanh : 2·(z + z³/3 + z⁵/5…), z = u/(2+u). Les bases du jeu sont proches de 1.
  function dln(v) {
    const z = (v - 1) / (v + 1), z2 = z * z;
    let t = z, s = 0;
    for (let i = 1; i < 60; i += 2) { s += t / i; t *= z2; }
    return 2 * s;
  }
  const LNS = {};
  function dpow(base, e) {
    const k = LNS[base] === undefined ? (LNS[base] = dln(base)) : LNS[base];
    return dexp(e * k);
  }
  const PI = 3.141592653589793;
  function dsincos(deg) {
    // ramené à [-45°, 45°] par quarts de tour (exacts en degrés), puis série de Taylor
    let d = deg % 360; if (d > 180) d -= 360; else if (d < -180) d += 360;
    let q = 0;
    while (d > 45) { d -= 90; q++; }
    while (d < -45) { d += 90; q--; }
    const x = d * PI / 180, x2 = x * x;
    let s = x, c = 1, ts = x, tc = 1;
    for (let i = 1; i < 10; i++) { tc = -tc * x2 / ((2 * i - 1) * (2 * i)); c += tc; ts = -ts * x2 / ((2 * i) * (2 * i + 1)); s += ts; }
    q = ((q % 4) + 4) % 4;
    return q === 0 ? [s, c] : q === 1 ? [c, -s] : q === 2 ? [-s, -c] : [-c, s];
  }

  // tirage à graine (mulberry32) : random(n) rend un entier de 0 à n-1, comme l'ActionScript
  function graine(texte) {
    let h = 1779033703 ^ String(texte).length;
    for (let i = 0; i < String(texte).length; i++) { h = Math.imul(h ^ String(texte).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function tirage(st, cle) {
    let t = (st[cle] = (st[cle] + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ---------- matrices ----------
  const IDENT = [1, 0, 0, 1, 0, 0];
  const mul = (P, E) => [P[0] * E[0] + P[2] * E[1], P[1] * E[0] + P[3] * E[1], P[0] * E[2] + P[2] * E[3], P[1] * E[2] + P[3] * E[3],
    P[0] * E[4] + P[2] * E[5] + P[4], P[1] * E[4] + P[3] * E[5] + P[5]];
  const twip = (v) => Math.round(v * 20) / 20;      // Flash range les positions en vingtièmes de pixel
  const ATTACHE = 100000;                            // les clips attachés par script passent au-dessus du scénario

  // ---------- un clip ----------
  class MC {
    constructor(st, id, parent, cle, nom) {
      this.st = st; this.id = id; this.parent = parent; this.cle = cle; this.name = nom || null;
      this.def = A.clips[id] || { n: 1, lab: {}, f: [[]] };
      this.kids = new Map();
      this.frame = 0; this.playing = true; this.removed = false;
      this.m = IDENT.slice(); this.cx = null; this.k = 0; this.visible = true; this.scripted = false; this.tl = false;
      this.t = null; this.masque = null; this.lignes = null;
      st.nbClips++;
    }
    _debut() { this._appliquer(this.def.f[0]); this.frame = 1; this.st.file.push([this, 1]); }

    // --- scénario ---
    _poser(op) {
      const noeud = A.clips[op.c] ? new MC(this.st, op.c, this, op.p, op.n) : { c: op.c, feuille: true, name: op.n || null };
      noeud.m = op.m ? op.m.slice() : IDENT.slice(); noeud.cx = op.cx || null; noeud.k = op.k || 0; noeud.tl = true; noeud.c = op.c;
      this.kids.set(op.p, noeud);
      if (!noeud.feuille) noeud._debut();
      return noeud;
    }
    _oter(cle) {
      const n = this.kids.get(cle);
      if (!n) return;
      this.kids.delete(cle);
      if (!n.feuille) n._detruire();
    }
    _detruire() { this.removed = true; for (const n of this.kids.values()) if (!n.feuille) n._detruire(); this.kids.clear(); }
    _appliquer(ops) {
      for (const op of ops) {
        if (op.x !== undefined) { const n = this.kids.get(op.x); if (n && n.tl) this._oter(op.x); continue; }
        const cur = this.kids.get(op.p);
        if (op.mv && cur && op.c === undefined) {
          if (op.m && !cur.scripted) cur.m = op.m.slice();
          if (op.cx !== undefined) cur.cx = op.cx;
        } else if (op.c !== undefined) {
          if (cur) this._oter(op.p);
          this._poser(op);
        }
      }
    }
    // la liste d'affichage qu'aurait l'image f, sans rien créer
    _plan(f) {
      const plan = new Map();
      for (let i = 0; i < f; i++) {
        for (const op of this.def.f[i]) {
          if (op.x !== undefined) { plan.delete(op.x); continue; }
          const cur = plan.get(op.p);
          if (op.mv && cur && op.c === undefined) {
            const n = Object.assign({}, cur); if (op.m) n.m = op.m; if (op.cx !== undefined) n.cx = op.cx; plan.set(op.p, n);
          } else if (op.c !== undefined) plan.set(op.p, op);
        }
      }
      return plan;
    }
    _aller(f) {
      f = Math.max(1, Math.min(this.def.n, f));
      if (f === this.frame) return;
      if (f === this.frame + 1) this._appliquer(this.def.f[f - 1]);
      else {
        const plan = this._plan(f);
        for (const [cle, n] of [...this.kids]) {
          if (!n.tl) continue;
          const p = plan.get(cle);
          if (p && p.c === n.c) { if (p.m && !n.scripted) n.m = p.m.slice(); n.cx = p.cx || null; plan.delete(cle); }
          else this._oter(cle);
        }
        for (const p of plan.values()) this._poser(p);
      }
      this.frame = f;
      this.st.file.push([this, f]);
    }
    _avancer() { this._aller(this.frame >= this.def.n ? 1 : this.frame + 1); }
    _image(l) { if (typeof l === 'number') return l; const f = this.def.lab[l]; return f === undefined ? this.frame : f; }

    // --- l'ActionScript d'un clip ---
    play() { this.playing = true; }
    stop() { this.playing = false; }
    gotoAndPlay(l) { this.playing = true; this._aller(this._image(l)); }
    gotoAndStop(l) { this.playing = false; this._aller(this._image(l)); }
    nextFrame() { this.playing = false; this._aller(this.frame + 1); }
    prevFrame() { this.playing = false; this._aller(this.frame - 1); }
    ch(nom) { for (const n of this.kids.values()) if (n.name === nom) return n; return undefined; }
    attachMovie(liaison, nom, profondeur) {
      const cle = ATTACHE + profondeur;
      if (this.kids.has(cle)) this._oter(cle);
      const mc = new MC(this.st, L[liaison], this, cle, nom);
      this.kids.set(cle, mc);
      mc._debut();
      return mc;
    }
    removeMovieClip() {
      if (this.removed) return;
      if (this.parent && this.parent.kids.get(this.cle) === this) this.parent.kids.delete(this.cle);
      this._detruire();
    }
    setMask(mc) { this.masque = mc; }

    // --- position, échelle, rotation ---
    _decompose() {
      if (!this.t) {
        const m = this.m;
        this.t = { sx: Math.sqrt(m[0] * m[0] + m[1] * m[1]), sy: Math.sqrt(m[2] * m[2] + m[3] * m[3]),
          rot: m[1] === 0 && m[0] >= 0 ? 0 : Math.atan2(m[1], m[0]) * 180 / PI };
      }
      return this.t;
    }
    _recompose() {
      const t = this.t, sc = dsincos(t.rot);
      this.m[0] = t.sx * sc[1]; this.m[1] = t.sx * sc[0]; this.m[2] = -t.sy * sc[0]; this.m[3] = t.sy * sc[1];
      this.scripted = true;
    }
    get _x() { return this.m[4]; }
    set _x(v) { if (v === v && v !== Infinity && v !== -Infinity) { this.m[4] = twip(v); this.scripted = true; } }
    get _y() { return this.m[5]; }
    set _y(v) { if (v === v && v !== Infinity && v !== -Infinity) { this.m[5] = twip(v); this.scripted = true; } }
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
    get _currentframe() { return this.frame; }

    // --- bornes et contacts ---
    monde() { let M = this.m, p = this.parent; while (p) { M = mul(p.m, M); p = p.parent; } return M; }
    bornes(repere) {
      const acc = [Infinity, Infinity, -Infinity, -Infinity];
      const M = repere === 'scene' ? this.monde() : repere === 'parent' ? this.m : IDENT;
      bornesDe(this, M, acc);
      return acc[0] === Infinity ? null : acc;
    }
    hitTest(autre) {
      if (!autre || autre.removed || this.removed) return false;
      const a = this.bornes('scene'), b = autre.bornes('scene');
      return !!(a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
    }
  }

  function rectDe(c) {
    const f = A.formes[c];
    if (f) return f;
    const ch = A.champs[c];
    if (ch) return { b: [ch.r[0], ch.r[1], ch.r[0] + ch.r[2], ch.r[1] + ch.r[3]] };
    return null;
  }
  function bornesDe(mc, M, acc) {
    for (const n of mc.kids.values()) {
      const MM = mul(M, n.m);
      if (!n.feuille) { bornesDe(n, MM, acc); continue; }
      const r = rectDe(n.c);
      if (!r) continue;
      const Mf = r.m ? mul(MM, r.m) : MM, b = r.b;
      for (let i = 0; i < 4; i++) {
        const px = i & 1 ? b[2] : b[0], py = i & 2 ? b[3] : b[1];
        const X = Mf[0] * px + Mf[2] * py + Mf[4], Y = Mf[1] * px + Mf[3] * py + Mf[5];
        if (X < acc[0]) acc[0] = X; if (Y < acc[1]) acc[1] = Y; if (X > acc[2]) acc[2] = X; if (Y > acc[3]) acc[3] = Y;
      }
    }
  }

  // ---------- la scène ----------
  // racine : 0 = le film entier (préchargeur, intro, menu, jeu, fin) ; 250 = le clip « main » seul (replay).
  function creerScene(racine, muet) {
    const st = { time: 0, keys: 0, rngEtat: 1, rngDeco: 7, file: [], sons: [], nbClips: 0, qualite: 'HIGH', heure: 12,
      g: null, main: null, muet: !!muet, surInit: null, surAttente: null, fini: false, scoreFinal: 0, vars: {} };
    st.root = new MC(st, racine, null, 0, racine === 250 ? 'main' : null);
    st.root._debut();
    vider(st);
    return st;
  }
  function vider(st) {
    let garde = 0;
    while (st.file.length) {
      const [mc, f] = st.file.shift();
      if (mc.removed || mc.frame !== f) continue;
      const s = SCRIPTS[mc.id];
      if (s && s[f] && !st.muet) s[f].call(mc, st);
      if (++garde > 100000) throw new Error('boucle de scripts');
    }
  }
  function collecter(mc, liste) {
    liste.push(mc);
    const cles = [...mc.kids.keys()].sort((a, b) => a - b);
    for (const c of cles) { const n = mc.kids.get(c); if (!n.feuille) collecter(n, liste); }
    return liste;
  }
  // une image Flash : toutes les têtes de lecture avancent, puis les scripts de l'image s'exécutent
  function image(st, touches) {
    st.keys = touches | 0;
    st.time += R.FRAME_MS;
    for (const mc of collecter(st.root, [])) if (!mc.removed && mc.playing && mc.def.n > 1) mc._avancer();
    vider(st);
  }

  // ---------- raccourcis d'ActionScript ----------
  const getTimer = (st) => st.time;
  const random = (st, n) => (n >= 1 ? Math.floor(tirage(st, 'rngEtat') * Math.floor(n)) : 0);
  // Les clignements d'yeux et les étoiles du titre tirent aussi au hasard dans l'original. Ils ont ici
  // leur propre tirage : le décor ne peut donc jamais décaler celui des règles (replay exact).
  const randomDeco = (st, n) => (n >= 1 ? Math.floor(tirage(st, 'rngDeco') * Math.floor(n)) : 0);
  const son = (st, nom, pan) => { st.sons.push(pan === undefined ? { n: nom } : { n: nom, pan }); };
  const bas = (st, bit) => (st.keys & bit) !== 0;

  // ---------- règles : inc/code.as ----------
  const LEVELS = [
    { tiles: 0, bonus: 1, bads: 0, fish: 60000 }, { tiles: 1, bonus: 0, bads: 0, fish: 60000 }, { tiles: 1, bonus: 0, bads: 0, fish: 60000 },
    { tiles: 0, bonus: 0, bads: 1, fish: 60000 }, { tiles: 1, bonus: 0, bads: 0, fish: 50000 }, { tiles: 1, bonus: 1, bads: 0, fish: 40000 },
    { tiles: 0, bonus: 0, bads: 0, fish: 30000 }, { tiles: 1, bonus: 1, bads: 0, fish: 20000 }, { tiles: 1, bonus: 0, bads: 0, fish: 10000 },
    { tiles: 0, bonus: 0, bads: 0, fish: 8000 }, { tiles: 0, bonus: 0, bads: 1, fish: 8000 }, { tiles: 0, bonus: 0, bads: 0, fish: 6000 },
    { tiles: 0, bonus: 0, bads: 0, fish: 5000 }, { tiles: 0, bonus: 1, bads: 0, fish: 4000 }, { tiles: 0, bonus: 0, bads: 0, fish: 3500 },
    { tiles: 0, bonus: 0, bads: 0, fish: 3000 }, { tiles: 0, bonus: 0, bads: 0, fish: 2500 }, { tiles: 0, bonus: 1, bads: 0, fish: 2000 }];

  // les variables _global que pose inc/code.as, à chaque passage par l'image 1 de « main »
  function globales() {
    return {
      DEPTH_COMPTEUR: 80, DEPTH_PJ_DEAD: 90, DEPTH_LINES: 99, DEPTH_ITEM: 100, DEPTH_PJ: 200, DEPTH_FX: 300, DEPTH_TILE: 400,
      DEPTH_BAD: 500, DEPTH_TOP: 600, DEPTH_TOPTOP: 700, rangs: {},
      tiles: [undefined, undefined, undefined, undefined, undefined, undefined], maxTiles: 6, tileWidth: 460 / 6, tileYmin: 70,
      initialSpeed: 3, tileTimeOut: 8500, nbTiles: 0,
      bads: [], badsUW: [], dureeFish: 100, beeSpeed: 0.6, beeFreeze: 2700, nbBads: 0,
      underWater: [], fx: [], items: [], dureeFruit: 20000, dureeRuche: 23000,
      pjY: 470, pjWidth: 26, poussee: 0.5, pousseeWater: 1.5, pousseeSaut: -12, goUpSpeed: 7, maxSpeed: 10,
      air: 100, perteAir: 0.25, recupAir: 1,
      levelTheorique: 0, level: -1, dureeLevel: 52000, seuilLevelOneBee: 4,
      // Le compte des combos de la partie (la fruticard du parc) : il ne change rien aux règles.
      combos: { mini: 0, combo: 0, extra: 0, bee: 0, kamikaze: 0 },
      bonusBeeBounce: 3, bonusMiniBounce: 5, bonusBounce: 15, bonusDunk: 30, seuilDunk: 27.4,
      seuilFPS: 26, score: 0, ySol: 430, yWater: 445, frictionWater: 0.87, friction: 0.85, gravite: 0.7, graviteLowJump: 1,
      graviteTile: 1.03, pousseeArchi: -0.04, lastHour: -1,
      soundOn: true, musicOn: true, helpOn: true,
      infoBulleTimeOut: -1, freezeAll: false,
      // minuteur (timer-v3.as)
      normalFPS: 32, lagFactor: 32, oldTimer: 0, timerFactor: 1, timerFactorInv: 1, FPS: 32,
    };
  }

  // deep.as (source perdue) : getd("_global.DEPTH_X") rend une profondeur libre du plan X.
  // Les plans sont espacés de 100 : on y tourne, pour ne jamais déborder sur le plan suivant.
  function getd(g, plan) {
    const n = g.rangs[plan] || 0;
    g.rangs[plan] = n + 1;
    return g[plan] + (n % 100);
  }

  // timer-v3.as
  function initTimer(st, g, normalFPS) { g.normalFPS = normalFPS; g.lagFactor = normalFPS; g.oldTimer = getTimer(st); }
  function mainTimer(st, g) {
    const clag = getTimer(st) - g.oldTimer;
    g.oldTimer = getTimer(st);
    g.lagFactor = 0.97 * g.lagFactor + clag * 0.03;
    g.timerFactor = g.lagFactor * g.normalFPS / 1000;
    g.timerFactorInv = 1 / g.timerFactor;
    g.FPS = g.timerFactorInv * g.normalFPS;
  }
  const adj = (g, v) => g.timerFactor * v;                       // adjustTimer
  const adjF = (g, v) => dpow(v, g.timerFactor);                 // adjustTimerFact
  const randomT = (st, g, v) => random(st, Math.round(v * g.timerFactorInv));
  const fxOK = (g) => g.FPS > g.seuilFPS;

  const getTileId = (g, x) => Math.floor((x - 20) / g.tileWidth);
  const getTile = (g, x) => g.tiles[getTileId(g, x)];

  function addScore(g, valeur) { g.score += valeur; if (g.compteur) g.compteur.valeur = g.score; }

  function movePJ(st, g) {
    const pj = g.pj, pjUW = g.pjUW;
    let inWater = false;
    // Gouttes de sueur en cas de danger
    const peur = pj.ch('peur');
    if (g.air <= 30) {
      peur.play();
      if (!pj.aPeur && g.soundOn) son(st, 'sonDanger');
      pj.aPeur = true;
    } else if (peur.frame > 1) { peur.gotoAndStop(1); pj.aPeur = false; }
    if (pj._y >= g.yWater) inWater = true;
    if (pj.oldY < g.yWater && inWater) {
      if (random(st, 2)) { if (g.soundOn) son(st, 'sonPlouf1'); } else if (g.soundOn) son(st, 'sonPlouf2');
      pj.freeze = false;
      peur.gotoAndStop(1);
    }
    pj.oldY = pj._y;
    // Rebond sur les bords
    if (pj._x < 20 + g.pjWidth / 2) pj.dx = Math.abs(pj.dx);
    if (pj._x > 480 - g.pjWidth / 2) pj.dx = -Math.abs(pj.dx);
    if (pj._y > 500 - g.pjWidth / 2) pj.dy = -Math.abs(pj.dy);
    // Déplacement
    pj._x += adj(g, pj.dx);
    pj._y += adj(g, pj.dy);
    if (inWater) {
      pj.dx *= adjF(g, g.frictionWater);
      pj.dy *= adjF(g, g.frictionWater);
      if (pj._y > g.yWater + 15) pj.dy += adj(g, g.pousseeArchi);
      pj.wet = 100;
      if (pj.dive > 0) {
        pj.dive -= adj(g, 1);
        if (randomT(st, g, 2) === 0 && fxOK(g)) spawnBulle(st, g, pj._x + random(st, g.pjWidth) - g.pjWidth / 2, pj._y + random(st, 20) - 5);
      } else if (randomT(st, g, 13) === 0 && fxOK(g)) spawnBulle(st, g, pj._x + random(st, g.pjWidth) - g.pjWidth / 2, pj._y);
    } else {
      pj.dx *= adjF(g, g.friction);
      if (!pj.highJump && pj.dy < 0) pj.dy += adj(g, g.graviteLowJump);
      pj.dy += adj(g, g.gravite);
      if (pj.dy > g.maxSpeed) pj.dy = g.maxSpeed;
      pj.dive = 30;
      if (pj.wet > 0) {
        pj.wet -= adj(g, 1);
        if (randomT(st, g, 7) === 0 && fxOK(g)) spawnGoutte(st, g, pj._x + random(st, g.pjWidth) - g.pjWidth / 2, pj._y + 10);
      }
    }
    // Lock sur les dalles
    const tile = getTile(g, pj._x);
    if (tile !== undefined && !inWater) {
      if (pj.tileLocked !== tile) {
        pj.tileLocked = false;
        if (pj.stable) pj.oldY = pj._y - 10;
        pj.stable = false;
        if (pj.oldY <= tile.oldY - 8 && pj._y > tile._y - 8 && pj.dy >= 0) pj.tileLocked = tile;
      }
      if (pj.tileLocked === tile) {
        pj._y = pj.tileLocked._y - 8;
        pj.dy = 0;
        pj.stable = true;
      }
    }
    // Tourne le joueur dans le sens du mouvement
    if (pj.dx > 0 && pj.direct < 0) { pj.direct = 1; pj._xscale = -Math.abs(pj._xscale); pjUW._xscale = pj._xscale; }
    if (pj.dx < 0 && pj.direct > 0) { pj.direct = -1; pj._xscale = Math.abs(pj._xscale); pjUW._xscale = pj._xscale; }
    if (Math.abs(pj.dx) <= 0.01) pj.dx = 0;
    if (Math.abs(pj.dy) <= 0.01) pj.dy = 0;
  }

  function moveTiles(st, g) {
    const temps = getTimer(st);
    for (let i = 0; i < g.tiles.length; i++) {
      const tile = g.tiles[i];
      if (!tile) continue;
      tile.oldY = tile._y;
      if (temps > tile.timeOut && tile.speed === 0) tile.speed = g.initialSpeed;
      if (tile._y >= g.ySol) { tile._y = g.ySol; tile.wet = 30; } else {
        if (tile.freeze) { tile.speed = 0; tile.timeOut = getTimer(st) + g.tileTimeOut; } else {
          tile.speed *= adjF(g, g.graviteTile);
          tile._y += adj(g, tile.speed / 10);
        }
        if (tile.wet > 0) {
          tile.wet -= adj(g, 1);
          if (randomT(st, g, 4) === 0 && fxOK(g)) spawnGoutte(st, g, tile._x + random(st, g.tileWidth), tile._y + 10);
        }
      }
      tile.freeze = false;
    }
  }

  function moveFx(st, g) {
    const limitFx = g.FPS <= g.seuilFPS;
    let delThis = true;
    for (let i = 0; i < g.fx.length; i++) {
      const mc = g.fx[i];
      if (limitFx && delThis && !mc.dontKill) { mc.removeMovieClip(); g.fx.splice(i, 1); i--; } else {
        mc._x += adj(g, mc.dx);
        mc._y += adj(g, mc.dy);
        if (mc.fall) mc.dy += adj(g, g.gravite);
        if (mc._y > g.yWater) { mc.removeMovieClip(); g.fx.splice(i, 1); i--; }
      }
      delThis = !delThis;
    }
  }

  function moveUnderWaterItems(st, g) {
    for (let i = 0; i < g.underWater.length; i++) {
      const mc = g.underWater[i];
      mc._y += adj(g, mc.dy);
      mc._rotation += 2;
      if (mc.generator && randomT(st, g, 10) === 0 && fxOK(g)) spawnBulle(st, g, mc._x + random(st, 20) - 10, mc._y + 6);
      if ((mc.dy > 0 && mc._y >= 510) || (mc.dy < 0 && mc._y <= g.yWater - 2)) mc.play();
      if (mc.kill || mc._y > 515) { mc.removeMovieClip(); g.underWater.splice(i, 1); i--; }
    }
  }

  function moveItems(st, g) {
    const pj = g.pj, temps = getTimer(st), lignes = [];
    for (let i = 0; i < g.items.length; i++) {
      const mc = g.items[i];
      let score;
      if (!mc.recall && mc.timeOut !== -1 && temps >= mc.timeOut) recallItem(st, g, i);
      // Contact items / items
      if (!mc.kill && !mc.recall) {
        for (let j = i + 1; j < g.items.length; j++) {
          const mc2 = g.items[j];
          if (!mc2.recall && mc.hitTest(mc2)) {
            if (mc.bouncePrevious !== mc2) {
              const oldDx = mc.dx, oldDy = mc.dy;
              mc.dx = mc2.dx; mc.dy = mc2.dy; mc2.dx = oldDx; mc2.dy = oldDy;
              mc.stable = 0; mc2.stable = 0;
              mc.bouncePrevious = mc2; mc2.bouncePrevious = mc;
              if (mc.type === 2 && pj._y < g.yWater && !pj.freeze) spawnBee(st, g, mc);
              if (mc2.type === 2 && pj._y < g.yWater && !pj.freeze) spawnBee(st, g, mc2);
            }
          } else if (mc.bouncePrevious === mc2) mc.bouncePrevious = undefined;
        }
      }
      // Mini combo
      if (mc.type === 1 && !mc.kill && mc.bounces === 2 && getTimer(st) > mc.timeOutBounce) {
        score = g.bonusMiniBounce * mc.mul;
        spawnPopUpBonus(st, g, mc._x, mc._y - 15, 'mini +' + score, -14);
        addScore(g, score);
        g.combos.mini++;
        mc.bounces = 0;
      }
      // Bee combo & Kamikaze combo !
      if (mc.type >= 2 && !mc.kill && mc.bounces >= 2 && getTimer(st) > mc.timeOutBounce) {
        score = g.bonusBeeBounce * mc.bounces;
        if (mc.bounces <= 5) spawnPopUpBonus(st, g, mc._x, mc._y - 15, 'bee combo! +' + score, -14);
        if (mc.bounces > 5) spawnPopUpBonus(st, g, mc._x, mc._y - 15, 'KAMIKAZE! +' + score, -14);
        if (mc.bounces > 5) g.combos.kamikaze++; else g.combos.bee++;
        addScore(g, score);
        mc.bounces = 0;
      }
      // Contact items / PJ
      if (!mc.kill && !pj.kill && mc.hitTest(pj.ch('hitMask'))) {
        if (!mc.justHit && !pj.freeze) {
          mc.justHit = true;
          mc.dy = pj.dy * 1.5;
          mc.stable = 0;
          if (getTimer(st) <= mc.timeOutBounce) mc.bounces++; else mc.bounces = 0;
          mc.timeOutBounce = getTimer(st) + 700;
          let bounced = false;
          if (pj._y <= mc._y - 7) {
            bounced = true;
            pj.ch('skin').gotoAndPlay('bounce');
            pj.phase = 9;
            pj.dy = -3;
            if (mc._x - pj._x <= -3) mc.dx = -5;
            if (mc._x - pj._x >= 3) mc.dx = 5;
          } else mc.dx = pj.dx * 1.5;
          if (mc.type === 1) {
            mc.ch('skin').nextFrame();
            mc.crunch++;
            score = mc.crunch * 3 * mc.mul;
            addScore(g, score);
            if (g.soundOn) son(st, 'sonDing');
            spawnPopUpBonus(st, g, mc._x, mc._y, score, -10);
            if (mc.crunch >= mc.maxCrunch) {
              if (bounced) mc.dy *= 1.5;
              if (mc.bounces === 2) { score = g.bonusMiniBounce * mc.mul; spawnPopUpBonus(st, g, mc._x, mc._y - 15, 'mini +' + score, -14); addScore(g, score); g.combos.mini++; }
              if (mc.bounces === 3) { score = g.bonusBounce * mc.mul; spawnPopUpBonus(st, g, mc._x, mc._y - 15, 'combo +' + score, -14); addScore(g, score); g.combos.combo++; }
              mc.kill = 1;
              spawnItem(st, g, 1, true);                   // spawnBonus()
            }
          } else if (mc.type === 2) spawnBee(st, g, mc);
        }
      } else mc.justHit = false;

      if (mc.stable < 25) {
        if (!mc.kill) {
          // Tension de la corde
          let ex = mc._x - mc.attX, ey = mc._y - mc.attY;
          const dist = Math.sqrt(ex * ex + ey * ey);
          if (dist > mc.maxLength) {
            ex = -(ex * 0.01); ey = -(ey * 0.01);
            const facteur = (dist - mc.maxLength) / mc.maxLength;
            mc.dx += adj(g, ex * facteur);
            mc.dy += adj(g, ey * facteur);
            mc.dy *= adjF(g, 0.98);
          }
          mc._rotation = -(mc._x - mc.attX) / 2;
        }
        // Rebords
        if (mc._x < 20 + mc._width / 2) mc.dx = Math.abs(mc.dx);
        if (mc._x > 480 - mc._width / 2) mc.dx = -Math.abs(mc.dx);
        if (!mc.kill && mc._y >= g.yWater - 16) mc.dy = -Math.abs(mc.dy);
        mc._x += adj(g, mc.dx);
        mc._y += adj(g, mc.dy);
        if (!mc.kill && Math.abs(mc.dy) < 0.15) mc.stable++; else mc.stable = 0;
        mc.dx *= adjF(g, 0.97);
        mc.dy += adj(g, g.gravite);
        // Killé et tombe à l'eau
        if (mc.kill && mc._y > g.yWater) {
          if (mc.dy >= g.seuilDunk) {
            if (g.soundOn) son(st, 'sonYahou');
            g.dunkIndicator = st.main.attachMovie('dunk', 'dunkIndicator', getd(g, 'DEPTH_TOP'));
            g.dunkIndicator._x = 250; g.dunkIndicator._y = 200;
            score = g.bonusDunk * mc.mul;
            spawnPopUpBonus(st, g, 250, 180, 'extra +' + score, -10);
            g.combos.extra++;
          }
          spawnUnderWaterItem(st, g, 1, mc._x, mc._y, mc._xscale);
          mc.removeMovieClip();
          g.items.splice(i, 1);
          i--;
        }
      }
      // Affichage de la corde
      if (mc.removed) continue;
      if (!mc.kill) lignes.push([mc.attX, mc.attY, mc._x, mc._y]);
      if (mc.recall && mc._y < mc.attY) {
        const oldType = mc.type;
        mc.removeMovieClip();
        g.items.splice(i, 1);
        i--;
        spawnItem(st, g, oldType, true);
      }
    }
    if (g.mcLines) g.mcLines.lignes = lignes;
  }

  function moveBads(st, g) {
    const pj = g.pj;
    for (let i = 0; i < g.bads.length; i++) {
      const mc = g.bads[i];
      if (mc.mcHome.removed && mc._y < -3) { mc.removeMovieClip(); g.bads.splice(i, 1); i--; }
      mc._x += adj(g, mc.dx);
      mc._y += adj(g, mc.dy);
      // Changement de cible
      if (mc.cible !== pj && pj._y < g.yWater && !mc.kill && !pj.freeze && !pj.kill) mc.cible = pj;
      if (mc.cible === pj && (pj._y >= g.yWater || mc.kill || pj.freeze || pj.kill)) mc.cible = mc.mcHome;
      if (!mc.removed && mc.hitTest(mc.cible)) {
        if (mc.kill) {
          if (mc.backHomeCounter > 9) { mc.mcHome.activeBees--; mc.removeMovieClip(); g.bads.splice(i, 1); i--; continue; }
          mc.backHomeCounter++;
        } else {
          mc.kill = true;
          if (mc.cible === pj) { pj.freezeTimer = getTimer(st) + g.beeFreeze; pj.freeze = true; if (g.soundOn) son(st, 'sonPiqure'); }
        }
      }
      // Tracking de la cible. Une ruche disparue n'a plus de position : Flash 6 lit alors 0.
      const cx = mc.cible.removed ? 0 : mc.cible._x, cy = mc.cible.removed ? 0 : mc.cible._y;
      if (mc._x < cx) mc.dx += adj(g, g.beeSpeed);
      if (mc._x > cx) mc.dx -= adj(g, g.beeSpeed);
      if (mc._y < cy) mc.dy += adj(g, g.beeSpeed);
      if (mc._y > cy) mc.dy -= adj(g, g.beeSpeed);
      mc.dx *= adjF(g, g.friction);
      mc.dy *= adjF(g, g.friction);
    }
  }

  function moveBadsUW(st, g) {
    const pj = g.pj, frameDebut = 20;
    for (let i = 0; i < g.badsUW.length; i++) {
      const mc = g.badsUW[i];
      if (!pj.kill && mc.active && mc.hitTest(pj.ch('hitMask'))) {
        if (g.soundOn) son(st, 'sonDevore');
        pj.kill = true; mc.kill = true; g.typeMort = 2;
        mc.targetX = mc._x; mc.targetY = mc._y;
        mc.gotoAndPlay(1);
      }
      if (!mc.kill && mc.active) {
        if (pj._y >= g.yWater && !pj.kill) mc.gotoAndStop(Math.max(frameDebut, frameDebut + 7 - Math.floor(Math.abs(mc._x - pj._x) / 25)));
        else if (mc.frame > frameDebut) mc.prevFrame();
      }
      if (getTimer(st) >= mc.goTimer) {
        if (mc.checkPoint >= 1) mc.active = true;
        if (mc.dir > 0 && mc._x < mc.targetX) mc.dx += adj(g, mc.speed);
        if (mc.dir < 0 && mc._x > mc.targetX) mc.dx -= adj(g, mc.speed);
        if (mc.dir > 0 && mc._x >= mc.targetX) { mc.goTimer = getTimer(st) + 2000; mc.targetX = 540; mc.checkPoint++; }
        if (mc.dir < 0 && mc._x <= mc.targetX) { mc.goTimer = getTimer(st) + 2000; mc.targetX = -40; mc.checkPoint++; }
      }
      mc._x += adj(g, mc.dx);
      mc._y += adj(g, mc.dy);
      mc.dx *= adjF(g, g.frictionWater);
      mc.dy *= adjF(g, g.frictionWater);
      if (mc.checkPoint >= 2 && !mc.kill) { mc.removeMovieClip(); g.badsUW.splice(i, 1); i--; }
    }
  }

  function recallItem(st, g, id) {
    const mc = g.items[id];
    mc.maxLength = 10; mc.stable = 0; mc.dy = 20; mc.dx = random(st, 20) - 10; mc.recall = true;
  }

  function getItemMaxLength(st, g, x) {
    let nbTiles = g.nbTiles;
    if (getTile(g, x) === undefined) nbTiles--;
    const lmin = 266 - 41 * nbTiles, lran = 41 * nbTiles;
    return random(st, lran) + lmin;
  }

  function spawnItem(st, g, itemType, safePos) {
    const mc = st.main.attachMovie('item', 'item', getd(g, 'DEPTH_ITEM'));
    let noFreeze = 0, notSafe;
    if (safePos) {
      do {
        mc._x = random(st, 440) + 30;
        notSafe = false;
        for (let i = 0; i < g.items.length; i++) if (Math.abs(g.items[i]._x - mc._x) < 25 && g.items[i].type === 1) notSafe = true;
        noFreeze++;
      } while (notSafe && noFreeze < 100);
    } else mc._x = random(st, 440) + 30;
    mc._y = -10;
    mc.maxLength = getItemMaxLength(st, g, mc._x);
    mc.type = itemType;
    mc.gotoAndStop(itemType);
    mc.mul = 1;
    mc.bounces = 0;
    if (mc.maxLength < 100 && itemType === 1) { mc.mul = 3; mc._xscale = 160; mc._yscale = mc._xscale; }
    if (itemType === 2) mc.mul = 3;
    mc.dy = 0;
    mc.dx = random(st, 5) + 1;
    if (random(st, 2) === 0) mc.dx = -mc.dx;
    const peau = mc.ch('skin'); if (peau) peau.stop();          // la ruche (image 2) n'a pas de « skin » : sans effet
    if (itemType === 2) { mc.timeOut = g.dureeRuche + getTimer(st); mc.activeBees = 0; } else mc.timeOut = g.dureeFruit + getTimer(st);
    mc.recall = false; mc.stable = 0; mc.kill = 0; mc.crunch = 0; mc.maxCrunch = 4;
    mc.attX = mc._x; mc.attY = mc._y;
    g.items.push(mc);
  }

  function spawnBee(st, g, mcHome) {
    const pj = g.pj;
    if (mcHome.activeBees < 1) {
      mcHome.activeBees++;
      const mc = st.main.attachMovie('bee', 'bee', getd(g, 'DEPTH_BAD'));
      mc.dx = mcHome.dx; mc.dy = mcHome.dy;
      if (pj._x > mcHome._x) mc._x = mcHome._x - 20;
      if (pj._x <= mcHome._x) mc._x = mcHome._x + 20;
      if (pj._y > mcHome._y) mc._y = mcHome._y - 20;
      if (pj._y <= mcHome._y) mc._y = mcHome._y + 20;
      mc._x += random(st, 20) - 10;
      mc._y += random(st, 20) - 10;
      mc._x += adj(g, mc.dx);
      mc._y += adj(g, mc.dy);
      mc.kill = false; mc.backHomeCounter = 0; mc.cible = pj; mc.mcHome = mcHome;
      g.bads.push(mc);
    }
  }

  function spawnFish(st, g) {
    const mc = st.main.attachMovie('fish', 'fish', getd(g, 'DEPTH_BAD'));
    mc.dx = 0; mc.dy = 0;
    mc._y = random(st, 25) + 15 + g.yWater;
    if (random(st, 2)) { mc.dir = 1; mc._x = -20; mc.targetX = 0; } else { mc.dir = -1; mc._x = 520; mc.targetX = 500; mc._xscale = -mc._xscale; }
    mc.active = false; mc.checkPoint = 0; mc.goTimer = 0; mc.speed = 0.85; mc.kill = false;
    mc.gotoAndStop('normal');
    g.badsUW.push(mc);
  }

  function spawnRandomFx(st, g) { if (fxOK(g) && randomT(st, g, 100) === 0) spawnBulle(st, g, random(st, 440) + 30, 505); }

  function spawnTile(st, g, x) {
    const mc = st.main.attachMovie('tile', 'tile', getd(g, 'DEPTH_TILE'));
    mc._x = 20 + x * g.tileWidth;
    mc._y = -5;
    mc.speed = 0; mc.timeOut = 500; mc.freeze = false;
    g.nbTiles++;
    g.tiles[x] = mc;
  }

  function spawnUnderWaterItem(st, g, skin, x, y, scale) {
    const mc = st.main.attachMovie('itemUnderWater', 'itemUnderWater', getd(g, 'DEPTH_ITEM'));
    mc._x = x; mc._y = y;
    mc.gotoAndStop(skin);
    mc._xscale = scale; mc._yscale = scale;
    mc.ch('skin').gotoAndStop(999);
    mc.dy = (random(st, 5) + 5) / 10;
    mc.generator = true;
    g.underWater.push(mc);
  }

  function spawnBulle(st, g, x, y) {
    const mc = st.main.attachMovie('bulle', 'bulle', getd(g, 'DEPTH_FX'));
    mc._x = x; mc._y = y;
    mc.dy = -random(st, 5) / 10 - 1.2;
    mc._xscale = random(st, 60) + 40; mc._yscale = mc._xscale;
    mc.generator = false;
    g.underWater.push(mc);
  }

  function spawnGib(st, g, x, y) {
    const mc = st.main.attachMovie('gib', 'gib', getd(g, 'DEPTH_FX'));
    mc._x = x; mc._y = y;
    mc.dx = (random(st, 3) + 1) * (random(st, 2) * 2 - 1);
    mc.dy = -random(st, 6) - 6;
    mc.fall = true;
    mc._rotation = random(st, 360);
    mc._xscale = random(st, 80) + 20; mc._yscale = mc._xscale;
    g.fx.push(mc);
  }

  function spawnGoutte(st, g, x, y) {
    const mc = st.main.attachMovie('goutte', 'goutte', getd(g, 'DEPTH_FX'));
    mc._x = x; mc._y = y;
    mc.dx = 0; mc.dy = 2; mc.fall = true;
    mc._xscale = random(st, 60) + 40; mc._yscale = mc._xscale;
    g.fx.push(mc);
  }

  function spawnPopUpBonus(st, g, x, y, valeur, dy) {
    const mc = st.main.attachMovie('popUpBonus', 'popUpBonus', getd(g, 'DEPTH_FX'));
    mc._x = x; mc._y = y;
    mc.dx = 0; mc.dy = dy; mc.fall = true;
    mc.valeur = valeur;
    mc.dontKill = true;
    g.fx.push(mc);
  }

  function getRandomFreeTileSlot(st, g) {
    let i = -1;
    if (g.nbTiles < 6) do { i = random(st, 6); } while (g.tiles[i] !== undefined);
    return i;
  }

  function spawnInfoBulle(st, g, texte) {
    const profondeur = getd(g, 'DEPTH_TOP');                  // prise même sans aide : les rangs ne dépendent pas des options
    if (!g.helpOn) return;
    if (g.MCinfoBulle) g.MCinfoBulle.removeMovieClip();
    g.MCinfoBulle = st.main.attachMovie('infoBulle', 'MCinfoBulle', profondeur);
    g.MCinfoBulle._x = 250; g.MCinfoBulle._y = 160;
    g.MCinfoBulle.txt = texte;
    g.infoBulleTimeOut = getTimer(st) + 8000;
  }

  const TEXTES = {
    aide1: 'Utilisez les <B>flèches</B> pour vous déplacer et <B>croquer les pommes</B> !',
    aide2: 'Vous pouvez <B>soulever</B> une dalle en vous plaçant <B>en dessous d\'elle</B> et en appuyant sur <B>ESPACE</B> !',
    aide3: 'Attention aux <B>ruches</B> ! Les abeilles peuvent vous <B>assomer</B> pour quelques secondes !',
  };

  function nextLevel(st, g) {
    g.levelTheorique++;
    if (g.levelIndicator) g.levelIndicator.removeMovieClip();
    g.levelIndicator = st.main.attachMovie('levelIndicator', 'levelIndicator', getd(g, 'DEPTH_BAD'));
    g.levelIndicator._x = 250; g.levelIndicator._y = 0;
    g.levelIndicator.level = g.levelTheorique;
    if (g.level < LEVELS.length - 1) {
      g.level++;
      if (g.level === 0) spawnInfoBulle(st, g, TEXTES.aide1);
      if (LEVELS[g.level].tiles) {
        spawnTile(st, g, getRandomFreeTileSlot(st, g));
        if (g.nbTiles === 1) spawnInfoBulle(st, g, TEXTES.aide2);
      }
      if (LEVELS[g.level].bonus) spawnItem(st, g, 1, true);
      if (LEVELS[g.level].bads) {
        spawnItem(st, g, 2, true); g.nbBads++;             // spawnBadItem()
        if (g.nbBads === 1) spawnInfoBulle(st, g, TEXTES.aide3);
      }
    }
  }

  function cleanAll(st, g) {
    for (const liste of [g.items, g.bads, g.badsUW, g.underWater, g.fx]) { for (const mc of liste) mc.removeMovieClip(); liste.length = 0; }
    for (const t of g.tiles) if (t) t.removeMovieClip();
    g.tiles.length = 0;
    for (const nom of ['MCinfoBulle', 'maskWater', 'compteur', 'feuillage', 'mcLines', 'jauge', 'pj', 'pjUW', 'levelIndicator', 'dunkIndicator']) {
      if (g[nom]) g[nom].removeMovieClip();
    }
  }

  // le décor suit l'heure du joueur (purement visuel : sans effet sur la partie)
  function updateBackground(st, mc) {
    if (!mc) return;
    const heure = st.heure;
    if (heure >= 8 && heure <= 18) mc.gotoAndStop(1);
    if (heure > 18 || heure < 8) mc.gotoAndStop(2);
  }

  // ---------- inc/mainProgram.as ----------
  function mainProgram(st, g) {
    const main = st.main, pj = g.pj, pjUW = g.pjUW;
    mainTimer(st, g);
    if (st.heure !== g.lastHour) { updateBackground(st, main.ch('decor')); g.lastHour = st.heure; }
    // TIMERS
    if (g.infoBulleTimeOut !== -1 && getTimer(st) > g.infoBulleTimeOut) { if (g.MCinfoBulle) g.MCinfoBulle.play(); g.infoBulleTimeOut = -1; }
    if (getTimer(st) > g.timerLevel) { g.timerLevel = getTimer(st) + g.dureeLevel; nextLevel(st, g); }
    if (getTimer(st) > g.timerSpawnFish && pj._y >= g.yWater) { g.timerSpawnFish = getTimer(st) + LEVELS[g.level].fish; spawnFish(st, g); }
    // Ecran de game over
    if (g.gameOverTimeOut !== -1 && getTimer(st) >= g.gameOverTimeOut) main.gotoAndPlay('gameOver');
    // Gestion de tous les objets
    if (!g.freezeAll) { moveTiles(st, g); moveUnderWaterItems(st, g); moveFx(st, g); spawnRandomFx(st, g); }
    // ASPHYXIE
    if (g.air <= 0 && !pj.kill) { pj.kill = true; g.typeMort = 1; if (g.soundOn) son(st, 'sonPiqure'); }
    // MORT
    if (pj.kill && !pj.killOnce) {
      g.gameOverTimeOut = getTimer(st) + 4000;
      pj.killOnce = true;
      pj.visible = false; pjUW.visible = false;
      for (let i = 0; i < 15; i++) spawnGib(st, g, pj._x, pj._y);
    }

    if (!pj.kill && !g.freezeAll) {
      const skin = pj.ch('skin'), skinUW = pjUW.ch('skin');
      const UP = bas(st, R.UP), DOWN = bas(st, R.DOWN), LEFT = bas(st, R.LEFT), RIGHT = bas(st, R.RIGHT), SPACE = bas(st, R.SPACE);
      if (pj.freeze) {
        if (pj.phase !== 8) { pj.phase = 8; skin.gotoAndPlay('freeze'); }
        if (getTimer(st) > pj.freezeTimer) pj.freeze = false;
      } else {
        // DEPLACEMENT
        let poussee;
        g.inWater = false;
        if (pj._y >= g.yWater) { poussee = g.pousseeWater; g.inWater = true; } else {
          g.timerSpawnFish = getTimer(st) + LEVELS[g.level].fish;
          poussee = g.poussee;
        }
        if (UP && g.inWater) { pj.stable = false; g.jumpLocked = false; pj.dy -= adj(g, poussee); }
        if (!UP) { g.jumpLocked = false; pj.highJump = false; }
        if (UP && !g.inWater && !g.jumpLocked && (pj.stable || g.oldInWater)) {
          g.inWater = false; g.jumpLocked = true;
          pj.stable = false; pj.tileLocked = false;
          pj.dy = g.pousseeSaut;
          pj.highJump = true;
          if (g.oldInWater) { if (g.soundOn) son(st, 'sonSautUW'); } else if (g.soundOn) son(st, 'sonSaut');
        }
        g.oldInWater = g.inWater;
        pj.highJump = false;
        if (UP && !g.inWater && !pj.stable && pj.dy < 0) pj.highJump = true;
        if (DOWN) pj.dy += adj(g, poussee);
        if (LEFT) {
          pj.dx -= adj(g, poussee);
          if (!g.inWater && pj.phase !== 2) { skin.gotoAndPlay('marche'); pj.phase = 2; }
          if (g.inWater && pj.phase !== 6) { skin.gotoAndPlay('marcheUW'); skinUW.gotoAndPlay('marcheUW'); pj.phase = 6; }
        }
        if (RIGHT) {
          pj.dx += adj(g, poussee);
          if (!g.inWater && pj.phase !== 2) { skin.gotoAndPlay('marche'); pj.phase = 2; }
          if (g.inWater && pj.phase !== 6) { skin.gotoAndPlay('marcheUW'); skinUW.gotoAndPlay('marcheUW'); pj.phase = 6; }
        }
        if (pj.phase === 9 && pj.stable) pj.phase = -1;
        if (pj.phase !== 1 && pj.phase !== 9 && !g.inWater && !LEFT && !RIGHT) { pj.phase = 1; skin.gotoAndStop('arret'); skinUW.gotoAndStop('arret'); }
        if (pj.phase !== 5 && g.inWater && !LEFT && !RIGHT) { pj.phase = 5; skin.gotoAndPlay('arretUW'); skinUW.gotoAndPlay('arretUW'); }
        // TIR
        if (SPACE && g.inWater && getTile(g, pj._x) !== undefined) {
          skin.gotoAndPlay('tir'); skinUW.gotoAndPlay('tir');
          pj.phase = 7;
          if (!g.tir) { g.tir = true; pj.ch('tir').gotoAndPlay('start'); pjUW.ch('tir').gotoAndPlay('start'); }
        }
        if ((!SPACE || !g.inWater || getTile(g, pj._x) === undefined) && g.tir) {
          g.tir = false;
          pj.ch('tir').gotoAndPlay('end'); pjUW.ch('tir').gotoAndPlay('end');
        }
      }
      // Montée d'une dalle
      const tile = getTile(g, pj._x);
      if (g.tir && tile && tile._y > g.tileYmin) { tile._y -= adj(g, g.goUpSpeed); tile.freeze = true; }
      // Scale du tir. Sans dalle au-dessus, Flash 6 lit 0 pour sa hauteur.
      if (tile !== undefined) pj.ch('tir')._height = pj._y - tile._y - 9;
      pjUW.ch('tir')._height = pj._y - (tile !== undefined ? tile._y : 0) - 9;
      // Gestion de l'air
      const masque = g.jauge.ch('masque');
      if (!g.inWater) { g.air -= adj(g, g.perteAir); masque._xscale = g.air; } else if (g.air < 100) {
        g.air += adj(g, g.recupAir);
        if (g.air > 100) g.air = 100;
        masque._xscale = g.air;
      }
      // Friction et mouvement du joueur
      movePJ(st, g);
      pjUW._x = pj._x; pjUW._y = pj._y;
    }
    if (!g.freezeAll) { moveItems(st, g); moveBads(st, g); moveBadsUW(st, g); }
  }

  // ---------- scripts d'image (du .fla, à leur image exacte) ----------
  const SCRIPTS = {
    // --- le film ---
    0: {
      1() { const j = this.ch('jauge'); if (j) j._width = 0; },            // tout est déjà chargé : la jauge est pleine
      2() { this.gotoAndPlay('finPreload'); },
      4() { this.stop(); },
      5() { this.gotoAndPlay('main'); },
      6() { this.stop(); },
    },
    205: {                                                                    // intro du préchargeur
      10(st) { son(st, 'sonPiqure'); },
      38(st) { son(st, 'sonVerreExplose', -70); },             // image-clé 38 du calque ACTIONS (cf. NOTES.md)
      59(st) { this.stop(); st.root.play(); },
    },
    14: { 2(st) { if (randomDeco(st, 20)) this.gotoAndPlay(1); }, 6() { this.gotoAndPlay(1); } },
    // --- « main » : le scénario du jeu ---
    250: {
      1(st) {
        st.main = this;
        st.g = globales();
        st.sons.push({ musique: 'init' });
        if (!this.playingMusic && st.g.musicOn) { this.playingMusic = true; st.sons.push({ musique: 'start' }); }
        this.stop();
      },
      2(st) {                                                                 // « boucleServeur1 » : le site dit si la partie peut commencer
        this.stop();
        if (st.surAttente) st.surAttente(this); else this.play();
      },
      4(st) {                                                                 // « init »
        const g = st.g;
        if (st.surInit) st.surInit(st);
        g.rangs = {};
        initTimer(st, g, 32);
        g.tir = false; g.gameOverTimeOut = -1; g.typeMort = 0;
        g.timerLevel = getTimer(st) + g.dureeLevel;
        nextLevel(st, g);
        g.timerSpawnFish = getTimer(st) + LEVELS[g.level].fish;
        g.feuillage = this.attachMovie('feuillage', 'feuillage', getd(g, 'DEPTH_TOPTOP'));
        g.feuillage._x = 0; g.feuillage._y = 0;
        g.mcLines = this.attachMovie('mcLines', 'mcLines', g.DEPTH_LINES);
        g.mcLines._x = 0; g.mcLines._y = 0; g.mcLines.lignes = [];
        g.compteur = this.attachMovie('compteur', 'compteur', g.DEPTH_COMPTEUR);
        g.compteur._x = 470; g.compteur._y = 475; g.compteur.valeur = 0;
        g.jauge = this.attachMovie('jauge', 'jauge', getd(g, 'DEPTH_TOPTOP'));
        g.jauge._x = 490; g.jauge._y = 490;
        const pj = g.pj = this.attachMovie('pj', 'pj', g.DEPTH_PJ);
        pj._x = 200; pj._y = g.pjY; pj.oldY = pj._y;
        pj.dx = 0; pj.dy = 0; pj.kill = 0; pj.killOnce = false; pj.direct = -1; pj.phase = 0;
        pj.ch('skin').gotoAndPlay('arretUW');
        g.maskWater = this.attachMovie('maskWater', 'maskWater', g.DEPTH_PJ + 2);
        g.maskWater._x = 0; g.maskWater._y = 444;
        const pjUW = g.pjUW = this.attachMovie('pj', 'pjUW', g.DEPTH_PJ + 1);
        pjUW._x = pj._x; pjUW._y = pj._y;
        pjUW.ch('skin').gotoAndPlay('arretUW');
        pjUW.gotoAndStop('under');
        pjUW.setMask(g.maskWater);
      },
      5(st) { mainProgram(st, st.g); },
      6() { this.gotoAndPlay('boucleMain'); },
      7(st) { st.fini = true; st.scoreFinal = st.g.score; cleanAll(st, st.g); },
      12(st) {
        const anim = this.attachMovie(st.g.typeMort === 2 ? 'killEat' : 'killAir', 'anim', getd(st.g, 'DEPTH_TOPTOP'));
        anim._x = 250; anim._y = 200;
      },
      18(st) { if (st.g.soundOn) son(st, 'sonGameOver'); this.stop(); },
    },
    // --- intro + menu ---
    239: {
      19(st) {
        const o = this.ch('options'), g = st.g;
        this.ch('poulpe1').visible = false; this.ch('poulpe2').visible = false;
        o.ch('musicOffMC').visible = !g.musicOn; o.ch('soundOffMC').visible = !g.soundOn; o.ch('helpOffMC').visible = !g.helpOn;
        o.ch('details').gotoAndStop(st.qualite);
        this.stop();
      },
      27() { this.stop(); },
      34() { this.gotoAndPlay('menu'); },
      44(st) { updateBackground(st, this.ch('decor')); },
      47() { this.stop(); this.parent.play(); },
    },
    213: {                                                                    // étoiles du titre
      1(st) {
        if (randomDeco(st, 10) === 0) {
          const masque = this.ch('maskTitle');
          let x, y, n = 0;
          do { x = randomDeco(st, 335) + 1; y = randomDeco(st, 155) + 1; } while (st.dansForme && !st.dansForme(masque, x, y) && ++n < 200);
          const g = st.g, mc = this.attachMovie('etoile', 'etoile', getd(g, 'DEPTH_FX'));
          mc._x = x; mc._y = y;
          mc._xscale = randomDeco(st, 60) + 40; mc._yscale = mc._xscale;
        }
      },
      2() { this.gotoAndPlay('boucle'); },
    },
    220: { 1() { this.stop(); }, 2() { this.stop(); }, 3() { this.stop(); } },
    193: { 21() { this.removeMovieClip(); } },                               // etoile
    // --- le joueur ---
    77: { 1() { this.stop(); }, 2() { this.stop(); } },
    71: {
      12() { this.gotoAndPlay('marche'); }, 23() { this.gotoAndPlay('arretUW'); }, 34() { this.gotoAndPlay('marcheUW'); },
      53() { this.gotoAndPlay('freeze'); }, 59() { this.stop(); }, 61() { this.stop(); },
    },
    36: {
      1() { this.stop(); this.visible = false; }, 2() { this.visible = true; }, 5() { this.stop(); }, 10() { this.gotoAndStop('off'); },
    },
    34: { 5() { this.gotoAndPlay(1); } },
    76: { 1() { this.stop(); }, 6() { this.gotoAndPlay('boucle'); } },
    // --- objets ---
    80: { 1() { this.stop(); }, 3() { this.stop(); this.kill = true; } },    // bulle
    161: { 19() { this.gotoAndPlay('mache'); } },                             // fish
    118: { 5() { this.gotoAndPlay(1); } },                                    // aile de l'abeille
    111: {                                                                    // compteur
      1() { this.nbAttached = 0; this.chiffres = []; this.old = undefined; },
      2(st) {
        if (this.old !== this.valeur) {
          const chaine = String(Number(this.valeur));
          while (this.nbAttached < chaine.length) {
            const mc = this.attachMovie('chiffres', 'chiffre', getd(st.g, 'DEPTH_TOP'));
            mc._x = -10 - 17 * this.nbAttached;
            this.chiffres[this.nbAttached] = mc;
            this.nbAttached++;
          }
          while (this.nbAttached > chaine.length) { this.chiffres[this.nbAttached - 1].removeMovieClip(); this.nbAttached--; }
          for (let i = 0; i < this.nbAttached; i++) this.chiffres[i].gotoAndStop(Number(chaine.charAt(this.nbAttached - 1 - i)) + 1);
          this.old = this.valeur;
        }
      },
      3() { this.gotoAndPlay('boucle'); },
    },
    187: {                                                                    // levelIndicator
      6(st) { this.timerFin = getTimer(st) + 2000; },
      8(st) { if (getTimer(st) < this.timerFin) this.gotoAndPlay('boucle'); },
      15() { this.stop(); this.removeMovieClip(); },
    },
    190: { 33() { this.stop(); this.removeMovieClip(); } },                  // dunk
    194: { 7() { this.stop(); }, 13() { this.removeMovieClip(); } },         // infoBulle
    // --- animations de fin ---
    144: {
      30(st) { this.timeOut = getTimer(st) + 1400; }, 32(st) { if (getTimer(st) < this.timeOut) this.gotoAndPlay(this.frame - 1); },
      33(st) { this.timeOut = getTimer(st) + 400; }, 35(st) { if (getTimer(st) < this.timeOut) this.gotoAndPlay(this.frame - 1); },
      36(st) { this.timeOut = getTimer(st) + 200; }, 38(st) { if (getTimer(st) < this.timeOut) this.gotoAndPlay(this.frame - 1); },
      69(st) { this.timeOut = getTimer(st) + 1200; }, 71(st) { if (getTimer(st) < this.timeOut) this.gotoAndPlay(this.frame - 1); },
      // 72 « boucle » : nonos._y-=tmod*(1.5) — l'os remonte. « tmod » est l'alias du minuteur (timerFactor) ; on le
      // suppose visible d'ici, comme le voulait l'auteur : sinon l'animation finirait sur un écran vide (cf. NOTES.md).
      72(st) { const os = this.ch('nonos'); if (os) os._y -= (st.g ? st.g.timerFactor : 0.8) * 1.5; },
      73() { this.gotoAndPlay('boucle'); },
    },
    125: { 2(st) { if (randomDeco(st, 8)) this.gotoAndPlay(1); }, 6() { this.gotoAndPlay(1); } },
    143: { 40() { this.gotoAndPlay(1); } },
    // --- panneau de fin de partie ---
    249: {
      1(st) { st.vars.scoreFinal = st.g.score + ' points'; st.vars.classement = '0/0'; },
      24() { this.stop(); },
      39() { this.ch('poulpe1').visible = true; },
      40() { this.stop(); },
    },
  };

  // ---------- boutons (actions du .fla), par clip puis par profondeur ----------
  const BOUTONS = {
    239: {
      44: (mc) => (mc.frame < 27 ? {
        survol(st) { mc.ch('poulpe1').visible = true; mc.ch('poulpe2').visible = false; },
        clic() { mc.gotoAndPlay('jouer'); },
      } : { clic() { mc.gotoAndPlay('finOptions'); } }),
      46: (mc) => (mc.frame < 27 ? {
        survol(st) { mc.ch('poulpe2').visible = true; mc.ch('poulpe1').visible = false; },
        clic() { mc.gotoAndPlay('options'); },
      } : {
        clic(st) {
          st.qualite = st.qualite === 'LOW' ? 'MEDIUM' : st.qualite === 'MEDIUM' ? 'HIGH' : 'LOW';
          mc.ch('options').ch('details').gotoAndStop(st.qualite);
        },
      }),
      48: (mc) => ({
        clic(st) {
          const g = st.g;
          mc.ch('options').ch('musicOffMC').visible = g.musicOn;
          g.musicOn = !g.musicOn;
          st.sons.push({ musique: g.musicOn ? 'start' : 'stop' });
        },
      }),
      50: (mc) => ({
        clic(st) {
          const g = st.g;
          mc.ch('options').ch('soundOffMC').visible = g.soundOn;
          g.soundOn = !g.soundOn;
          if (g.soundOn) son(st, 'sonSautUW');
        },
      }),
      52: (mc) => ({ clic(st) { const g = st.g; mc.ch('options').ch('helpOffMC').visible = g.helpOn; g.helpOn = !g.helpOn; } }),
    },
    249: {
      7: (mc) => (mc.frame < 25 ? { clic() { mc.gotoAndPlay('menu'); } } : {
        survol() { const p = mc.ch('poulpe1'); if (p) p.visible = true; },
        clic(st) { st.sons.push({ musique: 'stop' }); st.root.gotoAndPlay(1); },
      }),
    },
  };

  // ---------- partie seule (replay) ----------
  // stats = { game, rules, seed, t0, inp: '1 caractère par image, en base 32' }
  function create(seed, t0) {
    const st = creerScene(250);
    st.time = t0 | 0;
    st.rngEtat = graine(seed);
    st.root.gotoAndPlay('init');
    vider(st);
    return st;
  }
  function replay(stats) {
    if (!stats || stats.game !== R.GAME) throw new Error('statistiques d\'un autre jeu : ' + (stats && stats.game));
    if (stats.rules !== R.RULES) throw new Error('version des règles inattendue : ' + stats.rules + ' (attendu ' + R.RULES + ')');
    if (typeof stats.inp !== 'string') throw new Error('replay illisible');
    const st = create(stats.seed, stats.t0);
    let i = 0;
    for (; i < stats.inp.length && !st.fini; i++) {
      const inp = parseInt(stats.inp[i], 32);
      if (!(inp >= 0)) throw new Error('replay invalide à l\'image ' + i);
      image(st, inp);
    }
    return { result: st.fini ? 'fin' : 'incomplet', score: st.fini ? st.scoreFinal : st.g.score, frames: i,
      simTime: i * R.FRAME_MS / 1000, level: st.g.levelTheorique, mort: st.g.typeMort, combos: Object.assign({}, st.g.combos) };
  }

  return { R, A, MC, creerScene, image, vider, create, replay, graine, mul, rectDe, SCRIPTS, BOUTONS, TEXTES, LEVELS, dexp, dpow, dsincos };
});

'use strict';
/* ==========================================================================
   Costomate Symphonie — logique de jeu transcrite du bytecode ActionScript 1
   (sprite 116 « main »). Les noms de variables d'origine sont conservés.
   Seule différence voulue : la logique tourne à la fréquence de l'écran
   (tmod = temps écoulé en « images Flash » de 1/24 s), comme le prévoyait déjà
   le code d'origine, au lieu d'être bridée à 24 i/s.
   ========================================================================== */
const NO_INTERP = { 108: [8, 10], 60: [19, 25] };
const random = n => { n = Math.floor(n); return n > 0 ? Math.floor(Math.random() * n) : 0; };
const KEYS = {};

/* ---- frame 0 du sprite 116 : déclarations globales ---- */
function setupGlobals(G) {
  G.mcw = 600; G.mch = 500;
  G.dp_bordure = 560; G.dp_lumieres = 500; G.dp_tapis = 100; G.dp_tapisMax = 200; G.dp_ball = 50;
  G.tapisNb = 0;
  G.refrainScoreList = [[30, 90, 300, 900, 3000], [100, 500, 5000], [45, 4500], [1000, 0], [6000, 0]];
  G.suiteScoreList = [15, 30, 60, 90, 180];
  G.saviorScoreList = [10, 40, 80, 140, 200, 360, 800, 1200];
  G.chansonList = [
    { score: 7500, id: 55, string: '345345434234' },
    { score: 8000, id: 58, string: '777566687775' },
    { score: 3000, id: 50, string: '11123213221' },
    { score: 3200, id: 51, string: '12312234433' },
    { score: 1500, id: 52, string: '8765432165' },
    { score: 600, id: 56, string: '25686542' },
    { score: 650, id: 57, string: '45626612' },
    { score: 300, id: 53, string: '5536553' },
    { score: 120, id: 54, string: '66756' }
  ];
  G.tickTmod = 1;
}

function init(G) {
  G.tapisRange = 5; G.tapisY = 3;
  G.startSpeed = [0.75, 1.5, 0.5, 1.25, 1];
  G.tapisSpeed = -2;
  G.noteList = [];
  G.friction = 0.95; G.gravite = 1; G.accel = 1; G.rayon = 12;
  G.niveau = 1; G.nextLum = 2; G.deathRatio = 1;
  G.score = 0; G.flPlay = false; G.flRemove = false;
  G.tempo = 8; G.noteMax = 12;
  G.death = undefined; G.splash2 = undefined; G.remAcc = 0;
  G.attachMovie('ball', 'ball', G.dp_ball);
  G.attachMovie('bordure', 'bordure', G.dp_bordure);
  const ball = G.ball;
  ball._x = G.mcw / 2; ball._y = G.mch / 2;
  ball.vitx = 0; ball.vity = 0; ball.oldSlot = 0; ball.sol = false;
  genTapisList(G);
}

function genTapisList(G) {
  G.tapisList = [];
  for (let i = 0; i < G.tapisRange; i++) {
    const t = G.tapisList[i] = {};
    t.long = G.mcw / G.tapisRange;
    t.x = i * t.long;
    t.speed = G.startSpeed[i] * G.tapisSpeed;
    t.p = [];
    t.next = 0;
    genTapis(G, t);
  }
}

function main(G, tmod) {
  G.tmod = tmod;
  G.frict = Math.pow(G.friction, tmod);
  general(G);
  if (!G.death) control(G);
  moveTapis(G);
  if (!G.death) { moveBall(G); checkCol(G); }
  G.niveau += 0.01 * tmod;
}

function general(G) {
  const B = G.bordure;
  if (G.flPlay) {
    G.flPlay -= G.tmod;
    if (!(G.flPlay > 0)) {
      if (!G.flRemove) G.flRemove = G.noteList.length;
      playSound(G.noteList[0]);
      const n = B['note' + (G.flRemove - G.noteList.length)];
      if (n) n.gotoAndPlay('ding');
      G.noteList.shift();
      if (G.noteList.length > 0) {
        G.flPlay += G.tempo;
      } else {
        G.flPlay = false;
        B.scoreAnim.c.gotoAndStop(G.scoreId);
        B.scoreAnim.gotoAndPlay(2);
        G.score += G.scoreBonus;
      }
    }
    G.remAcc = 0;
  } else if (G.flRemove > 0) {
    // une note retirée par image Flash (1/24 s), comme à l'origine
    G.remAcc += G.tmod;
    while (G.remAcc >= 1 && G.flRemove > 0) {
      G.remAcc -= 1;
      const n = B['note' + (G.flRemove - 1)];
      if (n) n.gotoAndPlay('remove');
      G.flRemove--;
    }
  }
  if (G.death === 2) {
    const ball = G.ball, ec = G.ecraseur;
    if (ball && ec) {
      ball._height = ec._y - 10;
      ball._y = ec._y - ball._height / 2;
    }
    if (G.splash2 == null && ball && ball._height < 20) {
      const s = G.attachMovie('splash2', 'splash2', G.dp_ball + 1);
      s._x = ball._x; s._xscale = 200; s._y = 10;
    }
    if (G.ball && G.ball._height < 5) {
      const x = G.ball._x;
      G.ball.removeMovieClip();
      const s = G.attachMovie('splash', 'splash', G.dp_ball);
      s._x = x;
      G.crushDone = true;
    }
  }
}

function control(G) {
  const ball = G.ball, tmod = G.tmod;
  if (KEYS[37]) ball.vitx -= G.accel * tmod;
  if (KEYS[39]) ball.vitx += G.accel * tmod;
  if (ball.sol && KEYS[38]) ball.vity -= 12;
  if (ball.sol && KEYS[40]) ball.vity = 0;
  if (KEYS[32] && G.noteList.length > 0 && !G.flPlay) {
    G.flPlay = 3;
    getScore(G);
  }
}

function moveTapis(G) {
  const tmod = G.tmod;
  for (let i = 0; i < G.tapisList.length; i++) {
    const t = G.tapisList[i];
    t.next += t.speed * tmod;
    if (!(t.next > 0)) genTapis(G, t);
    for (let ii = 0; ii < t.p.length; ii++) {
      const p = t.p[ii];
      p.oldy = p._y;
      p._y = p._y + t.speed * tmod / G.deathRatio;
      if (ii === 0 && p._y + p._height < -50) {
        p.removeMovieClip();
        t.p.shift();
        ii--;
      }
    }
  }
}

function moveBall(G) {
  const ball = G.ball, tmod = G.tmod;
  ball.oldx = ball._x;
  ball.oldy = ball._y;
  ball.vity += G.gravite * tmod;
  ball.vitx *= G.frict;
  ball.vity *= G.frict;
  ball._rotation = ball._rotation + ball.vitx * (G.rayon / 3.141593) * tmod;
  ball.o._rotation = 0 - ball._rotation;
  ball._x = ball._x + ball.vitx * tmod;
  ball._y = ball._y + ball.vity * tmod;
}

function getEcart(G) {
  return G.rayon * 2 + 1000 / (10 + Math.sqrt(G.niveau)) + random(120);
}

function genTapis(G, t) {
  G.tapisNb = (G.tapisNb + 1) % G.dp_tapisMax;
  const p = G.attachMovie('tapis', 'tapis' + G.tapisNb, G.dp_tapis + G.tapisNb);
  p._x = t.x;
  p._y = G.mch;
  p.h = 20 + random(G.niveau);
  p._height = p.h;
  p._width = t.long;
  if (random(3) === 0) {
    p.id = random(8) + 1;
    p.plateforme.gotoAndStop(p.id + 1);
  } else {
    p.id = 0;
    p.plateforme.gotoAndStop(1);
  }
  p.oldy = p._y;
  t.p.push(p);
  t.next = p._height + getEcart(G);
}

function addNote(G, id) {
  const n = G.noteList.length;
  G.noteList.push(id);
  const mc = G.bordure.attachMovie('note', 'note' + n, n);
  mc._x = 10 + n * 14;
  mc._y = G.mch - 27;
  mc.n.gotoAndStop(id);
  playSound(id);
}

function playSound(id) { SFX.play('note' + id); }

function checkCol(G) {
  const ball = G.ball, rayon = G.rayon;
  ball.sol = false;
  if (ball._x < rayon) {
    ball._x = rayon;
    ball.vitx = Math.abs(ball.vitx);
  } else if (ball._x > G.mcw - rayon) {
    ball._x = G.mcw - rayon;
    ball.vitx = 0 - Math.abs(ball.vitx);
  }
  for (let i = 0; i < G.tapisList.length; i++) {
    const t = G.tapisList[i];
    if (ball._x > t.x && ball._x < t.x + t.long) {
      ball.currentSlot = i;
      if (ball.currentSlot < ball.oldSlot) recalLeft(G, t);
      else if (ball.currentSlot > ball.oldSlot) recalRight(G, t);
      for (let ii = 0; ii < t.p.length; ii++) {
        const p = t.p[ii];
        if (ball._y + rayon >= p._y && ball.oldy + rayon <= p.oldy + 0.1) {
          if (!G.death) ball._y = p._y - rayon;
          ball.vity = 0 - Math.abs(ball.vity);
          cogne(G, p);
          ball.sol = p;
        }
        if (ball._y - rayon <= p._y + p.h && ball.oldy - rayon >= p.oldy + p.h - 0.1) {
          ball._y = p._y + p.h + rayon;
          ball.vity = Math.abs(ball.vity);
          if (ball.vity > 6) SFX.play('aie0');
          cogne(G, p);
        }
      }
    } else if (ball._x + rayon > t.x && ball._x + rayon < t.x + t.long) {
      recalRight(G, t);
    } else if (ball._x - rayon > t.x && ball._x - rayon < t.x + t.long) {
      recalLeft(G, t);
    }
  }
  if (ball._y < rayon + 10) {
    if (ball.sol) {
      // écrasée contre le plafond
      G.ecraseur = ball.sol;
      G.death = 2;
      const x = ball._x, y = ball._y, rot = ball._rotation;
      ball.removeMovieClip();
      const c = G.createEmptyMovieClip('ball', G.dp_ball);
      c.attachMovie('ball', 'b', 1);
      c.b.yeux.gotoAndStop(2);
      c.b._rotation = rot;
      c._x = x; c._y = y;
      return;
    } else {
      ball._y = rayon + 10;
      ball.vity = Math.abs(ball.vity * 0.2);
    }
  }
  if (ball._y > G.mch + rayon) {
    ball.removeMovieClip();
    G.ball = undefined;
    SFX.play('ohnon');
    G.death = 1;
    return;
  }
  ball.oldSlot = ball.currentSlot;
}

function sideRatio(ball, p, rayon) {
  if (ball._y < p._y) return Math.sin((1 - (p._y - ball._y) / rayon) * 1.570796);
  if (ball._y > p._y + p.h) return Math.sin((1 - (ball._y - (p._y + p.h)) / rayon) * 1.570796);
  return 1;
}
function recalLeft(G, t) {
  const ball = G.ball, rayon = G.rayon;
  for (let ii = 0; ii < t.p.length; ii++) {
    const p = t.p[ii];
    if (ball._y + rayon > p._y && ball._y - rayon < p._y + p.h) {
      const ratio = sideRatio(ball, p, rayon);
      const lim = t.x + t.long + rayon * ratio;
      if (lim > ball._x) ball._x = lim;
      if (ball.vitx < -5) SFX.play('aie1');
      ball.vitx = Math.abs(ball.vitx);
      cogne(G, p);
    }
  }
}
function recalRight(G, t) {
  const ball = G.ball, rayon = G.rayon;
  for (let ii = 0; ii < t.p.length; ii++) {
    const p = t.p[ii];
    if (ball._y + rayon > p._y && ball._y - rayon < p._y + p.h) {
      const ratio = sideRatio(ball, p, rayon);
      const lim = t.x - rayon * ratio;
      if (lim < ball._x) ball._x = lim;
      if (ball.vitx > 5) SFX.play('aie1');
      ball.vitx = 0 - Math.abs(ball.vitx);
      cogne(G, p);
    }
  }
}

function cogne(G, p) {
  if (!G.flPlay && !G.flRemove && p.id > 0 && !(G.noteList.length > 12)) {
    p.play();
    p.plateforme.gotoAndStop(1);
    addNote(G, p.id);
    p.id = 0;
  }
}

function getScore(G) {
  const noteList = G.noteList, len = noteList.length;
  const first = noteList[0];
  let noteString = '';
  G.scoreBonus = len;
  G.scoreId = len > 3 ? 20 : 1;
  const addScore = (s, id) => { if (s > G.scoreBonus) { G.scoreId = id; G.scoreBonus = s; } };
  let i;
  for (i = 0; i < len; i++) noteString += noteList[i];
  // gammes montante / descendante
  if (len === 8) {
    if (first === 1) for (i = 0; i < 8; i++) { if (noteList[i] !== i + 1) break; if (i === 7) addScore(500, 12); }
    if (first === 8) for (i = 0; i < 8; i++) { if (noteList[7 - i] !== i + 1) break; if (i === 7) addScore(500, 13); }
  }
  // « Mono » : même note répétée
  const monoScores = { 2: 10, 3: 20, 4: 40, 5: 80, 6: 160, 7: 320, 8: 640, 9: 1280, 10: 2560, 11: 5120 };
  for (i = 0; i < len; i++) {
    if (noteList[i] !== first) break;
    if (monoScores[i]) addScore(monoScores[i], i);
  }
  // refrains (paires, tierces, quartes…)
  let exNote, part;
  for (let mul = 2; !(mul > len / 2); mul++) {
    let ok = true, mono = true;
    for (i = 0; i < mul; i++) {
      for (part = 1; part < len / mul; part++) {
        if (noteList[i] !== exNote && exNote != null) mono = false;
        if (noteList[i] !== noteList[i + mul * part]) ok = false;
        exNote = noteList[i];
      }
    }
    if (ok && !mono) {
      const row = G.refrainScoreList[mul - 2];
      addScore(row ? (row[part - 2] || 0) : 0, 10 + mul * 5 + part);
      break;
    }
  }
  // chansons
  for (i = 0; i < G.chansonList.length; i++) {
    const o = G.chansonList[i];
    if (o.string === noteString) { addScore(o.score, o.id); break; }
  }
  // suites
  if (len > 2) {
    const sens = noteList[1] - first;
    if (sens !== 0) {
      for (i = 2; i < len; i++) {
        if (noteList[i] - noteList[i - 1] !== sens) break;
        if (i === len - 1) addScore(G.suiteScoreList[i - 2] || 0, 12 + i);
      }
    }
  }
  // « savior »
  const noteUsed = [];
  for (i = 0; i < len; i++) if (noteUsed.indexOf(noteList[i]) < 0) noteUsed.push(noteList[i]);
  const nl = noteUsed.length;
  if (nl > 1 && nl * 2 < len) addScore(G.saviorScoreList[len - 1 - nl * 2] || 0, 42 + nl);
  if (len === 8 && nl === 8) addScore(200, 47);
}

/* ==========================================================================
   Boucle, rendu, entrées
   ========================================================================== */
let root, canvas, ctx, view = { k: 1, ox: 0, oy: 0, frac: 0 };
let muted = false;

function buildRoot() {
  root = new MovieClip('root');
  root.isRoot = true;
  EXTRA_SCRIPTS = {
    root: { 0: mc => mc.stop(), 1: mc => mc.stop() },
    116: {
      0: mc => setupGlobals(mc),
      3: mc => init(mc),
      4: mc => { mc.stop(); mc.started = true; }
    }
  };
  root.init();
}

function restart() {
  root.removeChildAt(1 + TL_OFFSET);
  root.applyFrame(1);
  updateHint();
}

function backToTitle() { // retour à l'écran d'accueil depuis une partie de Costomate
  root.removeChildAt(1 + TL_OFFSET);
  for (const k in KEYS) KEYS[k] = false;
  root.playing = false;
  root.gotoFrame(0);
  document.body.classList.remove('playing');
  updateHint();
}
function startGame() {
  SFX.unlock();
  root.playing = true;
  root.gotoFrame(1);
  document.body.classList.add('playing');
}

let tickCount = 0;
const _tick = MovieClip.prototype.tick;
MovieClip.prototype.tick = function () {
  if (this.bornTick === tickCount) return; // un clip né pendant cette image n'avance pas tout de suite
  _tick.call(this);
};
const _add = MovieClip.prototype.addChildAt;
MovieClip.prototype.addChildAt = function (c, d, name) { c.bornTick = tickCount; return _add.call(this, c, d, name); };
const _render = MovieClip.prototype.render;
MovieClip.prototype.render = function (ctx, M, cx, v) {
  const skip = NO_INTERP[this.charId] && NO_INTERP[this.charId].includes(this.frame);
  if (skip) { const f = v.frac; v.frac = 0; _render.call(this, ctx, M, cx, v); v.frac = f; }
  else _render.call(this, ctx, M, cx, v);
};

function resize() {
  const wrap = document.getElementById('stage');
  const r = wrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  view.k = canvas.width / STAGE_W;
  view.ox = 0; view.oy = 0;
}

function render(frac) {
  view.frac = frac;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ade76b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  root.render(ctx, [1, 0, 0, 1, 0, 0], null, view);
}

let last = 0, acc = 0, MODE = 'costo';
const TICK = 1000 / FPS;
function loop(now) {
  if (!last) last = now;
  let dt = now - last; last = now;
  if (dt > 100) dt = 100; // onglet en arrière-plan, etc.
  if (MODE === 'chorale') {
    renderChorale(choraleFrame(dt));
  } else {
    acc += dt;
    while (acc >= TICK) { acc -= TICK; tickCount++; root.tick(); }
    const G = root.main;
    if (G && G.started && !G.removed) main(G, dt * FPS / 1000);
    updateHint();
    render(acc / TICK);
  }
  requestAnimationFrame(loop);
}

let hintShown = false;
function updateHint() {
  const G = root && root.main;
  const dead = !!(G && G.started && (G.death === 1 || (G.death === 2 && G.crushDone)));
  if (dead !== hintShown) { hintShown = dead; document.getElementById('hint').classList.toggle('show', dead); }
}

/* ---- souris / tactile sur le bouton JOUER ---- */
function stagePoint(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * STAGE_W, (e.clientY - r.top) / r.height * STAGE_H];
}
function collectButtons(mc, out) {
  const keys = [...mc.children.keys()].sort((a, b) => a - b);
  for (const d of keys) {
    const c = mc.children.get(d);
    if (c instanceof ButtonObj && c.worldM) out.push(c);
    else if (c instanceof MovieClip) collectButtons(c, out);
  }
  return out;
}
let pressed = null;
function onPointer(e, type) {
  if (panelOpen) return;
  const [x, y] = stagePoint(e);
  const R = MODE === 'chorale' ? CH.root : root;
  const btns = collectButtons(R, []);
  let top = null;
  for (const b of btns) if (b.hit(x, y, b.worldM)) top = b; // le dernier dessiné est au-dessus
  for (const b of btns) b.state = b === top ? (type === 'down' || (type === 'move' && e.buttons) ? 4 : 2) : 1;
  const clickable = top && (MODE === 'chorale' ? CH_BUTTONS[top.charId] : root.frame === 0);
  canvas.style.cursor = clickable ? 'pointer' : 'default';
  if (type === 'down') {
    pressed = top;
    if (MODE === 'chorale' && top && CH_BUTTONS[top.charId] && top.charId !== 1072) CH_BUTTONS[top.charId](); // les fruits réagissent à l'appui
  } else if (type === 'up') {
    const p = pressed; pressed = null;
    if (top && top === p) {
      if (MODE === 'chorale') { if (top.charId === 1072) CH_BUTTONS[1072](); }
      else if (root.frame === 0) { top.state = 1; onTitleButton(top.charId); }
    } else if (MODE === 'costo' && root.frame !== 0 && hintShown) restart();
  }
}

/* ---- clavier (touches configurables dans Options) ---- */
window.addEventListener('keydown', e => {
  SFX.unlock();
  if (capturing) { e.preventDefault(); finishCapture(e); return; }
  if (panelOpen) { if (e.code === 'Escape') { e.preventDefault(); closePanel(); } return; }
  if (MODE === 'chorale') { if (e.code === 'Escape') quitChorale(); if (e.code === 'KeyM') setMuted(!muted); return; }
  const a = actionForCode(e.code);
  if (a) { KEYS[a.v] = true; e.preventDefault(); return; }
  if (e.code === 'Escape' && root.frame !== 0) { backToTitle(); return; }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (root.frame === 0) startGame(); else if (hintShown) restart();
  }
  if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') setMuted(!muted);
});
window.addEventListener('keyup', e => { const a = actionForCode(e.code); if (a) { KEYS[a.v] = false; e.preventDefault(); } });
window.addEventListener('blur', () => { for (const k in KEYS) KEYS[k] = false; });

/* ---- commandes tactiles (affichées seulement sur écran tactile) ---- */
function setupTouch() {
  document.querySelectorAll('[data-key]').forEach(el => {
    const k = +el.dataset.key;
    const on = e => { e.preventDefault(); SFX.unlock(); KEYS[k] = true; el.classList.add('on'); };
    const off = e => { e.preventDefault(); KEYS[k] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
  });
}

async function boot() {
  canvas = document.getElementById('c');
  ctx = canvas.getContext('2d');
  // images
  await Promise.all(Object.entries(LIB.bitmaps).map(([id, b]) => new Promise(res => {
    const img = new Image(); img.onload = () => { IMAGES[id] = img; res(); }; img.onerror = res; img.src = b.src;
  })));
  await SFX.load(SND);
  loadPrefs();
  addTitleButtons();
  fixScoreField();
  fixChoraleTexts();
  buildRoot();
  resize();
  window.addEventListener('resize', resize);
  canvas.addEventListener('pointermove', e => onPointer(e, 'move'));
  canvas.addEventListener('pointerdown', e => { SFX.unlock(); onPointer(e, 'down'); });
  canvas.addEventListener('pointerup', e => onPointer(e, 'up'));
  document.getElementById('mute').addEventListener('click', () => { SFX.unlock(); setMuted(!muted); });
  document.querySelector('#panel .pclose').addEventListener('click', closePanel);
  document.getElementById('quit').addEventListener('click', () => MODE === 'chorale' ? quitChorale() : backToTitle());
  setMuted(muted);
  refreshBar();
  setupTouch();
  document.getElementById('loading').remove();
  requestAnimationFrame(loop);
}

'use strict';
/* ==========================================================================
   Chorale (choral.swf) — jeu de mémoire : les fruits chantent une mélodie,
   on la rejoue en cliquant dessus. Logique transcrite du bytecode AS1.
   Scène d'origine 650×440 à 32 i/s, affichée dans le cadre 600×500.
   Ids de caractères décalés de +1000 (fusion avec la bibliothèque de Costo).
   ========================================================================== */
const CH = { W: 650, H: 440, FPS: 32, root: null, acc: 0 };
CH.k = Math.min(STAGE_W / CH.W, STAGE_H / CH.H);
CH.ox = (STAGE_W - CH.W * CH.k) / 2;
CH.oy = (STAGE_H - CH.H * CH.k) / 2;

// scripts des fruits : frame 0 = son + stop, label « sing » = joue le son, dernière = retour frame 0
function fruitScripts(sound, singFrame, lastFrame) {
  return {
    0: mc => { mc.snd = sound; mc.stop(); },
    [singFrame]: mc => SFX.play(mc.snd),
    [lastFrame]: mc => mc.gotoFrame(0)
  };
}
Object.assign(FRAME_SCRIPTS, {
  1008: { 0: mc => mc.stop() },                                            // note
  1016: { 20: mc => { mc.playing = true; mc.gotoFrame(0); },               // « Ecoutez… »
    56: mc => { mc.playing = true; mc.gotoFrame(36); } },                  // « A vous ! »
  1029: fruitScripts('ananas', 4, 34),
  1038: fruitScripts('banane', 4, 31),
  1046: fruitScripts('poire', 6, 26),
  1059: fruitScripts('pomme', 4, 28)
});
// actions des boutons (zones de clic des fruits, bouton « recommencer »)
const CH_BUTTONS = {
  1054: () => chPlayNote(0), 1035: () => chPlayNote(1),
  1024: () => chPlayNote(2), 1044: () => chPlayNote(3),
  1072: () => { const R = CH.root; R.noteMax = 0; R.melodie = ''; R.flPlay = null; R.playing = true; R.gotoFrame(0); }
};

const CH_ROOT_SCRIPTS = {
  36: R => { R.compt = 15; R.noteMax = 4; R.waitTime = 20; },
  57: R => { // attente sur « cliquer pour commencer » (démarre seule au bout d'un moment)
    if (R.compt > 0) { R.compt--; R.playing = true; R.gotoFrame(37); }
    else { R.playing = true; R.gotoFrame(59); }
  },
  59: R => { for (const s of ['ananas', 'banane', 'poire', 'pomme']) SFX.play(s); },
  65: R => chInit(R),
  66: R => { R.stop(); R.started = true; },
  69: R => { R.started = false; if (R.mes) R.mes.removeMovieClip(); if (R.notes) R.notes.removeMovieClip(); },
  75: R => { R.compt = 20; },
  77: R => { if (R.compt > 0) { R.compt--; R.playing = true; R.gotoFrame(76); } },
  83: R => { R.score = R.melodie.length; R.stop(); }
};

function chInit(R) {
  R.melodie = [random(R.noteMax), random(R.noteMax)];
  R.attachMovie('choral:ecoutez', 'mes', 2);
  R.attachMovie('choral:empty', 'notes', 1);
  R.notes._y = 440;
  for (let i = 0; i < R.melodie.length; i++) {
    const n = R.notes.attachMovie('choral:note', 'n' + i, i);
    n._x = 20 + i * 16;
  }
  chInitSong(R);
}
function chMain(R, tmod) {
  if (!R.flPlay) return;
  if (R.wait > 0) { R.wait -= tmod; return; }
  if (R.currentNote < R.melodie.length) {
    const f = R['f' + R.melodie[R.currentNote]];
    if (f) f.gotoAndPlay('sing');
    const n = R.notes && R.notes['n' + R.currentNote]; if (n) n.play();
    R.wait = R.waitTime;
    R.currentNote++;
  } else chInitPlay(R);
}
function chPlayNote(n) {
  const R = CH.root;
  if (R.flPlay == null) { R.playing = true; R.gotoFrame(59); return; }
  if (R.flPlay !== false) return;
  if (n === R.melodie[R.currentNote]) {
    const f = R['f' + n]; if (f) f.gotoAndPlay('sing');
    const nn = R.notes && R.notes['n' + R.currentNote]; if (nn) nn.play();
    R.currentNote++;
    if (R.currentNote === R.melodie.length) chInitSong(R);
  } else { R.playing = true; R.gotoFrame(69); }
}
function chInitSong(R) {
  R.flPlay = true;
  R.mes.gotoAndPlay('ecoutez');
  let rand;
  do { rand = random(R.noteMax); } while (R.melodie[R.melodie.length - 1] === rand);
  R.melodie.push(rand);
  const i = R.melodie.length - 1;
  const n = R.notes.attachMovie('choral:note', 'n' + i, i);
  n._x = 20 + i * 16;
  R.currentNote = 0;
  R.wait = 40;
}
function chInitPlay(R) {
  R.mes.gotoAndPlay('trans1');
  R.flPlay = false;
  R.currentNote = 0;
}

/* ---------- entrée / sortie du mode Chorale ---------- */
function startChorale() {
  SFX.unlock();
  EXTRA_SCRIPTS.root2 = CH_ROOT_SCRIPTS;
  const R = new MovieClip('root2');
  R.isRoot = true;
  R.flPlay = null;
  CH.root = R; CH.acc = 0;
  R.init();
  MODE = 'chorale';
  document.body.classList.add('chorale');
  refreshBar();
}
function quitChorale() {
  CH.root = null;
  MODE = 'costo';
  document.body.classList.remove('chorale');
  refreshBar();
}
function choraleFrame(dt) {
  const R = CH.root; if (!R) return 0;
  const TK = 1000 / CH.FPS;
  CH.acc += dt;
  while (CH.acc >= TK) { CH.acc -= TK; tickCount++; R.tick(); }
  if (R.started) chMain(R, dt * 24 / 1000);
  return CH.acc / TK;
}
function renderChorale(frac) {
  view.frac = frac;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ade76b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // la scène d'origine (650×440) est découpée : ce qui est posé en dehors reste invisible
  ctx.save();
  ctx.beginPath();
  ctx.rect(CH.ox * view.k, CH.oy * view.k, CH.W * CH.k * view.k, CH.H * CH.k * view.k);
  ctx.clip();
  CH.root.render(ctx, [CH.k, 0, 0, CH.k, CH.ox, CH.oy], null, view);
  ctx.restore();
}

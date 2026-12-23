'use strict';
/* ==========================================================================
   Menus AIDE et OPTIONS (ajouts — absents du SWF d'origine)
   Titres et noms de combos rendus avec la police vectorielle du jeu.
   ========================================================================== */
const FONT = 1069; // Pleasantly Plump complète (chiffres, métriques) récupérée dans choral.swf
const ACTIONS = [
  { id: 'left', v: 37, label: 'Rouler à gauche' },
  { id: 'right', v: 39, label: 'Rouler à droite' },
  { id: 'jump', v: 38, label: 'Sauter' },
  { id: 'stop', v: 40, label: 'Stopper le rebond' },
  { id: 'play', v: 32, label: 'Jouer la mélodie' }
];
const DEFAULT_BINDS = {
  left: { code: 'ArrowLeft', label: '←' }, right: { code: 'ArrowRight', label: '→' },
  jump: { code: 'ArrowUp', label: '↑' }, stop: { code: 'ArrowDown', label: '↓' },
  play: { code: 'Space', label: 'Espace' }
};
const STORE = 'costomate-symphonie.v1';
let BINDS = JSON.parse(JSON.stringify(DEFAULT_BINDS));
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(STORE) || '{}');
    if (p.binds) for (const a of ACTIONS) if (p.binds[a.id] && p.binds[a.id].code) BINDS[a.id] = p.binds[a.id];
    if (p.muted) { muted = true; SFX.setMuted(true); }
  } catch (e) { }
}
function savePrefs() {
  try { localStorage.setItem(STORE, JSON.stringify({ binds: BINDS, muted })); } catch (e) { }
}
function keyLabel(e) {
  const c = e.code;
  const named = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Espace', Enter: 'Entrée',
    NumpadEnter: 'Entrée (pavé)', ShiftLeft: 'Maj gauche', ShiftRight: 'Maj droite', ControlLeft: 'Ctrl gauche',
    ControlRight: 'Ctrl droite', AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Backspace: 'Retour arr.',
    MetaLeft: 'Cmd', MetaRight: 'Cmd', CapsLock: 'Verr. maj'
  };
  if (named[c]) return named[c];
  if (c.startsWith('Numpad')) return 'Pavé ' + c.slice(6);
  if (e.key && e.key.length === 1) return e.key.toUpperCase();
  return e.key || c;
}
function actionForCode(code) { for (const a of ACTIONS) if (BINDS[a.id] && BINDS[a.id].code === code) return a; return null; }

/* ---------- police du jeu ---------- */
let ADV = null;
function fontAdvances() {
  if (ADV) return ADV;
  const FF = LIB.fonts[FONT];
  if (FF.adv) { ADV = {}; FF.adv.forEach((a, i) => { ADV[i] = a / 1024; }); return ADV; }
  const sum = {}, n = {};
  for (const t of Object.values(LIB.texts)) for (const r of t.r) {
    if (r.font !== FONT) continue;
    for (let i = 0; i + 1 < r.g.length; i++) {
      const g = r.g[i][0], d = (r.g[i + 1][1] - r.g[i][1]) / (r.h / 20);
      sum[g] = (sum[g] || 0) + d; n[g] = (n[g] || 0) + 1;
    }
  }
  ADV = {};
  for (const g in sum) ADV[g] = sum[g] / n[g];
  return ADV;
}
function glyphIndex(ch) {
  const F = LIB.fonts[FONT];
  const plain = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const c of [ch, plain, plain.toLowerCase(), plain.toUpperCase()]) {
    const i = F.codes.indexOf(c.charCodeAt(0));
    if (i >= 0) return i;
  }
  return -1;
}
// mise en page d'un mot : glyphes, position x (px) pour une hauteur de police hp (px)
function layoutWord(str, hp) {
  const F = LIB.fonts[FONT], adv = fontAdvances(), s = hp / 51.2;
  const out = []; let x = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const ch of str) {
    const gi = glyphIndex(ch);
    if (gi < 0) { x += hp * 0.35; continue; }
    const gb = F.gb[gi];
    out.push([gi, x]);
    if (F.g[gi]) {
      x0 = Math.min(x0, x + gb[0] * s); x1 = Math.max(x1, x + gb[1] * s);
      y0 = Math.min(y0, gb[2] * s); y1 = Math.max(y1, gb[3] * s);
    }
    x += (adv[gi] != null ? adv[gi] : (gb[1] - gb[0]) / 51.2 + 0.08) * hp;
  }
  return { g: out, b: [x0, x1, y0, y1] };
}
let synth = 0;
function wordText(str, hp, color) {
  const L = layoutWord(str, hp);
  const id = 'w' + (++synth);
  LIB.texts[id] = { b: L.b, m: [1, 0, 0, 1, 0, 0], r: [{ font: FONT, c: color, y: 0, h: hp * 20, g: L.g }] };
  return id;
}
// rend un caractère du SWF (texte, forme) dans un petit canvas
function inkBounds(id) {
  const t = LIB.texts[id];
  if (!t) return charBounds(id);
  let b = null;
  for (const r of t.r) {
    const F = LIB.fonts[r.font], s = r.h / 1024;
    for (const [gi, x] of r.g) {
      const g = F.gb[gi]; if (!F.g[gi]) continue;
      b = bboxUnion(b, [x + g[0] * s, x + g[1] * s, r.y + g[2] * s, r.y + g[3] * s]);
    }
  }
  if (!b) return charBounds(id);
  b = bboxTransform(b, tlMatrix(t.m));
  const pad = (b[3] - b[2]) * 0.06;
  return [b[0] - pad, b[1] + pad, b[2] - pad, b[3] + pad];
}
function charCanvas(id, hpx, cls) {
  const b = inkBounds(id);
  const cv = document.createElement('canvas');
  if (!b) return cv;
  const dpr = Math.min(window.devicePixelRatio || 1, 3) * 1.5;
  const w = b[1] - b[0], h = b[3] - b[2], k = hpx / h * dpr;
  cv.width = Math.max(1, Math.ceil(w * k)); cv.height = Math.max(1, Math.ceil(h * k));
  cv.style.height = (hpx / 16) + 'em';
  cv.style.width = (w * hpx / h / 16) + 'em';
  if (cls) cv.className = cls;
  const c = cv.getContext('2d');
  createChar(id).render(c, [1, 0, 0, 1, -b[0], -b[2]], null, { k, ox: 0, oy: 0, frac: 0 });
  return cv;
}

/* ---------- boutons du menu de l'écran titre (JOUER, AIDE, OPTIONS) ----------
   Le fond HD ne contient plus le menu : les mots sont redessinés avec la police
   du jeu, aux positions et couleurs du bouton JOUER d'origine (+ légère ombre). */
const MENU_UP = [220, 201, 216, 255], MENU_OVER = [153, 0, 153, 255], MENU_SHADOW = [86, 40, 78, 150];
function recolorText(id, color) {
  const t = LIB.texts[id], nid = 'w' + (++synth);
  LIB.texts[nid] = { b: t.b, m: t.m, r: t.r.map(r => Object.assign({}, r, { c: color })) };
  return nid;
}
const shifted = (m, dx, dy) => [m[0], m[1], m[2], m[3], m[4] + dx * 20, m[5] + dy * 20];
function addTitleButtons() {
  // JOUER : bouton d'origine (textes 112/113), on ajoute l'ombre
  const j = LIB.buttons[114], jm = j[0].m;
  j.unshift({ states: 15, id: recolorText(112, MENU_SHADOW), depth: 0, m: shifted(jm, 1, 1.6) });
  // AIDE / OPTIONS : mêmes proportions que JOUER, aux emplacements du menu d'origine
  const items = [['aide', 'aide', 135, 216], ['options', 'options', 232, 382]];
  const sy = 1.5215606689453125, baseY = 492.6;
  items.forEach(([key, str, X0, X1], n) => {
    const up = wordText(str, 16, MENU_UP);
    const b = LIB.texts[up].b;
    const sx = (X1 - X0) / (b[1] - b[0]);
    const m = [sx, 0, 0, sy, (X0 - b[0] * sx) * 20, (baseY - b[3] * sy) * 20];
    LIB.buttons['btn_' + key] = [
      { states: 15, id: recolorText(up, MENU_SHADOW), depth: 0, m: shifted(m, 1, 1.6) },
      { states: 1, id: up, depth: 1, m },
      { states: 14, id: recolorText(up, MENU_OVER), depth: 1, m }
    ];
    LIB.root.frames[0].push({ depth: 3 + n, id: 'btn_' + key, s: 900000 + n, m: [1, 0, 0, 1, 0, 0], cx: null, name: null });
    lastSx = sx;
  });
  // CHORALE : même échelle qu'OPTIONS, à la place de HIGHSCORE
  const up = wordText('chorale', 16, MENU_UP), b = LIB.texts[up].b, X0 = 395;
  const m = [lastSx, 0, 0, sy, (X0 - b[0] * lastSx) * 20, (baseY - b[3] * sy) * 20];
  LIB.buttons.btn_chorale = [
    { states: 15, id: recolorText(up, MENU_SHADOW), depth: 0, m: shifted(m, 1, 1.6) },
    { states: 1, id: up, depth: 1, m },
    { states: 14, id: recolorText(up, MENU_OVER), depth: 1, m }
  ];
  LIB.root.frames[0].push({ depth: 5, id: 'btn_chorale', s: 900002, m: [1, 0, 0, 1, 0, 0], cx: null, name: null });
  const X1 = X0 + (b[1] - b[0]) * lastSx;
  STAMP.x = X1 + 2; STAMP.y = 458;
  STAMP.text = wordText('mode fun', 9, STAMP.color);
  LIB.root.frames[0].push({ depth: 6, id: 'stamp', s: 900003, m: [1, 0, 0, 1, STAMP.x * 20, STAMP.y * 20], cx: null, name: null });
}
let lastSx = 1;
/* tampon « Mode Fun » (encre rouge, légèrement penché) */
const STAMP = { color: [214, 32, 40, 235] };
class StampObj extends DisplayObject {
  localBounds() { return [-36, 36, -10, 10]; }
  render(ctx, M, cx, view) {
    const t = LIB.texts[STAMP.text], tb = t.b;
    const a = 13 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const R = mmul(M, [c, s, -s, c, 0, 0]);
    const w = tb[1] - tb[0] + 12, h = tb[3] - tb[2] + 8, k = view.k;
    ctx.setTransform(R[0] * k, R[1] * k, R[2] * k, R[3] * k, R[4] * k + view.ox, R[5] * k + view.oy);
    ctx.fillStyle = 'rgba(255,240,244,.92)';
    ctx.strokeStyle = colStr(STAMP.color, cx);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill(); ctx.stroke();
    ctx.lineWidth = .7;
    ctx.beginPath(); ctx.roundRect(-w / 2 + 2.2, -h / 2 + 2.2, w - 4.4, h - 4.4, 2.5); ctx.stroke();
    const TO = new TextObj(STAMP.text);
    TO.render(ctx, mmul(R, [1, 0, 0, 1, -(tb[0] + tb[1]) / 2, -(tb[2] + tb[3]) / 2]), cx, view);
  }
}
const _createChar = createChar;
createChar = function (id) { return id === 'stamp' ? new StampObj(id) : _createChar(id); };
/* score de Costo : police d'origine (Pleasantly Plump), calé dans la bande blanche en bas à droite */
function fixScoreField() {
  const e = LIB.edittexts[63], F = LIB.fonts[FONT], h = SCORE_BAND.size;
  const g = F.gb[F.codes.indexOf(48)], s = h / 51.2;           // encre du « 0 »
  const base = (SCORE_BAND.top + SCORE_BAND.bottom) / 2 - (g[2] + g[3]) * s / 2;
  e.font = FONT; e.h = h; e.align = 2;
  // le champ est posé en (450.95, 469.15) dans la bordure
  e.b = [-6, SCORE_BAND.right - 450.95 + 2, base - 2 - F.asc * h / 1024 - 469.15, 40];
}
const SCORE_BAND = { top: 471, bottom: 499, right: 586, size: 22 };
function onTitleButton(id) {
  if (id === 114) startGame();
  else if (id === 'btn_chorale') startChorale();
  else if (id === 'btn_aide') openPanel('aide');
  else if (id === 'btn_options') openPanel('options');
}

/* ---------- panneaux ---------- */
let panelOpen = null, capturing = null;
const PINK = [187, 149, 179, 255], PURPLE = [153, 0, 153, 255];
const NOTE_NAMES = ['do', 'ré', 'mi', 'fa', 'sol', 'la', 'si', 'do aigu'];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
function heading(str, size) { const h = el('div', 'ph'); h.appendChild(charCanvas(wordText(str, 40, PURPLE), size || 30)); return h; }
function pills(seq, group) {
  const s = el('span', 'pills');
  seq.forEach((n, i) => {
    const c = charCanvas(50 + n, 18); c.title = NOTE_NAMES[n - 1];
    if (group && i && i % group === 0) c.style.marginLeft = '.45em';
    s.appendChild(c);
  });
  return s;
}
function comboName(id, size) { return charCanvas(LIB.sprites[107].frames[id - 1][0].id, size || 15, 'cn'); }
function kbd(a) { return `<kbd>${BINDS[a] ? escapeHtml(BINDS[a].label) : '—'}</kbd>`; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

const rep = (m, n) => Array.from({ length: n }, () => m).flat();
function comboTable(rows) {
  // rows: [comboId, règle (html), points, exemple?]
  const t = el('div', 'ctab');
  for (const [id, rule, pts, ex, grp] of rows) {
    const r = el('div', 'crow');
    const n = el('div', 'cname'); n.appendChild(comboName(id)); r.appendChild(n);
    const d = el('div', 'crule', rule); if (ex) d.appendChild(pills(ex, grp)); r.appendChild(d);
    r.appendChild(el('div', 'cpts', pts));
    t.appendChild(r);
  }
  return t;
}

function buildAide(body) {
  body.appendChild(heading('le jeu'));
  body.appendChild(el('p', '', `Ta tomate rebondit sur des tapis qui montent sans arrêt vers le plafond. Reste dessus le plus longtemps possible&nbsp;:`));
  body.appendChild(el('ul', '', `<li><b>Ne tombe pas</b> par le bas de l'écran.</li><li><b>Ne te fais pas écraser</b> : si un tapis te plaque contre le plafond, c'est fini.</li><li>Avec le temps, les tapis arrivent plus serrés et peuvent être plus épais.</li>`));

  body.appendChild(heading('commandes'));
  const c = el('div', 'keys');
  for (const a of ACTIONS) c.appendChild(el('div', 'krow', `${kbd(a.id)}<span>${a.label}</span>`));
  body.appendChild(c);
  body.appendChild(el('p', 'small', `Tu peux sauter quand tu touches un tapis. « Stopper le rebond » arrête ta tomate net sur le tapis. Touches modifiables dans <b>Options</b>.`));

  body.appendChild(heading('les notes'));
  const p = el('p', '', `Certains tapis sont colorés. Touche-les (dessus, dessous ou sur le côté) pour récolter leur note, qui s'aligne en bas de l'écran (13 notes maximum). Chaque couleur est une note de la gamme&nbsp;: `);
  const legend = el('div', 'legend');
  for (let n = 1; n <= 8; n++) { const it = el('span', 'lg'); it.appendChild(pills([n])); it.appendChild(document.createTextNode(NOTE_NAMES[n - 1])); legend.appendChild(it); }
  body.appendChild(p); body.appendChild(legend);
  body.appendChild(el('p', '', `Appuie sur ${kbd('play')} pour <b>jouer ta mélodie</b>. Tu gagnes alors <b>1 point par note</b>… ou les points du <b>meilleur combo</b> reconnu, s'il rapporte plus. Pendant la lecture puis l'effacement des notes, tu ne peux pas en récolter de nouvelles.`));

  body.appendChild(heading('combos'));
  body.appendChild(el('p', 'small', 'Seul le meilleur combo de la mélodie compte. Chaque exemple ci-dessous déclenche réellement le combo indiqué.'));
  body.appendChild(el('h3', '', 'Mono — la même note répétée'));
  body.appendChild(comboTable([
    [2, '3 fois', 10, rep([5], 3)], [3, '4 fois', 20, rep([2], 4)], [4, '5 fois', 40, rep([7], 5)],
    [5, '6 fois', 80, rep([3], 6)], [6, '7 fois', 160, rep([8], 7)], [7, '8 fois', 320, rep([4], 8)],
    [8, '9 fois', 640, rep([1], 9)], [9, '10 fois', 1280, rep([6], 10)], [10, '11 fois', 2560, rep([5], 11)],
    [11, '12 fois ou plus', 5120, rep([2], 12)]
  ]));
  body.appendChild(el('h3', '', 'Suites — notes à intervalle régulier (montantes ou descendantes)'));
  body.appendChild(comboTable([
    [14, '3 notes', 15, [1, 2, 3]], [15, '4 notes', 30, [2, 4, 6, 8]], [16, '5 notes', 60, [8, 7, 6, 5, 4]],
    [17, '6 notes', 90, [2, 3, 4, 5, 6, 7]], [18, '7 notes', 180, [7, 6, 5, 4, 3, 2, 1]]
  ]));
  body.appendChild(el('h3', '', 'Gammes — les 8 notes dans l\'ordre'));
  body.appendChild(comboTable([
    [12, 'Montante', 500, [1, 2, 3, 4, 5, 6, 7, 8]], [13, 'Descendante', 500, [8, 7, 6, 5, 4, 3, 2, 1]],
    [47, 'Les 8 notes, toutes différentes, dans n\'importe quel ordre', 200, [3, 8, 1, 6, 2, 7, 4, 5]]
  ]));
  body.appendChild(el('h3', '', 'Refrains — un motif répété à l\'identique, sans note en trop'));
  body.appendChild(comboTable([
    [22, 'Motif de 2 notes × 2', 30, rep([1, 3], 2), 2], [23, '2 notes × 3', 90, rep([4, 6], 3), 2],
    [24, '2 notes × 4', 300, rep([2, 7], 4), 2], [25, '2 notes × 5', 900, rep([8, 5], 5), 2], [26, '2 notes × 6', 3000, rep([3, 1], 6), 2],
    [27, 'Motif de 3 notes × 2', 100, rep([1, 3, 5], 2), 3], [28, '3 notes × 3', 500, rep([6, 2, 4], 3), 3],
    [29, '3 notes × 4', 5000, rep([5, 8, 1], 4), 3],
    [32, 'Motif de 4 notes × 2', 45, rep([1, 4, 2, 6], 2), 4], [33, '4 notes × 3', 4500, rep([7, 3, 5, 3], 3), 4],
    [37, 'Motif de 5 notes × 2', 1000, rep([2, 6, 4, 8, 1], 2), 5], [42, 'Motif de 6 notes × 2', 6000, rep([1, 5, 3, 7, 2, 8], 2), 6]
  ]));
  body.appendChild(el('p', 'small', 'Le motif ne doit pas être une seule note répétée (ça, c\'est du Mono).'));
  body.appendChild(el('h3', '', 'Savior — beaucoup de notes, peu de notes différentes'));
  body.appendChild(comboTable([
    [44, '2 notes différentes, au moins 5 notes', '10 à 1200', [1, 2, 2, 1, 1]],
    [45, '3 notes différentes, au moins 7 notes', '10 à 360', [3, 5, 3, 7, 5, 3, 7]],
    [46, '4 notes différentes, au moins 9 notes', '10 à 140', [1, 2, 4, 1, 6, 2, 4, 6, 1]]
  ]));
  body.appendChild(el('p', 'small', 'Plus la mélodie est longue, plus ça rapporte : 10, 40, 80, 140, 200, 360, 800 puis 1200 points.'));
  body.appendChild(el('h3', '', 'Musiques — joue l\'air exact'));
  const songs = [[50, '11123213221', 3000], [51, '12312234433', 3200], [53, '5536553', 300], [54, '66756', 120],
    [52, '8765432165', 1500], [55, '345345434234', 7500], [56, '25686542', 600], [57, '45626612', 650], [58, '777566687775', 8000]];
  body.appendChild(comboTable(songs.map(([id, s, pts]) => [id, '', pts, [...s].map(Number)])));
  body.appendChild(el('h3', '', 'Et sinon…'));
  body.appendChild(comboTable([[20, 'Plus de 3 notes sans aucun combo : 1 point par note.', '+1/note', [1, 5, 2, 7, 4]]]));

  body.appendChild(heading('chorale'));
  body.appendChild(el('p', '', `<b>Mode Fun</b>, le score n'y compte pas. Les quatre fruits chantent une mélodie : écoute, puis clique-les dans le même ordre quand « A vous ! » s'affiche. À chaque réussite, la mélodie s'allonge d'une note. À la première erreur, c'est perdu : ton score est la longueur de la mélodie. Attends qu'un fruit ait fini de chanter avant de le recliquer. <kbd>Échap</kbd> ramène au menu.`));
}

function buildOptions(body) {
  body.appendChild(heading('touches'));
  body.appendChild(el('p', 'small', 'Clique sur une touche puis appuie sur la nouvelle. Échap pour annuler. Réglages gardés sur cet appareil.'));
  const list = el('div', 'binds');
  for (const a of ACTIONS) {
    const row = el('div', 'brow');
    row.appendChild(el('span', '', a.label));
    const b = el('button', 'bkey', escapeHtml(BINDS[a.id] ? BINDS[a.id].label : '—'));
    b.type = 'button'; b.dataset.act = a.id;
    b.addEventListener('click', () => startCapture(a.id, b));
    row.appendChild(b);
    list.appendChild(row);
  }
  body.appendChild(list);
  const reset = el('button', 'btn2', 'Touches par défaut'); reset.type = 'button';
  reset.addEventListener('click', () => { BINDS = JSON.parse(JSON.stringify(DEFAULT_BINDS)); savePrefs(); refreshBar(); openPanel('options'); });
  body.appendChild(reset);

  body.appendChild(heading('son'));
  const row = el('label', 'toggle');
  const cb = el('input'); cb.type = 'checkbox'; cb.checked = !muted;
  cb.addEventListener('change', () => { setMuted(!cb.checked); if (cb.checked) SFX.play('note5'); });
  row.appendChild(cb); row.appendChild(el('span', '', 'Activer le son'));
  body.appendChild(row);
}
function startCapture(act, btn) {
  document.querySelectorAll('.bkey.wait').forEach(b => { b.classList.remove('wait'); b.innerHTML = escapeHtml(BINDS[b.dataset.act] ? BINDS[b.dataset.act].label : '—'); });
  capturing = { act, btn };
  btn.classList.add('wait'); btn.textContent = 'Appuie…';
}
function finishCapture(e) {
  const { act, btn } = capturing; capturing = null;
  btn.classList.remove('wait');
  if (e.code !== 'Escape') {
    const nb = { code: e.code, label: keyLabel(e) };
    const other = actionForCode(e.code);
    if (other && other.id !== act) BINDS[other.id] = BINDS[act]; // échange si déjà utilisée
    BINDS[act] = nb;
    savePrefs(); refreshBar();
    document.querySelectorAll('.bkey').forEach(b => b.innerHTML = escapeHtml(BINDS[b.dataset.act] ? BINDS[b.dataset.act].label : '—'));
  } else btn.innerHTML = escapeHtml(BINDS[act] ? BINDS[act].label : '—');
}

function openPanel(which) {
  SFX.unlock();
  const p = document.getElementById('panel');
  const body = p.querySelector('.pbody');
  body.innerHTML = ''; body.scrollTop = 0;
  p.querySelector('.ptitle').innerHTML = '';
  p.querySelector('.ptitle').appendChild(charCanvas(wordText(which, 40, [255, 255, 255, 255]), 44));
  (which === 'aide' ? buildAide : buildOptions)(body);
  p.classList.add('show');
  panelOpen = which;
  for (const k in KEYS) KEYS[k] = false;
  p.querySelector('.pclose').focus();
}
function closePanel() {
  if (!panelOpen) return;
  capturing = null;
  document.getElementById('panel').classList.remove('show');
  panelOpen = null;
  canvas.focus && canvas.focus();
}
function setMuted(m) {
  muted = m; SFX.setMuted(m); savePrefs();
  document.getElementById('mute').textContent = m ? '🔇' : '🔊';
}
function refreshBar() {
  if (typeof MODE !== 'undefined' && MODE === 'chorale') {
    document.getElementById('keys').innerHTML = 'Écoute les fruits, puis clique-les dans le même ordre · <kbd>Échap</kbd> menu · <kbd>M</kbd> son';
    return;
  }
  document.getElementById('keys').innerHTML =
    `${kbd('left')}${kbd('right')} rouler · ${kbd('jump')} sauter · ${kbd('stop')} stopper le rebond · ${kbd('play')} jouer les notes · <kbd>M</kbd> son · <kbd>Échap</kbd> menu`;
}

/* ---------- textes refaits avec une police du SWF ---------- */
// avances d'une police sans métriques : déduites des textes statiques qui l'utilisent
function advancesFor(fontId) {
  const F = LIB.fonts[fontId];
  if (F.adv) { const o = {}; F.adv.forEach((a, i) => { o[i] = a / 1024; }); return o; }
  const sum = {}, n = {};
  for (const t of Object.values(LIB.texts)) for (const r of t.r) {
    if (r.font !== fontId) continue;
    for (let i = 0; i + 1 < r.g.length; i++) {
      const g = r.g[i][0], d = (r.g[i + 1][1] - r.g[i][1]) / (r.h / 20);
      sum[g] = (sum[g] || 0) + d; n[g] = (n[g] || 0) + 1;
    }
  }
  const o = {}; for (const g in sum) o[g] = sum[g] / n[g]; return o;
}
// remplace le contenu d'un texte statique en gardant police, couleur, taille et centrage
function retext(id, str) {
  const t = LIB.texts[id], r0 = t.r[0], F = LIB.fonts[r0.font], adv = advancesFor(r0.font);
  const before = inkBounds(id), hp = r0.h / 20, recs = [];
  let x = 0;
  for (const ch of str) {
    let gi = F.codes.indexOf(ch.charCodeAt(0)), scale = 1;
    if (gi < 0 && ch !== ch.toLowerCase()) { gi = F.codes.indexOf(ch.toLowerCase().charCodeAt(0)); scale = 1.3; } // capitale absente : minuscule agrandie
    if (gi < 0) { x += hp * 0.32; continue; }
    const h = r0.h * scale;
    let r = recs[recs.length - 1];
    if (!r || r.h !== h) { r = { font: r0.font, c: r0.c, y: r0.y, h, g: [] }; recs.push(r); }
    r.g.push([gi, x]);
    x += (adv[gi] != null ? adv[gi] : 0.5) * hp * scale;
  }
  t.r = recs;
  const after = inkBounds(id), dx = (before[0] + before[1]) / 2 - (after[0] + after[1]) / 2;
  for (const r of t.r) for (const g of r.g) g[1] += dx;
}
function fixChoraleTexts() {
  retext(1064, 'Clique pour lancer la partie'); // ombre verte
  retext(1065, 'Clique pour lancer la partie'); // texte blanc
}

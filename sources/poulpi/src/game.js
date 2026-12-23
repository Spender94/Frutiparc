// Poulpi — affichage, clavier, souris et sons.
// Le jeu lui-même (scénarios, scripts, règles) est dans src/core.js, partagé avec le serveur ;
// ce fichier ne fait que le dessiner, lui passer les touches et jouer ce qu'il demande.
(function () {
'use strict';
const C = window.PoulpiCore, A = window.POULPI_ASSETS, R = C.R;

// ---------- points d'intégration (voir README) : à définir avant de charger ce script ----------
const CFG = Object.assign({ container: '#poulpi', seed: null, getSeed: null, submitScore: null,
  canPlay: null, onCannotPlay: null, onGameStart: null, onGameEnd: null }, window.PoulpiConfig || {});
const root = typeof CFG.container === 'string' ? document.querySelector(CFG.container) : CFG.container;
if (!root) { console.error('[Poulpi] conteneur introuvable :', CFG.container); return; }
root.classList.add('poulpi');
const cv = document.createElement('canvas');
let ctx = cv.getContext('2d');
root.appendChild(cv);

// ---------- images ----------
const IMAGES = {};
const pretes = Object.keys(A.images).map((id) => new Promise((ok) => {
  const im = new Image(); im.onload = im.onerror = ok; im.src = A.images[id]; IMAGES[id] = im;
}));

// ---------- dessins : tracés compilés une fois ----------
const RAYON = 819.2;                                   // le carré d'un dégradé Flash : 16384 twips
function inverse(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return null;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
const transforme = (chemin, m) => { const p = new Path2D(); p.addPath(chemin, new DOMMatrix(m)); return p; };
// Les arêtes que deux aplats d'un même dessin partagent : le canvas y laisse un filet clair
// (chaque aplat est lissé séparément), que Flash n'a pas. On repasse ces arêtes d'un trait fin.
const RE_CMD = /([MLQZ])([^MLQZ]*)/g;
function segments(d) {
  const out = []; let x = 0, y = 0, sx = 0, sy = 0, m;
  RE_CMD.lastIndex = 0;
  while ((m = RE_CMD.exec(d))) {
    const v = m[2].trim() ? m[2].trim().split(/[ ,]+/).map(Number) : [];
    if (m[1] === 'M') { x = sx = v[0]; y = sy = v[1]; }
    else if (m[1] === 'L') { out.push([x, y, null, null, v[0], v[1]]); x = v[0]; y = v[1]; }
    else if (m[1] === 'Q') { out.push([x, y, v[0], v[1], v[2], v[3]]); x = v[2]; y = v[3]; }
    else { x = sx; y = sy; }
  }
  return out;
}
const cleSeg = (s) => { const a = s[0] + ',' + s[1], b = s[4] + ',' + s[5]; return (a < b ? a + '|' + b : b + '|' + a) + '|' + (s[2] === null ? '' : s[2] + ',' + s[3]); };
function compiler(f) {
  if (f.z) return f.z;
  const compte = new Map(), releve = [];
  for (const op of f.ops) {
    if (!op.f || f.texte) { releve.push(null); continue; }
    const segs = segments(op.d); releve.push(segs);
    for (const s of segs) { const k = cleSeg(s); compte.set(k, (compte.get(k) || 0) + 1); }
  }
  f.z = f.ops.map((op, i) => {
    const o = { op, chemin: new Path2D(op.d) };
    if (op.m) o.chemin = transforme(o.chemin, op.m);
    if (op.f && op.f.g) { const inv = inverse(op.f.g.m); o.cheminDeg = inv ? transforme(o.chemin, inv) : null; }
    if (releve[i]) {
      let d = '', fx = NaN, fy = NaN;
      for (const s of releve[i]) {
        if (compte.get(cleSeg(s)) < 2) { fx = NaN; continue; }
        if (s[0] !== fx || s[1] !== fy) d += 'M' + s[0] + ' ' + s[1];
        d += s[2] === null ? 'L' + s[4] + ' ' + s[5] : 'Q' + s[2] + ' ' + s[3] + ' ' + s[4] + ' ' + s[5];
        fx = s[4]; fy = s[5];
      }
      if (d) { o.couture = new Path2D(d); if (op.f.g) { const inv = inverse(op.f.g.m); o.couture = inv ? transforme(o.couture, inv) : null; } }
    }
    return o;
  });
  return f.z;
}

// ---------- couleurs ----------
// cx = [×r, ×v, ×b, ×a (256 = 1), +r, +v, +b, +a] : la transformation de couleur d'un placement
function cxMul(P, E) {
  if (!P) return E; if (!E) return P;
  return [P[0] * E[0] / 256, P[1] * E[1] / 256, P[2] * E[2] / 256, P[3] * E[3] / 256,
    P[0] * E[4] / 256 + P[4], P[1] * E[5] / 256 + P[5], P[2] * E[6] / 256 + P[6], P[3] * E[7] / 256 + P[7]];
}
const borne = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function couleur(hex, a, cx) {
  let r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16), al = (a === undefined ? 1 : a) * 255;
  if (cx) { r = borne(r * cx[0] / 256 + cx[4]); g = borne(g * cx[1] / 256 + cx[5]); b = borne(b * cx[2] / 256 + cx[6]); al = borne(al * cx[3] / 256 + cx[7]); }
  return al >= 254.5 ? `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})` : `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${(al / 255).toFixed(4)})`;
}
function degrade(g, cx) {
  const d = g.r ? ctx.createRadialGradient((g.fo || 0) * RAYON, 0, 0, 0, 0, RAYON) : ctx.createLinearGradient(-RAYON, 0, RAYON, 0);
  for (const [pos, c, a] of g.st) d.addColorStop(Math.min(1, Math.max(0, pos)), couleur(c, a, cx));
  return d;
}
const echelle = () => { const t = ctx.getTransform(); return Math.sqrt(Math.abs(t.a * t.d - t.b * t.c)) || 1; };

function dessinerForme(f, cx) {
  const z = compiler(f);
  if (f.m) { ctx.save(); ctx.transform(f.m[0], f.m[1], f.m[2], f.m[3], f.m[4], f.m[5]); }
  for (const o of z) {
    const op = o.op;
    if (op.f) {
      const rempl = op.f;
      if (rempl.g) {
        if (!o.cheminDeg) continue;
        ctx.save();
        const m = rempl.g.m; ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        ctx.fillStyle = degrade(rempl.g, cx);
        ctx.fill(o.cheminDeg, 'evenodd');
        if (o.couture) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1 / echelle(); ctx.stroke(o.couture); }
        ctx.restore();
      } else if (rempl.bm) {
        const im = IMAGES[rempl.bm.id];
        if (!im) continue;
        ctx.save();
        ctx.clip(o.chemin, 'evenodd');
        const m = rempl.bm.m; ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        if (cx) ctx.globalAlpha = borne(255 * cx[3] / 256 + cx[7]) / 255;
        ctx.drawImage(im, 0, 0);
        ctx.restore();
      } else {
        ctx.fillStyle = couleur(rempl.c, rempl.a, cx);
        ctx.fill(o.chemin, 'evenodd');
        if (o.couture) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1 / echelle(); ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(o.couture); }
      }
    } else if (op.s) {
      ctx.strokeStyle = couleur(op.s.c, op.s.a, cx);
      ctx.lineWidth = Math.max(op.s.w, 1 / echelle());
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.stroke(o.chemin);
    }
  }
  if (f.m) ctx.restore();
}

// ---------- champs de texte ----------
// La valeur d'un champ : la variable que le .fla lui donne (perdue dans le SWF ré-exporté).
const LIEN = {
  8: (mc) => mc.parent && mc.parent.txt,                 // info-bulle : _parent.txt
  112: (mc) => mc.valeur,                                // pop-up de bonus : valeur
  185: (mc) => mc.parent && mc.parent.level,             // indicateur de niveau : _parent.level
  245: () => st.vars.scoreFinal,                         // fin de partie : _root.scoreFinal
};
function dessinerChamp(id, mc, cx) {
  const ch = A.champs[id], lien = LIEN[id];
  let texte = lien ? lien(mc) : '';
  if (texte === undefined || texte === null || texte === '') return;
  texte = String(texte);
  const f = A.fontes[ch.fonte], taille = ch.taille, x0 = ch.r[0] + 2 + ch.mg, large = ch.r[2] - 4 - ch.mg - ch.md;
  ctx.fillStyle = couleur(ch.couleur, 1, cx);
  // fonte embarquée (tous les caractères y sont) : les contours d'origine
  const simple = texte.replace(/<[^>]+>/g, '');
  const tous = f && f.glyphes.length > 1 && [...simple].every((c) => f.codes.indexOf(c.charCodeAt(0)) >= 0);
  if (tous && !ch.wrap) {
    const k = taille / 1024;
    let w = 0; for (const c of simple) w += f.avances[f.codes.indexOf(c.charCodeAt(0))] * k;
    let x = ch.align === 'centre' ? x0 + (large - w) / 2 : ch.align === 'droite' ? x0 + large - w : x0;
    const y = ch.r[1] + 2 + (f.asc ? f.asc * k : taille * 0.905);
    for (const c of simple) {
      const i = f.codes.indexOf(c.charCodeAt(0));
      if (!f.z) f.z = [];
      if (!f.z[i]) f.z[i] = new Path2D(f.glyphes[i]);
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.fill(f.z[i]); ctx.restore();
      x += f.avances[i] * k;
    }
    return;
  }
  // fonte du système (Arial), avec le gras des <B> et le retour à la ligne
  const famille = (f && /Helvetica/.test(f.nom)) ? 'Helvetica, Arial, sans-serif' : 'Arial, Helvetica, sans-serif';
  const mots = []; let gras = false;
  for (const p of texte.split(/(<\/?[^>]+>)/)) {
    if (/^<b>$/i.test(p)) gras = true; else if (/^<\/b>$/i.test(p)) gras = false;
    else if (p && p[0] !== '<') for (const m of p.split(/(\s+)/)) if (m) mots.push({ m, gras });
  }
  const police = (g) => `${g ? 'bold ' : ''}${taille}px ${famille}`;
  const lignes = [[]]; let lw = 0;
  for (const mot of mots) {
    ctx.font = police(mot.gras); mot.w = ctx.measureText(mot.m).width;
    const blanc = !mot.m.trim();
    if (ch.wrap && !blanc && lw + mot.w > large && lignes[lignes.length - 1].length) { lignes.push([]); lw = 0; }
    if (blanc && !lignes[lignes.length - 1].length) continue;
    lignes[lignes.length - 1].push(mot); lw += mot.w;
  }
  const haut = taille * 1.149 + ch.inter;                 // interligne d'Arial : (montant + jambage) × taille
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  lignes.forEach((l, i) => {
    while (l.length && !l[l.length - 1].m.trim()) l.pop();
    const w = l.reduce((s, m) => s + m.w, 0);
    let x = ch.align === 'centre' ? x0 + (large - w) / 2 : ch.align === 'droite' ? x0 + large - w : x0;
    const y = ch.r[1] + 2 + taille * 0.905 + i * haut;
    for (const mot of l) { ctx.font = police(mot.gras); ctx.fillText(mot.m, x, y); x += mot.w; }
  });
}

// ---------- liste d'affichage ----------
function tracerMasque(noeud, M, chemin) {
  if (noeud.feuille) {
    const f = A.formes[noeud.c]; if (!f) return;
    const MM = f.m ? C.mul(M, f.m) : M;
    for (const o of compiler(f)) if (o.op.f) chemin.addPath(o.chemin, new DOMMatrix(MM));
    return;
  }
  for (const n of noeud.kids.values()) tracerMasque(n, C.mul(M, n.m), chemin);
}
function dessinerNoeud(n, parent, M, cx) {
  cx = cxMul(cx, n.cx);
  if (n.feuille) {
    const f = A.formes[n.c];
    ctx.setTransform(M[0] * ECH, M[1] * ECH, M[2] * ECH, M[3] * ECH, M[4] * ECH, M[5] * ECH);
    if (f) dessinerForme(f, cx);
    else if (A.champs[n.c]) dessinerChamp(n.c, parent, cx);
    return;
  }
  dessinerClip(n, M, cx);
}
function dessinerClip(mc, M, cx) {
  if (!mc.visible) return;
  const cles = [...mc.kids.keys()].sort((a, b) => a - b);
  const masques = new Set();
  for (const n of mc.kids.values()) if (n.masque) masques.add(n.masque);
  if (mc.lignes && mc.lignes.length) {                    // les lianes : mcLines.lineStyle(1, 0x006600)
    ctx.setTransform(M[0] * ECH, M[1] * ECH, M[2] * ECH, M[3] * ECH, M[4] * ECH, M[5] * ECH);
    ctx.strokeStyle = couleur('#006600', 1, cx); ctx.lineWidth = Math.max(1, 1 / echelle()); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const l of mc.lignes) { ctx.moveTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); }
    ctx.stroke();
  }
  for (let i = 0; i < cles.length; i++) {
    const n = mc.kids.get(cles[i]);
    if (masques.has(n)) continue;
    const MM = C.mul(M, n.m);
    if (n.k) {                                            // masque du scénario : découpe les profondeurs jusqu'à n.k
      const chemin = new Path2D(); tracerMasque(n, MM, chemin);
      ctx.save(); ctx.setTransform(ECH, 0, 0, ECH, 0, 0); ctx.clip(chemin, 'nonzero');
      for (i++; i < cles.length && cles[i] <= n.k; i++) { const e = mc.kids.get(cles[i]); dessinerNoeud(e, mc, C.mul(M, e.m), cx); }
      i--; ctx.restore();
      continue;
    }
    if (n.masque) {                                       // setMask()
      if (n.masque.removed) continue;
      const chemin = new Path2D(); tracerMasque(n.masque, C.mul(M, n.masque.m), chemin);
      ctx.save(); ctx.setTransform(ECH, 0, 0, ECH, 0, 0); ctx.clip(chemin, 'nonzero');
      dessinerNoeud(n, mc, MM, cx);
      ctx.restore();
      continue;
    }
    dessinerNoeud(n, mc, MM, cx);
  }
}

// ---------- boutons ----------
function boutonSous(mc, M, x, y, trouve) {
  if (!mc.visible) return trouve;
  const cles = [...mc.kids.keys()].sort((a, b) => a - b);
  for (const cle of cles) {
    const n = mc.kids.get(cle), MM = C.mul(M, n.m);
    if (!n.feuille) { trouve = boutonSous(n, MM, x, y, trouve); continue; }
    const b = A.boutons[n.c];
    if (!b) continue;
    const table = C.BOUTONS[mc.id], fabrique = table && table[cle];
    if (!fabrique) continue;
    for (const rec of b.rec) {
      if (!(rec.e & 8)) continue;                         // l'état « zone sensible »
      const f = A.formes[rec.c], inv = inverse(C.mul(MM, rec.m));
      if (!f || !inv) continue;
      const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
      if (lx >= f.b[0] && lx <= f.b[2] && ly >= f.b[1] && ly <= f.b[3]) trouve = { cle: mc.id + ':' + cle, actions: fabrique(mc) };
    }
  }
  return trouve;
}

// ---------- sons ----------
const SFX = window.POULPI_SFX || {};
let AC = null, musique = null, musiqueVoulue = false;
const TAMPONS = {};
function ouvrirSon() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  for (const nom of Object.keys(SFX)) {
    fetch(SFX[nom]).then((r) => r.arrayBuffer()).then((b) => AC.decodeAudioData(b)).then((t) => { TAMPONS[nom] = t; if (nom === 'musicIntro' && musiqueVoulue) lancerMusique(); }).catch(() => {});
  }
}
function jouer(nom, pan, boucle) {
  if (!AC || !TAMPONS[nom]) return null;
  const s = AC.createBufferSource(); s.buffer = TAMPONS[nom]; s.loop = !!boucle;
  let sortie = s;
  if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan / 100; s.connect(p); sortie = p; }
  sortie.connect(AC.destination); s.start();
  return s;
}
function arreterMusique() { musiqueVoulue = false; if (musique) { musique.onended = null; try { musique.stop(); } catch (e) {} musique = null; } }
function lancerMusique() {                                // l'intro, puis la boucle
  if (musique) { musique.onended = null; try { musique.stop(); } catch (e) {} musique = null; }
  musiqueVoulue = true;
  musique = jouer('musicIntro');
  if (musique) musique.onended = () => { if (musiqueVoulue) musique = jouer('musicLoop', 0, true); };
}
function sons() {
  for (const s of st.sons) {
    if (s.musique === 'start') lancerMusique();
    else if (s.musique === 'stop') arreterMusique();
    else if (s.n) jouer(s.n, s.pan);
  }
  st.sons.length = 0;
}

// ---------- la scène, et les points d'intégration ----------
const st = C.creerScene(0);
let partie = null;                                        // { seed, t0, inp } pendant une partie
let dernier = null;
st.heure = new Date().getHours();
st.dansForme = (mc, x, y) => {                            // hitTest(x, y, true) : le point est-il dans le dessin ?
  const dans = (n, M) => {
    if (n.feuille) {
      const f = A.formes[n.c], inv = f && inverse(M);
      if (!inv) return false;
      const lx = inv[0] * x + inv[2] * y + inv[4], ly = inv[1] * x + inv[3] * y + inv[5];
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const oui = compiler(f).some((o) => o.op.f && ctx.isPointInPath(o.chemin, lx, ly, 'evenodd'));
      ctx.restore();
      return oui;
    }
    for (const k of n.kids.values()) if (dans(k, C.mul(M, k.m))) return true;
    return false;
  };
  return dans(mc, mc.monde());
};
st.surAttente = async (main) => {                         // « Veuillez patienter... » : le site autorise la partie et donne la graine
  let ok = true, seed = CFG.seed;
  try {
    if (CFG.canPlay) ok = (await CFG.canPlay()) !== false;
    if (ok && CFG.getSeed) seed = await CFG.getSeed();
  } catch (e) { console.error('[Poulpi]', e); }
  if (!ok) { if (CFG.onCannotPlay) CFG.onCannotPlay(); main.gotoAndStop(1); const menu = main.kids.get(1); if (menu && menu.gotoAndPlay) menu.gotoAndPlay('menu'); return; }
  partie = { seed: seed == null ? String(Date.now()) + '-' + Math.floor(Math.random() * 1e9) : String(seed) };
  main.play();
};
st.surInit = (s) => {
  if (!partie) partie = { seed: String(Date.now()) };
  s.rngEtat = C.graine(partie.seed);
  partie.t0 = s.time; partie.inp = ''; partie.enCours = true;
  if (CFG.onGameStart) CFG.onGameStart({ seed: partie.seed });
};
function finDePartie() {
  const stats = { game: R.GAME, rules: R.RULES, seed: partie.seed, t0: partie.t0, inp: partie.inp, frames: partie.inp.length,
    level: st.g.levelTheorique, mort: st.g.typeMort };
  const score = st.scoreFinal;
  dernier = { score, stats };
  partie = null;
  Promise.resolve(CFG.submitScore ? CFG.submitScore(score, stats) : null)
    .then((position) => { if (CFG.onGameEnd) CFG.onGameEnd({ result: 'fin', score, position, stats }); })
    .catch((e) => { console.error('[Poulpi]', e); if (CFG.onGameEnd) CFG.onGameEnd({ result: 'fin', score, position: null, stats }); });
}

// ---------- clavier, souris, doigt ----------
let touches = 0;
const TOUCHE = { ArrowUp: R.UP, ArrowDown: R.DOWN, ArrowLeft: R.LEFT, ArrowRight: R.RIGHT, ' ': R.SPACE, Spacebar: R.SPACE };
addEventListener('keydown', (e) => { const b = TOUCHE[e.key]; if (b) { touches |= b; e.preventDefault(); } ouvrirSon(); });
addEventListener('keyup', (e) => { const b = TOUCHE[e.key]; if (b) { touches &= ~b; e.preventDefault(); } });
addEventListener('blur', () => { touches = 0; });
let survol = null;
const versScene = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * R.W, (e.clientY - r.top) / r.height * R.H]; };
function pointer(e, clic) {
  const [x, y] = versScene(e);
  const b = boutonSous(st.root, st.root.m, x, y, null);
  cv.style.cursor = b ? 'pointer' : '';
  if (b && (!survol || survol !== b.cle) && b.actions.survol) b.actions.survol(st);
  survol = b ? b.cle : null;
  if (clic && b && b.actions.clic) { b.actions.clic(st); C.vider(st); sons(); }
}
cv.addEventListener('pointermove', (e) => pointer(e, false));
cv.addEventListener('pointerdown', (e) => { ouvrirSon(); pointer(e, true); });
// manette tactile (affichée sur un écran tactile seulement)
const pad = document.createElement('div'); pad.className = 'poulpi-pad';
pad.innerHTML = '<div class="g"><b data-k="4">◀</b><span><b data-k="1">▲</b><b data-k="2">▼</b></span><b data-k="8">▶</b></div><div class="g"><b class="gros" data-k="16">SOULEVER</b></div>';
root.appendChild(pad);
if (matchMedia('(pointer:coarse)').matches) root.classList.add('poulpi-tactile');
for (const b of pad.querySelectorAll('b')) {
  const k = +b.dataset.k;
  const on = (e) => { e.preventDefault(); ouvrirSon(); touches |= k; b.classList.add('on'); };
  const off = (e) => { e.preventDefault(); touches &= ~k; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
}

// ---------- taille et boucle ----------
let ECH = 1;
function tailler() {
  const cote = cv.getBoundingClientRect().width || R.W;
  const q = st.qualite === 'LOW' ? 0.5 : st.qualite === 'MEDIUM' ? 1 : Math.min(3, window.devicePixelRatio || 1);
  const px = Math.max(1, Math.round(cote * q));
  if (cv.width !== px) { cv.width = px; cv.height = px; }
  cv.style.imageRendering = st.qualite === 'LOW' ? 'pixelated' : '';
  ECH = px / R.W;
}
function dessiner() {
  tailler();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = A.fond; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height); ctx.clip();
  dessinerClip(st.root, st.root.m, null);
  ctx.restore();
}
// une image du jeu : pendant une partie, la touche de l'image est notée (c'est le replay)
function pas(k) {
  if (partie && partie.enCours) partie.inp += k.toString(32);
  C.image(st, k);
  if (partie && partie.enCours && st.fini) { partie.enCours = false; finDePartie(); }
  if (!st.main || st.main.removed) st.fini = false;     // « rejouer » : le film repart de l'image 1
  sons();
}
let avant = 0, reste = 0;
function boucle() {
  requestAnimationFrame(boucle);
  const t = performance.now();                           // l'horloge réelle, pas celle de l'affichage (qui peut être bridée)
  if (!avant) avant = t;
  reste += Math.min(200, t - avant); avant = t;
  let n = 0;
  while (reste >= R.FRAME_MS && n < 8) {
    reste -= R.FRAME_MS; n++;
    pas(touches);
  }
  if (n === 8) reste = 0;                                // trop de retard : on ne le rattrape pas
  st.heure = new Date().getHours();
  if (n) dessiner();
}

// dessine une scène quelconque dans un autre canvas (outil tools/planche.html)
function rendu(scene, ctx2, ox, oy, k) {
  const c0 = ctx, e0 = ECH;
  ctx = ctx2; ECH = k || 1;
  try { dessinerClip(scene.root, [1, 0, 0, 1, ox || 0, oy || 0], null); } finally { ctx = c0; ECH = e0; }
}
window.Poulpi = { scene: st, core: C, rendu, pretes: Promise.all(pretes), derniere: () => dernier, dessiner, image: (k) => { pas(k | 0); dessiner(); } };
Promise.all(pretes).then(() => { dessiner(); if (!CFG.manuel) requestAnimationFrame(boucle); });
})();

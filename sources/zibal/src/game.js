// Zibal — affichage, clavier et souris.
// Le jeu lui-même (scénarios, scripts, règles) est dans src/core.js ; ce fichier ne fait que le
// dessiner, lui passer les touches et la souris, et tenir sa cadence.
(function () {
'use strict';
const C = window.ZibalCore, A = window.ZIBAL_ASSETS, R = C.R;

// ---------- points d'intégration (voir README) : à définir avant de charger ce script ----------
const CFG = Object.assign({ container: '#zibal', niveauMax: 0, onProgress: null, onQuit: null, onGameStart: null, onGameEnd: null,
  menuOrigine: false, zapper: false, meilleursTemps: false, manuel: false }, window.ZibalConfig || {});
const root = typeof CFG.container === 'string' ? document.querySelector(CFG.container) : CFG.container;
if (!root) { console.error('[Zibal] conteneur introuvable :', CFG.container); return; }
root.classList.add('zibal');
const cv = document.createElement('canvas');
let ctx = cv.getContext('2d');
root.appendChild(cv);

// ---------- dessins : tracés compilés une fois ----------
const RAYON = 819.2;                                   // le carré d'un dégradé Flash : 16384 twips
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
    if (op.f && op.f.g) { const inv = C.inverse(op.f.g.m); o.cheminDeg = inv ? transforme(o.chemin, inv) : null; }
    if (releve[i]) {
      let d = '', fx = NaN, fy = NaN;
      for (const s of releve[i]) {
        if (compte.get(cleSeg(s)) < 2) { fx = NaN; continue; }
        if (s[0] !== fx || s[1] !== fy) d += 'M' + s[0] + ' ' + s[1];
        d += s[2] === null ? 'L' + s[4] + ' ' + s[5] : 'Q' + s[2] + ' ' + s[3] + ' ' + s[4] + ' ' + s[5];
        fx = s[4]; fy = s[5];
      }
      if (d) { o.couture = new Path2D(d); if (op.f.g) { const inv = C.inverse(op.f.g.m); o.couture = inv ? transforme(o.couture, inv) : null; } }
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
      } else if (rempl.c) {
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
// La valeur d'un champ : la variable que le film lui donne, lue dans le clip qui le porte
// (« time » dans l'interface, « nom » et « skipAff » dans le menu).
function dessinerChamp(id, mc, cx) {
  const ch = A.champs[id];
  const nom = ch.v.split('.').pop();
  let texte = ch.v.indexOf('.') < 0 && mc ? mc.v[nom] : undefined;
  if (texte === undefined || texte === null || texte === '') return;
  texte = String(texte);
  const f = A.fontes[ch.fonte], taille = ch.taille, x0 = ch.r[0] + 2 + ch.mg, large = ch.r[2] - 4 - ch.mg - ch.md;
  ctx.fillStyle = couleur(ch.couleur, 1, cx);
  // fonte embarquée (tous les caractères y sont) : les contours d'origine
  const tous = f && f.glyphes.length > 1 && [...texte].every((c) => f.codes.indexOf(c.charCodeAt(0)) >= 0);
  if (tous) {
    const k = taille / 1024;
    let w = 0; for (const c of texte) w += f.avances[f.codes.indexOf(c.charCodeAt(0))] * k;
    let x = ch.align === 'centre' ? x0 + (large - w) / 2 : ch.align === 'droite' ? x0 + large - w : x0;
    const y = ch.r[1] + 2 + (f.asc ? f.asc * k : taille * 0.905);
    for (const c of texte) {
      const i = f.codes.indexOf(c.charCodeAt(0));
      if (!f.z) f.z = [];
      if (!f.z[i]) f.z[i] = new Path2D(f.glyphes[i]);
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.fill(f.z[i]); ctx.restore();
      x += f.avances[i] * k;
    }
    return;
  }
  // fonte du système (Verdana n'est pas embarquée dans le film)
  ctx.font = `${taille}px Verdana, Geneva, "DejaVu Sans", sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = ch.align === 'centre' ? 'center' : ch.align === 'droite' ? 'right' : 'left';
  ctx.fillText(texte, ch.align === 'centre' ? x0 + large / 2 : ch.align === 'droite' ? x0 + large : x0, ch.r[1] + 2 + taille * 1.005);
}

// Une ligne de texte libre (les deux titres du menu, le bilan d'une partie) : la fonte embarquée des
// noms de niveaux, centrée sur l'origine du nœud.
const FONTE_LIBRE = Object.keys(A.fontes).find((k) => A.fontes[k].glyphes.length > 100);
function dessinerLibre(L, cx) {
  // Hors des titres, une police ordinaire (demande de Sykka) : la fonte du jeu se lit mal en petit.
  if (L.simple) {
    ctx.fillStyle = couleur(L.couleur, 1, cx);
    ctx.font = '600 ' + L.taille + 'px "Trebuchet MS", Verdana, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(L.t, 0, L.taille * 0.8);
    return;
  }
  const f = A.fontes[FONTE_LIBRE], k = L.taille / 1024;
  if (!f.z) f.z = [];
  const idx = [...L.t].map((c) => f.codes.indexOf(c.charCodeAt(0))).filter((i) => i >= 0);
  let w = 0; for (const i of idx) w += f.avances[i] * k;
  let x = -w / 2;
  ctx.fillStyle = couleur(L.couleur, 1, cx);
  for (const i of idx) {
    if (!f.z[i]) f.z[i] = new Path2D(f.glyphes[i]);
    ctx.save(); ctx.translate(x, L.taille * 0.8); ctx.scale(k, k); ctx.fill(f.z[i]); ctx.restore();
    x += f.avances[i] * k;
  }
}

// ---------- liste d'affichage ----------
function tracerMasque(noeud, M, chemin) {
  if (noeud.feuille) {
    const f = A.formes[C.cleForme(noeud)]; if (!f) return;
    const MM = f.m ? C.mul(M, f.m) : M;
    for (const o of compiler(f)) if (o.op.f) chemin.addPath(o.chemin, new DOMMatrix(MM));
    return;
  }
  for (const n of noeud.kids.values()) tracerMasque(n, C.mul(M, n.m), chemin);
}
const poser = (M) => ctx.setTransform(M[0] * ECH, M[1] * ECH, M[2] * ECH, M[3] * ECH, M[4] * ECH, M[5] * ECH);
function dessinerNoeud(n, parent, M, cx) {
  cx = cxMul(cx, n.cx);
  if (n.feuille) {
    if (!n.visible) return;
    if (n.libre) { poser(M); dessinerLibre(n.libre, cx); return; }
    if (n.voile) { poser(M); ctx.fillStyle = 'rgba(30,22,4,0.55)'; ctx.fillRect(0, 0, n.voile.w, n.voile.h); return; }   // sous le décompte
    if (n.cadre) {                                        // le sous-cadre de l'aperçu d'un niveau : opaque,
      poser(M);                                           // le survol de la carte ne teinte pas son fond
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(0, 0, n.cadre.w, n.cadre.h, 5); else ctx.rect(0, 0, n.cadre.w, n.cadre.h);
      ctx.fillStyle = '#2b2109';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,233,168,0.3)';
      ctx.stroke();
      return;
    }
    if (n.zone) {                                         // une case de la grille d'entraînement
      poser(M);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(0, 0, n.zone.w, n.zone.h, 8); else ctx.rect(0, 0, n.zone.w, n.zone.h);
      ctx.fillStyle = n.zone.choisie ? 'rgba(242,157,51,0.6)' : n.survol ? 'rgba(242,157,51,0.42)' : 'rgba(30,22,4,0.38)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = n.survol ? '#ffd27a' : 'rgba(255,233,168,0.45)';
      ctx.stroke();
      return;
    }
    const bt = A.boutons[n.c];
    if (bt) {                                             // un bouton : son état « haut », ou « survol »
      for (const rec of bt.rec) {
        if (!(rec.e & (n.survol ? 2 : 1))) continue;
        const f = A.formes[rec.c];
        if (f) { poser(C.mul(M, rec.m)); dessinerForme(f, cxMul(cx, rec.cx || null)); }
      }
      return;
    }
    poser(M);
    const f = A.formes[C.cleForme(n)];
    if (f) dessinerForme(f, cx);
    else if (A.champs[n.c]) dessinerChamp(n.c, parent, cx);
    return;
  }
  dessinerClip(n, M, cx);
}
function dessinerClip(mc, M, cx) {
  if (!mc.visible) return;
  if (mc.alpha !== 100) cx = cxMul(cx, [256, 256, 256, Math.max(0, Math.min(100, mc.alpha)) * 2.56, 0, 0, 0, 0]);
  const cles = [...mc.kids.keys()].sort((a, b) => a - b);
  const masques = new Set();
  for (const n of mc.kids.values()) if (n.masque) masques.add(n.masque);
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

// ---------- la scène, et les points d'intégration ----------
const st = C.creerScene({
  niveauMax: CFG.niveauMax, temps: CFG.temps, rangs: CFG.rangs, surGrille: () => { if (CFG.onGrid) CFG.onGrid(); },
  touches: CFG.touches, surTouches: (t) => { if (CFG.onKeys) CFG.onKeys(t); },
  menuOrigine: CFG.menuOrigine, zapper: CFG.zapper, meilleursTemps: CFG.meilleursTemps,
  surProgres: (n) => { if (CFG.onProgress) CFG.onProgress(n); },
  surQuitter: () => { if (CFG.onQuit) CFG.onQuit(); },
  surDebut: (d) => { if (CFG.onGameStart) CFG.onGameStart(d); },
  surFin: (r) => { if (CFG.onGameEnd) CFG.onGameEnd(r); },
});

// ---------- clavier et souris ----------
// Les touches sont RÉGLABLES (menu Options) : C.codeTouche traduit la touche du clavier en code du jeu.
// Quand le menu Options attend une touche, c'est lui qui la prend (C.regler).
addEventListener('keydown', (e) => {
  if (C.regler(st, e.key)) { e.preventDefault(); dessiner(); return; }
  const k = C.codeTouche(st, e.key);
  if (!k) return;
  if (e.key !== 'Shift') e.preventDefault();
  st.touches.add(k);
  C.touche(st, k);
});
addEventListener('keyup', (e) => { const k = C.codeTouche(st, e.key); if (k) { st.touches.delete(k); if (e.key !== 'Shift') e.preventDefault(); } });
addEventListener('blur', () => { st.touches.clear(); });
const versScene = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * R.W, (e.clientY - r.top) / r.height * R.H]; };
cv.addEventListener('pointermove', (e) => { const [x, y] = versScene(e); cv.style.cursor = C.survol(st, x, y) ? 'pointer' : ''; });
cv.addEventListener('pointerleave', () => { C.survol(st, null); cv.style.cursor = ''; });
cv.addEventListener('pointerdown', (e) => { try { window.focus(); } catch (err) {} const [x, y] = versScene(e); C.clic(st, x, y); });

// ---------- taille et boucle ----------
let ECH = 1;
function tailler() {
  const large = cv.getBoundingClientRect().width || R.W;
  const px = Math.max(1, Math.round(large * Math.min(3, window.devicePixelRatio || 1)));
  if (cv.width !== px) { cv.width = px; cv.height = Math.round(px * R.H / R.W); }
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
let avant = 0, reste = 0;
function boucle() {
  requestAnimationFrame(boucle);
  const t = performance.now();                           // l'horloge réelle, pas celle de l'affichage (qui peut être bridée)
  if (!avant) avant = t;
  reste += Math.min(200, t - avant); avant = t;
  // Un pas par 1/60 s. Sur un écran à 60 Hz les images arrivent à ± 1 ms : on arrondit, pour ne pas
  // sauter un pas puis en faire deux.
  let n = Math.floor(reste / R.PAS_MS + 0.35);
  if (n > 8) { n = 8; reste = n * R.PAS_MS; }             // trop de retard : on ne le rattrape pas
  reste -= n * R.PAS_MS;
  for (let i = 0; i < n; i++) C.pas(st);
  if (n) dessiner();
}

// dessine une scène quelconque dans un autre canvas (outil tools/planche.html)
function rendu(scene, ctx2, ox, oy, k) {
  const c0 = ctx, e0 = ECH;
  ctx = ctx2; ECH = k || 1;
  try { dessinerClip(scene.root, [1, 0, 0, 1, ox || 0, oy || 0], null); } finally { ctx = c0; ECH = e0; }
}
window.Zibal = { scene: st, core: C, rendu, dessiner, informer: (t) => { C.informer(st, t); dessiner(); },
  entrainement: (temps, rangs) => { C.renseigner(st, temps, rangs); dessiner(); },
  ouvrir: (n) => { if (st.g && n > st.g.niveauMax) { st.g.niveauMax = Math.min(n, st.g.niveauList.length - 1); C.informer(st, st.g.info); } }, pas: (n) => { for (let i = 0; i < (n || 1); i++) C.pas(st); dessiner(); } };
dessiner();
if (!CFG.manuel) requestAnimationFrame(boucle);
})();

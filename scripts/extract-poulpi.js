#!/usr/bin/env node
// Poulpi : sort du SWF d'origine TOUT ce que le jeu rejoue, en deux fichiers
// qu'une page charge par une simple balise <script> (aucune requête, aucun build) :
//
//   sources/poulpi/src/assets.js   dessins (tracés vectoriels), scénarios des clips,
//                                  textes, champs, bouton, fonte, images (en data:)
//   sources/poulpi/src/sfx.js      les treize sons (MP3 d'origine, en data:)
//
//   node scripts/extract-poulpi.js            → écrit les deux fichiers
//   node scripts/extract-poulpi.js --liste    → montre ce qui serait extrait
//
// Le SWF lu est sources/poulpi/origine/poulpi.swf : un ré-export du .fla, complet
// pour l'image et le son mais SANS script ni nom de liaison. Les scripts d'image
// sont portés à la main dans sources/poulpi/src/game.js, d'après le .fla
// (sources/poulpi/NOTES.md dit comment on les y a lus) ; les noms de liaison
// sont la table LIAISONS ci-dessous.
//
// Format (le même que scripts/extract-kaluga.js, en plus ramassé) :
//
//   clips    { id: { n, lab: { étiquette: image }, f: [ [op…] par image ] } }
//            op = { p: profondeur, c?: caractère, m?: matrice, cx?: couleurs,
//                   n?: nom d'instance, k?: profondeur de masque, mv?: 1 } | { x: profondeur }
//   formes   { id: { b: [x0,y0,x1,y1], ops: […], m? } }   (swf-formes ; textes figés compris)
//   champs   { id: { r, fonte, taille, couleur, align, … } }
//   boutons  { id: { rec: [ { e: états, c, p, m } ] } }
//   fontes   { id: { nom, codes, glyphes, avances, asc, desc } }
//   images   { id: 'data:image/jpeg;base64,…' }

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { lireSwf } = require('./lib/swf-sprites.js');
const { lireTextes } = require('./lib/swf-texte.js');
const F = require('./lib/swf-formes.js');

const RACINE = path.join(__dirname, '..');
const SWF = path.join(RACINE, 'sources/poulpi/origine/poulpi.swf');
const SORTIE = path.join(RACINE, 'sources/poulpi/src');
const LISTE_SEULE = process.argv.includes('--liste');

// Noms de liaison (bibliothèque du .fla) → clip du SWF. Cf. NOTES.md.
const LIAISONS = {
  pj: 77, tir: 36, bulle: 80, goutte: 82, jauge: 87, item: 95, tile: 26, itemUnderWater: 98,
  mcLines: 99, chiffres: 110, compteur: 111, popUpBonus: 113, bee: 119, killEat: 148, fish: 161,
  killAir: 164, gib: 183, levelIndicator: 187, dunk: 190, etoile: 193, infoBulle: 194,
  feuillage: 24, maskWater: 97,
};
// Sons du SWF → noms de liaison (appariés par leur durée aux .wav de la bibliothèque).
const SONS = {
  168: 'sonPlouf1', 169: 'sonPlouf2', 170: 'musicIntro', 171: 'musicLoop', 172: 'sonPiqure',
  173: 'sonDanger', 174: 'sonSaut', 175: 'sonSautUW', 176: 'sonDing', 177: 'sonVerreExplose',
  178: 'sonYahou', 179: 'sonDevore', 180: 'sonGameOver',
};

function lireEntete(b) {
  const r = new F.Bits(b, 0);
  const n = r.u(5);
  const x0 = r.s(n), x1 = r.s(n), y0 = r.s(n), y1 = r.s(n);
  r.align();
  const o = r.o;
  return { l: (x1 - x0) / 20, h: (y1 - y0) / 20, cadence: b.readUInt16LE(o) / 256, images: b.readUInt16LE(o + 2), debut: o + 4 };
}

function parcourir(b, debut, visiter) {
  (function scan(from, to, id) {
    let o = from, frame = 1;
    while (o < to) {
      const hdr = b.readUInt16LE(o), code = hdr >> 6;
      let len = hdr & 0x3f, hs = 2;
      if (len === 0x3f) { len = b.readUInt32LE(o + 2); hs = 6; }
      if (code === 0) break;
      const corps = o + hs;
      if (code === 39) scan(corps + 4, corps + len, b.readUInt16LE(corps));
      visiter(code, corps, len, id, frame);
      if (code === 1) frame++;
      o += hs + len;
    }
  })(debut, b.length, 0);
}

function chaine(b, o) {
  let e = o; while (e < b.length && b[e] !== 0) e++;
  return { texte: b.slice(o, e).toString('utf8'), fin: e + 1 };
}

function lireCouleurs(m) {
  const add = m.u(1), mult = m.u(1), n = m.u(4);
  const c = [256, 256, 256, 256, 0, 0, 0, 0];
  if (mult) { c[0] = m.s(n); c[1] = m.s(n); c[2] = m.s(n); c[3] = m.s(n); }
  if (add) { c[4] = m.s(n); c[5] = m.s(n); c[6] = m.s(n); c[7] = m.s(n); }
  m.align();
  return c;
}
const neutres = (c) => c[0] === 256 && c[1] === 256 && c[2] === 256 && c[3] === 256 && !c[4] && !c[5] && !c[6] && !c[7];

function lirePlacement(b, code, corps) {
  const flags = b[corps];
  let o = corps + 1, flags2 = 0;
  if (code === 70) { flags2 = b[corps + 1]; o += 1; }
  const op = { p: b.readUInt16LE(o) }; o += 2;
  if (flags & 1) op.mv = 1;
  if (code === 70 && (flags2 & 0x08)) o = chaine(b, o).fin;
  if (flags & 2) { op.c = b.readUInt16LE(o); o += 2; }
  const bits = new F.Bits(b, o);
  if (flags & 4) op.m = F.matricePx(F.lireMatriceBits(bits));
  if (flags & 8) { const cx = lireCouleurs(bits); op.cx = neutres(cx) ? null : cx; }
  o = bits.align();
  if (flags & 16) o += 2;
  if (flags & 32) { const r = chaine(b, o); op.n = r.texte; o = r.fin; }
  if (flags & 64) { op.k = b.readUInt16LE(o); o += 2; }
  if (code === 70 && (flags2 & 0x07)) throw new Error('PlaceObject3 à filtre ou mode de fusion : non géré');
  return op;
}

function lireBouton(b, corps) {
  const id = b.readUInt16LE(corps);
  let o = corps + 5;
  const rec = [];
  for (;;) {
    const fl = b[o];
    if (!fl) break;
    const r = { e: fl & 15, c: b.readUInt16LE(o + 1), p: b.readUInt16LE(o + 3) };
    const bits = new F.Bits(b, o + 5);
    r.m = F.matricePx(F.lireMatriceBits(bits));
    lireCouleurs(bits);
    o = bits.align();
    if (fl & 0x10) throw new Error('bouton à filtres');
    if (fl & 0x20) o += 1;
    rec.push(r);
  }
  return { id, rec };
}

function extraire() {
  const b = lireSwf(SWF);
  const entete = lireEntete(b);
  const A = { l: entete.l, h: entete.h, cadence: entete.cadence, fond: '#ffffff', liaisons: LIAISONS,
    clips: {}, formes: {}, champs: {}, boutons: {}, fontes: {}, images: {} };
  const clips = new Map();
  const frameDe = (id, frame) => {
    if (!clips.has(id)) clips.set(id, { n: 0, lab: {}, f: [] });
    const c = clips.get(id);
    while (c.f.length < frame) c.f.push([]);
    return c.f[frame - 1];
  };
  const formesTags = [], textesFiges = new Set(), imagesIds = [], sonsIds = [];

  parcourir(b, entete.debut, (code, corps, len, sprite, frame) => {
    switch (code) {
      case 9: A.fond = '#' + [b[corps], b[corps + 1], b[corps + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); break;
      case 1: frameDe(sprite, frame); clips.get(sprite).n = Math.max(clips.get(sprite).n, frame); break;
      case 43: frameDe(sprite, frame); clips.get(sprite).lab[chaine(b, corps).texte] = frame; break;
      case 26: case 70: frameDe(sprite, frame).push(lirePlacement(b, code, corps)); break;
      case 28: frameDe(sprite, frame).push({ x: b.readUInt16LE(corps) }); break;
      case 4: case 5: throw new Error('PlaceObject/RemoveObject v1 : non géré');
      case 39: frameDe(b.readUInt16LE(corps), 1); break;
      case 2: case 22: case 32: case 83: formesTags.push({ code, corps }); break;
      case 11: case 33: textesFiges.add(b.readUInt16LE(corps)); break;
      case 46: case 84: throw new Error('morph : non géré');
      case 34: { const bt = lireBouton(b, corps); A.boutons[bt.id] = { rec: bt.rec }; break; }
      case 6: case 20: case 21: case 35: case 36: imagesIds.push(b.readUInt16LE(corps)); break;
      case 14: sonsIds.push(b.readUInt16LE(corps)); break;
      default: break;
    }
  });

  for (const [id, c] of clips) {
    if (!c.f.length) c.f.push([]);
    c.n = Math.max(c.n, 1);
    A.clips[id] = { n: c.n, lab: c.lab, f: c.f.slice(0, c.n) };
  }
  for (const t of formesTags) {
    const d = F.dessinForme(b, t);
    A.formes[d.id] = { b: d.b, ops: d.ops };
  }

  const T = lireTextes({ b, parcourir: (v) => parcourir(b, entete.debut, v) });
  for (const id of textesFiges) {
    const t = T.statiques.get(id);
    const d = F.dessinTexte(t, T.fontes);
    const p = { b: d.b, ops: d.ops, texte: 1 };
    if (d.m) p.m = d.m;
    A.formes[id] = p;
  }
  for (const [id, t] of T.dynamiques) {
    A.champs[id] = { r: [F.arr(t.rect.x), F.arr(t.rect.y), F.arr(t.rect.w), F.arr(t.rect.h)], fonte: t.fonte, taille: t.taille,
      couleur: t.couleur, align: t.align, inter: t.interligne || 0, mg: t.margeG || 0, md: t.margeD || 0,
      wrap: t.wrap ? 1 : 0, multi: t.multiligne ? 1 : 0, html: t.html ? 1 : 0 };
  }
  for (const [id, f] of T.fontes) {
    A.fontes[id] = { nom: f.nom, codes: f.codes, glyphes: f.glyphes, avances: f.avances || [], asc: f.asc || 0, desc: f.desc || 0 };
  }

  const resume = `${clips.size} clips, ${formesTags.length} formes, ${textesFiges.size} textes figés, ${T.dynamiques.size} champs, `
    + `${Object.keys(A.boutons).length} bouton(s), ${T.fontes.size} fontes, ${imagesIds.length} images, ${sonsIds.length} sons`;
  console.log('poulpi.swf : ' + resume);
  if (LISTE_SEULE) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'poulpi-'));
  execFileSync('node', [path.join(__dirname, 'extract-swf-bitmaps.js'), SWF, tmp, ...imagesIds.map(String)], { stdio: 'pipe' });
  for (const f of fs.readdirSync(tmp)) {
    const m = /^bitmap(\d+)\.(\w+)$/.exec(f);
    if (!m) continue;
    const mime = m[2] === 'jpg' ? 'image/jpeg' : 'image/' + m[2];
    A.images[m[1]] = `data:${mime};base64,` + fs.readFileSync(path.join(tmp, f)).toString('base64');
  }
  const sons = {};
  const tmpS = path.join(tmp, 'sons'); fs.mkdirSync(tmpS);
  execFileSync('node', [path.join(__dirname, 'extract-swf-sounds.js'), SWF, tmpS, ...sonsIds.map(String)], { stdio: 'pipe' });
  for (const f of fs.readdirSync(tmpS)) {
    const m = /(\d+)\.mp3$/.exec(f);
    if (!m || !SONS[m[1]]) { console.warn('  ! son sans nom : ' + f); continue; }
    sons[SONS[m[1]]] = 'data:audio/mpeg;base64,' + fs.readFileSync(path.join(tmpS, f)).toString('base64');
  }
  fs.rmSync(tmp, { recursive: true, force: true });

  fs.mkdirSync(SORTIE, { recursive: true });
  const a = '// Poulpi — dessins, scénarios, textes et images du SWF d\'origine. Fichier GÉNÉRÉ par scripts/extract-poulpi.js : ne pas éditer.\n'
    + '(function (g) { var A = ' + JSON.stringify(A) + ';\n'
    + 'if (typeof module === \'object\' && module.exports) module.exports = A; else g.POULPI_ASSETS = A; })(typeof self !== \'undefined\' ? self : this);\n';
  fs.writeFileSync(path.join(SORTIE, 'assets.js'), a);
  const s = '// Poulpi — les sons du SWF d\'origine (MP3). Fichier GÉNÉRÉ par scripts/extract-poulpi.js : ne pas éditer.\n'
    + '// Facultatif : sans lui, le jeu est muet.\n'
    + 'window.POULPI_SFX = ' + JSON.stringify(sons) + ';\n';
  fs.writeFileSync(path.join(SORTIE, 'sfx.js'), s);
  console.log(`  → src/assets.js (${Math.round(a.length / 1024)} ko), src/sfx.js (${Math.round(s.length / 1024)} ko, ${Object.keys(sons).length} sons)`);
}

extraire();

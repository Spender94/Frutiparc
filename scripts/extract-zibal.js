#!/usr/bin/env node
// Zibal : sort du SWF d'origine TOUT ce que le jeu redessine, en un fichier
// qu'une page charge par une simple balise <script> (aucune requête, aucun build) :
//
//   sources/zibal/src/assets.js   dessins (tracés vectoriels), scénarios des clips,
//                                 textes figés, champs, boutons, fontes, noms de liaison
//
//   node scripts/extract-zibal.js            → écrit le fichier
//   node scripts/extract-zibal.js --liste    → montre ce qui serait extrait
//
// Le SWF lu est sources/zibal/origine/zibal.swf (Flash 6, 600 × 400, 24 images/s) :
// le Zibal de Frutiparc 1, tel qu'il a été archivé. Il n'a ni son ni image : tout
// est vectoriel. Ses scripts (ActionScript 1) sont portés à la main dans
// sources/zibal/src/game.js — sources/zibal/NOTES.md dit d'après quoi.
//
// Même format que scripts/extract-poulpi.js, avec en plus :
//
//   · les noms de liaison lus dans le fichier (ExportAssets) ;
//   · les MORPHS, cuits à chaque taux que le scénario leur donne : la forme
//     `<id>_<taux>`. Un placement porte alors `r` (le taux, 0 à 65535) ;
//   · le nom de variable des champs (`v`) et les états des boutons ;
//   · `dep` sur un placement : l'image où son clip démarre (onClipEvent(load)).
//
//   clips    { id: { n, lab: { étiquette: image }, f: [ [op…] par image ] } }
//            op = { p: profondeur, c?: caractère, m?: matrice, cx?: couleurs, r?: taux,
//                   n?: nom d'instance, k?: profondeur de masque, mv?: 1 } | { x: profondeur }
//   formes   { id: { b: [x0,y0,x1,y1], ops: […], m? } }
//   champs   { id: { r, fonte, taille, couleur, align, v, … } }
//   boutons  { id: { rec: [ { e: états, c, p, m } ] } }
//   fontes   { id: { nom, codes, glyphes, avances, asc, desc } }

'use strict';

const fs = require('fs');
const path = require('path');
const { lireSwf } = require('./lib/swf-sprites.js');
const { lireTextes } = require('./lib/swf-texte.js');
const { lireMorphs } = require('./lib/swf-morph.js');
const F = require('./lib/swf-formes.js');

const RACINE = path.join(__dirname, '..');
const SWF = path.join(RACINE, 'sources/zibal/origine/zibal.swf');
const SORTIE = path.join(RACINE, 'sources/zibal/src');
const LISTE_SEULE = process.argv.includes('--liste');
// --sortie <fichier> : écrire ailleurs que dans le dossier du jeu (les tests comparent sans rien toucher).
const AILLEURS = process.argv.includes('--sortie') ? process.argv[process.argv.indexOf('--sortie') + 1] : null;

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

// Flash 6 écrit ses chaînes dans le codage de la machine (Windows-1252).
function chaine(b, o) {
  let e = o; while (e < b.length && b[e] !== 0) e++;
  return { texte: b.slice(o, e).toString('latin1'), fin: e + 1 };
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

function lirePlacement(b, corps) {
  const flags = b[corps];
  let o = corps + 1;
  const op = { p: b.readUInt16LE(o) }; o += 2;
  if (flags & 1) op.mv = 1;
  if (flags & 2) { op.c = b.readUInt16LE(o); o += 2; }
  const bits = new F.Bits(b, o);
  if (flags & 4) op.m = F.matricePx(F.lireMatriceBits(bits));
  if (flags & 8) { const cx = lireCouleurs(bits); op.cx = neutres(cx) ? null : cx; }
  o = bits.align();
  if (flags & 16) { op.r = b.readUInt16LE(o); o += 2; }
  if (flags & 32) { const r = chaine(b, o); op.n = r.texte; o = r.fin; }
  if (flags & 64) { op.k = b.readUInt16LE(o); o += 2; }
  if (flags & 128) {
    // onClipEvent : le seul que ce SWF emploie est « load → gotoAndPlay(n) » (les
    // bulles du dormeur, décalées). On le note `dep` : l'image de départ du clip.
    o += 2;                               // réservé
    const tous = b.readUInt32LE(o); o += 4;
    const ev = b.readUInt32LE(o), taille = b.readUInt32LE(o + 4); o += 8;
    const fin = b.readUInt32LE(o + taille);
    if (tous !== 1 || ev !== 1 || taille !== 7 || fin !== 0 || b[o] !== 0x81 || b[o + 5] !== 0x06 || b[o + 6] !== 0) {
      throw new Error('placement à actions de clip : forme non gérée');
    }
    op.dep = b.readUInt16LE(o + 3) + 1;
  }
  return op;
}

// DefineButton2 : les dessins de ses états (haut 1, survol 2, enfoncé 4, zone sensible 8).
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
    const cx = lireCouleurs(bits);
    if (!neutres(cx)) r.cx = cx;
    o = bits.align();
    rec.push(r);
  }
  return { id, rec };
}

function extraire() {
  const b = lireSwf(SWF);
  const entete = lireEntete(b);
  const A = { l: entete.l, h: entete.h, cadence: entete.cadence, fond: '#ffffff', liaisons: {},
    clips: {}, formes: {}, champs: {}, boutons: {}, fontes: {} };
  const clips = new Map();
  const frameDe = (id, frame) => {
    if (!clips.has(id)) clips.set(id, { n: 0, lab: {}, f: [] });
    const c = clips.get(id);
    while (c.f.length < frame) c.f.push([]);
    return c.f[frame - 1];
  };
  const formesTags = [], textesFiges = new Set(), morphIds = new Set();
  const taux = new Map();                 // morph → Set(taux)
  const enPlace = new Map();              // « clip:profondeur » → caractère posé (pour suivre les taux)

  parcourir(b, entete.debut, (code, corps, len, sprite, frame) => {
    switch (code) {
      case 9: A.fond = '#' + [b[corps], b[corps + 1], b[corps + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); break;
      case 56: {                          // ExportAssets : les noms de liaison
        const n = b.readUInt16LE(corps); let p = corps + 2;
        for (let i = 0; i < n; i++) { const id = b.readUInt16LE(p); const r = chaine(b, p + 2); A.liaisons[r.texte] = id; p = r.fin; }
        break;
      }
      case 1: frameDe(sprite, frame); clips.get(sprite).n = Math.max(clips.get(sprite).n, frame); break;
      case 43: frameDe(sprite, frame); clips.get(sprite).lab[chaine(b, corps).texte] = frame; break;
      case 26: {
        const op = lirePlacement(b, corps);
        const cle = sprite + ':' + op.p;
        if (op.c !== undefined) enPlace.set(cle, op.c);
        const c = enPlace.get(cle);
        if (morphIds.has(c)) {
          if (op.c !== undefined && op.r === undefined) op.r = 0;
          if (op.r !== undefined) { if (!taux.has(c)) taux.set(c, new Set()); taux.get(c).add(op.r); }
        } else delete op.r;               // un taux sur un clip : sans objet ici
        frameDe(sprite, frame).push(op);
        break;
      }
      case 28: frameDe(sprite, frame).push({ x: b.readUInt16LE(corps) }); enPlace.delete(sprite + ':' + b.readUInt16LE(corps)); break;
      case 4: case 5: case 70: throw new Error('placement d\'un autre format : non géré');
      case 39: frameDe(b.readUInt16LE(corps), 1); break;
      case 2: case 22: case 32: formesTags.push({ code, corps }); break;
      case 46: morphIds.add(b.readUInt16LE(corps)); break;
      case 11: case 33: textesFiges.add(b.readUInt16LE(corps)); break;
      case 34: { const bt = lireBouton(b, corps); A.boutons[bt.id] = { rec: bt.rec }; break; }
      case 6: case 20: case 21: case 35: case 36: case 14: throw new Error('image ou son : ce SWF n\'en a pas');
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
  const morphs = lireMorphs(SWF);
  let nMorphs = 0;
  for (const id of morphIds) {
    const m = morphs.get(id);
    if (!m) throw new Error('morph #' + id + ' illisible');
    const t = taux.get(id) || new Set();
    t.add(0);
    for (const r of t) { const d = F.dessinMorph(m, r / 65535); A.formes[id + '_' + r] = { b: d.b, ops: d.ops }; nMorphs++; }
  }

  const T = lireTextes({ b, parcourir: (v) => parcourir(b, entete.debut, v) });
  for (const id of textesFiges) {
    const d = F.dessinTexte(T.statiques.get(id), T.fontes);
    const p = { b: d.b, ops: d.ops, texte: 1 };
    if (d.m) p.m = d.m;
    A.formes[id] = p;
  }
  for (const [id, t] of T.dynamiques) {
    A.champs[id] = { r: [F.arr(t.rect.x), F.arr(t.rect.y), F.arr(t.rect.w), F.arr(t.rect.h)], fonte: t.fonte, taille: t.taille,
      couleur: t.couleur, align: t.align, inter: t.interligne || 0, mg: t.margeG || 0, md: t.margeD || 0,
      wrap: t.wrap ? 1 : 0, multi: t.multiligne ? 1 : 0, v: t.variable || '' };
  }
  for (const [id, f] of T.fontes) {
    A.fontes[id] = { nom: f.nom, codes: f.codes, glyphes: f.glyphes, avances: f.avances || [], asc: f.asc || 0, desc: f.desc || 0 };
  }

  console.log(`zibal.swf : ${A.l} × ${A.h}, ${A.cadence} images/s — ${clips.size} clips, ${formesTags.length} formes, `
    + `${morphIds.size} morphs (${nMorphs} états), ${textesFiges.size} textes figés, ${T.dynamiques.size} champs, `
    + `${Object.keys(A.boutons).length} boutons, ${T.fontes.size} fontes, ${Object.keys(A.liaisons).length} liaisons`);
  if (LISTE_SEULE) {
    console.log('  liaisons : ' + Object.entries(A.liaisons).map(([n, id]) => n + '=' + id).join(' '));
    for (const [id, f] of T.fontes) console.log(`  fonte #${id} ${f.nom} : ${f.glyphes.length} glyphes « ${f.codes.map((c) => String.fromCharCode(c)).join('')} »`);
    for (const [id, c] of Object.entries(A.champs)) console.log(`  champ #${id} : ${JSON.stringify(c)}`);
    for (const id of textesFiges) console.log(`  texte #${id} : ${JSON.stringify(T.statiques.get(id).runs.map((r) => r.texte || r))}`.slice(0, 300));
    for (const [id, bt] of Object.entries(A.boutons)) console.log(`  bouton #${id} : ${JSON.stringify(bt.rec)}`);
    console.log('  racine : ' + JSON.stringify(A.clips[0]));
    return;
  }

  if (!AILLEURS) fs.mkdirSync(SORTIE, { recursive: true });
  const a = '// Zibal — dessins, scénarios et textes du SWF d\'origine. Fichier GÉNÉRÉ par scripts/extract-zibal.js : ne pas éditer.\n'
    + '(function (g) { var A = ' + JSON.stringify(A) + ';\n'
    + 'if (typeof module === \'object\' && module.exports) module.exports = A; else g.ZIBAL_ASSETS = A; })(typeof self !== \'undefined\' ? self : this);\n';
  fs.writeFileSync(AILLEURS || path.join(SORTIE, 'assets.js'), a);
  console.log(`  → ${AILLEURS || 'src/assets.js'} (${Math.round(a.length / 1024)} ko)`);
}

extraire();

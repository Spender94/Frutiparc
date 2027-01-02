'use strict';
/*
 * CE QUI ANCRE UN ACCESSOIRE DANS LA CHEVELURE. Posé tel quel, il a l'air
 * collé. Trois couches l'entourent, toutes prises dans le dessin d'origine :
 *
 *   · l'OMBRE, peinte dans le ton foncé des cheveux et nommée « f.k0 » : le jeu
 *     la teint donc de la couleur de la fée, comme ses propres ombres — et de
 *     celle de sa coloration, si elle en porte une ;
 *   · des MÈCHES, découpées dans la vraie chevelure, qui repassent par-dessus
 *     (l'astuce de la pâquerette du portrait 2), et l'ombre qu'elles jettent ;
 *   · l'OREILLE, reposée devant quand la tête est tournée.
 *
 * `dessous(...)` et `dessus(...)` rendent les pièces à poser sous l'accessoire
 * et sur lui : { suffixe, nom, cadre, svg }.
 */
const fs = require('fs');
const path = require('path');
const { Calque } = require('./trait.js');

const SPRITES = path.join(__dirname, '../../public/minipixiz/sprites');
const GRIS_OMBRE = '#a8a8a8'; // l'ombre des cheveux du jeu, avant la teinture
const GRIS_MECHE = '#dddddd'; // leur ton courant

// Les tracés d'une pièce du portrait, posés à leur place.
const tracesDe = (piece) =>
  [...fs.readFileSync(path.join(SPRITES, piece.fichier), 'utf8').matchAll(/<path [^>]*\/>/g)].map((m) =>
    m[0].replace('<path ', `<path transform="matrix(${piece.m.join(' ')})" `),
  );

const feuille = (v, s) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.join(' ')}" width="${v[2]}" height="${v[3]}">${s}</svg>`;
const decoupe = (id, s) => `<clipPath id="${id}">${s}</clipPath>`;
const sansStyle = (s) => s.replace(/ (fill|stroke)[-\w]*="[^"]*"/g, '');

// Une mèche : une lame effilée aux deux bouts, le long d'une courbe.
function lame([a, b, c, largeur]) {
  const g = [],
    d = [];
  for (let i = 0; i <= 20; i++) {
    const k = i / 20,
      x = (1 - k) ** 2 * a[0] + 2 * k * (1 - k) * b[0] + k * k * c[0],
      y = (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * b[1] + k * k * c[1],
      dx = 2 * (1 - k) * (b[0] - a[0]) + 2 * k * (c[0] - b[0]),
      dy = 2 * (1 - k) * (b[1] - a[1]) + 2 * k * (c[1] - b[1]),
      L = Math.hypot(dx, dy),
      w = (largeur / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.88)), 0.8);
    g.push([x - (dy / L) * w, y + (dx / L) * w]);
    d.push([x + (dy / L) * w, y - (dx / L) * w]);
  }
  const n = (v) => Math.round(v * 100) / 100,
    suite = (l) => 'M' + l.map((p, i) => (i ? 'L' : '') + n(p[0]) + ' ' + n(p[1])).join('');
  return { plein: suite([...g, ...d.slice().reverse()]) + 'Z', droite: suite(d), points: [...g, ...d] };
}

function dessous(dessin, pieces, pose) {
  const [x, y, l, h] = dessin.cadre,
    v = [x, y, l + 2, h + 4].map((q) => Math.round(q * 100) / 100);
  const ou = pose.cheveux
    .flatMap((r) => tracesDe(pieces[r]))
    .map(sansStyle)
    .join('');
  const ombre = dessin.silhouette(GRIS_OMBRE);
  return [
    {
      suffixe: 'ombre',
      nom: 'f.k0',
      cadre: v,
      svg: feuille(
        v,
        `<defs>${decoupe('c', ou)}</defs><g clip-path="url(#c)"><g transform="translate(.9 2.5)">${ombre}</g></g>`,
      ),
    },
  ];
}

function dessus(dessin, pieces, pose) {
  const l = [];
  if (pose.meches && pose.meches.length) {
    const lames = pose.meches.map(lame),
      o = new Calque();
    lames.forEach((m) => m.points.forEach((p) => o.voir(p[0], p[1], 0.5)));
    const v = o.cadre,
      surLui = decoupe('k', dessin.silhouette());
    // L'ombre de la mèche ne se voit que SUR l'accessoire, pas dans les cheveux.
    l.push({
      suffixe: 'meche-ombre',
      nom: 'f',
      cadre: v,
      svg: feuille(
        v,
        `<defs>${surLui}</defs><g clip-path="url(#k)"><g transform="translate(.7 .5)" fill="#3a2408" fill-opacity=".38">` +
          lames.map((m) => `<path d="${m.plein}"/>`).join('') +
          '</g></g>',
      ),
    });
    const cheveux = pose.cheveux
      .slice()
      .reverse()
      .flatMap((r) => tracesDe(pieces[r]))
      .join('');
    l.push({
      suffixe: 'meche',
      nom: 'f.k0',
      cadre: v,
      svg: feuille(
        v,
        `<defs>${surLui}${decoupe('m', lames.map((m) => `<path d="${m.plein}"/>`).join(''))}</defs><g clip-path="url(#m)">` +
          `<path d="M-20 -20H120V120H-20Z" fill="${GRIS_MECHE}"/>${cheveux}` +
          `<g clip-path="url(#k)" fill="none" stroke="${GRIS_OMBRE}" stroke-width=".9">` +
          lames.map((m) => `<path d="${m.droite}"/>`).join('') +
          '</g></g>',
      ),
    });
  }
  if (pose.oreille) {
    const p = pieces[pose.oreille.piece],
      v = [p.x, p.y, p.w, p.h];
    l.push({
      suffixe: 'oreille',
      nom: 'f',
      cadre: v,
      svg: feuille(
        v,
        `<defs>${decoupe('o', `<path d="${pose.oreille.zone}"/>`)}</defs><g clip-path="url(#o)">${tracesDe(p).join('')}</g>`,
      ),
    });
  }
  return l;
}

/*
 * EN VOL, une seule couche : l'ombre, découpée dans la petite chevelure
 * (shape83). Le jeu la teint sous le nom des cheveux.
 */
function dessousEnVol(dessin, cheveux) {
  const v = [-3.4, -3.3, 7, 6.6];
  const ou = (fs.readFileSync(path.join(SPRITES, cheveux), 'utf8').match(/ d="[^"]*"/g) || [])
    .map((d) => `<path${d}/>`)
    .join('');
  const ombre = dessin.silhouette('#909090');
  return {
    cadre: v,
    svg: feuille(
      v,
      `<defs>${decoupe('c', ou)}</defs><g clip-path="url(#c)"><g transform="translate(.12 .42)">${ombre}</g></g>`,
    ),
  };
}

module.exports = { dessous, dessus, dessousEnVol, SPRITES };

#!/usr/bin/env node
'use strict';
/*
 * LES ACCESSOIRES DES FÉES — de ces dessins en code aux fichiers du jeu.
 *
 *   node scripts/minipixiz-accessoires/generer.js
 *     → public/minipixiz/sprites/acc/*.svg           les pièces
 *     → public/minipixiz/sprites/accessoires.json    où les poser
 *
 * Mini-Pixiz n'a jamais eu d'accessoire qui se VOIE : les objets qu'une fée
 * porte n'ont qu'une icône dans le sac. Ceux-ci s'ajoutent au jeu sans toucher
 * à ses dessins : sprites.json reste celui de l'extraction, et
 * accessoires.json dit seulement quelles pièces glisser, et où. Le jeu fait le
 * reste (public/minipixiz/accessoires.js).
 *
 * POUR EN AJOUTER UN (chapeau, collier, diadème…) : un fichier à côté de
 * couronne-fraises.js, qui exporte `type`, `composer(pose)`, `enVol()` et
 * `icone()` — et `poses`, s'il ne se porte pas comme une couronne ; son nom, sa
 * rareté et ses textes vont au CATALOGUE d'accessoires.js. Puis pictos.js fait
 * son picto, et i18n-serveur/en/pictos.js en donne le nom anglais.
 */
const fs = require('fs');
const path = require('path');
const { dessous, dessus, dessousEnVol, SPRITES } = require('./ancrage.js');

const ACCESSOIRES = [require('./couronne-fraises.js'), require('./plume-geai.js')];
const POSES = require('./poses.js');
const PREMIER = 400; // le numéro du premier accessoire (accessoires.js)
const VISAGES = 6;

/*
 * Le bouton du volet des accessoires, à côté du portrait : le disque des
 * boutons du jeu (shape602), et une petite couronne dans ses deux tons.
 */
const BOUTON = [
  ['#9dabdb', 'M-5.2 -2.4L-2.5 0.4L0.4 -4.6L3.3 0.4L6 -2.4L5 4.9Q0.4 6 -4.2 4.9Z'],
  ['#ffffff', 'M-5.6 -3L-2.9 -0.2L0 -5.2L2.9 -0.2L5.6 -3L4.6 2.4Q0 3.5 -4.6 2.4Z'],
  ['#ffffff', 'M-4.5 3.3Q0 4.4 4.5 3.3L4.4 4.4Q0 5.5 -4.4 4.4Z'],
  ['#ffffff', 'M-5.6 -4.3a1 1 0 1 0 0.01 0ZM0 -6.6a1 1 0 1 0 0.01 0ZM5.6 -4.3a1 1 0 1 0 0.01 0Z'],
];

function tout() {
  const portraits = JSON.parse(fs.readFileSync(path.join(SPRITES, 'sprites.json'), 'utf8')).portrait.etats;
  const fichiers = new Map();
  const piece = (fichier, cadre, svg, nom) => {
    fichiers.set(fichier, svg);
    const p = {
      fichier,
      x: cadre[0],
      y: cadre[1],
      w: cadre[2],
      h: cadre[3],
      vb: cadre,
      m: [1, 0, 0, 1, 0, 0],
    };
    return nom ? Object.assign(p, { nom }) : p;
  };
  const objets = [],
    tenues = {};
  for (const acc of ACCESSOIRES) {
    const base = 'acc/' + acc.type;
    const portrait = [];
    for (let i = 0; i < VISAGES; i++) {
      const pose = (acc.poses || POSES)[i],
        pieces = portraits.find((e) => e.frame === i + 1).pieces,
        d = acc.composer(pose);
      const poser = (l) => l.map((o) => piece(`${base}-${i + 1}-${o.suffixe}.svg`, o.cadre, o.svg, o.nom));
      portrait.push({
        frame: i + 1,
        rang: pose.rang,
        pieces: [
          ...poser(dessous(d, pieces, pose)),
          piece(`${base}-${i + 1}.svg`, d.cadre, d.svg(), 'f'),
          ...poser(dessus(d, pieces, pose)),
        ],
      });
    }
    const v = acc.enVol(),
      o = dessousEnVol(v, 'shape83.svg');
    tenues[acc.type] = {
      portrait,
      vol: {
        ombre: piece(`${base}-vol-ombre.svg`, o.cadre, o.svg),
        dessin: piece(`${base}-vol.svg`, v.cadre, v.svg()),
      },
    };
    // L'icône, centrée : le jeu pose un objet par son milieu.
    const ic = acc.icone(),
      [x, y, l, h] = ic.cadre,
      p = piece(`${base}-icone.svg`, ic.cadre, ic.svg());
    Object.assign(p, { x: -l / 2, y: -h / 2, m: [1, 0, 0, 1, -x - l / 2, -y - h / 2] });
    objets.push({ frame: acc.type - PREMIER + 1, pieces: [p] });
  }
  const disque = JSON.parse(fs.readFileSync(path.join(SPRITES, 'sprites.json'), 'utf8')).invBouton.etats[0]
    .pieces[0];
  const bv = [-7, -7, 14, 14];
  const bouton = piece(
    'acc/bouton.svg',
    bv,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bv.join(' ')}" width="14" height="14">${BOUTON.map(([c, d]) => `<path d="${d}" fill="${c}"/>`).join('')}</svg>`,
  );
  return {
    fichiers,
    json: {
      boutonAccessoires: {
        nom: 'Bouton des accessoires',
        symbole: 'butAccessoires',
        etats: [{ frame: 1, pieces: [disque, bouton] }],
      },
      itAccessoire: { nom: 'Accessoire', symbole: 'itemAccessoire', etats: objets },
      tenues,
    },
  };
}

// Ce qui doit être sur le disque : { chemin relatif à sprites/ : contenu }.
function attendu() {
  const { fichiers, json } = tout();
  const r = new Map(fichiers);
  r.set('accessoires.json', JSON.stringify(json) + '\n');
  return r;
}

if (require.main === module) {
  const dossier = path.join(SPRITES, 'acc');
  fs.mkdirSync(dossier, { recursive: true });
  const r = attendu();
  for (const f of fs.readdirSync(dossier)) if (!r.has('acc/' + f)) fs.unlinkSync(path.join(dossier, f));
  let n = 0;
  for (const [f, s] of r) {
    fs.writeFileSync(path.join(SPRITES, f), s);
    n += s.length;
  }
  console.log(`${r.size} fichiers, ${Math.round(n / 1024)} Ko`);
}

module.exports = { attendu };

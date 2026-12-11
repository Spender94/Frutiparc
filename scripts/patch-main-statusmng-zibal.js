#!/usr/bin/env node
// legacy/main.swf : le voyant « joue à Zibal » du bureau.
//
//   node scripts/patch-main-statusmng-zibal.js
//
// Même mécanique que patch-main-statusmng-minipixiz.js (commentaires détaillés
// là-bas) : le code de statut d'un joueur est un INDEX dans
// StatusMng.internalList, et l'affichage fait gotoAndStop(<nom>) sur la feuille
// d'icônes d'activité (clip 246).
//
// Zibal est dans le cas de la fée de MiniPixiz : le DESSIN est déjà là — la
// feuille porte une image étiquetée « zibal » (la boule orange à un œil, celle
// que scripts/extract-voyants-jeux.js tire pour le light), Frutiparc 2 l'avait
// prévue et ne l'a jamais branchée. Il ne manque que la LISTE, qui s'arrête à
// [14]="jamajama". Une seule rustine, idempotente — un DoInitAction de plus,
// porté par un sprite vierge :
//
//       _global.StatusMng.internalList[15] = "zibal";
//
// Le serveur envoie 15 pour Zibal (STATUS_INTERNAL_FRAME). Le jeu lui-même ne
// se joue qu'au light ; mais le voyant d'un joueur se lit de partout — sans
// cette ligne, le bureau d'époque recevrait un code qu'il ne sait pas dessiner.
//
// Sauvegarde : legacy/main.swf.avant-zibal.

'use strict';

const fs = require('fs');
const path = require('path');
const G = require('./lib/swf-greffe.js');

const SWF = path.resolve(__dirname, '..', 'legacy', 'main.swf');
const ETIQUETTE = 'zibal';
const INDEX = 15;                                  // internalList[15]

// ── Le bytecode _global.StatusMng.internalList[15]="zibal" ──
const pousseChaine = (s) => Buffer.concat([
  Buffer.from([0x96, s.length + 2, 0x00, 0x00]),   // push, len, type 0
  Buffer.from(s, 'latin1'), Buffer.from([0x00]),
]);
const pousseEntier = (n) => {
  const b = Buffer.alloc(8);
  b[0] = 0x96; b[1] = 5; b[2] = 0; b[3] = 0x07;    // push, len 5, type 7
  b.writeUInt32LE(n >>> 0, 4);
  return b;
};
const ACTIONS = Buffer.concat([
  pousseChaine('_global'),
  Buffer.from([0x1c]),                             // getVariable
  pousseChaine('StatusMng'),
  Buffer.from([0x4e]),                             // getMember
  pousseChaine('internalList'),
  Buffer.from([0x4e]),                             // getMember
  pousseEntier(INDEX),
  pousseChaine(ETIQUETTE),
  Buffer.from([0x4f]),                             // setMember
  Buffer.from([0x00]),                             // end
]);

function rustineListe(body) {
  if (body.indexOf(ACTIONS) >= 0) {
    console.log('· liste : internalList[' + INDEX + '] déjà posé.');
    return body;
  }
  // Le dessin doit être là : on ne branche pas un nom que la feuille ignore.
  if (!G.aEtiquette(body, ETIQUETTE)) throw new Error('la feuille d\'icônes n\'a pas d\'image « ' + ETIQUETTE + ' »');
  // Une passe : le DoInitAction de StatusMng — celui qui contient LES DEUX
  // listes ("internalList" ET "externalList" : les rustines précédentes, elles
  // aussi des DoInitAction, ne poussent que la première) —, les sprites
  // définis avant lui, les SpriteID déjà pris par un DoInitAction.
  let apres = -1, trouves = 0;
  const spritesAvant = [];
  const initsPris = new Set();
  G.parcourir(body, (code, o, h, len) => {
    if (code === 39 && apres < 0) spritesAvant.push(body.readUInt16LE(o + h));
    if (code === 59) {
      initsPris.add(body.readUInt16LE(o + h));
      const corps = body.slice(o + h, o + h + len);
      if (corps.indexOf('internalList') >= 0 && corps.indexOf('externalList') >= 0) {
        apres = o + h + len;
        trouves++;
      }
    }
  });
  if (trouves !== 1) throw new Error('DoInitAction de StatusMng : ' + trouves + ' candidat(s)');
  // Un seul DoInitAction par sprite fait foi : il nous faut un porteur à nous.
  const porteur = spritesAvant.reverse().find((id) => !initsPris.has(id));
  if (porteur === undefined) throw new Error('aucun sprite vierge avant StatusMng');

  const idBuf = Buffer.alloc(2);
  idBuf.writeUInt16LE(porteur, 0);
  const tag = Buffer.concat([G.enteteTag(59, 2 + ACTIONS.length), idBuf, ACTIONS]);
  console.log('· liste : internalList[' + INDEX + ']="' + ETIQUETTE
    + '" (DoInitAction, sprite porteur ' + porteur + ').');
  return G.insererAvant(body, apres, tag);
}

function patch() {
  const { sig, version, body } = G.lireSwf(SWF);
  const out = rustineListe(body);
  if (out === body) {
    console.log('rien à faire.');
    return;
  }
  if (!fs.existsSync(SWF + '.avant-zibal')) fs.copyFileSync(SWF, SWF + '.avant-zibal');
  const taille = G.ecrireSwf(SWF, sig, version, out);
  console.log('→ ' + SWF + ' (' + taille + ' octets, sauvegarde .avant-zibal)');
}

patch();

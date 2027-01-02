/*
 * Minipixiz — LES ACCESSOIRES DES FÉES : de la parure, et rien d'autre.
 *
 * Le jeu de 2006 n'en avait pas : les objets qu'une fée porte n'ont qu'une
 * icône dans son sac. Ceux-ci se VOIENT — sur son portrait pendant la partie,
 * dans le médaillon du sac, et sur la petite fée qui vole.
 *
 * CE QUE C'EST. Une couronne (et d'autres suivront) se trouve en forêt, une
 * seule fois, et ne se perd plus : elle n'entre pas dans le sac — dont les
 * places sont comptées — mais dans la GARDE-ROBE du joueur. Elle ne donne
 * aucun point : on la porte parce qu'elle est belle. Une parure n'a qu'un
 * exemplaire, donc une seule porteuse à la fois ; si sa porteuse s'en va, elle
 * revient à la garde-robe.
 *
 * COMMENT ELLE SE DESSINE. sprites.json reste celui de l'extraction. Le
 * fichier sprites/accessoires.json (scripts/minipixiz-accessoires) dit quelles
 * pièces ajouter, et où : on en fabrique des dessins DÉRIVÉS — le portrait 3
 * avec la couronne, la fée en vol avec la couronne — que le jeu rend comme les
 * autres. Le nom des pièces fait tout le reste : « f.k0 » prend la teinte des
 * cheveux, « tete » suit la tête quand elle penche.
 *
 * Rien ne se charge d'avance : l'icône après l'ouverture de la clairière, les
 * pièces d'un visage quand une fée à ce visage porte la parure. Tant qu'elles
 * ne sont pas là, la fée se dessine nu-tête — jamais un trou.
 *
 * OÙ ÇA S'ÉCRIT. Dans son propre tiroir (slot 2), pas dans la fiche : la fiche
 * est partagée avec le jeu du bureau, qui la réécrit selon son gabarit de 2006
 * et perdrait en route ce qu'il ne connaît pas.
 */
'use strict';

(function (racine) {

const coffre = racine.MinipixizCoffre || racine;

function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}

const PREMIER = 400;              // 400 à 499 : les types libres du jeu, après les aliments
const DERNIER = 499;

/*
 * LE CATALOGUE. `le` est le nom au milieu d'une phrase, article compris.
 * `niveau` : le premier niveau de la forêt où la parure se trouve (le premier
 * est 0). Les textes anglais sont dans lang/en.js, sous la même clé.
 *
 * `rarete` : une chance sur tant, à chaque niveau de forêt. Chaque parure a la
 * sienne : en avoir déjà trouvé une ne rend pas l'autre plus facile, et en
 * ajouter au catalogue ne dilue pas celles-ci. Pour comparer, avec les tables
 * d'époque : vers le niveau 25, l'objet médian sort une fois sur 380, une
 * coloration une fois sur 1 200.
 *
 * La trouver donne aussi un PICTO (server.js, minipixizDonnerPictosParures).
 */
const CATALOGUE = [
  {
    type: 400, cle: 'couronneFraises', niveau: 4, rarete: 500,
    nom: 'Couronne de fraises des bois', le: 'la couronne de fraises des bois',
    desc: 'Tressée de fleurs de fraisier, cueillie en forêt.',
  },
  {
    type: 401, cle: 'plumeGeai', niveau: 4, rarete: 800,
    nom: 'Plume de geai bleu', le: 'la plume de geai bleu',
    desc: 'Ramassée sous un chêne, attachée avec un de ses glands.',
  },
];

const estAccessoire = (type) => Number(type) >= PREMIER && Number(type) <= DERNIER
  && type !== null && type !== '';

/** Ce qu'est une parure, dans la langue du joueur — ou null si on ne la connaît pas. */
function info(type) {
  const a = CATALOGUE.find((q) => q.type === Number(type));
  if (!a || type === null || type === undefined) return null;
  const k = 'minipixiz.accessoire.' + a.cle + '.';
  return { type: a.type, famille: 'accessoire', niveau: a.niveau, rarete: a.rarete,
    nom: T(k + 'nom', a.nom), le: T(k + 'le', a.le), desc: T(k + 'desc', a.desc) };
}

/**
 * Qui est cette fée : son nom ET sa peau, comme le serveur (minipixizFaerie.js,
 * identiteFee). Deux fées peuvent avoir le même nom ; la peau, elle, est posée
 * à la naissance et ne change jamais.
 */
function cleDeFee(fs) {
  if (!fs || !fs.$name || !Array.isArray(fs.$skin)) return null;
  return fs.$name + '|' + fs.$skin.slice(0, 4).join(',');
}

const CLE_MAX = 80;               // un nom, une peau : jamais plus long

/**
 * L'état d'une garde-robe, remis d'aplomb : des parures qui existent, portées
 * par une seule fée, et une fée n'en porte qu'une. Le serveur s'en sert aussi.
 * @returns {{trouves:number[], portes:Object<string,string>}}
 */
function normaliser(o) {
  const connus = new Set(CATALOGUE.map((a) => a.type));
  const trouves = [];
  for (const t of ((o && Array.isArray(o.trouves)) ? o.trouves : [])) {
    const n = Number(t);
    if (connus.has(n) && !trouves.includes(n)) trouves.push(n);
  }
  trouves.sort((a, b) => a - b);
  const portes = {};
  const coiffees = new Set();
  const p = (o && o.portes && typeof o.portes === 'object' && !Array.isArray(o.portes)) ? o.portes : {};
  for (const t of trouves) {
    const q = Object.prototype.hasOwnProperty.call(p, t) ? p[t] : null;
    if (typeof q !== 'string' || !q || q.length > CLE_MAX || coiffees.has(q)) continue;
    coiffees.add(q);
    portes[t] = q;
  }
  return { trouves, portes };
}

// ── Les dessins dérivés ───────────────────────────────────────────────────

// La place d'une pièce une fois passée par une matrice [s, 0, 0, s', x, y].
const boite = (m, vb) => ({ x: m[0] * vb[0] + m[4], y: m[3] * vb[1] + m[5], w: m[0] * vb[2], h: m[3] * vb[3] });

/** Un visage, et la parure glissée à son rang. */
function portraitPare(portrait, tenue, frame, suffixe) {
  const e = portrait.etats.find((q) => q.frame === frame);
  const t = tenue.portrait.find((q) => q.frame === frame);
  if (!e || !t) return null;
  const pieces = e.pieces.slice();
  pieces.splice(t.rang, 0, ...t.pieces);
  return { nom: portrait.nom + suffixe, cle: 'portrait', etats: [Object.assign({}, e, { pieces })] };
}

/*
 * Le médaillon du sac porte sa PROPRE copie des six visages : un panneau
 * dessous (les pièces y sont décalées d'un rang), réduite, découpée en rond, et
 * tous ses noms commencent par « pic. ». Son échelle et sa place se lisent sur
 * le visage lui-même, pour n'avoir rien à recopier ici.
 */
function medaillonPare(panneau, portrait, tenue, frame, suffixe) {
  const e = panneau.etats.find((q) => q.frame === frame);
  const nu = portrait.etats.find((q) => q.frame === frame);
  const t = tenue.portrait.find((q) => q.frame === frame);
  if (!e || !nu || !t) return null;
  const grand = nu.pieces[0].m, petit = e.pieces[1].m;
  const s = petit[0] / grand[0];
  const dx = petit[4] - grand[4] * s, dy = petit[5] - grand[5] * s;
  const pieces = e.pieces.slice();
  pieces.splice(t.rang + 1, 0, ...t.pieces.map((p) => {
    const m = [s, 0, 0, s, dx, dy];
    const q = Object.assign({}, p, { m, nom: 'pic.' + p.nom }, boite(m, p.vb));
    if (e.pieces[1].msq !== undefined) q.msq = e.pieces[1].msq;
    return q;
  }));
  return { nom: panneau.nom + suffixe, cle: 'invPanneau', ancrages: panneau.ancrages,
    etats: [Object.assign({}, e, { pieces })] };
}

/*
 * En vol, la parure se pose sur la tête avec la matrice ET le nom de la tête :
 * le jeu la fait donc pencher autour du même point (game.js, PIVOT_CORPS). Son
 * ombre prend ceux des cheveux — elle en prend la teinte.
 */
function volPare(fee, tenue, suffixe) {
  const pose = (p, hote) => Object.assign({}, p, { m: hote.m, nom: hote.nom }, boite(hote.m, p.vb));
  const etats = fee.etats.map((e) => {
    const cheveux = e.pieces.find((p) => /(^|\.)tete\.kami$/.test(p.nom || ''));
    let rang = -1;
    e.pieces.forEach((p, i) => { if (/(^|\.)tete$/.test(p.nom || '')) rang = i; });
    if (!cheveux || rang < 0) return e;
    const pieces = e.pieces.slice();
    pieces.splice(rang + 1, 0, pose(tenue.vol.ombre, cheveux), pose(tenue.vol.dessin, e.pieces[rang]));
    return Object.assign({}, e, { pieces });
  });
  return { nom: fee.nom + suffixe, cle: 'fee', etats };
}

// ── La garde-robe ─────────────────────────────────────────────────────────

class Garderobe {
  /**
   * @param {object} [o]
   * @param {object} [o.etat]           ce que le serveur gardait
   * @param {function} [o.carte]        rend la fiche du joueur (ses fées)
   * @param {function} [o.enregistrer]  reçoit l'état à chaque changement
   */
  constructor(o) {
    const p = o || {};
    Object.assign(this, normaliser(p.etat));
    this.carte = p.carte || (() => null);
    this.enregistrer = p.enregistrer || null;
    this.surDessin = null;            // appelé quand une parure finit de se charger
    this.sprites = null;
    this.tenues = null;
    this.charger = null;
    this.derives = {};                // « fee@400 », « portrait@400-3 »… une fois chargés
    this.enRoute = new Set();
  }

  // ── Ce qu'on a ──
  vide() { return !this.trouves.length; }
  possede(type) { return this.trouves.includes(Number(type)); }
  liste() { return this.trouves.map((t) => info(t)).filter(Boolean); }

  /**
   * Les parures que CE niveau de forêt peut encore cacher. Aucune tant que son
   * icône n'est pas chargée : une bulle vide ne dirait rien à personne.
   */
  aTrouver(niveau) {
    return CATALOGUE.filter((a) => niveau >= a.niveau && !this.possede(a.type)
      && this.sprites && this.sprites.itAccessoire).map((a) => ({ type: a.type, rarete: a.rarete }));
  }

  // ── Qui la porte ──
  fees() {
    const c = this.carte();
    return ((c && c.$faerie) || []).filter(Boolean);
  }
  /** La fée qui porte cette parure — null si elle est au placard, ou si sa porteuse est partie. */
  porteuse(type) {
    const q = this.portes[type];
    return (q && this.fees().find((f) => cleDeFee(f) === q)) || null;
  }
  /** La parure que porte cette fée, ou null. */
  portee(fs) {
    const q = cleDeFee(fs);
    if (!q) return null;
    const t = this.trouves.find((n) => this.portes[n] === q);
    return t === undefined ? null : t;
  }
  mettre(type, fs) {
    const q = cleDeFee(fs);
    if (!q || !this.possede(type)) return false;
    for (const t of Object.keys(this.portes)) if (this.portes[t] === q) delete this.portes[t];
    this.portes[type] = q;
    this.preparer(fs);
    this.ecrire();
    return true;
  }
  retirer(type) {
    if (this.portes[type] === undefined) return false;
    delete this.portes[type];
    this.ecrire();
    return true;
  }
  /**
   * La trouvaille. La fée qui accompagne le joueur la met aussitôt — sauf si
   * elle est déjà coiffée : on ne lui change pas sa parure sans demander.
   * @returns {{nouveau:boolean, portee:boolean}}
   */
  trouver(type, fs) {
    const n = Number(type);
    if (!info(n) || this.possede(n)) return { nouveau: false, portee: false };
    this.trouves.push(n);
    this.trouves.sort((a, b) => a - b);
    const portee = !!fs && this.portee(fs) === null && this.mettre(n, fs);
    if (!portee) this.ecrire();
    return { nouveau: true, portee };
  }
  etat() { return { trouves: this.trouves.slice(), portes: Object.assign({}, this.portes) }; }
  ecrire() { if (this.enregistrer) this.enregistrer(this.etat()); }

  // ── Ses dessins ──
  /**
   * @param {object} sprites    les dessins du jeu (sprites.json, déjà chargés)
   * @param {object} manifeste  sprites/accessoires.json
   * @param {function} charger  MinipixizClient.charger — rend une promesse
   */
  installer(sprites, manifeste, charger) {
    this.sprites = sprites;
    this.tenues = (manifeste && manifeste.tenues) || {};
    this.charger = charger;
    const neufs = {};
    for (const k of ['itAccessoire', 'boutonAccessoires']) if (manifeste && manifeste[k]) neufs[k] = manifeste[k];
    return Promise.resolve(charger(neufs)).then(() => {
      // Posés sur la table du jeu : la forêt et le sac les y trouvent.
      Object.assign(sprites, neufs);
      for (const t of this.trouves) { const f = this.porteuse(t); if (f) this.preparer(f); }
      if (this.surDessin) this.surDessin();
    });
  }

  /** Fabrique et charge ce qu'il faut pour voir la parure de cette fée. */
  preparer(fs) {
    const type = this.portee(fs);
    const tenue = this.tenues && this.tenues[type];
    if (!tenue || !this.charger) return Promise.resolve(false);
    const frame = (Number(fs.$skin[0]) || 0) % 6 + 1;
    const s = this.sprites, visage = '@' + type + '-' + frame;
    const neufs = {};
    const ajouter = (cle, faire) => {
      if (this.derives[cle] || this.enRoute.has(cle)) return;
      const d = faire();
      if (d) { neufs[cle] = d; this.enRoute.add(cle); }
    };
    if (s.portrait) ajouter('portrait' + visage, () => portraitPare(s.portrait, tenue, frame, visage));
    if (s.portrait && s.invPanneau) {
      ajouter('invPanneau' + visage, () => medaillonPare(s.invPanneau, s.portrait, tenue, frame, visage));
    }
    if (s.fee) ajouter('fee@' + type, () => volPare(s.fee, tenue, '@' + type));
    if (!Object.keys(neufs).length) return Promise.resolve(false);
    return Promise.resolve(this.charger(neufs)).then(() => {
      Object.assign(this.derives, neufs);
      for (const k of Object.keys(neufs)) this.enRoute.delete(k);
      if (this.surDessin) this.surDessin();
      return true;
    });
  }

  /** Le dessin de cette fée, parée si elle l'est — null s'il n'y a rien à changer. */
  dessin(cle, fs) {
    const type = this.portee(fs);
    if (type === null) return null;
    if (cle === 'fee') return this.derives['fee@' + type] || null;
    return this.derives[cle + '@' + type + '-' + ((Number(fs.$skin[0]) || 0) % 6 + 1)] || null;
  }
}

/*
 * LA garde-robe de la partie en cours. Le portrait, le médaillon et la fée en
 * vol se dessinent à cinq endroits du jeu : chacun demande ici, sans que la
 * garde-robe ait à voyager de main en main.
 */
let active = null;
function ouvrir(g) { active = g || null; return active; }

/** Le dessin à rendre pour cette fée : le sien, ou celui du jeu. */
function dessinDe(sprites, cle, fs) {
  return (active && fs && active.dessin(cle, fs)) || sprites[cle];
}

const API = { Garderobe, CATALOGUE, PREMIER, DERNIER, estAccessoire, info, normaliser, cleDeFee,
  portraitPare, medaillonPare, volPare, ouvrir, dessinDe };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizAccessoires = API;

})(typeof window !== 'undefined' ? window : globalThis);

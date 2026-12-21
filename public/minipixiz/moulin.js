/*
 * Minipixiz — le MOULIN, sur les dessins du jeu.
 *
 * Option.mt, à la coordonnée près. On entre DANS le moulin : la scène de
 * 240 × 240 montre l'intérieur, son pilier qui tourne, et le panneau des
 * commandes.
 *
 *     bg (option)    l'intérieur : murs, plancher                 (sous tout)
 *     bg.outside     la lucarne, en (53, 67) : le ciel de l'heure
 *                    (gotoAndStop(nightCoef×100+1)), découpé par le cadre
 *     bg.pale        l'ombre d'une aile qui balaie le mur, en (388, -68)
 *     mcPillier      le pilier central, en x = 170
 *     mcMillLine     les rainures qui filent sur le pilier (Option.update)
 *     mcPoutre ×6    les poutres qui tournent autour, devant ou derrière
 *     optionPanel    le panneau de gauche, en (20, 93) ; son bouton souris
 *                    `mouse` en (+152, 0), image 1 clavier, 2 souris
 *     keyKit ×5      une ligne par commande, de 25 en 25 depuis le panneau
 *     mcButQuit      le coin de sortie
 *
 * Tout tourne au VENT DU JOUR (`$wind`, retiré chaque nuit) : un jour calme,
 * le moulin est presque immobile ; un jour de grand vent, il s'emballe.
 *
 * La nuit bleuit la pièce (setPercentColor(bg, coef×50, 0x000066), le panneau
 * à 40 %), et quand l'aile passe devant la lucarne, toute la scène s'assombrit
 * un instant — jusqu'à 30 %.
 *
 * Les touches s'écrivent au slot 1 (pref.$key, pref.$mouse), comme le SWF —
 * le bureau relit exactement les mêmes. Le module ne fait que dessiner et
 * modifier l'objet `pref` qu'on lui donne ; la page l'enregistre en sortant.
 */
'use strict';

(function (racine) {

const coffre = racine.MinipixizCoffre || racine;

const SCENE = 240;

function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}

// Option.initDecor / initKits — les positions du SWF.
const PANNEAU = { x: 20, y: 93 };
const LIGNE = 25;                       // keyKit : mc._y = pan._y + i×25
const NOM = { x: 3.2, y: 3.2 };         // fieldName : Atlantis 18 px, #784718
const VALEUR = { x: 69.75, y: 3.35 };   // fieldInput : Verdana 14 px, #D88F38
const BOUTON_TOUCHE = { x: 67.25, l: 86.2, h: 23.7 };   // `but`, la forme 677 étirée
const BOUTON_NOM = { x: 0.8, l: 65.2 };                 // `bn`, l'infobulle
const SOURIS = { x: 152, y: 0, l: 49, h: 101 };         // pan.mouse
// Le bouton des pages, au bout de la ligne « Sort » (sous le bouton souris).
const BASCULE = { x: 118, y: 4, l: 54, h: 16 };   // s'arrête avant le coin de sortie (x 194)
const PILIER_X = 170;
const POUTRES = 6;
const LUCARNE = { x: 53.05, y: 67 };
// Le masque de la fenêtre : la forme 1162, posée telle quelle dans bg.
const MASQUE = { fichier: 'shape1162.svg', x: 26.6, y: 11.2, l: 50.65, h: 64.2 };
const PALE = { x: 388.2, y: -68.5 };
// La place du ciel dans la lucarne (outside, profondeur 1) : #373/#374 posés
// à 26,33 % en (-31,6 ; -32). Ce sont les deux morphs du ciel de la clairière,
// déjà extraits image par image.
const CIEL = { x: -31.6, y: -32, taille: 26.33 };
const QUITTER = { x: SCENE - 46, y: SCENE - 46 };

// Lang.commandResume — l'infobulle de chaque commande, et du bouton souris.
const RESUME = [
  ['minipixiz.moulin.resume0', 'Déplacer la pièce vers la gauche'],
  ['minipixiz.moulin.resume1', 'Déplacer la pièce vers la droite'],
  ['minipixiz.moulin.resume2', 'Faire pivoter la pièce'],
  ['minipixiz.moulin.resume3', 'Accélérer la chute de la pièce'],
  ['minipixiz.moulin.resume4', 'Demander de l\'aide à la fée'],
  ['minipixiz.moulin.resume5', 'Activer/Désactiver la souris'],
];
// Option.initKits : les noms des cinq lignes.
const NOMS = [
  ['minipixiz.moulin.gauche', 'Gauche'],
  ['minipixiz.moulin.droite', 'Droite'],
  ['minipixiz.moulin.tourner', 'Tourner'],
  ['minipixiz.moulin.chute', 'Chute'],
  ['minipixiz.moulin.sort', 'Sort'],
];

// Le nom d'une touche, comme KeyName.LIST du jeu, dans la langue du joueur.
const NOMS_TOUCHES = { 8: 'Retour', 9: 'Tab', 13: 'Entrée', 16: 'Maj',
  17: 'Ctrl', 18: 'Alt', 32: 'Espace', 37: '←', 38: '↑', 39: '→',
  40: '↓', 46: 'Suppr' };
function nomTouche(code) {
  if (NOMS_TOUCHES[code]) return T('minipixiz.touche.' + code, NOMS_TOUCHES[code]);
  if (code >= 48 && code <= 90) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return T('minipixiz.touche.pavNum', 'PavNum {n}', { n: code - 96 });
  if (code >= 112 && code <= 123) return 'F' + (code - 111);
  return T('minipixiz.touche.code', 'code {n}', { n: code });
}

function borner(a, v, b) { return Math.max(a, Math.min(b, v)); }

class Moulin {
  /**
   * @param {object} o
   *   canvas      le canevas de 240 × 240
   *   sprites     le manifeste des dessins
   *   pref        la préférence du joueur ({$key, $mouse, …}), modifiée en place
   *   vent        () → le vent du jour ($wind)
   *   coefNuit    () → l'heure, de 0 (minuit) à 1
   *   surCapture  (bool) → la page coupe les touches du jeu pendant l'attente
   *   surChange   () → une préférence a changé
   *   surFermer   () → le coin de sortie
   *   options     la seconde page : [{libelle(), valeur(), basculer(), aide()}],
   *               ou {apercu()} pour une ligne d'image
   */
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.sprites = o.sprites || {};
    this.pref = o.pref || { $key: [], $mouse: false };
    this.vent = o.vent || (() => 0.5);
    this.coefNuit = o.coefNuit || (() => 0.5);
    this.surCapture = o.surCapture || null;
    this.surChange = o.surChange || null;
    this.surFermer = o.surFermer || null;
    this.options = o.options || [];
    this.page = 0;

    this.echelle = 1;
    this.nettete = 1;
    this.souris = { x: -1, y: -1 };
    this.attente = null;           // waitingKit : la ligne qui attend sa touche
    this.anime = 0;
    this.ouvert = false;
    this.hasard = Math.random;

    this.canvas.style.touchAction = 'manipulation';
    this.canvas.addEventListener('pointermove', (ev) => {
      if ((ev.pointerType || 'mouse') !== 'mouse') return;
      this.souris = this.pointDe(ev);
    });
    this.canvas.addEventListener('pointerleave', () => { this.souris = { x: -1, y: -1 }; });
    this.canvas.addEventListener('click', (ev) => this.clic(this.pointDe(ev)));
    this.ecouteTouche = (ev) => this.touche(ev);
  }

  // ── Ouvrir, fermer ──
  ouvrir(pref) {
    if (pref) this.pref = pref;
    this.ouvert = true;
    this.attente = null;
    this.page = 0;
    // Option.init : wc = Cm.card.$wind ; le décor part de zéro.
    this.wc = Math.max(0, Number(this.vent()) || 0);
    this.round = 0;
    this.round2 = 0;
    this.rainures = [];
    this.poutres = [];
    for (let i = 0; i < POUTRES; i++) this.poutres.push({ f: ((i + 0.5) / POUTRES) % 1 > 0.5 });
    this.redimensionner();
    this.animer();
  }

  fermer() {
    this.annulerAttente();
    this.ouvert = false;
    if (this.anime) cancelAnimationFrame(this.anime);
    this.anime = 0;
  }

  redimensionner() {
    const parent = this.canvas.parentElement || document.body;
    const dispo = Math.min((parent.clientWidth || SCENE) / SCENE,
      (parent.clientHeight || SCENE) / SCENE);
    const entier = Math.floor(dispo);
    this.echelle = (entier >= 1 && entier / dispo >= 0.8) ? entier : dispo;
    const dpr = Math.min(racine.devicePixelRatio || 1, 3);
    this.nettete = this.echelle * dpr;
    this.canvas.width = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.height = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.style.width = (SCENE * this.echelle) + 'px';
    this.canvas.style.height = (SCENE * this.echelle) + 'px';
    const C = coffre.MinipixizClient;
    if (C && C.poserDensite) C.poserDensite(this.nettete);
  }

  irisDepuis(source, x, y) {
    const C = coffre.MinipixizClient;
    if (!source || !C || !C.Iris) return;
    this.iris = new C.Iris(source, x, y);
  }

  animer() {
    if (this.anime) return;
    let dernier = 0;
    const pas = (t) => {
      if (!this.ouvert) { this.anime = 0; return; }
      const dt = dernier ? Math.min(0.1, (t - dernier) / 1000) : 1 / 40;
      dernier = t;
      this.avancer(Math.max(0.25, dt * 40));
      this.rendre();
      if (this.iris && !this.iris.dessiner(this.ctx, this.tmod)) this.iris = null;
      this.anime = requestAnimationFrame(pas);
    };
    this.anime = requestAnimationFrame(pas);
  }

  // ── Option.update : le moulin tourne ──
  avancer(tmod) {
    this.tmod = tmod;
    const wc = this.wc;
    // Un jour sans vent, rien ne bouge — et surtout rien ne s'entasse :
    // Std.random(int(10/0)) aurait semé une rainure à chaque image.
    if (wc <= 0) return;

    // Les rainures naissent au hasard, d'autant plus souvent qu'il vente.
    const tirage = Math.floor(10 / wc);
    if (tirage <= 0 || Math.floor(this.hasard() * tirage) === 0) {
      const n = (this.sprites.moulinRainure && this.sprites.moulinRainure.etats.length) || 7;
      this.rainures.push({ decal: 0, frame: 1 + Math.floor(this.hasard() * n) });
    }
    for (let i = 0; i < this.rainures.length; i++) {
      const r = this.rainures[i];
      r.decal += 10 * wc * tmod;
      if (r.decal > 314) this.rainures.splice(i--, 1);
    }
    this.round = (this.round + 6 * wc * tmod) % 628;
    this.round2 = (this.round2 + 3 * wc * tmod) % 628;
  }

  // ── Le dessin ──
  rendre() {
    const C = coffre.MinipixizClient;
    const s = this.sprites;
    const ctx = this.ctx;
    if (!C) return;
    ctx.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
    ctx.clearRect(0, 0, SCENE, SCENE);
    const poser = (sp, frame, x, y, melange, taille) => {
      if (!sp) return;
      // Ni teinte ni découpe : `undefined`, pas `null` — rendre() lit une
      // couleur nulle comme du noir.
      C.poserRendu(ctx, C.rendre(sp, frame, taille || 100, undefined, undefined, undefined,
        undefined, melange || undefined), x, y);
    };

    // Option.setNight : coef = |nc×2 − 1|, un à minuit, zéro à midi.
    const nc = borner(0, Number(this.coefNuit()) || 0, 1);
    const coef = Math.abs(nc * 2 - 1);

    // 1. L'intérieur.
    poser(s.moulinFond, 1, 0, 0);

    // 2. La lucarne : le ciel de l'heure, la colline, et l'aile qui passe
    //    devant. Les trois sont sous le MASQUE de la fenêtre (forme 1162,
    //    profondeur 3 de bg) : l'aile ne se voit que par la lucarne.
    const heure = borner(1, Math.floor(nc * 100) + 1, 100);
    const rot = ((this.round2 / 100) / 0.0174) % 90;
    let ombre = 0;
    if (rot > 60 && rot < 80) ombre = 30 - Math.abs(((rot - 60) / 20) * 2 - 1) * 30;
    const lu = this.lucarne || (this.lucarne = document.createElement('canvas'));
    const lw = Math.round(SCENE * this.nettete);
    if (lu.width !== lw) { lu.width = lw; lu.height = lw; }
    const g = lu.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, lw, lw);
    g.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
    const surLucarne = (sp, frame, x, y, taille) => {
      if (!sp) return;
      C.poserRendu(g, C.rendre(sp, frame, taille || 100), x, y);
    };
    if (s.ciel) {
      // Le dégradé du ciel s'étend (spreadMethod pad) bien au-delà de la boîte
      // de 240 que l'extraction a gardée : posé à 26 % en (−31,6 ; −32), il
      // laissait vide le haut de la lucarne. On prolonge sa première ligne —
      // c'est exactement la couleur que le dégradé y aurait mise.
      const cy = LUCARNE.y + CIEL.y;
      surLucarne(s.ciel, heure, LUCARNE.x + CIEL.x, cy, CIEL.taille);
      const px = g.getImageData(Math.round((MASQUE.x + MASQUE.l / 2) * this.nettete),
        Math.round((cy + 1) * this.nettete), 1, 1).data;
      g.fillStyle = 'rgb(' + px[0] + ',' + px[1] + ',' + px[2] + ')';
      g.fillRect(MASQUE.x, MASQUE.y, MASQUE.l, cy + 0.5 - MASQUE.y);
    }
    surLucarne(s.moulinDehors, heure, LUCARNE.x, LUCARNE.y);
    // L'aile : visible entre 50° et 80°, pivotée de rot − 80.
    if (rot > 50 && rot < 80 && s.moulinPale) {
      g.save();
      g.translate(PALE.x, PALE.y);
      g.rotate((rot - 80) * Math.PI / 180);
      surLucarne(s.moulinPale, 1, 0, 0);
      g.restore();
    }
    const masque = C.images && C.images.get(MASQUE.fichier);
    g.globalCompositeOperation = 'destination-in';
    if (masque) g.drawImage(masque, MASQUE.x, MASQUE.y, MASQUE.l, MASQUE.h);
    else g.fillRect(MASQUE.x, MASQUE.y, MASQUE.l, MASQUE.h);
    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(lu, 0, 0, SCENE, SCENE);

    // 4. Le pilier et ses poutres. Une poutre dont l'angle passe π va
    //    DERRIÈRE le pilier (bg.dm.under), et revient devant ensuite.
    const devant = [], derriere = [];
    for (let i = 0; i < this.poutres.length; i++) {
      let a = (this.round / 100) + (i / this.poutres.length) * 6.28;
      if (a > 6.28) a -= 6.28;
      const p = this.poutres[i];
      if (a < 3.14 && !p.f) p.f = true;
      if (a > 3.14 && p.f) p.f = false;
      (p.f ? devant : derriere).push(a);
    }
    const poutre = (a) => {
      const frame = (200 - Math.round((a / 6.28) * 200) + 100) % 200;
      poser(s.moulinPoutre, frame + 1, PILIER_X + Math.cos(a) * 50, 10,
        { prc: Math.round(30 + Math.cos(3.14 + a * 2) * 30), couleur: 0 });
    };
    derriere.forEach(poutre);
    poser(s.moulinPilier, 1, PILIER_X, 0);
    for (const r of this.rainures) {
      const x = Math.cos(r.decal / 100) * 50;
      const echelle = 120 - Math.abs(Math.cos(r.decal / 100) * 100);
      ctx.save();
      ctx.translate(PILIER_X + x, 0);
      ctx.scale(echelle / 100, 1);
      poser(s.moulinRainure, r.frame, 0, 0, { prc: Math.round(Math.min(100, echelle)), couleur: 0 });
      ctx.restore();
    }
    devant.forEach(poutre);

    // 5. La nuit bleuit la pièce (setPercentColor(bg, coef×50, 0x000066)) :
    //    l'intérieur couvre toute la scène, un voile suffit.
    if (coef > 0) {
      ctx.fillStyle = 'rgba(0,0,102,' + (coef * 0.5) + ')';
      ctx.fillRect(0, 0, SCENE, SCENE);
    }

    // 6. Le panneau et son bouton souris, bleuis à 40 %.
    const nuitPanneau = coef > 0 ? { prc: Math.round(coef * 40), couleur: 0x000066 } : null;
    poser(s.moulinPanneau, 1, PANNEAU.x, PANNEAU.y, nuitPanneau);
    poser(s.moulinSouris, this.pref.$mouse ? 2 : 1, PANNEAU.x + SOURIS.x, PANNEAU.y + SOURIS.y, nuitPanneau);

    // 7. Le panneau a deux pages. La première est celle du jeu : les cinq
    //    commandes, le nom à gauche, la touche à droite. La seconde porte nos
    //    réglages à nous, qui n'existaient pas en 2005 — on y passe par la
    //    ligne « Sort », la seule assez large pour un bouton de plus.
    this.zones = [];
    if (this.page === 1) this.rendreOptions(ctx);
    else this.rendreTouches(ctx);
    this.rendreBascule(ctx);
    this.zones.push({ quoi: { souris: true }, x: PANNEAU.x + SOURIS.x, y: PANNEAU.y + SOURIS.y, l: SOURIS.l, h: SOURIS.h });

    // 8. Le coin de sortie, allumé au survol.
    const surCoin = this.souris.x > QUITTER.x && this.souris.y > QUITTER.y;
    poser(s.boutonQuitter, surCoin ? 2 : 1, SCENE, SCENE);
    this.zones.push({ quoi: { quitter: true }, x: QUITTER.x, y: QUITTER.y, l: 46, h: 46 });

    // 9. L'aile qui passe devant la lucarne assombrit toute la pièce.
    if (ombre > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + (ombre / 100) + ')';
      ctx.fillRect(0, 0, SCENE, SCENE);
    }

    // 10. L'infobulle (Mc.makeHint) : le résumé de la commande survolée.
    const z = this.zoneSous(this.souris.x, this.souris.y);
    if (z && (z.resume !== undefined || z.souris)) {
      const i = z.souris ? 5 : z.resume;
      this.infobulle(T(RESUME[i][0], RESUME[i][1]), z.souris ? 110 : 100);
    } else if (z && z.option !== undefined) {
      const o = this.options[z.option];
      if (o && o.aide) this.infobulle(o.aide(), 120);
    }
    if (this.canvas.style) {
      this.canvas.style.cursor = z && (z.touche !== undefined || z.souris || z.quitter
        || z.option !== undefined || z.bascule) ? 'pointer' : '';
    }
  }

  // La première page : Option.initKits / updateAll.
  rendreTouches(ctx) {
    for (let i = 0; i < 5; i++) {
      const y = PANNEAU.y + i * LIGNE;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '18px Atlantis, Verdana, sans-serif';
      ctx.fillStyle = '#784718';
      ctx.fillText(T(NOMS[i][0], NOMS[i][1]), PANNEAU.x + NOM.x, y + NOM.y);
      let valeur;
      if (this.attente === i) valeur = '???';
      else if (i < 4 && this.pref.$mouse) valeur = T('minipixiz.moulin.toucheSouris', 'souris');
      else valeur = nomTouche((this.pref.$key || [])[i]);
      ctx.font = '14px Verdana, Arial, sans-serif';
      ctx.fillStyle = '#D88F38';
      ctx.fillText(valeur, PANNEAU.x + VALEUR.x, y + VALEUR.y + 2);
      // La ligne « Sort » laisse sa droite au bouton des options.
      const l = i === 4 ? BASCULE.x - BOUTON_TOUCHE.x - 2 : BOUTON_TOUCHE.l;
      this.zones.push({ quoi: { touche: i }, x: PANNEAU.x + BOUTON_TOUCHE.x, y, l, h: BOUTON_TOUCHE.h });
      this.zones.push({ quoi: { resume: i }, x: PANNEAU.x + BOUTON_NOM.x, y, l: BOUTON_NOM.l, h: BOUTON_TOUCHE.h });
    }
  }

  // La seconde page : nos réglages, dans les mêmes lignes de 25. Les quatre
  // premières s'arrêtent au bouton souris (x + 152), comme les touches.
  rendreOptions(ctx) {
    const largeurNom = 112;
    let ligne = 0;
    this.options.forEach((o, n) => {
      const y = PANNEAU.y + ligne * LIGNE;
      if (o.apercu) {
        // Les pions tels que la partie les montrera, couleurs et symboles.
        const img = o.apercu();
        if (img) ctx.drawImage(img, PANNEAU.x + 6, y + 4, 140, 140 / 8);
        ligne++;
        return;
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#784718';
      // Le nom en Atlantis, rétréci s'il le faut pour tenir avant la valeur.
      const nom = o.libelle();
      let taille = 16;
      do {
        ctx.font = taille + 'px Atlantis, Verdana, sans-serif';
        if (ctx.measureText(nom).width <= largeurNom) break;
      } while (--taille > 10);
      ctx.fillText(nom, PANNEAU.x + NOM.x, y + 5 + (16 - taille) / 2);
      const oui = !!o.valeur();
      ctx.font = 'bold 13px Verdana, Arial, sans-serif';
      ctx.fillStyle = oui ? '#D88F38' : '#b39a78';
      ctx.textAlign = 'center';
      ctx.fillText(oui ? T('minipixiz.moulin.oui', 'oui') : T('minipixiz.moulin.non', 'non'),
        PANNEAU.x + 135, y + 6);
      this.zones.push({ quoi: { option: n }, x: PANNEAU.x, y, l: SOURIS.x - 2, h: LIGNE - 1 });
      ligne++;
    });
  }

  // Le bouton qui tourne la page, au bout de la ligne « Sort ».
  rendreBascule(ctx) {
    const x = PANNEAU.x + BASCULE.x, y = PANNEAU.y + 4 * LIGNE + BASCULE.y;
    const dessus = this.souris.x >= x && this.souris.x <= x + BASCULE.l
      && this.souris.y >= y && this.souris.y <= y + BASCULE.h;
    ctx.save();
    ctx.fillStyle = dessus ? '#e9a95a' : '#D88F38';
    ctx.strokeStyle = '#784718';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y + (dessus ? 1 : 0), BASCULE.l, BASCULE.h, 5);
    else ctx.rect(x, y + (dessus ? 1 : 0), BASCULE.l, BASCULE.h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6dd';
    ctx.font = 'bold 9px Verdana, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.page === 1 ? T('minipixiz.moulin.pageTouches', '◂ Touches')
      : T('minipixiz.moulin.pageOptions', 'Options ▸'),
    x + BASCULE.l / 2, y + BASCULE.h / 2 + (dessus ? 1.5 : 0.5));
    ctx.restore();
    this.zones.push({ quoi: { bascule: true }, x, y, l: BASCULE.l, h: BASCULE.h });
  }

  // Hint.mt : un cadre clair à la largeur donnée, collé en haut à gauche du
  // pointeur, sans sortir de la scène.
  infobulle(t, largeur) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '10px Verdana, Arial, sans-serif';
    const lignes = [];
    let l = '';
    for (const m of t.split(' ')) {
      const essai = l ? l + ' ' + m : m;
      if (l && ctx.measureText(essai).width > largeur - 6) { lignes.push(l); l = m; } else l = essai;
    }
    if (l) lignes.push(l);
    const h = lignes.length * 12 + 4;
    const bx = borner(0, this.souris.x - largeur, SCENE - largeur);
    const by = borner(0, this.souris.y - h, SCENE - h);
    ctx.fillStyle = 'rgba(189,240,199,0.9)';
    ctx.fillRect(bx, by, largeur, h);
    ctx.fillStyle = 'rgb(18,78,24)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lignes.forEach((li, i) => ctx.fillText(li, bx + 3, by + 3 + i * 12));
    ctx.restore();
  }

  // ── Les gestes ──
  pointDe(ev) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / this.echelle, y: (ev.clientY - r.top) / this.echelle };
  }

  zoneSous(x, y) {
    const zones = this.zones || [];
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      if (x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h) return z.quoi;
    }
    return null;
  }

  clic(p) {
    const z = this.zoneSous(p.x, p.y);
    if (!z) return;
    if (z.quitter) {
      this.annulerAttente();
      if (this.surFermer) this.surFermer();
      return;
    }
    if (z.bascule) {
      this.annulerAttente();
      this.page = this.page === 1 ? 0 : 1;
      return;
    }
    if (z.option !== undefined) {
      const o = this.options[z.option];
      if (o && o.basculer) o.basculer();
      if (this.surChange) this.surChange();
      return;
    }
    if (z.souris) {
      // Option.toggleMouse
      this.annulerAttente();
      this.pref.$mouse = !this.pref.$mouse;
      if (this.surChange) this.surChange();
      return;
    }
    // Option.pushKit : une ligne à la fois. Au toucher, le nom de la ligne
    // la sélectionne aussi — le doigt n'a pas la précision de la souris.
    const i = z.touche !== undefined ? z.touche : z.resume;
    if (i === undefined || this.attente !== null) return;
    this.attente = i;
    racine.addEventListener('keydown', this.ecouteTouche, true);
    if (this.surCapture) this.surCapture(true);
  }

  // Option.keyPress : Key.getCode() tel quel. Échap annule seulement.
  touche(ev) {
    if (this.attente === null) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key !== 'Escape') {
      if (!Array.isArray(this.pref.$key)) this.pref.$key = [];
      this.pref.$key[this.attente] = ev.keyCode;
      if (this.surChange) this.surChange();
    }
    this.annulerAttente();
  }

  annulerAttente() {
    if (this.attente === null) return;
    this.attente = null;
    racine.removeEventListener('keydown', this.ecouteTouche, true);
    if (this.surCapture) this.surCapture(false);
  }
}

const API = { Moulin, nomTouche, PANNEAU, LIGNE, SOURIS, QUITTER, BASCULE };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizMoulin = API;

})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Minipixiz — le menu de l'aventure.
 *
 * C'est l'écran-carrefour : la clairière d'où l'on part en forêt, où l'on voit
 * le bassin s'allumer quand une fée y dort, le donjon se construire dans la
 * nuit, l'arbre grandir, le moulin tourner. Menu.mt, porté tel quel.
 *
 * ── Les dix plans ──
 *
 * Menu.initDecor empile dix plans, chacun avec son coefficient de parallaxe :
 *
 *     ciel      —     horizon .25   collines .35   forêt3 .45   forêt2 .52
 *     forêt .9  milieu 1.1   arbre 1.5   herbe 1.8   premier 3.2
 *
 * et moveDecor les décale de `-xm × c` où `xm` suit le pointeur, étiré de trente
 * pour cent au-delà des bords :
 *
 *     xm = borner(0, x × 1,6 − 72, 240)
 *
 * Plus le plan est près, plus il glisse — c'est toute la profondeur de l'écran,
 * et elle ne coûte qu'une multiplication.
 *
 * ── Le ciel EST l'horloge ──
 *
 * Menu.setNight :
 *
 *     sky.gotoAndStop( int(nc*100) + 1 )                    nc = $time.$s / un jour
 *     chaque plan → setPercentColor( max(80 − c×30, 30) × |nc−0,5| × 2, 0x274C76 )
 *
 * Le ciel a cent une images — deux morphs et une forme — et les plans bleuissent
 * d'autant plus qu'ils sont loin. À midi, rien n'est teinté ; à minuit, le fond
 * est presque entièrement bleu nuit.
 *
 * ── Les nuages ──
 *
 * Huit groupes de tailles décroissantes, huit moins i nuages par groupe, qui
 * dérivent avec le vent du jour ($wind, retiré chaque nuit).
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

const SCENE = 240;

// Sous Node (les tests), les modules s'exportent par `module.exports` ; dans le
// navigateur ils se posent sur `window`. On prend ce qui existe.
const enNode = () => (typeof module !== 'undefined' && !!module.exports);

// LES LANGUES (/js/i18n.js). Le titre d'un lieu reste celui de LIEUX (le
// français du fichier, au caractère près) ; on écrit sa traduction
// (minipixiz.lieu.<nom>) au moment de l'afficher. FPI18n est cherché à CHAQUE
// appel ; sans lui (Node), le français.
function T(cle, fr) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr) : fr;
}
const titreDe = (lieu) => T('minipixiz.lieu.' + lieu.nom, lieu.titre);

/**
 * Couper une phrase aux espaces pour qu'aucune ligne ne dépasse `large`.
 *
 * Un mot plus long que la ligne reste entier et déborde : mieux vaut un mot
 * qui dépasse qu'un mot coupé en deux au milieu d'une syllabe.
 */
function couperEnLignes(ctx, texte, large) {
  const mots = String(texte).split(' ');
  const lignes = [];
  let ligne = '';
  for (const mot of mots) {
    const essai = ligne ? ligne + ' ' + mot : mot;
    if (ligne && ctx.measureText(essai).width > large) { lignes.push(ligne); ligne = mot; }
    else ligne = essai;
  }
  if (ligne) lignes.push(ligne);
  return lignes;
}

// La cadence du jeu d'origine : `Timer.wantedFPS`, lu dans le bytecode de
// root.swf — TRENTE-DEUX. Les quarante de l'en-tête du SWF disent à quelle
// fréquence Flash redessine ; `tmod`, lui, ramène tout à une image de 1/32 de
// seconde. La clairière respire au même rythme que le jeu (voir game.js).
const IPS = 32;
const TMOD_LISSAGE = 0.95;            // Timer.tmod_factor
const TMOD_SAUT = 0.5;                // Timer.maxDeltaTime, en secondes
// Les clips du décor, eux, ne passent pas par `tmod` : Flash les joue à la
// cadence de l'en-tête, QUARANTE images par seconde.
const IPS_SWF = 40;
// Les trois clips qui tournent en boucle dans le bassin (extraits à part, voir
// scripts/extract-minipixiz-sprites.js), du dessous au-dessus. La lueur ne
// vit que sur l'image 2 du bassin, quand une fée dort au fond.
const ANIMS_BASSIN = [
  { cle: 'mBassinRides' },
  { cle: 'mBassinFilet' },
  { cle: 'mBassinLueur', lueur: true },
];

// Menu.initDecor — l'ordre d'empilement et le coefficient de parallaxe.
const PLANS = [
  { cle: 'horizon', c: 0.25 },
  { cle: 'collines', c: 0.35 },
  { cle: 'foret3', c: 0.45 },
  { cle: 'foret2', c: 0.52 },
  { cle: 'foret', c: 0.9 },
  { cle: 'milieu', c: 1.1 },
  { cle: 'arbre', c: 1.5 },
  { cle: 'herbe', c: 1.8 },
  { cle: 'premier', c: 3.2 },
];

/*
 * Les lieux, avec le plan qui les accroche et ce qu'ils ouvrent.
 *
 * Les titres sont ceux de `Menu.initTitleBut`, au caractère près — espace de
 * fin comprise, elle décale le centrage de quelques pixels. Et SANS ACCENTS :
 * ce n'est pas une négligence d'époque mais une contrainte de la fonte. La
 * police du bandeau, « Atlantis », est embarquée dans le SWF et ses glyphes
 * accentués sont DÉCLARÉS MAIS VIDES — écrire « Forêt enchantée » y creusait
 * deux trous. Motion-Twin a écrit « Foret enchantee », on écrit pareil.
 */
const LIEUX = [
  { cle: 'mArcEnCiel', plan: 'horizon', nom: 'rainbow', titre: 'Arc en ciel ', va: 'rainbow' },
  { cle: 'mMoulin', plan: 'collines', nom: 'windMill', titre: 'Moulin ', va: 'option' },
  { cle: 'mDonjon', plan: 'collines', nom: 'dungeon', titre: 'Donjon ', va: 'dungeon' },
  { cle: 'mBassin', plan: 'foret', nom: 'fountain', titre: 'Bassin aux fees ', va: 'fountain' },
  { cle: 'mForet', plan: 'foret', nom: 'forest', titre: 'Foret enchantee', va: 'foret' },
  { cle: 'mCabane', plan: 'foret', nom: 'house', titre: 'Cabane de Gromelin', va: 'mission' },
  { cle: 'mArbre', plan: 'milieu', nom: 'tree', titre: 'Arbre creux', va: 'tree' },
  { cle: 'mSac', plan: 'arbre', nom: 'bag', titre: 'Inventaire ', va: 'inventaire' },
  { cle: 'mGrenouille', plan: 'premier', nom: 'frog', titre: 'Ornegon ', va: 'frog' },
];

// mcMenuTitle : un seul champ de texte, Atlantis 32 px, blanc plein, centré sur
// la largeur de la scène, posé tout en haut. Le champ de Flash garde deux
// pixels de gouttière avant la première ligne — d'où le petit décalage.
const TITRE_FONTE = '32px Atlantis, Verdana, Arial, sans-serif';
const TITRE_Y = 2;

const BLEU_NUIT = 0x274C76;
const BLEU_NUAGE = 0x8EB3D7;
const MARGE_SOURIS = 0.3;             // Menu.update : `var ma = 0.3`
const TREMBLE = 8;                    // pixels d'écran : en deçà, un doigt posé n'a pas glissé
const NB_GROUPES_NUAGES = 8;          // Menu.initDecor : `var max = 8`
const TREE_LIMIT = [500, 1000, 2000, 4000, 8000];   // Cs.treeLimit

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const borner = (min, v, max) => Math.max(min, Math.min(v, max));

/**
 * @param {object} o
 *   canvas       le canevas 240 × 240
 *   plateforme   la Plateforme, pour lire la fiche
 *   sprites      le manifeste des dessins
 *   surChoix     (destination) → quand le joueur touche un lieu
 */
class Menu {
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.plateforme = o.plateforme;
    this.sprites = o.sprites;
    this.surChoix = o.surChoix || null;
    // Menu.initMsgIcon — l'enveloppe du courrier, au bord droit. Elle clignote
    // tant que la lettre n'est pas lue, et toucher l'ouvre (surCourrier).
    this.surCourrier = o.surCourrier || null;
    this.courrier = null;
    this.decalCourrier = 0;

    // Au bureau, la souris place le regard dès le premier survol. Au doigt,
    // rien ne bouge tant qu'on ne glisse pas : on ouvre le regard vers la
    // GAUCHE, là où vivent l'arbre et son sac — sans quoi le sac restait
    // invisible tant qu'on ne savait pas qu'il fallait glisser.
    const tactile = typeof window !== 'undefined' && window.matchMedia
      && window.matchMedia('(pointer: coarse)').matches;
    // Le sac pend au pied de l'arbre, tout à gauche du plan (x ≈ 28, parallaxe
    // 1,5) : il faut un regard presque au bord pour l'avoir entier à l'écran.
    this.xm = tactile ? 8 : SCENE / 2;
    this.xmVrai = SCENE / 2;
    this.ymVrai = SCENE / 2;
    this.fee = null;
    this.champ = null;
    this.titre = '';
    this.titresEteints = [];
    this.message = '';
    this.zones = [];
    this.rotationMoulin = 0;
    this.imageDecor = 0;              // l'horloge des clips du décor
    this.nuages = [];
    this.dpr = 1;
    this.nettete = 1;               // pixels physiques par unité de scène (redimensionner)
    this.actif = false;

    this.canvas.addEventListener('click', (ev) => this.clic(ev));
    // Après un toucher, le navigateur rejoue un `mousemove` au même point : ce
    // n'est pas une souris, et le regard n'a pas à y courir.
    this.canvas.addEventListener('mousemove', (ev) => {
      if (this.finToucher && this.maintenant() - this.finToucher < 1000) return;
      this.viser(ev);
    });
    // Au doigt, REGARDER et CHOISIR passent par les mêmes gestes : glisser
    // panorame la clairière (viser), et le navigateur clôt tout de même le
    // toucher par un `click` — qui tomberait sur le lieu venu GLISSER sous le
    // doigt. On mesure donc chaque toucher : ce qui a bougé était un regard.
    //
    // Et tant que le doigt n'a fait que TREMBLER (TREMBLE pixels), le décor ne
    // bouge pas du tout. Il sautait dès le premier pixel jusqu'à l'endroit du
    // doigt : l'arbre creux filait de côté, et le clic ouvrait la forêt ou le
    // bassin arrivés dessous. Passé ce seuil, le regard part d'où il était.
    this.touche = null;
    this.canvas.addEventListener('touchstart', (ev) => {
      const t = ev.touches[0];
      this.finToucher = this.maintenant();
      if (t) this.touche = { x: t.clientX, y: t.clientY, bouge: 0 };
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (ev) => {
      const t = ev.touches[0];
      if (!t) return;
      if (this.touche) {
        this.touche.bouge = Math.max(this.touche.bouge,
          Math.hypot(t.clientX - this.touche.x, t.clientY - this.touche.y));
        if (this.touche.bouge <= TREMBLE) return;
        if (this.touche.xm === undefined) {
          this.touche.xm = this.xm;
          this.touche.prise = t.clientX;
        }
      }
      this.viser(t, this.touche);
    }, { passive: true });
    this.canvas.addEventListener('touchend', () => { this.finToucher = this.maintenant(); }, { passive: true });
    this.redimensionner();
    window.addEventListener('resize', () => this.redimensionner());
  }

  get carte() { return this.plateforme.carte; }

  redimensionner() {
    const parent = this.canvas.parentElement || document.body;
    const dispo = Math.min((parent.clientWidth || SCENE) / SCENE,
      (parent.clientHeight || SCENE) / SCENE);
    const entier = Math.floor(dispo);
    this.echelle = (entier >= 1 && entier / dispo >= 0.8) ? entier : dispo;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    // Les pixels PHYSIQUES de la surface affichee, pas seulement SCENE x dpr :
    // sur bureau (echelle 2-3) l'ancien tampon de 240 etait etire par le
    // navigateur — flou. Les caches de rendre() suivent via poserDensite.
    this.nettete = this.echelle * this.dpr;
    this.canvas.width = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.height = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.style.width = (SCENE * this.echelle) + 'px';
    this.canvas.style.height = (SCENE * this.echelle) + 'px';
    const C = coffre.MinipixizClient;
    if (C && C.poserDensite) C.poserDensite(this.nettete);
  }

  // Cm.getNightCoef : zéro à minuit, un demi à midi.
  coefNuit() {
    const t = this.carte.$time || {};
    let s = nombre(t.$s);
    if (s < 0) s = 0;
    return (s % 86400000) / 86400000;
  }

  vent() { return nombre(this.carte.$wind); }

  /**
   * Menu.initDecor — huit groupes de nuages, de plus en plus petits et de plus
   * en plus lents. Le premier groupe en compte huit, le dernier un seul : c'est
   * ce dégradé de densité qui donne la profondeur du ciel.
   */
  semerNuages(alea) {
    const hasard = alea || Math.random;
    this.nuages = [];
    const max = NB_GROUPES_NUAGES;
    for (let i = 0; i < max; i++) {
      const c = i / max;
      for (let n = 0; n < (max - i); n++) {
        const w = 50 + c * 100;
        this.nuages.push({
          c: c * 0.2,
          w,
          x: hasard() * (SCENE + w) - w,
          y: (170 - c * 40) + (hasard() * 2 - 1) * c * 20,
          image: 1 + Math.floor(hasard() * 3),
          prc: 80 * (1 - c),
        });
      }
    }
  }

  /**
   * Slot.initCursor — LA FÉE DE LA CLAIRIÈRE.
   *
   * Ce n'est pas un décor : c'est un `sp.pe.Cursor`, une vraie fée, la même
   * classe que celle qui se bat en forêt. Elle en hérite tout — le battement
   * d'ailes, l'inclinaison dans les virages, la déformation du vol, ses trois
   * couleurs — et n'en change que deux choses : `flBound = false` (rien ne la
   * retient aux bords) et un `update` réduit à `move()` puis `starFall(0.7)`,
   * la poussière d'étoiles qu'elle sème derrière elle.
   *
   * `Slot.moveCursor` lui donne le pointeur pour cible à chaque image. C'est
   * tout : le reste de son vol, c'est People.move qui le décide, avec la
   * rapidité et l'intelligence de LA fée du joueur.
   */
  poserFee(fs) {
    this.fee = null;
    this.champ = null;
    const F = enNode() ? require('./faerie.js') : coffre.MinipixizFee;
    const Co = enNode() ? require('./combat.js') : coffre.MinipixizCombat;
    if (!fs || !F || !Co) return;
    // La clairière n'a pas de plateau : on lui prête le strict nécessaire —
    // une scène de 240, un hasard, et l'assurance qu'aucun bord ne compte.
    const faux = {
      largeur: SCENE, hauteur: SCENE, margeGauche: 0, margeHaut: 0,
      step: -1, flAide: false,
      hasard: (n) => Math.floor(Math.random() * n),
      rng: Math.random,
      estDans: () => true,
      evenement: () => {},
    };
    const champ = new Co.Champ(faux, {});
    const fi = new F.Fee(fs, null, this.carte);
    const fee = champ.naitreFee(fi);
    if (!fee) return;
    fee.flBound = false;
    fee.x = SCENE * 0.5; fee.y = SCENE * 0.5;
    fee.trg = { x: fee.x, y: fee.y };
    // Slot.initCursor : `cursor.showStatus()`, juste après la naissance. C'est
    // ce qui pose la croix rouge au-dessus d'une fée à bout de forces.
    fee.montrerStatut();
    this.champ = champ;
    this.fee = fee;
  }

  // Menu.moveDecor, une image de jeu.
  avancer(tmod) {
    // sp.pe.Cursor.update : elle vole, elle sème ses étoiles, et elle vise le
    // pointeur — dans cet ordre, celui de Slot.moveCursor.
    if (this.fee) {
      this.fee.bouger(tmod);
      this.fee.etoiles(0.7, tmod);
      this.fee.trg = { x: this.xmVrai, y: this.ymVrai };
      for (const p of this.champ.partList.slice()) p.update(tmod);
    }
    const wc = this.vent();
    for (const n of this.nuages) {
      n.x += n.c * wc * 3 * tmod;
      const m = 100;
      if (n.x > SCENE + m) n.x = -(n.w + m);
    }
    this.rotationMoulin += wc * 2 * tmod;
    this.imageDecor += tmod * IPS_SWF / IPS;
    // MSG BLINK (Menu.update) : la phase avance de 40 par image, modulo 628 —
    // deux π aux centièmes près, le cosinus fait le reste.
    this.decalCourrier = (this.decalCourrier + 40 * tmod) % 628;
  }

  // Le courrier de la session — {list, flView, ouvert}, tenu par la page.
  poserCourrier(c) { this.courrier = c; }

  // Menu.update : le pointeur commande la parallaxe, avec trente pour cent de
  // marge de chaque côté pour qu'on atteigne les bords du décor.
  // Au doigt (`prise`), le regard glisse depuis là où il était, du même pas.
  viser(ev, prise) {
    const r = this.canvas.getBoundingClientRect();
    const x = (ev.clientX - r.left) / this.echelle;
    const y = (ev.clientY - r.top) / this.echelle;
    // Le pointeur BRUT, sans la marge de parallaxe : c'est lui que la fée suit
    // (Slot.moveCursor lit `_xmouse`, pas le regard du décor).
    this.xmVrai = borner(0, x, SCENE);
    this.ymVrai = borner(0, y, SCENE);
    this.xm = prise
      ? borner(0, prise.xm + (ev.clientX - prise.prise) / this.echelle * (1 + 2 * MARGE_SOURIS), SCENE)
      : borner(0, x * (1 + 2 * MARGE_SOURIS) - SCENE * MARGE_SOURIS, SCENE);
    // Menu.initTitleBut : survoler un lieu écrit son nom. Le décor bouge en même
    // temps, donc on relit la zone APRÈS avoir déplacé le regard — sinon le nom
    // désignerait l'endroit qu'on vient de quitter.
    const z = this.lieuA(x, y);
    const titre = z ? titreDe(z.lieu) : '';
    // Menu.removeTitle : le nom qu'on quitte ne disparaît pas d'un coup, il est
    // versé dans `titleFadeList` où son alpha est HALVÉ à chaque image jusqu'à
    // s'éteindre — six images, un souffle.
    if (titre !== this.titre && this.titre) {
      this.titresEteints.push({ texte: this.titre, alpha: 100 });
    }
    this.titre = titre;
  }

  // ── Ce que la fiche dit de chaque lieu (Menu.initElements) ──
  etatLieu(l) {
    const c = this.carte;
    switch (l.nom) {
      case 'bag': {
        const b = nombre(c.$bag);
        return { visible: b > 0, frame: Math.max(1, b) };
      }
      case 'dungeon': {
        const d = c.$dungeon || {};
        return { visible: !!d.$f, frame: nombre(d.$lvl) + 1,
          ouvert: nombre(c.$key) > 0 };
      }
      case 'fountain': {
        /*
         * Menu.initElements — le bassin est le seul lieu à DEUX conditions :
         *
         *     if( $pond.$fs != null ){
         *         if( $current == null ) → on descend, image 2
         *         else                   → mcEnterError, image 2
         *     }else → useHandCursor = false : rien ne se passe
         *
         * Le portage n'avait gardé que la première. On pouvait donc plonger
         * avec sa fée au bras — et la fée gagnée au fond devenait `$current`
         * en écrasant celle qu'on portait. C'est pour ça que la seconde
         * existe, et le panneau du SWF le dit mot pour mot : « Vous ne pouvez
         * pas plonger dans le bassin avec une fée en liberté ! »
         */
        const P = enNode() ? require('./plateforme.js') : coffre.MinipixizPlateforme;
        const p = c.$pond || {};
        const lueur = p.$fs !== null && p.$fs !== undefined;
        const enMain = P ? !!P.feeEnMain(c) : (c.$current !== null && c.$current !== undefined);
        return { visible: true, frame: lueur ? 2 : 1, ouvert: lueur && !enMain, feeEnMain: enMain };
      }
      case 'frog':
        return { visible: !!c.$frog, frame: 1 };
      case 'rainbow':
        return { visible: !!((c.$rainbow || {}).$f), frame: 1 };
      case 'tree': {
        let f = 1;
        for (const seuil of TREE_LIMIT) if (nombre((c.$stat || {}).$treeMax) > seuil) f++;
        return { visible: true, frame: f };
      }
      default:
        return { visible: true, frame: 1 };
    }
  }

  // ── Le rendu ──
  rendre() {
    const C = coffre.MinipixizClient;
    const ctx = this.ctx, s = this.sprites;
    ctx.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
    ctx.clearRect(0, 0, SCENE, SCENE);
    this.zones = [];

    const nc = this.coefNuit();
    const nuit = Math.abs(nc - 0.5) * 2;      // zéro à midi, un à minuit

    // 1. LE CIEL — l'image dit l'heure. `int(nc*100)+1`, de 1 à 101.
    if (s.ciel) {
      const f = borner(1, Math.floor(nc * 100) + 1, 101);
      C.poserRendu(ctx, C.rendre(s.ciel, f, 100), 0, 0);
    }

    // 2. LES NUAGES — au-dessus du ciel, sous tout le reste.
    if (s.nuage) {
      for (const n of this.nuages) {
        const r = C.rendre(s.nuage, n.image, n.w, undefined, null, null, null,
          { prc: Math.round(n.prc / 5) * 5, couleur: BLEU_NUAGE });
        const x = (0 - this.xm) * n.c + n.x;
        ctx.save();
        // modColor(1, -|nc-0.5|×130) : la nuit les efface presque.
        ctx.globalAlpha = borner(0.15, 1 - nuit * 0.5, 1);
        C.poserRendu(ctx, r, x, n.y);
        ctx.restore();
      }
    }

    // 3. LES PLANS, du plus loin au plus près, chacun teinté selon l'heure.
    for (const p of PLANS) {
      const sp = s[p.cle];
      if (!sp) continue;
      // setNight : `max(80 - c*30, 30) × |nc-0,5| × 2`.
      const prc = Math.round(Math.max(80 - p.c * 30, 30) * nuit / 5) * 5;
      const x = -this.xm * p.c;
      C.poserRendu(ctx, C.rendre(sp, sp.etats[0].frame, 100, undefined, null, null, null,
        { prc, couleur: BLEU_NUIT }), x, 0);

      // Les lieux accrochés à ce plan suivent son décalage.
      for (const l of LIEUX) {
        if (l.plan !== p.cle) continue;
        const sl = s[l.cle];
        const ancre = (sp.ancrages || {})[l.nom];
        if (!sl || !ancre) continue;
        const et = this.etatLieu(l);
        if (!et.visible) continue;
        const frame = borner(1, et.frame, sl.etats[sl.etats.length - 1].frame);
        const lx = x + ancre.x, ly = ancre.y;
        const rot = (l.nom === 'windMill') ? { 'w.w': this.rotationMoulin, vif: true } : null;
        // Le plan ne fait pas que poser un lieu : le moulin est réduit à 70 %,
        // et l'arc-en-ciel posé sous un alpha de 30 % — c'est ce voile qui rend
        // ses couleurs si douces. Sans lui, il criait.
        const k = ancre.k || 1;
        if (ancre.alpha !== undefined) {
          ctx.save();
          ctx.globalAlpha = ancre.alpha;
        }
        C.poserRendu(ctx, C.rendre(sl, frame, 100 * k, undefined, null, null, rot,
          { prc, couleur: BLEU_NUIT }), lx, ly);
        if (ancre.alpha !== undefined) ctx.restore();
        // Le bassin s'anime par-dessus son eau : rides et berge, filet d'eau,
        // et la lueur quand une fée dort au fond.
        const enPlus = [];
        if (l.nom === 'fountain') {
          for (const a of ANIMS_BASSIN) {
            const sa = s[a.cle];
            if (!sa || (a.lueur && frame !== 2)) continue;
            const ea = sa.etats[Math.floor(this.imageDecor) % sa.etats.length];
            C.poserRendu(ctx, C.rendre(sa, ea.frame, 100 * k, undefined, null, null, null,
              { prc, couleur: BLEU_NUIT }), lx, ly);
            if (!a.lueur) enPlus.push(...ea.pieces);
          }
        }
        // Sa zone sensible, au même endroit que son dessin.
        const e = sl.etats.find((q) => q.frame === frame) || sl.etats[0];
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const q of e.pieces.concat(enPlus)) {
          x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y);
          x1 = Math.max(x1, q.x + q.w); y1 = Math.max(y1, q.y + q.h);
        }
        this.zones.push({ lieu: l, etat: et,
          x: lx + x0 * k, y: ly + y0 * k, l: (x1 - x0) * k, h: (y1 - y0) * k });
      }

      // La fée partage la couche de l'arbre (DP_TREE) : elle vole devant lui,
      // derrière l'herbe et le premier plan. Ses étoiles la précèdent, comme
      // elles tombent derrière elle. Aucun voile de nuit ne la touche —
      // setNight ne teinte que les plans du décor.
      if (p.cle === 'arbre' && this.fee) {
        C.dessinerPartsSur(ctx, s, this.champ.partList);
        C.dessinerCreatureSur(ctx, s, this.fee);
      }
    }

    // 3 bis. L'ENVELOPPE du courrier (Menu.initMsgIcon) — accrochée au bord
    // droit (msgIcon._x = Cs.mcw), par-dessus les plans. Tant que la lettre
    // n'est pas lue, elle clignote : setPercentColor(50 + cos(decal/100) × 50)
    // vers le blanc. Elle disparaît pendant que la lettre est ouverte.
    const courrier = this.courrier;
    if (courrier && courrier.list && courrier.list.length && !courrier.ouvert
      && s.iconeCourrier) {
      const prc = courrier.flView ? 0
        : Math.round((50 + Math.cos(this.decalCourrier / 100) * 50) / 5) * 5;
      C.poserRendu(ctx, C.rendre(s.iconeCourrier, 1, 100, undefined, null, null, null,
        prc ? { prc, couleur: 0xFFFFFF } : null), SCENE, 0);
      // La zone déborde un peu du dessin (17 × 11 au coin) : c'est un doigt
      // qui vise, pas une souris.
      this.zones.push({ courrier: true, x: SCENE - 24, y: 0, l: 24, h: 18 });
    }

    // 4. Le titre du lieu visé, et le bandeau d'information.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = TITRE_FONTE;
    for (let i = this.titresEteints.length - 1; i >= 0; i--) {
      const t = this.titresEteints[i];
      t.alpha *= 0.5;
      if (t.alpha < 2) { this.titresEteints.splice(i, 1); continue; }
      ctx.fillStyle = 'rgba(255,255,255,' + (t.alpha / 100) + ')';
      ctx.fillText(t.texte, SCENE / 2, TITRE_Y);
    }
    if (this.titre) {
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.titre, SCENE / 2, TITRE_Y);
    }
    ctx.font = 'bold 11px Verdana, Arial, sans-serif';
    // Sur un écran tactile il n'y a pas de survol : on dit comment se promener.
    if (!this.message && !this.titre) {
      ctx.font = '9px Verdana, Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillText(T('minipixiz.menu.consigne', 'glissez pour regarder autour · touchez un lieu pour y aller'),
        SCENE / 2, SCENE - 14);
    }
    if (this.message) {
      ctx.font = 'bold 9px Verdana, Arial, sans-serif';
      // La scène ne fait que 240 pixels de large : une phrase entière y
      // dépasse des deux côtés. On la coupe aux mots et on empile les lignes
      // vers le haut, la dernière restant à sa place habituelle.
      const lignes = couperEnLignes(ctx, this.message, SCENE - 16);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10,25,40,.85)';
      ctx.fillStyle = '#e8f0ff';
      for (let i = 0; i < lignes.length; i++) {
        const y = SCENE - 22 - (lignes.length - 1 - i) * 11;
        ctx.strokeText(lignes[i], SCENE / 2, y);
        ctx.fillText(lignes[i], SCENE / 2, y);
      }
    }
  }

  clic(ev) {
    // Le clic qui referme un GLISSEMENT n'est pas un choix : le décor a
    // défilé sous le doigt, et l'endroit relâché n'est pas celui qu'on a
    // touché. Huit pixels laissent passer le tremblé d'un vrai tap.
    const touche = this.touche;
    this.touche = null;
    if (touche && touche.bouge > TREMBLE) return;
    // Et au retour d'un autre écran (le sac, une partie), un court silence :
    // le tap qui a fermé là-bas ne doit pas choisir ici.
    if (this.garde && this.maintenant() < this.garde) return;
    // Un mot dit (« impossible de plonger… ») ne survit pas au geste suivant :
    // le clic l'efface, et ce qu'il choisit en dira peut-être un autre.
    this.message = '';
    const r = this.canvas.getBoundingClientRect();
    // Au doigt, c'est l'endroit où il s'est POSÉ qui compte.
    const x = ((touche ? touche.x : ev.clientX) - r.left) / this.echelle;
    const y = ((touche ? touche.y : ev.clientY) - r.top) / this.echelle;
    // L'iris de la prochaine transition s'ouvrira d'ici (Manager.fadeSlot).
    this.dernierClic = { x, y };
    // Le plus proche du joueur d'abord : les zones sont posées du fond vers
    // l'avant, on cherche donc à l'envers.
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h) {
        // L'enveloppe passe avant les lieux : elle est posée par-dessus.
        if (z.courrier) {
          if (this.surCourrier) this.surCourrier();
          return;
        }
        this.titre = titreDe(z.lieu);
        if (this.surChoix) this.surChoix(z.lieu, z.etat);
        return;
      }
    }
  }

  // Quel lieu se trouve sous un point ? Utile aux vérifications automatisées.
  // L'enveloppe du courrier n'est pas un lieu : elle n'a pas de titre à écrire.
  lieuA(x, y) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (z.lieu && x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h) return z;
    }
    return null;
  }

  dire(message) { this.message = message || ''; }

  maintenant() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  // Ignorer les clics un instant — le temps qu'un doigt qui vient de fermer
  // un écran au même endroit ne retombe pas sur la clairière.
  garder(ms) { this.garde = this.maintenant() + (ms || 400); }

  demarrer(alea) {
    this.garder(400);
    // On revient d'ailleurs (une partie, la forêt, le bassin) : le mot de
    // tout à l'heure n'a plus lieu d'être.
    this.message = '';
    if (!this.nuages.length) this.semerNuages(alea);
    // On mesure à l'ouverture : tant que le panneau est caché, il n'a pas de
    // taille, et le canevas resterait à l'échelle un.
    this.redimensionner();
    this.actif = true;
    if (this.raf) return;
    let dernier = 0;
    if (this.tmod === undefined) this.tmod = 1;   // Timer.calc_tmod part à 1
    const boucle = (t) => {
      this.raf = requestAnimationFrame(boucle);
      if (!this.actif) return;
      const dt = dernier ? (t - dernier) / 1000 : 0;
      dernier = t;
      // Timer.update : la moyenne glissante, et l'image trop longue perdue.
      if (dt > 0 && dt < TMOD_SAUT) {
        this.tmod = this.tmod * TMOD_LISSAGE + (1 - TMOD_LISSAGE) * dt * IPS;
      }
      this.avancer(this.tmod);
      this.rendre();
      // La clairière aussi s'ouvre dans l'iris du jeu.
      if (this.iris && !this.iris.dessiner(this.ctx, this.tmod)) this.iris = null;
    };
    this.raf = requestAnimationFrame(boucle);
  }

  arreter() { this.actif = false; }
}

const API = { Menu, PLANS, LIEUX, TREE_LIMIT, BLEU_NUIT, BLEU_NUAGE, MARGE_SOURIS, couperEnLignes };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizMenu = API;

})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Minipixiz (miniTroll) — les trois autres lieux.
 *
 * Traduction de base/Dungeon.mt, base/Tree.mt et base/Rainbow.mt.
 *
 * Le même puzzle, trois fois, avec à chaque fois une seule règle en plus — et
 * cette règle change tout :
 *
 *   LE DONJON      le sol MONTE. Toutes les deux cent cinquante images, la
 *                  grille remonte d'une ligne et l'aire de jeu rétrécit d'autant.
 *                  Dix niveaux d'affilée, une clé à l'entrée, un diamant au bout.
 *
 *   L'ARBRE CREUX  pas de fin. On joue pour le score, la chute accélère toute
 *                  seule, et chaque palier ajoute une couleur ET un
 *                  multiplicateur. Le record va dans la fiche.
 *
 *   L'ARC-EN-CIEL  une roue tombe de cent à zéro, un cran et demi par pièce.
 *                  Tenir quatre-vingt-sept pièces sans déborder, et l'objet est
 *                  à vous. Huit couleurs d'entrée de jeu, grille vide.
 *
 * Chacun se pose autour d'une partie (engine.js) et d'un champ (combat.js) : la
 * fée vole et lance ses sorts dans les trois, exactement comme en forêt.
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

const sousNode = (typeof module !== 'undefined' && module.exports);
const E = sousNode ? require('./engine.js') : coffre.MinipixizEngine;
const C = sousNode ? require('./combat.js') : coffre.MinipixizCombat;
const F = sousNode ? require('./faerie.js') : coffre.MinipixizFee;
// La plateforme se résout TARD. Sous Node, un require en tête suffirait ; dans
// la page, plateforme.js est chargé APRÈS lieux.js, et la capture immédiate ne
// ramenait qu'un `undefined` figé. Le seul appel (P.ramasser, le lot de
// l'arc-en-ciel) levait donc une exception à chaque image de la sortie — sous
// Node tout allait bien, ce qui a longtemps caché la panne.
const P = () => (sousNode ? require('./plateforme.js') : coffre.MinipixizPlateforme);

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// ── Le tronc commun (base/Aventure) ───────────────────────────────────────
//
// Un lieu monte une partie, y installe le champ, et fait avancer les deux. Ce
// qui le distingue tient dans `options()`, `niveauDeDepart()` et `update()`.
class Lieu {
  constructor(o) {
    const opts = o || {};
    this.carte = opts.carte;
    this.fee = opts.fee || null;          // la fiche de la fée qu'on emmène
    this.surEvenement = opts.surEvenement || null;
    this.graine = opts.graine === undefined ? 1 : opts.graine;
    this.level = 0;
    this.fini = false;
    this.gagne = false;
    // La réserve se refait à chaque NIVEAU, et `commencer()` est justement ce
    // que chaque niveau rappelle : c'est donc là qu'elle vit (écart assumé,
    // voir le manifeste en tête de test/minipixizMana.test.js).
    this.commencer();
  }

  evenement(nom, d) { if (this.surEvenement) this.surEvenement(nom, d); }

  annonce(nom, d) {
    if (nom === 'finPartie') this.surFinDePartie(d);
    if (nom === 'score') this.surScore(d);
    if (nom === 'nouveauTour') this.surNouveauTour();
    this.evenement(nom, d);
  }

  options() { return {}; }
  niveauDeDepart() { return undefined; }   // undefined = le moteur génère
  emmeneLaFee() { return true; }
  // Les pièces à venir se lisent d'ordinaire dans le cadre du portrait, donc
  // seulement en aventure ; l'arbre creux, lui, a sa propre colonne.
  get colonneSuivantes() { return null; }
  // La PEAU de l'interface. Le cadre du portrait, le cœur et la goutte de mana
  // ont chacun trois habits, et le lieu choisit — la forêt garde le premier, le
  // donjon prend la pierre, l'arc-en-ciel les nuages. Les deux qui changent de
  // peau glissent aussi dix pixels sous le portrait.
  get peau() { return 1; }
  get margeFace() { return this.peau > 1 ? 10 : 0; }

  commencer() {
    // ── ÉCART ASSUMÉ : LA RÉSERVE REPART PLEINE À CHAQUE NIVEAU ──
    //
    // base/Aventure.new ne la remplit qu'à l'ENTRÉE du lieu : les dix niveaux
    // d'un donjon s'enchaînent dans la même base (`level += 1`, `initStep(2)`,
    // puis `game.kill(); initStep(0)`) et ne repassent jamais par le
    // constructeur. Le parc en décide autrement — voir le manifeste en tête de
    // test/minipixizMana.test.js, qui porte le relevé du fichier d'origine ET
    // la raison de s'en écarter. `commencer()` est ce que chaque niveau
    // rappelle : la recharge y couvre donc l'entrée comme les suivants, en un
    // seul endroit.
    //
    // AVANT le champ : la fée du plateau lit `fs.$mana` à sa naissance
    // (Faerie.setInfo → setMana), et la remplir après la laisserait à sec.
    if (this.fee) new F.Fee(this.fee, null, this.carte).rechargerMana();
    this.jeu = new E.Jeu(Object.assign({
      graine: this.graine,
      niveau: this.level,
      onEvent: (n, d) => this.annonce(n, d),
      grille: this.niveauDeDepart(),
    }, this.options()));
    // base/Aventure.initFaerie : elle n'est du voyage que si elle tient debout —
    // et si le lieu l'emmène. L'arbre creux, lui, se joue seul.
    const prete = this.emmeneLaFee() && this.fee
      && new F.Fee(this.fee, null, this.carte).preteAuCombat();
    this.champ = new C.Champ(this.jeu, {
      fee: prete ? new F.Fee(this.fee, null, this.carte) : null,
      surEvenement: (n, d) => this.evenement(n, d),
    });
    this.fi = this.champ.faerieList[0] ? this.champ.faerieList[0].fi : null;
    this.jeu.entree = this.jeu.entree;
  }

  update(tmod) {
    if (this.fini) return;
    this.jeu.update(tmod);
  }

  surScore() {}
  surNouveauTour() {}

  surFinDePartie(d) {
    this.fini = true;
    this.gagne = !!d.gagne;
  }

  // Le gain d'expérience de la fée, quand elle est là et vivante.
  donnerExp(n) {
    const f = this.champ.faerieList[0];
    if (f && !f.flDeath) f.fi.incExp(n);
  }

  etat() {
    return { niveau: this.level, fini: this.fini, gagne: this.gagne, score: this.jeu.score };
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  base/Dungeon.mt — le donjon
// ══════════════════════════════════════════════════════════════════════════
//
// Dix niveaux d'affilée, sans reprendre son souffle. Le sol monte, l'aire
// rétrécit, et la seule sortie est de vider chaque niveau avant d'être écrasé.
//
// Le RANG du donjon ($dungeon.$lvl, de 0 à 4) dit sa difficulté et le diamant
// qu'on en rapporte. Le rang 5 n'existe pas : au bout du cinquième, le compteur
// revient à zéro et `$loop` monte — on recommence, avec une couleur de plus.
const DONJON_NIVEAUX = 10;

class Donjon extends Lieu {
  get cadre() { return 'cadreDonjon'; }
  // base/Dungeon.initFaerieInterface : la pierre.
  get peau() { return 2; }

  constructor(o) {
    const c = (o || {}).carte;
    // Une clé à l'entrée, et elle est prise TOUT DE SUITE : abandonner ne la
    // rend pas.
    if (c) c.$key = Math.max(0, Math.min(nombre(c.$key) - 1, 9));
    super(o);
    if (c) c.$stat.$game[2] = nombre(c.$stat.$game[2]) + 1;
  }

  options() {
    const d = (this.carte && this.carte.$dungeon) || {};
    this.difficulte = nombre(d.$lvl);
    return {
      largeur: 132,
      hauteur: 240,
      couleurs: 3 + nombre(d.$loop),
      vitesse: 0.03 + this.level * 0.001,
    };
  }

  commencer() {
    super.commencer();
    // Le cycle de l'ascenseur. Le dernier niveau laisse deux fois plus de
    // temps : c'est celui où il y a des démons.
    this.heightCycle = (this.level < 9) ? 250 : 500;
    this.heightTimer = this.heightCycle * 0.5;
    this.wSpeed = 0;
    this.rotations = [0, 0, 0, 0, 0, 0];   // ws.r0..r2 puis wsb.r0..r2
    if (this.level === 9) {
      for (let i = 0; i < 2; i++) {
        this.champ.naitreImpy(this.difficulte, this.jeu.largeur * 0.5, this.jeu.hauteur * 0.5);
      }
    }
  }

  /**
   * base/Dungeon.getLevel — la pile de départ.
   *
   * Une dalle de PIERRE en surface, et sous elle des billes toutes marquées :
   * perle si la difficulté tombe sur une demie basse, armure sinon. On ne casse
   * donc jamais un groupe du premier coup — il faut d'abord user la couche.
   */
  niveauDeDepart() {
    const d = (this.carte && this.carte.$dungeon) || {};
    const dif = this.level * (0.3 + nombre(d.$lvl) * 0.1);
    const special = (dif % 1 > 0.5) ? 2 : 1;
    let h = Math.floor(dif) + 2;
    if (this.level === 9) h--;

    const xMax = Math.floor((132 - E.MARGE_GAUCHE) / E.TS);
    const yMax = Math.floor((240 - E.MARGE_HAUT) / E.TS);
    const g = [];
    for (let x = 0; x < xMax; x++) {
      g[x] = new Array(yMax).fill(null);
      for (let y = yMax - h; y < yMax; y++) {
        g[x][y] = (y === yMax - h) ? { et: E.E.PIERRE, n: 2 } : { et: E.E.JETON, n: special };
      }
    }
    return g;
  }

  update(tmod) {
    if (this.fini) return;
    if (this.jeu.step === E.ETAPE.JEU) this.heightTimer -= tmod;
    // La roue prend de la vitesse dès que le compte est écoulé, puis retombe.
    // C'est elle qu'on entend monter avant que le sol ne bouge.
    if (this.heightTimer < 0) this.wSpeed += 1 * tmod;
    if (this.wSpeed > 0.1) {
      this.wSpeed *= Math.pow(0.95, tmod);
      // Les six roues, chacune à son rapport. Celles de devant tournent plus
      // vite que le treuil, celles du fond à contresens : c'est ce désaccord
      // qui donne l'impression d'un mécanisme, et non d'un décor qui pivote.
      const r = this.rotations;
      r[0] += this.wSpeed; r[1] += this.wSpeed * 2; r[2] -= this.wSpeed * 2;
      r[3] -= this.wSpeed * 0.66; r[4] -= this.wSpeed * 1.25; r[5] += this.wSpeed * 2;
    }
    super.update(tmod);
  }

  /**
   * L'ASCENSEUR. Quand la roue a assez tourné, tout ce qui est sur la grille
   * remonte d'une ligne et la grille perd sa dernière : le plafond ne bouge
   * pas, c'est le plancher qui monte. On finit par ne plus avoir la place de
   * poser une pièce.
   */
  surNouveauTour() {
    if (!(this.heightTimer <= 0 && this.wSpeed > 8)) return;
    this.heightTimer = this.heightCycle;
    const jeu = this.jeu;
    for (let x = 0; x < jeu.xMax; x++) {
      for (let y = 0; y < jeu.yMax; y++) {
        const e = jeu.grille[x][y];
        if (!e) continue;
        jeu.retirerDeLaGrille(e);
        e.py--;
        jeu.insererDansGrille(e);
      }
    }
    jeu.yMax--;
    this.evenement('ascenseur', { yMax: jeu.yMax });
  }

  // Un niveau vidé n'arrête pas la partie : il en ouvre un autre, sur la même
  // fée et le même souffle.
  surFinDePartie(d) {
    if (!d.gagne) { this.fini = true; this.gagne = false; return; }
    if (this.level >= DONJON_NIVEAUX - 1) {
      this.donnerExp(100 * this.difficulte);
      this.gagnerLeDonjon();
      this.fini = true;
      this.gagne = true;
      return;
    }
    this.level++;
    this.donnerExp(this.level * (this.difficulte + 1));
    // On rejoue, en gardant la fée telle qu'elle est sortie du niveau.
    const fee = this.champ.faerieList[0];
    this.fee = fee ? fee.fi.fs : this.fee;
    this.graine = this.graine + 1;
    this.commencer();
    // L'annonce part une fois la partie neuve EN PLACE : le client s'y
    // raccroche en la recevant. Émise avant commencer(), elle lui faisait
    // reprendre le moteur du niveau fini — l'écran restait figé sur la
    // grille vide pendant que la suite se jouait en aveugle, sans retour
    // possible à la clairière.
    this.evenement('niveauDonjon', { niveau: this.level });
  }

  /**
   * Cm.winDungeon — ce que le donjon change dans la fiche.
   *
   * Le deuxième rang libère Ornegon, le cinquième fait apparaître un
   * arc-en-ciel et relance la boucle. Le diamant n'est donné qu'au PREMIER
   * tour : les suivants ne rapportent plus que le plaisir.
   *
   * ── ÉCART ASSUMÉ : LE CINQUIÈME DIAMANT ──
   *
   * « Le bug du cinquième donjon », jamais corrigé à l'époque : le fichier
   * d'origine ne donnait JAMAIS le cinquième diamant. Cm.winDungeon, dans
   * l'ordre :
   *
   *     if( card.$dungeon.$lvl==4 ){ … card.$dungeon.$loop++; }          (1)
   *     if( card.$dungeon.$loop==0 ) giveItem("$diam_"+card.$dungeon.$lvl) (2)
   *     card.$dungeon.$lvl = (card.$dungeon.$lvl+1)%5;                     (3)
   *     card.$diam = int(Math.max(card.$diam,card.$dungeon.$lvl))          (4)
   *
   * Au rang 4, (1) passe $loop à 1 AVANT que (2) ne le teste : pas de
   * $diam_4. Puis (3) ramène le rang à zéro et (4) laisse $diam à quatre : la
   * cinquième alvéole de l'inventaire (Inventory.initExtraDisplay en dessine
   * cinq) ne se remplit jamais — alors que le diamant qui tombe à l'écran est
   * bien le cinquième (Dungeon.initStep(21) : `gotoAndStop(difficulty+1)`) et
   * que son picto existe (bmp/titems/GIF/diam/diam5.gif). On lit donc le tour
   * et le rang AVANT de les faire tourner, et $diam compte les rangs vaincus :
   * cinq au bout du cinquième. Les rangs 0 à 3 ne changent pas d'un cheveu.
   */
  gagnerLeDonjon() {
    const c = this.carte;
    if (!c) return null;
    const d = c.$dungeon;
    // Le rang joué et le tour EN COURS, figés ici : c'est à eux que se mesure
    // la récompense, pas à ce qu'ils deviennent trois lignes plus bas.
    const rang = nombre(d.$lvl);
    const premierTour = nombre(d.$loop) === 0;
    const gains = { diamant: null, ornegon: false, arcEnCiel: false };
    if (rang === 4) {
      if (c.$rainbow.$day === null || c.$rainbow.$day === undefined) {
        c.$rainbow.$day = 0;
        c.$rainbow.$f = true;
        c.$rainbow.$it = (sousNode ? require('./nuit.js') : coffre.MinipixizNuit)
          .objetArcEnCiel(c, (n) => Math.floor(this.jeu.rng() * n));
        gains.arcEnCiel = true;
      }
      d.$loop = nombre(d.$loop) + 1;
    }
    if (rang === 2 && !c.$frog) { c.$frog = true; gains.ornegon = true; }
    if (premierTour) gains.diamant = rang;

    d.$lvl = (rang + 1) % 5;
    d.$f = false;
    d.$day = nombre(c.$time.$d);
    // Le compte des rangs vaincus — et non le rang suivant, qui retombe à zéro
    // après le cinquième.
    c.$diam = Math.max(nombre(c.$diam), rang + 1);
    this.evenement('donjonGagne', gains);
    return gains;
  }

  etat() {
    return Object.assign(super.etat(), {
      rang: this.difficulte,
      sur: DONJON_NIVEAUX,
      // `treuil`, et surtout PAS `roue` : l'arc-en-ciel appelle `roue` le
      // remplissage de SA roue de loterie, en pour-cent, et l'entête du lieu se
      // sert de ce champ pour décider s'il doit dessiner le lot. Le donjon, qui
      // rendait ici la vitesse de son treuil, faisait donc apparaître la grande
      // roue en bois de l'arc-en-ciel par-dessus le panneau de pierre — le
      // disque brun de la capture.
      treuil: this.wSpeed,
      montee: Math.max(0, this.heightTimer),
      lignes: this.jeu.yMax,
      // `elevator._y = game.getY(game.yMax)` : le plancher est à la première
      // ligne PERDUE, pas à la dernière jouable.
      ascenseur: this.jeu.posY(this.jeu.yMax),
      rotations: this.rotations,
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  base/Tree.mt — l'arbre creux
// ══════════════════════════════════════════════════════════════════════════
//
// Le mode sans fin : on joue pour le score, et le score seul. Un escargot monte
// le long du tronc pour dire où en est le chronomètre ; à chaque tour complet
// la chute accélère, et de temps en temps le jeu ajoute une couleur ET un
// multiplicateur d'un coup — ce qui rend la partie plus dure et plus rentable
// en même temps.
const ARBRE_TEMPS = 1000;                    // TIME_LIMIT
const ARBRE_VITESSES = [0.15, 0.35, 0.5];    // SPEED_LIMIT, par nombre de couleurs
const ARBRE_VALEURS = [1, 5, 7, 8, 9, 10];   // VALUE_LIMIT, par rang de maillon
/*
 * L'ARBRE CREUX RACCOURCI — une option du moulin, née de la proposition d'un
 * joueur : un arbre deux fois plus court à score comparable. L'escargot fait
 * son tour deux fois plus vite, et chaque maillon vaut le double. Les paliers
 * de vitesse ne bougent pas. Seule la page passe `reglages`, quand le joueur a
 * coché l'option. Elle se classe au même tableau : son jeton dit « mode 1 »,
 * et le serveur la rejoue avec ces réglages-ci (antitricheLight, reglagesArbre).
 * Sans option, le jeu et le serveur gardent les valeurs du SWF ci-dessus.
 */
const ARBRE_RACCOURCI = { temps: 500, valeurs: [2, 10, 14, 16, 18, 20] };
const FRUIT_ELASTIQUE = 40;                  // au-delà, l'élastique rappelle le fruit
const FRICT = 0.95;                          // Cs.frict, le frottement de tout ce qui vole

class Arbre extends Lieu {
  get cadre() { return 'cadreArbre'; }

  // base/Tree.initGame n'appelle PAS initFaerie : l'arbre creux est le seul
  // lieu où l'on joue sans fée. Pas de sorts, pas de démons, pas de portrait —
  // le tronc, l'escargot et le score.
  emmeneLaFee() { return false; }

  /**
   * base/Tree.initNextPiece — l'arbre montre TOUJOURS trois pièces à venir.
   *
   * Il se sert d'un `inter.Face` dont `supaMorph()` efface le cadre pour ne
   * garder que la colonne, agrandie d'un cinquième (`height*1.2` = 84) et posée
   * en (132+4+68, 4+4). C'est le seul mode où la fée n'a pas son mot à dire :
   * ici on voit venir, quelle que soit sa concentration — et pour cause, elle
   * n'est pas du voyage.
   */
  get colonneSuivantes() {
    return { x: 204, y: 8, echelle: 0.84, image: 4, nombre: 3 };
  }

  constructor(o) {
    super(o);
    const c = (o || {}).carte;
    if (c) c.$stat.$game[4] = nombre(c.$stat.$game[4]) + 1;
    const r = (o || {}).reglages || {};
    this.tempsTour = r.temps || ARBRE_TEMPS;
    this.valeurs = r.valeurs || ARBRE_VALEURS;
  }

  options() {
    return {
      // L'aire est décalée à droite : la colonne de gauche porte le tronc et
      // l'escargot.
      margeGauche: 48,
      largeur: 196,
      hauteur: 240,
      vitesse: 0.03,
      monteeAuto: false,
      grille: null,
      // base/Tree.onNewTurn n'appelle PAS updatecolorList : ici une couleur ne
      // sort jamais du tirage, et vider la grille ne gagne rien. Il n'y a rien
      // à gagner — on joue jusqu'à déborder.
      couleursSeVident: false,
    };
  }

  commencer() {
    super.commencer();
    this.timer = 0;
    this.multi = 1;
    this.score = 0;
    this.fruits = [];
    this.blinder();
  }

  /**
   * base/Tree.multiUp — un fruit de plus pend du haut de l'écran.
   *
   * Ils ne sont pas posés : ils TOMBENT depuis y = −60, et un élastique les
   * rappelle dès qu'ils s'éloignent de plus de quarante pixels de leur point
   * d'accroche. Le dernier de la grappe pend à −60, les autres sont tirés vers
   * −240, si bien que la grappe s'étire vers le haut à mesure qu'elle grandit.
   */
  ajouterFruit() {
    this.fruits.push({
      x: 20 + (this.jeu.hasard(1e6) / 1e6) * 10, y: -60,
      vitx: 0, vity: 0, vitr: 0, rot: ((this.jeu.hasard(1e6) / 1e6) * 2 - 1) * 90,
      image: Math.min(this.multi, 4),
    });
  }

  bougerFruits(tmod) {
    const f = this.fruits || [];
    for (let i = 0; i < f.length; i++) {
      const p = f[i];
      const at = (i < f.length - 1) ? { x: 22, y: -240 } : { x: 22, y: -60 };
      const dx = at.x - p.x, dy = at.y - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > FRUIT_ELASTIQUE) {
        const c = (dist - FRUIT_ELASTIQUE) / FRUIT_ELASTIQUE;
        const a = Math.atan2(dy, dx);
        p.vitx += Math.cos(a) * c;
        p.vity += Math.sin(a) * c;
      }
      // Le fruit se redresse : sa rotation le freine d'autant plus qu'il penche.
      p.vitr -= Math.max(-0.5, Math.min(p.rot * 0.05, 0.5)) * tmod;
      p.vity += tmod;                  // flGrav, weight = 1
      p.vitx *= FRICT; p.vity *= FRICT; p.vitr *= FRICT;
      p.x += p.vitx * tmod;
      p.y += p.vity * tmod;
      p.rot += p.vitr * tmod;
    }
  }

  /**
   * base/Tree.newPieceListElement — une bille sur huit porte une armure.
   *
   * On repasse sur la réserve après coup : le moteur ne sait pas faire cette
   * retouche, et c'est plus honnête que de lui apprendre une règle qui n'est
   * vraie qu'ici.
   */
  blinder() {
    for (const forme of this.jeu.nextList) {
      for (const o of forme) {
        if (o.e.et !== E.E.JETON || o.e.special !== 0) continue;
        if (this.jeu.hasard(8) === 0) o.e.setSpecial(E.SPECIAL.ARMURE);
      }
    }
  }

  update(tmod) {
    if (this.fini) return;
    const jeu = this.jeu;
    if (jeu.step === E.ETAPE.JEU) {
      this.timer += tmod;
      if (this.timer > this.tempsTour) {
        this.timer -= this.tempsTour;
        jeu.pSpeed += 0.05;
        // Le palier : quand la chute dépasse la limite de son nombre de
        // couleurs, on gagne un multiplicateur, une couleur, et la vitesse
        // repart d'en bas. C'est le seul répit du mode.
        const lim = ARBRE_VITESSES[jeu.colorList.length - 3];
        if (lim !== undefined && jeu.pSpeed > lim && jeu.colorList.length < 6) {
          this.multi++;
          this.ajouterFruit();
          jeu.colorList.push(jeu.colorList.length);
          jeu.pSpeed = jeu.colorList.length * 0.01;
          jeu.viderReserve();
          this.blinder();
          this.evenement('multiplicateur', { multi: this.multi, couleurs: jeu.colorList.length });
        }
      }
    }
    this.bougerFruits(tmod);
    const avant = jeu.nextList.length;
    super.update(tmod);
    if (jeu.nextList.length > avant) this.blinder();
  }

  /**
   * base/Tree.onFallStats — le score de l'arbre.
   *
   * Un maillon de rang n vaut VALUE_LIMIT[n] par bille, et non n+1 comme en
   * forêt : la cinquième réaction en chaîne rapporte dix fois la première. Tout
   * le mode tient dans cet écart — on ne joue pas pour poser des pièces, on
   * joue pour déclencher des cascades.
   */
  surScore(d) {
    let somme = 0;
    const liste = d.liste || [];
    for (let i = 0; i < liste.length; i++) {
      somme += liste[i] * this.valeurs[Math.min(i, 5)] * this.multi;
    }
    this.score += somme;
    this.evenement('scoreArbre', { gagne: somme, score: this.score, multi: this.multi });
  }

  // Le record entre dans la fiche : c'est la seule trace que l'arbre laisse.
  surFinDePartie(d) {
    super.surFinDePartie(d);
    if (!this.carte) return;
    if (this.score > nombre(this.carte.$stat.$treeMax)) {
      this.carte.$stat.$treeMax = this.score;
      this.evenement('record', { score: this.score });
    }
  }

  // L'escargot : sa hauteur DIT le chronomètre. Il grimpe de 240 à 20.
  hauteurEscargot() { return 240 - (this.timer / this.tempsTour) * 220; }

  etat() {
    return Object.assign(super.etat(), {
      score: this.score, multi: this.multi,
      escargot: this.hauteurEscargot(),
      fruits: this.fruits || [],
      couleurs: this.jeu.colorList.length,
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  base/Rainbow.mt — l'arc-en-ciel
// ══════════════════════════════════════════════════════════════════════════
//
// Le seul mode qu'on ne gagne pas en jouant bien : on le gagne en TENANT. Une
// roue de cent crans perd un cran et demi à chaque pièce posée ; il faut donc
// en poser quatre-vingt-sept sans déborder. Et pour compliquer, les huit
// couleurs sont là d'entrée.
const ROUE_DEPART = 100;
const ROUE_PAS = 1.15;

/*
 * La SORTIE de l'arc-en-ciel — base/Rainbow.initStep(21 → 23).
 *
 * Le portage s'arrêtait à la roue vide : la partie gelait, l'objet était
 * empoché, et plus rien n'arrivait. Il fallait recharger la page. Manquaient
 * les trois temps que le jeu joue avant de rendre la clairière :
 *
 *   21  une pause, puis la ROUE glisse vers la droite en accélérant jusqu'à
 *       sortir de l'écran ;
 *   22  l'objet est pris, l'arc-en-ciel s'efface du ciel, et une vague de
 *       lumière BALAIE le plateau en diagonale, effaçant les billes sur son
 *       passage ;
 *   23  le lot MONTE du bas de l'écran, freine, et quand il s'immobilise la
 *       partie se ferme (tryToClose).
 *
 * Les valeurs sont celles de l'original. Le trajet de la roue est le seul
 * chiffre qui regarde la mise en page : elle part de ROUE_LOT.x (146) et
 * s'en va quand elle a passé le bord droit de la scène (240).
 */
const SORTIE_PAUSE = 20;        // dTimer
const SORTIE_ROUE_V = 0.5;      // intWheelSpeed, ×1,1 par image
const SORTIE_ROUE_COURSE = 94;  // 240 − 146 : de sa place au bord droit
const SORTIE_BALAI = 5;         // dTimer += 5×tmod
const SORTIE_BALAI_PENTE = 1.1; // e.x + e.y×1,1 < dTimer
const PRIX_VY = -5.5;
const PRIX_FREIN = 0.97;
const PRIX_ARRET = -0.1;
const PRIX_ECHELLE = 20;

class ArcEnCiel extends Lieu {
  get cadre() { return 'cadreArcEnCiel'; }
  // base/Rainbow.initFaerieInterface : les nuages.
  get peau() { return 3; }

  constructor(o) {
    super(o);
    const c = (o || {}).carte;
    if (c) c.$stat.$game[3] = nombre(c.$stat.$game[3]) + 1;
  }

  options() {
    return {
      largeur: 132,
      hauteur: 226,
      couleurs: 8,
      grille: null,
      // Comme l'arbre : la grille de départ est vide, et la vider ne gagne
      // rien. Ce qui compte, c'est la roue.
      couleursSeVident: false,
      vitesse: 0.03 + this.level * 0.001,
    };
  }

  commencer() {
    super.commencer();
    this.roue = ROUE_DEPART;
    this.prix = (this.carte && this.carte.$rainbow) ? this.carte.$rainbow.$it : null;
    this.recolte = false;
    this.sortie = null;
  }

  surNouveauTour() {
    if (this.recolte) return;
    this.roue = Math.max(0, this.roue - ROUE_PAS);
    this.evenement('roue', { roue: this.roue });
    if (this.roue > 0) return;
    // Le compte est bon. Le puzzle s'arrête — mais l'objet n'est pas encore
    // pris : c'est l'étape 22 qui l'empoche, après la sortie de la roue.
    this.jeu.step = E.ETAPE.FIGE;
    this.jeu.piece = null;
    this.recolte = true;
    this.donnerExp(100);
    this.sortie = { etape: 21, timer: SORTIE_PAUSE, vitesse: SORTIE_ROUE_V, roueX: 0 };
    this.evenement('roueVide', {});
  }

  // La partie gèle à l'étape 21, mais le monde continue : la fée vole, les
  // particules retombent. C'est `super.update` qui les fait vivre.
  update(tmod) {
    if (this.fini) return;
    super.update(tmod);
    if (this.sortie) this.avancerSortie(tmod);
  }

  /**
   * base/Rainbow.update, cases 21 à 23 — les trois temps de la sortie.
   */
  avancerSortie(tmod) {
    const s = this.sortie;

    // 21 — la roue s'en va par la droite, de plus en plus vite.
    if (s.etape === 21) {
      if (s.timer > 0) { s.timer -= tmod; return; }
      s.vitesse *= Math.pow(1.1, tmod);
      s.roueX += s.vitesse * tmod;
      if (s.roueX <= SORTIE_ROUE_COURSE) return;
      // 22 — on empoche, et l'arc-en-ciel s'efface du ciel.
      this.recolter();
      s.etape = 22;
      s.timer = 0;
      return;
    }

    // 22 — la vague de lumière balaie le plateau en diagonale.
    if (s.etape === 22) {
      s.timer += SORTIE_BALAI * tmod;
      // Une COPIE : `tuer()` retire de eList, on ne peut pas parcourir la liste
      // vivante en la vidant.
      for (const e of this.jeu.eList.slice()) {
        const d = (e.px + e.py * SORTIE_BALAI_PENTE) * E.TS;
        if (d >= s.timer) continue;
        this.evenement('balaiLumiere', { x: e.px, y: e.py });
        e.tuer();
      }
      if (this.jeu.eList.length) return;
      // 23 — le lot monte du bas de l'écran.
      s.etape = 23;
      s.prix = { x: this.jeu.xMax * E.TS * 0.5, y: this.jeu.yMax * E.TS + 20, vy: PRIX_VY };
      this.evenement('prixMonte', { objet: this.prix });
      return;
    }

    // 23 — il freine ; quand il s'immobilise, la clairière nous reprend.
    const p = s.prix;
    p.y += p.vy * tmod;
    p.vy *= Math.pow(PRIX_FREIN, tmod);
    if (p.vy < PRIX_ARRET) return;
    this.sortie = null;
    this.fini = true;
    this.gagne = true;
    // C'est `finPartie` que la page attend pour rouvrir la clairière : sans
    // lui, on restait devant un plateau gelé, la fée volant dans le vide.
    this.evenement('finPartie', { gagne: true, score: this.jeu.score });
  }

  /**
   * base/Rainbow.initStep(22) — on empoche, et l'arc-en-ciel s'efface du ciel
   * pour de bon. Un seul objet par arc-en-ciel, et il faut le mériter.
   */
  recolter() {
    const c = this.carte;
    let ou = 'perdu';
    if (c && this.prix !== null && this.prix !== undefined) {
      ou = P().ramasser(c, this.prix);
      c.$rainbow.$day = 0;
      c.$rainbow.$f = false;
    }
    // `fini` ne se lève PAS ici : la sortie a encore deux temps à jouer, et
    // `update` s'arrête dès que le lieu se dit fini. C'est l'étape 23 qui
    // ferme, une fois le lot immobile.
    this.evenement('prix', { objet: this.prix, ou });
    return ou;
  }

  etat() {
    return Object.assign(super.etat(), {
      roue: this.roue,
      tours: Math.ceil(this.roue / ROUE_PAS),
      prix: this.prix,
      recolte: this.recolte,
      // Ce que la sortie donne à dessiner : le décalage de la roue qui s'en va,
      // et la position du lot qui monte.
      sortie: this.sortie
        ? { etape: this.sortie.etape, roueX: this.sortie.roueX, lot: this.sortie.prix || null }
        : null,
    });
  }
}

const API = {
  Lieu, Donjon, Arbre, ArcEnCiel,
  DONJON_NIVEAUX, ARBRE_TEMPS, ARBRE_VITESSES, ARBRE_VALEURS, ARBRE_RACCOURCI, ROUE_DEPART, ROUE_PAS,
};

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizLieux = API;

})(typeof window !== 'undefined' ? window : globalThis);

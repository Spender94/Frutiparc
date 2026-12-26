/*
 * MiniFever — le SOCLE, porté des sources « mt » de Motion Twin.
 *
 * MiniFever est un jeu de mini-jeux : des épreuves de trois à cinq secondes qui
 * s'enchaînent, une consigne implicite, un timer qui descend, gagné ou perdu, au
 * suivant. Il n'a jamais été mis en ligne ; il en reste les sources (Games/
 * miniFever/src) et un SWF de développement dont on a sorti les dessins.
 *
 * Le contrat d'un mini-jeu est minuscule, et c'est ce qui rend le portage
 * praticable — Game.mt :
 *
 *   gameTime      la durée de l'épreuve, en images
 *   init()        pose le décor et les acteurs
 *   update()      une image de jeu
 *   click()       le doigt se pose        release()  il se lève
 *   gagne(bool)   l'épreuve est jouée — le socle enchaîne
 *
 * Ce fichier porte ce contrat et ce qu'il y a dessous : la liste d'affichage
 * (l'équivalent des MovieClip de Flash, réduit à ce dont les jeux se servent),
 * le sprite, la physique, et le SOCLE qui enchaîne les épreuves.
 *
 * Deux libertés prises sur l'original, assumées :
 *
 *   · `Timer.tmod` était une variable globale ; ici c'est `Temps.tmod`, posé par
 *     la boucle. Les mini-jeux le lisent de la même façon — on garde la lettre
 *     des sources, qui en sont truffées.
 *   · Flash faisait vivre les clips dans un arbre de profondeurs par
 *     `attachMovie`. On garde la PROFONDEUR (les jeux s'en servent pour passer
 *     un dessin devant un autre) sans l'arbre, dont aucun des vingt-sept jeux
 *     compilés n'a besoin.
 */
'use strict';

(function (racine) {

const sousNode = (typeof module !== 'undefined' && module.exports);

// La scène du SWF : 240 × 240 (Cs.mcw / Cs.mch).
const LARGEUR = 240;
const HAUTEUR = 240;

/*
 * LA CADENCE — le même piège que Mini-Wave et Minipixiz, et la même preuve.
 *
 * L'en-tête de minifever.swf dit quarante : la fréquence à laquelle Flash
 * REDESSINE. La vitesse du jeu, elle, vient de `Timer.tmod` (la bibliothèque
 * « mt » de Motion-Twin, compilée dans le SWF, noms obfusqués). Son bloc
 * statique se reconnaît à ses VALEURS, identiques à celles de miniTroll et de
 * Mini-Wave :
 *
 *     <a> = 32          wantedFPS
 *     <b> = 0.5         maxDeltaTime
 *     <c> = getTimer()  oldTime
 *     <d> = 0.95        tmod_factor
 *     <e> = 1           tmod        <f> = 1  deltaT
 *
 * (offset 346490 du corps décompressé — cf. test/minifeverSprites.test.js.)
 * Une image « nominale » dure donc UN TRENTE-DEUXIÈME de seconde ; le portage
 * en comptait quarante par seconde, vingt-cinq pour cent trop vite.
 */
const IPS = 32;                       // Timer.wantedFPS
const TMOD_LISSAGE = 0.95;            // Timer.tmod_factor
const TMOD_SAUT = 0.5;                // Timer.maxDeltaTime, en secondes
// … et la cadence d'APPEL : la racine du SWF appelle son update une fois par
// image Flash (boucle gotoAndPlay des images 6-7), à la cadence de l'en-tête.
// Les pellicules des clips avancent d'UNE image par appel ; tmod ne porte que
// les vitesses. Même modèle que Mini-Wave — cf. public/miniwave/game.js.
const CADENCE_FLASH = 40;             // l'en-tête de minifever.swf

// Le multiplicateur de temps, lu par tous les mini-jeux. La boucle avance le
// moteur par pas d'UNE image nominale, donc il vaut 1 — mais les sources le
// citent partout, et le garder permet de porter leurs formules à la lettre.
const Temps = { tmod: 1 };

// Les couches de Game.mt, dans l'ordre où Flash les empilait.
const PROF = { FOND: 1, SPRITE2: 3, SPRITE: 4, PART: 6, DEVANT: 7 };

// Cs.mm : borner une valeur.
const borner = (min, n, max) => Math.min(Math.max(min, n), max);

/*
 * hitTest(x, y, true) d'époque, sur un CONTOUR extrait du SWF : des groupes
 * d'anneaux (un par remplissage du dessin) — chaque groupe se juge en
 * pair-impair, ses trous compris, et les groupes s'additionnent, comme le
 * lecteur prenait l'union des remplissages. C'est le tunnel de la grotte du
 * Fantôme, sa stalactite.
 */
function dansContour(contour, x, y) {
  if (!contour) return false;
  for (const groupe of contour) {
    let dedans = false;
    for (const anneau of groupe) {
      const n = anneau.length / 2;
      for (let i = 0; i < n; i++) {
        const x1 = anneau[i * 2];
        const y1 = anneau[i * 2 + 1];
        const k = (i + 1) % n;
        const x2 = anneau[k * 2];
        const y2 = anneau[k * 2 + 1];
        if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1)) {
          dedans = !dedans;
        }
      }
    }
    if (dedans) return true;
  }
  return false;
}

/**
 * Un objet d'affichage — ce que `dm.attach("mcBasketBall", prof)` rendait.
 *
 * Il porte un dessin (`cle`, une entrée de sprites.json), l'image où il en est,
 * sa position et sa transformation. `jouer()`/`arreter()` pilotent sa pellicule
 * comme play()/stop() en AS2 : un clip qui joue avance d'une image par tour.
 */
class Mc {
  constructor(cle, prof) {
    this.cle = cle;
    this.prof = prof || 0;
    this.image = 1;
    this.joue = false;
    this.nbImages = 1;          // renseigné par la scène, d'après les dessins
    this.x = 0; this.y = 0;
    this.sx = 1; this.sy = 1;   // _xscale/_yscale, en fraction (100 % = 1)
    this.rot = 0;               // _rotation, en DEGRÉS comme en AS2
    this.alpha = 1;
    this.visible = true;
    this.vivant = true;
    this.finit = false;         // un clip qui se RETIRE à sa dernière image
  }
  arreter() { this.joue = false; }
  jouer() { this.joue = true; }
  allerA(n) { this.image = borner(1, Math.round(n), this.nbImages); this.joue = false; }
  enlever() { this.vivant = false; }
  // Sprite.hTest : la boîte du dessin, comme getBounds(_parent). La scène pose
  // `boite` d'après les dessins extraits ; sans elle, un carré de 10.
  contient(x, y) {
    const b = this.boite || { x0: -10, y0: -10, x1: 10, y1: 10 };
    return x > this.x + b.x0 * this.sx && x < this.x + b.x1 * this.sx
      && y > this.y + b.y0 * this.sy && y < this.y + b.y1 * this.sy;
  }
  avancer() {
    if (!this.joue) return;
    if (this.image >= this.nbImages && this.finit) { this.enlever(); return; }
    this.image++;
    if (this.image > this.nbImages) this.image = 1;
  }
}

/**
 * La scène : la liste d'affichage d'un mini-jeu, tenue par profondeur.
 * C'est le DepthManager des sources, réduit à ce dont les jeux se servent.
 */
class Scene {
  constructor(mesures) {
    this.mcs = [];
    this.mesures = mesures || null;   // cle → { nbImages, boite }
    this.suivant = 1000;              // profondeurs libres, pour `devant`
    this.plancher = -1;               // … et pour `derriere`
  }
  attacher(cle, prof) {
    const mc = new Mc(cle, prof);
    const m = this.mesures && this.mesures[cle];
    if (m) {
      mc.nbImages = m.nbImages;
      mc.boite = m.boite;
      if (m.lins) mc.lins = m.lins;   // la chaîne de l'œil (sym673_pupille)
      if (m.contour) mc.contour = m.contour;   // la forme de collision (grotte)
    }
    this.mcs.push(mc);
    return mc;
  }
  // dm.over(mc) : passer un dessin devant tous les autres.
  devant(mc) { mc.prof = this.suivant++; }
  // dm.under(mc) : le passer derrière tous les autres (le bonneteau s'en sert
  // pour croiser deux gobelets pendant l'échange).
  derriere(mc) { mc.prof = this.plancher--; }
  vider() { this.mcs.length = 0; }
  // L'ordre de tracé : par profondeur, puis par ordre d'arrivée.
  ordre() {
    return this.mcs.filter((m) => m.vivant && m.visible)
      .map((m, i) => ({ m, i }))
      .sort((a, b) => (a.m.prof - b.m.prof) || (a.i - b.i))
      .map((o) => o.m);
  }
  avancer() {
    for (let i = this.mcs.length - 1; i >= 0; i--) {
      if (!this.mcs[i].vivant) { this.mcs.splice(i, 1); continue; }
      this.mcs[i].avancer();
    }
  }
}

/** Sprite.mt : une position, un dessin, et sa place dans les listes du jeu. */
class Sprite {
  constructor(jeu, mc) {
    this.jeu = jeu;
    this.peau = mc;
    this.x = 0; this.y = 0;
    this.vivant = true;
  }
  init() {
    this.jeu.sprites.push(this);
    this.peau.x = this.x;
    this.peau.y = this.y;
  }
  update() { this.peau.x = this.x; this.peau.y = this.y; }
  tuer() {
    this.vivant = false;
    const i = this.jeu.sprites.indexOf(this);
    if (i >= 0) this.jeu.sprites.splice(i, 1);
    this.peau.enlever();
  }
  distance(o) { const dx = o.x - this.x, dy = o.y - this.y; return Math.sqrt(dx * dx + dy * dy); }
  angle(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  contient(x, y) { return this.peau.contient(x, y); }
  // Sprite.toward : se rapprocher d'un point, d'une fraction du chemin.
  vers(o, c, lim) {
    const l = (lim === undefined || lim === null) ? Infinity : lim;
    const dx = o.x - this.x, dy = o.y - this.y;
    this.x += borner(-l, dx, l) * c * Temps.tmod;
    this.y += borner(-l, dy, l) * c * Temps.tmod;
  }
}

/** sp/Phys.mt : le sprite qui tombe, glisse et rebondit. */
class Phys extends Sprite {
  constructor(jeu, mc) {
    super(jeu, mc);
    this.vitx = 0; this.vity = 0;
    this.vitr = null;
    this.poids = 1;
    this.friction = null;
    this.flPhys = true;
  }
  update() {
    if (this.flPhys) this.vity += (this.jeu.gravite * this.poids) * Temps.tmod;
    const f = (this.friction !== null && this.friction !== undefined)
      ? this.friction : this.jeu.airFrict;
    this.vitx *= f;
    this.vity *= f;
    this.x += this.vitx * Temps.tmod;
    this.y += this.vity * Temps.tmod;
    if (this.vitr !== null && this.vitr !== undefined) {
      this.vitr *= this.jeu.airFrict;
      this.peau.rot += this.vitr;
    }
    super.update();
  }
  alignerRot() { this.peau.rot = Math.atan2(this.vity, this.vitx) / 0.0174; }
  versVitesse(t, c, lim) {
    const dx = t.x - this.x, dy = t.y - this.y;
    this.vitx += borner(-lim, dx * c * Temps.tmod, lim);
    this.vity += borner(-lim, dy * c * Temps.tmod, lim);
  }
  // Phys.checkBounds : rebondir sur les murs de la scène.
  bornes(c, m, b) {
    const coef = (c === undefined || c === null) ? -1 : c;
    const marge = m || 0;
    const boite = b || { xMin: 0, xMax: LARGEUR, yMin: 0, yMax: HAUTEUR };
    if (this.x < boite.xMin + marge || this.x > boite.xMax - marge) {
      this.x = borner(boite.xMin + marge, this.x, boite.xMax - marge);
      this.vitx *= coef;
    }
    if (this.y < boite.yMin + marge || this.y > boite.yMax - marge) {
      this.y = borner(boite.yMin + marge, this.y, boite.yMax - marge);
      this.vity *= coef;
    }
  }
}

/** sp/phys/Part.mt : la particule — un phys qui s'efface tout seul. */
class Part extends Phys {
  constructor(jeu, mc) {
    super(jeu, mc);
    this.minuteur = null;         // `timer`
    this.fonduSeuil = 10;         // `timerFadeLimit`
    this.fonduType = 0;           // 0 alpha, 1 échelle, 2 hauteur
    this.echelle = 100;           // `scale`, en pourcentage comme en AS2
  }
  init() {
    super.init();
    this.peau.sx = this.echelle / 100;
    this.peau.sy = this.echelle / 100;
  }
  update() {
    // Un clip qui s'est retiré (pellicule `finit`) emporte sa particule —
    // le plouf de la photo, la fumée : ils se suppriment eux-mêmes en AS2.
    if (this.peau && this.peau.vivant === false) { this.tuer(); return; }
    super.update();
    if (this.minuteur === null || this.minuteur === undefined) return;
    this.minuteur -= Temps.tmod;
    if (this.minuteur < 0) { this.tuer(); return; }
    if (this.minuteur >= this.fonduSeuil) return;
    const c = this.minuteur / this.fonduSeuil;
    switch (this.fonduType) {
      case 0: this.peau.alpha = c; break;
      case 1: this.peau.sx = c * this.echelle / 100; this.peau.sy = this.peau.sx; break;
      case 2: this.peau.sy = c * this.echelle / 100; break;
      default: break;
    }
  }
}

/**
 * Game.mt : une ÉPREUVE. Elle pose son décor, avance d'une image à la fois, et
 * se termine par `gagne(true|false)` — ou par le temps qui s'épuise.
 */
class Jeu {
  constructor(socle) {
    this.socle = socle;
    this.scene = new Scene(socle ? socle.mesures : null);
    this.sprites = [];
    this.gameTime = 200;          // en images ; chaque jeu pose la sienne
    this.dif = socle ? socle.dif : 0;
    this.etape = 0;               // `step` des sources
    this.etapePrincipale = 0;     // `mainStep`
    this.gagnant = null;
    this.finTimer = 0;
    this.airFriction = 0.99;
    this.airFrict = 0.99;
    this.gravite = 1;
    this.flGelResultat = false;
    this.flHorsTemps = false;
    this.decalX = 0;              // la CAMÉRA de Frog (this._x des sources)
    this.decalY = 0;              // le jeu peut faire défiler sa scène (Basket)
  }
  init() { this.etape = 1; this.etapePrincipale = 1; }
  click() {}
  relache() {}
  update() {
    this.airFrict = Math.pow(this.airFriction, Temps.tmod);
    for (const s of this.sprites.slice()) s.update();
    if (this.etapePrincipale === 2) {
      if (this.finTimer < 0) {
        if (!this.gagnant && this.victoireAtteinte()) this.gagnant = true;   // la seconde chance
        this.etapePrincipale = 3;
        if (this.socle) this.socle.resultat(this.gagnant);
      } else {
        this.finTimer -= Temps.tmod;
      }
    }
  }
  /**
   * Le verdict. Une épreuve ne se juge qu'une fois.
   *
   * LA SECONDE CHANCE : avant de compter une épreuve perdue — par le temps ou
   * par le jeu —, on regarde si ses conditions de victoire ne sont pas, malgré
   * tout, remplies (victoireAtteinte, que chaque jeu décrit) ; si oui, c'est
   * gagné. On regarde encore à la fin de la pause de verdict (update) : une
   * fleur qui fleurit, une pomme qui tombe dans le panier pendant ces quelques
   * images font basculer l'épreuve en victoire.
   */
  gagne(flag) {
    if (this.etapePrincipale !== 1 || this.flGelResultat) return;
    if (!flag && this.victoireAtteinte()) flag = true;
    this.etapePrincipale = 2;
    this.gagnant = !!flag;
    this.finTimer = 16;
  }
  /** Les conditions de victoire, remplies à cet instant ? (chaque jeu la décrit) */
  victoireAtteinte() { return false; }
  /**
   * Quelque chose en cours peut encore faire gagner (une goutte qui tombe, un
   * ingrédient en l'air) : le temps écoulé attend son issue — deux secondes
   * au plus.
   */
  enSursis() { return false; }
  horsTemps() {
    if (this.flHorsTemps) return;
    if (this.enSursis() && (this.sursis = (this.sursis || 0) + Temps.tmod) < 64) return;
    this.gagne(false);
  }
  // Les fabriques des sources : newSprite / newPhys.
  nouveauSprite(cle, prof) {
    const s = new Sprite(this, this.scene.attacher(cle, prof === undefined ? PROF.SPRITE : prof));
    return s;
  }
  nouveauPhys(cle, prof) {
    const s = new Phys(this, this.scene.attacher(cle, prof === undefined ? PROF.SPRITE : prof));
    return s;
  }
  nouvellePart(cle, prof) {
    const s = new Part(this, this.scene.attacher(cle, prof === undefined ? PROF.PART : prof));
    return s;
  }
  attacher(cle, prof) { return this.scene.attacher(cle, prof); }

  /*
   * `this._xmouse` / `this._ymouse` des sources : la souris dans le repère du
   * mini-jeu. Le clip est posé en 0,0 sur la scène, aux décalages près — quand
   * la caméra déplace le clip (Frog fait les deux axes, Basket le seul Y),
   * Flash compense d'office dans _xmouse/_ymouse ; on fait pareil. La moitié
   * des vingt-sept jeux compilés s'en sert, aucun n'a besoin du clavier.
   */
  get sourisX() { return (this.socle ? this.socle.souris.x : LARGEUR / 2) - this.decalX; }
  get sourisY() { return (this.socle ? this.socle.souris.y : HAUTEUR / 2) - this.decalY; }
  /** Un tirage flottant, pour `Math.random()`. */
  aleatoire() { return this.socle ? this.socle.rng() : Math.random(); }
}

/**
 * Base.mt : le SOCLE. Il enchaîne les épreuves — une transition, un tirage, le
 * temps qui descend, le verdict, le fondu (blanc gagné, rouge perdu), la suite.
 */
class Socle {
  constructor(o) {
    o = o || {};
    this.mesures = o.mesures || null;
    this.catalogue = o.catalogue || [];      // [{ cle, Classe }]
    this.rng = o.rng || Math.random;
    this.surEvenement = o.surEvenement || null;
    this.dif = 0;
    this.jeu = null;
    this.flPresse = false;
    this.flTactile = false;        // le dernier appui venait-il d'un doigt ?
    this.flTimer = false;
    this.timer = 0;
    this.timerMax = 1;
    this.fondu = { couleur: 0xFFFFFF, prc: 100, cible: null };
    this.suivant = null;
    this.termine = false;
    this.souris = { x: LARGEUR / 2, y: HAUTEUR / 2 };
  }
  hasard(n) { return Math.floor(this.rng() * n); }
  evenement(nom, d) { if (this.surEvenement) this.surEvenement(nom, d || {}); }

  /** L'entrée : un jeu tiré au sort, puis on enchaîne. */
  demarrer() { this.tirer(); this.lancer(); }

  /**
   * Les épreuves qu'un tirage peut donner : tout le catalogue, moins celles
   * que JEUX marque `challenge: false` (elles restent à l'entraînement). Un
   * catalogue réduit à une telle épreuve (l'entraînement) la garde. Le rejeu
   * du serveur tire par ici aussi : même liste, même tirage.
   */
  tirables() {
    const t = this.catalogue.filter((j) => j.challenge !== false);
    return t.length ? t : this.catalogue;
  }
  tirer() {
    const t = this.tirables();
    if (!t.length) return;
    this.suivant = t[this.hasard(t.length)];
  }

  /** Base.newGame() : le jeu tiré prend la main, et son chrono démarre. */
  lancer() {
    if (!this.suivant) return;
    if (this.jeu) this.jeu.scene.vider();
    this.jeu = new this.suivant.Classe(this);
    this.jeu.dif = this.dif;
    this.jeu.init();
    this.timerMax = this.jeu.gameTime;
    this.timer = this.timerMax;
    this.flTimer = true;
    this.evenement('jeu', { cle: this.suivant.cle, dif: this.dif });
  }

  /** Base.closeGame() : l'épreuve quitte la scène. */
  fermer() { if (this.jeu) { this.jeu.scene.vider(); this.jeu = null; } this.flTimer = false; }

  click() {
    if (this.flPresse) return;         // Base.initMouse : un seul appui à la fois
    this.flPresse = true;
    if (this.jeu) this.jeu.click();
  }
  relache() {
    if (!this.flPresse) return;
    this.flPresse = false;
    if (this.jeu) this.jeu.relache();
  }
  /** La souris, en coordonnées de scène (240 × 240). */
  bouger(x, y) { this.souris.x = x; this.souris.y = y; }

  update(tmod) {
    Temps.tmod = tmod;
    if (this.jeu) { this.jeu.update(); this.jeu.scene.avancer(); }
    if (this.fondu.cible !== null) this.majFondu();
    if (this.flTimer && this.jeu) {
      this.timer -= tmod;
      if (this.timer < 0) { this.jeu.horsTemps(); this.timer = 0; }
    }
  }

  /** Le verdict d'une épreuve — repris par les modes pour compter. */
  resultat(gagne) {
    this.flTimer = false;
    this.evenement('resultat', { gagne: !!gagne });
    this.fonduSortant(gagne ? 0xFFFFFF : 0xFF0000);
  }

  fonduSortant(couleur) { this.fondu.couleur = couleur; this.fondu.cible = 0; }
  fonduEntrant() { this.fondu.cible = 100; }
  majFondu() {
    const d = this.fondu.cible - this.fondu.prc;
    this.fondu.prc += d * 0.4 * Temps.tmod;
    if (Math.abs(this.fondu.prc - this.fondu.cible) < 1) {
      this.fondu.prc = this.fondu.cible;
      this.fondu.cible = null;
      if (this.fondu.prc === 0) this.apresFondu();
    }
  }
  /** Le fondu s'est refermé : au mode de dire ce qui vient ensuite. */
  apresFondu() { this.tirer(); this.lancer(); }
}

/**
 * base/Arcade.mt : le mode principal. On CHOISIT sa difficulté au menu ; elle
 * fixe le nombre d'épreuves à enchaîner et le nombre de vies. La difficulté
 * d'une épreuve (`dif`, que chaque mini-jeu lit pour se durcir) monte
 * linéairement de `min` à `max` au fil des épreuves RÉUSSIES : rater ne fait pas
 * reculer, ça coûte une vie. Zéro vie, c'est fini ; aller au bout du palier,
 * c'est gagné (l'original affichait alors son écran de félicitations).
 *
 * Les noms des quatre paliers sont ceux de Lang.DIF_LEVEL. DIF_INFO en compte
 * cinq, mais Cm.finishArcade() n'en débloque que quatre — le cinquième n'a
 * jamais servi.
 */
const PALIERS = [
  // `cache` : retiré du menu (décembre 2026) — l'indice reste, le serveur et
  // le barème comptent par indice de palier.
  { nom: 'facile', lvl: 40, vies: 7, min: 0, max: 40, cache: true },
  { nom: 'normal', lvl: 80, vies: 6, min: 0, max: 60 },
  { nom: 'difficile', lvl: 100, vies: 5, min: 0, max: 100 },
  { nom: 'infernal', lvl: 100, vies: 4, min: 50, max: 100 },
  { lvl: 40, vies: 3, min: 0, max: 40 },
];

// Les temps de la console, en images (Arcade.initStep).
const T_DEBRIEF = 40;
const T_BRIEF = 20;

class Arcade extends Socle {
  constructor(o) {
    super(o);
    this.palier = (o && o.palier) || 0;
    // SANS PLAFOND (le Challenge, depuis le barème de novembre 2026) :
    // l'objectif du palier atteint, le mode est « terminé » (gagnee), mais la
    // partie continue, à la difficulté maximale, jusqu'à la dernière vie. Le
    // tableau départage enfin ceux qui finissaient tous à cent.
    this.sansPlafond = !!(o && o.sansPlafond);
    const p = PALIERS[Math.min(this.palier, PALIERS.length - 1)];
    this.niveau = 0;               // épreuves RÉUSSIES
    this.vies = p.vies;
    this.jouees = 0;
    this.etape = 3;                // 0 rien, 1 débriefing, 2 tirage, 3 briefing
    this.minuteur = T_BRIEF;
    this.toss = 0;
    this.gagnee = false;           // le palier est allé à son terme
    this.derniere = null;          // le verdict de l'épreuve qu'on vient de jouer
    this.verdict = null;           // …et sa TRACE pour le débriefing (l'original
                                   // déclenche l'anim « turn » dans initStep(1),
                                   // puis efface flWin : le visible se fige là)
  }

  get info() { return PALIERS[Math.min(this.palier, PALIERS.length - 1)]; }

  demarrer() { this.tirer(); this.initEtape(3); }

  /** Arcade.incLevel : la difficulté monte avec les épreuves réussies. */
  monter() {
    this.niveau++;
    const o = this.info;
    if (this.niveau >= o.lvl && !this.gagnee) {
      this.gagnee = true;
      if (!this.sansPlafond) {
        this.termine = true;
        this.evenement('finPartie', this.bilan());
        return;
      }
      this.evenement('objectif', this.bilan());
    }
    this.dif = o.min + Math.round((o.max - o.min) * Math.min(1, this.niveau / o.lvl));
  }

  bilan() {
    return { gagnee: this.gagnee, palier: this.palier, nom: this.info.nom,
      niveau: this.niveau, objectif: this.info.lvl, vies: this.vies,
      jouees: this.jouees, dif: this.dif, sansPlafond: this.sansPlafond };
  }

  initEtape(n) {
    this.etape = n;
    switch (n) {
      case 1:                       // DÉBRIEFING : le verdict s'affiche
        this.flTimer = false;
        this.verdict = !!this.derniere;
        if (this.derniere) this.monter(); else this.vies--;
        this.minuteur = T_DEBRIEF;
        break;
      case 2:                       // TIRAGE : la vignette défile
        this.tirer();
        this.toss = 10;
        break;
      case 3:                       // BRIEFING : on annonce l'épreuve
        this.minuteur = T_BRIEF;
        break;
      default: break;
    }
  }

  update(tmod) {
    super.update(tmod);
    if (this.termine) return;
    switch (this.etape) {
      case 1:
        this.minuteur -= tmod;
        if (this.minuteur < 0) {
          if (this.vies > 0) this.initEtape(2);
          else { this.termine = true; this.evenement('finPartie', this.bilan()); }
        }
        break;
      case 2:
        this.toss -= Math.max(0.05, this.toss * 0.05) * tmod;
        if (this.toss < 0) { this.toss = 0; this.initEtape(3); }
        break;
      case 3:
        this.minuteur -= tmod;
        if (this.minuteur < 0) { this.fonduSortant(0xFFFFFF); this.initEtape(0); }
        break;
      default: break;
    }
  }

  /** Le verdict d'une épreuve : on referme, puis la console reprend la main. */
  resultat(gagne) {
    this.jouees++;
    this.derniere = !!gagne;
    super.resultat(gagne);
  }

  /** Le fondu s'est refermé — sur la fin d'une épreuve, ou sur un briefing. */
  apresFondu() {
    if (this.derniere !== null) {   // on sort d'une épreuve : place à la console
      this.fermer();
      this.initEtape(1);
      this.derniere = null;
    } else {                        // on sort du briefing : place à l'épreuve
      this.lancer();
    }
    this.fonduEntrant();
  }
}

/*
 * base/Fever.mt : le mode de la MONTÉE — et celui que le SWF d'origine joue.
 *
 * Ouvrir minifever.swf, c'est tomber directement dans ce mode : pas de menu,
 * pas d'écran-titre, la première épreuve démarre seule (Manager.init() fait
 * genSlot("baseFever") avec le client plateforme commenté). Les épreuves
 * s'enchaînent, la difficulté monte de DIX par épreuve (plafonnée à cent), et
 * la PREMIÈRE défaite arrête tout : l'écran gameOver, un clic, on repart.
 *
 * L'ordre de Fever.setNext, gardé à la lettre : l'épreuve est lancée AVANT que
 * la difficulté ne monte — la première se joue donc à zéro, la deuxième à dix,
 * la onzième et toutes les suivantes à cent.
 */
class Fever extends Socle {
  constructor(o) {
    super(o);
    this.niveau = 0;               // `level` : épreuves lancées
    this.derniere = null;          // le verdict de l'épreuve qu'on vient de jouer
    this.ecranFin = false;         // l'écran gameOver est à l'écran
    this.pomme = 1;                // l'image de la pomme de l'écran de fin
  }

  demarrer() { this.suivante(); }

  /** Fever.setNext : tirer, lancer, PUIS monter la difficulté. */
  suivante() {
    this.tirer();
    this.lancer();
    this.niveau += 1;
    this.dif = Math.min(this.dif + 10, 100);
  }

  apresFondu() {
    if (this.derniere === false) {
      // GameOver.mt : l'écran de fin prend la scène ; un appui relance.
      this.fermer();
      this.ecranFin = true;
      this.pomme = 1;
      this.evenement('finPartie', { niveau: this.niveau });
      this.fonduEntrant();
      return;
    }
    this.fermer();
    this.suivante();
    this.fonduEntrant();
  }

  resultat(gagne) {
    this.derniere = !!gagne;
    super.resultat(gagne);
  }

  update(tmod) {
    super.update(tmod);
    // La pomme de l'écran de fin joue sa pellicule une fois, puis se tient —
    // une image de clip par image Flash, pas de tmod.
    if (this.ecranFin && this.pomme < 15) this.pomme = Math.min(15, this.pomme + 1);
  }

  click() {
    if (this.ecranFin) { this.evenement('rejouer', { niveau: this.niveau }); return; }
    super.click();
  }
}

/*
 * L'ÉCRAN D'ACCUEIL — refait pour le site (décembre 2026).
 *
 * Le Menu.mt d'origine (titre sur ressort, bulles, cases Arcade / Fever /
 * Time / Train / Secret) n'a jamais été compilé, ni ses dessins. Celui-ci
 * garde son esprit — un titre qui jaillit, des cases qui glissent des deux
 * bords et s'escamotent au choix — mais avec LES PERSONNAGES du jeu : la
 * pomme, la banane et les cerises de mcFruit (sym544, quinze images : pomme
 * 1-3, banane 4-6, cerises 7-15), qui changent de tête de temps en temps, et
 * des fruits qui sautent derrière les cases comme à chaque épreuve gagnée.
 *
 * Quatre écrans :
 *   accueil       « Challenge » et « Entraînement »
 *   challenge     le palier : facile, normal, difficile, infernal (l'arcade
 *                 classée, PALIERS) — et c'est parti
 *   entrainement  les vingt-sept épreuves en GRILLE de quatre colonnes, leurs
 *                 pictos ; elle défile au doigt ou à la molette
 *   reglage       l'épreuve choisie, sa difficulté (0 à 100 %, par dix), « c'est
 *                 parti »
 *
 * Le choix part en événement `mode` : { mode: 'arcade', palier } ou
 * { mode: 'entrainement', cle, dif }. Le moteur ne fait que le mouvement et
 * la géométrie (le client dessine, et la page lance le mode) ; le hasard du
 * décor ne touche à aucune partie.
 */
// Le trio, en grand à l'arrière (les dessins de gfx.fla) : la pomme au
// centre, une banane de chaque côté (celle de droite en MIROIR, retournée sur
// l'axe vertical) — les bananes encadrent la pomme. x, y : le point d'attache
// du dessin ; s : l'échelle ; r : l'inclinaison de repos ; z : l'ordre.
// Des cerises au premier plan, au pied de chaque banane ; d'autres
// valdinguent en arrière-plan.
const MENU_PERSOS = [
  { de: 4, a: 6, x: 48, y: 134, s: 1.15, r: -12, z: 0 },                  // banane
  { de: 4, a: 6, x: 192, y: 134, s: 1.15, r: 12, z: 0, miroir: true },    // banane (miroir)
  // Les cerises, AU PREMIER PLAN (devant les cases), au pied de chaque
  // banane : gxCerises, cinq dessins (deux grappes, plusieurs balancements),
  // posés par le milieu de leur bas.
  { cle: 'gxCerises', de: 1, a: 5, x: 32, y: 236, s: 0.78, r: -4, z: 3, devant: true },
  { cle: 'gxCerises', de: 1, a: 5, x: 208, y: 236, s: 0.78, r: 4, z: 3, devant: true, miroir: true },
  { de: 1, a: 3, x: 120, y: 104, s: 1.25, r: 0, z: 2 },                  // pomme
].map((p, i) => Object.assign(p, { ph: i * 2.1 }));
// Les couches de fruits du fond : k l'échelle, alpha, v la vitesse (le
// lointain est plus lent), z l'ordre.
const MENU_COUCHES = [
  { z: 0, k: 0.2, alpha: 0.3, v: 0.6 },
  { z: 1, k: 0.32, alpha: 0.55, v: 0.8 },
  { z: 2, k: 0.46, alpha: 0.85, v: 1 },
];
const MENU_CASE = { L: 146, H: 24 };
// La grille de l'entraînement : quatre colonnes sous l'en-tête.
const GRILLE = { cols: 4, x0: 8, haut: 36, ecart: 6 };
GRILLE.l = (LARGEUR - 2 * GRILLE.x0 - (GRILLE.cols - 1) * GRILLE.ecart) / GRILLE.cols;
// La case : la vignette carrée, et sous elle le bandeau du nom (dans le cadre).
GRILLE.bande = 11;
GRILLE.h = GRILLE.l + GRILLE.bande;
/*
 * LES DÉFIS (décembre 2026) : trois fruits à gagner par épreuve, chacun à une
 * difficulté fixe : il faut remporter `serie` manches de suite — 2 pour le
 * bronze, 3 pour l'argent, 4 pour l'or (une manche perdue, et c'est à refaire). Le cadre du picto prend la couleur
 * du meilleur fruit gagné — bronze, argent, or.
 */
const DEFI_SERIE = 4;   // la plus longue série (l'or)
// Les onglets de la grille des défis : 0 tous, puis un par fruit.
const ONGLETS = { y: 35, h: 15, x0: 8, l: (LARGEUR - 16) / 4 };
const DEFIS = [
  { niveau: 1, nom: 'cerise', palier: 'normal', dif: 10, serie: 2, image: 7, metal: 'bronze' },
  { niveau: 2, nom: 'banane', palier: 'difficile', dif: 40, serie: 3, image: 4, metal: 'argent' },
  { niveau: 3, nom: 'pomme', palier: 'infernal', dif: 70, serie: 4, image: 1, metal: 'or' },
];
const MENU_PAS_DIF = 10;

class Menu extends Socle {
  constructor(o) {
    super(o);
    // Au MENU, les épreuves se rangent par ordre alphabétique (grilles de l'entraînement et des
    // défis). Une copie : l'ordre du catalogue lui-même ne bouge pas — les tirages et les pictos
    // en dépendent.
    this.catalogue = this.catalogue.slice().sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', { sensitivity: 'base' }));
    this.estMenu = true;
    this.ecran = 'accueil';
    this.t = 0;
    this.titre = { sc: 0, vs: 0 };
    this.persos = MENU_PERSOS.map((p, i) => Object.assign({ image: p.de + (p.cle ? (i % 2) * 3 : 0), saut: 0, vs: 0 }, p));
    this.fruits = [];
    this.mList = [];               // les cases à l'écran (glissent vers le centre)
    this.dList = [];               // les cases qui s'escamotent
    this.defil = 0;                // la grille : décalage vertical
    this.defilVit = 0;
    this.appui = null;             // { x, y, defil, glisse }
    this.choix = null;             // l'épreuve choisie (catalogue)
    this.dif = (o && o.difEntrainement != null) ? o.difEntrainement : 30;
    this.depart = null;
    // Le retour d'un défi : on rouvre sa fiche, avec le verdict.
    this.ouverture = (o && o.ouvrir) || null;
    this.retourDefi = null;
    this.onglet = (o && o.onglet) || 0;
  }

  demarrer() {
    const o = this.ouverture;
    if (o && o.ecran === 'defi' && o.cle) {
      this.choix = this.catalogue.find((j) => j.cle === o.cle) || null;
      if (this.choix) {
        this.retourDefi = o.retour || null;
        this.titre.sc = 100;
        this.ouvrir('defi');
        return;
      }
    }
    this.ouvrir('accueil');
  }
  /** Les deux écrans en grille : l'entraînement et les défis. */
  enGrille() { return this.ecran === 'entrainement' || this.ecran === 'defis'; }

  /** Change d'écran : les cases présentes s'escamotent, les nouvelles glissent. */
  ouvrir(ecran) {
    this.ecran = ecran;
    while (this.mList.length) this.dList.push(this.mList.pop());
    const cases = [];
    if (ecran === 'accueil') {
      cases.push({ id: 'challenge', nom: 'Challenge', y: 162 });
      cases.push({ id: 'defis', nom: 'Défis', y: 189 });
      cases.push({ id: 'entrainement', nom: 'Entraînement', y: 216 });
    } else if (ecran === 'challenge') {
      let k = 0;
      PALIERS.forEach((p, i) => {
        if (!p.nom || p.cache) return;
        cases.push({ id: 'palier', palier: i, nom: p.nom, sous: p.vies, y: 92 + (k++) * 40 });
      });
      cases.push({ id: 'retour', nom: '‹ retour', y: 228, petit: true });
    } else if (ecran === 'entrainement' || ecran === 'defis') {
      if (this.grillePrec !== ecran) this.defil = 0;
      this.grillePrec = ecran;
      this.defil = Math.max(0, Math.min(this.defil, this.defilMax()));
      this.defilVit = 0;
    } else if (ecran === 'reglage') {
      cases.push({ id: 'go', nom: 'C\'est parti !', y: 191 });
      cases.push({ id: 'retour', nom: '‹ retour', y: 217, petit: true });   // juste sous le bouton, pas au bas de l'écran
    } else if (ecran === 'defi') {
      DEFIS.forEach((d, i) => cases.push({ id: 'defiNiveau', niveau: d.niveau, nom: d.nom, y: 157 + i * 27, large: true }));
      cases.push({ id: 'retour', nom: '‹ retour', y: 233, petit: true });
    }
    cases.forEach((c, i) => {
      c.x = LARGEUR * 0.5 + ((i % 2) * 2 - 1) * 200;
      c.echelle = 100;
      c.L = c.petit ? 90 : (c.large ? 176 : MENU_CASE.L);
      c.H = c.petit ? 20 : (c.large ? 24 : MENU_CASE.H);
      this.mList.push(c);
    });
  }

  /* ── La grille ── */
  rangees() { return Math.ceil(this.catalogue.length / GRILLE.cols); }
  defilMax() {
    return Math.max(0, this.hautGrille() + this.rangees() * (GRILLE.h + GRILLE.ecart) + 4 - HAUTEUR);
  }
  /** Le haut de la grille : sous l'en-tête, et sous les onglets aux défis. */
  hautGrille() { return this.ecran === 'defis' ? GRILLE.haut + ONGLETS.h + 2 : GRILLE.haut; }
  /** La case de l'épreuve i, en coordonnées de scène (défilement compris). */
  cellule(i) {
    const c = i % GRILLE.cols, r = Math.floor(i / GRILLE.cols);
    return {
      x: GRILLE.x0 + c * (GRILLE.l + GRILLE.ecart),
      y: this.hautGrille() + r * (GRILLE.h + GRILLE.ecart) - this.defil,
      l: GRILLE.l, h: GRILLE.h,
    };
  }
  /** Défiler de dy (la molette, par la page). */
  molette(dy) {
    if (!this.enGrille()) return;
    this.defil = Math.max(0, Math.min(this.defilMax(), this.defil + dy));
    this.defilVit = 0;
  }

  /* ── Les appuis : on choisit au RELÂCHÉ, pour que la grille puisse glisser. ── */
  click() {
    if (this.flPresse) return;
    this.flPresse = true;
    this.appui = { x: this.souris.x, y: this.souris.y, defil: this.defil, glisse: false, y0: this.souris.y };
    this.defilVit = 0;
  }
  bouger(x, y) {
    super.bouger(x, y);
    const a = this.appui;
    if (!a || !this.enGrille()) return;
    if (!a.glisse && Math.abs(y - a.y) > 6) a.glisse = true;
    if (a.glisse) {
      const avant = this.defil;
      this.defil = Math.max(0, Math.min(this.defilMax(), a.defil - (y - a.y)));
      this.defilVit = this.defil - avant;
    }
  }
  relache() {
    if (!this.flPresse) return;
    this.flPresse = false;
    const a = this.appui;
    this.appui = null;
    if (!a || a.glisse || this.depart) return;
    const x = this.souris.x, y = this.souris.y;
    if (Math.abs(x - a.x) > 10 || Math.abs(y - a.y) > 10) return;
    this.choisirEn(x, y);
  }

  choisirEn(x, y) {
    if (this.enGrille()) {
      if (x < 34 && y < 30) { this.ouvrir('accueil'); return; }        // ‹ retour
      // Les onglets des défis : Tous, Cerise, Banane, Pomme.
      if (this.ecran === 'defis' && y >= ONGLETS.y && y < ONGLETS.y + ONGLETS.h) {
        const i = Math.floor((x - ONGLETS.x0) / ONGLETS.l);
        if (i >= 0 && i < 4) this.onglet = i;
        return;
      }
      if (y < this.hautGrille() - 2) return;
      for (let i = 0; i < this.catalogue.length; i++) {
        const c = this.cellule(i);
        if (x >= c.x && x <= c.x + c.l && y >= c.y && y <= c.y + c.h) {
          this.choix = this.catalogue[i];
          this.retourDefi = null;
          this.ouvrir(this.ecran === 'defis' ? 'defi' : 'reglage');
          return;
        }
      }
      return;
    }
    if (this.ecran === 'reglage') {
      // Les flèches de la difficulté.
      if (Math.abs(y - REGLAGE.y) < 16) {
        if (Math.abs(x - REGLAGE.moins) < 18) { this.dif = Math.max(0, this.dif - MENU_PAS_DIF); return; }
        if (Math.abs(x - REGLAGE.plus) < 18) { this.dif = Math.min(100, this.dif + MENU_PAS_DIF); return; }
      }
    }
    for (const c of this.mList) {
      if (Math.abs(x - c.x) < c.L / 2 && Math.abs(y - c.y) < c.H / 2) { this.activer(c); return; }
    }
    if (this.ecran === 'accueil') this.taquiner(x, y);
  }

  /**
   * Un clic sur un gros fruit de l'accueil : il SAUTE et change de tête. Tant qu'il n'est pas
   * retombé, un nouveau clic ne fait rien. Celui du dessus d'abord (les cerises sont devant).
   */
  taquiner(x, y) {
    const ordre = this.persos.slice().sort((a, b) => (b.devant ? 1 : 0) - (a.devant ? 1 : 0) || b.z - a.z);
    for (const p of ordre) {
      // Les cerises sont posées par le milieu de leur bas, les autres par leur centre.
      const cy = p.cle ? p.y - 22 * p.s : p.y, r = (p.cle ? 26 : 34) * p.s;
      if ((x - p.x) * (x - p.x) + (y - cy) * (y - cy) > r * r) continue;
      if (p.saut !== 0 || p.vs !== 0) return;          // en l'air : il finit son saut
      p.vs = -4.5;
      const n = p.a - p.de + 1;
      if (n > 1) p.image = p.de + ((p.image - p.de + 1 + this.hasard(n - 1)) % n);   // une AUTRE tête
      return;
    }
  }

  activer(c) {
    switch (c.id) {
      case 'challenge': this.ouvrir('challenge'); break;
      case 'entrainement': this.ouvrir('entrainement'); break;
      case 'defis': this.ouvrir('defis'); break;
      case 'retour': this.ouvrir(this.ecran === 'reglage' ? 'entrainement' : (this.ecran === 'defi' ? 'defis' : 'accueil')); break;
      case 'defiNiveau': this.partir({ mode: 'defi', cle: this.choix.cle, niveau: c.niveau }); break;
      case 'palier': this.partir({ mode: 'arcade', palier: c.palier }); break;
      case 'go': this.partir({ mode: 'entrainement', cle: this.choix.cle, dif: this.dif }); break;
      default: break;
    }
  }

  /** Le départ : les cases s'escamotent, puis le mode part. */
  partir(d) {
    this.depart = d;
    while (this.mList.length) this.dList.push(this.mList.pop());
  }

  update(tmod) {
    Temps.tmod = tmod;
    this.t += tmod;
    // Le titre jaillit sur un ressort (le mouvement de Menu.mt).
    const ds = 100 - this.titre.sc;
    this.titre.vs += Math.min(Math.max(-6, ds * 0.3), 6) * tmod;
    this.titre.vs *= Math.pow(0.8, tmod);
    this.titre.sc += this.titre.vs * tmod;
    // Les personnages : ils flottent, sautillent, et changent de tête.
    for (const p of this.persos) {
      if (this.hasard(Math.round(90 / tmod) || 1) === 0) p.image = p.de + this.hasard(p.a - p.de + 1);
      if (p.saut === 0 && this.hasard(Math.round(260 / tmod) || 1) === 0) p.vs = -3;
      p.vs += 0.4 * tmod;
      p.saut = Math.min(0, p.saut + p.vs * tmod);
      if (p.saut === 0) p.vs = 0;
    }
    // Les fruits qui sautent derrière les cases (Manager.genFruit, en plus
    // doux), en TROIS COUCHES : plus la couche est loin, plus ses fruits sont
    // petits, pâles et lents. Ils partent de n'importe où sur la largeur, vers
    // la gauche ou la droite, au hasard.
    if (!this.enGrille() && this.fruits.length < 14 && this.hasard(Math.round(12 / tmod) || 1) === 0) {
      const c = MENU_COUCHES[this.hasard(MENU_COUCHES.length)];
      const x = -10 + this.hasard(LARGEUR + 20);
      const f = { x, y: HAUTEUR + 60 * c.k, vx: (this.rng() * 2 - 1) * 1.6 * c.v, vy: -(6.5 + this.rng() * 3.5) * c.v,
        g: 0.25 * c.v, rot: 0, vr: (this.rng() * 2 - 1) * 8 * c.v, image: 1 + this.hasard(15),
        sx: this.hasard(2) * 2 - 1, k: c.k, alpha: c.alpha, z: c.z };
      // Rangés par couche, du fond vers l'avant : l'ordre de dessin.
      let i = this.fruits.length;
      while (i > 0 && this.fruits[i - 1].z > f.z) i--;
      this.fruits.splice(i, 0, f);
    }
    for (let i = 0; i < this.fruits.length; i++) {
      const f = this.fruits[i];
      f.vy += f.g * tmod;
      f.x += f.vx * tmod;
      f.y += f.vy * tmod;
      f.rot += f.vr * tmod;
      if (f.vy > 0 && f.y > HAUTEUR + 60) this.fruits.splice(i--, 1);
    }
    // Les cases glissent vers le centre ; les anciennes s'escamotent.
    for (const c of this.mList) c.x += (LARGEUR * 0.5 - c.x) * Math.min(1, 0.25 * tmod);
    for (let i = 0; i < this.dList.length; i++) {
      const c = this.dList[i];
      c.echelle *= Math.pow(0.7, tmod);
      if (c.echelle < 1) this.dList.splice(i--, 1);
    }
    // La grille garde son élan quand le doigt la lâche.
    if (this.enGrille() && !this.appui && this.defilVit) {
      this.defil = Math.max(0, Math.min(this.defilMax(), this.defil + this.defilVit * tmod));
      this.defilVit *= Math.pow(0.9, tmod);
      if (Math.abs(this.defilVit) < 0.1) this.defilVit = 0;
    }
    if (this.depart && this.dList.length === 0) {
      const d = this.depart;
      this.depart = null;
      this.evenement('mode', d);
    }
  }
}
// L'écran de réglage : les flèches de la difficulté.
const REGLAGE = { y: 154, moins: 62, plus: 178 };   // sous le cadre de l'épreuve : « difficulté » ne le chevauche plus

/*
 * L'ENTRAÎNEMENT — une épreuve choisie à l'accueil, en boucle, à la
 * difficulté choisie, sans défaite ni classement. Le compte des réussites
 * s'affiche sous la scène ; la croix en haut à droite (dans la scène)
 * ramène à l'accueil — l'événement `menu`.
 */
class Entrainement extends Socle {
  constructor(o) {
    super(o);
    this.estEntrainement = true;
    this.cleJeu = o && o.cle;
    this.dif = borner(0, Math.round(Number(o && o.dif) || 0), 100);
    this.gagnes = 0;
    this.rates = 0;
    const un = this.catalogue.filter((j) => j.cle === this.cleJeu);
    if (un.length) this.catalogue = un;
  }
  get nomJeu() { return this.catalogue[0] ? this.catalogue[0].nom : ''; }
  resultat(gagne) {
    if (gagne) this.gagnes++; else this.rates++;
    super.resultat(gagne);
  }
  apresFondu() { this.tirer(); this.lancer(); this.fonduEntrant(); }
  // (La croix de sortie du coin haut-droit est retirée : elle gênait certains
  // jeux. On sort par la pause — Échap — et « Menu principal ».)
}

/*
 * UN DÉFI : une épreuve, une difficulté fixe (DEFIS), `serie` manches à
 * enchaîner sans faute. À la première manche perdue, ou à la dernière gagnée,
 * l'événement `defiFini` rend la main à l'accueil (la fiche du défi), qui
 * range le fruit gagné.
 */
class Defi extends Entrainement {
  constructor(o) {
    const d = DEFIS.find((x) => x.niveau === Number(o && o.niveau)) || DEFIS[0];
    super(Object.assign({}, o, { dif: d.dif }));
    this.estDefi = true;
    this.defi = d;
    this.verdict = null;
  }
  get serie() { return this.defi.serie; }
  resultat(gagne) { this.verdict = !!gagne; super.resultat(gagne); }
  apresFondu() {
    if (this.verdict && this.gagnes < this.defi.serie) {   // manche suivante
      this.verdict = null;
      this.tirer(); this.lancer(); this.fonduEntrant();
      return;
    }
    this.fermer();
    this.evenement('defiFini', { cle: this.cleJeu, niveau: this.defi.niveau, gagne: !!this.verdict, manches: this.gagnes });
  }
}

const API = { Mc, Scene, Sprite, Phys, Part, Jeu, Socle, Arcade, Fever, Menu, Entrainement, Defi, DEFIS, DEFI_SERIE, ONGLETS, Temps,
  LARGEUR, HAUTEUR, IPS, TMOD_LISSAGE, TMOD_SAUT, CADENCE_FLASH, PROF, PALIERS, borner,
  dansContour, GRILLE, REGLAGE, MENU_PERSOS };

if (sousNode) module.exports = API;
else racine.MinifeverEngine = API;

})(typeof window !== 'undefined' ? window : globalThis);

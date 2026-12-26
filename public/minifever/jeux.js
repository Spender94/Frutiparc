/*
 * MiniFever — les MINI-JEUX, portés un à un des sources « mt ».
 *
 * Chacun tient dans le contrat du socle : une durée, un décor posé à l'init, une
 * image de jeu dans update(), et un verdict. Les formules sont celles des
 * sources, à la ligne près — c'est la seule façon d'obtenir la même sensation,
 * et le seul repère qu'on ait, faute de pouvoir faire tourner l'original.
 *
 * ── Les dessins ──
 *
 * Le SWF d'origine est obfusqué : ses symboles portent des noms tirés au sort.
 * scripts/extract-minifever-sprites.js rend leur vrai nom aux vingt-sept clips
 * de mini-jeu (par l'ordre des `registerClass`), mais pas aux clips que les jeux
 * accrochent à la volée — `mcBasketBall` et consorts sont perdus. On les
 * reconnaît donc à l'œil, sur un rendu, et on note la correspondance ICI, une
 * fois pour toutes. Les caractères d'un même jeu se suivent dans le binaire, ce
 * qui restreint la recherche au voisinage de son clip.
 *
 * ── Les échelles ──
 *
 * Les sources écrivent `skin._xscale = rayon*2`, en pourcentage : elles
 * supposent un dessin de cent unités de large. Les dessins réels s'en écartent
 * un peu (le ballon fait cent dix). On garde LE MÊME facteur que l'original,
 * pas la taille « juste » — c'est ce qu'on voyait à l'écran.
 */
'use strict';

(function (racine) {

const E = (typeof module !== 'undefined' && module.exports)
  ? require('./engine.js') : racine.MinifeverEngine;

const { Jeu, Temps, LARGEUR, HAUTEUR, PROF, borner, dansContour } = E;

/*
 * BASKET — « marque le panier ».
 *
 * Une flèche balaie de gauche à droite au-dessus du ballon ; l'appui la fige et
 * lance le tir. Le ballon doit passer PAR-DESSUS l'arceau puis redescendre entre
 * ses deux bords — d'où les deux points de rebond, un par bord, contre lesquels
 * il ricoche. Toucher le sol, c'est perdu. La difficulté rétrécit le panier et
 * accélère le balayage.
 *
 * Dessins (voisins de gameBasket #492, identifiés au rendu) :
 *   sym488  l'arceau et son filet, six images — l'animation du panier marqué
 *   sym480  le ballon
 *   sym478  la flèche de visée, pointée vers la droite au repos
 */
class Basket extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 200;
  }

  init() {
    super.init();
    // PANIER
    this.rayonPanier = (110 - this.dif * 0.4) * 0.5;
    this.panier = this.attacher('sym488', PROF.SPRITE);
    this.panier.x = LARGEUR / 2;
    this.panier.y = 50;
    this.panier.arreter();
    this.panier.sx = this.rayonPanier * 2 / 100;
    this.panier.sy = this.rayonPanier * 2 / 100;
    // La hauteur du clip une fois mis à l'échelle : c'est elle qui dit jusqu'où
    // descend le filet (`basket._height` des sources).
    const b = this.panier.boite || { y0: 0, y1: 85 };
    this.hauteurPanier = (b.y1 - b.y0) * this.panier.sy;

    // Les deux bords de l'arceau : le ballon ricoche dessus.
    this.points = [];
    for (let i = 0; i < 2; i++) {
      this.points.push({ x: this.panier.x + this.rayonPanier * (i * 2 - 1), y: this.panier.y });
    }

    // BALLON
    this.rayonBallon = this.rayonPanier * 0.5;
    this.ballon = this.nouveauPhys('sym480');
    this.ballon.x = LARGEUR * 0.5;
    this.ballon.y = HAUTEUR - this.rayonBallon;
    this.ballon.peau.sx = this.rayonBallon * 2 / 100;
    this.ballon.peau.sy = this.rayonBallon * 2 / 100;
    this.ballon.flPhys = false;
    this.ballon.init();

    // FLÈCHE
    this.fleche = this.attacher('sym478', PROF.SPRITE);
    this.fleche.x = this.ballon.x;
    this.fleche.y = this.ballon.y;
    this.fleche.rot = -90;

    this.flPoint = false;
    this.flEtaitHaut = false;
    this.decal = 0;
    this.angle = this.socle ? this.socle.hasard(628) : 0;
  }

  update() {
    super.update();
    switch (this.etape) {
      case 1: {
        // La visée balaie en cosinus — plus vite quand c'est dur.
        const vitesse = (4 + this.dif * 0.05) * Temps.tmod;
        this.decal = (this.decal + vitesse) % 628;
        this.angle = Math.cos(this.decal / 100) * 0.9 - 1.57;
        this.fleche.rot = this.angle / (Math.PI / 180);
        if (this.socle && this.socle.flPresse) this.lancer();
        break;
      }
      case 2: {
        const b = this.ballon;
        if (this.flPoint) {
          // Les bords de l'arceau : un ricochet, et le ballon part en toupie.
          for (const p of this.points) {
            if (b.distance(p) < this.rayonBallon) {
              const vit = Math.sqrt(b.vitx * b.vitx + b.vity * b.vity);
              const a = b.angle(p);
              b.x = p.x - Math.cos(a) * this.rayonBallon;
              b.y = p.y - Math.sin(a) * this.rayonBallon;
              b.vitx = -Math.cos(a) * vit;
              b.vity = -Math.sin(a) * vit;
              b.vitr = this.aleatoire() * 10;
            }
          }
        } else if (b.y + this.rayonBallon < this.panier.y) {
          // Le ballon est monté au-dessus de l'arceau : il passe devant, et les
          // rebonds s'activent.
          this.flPoint = true;
          this.scene.devant(this.panier);
        }

        // Les murs.
        if (b.x < this.rayonBallon || b.x > LARGEUR - this.rayonBallon) {
          b.vitx *= -1;
          b.x = borner(this.rayonBallon, b.x, LARGEUR - this.rayonBallon);
          b.vitr = this.aleatoire() * 10;
        }
        // Le sol : c'est perdu.
        if (b.y > HAUTEUR - (this.rayonBallon + 10)) {
          b.vity *= -0.8;
          b.y = HAUTEUR - (this.rayonBallon + 10);
          this.gagne(false);
        }

        // La caméra suit le ballon vers le haut.
        const y = b.y - HAUTEUR / 2;
        const d = this.decalY - Math.max(0, -y);
        this.decalY -= d * 0.2 * Temps.tmod;

        // Le verdict : redescendre sous l'arceau, entre ses deux bords.
        const haut = b.y < this.panier.y;
        if (this.flEtaitHaut && this.flPoint && !haut) {
          if (Math.abs(this.panier.x - b.x) < this.rayonPanier) {
            this.panier.jouer();
            this.gagne(true);
          }
        }
        this.flEtaitHaut = haut;

        b.peau.x = b.x;
        b.peau.y = b.y;

        // Le filet retient le ballon marqué, puis l'amortit.
        if (this.gagnant && b.y < this.panier.y + this.hauteurPanier) {
          let min = this.points[0].x + this.rayonBallon;
          let max = this.points[1].x - this.rayonBallon;
          if (b.x < min || b.x > max) {
            b.x = borner(min, b.x, max);
            b.vitx *= -1;
          }
          min *= 0.2;
          max *= 0.2;
          if (b.x < min || b.x > max) b.vitx *= Math.pow(0.95, Temps.tmod);
        }
        break;
      }
      default: break;
    }
  }

  lancer() {
    if (this.etape !== 1) return;
    const force = 30;
    this.etape = 2;
    // SUR LE FIL : le tir est joué avant la fin du chrono, son issue ne se
    // juge qu'après — le temps qui s'épuise ne le compte plus perdu.
    this.flHorsTemps = true;
    this.ballon.flPhys = true;
    this.ballon.vitx = Math.cos(this.angle) * force;
    this.ballon.vity = Math.sin(this.angle) * force;
    this.fleche.enlever();
  }
}

/*
 * LANDER — « pose-toi sur la plateforme ».
 *
 * Le module tombe ; la souris l'incline, l'appui allume la poussée. Il faut
 * arriver sur la plateforme à plat et lentement — moins d'une unité de vitesse
 * dans chaque sens — sinon il explose. La difficulté rétrécit la plateforme.
 *
 * Dessins (voisins de gameLander #476) :
 *   sym467  le module et son pilote, deux images — réacteur éteint / allumé
 *   sym474  la plateforme
 *   sym16   la bouffée de fumée de l'explosion, quinze images
 */
class Lander extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 200;
  }

  init() {
    super.init();
    this.angle = -1.57;
    this.puissance = 0.25;
    this.flEtaitHaut = false;

    // MODULE
    this.rayonModule = 11;
    this.module = this.nouveauPhys('sym467');
    this.module.x = LARGEUR * 0.5;
    this.module.y = HAUTEUR * 0.5;
    this.module.poids = 0.04;
    this.module.peau.arreter();
    this.module.init();

    // PLATEFORME
    this.rayonPlate = (110 - this.dif) * 0.5;
    this.plate = this.attacher('sym474', PROF.SPRITE);
    const r = this.rayonPlate + 10;
    this.plate.x = r + this.socle.hasard(Math.round(LARGEUR - r * 2));
    this.plate.y = HAUTEUR - 15;
    this.plate.sx = (this.rayonPlate - 6) * 2 / 100;
  }

  update() {
    switch (this.etape) {
      case 1: {
        // L'inclinaison suit la souris, mollement.
        const vise = ((this.sourisX / LARGEUR) * 2 - 1) * 1.2 - 1.57;
        this.angle += (vise - this.angle) * 0.1 * Temps.tmod;
        this.module.peau.rot = this.angle / 0.0175;

        const pousse = !!(this.socle && this.socle.flPresse);
        if (pousse) {
          this.module.vitx += Math.cos(this.angle) * this.puissance;
          this.module.vity += Math.sin(this.angle) * this.puissance;
        }
        this.module.peau.allerA(pousse ? 2 : 1);

        const haut = this.module.y + this.rayonModule < this.plate.y;
        const dedans = Math.abs(this.module.x - this.plate.x) < this.rayonPlate;
        if (!haut) {
          if (dedans) this.poser();
          if (this.module.y + this.rayonModule > LARGEUR - 6) this.exploser();
        }
        this.flEtaitHaut = haut;
        break;
      }
      default: break;
    }
    super.update();
  }

  /** À plat, lentement, et par le dessus : sinon c'est un crash. */
  poser() {
    const m = this.module;
    const da = -1.57 - this.angle;
    if (Math.abs(m.vitx) < 1 && Math.abs(m.vity) < 1 && da < 0.1 && this.flEtaitHaut) {
      m.flPhys = false;
      m.vitx = 0;
      m.vity = 0;
      m.peau.allerA(1);
      m.peau.rot = -90;
      this.gagne(true);
      this.etape = 2;
    } else {
      this.exploser();
    }
  }

  exploser() {
    for (let i = 0; i < 10; i++) {
      const p = this.nouvellePart('sym16');
      const a = this.aleatoire() * 6.28;
      const vit = 0.5 + this.socle.hasard(6);
      p.x = this.module.x;
      p.y = this.module.y;
      p.vitx = Math.cos(a) * vit;
      p.vity = Math.sin(a) * vit;
      p.echelle = 50 + this.socle.hasard(50);
      p.poids = 0.1;
      p.minuteur = 10 + this.socle.hasard(10);
      p.fonduType = 1;
      p.init();
      p.peau.allerA(i + 1);
    }
    this.module.tuer();
    this.gagne(false);
    this.etape = 2;
  }
}

/*
 * PONG — « ne laisse pas passer la balle ».
 *
 * Une raquette à droite, une balle qui va et vient. La renvoyer suffit ; tenir
 * jusqu'au bout du chrono, c'est gagné — d'où le `horsTemps` qui donne la
 * victoire au lieu de la défaite. Le point de contact sur la raquette décide de
 * l'angle de renvoi. La difficulté accélère la balle et raccourcit la raquette.
 *
 * Le départ est amorti : la balle est immobile, puis prend sa vitesse en une
 * cinquantaine d'images, le temps que `startCoef` s'annule. Les sources s'y
 * prennent d'une façon retorse — la physique avance la balle, et le jeu la
 * retranche.
 *
 * Dessins (voisins de gamePong #285) :
 *   sym279        mcPongBall — la balle, une pastille lumineuse dessinée sur
 *                 trois cents unités
 *   sym283_base   le fût de la raquette (« base » dans mcPad), cent unités de
 *                 haut : attachElements l'étire à padRay·2 (base._yscale)…
 *   sym283_bouts  …et pose ses deux bouts arrondis, « s1 » en haut et « s2 »
 *                 retourné en bas, à ±padRay (s1._y / s2._y) : les bouts
 *                 gardent leur forme, la raquette ne s'écrase pas
 *   sym19         mcPartVanisher — la traînée : un segment posé de la balle à
 *                 sa position précédente, qui s'AMINCIT en vingt images (sa
 *                 propre pellicule, _yscale 100 → 1) puis se retire
 *                 (obj.kill() à l'image 21). Posé après la balle, au même
 *                 plan : il passe devant.
 */
class Pong extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 200;
    this.airFriction = 1;
  }

  init() {
    super.init();
    this.vitesse = 5 + this.dif * 0.15;
    this.rayonRaquette = 30 - this.dif * 0.1;
    this.rayonBalle = 5;
    this.flEtaitGauche = true;
    this.coefDepart = 1;
    this.avant = null;

    // BALLE
    this.balle = this.nouveauPhys('sym279');
    const a = 3.14 + (this.aleatoire() * 2 - 1) * 0.5;
    this.balle.x = LARGEUR - 20;
    this.balle.y = HAUTEUR * 0.5;
    this.balle.vitx = Math.cos(a) * this.vitesse;
    this.balle.vity = Math.sin(a) * this.vitesse;
    this.balle.flPhys = false;
    this.balle.peau.sx = this.rayonBalle * 2 / 100;
    this.balle.peau.sy = this.rayonBalle * 2 / 100;
    this.balle.init();

    // RAQUETTE — un sprite, et ses trois morceaux qui le suivent.
    this.raquette = this.nouveauSprite('sym283_base');
    this.raquette.x = LARGEUR - 14;
    this.raquette.y = HAUTEUR * 0.5;
    this.raquette.peau.sy = this.rayonRaquette * 2 / 100;     // base._yscale = padRay·2
    this.raquette.init();
    this.bout1 = this.attacher('sym283_bouts', PROF.SPRITE);  // s1
    this.bout1.allerA(1);
    this.bout2 = this.attacher('sym283_bouts', PROF.SPRITE);  // s2, retourné
    this.bout2.allerA(2);
    this.placerBouts();
  }

  /** s1._y = -padRay, s2._y = padRay : les bouts suivent la raquette. */
  placerBouts() {
    const r = this.raquette;
    this.bout1.x = r.x; this.bout1.y = r.y - this.rayonRaquette;
    this.bout2.x = r.x; this.bout2.y = r.y + this.rayonRaquette;
  }

  /** Le chrono qui s'épuise, ici, c'est la victoire. */
  horsTemps() { this.gagne(true); }

  update() {
    super.update();
    this.placerBouts();
    if (this.etape !== 1) return;
    const b = this.balle;
    this.coefDepart = Math.max(0, this.coefDepart - 0.02 * Temps.tmod);
    b.x -= b.vitx * Temps.tmod * this.coefDepart;
    b.y -= b.vity * Temps.tmod * this.coefDepart;

    const r = this.rayonBalle;
    if (b.x < r) { b.x = r; b.vitx *= -1; }
    if (b.y < r || b.y > HAUTEUR - r) {
      b.y = borner(r, b.y, HAUTEUR - r);
      b.vity *= -1;
    }

    const gauche = b.x < this.raquette.x;
    if (!gauche && this.flEtaitGauche) {
      const d = b.y - this.raquette.y;
      if (Math.abs(d) < r + this.rayonRaquette) {
        b.x = this.raquette.x - r;
        b.peau.x = b.x;
        const a = 3.14 - (d / (r + this.rayonRaquette)) * 0.8;
        b.vitx = Math.cos(a) * this.vitesse;
        b.vity = Math.sin(a) * this.vitesse;
      } else {
        this.gagne(false);
      }
    }
    this.flEtaitGauche = gauche;

    // La raquette rejoint la souris à mi-chemin, chaque image.
    this.raquette.y += (this.sourisY - this.raquette.y) * 0.5 * Temps.tmod;

    // La traînée : newSprite("mcPartVanisher") entre les deux dernières
    // positions — sa pellicule l'amincit, puis il se retire seul.
    if (this.avant) {
      const t = this.nouvellePart('sym19', PROF.SPRITE);
      t.x = b.x;
      t.y = b.y;
      const a = t.angle(this.avant);
      const d = t.distance(this.avant);
      t.flPhys = false;
      t.init();
      // Après init() (qui pose l'échelle des particules) : le segment s'étire
      // sur la distance parcourue, à l'épaisseur de la balle.
      t.peau.sx = d / 100;
      t.peau.sy = this.rayonBalle * 2 / 100;
      t.peau.rot = a / 0.0174;
      t.peau.finit = true;
      t.peau.jouer();
    }
    this.avant = { x: b.x, y: b.y };
  }
}

/*
 * FLOWER — « fais pousser la fleur ».
 *
 * Un nuage passe et repasse ; chaque appui lâche une goutte et le nuage
 * rétrécit d'autant. La goutte doit tomber au pied de la fleur : plus elle
 * tombe près, plus la fleur pousse. Le nuage épuisé sans fleur poussée, c'est
 * perdu. La difficulté raccourcit le chrono, réduit le nuage et l'accélère.
 *
 * Dessins (voisins de gameFlower #446) :
 *   sym426  le nuage
 *   sym424  la goutte
 *   sym422  les éclaboussures
 *   sym444  la fleur, dix-sept images — c'est sa pellicule qui EST la pousse
 */
class Flower extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 250 - this.dif * 1.5;
    super.init();
    this.vitesse = 8 + this.dif * 0.2;
    this.taille = 70 - this.dif * 0.3;
    this.decal = 0;
    this.pousse = 0;
    this.sol = HAUTEUR - 34;
    this.gouttes = [];

    // NUAGE
    this.nuage = this.attacher('sym426', PROF.SPRITE);
    this.nuage.x = LARGEUR * 0.5;
    this.nuage.y = 30;
    this.nuage.sx = this.taille / 100;
    this.nuage.sy = this.taille / 100;
    const b = this.nuage.boite || { x0: -20, x1: 20 };
    this.largeurNuage = b.x1 - b.x0;

    // FLEUR
    this.fleur = this.attacher('sym444', PROF.SPRITE);
    const m = 60;
    this.fleur.x = m + this.socle.hasard(LARGEUR - 2 * m);
    this.fleur.y = (this.sol + HAUTEUR) * 0.5;
    this.fleur.arreter();
  }

  update() {
    if (this.etape === 1) {
      // Le nuage balaie la scène, en restant entier à l'écran.
      this.decal = (this.decal + this.vitesse * Temps.tmod) % 628;
      const m = LARGEUR * 0.5;
      const demi = this.largeurNuage * this.nuage.sx * 0.5;
      this.nuage.x = m + Math.cos(this.decal / 100) * (m - demi);
      // Il fond vers sa taille cible, moitié-moitié à chaque image.
      this.nuage.sx = this.nuage.sx * 0.5 + (this.taille / 100) * 0.5;
      this.nuage.sy = this.nuage.sx;

      this.bougerGouttes();

      if (this.taille === 0 && this.gouttes.length === 0) this.gagne(false);
    }
    super.update();
  }

  click() {
    if (this.taille <= 0) return;
    this.taille = Math.max(0, this.taille - 10);
    const g = this.nouveauPhys('sym424');
    g.x = this.nuage.x;
    g.y = this.nuage.y + 20;
    g.poids = 0.5;
    g.init();
    this.gouttes.push(g);
  }

  /** Une goutte tombée au sol : la fleur pousse, et ça éclabousse. */
  bougerGouttes() {
    for (let i = 0; i < this.gouttes.length; i++) {
      const g = this.gouttes[i];
      if (g.y <= this.sol) continue;
      const d = Math.abs(g.x - this.fleur.x);
      const limite = 30;
      if (d < limite) this.grandir((limite - d) * 0.02);
      for (let n = 0; n < 10; n++) {
        const p = this.nouvellePart('sym422');
        p.x = g.x;
        p.y = g.y;
        p.vitx = 6 * (this.aleatoire() * 2 - 1);
        p.vity = -(2 + this.aleatoire() * 6);
        p.echelle = 40 + this.socle.hasard(60);
        p.poids = 0.3;
        p.flPhys = true;
        p.minuteur = 10 + this.socle.hasard(10);
        p.fonduType = 1;
        p.init();
      }
      g.tuer();
      this.gouttes.splice(i, 1);
      i--;
    }
  }

  grandir(s) {
    this.pousse = Math.min(this.pousse + s, 1);
    this.fleur.allerA(Math.floor(this.pousse * (this.fleur.nbImages - 1)) + 1);
    if (this.pousse === 1) this.gagne(true);
  }
}

/*
 * ASTERO — « nettoie le champ d'astéroïdes ».
 *
 * Un Asteroids complet en trois secondes. Le vaisseau se tourne vers la souris
 * et la rejoint quand on ne tire pas ; l'appui tire, et le tir immobilise. Un
 * astéroïde touché se casse en deux moitiés plus petites et plus rapides, deux
 * fois de suite — les rendre tous, c'est gagné ; s'en prendre un, c'est perdu.
 * Tout ce qui sort d'un bord rentre par l'autre. La difficulté ajoute des
 * rochers.
 *
 * Comme Pong, le départ est amorti par `startCoef` : la physique avance les
 * rochers, le jeu les retranche, et ils se dégèlent en une soixantaine
 * d'images.
 *
 * Dessins (voisins de gameAstero #330) :
 *   sym316  le vaisseau
 *   sym318  l'astéroïde, cent unités — mis à l'échelle en pourcentage
 *   sym314  le tir
 *   sym328  l'explosion du vaisseau, dix-sept images de feu
 *   sym312  la poussière d'un rocher qui se casse, vingt-six images
 */
class Astero extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 320;
    this.airFriction = 1;
  }

  init() {
    super.init();
    this.angle = 0;
    this.repos = 0;                    // `cool` : le délai entre deux tirs
    this.coefDepart = 1;
    this.tirs = [];
    this.rochers = [];

    this.vaisseau = this.nouveauPhys('sym316');
    this.vaisseau.x = LARGEUR * 0.5;
    this.vaisseau.y = HAUTEUR * 0.5;
    this.vaisseau.flPhys = false;
    this.vaisseau.init();

    const max = 1 + Math.floor(this.dif * 0.07);
    for (let i = 0; i < max; i++) {
      const r = this.nouveauRocher(50);
      const a = (i / max) * 6.28;
      r.x = this.vaisseau.x + Math.cos(a) * 70;
      r.y = this.vaisseau.y + Math.sin(a) * 70;
      const a2 = this.socle.hasard(628) / 100;
      r.vitx = Math.cos(a2);
      r.vity = Math.sin(a2);
      r.flPhys = false;
      r.init();
    }
  }

  nouveauRocher(taille) {
    const r = this.nouveauPhys('sym318');
    r.peau.sx = taille / 100;
    r.peau.sy = taille / 100;
    r.taille = taille;                 // `skin._xscale` des sources, en unités
    r.flPhys = false;
    this.rochers.push(r);
    return r;
  }

  /** Une explosion : le clip joue sa pellicule, puis s'efface. */
  eclat(cle, x, y, echelle, rot) {
    const p = this.nouvellePart(cle);
    p.flPhys = false;
    p.x = x;
    p.y = y;
    p.echelle = echelle;
    p.fonduSeuil = 0;                  // le dessin s'éteint tout seul
    p.init();
    p.peau.jouer();
    p.minuteur = p.peau.nbImages;
    if (rot !== undefined) p.peau.rot = rot;
    return p;
  }

  update() {
    if (this.etape === 1) {
      this.coefDepart = Math.max(0, this.coefDepart - 0.015 * Temps.tmod);
      this.bougerVaisseau();
      this.bougerRochers();
      this.suivreTirs();
    }
    super.update();
  }

  bougerVaisseau() {
    // Le vaisseau détruit ne pilote plus rien : les sources laissaient AS2
    // avaler les appels sur `null`, ici il faut le dire.
    if (!this.vaisseau) return;
    const v = this.vaisseau;
    this.repos = Math.max(0, this.repos - Temps.tmod);
    const m = { x: this.sourisX, y: this.sourisY };
    let da = v.angle(m) - this.angle;
    while (da > 3.14) da -= 6.28;
    while (da < -3.14) da += 6.28;
    this.angle += da * 0.5 * Temps.tmod;
    v.peau.rot = this.angle / 0.0174;

    if (this.socle && this.socle.flPresse) {
      if (this.repos === 0 && this.gagnant === null) {
        const t = this.nouveauPhys('sym314');
        const ca = Math.cos(this.angle);
        const sa = Math.sin(this.angle);
        t.x = v.x + ca * 8;
        t.y = v.y + sa * 8;
        t.vitx = ca * 4;
        t.vity = sa * 4;
        t.flPhys = false;
        t.peau.rot = this.angle / 0.0174;
        t.duree = 100;
        t.init();
        this.tirs.push(t);
        this.repos = 2.5;
      }
    } else {
      // Sans tir, le vaisseau se laisse porter vers la souris — d'autant moins
      // qu'il doit encore tourner pour lui faire face.
      const d = v.distance(m);
      const vit = borner(0, (d - Math.abs(da) * 5) * 0.005, 0.5);
      v.vitx += Math.cos(this.angle) * vit * (1 - this.coefDepart);
      v.vity += Math.sin(this.angle) * vit * (1 - this.coefDepart);
    }
    const f = Math.pow(0.95, Temps.tmod);
    v.vitx *= f;
    v.vity *= f;
    this.replier(v, 10);
  }

  bougerRochers() {
    for (const r of this.rochers) {
      r.x -= r.vitx * Temps.tmod * this.coefDepart;
      r.y -= r.vity * Temps.tmod * this.coefDepart;
      if (this.vaisseau && r.distance(this.vaisseau) < r.taille * 0.5 + 4) {
        this.eclat('sym328', this.vaisseau.x, this.vaisseau.y, 50);
        this.vaisseau.tuer();
        this.vaisseau = null;
        this.gagne(false);
      }
      this.replier(r, r.taille * 0.5);
    }
  }

  suivreTirs() {
    for (let i = 0; i < this.tirs.length; i++) {
      const t = this.tirs[i];
      let mort = false;
      for (let n = 0; n < this.rochers.length; n++) {
        const r = this.rochers[n];
        if (t.distance(r) >= r.taille * 0.5) continue;
        // Un rocher assez gros se casse en deux moitiés plus vives.
        if (r.taille > 20) {
          const ang = this.socle.hasard(628) / 100;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const ns = r.taille * 0.5;
          const vit = Math.sqrt(r.vitx * r.vitx + r.vity * r.vity) * 1.2;
          for (let ii = 0; ii < 2; ii++) {
            const sens = ii * 2 - 1;
            const nr = this.nouveauRocher(ns);
            nr.x = r.x + ca * ns * 0.5 * sens;
            nr.y = r.y + sa * ns * 0.5 * sens;
            nr.vitx = ca * vit * sens;
            nr.vity = sa * vit * sens;
            nr.flPhys = false;
            nr.init();
          }
        }
        this.eclat('sym312', r.x, r.y, r.taille * 2, this.socle.hasard(360));
        r.tuer();
        this.rochers.splice(n, 1);
        mort = true;
        break;
      }
      t.duree -= Temps.tmod;
      if (t.duree < 0) mort = true;
      else if (t.duree < 10) t.peau.alpha = t.duree / 10;
      this.replier(t, 8);
      if (mort) { t.tuer(); this.tirs.splice(i, 1); i--; }
    }
    if (this.rochers.length === 0) this.gagne(true);
  }

  /** checkWarp : ce qui sort d'un bord rentre par l'autre. */
  replier(o, m) {
    if (o.x < -m) o.x = LARGEUR + m + (o.x + m);
    if (o.x > LARGEUR + m) o.x = -m + (o.x - (LARGEUR + m));
    if (o.y < -m) o.y = HAUTEUR + m + (o.y + m);
    if (o.y > HAUTEUR + m) o.y = -m + (o.y - (HAUTEUR + m));
  }
}

/*
 * PARACHUTE — « pose la fourmi sur la feuille ».
 *
 * Une fourmi descend en parachute ; un moulin à vent suit la souris et souffle
 * dessus quand il tourne — l'appui le fait tourner. Il faut la poser sur la
 * feuille qui glisse au ras du sol. La difficulté rétrécit la feuille et
 * l'accélère.
 *
 * Dessins (voisins de gameParachute #406) :
 *   sym404        la fourmi sous son parachute. L'obfuscation n'a pas touché
 *                 les étiquettes de pellicule : « $landing » est posée sur
 *                 l'image 7 (un stop() l'arrête à la 19), « $ploufing » sur la
 *                 21 (stop() à la 29, une image VIDE : la fourmi a coulé). En
 *                 vol, la pellicule est ARRÊTÉE sur l'image 1 —
 *                 attachElements appelle skin.stop().
 *   sym382_corps  le mât du moulin, neuf images d'inclinaison (prevFrame /
 *                 nextFrame) ; à l'image 5, le moulin vu de face, d'un bloc.
 *   sym379_pales  L'HÉLICE, à part : c'est le clip « fan.fan.fan » des
 *                 sources, que moveFan fait tourner de rotSpeed à chaque
 *                 image (`fan.fan.fan._rotation += rotSpeed`). Dans le SWF,
 *                 elle vit dans le clip « fan » (#380), écrasé en largeur
 *                 selon l'inclinaison — l'hélice vue de biais. Le moteur ne
 *                 sait que translation, rotation et échelle : l'écrasement
 *                 passe par l'échelle du Mc, et la rotation de l'hélice par
 *                 l'image (soixante-douze états, un tous les cinq degrés),
 *                 qui porte la rotation DANS le dessin, sous l'écrasement.
 *   sym384        la feuille
 */
const PARA_LANDING = [7, 19];
const PARA_PLOUF = [21, 29];
// Le clip « fan » (#380) dans le moulin, image par image : [échelle x,
// échelle y, x, y]. null à l'image 5 : le moulin de face n'a pas d'hélice à
// part — le clip n'existe pas, et il RENAÎT à l'image suivante avec une
// hélice remise à zéro.
const PARA_PALES = [
  [0.499, 1.001, -20.05, 0], [0.5103, 1.001, -19.6, 0], [0.5439, 1.001, -18.25, 0],
  [0.6, 1.001, -16, 0], null, [0.6, 1.001, 16, 0], [0.5888, 1.0012, 16.45, 0],
  [0.5551, 1.0015, 17.8, 0], [0.499, 1.0021, 20, 0],
];
const PARA_ETATS_PALES = 72;      // sym379_pales : un état tous les cinq degrés

class Parachute extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 140;
  }

  init() {
    super.init();
    this.rayonFeuille = 40 - this.dif * 0.1;
    this.vitesseFeuille = 0.5 + this.dif * 0.06;
    this.sensFeuille = this.socle.hasard(2) * 2 - 1;
    this.rayonPara = 25;
    this.solFeuille = HAUTEUR - 15;
    this.vitRotation = 0;
    this.rotPales = 0;            // fan.fan.fan._rotation
    this.flEtaitHaut = false;
    this.decalPose = 0;

    // FEUILLE — le tirage des sources ne retranche le rayon QUE d'un côté.
    this.feuille = this.attacher('sym384', PROF.SPRITE);
    this.feuille.x = this.rayonFeuille + this.socle.hasard(Math.round(LARGEUR - this.rayonFeuille));
    this.feuille.y = this.solFeuille;
    this.feuille.sx = this.rayonFeuille * 2 / 100;
    this.feuille.sy = this.rayonFeuille * 2 / 100;

    // MOULIN — le mât, puis l'hélice par-dessus (profondeur 3 dans le clip).
    this.moulin = this.attacher('sym382_corps', PROF.SPRITE);
    this.moulin.x = LARGEUR * 0.5;
    this.moulin.y = HAUTEUR * 0.5 - 20;
    this.moulin.arreter();
    this.pales = this.attacher('sym379_pales', PROF.SPRITE);
    this.pales.arreter();
    this.placerPales();

    // PARACHUTE
    this.para = this.nouveauPhys('sym404');
    this.para.x = LARGEUR * 0.5;
    this.para.y = HAUTEUR * 0.5;
    this.para.vitr = 0;
    this.para.flPhys = false;
    // skin._xscale = paraRay·2 : la fourmi à 50 %.
    this.para.peau.sx = this.rayonPara * 2 / 100;
    this.para.peau.sy = this.rayonPara * 2 / 100;
    this.para.peau.arreter();
    this.para.init();
    this.anim = null;             // en vol, la pellicule reste sur l'image 1
  }

  update() {
    switch (this.etape) {
      case 1: {
        this.bougerFeuille();

        // La gravité, à la main (le phys est éteint).
        this.para.y += 0.75 * Temps.tmod;

        // Le souffle du moulin, s'il est à moins de soixante pixels.
        const dx = this.para.x - this.moulin.x;
        const gauche = dx > 0;
        if (Math.abs(dx) < 60) {
          const force = this.vitRotation * (gauche ? 1 : -1);
          this.para.vitx += force * 0.02;
          this.para.vitr -= force * 0.05;
        }

        // La fourmi se redresse d'elle-même.
        this.para.vitr -= borner(-1, this.para.peau.rot * 0.05, 1) * Temps.tmod;
        this.para.vitr *= Math.pow(0.95, Temps.tmod);

        // Les murs.
        if (this.para.x < this.rayonPara || this.para.x > LARGEUR - this.rayonPara) {
          this.para.vitx *= -0.5;
          this.para.x = borner(this.rayonPara, this.para.x, LARGEUR - this.rayonPara);
        }

        this.bougerMoulin();

        // L'atterrissage : le point sous la fourmi, incliné avec elle.
        const y = this.para.y + Math.cos(this.para.peau.rot * 0.0175) * this.rayonPara;
        const haut = y < this.solFeuille;
        if (!haut) {
          if (this.flEtaitHaut) {
            const d = this.para.x - this.feuille.x;
            if (Math.abs(d) < this.rayonFeuille) {
              this.decalPose = d;
              this.atterrir(true);
            }
          }
          if (y > this.solFeuille + 10) this.atterrir(false);
        }
        this.flEtaitHaut = haut;
        break;
      }
      case 2:
        this.bougerFeuille();
        this.para.x = this.feuille.x + this.decalPose;
        // fan._alpha *= 0.5 : le moulin s'efface, hélice comprise.
        this.moulin.alpha *= 0.5;
        this.placerPales();
        break;
      default: break;
    }
    // La pellicule de la fourmi : gotoAndPlay(étiquette), une image par image,
    // jusqu'au stop() du segment.
    if (this.anim && this.para.vivant) {
      this.para.peau.allerA(this.anim.image);
      if (this.anim.image < this.anim.fin) this.anim.image += 1;
    }
    super.update();
  }

  bougerFeuille() {
    this.feuille.x += this.sensFeuille * this.vitesseFeuille;
    if (this.feuille.x < this.rayonFeuille || this.feuille.x > LARGEUR - this.rayonFeuille) {
      this.sensFeuille *= -1;
      this.feuille.x = borner(this.rayonFeuille, this.feuille.x, LARGEUR - this.rayonFeuille);
    }
  }

  /** Parachute.moveFan, ligne à ligne. */
  bougerMoulin() {
    const m = this.moulin;
    m.x = m.x * 0.5 + this.sourisX * 0.5;
    m.y = m.y * 0.5 + this.sourisY * 0.5;
    // L'inclinaison : une image de pellicule par image, sans boucler.
    const gauche = (this.para.x - m.x) > 0;
    m.image = borner(1, m.image + (gauche ? -1 : 1), m.nbImages);
    m.rot = (this.para.y - m.y) * 0.2 * (gauche ? 1 : -1);
    // L'appui lance les pales ; elles s'essoufflent seules.
    if (this.socle && this.socle.flPresse) this.vitRotation += 1 * Temps.tmod;
    this.vitRotation *= Math.pow(0.95, Temps.tmod);
    // fan.fan.fan._rotation += rotSpeed — sans tmod, comme la source. À
    // l'image 5 le clip de l'hélice n'existe pas : rien ne tourne, et il
    // renaîtra à zéro.
    if (PARA_PALES[m.image - 1]) this.rotPales = (this.rotPales + this.vitRotation) % 360;
    else this.rotPales = 0;
    this.placerPales();
  }

  /**
   * L'hélice suit le moulin : sa place dans le clip (tournée avec lui), son
   * écrasement selon l'inclinaison, et sa propre rotation par l'image.
   */
  placerPales() {
    const m = this.moulin;
    const p = PARA_PALES[m.image - 1];
    this.pales.visible = !!p;
    if (!p) return;
    const r = m.rot * Math.PI / 180;
    this.pales.x = m.x + Math.cos(r) * p[2] - Math.sin(r) * p[3];
    this.pales.y = m.y + Math.sin(r) * p[2] + Math.cos(r) * p[3];
    this.pales.rot = m.rot;
    this.pales.sx = p[0];
    this.pales.sy = p[1];
    this.pales.alpha = m.alpha;
    const pas = 360 / PARA_ETATS_PALES;
    const k = ((Math.round(this.rotPales / pas) % PARA_ETATS_PALES) + PARA_ETATS_PALES) % PARA_ETATS_PALES;
    this.pales.allerA(k + 1);
  }

  atterrir(reussi) {
    this.etape = 2;
    this.anim = reussi
      ? { image: PARA_LANDING[0], fin: PARA_LANDING[1] }
      : { image: PARA_PLOUF[0], fin: PARA_PLOUF[1] };
    this.gagne(reussi);
    this.para.peau.rot = 0;
    this.para.vitx = 0;
    this.para.vity = 0;
    this.para.vitr = 0;
  }
}

/*
 * GOBELET — le bonneteau.
 *
 * Une bille verte se cache sous un gobelet ; les gobelets descendent, se
 * mélangent par paires, et il faut cliquer le bon. La difficulté ajoute des
 * gobelets (quatre à six), des échanges (quatre à quatorze) et de la vitesse.
 * Après un mauvais choix, le jeu montre la solution.
 *
 * Dessins (voisins de gameGobelet #454) :
 *   sym452  le gobelet
 *   sym448  la bille verte
 *   sym450  l'ombre au sol
 */
class Gobelet extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 220;
  }

  init() {
    super.init();
    this.minuteur = 20;
    this.vitesse = 0.2 + this.dif * 0.003;
    this.nbGobelets = 4 + Math.round(this.dif / 50);
    this.taille = 30;
    this.flSoluce = false;
    this.pos = this.socle.hasard(this.nbGobelets);
    this.decal = 0;
    this.echanges = 0;
    this.paires = [];
    this.leves = [];

    const base = HAUTEUR - 30;
    const ec = (LARGEUR - this.nbGobelets * this.taille) / (this.nbGobelets + 1);
    this.gobelets = [];
    for (let i = 0; i < this.nbGobelets; i++) {
      const x = ec + this.taille * 0.5 + i * (ec + this.taille);
      const ombre = this.attacher('sym450', PROF.SPRITE);
      ombre.x = x; ombre.y = base;
      ombre.sx = this.taille / 100; ombre.sy = this.taille / 100;
      if (this.pos === i) this.poserBille(x, base);
      const mc = this.attacher('sym452', PROF.SPRITE);
      mc.x = x; mc.y = HAUTEUR * 0.5;
      mc.sx = this.taille / 100; mc.sy = this.taille / 100;
      this.gobelets.push({ mc, ombre, t: 4 * i, x });
    }
  }

  poserBille(x, y) {
    this.bille = this.attacher('sym448', PROF.SPRITE);
    this.bille.x = x; this.bille.y = y;
    this.bille.sx = this.taille / 100; this.bille.sy = this.taille / 100;
  }

  update() {
    const base = HAUTEUR - 30;
    switch (this.etape) {
      case 1:
        if (this.minuteur < 0) this.etape = 2;
        else this.minuteur -= Temps.tmod;
        break;
      case 2: {
        // Chaque gobelet attend son tour, puis descend coiffer sa place.
        let tous = true;
        for (const g of this.gobelets) {
          if (g.t < 0) {
            const d = base - g.mc.y;
            g.mc.y += Math.min(d * 0.2, 10) * Temps.tmod;
            if (Math.abs(d) < 0.5) g.mc.y = base;
            else tous = false;
          } else {
            g.t -= Temps.tmod;
            tous = false;
          }
        }
        if (tous) {
          this.echanges = 4 + Math.round(this.dif / 10);
          for (const g of this.gobelets) g.ombre.enlever();
          this.bille.enlever();
          this.melanger();
        }
        break;
      }
      case 3: {
        // L'échange : les deux gobelets décrivent chacun un demi-arc.
        this.decal = Math.min(this.decal + this.vitesse * Temps.tmod, 3.14);
        for (const p of this.paires) {
          for (let g = 0; g < 2; g++) {
            const mc = this.gobelets[p.list[g]].mc;
            const sens = g * 2 - 1;
            mc.x = p.x + Math.cos(this.decal) * p.d * sens;
            mc.y = base + Math.sin(this.decal * sens) * (4 + Math.abs(p.d) * 0.25);
          }
        }
        if (this.decal === 3.14) this.melanger();
        break;
      }
      case 4:
        for (const mc of this.leves) {
          const d = HAUTEUR * 0.5 - mc.y;
          mc.y += Math.min(d * 0.2, 10) * Temps.tmod;
        }
        // Perdu : la solution se montre pendant le fondu.
        if (this.gagnant === false && this.finTimer < 16 && this.leves.length < 2 && !this.flSoluce) {
          this.choisir(this.pos);
          this.flSoluce = true;
        }
        break;
      default: break;
    }
    super.update();
  }

  melanger() {
    this.echanges--;
    if (this.echanges === 0) { this.etape = 4; return; }
    this.etape = 3;
    this.decal = 0;
    this.paires = [];
    let max = 1;
    if (this.socle.hasard(Math.max(1, Math.round(this.dif))) > 20) max++;
    const restants = this.gobelets.map((_, i) => i);
    for (let i = 0; i < max && restants.length >= 2; i++) {
      const p = [];
      for (let g = 0; g < 2; g++) {
        const idx = this.socle.hasard(restants.length);
        p.push(restants[idx]);
        restants.splice(idx, 1);
      }
      const g0 = this.gobelets[p[0]], g1 = this.gobelets[p[1]];
      this.paires.push({ list: p, x: (g0.x + g1.x) * 0.5, d: (g0.x - g1.x) * 0.5 });
      this.scene.devant(g0.mc);
      this.scene.derriere(g1.mc);
      // L'échange d'OBJETS : les places gardent leur x, les gobelets circulent.
      const t = g0.mc; g0.mc = g1.mc; g1.mc = t;
      if (this.pos === p[0]) this.pos = p[1];
      else if (this.pos === p[1]) this.pos = p[0];
    }
  }

  /** L'appui : en phase de choix, le gobelet sous le doigt se lève. */
  click() {
    if (this.etape !== 4 || this.gagnant !== null) return;
    for (let i = 0; i < this.gobelets.length; i++) {
      const mc = this.gobelets[i].mc;
      if (this.leves.includes(mc)) continue;
      if (mc.contient(this.sourisX, this.sourisY)) { this.choisir(i); return; }
    }
  }

  choisir(i) {
    const mc = this.gobelets[i].mc;
    const ombre = this.attacher('sym450', PROF.SPRITE);
    ombre.x = mc.x; ombre.y = mc.y;
    ombre.sx = this.taille / 100; ombre.sy = this.taille / 100;
    if (i === this.pos) {
      this.poserBille(mc.x, mc.y);
      this.gagne(true);
    } else {
      this.gagne(false);
    }
    this.scene.devant(mc);
    this.leves.push(mc);
  }
}

/*
 * MARMITE — « suis la recette ».
 *
 * Neuf ingrédients tournent en ellipse au-dessus de la marmite ; le livre de
 * recette dit lesquels y jeter, DANS L'ORDRE. La souris fait tourner la ronde
 * (sa position gauche-droite donne la vitesse), le bas de l'écran remonte la
 * ronde et cache le livre, l'appui lâche l'ingrédient le plus proche du
 * centre. Un ingrédient hors recette, c'est perdu. La difficulté allonge la
 * recette (une à neuf étapes).
 *
 * Dessins (voisins de gameMarmite #204) :
 *   sym200  les ingrédients, douze images — la recette en affiche des copies
 *   sym187  le livre de recette
 *   sym202  le masque de la marmite — l'ingrédient lâché le reçoit (setMask) et
 *           disparaît DANS la soupe : la forme s'arrête à la courbe du bord
 *
 * Les sources (Marmite.mt) ont aussi une écume — updateBubble(), une bulle par
 * image dans une zone masquée. Elle est POSTÉRIEURE au SWF de développement :
 * le bytecode de la classe compilée n'a ni la méthode, ni son appel, ni le clip
 * mcPartMarmiteBubble parmi les symboles exportés. Le portage suit le SWF, la
 * seule version qui se lance — pas de bulles.
 */
// La matrice du sous-clip `page` dans sym187 : rotation de quinze degrés
// (a = cos, b = sin), calage en (-90.3, -93.9). Relevée dans le SWF.
const PAGE_LIVRE = { a: 0.9659271240234375, b: 0.258819580078125, x: -90.3, y: -93.9, rot: 15 };

class Marmite extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 460;
  }

  init() {
    super.init();
    this.rx = 100;
    this.ry = 60;
    this.nbIngredients = 9;
    this.decal = 0;
    this.centre = { x: LARGEUR * 0.5, y: 0 };
    this.posLivre = HAUTEUR;
    this.tombants = [];

    // LA RECETTE : un tirage sans remise, d'autant plus long que c'est dur.
    this.recette = [];
    const noms = [];
    for (let i = 0; i < this.nbIngredients; i++) noms.push(i);
    const max = 1 + this.dif * 0.08;
    for (let i = 0; i < max; i++) {
      const idx = this.socle.hasard(noms.length);
      this.recette.push(noms[idx]);
      noms.splice(idx, 1);
    }

    // LA RONDE
    this.ronde = [];
    for (let i = 0; i < this.nbIngredients; i++) {
      const mc = this.nouveauPhys('sym200');
      mc.x = LARGEUR * 0.5;
      mc.y = 0;
      mc.peau.allerA(i + 1);
      mc.init();
      mc.flPhys = false;
      this.ronde.push(mc);
    }

    // LE LIVRE, et sa page : les copies d'ingrédients de la recette,
    // accrochées UNE FOIS — la page montre la recette entière jusqu'au bout,
    // c'est au joueur de se souvenir d'où il en est. Grille de
    // attachElements : x = 16 + (i%4)·24, y = 30 + ⌊i/4⌋·24, échelle 50,
    // alpha 75, dans le sous-clip `page` du livre.
    this.livre = this.nouveauSprite('sym187');
    this.livre.x = LARGEUR * 0.5;
    this.livre.y = this.posLivre;
    this.livre.init();
    this.pageIcones = [];
    for (let i = 0; i < this.recette.length; i++) {
      const mc = this.attacher('sym200', PROF.SPRITE);
      mc.allerA(this.recette[i] + 1);
      mc.sx = 0.5; mc.sy = 0.5;
      mc.alpha = 0.75;
      mc.rot = PAGE_LIVRE.rot;
      this.pageIcones.push(mc);
    }
    this.poserPage();
  }

  /**
   * Les icônes suivent le livre : dans le Flash, elles sont les enfants de sa
   * page, qui porte la matrice du clip 186 dans sym187 — quinze degrés,
   * calée en (-90.3, -93.9). Le livre glisse, ses enfants avec lui.
   */
  poserPage() {
    const P = PAGE_LIVRE;
    for (let i = 0; i < this.pageIcones.length; i++) {
      const lx = 16 + (i % 4) * 24;
      const ly = 30 + Math.floor(i / 4) * 24;
      const mc = this.pageIcones[i];
      mc.x = this.livre.x + P.a * lx - P.b * ly + P.x;
      mc.y = this.livre.y + P.b * lx + P.a * ly + P.y;
    }
  }

  update() {
    if (this.etape === 1) {
      // La moitié basse de l'écran remonte la ronde et range le livre.
      if (this.sourisY > HAUTEUR * 0.5) {
        this.centre.y = -100;
        this.posLivre = HAUTEUR;
      } else {
        this.centre.y = 0;
        this.posLivre = HAUTEUR + 100;
      }

      // La ronde tourne au gré de la souris.
      const vitesse = (this.sourisX - LARGEUR * 0.5) * 0.3;
      this.decal = (this.decal + vitesse * Temps.tmod) % 628;
      for (let i = 0; i < this.ronde.length; i++) {
        const a = (this.decal / 100) + (i / this.ronde.length) * 6.28;
        const mc = this.ronde[i];
        mc.x += (this.centre.x + Math.cos(a) * this.rx - mc.x) * 0.2 * Temps.tmod;
        mc.y += (this.centre.y + Math.sin(a) * this.ry - mc.y) * 0.2 * Temps.tmod;
      }

      // Le livre glisse vers sa place, sa page de recette avec lui.
      this.livre.y += (this.posLivre - this.livre.y) * 0.2 * Temps.tmod;
      this.poserPage();

      // Les ingrédients lâchés : à 190, la marmite avale et juge.
      for (let i = 0; i < this.tombants.length; i++) {
        const mc = this.tombants[i];
        if (mc.y > 190) {
          const id = mc.peau.image - 1;
          if (id === this.recette[0]) {
            this.recette.shift();
            if (this.recette.length === 0) this.gagne(true);
          } else {
            this.gagne(false);
          }
          mc.tuer();
          this.tombants.splice(i, 1);
          i--;
        }
      }
    }
    super.update();
  }

  click() {
    if (this.etape !== 1) return;
    const mc = this.plusBas();
    if (!mc) return;
    mc.flPhys = true;                                // il tombe
    mc.peau.masque = 'sym202';                       // et s'engloutira dans la soupe
    this.tombants.push(mc);
    // La ronde se resserre d'un demi-cran.
    const ec = ((1 / (this.ronde.length - 1)) - (1 / this.ronde.length)) * 628;
    this.decal += ec * 0.5;
    const i = this.ronde.indexOf(mc);
    if (i >= 0) this.ronde.splice(i, 1);
  }

  /** Marmite.getBottom : l'ingrédient le plus proche du centre, sous l'axe. */
  plusBas() {
    let dx = 50;
    let bas = null;
    for (const mc of this.ronde) {
      const d = Math.abs(mc.x - LARGEUR * 0.5);
      if (d < dx && mc.y > 0) { dx = d; bas = mc; }
    }
    return bas;
  }
}

/*
 * GATHER — « rassemble les billes ».
 *
 * Des billes rouges éparpillées, un cercle au centre : chaque appui souffle
 * une bourrasque au curseur qui les repousse. Toutes dans le cercle en même
 * temps — elles passent au bleu — et c'est gagné. La difficulté grossit les
 * billes et en ajoute.
 *
 * Dessins (voisins de gameGather #420) :
 *   sym418_cercle  mcCenterRing, le disque rouge (#415)…
 *   sym418_voile   …et son VOILE blanc (#417), posé par-dessus à 50 %
 *                  d'opacité (le cx du placement d'époque). Le premier
 *                  portage l'affichait plein : un drap blanc couvrait la
 *                  scène, et le cercle à viser disparaissait dessous.
 *   sym414         mcGatherBlob, la bille, deux images — rouge dehors, bleue
 *                  dedans
 *   sym411         mcPartBlow, la bourrasque : la griffe noire (images 1-2) et
 *                  l'ANNEAU qui s'élargit en s'effaçant (images 1-7, une forme
 *                  en morphing que le premier export avait perdue), puis
 *                  obj.kill() à l'image 8 — la particule se retire seule.
 */
class Gather extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 300;
    this.airFriction = 0.95;      // initDefault — le seul jeu à 0.95
  }

  init() {
    super.init();
    this.rayonBille = 10 + this.dif * 0.05;
    this.rayonCercle = 70;
    this.nbBilles = 1 + Math.floor(this.dif * 0.05);
    this.rayonSouffle = 20;

    const e = this.rayonCercle * 2 / 100;
    this.cercle = this.attacher('sym418_cercle', PROF.SPRITE);
    this.voile = this.attacher('sym418_voile', PROF.SPRITE);
    for (const c of [this.cercle, this.voile]) {
      c.x = LARGEUR * 0.5;
      c.y = HAUTEUR * 0.5;
      c.sx = e;
      c.sy = e;
    }
    this.voile.alpha = 0.5;

    this.billes = [];
    for (let i = 0; i < this.nbBilles; i++) {
      const mc = this.nouveauPhys('sym414');
      // Le tirage recommence tant que la bille naît sur le cercle.
      for (let garde = 0; garde < 1000; garde++) {
        mc.x = this.rayonBille + this.socle.hasard(Math.floor(LARGEUR - 2 * this.rayonBille));
        mc.y = this.rayonBille + this.socle.hasard(Math.floor(HAUTEUR - 2 * this.rayonBille));
        if (mc.distance(this.cercle) > this.rayonBille + this.rayonCercle) break;
      }
      // Le dessin fait un dixième des cent unités de référence : ×10.
      mc.peau.sx = this.rayonBille * 2 * 10 / 100;
      mc.peau.sy = this.rayonBille * 2 * 10 / 100;
      mc.flPhys = false;
      mc.peau.arreter();
      mc.init();
      this.billes.push(mc);
    }
  }

  update() {
    if (this.etape === 1) {
      let gagne = true;
      const p = { x: this.cercle.x, y: this.cercle.y };
      for (const mc of this.billes) {
        if (this.gagnant === null) {
          if (mc.distance(p) < this.rayonCercle - this.rayonBille) {
            mc.peau.allerA(2);
          } else {
            gagne = false;
            mc.peau.allerA(1);
          }
        }
        this.cogner(mc);
        this.borgner(mc);
      }
      if (gagne) this.gagne(true);
    }
    super.update();
  }

  click() {
    const p = { x: this.sourisX, y: this.sourisY };
    for (const mc of this.billes) {
      const d = mc.distance(p);
      const rayon = this.rayonSouffle * 2;
      if (d < rayon) {
        const a = mc.angle(p);
        const force = 10 * (rayon - d) / rayon;
        mc.vitx -= Math.cos(a) * force;
        mc.vity -= Math.sin(a) * force;
      }
    }
    // La source règle deux fois `_xscale` avant init() — du code MORT : dans
    // le SWF compilé aussi, Part.init() réécrit l'échelle à 100. La
    // bourrasque souffle donc en taille pleine, joue sa pellicule une fois et
    // se retire (obj.kill() de son image 8). flPhys : elle retombe.
    const mc = this.nouvellePart('sym411');
    mc.x = p.x;
    mc.y = p.y;
    mc.flPhys = true;
    mc.init();
    mc.peau.finit = true;
    mc.peau.jouer();
  }

  /** Game.checkBounds, aux murs amortis à -0.8. */
  borgner(mc) {
    const r = this.rayonBille;
    if (mc.x < r || mc.x > LARGEUR - r) {
      mc.vitx *= -0.8;
      mc.x = borner(r, mc.x, LARGEUR - r);
    }
    if (mc.y < r || mc.y > HAUTEUR - r) {
      mc.vity *= -0.8;
      mc.y = borner(r, mc.y, HAUTEUR - r);
    }
  }

  /** Gather.checkCol : les billes se poussent, moyenne des élans. */
  cogner(mc) {
    for (const mc2 of this.billes) {
      if (mc2 === mc) continue;
      const d = mc.distance(mc2);
      if (d >= this.rayonBille * 2) continue;
      const ecart = this.rayonBille * 2 - d;
      const a = mc.angle(mc2);
      const p1 = Math.sqrt(mc.vitx * mc.vitx + mc.vity * mc.vity);
      const p2 = Math.sqrt(mc2.vitx * mc2.vitx + mc2.vity * mc2.vity);
      const force = (p1 + p2) * 0.5;
      mc.x -= Math.cos(a) * ecart * 0.5;
      mc.y -= Math.sin(a) * ecart * 0.5;
      mc2.x += Math.cos(a) * ecart * 0.5;
      mc2.y += Math.sin(a) * ecart * 0.5;
      mc.vitx -= Math.cos(a) * force;
      mc.vity -= Math.sin(a) * force;
      mc2.vitx += Math.cos(a) * force;
      mc2.vity += Math.sin(a) * force;
    }
  }
}

/*
 * TUBULO — les pistons.
 *
 * Seize capsules en damier isométrique, chacune montrant un tube à trois
 * états. Appuyer sur une case plonge la croix qu'elle forme avec ses quatre
 * voisines, et chaque tube plongé avance d'un état (+1 modulo 3). Tout le
 * monde à l'état zéro, c'est gagné. La difficulté multiplie les croix du
 * mélange initial.
 *
 * Dessins (gameTubulo #214) :
 *   sym209  le tube, trois images — l'enfant nommé du clip mcTube, sorti à
 *           part par l'extracteur
 *   sym210  la FENÊTRE capsule : la forme qui servait de masque au tube
 *           (clipDepth dans le sprite mcTube #210), et qui redevient une
 *           découpe ici
 *
 * LE DÉCALAGE DES PISTONS. « Décalage gênant entre le pointeur et les pistons
 * sélectionnés » : le portage cherchait la case sous la souris dans la BOÎTE
 * de la fenêtre capsule entière. Or la fenêtre monte 42,5 unités (17 px) plus
 * haut que le tube qu'elle découpe — ce vide au-dessus du piston n'est pas
 * dessiné, mais il attrapait la souris ; et la case du dessous étant posée
 * APRÈS, c'est elle qui raflait le tiers supérieur du piston qu'on VOYAIT :
 * on survolait une capsule, la croix de celle 32 px plus bas s'allumait. Le
 * lecteur Flash, lui, ne donne la souris à un clip masqué que là où son
 * dessin est VISIBLE — le tube découpé par la fenêtre. C'est cette forme-là
 * (pistonVisible) qu'on teste désormais, bouts arrondis compris.
 */
class Tubulo extends Jeu {
  constructor(socle) {
    super(socle);
    // Moitié plus long que l'original (320) : le casse-tête demande de réfléchir (demande de Sykka).
    this.gameTime = 480;
  }

  init() {
    super.init();
    this.xMax = 4;
    this.yMax = 4;
    this.taille = 40;
    this.decal = 0;
    this.flVerif = false;
    this.plongeurs = [];
    this.survole = null;
    // La croix : la case et ses quatre voisines.
    this.croix = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

    // La grille, puis le mélange — AVANT d'accrocher les dessins, comme la
    // source (initPuzzle puis attachElements).
    this.grille = [];
    for (let x = 0; x < this.xMax; x++) {
      this.grille[x] = [];
      for (let y = 0; y < this.yMax; y++) this.grille[x].push({ id: 0, mc: null, p: 100, tp: null });
    }
    const tours = 1 + Math.round(this.dif * 0.12);
    for (let i = 0; i < tours; i++) {
      const x = this.socle.hasard(this.xMax);
      const y = this.socle.hasard(this.yMax);
      for (const c of this.croix) {
        const caseLa = this.caseEn(x + c.x, y + c.y);
        if (caseLa) caseLa.id = (caseLa.id + 2) % 3;
      }
    }

    // Le mélange de départ, gardé : le bouton « recommencer » y ramène (ajout du parc, absent de l'original).
    this.depart = this.grille.map((col) => col.map((c) => c.id));
    this.poserBoutonRetour();

    const bx = LARGEUR * 0.5;
    const by = HAUTEUR * 0.5 - this.taille * (this.yMax + this.xMax) * 0.125;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const slot = this.grille[x][y];
        const mc = this.attacher('sym209', PROF.SPRITE);
        slot.x = bx + x * this.taille * 0.5 + y * (-this.taille * 0.5);
        slot.y = by + x * this.taille * 0.4 + y * this.taille * 0.4;
        mc.sx = this.taille / 100;
        mc.sy = this.taille / 100;
        mc.allerA(slot.id + 1);
        mc.masque = { cle: 'sym210', x: slot.x, y: slot.y, sx: this.taille / 100, sy: this.taille / 100 };
        slot.mc = mc;
        this.poserTube(slot, 0);
      }
    }
  }

  /**
   * LE BOUTON « RECOMMENCER » (ajout du parc) : une pastille crème en haut à droite, avec une flèche
   * arrondie vers la gauche. Un appui remet le casse-tête à son mélange de départ.
   */
  poserBoutonRetour() {
    const cx = LARGEUR - 20, cy = 28, R = 12;      // en haut à droite, sous le compteur de parties (la jauge du temps tient la gauche)
    this.retour = { x: cx, y: cy, r: R + 3 };
    const rond = [];
    for (let i = 0; i <= 8; i++) {
      const a = i * Math.PI / 4, b = a - Math.PI / 8, k = R / Math.cos(Math.PI / 8);
      if (i === 0) rond.push(['aller', cx + R, cy]);
      else rond.push(['courbe', cx + Math.cos(b) * k, cy + Math.sin(b) * k, cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
    const mc = this.attacher(null, PROF.SPRITE);
    mc.dessin = [
      ['fond', 0xFFF4D6, 100], ['style', 1.5, 0x8B6830, 100], ...rond, ['fin'],
      // la flèche : un arc de la droite vers la gauche par le haut, et sa pointe
      ['style', 2.2, 0x8B6830, 100],
      ['aller', cx + 5.5, cy + 3], ['courbe', cx + 5.5, cy - 5, cx, cy - 5], ['courbe', cx - 5.5, cy - 5, cx - 5.5, cy + 1.5], ['fin'],
      ['style', 2.2, 0x8B6830, 100],
      ['aller', cx - 9, cy - 1.5], ['ligne', cx - 5.5, cy + 2.5], ['ligne', cx - 2, cy - 1.5], ['fin'],
    ];
  }

  /** Retour au mélange de départ : chaque tube reprend son état, sans plongée. */
  recommencer() {
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const slot = this.grille[x][y];
        slot.id = this.depart[x][y];
        slot.mc.allerA(slot.id + 1);
        this.poserTube(slot, 0);
      }
    }
    this.plongeurs = [];
    this.flVerif = false;
  }

  /** L'enfant `tube` dans sa capsule : sa plongée est en unités du clip (×taille). */
  poserTube(slot, plongee) {
    slot.mc.x = slot.x;
    slot.mc.y = slot.y + plongee * this.taille / 100;
  }

  caseEn(x, y) {
    const col = this.grille[x];
    return col ? col[y] : null;     // hors grille : la croix s'y absorbe
  }

  /**
   * La case sous un point : le piston VISIBLE, la dernière case posée devant
   * — comme le onPress/onRollOver du lecteur sur un clip masqué. Servie par
   * le survol ET par l'appui, qui arrive au doigt SANS survol préalable.
   */
  sousLePoint(px, py) {
    for (let x = this.xMax - 1; x >= 0; x--) {
      for (let y = this.yMax - 1; y >= 0; y--) {
        const slot = this.grille[x][y];
        if (this.pistonVisible(slot, px, py)) return slot;
      }
    }
    return null;
  }

  /**
   * Le point est-il sur la part VISIBLE du piston d'une case : le tube
   * (sym209, à sa plongée du moment) découpé par la fenêtre capsule (sym210) ?
   * Les deux font la même largeur ; en haut, c'est le sommet du tube qui
   * borne — un demi-cercle de rayon la demi-largeur (shape206) — et en bas le
   * fond de la fenêtre — un demi-ovale, moitié moins haut que large (shape205).
   * Le haut de la fenêtre et le bas du tube, eux, n'enferment rien de
   * visible : la fenêtre monte plus haut que le tube, le tube descend plus
   * bas qu'elle.
   */
  pistonVisible(slot, px, py) {
    const m = this.socle && this.socle.mesures;
    const f = (m && m.sym210) ? m.sym210.boite : { x0: -50, y0: -147.5, x1: 50, y1: 27.5 };
    const t = (m && m.sym209) ? m.sym209.boite : { x0: -50, y0: -105, x1: 50, y1: 145 };
    const k = this.taille / 100;
    // Dans le repère de la capsule, en unités du clip.
    const lx = (px - slot.x) / k;
    const ly = (py - slot.y) / k;
    const plongee = slot.mc ? (slot.mc.y - slot.y) / k : 0;    // le tube descend dans sa fenêtre
    if (lx <= f.x0 || lx >= f.x1) return false;
    const r = (f.x1 - f.x0) / 2;                                  // la demi-largeur
    // Le haut : le sommet arrondi du tube…
    const haut = Math.max(t.y0 + plongee, f.y0);
    if (ly <= haut) return false;
    if (ly < haut + r) {
      const dy = ly - (haut + r);
      if (lx * lx + dy * dy > r * r) return false;
    }
    // …le bas : le fond ovale de la fenêtre.
    const bas = Math.min(f.y1, t.y1 + plongee);
    if (ly >= bas) return false;
    if (ly > bas - r / 2) {
      const ex = lx / r, ey = (ly - (bas - r / 2)) / (r / 2);
      if (ex * ex + ey * ey > 1) return false;
    }
    return true;
  }

  /*
   * AU DOIGT, la règle Flash trahit l'œil : la boîte d'une capsule couvre son
   * tube, qui monte DERRIÈRE le hublot de la case du dessus — et la dernière
   * posée gagne (sousLePoint). À la souris, le survol teinte la croix et
   * guide la main ; au tactile il n'y a pas de survol, on tape ce qu'on VOIT
   * — et on déclenche la case du dessous. On choisit donc la case dont le
   * HUBLOT visible (le centre de la fenêtre sym210) est le plus proche du
   * doigt, dans un rayon d'une case. La souris garde la règle du lecteur.
   */
  caseVisible(px, py) {
    const b = (this.socle && this.socle.mesures && this.socle.mesures.sym210)
      ? this.socle.mesures.sym210.boite : { x0: -8, y0: -50, x1: 8, y1: 50 };
    const k = this.taille / 100;
    const cx = (b.x0 + b.x1) / 2 * k;
    const cy = (b.y0 + b.y1) / 2 * k;
    let mieux = null, meilleure = this.taille * this.taille;   // rayon : une case
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const slot = this.grille[x][y];
        const dx = px - (slot.x + cx);
        const dy = py - (slot.y + cy);
        const d = dx * dx + dy * dy;
        if (d < meilleure) { meilleure = d; mieux = slot; }
      }
    }
    return mieux;
  }

  update() {
    // Le survol : la case sous le curseur teinte sa croix (rollOver 70,
    // rollOut 100).
    const sous = this.sousLePoint(this.sourisX, this.sourisY);
    if (sous !== this.survole) {
      if (this.survole) this.teinterCroix(this.survole, 100);
      if (sous) this.teinterCroix(sous, 70);
      this.survole = sous;
    }

    switch (this.etape) {
      case 1:
        this.eclairer();
        break;
      case 2: {
        this.eclairer();
        this.decal += 40 * Temps.tmod;
        if (this.decal > 314) {
          this.etape = 1;
          this.decal = 314;
        }
        for (const slot of this.plongeurs) {
          this.poserTube(slot, Math.sin(this.decal / 100) * this.taille * 2);
        }
        if (this.flVerif && this.decal > 157) {
          this.verifier();
          this.flVerif = false;
        }
        break;
      }
      default: break;
    }
    super.update();
  }

  click() {
    if (this.etape !== 1) return;
    // Le bouton « recommencer » d'abord.
    const b = this.retour;
    if (b && (this.sourisX - b.x) * (this.sourisX - b.x) + (this.sourisY - b.y) * (this.sourisY - b.y) <= b.r * b.r) {
      this.recommencer();
      return;
    }
    // La case se cherche AU POINT D'APPUI, pas dans le survol de l'image
    // d'avant : au doigt, l'appui arrive sans survol préalable — s'y fier
    // rendait le jeu muet au tactile. Et au DOIGT, c'est la case VISIBLE la
    // plus proche qui compte (caseVisible) : la boîte Flash sélectionnait la
    // case du dessous, injouable sans le guide du survol.
    const prise = (this.socle && this.socle.flTactile)
      ? this.caseVisible(this.sourisX, this.sourisY)
      : this.sousLePoint(this.sourisX, this.sourisY);
    if (!prise) return;
    let sx = -1, sy = -1;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        if (this.grille[x][y] === prise) { sx = x; sy = y; }
      }
    }
    this.plongeurs = [];
    this.etape = 2;
    this.decal = 0;
    this.flVerif = true;
    for (const c of this.croix) {
      const slot = this.caseEn(sx + c.x, sy + c.y);
      if (!slot) continue;
      this.plongeurs.push(slot);
      slot.id = (slot.id + 1) % 3;
    }
  }

  teinterCroix(centre, p) {
    let cx = -1, cy = -1;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        if (this.grille[x][y] === centre) { cx = x; cy = y; }
      }
    }
    for (const c of this.croix) {
      const slot = this.caseEn(cx + c.x, cy + c.y);
      if (slot) slot.tp = p;
    }
  }

  /** Tubulo.checkLight : la teinte blanche court vers sa cible (setPColor). */
  eclairer() {
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const slot = this.grille[x][y];
        if (slot.tp === null) continue;
        slot.p += (slot.tp - slot.p) * 0.2 * Temps.tmod;
        slot.mc.blanchi = 1 - slot.p / 100;
      }
    }
  }

  /** Tubulo.checkColor : au creux de la plongée, les états s'affichent. */
  verifier() {
    let gagne = true;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const slot = this.grille[x][y];
        slot.mc.allerA(slot.id + 1);
        if (slot.id !== 0) gagne = false;
      }
    }
    if (gagne) this.gagne(true);
  }
}

/*
 * TRAMPOLINE — « saute par-dessus le mur ».
 *
 * Le bonhomme rebondit sur le trampoline ; l'appui tend la toile (ressort
 * doublé) et le guide vers le curseur. Il faut monter plus haut que la ligne
 * du mur puis redescendre — il disparaît alors derrière. Sortir du trampoline,
 * c'est la chute. La difficulté monte le mur d'un étage par palier.
 *
 * Dessins (voisins de gameTrampoline #162) :
 *   sym157  le bonhomme, sept visages — l'ennui (1-4), la surprise du crash
 *           (5), le sourire de la victoire (6), l'inquiétude au bord (7)
 *   sym150  le trampoline
 *   sym152  le sol
 *   sym160  le mur de briques
 *   sym148  le carré rouge : le masque qui escamote le bonhomme derrière le
 *           mur une fois la victoire acquise
 */
class Trampoline extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 400;
  }

  init() {
    super.init();
    this.hautToile = HAUTEUR - 40;
    this.hautSol = HAUTEUR - 6;
    this.rayonHomme = 24;
    this.rayonToile = 94;
    this.hautMur = (4 - Math.round(this.dif * 0.1)) * 32;
    this.flHaut = false;
    this.flDehors = false;
    this.flTete = true;

    this.mur = this.attacher('sym160', PROF.FOND);
    this.mur.y = this.hautMur;
    this.sol = this.attacher('sym152', PROF.FOND);

    this.homme = this.nouveauPhys('sym157');
    this.homme.x = LARGEUR * 0.5;
    this.homme.y = HAUTEUR * 0.5;
    this.homme.vitr = 0;
    this.homme.poids = 0.5;
    this.homme.peau.sx = this.rayonHomme * 2 / 100;
    this.homme.peau.sy = this.rayonHomme * 2 / 100;
    this.homme.peau.arreter();
    this.homme.init();

    // Le clip vide où l'original trace le filet (dm.empty à DP_SPRITE).
    this.filet = this.attacher(null, PROF.SPRITE);
    this.filet.dessin = [];

    this.toile = this.nouveauSprite('sym150');
    this.toile.x = LARGEUR * 0.5;
    this.toile.y = this.hautToile;
    this.toile.init();
  }

  update() {
    super.update();
    if (this.etape !== 1) return;
    const h = this.homme;
    const y = h.y + this.rayonHomme;

    // Le sommet : passer la ligne du mur gèle le verdict…
    if (!this.flHaut && y < this.hautMur) {
      this.flHaut = true;
      this.flGelResultat = true;
      h.peau.allerA(6);
    }
    // …et la repasser vers le bas le rend : gagné, et le bonhomme s'escamote
    // derrière le mur (le carré rouge en masque, posé à sa ligne).
    if (this.flHaut && y > this.hautMur) {
      this.flGelResultat = false;
      this.flHaut = false;
      this.gagne(true);
      h.peau.masque = { cle: 'sym148', x: 0, y: this.hautMur - HAUTEUR, sx: LARGEUR / 100, sy: HAUTEUR / 100 };
    }

    if (this.flDehors) {
      // Tombé à côté : le sol ne rend rien.
      if (y > this.hautSol) {
        h.y = this.hautSol - this.rayonHomme;
        h.vity *= -0.5;
        this.gagne(false);
        h.peau.allerA(5);
      }
    } else {
      if (y > this.hautToile) {
        if (Math.abs(h.x - this.toile.x) > this.rayonToile - this.rayonHomme) {
          this.flDehors = true;
          this.scene.devant(h.peau);
        }
        // La toile : un ressort, doublé quand on appuie.
        const dy = this.hautToile - y;
        h.vity += dy * 0.1 * Temps.tmod * (this.socle && this.socle.flPresse ? 2 : 1);
        if (this.socle && this.socle.flPresse) {
          const dx = (this.sourisX - h.x) + (this.aleatoire() * 2 - 1) * 5;
          h.vitx -= dx * 0.005;
          h.vitr -= dx * 0.05;
        }
        // Une grimace par rebond, tirée au sort dans l'ennui (2-4).
        if (this.flTete && Math.abs(dy) > this.rayonHomme * 1.5) {
          this.flTete = false;
          h.peau.allerA(this.socle.hasard(3) + 2);
        }
      } else {
        if (!this.flTete) this.flTete = true;
        h.vitr -= h.peau.rot * 0.002;
      }
      // Près du bord, l'inquiétude.
      if (!this.flHaut && this.gagnant === null
        && Math.abs(h.x - this.toile.x) > this.rayonToile - this.rayonHomme * 2) {
        h.peau.allerA(7);
      }
    }

    // Le filet, redessiné à chaque image quand la toile est tendue.
    const d = this.filet.dessin;
    d.length = 0;
    if (!this.flDehors && y > this.hautToile - 4) {
      d.push(['style', 1, 0x0000, 20]);
      d.push(['fond', 0xCECE79, 100]);
      d.push(['aller', this.toile.x - this.rayonToile, this.toile.y]);
      d.push(['ligne', this.toile.x + this.rayonToile, this.toile.y]);
      d.push(['courbe', (this.toile.x + this.rayonToile) * 0.3 + h.x * 0.7, y, h.x, y]);
      d.push(['courbe', (this.toile.x - this.rayonToile) * 0.3 + h.x * 0.7, y, this.toile.x - this.rayonToile, this.toile.y]);
      d.push(['fin']);
    }

    // La caméra suit le bonhomme vers le haut (le _y du clip de jeu).
    const dy = (HAUTEUR * 0.5 - h.y) - this.decalY;
    this.decalY = Math.max(0, this.decalY + dy * 0.15 * Temps.tmod);
  }
}

/*
 * ORBITAL — « abats le poussin ».
 *
 * Un poussin tourne autour d'une planète, à vitesse ondulante ; des lanceurs
 * pointent depuis le sol, chacun recharge son missile puis attend l'appui.
 * Toucher l'oiseau — à dix unités près — l'éclate en plumes. La difficulté
 * accélère l'orbite et RETIRE des lanceurs (six à un seul).
 *
 * Dessins (voisins de gameOrbital #147) :
 *   sym145  la planète
 *   sym143  le poussin
 *   sym141  le lanceur, onze images — 1 le socle vide, 2-11 la recharge du
 *           missile (un stop la tient pleine)
 *   sym137  le missile
 *   sym135  les plumes, quatre variantes
 */
class Orbital extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 400;
  }

  init() {
    super.init();
    this.vitesse = 4 + this.dif * 0.1;
    this.vitesseDecal = 0;
    this.decal = this.socle.hasard(328);
    this.rayonPlanete = 50;
    this.rayonOrbite = 108;
    this.missiles = [];
    this.vieuxCible = null;

    this.planete = this.nouveauSprite('sym145');
    this.planete.x = LARGEUR * 0.5;
    this.planete.y = HAUTEUR * 0.5;
    this.planete.peau.sx = this.rayonPlanete * 2 / 100;
    this.planete.peau.sy = this.planete.peau.sx;
    this.planete.init();

    this.cible = this.nouveauSprite('sym143');
    this.cible.init();

    // Les lanceurs : espacés d'au moins 0,2 radian, à la cadence i·4.
    this.lanceurs = [];
    const max = 6 - this.dif * 0.05;
    for (let i = 0; i < max; i++) {
      const mc = this.attacher('sym141', PROF.SPRITE);
      mc.x = this.planete.x;
      mc.y = this.planete.y;
      let a = 0;
      for (let garde = 0; garde < 1000; garde++) {
        a = this.socle.hasard(628) / 100;
        let libre = true;
        for (const l of this.lanceurs) if (Math.abs(l.a - a) < 0.2) libre = false;
        if (libre) break;
      }
      mc.rot = a / 0.0174;
      mc.arreter();
      this.lanceurs.push({ mc, a, t: i * 4, anim: null });
    }
  }

  /** Orbital.initLauncher : la recharge joue (2-11), puis le lanceur écoute. */
  armer(info) {
    info.t = null;
    info.anim = { image: 2, fin: 11 };
  }

  update() {
    super.update();
    if (this.etape !== 1) return;
    // L'orbite ondule : dix pas de phase PAR IMAGE, sans tmod, comme l'orbite
    // elle-même — le poussin est un mobile « par image ».
    this.vitesseDecal = (this.vitesseDecal + 10) % 628;
    const sp = this.vitesse + Math.cos(this.vitesseDecal / 100) * this.vitesse * 0.5;
    this.decal = (this.decal + sp) % 628;
    this.cible.x = this.planete.x + Math.cos(this.decal / 100) * this.rayonOrbite;
    this.cible.y = this.planete.y + Math.sin(this.decal / 100) * this.rayonOrbite;
    this.cible.peau.rot += 50 / sp;

    // Les recharges.
    for (const info of this.lanceurs) {
      if (info.t !== null) {
        info.t -= Temps.tmod;
        if (info.t < 0) this.armer(info);
      }
      if (info.anim) {
        info.mc.allerA(info.anim.image);
        if (info.anim.image < info.anim.fin) info.anim.image += 1;
      }
    }

    // Les missiles au contact : dix unités, et le poussin éclate.
    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      if (m.distance(this.cible) < 10) {
        this.exploser(this.cible.x, this.cible.y);
        this.gagne(true);
        m.tuer();
        this.cible.tuer();
        this.missiles.splice(i, 1);
        i--;
      }
    }

    this.vieuxCible = { x: this.cible.x, y: this.cible.y };
  }

  click() {
    if (this.etape !== 1) return;
    // Le lanceur PRÊT sous le doigt : le point ramené dans son repère tourné.
    const b = (this.socle.mesures && this.socle.mesures.sym141)
      ? this.socle.mesures.sym141.boite : { x0: -10, y0: -10, x1: 10, y1: 10 };
    for (const info of this.lanceurs) {
      if (info.t !== null || !info.anim || info.anim.image < info.anim.fin) continue;
      const dx = this.sourisX - info.mc.x;
      const dy = this.sourisY - info.mc.y;
      const lx = Math.cos(-info.a) * dx - Math.sin(-info.a) * dy;
      const ly = Math.sin(-info.a) * dx + Math.cos(-info.a) * dy;
      if (lx > b.x0 && lx < b.x1 && ly > b.y0 && ly < b.y1) { this.tirer(info); return; }
    }
  }

  /** Orbital.fire — la rotation du missile porte la coquille de la source. */
  tirer(info) {
    info.t = 80;
    info.anim = null;
    info.mc.allerA(1);
    const mc = this.nouveauPhys('sym137');
    const ca = Math.cos(info.a);
    const sa = Math.sin(info.a);
    const d = this.rayonPlanete + 10;
    mc.x = info.mc.x + ca * d;
    mc.y = info.mc.y + sa * d;
    mc.vitx = ca * 6;
    mc.vity = sa * 6;
    mc.flPhys = false;
    mc.peau.rot = info.a / 0.01714;    // 0.01714, pas 0.0174 — la coquille d'origine
    mc.init();
    this.missiles.push(mc);
  }

  exploser(x, y) {
    // Les plumes héritent de l'élan du poussin : son déplacement d'une image.
    const dist = this.vieuxCible ? Math.hypot(this.cible.x - this.vieuxCible.x, this.cible.y - this.vieuxCible.y) : 0;
    const ta = this.vieuxCible ? Math.atan2(this.vieuxCible.y - this.cible.y, this.vieuxCible.x - this.cible.x) : 0;
    for (let i = 0; i < 12; i++) {
      const mc = this.nouvellePart('sym135');
      const a = this.socle.hasard(628) / 100;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const p = 0.5 + this.socle.hasard(30) * 0.1;
      const taille = 50 + this.socle.hasard(100);
      mc.x = x + ca * p * 1.5;
      mc.y = y + sa * p * 1.5;
      mc.vitx = ca * p - Math.cos(ta) * dist * 0.15;
      mc.vity = sa * p - Math.sin(ta) * dist * 0.15;
      mc.vitr = this.aleatoire() * 20;
      mc.flPhys = false;
      mc.init();
      mc.peau.allerA(this.socle.hasard(mc.peau.nbImages) + 1);
      // La source règle `_xscale` DEUX FOIS après init — jamais `_yscale` :
      // la plume est étirée en largeur seulement. On garde la coquille.
      mc.peau.sx = taille / 100;
    }
  }
}

/*
 * JUMPFISH — « photographie le poisson ».
 *
 * Une ombre tourne dans l'eau ; le poisson saute — une seule fois — et il faut
 * le prendre dans le cadre, qui suit la souris en tanguant. L'appui déclenche :
 * flash blanc, le décor se découpe au format de la photo, le poisson s'y fige.
 * La difficulté rétrécit le cadre et raidit le saut.
 *
 * LA PHOTO RÉUSSIE. La règle d'époque : « setWin(distance<size*0.3) », la
 * distance du centre du poisson au centre du cadre sous 30 % de la taille.
 * S'y ajoute, depuis les retours des joueurs, ce que l'œil appelle une photo
 * cadrée : le poisson TOUT ENTIER dans la fenêtre du cliché (sa boîte, tournée
 * comme lui, dans le repère du cadre incliné ; sym163, ±50 % de la taille).
 *
 * Dessins (voisins de gameJumpFish #184), noms rendus par le hachage de
 * l'obfuscateur Motion-Twin (h("mcFish") = le nom obfusqué du #173, etc.) :
 *   sym182  mcFishBg — l'eau et le ciel, en toile de fond
 *   sym180  mcFishShade — l'OMBRE bleu sombre sous la surface, six images de
 *           remous (gotoAndStop selon le roulis)
 *   sym173  mcFish — le POISSON, dix-sept images de nage qui jouent en vol
 *   sym166  mcFishPhoto — le cadre photo, deux images : visée, cliché pris
 *   sym163  mcFishPhotoMask — le carré : masque de la ligne d'eau ET du
 *           format photo
 *   sym16   mcPartFishPlouf — le plouf, quinze images, qui se retire de
 *           lui-même (obj.kill() à l'image 16)
 * Le premier portage avait interverti l'ombre et le poisson : un poisson
 * clair nageait sous l'eau, et c'était une tache sombre qui sautait.
 */
// La demi-largeur de la fenêtre du cliché (sym163), en part de sa taille.
const JUMPFISH_CADRE = 0.5;

class JumpFish extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 200;
  }

  init() {
    super.init();
    this.decal = this.socle.hasard(628);
    // `speed = 4 + dif·0.2` dort dans la source : jamais relu. On le laisse.
    this.taille = 100 - this.dif * 0.4;
    this.imageOmbre = 0;
    this.flash = 0;
    this.blancEcran = 0;
    this.distance = 0;

    this.fond = this.attacher('sym182', PROF.SPRITE);
    this.ombre = this.nouveauSprite('sym180');
    this.ombre.peau.alpha = 0;
    this.ombre.peau.arreter();
    this.ombre.init();
    this.cadre = this.nouveauSprite('sym166');
    this.cadre.x = this.sourisX;
    this.cadre.y = this.sourisY;
    this.cadre.peau.sx = this.taille / 100;
    this.cadre.peau.sy = this.taille / 100;
    this.cadre.init();
    this.cadre.peau.arreter();
  }

  update() {
    super.update();
    switch (this.etape) {
      case 1: {
        this.bougerCadre();
        this.decal = (this.decal + 10 * Temps.tmod) % 628;
        const cx = LARGEUR * 0.5;
        const cy = HAUTEUR - 20;
        const ny = cy + Math.sin(this.decal / 100) * 4;
        const dy = ny - this.ombre.y;
        this.ombre.x = cx + Math.cos(this.decal / 100) * 60;
        this.ombre.y = ny;
        const echelle = 100 + (this.ombre.y - cy) * 4;
        this.imageOmbre = (this.imageOmbre + Math.abs(dy * 2)) % this.ombre.peau.nbImages;
        this.ombre.peau.allerA(Math.round(this.imageOmbre) + 1);
        this.ombre.peau.alpha = Math.min(this.ombre.peau.alpha + Temps.tmod * 2 / 100, 1);
        this.ombre.peau.sx = echelle / 100;
        this.ombre.peau.sy = echelle / 100;

        // Le saut : certain sous 100 au chrono, possible dès 140 — au taux
        // auto-compensé random(100/tmod).
        if (this.socle.timer < 100) this.sauter();
        else if (this.socle.timer < 140
          && this.socle.hasard(Math.trunc(100 / Temps.tmod)) === 0) this.sauter();
        break;
      }
      case 2: {
        this.bougerCadre();
        const a = Math.atan2(this.poisson.vity, this.poisson.vitx);
        this.poisson.peau.rot = a / 0.0174;
        if (this.socle.flPresse) { this.photographier(); break; }
        if (this.poisson.y > this.yEau) {
          this.plouf(this.poisson.x, this.poisson.y);
          this.poisson.tuer();
          // La source retire le masque, et son test « y > _y + _yscale·0.5 »
          // devient NaN — TOUJOURS faux : un seul plouf. On garde la garde.
          this.yEau = NaN;
        }
        break;
      }
      case 3:
        // Mc.setPColor(this, 0xFFFFFF, flash) : le flash blanc se dissipe.
        this.flash = Math.min(this.flash + 2 * Temps.tmod, 100);
        this.blancEcran = (100 - this.flash) / 100;
        if (this.flash > 98) this.gagne(this.dansLeCadre);
        break;
      default: break;
    }
  }

  /** JumpFish.movePhoto : le cadre court après la souris et tangue avec elle. */
  bougerCadre() {
    const c = 0.4;
    const dx = this.sourisX - this.cadre.x;
    const dy = this.sourisY - this.cadre.y;
    const dr = dx * 0.5 - this.cadre.peau.rot;
    this.cadre.x += dx * c * Temps.tmod;
    this.cadre.y += dy * c * Temps.tmod;
    this.cadre.peau.rot += dr * c * Temps.tmod;
  }

  /** JumpFish.initJump : l'ombre devient poisson, masqué à sa ligne d'eau. */
  sauter() {
    this.etape = 2;
    this.plouf(this.ombre.x, this.ombre.y);
    this.poisson = this.nouveauPhys('sym173');
    this.poisson.poids = 0.3 + this.dif * 0.015;
    this.poisson.x = this.ombre.x;
    this.poisson.y = this.ombre.y;
    const tx = LARGEUR * 0.5 + this.aleatoire() * 60;
    const ty = 50 + (this.aleatoire() * 2 - 1) * 10;
    const a = Math.atan2(ty - this.poisson.y, tx - this.poisson.x);
    const p = 9 + this.aleatoire() * 3 + this.dif * 0.15;
    this.poisson.vitx = Math.cos(a) * p;
    this.poisson.vity = Math.sin(a) * p;
    if (this.poisson.vitx < 0) this.poisson.peau.sy *= -1;   // le miroir du saut
    this.ombre.tuer();
    this.poisson.init();
    this.poisson.peau.jouer();                               // la nage continue en vol
    // La ligne d'eau : le carré en masque, du haut de la scène à son départ.
    this.yEau = this.poisson.y;
    this.poisson.peau.masque = { cle: 'sym163', x: LARGEUR * 0.5, y: this.yEau * 0.5, sx: LARGEUR / 100, sy: this.yEau / 100 };
  }

  /** JumpFish.makePhoto : le monde se découpe au format du cliché. */
  photographier() {
    this.etape = 3;
    // SUR LE FIL : la photo est prise avant la fin du chrono, son issue ne se
    // juge qu'après — le temps qui s'épuise ne le compte plus perdu.
    this.flHorsTemps = true;
    this.flash = 0;
    this.blancEcran = 1;
    const m = { cle: 'sym163', x: this.cadre.x, y: this.cadre.y, rot: this.cadre.peau.rot,
      sx: this.taille / 100, sy: this.taille / 100 };
    this.fond.masque = m;
    this.cadre.peau.allerA(2);
    this.scene.devant(this.cadre.peau);
    this.distance = this.poisson.distance(this.cadre);
    // La règle d'époque (distance < size·0.3), OU le poisson tout entier
    // dans la fenêtre du cliché.
    this.dansLeCadre = this.distance < this.taille * 0.3 || this.poissonEntier();
    // Le poisson FIGÉ, dans le fond masqué — la copie que la source attache
    // dans bg, à la même image de nage.
    const fige = this.attacher('sym173', PROF.SPRITE);
    fige.x = this.poisson.x;
    fige.y = this.poisson.y;
    fige.rot = this.poisson.peau.rot;
    fige.sy = this.poisson.peau.sy;
    fige.allerA(this.poisson.peau.image);
    fige.masque = m;
    this.poisson.tuer();
  }

  /**
   * Le poisson est-il TOUT ENTIER dans la fenêtre du cliché ? Sa boîte
   * (sym173), tournée comme lui, a ses quatre coins dans le carré du masque
   * (sym163), lu dans le repère du cadre incliné.
   */
  poissonEntier() {
    const p = this.poisson.peau;
    const b = p.boite || { x0: -27, y0: -6, x1: 27, y1: 6 };
    const ap = p.rot * Math.PI / 180;                       // le cap du poisson
    const ac = -this.cadre.peau.rot * Math.PI / 180;        // vers le repère du cadre
    const marge = this.taille * JUMPFISH_CADRE;
    for (const [cx, cy] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
      const sx = this.poisson.x + (cx * p.sx) * Math.cos(ap) - (cy * p.sy) * Math.sin(ap);
      const sy = this.poisson.y + (cx * p.sx) * Math.sin(ap) + (cy * p.sy) * Math.cos(ap);
      const dx = sx - this.cadre.x;
      const dy = sy - this.cadre.y;
      const lx = dx * Math.cos(ac) - dy * Math.sin(ac);
      const ly = dx * Math.sin(ac) + dy * Math.cos(ac);
      if (Math.abs(lx) >= marge || Math.abs(ly) >= marge) return false;
    }
    return true;
  }

  plouf(x, y) {
    const mc = this.nouvellePart('sym16');
    mc.x = x;
    mc.y = y;
    mc.flPhys = false;
    mc.init();
    mc.peau.rot = this.aleatoire() * 10;
    mc.peau.finit = true;                // le clip se retire à sa quinzième image
    mc.peau.jouer();
  }
}

/*
 * PATATE — l'habillage du légume.
 *
 * Deux carottes : le MODÈLE à droite, coiffé de trois pièces — yeux, bouche,
 * feuillage — et la vôtre à gauche, nue. En bas, la réserve : douze pièces
 * mélangées, à glisser sur votre légume pour copier le modèle. Reposer une
 * pièce en chasse une autre du même emplacement. La difficulté RACCOURCIT le
 * temps (320 - dif·2).
 *
 * Dessins (gamePatate #237) :
 *   sym235  le légume
 *   sym40   la pièce détachée : la punaise, trois images (une par emplacement)
 *   sym26   les yeux, sym32 les bouches, sym39 les feuillages — l'enfant nommé
 *           de chaque image de sym40, sorti à part (cinq variantes, le jeu en
 *           tire quatre)
 */
// L'ancre de l'enfant dans chaque image de sym40, relevée dans le SWF ; la
// punaise est déjà décalée dans le dessin. decalList = [-12, -31, 26] des
// sources est son arrondi négatif — la pièce se centre ainsi sous le doigt.
const PATATE_TYPES = ['sym26', 'sym32', 'sym39'];
const PATATE_ANCRES = [{ x: 0, y: 12 }, { x: 0.05, y: 30.95 }, { x: -0.05, y: -26.95 }];

class Patate extends Jeu {
  constructor(socle) {
    super(socle);
    this.gameTime = 320;
  }

  init() {
    this.gameTime = 320 - this.dif * 2;
    super.init();
    this.margeHaut = 108;
    this.nbPieces = 3;
    this.nbTypes = 4;
    this.decals = [-12, -31, 26];
    this.poses = [null, null, null];   // elementList
    this.drag = null;
    this.desc = [];
    for (let i = 0; i < this.nbPieces; i++) this.desc.push(this.socle.hasard(this.nbTypes));

    this.corps = this.nouveauSprite('sym235');
    this.corps.x = LARGEUR * 0.25;
    this.corps.y = this.margeHaut * 0.5;
    this.corps.init();

    this.modele = this.nouveauSprite('sym235');
    this.modele.x = LARGEUR * 0.75;
    this.modele.y = this.margeHaut * 0.5;
    this.modele.init();
    for (let e = 0; e < this.nbPieces; e++) {
      const piece = this.nouvellePiece(e, this.desc[e]);
      this.poserPiece(piece, this.modele.x, this.modele.y);
    }

    // La réserve : la grille 3×4, remplie de pièces TIRÉES AU SORT — les
    // positions restent, les contenus se mélangent (attachElements).
    const mx = 50;
    const my = 18;
    const ex = (LARGEUR - 2 * mx) / (this.nbPieces - 1);
    const ey = (HAUTEUR - (this.margeHaut + 2 * my)) / (this.nbTypes - 1);
    const libres = [];
    for (let x = 0; x < this.nbPieces; x++) {
      for (let y = 0; y < this.nbTypes; y++) {
        libres.push({ x: mx + ex * x, y: my + this.margeHaut + ey * y });
      }
    }
    this.pieces = [];
    for (let e = 0; e < this.nbPieces; e++) {
      for (let t = 0; t < this.nbTypes; t++) {
        const idx = this.socle.hasard(libres.length);
        const place = libres[idx];
        libres.splice(idx, 1);
        const piece = this.nouvellePiece(e, t);
        piece.tx = place.x;
        piece.ty = place.y + this.decals[e];
        this.poserPiece(piece, piece.tx, piece.ty);   // le clip se place à l'attache
        this.armerPiece(piece);
        this.pieces.push(piece);
      }
    }
  }

  /** Une pièce : la punaise (image de sym40) et son motif (l'enfant, à l'ancre). */
  nouvellePiece(e, t) {
    const socle = this.attacher('sym40', PROF.SPRITE);
    socle.allerA(e + 1);
    const motif = this.attacher(PATATE_TYPES[e], PROF.SPRITE);
    motif.allerA(t + 1);
    const piece = { e, t, socle, motif, x: 0, y: 0, tx: null, ty: null, prenable: false, x0: 0, y0: 0 };
    this.poserPiece(piece, 0, 0);
    return piece;
  }

  poserPiece(piece, x, y) {
    piece.x = x;
    piece.y = y;
    piece.socle.x = x;
    piece.socle.y = y;
    piece.motif.x = x + PATATE_ANCRES[piece.e].x;
    piece.motif.y = y + PATATE_ANCRES[piece.e].y;
  }

  /** Patate.initElement : la pièce (re)devient prenable depuis SA place. */
  armerPiece(piece) {
    piece.prenable = true;
    piece.x0 = piece.x;
    piece.y0 = piece.y;
  }

  update() {
    if (this.etape === 1) {
      // Tout ce qui a une cible glisse vers elle, à mi-chemin par image.
      for (const p of this.pieces) {
        if (p.tx === null) continue;
        this.poserPiece(p,
          p.x + (p.tx - p.x) * 0.5 * Temps.tmod,
          p.y + (p.ty - p.y) * 0.5 * Temps.tmod);
      }
      if (this.drag) {
        this.drag.tx = this.sourisX;
        this.drag.ty = this.sourisY + this.decals[this.drag.e];
      }
    }
    super.update();
  }

  click() {
    if (this.etape !== 1 || this.drag) return;
    // La pièce prenable la plus HAUTE sous le doigt (la dernière dessinée).
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      if (!p.prenable) continue;
      if (!p.motif.contient(this.sourisX, this.sourisY)) continue;
      if (p.posee) { this.reprendre(p); return; }
      this.drag = p;
      this.scene.devant(p.socle);
      this.scene.devant(p.motif);
      return;
    }
  }

  relache() {
    if (!this.drag) return;
    const p = this.drag;
    this.drag = null;
    // Patate.drop : à moins de soixante unités du légume, la pièce se pose.
    if (Math.hypot(this.corps.x - p.x, this.corps.y - p.y) < 60) {
      if (this.poses[p.e]) this.reprendre(this.poses[p.e].piece);
      p.tx = this.corps.x;
      p.ty = this.corps.y;
      p.prenable = true;               // re-cliquable : c'est le retour
      p.posee = true;
      this.poses[p.e] = { t: p.t, piece: p };
      this.verifier();
    } else {
      p.tx = p.x0;
      p.ty = p.y0;
    }
  }

  /**
   * Le onPress de remplacement de la source : la pièce repart vers sa place —
   * puis initElement recapture sa position COURANTE (encore sur le légume)
   * comme nouvelle place. Une pièce reprise a donc « déménagé » : c'est la
   * bizarrerie de la source, gardée telle quelle.
   */
  reprendre(piece) {
    piece.posee = false;
    piece.tx = piece.x0;
    piece.ty = piece.y0;
    if (this.poses[piece.e] && this.poses[piece.e].piece === piece) this.poses[piece.e] = null;
    piece.x0 = piece.x;
    piece.y0 = piece.y;
    piece.prenable = true;
  }

  verifier() {
    for (let i = 0; i < this.nbPieces; i++) {
      const info = this.poses[i];
      if (!info || info.t !== this.desc[i]) return;
    }
    this.gagne(true);
  }
}

/*
 * game/Frog.mt — LA GRENOUILLE : la pêche à l'envers.
 *
 * Une grenouille somnole au bord de la falaise (limit = 700, le sol y tombe de
 * cent vingt pixels). On tient une canne à pêche : l'appât pend au bout du fil,
 * la canne suit la souris, et l'APPUI la redresse (tr passe de -1 à -2,7 rad).
 * L'agacer, c'est agiter l'appât SOUS son nez : sa patience (`nerve`, 1000)
 * fond de c·d2·8 par unité de temps — c = proximité (max(0, 180-d1)/180),
 * d2 = le chemin parcouru par l'appât depuis l'image d'avant. À bout de nerfs,
 * elle BONDIT sur l'appât (p = 16 + d·0,02) : trop près, elle le gobe
 * (d < 20 → looseTimer 12, perdu) ; assez loin, elle le dépasse — et si elle
 * retombe au-delà de la falaise, vingt éclats de terre saluent la victoire.
 * Retombée au sol d'origine : elle se rassoit (image 1), perdu.
 *
 * Tout est vérifié contre le bytecode (classe « 2N9i1 » du SWF de dev) :
 *   · gameTime = 360 - dif — la SOURCE nue dit 360, le compilé retranche la
 *     difficulté (le champ « 9FH ») : l'arbitre a raison ;
 *   · la CANNE est DESSINÉE (lineStyle(3, 0x8B6830) — moveTo(manche, 0),
 *     curveTo vers la pointe fléchie par bRot). Deux coquilles d'époque
 *     conservées : la pointe DESSINÉE raccourcit de |bRot|·15
 *     (getCanneSize), la pointe PHYSIQUE de |bRot|·10 — elles divergent dès
 *     que le bois plie ; et bRot *= 0,9 s'applique par image, sans tmod ;
 *   · le FIL : tendu au-delà de tensionMax (ressort c·20 sur l'appât, et
 *     au-delà de vingt pour cent d'étirement l'appât est ramené de force),
 *     détendu en-dessous — la courbe pend alors de (tensionMax-dist)·0,5 ;
 *   · les YEUX suivent l'appât : le jeu déplace la PUPILLE
 *     (skin.«8».«8».«51».«61»._x/_y, f.h.h.o.p des sources) de
 *     1,8·(1-c)·cos/sin(a) dans le repère de l'œil. Le dessin extrait la
 *     sépare (sym673_pupille) avec `lin`, la chaîne des placements — les deux
 *     miroirs (corps -1,34, œil -1,2) se composent en +1,61 : le regard suit
 *     bien l'appât, sans inversion ;
 *   · la CAMÉRA (camBox) : cx 0,1 et suivi plein (sp 1) pendant l'affût, puis
 *     au saut cx 0,5, sp 0,2, yMin -200 et xMax = -frog.x — l'écran
 *     accompagne le bond mais ne revient jamais en arrière ;
 *   · la pellicule de la grenouille : images 1-20 l'énervement
 *     (20 - round(nerve/1000·10) : de 10 posée à 20 furieuse), « jump » à 30
 *     (jouée jusqu'au stop d'époque, 42), « eat » à 46.
 *
 * Les dessins : sym673 la grenouille (sans sa pupille), sym673_pupille le
 * regard, sym635 le manche de la canne, sym633 l'appât, sym637 le sol de la
 * falaise (posé à gl, ATTACHÉ EN DERNIER — il passe DEVANT le fil et l'appât,
 * comme dans le SWF : l'ordre d'accrochage fait l'ordre de dessin),
 * sym631 les éclats de terre, gameFrog le ciel (1525 px de long).
 */
class Frog extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 360 - this.dif;
    super.init();
    this.mancheSize = 30;
    this.canneSize = 80;
    this.tensionMax = 80;
    this.limit = 700;
    this.gl = HAUTEUR - 10;
    this.cRot = -1.57;
    this.bRot = 0;
    this.nerveMax = 1000;
    this.nerve = this.nerveMax;
    this.flEat = false;
    this.looseTimer = null;
    this.camBox = { xMin: -9999, xMax: 9999, yMin: 0, yMax: 0, cx: 0.1, sp: 1 };
    this.attachElements();
    this.ob = { x: this.bait.x, y: this.bait.y };
  }

  attachElements() {
    this.frog = this.nouveauPhys('sym673');
    this.frog.x = this.limit - (50 + this.dif * 2);
    this.frog.y = this.gl;
    this.frog.poids = 1;
    this.frog.flPhys = false;
    this.frog.peau.arreter();
    this.frog.init();

    // La pupille, détachée du dessin : même image et même rotation que la
    // grenouille, décalée du vecteur du regard (posé par checkFrog).
    this.pupille = this.attacher('sym673_pupille', PROF.SPRITE);
    this.pupille.arreter();
    this.oeil = { x: 0, y: 0 };            // p._x/_y des sources

    this.canne = this.nouveauSprite('sym635');
    this.canne.x = LARGEUR * 0.5;
    this.canne.y = HAUTEUR * 0.5;
    this.canne.peau.rot = this.cRot / 0.0174;
    this.canne.init();
    // Le clip vide où l'original trace le BOIS de la canne (skin.clear() +
    // curveTo, dans le repère tourné du manche — on tourne les points à la
    // main, même dessin).
    this.tige = this.attacher(null, PROF.SPRITE);
    this.tige.dessin = [];

    this.bait = this.nouveauPhys('sym633');
    this.bait.x = LARGEUR - 0.5;
    this.bait.y = HAUTEUR - 0.5;
    this.bait.poids = 0.7;
    this.bait.init();

    // Le fil (dm.empty), PUIS le décor : l'original accroche le sol en
    // dernier, il couvre le fil et l'appât qui pendouille dessous.
    this.fil = this.attacher(null, PROF.SPRITE);
    this.fil.dessin = [];
    this.decor = this.attacher('sym637', PROF.SPRITE);
    this.decor.y = this.gl;
  }

  update() {
    super.update();
    switch (this.etape) {
      case 1:
        this.moveCam();
        this.moveCanne();
        this.checkFrog();
        this.ob = { x: this.bait.x, y: this.bait.y };
        break;
      case 2:
        this.moveCam();
        this.moveCanne();
        if (this.flEat) {
          this.frog.x = this.bait.x;
          this.frog.y = this.bait.y;
          const dr = -90 - this.frog.peau.rot;
          this.frog.vitr += dr * 0.01 * Temps.tmod;
        } else {
          this.checkLand();
          if (this.frog.flPhys) {
            this.frog.alignerRot();
            this.checkEat();
          }
        }
        if (this.looseTimer !== null) {
          this.looseTimer -= Temps.tmod;
          if (this.looseTimer < 0) {
            this.gagne(false);
            this.looseTimer = 0;
          }
        }
        break;
    }
    // Le stop d'époque au bout du bond (l'image 42 de la pellicule).
    if (this.frog.peau.joue && this.frog.peau.image >= 42) this.frog.peau.arreter();
    this.poserPupille();
    // L'original recale les skins de la canne et de l'appât à chaque image,
    // dans tous les cas — nos Sprites le font déjà (Sprite.update), la tige et
    // le fil se redessinent dans moveCanne.
  }

  /*
   * Frog.moveCam — la caméra : le CLIP ENTIER du jeu se déplace (this._x/_y
   * des sources), nos décalages de scène font pareil. Le suivi vise
   * (mcw·cx - frog.x, mch/2 - frog.y), amorti par camBox.sp, borné par la
   * boîte — que initJump referme sur le présent (xMax = -frog.x).
   */
  moveCam() {
    const c = this.camBox.sp;
    const x = LARGEUR * this.camBox.cx - this.frog.x;
    const y = HAUTEUR * 0.5 - this.frog.y;
    const dx = x - this.decalX;
    const dy = y - this.decalY;
    this.decalX = Math.min(Math.max(this.camBox.xMin, this.decalX + dx * c * Temps.tmod), this.camBox.xMax);
    this.decalY = Math.min(Math.max(this.camBox.yMin, this.decalY + dy * c * Temps.tmod), this.camBox.yMax);
  }

  moveCanne() {
    // La canne se redresse à l'appui (tr -1 → -2,7 rad), en s'amortissant.
    let tr = -1;
    if (this.socle && this.socle.flPresse) tr = -2.7;
    const dr = tr - this.cRot;
    this.cRot += dr * 0.2 * Temps.tmod;
    this.canne.peau.rot = this.cRot / 0.0174;

    // Elle suit la souris, à moitié chemin par unité de temps.
    this.canne.vers({ x: this.sourisX, y: this.sourisY }, 0.5, null);

    // LE BOIS : l'original dessine dans le repère TOURNÉ du manche
    // (moveTo(mancheSize, 0), curveTo(manche + cs·0,8, 0, x, y)) — on tourne
    // les trois points de cRot et on trace en coordonnées de scène.
    const cs = this.getCanneSize();
    const cosR = Math.cos(this.cRot), sinR = Math.sin(this.cRot);
    const tourne = (x, y) => ({
      x: this.canne.x + x * cosR - y * sinR,
      y: this.canne.y + x * sinR + y * cosR,
    });
    const xB = Math.cos(this.bRot) * cs + this.mancheSize;
    const yB = Math.sin(this.bRot) * cs;
    const p0 = tourne(this.mancheSize, 0);
    const pc = tourne(this.mancheSize + cs * 0.8, 0);
    const p1 = tourne(xB, yB);
    this.tige.dessin = [
      ['style', 3, 0x8B6830, 100],
      ['aller', p0.x, p0.y],
      ['courbe', pc.x, pc.y, p1.x, p1.y],
    ];

    // La POINTE physique — raccourcie de |bRot|·10 là où le dessin retire 15 :
    // la coquille d'époque, conservée.
    const bx = this.canne.x + Math.cos(this.cRot) * this.mancheSize;
    const by = this.canne.y + Math.sin(this.cRot) * this.mancheSize;
    const px = bx + Math.cos(this.cRot + this.bRot) * (this.canneSize - Math.abs(this.bRot) * 10);
    const py = by + Math.sin(this.cRot + this.bRot) * (this.canneSize - Math.abs(this.bRot) * 10);

    // L'APPÂT au bout du fil : ressort au-delà de tensionMax, rappel de force
    // au-delà de vingt pour cent d'étirement, mou dessous.
    const dxF = px - this.bait.x;
    const dyF = py - this.bait.y;
    const dist = Math.sqrt(dxF * dxF + dyF * dyF);
    const a = Math.atan2(dyF, dxF);
    let g = null;
    let pression = null;
    if (dist > this.tensionMax) {
      const c = (dist - this.tensionMax) / this.tensionMax;
      const p = 20;
      pression = { a, p: c * p };
      this.bait.vitx += Math.cos(a) * c * p;
      this.bait.vity += Math.sin(a) * c * p;
      const lim = 0.2;
      if (c > lim) {
        this.bait.x = px - Math.cos(a) * this.tensionMax * (1 + lim);
        this.bait.y = py - Math.sin(a) * this.tensionMax * (1 + lim);
      }
    } else {
      g = (this.tensionMax - dist) * 0.5;
    }
    this.bait.vitx *= Math.pow(0.95, Temps.tmod);
    this.bait.vity *= Math.pow(0.95, Temps.tmod);

    // La TENSION DU BOIS : la traction fait plier la canne (bRot), plus fort
    // quand la grenouille pend au bout (flEat). L'amortissement 0,9 est PAR
    // IMAGE, sans tmod — comme gravé.
    if (pression !== null) {
      const sa = pression.a - this.cRot;
      const pr = Math.sin(sa + 3.14) * pression.p;
      this.bRot += pr * 0.02 * (this.bait.poids + (this.flEat ? 2 : 0)) * Temps.tmod;
    }
    this.bRot *= 0.9;

    // LE FIL : blanc, un pixel — droit sous tension, pendant de g sinon.
    const fil = [['style', 1, 0xFFFFFF, 100], ['aller', px, py]];
    if (g === null) {
      fil.push(['ligne', this.bait.x, this.bait.y]);
    } else {
      const mx = (this.bait.x + px) * 0.5;
      const my = (this.bait.y + py) * 0.5 + g;
      fil.push(['courbe', mx, my, this.bait.x, this.bait.y]);
    }
    this.fil.dessin = fil;
  }

  getCanneSize() {
    return this.canneSize - Math.abs(this.bRot) * 15;
  }

  checkFrog() {
    // La patience remonte de 2 par unité de temps, fond de c·d2·8 — c la
    // proximité de l'appât, d2 son agitation depuis l'image d'avant.
    this.nerve = Math.min(this.nerve + 2 * Temps.tmod, 1000);
    const d1 = this.frog.distance(this.bait);
    const d2 = this.bait.distance(this.ob);
    const c = Math.max(0, 180 - d1) / 180;
    this.nerve -= c * d2 * 8 * Temps.tmod;

    if (this.nerve < 0) {
      this.initJump();
    } else {
      const frame = 20 - Math.round((this.nerve / this.nerveMax) * 10);
      this.frog.peau.allerA(frame);
    }

    // LES YEUX : la pupille glisse de 1,8·(1-c) vers l'appât — même après le
    // déclenchement du bond (l'original pose les yeux APRÈS le if, sans
    // retour anticipé).
    const a = this.frog.angle(this.bait);
    this.oeil.x = 1.8 * (1 - c) * Math.cos(a);
    this.oeil.y = 1.8 * (1 - c) * Math.sin(a);
  }

  /*
   * La pupille suit la grenouille : même image, même rotation, décalée du
   * vecteur du regard transformé par la chaîne de l'œil (`lin`, par image),
   * puis par la rotation du corps — translate(pos)∘R∘translate(o) =
   * translate(pos + R·o)∘R.
   */
  poserPupille() {
    const peau = this.frog.peau;
    const p = this.pupille;
    p.image = peau.image;
    p.rot = peau.rot;
    const lin = (p.lins && p.lins[peau.image - 1]) || [1, 0, 0, 1];
    const ox = lin[0] * this.oeil.x + lin[2] * this.oeil.y;
    const oy = lin[1] * this.oeil.x + lin[3] * this.oeil.y;
    const r = peau.rot * 0.0174;
    const cosR = Math.cos(r), sinR = Math.sin(r);
    p.x = this.frog.x + ox * cosR - oy * sinR;
    p.y = this.frog.y + ox * sinR + oy * cosR;
    p.visible = peau.visible;
  }

  initJump() {
    this.etape = 2;
    const a = this.frog.angle(this.bait);
    const d = this.frog.distance(this.bait);
    const p = 16 + d * 0.02;
    this.frog.vitx += Math.cos(a) * p;
    this.frog.vity += Math.sin(a) * p;
    this.frog.flPhys = true;
    this.frog.peau.allerA(30);            // « jump », jouée jusqu'au stop (42)
    this.frog.peau.jouer();
    this.camBox.yMin = -200;
    this.camBox.yMax = 0;
    this.camBox.cx = 0.5;
    this.camBox.sp = 0.2;
    this.camBox.xMax = -this.frog.x;
    this.flHorsTemps = true;              // flTimeProof : le sort est déjà joué
  }

  checkEat() {
    const d = this.frog.distance(this.bait);
    if (d < 20) {
      this.flEat = true;
      this.bait.vitx += this.frog.vitx;
      this.bait.vity += this.frog.vity;
      this.bait.peau.visible = false;
      this.frog.flPhys = false;
      this.frog.vitx = 0;
      this.frog.vity = 0;
      this.frog.vitr = 0;
      this.frog.peau.allerA(46);          // « eat »
      this.camBox.sp = 0;
      this.looseTimer = 12;
    }
  }

  checkLand() {
    let g = this.gl;
    if (this.frog.x > this.limit) g += 120;
    if (this.frog.y > g) {
      this.frog.y = g;
      this.frog.flPhys = false;
      this.frog.vitx = 0;
      this.frog.vity = 0;
      if (g === this.gl) {
        this.frog.peau.allerA(1);
        this.frog.peau.rot = 0;
        this.gagne(false);
      } else {
        this.gagne(true);
        for (let i = 0; i < 20; i++) {
          const mc = this.nouvellePart('sym631');
          mc.x = this.frog.x;
          mc.y = this.frog.y;
          mc.vitx = 5 * (this.aleatoire() * 2 - 1);
          mc.vity = -(3 + this.aleatoire() * 6);
          mc.echelle = 30 + this.socle.hasard(60);
          mc.poids = 0.5;
          mc.init();
        }
      }
    }
  }
}

/*
 * game/Apple.mt — LA POMME : la croquer toute, au bout de son élastique.
 *
 * Une pomme pend au fil (ancre fil = {120, 0}, longueur max 120) : au-delà,
 * un ressort la rappelle (c = (dist-max)/max, force 4) — et chaque BOUCHÉE la
 * repousse (recul 14 à l'opposé de la souris). Cliquer la pomme la croque :
 * la morsure s'ajoute au MASQUE qui découvre le ciel — la chair disparaît, le
 * trognon apparaît là où le cœur passe. Tout croqué (au sondage : sur
 * cinquante points tirés dans le rayon, deux tolérés encore pleins), gagné.
 * Perdu seulement au chrono (gameTime = 350 - dif·2,5).
 *
 * Tout est vérifié contre le bytecode (classe « 68iuA1 » du SWF de dev) :
 *   · ray 50, crunchSize 50, airFriction 0,97 (initDefault d'époque) ;
 *   · le « TRES TRES SALE » de la source, conservé : l'angle du fil se mesure
 *     depuis un point UN RAYON PLUS BAS que la pomme (apple.y += ray, getAng,
 *     apple.y -= ray) — la distance, elle, se mesure au centre ;
 *   · la peau s'oriente a/0,0174 + 90 ; le fil se trace lineStyle(4,
 *     0x448800), de (fil.x, -ray) en courbe vers le bord de la pomme, la
 *     détente creusant le ventre (fall = min(0, max-dist)·0,5) ;
 *   · la MORSURE : huit miettes tirées en couronne (angle random(628)/100,
 *     portée 1 + random(10), ×2,5), gardées seulement sur la CHAIR pas
 *     encore mangée ; le blob de morsure s'accroche dans le masque à
 *     l'échelle crunchSize ; le recul vaut 14 ; la fin sonde cinquante
 *     points (rayon random(50), angle random(628)/100) et tolère deux
 *     survivants — setWin(true) SANS toucher à step : l'élastique continue
 *     de vivre, et on peut encore mordre dans le vide après la victoire ;
 *   · COQUILLE des miettes, conservée : la source les pose à
 *     apple.x + skin._xmouse — la souris LOCALE (repère tourné de la peau)
 *     ajoutée telle quelle à la position MONDE : pomme tournée, les miettes
 *     dérivent un peu du point mordu. On fait pareil.
 *
 * Les appuis et les formes — hitTest(x, y, true) d'époque, approché sur les
 * géométries extraites (comme la case au doigt de Tubulo) :
 *   · le disque d'APPUI : shape225, un rond magenta de 130 px à alpha 0
 *     (fill-opacity 0 dans le SVG extrait) sous la pomme — rayon 65 ;
 *   · la CHAIR (image 3 de mcApple, shape229, cachée par _alpha = 0 comme le
 *     crunchZone d'époque) : une galette 96,5 × 73,6 centrée (-0,45, 3,65)
 *     dans le repère de la peau — approchée par cette ellipse ;
 *   · la MORSURE (shape221) : un blob rond festonné de 100 px — approché par
 *     son cercle, rayon 50 × crunchSize % = 25 ;
 *   · la BASE du masque (shape223) : un fil de 0,05 px — rien de visible au
 *     départ, ignorée des sondages.
 *
 * Les dessins : gameApple la scène — qui n'est QUE le ciel (sym232 posé à
 * l'identité) : mordre révèle le fond même —, sym230 la pomme (1 pleine,
 * 2 trognon, 3 chair), sym232 le ciel à révéler, sym224 la base du masque,
 * sym222 le blob de morsure, sym220 les miettes (cinq poses au hasard).
 */
class Apple extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 350 - this.dif * 2.5;
    super.init();
    this.airFriction = 0.97;             // initDefault() d'époque
    this.fil = { x: LARGEUR * 0.5, y: 0, max: HAUTEUR * 0.5 };
    this.ray = 50;
    this.crunchSize = 50;
    this.depthRun = 0;
    this.morsures = [];                  // les enfants du masque (attachMC d'époque)
    this.attachElements();
  }

  attachElements() {
    // APPLE — la peau ne règle que _xscale (coquille de la source) ; à
    // ray·2 = 100 %, ça ne change rien, on l'écrit quand même.
    this.pomme = this.nouveauPhys('sym230');
    this.pomme.x = LARGEUR * 0.5;
    this.pomme.y = -this.ray;
    this.pomme.peau.sx = this.ray * 2 / 100;
    this.pomme.peau.allerA(1);
    this.pomme.init();

    // SKY — le ciel à révéler, et le trognon accroché DEDANS : tous deux ne
    // se voient qu'à travers le masque des morsures (sky.setMask d'époque —
    // un seul objet masque, partagé).
    this.ciel = this.attacher('sym232', PROF.SPRITE);
    this.trognon = this.attacher('sym230', PROF.SPRITE);
    this.trognon.allerA(2);
    this.trognon.x = this.pomme.x;
    this.trognon.y = this.pomme.y;
    this.trognon.sx = this.ray * 2 / 100;
    this.trognon.sy = this.ray * 2 / 100;

    // MASK — la base filiforme (sym224) plus les morsures à venir.
    this.masque = { cle: 'sym224', x: this.pomme.x, y: this.pomme.y,
      sx: this.ray * 2 / 100, sy: this.ray * 2 / 100, rot: 0, enfants: this.morsures };
    this.ciel.masque = this.masque;
    this.trognon.masque = this.masque;

    // MCFIL — le clip vide où se trace l'élastique.
    this.mcFil = this.attacher(null, PROF.SPRITE);
    this.mcFil.dessin = [];
  }

  update() {
    super.update();
    switch (this.etape) {
      case 1: {
        // FIL — la distance au centre, l'angle un rayon plus bas.
        const dist = this.pomme.distance(this.fil);
        this.pomme.y += this.ray;            // TRES TRES SALE (sic, la source)
        const a = this.pomme.angle(this.fil);
        this.pomme.y -= this.ray;            // TRES TRES SALE

        if (dist > this.fil.max) {
          const c = (dist - this.fil.max) / this.fil.max;
          const p = 4;
          this.pomme.vitx += Math.cos(a) * c * p;
          this.pomme.vity += Math.sin(a) * c * p;
        }
        this.pomme.peau.rot = a / 0.0174 + 90;

        // DRAW
        const x = this.pomme.x + Math.cos(a) * this.ray;
        const y = this.pomme.y + Math.sin(a) * this.ray;
        const fall = Math.min(0, this.fil.max - dist) * 0.5;
        const mx = (this.fil.x + x) * 0.5;
        const my = (this.fil.y + y) * 0.5;
        this.mcFil.dessin = [
          ['style', 4, 0x448800, 100],
          ['aller', this.fil.x, this.fil.y - this.ray],
          ['courbe', mx, my + fall, x, y],
        ];
        break;
      }
      default: break;
    }
    // Le masque et le trognon suivent la pomme — chaque image, étape ou pas.
    this.masque.x = this.pomme.x;
    this.masque.y = this.pomme.y;
    this.masque.rot = this.pomme.peau.rot;
    this.trognon.x = this.pomme.x;
    this.trognon.y = this.pomme.y;
    this.trognon.rot = this.pomme.peau.rot;
  }

  /** La souris dans le repère de la peau (skin._xmouse/_ymouse d'époque). */
  enLocal(x, y) {
    const r = -this.pomme.peau.rot * Math.PI / 180;
    const dx = x - this.pomme.x;
    const dy = y - this.pomme.y;
    return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
  }

  /** crunchZone.hitTest : la chair (shape229), approchée par son ellipse. */
  estChair(x, y) {
    const l = this.enLocal(x, y);
    const ex = (l.x + 0.45) / 48.25;
    const ey = (l.y - 3.65) / 36.8;
    return ex * ex + ey * ey <= 1;
  }

  /** sky.hitTest : le point n'est « ciel » qu'à travers une morsure du masque. */
  estMange(x, y) {
    const l = this.enLocal(x, y);
    const r = 50 * (this.crunchSize / 100);
    for (const m of this.morsures) {
      const dx = l.x - m.x;
      const dy = l.y - m.y;
      if (dx * dx + dy * dy <= r * r) return true;
    }
    return false;
  }

  /** onPress du dessin : le disque d'appui invisible de 130 px (rayon 65). */
  click() {
    if (this.pomme.distance({ x: this.sourisX, y: this.sourisY }) <= 65) this.crunch();
  }

  crunch() {
    const lm = this.enLocal(this.sourisX, this.sourisY);

    // PARTICULE — huit miettes en couronne, gardées sur la chair encore
    // pleine. La position MONDE reçoit la souris LOCALE telle quelle
    // (coquille d'époque, conservée).
    for (let i = 0; i < 8; i++) {
      const a = this.socle.hasard(628) / 100;
      const p = 1 + this.socle.hasard(10);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = this.pomme.x + lm.x + ca * p * 2.5;
      const y = this.pomme.y + lm.y + sa * p * 2.5;
      if (this.estChair(x, y) && !this.estMange(x, y)) {
        const mc = this.nouvellePart('sym220');
        mc.x = x;
        mc.y = y;
        mc.vitx = ca * p;
        mc.vity = sa * p;
        mc.vitr = this.aleatoire() * 20;
        mc.peau.rot = a / 0.0174;
        mc.init();
        mc.peau.allerA(this.socle.hasard(mc.peau.nbImages) + 1);
      }
    }

    // ATTACH CRUNCH — la morsure entre dans le masque, à l'échelle crunchSize.
    this.depthRun++;
    this.morsures.push({ cle: 'sym222', x: lm.x, y: lm.y,
      sx: this.crunchSize / 100, sy: this.crunchSize / 100 });

    // Le recul : à l'opposé de la souris JEU.
    const m = { x: this.sourisX, y: this.sourisY };
    const a2 = this.pomme.angle(m);
    const p2 = 14;
    this.pomme.vitx -= Math.cos(a2) * p2;
    this.pomme.vity -= Math.sin(a2) * p2;

    // CHECK END — cinquante sondages, deux survivants tolérés. setWin(true)
    // sans toucher à step : l'élastique continue, on peut mordre le vide.
    let tol = 0;
    for (let i = 0; i < 50; i++) {
      const d = this.socle.hasard(Math.round(this.ray));
      const an = this.socle.hasard(628) / 100;
      const x = this.pomme.x + Math.cos(an) * d;
      const y = this.pomme.y + Math.sin(an) * d;
      if (this.estChair(x, y) && !this.estMange(x, y)) {
        tol++;
        if (tol > 2) return;
      }
    }
    this.gagne(true);
  }
}

/*
 * game/Bomb.mt — LA BOMBE : éteindre la mèche.
 *
 * Une braise remonte la mèche (speed = 0,5 + dif·0,015 px par unité de temps)
 * vers la bombe, au bout à droite (limit = 169). Le monstre du coin tient
 * l'arrosage : APPUYER charge (power monte de 0,5 par temps, plafond 10 — sa
 * pose suit, images 20 à 30), RELÂCHER lance une boule d'eau en cloche
 * (angle fixe -3π/4, vitesse power·0,8, poids 0,5) — mais seulement si
 * power > 2,5 : le lancer mou est avalé sans boule. Chaque boule qui passe
 * SOUS la ligne de la mèche y éclate en dix gouttes ; à moins de dix pixels
 * de la braise, c'est éteint — gagné. La braise au bout : la bombe saute.
 *
 * Tout est vérifié contre le bytecode (classe « 8__V1 » du SWF de dev) :
 *   · gameTime = 540 - dif·3 ; limit 169 ; angle -2.356194490192345 ;
 *     speed 0,5 + dif·0,015 ; charge min(power + 0,5·tmod, 10) — le 10 est
 *     un littéral, powerMax (10 aussi) déclaré mais jamais lu ;
 *   · la boule part de (monster._x - 39, monster._y - 63), peau à 60 %,
 *     et ondule (vingt et une images rebouclées par le DoAction du clip) ;
 *   · l'éclat : dix gouttes, vitx 5·(2·hasard-1) + vitx de la boule,
 *     vity -(3 + hasard·8), échelle 40 + random(60), minuteur 10 +
 *     random(10), fondu par l'échelle (type 1), alpha 60 % ;
 *   · COQUILLE de la victoire, conservée : la branche « éteinte » pose
 *     setWin(true) et step = 2 SANS play() ni return — le tour de
 *     charge/lancer s'exécute donc encore cette image-là (un appui tenu y
 *     charge une dernière fois la pose du monstre) ; la défaite, elle, fait
 *     play() et return ;
 *   · la MÈCHE (l'enfant « bomb » de la source, jamais piloté) est masquée
 *     par sym67 — un rectangle 100×100 accroché en haut à gauche, donc
 *     _xscale y vaut des PIXELS : mask._x = spark._x, _xscale =
 *     Cs.mcw - spark._x — la mèche n'existe qu'à droite de la braise, le
 *     brûlé disparaît ;
 *   · var flReady, déclarée dans la source et jamais lue : c'est la TIMELINE
 *     du monstre qui la pose (stop() puis _parent.flReady = true à son image
 *     quinze, la fin de son entrée) — vestige d'époque, reproduit tel quel.
 *
 * Les timelines, rejouées à la main comme le lecteur les jouait :
 *   · l'étincelle (sym73) boucle ses flammes 1-2-3 — le DoAction de l'image
 *     4 rembobine AVANT le rendu, et son dessin (le même que la 3) ne
 *     s'affiche jamais ; « fumée » (étiquette obfusquée « 3w07p », image 5)
 *     se joue jusqu'au stop de l'image 22 ;
 *   · le monstre (sym88) joue son entrée 1-14 et s'arrête à 15 ;
 *   · la scène (la cellule gameBomb, extraite sans ses enfants nommés) est
 *     stoppée sur son image 1 (le pré) ; jouée à la défaite, elle déroule
 *     l'explosion — deux éclairs plein cadre (images 2-3, plus personne
 *     d'affiché), puis le monstre REPLACÉ par la timeline, instance fraîche
 *     soufflée en tournoyant (trois poses relevées sur les PlaceObject,
 *     rotation ~25,3°), stop à 6.
 *
 * Les dessins : gameBomb la scène (sans ses enfants nommés — le client la
 * pose déjà en décor, on l'accroche AUSSI en Mc pour jouer l'explosion),
 * sym64 la mèche et sa bombe (ancrées à la bombe, la mèche file à gauche),
 * sym73 l'étincelle, sym88 le monstre, sym67 la fenêtre du masque, sym62 la
 * boule d'eau (mcWaterBall), sym422 la goutte (mcPartGoutte, partagée).
 */
class Bomb extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 540 - this.dif * 3;
    super.init();
    this.limit = 169;
    this.powerMax = 10;            // déclaré comme à l'époque… et comme à l'époque, jamais lu
    this.angle = -Math.PI * 0.75;
    this.speed = 0.5 + this.dif * 0.015;
    this.water = [];
    this.power = null;
    this.fumee = false;
    this.flReady = false;
    this.tourFlamme = 0;
    this.monstreSouffle = false;
    this.attachElements();
  }

  attachElements() {
    // Vide dans la source : la scène (sym92 du SWF) porte déjà ses acteurs.
    // On rejoue ici ses PlaceObject, aux positions du SWF, tous sous
    // PROF.FOND — l'ordre d'accrochage refait l'ordre des profondeurs de la
    // timeline (1, 2, 4, 11, 15), et les clips attachés par script (boules,
    // gouttes) passent devant, comme les attachMovie d'époque au-dessus de
    // la timeline.
    this.fond = this.attacher('gameBomb', PROF.FOND);
    this.fond.arreter();                   // stop() d'époque sur l'image 1

    this.bombe = this.attacher('sym64', PROF.FOND);
    this.bombe.x = 200.8;
    this.bombe.y = 199.85;
    // La fenêtre du masque, aux valeurs posées dans le SWF — l'image 1 du jeu
    // les remplace aussitôt par celles de l'étincelle. Le _yscale d'auteur
    // (99,9466 %) n'est jamais retouché par le code : on le garde.
    this.bombe.masque = { cle: 'sym67', x: 12.45, y: 138.9, sx: 2.409088, sy: 0.999466 };

    this.etincelle = this.attacher('sym73', PROF.FOND);
    this.etincelle.x = -13.25;
    this.etincelle.y = 229.45;

    this.monstre = this.attacher('sym88', PROF.FOND);
    this.monstre.x = 200.8;
    this.monstre.y = 199.85;
    this.monstre.jouer();                  // son entrée, images 1 à 14
  }

  update() {
    super.update();

    // Les TIMELINES — ce que le lecteur Flash faisait tout seul.
    if (!this.fumee && this.fond.image < 2) {
      this.etincelle.allerA(1 + (this.tourFlamme % 3));   // flammes 1-2-3
      this.tourFlamme++;
    } else if (this.etincelle.joue && this.etincelle.image >= 22) {
      this.etincelle.arreter();            // le stop au bout de la fumée
    }
    if (this.monstre.joue && this.monstre.image >= 15) {
      this.monstre.arreter();              // stop() de l'image 15…
      this.flReady = true;                 // …et son _parent.flReady = true
    }
    if (this.fond.joue && this.fond.image >= 6) this.fond.arreter();
    if (this.fond.image >= 2) {
      // L'explosion : la timeline d'époque n'y place plus ni mèche ni
      // étincelle ni masque, et le monstre revient à l'image 4 — instance
      // fraîche (pellicule redémarrée), soufflée en tournoyant.
      this.etincelle.visible = false;
      this.bombe.visible = false;
      const pose = BOMB_SOUFFLE[this.fond.image];
      if (pose) {
        if (!this.monstreSouffle) {
          this.monstreSouffle = true;
          this.monstre.allerA(1);
          this.monstre.jouer();
        }
        this.monstre.visible = true;
        this.monstre.x = pose.x;
        this.monstre.y = pose.y;
        this.monstre.rot = pose.rot;
        this.monstre.sx = pose.s;
        this.monstre.sy = pose.s;
      } else {
        this.monstre.visible = false;
      }
    }

    switch (this.etape) {
      case 1:
        // LA BRAISE remonte la mèche.
        this.etincelle.x += this.speed * Temps.tmod;
        if (this.etincelle.x > this.limit) {
          this.gagne(false);
          this.etape = 2;
          this.fond.jouer();               // play() : la scène déroule l'explosion
          return;
        }
        this.bombe.masque = { cle: 'sym67', x: this.etincelle.x, y: 138.9,
          sx: (LARGEUR - this.etincelle.x) / 100, sy: 0.999466 };

        // L'EAU : toute boule passée sous la ligne de la mèche y éclate.
        for (let i = 0; i < this.water.length; i++) {
          const mc = this.water[i];
          if (mc.y > this.etincelle.y) {
            if (Math.abs(this.etincelle.x - mc.x) < 10) {
              this.fumee = true;           // gotoAndPlay(« smoke »)
              this.etincelle.allerA(5);
              this.etincelle.jouer();
              this.gagne(true);
              this.etape = 2;
              // pas de play() ni de return : coquille d'époque — la charge
              // ci-dessous tourne encore cette image-là.
            }
            this.explosion(mc.x, this.etincelle.y, mc.vitx);
            mc.tuer();
            this.water.splice(i, 1);
            i--;
          }
        }

        // LA CHARGE, tant qu'on appuie ; le lancer au relâchement.
        if (this.socle.flPresse) {
          if (this.power === null) {
            this.power = 0;
          } else {
            this.power = Math.min(this.power + 0.5 * Temps.tmod, 10);
            this.monstre.allerA(Math.round(this.power + 20));
          }
        } else if (this.power !== null) {
          this.launch();
        }
        break;
      default: break;
    }
  }

  launch() {
    if (this.power > 2.5) {
      const mc = this.nouveauPhys('sym62');
      mc.x = this.monstre.x - 39;
      mc.y = this.monstre.y - 63;
      mc.vitx = Math.cos(this.angle) * this.power * 0.8;
      mc.vity = Math.sin(this.angle) * this.power * 0.8;
      mc.poids = 0.5;
      mc.init();
      mc.peau.sx = 0.6;
      mc.peau.sy = 0.6;
      mc.peau.jouer();                     // la boule ondule, en boucle
      this.water.push(mc);
    }
    this.monstre.allerA(20);               // gotoAndStop("20")
    this.power = null;
  }

  explosion(x, y, vx) {
    for (let n = 0; n < 10; n++) {
      const g = this.nouvellePart('sym422');
      g.x = x;
      g.y = y;
      g.vitx = 5 * (this.aleatoire() * 2 - 1) + vx;
      g.vity = -(3 + this.aleatoire() * 8);
      g.echelle = 40 + this.socle.hasard(60);
      g.poids = 0.5;
      g.minuteur = 10 + this.socle.hasard(10);
      g.fonduType = 1;
      g.peau.alpha = 0.6;
      g.init();
    }
  }
}

// Les trois poses du monstre soufflé — les PlaceObject des images 4, 5 et 6
// de la scène (rotation en degrés, échelle du quantifié Flash, ~1).
const BOMB_SOUFFLE = {
  4: { x: 60.5, y: 96.3, rot: 25.34, s: 0.9984 },
  5: { x: 12.6, y: 28.15, rot: 25.31, s: 0.9971 },
  6: { x: -35.5, y: -40.15, rot: 25.34, s: 0.9984 },
};

/*
 * game/Cliff.mt — LA FALAISE : courir en secouant la souris, sauter la
 * crevasse.
 *
 * Le héros court vers la crevasse (à jumpPoint = 1000, large de
 * 60 + dif·2) : sa vitesse vient de l'AGITATION de la souris (+distance
 * parcourue·0,01 par image, amortie 0,96^tmod). Au bord, saut plat
 * automatique (-0,2 rad), à la vitesse de la course. Retomber au-delà : gagné ($win).
 * Retomber avant — on a sauté TROP TÔT — : $tooSoon, et la glissade s'arrête
 * dix pixels avant le bord. Retomber dedans : perdu, sans un mot — le héros
 * disparaît dans la crevasse (aucune image de chute : il continue de tomber,
 * devant le décor, jusqu'au fondu).
 *
 * SANS LE CLIC. Les sources laissaient aussi APPUYER : le héros s'arrêtait,
 * un quart-de-cercle se remplissait (angle -0,05 par temps, plafonné -1,3),
 * et le relâcher lançait cos/sin(angle)·vitesse. Cette visée est retirée : on
 * ne joue qu'à l'agitation de la souris (ou du doigt), un appui ne fait rien.
 *
 * Tout est vérifié contre le bytecode (classe « 2Mm6G1 » du SWF de dev) :
 *   · gameTime = 260, sans difficulté ; cliffLevel = mch - 50 ;
 *     heroDecal = 40 ; les 36 images de course, les poses 40-42 du sprint
 *     (dash = vitesse·0,3 ≥ 4) — et round(heroFrame + 1) peut toucher 37,
 *     coquille d'époque conservée ;
 *   · hero._x += speed SANS tmod à la course, et la glissade de l'étape 4
 *     avance de vitx sans tmod non plus — deux coquilles gardées ;
 *   · le saut : gravité +1·tmod, frein airFrict, rotation
 *     atan2(vity, vitx)/0,0174·0,8 ; les parois de la crevasse renvoient
 *     (vitx·-0,9) tant qu'on n'a pas passé le rebord ; l'atterrissage ne se
 *     juge qu'au retour d'un vrai vol (flWasUp) ;
 *   · super.update() se fait EN DERNIER (la source l'appelle en fin
 *     d'update, après moveMap et l'étape — seul jeu à faire ça) ;
 *   · les étiquettes du héros, en clair dans le SWF : « $jump » à l'image
 *     50, « $win » à 62 (stop 74), « $tooSoon » à 82 (stop 95) — et le stop
 *     d'époque à 55, rejoués à la main comme les timelines de la Bombe.
 *
 * Le DÉCOR est un conteneur (dm.empty) que la caméra fait glisser
 * (decor._x += (40 - hero._x - decor._x)·0,5·tmod) : notre scène n'a pas de
 * conteneurs, on garde decorX et on l'ajoute chaque image aux enfants —
 * arbres, crevasse, héros. Le SOL (mcCliffGround) et le ciel de la scène,
 * eux, sont accrochés au JEU : ils ne bougent pas. La souris se lit au
 * BRUT (socle.souris) : le repère du jeu ne défile pas, seul le décor
 * défile dedans.
 *
 * La crevasse (mcCliffHole, sym371) s'écartèle comme à l'époque : le fond
 * rose (sym368, cent pixels de large — _xscale y vaut la largeur du trou,
 * posé à (-0,1, -2,5)), le bord friable (sym370) à l'entrée, et le même en
 * MIROIR (_xscale -100) déplacé au bout (s2._x = jumpSize).
 *
 * Les dessins : gameCliff le ciel, sym373 le sol, sym363 le héros
 * (98 images), sym366 les arbres (deux variantes), sym368/sym370 la
 * crevasse.
 */
class Cliff extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 260;
    super.init();
    this.jumpPoint = 1000;
    this.jumpSize = 60 + this.dif * 2;
    this.cliffLevel = HAUTEUR - 50;
    this.heroDecal = 40;
    this.heroFrame = 0;
    this.heroFrameMax = 36;
    this.omp = { x: this.socle.souris.x, y: this.socle.souris.y };
    this.speed = 0;
    this.flWasUp = false;
    this.heroX = 0;                // hero._x/_y, dans le repère du décor
    this.heroY = 0;
    this.vitx = 0;
    this.vity = 0;
    this.angle = 0;
    this.decorX = 0;               // decor._x : la caméra
    this.attachElements();
  }

  attachElements() {
    // CLIFF — le sol plein cadre, accroché au JEU : il ne défile pas.
    this.sol = this.attacher('sym373', PROF.SPRITE);
    this.sol.x = 0;
    this.sol.y = this.cliffLevel;
    // DECOR — les arbres et la crevasse, puis le héros à la profondeur 500,
    // au-dessus de tout le décor (il passe DEVANT la crevasse en y tombant).
    this.genDecor();
    this.heroMc = this.attacher('sym363', PROF.SPRITE);
    this.heroMc.arreter();
    this.poserDecor();
  }

  genDecor() {
    this.arbres = [];              // { mc, x } — x en coordonnées décor
    this.trouRose = null;
    let x = 0;
    const ec = 40;
    while (x < this.jumpPoint) {
      x += ec * 0.2 + this.socle.hasard(ec);
      if (x < this.jumpPoint) {
        const mc = this.attacher('sym366', PROF.SPRITE);
        mc.allerA(this.socle.hasard(mc.nbImages) + 1);
        this.arbres.push({ mc, x });
      } else {
        // La crevasse, écartée à jumpSize : fond rose étiré, bord à
        // l'entrée, bord en miroir au bout.
        this.trouRose = this.attacher('sym368', PROF.SPRITE);
        this.trouRose.sx = this.jumpSize / 100;
        this.trouBord1 = this.attacher('sym370', PROF.SPRITE);
        this.trouBord2 = this.attacher('sym370', PROF.SPRITE);
        this.trouBord2.sx = -1;
      }
    }
  }

  moveMap() {
    const x = this.heroDecal - this.heroX;
    const dif = x - this.decorX;
    this.decorX += dif * 0.5 * Temps.tmod;
  }

  /** Le conteneur d'époque, rejoué : chaque enfant reçoit decorX. */
  poserDecor() {
    for (const a of this.arbres) {
      a.mc.x = a.x + this.decorX;
      a.mc.y = this.cliffLevel;
    }
    if (this.trouRose) {
      this.trouRose.x = this.jumpPoint - 0.1 + this.decorX;
      this.trouRose.y = this.cliffLevel - 2.5;
      this.trouBord1.x = this.jumpPoint + this.decorX;
      this.trouBord1.y = this.cliffLevel;
      this.trouBord2.x = this.jumpPoint + this.jumpSize + this.decorX;
      this.trouBord2.y = this.cliffLevel;
    }
    this.heroMc.x = this.heroX + this.decorX;
    this.heroMc.y = this.heroY + this.cliffLevel;
  }

  update() {
    this.moveMap();
    // Les stops de la pellicule du héros (DoActions d'époque : 55, 74, 95).
    if (this.heroMc.joue) {
      if (this.heroMc.image >= 95
        || (this.heroMc.image >= 74 && this.heroMc.image < 82)
        || (this.heroMc.image >= 55 && this.heroMc.image < 62)) {
        this.heroMc.arreter();
      }
    }
    switch (this.etape) {
      case 1: {                    // RUN — l'agitation de la souris propulse
        const p = { x: this.socle.souris.x, y: this.socle.souris.y };
        const dx = p.x - this.omp.x;
        const dy = p.y - this.omp.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        this.speed += dist * 0.01;
        this.speed *= Math.pow(0.96, Temps.tmod);
        this.heroX += this.speed;            // sans tmod, comme la source
        const dash = this.speed * 0.3;
        this.heroFrame = (this.heroFrame + dash) % this.heroFrameMax;
        if (dash < 4) {
          this.heroMc.allerA(Math.round(this.heroFrame + 1));
        } else {
          this.heroMc.allerA(40 + this.socle.hasard(3));
        }
        this.omp = p;
        if (this.heroX > this.jumpPoint) {
          this.heroX = this.jumpPoint;
          this.initJump(-0.2, this.speed);
        }
        // Pas d'appui : la visée au quart-de-cercle des sources (l'appui
        // arrêtait le héros pour régler l'angle) est retirée — le saut se
        // fait seul, au bord.
        break;
      }
      case 3: {                    // JUMP
        this.vity += 1 * Temps.tmod;
        this.vitx *= this.airFrict;
        this.vity *= this.airFrict;
        this.heroX += this.vitx * Temps.tmod;
        this.heroY += this.vity * Temps.tmod;
        this.heroMc.rot = (Math.atan2(this.vity, this.vitx) / 0.0174) * 0.8;
        const flUp = this.heroY < 0;
        const flIn = this.heroX > this.jumpPoint && this.heroX < this.jumpPoint + this.jumpSize;
        if (!flUp) {
          if (this.flWasUp) {
            if (!flIn) {
              if (this.heroX > this.jumpPoint + this.jumpSize) {
                this.gagne(true);
                this.heroMc.allerA(CLIFF_WIN);       // « $win »
                this.heroMc.jouer();
              } else {
                this.gagne(false);
                this.heroMc.allerA(CLIFF_TOOSOON);   // « $tooSoon »
                this.heroMc.jouer();
              }
              this.heroY = 0;
              this.heroMc.rot = 0;
              this.etape = 4;
            } else {
              this.gagne(false);   // dans la crevasse : il tombe, sans un mot
            }
          } else if (!flIn) {
            // Sous le rebord, les parois renvoient.
            this.heroX = Math.min(Math.max(this.jumpPoint, this.heroX),
              this.jumpPoint + this.jumpSize);
            this.vitx *= -0.9;
          }
        }
        this.flWasUp = flUp;
        break;
      }
      case 4: {                    // ATTERRISSAGE — la glissade
        this.vitx *= Math.pow(0.9, Temps.tmod);
        this.heroX += this.vitx;             // sans tmod, comme la source
        if (!this.gagnant && this.heroX > this.jumpPoint - 10) {
          this.heroX = this.jumpPoint - 10;
          this.vitx = 0;
        }
        break;
      }
      default: break;              // l'étape 5 de la source est vide
    }
    this.poserDecor();
    super.update();                // la source l'appelle EN DERNIER
  }

  initJump(angle, power) {
    this.flWasUp = true;
    this.etape = 3;
    // SUR LE FIL : le saut est joué avant la fin du chrono, son issue ne se
    // juge qu'après — le temps qui s'épuise ne le compte plus perdu.
    this.flHorsTemps = true;
    this.vitx = Math.cos(angle) * power;
    this.vity = Math.sin(angle) * power;
    this.heroMc.allerA(CLIFF_JUMP);          // gotoAndStop(« $jump »)
  }
}

// Les étiquettes du héros de la falaise — en CLAIR dans le SWF (seules les
// étiquettes en $ ont échappé à l'obfuscation) : relevées sur sym363.
const CLIFF_JUMP = 50;
const CLIFF_WIN = 62;
const CLIFF_TOOSOON = 82;

/*
 * game/Chain.mt — LA CHAÎNE : recopier le bandeau, case à case.
 *
 * Une grille de fruits (cinq espèces, cases de 50 - round(dif·0,2) px), et
 * en bandeau la SÉQUENCE à recopier : une marche aléatoire auto-évitante de
 * xMax cases tirée sur la grille même (après vingt tirages coincés, elle se
 * rembobine jusqu'à sa première case et repart). On clique la grille dans
 * l'ordre du bandeau — chaque case ADJACENTE à la précédente (|dx| + |dy|
 * = 1) et du BON fruit : la case blanchit (setPColor 20), la case du
 * bandeau fond (échelle vers zéro, ressort 0,5·tmod). Recliquer la dernière
 * l'annule ; cliquer plus loin, un fruit faux ou une case déjà prise remet
 * tout. La chaîne complète : gagné — perdu au chrono seul.
 *
 * Tout est vérifié contre le bytecode (classe « 1MtsF1 » du SWF de dev) :
 *   · gameTime = 400 - dif ; idMax 5 ; chainLength = 8 déclaré et JAMAIS lu
 *     (le bandeau mesure xMax, pas chainLength) — vestige conservé ;
 *   · la grille : xMax = floor((mcw-8)/size), xMargin = mcw - xMax·size,
 *     yMax = floor((mch-(60+size))/size), yMargin = mch - (yMax+1)·size ;
 *     cases à (xMargin·0,5 + (x+0,5)·size, yMargin·0,66 + (y+1,5)·size),
 *     bandeau à yMargin·0,33 + 0,5·size ;
 *   · les directions de la marche dans l'ordre COMPILÉ — {-1,0} {0,1}
 *     {1,0} {0,-1} — car le tirage les indexe ;
 *   · flWin coupe les clics après la victoire (contrairement à la pomme) ;
 *   · la BARRE : l'enfant de timeline de la scène (la bande blanche à 50 %
 *     derrière le bandeau) — la source la règle via un champ jamais
 *     accroché, ça marche parce qu'elle est LÀ, nommée, sur la timeline :
 *     bar._y = size·0,25 + yMargin·0,33, _yscale = size·0,5.
 *
 * Chaque case d'époque est UN clip (fruit + fond nommé « 9A » posé à
 * (-50,-50), feuilleté « 1 » table / « 2 » bandeau) : on l'éclate en deux
 * Mc — le fond (sym336) et le fruit (sym342 sans son fond) — que blanchi
 * teinte ensemble comme le setPColor du parent d'époque. L'appui d'époque
 * (onPress sur la case) devient le carré exact de la tuile : taille size,
 * centré case.
 *
 * Les dessins : gameChain le fond (sans sa barre), sym345 la barre,
 * sym336 la tuile (cinq images — « 1 » et « 2 » servent), sym342 les cinq
 * fruits.
 */
class Chain extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 400 - this.dif;
    super.init();
    this.chainLength = 8;          // déclaré comme à l'époque — et jamais lu
    this.idMax = 5;
    this.size = 50 - Math.round(this.dif * 0.2);
    this.attachElements();
    this.cList = [];
  }

  attachElements() {
    // TABLE
    this.slotList = [];
    this.xMax = Math.floor((LARGEUR - 8) / this.size);
    this.xMargin = LARGEUR - this.xMax * this.size;
    this.yMax = Math.floor((HAUTEUR - (60 + this.size)) / this.size);
    this.yMargin = HAUTEUR - (this.yMax + 1) * this.size;
    for (let x = 0; x < this.xMax; x++) {
      this.slotList[x] = [];
      for (let y = 0; y < this.yMax; y++) this.initTableSlot(x, y);
    }

    // ROW — la marche auto-évitante, remise à zéro après vingt échecs.
    this.rowList = [];
    const dirList = [{ x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }];
    const list = [{ x: this.socle.hasard(this.xMax), y: this.socle.hasard(this.yMax) }];
    this.rowList.push({ id: this.slotList[list[0].x][list[0].y].id, mc: null });
    let t = 0;
    while (list.length < this.xMax) {
      const d = dirList[this.socle.hasard(dirList.length)];
      const last = list[list.length - 1];
      const x = last.x + d.x;
      const y = last.y + d.y;
      let flIn = x >= 0 && x < this.xMax && y >= 0 && y < this.yMax;
      for (let i = 0; i < list.length; i++) {
        if (x === list[i].x && y === list[i].y) { flIn = false; break; }
      }
      if (flIn) {
        list.push({ x, y });
        this.rowList.push({ id: this.slotList[x][y].id, mc: null });
      }
      t++;
      if (t > 20) {
        t = 0;
        while (list.length > 1) { list.pop(); this.rowList.pop(); }
      }
    }
    for (let x = 0; x < this.rowList.length; x++) this.initRowSlot(x);

    // BAR — l'enfant de timeline : la bande blanche derrière le bandeau.
    this.bar = this.attacher('sym345', PROF.FOND);
    this.bar.y = this.size * 0.25 + this.yMargin * 0.33;
    this.bar.sy = this.size * 0.5 / 100;
  }

  /** Une case : le fond (« 9A », posé à -50,-50 du centre) et le fruit. */
  nouvelleCase(px, py, id, style) {
    const k = this.size / 100;
    const fond = this.attacher('sym336', PROF.SPRITE);
    fond.allerA(style);
    fond.x = px - 50 * k;
    fond.y = py - 50 * k;
    fond.sx = k;
    fond.sy = k;
    const mc = this.attacher('sym342', PROF.SPRITE);
    mc.allerA(id + 1);
    mc.x = px;
    mc.y = py;
    mc.sx = k;
    mc.sy = k;
    return { mc, fond, id, px, py };
  }

  initTableSlot(x, y) {
    const id = this.socle.hasard(this.idMax);
    this.slotList[x][y] = this.nouvelleCase(
      this.xMargin * 0.5 + (x + 0.5) * this.size,
      this.yMargin * 0.66 + (y + 1.5) * this.size, id, 1);
  }

  initRowSlot(x) {
    const id = this.rowList[x].id;
    const c = this.nouvelleCase(
      this.xMargin * 0.5 + (x + 0.5) * this.size,
      this.yMargin * 0.33 + 0.5 * this.size, id, 2);
    this.rowList[x].mc = c.mc;
    this.rowList[x].fond = c.fond;
    this.rowList[x].px = c.px;
    this.rowList[x].py = c.py;
  }

  /** onPress d'époque : l'appui tombe sur la tuile — le carré exact. */
  click() {
    const sx = this.sourisX;
    const sy = this.sourisY;
    const demi = this.size / 2;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const s = this.slotList[x][y];
        if (sx > s.px - demi && sx < s.px + demi && sy > s.py - demi && sy < s.py + demi) {
          this.press(x, y);
          return;
        }
      }
    }
  }

  press(x, y) {
    if (this.gagnant) return;      // flWin d'époque : la victoire fige tout
    if (this.cList.length === 0) {
      this.select(x, y);
      return;
    }
    const last = this.cList[this.cList.length - 1];
    const dx = last.x - x;
    const dy = last.y - y;
    const sum = Math.abs(dx) + Math.abs(dy);
    if (sum === 0) {
      this.cancel(x, y);
    } else if (sum === 1) {
      this.select(x, y);
    } else {
      this.deselect();
    }
  }

  /** setPColor(mc, blanc, p) : blanchi = 1 - p/100, sur le fruit ET le fond. */
  teinter(s, p) {
    s.mc.blanchi = 1 - p / 100;
    s.fond.blanchi = 1 - p / 100;
  }

  cancel(x, y) {
    this.teinter(this.slotList[x][y], 100);
    this.cList.pop();
  }

  select(x, y) {
    for (let i = 0; i < this.cList.length; i++) {
      const p = this.cList[i];
      if (p.x === x && p.y === y) {
        this.deselect();
        return;
      }
    }
    const matchId = this.rowList[this.cList.length].id;
    const info = this.slotList[x][y];
    if (info.id === matchId) {
      this.cList.push({ x, y });
      this.teinter(info, 20);
      if (this.cList.length === this.rowList.length) this.gagne(true);
    } else {
      this.deselect();
    }
  }

  deselect() {
    while (this.cList.length > 0) {
      const p = this.cList.pop();
      this.teinter(this.slotList[p.x][p.y], 100);
    }
  }

  /** Les cases du bandeau fondent à mesure que la chaîne se recopie. */
  checkRowVanish() {
    for (let i = 0; i < this.rowList.length; i++) {
      let trg = this.size;
      if (i < this.cList.length) trg = 0;
      const r = this.rowList[i];
      const dif = trg - r.mc.sx * 100;
      const s = r.mc.sx * 100 + dif * 0.5 * Temps.tmod;
      r.mc.sx = s / 100;
      r.mc.sy = s / 100;
      r.fond.sx = s / 100;
      r.fond.sy = s / 100;
      r.fond.x = r.px - 50 * (s / 100);
      r.fond.y = r.py - 50 * (s / 100);
    }
  }

  update() {
    switch (this.etape) {
      case 1:
        this.checkRowVanish();
        break;
      default: break;
    }
    super.update();                // la source l'appelle en dernier
  }
}

/*
 * game/Ghost.mt — LE FANTÔME : souffler la bulle hors de la grotte.
 *
 * Un fantôme suit la souris (ressort 0,1·tmod) dans une grotte ; une bulle
 * (poids 0,004 — elle coule à peine) attend au fond à droite. APPUYER le
 * fait souffler : à moins de 80 px, la bulle est poussée à l'opposé
 * (c = 1 - dist/80, force 0,1·tmod) et se met à trembler (blob += 0,02·c).
 * La sortir par la GAUCHE (x < 0) : gagné. La laisser toucher la paroi ou
 * une stalactite : elle éclate — perdu. Le chrono : 340, sans difficulté —
 * c'est la TAILLE des stalactites qui monte (image 1 + floor(dif·0,1)).
 *
 * Tout est vérifié contre le bytecode (classe « 5cciQ1 » du SWF de dev) :
 *   · le regard : le fantôme fixe la bulle à moins de 80 px, la souris
 *     sinon — miroir ±100, rotation atan2/0,0174 + ((sens·0,5)+0,5)·180 ;
 *   · l'ALPHA : hors du tunnel il s'efface (cible 0, ressort 0,15·tmod)
 *     mais le clamp d'époque le retient à 20 % — jamais tout à fait
 *     disparu ;
 *   · la bulle tremble : decal += tmod·(16 + blob·0) — le « + blob·0 »
 *     est DANS le compilé, coquille conservée —, blob s'amortit en
 *     0,95^tmod, échelles 100·c et 100/c avec c = 1 + cos(decal/100)·blob ;
 *   · à l'éclat : play() (images 2-5) puis le DoAction d'époque de
 *     l'image 5 retire le phys (skin.«76z».kill()) — rejoué à la main ;
 *   · la source annote le hitTest de la grotte « HIT TEST A ADAPTER
 *     ( --> FRUTIPARC ) » — c'est fait, vingt ans plus tard : les CONTOURS
 *     extraits du SWF (le tunnel rouge invisible sym272, la pique sym274)
 *     jouent le hitTest(x, y, true) du lecteur en pair-impair par
 *     remplissage, union des remplissages (dansContour).
 *
 * isIn(x, y) = hors du tunnel OU dans une stalactite. Les stalactites de la
 * timeline : sym275 (dix images, la pique étirée par paliers), « 3c1 » en
 * haut à (73.5, 24.6), « 4c1 » RETOURNÉE (échelles -1) à (163.6, 214.1) —
 * une stalagmite. Le test remonte leurs matrices d'époque (la pique posée à
 * (-2.8, ty) et étirée de sy, relevés sur les PlaceObject, GHOST_ETAGES).
 *
 * Les dessins : gameGhost la grotte (sans ses enfants — le tunnel rouge
 * resterait cuit dans le décor), sym269 le fantôme (2 poses), sym264 la
 * bulle (l'éclat en images 2-5), sym275 la stalactite.
 */
class Ghost extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 340;
    super.init();
    this.blob = 0;
    this.decal = 0;
    this.attachElements();
  }

  attachElements() {
    // GHOST
    this.ghost = this.nouveauPhys('sym269');
    this.ghost.x = LARGEUR - 10;
    this.ghost.y = HAUTEUR * 0.5;
    this.ghost.flPhys = false;
    this.ghost.peau.arreter();
    this.ghost.init();

    // BUBBLE
    this.bulle = this.nouveauPhys('sym264');
    this.bulle.x = LARGEUR - 24;
    this.bulle.y = HAUTEUR * 0.5;
    this.bulle.poids = 0.004;
    this.bulle.init();
    this.bulle.peau.arreter();           // le stop d'époque sur l'image 1

    // STALACTITES — les enfants de timeline, à la taille de la difficulté.
    const image = 1 + Math.floor(this.dif * 0.1);
    this.s1 = this.attacher('sym275', PROF.FOND);
    this.s1.x = 73.5;
    this.s1.y = 24.6;
    this.s1.allerA(image);
    this.s2 = this.attacher('sym275', PROF.FOND);
    this.s2.x = 163.6;
    this.s2.y = 214.1;
    this.s2.sx = -1;                     // le placement d'époque : tournée
    this.s2.sy = -1;                     // de 180° — une stalagmite
    this.s2.allerA(image);

    // Le TUNNEL : la forme rouge invisible — un contour, pas un dessin.
    this.contourTunnel = this.socle.mesures.sym272.contour;
    this.contourPique = this.socle.mesures.sym274.contour;
  }

  update() {
    switch (this.etape) {
      case 1:
        this.moveGhost();
        this.moveBubble();
        break;
      default: break;
    }
    super.update();                      // la source l'appelle en dernier
  }

  moveGhost() {
    const m = { x: this.sourisX, y: this.sourisY };

    // MOVE
    const dx0 = this.ghost.x - m.x;
    const dy0 = this.ghost.y - m.y;
    this.ghost.x -= dx0 * 0.1 * Temps.tmod;
    this.ghost.y -= dy0 * 0.1 * Temps.tmod;

    // LOOK — la bulle si elle est proche, la souris sinon.
    const dist = this.ghost.distance(this.bulle);
    const focus = dist < 80 ? this.bulle : m;
    const sens = focus.x < this.ghost.x ? -1 : 1;
    const dx = this.ghost.x - focus.x;
    const dy = this.ghost.y - focus.y;
    this.ghost.peau.sx = sens;           // _xscale = 100·sens
    this.ghost.peau.rot = Math.atan2(dy, dx) / 0.0174 + ((sens * 0.5) + 0.5) * 180;

    // BLOW
    if (this.socle.flPresse) {
      this.ghost.peau.allerA(2);
      if (dist < 80) {
        const c = 1 - dist / 80;
        const a = this.ghost.angle(this.bulle);
        this.bulle.vitx += Math.cos(a) * c * 0.1 * Temps.tmod;
        this.bulle.vity += Math.sin(a) * c * 0.1 * Temps.tmod;
        this.blob += Temps.tmod * 0.02 * c;
      }
    } else {
      this.ghost.peau.allerA(1);
    }

    // ALPHA — hors du tunnel, le fantôme s'efface… jamais sous 20 %.
    let alpha = 100;
    if (this.isIn(this.ghost.x, this.ghost.y)) alpha = 0;
    const da = alpha - this.ghost.peau.alpha * 100;
    this.ghost.peau.alpha = Math.min(Math.max(20,
      this.ghost.peau.alpha * 100 + da * 0.15 * Temps.tmod), 100) / 100;
  }

  moveBubble() {
    // BLOB — le tremblement : « 16 + blob·0 », coquille d'époque comprise.
    this.decal = (this.decal + Temps.tmod * (16 + this.blob * 0)) % 628;
    this.blob *= Math.pow(0.95, Temps.tmod);
    const c = 1 + Math.cos(this.decal / 100) * this.blob;
    this.bulle.peau.sx = c;              // _xscale = 100·c
    this.bulle.peau.sy = 1 / c;          // _yscale = 100/c

    if (this.bulle.x < 0) this.gagne(true);

    // HIT — « HIT TEST A ADAPTER ( --> FRUTIPARC ) », disait la source.
    if (this.isIn(this.bulle.x, this.bulle.y)) {
      this.bulle.peau.jouer();           // l'éclat, images 2-5
      this.bulle.vitx = 0;
      this.bulle.vity = 0;
      this.gagne(false);
    }
    // Le DoAction d'époque de l'image 5 : le phys éclaté se retire. La
    // cinquième image répète la quatrième (pas d'image-clé) et le kill se
    // joue à son entrée, avant tout rendu — l'éclat visible fait 2-3-4,
    // puis plus rien : on retire au bout de la pellicule.
    if (this.bulle.vivant && this.bulle.peau.joue
      && this.bulle.peau.image >= this.bulle.peau.nbImages) {
      this.bulle.tuer();
    }
  }

  /** Une stalactite d'époque : son repère (±180°), puis la pique étirée. */
  dansStalactite(s, x, y) {
    const lx = (x - s.x) * (s.sx < 0 ? -1 : 1);
    const ly = (y - s.y) * (s.sy < 0 ? -1 : 1);
    const e = GHOST_ETAGES[s.image - 1];
    return dansContour(this.contourPique, lx + 2.8, (ly - e.ty) / e.sy);
  }

  isIn(x, y) {
    return !dansContour(this.contourTunnel, x, y)
      || this.dansStalactite(this.s1, x, y)
      || this.dansStalactite(this.s2, x, y);
  }
}

// Les dix paliers de la stalactite — les PlaceObject des images de sym275 :
// la pique (sym274) posée à (-2.8, ty) et étirée de sy.
const GHOST_ETAGES = [
  { sy: 0.267136, ty: 5.15 }, { sy: 0.348572, ty: 4.55 }, { sy: 0.429993, ty: 4.05 },
  { sy: 0.511414, ty: 3.5 }, { sy: 0.59285, ty: 2.95 }, { sy: 0.674286, ty: 2.45 },
  { sy: 0.755722, ty: 1.85 }, { sy: 0.837143, ty: 1.35 }, { sy: 0.918564, ty: 0.75 },
  { sy: 1, ty: 0.25 },
];

/*
 * game/Balance.mt — LA BALANCE : trouver le poids caché.
 *
 * Un fléau (à 120, 29 — le fléau doré de gfx.fla) porte deux plateaux pendus à ±80 ; le gauche pèse
 * left = 12 + random(60), INVISIBLE — seule l'inclinaison le trahit. En bas,
 * trois poids étalons (2, 5 et 20, dessinés à l'échelle sqrt(p)·20) : les
 * cliquer les pose sur le plateau droit (cinq par calibre au plus,
 * échelle sqrt(p)·12), cliquer un poids posé retire le DERNIER de son
 * calibre. Le fléau court vers (right - left)·6 borné à ±20 (ressort 0,1
 * borné ±0,5, amorti 0,92^tmod). Égalité, fléau posé (|vitr| < 0,6 et
 * |rotation| < 0,6) : gagné — perdu au chrono (500 - dif·3).
 *
 * Tout est vérifié contre le bytecode (classe « 6Q4T45 » du SWF de dev) :
 *   · le LAPIN de la source (attachMC mcBalanceRabbit, échelle 30 + left —
 *     la bestiole qui montre le poids) n'était pas dans le compilé de dev ;
 *     gfx.fla l'a dessiné : il est assis sur le plateau gauche (décembre
 *     2026) ;
 *   · la profondeur d'époque des poids posés — floor(d + 10^(3-n)), le
 *     compteur d dans le champ « 4 » de p2 — fait l'ordre de dessin :
 *     reproduite dans la profondeur de scène ;
 *   · l'étalement sur le plateau : w = la LARGEUR AFFICHÉE du premier
 *     poids du calibre, e = (60 - (n·w))/(n-1), x = w·0,5 + (w+e)·i - 30 ;
 *   · flWin bloque l'ajout après la victoire ; le retrait, lui, reste
 *     permis (removePoid ne teste rien) — coquille conservée.
 *
 * Les plateaux d'époque pendent leur conteneur vide (« 44Qvg », à +93) où
 * s'accrochent les poids : on garde la position LOCALE de chaque poids posé
 * et on la repose chaque image sous le plateau droit, qui suit le fléau.
 *
 * Les dessins : gameBalance le fond et son pied, sym258 le fléau,
 * sym256 la corde et l'assiette, sym250 le poids.
 */
class Balance extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 500 - this.dif * 3;
    super.init();
    this.pInfoList = [2, 5, 20];
    this.d = 0;                    // Std.cast(p2).d — le compteur de profondeur
    this.plateWidth = 60;
    this.barRay = 80;
    this.left = 12 + this.socle.hasard(60);
    this.rotCible = -20;           // `rot` des sources (la cible du fléau)
    this.vitr = 0;
    this.right = 0;
    this.attachElements();
  }

  attachElements() {
    // Le fléau et les plateaux — les enfants de timeline de la scène.
    this.bar = this.attacher('sym258', PROF.SPRITE);
    // Le fléau doré de gfx.fla : à (120,2 ; 29,4), ses plateaux pendus deux
    // pixels plus haut (27,4) que son axe.
    this.bar.x = 120.2;
    this.bar.y = 29.4;
    this.dyPlateau = -2;
    this.p1 = this.attacher('sym256', PROF.SPRITE);
    this.p2 = this.attacher('sym256', PROF.SPRITE);
    // Le LAPIN (mcBalanceRabbit de gfx.fla) assis sur le plateau gauche : sa
    // taille dit le poids caché. La source prévoyait 30 + left (%) — jusqu'à
    // 101 %, plus large que l'assiette ; on garde la même progression,
    // ramenée de 40 % (left 12, le plus léger) à 90 % (left 71, le plus
    // lourd). Un indice, pas une réponse : il faut encore peser.
    this.lapin = this.attacher('gxLapin', PROF.SPRITE);
    this.lapin.sx = this.lapin.sy = 0.4 + (this.left - 12) / 59 * 0.5;
    this.p1.x = 39.4;              // les PlaceObject — remplacés dès la
    this.p1.y = 27.4;              // première image par le suivi du fléau
    this.p2.x = 200.8;
    this.p2.y = 27.4;

    // POIDS — les trois étalons du bas.
    this.pList = [];
    this.boutons = [];
    const max = this.pInfoList.length;
    const ec = LARGEUR / (max + 1);
    for (let i = 0; i < max; i++) {
      this.pList[i] = [];
      const mc = this.nouveauSprite('sym250');
      mc.x = ec * (i + 1);
      mc.y = HAUTEUR - 10;
      mc.peau.sx = Math.sqrt(this.pInfoList[i]) * 20 / 100;
      mc.peau.sy = mc.peau.sx;
      mc.init();
      this.boutons.push(mc);
    }
  }

  /** onPress d'époque : les étalons du bas, puis les poids posés (dessus). */
  click() {
    if (this.etape !== 1) return;
    const sx = this.sourisX;
    const sy = this.sourisY;
    // Les poids posés d'abord, du plus haut au plus bas (la profondeur
    // d'époque) : cliquer l'un d'eux retire le dernier de son calibre.
    let haut = null;
    for (let n = 0; n < this.pList.length; n++) {
      for (const p of this.pList[n]) {
        if (p.mc.contient(sx, sy) && (!haut || p.mc.prof > haut.mc.prof)) haut = p;
      }
    }
    if (haut) {
      this.removePoid(haut.n);
      return;
    }
    for (let i = 0; i < this.boutons.length; i++) {
      if (this.boutons[i].contient(sx, sy)) {
        this.addPoid(i);
        return;
      }
    }
  }

  addPoid(n) {
    if (this.pList[n].length > 4 || this.gagnant) return;
    this.d++;
    const prof = Math.floor(this.d + Math.pow(10, this.pList.length - n));
    const mc = this.attacher('sym250', PROF.SPRITE + prof * 1e-6);
    mc.sx = Math.sqrt(this.pInfoList[n]) * 12 / 100;
    mc.sy = mc.sx;
    this.pList[n].push({ mc, n, lx: 0 });
    this.updatePlate();
  }

  removePoid(n) {
    // Pas de garde flWin ici : l'époque laissait retirer après la victoire.
    const p = this.pList[n].pop();
    if (p) p.mc.enlever();
    this.updatePlate();
  }

  updatePlate() {
    this.right = 0;
    for (let n = 0; n < this.pList.length; n++) {
      const a = this.pList[n];
      if (a.length) {
        const b = a[0].mc.boite || { x0: -25, x1: 25 };
        const w = (b.x1 - b.x0) * a[0].mc.sx;          // a[0]._width d'époque
        const wt = (a.length - 1) * w;
        // UN SEUL poids du calibre : la formule d'époque divise par zéro
        // (a.length - 1), e vaut l'infini et (w + e)·0 donne NaN. Flash
        // ignorait ce _x invalide — le poids restait à 0, au milieu du
        // plateau ; ici il partait en NaN : INVISIBLE, et impossible à
        // cliquer pour le retirer (le « poids fantôme » de la balance, le
        // gros surtout, qu'on pose rarement en double). Seul, il se pose
        // donc au centre, comme dans le SWF.
        if (a.length === 1) {
          a[0].lx = 0;
        } else {
          const e = (this.plateWidth - (wt + w)) / (a.length - 1);
          for (let i = 0; i < a.length; i++) {
            a[i].lx = w * 0.5 + (w + e) * i - this.plateWidth * 0.5;
          }
        }
      }
      this.right += a.length * this.pInfoList[n];
    }
    const lim = 20;
    this.rotCible = Math.min(Math.max(-lim, (this.right - this.left) * 6), lim);
  }

  update() {
    switch (this.etape) {
      case 1: {
        const dr = this.rotCible - this.bar.rot;
        const lim = 0.5;
        this.vitr += Math.min(Math.max(-lim, dr * 0.1), lim);
        this.vitr *= Math.pow(0.92, Temps.tmod);
        this.bar.rot += this.vitr * Temps.tmod;

        const a = this.bar.rot * 0.0174;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this.p1.x = this.bar.x - ca * this.barRay;
        this.p1.y = this.bar.y - sa * this.barRay + this.dyPlateau;
        this.p2.x = this.bar.x + ca * this.barRay;
        this.p2.y = this.bar.y + sa * this.barRay + this.dyPlateau;

        // Le lapin suit le conteneur du plateau gauche (+93).
        this.lapin.x = this.p1.x - 0.2;
        this.lapin.y = this.p1.y + 93;
        // Les poids posés suivent le conteneur du plateau droit (+93).
        for (const file of this.pList) {
          for (const p of file) {
            p.mc.x = this.p2.x - 0.2 + p.lx;
            p.mc.y = this.p2.y + 93;
          }
        }

        if (this.right === this.left && Math.abs(this.vitr) < 0.6
          && Math.abs(this.bar.rot) < 0.6) {
          this.gagne(true);
        }
        break;
      }
      default: break;
    }
    super.update();                // la source l'appelle en dernier
  }
}

/*
 * game/Picture.mt — L'IMAGE : mémoriser l'orientation du tableau.
 *
 * Un tableau descend dans son cadre, les PORTES se ferment (la pellicule du
 * cadre, 21 images), et le cadre subit mvt = 2 + floor(dif·0,05) tours de
 * passe-passe : quart de tour (±90°, un tirage sur trois de chaque côté) ou
 * MIROIR (l'échelle court de 100 à -100 — un retournement à plat, à
 * mi-vitesse), enchaînés avec une pause qui fond de moitié à chaque coup
 * (pausePool 10, puis 5, 2,5…). Les portes rouvertes sur trois tableaux
 * candidats montés du bas : cliquer celui qui a l'orientation FINALE
 * (rot 0-3 quarts, face 0-1 miroir). gameTime = 400, la difficulté joue
 * sur la vitesse (30 + dif·0,2) et le nombre de tours.
 *
 * Tout est vérifié contre la classe « 0CvjR5 » du SWF de dev — dont LE
 * FALLTHROUGH d'époque : le case 2 (les portes) n'a PAS de break, il
 * déborde dans le case 3 (le tour) — sans effet quand tout est nul, mais
 * l'image où les portes finissent de se fermer lance launchMvt PUIS avance
 * déjà son premier pas de décalage. Le compilé le confirme (le corps du
 * case 2 coule dans le case 3) : on garde le fallthrough.
 *
 * Autres manies conservées :
 *   · la face INITIALE vaut 1 (l'image stoppée sur sa première pellicule —
 *     gotoAndStop(2 - face) : face 1 → image 1, face 0 → image 2, le
 *     dessin en miroir) ;
 *   · le miroir horizontal force rot pair, le vertical force rot impair
 *     (rot += 2 selon la parité) — la géométrie du retournement ;
 *   · les trois candidats sont tirés distincts et différents de la
 *     réponse, PUIS l'un d'eux (winIndex = random(3)) est écrasé par la
 *     réponse ;
 *   · l'étape 5 de la source (les portes rouvertes après le choix) n'est
 *     pas un case du switch : plus rien ne bouge, le verdict suit.
 *
 * Les dessins : gamePicture le mur, sym246 le tableau (image 1 droite,
 * image 2 en miroir), sym242 le cadre et ses portes (21 images).
 */
class Picture extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 400;
    super.init();
    this.speed = 30 + this.dif * 0.2;
    this.mvt = 2 + Math.floor(this.dif * 0.05);
    this.size = 100;
    this.rot = 0;
    this.face = 1;
    this.pausePool = 10;
    this.decal = null;
    this.tRotation = null;
    this.tXScale = null;
    this.tYScale = null;
    this.pause = null;
    this.cSpeed = 1;
    this.image = 0;                // `frame` des sources : la porte
    this.doorSens = 1;
    this.winIndex = 0;
    this.tryList = [];
    this.attachElements();
    this.picSize = 68;
    this.marginDown = this.picSize + 20;
  }

  attachElements() {
    // IMG
    this.img = this.nouveauSprite('sym246');
    this.img.x = LARGEUR * 0.5;
    this.img.y = -this.size * 0.5;
    this.img.peau.sx = this.size / 100;
    this.img.peau.sy = this.size / 100;
    this.img.peau.arreter();
    this.img.init();
    // CADRE
    this.cadre = this.nouveauSprite('sym242');
    this.cadre.x = LARGEUR * 0.5;
    this.cadre.y = HAUTEUR * 0.5;
    this.cadre.peau.sx = this.size / 100;
    this.cadre.peau.sy = this.size / 100;
    this.cadre.peau.arreter();
    this.cadre.init();
  }

  update() {
    switch (this.etape) {
      case 1: {                    // SHOW — le tableau descend dans le cadre
        const dy = this.cadre.y - this.img.y;
        this.img.y += dy * 0.4 * Temps.tmod;
        if (Math.abs(dy) < 0.5) {
          this.etape = 2;
          this.doorSens = 1;
          this.image = 0;
          this.img.y = this.cadre.y;
        }
        break;
      }
      case 2:                      // MOVE DOOR
        this.image += this.doorSens * Temps.tmod;
        if (this.image < 0) {
          this.image = 0;
          this.etape = 5;
        }
        if (this.image > this.cadre.peau.nbImages - 1) {
          this.image = this.cadre.peau.nbImages - 1;
          this.img.peau.visible = false;
          this.etape = 3;
          this.launchMvt();
        }
        this.cadre.peau.allerA(Math.round(this.image + 1));
        // PAS de break : la source n'en a pas, le compilé coule dans le
        // case 3 — l'image de la fermeture avance déjà son premier pas.
        /* fallthrough */
      case 3: {                    // TURN
        if (this.decal !== null) {
          this.decal += Temps.tmod * this.speed * this.cSpeed;
          this.checkReset();
        }
        const c = (1 - Math.cos(this.decal / 100)) * 0.5;
        if (this.tRotation !== null) {
          this.cadre.peau.rot = c * this.tRotation;
        }
        if (this.tXScale !== null) {
          this.cadre.peau.sx = (100 + this.tXScale * c * 2) / 100;
        }
        if (this.tYScale !== null) {
          this.cadre.peau.sy = (100 + this.tYScale * c * 2) / 100;
        }
        if (this.pause !== null) {
          if (this.pause < 0) {
            this.pause = null;
            this.launchMvt();
          } else {
            this.pause -= Temps.tmod;
          }
        }
        break;
      }
      case 4: {                    // CHOOSE — les candidats montent
        let ty = HAUTEUR - this.marginDown * 0.5;
        for (let i = 0; i < this.tryList.length; i++) {
          const info = this.tryList[i];
          if (info.timer < 0) {
            const d = ty - info.mc.y;
            info.mc.y += d * 0.3 * Temps.tmod;
          } else {
            info.timer -= Temps.tmod;
          }
        }
        ty = (HAUTEUR - this.marginDown) * 0.5;
        const d = ty - this.cadre.y;
        this.cadre.y += d * 0.3 * Temps.tmod;
        this.img.y = this.cadre.y;
        break;
      }
      default: break;              // l'étape 5 d'époque : plus rien ne bouge
    }
    super.update();
  }

  launchMvt() {
    this.mvt--;
    this.decal = 0;
    switch (this.socle.hasard(6)) {
      case 0:
      case 1:
        this.rot = (this.rot + 1) % 4;
        this.tRotation = 90;
        this.cSpeed = 1;
        break;
      case 2:
      case 3:
        this.rot = (this.rot + 3) % 4;
        this.tRotation = -90;
        this.cSpeed = 1;
        break;
      case 4:
        this.tXScale = -100;
        if (this.rot === 1 || this.rot === 3) this.rot = (this.rot + 2) % 4;
        this.face = (this.face + 1) % 2;
        this.cSpeed = 0.5;
        break;
      case 5:
        this.tYScale = -100;
        if (this.rot === 0 || this.rot === 2) this.rot = (this.rot + 2) % 4;
        this.face = (this.face + 1) % 2;
        this.cSpeed = 0.5;
        break;
      default: break;
    }
  }

  checkReset() {
    if (this.decal > 314) {
      this.cadre.peau.rot = 0;
      this.cadre.peau.sx = 1;
      this.cadre.peau.sy = 1;
      this.tRotation = null;
      this.tXScale = null;
      this.tYScale = null;
      this.decal = null;
      if (this.mvt > 0) {
        this.pause = this.pausePool;
        this.pausePool *= 0.5;
      } else {
        this.etape = 4;
        this.initTryStep();
      }
    }
  }

  initTryStep() {
    // INIT TRYLIST — trois candidats distincts, différents de la réponse…
    this.tryList = [];
    for (let i = 0; i < 3; i++) {
      const r = this.socle.hasard(4);
      const f = this.socle.hasard(2);
      let flValide = r !== this.rot || f !== this.face;
      for (let n = 0; n < this.tryList.length; n++) {
        const o = this.tryList[n];
        if (o.rot === r && o.face === f) flValide = false;
      }
      if (flValide) {
        this.tryList.push({ rot: r, face: f, mc: null, timer: 4 + i * 8 });
      } else {
        i--;
      }
    }
    // …puis l'un d'eux est écrasé par la réponse.
    this.winIndex = this.socle.hasard(3);
    const inf = this.tryList[this.winIndex];
    inf.rot = this.rot;
    inf.face = this.face;

    // GEN PIC
    const max = this.tryList.length;
    const w = LARGEUR - max * this.picSize;
    const e = w / (max + 1);
    for (let i = 0; i < max; i++) {
      const info = this.tryList[i];
      const mc = this.nouveauSprite('sym246');
      mc.x = e + this.picSize * 0.5 + i * (e + this.picSize);
      mc.y = HAUTEUR + this.picSize * 0.5;
      mc.peau.sx = this.picSize / 100;
      mc.peau.sy = this.picSize / 100;
      mc.peau.allerA(2 - info.face);
      mc.peau.rot = info.rot * 90;
      mc.init();
      this.tryList[i].mc = mc;
    }
  }

  /** onPress d'époque des candidats — vivants dès leur montée. */
  click() {
    const sx = this.sourisX;
    const sy = this.sourisY;
    for (let i = 0; i < this.tryList.length; i++) {
      if (this.tryList[i].mc && this.tryList[i].mc.contient(sx, sy)) {
        this.select(i);
        return;
      }
    }
  }

  select(i) {
    this.gagne(i === this.winIndex);
    this.doorSens = -1;
    this.etape = 2;
    this.img.peau.visible = true;
    this.img.peau.rot = this.rot * 90;
    this.img.peau.allerA(2 - this.face);
  }
}

/*
 * game/Plate.mt — L'ASSIETTE : récurer les taches à l'éponge.
 *
 * Une assiette monte du bas de l'écran (ressort 0,2 vers le centre),
 * constellée de 6 + dif·0,09 taches (rayon 10 + dif·0,1 + random(30),
 * posées en polaire dans le rayon restant). L'éponge (rayon 30 - dif·0,15)
 * court après la souris (ressort 0,5) : la PUISSANCE du récurage, c'est la
 * distance parcourue depuis l'image d'avant ×0,1 — il faut FROTTER. Chaque
 * tache sous l'éponge perd c·power de vie (c = 1 - dist/(sRay + ray)), et
 * le coefficient FOND de moitié à chaque tache touchée dans la même image
 * (la première prend tout). Vie à zéro : la tache sort de la liste — son
 * clip RESTE, à l'alpha zéro, comme à l'époque. Plus de taches : gagné.
 *
 * Tout est vérifié contre la classe « 0q8Ho1 » du SWF de dev :
 *   · gameTime 320 ; la mousse : round(power) flocons par image sous
 *     l'éponge (dans les 100 px du centre de l'assiette), échelle
 *     100 ± 50, pellicule lancée à random(3) + 1 — et leur DoAction
 *     d'époque les retire à la dernière image (notre `finit`) ;
 *   · le ruissellement : dix mcPartWaterFlow lancés à random(10) + 1, qui
 *     se retirent pareil au bout de leurs trente-six images ;
 *   · op naît à (0,0) : la première image mesure la distance de l'éponge à
 *     l'ORIGINE — un petit paquet de mousse gratuit au départ, conservé ;
 *   · tout ce qui vit sur l'assiette (taches, mousse, ruissellement) est
 *     accroché DANS son clip : on garde les coordonnées locales et on les
 *     repose sous l'assiette à chaque image, l'éponge par-dessus tout.
 *
 * Les dessins : gamePlate le fond, sym129 l'assiette, sym125 la tache
 * (quatre formes), sym120 l'éponge, sym115 la mousse, sym118 l'eau.
 */
class Plate extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 320;
    super.init();
    this.pRay = 50;
    this.sRay = 30 - this.dif * 0.15;
    this.depthRun = 0;
    this.op = { x: 0, y: 0 };
    this.attachElements();
  }

  attachElements() {
    // PLATE
    this.plate = this.nouveauSprite('sym129');
    this.plate.x = LARGEUR * 0.5;
    this.plate.y = HAUTEUR * 1.5;
    this.plate.peau.sx = this.pRay * 2 / 100;
    this.plate.peau.sy = this.pRay * 2 / 100;
    this.plate.init();

    // TACHES — attachées dans l'assiette : coordonnées locales gardées.
    this.tache = [];
    this.enAssiette = [];
    const max = 6 + this.dif * 0.09;
    for (let i = 0; i < max; i++) {
      const mc = this.attacher('sym125', PROF.SPRITE);
      const ray = 10 + this.dif * 0.1 + this.socle.hasard(30);
      const d = this.socle.hasard(Math.floor(100 - ray));
      const a = this.socle.hasard(628) / 100;
      const lx = Math.cos(a) * d;
      const ly = Math.sin(a) * d;
      mc.sx = ray * 2 / 100;
      mc.sy = ray * 2 / 100;
      mc.alpha = 1;
      mc.rot = this.socle.hasard(360);
      mc.allerA(this.socle.hasard(mc.nbImages) + 1);
      this.tache.push({ mc, ray, life: ray, lx, ly });
      this.enAssiette.push({ mc, lx, ly });
    }

    // SPONGE — par-dessus l'assiette et tout ce qu'elle porte.
    this.sponge = this.nouveauSpriteDevant();

    // PART WATER — le ruissellement, lancé au hasard, qui s'efface seul.
    for (let i = 0; i < 10; i++) {
      const mc = this.attacher('sym118', PROF.SPRITE);
      const d = this.socle.hasard(100);
      const a = this.socle.hasard(628) / 100;
      const s = (50 + this.aleatoire() * 50) / 100;
      mc.sx = s;
      mc.sy = s;
      mc.allerA(this.socle.hasard(10) + 1);
      mc.jouer();
      mc.finit = true;             // le removeMovieClip de sa dernière image
      this.enAssiette.push({ mc, lx: Math.cos(a) * d, ly: Math.sin(a) * d });
    }
    this.poserAssiette();
  }

  /** L'éponge : un sprite posé DEVANT (la mousse d'après reste dessous). */
  nouveauSpriteDevant() {
    const s = this.nouveauSprite('sym120');
    s.peau.prof = PROF.DEVANT;
    s.x = LARGEUR * 0.5;
    s.y = HAUTEUR * 0.5;
    s.peau.sx = this.sRay * 2 / 100;
    s.peau.sy = this.sRay * 2 / 100;
    s.init();
    return s;
  }

  /** Le clip de l'assiette, rejoué : ses enfants la suivent. */
  poserAssiette() {
    for (const o of this.enAssiette) {
      if (!o.mc.vivant) continue;
      o.mc.x = this.plate.x + o.lx;
      o.mc.y = this.plate.y + o.ly;
    }
  }

  update() {
    super.update();
    switch (this.etape) {
      case 1: {
        // PLATE
        this.plate.vers({ x: LARGEUR * 0.5, y: HAUTEUR * 0.5 }, 0.2, null);
        // MOVE SPONGE
        this.sponge.vers({ x: this.sourisX, y: this.sourisY }, 0.5, null);
        const power = this.sponge.distance(this.op) * 0.1;

        // MOUSSE
        const max = Math.round(power);
        const dx = this.sponge.x - this.plate.x;
        const dy = this.sponge.y - this.plate.y;
        for (let i = 0; i < max; i++) {
          const d = this.socle.hasard(Math.floor(this.sRay));
          const a = this.socle.hasard(628) / 100;
          const x = dx + Math.cos(a) * d;
          const y = dy + Math.sin(a) * d;
          if (Math.sqrt(x * x + y * y) < 100) {
            this.depthRun++;
            const mc = this.attacher('sym115', PROF.SPRITE);
            const s = (100 + (this.aleatoire() * 2 - 1) * 50) / 100;
            mc.sx = s;
            mc.sy = s;
            mc.rot = this.socle.hasard(360);
            mc.allerA(this.socle.hasard(3) + 1);
            mc.jouer();
            mc.finit = true;
            this.enAssiette.push({ mc, lx: x, ly: y });
          }
        }

        // CLEAN TACHE — le coefficient fond de moitié par tache touchée.
        let efCoef = 1;
        for (let i = 0; i < this.tache.length; i++) {
          const o = this.tache[i];
          const dist = this.sponge.distance(
            { x: o.lx + this.plate.x, y: o.ly + this.plate.y });
          const c = 1 - (dist / (this.sRay + o.ray));
          if (c > 0) {
            o.life = Math.max(0, o.life - c * power * efCoef);
            o.mc.alpha = o.life / o.ray;
            if (o.life === 0) {
              // La source ne retire que l'entrée : le clip reste, invisible.
              this.tache.splice(i, 1);
              i--;
            }
            efCoef *= 0.5;
          }
        }

        // CHECK WIN
        if (this.tache.length === 0) this.gagne(true);

        // OLD POS
        this.op = { x: this.sponge.x, y: this.sponge.y };
        break;
      }
      default: break;
    }
    this.poserAssiette();
  }
}

/*
 * game/Point.mt — LE POINT À POINT : relier les pointillés au survol.
 *
 * Dix-huit pointillés sur le papier : le prochain s'allume (image 2, alpha
 * plein), et le SURVOL suffit — onRollOver d'époque — pour tirer le trait
 * (lineStyle(2, 0x746410)) et passer au suivant, qui s'éteint derrière soi.
 * Un point TOURNÉ (rotation non nulle — le $p12 de la figure) lève le
 * crayon : moveTo au lieu de lineTo. Tous reliés : gagné, et le dessin fini
 * apparaît. Perdu au chrono seul (gameTime = 500 - dif).
 *
 * LA ZONE DE SURVOL est celle du dessin d'époque : le pointillé allumé
 * (image 2, sym98) est un point rouge de trois pixels posé sur un DISQUE
 * INVISIBLE de dix pixels de rayon (forme 97, alpha 0) — c'est lui que le
 * lecteur testait pour onRollOver. Le premier portage testait la boîte de
 * l'image 1 (le pointillé éteint, ±2 px) : une cible cinq fois trop petite,
 * qu'il avait fallu élargir pour le doigt. Le disque d'époque vaut pour la
 * souris comme pour le doigt.
 *
 *   · le compilé fait gotoAndStop(round(1 + dif·0,1)) — la source disait
 *     0,04 — et la scène n'a qu'UNE image : une seule figure a jamais été
 *     dessinée, la difficulté ne joue que sur le chrono ;
 *   · initPoints : le do…while d'époque éteint les points à l'alpha 20
 *     jusqu'à tomber sur un $pN inexistant ;
 *   · updateNext éteint ET CACHE le point relié (les pointillés
 *     disparaissent, l'encre reste) ; à court de points, setWin(true) et le
 *     dessin fini se montre ;
 *   · le survol se juge à chaque image : le point suivant qui s'allume sous
 *     le pointeur se relie aussitôt (le lecteur réévalue le clip survolé à
 *     chaque image ; il n'y a pas à ressortir puis revenir) ;
 *   · la TEXTURE : le grain de papier (mcTexture) posé au fond, teinté
 *     {ra 200, ga 150, ba 100, aa 50}. Son motif est une image (un carré de
 *     40 px répété, tourné de 45°) : sym95_teinte la porte, la teinte cuite
 *     dans l'image ; l'alpha 50 % est posé ici.
 *
 * La figure : les PlaceObject de la scène (POINT_FIGURE, relevés du SWF).
 * Les dessins : gamePoint le papier (sans ses enfants nommés), sym98 le
 * pointillé (2 images), sym101 le dessin fini, sym95_teinte le grain.
 */
class Point extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    // Fever : 500 - dif. Réduit des deux tiers (décembre 2026).
    this.gameTime = (500 - this.dif) / 3;
    super.init();
    // gotoAndStop(round(1 + dif·0,1)) d'époque : une seule image, sans effet.
    this.poserTimeline();
    this.index = 0;
    this.next = null;
    this.initPoints();
    this.updateNext();
    this.attachElements();
    this.mcLigne.dessin = [
      ['style', 2, 0x746410, 100],
      ['aller', this.next.x, this.next.y],
    ];
  }

  /** Les enfants de la timeline : les pointillés et le dessin fini. */
  poserTimeline() {
    this.points = POINT_FIGURE.map((p) => {
      const mc = this.attacher('sym98', PROF.SPRITE);
      mc.x = p.x;
      mc.y = p.y;
      mc.rot = p.rot;
      return mc;
    });
    this.shape = this.attacher('sym101', PROF.SPRITE);
    this.shape.x = 118.95;
    this.shape.y = 124.75;
  }

  attachElements() {
    // SHAPE
    this.shape.visible = false;
    // LINE
    this.mcLigne = this.attacher(null, PROF.FOND);
    this.mcLigne.dessin = [];
    // TEXTURE — le grain teinté, à l'alpha du setTransform d'époque.
    const grain = this.attacher('sym95_teinte', PROF.FOND);
    grain.alpha = 0.5;
  }

  initPoints() {
    // Le do…while d'époque : il court jusqu'au premier $pN inexistant.
    let i = 0;
    let mc = null;
    do {
      mc = this.points[i];
      if (mc) {
        mc.alpha = 0.2;
        mc.arreter();
      }
      i++;
    } while (mc && mc.visible);
  }

  /** Le disque de survol du pointillé allumé (forme 97 : rayon 10). */
  survole(mc, x, y) {
    const dx = x - mc.x, dy = y - mc.y;
    return dx * dx + dy * dy <= POINT_RAYON * POINT_RAYON;
  }

  update() {
    super.update();
    // onRollOver d'époque : le lecteur réévalue à chaque image le clip sous le
    // pointeur ; le pointillé qui s'allume SOUS lui le relie donc aussitôt.
    if (this.next && this.survole(this.next, this.sourisX, this.sourisY)) this.draw();
  }

  updateNext() {
    if (this.next) {
      this.next.allerA(1);
      this.next.visible = false;   // le point relié disparaît, l'encre reste
    }
    this.next = this.points[this.index] || null;
    if (this.next && this.next.visible) {
      this.next.allerA(2);
      this.next.alpha = 1;
    } else {
      this.gagne(true);
      this.shape.visible = true;
    }
  }

  draw() {
    if (this.next.rot === 0) {
      this.mcLigne.dessin.push(['ligne', this.next.x, this.next.y]);
    } else {
      this.mcLigne.dessin.push(['aller', this.next.x, this.next.y]);
    }
    this.index++;
    this.updateNext();
  }
}

// Le rayon du disque de survol d'un pointillé allumé (forme 97 du SWF).
const POINT_RAYON = 10;

// La figure du point à point — les PlaceObject de la scène (sym103) : les
// dix-huit pointillés, et le $p12 TOURNÉ qui lève le crayon.
const POINT_FIGURE = [
  { x: 172.25, y: 188.65, rot: 0 },
  { x: 114.7, y: 207.8, rot: 0 },
  { x: 73.1, y: 194.3, rot: 0 },
  { x: 47.8, y: 168.15, rot: 0 },
  { x: 35.8, y: 122.55, rot: 0 },
  { x: 46.8, y: 83, rot: 0 },
  { x: 77.7, y: 52.3, rot: 0 },
  { x: 127.4, y: 42, rot: 0 },
  { x: 173.85, y: 62.3, rot: 0 },
  { x: 199.45, y: 103.1, rot: 0 },
  { x: 199.7, y: 145.55, rot: 0 },
  { x: 105.7, y: 141.5, rot: 0 },
  { x: 108.95, y: 108, rot: 1 },     // le crayon se lève ici
  { x: 140.7, y: 86.6, rot: 0 },
  { x: 165.5, y: 108, rot: 0 },
  { x: 146.1, y: 108, rot: 0 },
  { x: 139.2, y: 100.5, rot: 0 },
  { x: 132.55, y: 108, rot: 0 },
];

/*
 * game/SpaceDodge.mt — L'ESQUIVE SPATIALE : survivre au vaisseau-mère.
 *
 * L'ALIQUET — le vaisseau fantôme de Miniwave — suit la souris (ressort 0,2
 * borné à 16) sous un vaisseau-mère hérissé de tourelles ($t0 à $t9, la
 * difficulté en RETIRE 9 - dif·0,1 : une seule reste à zéro, toutes à 90).
 * Chaque tourelle arme (10 + random(10), puis 16 entre deux) et tire un
 * boulon (cône 0,4 à π-0,4 rad, vitesse 3). Toucher un boulon (boîte ±8) ou
 * FRÔLER le vaisseau-mère (y < sa hauteur, 66,2) : explosion, perdu. Tenir
 * jusqu'au chrono (100 + dif·3) : GAGNÉ — le seul jeu où outOfTime fait
 * setWin(true).
 *
 * Tout est vérifié contre la classe « 5clh34 » du SWF de dev :
 *   · la TRAÎNE : six copies de l'Aliquet à l'alpha 50 - i·8, qui relisent
 *     l'historique des positions quatre images en quatre images — et la
 *     PREMIÈRE lit UNE CASE APRÈS LA FIN du tableau (pList[length]) : en
 *     AS2, poser _x à undefined ne fait rien — elle reste plantée en
 *     (0, 0), le fantôme du coin. Coquille conservée ;
 *   · airFriction = 1 (initDefault d'époque) : les boulons filent sans
 *     frein ;
 *   · après l'explosion, hero passe à null et la boucle d'époque continue
 *     de l'appeler — l'AVM1 avale les appels sur null, on garde les mêmes
 *     gardes ;
 *   · la pellicule de la tourelle rembobine en boucle (le GotoFrame de
 *     l'image 14) ; l'explosion (mcPartSpaceExplo, échelle 200) se retire
 *     seule à sa dernière image (le kill d'époque — notre `finit`) ;
 *   · le tir d'une tourelle part de SES coordonnées locales dans le
 *     vaisseau-mère — posé en (0,0), elles sont aussi celles de la scène.
 *
 * Les dessins : gameSpaceDodge l'espace, sym628 le fuselage (sans ses
 * tourelles), sym627 la tourelle (recul en pellicule), sym619 l'Aliquet,
 * sym616 le boulon, sym612 l'explosion.
 */
class SpaceDodge extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 100 + this.dif * 3;
    super.init();
    this.airFriction = 1;          // initDefault() d'époque
    this.sList = [];
    this.tList = [];
    this.pList = [];
    this.attachElements();
  }

  attachElements() {
    // Le vaisseau-mère : fuselage, puis les tourelles de la timeline.
    this.vaisseau = this.attacher('sym628', PROF.FOND);
    for (let i = 0; i < SPACEDODGE_TOURELLES.length; i++) {
      const t = SPACEDODGE_TOURELLES[i];
      const mc = this.attacher('sym627', PROF.FOND);
      mc.x = t.x;
      mc.y = t.y;
      mc.arreter();                // le stop() d'époque de la classe
      this.tList.push({ mc, c: 10 + this.socle.hasard(10), l: 5 });
    }
    // La difficulté en retire : à zéro, une seule tourelle survit.
    const max = 9 - this.dif * 0.1;
    for (let i = 0; i < max; i++) {
      const rnd = this.socle.hasard(this.tList.length);
      this.tList[rnd].mc.visible = false;
      this.tList.splice(rnd, 1);
    }

    // QUEUE — la traîne de l'Aliquet.
    this.qList = [];
    for (let i = 0; i < 6; i++) {
      const mc = this.attacher('sym619', PROF.SPRITE);
      mc.alpha = (50 - i * 8) / 100;
      this.qList.push(mc);
    }

    // HERO
    this.hero = this.nouveauPhys('sym619');
    this.hero.x = LARGEUR * 0.5;
    this.hero.y = HAUTEUR - 10;
    this.hero.flPhys = false;
    this.hero.init();
    for (let i = 0; i < 100; i++) this.pList.push({ x: this.hero.x, y: this.hero.y });
  }

  update() {
    switch (this.etape) {
      case 1: {
        // HERO — l'AVM1 avalait les appels sur null après l'explosion.
        if (this.hero) {
          this.hero.vers({ x: this.sourisX, y: this.sourisY }, 0.2, 16);
          if (this.hero.y < SPACEDODGE_HAUTEUR) this.heroExplode();
        }

        // QUEUE — la première copie lit pList[length] : plantée en (0,0).
        const max = this.pList.length;
        const ec = 4;
        for (let i = 0; i < this.qList.length; i++) {
          const mc = this.qList[i];
          const p = this.pList[max - i * ec];
          if (p) {
            mc.x = p.x;
            mc.y = p.y;
          }
        }
        if (this.hero) this.pList.push({ x: this.hero.x, y: this.hero.y });
        else this.pList.push({ x: undefined, y: undefined });

        // TOWER
        for (let i = 0; i < this.tList.length; i++) {
          const o = this.tList[i];
          if (o.c > 0) {
            o.c -= Temps.tmod;
          } else {
            this.tShoot(o);
          }
          // Le GotoFrame d'époque de l'image 14 : le recul reboucle.
          if (o.mc.joue && o.mc.image >= 14) {
            o.mc.allerA(1);
            o.mc.jouer();
          }
        }

        // SHOTS
        for (let i = 0; i < this.sList.length; i++) {
          const mc = this.sList[i];
          const m = 10;
          if (mc.x < -m || mc.x > LARGEUR + m || mc.y < -m || mc.y > HAUTEUR + m) {
            mc.tuer();
            this.sList.splice(i--, 1);
          }
          const lim = 8;
          if (this.hero
            && Math.abs(this.hero.x - mc.x) < lim && Math.abs(this.hero.y - mc.y) < lim) {
            this.sList.splice(i--, 1);
            mc.tuer();
            this.heroExplode();
          }
        }
        break;
      }
      default: break;
    }
    super.update();
  }

  /** outOfTime d'époque : SURVIVRE gagne — le seul jeu à l'envers. */
  horsTemps() {
    this.gagne(true);
  }

  tShoot(o) {
    // SHOT — un boulon dans le cône du bas.
    const mc = this.nouveauPhys('sym616');
    const m = 0.4;
    const a = m + this.aleatoire() * (3.14 - 2 * m);
    const p = 3;
    mc.x = o.mc.x;
    mc.y = o.mc.y;
    mc.vitx = Math.cos(a) * p;
    mc.vity = Math.sin(a) * p;
    mc.flPhys = false;
    mc.init();
    mc.peau.jouer();
    this.sList.push(mc);
    // TURRET
    o.mc.allerA(2);                // gotoAndPlay("2") : le recul
    o.mc.jouer();
    o.c = 16;
  }

  heroExplode() {
    // PART — l'explosion, qui se retire seule à sa dernière image.
    const p = this.nouvellePart('sym612');
    p.x = this.hero.x;
    p.y = this.hero.y;
    p.echelle = 200;
    p.flPhys = false;
    p.init();
    p.peau.jouer();
    p.peau.finit = true;           // le kill d'époque de l'image 15

    this.hero.tuer();
    this.hero = null;
    this.gagne(false);

    while (this.qList.length > 0) this.qList.pop().enlever();
  }
}

// Le vaisseau-mère de l'esquive — les PlaceObject de sym628 : ses dix
// tourelles « $t0 » à « $t9 », et sa hauteur d'époque (_height, le fuselage
// de 66,2 px qui domine tout, tourelles cachées comprises).
const SPACEDODGE_HAUTEUR = 66.2;
const SPACEDODGE_TOURELLES = [
  { x: 136.05, y: 33.75 },
  { x: 51.8, y: 33.25 },
  { x: 95.6, y: 8.7 },
  { x: 201.5, y: 44.7 },
  { x: 188.75, y: 18.25 },
  { x: 224.8, y: 26.75 },
  { x: 20.1, y: 23.1 },
  { x: 77.6, y: 45.35 },
  { x: 163.35, y: 33.75 },
  { x: 15.55, y: 52.6 },
];

/*
 * game/Hammer.mt — LE MAILLET : taper les taupes.
 *
 * Dix-huit terriers ($t0 à $t17) ; 1 + dif·0,08 bestioles (le visage tiré une
 * fois pour toutes, huit images) surgissent d'un trou libre au hasard (y de
 * 100 vers 0, ressort ×0,3 par image), s'exposent
 * random(round(15 + 80·(1 - dif·0,01))) temps, puis replongent
 * ((20 + dif·0,2)·tmod) et ressortent AILLEURS. Le maillet suit la souris
 * (ressort 0,5) ; l'appui sur une bestiole EXPOSABLE (le onPress d'époque
 * vit de la sortie à la fin de l'exposition, pas pendant la replongée)
 * l'écrase : le maillet se pose sur le trou et se cache, le COUP (sym595,
 * posé à l'échelle 2 dans le terrier) joue — il rappelle readyToBlast à son
 * image 14 (le maillet se rarme, pellicule 2-7 puis stop au retour à 1) et SE
 * CACHE à l'image 16 (le SetProperty _visible d'époque). Toutes écrasées :
 * gagné — perdu au chrono seul (gameTime = 320).
 *
 * LES TERRIERS SONT À DEMI-TAILLE. La scène (gameHammer #599) pose chacun de
 * ses dix-huit clips terrier avec une matrice d'échelle 0,5 : le trou, la
 * bestiole, le coup et la margelle sont donc dessinés à 50 %, et les
 * coordonnées LOCALES du terrier (b._y de 100 à 0, le coup à l'échelle 2)
 * valent moitié moins à l'écran. Le premier portage les posait à 100 % : des
 * taupes deux fois trop grosses, qui se chevauchaient d'un trou à l'autre.
 *
 * Le terrier d'époque (sym597) masque sa bestiole par la FENÊTRE (forme 567,
 * clipDepth 17 — elle monte à -105) et la MARGELLE passe devant : la taupe
 * sort de derrière la lèvre. La bestiole elle-même (sym578) porte deux YEUX
 * qui roulent sans fin (#575, quatre images en boucle — la pellicule de la
 * bestiole est arrêtée, pas celle de ses yeux) et, par-dessus, le haut du
 * crâne. Sur le moteur, sans arbre de clips, elle se pose en quatre couches
 * masquées ensemble : sym578_bas, les deux sym575, sym578_haut. Les images 5
 * à 8 sont le visage pansé, sans yeux à part.
 *
 * L'appui d'époque ignore le masque (les boutons AVM1 restent cliquables sous
 * une découpe) : la bestiole à peine émergée se tape aussi sous la lèvre — la
 * boîte entière fait foi.
 *
 * Les dessins : gameHammer le pré (sans ses terriers), sym597 l'arrière du
 * trou, sym597_margelle la lèvre, sym567 la fenêtre de découpe, sym578_bas /
 * sym575 / sym578_haut la bestiole, sym595 le coup, sym565 le maillet.
 */
const HAMMER_ECHELLE = 0.5;       // les terriers de la scène, à 50 %
const HAMMER_BY = 112.6;          // la bestiole au repos, dans le terrier (local)
// Les deux yeux dans la bestiole : [échelle, x, y], en local.
const HAMMER_YEUX = [[1.3714, -5.75, -21.75], [0.7239, 11.7, -19.95]];

class Hammer extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 320;
    super.init();
    this.cSpeed = 0.3;
    this.flReady = true;
    this.attachElements();
  }

  attachElements() {
    const k = HAMMER_ECHELLE;
    // HOLE — les dix-huit terriers de la timeline, scindés en tranches.
    this.trous = HAMMER_TERRIERS.map(([x, y]) => {
      const masque = { cle: 'sym567', x, y, sx: k, sy: k };
      const arriere = this.attacher('sym597', PROF.SPRITE);
      arriere.x = x;
      arriere.y = y;
      arriere.sx = k;
      arriere.sy = k;
      const bas = this.attacher('sym578_bas', PROF.SPRITE);
      const yeux = HAMMER_YEUX.map(() => {
        const oeil = this.attacher('sym575', PROF.SPRITE);
        oeil.jouer();               // les yeux roulent, toujours
        oeil.masque = masque;
        return oeil;
      });
      const haut = this.attacher('sym578_haut', PROF.SPRITE);
      for (const c of [bas, haut]) {
        c.sx = k;
        c.sy = k;
        c.arreter();
        c.masque = masque;
      }
      const coup = this.attacher('sym595', PROF.SPRITE);
      coup.x = x;
      coup.y = y;
      coup.sx = 2 * k;             // le placement d'époque : échelle 2, dans le terrier
      coup.sy = 2 * k;
      coup.visible = false;
      coup.arreter();
      const margelle = this.attacher('sym597_margelle', PROF.SPRITE);
      margelle.x = x;
      margelle.y = y;
      margelle.sx = k;
      margelle.sy = k;
      const trou = { x, y, arriere, bas, yeux, haut, coup, margelle, by: HAMMER_BY, image: 1 };
      this.montrer(trou, false);
      this.placer(trou);
      return trou;
    });
    this.hList = this.trous.slice();

    // BADS
    this.bList = [];
    const max = 1 + this.dif * 0.08;
    for (let i = 0; i < max; i++) {
      const b = { hole: null, t: null, frame: this.socle.hasard(8) + 1, appuyable: false };
      this.findHole(b);
      this.bList.push(b);
    }

    // HAMMER
    this.hammer = this.nouveauSprite('sym565');
    this.hammer.x = LARGEUR * 0.5;
    this.hammer.y = HAUTEUR * 0.5;
    this.hammer.peau.arreter();    // le stop d'époque de l'image 1
    this.hammer.init();
  }

  /** bad._visible : la bestiole entière — ses yeux seulement sur les images 1 à 4. */
  montrer(trou, oui) {
    trou.bas.visible = oui;
    trou.haut.visible = oui;
    for (const oeil of trou.yeux) oeil.visible = oui && trou.image <= 4;
  }

  /** bad._y = by : la bestiole et ses yeux, du repère du terrier à l'écran. */
  placer(trou) {
    const k = HAMMER_ECHELLE;
    trou.bas.x = trou.x;
    trou.bas.y = trou.y + trou.by * k;
    trou.haut.x = trou.bas.x;
    trou.haut.y = trou.bas.y;
    trou.yeux.forEach((oeil, i) => {
      const [e, ox, oy] = HAMMER_YEUX[i];
      oeil.x = trou.x + ox * k;
      oeil.y = trou.y + (trou.by + oy) * k;
      oeil.sx = e * k;
      oeil.sy = e * k;
    });
  }

  update() {
    switch (this.etape) {
      case 1: {
        if (this.flReady) {
          this.hammer.vers({ x: this.sourisX, y: this.sourisY }, 0.5, null);
        }

        // BADS
        for (let i = 0; i < this.bList.length; i++) {
          const b = this.bList[i];
          const trou = b.hole;
          if (!trou) continue;
          if (b.t !== null) {
            if (trou.by > 0) {
              trou.by *= this.cSpeed;
              if (trou.by < 1) trou.by = 0;
            } else if (b.t > 0) {
              b.t -= Temps.tmod;
            } else {
              b.t = null;
              b.appuyable = false;   // onPress = null d'époque
            }
          } else {
            trou.by += (20 + this.dif * 0.2) * Temps.tmod;
            if (trou.by > 100) {
              this.freeHole(b);
              this.findHole(b);
            }
          }
          if (b.hole) this.placer(b.hole);
        }
        break;
      }
      default: break;
    }
    // Les timelines : le coup rappelle readyToBlast à 14 et se cache à 16 ;
    // le maillet rarmé se rarrête au retour sur son image 1.
    for (const trou of this.trous) {
      if (trou.coup.joue) {
        if (trou.coup.image === 14 && !trou.coup.aRappele) {
          trou.coup.aRappele = true;
          this.readyToBlast();
        }
        if (trou.coup.image >= 16) {
          trou.coup.visible = false;
          trou.coup.arreter();
        }
      }
    }
    if (this.hammer.peau.joue && this.hammer.peau.image === 1) this.hammer.peau.arreter();
    super.update();
  }

  findHole(b) {
    const n = this.socle.hasard(this.hList.length);
    const trou = this.hList[n];
    this.hList.splice(n, 1);
    // bad.gotoAndStop(frame) : quitter le visage pansé (5-8) pour un visage
    // à yeux (1-4) fait renaître les yeux, à leur première image.
    if (trou.image > 4 && b.frame <= 4) for (const oeil of trou.yeux) { oeil.allerA(1); oeil.jouer(); }
    trou.image = b.frame;
    trou.bas.allerA(b.frame);
    trou.haut.allerA(b.frame);
    trou.by = 100;
    this.montrer(trou, true);
    this.placer(trou);
    b.appuyable = true;            // le onPress d'époque
    b.hole = trou;
    b.t = this.socle.hasard(Math.round(15 + (80 * (1 - this.dif * 0.01))));
  }

  freeHole(b) {
    this.montrer(b.hole, false);
    this.hList.push(b.hole);
    b.hole = null;
  }

  /**
   * L'appui d'époque : la boîte de la bestiole (à demi-taille, 45 px de
   * large — moins que l'écart de 52 px entre deux terriers), masque ignoré.
   * AU DOIGT, la tête est CACHÉE sous le doigt et l'appui se pose à côté : le
   * doigt frappe donc la tête VISIBLE la plus proche, dans un rayon d'un
   * demi-écart de terrier. La souris garde la règle du lecteur.
   */
  click() {
    const sx = this.sourisX;
    const sy = this.sourisY;
    if (this.socle && this.socle.flTactile) {
      // La tête sortie se tient au-dessus de la gueule du terrier : on vise
      // (x, y − 12), à un demi-écart de terrier près ; la plus proche gagne.
      let mieux = null;
      let meilleure = 26 * 26;
      for (const b of this.bList) {
        if (!b.hole || !b.appuyable) continue;
        const dx = sx - b.hole.x;
        const dy = sy - (b.hole.y - 12);
        const d = dx * dx + dy * dy;
        if (d < meilleure) { meilleure = d; mieux = b; }
      }
      if (mieux) this.catchBad(mieux);
      return;
    }
    for (const b of this.bList) {
      if (!b.hole || !b.appuyable) continue;
      if (b.hole.bas.contient(sx, sy)) {
        this.catchBad(b);
        return;
      }
    }
  }

  catchBad(b) {
    if (!this.flReady) return;
    // HAMMER
    this.flReady = false;
    this.hammer.x = b.hole.x;
    this.hammer.y = b.hole.y;
    this.hammer.peau.visible = false;
    const coup = b.hole.coup;
    coup.aRappele = false;
    coup.allerA(2);                // gotoAndPlay("2")
    coup.jouer();
    coup.visible = true;

    this.freeHole(b);
    for (let i = 0; i < this.bList.length; i++) {
      if (this.bList[i] === b) {
        this.bList.splice(i, 1);
        if (this.bList.length === 0) this.gagne(true);
        break;
      }
    }
  }

  readyToBlast() {
    this.flReady = true;
    this.hammer.peau.visible = true;
    this.hammer.peau.allerA(2);    // gotoAndPlay("2") : le rarmement
    this.hammer.peau.jouer();
  }
}

// Les dix-huit terriers du maillet — les PlaceObject de la scène (sym599),
// chacun à l'échelle 0,5 (HAMMER_ECHELLE).
const HAMMER_TERRIERS = [
  [40.5, 109.7], [92.55, 109.7], [144.1, 109.7], [196.15, 109.7],
  [65.15, 134.65], [118.1, 134.65], [171.05, 134.65],
  [40.5, 161.75], [92.55, 161.75], [144.1, 161.75], [196.15, 161.75],
  [65.55, 187.9], [117.1, 187.9], [169.15, 187.9],
  [40.5, 214.25], [92.55, 214.25], [144.1, 214.25], [196.15, 214.25],
];

/*
 * game/Taquin.mt — LE TAQUIN : l'image en huit tuiles, un trou.
 *
 * Un taquin 3 × 3 de 200 px, centré ; la case (0, 0) — en haut à gauche —
 * est le TROU. Chaque tuile est une FENÊTRE de 66,7 px sur l'image plein
 * cadre (le masque de sa forme 555, la bordure 557 devant) : elle montre le
 * morceau de sa case d'ORIGINE, où qu'elle soit. Le mélange fait
 * 2 + dif·0,3 coups VALIDES (une tuile adjacente au trou, sinon on retire)
 * — et se relance s'il retombe sur la solution. Cliquer une tuile voisine
 * du trou l'y glisse (les tuiles COULENT vers leur case, ressort 0,5) ; la
 * victoire n'est jugée que LE TROU REVENU EN (0, 0) et l'ordre refait.
 * Perdu au chrono seul (gameTime = 600 - dif·2).
 *
 * Tout est vérifié contre la classe « 2pp4O5 » du SWF de dev :
 *   · picFrame = random(4) + 1, mais UNE seule image a été compilée
 *     (sym554) : le tirage d'époque brûle un aléa et retombe toujours sur
 *     le même tableau — reproduit tel quel. Ce tableau est un bitmap de
 *     202 px (gfx/taquin_0.png, le visage plein cadre), mais le build le
 *     posait à demi-taille (102) : il ne couvrait que le coin haut-gauche,
 *     et CINQ tuiles sur huit étaient du fond uni, interchangeables à l'œil.
 *     Le joueur refaisait l'image… sans que l'ordre soit le bon, et le défi
 *     ne se terminait pas (« une fois sur dix », selon le mélange). Le
 *     tableau est donc étiré sur tout le taquin (× 2) : chaque tuile a son
 *     morceau, et une image refaite est un taquin résolu ;
 *   · l'id d'époque s'incrémente TROU COMPRIS (id = x·3 + y), et checkWin
 *     compare id à round(y + x·side) ;
 *   · le recadrage d'époque (pic à 100·c, décalé de -x·ec·c) se compense
 *     exactement : l'image reste PLEIN CADRE sous la fenêtre de chaque
 *     tuile — c'est ainsi qu'on la pose ici, à (cx, cy), masquée par la
 *     fenêtre qui suit la tuile.
 *
 * Les dessins : gameTaquin l'atelier, sym554 l'image, sym555 la fenêtre,
 * sym558 la bordure de tuile, sym560 le cadre.
 */
class Taquin extends Jeu {
  constructor(socle) {
    super(socle);
  }

  init() {
    this.gameTime = 600 - this.dif * 2;
    super.init();
    this.size = 200;
    this.side = 3;
    this.free = { x: 0, y: 0 };
    this.attachElements();
    this.shuffle();
  }

  attachElements() {
    this.cx = (LARGEUR - this.size) * 0.5;
    this.cy = (HAUTEUR - this.size) * 0.5;

    // SLOTS — huit tuiles-fenêtres ; le tirage d'époque de picFrame brûle
    // son aléa (une seule image compilée).
    this.sList = [];
    this.ec = this.size / this.side;
    let id = 0;
    const picFrame = this.socle.hasard(4) + 1;
    const k = this.ec / 100;
    for (let x = 0; x < this.side; x++) {
      for (let y = 0; y < this.side; y++) {
        if (this.free.x !== x || this.free.y !== y) {
          // L'image plein cadre, masquée par la fenêtre de la tuile…
          const image = this.attacher('sym554', PROF.SPRITE);
          image.allerA(picFrame);
          // Le visage plein cadre : 100 unités du dessin pour les 200 px du taquin.
          image.sx = this.size / 100;
          image.sy = this.size / 100;
          // …et la bordure par-dessus.
          const bord = this.attacher('sym558', PROF.SPRITE);
          bord.sx = k;
          bord.sy = k;
          const o = { image, bord, x, y, id, origX: x, origY: y };
          this.poserTuile(o, this.cx + x * this.ec, this.cy + y * this.ec);
          this.sList.push(o);
        }
        id++;
      }
    }

    // CADRE
    const c = this.attacher('sym560', PROF.SPRITE);
    c.x = this.cx;
    c.y = this.cy;
    c.sx = this.size / 100;
    c.sy = this.size / 100;
  }

  /** La tuile posée là : l'image sous sa fenêtre, la bordure dessus. */
  poserTuile(o, px, py) {
    o.px = px;
    o.py = py;
    o.image.x = px - o.origX * this.ec;
    o.image.y = py - o.origY * this.ec;
    o.image.masque = { cle: 'sym555', x: px, y: py, sx: this.ec / 100, sy: this.ec / 100 };
    o.bord.x = px;
    o.bord.y = py;
  }

  shuffle() {
    const max = 2 + this.dif * 0.3;
    for (let i = 0; i < max; i++) {
      const o = this.sList[this.socle.hasard(this.sList.length)];
      const d = Math.abs(this.free.x - o.x) + Math.abs(this.free.y - o.y);
      if (d === 1) {
        this.swap(o);
      } else {
        i--;
      }
    }
    if (this.checkWin()) {
      this.shuffle();
      return;
    }
    for (let i = 0; i < this.sList.length; i++) {
      const o = this.sList[i];
      this.poserTuile(o, this.cx + o.x * this.ec, this.cy + o.y * this.ec);
    }
  }

  update() {
    switch (this.etape) {
      case 1:
        for (let i = 0; i < this.sList.length; i++) {
          const o = this.sList[i];
          const pos = { x: this.cx + o.x * this.ec, y: this.cy + o.y * this.ec };
          // Sprite.toward d'époque, à la main : la tuile coule vers sa case.
          o.px += (pos.x - o.px) * 0.5 * Temps.tmod;
          o.py += (pos.y - o.py) * 0.5 * Temps.tmod;
          this.poserTuile(o, o.px, o.py);
        }
        break;
      default: break;
    }
    super.update();
  }

  /** onPress d'époque : la tuile sous l'appui (son carré de 66,7). */
  click() {
    const sx = this.sourisX;
    const sy = this.sourisY;
    for (const o of this.sList) {
      if (sx > o.px && sx < o.px + this.ec && sy > o.py && sy < o.py + this.ec) {
        this.select(o);
        return;
      }
    }
  }

  select(o) {
    if (Math.abs(this.free.x - o.x) + Math.abs(this.free.y - o.y) === 1) {
      this.swap(o);
      if (this.free.x === 0 && this.free.y === 0 && this.checkWin()) this.gagne(true);
    }
  }

  swap(o) {
    const x = o.x;
    const y = o.y;
    o.x = this.free.x;
    o.y = this.free.y;
    this.free.x = x;
    this.free.y = y;
  }

  checkWin() {
    for (let i = 0; i < this.sList.length; i++) {
      const o = this.sList[i];
      if (o.id !== Math.round(o.y + o.x * this.side)) return false;
    }
    return true;
  }
}

/*
 * Le catalogue : la clef du dessin de fond, le nom, la classe.
 *
 * L'ordre est celui du portage, épreuve après épreuve — à fréquences de
 * tirage égales (Base.genGameList() donnait freq: 10 à toutes), l'ordre du
 * tableau est sans effet sur le hasard. Les noms, eux, n'ont jamais été
 * écrits — le tableau Lang.GAME_NAME des sources ne contient que « Nom du
 * jeu », quatre-vingt-dix fois. Ceux-là sont donc de nous.
 */
/*
 * ═══════════════════════════════════════════════════════════════════════════
 *  LES CONDITIONS DE VICTOIRE — la seconde chance du verdict
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Avant qu'une épreuve ne soit comptée perdue (le temps, ou le jeu), le socle
 * demande `victoireAtteinte()` : vraie, l'épreuve est gagnée. Il redemande à
 * la fin de la pause de verdict. `enSursis()` fait patienter le temps écoulé
 * tant qu'une action déjà lancée peut encore faire gagner (deux secondes au
 * plus). Les jeux dont la victoire est un instant (un tir qui entre, un choix)
 * n'en ont pas : leur verdict tombe au moment même.
 */
// Arrosage : la fleur a fini de pousser ; une goutte en l'air peut l'y amener.
Flower.prototype.victoireAtteinte = function () { return this.pousse >= 1; };
Flower.prototype.enSursis = function () { return this.gouttes.length > 0; };
// Astéroïdes : plus un rocher, et le vaisseau entier.
Astero.prototype.victoireAtteinte = function () { return this.rochers.length === 0 && !!this.vaisseau; };
// Marmite : la recette vidée ; un ingrédient qui tombe peut la finir.
Marmite.prototype.victoireAtteinte = function () { return this.recette.length === 0; };
Marmite.prototype.enSursis = function () { return this.tombants.length > 0; };
// Pistons : toutes les cases à zéro.
Tubulo.prototype.victoireAtteinte = function () {
  for (let x = 0; x < this.xMax; x++) for (let y = 0; y < this.yMax; y++) if (this.grille[x][y].id !== 0) return false;
  return true;
};
// Patate : chaque pièce à sa place.
Patate.prototype.victoireAtteinte = function () {
  for (let i = 0; i < this.nbPieces; i++) { const info = this.poses[i]; if (!info || info.t !== this.desc[i]) return false; }
  return true;
};
// Chaîne : toutes les rangées reliées.
Chain.prototype.victoireAtteinte = function () { return this.cList.length === this.rowList.length; };
// Fantôme : la bulle est sortie par la gauche.
Ghost.prototype.victoireAtteinte = function () { return this.bulle.x < 0; };
// Balance : les plateaux égaux et posés ; égaux mais encore en mouvement, on attend.
Balance.prototype.victoireAtteinte = function () {
  return this.right === this.left && Math.abs(this.vitr) < 0.6 && Math.abs(this.bar.rot) < 0.6;
};
Balance.prototype.enSursis = function () { return this.right === this.left; };
// Assiette : plus une tache.
Plate.prototype.victoireAtteinte = function () { return this.tache.length === 0; };
// Pointillés : tous les points reliés.
Point.prototype.victoireAtteinte = function () { return !this.next; };
// Maillet : plus une taupe.
Hammer.prototype.victoireAtteinte = function () { return this.bList.length === 0; };
// Taquin : la case vide en haut à gauche, et le tableau en ordre.
Taquin.prototype.victoireAtteinte = function () { return this.free.x === 0 && this.free.y === 0 && this.checkWin(); };

/*
 * ═══════════════════════════════════════════════════════════════════════════
 *  LES JEUX DE FEVER (Muxxu) — bumdum.swf, ses clips et leur moteur
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Fever reprenait les mini-jeux de miniFever, réécrits en haXe pour Flash 9,
 * et en ajoutait. Ceux-ci viennent de là : leur code (clients/games/*.hx)
 * porté tel quel, leurs dessins tirés de bumdum.swf.
 *
 * DEUX DIFFÉRENCES avec les vingt-sept jeux de miniFever, qui commandent ce
 * moteur-ci :
 *
 *  · LA CADENCE. Fever tournait à 40 images par seconde, sans tmod : une image,
 *    un pas de jeu. Le socle avance au tmod (0,8 par image à 40 Hz) ; chaque
 *    jeu Fever accumule donc tmod / 0,8 et fait un pas par unité — exactement
 *    la vitesse d'origine, et le même nombre de pas au rejeu. Le chrono suit :
 *    gameTime Fever × 0,8 = gameTime du socle.
 *
 *  · LES CLIPS. En AS3 un clip a des ENFANTS nommés (mc.a0, bg.$t3…) que le
 *    code pilote, et des pellicules qui jouent seules. Le manifeste ne connaît
 *    que des dessins à plat ; FvClip recompose donc chaque symbole à partir de
 *    sa définition (FV_DEFS, tirée du SWF) :
 *      - des COUCHES — ses formes à plat, une entrée du manifeste chacune
 *        (fv<symbole>_<k>), un état par image ;
 *      - des ENFANTS — les clips nommés ou animés, posés par la pellicule du
 *        parent (placement, apparition, disparition) et qui jouent la leur.
 *    Les scripts d'image (stop(), gotoAndPlay…, removeChild) sont relevés du
 *    bytecode et rejoués. Chaque image, le moteur parcourt l'arbre et pose les
 *    Mc de la scène : matrice entière (Mc.mat — le biais des placements AS3),
 *    alpha et visibilité cumulés, profondeur d'affichage dans l'ordre exact.
 *
 * Les transformations de couleur des placements sont cuites dans les SVG
 * (sprites/fever/) ; celles posées par le code (Col.setColor,
 * setPercentColor) passent par Mc.cx, que le client applique en réécrivant
 * les couleurs du SVG (une image par teinte). Les filtres (glow, flou) et le
 * mode ADD ne sont pas rendus.
 */

/** Une matrice 2D : [a, b, c, d, tx, ty]. */
function fvMul(M, m) {
  return [M[0] * m[0] + M[2] * m[1], M[1] * m[0] + M[3] * m[1],
    M[0] * m[2] + M[2] * m[3], M[1] * m[2] + M[3] * m[3],
    M[0] * m[4] + M[2] * m[5] + M[4], M[1] * m[4] + M[3] * m[5] + M[5]];
}

/**
 * FvClip : un MovieClip AS3 — un symbole de bumdum.swf, ou un clip vide.
 * x, y, rotation (degrés), scaleX, scaleY, alpha (0..1), visible ; une
 * pellicule (currentFrame, totalFrames, play/stop/gotoAndStop/gotoAndPlay) ;
 * des enfants (`enfant(nom)`, addChild).
 */
const FV_JS = {};
class FvClip {
  constructor(jeu, cle) {
    this.jeu = jeu;
    this.cle = cle;
    this.def = cle !== null ? FV_DEFS[cle] : null;
    this.$x = 0; this.$y = 0; this._rot = 0; this._sx = 1; this._sy = 1;
    this.pm = null;               // le placement de la pellicule du parent
    this.libre = false;           // le code a pris la main sur le placement
    this.alpha = 1;
    this.alphaPl = 1;             // l'alpha du placement (cx)
    this.cx = null;               // la teinte posée par le code : [rm, gm, bm, ro, go, bo]
    this.visible = true;
    this.currentFrame = 1;
    this.totalFrames = this.def ? this.def.n : 1;
    this.joue = this.totalFrames > 1;
    this.parent = null;
    this.vivant = true;
    this.couches = [];            // les Mc des couches, par place dans la pile
    this.places = [];             // par place : { serie, clip } pour un enfant
    this.noms = {};               // nom → enfant
    this.ajouts = [];             // les enfants posés par le code (addChild)
    this.dessin = null;           // un clip vide où l'on trace (graphics)
    this.mcDessin = null;
    this.etiquette = null;
    if (this.def) {
      for (const l of this.def.L) {
        this.couches.push(l.c ? jeu.scene.attacher(l.c, PROF.FOND) : null);
        this.places.push(null);
      }
      this.majEnfants();
      this.script();
    }
  }

  get x() { return this.$x; } set x(v) { this.$x = v; this.libre = true; }
  get y() { return this.$y; } set y(v) { this.$y = v; this.libre = true; }
  get rotation() { return this._rot; }
  set rotation(v) {
    // la rotation AS3 se ramène dans ]-180, 180]
    v = ((v + 180) % 360 + 360) % 360 - 180;
    this._rot = v; this.libre = true;
  }
  get scaleX() { return this._sx; } set scaleX(v) { this._sx = v; this.libre = true; }
  get scaleY() { return this._sy; } set scaleY(v) { this._sy = v; this.libre = true; }
  get name() { return this.nom || ''; }

  /** La matrice locale : le placement de la pellicule, tant que le code n'y touche pas. */
  matrice() {
    if (this.pm && !this.libre) return this.pm;
    const r = this._rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return [c * this._sx, s * this._sx, -s * this._sy, c * this._sy, this.$x, this.$y];
  }

  /** Placer selon la pellicule du parent (x, y, rotation, échelles lus de la matrice). */
  placer(m) {
    this.pm = m;
    if (this.libre) return;
    this.$x = m[4]; this.$y = m[5];
    this._sx = Math.sqrt(m[0] * m[0] + m[1] * m[1]);
    this._sy = Math.sqrt(m[2] * m[2] + m[3] * m[3]);
    if (m[0] * m[3] - m[1] * m[2] < 0) this._sy = -this._sy;
    this._rot = Math.atan2(m[1], m[0]) * 180 / Math.PI;
  }

  // ─── la pellicule ───
  image(f) {
    if (typeof f === 'string') {
      const l = this.def && this.def.lab && this.def.lab[f];
      if (l) return l;
      const n = parseInt(f, 10);
      return isNaN(n) ? this.currentFrame : n;
    }
    return f;
  }
  allerA(f) {
    f = Math.max(1, Math.min(this.totalFrames, Math.round(this.image(f))));
    if (f === this.currentFrame) return false;
    this.currentFrame = f;
    this.majEnfants();
    return true;
  }
  gotoAndStop(f) { this.joue = false; if (this.allerA(f)) this.script(); }
  gotoAndPlay(f) { this.joue = true; if (this.allerA(f)) this.script(); }
  play() { this.joue = true; }
  stop() { this.joue = false; }
  nextFrame() { this.gotoAndStop(this.currentFrame + 1); }
  prevFrame() { this.gotoAndStop(this.currentFrame - 1); }

  /** Le script de l'image courante (relevé du bytecode). */
  script() {
    const sc = this.def && this.def.sc && this.def.sc[this.currentFrame];
    if (!sc) return;
    for (const a of sc) {
      switch (a[0]) {
        case 'stop': this.joue = false; break;
        case 'play': this.joue = true; break;
        case 'gotoAndPlay':
          if (a.length > 1) { this.joue = true; if (this.allerA(a[1])) { this.script(); return; } }
          else {
            // gotoAndPlay(int(random()·n)+1) : un départ au hasard
            this.joue = true;
            if (this.allerA(1 + Math.floor(this.jeu.aleatoire() * this.totalFrames))) return;
          }
          break;
        case 'gotoAndStop':
          if (a.length > 1) { this.joue = false; if (this.allerA(a[1])) { this.script(); return; } }
          break;
        case 'removeChild': this.retirer(); return;
        case 'js': {
          // un script d'image du FLA, traduit (gfx.fla : jeux « à tester »)
          let f = FV_JS[a[1]];
          if (!f) { try { f = new Function(a[1]); } catch (e) { f = () => {}; } FV_JS[a[1]] = f; }
          const avant = this.currentFrame;
          try { f.call(this); } catch (e) { /* AS2 avalait les erreurs */ }
          if (this.currentFrame !== avant) return;
          break;
        }
        default: break;
      }
    }
  }

  /** Une image de plus (les pellicules jouent à 40 images/s, comme Flash). */
  avancer() {
    if (!this.vivant) return;
    if (this.joue && this.totalFrames > 1) {
      const f = this.currentFrame >= this.totalFrames ? 1 : this.currentFrame + 1;
      this.currentFrame = f;
      this.majEnfants();
      this.script();
    }
    for (const p of this.places) if (p && p.clip.vivant) p.clip.avancer();
    for (const c of this.ajouts.slice()) c.avancer();
  }

  /** Les enfants de la pellicule, à l'image courante. */
  majEnfants() {
    const L = this.def ? this.def.L : [];
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (!l.k) continue;
      let e = null;
      for (const ch of l.k) { if (ch[0] > this.currentFrame) break; e = ch[1]; }
      const p = this.places[i];
      if (!e) {
        if (p) { p.clip.detruire(); this.places[i] = null; if (p.nom && this.noms[p.nom] === p.clip) delete this.noms[p.nom]; }
        continue;
      }
      if (!p || p.serie !== e[1]) {
        if (p) { p.clip.detruire(); if (p.nom && this.noms[p.nom] === p.clip) delete this.noms[p.nom]; }
        const c = new FvClip(this.jeu, e[0]);
        c.parent = this;
        c.nom = e[9];
        this.places[i] = { serie: e[1], clip: c, nom: e[9] };
        if (e[9]) this.noms[e[9]] = c;
      }
      const c = this.places[i].clip;
      c.placer([e[2], e[3], e[4], e[5], e[6], e[7]]);
      c.alphaPl = e[8];
    }
  }

  /** getMc(mc, "nom") : un enfant nommé (ou null). */
  enfant(nom) {
    if (this.noms[nom]) return this.noms[nom];
    for (const c of this.ajouts) if (c.nom === nom) return c;
    return null;
  }
  addChild(c) {
    if (c.parent) c.parent.oter(c);
    c.parent = this;
    this.ajouts.push(c);
    return c;
  }
  oter(c) {
    const i = this.ajouts.indexOf(c);
    if (i >= 0) this.ajouts.splice(i, 1);
    c.parent = null;
  }
  /** parent.removeChild(this) : le clip quitte l'affichage (et la mémoire). */
  retirer() {
    const par = this.parent;
    if (par) {
      if (par instanceof FvClip) {
        // un enfant de pellicule : la pellicule le tient, on le cache
        if (par.places.some((p) => p && p.clip === this)) { this.visible = false; return; }
      }
      par.oter(this);
    }
    this.detruire();
  }
  detruire() {
    if (!this.vivant) return;
    this.vivant = false;
    for (const m of this.couches) if (m) m.enlever();
    if (this.mcDessin) this.mcDessin.enlever();
    for (const p of this.places) if (p) p.clip.detruire();
    for (const c of this.ajouts) c.detruire();
  }

  // ─── le dessin (graphics) ───
  /** Les commandes de tracé du site, dans le repère du clip. */
  get graphics() {
    if (!this.dessin) {
      this.dessin = [];
      this.mcDessin = this.jeu.scene.attacher(null, PROF.FOND);
      this.mcDessin.dessin = [];
    }
    const d = this.dessin;
    return {
      clear: () => { d.length = 0; },
      lineStyle: (w, c, a) => { d.push(['style', w === undefined ? 0 : Math.max(w, 1), c || 0, (w === undefined ? 0 : (a === undefined ? 1 : Math.min(1, a))) * 100]); },
      moveTo: (x, y) => { d.push(['aller', x, y]); },
      lineTo: (x, y) => { d.push(['ligne', x, y]); },
      curveTo: (cx, cy, x, y) => { d.push(['courbe', cx, cy, x, y]); },
      beginFill: (c, a) => { d.push(['fin'], ['fond', c, (a === undefined ? 1 : Math.min(1, a)) * 100]); },
      endFill: () => { d.push(['fin']); },
      drawCircle: (x, y, r) => {
        d.push(['aller', x + r, y]);
        for (let i = 1; i <= 24; i++) d.push(['ligne', x + Math.cos(i * Math.PI / 12) * r, y + Math.sin(i * Math.PI / 12) * r]);
      },
      drawRect: (x, y, w, h) => { d.push(['aller', x, y], ['ligne', x + w, y], ['ligne', x + w, y + h], ['ligne', x, y + h], ['ligne', x, y]); },
    };
  }

  /** La boîte du clip, dans le repère de la scène du jeu (getBounds). */
  bornes() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const voir = (clip) => {
      if (!clip.vivant || !clip.visible) return;
      for (const m of clip.couches) {
        if (!m || !m.boite || !m._M) continue;
        const b = m.boite, M = m._M;
        for (const [cx, cy] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
          const X = M[0] * cx + M[2] * cy + M[4], Y = M[1] * cx + M[3] * cy + M[5];
          x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
        }
      }
      for (const p of clip.places) if (p) voir(p.clip);
      for (const c of clip.ajouts) voir(c);
    };
    voir(this);
    if (!isFinite(x0)) return { x: this.$x, y: this.$y, width: 0, height: 0, left: this.$x, right: this.$x, top: this.$y, bottom: this.$y };
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, left: x0, right: x1, top: y0, bottom: y1 };
  }
  /** hitTestPoint(x, y) — à la boîte (le shapeFlag d'AS3 n'est pas rendu). */
  touche(x, y) {
    const b = this.bornes();
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }
  /** La position d'un point local dans le repère de la scène du jeu (localToGlobal). */
  versScene(x, y) {
    let M = [1, 0, 0, 1, 0, 0];
    for (let c = this; c && c instanceof FvClip; c = c.parent) M = fvMul(c.matrice(), M);
    return { x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] };
  }
  get mouseX() { return this.depuisScene(this.jeu.sourisFv().x, this.jeu.sourisFv().y).x; }
  get mouseY() { return this.depuisScene(this.jeu.sourisFv().x, this.jeu.sourisFv().y).y; }
  depuisScene(x, y) {
    let M = [1, 0, 0, 1, 0, 0];
    for (let c = this; c && c instanceof FvClip; c = c.parent) M = fvMul(c.matrice(), M);
    const det = M[0] * M[3] - M[1] * M[2] || 1e-9;
    const dx = x - M[4], dy = y - M[5];
    return { x: (M[3] * dx - M[2] * dy) / det, y: (-M[1] * dx + M[0] * dy) / det };
  }

  /** Poser les Mc de la scène : matrice, image, alpha, visibilité, ordre. */
  rendre(M, alpha, vis, ordre, cxP, mqP) {
    if (!this.vivant) return;
    // un clip qui sert de masque ne se dessine pas
    if (this.estMasque) { for (const mc of this.couches) if (mc) mc.visible = false; return; }
    // le masque (mc.mask = autre) : sa forme découpe le clip et ses enfants
    let mq = mqP || null;
    if (this.masque && this.masque.vivant) {
      const k = this.masque;
      k.estMasque = true;
      const Mk = fvMul(this.jeu.fvRootM || [1, 0, 0, 1, 0, 0], k.matrice());
      const cle = (k.couches.find((c) => c) || {}).cle;
      if (cle) {
        mq = { cle, x: Mk[4], y: Mk[5], rot: Math.atan2(Mk[1], Mk[0]) * 180 / Math.PI,
          sx: Math.sqrt(Mk[0] * Mk[0] + Mk[1] * Mk[1]), sy: Math.sqrt(Mk[2] * Mk[2] + Mk[3] * Mk[3]) };
      }
    }
    const m = fvMul(M, this.matrice());
    // la teinte : la sienne d'abord, puis celle des parents
    let cx = cxP || null;
    if (this.cx) {
      const c = this.cx;
      cx = cx ? [c[0] * cx[0], c[1] * cx[1], c[2] * cx[2], c[3] * cx[0] + cx[3], c[4] * cx[1] + cx[4], c[5] * cx[2] + cx[5]] : c;
    }
    // la teinte rendue, arrondie (une image teintée par palier, pas par nuance)
    let cxr = null;
    if (cx) {
      cxr = [0, 1, 2].map((i) => Math.round(cx[i] * 10) / 10).concat([3, 4, 5].map((i) => Math.round(cx[i] / 12) * 12));
      if (cxr[0] === 1 && cxr[1] === 1 && cxr[2] === 1 && !cxr[3] && !cxr[4] && !cxr[5]) cxr = null;
    }
    const a = alpha * Math.min(1, Math.max(0, this.alpha)) * this.alphaPl;
    const v = vis && this.visible;
    if (this.mcDessin) {
      const d = this.mcDessin;
      d.prof = PROF.FOND + (ordre.n++) * 1e-6;
      d.visible = v;
      // le tracé est en coordonnées de scène : on y porte la matrice du clip
      d.dessin = v ? fvTracer(this.dessin, m, a) : [];
    }
    const L = this.def ? this.def.L : [];
    const masques = {};
    const forme = (M2, cle) => ({ cle, x: M2[4], y: M2[5], rot: Math.atan2(M2[1], M2[0]) * 180 / Math.PI,
      sx: Math.sqrt(M2[0] * M2[0] + M2[1] * M2[1]), sy: Math.sqrt(M2[2] * M2[2] + M2[3] * M2[3]) });
    for (let i = 0; i < this.couches.length; i++) {
      const l = L[i] || {};
      const mc = this.couches[i];
      // un calque de masque : sa forme découpe les calques qu'il couvre, il ne se dessine pas
      if (l.mk) {
        if (mc) { mc.visible = false; masques[i] = forme(m, mc.cle); }
        const p = this.places[i];
        if (p && p.clip.vivant) {
          const k = p.clip;
          const c0 = k.couches.find((c) => c);
          if (c0) masques[i] = forme(fvMul(m, k.matrice()), c0.cle);
          for (const c of k.couches) if (c) c.visible = false;
        }
        continue;
      }
      const mqi = (l.mq !== undefined && masques[l.mq]) ? masques[l.mq] : mq;
      if (mc) {
        mc._M = m;
        mc.x = m[4]; mc.y = m[5];
        mc.mat = [m[0], m[1], m[2], m[3]];
        mc.image = this.currentFrame;
        mc.cx = cxr;
        mc.masque = mqi;
        mc.alpha = a;
        mc.visible = v && a > 0.001;
        mc.prof = PROF.FOND + (ordre.n++) * 1e-6;
      }
      const p = this.places[i];
      if (p) p.clip.rendre(m, a, v, ordre, cx, mqi);
    }
    for (const c of this.ajouts) c.rendre(m, a, v, ordre, cx, mq);
  }
}

/** Le tracé d'un clip, porté en coordonnées de scène. */
function fvTracer(cmds, M, a) {
  const out = [];
  const P = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
  const k = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
  for (const c of cmds) {
    if (c[0] === 'aller' || c[0] === 'ligne') { const p = P(c[1], c[2]); out.push([c[0], p[0], p[1]]); }
    else if (c[0] === 'courbe') { const p = P(c[1], c[2]), q = P(c[3], c[4]); out.push(['courbe', p[0], p[1], q[0], q[1]]); }
    else if (c[0] === 'fond') out.push(['fond', c[1], c[2] * a]);
    else if (c[0] === 'style') out.push(['style', c[1] * k, c[2], c[3] * a]);
    else out.push(c);
  }
  return out;
}

/** Col (mt.bumdum9) : les teintes posées par le code. */
const FvCol = {
  rvb(col) { return [(col >> 16) & 255, (col >> 8) & 255, col & 255]; },
  /** setColor(mc, col, dec = -255) : le blanc devient col (décalage col + dec). */
  setColor(mc, col, dec) {
    if (!mc) return;
    if (dec === undefined || dec === null) dec = -255;
    const c = FvCol.rvb(col);
    mc.cx = [1, 1, 1, c[0] + dec, c[1] + dec, c[2] + dec];
  },
  /** setPercentColor(mc, prc, col) : un mélange vers col, à prc (0..1). */
  setPercentColor(mc, prc, col) {
    if (!mc) return;
    const c = FvCol.rvb(col);
    mc.cx = prc <= 0 ? null : [1 - prc, 1 - prc, 1 - prc, c[0] * prc, c[1] * prc, c[2] * prc];
  },
};

/** mt.DepthManager : les plans d'un jeu Fever (DP_BG, DP_SPRITE2, DP_SPRITE, DP_PART…). */
class FvPlans {
  constructor(jeu) { this.jeu = jeu; this.plans = []; }
  plan(n) { while (this.plans.length <= n) this.plans.push([]); return this.plans[n]; }
  attach(cle, n) {
    const id = FV_NOMS[cle];
    const c = new FvClip(this.jeu, id === undefined ? null : id);
    c.nom = '';
    this.ajouter(c, n);
    return c;
  }
  empty(n) { const c = new FvClip(this.jeu, null); this.ajouter(c, n); return c; }
  ajouter(c, n) {
    if (c.parent) c.parent.oter(c);
    const p = this.plan(n || 0);
    p.push(c);
    c.parent = { oter: (x) => { const i = p.indexOf(x); if (i >= 0) p.splice(i, 1); x.parent = null; } };
    c.plan = n || 0;
  }
  over(c) { const p = this.plan(c.plan || 0); const i = p.indexOf(c); if (i >= 0) { p.splice(i, 1); p.push(c); } }
  under(c) { const p = this.plan(c.plan || 0); const i = p.indexOf(c); if (i >= 0) { p.splice(i, 1); p.unshift(c); } }
  avancer() { for (const p of this.plans) for (const c of p.slice()) c.avancer(); }
  rendre(M) {
    const ordre = { n: 1 };
    for (const p of this.plans) for (const c of p.slice()) c.rendre(M, 1, true, ordre);
  }
}

/** Sprite.hx de Fever : une position qui pilote un clip. */
class FvSprite {
  constructor(jeu, root) {
    this.jeu = jeu;
    this.root = root;
    root.obj = this;
    jeu.fvListe.push(this);
    this.x = root.x; this.y = root.y;
    if (root.x === 0 && root.y === 0) { root.x = -100; root.y = -100; this.x = 0; this.y = 0; }
    this.scale = 1;
  }
  setScale(n) { this.scale = n; this.root.scaleX = n; this.root.scaleY = n; }
  update() { this.updatePos(); }
  kill() {
    if (this.root) this.root.retirer();
    const i = this.jeu.fvListe.indexOf(this);
    if (i >= 0) this.jeu.fvListe.splice(i, 1);
  }
  updatePos() { this.root.x = this.x; this.root.y = this.y; }
  recalPos(n) { n = n || 1; this.root.x = Math.floor(this.x / n) * n; this.root.y = Math.floor(this.y / n) * n; }
  getDist(o) { const dx = o.x - this.x, dy = o.y - this.y; return Math.sqrt(dx * dx + dy * dy); }
  getAng(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  toward(o, c, lim, limY) {
    if (lim === undefined || lim === null) lim = Infinity;
    const nx = borner(-lim, (o.x - this.x) * c, lim);
    const ny = borner(-lim, (o.y - this.y) * c, lim);
    this.x += nx;
    this.y += (limY === undefined || limY === null) ? ny : (this.y + ny >= limY ? 0 : ny);
  }
}

/** Phys.hx de Fever. */
class FvPhys extends FvSprite {
  constructor(jeu, root) {
    super(jeu, root);
    this.frict = null; this.vx = 0; this.vy = 0; this.vr = 0; this.fr = 1;
    this.vsc = null; this.sleep = null; this.timer = null; this.alpha = 100;
    this.weight = null; this.fadeLimit = 10; this.fadeType = 0; this.endFunc = null;
    this.gy = null; this.groundCol = null; this.bounceFrict = 0.5;
  }
  setAlpha(n) { this.alpha = n; this.root.alpha = n; }
  update() {
    if (this.sleep !== null) {
      this.sleep--;
      if (this.sleep < 0) { this.sleep = null; this.root.visible = true; this.root.play(); }
      return;
    }
    if (this.weight !== null) this.vy += this.weight;
    if (this.frict !== null) { this.vx *= this.frict; this.vy *= this.frict; }
    this.x += this.vx;
    this.y += this.vy;
    this.root.rotation += this.vr;
    this.vr *= this.fr;
    if (this.vsc !== null) { this.root.scaleX *= this.vsc; this.root.scaleY = this.root.scaleX; }
    if (this.gy !== null && this.y > this.gy) {
      this.y = this.gy; this.vy *= -this.bounceFrict;
      if (this.groundCol) this.groundCol();
    }
    if (this.timer !== null) {
      this.timer--;
      if (this.timer < this.fadeLimit) {
        const c = this.timer / this.fadeLimit;
        switch (this.fadeType) {
          case -1: break;
          case 0: this.root.scaleX = c * this.scale; this.root.scaleY = c * this.scale; break;
          case 1: this.root.visible = Math.floor(this.timer) % 4 > 1; break;
          case 2: this.root.play(); break;
          case 3: this.root.scaleY = c * this.scale * 0.01; break;
          case 5: this.root.scaleX = c * this.scale * 0.01; break;
          default: this.root.alpha = c * this.alpha; break;   // 4 : le flou en moins
        }
        if (this.timer <= 0) { if (this.endFunc) this.endFunc(); this.kill(); return; }
      }
    }
    super.update();
  }
  towardSpeed(o, c, lim) {
    if (lim === undefined || lim === null) lim = Infinity;
    this.vx += borner(-lim, (o.x - this.x) * c, lim);
    this.vy += borner(-lim, (o.y - this.y) * c, lim);
  }
}

/**
 * Game.hx de Fever, sur le socle du site. Les jeux portés écrivent leur
 * `init` (gameTime en images Fever) et leur `majFever` (le update d'origine,
 * qui finit par `this.majSprites()`), `onClick` au clic.
 */
class JeuFever extends Jeu {
  constructor(socle) {
    super(socle);
    this.fvListe = [];
    this.dm = new FvPlans(this);
    this.fvDif = 0;
    this.fvZoom = 1;           // 0,6 pour les jeux en 400 × 400 (zoomOld les ramène à 240)
    this.fvAcc = 0;
    this.clickFv = false;
    this.step = 0;
    this.shk = null;
    this.boxY = 0;
  }
  init() {
    super.init();
    this.fvDif = (this.dif || 0) / 100;
    this.step = 1;
    this.gameTime = 200;
    this.initFever(this.fvDif);
    this.tempsFv = this.gameTime;        // le gameTime d'origine, qui décompte à chaque pas
    // Fever : des images à 40/s ; le socle : des tmod (0,8 par image).
    this.gameTime = this.gameTime * 0.8;
    this.rendre();
  }
  initFever() {}
  majFever() { this.majSprites(); }
  onClick() {}
  majSprites() {
    for (const sp of this.fvListe.slice()) sp.update();
    this.tempsFv--;
    this.updateFxShake();
  }
  get win() { return this.gagnant; }
  setWin(fl) { this.gagne(fl); }
  click() { if (!this.clickFv) { this.clickFv = true; if (this.etapePrincipale === 1) this.onClick(); } }
  relache() { this.clickFv = false; }
  get clickEnCours() { return this.clickFv; }
  /** La souris dans le repère du jeu (240, ou 400 pour les jeux non zoomés). */
  sourisFv() { return { x: this.sourisX / this.fvZoom, y: (this.sourisY - this.boxY * this.fvZoom) / this.fvZoom }; }
  getMousePos() {
    const s = this.sourisFv();
    const W = 240 / this.fvZoom;
    return { x: borner(0, s.x, W), y: borner(0, s.y, W) };
  }
  hasard(n) { return Math.floor(this.aleatoire() * n); }
  newSprite(cle) { return new FvSprite(this, this.dm.attach(cle, FV_DP.SPRITE)); }
  newPhys(cle) { const s = new FvPhys(this, this.dm.attach(cle, FV_DP.SPRITE)); s.frict = 0.99; return s; }
  fxShake(sh, shf) { this.shk = sh; this.shkFrict = shf === undefined ? 0.5 : shf; this.updateFxShake(); }
  updateFxShake() {
    if (this.shk === null) return;
    this.boxY = this.shk;
    this.shk *= -this.shkFrict;
    if (Math.abs(this.shk) < 0.2) { this.boxY = 0; this.shk = null; }
  }
  update() {
    if (this.etapePrincipale <= 2) {
      this.fvAcc += Temps.tmod / 0.8;
      let n = 0;
      while (this.fvAcc >= 1 && n < 4) {
        this.fvAcc -= 1; n++;
        if (this.etapePrincipale === 1 || this.etapePrincipale === 2) this.majFever();
        this.dm.avancer();
      }
      if (this.fvAcc > 1) this.fvAcc = 1;
      this.rendre();
    }
    super.update();
  }
  rendre() {
    const z = this.fvZoom;
    this.fvRootM = [z, 0, 0, z, 0, this.boxY * z];
    this.dm.rendre(this.fvRootM);
  }
}
const FV_DP = { BG: 0, SPRITE2: 1, SPRITE: 2, PART: 3 };
const FV_W = 240, FV_H = 240;           // Cs.omcw / Cs.omch (zoomOld)

/*
 * ═══ LES JEUX « À TESTER » — les sources AS2 de miniFever (src/game/*.mt)
 * jamais compilées dans le SWF de dev, dessinés par gfx.fla ═══
 *
 * Leurs symboles viennent de gfx.swf (relus dans le FLA : nom de liaison →
 * sprite) et se recomposent avec FvClip, comme les jeux Fever. Ce module
 * prête aux classes portées le vocabulaire d'AS2 des sources — _x, _xscale
 * en pourcentage, _alpha sur 100, gotoAndStop("label"), sprites Sprite/Phys/
 * Part avec `skin`, `Timer.tmod` — pour que le portage reste ligne à ligne.
 *
 * Le temps : comme les vingt-sept jeux d'origine, une image de jeu par tour
 * de boucle, `tmod` (0,8 à 40 Hz) dans les calculs, gameTime en tmod.
 */
(function () {
  const def = (nom, get, set) => Object.defineProperty(FvClip.prototype, nom, { get, set, configurable: true });
  def('_x', function () { return this.x; }, function (v) { this.x = v; });
  def('_y', function () { return this.y; }, function (v) { this.y = v; });
  def('_rotation', function () { return this.rotation; }, function (v) { this.rotation = v; });
  def('_xscale', function () { return this.scaleX * 100; }, function (v) { this.scaleX = v / 100; });
  def('_yscale', function () { return this.scaleY * 100; }, function (v) { this.scaleY = v / 100; });
  def('_alpha', function () { return this.alpha * 100; }, function (v) { this.alpha = Math.max(0, Math.min(1, v / 100)); });
  def('_visible', function () { return this.visible; }, function (v) { this.visible = !!v; });
  def('_currentframe', function () { return this.currentFrame; });
  def('_totalframes', function () { return this.totalFrames; });
  def('_width', function () { return this.bornes().width; }, function (v) {
    const w = this.bornes().width / Math.abs(this.scaleX || 1); if (w > 0) this.scaleX = v / w;
  });
  def('_height', function () { return this.bornes().height; }, function (v) {
    const h = this.bornes().height / Math.abs(this.scaleY || 1); if (h > 0) this.scaleY = v / h;
  });
  def('_xmouse', function () { return this.mouseX; });
  def('_ymouse', function () { return this.mouseY; });
  FvClip.prototype.removeMovieClip = function () { this.retirer(); };
  /** downcast(mc).nom : un enfant nommé de la pellicule. */
  FvClip.prototype.e = function (nom) { return this.enfant(nom) || FV_FANTOME; };
  FvClip.prototype.getBounds = function () {
    const b = this.bornes();
    return { xMin: b.left, xMax: b.right, yMin: b.top, yMax: b.bottom };
  };
  FvClip.prototype.hitTest = function (x, y) { return this.touche(x, y); };
})();
// Un enfant absent : on lui écrit sans effet (AS2 avalait les accès sur undefined).
const FV_FANTOME = new Proxy({}, { get: (t, k) => (k === 'e' ? () => FV_FANTOME : (typeof k === 'string' && /^(gotoAndStop|gotoAndPlay|stop|play|nextFrame|prevFrame|removeMovieClip)$/.test(k) ? () => {} : undefined)), set: () => true });

const GCs = {
  mcw: 240, mch: 240,
  mm: (a, n, b) => Math.min(Math.max(a, n), b),
};

/** Sprite.mt */
class GSprite {
  constructor(jeu, skin) {
    this.game = jeu; this.skin = skin; skin.obj = this;
    this.x = 0; this.y = 0; this.listes = [];
  }
  init() { this.ajouter('sp'); this.skin._x = this.x; this.skin._y = this.y; }
  ajouter(l) { this.game.listes[l].push(this); this.listes.push(l); }
  update() { this.skin._x = this.x; this.skin._y = this.y; }
  blastSkin(mc) { this.skin.removeMovieClip(); this.skin = mc; mc.obj = this; }
  kill() {
    for (const l of this.listes) { const a = this.game.listes[l]; const i = a.indexOf(this); if (i >= 0) a.splice(i, 1); }
    this.listes = [];
    this.skin.removeMovieClip();
  }
  hTest(x, y) { const o = this.skin.getBounds(); return o.xMin < x && x < o.xMax && o.yMin < y && y < o.yMax; }
  getDist(o) { const dx = o.x - this.x, dy = o.y - this.y; return Math.sqrt(dx * dx + dy * dy); }
  getAng(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  toward(o, c, lim) {
    if (lim === null || lim === undefined) lim = Infinity;
    const t = this.game.tmod;
    this.x += Math.min(Math.max(-lim, o.x - this.x), lim) * c * t;
    this.y += Math.min(Math.max(-lim, o.y - this.y), lim) * c * t;
  }
}
/** sp/Phys.mt */
class GPhys extends GSprite {
  constructor(jeu, skin) {
    super(jeu, skin);
    this.vitx = 0; this.vity = 0; this.vitr = null; this.weight = 1; this.friction = null; this.flPhys = true;
  }
  init() { super.init(); this.ajouter('phys'); }
  update() {
    const t = this.game.tmod;
    if (this.flPhys) this.vity += (this.game.gravite * this.weight) * t;
    let f = this.game.airFrict;
    if (this.friction !== null && this.friction !== undefined) f = this.friction;
    this.vitx *= f; this.vity *= f;
    this.x += this.vitx * t; this.y += this.vity * t;
    if (this.vitr !== null && this.vitr !== undefined) { this.vitr *= this.game.airFrict; this.skin._rotation += this.vitr; }
    super.update();
  }
  alignRot() { this.skin._rotation = Math.atan2(this.vity, this.vitx) / 0.0174; }
  towardSpeed(o, c, lim) {
    const t = this.game.tmod;
    this.vitx += Math.min(Math.max(-lim, (o.x - this.x) * c * t), lim);
    this.vity += Math.min(Math.max(-lim, (o.y - this.y) * c * t), lim);
  }
  checkBounds(c, m, b) {
    if (c === null || c === undefined) c = -1;
    if (m === null || m === undefined) m = 0;
    if (!b) b = { xMin: 0, xMax: GCs.mcw, yMin: 0, yMax: GCs.mch };
    if (this.x < b.xMin + m || this.x > b.xMax - m) { this.x = Math.min(Math.max(b.xMin + m, this.x), b.xMax - m); this.vitx *= c; }
    if (this.y < b.yMin + m || this.y > b.yMax - m) { this.y = Math.min(Math.max(b.yMin + m, this.y), b.yMax - m); this.vity *= c; }
  }
}
/** sp/phys/Part.mt */
class GPart extends GPhys {
  constructor(jeu, skin) {
    super(jeu, skin);
    this.timer = null; this.timerFadeLimit = 10; this.timerFadeType = 0; this.scale = 100;
  }
  init() { super.init(); this.ajouter('part'); this.skin._xscale = this.scale; this.skin._yscale = this.scale; }
  update() {
    super.update();
    if (this.timer === null || this.timer === undefined) return;
    this.timer -= this.game.tmod;
    if (this.timer < 0) { this.kill(); return; }
    if (this.timer < this.timerFadeLimit) {
      const c = this.timer / this.timerFadeLimit;
      if (this.timerFadeType === 0) this.skin._alpha = c * 100;
      else if (this.timerFadeType === 1) { this.skin._xscale = c * this.scale; this.skin._yscale = this.skin._xscale; }
      else if (this.timerFadeType === 2) this.skin._yscale = c * this.scale;
    }
  }
}

const GDP = { BACKGROUND: 1, SPRITE2: 3, SPRITE: 4, PART: 6, FRONT: 7 };

/**
 * Game.mt, sur FvClip : la classe mère des jeux « à tester ».
 * Les sous-classes écrivent init() (gameTime, attachElements), update(),
 * click(), outOfTime() — avec le vocabulaire des sources.
 */
class JeuGfx extends JeuFever {
  constructor(socle) {
    super(socle);
    this.listes = { sp: [], phys: [], part: [] };
    this.tmod = 0.8;
    this.flPress = false;
    this.flTimeProof = false;
    this.boutons = [];           // les clips à onPress / onRollOver
    this.survol = null;
  }
  init() {
    Jeu.prototype.init.call(this);
    this.step = 1;
    this.mainStep = 1;
    this.initGfx();
    this.rendre();
  }
  initGfx() {}
  // Les fabriques
  attach(nom, d) { return this.dm.attach('gx_' + nom, d === undefined ? GDP.SPRITE : d); }
  empty(d) { return this.dm.empty(d === undefined ? GDP.SPRITE : d); }
  /** new DepthManager(mc).attach(…) : un enfant ajouté à un clip. */
  attachIn(mc, nom) { const c = new FvClip(this, FV_NOMS['gx_' + nom]); c.nom = ''; mc.addChild(c); return c; }
  newSprite(nom) { return new GSprite(this, this.attach(nom, GDP.SPRITE)); }
  newPhys(nom) { return new GPhys(this, this.attach(nom, GDP.SPRITE)); }
  newPart(nom) { return new GPart(this, this.attach(nom, GDP.PART)); }
  /** Le décor du jeu (le symbole gameXxx), posé au fond. */
  decor(nom) { this.fond = this.attach(nom, 0); this.fond._x = 0; this.fond._y = 0; return this.fond; }
  // Les tirages des sources
  random(n) { return Math.floor(this.aleatoire() * n); }
  rand() { return this.aleatoire(); }
  get _xmouse() { return this.sourisX; }
  get _ymouse() { return this.sourisY; }
  // Le verdict, comme Game.mt
  setWin(fl) { this.gagne(fl); }
  get flWin() { return this.gagnant; }
  horsTemps() {
    if (this.flTimeProof || this.flHorsTemps) return;
    if (this.enSursis() && (this.sursis = (this.sursis || 0) + Temps.tmod) < 64) return;
    this.outOfTime();
  }
  outOfTime() { this.setWin(false); }
  get flFreezeResult() { return this.flGelResultat; }
  set flFreezeResult(v) { this.flGelResultat = !!v; }
  // Les boutons (onPress / onRollOver des clips)
  bouton(mc, surPress, surSurvol) { this.boutons.push({ mc, press: surPress, survol: surSurvol }); }
  click() {
    if (this.flPress) return;
    this.flPress = true;
    if (this.etapePrincipale !== 1) return;
    const x = this.sourisX, y = this.sourisY;
    for (let i = this.boutons.length - 1; i >= 0; i--) {
      const b = this.boutons[i];
      if (b.press && b.mc.vivant && b.mc.visible && b.mc.touche(x, y)) { b.press(); break; }
    }
    this.clickGfx();
  }
  relache() { this.flPress = false; this.release(); }
  clickGfx() {}
  release() {}
  update() {
    if (this.etapePrincipale <= 2) {
      this.tmod = Temps.tmod;
      this.airFrict = Math.pow(this.airFriction, this.tmod);
      // le survol (onRollOver)
      const x = this.sourisX, y = this.sourisY;
      let sur = null;
      for (let i = this.boutons.length - 1; i >= 0; i--) {
        const b = this.boutons[i];
        if (b.survol && b.mc.vivant && b.mc.visible && b.mc.touche(x, y)) { sur = b; break; }
      }
      if (sur !== this.survol) { this.survol = sur; if (sur && this.etapePrincipale === 1) sur.survol(); }
      for (const s of this.listes.sp.slice()) s.update();
      this.majGfx();
      this.dm.avancer();
      this.rendre();
    }
    Jeu.prototype.update.call(this);
  }
  majGfx() {}
  /** La caméra : le clip du jeu entier se déplace (this._x des sources) — decalX/decalY. */
  rendre() {
    const z = this.fvZoom;
    this.fvRootM = [z, 0, 0, z, this.decalX * z, (this.decalY + this.boxY) * z];
    this.dm.rendre(this.fvRootM);
  }
}

/** Les scripts d'image du FLA (stop(), gotoAndPlay…) que le SWF n'a pas gardés. */
function FvGfxScripts(nom, sc) {
  const k = FV_NOMS['gx_' + nom];
  const d = k && FV_DEFS[k];
  if (d && !d.scGfx) { d.sc = Object.assign({}, d.sc || {}, sc); d.scGfx = true; }
}

// Les définitions de clips de bumdum.swf (générées : tools gen.py).
// clé → { n: images, lab: étiquettes, sc: scripts d'image, L: la pile —
// { c: couche } ou { d: profondeur, k: [[image, [clé, série, a, b, c, d, tx, ty, alpha, nom] | null]…], c? } }
const FV_DEFS = {"1605":{"n":1,"L":[{"c":"fv1605_0"}],"nom":"tapette_bg"},"1603":{"n":53,"L":[{"c":"fv1603_0"},{"d":4,"k":[[1,["1601",1786,0.15961,-0.43938,0.93872,0.34099,-1.05,-2.5,1,"a0"]],[2,["1601",1786,0.21426,-0.47375,0.90887,0.41106,-1.25,-2.35,1,"a0"]],[3,["1601",1786,0.27641,-0.50183,0.8736,0.48122,-1.45,-2.2,1,"a0"]],[4,["1601",1786,0.34419,-0.52278,0.83292,0.5484,-1.65,-2.05,1,"a0"]],[5,["1601",1786,0.41678,-0.5359,0.78711,0.61218,-1.9,-1.85,1,"a0"]],[6,["1601",1786,0.49341,-0.54059,0.73643,0.67221,-2.05,-1.7,1,"a0"]],[7,["1601",1786,0.57317,-0.5363,0.68126,0.72807,-2.2,-1.55,1,"a0"]],[8,["1601",1786,0.65509,-0.52261,0.62183,0.77951,-2.45,-1.4,1,"a0"]],[9,["1601",1786,0.73819,-0.49921,0.55862,0.82608,-2.6,-1.25,1,"a0"]],[10,["1601",1786,0.82141,-0.46577,0.49193,0.86755,-2.8,-1.15,1,"a0"]],[11,["1601",1786,0.90489,-0.42267,0.42267,0.90489,-2.9,-1,1,"a0"]],[12,["1601",1786,0.93085,-0.28148,0.26157,0.95787,-2.35,-1.25,1,"a0"]],[13,["1601",1786,0.93637,-0.145,0.09497,0.98393,-2,-1.45,1,"a0"]],[14,["1601",1786,0.92249,-0.01263,-0.0695,0.98119,-1.45,-1.75,1,"a0"]],[15,["1601",1786,0.89012,0.10995,-0.23351,0.94989,-1,-1.95,1,"a0"]],[16,["1601",1786,0.84125,0.22641,-0.38913,0.89159,-0.55,-2.25,1,"a0"]],[17,["1601",1786,0.77779,0.33162,-0.53198,0.80817,-0.1,-2.5,1,"a0"]],[18,["1601",1786,0.70055,0.42615,-0.65805,0.70238,0.4,-2.75,1,"a0"]],[19,["1601",1786,0.61441,0.50375,-0.76392,0.57742,0.9,-3.05,1,"a0"]],[20,["1601",1786,0.52077,0.56609,-0.84669,0.43713,1.35,-3.3,1,"a0"]],[21,["1601",1786,0.42267,0.61359,-0.90489,0.28661,1.85,-3.55,1,"a0"]],[22,["1601",1786,0.31412,0.69524,-0.91745,0.17117,2,-3.25,1,"a0"]],[23,["1601",1786,0.19,0.75859,-0.91628,0.06078,2.1,-2.85,1,"a0"]],[24,["1601",1786,0.05598,0.79927,-0.90193,-0.04393,2.15,-2.5,1,"a0"]],[25,["1601",1786,-0.0863,0.81535,-0.875,-0.14738,2.25,-2.1,1,"a0"]],[26,["1601",1786,-0.23509,0.8046,-0.83568,-0.24799,2.35,-1.8,1,"a0"]],[27,["1601",1786,-0.38281,0.76633,-0.78621,-0.33876,2.45,-1.5,1,"a0"]],[28,["1601",1786,-0.52202,0.70244,-0.72725,-0.42151,2.55,-1.2,1,"a0"]],[29,["1601",1786,-0.6525,0.61095,-0.65833,-0.49742,2.6,-0.85,1,"a0"]],[30,["1601",1786,-0.76677,0.49513,-0.58383,-0.56111,2.8,-0.45,1,"a0"]],[31,["1601",1786,-0.86028,0.36082,-0.50429,-0.61554,2.8,-0.1,1,"a0"]],[32,["1601",1786,-0.87421,0.14336,-0.33563,-0.74271,2.45,-0.35,1,"a0"]],[33,["1601",1786,-0.83781,-0.05507,-0.13522,-0.82489,2.05,-0.65,1,"a0"]],[34,["1601",1786,-0.75777,-0.23213,0.07918,-0.85268,1.65,-0.85,1,"a0"]],[35,["1601",1786,-0.64368,-0.3764,0.30402,-0.82156,1.3,-1.1,1,"a0"]],[36,["1601",1786,-0.50609,-0.48221,0.51807,-0.73088,0.9,-1.25,1,"a0"]],[37,["1601",1786,-0.35629,-0.54681,0.70352,-0.5867,0.5,-1.55,1,"a0"]],[38,["1601",1786,-0.20541,-0.57062,0.85027,-0.3929,0.1,-1.75,1,"a0"]],[39,["1601",1786,-0.06366,-0.55669,0.94366,-0.16284,-0.3,-2,1,"a0"]],[40,["1601",1786,0.05861,-0.51047,0.97444,0.08542,-0.7,-2.3,1,"a0"]],[41,["1601",1786,0.15961,-0.43938,0.93872,0.34099,-1.05,-2.5,1,"a0"]],[42,null]]},{"d":6,"k":[[1,["1601",1787,0.27885,-0.47115,0.85815,0.50792,0.2,-2.6,1,"a1"]],[2,["1601",1787,0.37708,-0.45572,0.76704,0.63472,0.35,-2.5,1,"a1"]],[3,["1601",1787,0.47763,-0.42056,0.65791,0.74722,0.6,-2.3,1,"a1"]],[4,["1601",1787,0.57573,-0.36446,0.53259,0.84132,0.8,-2.1,1,"a1"]],[5,["1601",1787,0.66719,-0.28749,0.39417,0.91469,0.95,-2,1,"a1"]],[6,["1601",1787,0.74785,-0.19054,0.24602,0.96558,1.25,-1.85,1,"a1"]],[7,["1601",1787,0.81358,-0.07526,0.0918,0.99268,1.35,-1.8,1,"a1"]],[8,["1601",1787,0.86046,0.05309,-0.06139,0.9951,1.6,-1.6,1,"a1"]],[9,["1601",1787,0.88498,0.19682,-0.21635,0.97273,1.85,-1.5,1,"a1"]],[10,["1601",1787,0.88464,0.34946,-0.36595,0.92642,2,-1.35,1,"a1"]],[11,["1601",1787,0.85815,0.50792,-0.50792,0.85815,2.2,-1.2,1,"a1"]],[12,["1601",1787,0.77092,0.59395,-0.57573,0.80342,2.05,-1.35,1,"a1"]],[13,["1601",1787,0.67636,0.66808,-0.64185,0.74199,2.15,-1.55,1,"a1"]],[14,["1601",1787,0.57317,0.73021,-0.69943,0.67761,2.05,-1.7,1,"a1"]],[15,["1601",1787,0.46791,0.77579,-0.75275,0.60646,2.15,-1.8,1,"a1"]],[16,["1601",1787,0.36035,0.80692,-0.79724,0.53391,2.05,-1.95,1,"a1"]],[17,["1601",1787,0.2524,0.82372,-0.83635,0.45554,1.95,-2.1,1,"a1"]],[18,["1601",1787,0.14597,0.82657,-0.8667,0.37743,2,-2.25,1,"a1"]],[19,["1601",1787,0.04005,0.81624,-0.89081,0.29463,2,-2.4,1,"a1"]],[20,["1601",1787,-0.05568,0.79274,-0.90639,0.21364,1.9,-2.55,1,"a1"]],[21,["1601",1787,-0.14891,0.7579,-0.91537,0.13081,1.95,-2.7,1,"a1"]],[22,["1601",1787,-0.28313,0.73553,-0.90651,-0.08383,1.5,-2.45,1,"a1"]],[23,["1601",1787,-0.41525,0.68896,-0.8479,-0.28874,1,-2.15,1,"a1"]],[24,["1601",1787,-0.53969,0.61848,-0.74454,-0.47147,0.55,-1.85,1,"a1"]],[25,["1601",1787,-0.6521,0.52542,-0.60355,-0.6226,0.15,-1.6,1,"a1"]],[26,["1601",1787,-0.74832,0.4119,-0.43393,-0.73476,-0.4,-1.3,1,"a1"]],[27,["1601",1787,-0.8246,0.28081,-0.24591,-0.80293,-0.85,-1,1,"a1"]],[28,["1601",1787,-0.8777,0.13574,-0.05058,-0.82478,-1.3,-0.7,1,"a1"]],[29,["1601",1787,-0.90497,-0.0162,0.13838,-0.80013,-1.85,-0.4,1,"a1"]],[30,["1601",1787,-0.90416,-0.17628,0.31593,-0.73219,-2.3,-0.15,1,"a1"]],[31,["1601",1787,-0.87543,-0.33781,0.47214,-0.62639,-2.8,0.15,1,"a1"]],[32,["1601",1787,-0.7692,-0.46333,0.57248,-0.56503,-2.5,-0.2,1,"a1"]],[33,["1601",1787,-0.64734,-0.56432,0.66524,-0.48904,-2.2,-0.4,1,"a1"]],[34,["1601",1787,-0.51685,-0.63631,0.7491,-0.39548,-1.95,-0.7,1,"a1"]],[35,["1601",1787,-0.37941,-0.68256,0.81862,-0.29041,-1.65,-0.95,1,"a1"]],[36,["1601",1787,-0.24228,-0.70149,0.87372,-0.17068,-1.3,-1.2,1,"a1"]],[37,["1601",1787,-0.11067,-0.6947,0.91084,-0.04405,-1.05,-1.45,1,"a1"]],[38,["1601",1787,0.00873,-0.66466,0.92874,0.0896,-0.65,-1.75,1,"a1"]],[39,["1601",1787,0.11459,-0.6147,0.92638,0.22749,-0.4,-2.15,1,"a1"]],[40,["1601",1787,0.20583,-0.5486,0.90202,0.36955,-0.15,-2.35,1,"a1"]],[41,["1601",1787,0.27885,-0.47115,0.85815,0.50792,0.2,-2.6,1,"a1"]],[42,null]]}],"lab":{"death":45},"nom":"McTapFly"},"1601":{"n":2,"L":[{"c":"fv1601_0"}]},"1596":{"n":5,"L":[{"d":1,"k":[[1,["1589",1777,1.0,0,0,0.99829,0,0,0.0,"flh"]],[2,["1589",1777,1.0,0,0,0.99829,0,0,1.0,"flh"]]]},{"c":"fv1596_0"}],"sc":{"1":[["stop"]]},"nom":"McTapette"},"1589":{"n":5,"L":[{"c":"fv1589_0"}]},"1586":{"n":1,"L":[{"c":"fv1586_0"}],"nom":"mcFlyTache"},"1537":{"n":1,"L":[{"c":"fv1537_0"}],"nom":"bossRound_bg"},"1531":{"n":55,"L":[{"c":"fv1531_0"},{"d":8,"k":[[1,["1502",1704,1,0,0,1,-8.95,-0.5,1,"o1"]],[2,["1502",1704,1.00009,-0.00037,0.0,1.0,-8.95,-0.5,1,"o1"]],[3,["1502",1704,1.00041,-0.00471,0.0,1.0,-8.95,-0.6,1,"o1"]],[4,["1502",1704,1.0009,-0.0098,0.0,1.0,-8.95,-0.7,1,"o1"]],[5,["1502",1704,1.00143,-0.02216,0.0,1.0,-8.95,-0.85,1,"o1"]],[6,["1502",1704,1.00201,-0.03525,0.0,1.0,-8.95,-1.05,1,"o1"]],[7,["1502",1704,1.00259,-0.0491,0.0,1.0,-8.9,-1.25,1,"o1"]],[8,["1502",1704,1.00288,-0.07071,0.0,1.0,-8.95,-1.55,1,"o1"]],[9,["1502",1704,1.00275,-0.08847,0.0,1.0,-9,-1.85,1,"o1"]],[10,["1502",1704,1.00233,-0.106,0.0,1.0,-9,-2.1,1,"o1"]],[11,["1502",1704,1.00192,-0.1196,0.0,1.0,-8.95,-2.25,1,"o1"]],[12,["1502",1704,1.00121,-0.13251,0.0,1.0,-9,-2.5,1,"o1"]],[13,["1502",1704,1.00067,-0.14145,0.0,1.0,-9,-2.55,1,"o1"]],[14,["1502",1704,0.99995,-0.14972,0.0,1.0,-8.95,-2.7,1,"o1"]],[15,["1502",1704,0.9996,-0.15402,0.0,1.0,-8.95,-2.8,1,"o1"]],[16,["1502",1704,1,-0.15556,0.0,1,-8.95,-2.8,1,"o1"]],[17,["1502",1704,0.99962,-0.15401,0.0,1.0,-8.95,-2.8,1,"o1"]],[18,["1502",1704,0.99997,-0.14972,0.0,1.0,-8.95,-2.7,1,"o1"]],[19,["1502",1704,1.00069,-0.14145,0.0,1.0,-8.95,-2.6,1,"o1"]],[20,["1502",1704,1.00121,-0.13249,0.0,1.0,-8.95,-2.5,1,"o1"]],[21,["1502",1704,1.00192,-0.11958,0.0,1.0,-8.9,-2.3,1,"o1"]],[22,["1502",1704,1.00235,-0.10599,0.0,1.0,-8.95,-2.1,1,"o1"]],[23,["1502",1704,1.00275,-0.08847,0.0,1.0,-8.95,-1.85,1,"o1"]],[24,["1502",1704,1.00288,-0.07071,0.0,1.0,-8.95,-1.55,1,"o1"]],[25,["1502",1704,1.00258,-0.0491,0.0,1.0,-8.95,-1.25,1,"o1"]],[26,["1502",1704,1.002,-0.03526,0.0,1.0,-9,-1,1,"o1"]],[27,["1502",1704,1.00143,-0.02216,0.0,1.0,-9,-0.85,1,"o1"]],[28,["1502",1704,1.0009,-0.00981,0.0,1.0,-9,-0.7,1,"o1"]],[29,["1502",1704,1.00041,-0.00473,0.0,1.0,-9,-0.6,1,"o1"]],[30,["1502",1704,1.00008,-0.00038,0.0,1.0,-9,-0.5,1,"o1"]],[31,["1502",1704,1,0,0,1,-8.95,-0.5,1,"o1"]],[34,null]]},{"d":10,"k":[[1,["1504",1705,1,0,0,1,9.6,-0.15,1,"o2"]],[2,["1504",1705,1.00008,0.00034,0.0,1.0,9.6,-0.15,1,"o2"]],[3,["1504",1705,1.00037,0.00462,0.0,1.0,9.6,-0.25,1,"o2"]],[4,["1504",1705,1.00079,0.0096,0.0,1.0,9.6,-0.35,1,"o2"]],[5,["1504",1705,1.00131,0.01851,0.0,1.0,9.6,-0.5,1,"o2"]],[6,["1504",1705,1.00185,0.0314,0.0,1.0,9.55,-0.7,1,"o2"]],[7,["1504",1705,1.00218,0.04829,0.0,1.0,9.5,-0.9,1,"o2"]],[8,["1504",1705,1.00258,0.06636,0.0,1.0,9.55,-1.2,1,"o2"]],[9,["1504",1705,1.00238,0.08379,0.0,1.0,9.55,-1.5,1,"o2"]],[10,["1504",1705,1.00194,0.10106,0.0,1.0,9.55,-1.7,1,"o2"]],[11,["1504",1705,1.0015,0.11443,0.0,1.0,9.55,-1.95,1,"o2"]],[12,["1504",1705,1.00119,0.12389,0.0,1.0,9.6,-2.15,1,"o2"]],[13,["1504",1705,1.00067,0.13271,0.0,1.0,9.6,-2.2,1,"o2"]],[14,["1504",1705,1.00002,0.14087,0.0,1.0,9.6,-2.35,1,"o2"]],[15,["1504",1705,0.99966,0.1451,0.0,1.0,9.55,-2.45,1,"o2"]],[16,["1504",1705,1,0.14659,0.0,1,9.6,-2.45,1,"o2"]],[17,["1504",1705,0.99966,0.1451,0.0,1.0,9.6,-2.45,1,"o2"]],[18,["1504",1705,1.00002,0.14085,0.0,1.0,9.6,-2.35,1,"o2"]],[19,["1504",1705,1.00067,0.13269,0.0,1.0,9.6,-2.25,1,"o2"]],[20,["1504",1705,1.00119,0.12387,0.0,1.0,9.6,-2.15,1,"o2"]],[21,["1504",1705,1.0015,0.11441,0.0,1.0,9.55,-1.95,1,"o2"]],[22,["1504",1705,1.00194,0.10104,0.0,1.0,9.55,-1.75,1,"o2"]],[23,["1504",1705,1.00238,0.08379,0.0,1.0,9.55,-1.5,1,"o2"]],[24,["1504",1705,1.00258,0.06636,0.0,1.0,9.55,-1.2,1,"o2"]],[25,["1504",1705,1.00217,0.04831,0.0,1.0,9.5,-0.85,1,"o2"]],[26,["1504",1705,1.00185,0.03142,0.0,1.0,9.55,-0.7,1,"o2"]],[27,["1504",1705,1.00131,0.01852,0.0,1.0,9.6,-0.5,1,"o2"]],[28,["1504",1705,1.00079,0.0096,0.0,1.0,9.6,-0.35,1,"o2"]],[29,["1504",1705,1.00037,0.00464,0.0,1.0,9.6,-0.25,1,"o2"]],[30,["1504",1705,1.00008,0.00035,0.0,1.0,9.6,-0.15,1,"o2"]],[31,["1504",1705,1,0,0,1,9.6,-0.15,1,"o2"]],[34,null]]},{"d":12,"k":[[1,["1506",1706,1,0,0,1,0,11.65,1,"b"]],[2,["1506",1706,1.0,0,0,1.00179,0,11.65,1,"b"]],[3,["1506",1706,1.0,0,0,1.00713,0,11.6,1,"b"]],[4,["1506",1706,1.0,0,0,1.01605,0,11.55,1,"b"]],[5,["1506",1706,1.0,0,0,1.02853,0,11.45,1,"b"]],[6,["1506",1706,1.0,0,0,1.04457,0,11.3,1,"b"]],[7,["1506",1706,1.0,0,0,1.06419,0,11.15,1,"b"]],[8,["1506",1706,1.0,0,0,1.08737,0,11,1,"b"]],[9,["1506",1706,1.0,0,0,1.11078,0,10.9,1,"b"]],[10,["1506",1706,1.0,0,0,1.13106,0,10.75,1,"b"]],[11,["1506",1706,1.0,0,0,1.14821,0,10.55,1,"b"]],[12,["1506",1706,1.0,0,0,1.16226,0,10.5,1,"b"]],[13,["1506",1706,1.0,0,0,1.17319,0,10.4,1,"b"]],[14,["1506",1706,1.0,0,0,1.18098,0,10.35,1,"b"]],[15,["1506",1706,1.0,0,0,1.18567,0,10.3,1,"b"]],[16,["1506",1706,1.0,0,0,1.18723,0,10.3,1,"b"]],[17,["1506",1706,1.0,0,0,1.18567,0,10.3,1,"b"]],[18,["1506",1706,1.0,0,0,1.181,0,10.35,1,"b"]],[19,["1506",1706,1.0,0,0,1.17319,0,10.4,1,"b"]],[20,["1506",1706,1.0,0,0,1.16226,0,10.5,1,"b"]],[21,["1506",1706,1.0,0,0,1.14822,0,10.5,1,"b"]],[22,["1506",1706,1.0,0,0,1.13107,0,10.65,1,"b"]],[23,["1506",1706,1.0,0,0,1.11078,0,10.85,1,"b"]],[24,["1506",1706,1.0,0,0,1.08737,0,11,1,"b"]],[25,["1506",1706,1.0,0,0,1.06419,0,11.15,1,"b"]],[26,["1506",1706,1.0,0,0,1.04457,0,11.3,1,"b"]],[27,["1506",1706,1.0,0,0,1.02853,0,11.45,1,"b"]],[28,["1506",1706,1.0,0,0,1.01604,0,11.6,1,"b"]],[29,["1506",1706,1.0,0,0,1.00711,0,11.65,1,"b"]],[30,["1506",1706,1.0,0,0,1.00179,0,11.7,1,"b"]],[31,["1506",1706,1,0,0,1,0,11.65,1,"b"]],[34,null]]},{"d":15,"k":[[1,["1508",1707,1,0,0,1,5.95,-13.15,1,"v"]],[2,["1508",1707,1.00006,0.00032,0.0,0.99826,5.95,-13.15,1,"v"]],[3,["1508",1707,1.00031,0.00453,0.0,0.99303,5.95,-13.25,1,"v"]],[4,["1508",1707,1.00067,0.00937,0.0,0.9843,5.95,-13.35,1,"v"]],[5,["1508",1707,1.00111,0.01814,0.0,0.97209,5.95,-13.5,1,"v"]],[6,["1508",1707,1.00151,0.03082,0.0,0.95641,5.9,-13.7,1,"v"]],[7,["1508",1707,1.00189,0.04416,0.0,0.93723,5.9,-13.9,1,"v"]],[8,["1508",1707,1.0022,0.06183,0.0,0.91455,5.9,-14.2,1,"v"]],[9,["1508",1707,1.00191,0.07899,0.0,0.89166,5.85,-14.45,1,"v"]],[10,["1508",1707,1.00177,0.09267,0.0,0.87183,5.9,-14.7,1,"v"]],[11,["1508",1707,1.00131,0.10576,0.0,0.85503,5.95,-14.85,1,"v"]],[12,["1508",1707,1.00099,0.11496,0.0,0.84131,5.95,-15.05,1,"v"]],[13,["1508",1707,1.0005,0.12363,0.0,0.83063,5.95,-15.2,1,"v"]],[14,["1508",1707,1.00031,0.12836,0.0,0.823,5.95,-15.25,1,"v"]],[15,["1508",1707,1.0,0.13255,0.0,0.81842,5.95,-15.35,1,"v"]],[16,["1508",1707,1.0,0.13615,0.0,0.81689,5.95,-15.35,1,"v"]],[17,["1508",1707,1.0,0.13254,0.0,0.81842,5.95,-15.35,1,"v"]],[18,["1508",1707,1.00031,0.12836,0.0,0.82298,5.95,-15.25,1,"v"]],[19,["1508",1707,1.0005,0.1236,0.0,0.83061,5.95,-15.2,1,"v"]],[20,["1508",1707,1.00098,0.11496,0.0,0.84129,5.95,-15.05,1,"v"]],[21,["1508",1707,1.00131,0.10574,0.0,0.85504,5.95,-14.85,1,"v"]],[22,["1508",1707,1.00175,0.09264,0.0,0.87181,5.9,-14.7,1,"v"]],[23,["1508",1707,1.00191,0.07896,0.0,0.89166,5.85,-14.4,1,"v"]],[24,["1508",1707,1.00218,0.06183,0.0,0.91455,5.9,-14.2,1,"v"]],[25,["1508",1707,1.00188,0.04414,0.0,0.93723,5.9,-13.85,1,"v"]],[26,["1508",1707,1.0015,0.03084,0.0,0.95641,5.9,-13.7,1,"v"]],[27,["1508",1707,1.0011,0.01814,0.0,0.97209,5.95,-13.5,1,"v"]],[28,["1508",1707,1.00067,0.00938,0.0,0.9843,5.95,-13.35,1,"v"]],[29,["1508",1707,1.00031,0.00455,0.0,0.99303,5.95,-13.2,1,"v"]],[30,["1508",1707,1.00006,0.00034,0.0,0.99825,5.95,-13.15,1,"v"]],[31,["1508",1707,1,0,0,1,5.95,-13.15,1,"v"]],[34,null]]}],"lab":{"death":34},"sc":{"55":[["removeChild"],["stop"]],"31":[["gotoAndPlay",1]]},"nom":"mcRoundBoss"},"1502":{"n":1,"L":[{"c":"fv1502_0"}]},"1504":{"n":1,"L":[{"c":"fv1504_0"}]},"1506":{"n":1,"L":[{"c":"fv1506_0"}]},"1508":{"n":1,"L":[{"c":"fv1508_0"}]},"1497":{"n":1,"L":[{"c":"fv1497_0"}],"nom":"mcBossRoundSmall"},"1493":{"n":1,"L":[{"c":"fv1493_0"}],"nom":"mcBossRoundShip"},"1491":{"n":1,"L":[{"c":"fv1491_0"}],"nom":"mcBossRoundShot"},"1489":{"n":10,"L":[{"c":"fv1489_0"}],"nom":"partBossRoundSmall"},"1443":{"n":1,"L":[{"c":"fv1443_0"}],"nom":"pixiz_bg"},"1441":{"n":17,"L":[{"c":"fv1441_0"}],"sc":{"17":[["stop"]]},"nom":"pixiz_explosion"},"1438":{"n":11,"L":[{"c":"fv1438_0"}],"nom":"pixiz_twinkle"},"1435":{"n":75,"L":[{"d":1,"k":[[1,["1388",1558,1,0,0,1,-0.35,-0.85,1,"w1"]],[2,null],[10,["1388",1561,1,0,0,1,-0.35,-0.85,1,"w1"]],[11,["1388",1570,-1.0,0,0,1.0,0.45,-0.6,1,"w0"]],[12,["1388~b67916",1570,-0.82857,0,0,1.0,0.55,-0.6,1.0,"w0"]],[13,["1388~1c5b38",1570,-0.65715,0,0,1.0,0.7,-0.6,1.0,"w0"]],[14,["1388~a09b89",1570,-0.4857,0,0,1.0,0.8,-0.6,1.0,"w0"]],[15,["1388~f852c3",1570,-0.31429,0,0,1.0,0.95,-0.6,1.0,"w0"]],[16,["1388~344dad",1570,-0.14285,0,0,1.0,1.1,-0.6,1.0,"w0"]],[17,["1388~a9163a",1570,0.25813,0,0,1.0,0.7,-0.6,1.0,"w0"]],[18,["1388~edd95f",1570,0.33026,0,0,1.0,0.65,-0.6,1.0,"w0"]],[19,["1388~764096",1570,0.40237,0,0,1.0,0.6,-0.6,1.0,"w0"]],[20,null],[38,["1388~0af057",1616,-0.43811,0,0,1.0,-0.8,-0.6,1.0,"w0"]],[39,["1388~723ad3",1616,-0.35907,0,0,1.0,-0.7,-0.6,1.0,"w0"]],[40,["1388~344dad",1616,-0.28003,0,0,1.0,-0.6,-0.6,1.0,"w0"]],[41,["1388~585ef7",1616,-0.20099,0,0,1.0,-0.45,-0.6,1.0,"w0"]],[42,["1388~4274e1",1616,0.11119,0,0,1.0,-0.75,-0.6,1.0,"w0"]],[43,["1388~00b7ea",1616,0.25932,0,0,1.0,-0.7,-0.65,1.0,"w0"]],[44,["1388~16dc2f",1616,0.40746,0,0,1.0,-0.6,-0.7,1.0,"w0"]],[45,["1388~a9163a",1616,0.5556,0,0,1.0,-0.55,-0.7,1.0,"w0"]],[46,["1388~13aef9",1616,0.70374,0,0,1.0,-0.55,-0.75,1.0,"w0"]],[47,["1388~0e3395",1616,0.85187,0,0,1.0,-0.45,-0.8,1.0,"w0"]],[48,["1388",1633,1,0,0,1,-0.35,-0.85,1,"w1"]]],"c":"fv1435_0"},{"c":"fv1435_1"},{"d":3,"k":[[1,["1388",1559,-1.0,0,0,1.0,0.45,-0.6,1,"w0"]],[2,null],[10,["1388",1562,-1.0,0,0,1.0,0.45,-0.6,1,"w0"]],[11,["1388",1571,1,0,0,1,-0.35,-0.85,1,"w1"]],[12,["1388~4e9aff",1571,0.91261,0,0,1.0,-0.15,-0.75,1.0,"w1"]],[13,["1388~3bef53",1571,0.82523,0,0,1.0,0.1,-0.65,1.0,"w1"]],[14,["1388~04c943",1571,0.73784,0,0,1.0,0.3,-0.55,1.0,"w1"]],[15,["1388~63eb65",1571,0.65045,0,0,1.0,0.5,-0.45,1.0,"w1"]],[16,["1388~fbc457",1571,0.56305,0,0,1.0,0.75,-0.4,1.0,"w1"]],[17,["1388~66c6e6",1571,0.47566,0,0,1.0,0.95,-0.3,1.0,"w1"]],[18,["1388~466c8c",1571,0.38828,0,0,1.0,1.15,-0.2,1.0,"w1"]],[19,["1388~723ad3",1571,0.30089,0,0,1.0,1.35,-0.1,1.0,"w1"]],[20,null],[38,["1388~764096",1617,-0.34489,0,0,1.0,-0.9,-0.75,1.0,"w1"]],[39,["1388~092add",1617,-0.38092,0,0,1.0,-0.85,-0.75,1.0,"w1"]],[40,["1388~16dc2f",1617,-0.42351,0,0,1.0,-0.75,-0.75,1.0,"w1"]],[41,["1388~576b50",1617,-0.47264,0,0,1.0,-0.7,-0.7,1.0,"w1"]],[42,["1388~978f64",1617,-0.52832,0,0,1.0,-0.6,-0.7,1.0,"w1"]],[43,["1388~c75bca",1617,-0.59056,0,0,1.0,-0.45,-0.7,1.0,"w1"]],[44,["1388~028057",1617,-0.65935,0,0,1.0,-0.3,-0.7,1.0,"w1"]],[45,["1388~0300b3",1617,-0.73468,0,0,1.0,-0.15,-0.65,1.0,"w1"]],[46,["1388~9cab6f",1617,-0.81656,0,0,1.0,-0.05,-0.65,1.0,"w1"]],[47,["1388~9c6520",1617,-0.90501,0,0,1.0,0.1,-0.6,1.0,"w1"]],[48,["1388",1634,-1.0,0,0,1.0,0.45,-0.6,1,"w0"]]]},{"d":4,"k":[[20,["1397",1586,0.65279,0.17873,-0.26385,0.96365,-0.55,1.6,1,"body"]],[21,["1397",1586,0.69748,0.16484,-0.22966,0.97173,-0.4,1.6,1,"body"]],[22,["1397",1586,0.7424,0.14856,-0.19595,0.97928,-0.35,1.65,1,"body"]],[23,["1397",1586,0.78658,0.13196,-0.16525,0.98514,-0.25,1.55,1,"body"]],[24,["1397",1586,0.8308,0.10999,-0.13116,0.99049,-0.25,1.6,1,"body"]],[25,["1397",1586,0.87439,0.08516,-0.09688,0.99464,-0.1,1.65,1,"body"]],[26,["1397",1586,0.91702,0.06042,-0.06575,0.99738,-0.1,1.65,1,"body"]],[27,["1397",1586,0.95905,0.02998,-0.03127,0.99928,0.05,1.6,1,"body"]],[28,["1397",1586,1,0,0,1,0.05,1.65,1,"body"]],[29,null]],"c":"fv1435_2"},{"d":5,"k":[[1,["1384",1560,0.99402,0,0,1.00246,0,1.7,1,"body"]],[2,null]],"c":"fv1435_3"},{"d":6,"k":[[29,["1397",1603,1,0,0,1,0.05,1.65,1,"body"]],[30,["1397",1603,0.95943,-0.01277,0.01331,0.99969,0.1,1.6,1,"body"]],[31,["1397",1603,0.91872,-0.02446,0.0266,0.99922,0.15,1.55,1,"body"]],[32,["1397",1603,0.87787,-0.03508,0.0399,0.99857,0.2,1.5,1,"body"]],[33,["1397",1603,0.83691,-0.0446,0.05318,0.99773,0.25,1.5,1,"body"]],[34,["1397",1603,0.79587,-0.05304,0.06642,0.99672,0.25,1.45,1,"body"]],[35,["1397",1603,0.75456,-0.06288,0.08295,0.99525,0.3,1.4,1,"body"]],[36,["1397",1603,0.71339,-0.06902,0.09618,0.99385,0.35,1.35,1,"body"]],[37,["1397",1603,0.6723,-0.07538,0.1113,0.99243,0.4,1.3,1,"body"]],[38,null]],"c":"fv1435_4"},{"c":"fv1435_5"},{"d":11,"k":[[11,["1397",1573,1,0,0,1,0.05,1.65,1,"body"]],[12,["1397",1573,0.95905,0.02998,-0.03125,0.9993,0,1.65,1,"body"]],[13,["1397",1573,0.91702,0.06042,-0.06573,0.99741,-0.1,1.65,1,"body"]],[14,["1397",1573,0.87439,0.08514,-0.09686,0.99464,-0.15,1.65,1,"body"]],[15,["1397",1573,0.8308,0.11,-0.13113,0.99049,-0.25,1.65,1,"body"]],[16,["1397",1573,0.78659,0.13194,-0.16525,0.98515,-0.3,1.6,1,"body"]],[17,["1397",1573,0.74242,0.14856,-0.19597,0.97929,-0.4,1.6,1,"body"]],[18,["1397",1573,0.69748,0.16484,-0.22966,0.97173,-0.45,1.6,1,"body"]],[19,["1397",1573,0.65279,0.17873,-0.26385,0.96365,-0.55,1.6,1,"body"]],[20,null],[38,["1397",1620,0.6723,-0.07538,0.1113,0.99243,0.4,1.3,1,"body"]],[39,["1397",1620,0.70505,-0.07104,0.10011,0.99341,0.3,1.35,1,"body"]],[40,["1397",1620,0.73813,-0.06499,0.08759,0.99477,0.35,1.35,1,"body"]],[41,["1397",1620,0.77118,-0.05811,0.07504,0.99596,0.3,1.35,1,"body"]],[42,["1397",1620,0.80397,-0.05302,0.06573,0.99678,0.25,1.4,1,"body"]],[43,["1397",1620,0.83691,-0.04462,0.05316,0.99773,0.25,1.45,1,"body"]],[44,["1397",1620,0.86963,-0.03821,0.04384,0.99832,0.15,1.45,1,"body"]],[45,["1397",1620,0.90242,-0.02824,0.03127,0.99899,0.15,1.55,1,"body"]],[46,["1397",1620,0.935,-0.02054,0.02194,0.99939,0.1,1.6,1,"body"]],[47,["1397",1620,0.96756,-0.00905,0.00934,0.99979,0.05,1.6,1,"body"]],[48,["1397",1620,1,0,0,1,0.05,1.65,1,"body"]]],"c":"fv1435_6"},{"d":13,"k":[[20,["1366",1589,0.99402,0,0,1.00246,-0.45,-4.05,1,"tete"]],[38,null]],"c":"fv1435_7"},{"c":"fv1435_8"},{"d":15,"k":[[10,["1397",1568,1,0,0,1,0.05,1.65,1,"body"]],[11,null]]},{"c":"fv1435_9"},{"d":18,"k":[[10,["1366",1569,0.99402,0,0,1.00246,-0.45,-4.05,1,"tete"]],[20,["1388~764096",1590,0.28563,0,0,1.0,0.5,-0.6,1.0,"w0"]],[21,["1388~4d3b18",1590,0.36093,0,0,1.0,0.5,-0.6,1.0,"w0"]],[22,["1388~5bf981",1590,0.43622,0,0,1.0,0.4,-0.6,1.0,"w0"]],[23,["1388~251b5e",1590,0.51152,0,0,1.0,0.4,-0.6,1.0,"w0"]],[24,["1388~ba6d45",1590,0.58682,0,0,1.0,0.35,-0.6,1.0,"w0"]],[25,["1388~38ba3e",1590,0.66211,0,0,1.0,0.25,-0.6,1.0,"w0"]],[26,["1388~a5cb03",1590,0.73741,0,0,1.0,0.2,-0.6,1.0,"w0"]],[27,["1388~ad63a0",1590,0.8127,0,0,1.0,0.15,-0.6,1.0,"w0"]],[28,["1388~992de7",1590,0.888,0,0,1.0,0.1,-0.6,1.0,"w0"]],[29,["1388~c42e6c",1606,-0.77287,0,0,1.0,-0.75,-0.75,1.0,"w1"]],[30,["1388~1b8be8",1606,-0.72144,0,0,1.0,-0.75,-0.75,1.0,"w1"]],[31,["1388~390576",1606,-0.66998,0,0,1.0,-0.8,-0.75,1.0,"w1"]],[32,["1388~3be576",1606,-0.61855,0,0,1.0,-0.8,-0.75,1.0,"w1"]],[33,["1388~62459a",1606,-0.56711,0,0,1.0,-0.75,-0.75,1.0,"w1"]],[34,["1388~b3f970",1606,-0.51566,0,0,1.0,-0.8,-0.75,1.0,"w1"]],[35,["1388~ece743",1606,-0.46422,0,0,1.0,-0.8,-0.75,1.0,"w1"]],[36,["1388~88f4a3",1606,-0.41277,0,0,1.0,-0.85,-0.75,1.0,"w1"]],[37,["1388~723ad3",1606,-0.36133,0,0,1.0,-0.9,-0.75,1.0,"w1"]],[38,["1366",1623,0.99402,0,0,1.00246,-0.45,-4.05,1,"tete"]]]},{"d":20,"k":[[20,["1388~0af057",1591,0.29335,0,0,1.0,0.35,-0.4,1.0,"w1"]],[21,["1388~e59bf6",1591,0.18279,0,0,1.0,0.15,-0.55,1.0,"w1"]],[22,["1388",1591,0.0722,0,0,1.0,-0.05,-0.75,1.0,"w1"]],[23,["1388~4274e1",1591,-0.24223,0,0,1.0,0.3,-0.75,1.0,"w1"]],[24,["1388~94403b",1591,-0.31639,0,0,1.0,0.2,-0.75,1.0,"w1"]],[25,["1388~008184",1591,-0.39055,0,0,1.0,0.15,-0.75,1.0,"w1"]],[26,["1388~14dacb",1591,-0.46472,0,0,1.0,0.1,-0.75,1.0,"w1"]],[27,["1388~832f40",1591,-0.53888,0,0,1.0,-0.05,-0.75,1.0,"w1"]],[28,["1388~f50b70",1591,-0.61304,0,0,1.0,-0.15,-0.75,1.0,"w1"]],[29,["1388~ca55b9",1607,0.64308,0,0,1.0,0.25,-0.6,1.0,"w0"]],[30,["1388~39b42c",1607,0.54828,0,0,1.0,0.25,-0.6,1.0,"w0"]],[31,["1388~c15bc0",1607,0.45348,0,0,1.0,0.25,-0.6,1.0,"w0"]],[32,["1388~2db224",1607,0.35867,0,0,1.0,0.25,-0.6,1.0,"w0"]],[33,["1388~250f65",1607,0.26387,0,0,1.0,0.15,-0.6,1.0,"w0"]],[34,["1388~585ef7",1607,0.16907,0,0,1.0,0.2,-0.6,1.0,"w0"]],[35,["1388~4274e1",1607,-0.11497,0,0,1.0,-0.5,-0.6,1.0,"w0"]],[36,["1388~500afd",1607,-0.16945,0,0,1.0,-0.95,-0.6,1.0,"w0"]],[37,["1388~a9163a",1607,-0.22391,0,0,1.0,-1.35,-0.6,1.0,"w0"]],[38,null]]}],"sc":{"1":[["stop"]]},"nom":"Pixiz_faerie"},"1388":{"n":1,"L":[{"d":1,"k":[[1,["1387",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387":{"n":1,"L":[{"d":1,"k":[[1,["1386",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386":{"n":1,"L":[{"c":"fv1386_0"}]},"1388~b67916":{"n":1,"L":[{"d":1,"k":[[1,["1387~b67916",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~b67916":{"n":1,"L":[{"d":1,"k":[[1,["1386~b67916",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~b67916":{"n":1,"L":[{"c":"fv1386xb67916_0"}]},"1388~1c5b38":{"n":1,"L":[{"d":1,"k":[[1,["1387~1c5b38",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~1c5b38":{"n":1,"L":[{"d":1,"k":[[1,["1386~1c5b38",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~1c5b38":{"n":1,"L":[{"c":"fv1386x1c5b38_0"}]},"1388~a09b89":{"n":1,"L":[{"d":1,"k":[[1,["1387~a09b89",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~a09b89":{"n":1,"L":[{"d":1,"k":[[1,["1386~a09b89",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~a09b89":{"n":1,"L":[{"c":"fv1386xa09b89_0"}]},"1388~f852c3":{"n":1,"L":[{"d":1,"k":[[1,["1387~f852c3",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~f852c3":{"n":1,"L":[{"d":1,"k":[[1,["1386~f852c3",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~f852c3":{"n":1,"L":[{"c":"fv1386xf852c3_0"}]},"1388~344dad":{"n":1,"L":[{"d":1,"k":[[1,["1387~344dad",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~344dad":{"n":1,"L":[{"d":1,"k":[[1,["1386~344dad",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~344dad":{"n":1,"L":[{"c":"fv1386x344dad_0"}]},"1388~a9163a":{"n":1,"L":[{"d":1,"k":[[1,["1387~a9163a",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~a9163a":{"n":1,"L":[{"d":1,"k":[[1,["1386~a9163a",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~a9163a":{"n":1,"L":[{"c":"fv1386xa9163a_0"}]},"1388~edd95f":{"n":1,"L":[{"d":1,"k":[[1,["1387~edd95f",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~edd95f":{"n":1,"L":[{"d":1,"k":[[1,["1386~edd95f",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~edd95f":{"n":1,"L":[{"c":"fv1386xedd95f_0"}]},"1388~764096":{"n":1,"L":[{"d":1,"k":[[1,["1387~764096",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~764096":{"n":1,"L":[{"d":1,"k":[[1,["1386~764096",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~764096":{"n":1,"L":[{"c":"fv1386x764096_0"}]},"1388~0af057":{"n":1,"L":[{"d":1,"k":[[1,["1387~0af057",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~0af057":{"n":1,"L":[{"d":1,"k":[[1,["1386~0af057",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~0af057":{"n":1,"L":[{"c":"fv1386x0af057_0"}]},"1388~723ad3":{"n":1,"L":[{"d":1,"k":[[1,["1387~723ad3",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~723ad3":{"n":1,"L":[{"d":1,"k":[[1,["1386~723ad3",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~723ad3":{"n":1,"L":[{"c":"fv1386x723ad3_0"}]},"1388~585ef7":{"n":1,"L":[{"d":1,"k":[[1,["1387~585ef7",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~585ef7":{"n":1,"L":[{"d":1,"k":[[1,["1386~585ef7",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~585ef7":{"n":1,"L":[{"c":"fv1386x585ef7_0"}]},"1388~4274e1":{"n":1,"L":[{"d":1,"k":[[1,["1387~4274e1",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~4274e1":{"n":1,"L":[{"d":1,"k":[[1,["1386~4274e1",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~4274e1":{"n":1,"L":[{"c":"fv1386x4274e1_0"}]},"1388~00b7ea":{"n":1,"L":[{"d":1,"k":[[1,["1387~00b7ea",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~00b7ea":{"n":1,"L":[{"d":1,"k":[[1,["1386~00b7ea",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~00b7ea":{"n":1,"L":[{"c":"fv1386x00b7ea_0"}]},"1388~16dc2f":{"n":1,"L":[{"d":1,"k":[[1,["1387~16dc2f",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~16dc2f":{"n":1,"L":[{"d":1,"k":[[1,["1386~16dc2f",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~16dc2f":{"n":1,"L":[{"c":"fv1386x16dc2f_0"}]},"1388~13aef9":{"n":1,"L":[{"d":1,"k":[[1,["1387~13aef9",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~13aef9":{"n":1,"L":[{"d":1,"k":[[1,["1386~13aef9",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~13aef9":{"n":1,"L":[{"c":"fv1386x13aef9_0"}]},"1388~0e3395":{"n":1,"L":[{"d":1,"k":[[1,["1387~0e3395",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~0e3395":{"n":1,"L":[{"d":1,"k":[[1,["1386~0e3395",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~0e3395":{"n":1,"L":[{"c":"fv1386x0e3395_0"}]},"1388~4e9aff":{"n":1,"L":[{"d":1,"k":[[1,["1387~4e9aff",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~4e9aff":{"n":1,"L":[{"d":1,"k":[[1,["1386~4e9aff",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~4e9aff":{"n":1,"L":[{"c":"fv1386x4e9aff_0"}]},"1388~3bef53":{"n":1,"L":[{"d":1,"k":[[1,["1387~3bef53",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~3bef53":{"n":1,"L":[{"d":1,"k":[[1,["1386~3bef53",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~3bef53":{"n":1,"L":[{"c":"fv1386x3bef53_0"}]},"1388~04c943":{"n":1,"L":[{"d":1,"k":[[1,["1387~04c943",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~04c943":{"n":1,"L":[{"d":1,"k":[[1,["1386~04c943",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~04c943":{"n":1,"L":[{"c":"fv1386x04c943_0"}]},"1388~63eb65":{"n":1,"L":[{"d":1,"k":[[1,["1387~63eb65",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~63eb65":{"n":1,"L":[{"d":1,"k":[[1,["1386~63eb65",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~63eb65":{"n":1,"L":[{"c":"fv1386x63eb65_0"}]},"1388~fbc457":{"n":1,"L":[{"d":1,"k":[[1,["1387~fbc457",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~fbc457":{"n":1,"L":[{"d":1,"k":[[1,["1386~fbc457",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~fbc457":{"n":1,"L":[{"c":"fv1386xfbc457_0"}]},"1388~66c6e6":{"n":1,"L":[{"d":1,"k":[[1,["1387~66c6e6",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~66c6e6":{"n":1,"L":[{"d":1,"k":[[1,["1386~66c6e6",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~66c6e6":{"n":1,"L":[{"c":"fv1386x66c6e6_0"}]},"1388~466c8c":{"n":1,"L":[{"d":1,"k":[[1,["1387~466c8c",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~466c8c":{"n":1,"L":[{"d":1,"k":[[1,["1386~466c8c",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~466c8c":{"n":1,"L":[{"c":"fv1386x466c8c_0"}]},"1388~092add":{"n":1,"L":[{"d":1,"k":[[1,["1387~092add",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~092add":{"n":1,"L":[{"d":1,"k":[[1,["1386~092add",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~092add":{"n":1,"L":[{"c":"fv1386x092add_0"}]},"1388~576b50":{"n":1,"L":[{"d":1,"k":[[1,["1387~576b50",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~576b50":{"n":1,"L":[{"d":1,"k":[[1,["1386~576b50",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~576b50":{"n":1,"L":[{"c":"fv1386x576b50_0"}]},"1388~978f64":{"n":1,"L":[{"d":1,"k":[[1,["1387~978f64",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~978f64":{"n":1,"L":[{"d":1,"k":[[1,["1386~978f64",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~978f64":{"n":1,"L":[{"c":"fv1386x978f64_0"}]},"1388~c75bca":{"n":1,"L":[{"d":1,"k":[[1,["1387~c75bca",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~c75bca":{"n":1,"L":[{"d":1,"k":[[1,["1386~c75bca",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~c75bca":{"n":1,"L":[{"c":"fv1386xc75bca_0"}]},"1388~028057":{"n":1,"L":[{"d":1,"k":[[1,["1387~028057",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~028057":{"n":1,"L":[{"d":1,"k":[[1,["1386~028057",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~028057":{"n":1,"L":[{"c":"fv1386x028057_0"}]},"1388~0300b3":{"n":1,"L":[{"d":1,"k":[[1,["1387~0300b3",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~0300b3":{"n":1,"L":[{"d":1,"k":[[1,["1386~0300b3",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~0300b3":{"n":1,"L":[{"c":"fv1386x0300b3_0"}]},"1388~9cab6f":{"n":1,"L":[{"d":1,"k":[[1,["1387~9cab6f",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~9cab6f":{"n":1,"L":[{"d":1,"k":[[1,["1386~9cab6f",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~9cab6f":{"n":1,"L":[{"c":"fv1386x9cab6f_0"}]},"1388~9c6520":{"n":1,"L":[{"d":1,"k":[[1,["1387~9c6520",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~9c6520":{"n":1,"L":[{"d":1,"k":[[1,["1386~9c6520",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~9c6520":{"n":1,"L":[{"c":"fv1386x9c6520_0"}]},"1397":{"n":1,"L":[{"c":"fv1397_0"},{"d":2,"k":[[1,["1396",1557,1,0,0,1,0,0.15,1,"col"]]]}]},"1396":{"n":1,"L":[{"c":"fv1396_0"}]},"1384":{"n":48,"L":[{"d":1,"k":[[1,["1383",1547,1,0,0,1,0,-0.55,1,"corps"]],[2,["1383",1547,1.0,0,0,0.98131,0,-0.55,1,"corps"]],[3,["1383",1547,1.0,0,0,0.9626,0,-0.6,1,"corps"]],[4,["1383",1547,1.0,0,0,0.94391,0,-0.6,1,"corps"]],[5,["1383",1547,1.0,0,0,0.9252,0,-0.6,1,"corps"]],[6,["1383",1547,1.0,0,0,0.90649,0,-0.6,1,"corps"]],[7,["1383",1547,1.0,0,0,0.8878,0,-0.65,1,"corps"]],[8,["1383",1547,1.0,0,0,0.86909,0,-0.65,1,"corps"]],[9,["1383",1547,1.0,0,0,0.8504,0,-0.65,1,"corps"]],[10,["1383",1547,1.0,0,0,0.8317,0,-0.65,1,"corps"]],[11,["1383",1547,1.0,0,0,0.813,0,-0.7,1,"corps"]],[12,["1383",1547,1.0,0,0,0.7943,0,-0.7,1,"corps"]],[13,["1383",1547,1.0,0,0,0.77559,0,-0.7,1,"corps"]],[14,["1383",1547,1.0,0,0,0.7569,0,-0.7,1,"corps"]],[15,["1383",1547,1.0,0,0,0.73819,0,-0.75,1,"corps"]],[16,["1383",1547,1.0,0,0,0.7195,0,-0.75,1,"corps"]],[17,["1383",1547,1.0,0,0,0.70079,0,-0.75,1,"corps"]],[18,["1383",1547,1.0,0,0,0.6821,0,-0.75,1,"corps"]],[19,["1383",1547,1.0,0,0,0.66341,0,-0.8,1,"corps"]],[20,["1383",1547,1.0,0,0,0.6447,0,-0.8,1,"corps"]],[21,["1383",1547,1.0,0,0,0.62599,0,-0.8,1,"corps"]],[22,["1383",1547,1.0,0,0,0.60728,0,-0.8,1,"corps"]],[23,["1383",1547,1.0,0,0,0.58859,0,-0.85,1,"corps"]],[24,["1383",1547,1.0,0,0,0.5699,0,-0.85,1,"corps"]],[25,["1383",1547,1.0,0,0,0.55119,0,-0.85,1,"corps"]],[26,["1383",1547,1.0,0,0,0.5325,0,-0.85,1,"corps"]],[27,["1383",1547,1.0,0,0,0.51379,0,-0.9,1,"corps"]],[28,["1383",1547,1.0,0,0,0.4951,0,-0.9,1,"corps"]],[29,["1383",1547,1.0,0,0,0.47639,0,-0.9,1,"corps"]],[30,["1383",1547,1.0,0,0,0.45769,0,-0.9,1,"corps"]],[31,["1383",1547,1.0,0,0,0.439,0,-0.95,1,"corps"]],[32,["1383",1547,1.0,0,0,0.42029,0,-0.95,1,"corps"]],[33,["1383",1547,1.0,0,0,0.4016,0,-0.95,1,"corps"]],[34,["1383",1547,1.0,0,0,0.38289,0,-0.95,1,"corps"]],[35,["1383",1547,1.0,0,0,0.3642,0,-1,1,"corps"]],[36,["1383",1547,1.0,0,0,0.34549,0,-1,1,"corps"]],[37,["1383",1547,1.0,0,0,0.32678,0,-1,1,"corps"]],[38,["1383",1547,1.0,0,0,0.30809,0,-1,1,"corps"]],[39,["1383",1547,1.0,0,0,0.28938,0,-1.05,1,"corps"]],[40,["1383",1547,1.0,0,0,0.27069,0,-1.05,1,"corps"]]]},{"d":5,"k":[[1,["1379",1548,1,0,0,1,0.2,-0.9,1,"epaule"]],[2,["1379",1548,1,0,0,1,0.2,-0.85,1,"epaule"]],[3,["1379",1548,1,0,0,1,0.2,-0.8,1,"epaule"]],[5,["1379",1548,1,0,0,1,0.2,-0.75,1,"epaule"]],[6,["1379",1548,1,0,0,1,0.2,-0.7,1,"epaule"]],[7,["1379",1548,1,0,0,1,0.2,-0.65,1,"epaule"]],[9,["1379",1548,1,0,0,1,0.2,-0.6,1,"epaule"]],[10,["1379",1548,1,0,0,1,0.2,-0.55,1,"epaule"]],[11,["1379",1548,1,0,0,1,0.2,-0.5,1,"epaule"]],[13,["1379",1548,1,0,0,1,0.2,-0.45,1,"epaule"]],[14,["1379",1548,1,0,0,1,0.2,-0.4,1,"epaule"]],[15,["1379",1548,1,0,0,1,0.2,-0.35,1,"epaule"]],[16,["1379",1548,1,0,0,1,0.2,-0.3,1,"epaule"]],[18,["1379",1548,1,0,0,1,0.2,-0.25,1,"epaule"]],[19,["1379",1548,1,0,0,1,0.2,-0.2,1,"epaule"]],[20,["1379",1548,1,0,0,1,0.2,-0.15,1,"epaule"]],[22,["1379",1548,1,0,0,1,0.2,-0.1,1,"epaule"]],[23,["1379",1548,1,0,0,1,0.2,-0.05,1,"epaule"]],[24,["1379",1548,1,0,0,1,0.2,0,1,"epaule"]],[26,["1379",1548,1,0,0,1,0.2,0.05,1,"epaule"]],[27,["1379",1548,1,0,0,1,0.2,0.1,1,"epaule"]],[28,["1379",1548,1,0,0,1,0.2,0.15,1,"epaule"]],[29,["1379",1548,1,0,0,1,0.2,0.2,1,"epaule"]],[31,["1379",1548,1,0,0,1,0.2,0.25,1,"epaule"]],[32,["1379",1548,1,0,0,1,0.2,0.3,1,"epaule"]],[33,["1379",1548,1,0,0,1,0.2,0.35,1,"epaule"]],[35,["1379",1548,1,0,0,1,0.2,0.4,1,"epaule"]],[36,["1379",1548,1,0,0,1,0.2,0.45,1,"epaule"]],[37,["1379",1548,1,0,0,1,0.2,0.5,1,"epaule"]],[39,["1379",1548,1,0,0,1,0.2,0.55,1,"epaule"]],[40,["1379",1548,1,0,0,1,0.2,0.6,1,"epaule"]]]},{"d":18,"k":[[1,["1366",1549,1,0,0,1,-0.45,-5.75,1,"tete"]],[2,["1366",1549,1,0,0,1,-0.45,-5.7,1,"tete"]],[3,["1366",1549,1,0,0,1,-0.45,-5.6,1,"tete"]],[4,["1366",1549,1,0,0,1,-0.45,-5.55,1,"tete"]],[5,["1366",1549,1,0,0,1,-0.45,-5.45,1,"tete"]],[6,["1366",1549,1,0,0,1,-0.45,-5.4,1,"tete"]],[7,["1366",1549,1,0,0,1,-0.45,-5.35,1,"tete"]],[8,["1366",1549,1,0,0,1,-0.45,-5.25,1,"tete"]],[9,["1366",1549,1,0,0,1,-0.45,-5.2,1,"tete"]],[10,["1366",1549,1,0,0,1,-0.45,-5.15,1,"tete"]],[11,["1366",1549,1,0,0,1,-0.45,-5.05,1,"tete"]],[12,["1366",1549,1,0,0,1,-0.45,-5,1,"tete"]],[13,["1366",1549,1,0,0,1,-0.45,-4.9,1,"tete"]],[14,["1366",1549,1,0,0,1,-0.45,-4.85,1,"tete"]],[15,["1366",1549,1,0,0,1,-0.45,-4.8,1,"tete"]],[16,["1366",1549,1,0,0,1,-0.45,-4.7,1,"tete"]],[17,["1366",1549,1,0,0,1,-0.45,-4.65,1,"tete"]],[18,["1366",1549,1,0,0,1,-0.45,-4.55,1,"tete"]],[19,["1366",1549,1,0,0,1,-0.45,-4.5,1,"tete"]],[20,["1366",1549,1,0,0,1,-0.45,-4.45,1,"tete"]],[21,["1366",1549,1,0,0,1,-0.45,-4.35,1,"tete"]],[22,["1366",1549,1,0,0,1,-0.45,-4.3,1,"tete"]],[23,["1366",1549,1,0,0,1,-0.45,-4.25,1,"tete"]],[24,["1366",1549,1,0,0,1,-0.45,-4.15,1,"tete"]],[25,["1366",1549,1,0,0,1,-0.45,-4.1,1,"tete"]],[26,["1366",1549,1,0,0,1,-0.45,-4,1,"tete"]],[27,["1366",1549,1,0,0,1,-0.45,-3.95,1,"tete"]],[28,["1366",1549,1,0,0,1,-0.45,-3.9,1,"tete"]],[29,["1366",1549,1,0,0,1,-0.45,-3.8,1,"tete"]],[30,["1366",1549,1,0,0,1,-0.45,-3.75,1,"tete"]],[31,["1366",1549,1,0,0,1,-0.45,-3.65,1,"tete"]],[32,["1366",1549,1,0,0,1,-0.45,-3.6,1,"tete"]],[33,["1366",1549,1,0,0,1,-0.45,-3.55,1,"tete"]],[34,["1366",1549,1,0,0,1,-0.45,-3.45,1,"tete"]],[35,["1366",1549,1,0,0,1,-0.45,-3.4,1,"tete"]],[36,["1366",1549,1,0,0,1,-0.45,-3.35,1,"tete"]],[37,["1366",1549,1,0,0,1,-0.45,-3.25,1,"tete"]],[38,["1366",1549,1,0,0,1,-0.45,-3.2,1,"tete"]],[39,["1366",1549,1,0,0,1,-0.45,-3.1,1,"tete"]],[40,["1366",1549,1,0,0,1,-0.45,-3.05,1,"tete"]]]}],"nom":"FaeriebodyMain"},"1383":{"n":1,"L":[{"c":"fv1383_0"},{"d":3,"k":[[1,["1382",1546,1,0,0,1,-0.1,1.05,1,"m"]]]}],"nom":"FaerieBody"},"1382":{"n":1,"L":[{"c":"fv1382_0"}]},"1379":{"n":3,"L":[{"c":"fv1379_0"},{"d":2,"k":[[3,["1377",1541,1,0,0,1,1.15,-2.8,1,""]]],"c":"fv1379_1"},{"c":"fv1379_2"},{"d":4,"k":[[3,["1377",1542,-1.0,0,0,1.0,-1.35,-2.8,1,""]]]},{"c":"fv1379_3"},{"d":7,"k":[[1,["1372",1536,1,0,0,1,-0.15,-1.3,1,"m"]]]},{"d":9,"k":[[2,["1369",1538,0.60834,0,0,0.60834,-8.35,-1.55,0.75,""]],[3,null]]},{"d":12,"k":[[2,["1369",1539,0.60834,0,0,0.60834,8.25,-1.2,0.75,""]],[3,null]]}],"sc":{"1":[["stop"]]},"nom":"FaerieShoulders"},"1377":{"n":21,"L":[{"c":"fv1377_0"}],"sc":{"21":[["gotoAndPlay",1]]},"nom":"bumdum_fla.armMove_189"},"1372":{"n":1,"L":[{"c":"fv1372_0"}]},"1369":{"n":2,"L":[{"c":"fv1369_0"}],"nom":"partLightBallFlip"},"1366":{"n":1,"L":[{"c":"fv1366_0"},{"d":2,"k":[[1,["1364",1528,1,0,0,1,0,-0.1,1,"kami"]]]},{"c":"fv1366_1"}],"nom":"FaerieHead"},"1364":{"n":1,"L":[{"c":"fv1364_0"}],"sc":{"1":[["stop"]]},"nom":"bumdum_fla.kami_192"},"1388~4d3b18":{"n":1,"L":[{"d":1,"k":[[1,["1387~4d3b18",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~4d3b18":{"n":1,"L":[{"d":1,"k":[[1,["1386~4d3b18",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~4d3b18":{"n":1,"L":[{"c":"fv1386x4d3b18_0"}]},"1388~5bf981":{"n":1,"L":[{"d":1,"k":[[1,["1387~5bf981",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~5bf981":{"n":1,"L":[{"d":1,"k":[[1,["1386~5bf981",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~5bf981":{"n":1,"L":[{"c":"fv1386x5bf981_0"}]},"1388~251b5e":{"n":1,"L":[{"d":1,"k":[[1,["1387~251b5e",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~251b5e":{"n":1,"L":[{"d":1,"k":[[1,["1386~251b5e",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~251b5e":{"n":1,"L":[{"c":"fv1386x251b5e_0"}]},"1388~ba6d45":{"n":1,"L":[{"d":1,"k":[[1,["1387~ba6d45",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~ba6d45":{"n":1,"L":[{"d":1,"k":[[1,["1386~ba6d45",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~ba6d45":{"n":1,"L":[{"c":"fv1386xba6d45_0"}]},"1388~38ba3e":{"n":1,"L":[{"d":1,"k":[[1,["1387~38ba3e",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~38ba3e":{"n":1,"L":[{"d":1,"k":[[1,["1386~38ba3e",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~38ba3e":{"n":1,"L":[{"c":"fv1386x38ba3e_0"}]},"1388~a5cb03":{"n":1,"L":[{"d":1,"k":[[1,["1387~a5cb03",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~a5cb03":{"n":1,"L":[{"d":1,"k":[[1,["1386~a5cb03",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~a5cb03":{"n":1,"L":[{"c":"fv1386xa5cb03_0"}]},"1388~ad63a0":{"n":1,"L":[{"d":1,"k":[[1,["1387~ad63a0",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~ad63a0":{"n":1,"L":[{"d":1,"k":[[1,["1386~ad63a0",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~ad63a0":{"n":1,"L":[{"c":"fv1386xad63a0_0"}]},"1388~992de7":{"n":1,"L":[{"d":1,"k":[[1,["1387~992de7",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~992de7":{"n":1,"L":[{"d":1,"k":[[1,["1386~992de7",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~992de7":{"n":1,"L":[{"c":"fv1386x992de7_0"}]},"1388~c42e6c":{"n":1,"L":[{"d":1,"k":[[1,["1387~c42e6c",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~c42e6c":{"n":1,"L":[{"d":1,"k":[[1,["1386~c42e6c",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~c42e6c":{"n":1,"L":[{"c":"fv1386xc42e6c_0"}]},"1388~1b8be8":{"n":1,"L":[{"d":1,"k":[[1,["1387~1b8be8",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~1b8be8":{"n":1,"L":[{"d":1,"k":[[1,["1386~1b8be8",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~1b8be8":{"n":1,"L":[{"c":"fv1386x1b8be8_0"}]},"1388~390576":{"n":1,"L":[{"d":1,"k":[[1,["1387~390576",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~390576":{"n":1,"L":[{"d":1,"k":[[1,["1386~390576",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~390576":{"n":1,"L":[{"c":"fv1386x390576_0"}]},"1388~3be576":{"n":1,"L":[{"d":1,"k":[[1,["1387~3be576",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~3be576":{"n":1,"L":[{"d":1,"k":[[1,["1386~3be576",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~3be576":{"n":1,"L":[{"c":"fv1386x3be576_0"}]},"1388~62459a":{"n":1,"L":[{"d":1,"k":[[1,["1387~62459a",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~62459a":{"n":1,"L":[{"d":1,"k":[[1,["1386~62459a",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~62459a":{"n":1,"L":[{"c":"fv1386x62459a_0"}]},"1388~b3f970":{"n":1,"L":[{"d":1,"k":[[1,["1387~b3f970",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~b3f970":{"n":1,"L":[{"d":1,"k":[[1,["1386~b3f970",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~b3f970":{"n":1,"L":[{"c":"fv1386xb3f970_0"}]},"1388~ece743":{"n":1,"L":[{"d":1,"k":[[1,["1387~ece743",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~ece743":{"n":1,"L":[{"d":1,"k":[[1,["1386~ece743",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~ece743":{"n":1,"L":[{"c":"fv1386xece743_0"}]},"1388~88f4a3":{"n":1,"L":[{"d":1,"k":[[1,["1387~88f4a3",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~88f4a3":{"n":1,"L":[{"d":1,"k":[[1,["1386~88f4a3",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~88f4a3":{"n":1,"L":[{"c":"fv1386x88f4a3_0"}]},"1388~e59bf6":{"n":1,"L":[{"d":1,"k":[[1,["1387~e59bf6",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~e59bf6":{"n":1,"L":[{"d":1,"k":[[1,["1386~e59bf6",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~e59bf6":{"n":1,"L":[{"c":"fv1386xe59bf6_0"}]},"1388~94403b":{"n":1,"L":[{"d":1,"k":[[1,["1387~94403b",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~94403b":{"n":1,"L":[{"d":1,"k":[[1,["1386~94403b",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~94403b":{"n":1,"L":[{"c":"fv1386x94403b_0"}]},"1388~008184":{"n":1,"L":[{"d":1,"k":[[1,["1387~008184",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~008184":{"n":1,"L":[{"d":1,"k":[[1,["1386~008184",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~008184":{"n":1,"L":[{"c":"fv1386x008184_0"}]},"1388~14dacb":{"n":1,"L":[{"d":1,"k":[[1,["1387~14dacb",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~14dacb":{"n":1,"L":[{"d":1,"k":[[1,["1386~14dacb",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~14dacb":{"n":1,"L":[{"c":"fv1386x14dacb_0"}]},"1388~832f40":{"n":1,"L":[{"d":1,"k":[[1,["1387~832f40",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~832f40":{"n":1,"L":[{"d":1,"k":[[1,["1386~832f40",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~832f40":{"n":1,"L":[{"c":"fv1386x832f40_0"}]},"1388~f50b70":{"n":1,"L":[{"d":1,"k":[[1,["1387~f50b70",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~f50b70":{"n":1,"L":[{"d":1,"k":[[1,["1386~f50b70",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~f50b70":{"n":1,"L":[{"c":"fv1386xf50b70_0"}]},"1388~ca55b9":{"n":1,"L":[{"d":1,"k":[[1,["1387~ca55b9",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~ca55b9":{"n":1,"L":[{"d":1,"k":[[1,["1386~ca55b9",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~ca55b9":{"n":1,"L":[{"c":"fv1386xca55b9_0"}]},"1388~39b42c":{"n":1,"L":[{"d":1,"k":[[1,["1387~39b42c",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~39b42c":{"n":1,"L":[{"d":1,"k":[[1,["1386~39b42c",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~39b42c":{"n":1,"L":[{"c":"fv1386x39b42c_0"}]},"1388~c15bc0":{"n":1,"L":[{"d":1,"k":[[1,["1387~c15bc0",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~c15bc0":{"n":1,"L":[{"d":1,"k":[[1,["1386~c15bc0",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~c15bc0":{"n":1,"L":[{"c":"fv1386xc15bc0_0"}]},"1388~2db224":{"n":1,"L":[{"d":1,"k":[[1,["1387~2db224",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~2db224":{"n":1,"L":[{"d":1,"k":[[1,["1386~2db224",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~2db224":{"n":1,"L":[{"c":"fv1386x2db224_0"}]},"1388~250f65":{"n":1,"L":[{"d":1,"k":[[1,["1387~250f65",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~250f65":{"n":1,"L":[{"d":1,"k":[[1,["1386~250f65",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~250f65":{"n":1,"L":[{"c":"fv1386x250f65_0"}]},"1388~500afd":{"n":1,"L":[{"d":1,"k":[[1,["1387~500afd",1552,1,0,0,1,0.25,0,1,"w"]]]}],"nom":"FaerieWing"},"1387~500afd":{"n":1,"L":[{"d":1,"k":[[1,["1386~500afd",1551,1,0,0,1,0,0,1,"w"]]]}],"nom":"FaerieWingGFX"},"1386~500afd":{"n":1,"L":[{"c":"fv1386x500afd_0"}]},"1361":{"n":1,"L":[{"d":1,"k":[[1,["1358",1525,1,0,0,1,0,0,1,"smc"]]]}],"nom":"pixiz_caps"},"1358":{"n":1,"L":[{"c":"fv1358_0"}]},"1356":{"n":49,"L":[{"c":"fv1356_0"}],"sc":{"49":[]},"nom":"fx_jetpart"},"1313":{"n":9,"L":[{"c":"fv1313_0"}],"sc":{"9":[["stop"],["stop"]]},"nom":"fx_onde"},"1310":{"n":12,"L":[],"sc":{"1":[],"12":[["removeChild"],["stop"]]},"nom":"pixiz_blink"},"1308":{"n":16,"L":[{"d":1,"k":[[1,["1307",1473,0.09616,0,0,0.09616,0,0,1,""]],[2,["1307",1473,0.42152,0,0,0.42152,0,0,1,""]],[3,["1307",1473,0.67462,0,0,0.67462,0,0,1,""]],[4,["1307",1473,0.85538,0,0,0.85538,0,0,1,""]],[5,["1307",1473,0.96384,0,0,0.96384,0,0,1,""]],[6,["1307",1473,1,0,0,1,0,0,1,""]],[7,["1307",1473,1,0,0,1,0,0,0.9883,""]],[8,["1307",1473,1,0,0,1,0,0,0.9609,""]],[9,["1307",1473,1,0,0,1,0,0,0.9102,""]],[10,["1307",1473,1,0,0,1,0,0,0.8398,""]],[11,["1307",1473,1,0,0,1,0,0,0.75,""]],[12,["1307",1473,1,0,0,1,0,0,0.6406,""]],[13,["1307",1473,1,0,0,1,0,0,0.5117,""]],[14,["1307",1473,1,0,0,1,0,0,0.3594,""]],[15,["1307",1473,1,0,0,1,0,0,0.1914,""]],[16,["1307",1473,1,0,0,1,0,0,0.0,""]]]}],"sc":{"16":[]},"nom":"pixiz_vanish"},"1307":{"n":2,"L":[{"c":"fv1307_0"}]},"1290":{"n":1,"L":[{"c":"fv1290_0"}],"nom":"tree_bg"},"1288":{"n":81,"L":[{"c":"fv1288_0"},{"d":14,"k":[[1,["1283",1456,0.58318,0,0,0.58318,13.45,-25.35,1,"bras"]],[2,["1283",1456,0.58388,0,0,0.58318,13.5,-25.35,1,"bras"]],[3,["1283",1456,0.58459,0,0,0.58318,13.55,-25.35,1,"bras"]],[4,["1283",1456,0.5853,0,0,0.58318,13.55,-25.35,1,"bras"]],[5,["1283",1456,0.586,0,0,0.58318,13.55,-25.35,1,"bras"]],[6,["1283",1456,0.5867,0,0,0.58318,13.65,-25.35,1,"bras"]],[7,["1283",1456,0.5874,0,0,0.58318,13.6,-25.35,1,"bras"]],[8,["1283",1456,0.58812,0,0,0.58318,13.65,-25.35,1,"bras"]],[9,["1283",1456,0.58882,0,0,0.58318,13.7,-25.35,1,"bras"]],[10,["1283",1456,0.58952,0,0,0.58318,13.7,-25.35,1,"bras"]],[11,["1283",1456,0.59024,0,0,0.58318,13.75,-25.35,1,"bras"]],[12,["1283",1456,0.59094,0,0,0.58318,13.8,-25.35,1,"bras"]],[13,["1283",1456,0.59164,0,0,0.58318,13.8,-25.35,1,"bras"]],[14,["1283",1456,0.59235,0,0,0.58318,13.8,-25.35,1,"bras"]],[15,["1283",1456,0.59306,0,0,0.58318,13.9,-25.35,1,"bras"]],[16,["1283",1456,0.59377,0,0,0.58318,13.85,-25.35,1,"bras"]],[17,["1283",1456,0.59447,0,0,0.58318,13.9,-25.35,1,"bras"]],[18,["1283",1456,0.59517,0,0,0.58318,13.95,-25.35,1,"bras"]],[19,["1283",1456,0.59587,0,0,0.58318,13.95,-25.35,1,"bras"]],[20,["1283",1456,0.59659,0,0,0.58318,13.95,-25.35,1,"bras"]],[21,["1283",1456,0.59729,0,0,0.58318,14.05,-25.35,1,"bras"]],[22,["1283",1456,0.59799,0,0,0.58318,14.05,-25.35,1,"bras"]],[23,["1283",1456,0.59871,0,0,0.58318,14.05,-25.35,1,"bras"]],[24,["1283",1456,0.59941,0,0,0.58318,14.1,-25.35,1,"bras"]],[25,["1283",1456,0.60011,0,0,0.58318,14.1,-25.35,1,"bras"]],[26,["1283",1456,0.60081,0,0,0.58318,14.15,-25.35,1,"bras"]],[27,["1283",1456,0.60152,0,0,0.58318,14.15,-25.35,1,"bras"]],[28,["1283",1456,0.60223,0,0,0.58318,14.2,-25.35,1,"bras"]],[29,["1283",1456,0.60294,0,0,0.58318,14.2,-25.35,1,"bras"]],[30,["1283",1456,0.60364,0,0,0.58318,14.25,-25.35,1,"bras"]],[31,["1283",1456,0.60435,0,0,0.58318,14.3,-25.35,1,"bras"]],[32,["1283",1456,0.60506,0,0,0.58318,14.3,-25.35,1,"bras"]],[33,["1283",1456,0.60576,0,0,0.58318,14.35,-25.35,1,"bras"]],[34,["1283",1456,0.60646,0,0,0.58318,14.35,-25.35,1,"bras"]],[35,["1283",1456,0.60718,0,0,0.58318,14.4,-25.35,1,"bras"]],[36,["1283",1456,0.60788,0,0,0.58318,14.4,-25.35,1,"bras"]],[37,["1283",1456,0.60858,0,0,0.58318,14.45,-25.35,1,"bras"]],[38,["1283",1456,0.60928,0,0,0.58318,14.45,-25.35,1,"bras"]],[39,["1283",1456,0.60999,0,0,0.58318,14.5,-25.35,1,"bras"]],[40,["1283",1456,0.6107,0,0,0.58318,14.5,-25.35,1,"bras"]],[41,["1283",1456,0.6114,0,0,0.58318,14.55,-25.35,1,"bras"]],[42,["1283",1456,0.6107,0,0,0.58318,14.5,-25.35,1,"bras"]],[43,["1283",1456,0.60999,0,0,0.58318,14.5,-25.35,1,"bras"]],[44,["1283",1456,0.60928,0,0,0.58318,14.45,-25.35,1,"bras"]],[45,["1283",1456,0.60858,0,0,0.58318,14.45,-25.35,1,"bras"]],[46,["1283",1456,0.60788,0,0,0.58318,14.4,-25.35,1,"bras"]],[47,["1283",1456,0.60718,0,0,0.58318,14.4,-25.35,1,"bras"]],[48,["1283",1456,0.60646,0,0,0.58318,14.35,-25.35,1,"bras"]],[49,["1283",1456,0.60576,0,0,0.58318,14.35,-25.35,1,"bras"]],[50,["1283",1456,0.60506,0,0,0.58318,14.3,-25.35,1,"bras"]],[51,["1283",1456,0.60435,0,0,0.58318,14.3,-25.35,1,"bras"]],[52,["1283",1456,0.60364,0,0,0.58318,14.25,-25.35,1,"bras"]],[53,["1283",1456,0.60294,0,0,0.58318,14.2,-25.35,1,"bras"]],[54,["1283",1456,0.60223,0,0,0.58318,14.2,-25.35,1,"bras"]],[55,["1283",1456,0.60152,0,0,0.58318,14.15,-25.35,1,"bras"]],[56,["1283",1456,0.60081,0,0,0.58318,14.15,-25.35,1,"bras"]],[57,["1283",1456,0.60011,0,0,0.58318,14.1,-25.35,1,"bras"]],[58,["1283",1456,0.59941,0,0,0.58318,14.1,-25.35,1,"bras"]],[59,["1283",1456,0.59871,0,0,0.58318,14.05,-25.35,1,"bras"]],[60,["1283",1456,0.59799,0,0,0.58318,14.05,-25.35,1,"bras"]],[61,["1283",1456,0.59729,0,0,0.58318,14,-25.35,1,"bras"]],[62,["1283",1456,0.59659,0,0,0.58318,13.95,-25.35,1,"bras"]],[63,["1283",1456,0.59587,0,0,0.58318,13.95,-25.35,1,"bras"]],[64,["1283",1456,0.59517,0,0,0.58318,13.9,-25.35,1,"bras"]],[65,["1283",1456,0.59447,0,0,0.58318,13.9,-25.35,1,"bras"]],[66,["1283",1456,0.59377,0,0,0.58318,13.85,-25.35,1,"bras"]],[67,["1283",1456,0.59306,0,0,0.58318,13.85,-25.35,1,"bras"]],[68,["1283",1456,0.59235,0,0,0.58318,13.8,-25.35,1,"bras"]],[69,["1283",1456,0.59164,0,0,0.58318,13.8,-25.35,1,"bras"]],[70,["1283",1456,0.59094,0,0,0.58318,13.75,-25.35,1,"bras"]],[71,["1283",1456,0.59024,0,0,0.58318,13.75,-25.35,1,"bras"]],[72,["1283",1456,0.58952,0,0,0.58318,13.7,-25.35,1,"bras"]],[73,["1283",1456,0.58882,0,0,0.58318,13.65,-25.35,1,"bras"]],[74,["1283",1456,0.58812,0,0,0.58318,13.65,-25.35,1,"bras"]],[75,["1283",1456,0.5874,0,0,0.58318,13.6,-25.35,1,"bras"]],[76,["1283",1456,0.5867,0,0,0.58318,13.6,-25.35,1,"bras"]],[77,["1283",1456,0.586,0,0,0.58318,13.55,-25.35,1,"bras"]],[78,["1283",1456,0.5853,0,0,0.58318,13.55,-25.35,1,"bras"]],[79,["1283",1456,0.58459,0,0,0.58318,13.5,-25.35,1,"bras"]],[80,["1283",1456,0.58388,0,0,0.58318,13.5,-25.35,1,"bras"]],[81,["1283",1456,0.58318,0,0,0.58318,13.45,-25.35,1,"bras"]]]},{"d":16,"k":[[1,["1285",1457,0.58109,0,0,0.58588,-1.75,-27.5,1,"main"]],[2,["1285",1457,0.58113,0,0,0.58582,-1.75,-27.5,1,"main"]],[3,["1285",1457,0.58119,0,0,0.58574,-1.75,-27.5,1,"main"]],[4,["1285",1457,0.58124,0,0,0.58568,-1.75,-27.5,1,"main"]],[5,["1285",1457,0.5813,0,0,0.5856,-1.75,-27.5,1,"main"]],[6,["1285",1457,0.58134,0,0,0.58554,-1.75,-27.5,1,"main"]],[7,["1285",1457,0.58141,0,0,0.58546,-1.75,-27.5,1,"main"]],[8,["1285",1457,0.58145,0,0,0.5854,-1.75,-27.5,1,"main"]],[9,["1285",1457,0.5815,0,0,0.58534,-1.75,-27.45,1,"main"]],[10,["1285",1457,0.58156,0,0,0.58527,-1.75,-27.45,1,"main"]],[11,["1285",1457,0.5816,0,0,0.58521,-1.75,-27.45,1,"main"]],[12,["1285",1457,0.58167,0,0,0.58513,-1.75,-27.5,1,"main"]],[13,["1285",1457,0.58171,0,0,0.58507,-1.75,-27.5,1,"main"]],[14,["1285",1457,0.58177,0,0,0.58499,-1.75,-27.5,1,"main"]],[15,["1285",1457,0.58182,0,0,0.58493,-1.75,-27.5,1,"main"]],[16,["1285",1457,0.58186,0,0,0.58487,-1.75,-27.5,1,"main"]],[17,["1285",1457,0.58192,0,0,0.58479,-1.75,-27.5,1,"main"]],[18,["1285",1457,0.58197,0,0,0.58473,-1.75,-27.5,1,"main"]],[19,["1285",1457,0.58203,0,0,0.58466,-1.75,-27.5,1,"main"]],[20,["1285",1457,0.58208,0,0,0.58459,-1.75,-27.5,1,"main"]],[21,["1285",1457,0.58214,0,0,0.58453,-1.75,-27.5,1,"main"]],[22,["1285",1457,0.58218,0,0,0.58446,-1.75,-27.5,1,"main"]],[23,["1285",1457,0.58223,0,0,0.5844,-1.75,-27.5,1,"main"]],[24,["1285",1457,0.58229,0,0,0.58432,-1.75,-27.5,1,"main"]],[25,["1285",1457,0.58234,0,0,0.58426,-1.75,-27.45,1,"main"]],[26,["1285",1457,0.5824,0,0,0.58418,-1.75,-27.45,1,"main"]],[27,["1285",1457,0.58244,0,0,0.58412,-1.75,-27.5,1,"main"]],[28,["1285",1457,0.58249,0,0,0.58406,-1.75,-27.5,1,"main"]],[29,["1285",1457,0.58255,0,0,0.58398,-1.75,-27.5,1,"main"]],[30,["1285",1457,0.5826,0,0,0.58392,-1.75,-27.5,1,"main"]],[31,["1285",1457,0.58266,0,0,0.58385,-1.75,-27.5,1,"main"]],[32,["1285",1457,0.5827,0,0,0.58379,-1.75,-27.5,1,"main"]],[33,["1285",1457,0.58276,0,0,0.58371,-1.75,-27.5,1,"main"]],[34,["1285",1457,0.58281,0,0,0.58365,-1.75,-27.5,1,"main"]],[35,["1285",1457,0.58286,0,0,0.58359,-1.75,-27.5,1,"main"]],[36,["1285",1457,0.58292,0,0,0.58351,-1.75,-27.5,1,"main"]],[37,["1285",1457,0.58296,0,0,0.58345,-1.75,-27.5,1,"main"]],[38,["1285",1457,0.58302,0,0,0.58337,-1.75,-27.5,1,"main"]],[39,["1285",1457,0.58307,0,0,0.58331,-1.75,-27.5,1,"main"]],[40,["1285",1457,0.58313,0,0,0.58324,-1.75,-27.5,1,"main"]],[41,["1285",1457,0.58318,0,0,0.58318,-1.75,-27.5,1,"main"]]]},{"d":18,"k":[[1,["1287",1458,0.58318,0,0,0.58318,10.35,-32.5,1,"tete"]],[2,["1287",1458,0.58318,0,0,0.58318,10.4,-32.5,1,"tete"]],[3,["1287",1458,0.58318,0,0,0.58318,10.45,-32.5,1,"tete"]],[4,["1287",1458,0.58318,0,0,0.58318,10.5,-32.5,1,"tete"]],[5,["1287",1458,0.58318,0,0,0.58318,10.55,-32.5,1,"tete"]],[6,["1287",1458,0.58318,0,0,0.58318,10.6,-32.55,1,"tete"]],[7,["1287",1458,0.58318,0,0,0.58318,10.65,-32.55,1,"tete"]],[8,["1287",1458,0.58318,0,0,0.58318,10.7,-32.55,1,"tete"]],[9,["1287",1458,0.58318,0,0,0.58318,10.75,-32.55,1,"tete"]],[10,["1287",1458,0.58318,0,0,0.58318,10.8,-32.55,1,"tete"]],[11,["1287",1458,0.58318,0,0,0.58318,10.85,-32.55,1,"tete"]],[12,["1287",1458,0.58318,0,0,0.58318,10.9,-32.55,1,"tete"]],[13,["1287",1458,0.58318,0,0,0.58318,10.95,-32.55,1,"tete"]],[14,["1287",1458,0.58318,0,0,0.58318,11,-32.55,1,"tete"]],[15,["1287",1458,0.58318,0,0,0.58318,11.05,-32.55,1,"tete"]],[16,["1287",1458,0.58318,0,0,0.58318,11.1,-32.6,1,"tete"]],[17,["1287",1458,0.58318,0,0,0.58318,11.15,-32.6,1,"tete"]],[18,["1287",1458,0.58318,0,0,0.58318,11.2,-32.6,1,"tete"]],[19,["1287",1458,0.58318,0,0,0.58318,11.25,-32.6,1,"tete"]],[20,["1287",1458,0.58318,0,0,0.58318,11.3,-32.6,1,"tete"]],[21,["1287",1458,0.58318,0,0,0.58318,11.35,-32.6,1,"tete"]],[22,["1287",1458,0.58318,0,0,0.58318,11.45,-32.6,1,"tete"]],[23,["1287",1458,0.58318,0,0,0.58318,11.5,-32.6,1,"tete"]],[24,["1287",1458,0.58318,0,0,0.58318,11.55,-32.6,1,"tete"]],[25,["1287",1458,0.58318,0,0,0.58318,11.6,-32.6,1,"tete"]],[26,["1287",1458,0.58318,0,0,0.58318,11.65,-32.65,1,"tete"]],[27,["1287",1458,0.58318,0,0,0.58318,11.7,-32.65,1,"tete"]],[28,["1287",1458,0.58318,0,0,0.58318,11.75,-32.65,1,"tete"]],[29,["1287",1458,0.58318,0,0,0.58318,11.8,-32.65,1,"tete"]],[30,["1287",1458,0.58318,0,0,0.58318,11.85,-32.65,1,"tete"]],[31,["1287",1458,0.58318,0,0,0.58318,11.9,-32.65,1,"tete"]],[32,["1287",1458,0.58318,0,0,0.58318,11.95,-32.65,1,"tete"]],[33,["1287",1458,0.58318,0,0,0.58318,12,-32.65,1,"tete"]],[34,["1287",1458,0.58318,0,0,0.58318,12.05,-32.65,1,"tete"]],[35,["1287",1458,0.58318,0,0,0.58318,12.1,-32.65,1,"tete"]],[36,["1287",1458,0.58318,0,0,0.58318,12.15,-32.7,1,"tete"]],[37,["1287",1458,0.58318,0,0,0.58318,12.2,-32.7,1,"tete"]],[38,["1287",1458,0.58318,0,0,0.58318,12.25,-32.7,1,"tete"]],[39,["1287",1458,0.58318,0,0,0.58318,12.3,-32.7,1,"tete"]],[40,["1287",1458,0.58318,0,0,0.58318,12.35,-32.7,1,"tete"]],[41,["1287",1458,0.58318,0,0,0.58318,12.4,-32.7,1,"tete"]],[42,["1287",1458,0.58318,0,0,0.58318,12.35,-32.7,1,"tete"]],[43,["1287",1458,0.58318,0,0,0.58318,12.3,-32.7,1,"tete"]],[44,["1287",1458,0.58318,0,0,0.58318,12.25,-32.7,1,"tete"]],[45,["1287",1458,0.58318,0,0,0.58318,12.2,-32.7,1,"tete"]],[46,["1287",1458,0.58318,0,0,0.58318,12.15,-32.65,1,"tete"]],[47,["1287",1458,0.58318,0,0,0.58318,12.1,-32.65,1,"tete"]],[48,["1287",1458,0.58318,0,0,0.58318,12.05,-32.65,1,"tete"]],[49,["1287",1458,0.58318,0,0,0.58318,12,-32.65,1,"tete"]],[50,["1287",1458,0.58318,0,0,0.58318,11.95,-32.65,1,"tete"]],[51,["1287",1458,0.58318,0,0,0.58318,11.9,-32.65,1,"tete"]],[52,["1287",1458,0.58318,0,0,0.58318,11.85,-32.65,1,"tete"]],[53,["1287",1458,0.58318,0,0,0.58318,11.8,-32.65,1,"tete"]],[54,["1287",1458,0.58318,0,0,0.58318,11.75,-32.65,1,"tete"]],[55,["1287",1458,0.58318,0,0,0.58318,11.7,-32.65,1,"tete"]],[56,["1287",1458,0.58318,0,0,0.58318,11.65,-32.6,1,"tete"]],[57,["1287",1458,0.58318,0,0,0.58318,11.6,-32.6,1,"tete"]],[58,["1287",1458,0.58318,0,0,0.58318,11.55,-32.6,1,"tete"]],[59,["1287",1458,0.58318,0,0,0.58318,11.5,-32.6,1,"tete"]],[60,["1287",1458,0.58318,0,0,0.58318,11.45,-32.6,1,"tete"]],[61,["1287",1458,0.58318,0,0,0.58318,11.4,-32.6,1,"tete"]],[62,["1287",1458,0.58318,0,0,0.58318,11.3,-32.6,1,"tete"]],[63,["1287",1458,0.58318,0,0,0.58318,11.25,-32.6,1,"tete"]],[64,["1287",1458,0.58318,0,0,0.58318,11.2,-32.6,1,"tete"]],[65,["1287",1458,0.58318,0,0,0.58318,11.15,-32.6,1,"tete"]],[66,["1287",1458,0.58318,0,0,0.58318,11.1,-32.55,1,"tete"]],[67,["1287",1458,0.58318,0,0,0.58318,11.05,-32.55,1,"tete"]],[68,["1287",1458,0.58318,0,0,0.58318,11,-32.55,1,"tete"]],[69,["1287",1458,0.58318,0,0,0.58318,10.95,-32.55,1,"tete"]],[70,["1287",1458,0.58318,0,0,0.58318,10.9,-32.55,1,"tete"]],[71,["1287",1458,0.58318,0,0,0.58318,10.85,-32.55,1,"tete"]],[72,["1287",1458,0.58318,0,0,0.58318,10.8,-32.55,1,"tete"]],[73,["1287",1458,0.58318,0,0,0.58318,10.75,-32.55,1,"tete"]],[74,["1287",1458,0.58318,0,0,0.58318,10.7,-32.55,1,"tete"]],[75,["1287",1458,0.58318,0,0,0.58318,10.65,-32.55,1,"tete"]],[76,["1287",1458,0.58318,0,0,0.58318,10.6,-32.5,1,"tete"]],[77,["1287",1458,0.58318,0,0,0.58318,10.55,-32.5,1,"tete"]],[78,["1287",1458,0.58318,0,0,0.58318,10.5,-32.5,1,"tete"]],[79,["1287",1458,0.58318,0,0,0.58318,10.45,-32.5,1,"tete"]],[80,["1287",1458,0.58318,0,0,0.58318,10.4,-32.5,1,"tete"]],[81,["1287",1458,0.58318,0,0,0.58318,10.35,-32.5,1,"tete"]]]}],"nom":"mcTreeHero"},"1283":{"n":1,"L":[{"c":"fv1283_0"}]},"1285":{"n":1,"L":[{"c":"fv1285_0"}]},"1287":{"n":1,"L":[{"c":"fv1287_0"}]},"1269":{"n":1,"L":[{"c":"fv1269_0"}],"nom":"mcTreeTree"},"1267":{"n":1,"L":[{"c":"fv1267_0"}],"nom":"mcTreeShade"},"1265":{"n":16,"L":[{"c":"fv1265_0"}],"nom":"mcTreeHeroAngry"},"1259":{"n":1,"L":[{"c":"fv1259_0"}],"nom":"mcTreeHerb"},"1257":{"n":1,"L":[{"d":1,"k":[[1,["1255",1430,1.66672,0,0,1.99356,200,200,1,"smc"]]]},{"c":"fv1257_0"}],"nom":"shakeTree_bg"},"1255":{"n":25,"L":[{"c":"fv1255_0"},{"c":"fv1255_1","mk":1},{"c":"fv1255_2","mq":1}],"sc":{"25":[["gotoAndPlay",2]],"1":[["stop"]]},"nom":"bumdum_fla.sky_231"},"1249":{"n":1,"L":[{"c":"fv1249_0"}],"nom":"mcShakeTronc"},"1247":{"n":1,"L":[{"c":"fv1247_0"}],"nom":"mcShakeTreeTop"},"1245":{"n":2,"L":[{"c":"fv1245_0"}],"sc":{"1":[["stop"]]},"nom":"mcShakeApple"},"1242":{"n":1,"L":[{"c":"fv1242_0"}],"nom":"mcShakeHerb"},"1232":{"n":1,"L":[{"c":"fv1232_0"}],"nom":"sheep_bg"},"1230":{"n":59,"L":[{"c":"fv1230_0"},{"d":2,"k":[[1,["1222",1400,-1.0,0,0,1.0,4.75,-0.35,1,"p2"]],[2,["1222",1400,-1.0,0,0,1.0,4.8,0.35,1,"p2"]],[3,["1222",1400,-1.0,0,0,1.0,4.9,1,1,"p2"]],[4,["1222",1400,-1.0,0,0,1.0,4.95,1.7,1,"p2"]],[5,["1222",1400,-1.0,0,0,1.0,5.05,2.35,1,"p2"]],[6,["1222",1400,-1.0,0,0,1.0,5.1,3.05,1,"p2"]],[7,["1222",1400,-1.0,0,0,1.0,5.2,3.7,1,"p2"]],[8,["1222",1400,-1.0,0,0,1.0,5.25,4.4,1,"p2"]],[9,["1222",1400,-1.0,0,0,1.0,5.2,4.8,1,"p2"]],[10,["1222",1400,-1.0,0,0,1.0,5.1,5.2,1,"p2"]],[11,["1222",1400,-1.0,0,0,1.0,5.05,5.6,1,"p2"]],[12,["1222",1400,-1.0,0,0,1.0,4.95,5.95,1,"p2"]],[13,["1222",1400,-1.0,0,0,1.0,4.9,6.35,1,"p2"]],[14,["1222",1400,-1.0,0,0,1.0,4.8,6.75,1,"p2"]],[15,["1222",1400,-1.0,0,0,1.0,4.75,7.15,1,"p2"]],[17,["1222",1400,-1.0,0,0,1.0,4.05,7.15,1,"p2"]],[18,["1222",1400,-1.0,0,0,1.0,3.4,7.15,1,"p2"]],[19,["1222",1400,-1.0,0,0,1.0,2.7,7.15,1,"p2"]],[20,["1222",1400,-1.0,0,0,1.0,2.05,7.15,1,"p2"]],[21,["1222",1400,-1.0,0,0,1.0,1.35,7.15,1,"p2"]],[22,["1222",1400,-1.0,0,0,1.0,0.7,7.15,1,"p2"]],[23,["1222",1400,-1.0,0,0,1.0,0,7.15,1,"p2"]],[24,["1222",1400,-1.0,0,0,1.0,-0.7,7.15,1,"p2"]],[25,["1222",1400,-1.0,0,0,1.0,-1.35,7.15,1,"p2"]],[26,["1222",1400,-1.0,0,0,1.0,-2.05,7.15,1,"p2"]],[27,["1222",1400,-1.0,0,0,1.0,-2.7,7.15,1,"p2"]],[28,["1222",1400,-1.0,0,0,1.0,-3.4,7.15,1,"p2"]],[29,["1222",1400,-1.0,0,0,1.0,-4.05,7.15,1,"p2"]],[30,["1222",1400,-1.0,0,0,1.0,-4.75,7.15,1,"p2"]],[31,["1222",1400,1,0,0,1,4.05,7.15,1,"p2"]],[32,["1222",1400,1,0,0,1,3.4,7.15,1,"p2"]],[33,["1222",1400,1,0,0,1,2.7,7.15,1,"p2"]],[34,["1222",1400,1,0,0,1,2.05,7.15,1,"p2"]],[35,["1222",1400,1,0,0,1,1.35,7.15,1,"p2"]],[36,["1222",1400,1,0,0,1,0.7,7.15,1,"p2"]],[37,["1222",1400,1,0,0,1,0,7.15,1,"p2"]],[38,["1222",1400,1,0,0,1,-0.7,7.15,1,"p2"]],[39,["1222",1400,1,0,0,1,-1.35,7.15,1,"p2"]],[40,["1222",1400,1,0,0,1,-2.05,7.15,1,"p2"]],[41,["1222",1400,1,0,0,1,-2.7,7.15,1,"p2"]],[42,["1222",1400,1,0,0,1,-3.4,7.15,1,"p2"]],[43,["1222",1400,1,0,0,1,-4.05,7.15,1,"p2"]],[44,["1222",1400,1,0,0,1,-4.75,7.15,1,"p2"]],[46,["1222",1400,1,0,0,1,-4.8,6.75,1,"p2"]],[47,["1222",1400,1,0,0,1,-4.9,6.35,1,"p2"]],[48,["1222",1400,1,0,0,1,-4.95,5.95,1,"p2"]],[49,["1222",1400,1,0,0,1,-5.05,5.6,1,"p2"]],[50,["1222",1400,1,0,0,1,-5.1,5.2,1,"p2"]],[51,["1222",1400,1,0,0,1,-5.2,4.8,1,"p2"]],[52,["1222",1400,1,0,0,1,-5.25,4.4,1,"p2"]],[53,["1222",1400,1,0,0,1,-5.2,3.7,1,"p2"]],[54,["1222",1400,1,0,0,1,-5.1,3.05,1,"p2"]],[55,["1222",1400,1,0,0,1,-5.05,2.35,1,"p2"]],[56,["1222",1400,1,0,0,1,-4.95,1.7,1,"p2"]],[57,["1222",1400,1,0,0,1,-4.9,1,1,"p2"]],[58,["1222",1400,1,0,0,1,-4.8,0.35,1,"p2"]],[59,["1222",1400,1,0,0,1,-4.75,-0.35,1,"p2"]]]},{"d":4,"k":[[1,["1222",1401,-1.0,0,0,1.0,-4.85,-0.35,1,"p3"]],[2,["1222",1401,-1.0,0,0,1.0,-4.15,-0.35,1,"p3"]],[3,["1222",1401,-1.0,0,0,1.0,-3.5,-0.35,1,"p3"]],[4,["1222",1401,-1.0,0,0,1.0,-2.8,-0.35,1,"p3"]],[5,["1222",1401,-1.0,0,0,1.0,-2.15,-0.35,1,"p3"]],[6,["1222",1401,-1.0,0,0,1.0,-1.45,-0.35,1,"p3"]],[7,["1222",1401,-1.0,0,0,1.0,-0.8,-0.35,1,"p3"]],[8,["1222",1401,-1.0,0,0,1.0,-0.1,-0.35,1,"p3"]],[9,["1222",1401,-1.0,0,0,1.0,0.6,-0.35,1,"p3"]],[10,["1222",1401,-1.0,0,0,1.0,1.25,-0.35,1,"p3"]],[11,["1222",1401,-1.0,0,0,1.0,1.95,-0.35,1,"p3"]],[12,["1222",1401,-1.0,0,0,1.0,2.6,-0.35,1,"p3"]],[13,["1222",1401,-1.0,0,0,1.0,3.3,-0.35,1,"p3"]],[14,["1222",1401,-1.0,0,0,1.0,3.95,-0.35,1,"p3"]],[15,["1222",1401,-1.0,0,0,1.0,4.65,-0.35,1,"p3"]],[17,["1222",1401,-1.0,0,0,1.0,4.8,0.3,1,"p3"]],[18,["1222",1401,-1.0,0,0,1.0,4.95,1,1,"p3"]],[19,["1222",1401,-1.0,0,0,1.0,5.1,1.65,1,"p3"]],[20,["1222",1401,-1.0,0,0,1.0,5.2,2.35,1,"p3"]],[21,["1222",1401,-1.0,0,0,1.0,5.35,3,1,"p3"]],[22,["1222",1401,-1.0,0,0,1.0,5.5,3.7,1,"p3"]],[23,["1222",1401,-1.0,0,0,1.0,5.65,4.35,1,"p3"]],[24,["1222",1401,-1.0,0,0,1.0,5.5,4.75,1,"p3"]],[25,["1222",1401,-1.0,0,0,1.0,5.4,5.1,1,"p3"]],[26,["1222",1401,-1.0,0,0,1.0,5.25,5.5,1,"p3"]],[27,["1222",1401,-1.0,0,0,1.0,5.1,5.9,1,"p3"]],[28,["1222",1401,-1.0,0,0,1.0,4.95,6.3,1,"p3"]],[29,["1222",1401,-1.0,0,0,1.0,4.85,6.65,1,"p3"]],[30,["1222",1401,-1.0,0,0,1.0,4.7,7.05,1,"p3"]],[31,["1222",1401,1,0,0,1,-4.85,6.65,1,"p3"]],[32,["1222",1401,1,0,0,1,-4.95,6.3,1,"p3"]],[33,["1222",1401,1,0,0,1,-5.1,5.9,1,"p3"]],[34,["1222",1401,1,0,0,1,-5.25,5.5,1,"p3"]],[35,["1222",1401,1,0,0,1,-5.4,5.1,1,"p3"]],[36,["1222",1401,1,0,0,1,-5.5,4.75,1,"p3"]],[37,["1222",1401,1,0,0,1,-5.65,4.35,1,"p3"]],[38,["1222",1401,1,0,0,1,-5.5,3.7,1,"p3"]],[39,["1222",1401,1,0,0,1,-5.35,3,1,"p3"]],[40,["1222",1401,1,0,0,1,-5.2,2.35,1,"p3"]],[41,["1222",1401,1,0,0,1,-5.1,1.65,1,"p3"]],[42,["1222",1401,1,0,0,1,-4.95,1,1,"p3"]],[43,["1222",1401,1,0,0,1,-4.8,0.3,1,"p3"]],[44,["1222",1401,1,0,0,1,-4.65,-0.35,1,"p3"]],[46,["1222",1401,1,0,0,1,-3.95,-0.35,1,"p3"]],[47,["1222",1401,1,0,0,1,-3.3,-0.35,1,"p3"]],[48,["1222",1401,1,0,0,1,-2.6,-0.35,1,"p3"]],[49,["1222",1401,1,0,0,1,-1.95,-0.35,1,"p3"]],[50,["1222",1401,1,0,0,1,-1.25,-0.35,1,"p3"]],[51,["1222",1401,1,0,0,1,-0.6,-0.35,1,"p3"]],[52,["1222",1401,1,0,0,1,0.1,-0.35,1,"p3"]],[53,["1222",1401,1,0,0,1,0.8,-0.35,1,"p3"]],[54,["1222",1401,1,0,0,1,1.45,-0.35,1,"p3"]],[55,["1222",1401,1,0,0,1,2.15,-0.35,1,"p3"]],[56,["1222",1401,1,0,0,1,2.8,-0.35,1,"p3"]],[57,["1222",1401,1,0,0,1,3.5,-0.35,1,"p3"]],[58,["1222",1401,1,0,0,1,4.15,-0.35,1,"p3"]],[59,["1222",1401,1,0,0,1,4.85,-0.35,1,"p3"]]]},{"d":6,"k":[[1,["1222",1402,-1.0,0,0,1.0,4.75,7.15,1,"p0"]],[2,["1222",1402,-1.0,0,0,1.0,4.05,7.15,1,"p0"]],[3,["1222",1402,-1.0,0,0,1.0,3.4,7.15,1,"p0"]],[4,["1222",1402,-1.0,0,0,1.0,2.7,7.15,1,"p0"]],[5,["1222",1402,-1.0,0,0,1.0,2.05,7.15,1,"p0"]],[6,["1222",1402,-1.0,0,0,1.0,1.35,7.15,1,"p0"]],[7,["1222",1402,-1.0,0,0,1.0,0.7,7.15,1,"p0"]],[8,["1222",1402,-1.0,0,0,1.0,0,7.15,1,"p0"]],[9,["1222",1402,-1.0,0,0,1.0,-0.7,7.15,1,"p0"]],[10,["1222",1402,-1.0,0,0,1.0,-1.35,7.15,1,"p0"]],[11,["1222",1402,-1.0,0,0,1.0,-2.05,7.15,1,"p0"]],[12,["1222",1402,-1.0,0,0,1.0,-2.7,7.15,1,"p0"]],[13,["1222",1402,-1.0,0,0,1.0,-3.4,7.15,1,"p0"]],[14,["1222",1402,-1.0,0,0,1.0,-4.05,7.15,1,"p0"]],[15,["1222",1402,-1.0,0,0,1.0,-4.75,7.15,1,"p0"]],[17,["1222",1402,-1.0,0,0,1.0,-4.9,6.85,1,"p0"]],[18,["1222",1402,-1.0,0,0,1.0,-5.05,6.5,1,"p0"]],[19,["1222",1402,-1.0,0,0,1.0,-5.2,6.2,1,"p0"]],[20,["1222",1402,-1.0,0,0,1.0,-5.3,5.85,1,"p0"]],[21,["1222",1402,-1.0,0,0,1.0,-5.45,5.55,1,"p0"]],[22,["1222",1402,-1.0,0,0,1.0,-5.6,5.2,1,"p0"]],[23,["1222",1402,-1.0,0,0,1.0,-5.75,4.9,1,"p0"]],[24,["1222",1402,-1.0,0,0,1.0,-5.6,4.3,1,"p0"]],[25,["1222",1402,-1.0,0,0,1.0,-5.45,3.7,1,"p0"]],[26,["1222",1402,-1.0,0,0,1.0,-5.3,3.1,1,"p0"]],[27,["1222",1402,-1.0,0,0,1.0,-5.2,2.45,1,"p0"]],[28,["1222",1402,-1.0,0,0,1.0,-5.05,1.85,1,"p0"]],[29,["1222",1402,-1.0,0,0,1.0,-4.9,1.25,1,"p0"]],[30,["1222",1402,-1.0,0,0,1.0,-4.75,0.65,1,"p0"]],[31,["1222",1402,1,0,0,1,4.9,1.25,1,"p0"]],[32,["1222",1402,1,0,0,1,5.05,1.85,1,"p0"]],[33,["1222",1402,1,0,0,1,5.2,2.45,1,"p0"]],[34,["1222",1402,1,0,0,1,5.3,3.1,1,"p0"]],[35,["1222",1402,1,0,0,1,5.45,3.7,1,"p0"]],[36,["1222",1402,1,0,0,1,5.6,4.3,1,"p0"]],[37,["1222",1402,1,0,0,1,5.75,4.9,1,"p0"]],[38,["1222",1402,1,0,0,1,5.6,5.2,1,"p0"]],[39,["1222",1402,1,0,0,1,5.45,5.55,1,"p0"]],[40,["1222",1402,1,0,0,1,5.3,5.85,1,"p0"]],[41,["1222",1402,1,0,0,1,5.2,6.2,1,"p0"]],[42,["1222",1402,1,0,0,1,5.05,6.5,1,"p0"]],[43,["1222",1402,1,0,0,1,4.9,6.85,1,"p0"]],[44,["1222",1402,1,0,0,1,4.75,7.15,1,"p0"]],[46,["1222",1402,1,0,0,1,4.05,7.15,1,"p0"]],[47,["1222",1402,1,0,0,1,3.4,7.15,1,"p0"]],[48,["1222",1402,1,0,0,1,2.7,7.15,1,"p0"]],[49,["1222",1402,1,0,0,1,2.05,7.15,1,"p0"]],[50,["1222",1402,1,0,0,1,1.35,7.15,1,"p0"]],[51,["1222",1402,1,0,0,1,0.7,7.15,1,"p0"]],[52,["1222",1402,1,0,0,1,0,7.15,1,"p0"]],[53,["1222",1402,1,0,0,1,-0.7,7.15,1,"p0"]],[54,["1222",1402,1,0,0,1,-1.35,7.15,1,"p0"]],[55,["1222",1402,1,0,0,1,-2.05,7.15,1,"p0"]],[56,["1222",1402,1,0,0,1,-2.7,7.15,1,"p0"]],[57,["1222",1402,1,0,0,1,-3.4,7.15,1,"p0"]],[58,["1222",1402,1,0,0,1,-4.05,7.15,1,"p0"]],[59,["1222",1402,1,0,0,1,-4.75,7.15,1,"p0"]]]},{"d":8,"k":[[1,["1222",1403,-1.0,0,0,1.0,-4.85,7.15,1,"p1"]],[2,["1222",1403,-1.0,0,0,1.0,-4.9,6.8,1,"p1"]],[3,["1222",1403,-1.0,0,0,1.0,-5,6.45,1,"p1"]],[4,["1222",1403,-1.0,0,0,1.0,-5.05,6.1,1,"p1"]],[5,["1222",1403,-1.0,0,0,1.0,-5.15,5.7,1,"p1"]],[6,["1222",1403,-1.0,0,0,1.0,-5.2,5.35,1,"p1"]],[7,["1222",1403,-1.0,0,0,1.0,-5.3,5,1,"p1"]],[8,["1222",1403,-1.0,0,0,1.0,-5.35,4.65,1,"p1"]],[9,["1222",1403,-1.0,0,0,1.0,-5.3,4,1,"p1"]],[10,["1222",1403,-1.0,0,0,1.0,-5.2,3.35,1,"p1"]],[11,["1222",1403,-1.0,0,0,1.0,-5.15,2.7,1,"p1"]],[12,["1222",1403,-1.0,0,0,1.0,-5.05,2.1,1,"p1"]],[13,["1222",1403,-1.0,0,0,1.0,-5,1.45,1,"p1"]],[14,["1222",1403,-1.0,0,0,1.0,-4.9,0.8,1,"p1"]],[15,["1222",1403,-1.0,0,0,1.0,-4.85,0.15,1,"p1"]],[17,["1222",1403,-1.0,0,0,1.0,-4.15,0.15,1,"p1"]],[18,["1222",1403,-1.0,0,0,1.0,-3.5,0.15,1,"p1"]],[19,["1222",1403,-1.0,0,0,1.0,-2.8,0.15,1,"p1"]],[20,["1222",1403,-1.0,0,0,1.0,-2.1,0.15,1,"p1"]],[21,["1222",1403,-1.0,0,0,1.0,-1.4,0.15,1,"p1"]],[22,["1222",1403,-1.0,0,0,1.0,-0.75,0.15,1,"p1"]],[23,["1222",1403,-1.0,0,0,1.0,-0.05,0.15,1,"p1"]],[24,["1222",1403,-1.0,0,0,1.0,0.65,0.15,1,"p1"]],[25,["1222",1403,-1.0,0,0,1.0,1.3,0.15,1,"p1"]],[26,["1222",1403,-1.0,0,0,1.0,2,0.15,1,"p1"]],[27,["1222",1403,-1.0,0,0,1.0,2.7,0.15,1,"p1"]],[28,["1222",1403,-1.0,0,0,1.0,3.4,0.15,1,"p1"]],[29,["1222",1403,-1.0,0,0,1.0,4.05,0.15,1,"p1"]],[30,["1222",1403,-1.0,0,0,1.0,4.75,0.15,1,"p1"]],[31,["1222",1403,1,0,0,1,-4.05,0.15,1,"p1"]],[32,["1222",1403,1,0,0,1,-3.4,0.15,1,"p1"]],[33,["1222",1403,1,0,0,1,-2.7,0.15,1,"p1"]],[34,["1222",1403,1,0,0,1,-2,0.15,1,"p1"]],[35,["1222",1403,1,0,0,1,-1.3,0.15,1,"p1"]],[36,["1222",1403,1,0,0,1,-0.65,0.15,1,"p1"]],[37,["1222",1403,1,0,0,1,0.05,0.15,1,"p1"]],[38,["1222",1403,1,0,0,1,0.75,0.15,1,"p1"]],[39,["1222",1403,1,0,0,1,1.4,0.15,1,"p1"]],[40,["1222",1403,1,0,0,1,2.1,0.15,1,"p1"]],[41,["1222",1403,1,0,0,1,2.8,0.15,1,"p1"]],[42,["1222",1403,1,0,0,1,3.5,0.15,1,"p1"]],[43,["1222",1403,1,0,0,1,4.15,0.15,1,"p1"]],[44,["1222",1403,1,0,0,1,4.85,0.15,1,"p1"]],[46,["1222",1403,1,0,0,1,4.9,0.8,1,"p1"]],[47,["1222",1403,1,0,0,1,5,1.45,1,"p1"]],[48,["1222",1403,1,0,0,1,5.05,2.1,1,"p1"]],[49,["1222",1403,1,0,0,1,5.15,2.7,1,"p1"]],[50,["1222",1403,1,0,0,1,5.2,3.35,1,"p1"]],[51,["1222",1403,1,0,0,1,5.3,4,1,"p1"]],[52,["1222",1403,1,0,0,1,5.35,4.65,1,"p1"]],[53,["1222",1403,1,0,0,1,5.3,5,1,"p1"]],[54,["1222",1403,1,0,0,1,5.2,5.35,1,"p1"]],[55,["1222",1403,1,0,0,1,5.15,5.7,1,"p1"]],[56,["1222",1403,1,0,0,1,5.05,6.1,1,"p1"]],[57,["1222",1403,1,0,0,1,5,6.45,1,"p1"]],[58,["1222",1403,1,0,0,1,4.9,6.8,1,"p1"]],[59,["1222",1403,1,0,0,1,4.85,7.15,1,"p1"]]]},{"d":10,"k":[[1,["1225",1404,-1.0,0,0,1.0,0,0,1,"b"]],[16,["1227",1408,-1.0,0.0,-0.23488,0.87628,-12,0.8,1,"h"]],[17,["1227",1408,-1.0,0.0,-0.21791,0.88672,-11.15,0.15,1,"h"]],[18,["1227",1408,-1.0,0.0,-0.20357,0.89688,-10.25,-0.5,1,"h"]],[19,["1227",1408,-1.0,0.0,-0.18892,0.90685,-9.45,-1.1,1,"h"]],[20,["1227",1408,-1.0,0.0,-0.17099,0.91714,-8.55,-1.7,1,"h"]],[21,["1227",1408,-1.0,0.0,-0.15575,0.92656,-7.7,-2.35,1,"h"]],[22,["1227",1408,-1.0,0.0,-0.14023,0.93571,-6.8,-2.95,1,"h"]],[23,["1227",1408,-1.0,0.0,-0.12448,0.94504,-6,-3.6,1,"h"]],[24,["1227",1408,-1.0,0.0,-0.10526,0.95375,-5.15,-3.65,1,"h"]],[25,["1227",1408,-1.0,0.0,-0.08891,0.96219,-4.35,-3.7,1,"h"]],[26,["1227",1408,-1.0,0.0,-0.0723,0.97034,-3.45,-3.75,1,"h"]],[27,["1227",1408,-1.0,0.0,-0.05222,0.97836,-2.6,-3.9,1,"h"]],[28,["1227",1408,-1.0,0.0,-0.03505,0.98587,-1.75,-3.9,1,"h"]],[29,["1227",1408,-1.0,0.0,-0.01764,0.99306,-0.85,-4,1,"h"]],[30,["1227",1408,-1.0,0,0,0.99998,0,-4,1,"h"]],[31,["1227",1408,1.0,0.0,0.01764,0.99306,0.85,-4,1,"h"]],[32,["1227",1408,1.0,0.0,0.03505,0.98587,1.75,-3.9,1,"h"]],[33,["1227",1408,1.0,0.0,0.05222,0.97836,2.6,-3.9,1,"h"]],[34,["1227",1408,1.0,0.0,0.0723,0.97034,3.45,-3.75,1,"h"]],[35,["1227",1408,1.0,0.0,0.08891,0.96219,4.35,-3.7,1,"h"]],[36,["1227",1408,1.0,0.0,0.10526,0.95375,5.15,-3.65,1,"h"]],[37,["1227",1408,1.0,0.0,0.12448,0.94504,6,-3.6,1,"h"]],[38,["1227",1408,1.0,0.0,0.14023,0.93571,6.8,-2.95,1,"h"]],[39,["1227",1408,1.0,0.0,0.15575,0.92656,7.7,-2.35,1,"h"]],[40,["1227",1408,1.0,0.0,0.17099,0.91714,8.55,-1.7,1,"h"]],[41,["1227",1408,1.0,0.0,0.18892,0.90685,9.45,-1.1,1,"h"]],[42,["1227",1408,1.0,0.0,0.20357,0.89688,10.25,-0.5,1,"h"]],[43,["1227",1408,1.0,0.0,0.21791,0.88672,11.15,0.15,1,"h"]],[44,["1227",1408,1.0,0.0,0.23488,0.87628,12,0.8,1,"h"]],[45,["1225",1411,1,0,0,1,0,0,1,"b"]]]},{"d":12,"k":[[1,["1227",1405,-1.0,0,0,1.0,0,3.8,1,"h"]],[2,["1227",1405,-1.0,0.0,-0.01781,1.00223,-0.8,3.7,1,"h"]],[3,["1227",1405,-1.0,0.0,-0.03569,1.00418,-1.55,3.6,1,"h"]],[4,["1227",1405,-1.0,0.0,-0.05368,1.00577,-2.35,3.45,1,"h"]],[5,["1227",1405,-1.0,0.0,-0.07501,1.00682,-3.15,3.4,1,"h"]],[6,["1227",1405,-1.0,0.0,-0.09311,1.00771,-3.95,3.3,1,"h"]],[7,["1227",1405,-1.0,0.0,-0.11127,1.0083,-4.7,3.2,1,"h"]],[8,["1227",1405,-1.0,0.0,-0.13284,1.00851,-5.5,3.1,1,"h"]],[9,["1227",1405,-1.0,0.0,-0.14838,0.98997,-6.45,2.8,1,"h"]],[10,["1227",1405,-1.0,0.0,-0.16333,0.97163,-7.35,2.5,1,"h"]],[11,["1227",1405,-1.0,0.0,-0.1777,0.95309,-8.3,2.15,1,"h"]],[12,["1227",1405,-1.0,0.0,-0.19452,0.93369,-9.2,1.8,1,"h"]],[13,["1227",1405,-1.0,0.0,-0.20761,0.91472,-10.15,1.45,1,"h"]],[14,["1227",1405,-1.0,0.0,-0.22009,0.8956,-11.05,1.2,1,"h"]],[15,["1227",1405,-1.0,0.0,-0.23488,0.87628,-12,0.8,1,"h"]],[16,null],[45,["1227",1412,1.0,0.0,0.23488,0.87628,12,0.8,1,"h"]],[46,["1227",1412,1.0,0.0,0.22009,0.8956,11.05,1.2,1,"h"]],[47,["1227",1412,1.0,0.0,0.20761,0.91472,10.15,1.45,1,"h"]],[48,["1227",1412,1.0,0.0,0.19452,0.93369,9.2,1.8,1,"h"]],[49,["1227",1412,1.0,0.0,0.1777,0.95309,8.3,2.15,1,"h"]],[50,["1227",1412,1.0,0.0,0.16333,0.97163,7.35,2.5,1,"h"]],[51,["1227",1412,1.0,0.0,0.14838,0.98997,6.45,2.8,1,"h"]],[52,["1227",1412,1.0,0.0,0.13284,1.00851,5.5,3.1,1,"h"]],[53,["1227",1412,1.0,0.0,0.11127,1.0083,4.7,3.2,1,"h"]],[54,["1227",1412,1.0,0.0,0.09311,1.00771,3.95,3.3,1,"h"]],[55,["1227",1412,1.0,0.0,0.07501,1.00682,3.15,3.4,1,"h"]],[56,["1227",1412,1.0,0.0,0.05368,1.00577,2.35,3.45,1,"h"]],[57,["1227",1412,1.0,0.0,0.03569,1.00418,1.55,3.6,1,"h"]],[58,["1227",1412,1.0,0.0,0.01781,1.00223,0.8,3.7,1,"h"]],[59,["1227",1412,1,0,0,1,0,3.8,1,"h"]]],"c":"fv1230_1"},{"c":"fv1230_2"},{"d":16,"k":[[16,["1225",1410,-1.0,0,0,1.0,0,0,1,"b"]],[31,["1225",1410,1,0,0,1,0,0,1,"b"]],[45,null]],"c":"fv1230_3"}],"nom":"mcSheep"},"1222":{"n":1,"L":[{"d":1,"k":[[1,["1221",1394,1,0,0,1,0,0,1,"p"]]]}],"sc":{"1":[]},"nom":"bumdum_fla.patte_243"},"1221":{"n":1,"L":[{"c":"fv1221_0"}]},"1225":{"n":1,"L":[{"d":1,"k":[[1,["1224",1396,1,0,0,1,0,0,1,"b"]]]}]},"1224":{"n":1,"L":[{"c":"fv1224_0"}]},"1227":{"n":1,"L":[{"c":"fv1227_0"}]},"1219":{"n":59,"L":[{"c":"fv1219_0"},{"d":2,"k":[[1,["1199~764096",1365,-1.0,0,0,1.0,2.4,-0.4,1.0,"p2"]],[2,["1199~092add",1365,-1.0,0,0,1.0,2.5,-0.1,1.0,"p2"]],[3,["1199~611d5b",1365,-1.0,0,0,1.0,2.6,0.25,1.0,"p2"]],[4,["1199~d3167b",1365,-1.0,0,0,1.0,2.7,0.55,1.0,"p2"]],[5,["1199~576b50",1365,-1.0,0,0,1.0,2.85,0.9,1.0,"p2"]],[6,["1199~984a6f",1365,-1.0,0,0,1.0,2.95,1.2,1.0,"p2"]],[7,["1199~978f64",1365,-1.0,0,0,1.0,3.05,1.55,1.0,"p2"]],[8,["1199~a9163a",1365,-1.0,0,0,1.0,3.15,1.85,1.0,"p2"]],[9,["1199~1a7a84",1365,-1.0,0,0,1.0,3.25,2.15,1.0,"p2"]],[10,["1199~705f80",1365,-1.0,0,0,1.0,3.35,2.5,1.0,"p2"]],[11,["1199~028057",1365,-1.0,0,0,1.0,3.45,2.8,1.0,"p2"]],[12,["1199~8e8871",1365,-1.0,0,0,1.0,3.6,3.15,1.0,"p2"]],[13,["1199~d0dcd4",1365,-1.0,0,0,1.0,3.7,3.45,1.0,"p2"]],[14,["1199~1a06c9",1365,-1.0,0,0,1.0,3.8,3.8,1.0,"p2"]],[15,["1199~f50b70",1365,-1.0,0,0,1.0,3.9,4.1,1.0,"p2"]],[16,["1199~f50b70",1365,-1.0,0,0,1.0,3.45,4.15,1.0,"p2"]],[17,["1199~f50b70",1365,-1.0,0,0,1.0,3.05,4.15,1.0,"p2"]],[18,["1199~f50b70",1365,-1.0,0,0,1.0,2.6,4.2,1.0,"p2"]],[19,["1199~f50b70",1365,-1.0,0,0,1.0,2.2,4.25,1.0,"p2"]],[20,["1199~f50b70",1365,-1.0,0,0,1.0,1.75,4.25,1.0,"p2"]],[21,["1199~f50b70",1365,-1.0,0,0,1.0,1.35,4.3,1.0,"p2"]],[22,["1199~f50b70",1365,-1.0,0,0,1.0,0.9,4.3,1.0,"p2"]],[23,["1199~f50b70",1365,-1.0,0,0,1.0,0.5,4.35,1.0,"p2"]],[24,["1199~f50b70",1365,-1.0,0,0,1.0,0.1,4.4,1.0,"p2"]],[25,["1199~f50b70",1365,-1.0,0,0,1.0,-0.35,4.4,1.0,"p2"]],[26,["1199~f50b70",1365,-1.0,0,0,1.0,-0.75,4.45,1.0,"p2"]],[27,["1199~f50b70",1365,-1.0,0,0,1.0,-1.2,4.45,1.0,"p2"]],[28,["1199~f50b70",1365,-1.0,0,0,1.0,-1.6,4.5,1.0,"p2"]],[29,["1199~f50b70",1365,-1.0,0,0,1.0,-2.05,4.5,1.0,"p2"]],[30,["1199~f50b70",1365,-1.0,0,0,1.0,-2.45,4.55,1.0,"p2"]],[31,["1199~f50b70",1365,1,0,0,1,2.05,4.5,1.0,"p2"]],[32,["1199~f50b70",1365,1,0,0,1,1.6,4.5,1.0,"p2"]],[33,["1199~f50b70",1365,1,0,0,1,1.2,4.45,1.0,"p2"]],[34,["1199~f50b70",1365,1,0,0,1,0.75,4.45,1.0,"p2"]],[35,["1199~f50b70",1365,1,0,0,1,0.35,4.4,1.0,"p2"]],[36,["1199~f50b70",1365,1,0,0,1,-0.1,4.4,1.0,"p2"]],[37,["1199~f50b70",1365,1,0,0,1,-0.5,4.35,1.0,"p2"]],[38,["1199~f50b70",1365,1,0,0,1,-0.9,4.3,1.0,"p2"]],[39,["1199~f50b70",1365,1,0,0,1,-1.35,4.3,1.0,"p2"]],[40,["1199~f50b70",1365,1,0,0,1,-1.75,4.25,1.0,"p2"]],[41,["1199~f50b70",1365,1,0,0,1,-2.2,4.25,1.0,"p2"]],[42,["1199~f50b70",1365,1,0,0,1,-2.6,4.2,1.0,"p2"]],[43,["1199~f50b70",1365,1,0,0,1,-3.05,4.15,1.0,"p2"]],[44,["1199~f50b70",1365,1,0,0,1,-3.45,4.15,1.0,"p2"]],[45,["1199~f50b70",1365,1,0,0,1,-3.9,4.1,1.0,"p2"]],[46,["1199~1a06c9",1365,1,0,0,1,-3.8,3.8,1.0,"p2"]],[47,["1199~d0dcd4",1365,1,0,0,1,-3.7,3.45,1.0,"p2"]],[48,["1199~8e8871",1365,1,0,0,1,-3.6,3.15,1.0,"p2"]],[49,["1199~028057",1365,1,0,0,1,-3.45,2.8,1.0,"p2"]],[50,["1199~705f80",1365,1,0,0,1,-3.35,2.5,1.0,"p2"]],[51,["1199~1a7a84",1365,1,0,0,1,-3.25,2.15,1.0,"p2"]],[52,["1199~a9163a",1365,1,0,0,1,-3.15,1.85,1.0,"p2"]],[53,["1199~978f64",1365,1,0,0,1,-3.05,1.55,1.0,"p2"]],[54,["1199~984a6f",1365,1,0,0,1,-2.95,1.2,1.0,"p2"]],[55,["1199~576b50",1365,1,0,0,1,-2.85,0.9,1.0,"p2"]],[56,["1199~d3167b",1365,1,0,0,1,-2.7,0.55,1.0,"p2"]],[57,["1199~611d5b",1365,1,0,0,1,-2.6,0.25,1.0,"p2"]],[58,["1199~092add",1365,1,0,0,1,-2.5,-0.1,1.0,"p2"]],[59,["1199~764096",1365,1,0,0,1,-2.4,-0.4,1.0,"p2"]]]},{"d":4,"k":[[1,["1199~764096",1366,-1.0,0,0,1.0,-2.4,-0.4,1.0,"p3"]],[2,["1199~764096",1366,-1.0,0,0,1.0,-1.95,-0.45,1.0,"p3"]],[3,["1199~764096",1366,-1.0,0,0,1.0,-1.5,-0.45,1.0,"p3"]],[4,["1199~764096",1366,-1.0,0,0,1.0,-1.05,-0.5,1.0,"p3"]],[5,["1199~764096",1366,-1.0,0,0,1.0,-0.6,-0.55,1.0,"p3"]],[6,["1199~764096",1366,-1.0,0,0,1.0,-0.15,-0.6,1.0,"p3"]],[7,["1199~764096",1366,-1.0,0,0,1.0,0.3,-0.6,1.0,"p3"]],[8,["1199~764096",1366,-1.0,0,0,1.0,0.75,-0.65,1.0,"p3"]],[9,["1199~764096",1366,-1.0,0,0,1.0,1.2,-0.7,1.0,"p3"]],[10,["1199~764096",1366,-1.0,0,0,1.0,1.65,-0.7,1.0,"p3"]],[11,["1199~764096",1366,-1.0,0,0,1.0,2.1,-0.75,1.0,"p3"]],[12,["1199~764096",1366,-1.0,0,0,1.0,2.55,-0.8,1.0,"p3"]],[13,["1199~764096",1366,-1.0,0,0,1.0,3,-0.85,1.0,"p3"]],[14,["1199~764096",1366,-1.0,0,0,1.0,3.45,-0.85,1.0,"p3"]],[15,["1199~764096",1366,-1.0,0,0,1.0,3.9,-0.9,1.0,"p3"]],[16,["1199~95e7cd",1366,-1.0,0,0,1.0,3.8,-0.45,1.0,"p3"]],[17,["1199~611d5b",1366,-1.0,0,0,1.0,3.7,0.05,1.0,"p3"]],[18,["1199~2b3540",1366,-1.0,0,0,1.0,3.6,0.5,1.0,"p3"]],[19,["1199~5ad55a",1366,-1.0,0,0,1.0,3.5,0.95,1.0,"p3"]],[20,["1199~673c08",1366,-1.0,0,0,1.0,3.4,1.4,1.0,"p3"]],[21,["1199~42ddba",1366,-1.0,0,0,1.0,3.3,1.9,1.0,"p3"]],[22,["1199~bcb79a",1366,-1.0,0,0,1.0,3.2,2.35,1.0,"p3"]],[23,["1199~a135bc",1366,-1.0,0,0,1.0,3.1,2.8,1.0,"p3"]],[24,["1199~1a7a84",1366,-1.0,0,0,1.0,3,3.05,1.0,"p3"]],[25,["1199~3256b0",1366,-1.0,0,0,1.0,2.9,3.3,1.0,"p3"]],[26,["1199~028057",1366,-1.0,0,0,1.0,2.8,3.55,1.0,"p3"]],[27,["1199~bd16a9",1366,-1.0,0,0,1.0,2.7,3.85,1.0,"p3"]],[28,["1199~d0dcd4",1366,-1.0,0,0,1.0,2.6,4.1,1.0,"p3"]],[29,["1199~7f3b11",1366,-1.0,0,0,1.0,2.5,4.35,1.0,"p3"]],[30,["1199~f50b70",1366,-1.0,0,0,1.0,2.4,4.6,1.0,"p3"]],[31,["1199~7f3b11",1366,1,0,0,1,-2.5,4.35,1.0,"p3"]],[32,["1199~d0dcd4",1366,1,0,0,1,-2.6,4.1,1.0,"p3"]],[33,["1199~bd16a9",1366,1,0,0,1,-2.7,3.85,1.0,"p3"]],[34,["1199~028057",1366,1,0,0,1,-2.8,3.55,1.0,"p3"]],[35,["1199~3256b0",1366,1,0,0,1,-2.9,3.3,1.0,"p3"]],[36,["1199~1a7a84",1366,1,0,0,1,-3,3.05,1.0,"p3"]],[37,["1199~a135bc",1366,1,0,0,1,-3.1,2.8,1.0,"p3"]],[38,["1199~bcb79a",1366,1,0,0,1,-3.2,2.35,1.0,"p3"]],[39,["1199~42ddba",1366,1,0,0,1,-3.3,1.9,1.0,"p3"]],[40,["1199~673c08",1366,1,0,0,1,-3.4,1.4,1.0,"p3"]],[41,["1199~5ad55a",1366,1,0,0,1,-3.5,0.95,1.0,"p3"]],[42,["1199~2b3540",1366,1,0,0,1,-3.6,0.5,1.0,"p3"]],[43,["1199~611d5b",1366,1,0,0,1,-3.7,0.05,1.0,"p3"]],[44,["1199~95e7cd",1366,1,0,0,1,-3.8,-0.45,1.0,"p3"]],[45,["1199~764096",1366,1,0,0,1,-3.9,-0.9,1.0,"p3"]],[46,["1199~764096",1366,1,0,0,1,-3.45,-0.85,1.0,"p3"]],[47,["1199~764096",1366,1,0,0,1,-3,-0.85,1.0,"p3"]],[48,["1199~764096",1366,1,0,0,1,-2.55,-0.8,1.0,"p3"]],[49,["1199~764096",1366,1,0,0,1,-2.1,-0.75,1.0,"p3"]],[50,["1199~764096",1366,1,0,0,1,-1.65,-0.7,1.0,"p3"]],[51,["1199~764096",1366,1,0,0,1,-1.2,-0.7,1.0,"p3"]],[52,["1199~764096",1366,1,0,0,1,-0.75,-0.65,1.0,"p3"]],[53,["1199~764096",1366,1,0,0,1,-0.3,-0.6,1.0,"p3"]],[54,["1199~764096",1366,1,0,0,1,0.15,-0.6,1.0,"p3"]],[55,["1199~764096",1366,1,0,0,1,0.6,-0.55,1.0,"p3"]],[56,["1199~764096",1366,1,0,0,1,1.05,-0.5,1.0,"p3"]],[57,["1199~764096",1366,1,0,0,1,1.5,-0.45,1.0,"p3"]],[58,["1199~764096",1366,1,0,0,1,1.95,-0.45,1.0,"p3"]],[59,["1199~764096",1366,1,0,0,1,2.4,-0.4,1.0,"p3"]]]},{"d":6,"k":[[1,["1199~f50b70",1367,-1.0,0,0,1.0,2.4,4.6,1.0,"p0"]],[2,["1199~f50b70",1367,-1.0,0,0,1.0,1.95,4.55,1.0,"p0"]],[3,["1199~f50b70",1367,-1.0,0,0,1.0,1.5,4.55,1.0,"p0"]],[4,["1199~f50b70",1367,-1.0,0,0,1.0,1.05,4.5,1.0,"p0"]],[5,["1199~f50b70",1367,-1.0,0,0,1.0,0.6,4.45,1.0,"p0"]],[6,["1199~f50b70",1367,-1.0,0,0,1.0,0.15,4.4,1.0,"p0"]],[7,["1199~f50b70",1367,-1.0,0,0,1.0,-0.3,4.4,1.0,"p0"]],[8,["1199~f50b70",1367,-1.0,0,0,1.0,-0.75,4.35,1.0,"p0"]],[9,["1199~f50b70",1367,-1.0,0,0,1.0,-1.2,4.3,1.0,"p0"]],[10,["1199~f50b70",1367,-1.0,0,0,1.0,-1.65,4.3,1.0,"p0"]],[11,["1199~f50b70",1367,-1.0,0,0,1.0,-2.1,4.25,1.0,"p0"]],[12,["1199~f50b70",1367,-1.0,0,0,1.0,-2.5,4.2,1.0,"p0"]],[13,["1199~f50b70",1367,-1.0,0,0,1.0,-2.95,4.15,1.0,"p0"]],[14,["1199~f50b70",1367,-1.0,0,0,1.0,-3.4,4.15,1.0,"p0"]],[15,["1199~f50b70",1367,-1.0,0,0,1.0,-3.85,4.1,1.0,"p0"]],[16,["1199~7f3b11",1367,-1.0,0,0,1.0,-3.75,3.85,1.0,"p0"]],[17,["1199~d0dcd4",1367,-1.0,0,0,1.0,-3.65,3.65,1.0,"p0"]],[18,["1199~bd16a9",1367,-1.0,0,0,1.0,-3.55,3.4,1.0,"p0"]],[19,["1199~3a0e1d",1367,-1.0,0,0,1.0,-3.5,3.15,1.0,"p0"]],[20,["1199~3256b0",1367,-1.0,0,0,1.0,-3.4,2.9,1.0,"p0"]],[21,["1199~1d3c70",1367,-1.0,0,0,1.0,-3.3,2.7,1.0,"p0"]],[22,["1199~a135bc",1367,-1.0,0,0,1.0,-3.2,2.45,1.0,"p0"]],[23,["1199~bcb79a",1367,-1.0,0,0,1.0,-3.1,2.2,1.0,"p0"]],[24,["1199~14dacb",1367,-1.0,0,0,1.0,-3,1.85,1.0,"p0"]],[25,["1199~673c08",1367,-1.0,0,0,1.0,-2.9,1.45,1.0,"p0"]],[26,["1199~5ad55a",1367,-1.0,0,0,1.0,-2.8,1.1,1.0,"p0"]],[27,["1199~2b3540",1367,-1.0,0,0,1.0,-2.7,0.7,1.0,"p0"]],[28,["1199~611d5b",1367,-1.0,0,0,1.0,-2.6,0.35,1.0,"p0"]],[29,["1199~95e7cd",1367,-1.0,0,0,1.0,-2.5,-0.05,1.0,"p0"]],[30,["1199~764096",1367,-1.0,0,0,1.0,-2.4,-0.4,1.0,"p0"]],[31,["1199~95e7cd",1367,1,0,0,1,2.5,-0.05,1.0,"p0"]],[32,["1199~611d5b",1367,1,0,0,1,2.6,0.35,1.0,"p0"]],[33,["1199~2b3540",1367,1,0,0,1,2.7,0.7,1.0,"p0"]],[34,["1199~5ad55a",1367,1,0,0,1,2.8,1.1,1.0,"p0"]],[35,["1199~673c08",1367,1,0,0,1,2.9,1.45,1.0,"p0"]],[36,["1199~14dacb",1367,1,0,0,1,3,1.85,1.0,"p0"]],[37,["1199~bcb79a",1367,1,0,0,1,3.1,2.2,1.0,"p0"]],[38,["1199~a135bc",1367,1,0,0,1,3.2,2.45,1.0,"p0"]],[39,["1199~1d3c70",1367,1,0,0,1,3.3,2.7,1.0,"p0"]],[40,["1199~3256b0",1367,1,0,0,1,3.4,2.9,1.0,"p0"]],[41,["1199~3a0e1d",1367,1,0,0,1,3.5,3.15,1.0,"p0"]],[42,["1199~bd16a9",1367,1,0,0,1,3.55,3.4,1.0,"p0"]],[43,["1199~d0dcd4",1367,1,0,0,1,3.65,3.65,1.0,"p0"]],[44,["1199~7f3b11",1367,1,0,0,1,3.75,3.85,1.0,"p0"]],[45,["1199~f50b70",1367,1,0,0,1,3.85,4.1,1.0,"p0"]],[46,["1199~f50b70",1367,1,0,0,1,3.4,4.15,1.0,"p0"]],[47,["1199~f50b70",1367,1,0,0,1,2.95,4.15,1.0,"p0"]],[48,["1199~f50b70",1367,1,0,0,1,2.5,4.2,1.0,"p0"]],[49,["1199~f50b70",1367,1,0,0,1,2.1,4.25,1.0,"p0"]],[50,["1199~f50b70",1367,1,0,0,1,1.65,4.3,1.0,"p0"]],[51,["1199~f50b70",1367,1,0,0,1,1.2,4.3,1.0,"p0"]],[52,["1199~f50b70",1367,1,0,0,1,0.75,4.35,1.0,"p0"]],[53,["1199~f50b70",1367,1,0,0,1,0.3,4.4,1.0,"p0"]],[54,["1199~f50b70",1367,1,0,0,1,-0.15,4.4,1.0,"p0"]],[55,["1199~f50b70",1367,1,0,0,1,-0.6,4.45,1.0,"p0"]],[56,["1199~f50b70",1367,1,0,0,1,-1.05,4.5,1.0,"p0"]],[57,["1199~f50b70",1367,1,0,0,1,-1.5,4.55,1.0,"p0"]],[58,["1199~f50b70",1367,1,0,0,1,-1.95,4.55,1.0,"p0"]],[59,["1199~f50b70",1367,1,0,0,1,-2.4,4.6,1.0,"p0"]]]},{"d":8,"k":[[1,["1199~f50b70",1368,-1.0,0,0,1.0,-2.4,4.6,1.0,"p1"]],[2,["1199~1a06c9",1368,-1.0,0,0,1.0,-2.5,4.2,1.0,"p1"]],[3,["1199~d0dcd4",1368,-1.0,0,0,1.0,-2.6,3.85,1.0,"p1"]],[4,["1199~8e8871",1368,-1.0,0,0,1.0,-2.7,3.45,1.0,"p1"]],[5,["1199~028057",1368,-1.0,0,0,1.0,-2.8,3.05,1.0,"p1"]],[6,["1199~705f80",1368,-1.0,0,0,1.0,-2.9,2.65,1.0,"p1"]],[7,["1199~1a7a84",1368,-1.0,0,0,1.0,-3,2.3,1.0,"p1"]],[8,["1199~a9163a",1368,-1.0,0,0,1.0,-3.1,1.9,1.0,"p1"]],[9,["1199~978f64",1368,-1.0,0,0,1.0,-3.2,1.5,1.0,"p1"]],[10,["1199~984a6f",1368,-1.0,0,0,1.0,-3.3,1.15,1.0,"p1"]],[11,["1199~576b50",1368,-1.0,0,0,1.0,-3.4,0.75,1.0,"p1"]],[12,["1199~d3167b",1368,-1.0,0,0,1.0,-3.55,0.35,1.0,"p1"]],[13,["1199~611d5b",1368,-1.0,0,0,1.0,-3.65,-0.05,1.0,"p1"]],[14,["1199~092add",1368,-1.0,0,0,1.0,-3.75,-0.4,1.0,"p1"]],[15,["1199~764096",1368,-1.0,0,0,1.0,-3.85,-0.8,1.0,"p1"]],[16,["1199~764096",1368,-1.0,0,0,1.0,-3.45,-0.75,1.0,"p1"]],[17,["1199~764096",1368,-1.0,0,0,1.0,-3,-0.75,1.0,"p1"]],[18,["1199~764096",1368,-1.0,0,0,1.0,-2.6,-0.7,1.0,"p1"]],[19,["1199~764096",1368,-1.0,0,0,1.0,-2.2,-0.7,1.0,"p1"]],[20,["1199~764096",1368,-1.0,0,0,1.0,-1.75,-0.65,1.0,"p1"]],[21,["1199~764096",1368,-1.0,0,0,1.0,-1.35,-0.65,1.0,"p1"]],[22,["1199~764096",1368,-1.0,0,0,1.0,-0.9,-0.6,1.0,"p1"]],[23,["1199~764096",1368,-1.0,0,0,1.0,-0.5,-0.6,1.0,"p1"]],[24,["1199~764096",1368,-1.0,0,0,1.0,-0.1,-0.55,1.0,"p1"]],[25,["1199~764096",1368,-1.0,0,0,1.0,0.35,-0.55,1.0,"p1"]],[26,["1199~764096",1368,-1.0,0,0,1.0,0.75,-0.5,1.0,"p1"]],[27,["1199~764096",1368,-1.0,0,0,1.0,1.15,-0.5,1.0,"p1"]],[28,["1199~764096",1368,-1.0,0,0,1.0,1.55,-0.45,1.0,"p1"]],[29,["1199~764096",1368,-1.0,0,0,1.0,2,-0.45,1.0,"p1"]],[30,["1199~764096",1368,-1.0,0,0,1.0,2.4,-0.4,1.0,"p1"]],[31,["1199~764096",1368,1,0,0,1,-2,-0.45,1.0,"p1"]],[32,["1199~764096",1368,1,0,0,1,-1.55,-0.45,1.0,"p1"]],[33,["1199~764096",1368,1,0,0,1,-1.15,-0.5,1.0,"p1"]],[34,["1199~764096",1368,1,0,0,1,-0.75,-0.5,1.0,"p1"]],[35,["1199~764096",1368,1,0,0,1,-0.35,-0.55,1.0,"p1"]],[36,["1199~764096",1368,1,0,0,1,0.1,-0.55,1.0,"p1"]],[37,["1199~764096",1368,1,0,0,1,0.5,-0.6,1.0,"p1"]],[38,["1199~764096",1368,1,0,0,1,0.9,-0.6,1.0,"p1"]],[39,["1199~764096",1368,1,0,0,1,1.35,-0.65,1.0,"p1"]],[40,["1199~764096",1368,1,0,0,1,1.75,-0.65,1.0,"p1"]],[41,["1199~764096",1368,1,0,0,1,2.2,-0.7,1.0,"p1"]],[42,["1199~764096",1368,1,0,0,1,2.6,-0.7,1.0,"p1"]],[43,["1199~764096",1368,1,0,0,1,3,-0.75,1.0,"p1"]],[44,["1199~764096",1368,1,0,0,1,3.45,-0.75,1.0,"p1"]],[45,["1199~764096",1368,1,0,0,1,3.85,-0.8,1.0,"p1"]],[46,["1199~092add",1368,1,0,0,1,3.75,-0.4,1.0,"p1"]],[47,["1199~611d5b",1368,1,0,0,1,3.65,-0.05,1.0,"p1"]],[48,["1199~d3167b",1368,1,0,0,1,3.55,0.35,1.0,"p1"]],[49,["1199~576b50",1368,1,0,0,1,3.4,0.75,1.0,"p1"]],[50,["1199~984a6f",1368,1,0,0,1,3.3,1.15,1.0,"p1"]],[51,["1199~978f64",1368,1,0,0,1,3.2,1.5,1.0,"p1"]],[52,["1199~a9163a",1368,1,0,0,1,3.1,1.9,1.0,"p1"]],[53,["1199~1a7a84",1368,1,0,0,1,3,2.3,1.0,"p1"]],[54,["1199~705f80",1368,1,0,0,1,2.9,2.65,1.0,"p1"]],[55,["1199~028057",1368,1,0,0,1,2.8,3.05,1.0,"p1"]],[56,["1199~8e8871",1368,1,0,0,1,2.7,3.45,1.0,"p1"]],[57,["1199~d0dcd4",1368,1,0,0,1,2.6,3.85,1.0,"p1"]],[58,["1199~1a06c9",1368,1,0,0,1,2.5,4.2,1.0,"p1"]],[59,["1199~f50b70",1368,1,0,0,1,2.4,4.6,1.0,"p1"]]]},{"c":"fv1219_1"},{"d":24,"k":[[1,["1212",1376,1,0,0,1,0,0,1,"smc"]]]}],"nom":"mcSheepDog"},"1199~764096":{"n":1,"L":[{"d":1,"k":[[1,["1198~764096",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~764096":{"n":1,"L":[{"c":"fv1198x764096_0"}]},"1199~092add":{"n":1,"L":[{"d":1,"k":[[1,["1198~092add",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~092add":{"n":1,"L":[{"c":"fv1198x092add_0"}]},"1199~611d5b":{"n":1,"L":[{"d":1,"k":[[1,["1198~611d5b",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~611d5b":{"n":1,"L":[{"c":"fv1198x611d5b_0"}]},"1199~d3167b":{"n":1,"L":[{"d":1,"k":[[1,["1198~d3167b",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~d3167b":{"n":1,"L":[{"c":"fv1198xd3167b_0"}]},"1199~576b50":{"n":1,"L":[{"d":1,"k":[[1,["1198~576b50",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~576b50":{"n":1,"L":[{"c":"fv1198x576b50_0"}]},"1199~984a6f":{"n":1,"L":[{"d":1,"k":[[1,["1198~984a6f",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~984a6f":{"n":1,"L":[{"c":"fv1198x984a6f_0"}]},"1199~978f64":{"n":1,"L":[{"d":1,"k":[[1,["1198~978f64",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~978f64":{"n":1,"L":[{"c":"fv1198x978f64_0"}]},"1199~a9163a":{"n":1,"L":[{"d":1,"k":[[1,["1198~a9163a",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~a9163a":{"n":1,"L":[{"c":"fv1198xa9163a_0"}]},"1199~1a7a84":{"n":1,"L":[{"d":1,"k":[[1,["1198~1a7a84",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~1a7a84":{"n":1,"L":[{"c":"fv1198x1a7a84_0"}]},"1199~705f80":{"n":1,"L":[{"d":1,"k":[[1,["1198~705f80",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~705f80":{"n":1,"L":[{"c":"fv1198x705f80_0"}]},"1199~028057":{"n":1,"L":[{"d":1,"k":[[1,["1198~028057",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~028057":{"n":1,"L":[{"c":"fv1198x028057_0"}]},"1199~8e8871":{"n":1,"L":[{"d":1,"k":[[1,["1198~8e8871",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~8e8871":{"n":1,"L":[{"c":"fv1198x8e8871_0"}]},"1199~d0dcd4":{"n":1,"L":[{"d":1,"k":[[1,["1198~d0dcd4",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~d0dcd4":{"n":1,"L":[{"c":"fv1198xd0dcd4_0"}]},"1199~1a06c9":{"n":1,"L":[{"d":1,"k":[[1,["1198~1a06c9",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~1a06c9":{"n":1,"L":[{"c":"fv1198x1a06c9_0"}]},"1199~f50b70":{"n":1,"L":[{"d":1,"k":[[1,["1198~f50b70",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~f50b70":{"n":1,"L":[{"c":"fv1198xf50b70_0"}]},"1199~95e7cd":{"n":1,"L":[{"d":1,"k":[[1,["1198~95e7cd",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~95e7cd":{"n":1,"L":[{"c":"fv1198x95e7cd_0"}]},"1199~2b3540":{"n":1,"L":[{"d":1,"k":[[1,["1198~2b3540",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~2b3540":{"n":1,"L":[{"c":"fv1198x2b3540_0"}]},"1199~5ad55a":{"n":1,"L":[{"d":1,"k":[[1,["1198~5ad55a",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~5ad55a":{"n":1,"L":[{"c":"fv1198x5ad55a_0"}]},"1199~673c08":{"n":1,"L":[{"d":1,"k":[[1,["1198~673c08",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~673c08":{"n":1,"L":[{"c":"fv1198x673c08_0"}]},"1199~42ddba":{"n":1,"L":[{"d":1,"k":[[1,["1198~42ddba",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~42ddba":{"n":1,"L":[{"c":"fv1198x42ddba_0"}]},"1199~bcb79a":{"n":1,"L":[{"d":1,"k":[[1,["1198~bcb79a",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~bcb79a":{"n":1,"L":[{"c":"fv1198xbcb79a_0"}]},"1199~a135bc":{"n":1,"L":[{"d":1,"k":[[1,["1198~a135bc",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~a135bc":{"n":1,"L":[{"c":"fv1198xa135bc_0"}]},"1199~3256b0":{"n":1,"L":[{"d":1,"k":[[1,["1198~3256b0",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~3256b0":{"n":1,"L":[{"c":"fv1198x3256b0_0"}]},"1199~bd16a9":{"n":1,"L":[{"d":1,"k":[[1,["1198~bd16a9",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~bd16a9":{"n":1,"L":[{"c":"fv1198xbd16a9_0"}]},"1199~7f3b11":{"n":1,"L":[{"d":1,"k":[[1,["1198~7f3b11",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~7f3b11":{"n":1,"L":[{"c":"fv1198x7f3b11_0"}]},"1199~3a0e1d":{"n":1,"L":[{"d":1,"k":[[1,["1198~3a0e1d",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~3a0e1d":{"n":1,"L":[{"c":"fv1198x3a0e1d_0"}]},"1199~1d3c70":{"n":1,"L":[{"d":1,"k":[[1,["1198~1d3c70",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~1d3c70":{"n":1,"L":[{"c":"fv1198x1d3c70_0"}]},"1199~14dacb":{"n":1,"L":[{"d":1,"k":[[1,["1198~14dacb",1357,1,0,0,1,0,0,1,"p"]]]}]},"1198~14dacb":{"n":1,"L":[{"c":"fv1198x14dacb_0"}]},"1212":{"n":6,"L":[{"c":"fv1212_0"}],"sc":{"1":[["stop"]]},"nom":"bumdum_fla.mcWaf_256"},"1195":{"n":4,"L":[{"c":"fv1195_0"}],"nom":"mcSheepBarrier"},"1190":{"n":1,"L":[{"c":"fv1190_0"}],"nom":"glass_bg"},"1188":{"n":41,"L":[{"c":"fv1188_0"},{"d":2,"k":[[1,["1184",1340,1,0,0,1,-0.25,-4.55,1,"p1"]],[2,["1184",1340,0.93063,0,0,1.0,0.25,-4.3,1,"p1"]],[3,["1184",1340,0.86127,0,0,1.0,0.75,-4.05,1,"p1"]],[4,["1184",1340,0.79189,0,0,1.0,1.25,-3.75,1,"p1"]],[5,["1184",1340,0.72252,0,0,1.0,1.7,-3.5,1,"p1"]],[6,["1184",1340,0.65315,0,0,1.0,2.25,-3.25,1,"p1"]],[7,["1184",1340,0.58379,0,0,1.0,2.75,-3,1,"p1"]],[8,["1184",1340,0.51442,0,0,1.0,3.2,-2.75,1,"p1"]],[9,["1184",1340,0.44504,0,0,1.0,3.75,-2.45,1,"p1"]],[10,["1184",1340,0.37567,0,0,1.0,4.2,-2.2,1,"p1"]],[11,["1184",1340,0.3063,0,0,1.0,4.7,-1.95,1,"p1"]],[12,["1184",1343,0.28828,0,0,1.0,-4.9,-1.75,1,"p0"]],[13,["1184",1343,0.36737,0,0,1.0,-4.4,-2.05,1,"p0"]],[14,["1184",1343,0.44644,0,0,1.0,-3.9,-2.35,1,"p0"]],[15,["1184",1343,0.52551,0,0,1.0,-3.35,-2.7,1,"p0"]],[16,["1184",1343,0.6046,0,0,1.0,-2.85,-3,1,"p0"]],[17,["1184",1343,0.68369,0,0,1.0,-2.35,-3.3,1,"p0"]],[18,["1184",1343,0.76277,0,0,1.0,-1.85,-3.6,1,"p0"]],[19,["1184",1343,0.84184,0,0,1.0,-1.3,-3.95,1,"p0"]],[20,["1184",1343,0.92091,0,0,1.0,-0.8,-4.25,1,"p0"]],[21,["1184",1345,1,0,0,1,-0.25,-4.55,1,"p1"]],[22,["1184",1345,0.93063,0,0,1.0,0.25,-4.3,1,"p1"]],[23,["1184",1345,0.86127,0,0,1.0,0.75,-4.05,1,"p1"]],[24,["1184",1345,0.79189,0,0,1.0,1.25,-3.75,1,"p1"]],[25,["1184",1345,0.72252,0,0,1.0,1.7,-3.5,1,"p1"]],[26,["1184",1345,0.65315,0,0,1.0,2.25,-3.25,1,"p1"]],[27,["1184",1345,0.58379,0,0,1.0,2.75,-3,1,"p1"]],[28,["1184",1345,0.51442,0,0,1.0,3.2,-2.75,1,"p1"]],[29,["1184",1345,0.44504,0,0,1.0,3.75,-2.45,1,"p1"]],[30,["1184",1345,0.37567,0,0,1.0,4.2,-2.2,1,"p1"]],[31,["1184",1345,0.3063,0,0,1.0,4.7,-1.95,1,"p1"]],[32,["1184",1347,0.28828,0,0,1.0,-4.9,-1.75,1,"p0"]],[33,["1184",1347,0.36737,0,0,1.0,-4.4,-2.05,1,"p0"]],[34,["1184",1347,0.44644,0,0,1.0,-3.9,-2.35,1,"p0"]],[35,["1184",1347,0.52551,0,0,1.0,-3.35,-2.7,1,"p0"]],[36,["1184",1347,0.6046,0,0,1.0,-2.85,-3,1,"p0"]],[37,["1184",1347,0.68369,0,0,1.0,-2.35,-3.3,1,"p0"]],[38,["1184",1347,0.76277,0,0,1.0,-1.85,-3.6,1,"p0"]],[39,["1184",1347,0.84184,0,0,1.0,-1.3,-3.95,1,"p0"]],[40,["1184",1347,0.92091,0,0,1.0,-0.8,-4.25,1,"p0"]],[41,["1184",1349,1,0,0,1,-0.25,-4.55,1,"p1"]]]},{"d":4,"k":[[1,["1187",1341,1,0,0,1,0.05,-6,1,""]]]},{"d":6,"k":[[1,["1184",1342,1,0,0,1,-0.45,-0.75,1,"p0"]],[2,["1184",1342,0.92882,0,0,1.0,-0.9,-0.85,1,"p0"]],[3,["1184",1342,0.85767,0,0,1.0,-1.35,-0.95,1,"p0"]],[4,["1184",1342,0.78648,0,0,1.0,-1.75,-1.05,1,"p0"]],[5,["1184",1342,0.71532,0,0,1.0,-2.2,-1.15,1,"p0"]],[6,["1184",1342,0.64415,0,0,1.0,-2.7,-1.25,1,"p0"]],[7,["1184",1342,0.57297,0,0,1.0,-3.1,-1.35,1,"p0"]],[8,["1184",1342,0.5018,0,0,1.0,-3.6,-1.45,1,"p0"]],[9,["1184",1342,0.43062,0,0,1.0,-4,-1.55,1,"p0"]],[10,["1184",1342,0.35947,0,0,1.0,-4.4,-1.65,1,"p0"]],[11,["1184",1342,0.28828,0,0,1.0,-4.9,-1.75,1,"p0"]],[12,["1184",1344,0.3063,0,0,1.0,4.7,-1.95,1,"p1"]],[13,["1184",1344,0.38338,0,0,1.0,4.1,-1.8,1,"p1"]],[14,["1184",1344,0.46046,0,0,1.0,3.55,-1.7,1,"p1"]],[15,["1184",1344,0.53754,0,0,1.0,2.95,-1.55,1,"p1"]],[16,["1184",1344,0.61461,0,0,1.0,2.4,-1.4,1,"p1"]],[17,["1184",1344,0.6917,0,0,1.0,1.8,-1.3,1,"p1"]],[18,["1184",1344,0.76877,0,0,1.0,1.25,-1.15,1,"p1"]],[19,["1184",1344,0.84584,0,0,1.0,0.65,-1,1,"p1"]],[20,["1184",1344,0.92293,0,0,1.0,0.1,-0.9,1,"p1"]],[21,["1184",1346,1,0,0,1,-0.45,-0.75,1,"p0"]],[22,["1184",1346,0.92882,0,0,1.0,-0.9,-0.85,1,"p0"]],[23,["1184",1346,0.85767,0,0,1.0,-1.35,-0.95,1,"p0"]],[24,["1184",1346,0.78648,0,0,1.0,-1.75,-1.05,1,"p0"]],[25,["1184",1346,0.71532,0,0,1.0,-2.2,-1.15,1,"p0"]],[26,["1184",1346,0.64415,0,0,1.0,-2.7,-1.25,1,"p0"]],[27,["1184",1346,0.57297,0,0,1.0,-3.1,-1.35,1,"p0"]],[28,["1184",1346,0.5018,0,0,1.0,-3.6,-1.45,1,"p0"]],[29,["1184",1346,0.43062,0,0,1.0,-4,-1.55,1,"p0"]],[30,["1184",1346,0.35947,0,0,1.0,-4.4,-1.65,1,"p0"]],[31,["1184",1346,0.28828,0,0,1.0,-4.9,-1.75,1,"p0"]],[32,["1184",1348,0.3063,0,0,1.0,4.7,-1.95,1,"p1"]],[33,["1184",1348,0.38338,0,0,1.0,4.1,-1.8,1,"p1"]],[34,["1184",1348,0.46046,0,0,1.0,3.55,-1.7,1,"p1"]],[35,["1184",1348,0.53754,0,0,1.0,2.95,-1.55,1,"p1"]],[36,["1184",1348,0.61461,0,0,1.0,2.4,-1.4,1,"p1"]],[37,["1184",1348,0.6917,0,0,1.0,1.8,-1.3,1,"p1"]],[38,["1184",1348,0.76877,0,0,1.0,1.25,-1.15,1,"p1"]],[39,["1184",1348,0.84584,0,0,1.0,0.65,-1,1,"p1"]],[40,["1184",1348,0.92293,0,0,1.0,0.1,-0.9,1,"p1"]],[41,["1184",1350,1,0,0,1,-0.45,-0.75,1,"p0"]]]}],"nom":"mcGlassBall"},"1184":{"n":20,"L":[{"c":"fv1184_0"}]},"1187":{"n":3,"L":[{"c":"fv1187_0"}],"sc":{"1":[["stop"]]},"nom":"bumdum_fla.body_261"},"1163":{"n":1,"L":[{"c":"fv1163_0"}],"nom":"mcGlassShade"},"1161":{"n":2,"L":[{"c":"fv1161_0"}],"nom":"mcGlass"},"1158":{"n":1,"L":[{"c":"fv1158_0"}],"nom":"platjump_bg"},"1156":{"n":140,"L":[{"c":"fv1156_0"},{"d":15,"k":[[85,["1141",1303,0.03252,0,0,0.03252,-15.7,-28.7,1,""]],[86,["1141",1303,0.14601,0,0,0.14601,-15.7,-26.1,1,""]],[87,["1141",1303,0.25951,0,0,0.25951,-15.7,-23.5,1,""]],[88,["1141",1303,0.373,0,0,0.373,-15.65,-20.9,1,""]],[89,["1141",1303,0.4865,0,0,0.4865,-15.65,-18.3,1,""]],[90,["1141",1303,0.59999,0,0,0.59999,-15.95,-16.1,1,""]],[91,["1141",1303,0.59999,0,0,0.59999,-15.3,-18.1,1,""]],[92,["1141",1303,0.59999,0,0,0.59999,-14.6,-20.1,1,""]],[93,["1141",1303,0.59999,0,0,0.59999,-13.95,-22.1,1,""]],[94,["1141",1303,0.59999,0,0,0.59999,-16.1,-17.5,1,""]],[95,["1141",1303,0.59999,0,0,0.59999,-17.35,-14.75,1,""]],[96,["1141",1303,0.59999,0,0,0.59999,-17.8,-13.85,1,""]],[97,null],[98,["1141",1310,0.59999,0,0,0.59999,-8.6,-36.85,1,""]],[99,["1141",1310,0.59999,0,0,0.59999,-8.05,-38.65,1,""]],[100,["1141",1310,0.59999,0,0,0.59999,-7.85,-39.25,1,""]],[101,["1141",1310,0.59999,0,0,0.59999,-8.2,-38.05,1,""]],[102,["1141",1310,0.59999,0,0,0.59999,-8.6,-36.85,1,""]],[103,["1141",1310,0.59999,0,0,0.59999,-8.75,-37,1,""]],[104,["1141",1310,0.59999,0,0,0.59999,-8.8,-37.15,1,""]],[105,["1141",1310,0.59999,0,0,0.59999,-8.9,-37.2,1,""]],[106,["1141",1310,0.59999,0,0,0.59999,-8.9,-37.25,1,""]],[107,["1141",1310,0.59999,0,0,0.59999,-8.8,-37.15,1,""]],[108,["1141",1310,0.59999,0,0,0.59999,-8.75,-37.05,1,""]],[109,["1141",1310,0.59999,0,0,0.59999,-8.65,-36.95,1,""]],[110,["1141",1310,0.59999,0,0,0.59999,-8.6,-36.85,1,""]]]},{"c":"fv1156_1"}],"lab":{"normal":1,"prepare":35,"jump":50,"jump_end":57,"land":72,"win":85,"_lol":102},"sc":{"31":[["gotoAndPlay",1]],"110":[["gotoAndPlay","_lol"]],"80":[["gotoAndPlay",1]],"53":[["stop"]],"42":[["stop"]],"66":[["stop"]]},"nom":"mcPlatMonster"},"1141":{"n":41,"L":[{"c":"fv1141_0"}]},"1142":{"n":2,"L":[{"d":1,"k":[[1,["1126",1286,1,0,0,1,0,0,1,"m"]]],"mk":1},{"c":"fv1142_0","mq":0},{"d":6,"k":[[1,["1130",1288,1,0,0,1,-50,0,1,"s0"]]]},{"d":9,"k":[[1,["1130",1289,-1.0,0,0,1.0,50,0,1,"s1"]]]},{"d":12,"k":[[2,["1141",1290,0.7,0,0,0.7,0.05,0,1,""]]]}],"nom":"mcRayPlateforme"},"1126":{"n":1,"L":[{"c":"fv1126_0"}]},"1130":{"n":1,"L":[{"c":"fv1130_0"}]},"1124":{"n":1,"L":[{"c":"fv1124_0"},{"d":2,"k":[[1,["1121",1272,1,0,0,1,120,192,1,"clou_"]]]},{"c":"fv1124_1"}],"nom":"clou_bg"},"1121":{"n":1,"L":[{"c":"fv1121_0"}],"nom":"mcBigClou"},"1119":{"n":1,"L":[{"c":"fv1119_0"}],"nom":"mcBigHammer"},"1092":{"n":1,"L":[{"c":"fv1092_0"}],"nom":"popballoon_bg"},"1090":{"n":3,"L":[{"c":"fv1090_0"}],"nom":"mcBalloon"},"1086":{"n":5,"L":[{"c":"fv1086_0"}],"sc":{"5":[["stop"]]},"nom":"partBalloonBurst"},"985":{"n":1,"L":[{"c":"fv985_0"}],"nom":"geyser_bg"},"983":{"n":27,"L":[{"c":"fv983_0"}],"lab":{"dead":17},"sc":{"26":[["stop"]],"13":[["gotoAndPlay",1]]},"nom":"mcGeyserRunner"},"974":{"n":3,"L":[{"c":"fv974_0"}],"nom":"mcCouscous"},"971":{"n":16,"L":[{"c":"fv971_0"}],"nom":"mcGeyserGlass"},"967":{"n":1,"L":[{"c":"fv967_0"}],"nom":"mcGeyserTube"},"1966":{"n":21,"L":[{"c":"fv1966_0"}],"nom":"McGeyserArrow"},"965":{"n":1,"L":[{"c":"fv965_0"}],"nom":"hamburger_bg"},"961":{"n":21,"L":[{"c":"fv961_0"}],"nom":"mcHamburger"},"575":{"n":1,"L":[{"c":"fv575_0"}],"nom":"fallApple_bg"},"572":{"n":1,"L":[{"c":"fv572_0"}],"nom":"mcFallApple"},"573":{"n":29,"L":[{"c":"fv573_0"},{"c":"fv573_1","mk":1},{"c":"fv573_2","mq":1}],"nom":"mcPanier"},"568":{"n":1,"L":[{"c":"fv568_0"},{"d":5,"k":[[1,["567",606,1,0,0,1,120,230,1,"gun"]]]}],"nom":"scud_bg"},"567":{"n":1,"L":[{"c":"fv567_0"}]},"564":{"n":4,"L":[{"c":"fv564_0"}],"nom":"mcScud"},"559":{"n":12,"L":[{"c":"fv559_0"}],"nom":"mcFireBall"},"545":{"n":9,"L":[{"c":"fv545_0"}],"sc":{"9":[["stop"]]},"nom":"mcScudExplosion"},"542":{"n":1,"L":[{"c":"fv542_0"}],"nom":"partScudExplosion"},"541":{"n":1,"L":[{"c":"fv541_0"}],"nom":"mcScudAmmo"},"539":{"n":7,"L":[{"c":"fv539_0"}],"nom":"mcScudFire"},"534":{"n":1,"L":[{"c":"fv534_0"}],"nom":"splashPiou_bg"},"532":{"n":17,"L":[{"c":"fv532_0"},{"d":3,"k":[[1,["531",575,1,0,0,1,0.5,-14.9,1,"h"]],[2,["531",575,1,0,0,1,0.5,-16.2,1,"h"]],[3,["531",575,1,0,0,1,0.5,-17.15,1,"h"]],[4,["531",575,1,0,0,1,0.5,-17.7,1,"h"]],[5,["531",575,1,0,0,1,0.5,-17.9,1,"h"]],[6,["531",575,1,0,0,1,0.5,-17.7,1,"h"]],[7,["531",575,1,0,0,1,0.5,-17.15,1,"h"]],[8,["531",575,1,0,0,1,0.5,-16.2,1,"h"]],[9,["531",575,1,0,0,1,0.5,-14.9,1,"h"]],[10,["531",575,1,0,0,1,0.5,-16.2,1,"h"]],[11,["531",575,1,0,0,1,0.5,-17.15,1,"h"]],[12,["531",575,1,0,0,1,0.5,-17.7,1,"h"]],[13,["531",575,1,0,0,1,0.5,-17.9,1,"h"]],[14,["531",575,1,0,0,1,0.5,-17.7,1,"h"]],[15,["531",575,1,0,0,1,0.5,-17.15,1,"h"]],[16,["531",575,1,0,0,1,0.5,-16.2,1,"h"]],[17,["531",575,1,0,0,1,0.5,-14.9,1,"h"]]]},{"c":"fv532_1"}],"nom":"mcPiouPiou"},"531":{"n":1,"L":[{"c":"fv531_0"}]},"527":{"n":1,"L":[{"c":"fv527_0"}],"nom":"mcPiouSplasherShade"},"525":{"n":4,"L":[{"c":"fv525_0"}],"nom":"mcPiouSplasher"},"518":{"n":3,"L":[{"d":1,"k":[[1,["517",565,1,0,0,1,-0.15,-0.35,1,"f"]]]}],"nom":"partPiouDeath"},"517":{"n":41,"L":[{"c":"fv517_0"}]},"g900":{"n":1,"L":[{"c":"fvg900_0"}]},"g594":{"n":1,"L":[{"c":"fvg594_0"}]},"g1351":{"n":1,"L":[{"d":1,"k":[[1,["g1350",1562,1,0,0,1,0,0.05,1,"bg"]]]}]},"g1350":{"n":1,"L":[{"d":1,"k":[[1,["g328~43fc80",1561,0.0,1.4986,-1.5,0.0,240,0,1.0,"bg"]]]}]},"g328~43fc80":{"n":1,"L":[{"c":"fvg328x43fc80_0"}]},"g1824":{"n":1,"L":[{"c":"fvg1824_0"}]},"g1029":{"n":1,"L":[{"c":"fvg1029_0"},{"d":5,"k":[[1,["g1025",1160,1,0,0,1,49.65,199.4,1,"h"]]]},{"d":13,"k":[[1,["g434",1161,0.84601,0,0,0.84601,234.75,52.3,1,"s"]]]},{"d":17,"k":[[1,["g1028",1162,1.0,0,0,1.00095,120,200,1,"g"]]]}]},"g1025":{"n":21,"L":[{"d":1,"k":[[1,["g1020",1154,1,0,0,1,28.85,-6.4,1,"head"]],[2,["g1020",1154,1,0,0,1,29.05,-6.4,1,"head"]],[3,["g1020",1154,1,0,0,1,29.25,-6.4,1,"head"]],[4,["g1020",1154,1,0,0,1,29.45,-6.4,1,"head"]],[5,["g1020",1154,1,0,0,1,29.65,-6.4,1,"head"]],[6,["g1020",1154,1,0,0,1,29.85,-6.4,1,"head"]],[7,["g1020",1154,1,0,0,1,30.05,-6.4,1,"head"]],[8,["g1020",1154,1,0,0,1,30.25,-6.4,1,"head"]],[9,["g1020",1154,1,0,0,1,30.45,-6.4,1,"head"]],[10,["g1020",1154,1,0,0,1,30.65,-6.4,1,"head"]],[11,["g1020",1154,1,0,0,1,30.85,-6.4,1,"head"]],[12,["g1020",1154,1,0,0,1,30.65,-6.4,1,"head"]],[13,["g1020",1154,1,0,0,1,30.45,-6.4,1,"head"]],[14,["g1020",1154,1,0,0,1,30.25,-6.4,1,"head"]],[15,["g1020",1154,1,0,0,1,30.05,-6.4,1,"head"]],[16,["g1020",1154,1,0,0,1,29.85,-6.4,1,"head"]],[17,["g1020",1154,1,0,0,1,29.65,-6.4,1,"head"]],[18,["g1020",1154,1,0,0,1,29.45,-6.4,1,"head"]],[19,["g1020",1154,1,0,0,1,29.25,-6.4,1,"head"]],[20,["g1020",1154,1,0,0,1,29.05,-6.4,1,"head"]],[21,["g1020",1154,1,0,0,1,28.85,-6.4,1,"head"]]]},{"d":3,"k":[[1,["g1022",1155,1,0,0,1,-6.55,-19,1,"pic"]],[2,["g1022",1155,0.99591,0,0,1.0,-5.95,-19,1,"pic"]],[3,["g1022",1155,0.99181,0,0,1.0,-5.35,-19,1,"pic"]],[4,["g1022",1155,0.98772,0,0,1.0,-4.75,-19,1,"pic"]],[5,["g1022",1155,0.98361,0,0,1.0,-4.15,-19,1,"pic"]],[6,["g1022",1155,0.97952,0,0,1.0,-3.55,-19,1,"pic"]],[7,["g1022",1155,0.97543,0,0,1.0,-3,-19,1,"pic"]],[8,["g1022",1155,0.97133,0,0,1.0,-2.4,-19,1,"pic"]],[9,["g1022",1155,0.96724,0,0,1.0,-1.8,-19,1,"pic"]],[10,["g1022",1155,0.96313,0,0,1.0,-1.2,-19,1,"pic"]],[11,["g1022",1155,0.95905,0,0,1.0,-0.6,-19,1,"pic"]],[12,["g1022",1155,0.9631,0,0,1.0,-1.2,-19,1,"pic"]],[13,["g1022",1155,0.96722,0,0,1.0,-1.8,-19,1,"pic"]],[14,["g1022",1155,0.9713,0,0,1.0,-2.4,-19,1,"pic"]],[15,["g1022",1155,0.97542,0,0,1.0,-3,-19,1,"pic"]],[16,["g1022",1155,0.97949,0,0,1.0,-3.55,-19,1,"pic"]],[17,["g1022",1155,0.9836,0,0,1.0,-4.15,-19,1,"pic"]],[18,["g1022",1155,0.98769,0,0,1.0,-4.75,-19,1,"pic"]],[19,["g1022",1155,0.99179,0,0,1.0,-5.35,-19,1,"pic"]],[20,["g1022",1155,0.99588,0,0,1.0,-5.95,-19,1,"pic"]],[21,["g1022",1155,1,0,0,1,-6.55,-19,1,"pic"]]]},{"c":"fvg1025_0"}]},"g1020":{"n":1,"L":[{"c":"fvg1020_0"}]},"g1022":{"n":1,"L":[{"c":"fvg1022_0"}]},"g434":{"n":11,"L":[{"d":1,"k":[[1,["g429",253,1.0,0,0,0.99944,0,0.05,1,"s"]],[2,null],[4,["g429",257,1.0,0,0,0.99944,0,0.05,1,"s"]]],"c":"fvg434_0"},{"d":3,"k":[[1,["g431",254,1.0,0,0,1.35498,-47.1,-192.5,1,"p"]],[2,null],[4,["g431",258,1.0,0,0,1.35498,-47.1,-192.5,1,"p"]],[5,["g431",258,1.0,0,0,1.25069,-47.1,-179.2,1,"p"]],[6,["g431",258,1.0,0,0,1.14639,-47.1,-165.95,1,"p"]],[7,["g431",258,1.0,0,0,1.04218,-47.1,-152.65,1,"p"]],[8,["g431",258,1.0,0,0,1.02107,-47.1,-155.15,1,"p"]],[9,["g431",258,1,0,0,1,-47.1,-157.6,1,"p"]],[10,["g431",258,1,0,0,1,-47.1,-156.5,1,"p"]],[11,["g431",258,1,0,0,1,-47.1,-155.4,1,"p"]]]}],"sc":{"1":[["stop"]],"11":[["stop"]]}},"g429":{"n":1,"L":[{"c":"fvg429_0"}]},"g431":{"n":1,"L":[{"c":"fvg431_0"}]},"g1028":{"n":1,"L":[{"c":"fvg1028_0"}]},"g1018":{"n":1,"L":[{"c":"fvg1018_0"}]},"g1377":{"n":1,"L":[{"c":"fvg1377_0"}]},"g1558":{"n":1,"L":[{"c":"fvg1558_0"}]},"g606":{"n":1,"L":[{"c":"fvg606_0"}]},"g986":{"n":1,"L":[{"c":"fvg986_0"}]},"g1246":{"n":1,"L":[{"c":"fvg1246_0"}]},"g1118":{"n":1,"L":[{"c":"fvg1118_0"}]},"g1406":{"n":1,"L":[{"c":"fvg1406_0"}]},"g1269":{"n":1,"L":[{"c":"fvg1269_0"}]},"g795":{"n":1,"L":[{"c":"fvg795_0"}]},"g1387":{"n":1,"L":[{"c":"fvg1387_0"}]},"g793":{"n":8,"L":[{"d":1,"k":[[1,["g777",875,1,0,0,1,0,0,1,"mask"]],[5,["g788",879,1,0,0,1,-7.3,-3.5,1,""]],[7,null]],"mk":1,"c":"fvg793_0"},{"c":"fvg793_1","mq":0}]},"g777":{"n":1,"L":[{"c":"fvg777_0"}]},"g788":{"n":1,"L":[{"c":"fvg788_0"}]},"g1390":{"n":1,"L":[{"c":"fvg1390_0"}]},"g1359":{"n":20,"L":[{"c":"fvg1359_0"}],"sc":{"20":[["removeChild"]]}},"g898":{"n":1,"L":[{"c":"fvg898_0"}]},"g897":{"n":1,"L":[{"d":1,"k":[[1,["g896",1017,1,0,0,1,0,0,1,"d"]]]}]},"g896":{"n":1,"L":[{"c":"fvg896_0"}]},"g592":{"n":11,"L":[{"c":"fvg592_0"}]},"g1349":{"n":49,"L":[{"c":"fvg1349_0"}],"lab":{"death":22},"sc":{"21":[["gotoAndPlay",1]],"23":[["removeChild"]]}},"g1332":{"n":1,"L":[{"d":1,"k":[[1,["g1331",1547,0.5,0,0,0.5,-0.05,0,1,"p"]]]}]},"g1331":{"n":28,"L":[{"c":"fvg1331_0"}],"sc":{"28":[["gotoAndPlay",1]]}},"g1343":{"n":1,"L":[{"c":"fvg1343_0"}]},"g1334":{"n":1,"L":[{"c":"fvg1334_0"}]},"g1340":{"n":1,"L":[{"c":"fvg1340_0"}]},"g1302":{"n":6,"L":[{"c":"fvg1302_0"}],"sc":{"6":[["removeChild"]]}},"g1299":{"n":1,"L":[{"c":"fvg1299_0"}]},"g1338":{"n":1,"L":[{"c":"fvg1338_0"}]},"g1373":{"n":20,"L":[{"d":1,"k":[[1,["g1372",1583,0.0,1.0,-1.0029,0.0,0,0,1,""]],[2,["g1372",1583,0.0,0.93797,-1.00288,0.0,-1.65,0,1,""]],[3,["g1372",1583,0.0,0.87595,-1.00288,0.0,-3.35,0,1,""]],[4,["g1372",1583,0.0,0.8139,-1.00288,0.0,-5,0,1,""]],[5,["g1372",1583,0.0,0.75188,-1.0029,0.0,-6.7,0,1,""]],[6,["g1372",1583,0.0,0.7684,-1.00288,0.0,-7.4,0,0.9336,""]],[7,["g1372",1583,0.0,0.78494,-1.00288,0.0,-8.1,0,0.8672,""]],[8,["g1372",1583,0.0,0.80148,-1.00288,0.0,-8.85,0,0.8008,""]],[9,["g1372",1583,0.0,0.81802,-1.00288,0.0,-9.55,0,0.7344,""]],[10,["g1372",1583,0.0,0.83456,-1.00288,0.0,-10.3,0,0.668,""]],[11,["g1372",1583,0.0,0.8511,-1.00288,0.0,-11,0,0.6016,""]],[12,["g1372",1583,0.0,0.86765,-1.00288,0.0,-11.75,0,0.5352,""]],[13,["g1372",1583,0.0,0.8842,-1.00288,0.0,-12.45,0,0.4648,""]],[14,["g1372",1583,0.0,0.90074,-1.00288,0.0,-13.2,0,0.3984,""]],[15,["g1372",1583,0.0,0.91728,-1.00288,0.0,-13.9,0,0.332,""]],[16,["g1372",1583,0.0,0.93382,-1.00288,0.0,-14.65,0,0.2656,""]],[17,["g1372",1583,0.0,0.95036,-1.00288,0.0,-15.35,0,0.1992,""]],[18,["g1372",1583,0.0,0.9669,-1.00288,0.0,-16.1,0,0.1328,""]],[19,["g1372",1583,0.0,0.98344,-1.00288,0.0,-16.8,0,0.0664,""]],[20,["g1372",1583,0.0,1.0,-1.0029,0.0,-17.6,0,0.0,""]]]}],"sc":{"20":[["removeChild"]]}},"g1372":{"n":12,"L":[{"c":"fvg1372_0"}],"sc":{"12":[["stop"]]}},"g1404":{"n":1,"L":[{"c":"fvg1404_0"}]},"g1820":{"n":3,"L":[{"c":"fvg1820_0"}]},"g1818":{"n":1,"L":[{"c":"fvg1818_0"}]},"g996":{"n":1,"L":[{"c":"fvg996_0"},{"d":4,"k":[[1,["g995",1128,1,0,0,1,-40.9,-3.45,1,""]]]},{"d":8,"k":[[1,["g995",1129,1,0,0,1,-12.25,-3.45,1,""]]]}]},"g995":{"n":3,"L":[{"c":"fvg995_0"}]},"g1016":{"n":39,"L":[{"c":"fvg1016_0"}],"lab":{"walk":5,"ouch":19,"land":27},"sc":{"1":[["stop"]],"37":[["gotoAndStop",1]]}},"g1563":{"n":1,"L":[{"c":"fvg1563_0"}]},"g1867":{"n":1,"L":[{"c":"fvg1867_0"}]},"g1777":{"n":1,"L":[{"c":"fvg1777_0"}]},"g1368":{"n":16,"L":[{"c":"fvg1368_0"},{"d":3,"k":[[1,["g1365",1578,1,0,0,1,-0.65,-1.2,1,"eye"]]]}],"sc":{"1":[["stop"]],"16":[["gotoAndPlay",1]]}},"g1365":{"n":9,"L":[{"c":"fvg1365_0"}],"sc":{"1":[["stop"]],"9":[["gotoAndStop",1]]}},"g1556":{"n":25,"L":[{"d":1,"k":[[2,["g1555",1785,0.04411,0,0,1.0,16,25,1,"card"]],[8,["g1555",1785,0.38821,0,0,1.0,16,25,1,"card"]],[9,["g1555",1785,0.65587,0,0,1.0,16,25,1,"card"]],[10,["g1555",1785,0.84706,0,0,1.0,16,25,1,"card"]],[11,["g1555",1785,0.96176,0,0,1.0,16,25,1,"card"]],[12,["g1555",1785,1,0,0,1,16,25,1,"card"]],[13,["g1555",1785,0.97392,0,0,1.0,16,25,1,"card"]],[14,["g1555",1785,0.89575,0,0,1.0,16,25,1,"card"]],[15,["g1555",1785,0.76544,0,0,1.0,16,25,1,"card"]],[16,["g1555",1785,0.58299,0,0,1.0,16,25,1,"card"]],[17,["g1555",1785,0.34845,0,0,1.0,16,25,1,"card"]],[18,["g1555",1785,0.06177,0,0,1.0,16,25,1,"card"]],[19,null]]},{"c":"fvg1556_0"}],"lab":{"face":2,"back":13},"sc":{"1":[["stop"]],"2":[["js","this.e('card').gotoAndStop(this.obj.id+2)"]],"12":[["stop"]]}},"g1555":{"n":10,"L":[{"c":"fvg1555_0"}]},"g1361":{"n":1,"L":[{"c":"fvg1361_0"}]},"g604":{"n":2,"L":[{"c":"fvg604_0"}]},"g596":{"n":1,"L":[{"c":"fvg596_0"}]},"g982":{"n":6,"L":[{"c":"fvg982_0"}]},"g1242":{"n":1,"L":[{"c":"fvg1242_0"}]},"g1240":{"n":10,"L":[{"c":"fvg1240_0"}],"sc":{"3":[["stop"]],"7":[["stop"]]}},"g1244":{"n":47,"L":[{"d":1,"k":[[1,["g390",1418,1,0,0,1,1.05,-20.95,1,"b"]],[2,["g390",1418,1,0,0,1,1.05,-21.35,1,"b"]],[3,["g390",1418,1,0,0,1,1.05,-21.75,1,"b"]],[4,["g390",1418,1,0,0,1,1.05,-22.15,1,"b"]],[5,["g390",1418,1,0,0,1,1.05,-22.55,1,"b"]],[6,["g390",1418,1,0,0,1,1.05,-22.95,1,"b"]],[7,["g390",1418,1,0,0,1,1.05,-23.35,1,"b"]],[8,["g390",1418,1,0,0,1,1.05,-23.75,1,"b"]],[9,["g390",1418,1,0,0,1,1.05,-24.15,1,"b"]],[10,["g390",1418,1,0,0,1,1.05,-24.55,1,"b"]],[11,["g390",1418,1,0,0,1,1.05,-24.95,1,"b"]],[12,["g390",1418,1,0,0,1,1.05,-24.55,1,"b"]],[13,["g390",1418,1,0,0,1,1.05,-24.15,1,"b"]],[14,["g390",1418,1,0,0,1,1.05,-23.75,1,"b"]],[15,["g390",1418,1,0,0,1,1.05,-23.35,1,"b"]],[16,["g390",1418,1,0,0,1,1.05,-22.95,1,"b"]],[17,["g390",1418,1,0,0,1,1.05,-22.55,1,"b"]],[18,["g390",1418,1,0,0,1,1.05,-22.15,1,"b"]],[19,["g390",1418,1,0,0,1,1.05,-21.75,1,"b"]],[20,["g390",1418,1,0,0,1,1.05,-21.35,1,"b"]],[21,["g390",1418,1,0,0,1,1.05,-20.95,1,"b"]],[26,["g390",1418,0.99765,0.06548,-0.06548,0.99765,1.35,-21,1,"b"]],[27,["g390",1418,0.991,0.13065,-0.13065,0.991,1.55,-20.95,1,"b"]],[35,["g390",1418,0.99368,0.10898,-0.10898,0.99368,1.4,-20.95,1,"b"]],[36,["g390",1418,0.99586,0.08725,-0.08725,0.99586,1.35,-21,1,"b"]],[37,["g390",1418,0.99762,0.06549,-0.06549,0.99762,1.25,-21,1,"b"]],[38,["g390",1418,0.99887,0.04369,-0.04369,0.99887,1.1,-21,1,"b"]],[39,["g390",1418,0.99965,0.02185,-0.02185,0.99965,1.05,-21,1,"b"]],[40,["g390",1418,1,0,0,1,1.05,-20.95,1,"b"]]]},{"d":3,"k":[[1,["g392",1419,1,0,0,1,5.55,-33.55,1,"a1"]],[2,["g392",1419,0.99863,0.05234,-0.05234,0.99863,5.5,-33.95,1,"a1"]],[3,["g392",1419,0.99452,0.10452,-0.10452,0.99452,5.55,-34.35,1,"a1"]],[4,["g392",1419,0.98769,0.15643,-0.15643,0.98769,5.55,-34.75,1,"a1"]],[5,["g392",1419,0.97813,0.2079,-0.2079,0.97813,5.55,-35.15,1,"a1"]],[6,["g392",1419,0.96591,0.2588,-0.2588,0.96591,5.5,-35.5,1,"a1"]],[7,["g392",1419,0.95105,0.30901,-0.30901,0.95105,5.5,-35.9,1,"a1"]],[8,["g392",1419,0.93358,0.35835,-0.35835,0.93358,5.55,-36.3,1,"a1"]],[9,["g392",1419,0.91354,0.40672,-0.40672,0.91354,5.55,-36.7,1,"a1"]],[10,["g392",1419,0.89101,0.45398,-0.45398,0.89101,5.55,-37.1,1,"a1"]],[11,["g392",1419,0.86603,0.5,-0.5,0.86603,5.55,-37.5,1,"a1"]],[12,["g392",1419,0.89098,0.45396,-0.45396,0.89098,5.55,-37.15,1,"a1"]],[13,["g392",1419,0.91351,0.40672,-0.40672,0.91351,5.55,-36.75,1,"a1"]],[14,["g392",1419,0.93355,0.35834,-0.35834,0.93355,5.5,-36.35,1,"a1"]],[15,["g392",1419,0.95102,0.30901,-0.30901,0.95102,5.5,-35.95,1,"a1"]],[16,["g392",1419,0.96588,0.2588,-0.2588,0.96588,5.55,-35.55,1,"a1"]],[17,["g392",1419,0.9781,0.2079,-0.2079,0.9781,5.5,-35.2,1,"a1"]],[18,["g392",1419,0.98764,0.15642,-0.15642,0.98764,5.5,-34.8,1,"a1"]],[19,["g392",1419,0.99448,0.10452,-0.10452,0.99448,5.5,-34.4,1,"a1"]],[20,["g392",1419,0.9986,0.05234,-0.05234,0.9986,5.5,-34,1,"a1"]],[21,["g392",1419,1,0,0,1,5.55,-33.55,1,"a1"]],[26,["g392",1419,0.94153,-0.3345,0.3345,0.94153,6.2,-36.05,1,"a1"]],[27,["g392",1419,0.77458,-0.62993,0.62993,0.77458,6.8,-38.55,1,"a1"]],[28,null],[29,["g392",1423,-0.40695,0.91025,-0.91025,-0.40695,6.75,-38.75,1,"a1"]],[30,["g392",1423,-0.53893,0.83829,-0.83829,-0.53893,6.7,-38.75,1,"a1"]],[31,["g392",1423,-0.65855,0.74734,-0.74734,-0.65855,6.8,-38.8,1,"a1"]],[35,["g392",1423,-0.33252,0.93962,-0.93962,-0.33252,6.5,-38,1,"a1"]],[36,["g392",1423,0.0419,0.99649,-0.99649,0.0419,6.25,-37.1,1,"a1"]],[37,["g392",1423,0.4108,0.90956,-0.90956,0.4108,6.05,-36.25,1,"a1"]],[38,["g392",1423,0.72086,0.69113,-0.69113,0.72086,5.8,-35.3,1,"a1"]],[39,["g392",1423,0.9272,0.37271,-0.37271,0.9272,5.55,-34.35,1,"a1"]],[40,["g392",1423,1,0,0,1,5.55,-33.55,1,"a1"]]]},{"c":"fvg1244_0"},{"d":5,"k":[[1,["g392",1420,-1.0,0,0,1.0,-2.65,-33.55,1,"a0"]],[2,["g392",1420,-0.9969,0.07846,0.07846,0.9969,-2.65,-33.95,1,"a0"]],[3,["g392",1420,-0.98769,0.15642,0.15642,0.98769,-2.65,-34.35,1,"a0"]],[4,["g392",1420,-0.97237,0.23344,0.23344,0.97237,-2.65,-34.75,1,"a0"]],[5,["g392",1420,-0.95105,0.30901,0.30901,0.95105,-2.6,-35.15,1,"a0"]],[6,["g392",1420,-0.92387,0.38268,0.38268,0.92387,-2.6,-35.55,1,"a0"]],[7,["g392",1420,-0.89098,0.45398,0.45398,0.89098,-2.7,-35.95,1,"a0"]],[8,["g392",1420,-0.85262,0.52248,0.52248,0.85262,-2.7,-36.4,1,"a0"]],[9,["g392",1420,-0.80899,0.58777,0.58777,0.80899,-2.7,-36.75,1,"a0"]],[10,["g392",1420,-0.76039,0.64941,0.64941,0.76039,-2.7,-37.15,1,"a0"]],[11,["g392",1420,-0.70711,0.70711,0.70711,0.70711,-2.6,-37.55,1,"a0"]],[12,["g392",1420,-0.76036,0.6494,0.6494,0.76036,-2.55,-37.2,1,"a0"]],[13,["g392",1420,-0.80896,0.58774,0.58774,0.80896,-2.55,-36.8,1,"a0"]],[14,["g392",1420,-0.85257,0.52246,0.52246,0.85257,-2.6,-36.4,1,"a0"]],[15,["g392",1420,-0.89093,0.45398,0.45398,0.89093,-2.6,-36,1,"a0"]],[16,["g392",1420,-0.92384,0.38266,0.38266,0.92384,-2.6,-35.5,1,"a0"]],[17,["g392",1420,-0.951,0.30899,0.30899,0.951,-2.6,-35.1,1,"a0"]],[18,["g392",1420,-0.97234,0.23343,0.23343,0.97234,-2.6,-34.75,1,"a0"]],[19,["g392",1420,-0.98764,0.1564,0.1564,0.98764,-2.6,-34.35,1,"a0"]],[20,["g392",1420,-0.99687,0.07846,0.07846,0.99687,-2.6,-33.9,1,"a0"]],[21,["g392",1420,-1.0,0,0,1.0,-2.65,-33.55,1,"a0"]],[26,["g392",1420,-0.94997,0.3098,0.3098,0.94997,-2.05,-33.6,1,"a0"]],[27,["g392",1420,-0.80647,0.58862,0.58862,0.80647,-1.35,-33.55,1,"a0"]],[28,null],[29,["g392",1424,-0.80455,-0.03871,-0.04791,0.99568,-1.4,-33.6,1,"a0"]],[30,["g392",1424,-0.80226,-0.07056,-0.08733,0.99284,-1.45,-33.65,1,"a0"]],[31,["g392",1424,-0.79875,-0.10231,-0.12663,0.98849,-1.4,-33.6,1,"a0"]],[35,["g392",1424,-0.83299,-0.08878,-0.10567,0.99147,-1.65,-33.65,1,"a0"]],[36,["g392",1424,-0.86702,-0.07382,-0.08466,0.99408,-1.85,-33.6,1,"a0"]],[37,["g392",1424,-0.90079,-0.05746,-0.06355,0.99623,-2.05,-33.6,1,"a0"]],[38,["g392",1424,-0.93422,-0.03969,-0.04242,0.99791,-2.35,-33.6,1,"a0"]],[39,["g392",1424,-0.9673,-0.02055,-0.02121,0.99918,-2.5,-33.55,1,"a0"]],[40,["g392",1424,-1.0,0,0,1.0,-2.65,-33.55,1,"a0"]]]},{"d":7,"k":[[1,["g394",1421,1,0,0,1,0.05,-46.5,1,"h"]],[2,["g394",1421,1,0,0,1,0.05,-46.9,1,"h"]],[3,["g394",1421,1,0,0,1,0.05,-47.3,1,"h"]],[4,["g394",1421,1,0,0,1,0.05,-47.7,1,"h"]],[5,["g394",1421,1,0,0,1,0.05,-48.1,1,"h"]],[6,["g394",1421,1,0,0,1,0.05,-48.5,1,"h"]],[7,["g394",1421,1,0,0,1,0.05,-48.9,1,"h"]],[8,["g394",1421,1,0,0,1,0.05,-49.3,1,"h"]],[9,["g394",1421,1,0,0,1,0.05,-49.7,1,"h"]],[10,["g394",1421,1,0,0,1,0.05,-50.1,1,"h"]],[11,["g394",1421,1,0,0,1,0.05,-50.5,1,"h"]],[12,["g394",1421,1,0,0,1,0.05,-50.1,1,"h"]],[13,["g394",1421,1,0,0,1,0.05,-49.7,1,"h"]],[14,["g394",1421,1,0,0,1,0.05,-49.3,1,"h"]],[15,["g394",1421,1,0,0,1,0.05,-48.9,1,"h"]],[16,["g394",1421,1,0,0,1,0.05,-48.5,1,"h"]],[17,["g394",1421,1,0,0,1,0.05,-48.1,1,"h"]],[18,["g394",1421,1,0,0,1,0.05,-47.7,1,"h"]],[19,["g394",1421,1,0,0,1,0.05,-47.3,1,"h"]],[20,["g394",1421,1,0,0,1,0.05,-46.9,1,"h"]],[21,["g394",1421,1,0,0,1,0.05,-46.5,1,"h"]],[26,["g394",1421,1,0,0,1,0.7,-44,1,"h"]],[27,["g394",1421,1,0,0,1,1.3,-41.5,1,"h"]],[30,["g394",1421,1,0,0,1,1.3,-41,1,"h"]],[31,["g394",1421,1,0,0,1,1.3,-40.5,1,"h"]],[35,["g394",1421,1,0,0,1,1.1,-41.5,1,"h"]],[36,["g394",1421,1,0,0,1,0.9,-42.5,1,"h"]],[37,["g394",1421,1,0,0,1,0.7,-43.5,1,"h"]],[38,["g394",1421,1,0,0,1,0.45,-44.5,1,"h"]],[39,["g394",1421,1,0,0,1,0.25,-45.5,1,"h"]],[40,["g394",1421,1,0,0,1,0.05,-46.5,1,"h"]]]}],"lab":{"shoot":25},"sc":{"25":[["stop"]]}},"g390":{"n":1,"L":[{"c":"fvg390_0"}]},"g392":{"n":1,"L":[{"c":"fvg392_0"}]},"g394":{"n":1,"L":[{"c":"fvg394_0"}]},"g1233":{"n":5,"L":[{"c":"fvg1233_0"}]},"g1116":{"n":4,"L":[{"d":1,"k":[[3,["g421",1250,1,0,0,1,6,6.5,1,"o"]],[4,["g1115",1252,1,0,0,1,6,3.6,1,"d"]]],"c":"fvg1116_0"},{"c":"fvg1116_1"},{"d":3,"k":[[3,["g423",1251,1,0,0,1,6,4,1,"b"]],[4,null]]}]},"g421":{"n":1,"L":[{"c":"fvg421_0"}]},"g1115":{"n":5,"L":[{"c":"fvg1115_0"}]},"g423":{"n":1,"L":[{"c":"fvg423_0"}]},"g628":{"n":1,"L":[{"c":"fvg628_0"}]},"g1385":{"n":1,"L":[{"c":"fvg1385_0"}]},"g1402":{"n":4,"L":[{"c":"fvg1402_0"},{"d":5,"k":[[1,["g1396",1600,1.0,0,0,0.9984,65.4,85.15,1,"trapped"]],[4,null]]}],"sc":{"1":[["stop"]],"4":[["stop"]]}},"g1396":{"n":1,"L":[{"c":"fvg1396_0"}]},"g1394":{"n":16,"L":[{"c":"fvg1394_0"}],"sc":{"16":[["gotoAndPlay",1]]}},"g2397":{"n":6,"L":[{"c":"fvg2397_0"}]},"g1267":{"n":1,"L":[{"c":"fvg1267_0"},{"d":3,"k":[[1,["g1265",1446,0.88084,0,0,0.43721,-0.2,-5.7,1,"h"]]]},{"c":"fvg1267_1"}]},"g1265":{"n":1,"L":[{"d":1,"k":[[1,["g1264",1444,1,0,0,1,0,0,1,"h"]]]}]},"g1264":{"n":1,"L":[{"c":"fvg1264_0"}]},"g1260":{"n":2,"L":[{"c":"fvg1260_0"}]},"g601":{"n":1,"L":[{"c":"fvg601_0"}]},"g600":{"n":2,"L":[{"c":"fvg600_0"}]},"g597":{"n":15,"L":[{"c":"fvg597_0"}],"sc":{"2":[["removeChild"]]}},"h162":{"n":1,"L":[{"c":"fvh162_0"}],"nom":"CarBg"},"h154":{"n":11,"L":[{"c":"fvh154_0"},{"d":11,"k":[[1,["h153",173,-1.21838,0,0,1.21838,264.9,259.7,1,"c2"]],[3,["h153",173,-1.21838,0,0,1.21838,266.25,259.3,1,"c2"]],[4,["h153",173,-1.21838,0,0,1.21838,267.55,258.95,1,"c2"]],[5,["h153",173,-1.21838,0,0,1.21838,268.9,258.55,1,"c2"]],[6,["h153",173,-1.21838,0,0,1.21838,266.9,259,1,"c2"]],[7,["h153",173,-1.21838,0,0,1.21838,264.9,259.35,1,"c2"]],[8,["h153",173,-1.21838,0,0,1.21838,262.9,259.7,1,"c2"]],[9,["h153",173,-1.21838,0,0,1.21838,263.5,259.7,1,"c2"]],[10,["h153",173,-1.21838,0,0,1.21838,264.2,259.7,1,"c2"]],[11,["h153",173,-1.21838,0,0,1.21838,264.9,259.7,1,"c2"]]]}],"sc":{"1":[["stop"]]},"nom":"Car"},"h153":{"n":8,"L":[{"d":1,"k":[[1,["h145",160,1,0,0,1,22.95,-5.65,1,""]],[2,null]],"c":"fvh153_0"},{"c":"fvh153_1"}],"sc":{"1":[["stop"]]},"nom":"hiko_fla.voituremoiti_77"},"h145":{"n":21,"L":[{"c":"fvh145_0"}],"sc":{"21":[["stop"]]},"nom":"hiko_fla.explode_78"},"h127":{"n":23,"L":[{"c":"fvh127_0"},{"d":2,"k":[[1,["h107",142,-0.27744,0,0,0.27744,150.2,263.4,1,"sub"]],[15,["h126",144,-0.27744,0,0,0.27744,150.2,263.4,1,"sub"]]]},{"d":91,"k":[[1,["h109",143,-0.27744,0,0,0.27744,152.4,247.15,0.0,"box"]]]}],"lab":{"stand":1,"punch":15},"sc":{"1":[["stop"]]},"nom":"CarFighter"},"h107":{"n":37,"L":[{"c":"fvh107_0"},{"d":3,"k":[[1,["h22",63,-0.35094,-0.92458,-0.92455,0.35092,-33.05,-78,1,""]],[2,["h22",63,-0.39101,-0.90735,-0.90733,0.39101,-30.9,-77.2,1,""]],[3,["h22",63,-0.43077,-0.88939,-0.88934,0.43076,-28.8,-76.45,1,""]],[4,["h22",63,-0.47346,-0.86916,-0.86913,0.47342,-26.65,-75.7,1,""]],[5,["h22",63,-0.47722,-0.86671,-0.8667,0.4772,-20.7,-76.9,1,""]],[6,["h22",63,-0.48175,-0.86533,-0.86533,0.48175,-15,-78,1,""]],[7,["h22",63,-0.48877,-0.86226,-0.86224,0.48875,-10.65,-78.9,1,""]],[8,["h22",63,-0.49065,-0.86319,-0.86317,0.49066,-8.65,-79.3,1,""]],[9,["h22",63,-0.48936,-0.86232,-0.8623,0.48933,-11.7,-79.3,1,""]],[10,["h22",63,-0.48936,-0.86232,-0.8623,0.48933,-13.5,-79.3,1,""]],[11,["h22",63,-0.49065,-0.86319,-0.86317,0.49066,-14.1,-79.3,1,""]],[12,["h22",63,-0.48608,-0.86459,-0.86285,0.48911,-14.15,-79.75,1,""]],[13,["h22",63,-0.48227,-0.86763,-0.86571,0.48573,-14.35,-80.55,1,""]],[14,["h22",63,-0.47533,-0.87263,-0.87041,0.47935,-14.6,-81.6,1,""]],[15,["h22",63,-0.4682,-0.87776,-0.87369,0.47571,-14.95,-82.8,1,""]],[16,["h22",63,-0.46097,-0.88287,-0.877,0.47208,-15.2,-84,1,""]],[17,["h22",63,-0.45375,-0.88786,-0.88174,0.46552,-15.45,-85.2,1,""]],[18,["h22",63,-0.44669,-0.8925,-0.88469,0.46194,-15.75,-86.15,1,""]],[19,["h22",63,-0.44577,-0.89497,-0.88708,0.46132,-15.85,-86.7,1,""]],[20,["h22",63,-0.45038,-0.89119,-0.88318,0.46588,-16.55,-87.3,1,""]],[21,["h22",63,-0.45471,-0.88901,-0.88091,0.47018,-17.3,-87.95,1,""]],[22,["h22",63,-0.46193,-0.88528,-0.87704,0.47736,-18,-88.5,1,""]],[23,["h22",63,-0.46622,-0.88306,-0.87474,0.4816,-18.55,-89.1,1,""]],[24,["h22",63,-0.47342,-0.87921,-0.8708,0.48869,-19.25,-89.75,1,""]],[25,["h22",63,-0.47769,-0.87694,-0.86841,0.49294,-20,-90.35,1,""]],[26,["h22",63,-0.48479,-0.87462,-0.86601,0.5,-20.7,-90.95,1,""]],[27,["h22",63,-0.48898,-0.87067,-0.86192,0.50417,-20.4,-90.1,1,""]],[28,["h22",63,-0.49692,-0.8661,-0.85722,0.51199,-20.05,-88.7,1,""]],[29,["h22",63,-0.50784,-0.85966,-0.85063,0.5228,-19.5,-87.15,1,""]],[30,["h22",63,-0.51578,-0.85484,-0.8457,0.53067,-19.1,-85.65,1,""]],[31,["h22",63,-0.52333,-0.85017,-0.84091,0.53812,-18.75,-84.3,1,""]],[32,["h22",63,-0.53014,-0.84769,-0.83832,0.54485,-18.55,-83.7,1,""]],[33,["h22",63,-0.52272,-0.8495,-0.84053,0.53703,-17.95,-83.2,1,""]],[34,["h22",63,-0.51433,-0.85283,-0.84622,0.52512,-17,-82.15,1,""]],[35,["h22",63,-0.50563,-0.85605,-0.85349,0.50996,-15.9,-81.1,1,""]],[36,["h22",63,-0.49701,-0.85919,-0.85884,0.49763,-14.8,-80,1,""]],[37,["h22",63,-0.49065,-0.86319,-0.86317,0.49066,-14.1,-79.3,1,""]]]},{"c":"fvh107_1"},{"d":14,"k":[[1,["h32",66,-0.61813,0.7737,-0.7737,-0.61813,15,-90.75,1,""]],[2,["h32",66,-0.62746,0.76453,-0.76453,-0.62746,16,-90,1,""]],[3,["h32",66,-0.6404,0.75417,-0.75417,-0.6404,16.9,-89.15,1,""]],[4,["h32",66,-0.65178,0.7469,-0.7469,-0.65178,17.85,-88.35,1,""]],[5,["h32",66,-0.68057,0.71996,-0.71996,-0.68057,23.45,-89.6,1,""]],[6,["h32",66,-0.70897,0.69342,-0.69342,-0.70897,28.65,-90.8,1,""]],[7,["h32",66,-0.73036,0.67198,-0.67198,-0.73036,32.75,-91.7,1,""]],[8,["h32",66,-0.74071,0.66356,-0.66356,-0.74071,34.55,-92.15,1,""]],[9,["h32",66,-0.73941,0.66254,-0.66254,-0.73941,34.5,-92.15,1,""]],[11,["h32",66,-0.74071,0.66356,-0.66356,-0.74071,34.55,-92.15,1,""]],[12,["h32",66,-0.73936,0.66246,-0.66246,-0.73936,34.4,-92.25,1,""]],[13,["h32",66,-0.73918,0.66231,-0.66231,-0.73918,34.15,-92.35,1,""]],[14,["h32",66,-0.73897,0.66209,-0.66209,-0.73897,33.75,-92.65,1,""]],[15,["h32",66,-0.73869,0.66187,-0.66187,-0.73869,33.4,-92.85,1,""]],[16,["h32",66,-0.7384,0.66161,-0.66161,-0.7384,33.05,-93.1,1,""]],[17,["h32",66,-0.7381,0.66135,-0.66135,-0.7381,32.7,-93.45,1,""]],[18,["h32",66,-0.73782,0.66112,-0.66112,-0.73782,32.25,-93.7,1,""]],[19,["h32",66,-0.73755,0.66087,-0.66087,-0.73755,31.85,-93.95,1,""]],[20,["h32",66,-0.73734,0.66068,-0.66068,-0.73734,31.55,-94.25,1,""]],[21,["h32",66,-0.73843,0.66167,-0.66167,-0.73843,31.45,-94.3,1,""]],[22,["h32",66,-0.73682,0.66022,-0.66022,-0.73682,31.35,-95.2,1,""]],[23,["h32",66,-0.73761,0.66093,-0.66093,-0.73761,31.15,-96.05,1,""]],[24,["h32",66,-0.73701,0.6604,-0.6604,-0.73701,31,-96.95,1,""]],[25,["h32",66,-0.73759,0.66092,-0.66092,-0.73759,30.9,-97.85,1,""]],[26,["h32",66,-0.73941,0.66254,-0.66254,-0.73941,30.7,-98.75,1,""]],[27,["h32",66,-0.7291,0.67128,-0.67128,-0.7291,31.25,-97.05,1,""]],[28,["h32",66,-0.71762,0.68341,-0.68341,-0.71762,31.9,-95.35,1,""]],[29,["h32",66,-0.70822,0.69299,-0.69299,-0.70822,32.4,-93.6,1,""]],[30,["h32",66,-0.6987,0.70244,-0.70244,-0.6987,33.05,-91.9,1,""]],[31,["h32",66,-0.68672,0.71404,-0.71404,-0.68672,33.6,-90.15,1,""]],[32,["h32",66,-0.6777,0.72469,-0.72469,-0.6777,34.15,-88.5,1,""]],[33,["h32",66,-0.68393,0.71695,-0.71695,-0.68393,34.2,-89,1,""]],[34,["h32",66,-0.69943,0.70256,-0.70256,-0.69943,34.25,-89.85,1,""]],[35,["h32",66,-0.71504,0.68748,-0.68748,-0.71504,34.35,-90.75,1,""]],[36,["h32",66,-0.73019,0.67216,-0.67216,-0.73019,34.45,-91.6,1,""]],[37,["h32",66,-0.74071,0.66356,-0.66356,-0.74071,34.55,-92.15,1,""]]]},{"d":16,"k":[[1,["h32~bfc0b4",67,-0.02174,0.82941,-0.82941,-0.02174,1.4,-99.1,1.0,""]],[2,["h32~bfc0b4",67,-0.02171,0.82936,-0.82936,-0.02171,2.45,-98.15,1.0,""]],[3,["h32~bfc0b4",67,-0.02173,0.82938,-0.82938,-0.02173,3.55,-97.25,1.0,""]],[4,["h32~bfc0b4",67,-0.02176,0.82947,-0.82947,-0.02176,4.6,-96.3,1.0,""]],[5,["h32~bfc0b4",67,-0.02174,0.82944,-0.82944,-0.02174,10.55,-97.25,1.0,""]],[6,["h32~bfc0b4",67,-0.02176,0.82948,-0.82948,-0.02176,16.1,-98.1,1.0,""]],[7,["h32~bfc0b4",67,-0.02177,0.8295,-0.8295,-0.02177,20.5,-98.8,1.0,""]],[8,["h32~bfc0b4",67,-0.0219,0.82957,-0.82957,-0.0219,22.4,-99.1,1.0,""]],[9,["h32~bfc0b4",67,-0.02177,0.8295,-0.8295,-0.02177,22.4,-99.1,1.0,""]],[11,["h32~bfc0b4",67,-0.0219,0.82957,-0.82957,-0.0219,22.4,-99.1,1.0,""]],[12,["h32~bfc0b4",67,-0.02177,0.8295,-0.8295,-0.02177,22.3,-99.3,1.0,""]],[13,["h32~bfc0b4",67,-0.02177,0.82948,-0.82948,-0.02177,22.05,-99.7,1.0,""]],[14,["h32~bfc0b4",67,-0.02176,0.82947,-0.82947,-0.02176,21.7,-100.35,1.0,""]],[15,["h32~bfc0b4",67,-0.02176,0.82945,-0.82945,-0.02176,21.35,-100.95,1.0,""]],[16,["h32~bfc0b4",67,-0.02176,0.82944,-0.82944,-0.02176,20.95,-101.65,1.0,""]],[17,["h32~bfc0b4",67,-0.02176,0.82942,-0.82942,-0.02176,20.55,-102.35,1.0,""]],[18,["h32~bfc0b4",67,-0.02176,0.82941,-0.82941,-0.02176,20.15,-103.05,1.0,""]],[19,["h32~bfc0b4",67,-0.02174,0.82939,-0.82939,-0.02174,19.8,-103.65,1.0,""]],[20,["h32~bfc0b4",67,-0.02174,0.82938,-0.82938,-0.02174,19.5,-104.2,1.0,""]],[21,["h32~bfc0b4",67,-0.02174,0.82945,-0.82945,-0.02174,19.35,-104.4,1.0,""]],[22,["h32~bfc0b4",67,-0.02173,0.82941,-0.82941,-0.02173,19.2,-104.65,1.0,""]],[23,["h32~bfc0b4",67,-0.02173,0.82941,-0.82941,-0.02173,19.05,-104.95,1.0,""]],[24,["h32~bfc0b4",67,-0.02174,0.82942,-0.82942,-0.02174,18.9,-105.2,1.0,""]],[25,["h32~bfc0b4",67,-0.02174,0.82942,-0.82942,-0.02174,18.75,-105.5,1.0,""]],[26,["h32~bfc0b4",67,-0.02177,0.8295,-0.8295,-0.02177,18.6,-105.75,1.0,""]],[27,["h32~bfc0b4",67,-0.02174,0.82944,-0.82944,-0.02174,19.1,-104.85,1.0,""]],[28,["h32~bfc0b4",67,-0.02174,0.82944,-0.82944,-0.02174,19.6,-104,1.0,""]],[29,["h32~bfc0b4",67,-0.02174,0.82944,-0.82944,-0.02174,20.15,-103.1,1.0,""]],[30,["h32~bfc0b4",67,-0.02174,0.82941,-0.82941,-0.02174,20.65,-102.2,1.0,""]],[31,["h32~bfc0b4",67,-0.02174,0.82941,-0.82941,-0.02174,21.15,-101.35,1.0,""]],[32,["h32~bfc0b4",67,-0.02177,0.82948,-0.82948,-0.02177,21.65,-100.45,1.0,""]],[33,["h32~bfc0b4",67,-0.02174,0.82942,-0.82942,-0.02174,21.75,-100.25,1.0,""]],[34,["h32~bfc0b4",67,-0.02176,0.82945,-0.82945,-0.02176,21.9,-99.95,1.0,""]],[35,["h32~bfc0b4",67,-0.02177,0.82947,-0.82947,-0.02177,22.1,-99.65,1.0,""]],[36,["h32~bfc0b4",67,-0.02179,0.82948,-0.82948,-0.02179,22.3,-99.3,1.0,""]],[37,["h32~bfc0b4",67,-0.0219,0.82957,-0.82957,-0.0219,22.4,-99.1,1.0,""]]]},{"c":"fvh107_2"},{"d":21,"k":[[1,["h38",69,-0.99236,-0.11317,-0.11317,0.99234,-35.5,-26.75,1,""]],[2,["h38",69,-0.99205,-0.11313,-0.11311,0.99203,-35.5,-26.8,1,""]],[3,["h38",69,-0.99213,-0.11311,-0.11311,0.99211,-35.55,-26.75,1,""]],[4,["h38",69,-0.99255,-0.1132,-0.1132,0.99254,-35.55,-26.75,1,""]],[5,["h38",69,-0.9924,-0.11319,-0.11319,0.99239,-35.55,-26.75,1,""]],[6,["h38",69,-0.99258,-0.11324,-0.11322,0.99257,-35.5,-26.75,1,""]],[7,["h38",69,-0.99275,-0.11325,-0.11325,0.99274,-35.5,-26.75,1,""]],[8,["h38",69,-0.99313,-0.11363,-0.11363,0.99312,-35.55,-26.75,1,""]],[9,["h38",69,-0.9928,-0.1133,-0.1133,0.99278,-35.5,-26.75,1,""]],[11,["h38",69,-0.99313,-0.11363,-0.11363,0.99312,-35.55,-26.75,1,""]],[12,["h38",69,-0.99277,-0.11328,-0.1133,0.99275,-35.5,-26.75,1,""]],[13,["h38",69,-0.99272,-0.11327,-0.11327,0.99271,-35.5,-26.75,1,""]],[14,["h38",69,-0.99265,-0.11325,-0.11325,0.99263,-35.5,-26.75,1,""]],[15,["h38",69,-0.99257,-0.11325,-0.11324,0.99255,-35.5,-26.75,1,""]],[16,["h38",69,-0.99249,-0.11322,-0.11322,0.99248,-35.55,-26.75,1,""]],[17,["h38",69,-0.9924,-0.11319,-0.11319,0.99239,-35.5,-26.75,1,""]],[18,["h38",69,-0.99232,-0.11316,-0.11316,0.99231,-35.5,-26.75,1,""]],[19,["h38",69,-0.99225,-0.11316,-0.11316,0.99223,-35.5,-26.75,1,""]],[20,["h38",69,-0.99219,-0.11314,-0.11313,0.99217,-35.5,-26.7,1,""]],[21,["h38",69,-0.99252,-0.1132,-0.1132,0.99251,-35.55,-26.75,1,""]],[22,["h38",69,-0.99222,-0.11314,-0.11314,0.9922,-35.55,-26.75,1,""]],[23,["h38",69,-0.99228,-0.11314,-0.11314,0.99226,-35.55,-26.75,1,""]],[24,["h38",69,-0.99232,-0.11314,-0.11314,0.99231,-35.55,-26.7,1,""]],[25,["h38",69,-0.99239,-0.11317,-0.11317,0.99237,-35.55,-26.7,1,""]],[26,["h38",69,-0.9928,-0.1133,-0.1133,0.99278,-35.55,-26.7,1,""]],[27,["h38",69,-0.99243,-0.11317,-0.11317,0.99242,-35.55,-26.7,1,""]],[28,["h38",69,-0.99242,-0.11317,-0.11317,0.9924,-35.55,-26.7,1,""]],[29,["h38",69,-0.9924,-0.11316,-0.11317,0.99239,-35.55,-26.7,1,""]],[30,["h38",69,-0.99239,-0.11316,-0.11317,0.99237,-35.55,-26.75,1,""]],[31,["h38",69,-0.99237,-0.11316,-0.11316,0.99236,-35.55,-26.75,1,""]],[32,["h38",69,-0.99272,-0.11325,-0.11325,0.99271,-35.55,-26.75,1,""]],[33,["h38",69,-0.99242,-0.11319,-0.11319,0.9924,-35.55,-26.75,1,""]],[34,["h38",69,-0.99252,-0.11319,-0.1132,0.99249,-35.55,-26.75,1,""]],[35,["h38",69,-0.99263,-0.11322,-0.11324,0.99261,-35.5,-26.75,1,""]],[36,["h38",69,-0.99274,-0.11327,-0.11327,0.99272,-35.5,-26.75,1,""]],[37,["h38",69,-0.99313,-0.11363,-0.11363,0.99312,-35.55,-26.75,1,""]]]},{"c":"fvh107_3"},{"d":31,"k":[[1,["h60",74,1.16399,-0.05188,0.05188,1.16399,5.5,-126.8,1,""]],[2,["h60",74,1.15842,-0.11778,0.14281,1.15681,6.9,-125.2,1,""]],[3,["h60",74,1.14853,-0.18784,0.23378,1.14255,8.15,-123.6,1,""]],[4,["h60",74,1.13513,-0.25777,0.32791,1.12093,9.5,-121.9,1,""]],[5,["h60",74,1.13641,-0.24745,0.30786,1.12491,17.25,-124.15,1,""]],[6,["h60",74,1.13823,-0.23804,0.2928,1.12831,24.05,-126.1,1,""]],[7,["h60",74,1.13914,-0.23286,0.28249,1.13052,29.05,-127.6,1,""]],[8,["h60",74,1.13982,-0.23315,0.27879,1.13216,31.15,-128.25,1,""]],[9,["h60",74,1.15347,-0.15303,0.1835,1.15067,29.55,-128.45,1,""]],[10,["h60",74,1.16196,-0.07674,0.09204,1.16168,28,-128.6,1,""]],[11,["h60",74,1.16547,0,0,1.16547,26.4,-128.85,1,""]],[12,["h60",74,1.16548,0,0,1.16548,26.4,-129.25,1,""]],[13,["h60",74,1.16548,0,0,1.16548,26.35,-130.2,1,""]],[14,["h60",74,1.16548,0,0,1.16548,26.3,-131.4,1,""]],[15,["h60",74,1.16548,0,0,1.16548,26.2,-132.75,1,""]],[16,["h60",74,1.16548,0,0,1.16548,26.15,-134.2,1,""]],[17,["h60",74,1.16548,0,0,1.16548,26.05,-135.7,1,""]],[18,["h60",74,1.16548,0,0,1.16548,26,-137.15,1,""]],[19,["h60",74,1.16548,0,0,1.16548,25.95,-138.55,1,""]],[20,["h60",74,1.16548,0,0,1.16548,25.9,-139.65,1,""]],[21,["h60",74,1.16548,0,0,1.16548,25.85,-140.2,1,""]],[22,["h60",74,1.16548,0,0,1.16548,25.8,-140.75,1,""]],[23,["h60",74,1.16548,0,0,1.16548,25.8,-141.35,1,""]],[24,["h60",74,1.16547,0,0,1.16547,25.75,-141.9,1,""]],[25,["h60",74,1.16547,0,0,1.16547,25.75,-142.5,1,""]],[26,["h60",74,1.16547,0,0,1.16547,25.7,-143.05,1,""]],[27,["h60",74,1.16548,0,0,1.16548,25.8,-141.35,1,""]],[28,["h60",74,1.16548,0,0,1.16548,25.85,-139.6,1,""]],[29,["h60",74,1.16548,0,0,1.16548,25.95,-137.9,1,""]],[30,["h60",74,1.16548,0,0,1.16548,26.05,-136.2,1,""]],[31,["h60",74,1.16548,0,0,1.16548,26.1,-134.45,1,""]],[32,["h60",74,1.16548,0,0,1.16548,26.2,-132.75,1,""]],[33,["h60",74,1.16548,0,0,1.16548,26.25,-132.25,1,""]],[34,["h60",74,1.16548,0,0,1.16548,26.25,-131.4,1,""]],[35,["h60",74,1.16547,0,0,1.16547,26.3,-130.4,1,""]],[36,["h60",74,1.16547,0,0,1.16547,26.35,-129.5,1,""]],[37,["h60",74,1.16547,0,0,1.16547,26.4,-128.85,1,""]]]},{"c":"fvh107_4"},{"d":44,"k":[[1,["h81",78,1.19722,-0.05336,0.05336,1.19722,-19.35,-100.5,1,""]],[2,["h81",78,1.19539,-0.07947,0.07947,1.19539,-17.9,-99.15,1,""]],[3,["h81",78,1.19275,-0.11026,0.11026,1.19275,-16.35,-97.65,1,""]],[4,["h81",78,1.18971,-0.14137,0.14137,1.18971,-14.85,-96.25,1,""]],[5,["h81",78,1.19427,-0.09413,0.09413,1.19427,-8.85,-98.8,1,""]],[6,["h81",78,1.1974,-0.04785,0.04785,1.1974,-3.15,-101.25,1,""]],[7,["h81",78,1.19856,-0.0117,0.0117,1.19856,1.3,-103.05,1,""]],[8,["h81",78,1.19878,0,0,1.19878,3.25,-103.8,1,""]],[9,["h81",78,1.19878,0,0,1.19878,1.6,-103.8,1,""]],[10,["h81",78,1.19878,0,0,1.19878,0.6,-103.8,1,""]],[11,["h81",78,1.19878,0,0,1.19878,0.25,-103.8,1,""]],[12,["h81",78,1.19878,0,0,1.19878,0.3,-104.2,1,""]],[13,["h81",78,1.19878,0,0,1.19878,0.35,-105.15,1,""]],[14,["h81",78,1.19878,0,0,1.19878,0.4,-106.35,1,""]],[15,["h81",78,1.19878,0,0,1.19878,0.5,-107.7,1,""]],[16,["h81",78,1.19878,0,0,1.19878,0.6,-109.2,1,""]],[17,["h81",78,1.19878,0,0,1.19878,0.7,-110.7,1,""]],[18,["h81",78,1.19878,0,0,1.19878,0.8,-112.15,1,""]],[19,["h81",78,1.19878,0,0,1.19878,0.9,-113.5,1,""]],[20,["h81",78,1.19878,0,0,1.19878,0.95,-114.65,1,""]],[21,["h81",78,1.19878,0,0,1.19878,1,-115.2,1,""]],[22,["h81",78,1.19878,0,0,1.19878,1.05,-115.75,1,""]],[23,["h81",78,1.19878,0,0,1.19878,1.1,-116.35,1,""]],[24,["h81",78,1.19878,0,0,1.19878,1.1,-116.9,1,""]],[25,["h81",78,1.19878,0,0,1.19878,1.15,-117.5,1,""]],[26,["h81",78,1.19878,0,0,1.19878,1.2,-118.05,1,""]],[27,["h81",78,1.19878,0,0,1.19878,1.1,-116.1,1,""]],[28,["h81",78,1.19878,0,0,1.19878,0.95,-114.2,1,""]],[29,["h81",78,1.19878,0,0,1.19878,0.85,-112.3,1,""]],[30,["h81",78,1.19878,0,0,1.19878,0.7,-110.4,1,""]],[31,["h81",78,1.19878,0,0,1.19878,0.6,-108.5,1,""]],[32,["h81",78,1.19878,0,0,1.19878,0.45,-106.65,1,""]],[33,["h81",78,1.19878,0,0,1.19878,0.35,-106.3,1,""]],[34,["h81",78,1.19878,0,0,1.19878,0.35,-105.65,1,""]],[35,["h81",78,1.19878,0,0,1.19878,0.3,-104.95,1,""]],[36,["h81",78,1.19878,0,0,1.19878,0.25,-104.25,1,""]],[37,["h81",78,1.19878,0,0,1.19878,0.25,-103.8,1,""]]]},{"c":"fvh107_5"},{"d":54,"k":[[1,["h25",83,-0.20226,-0.97154,0.97154,-0.20226,3.75,-84.9,1,"_col0"]],[2,["h25",83,-0.17314,-0.97684,0.97684,-0.17314,4.8,-84.15,1,"_col0"]],[3,["h25",83,-0.1472,-0.98141,0.98141,-0.1472,5.9,-83.35,1,"_col0"]],[4,["h25",83,-0.12149,-0.98566,0.98566,-0.12149,6.95,-82.6,1,"_col0"]],[5,["h25",83,-0.03989,-0.99265,0.99265,-0.03989,12.75,-84,1,"_col0"]],[6,["h25",83,0.03076,-0.99345,0.99345,0.03076,18.25,-85.35,1,"_col0"]],[7,["h25",83,0.0876,-0.99025,0.99025,0.0876,22.5,-86.35,1,"_col0"]],[8,["h25",83,0.11612,-0.98775,0.98775,0.11612,24.4,-86.8,1,"_col0"]],[9,["h25",83,0.11348,-0.98767,0.98767,0.11348,23.2,-86.75,1,"_col0"]],[10,["h25",83,0.11348,-0.98767,0.98767,0.11348,22.45,-86.75,1,"_col0"]],[11,["h25",83,0.11612,-0.98775,0.98775,0.11612,22.15,-86.8,1,"_col0"]],[12,["h25",83,0.10907,-0.98819,0.98819,0.10907,22.2,-87,1,"_col0"]],[13,["h25",83,0.09991,-0.98918,0.98918,0.09991,22.2,-87.65,1,"_col0"]],[14,["h25",83,0.08344,-0.99077,0.99077,0.08344,22.2,-88.45,1,"_col0"]],[15,["h25",83,0.06967,-0.99182,0.99182,0.06967,22.2,-89.35,1,"_col0"]],[16,["h25",83,0.0524,-0.99294,0.99294,0.0524,22.1,-90.2,1,"_col0"]],[17,["h25",83,0.03505,-0.9937,0.9937,0.03505,22.15,-91.15,1,"_col0"]],[18,["h25",83,0.01773,-0.9942,0.9942,0.01773,22.2,-92.05,1,"_col0"]],[19,["h25",83,0.00075,-0.99443,0.99443,0.00075,22.25,-92.95,1,"_col0"]],[20,["h25",83,-0.00905,-0.99434,0.99434,-0.00905,22.2,-93.7,1,"_col0"]],[21,["h25",83,-0.01669,-0.99426,0.99426,-0.01669,22.2,-94.05,1,"_col0"]],[22,["h25",83,-0.0307,-0.99393,0.99393,-0.0307,22.25,-94.65,1,"_col0"]],[23,["h25",83,-0.0442,-0.99345,0.99345,-0.0442,22.25,-95.25,1,"_col0"]],[24,["h25",83,-0.06094,-0.9926,0.9926,-0.06094,22.2,-95.95,1,"_col0"]],[25,["h25",83,-0.07442,-0.99174,0.99174,-0.07442,22.1,-96.55,1,"_col0"]],[26,["h25",83,-0.09143,-0.99069,0.99069,-0.09143,22.15,-97.2,1,"_col0"]],[27,["h25",83,-0.08286,-0.99113,0.99113,-0.08286,22.15,-96.7,1,"_col0"]],[28,["h25",83,-0.06522,-0.99245,0.99245,-0.06522,22.1,-95.6,1,"_col0"]],[29,["h25",83,-0.03932,-0.9938,0.9938,-0.03932,22.15,-94.1,1,"_col0"]],[30,["h25",83,-0.00925,-0.99455,0.99455,-0.00925,22.2,-92.2,1,"_col0"]],[31,["h25",83,0.01755,-0.99432,0.99432,0.01755,22.2,-90.4,1,"_col0"]],[32,["h25",83,0.04361,-0.99345,0.99345,0.04361,22.2,-88.9,1,"_col0"]],[33,["h25",83,0.05228,-0.99287,0.99287,0.05228,22.25,-88.65,1,"_col0"]],[34,["h25",83,0.06607,-0.99203,0.99203,0.06607,22.2,-88.1,1,"_col0"]],[35,["h25",83,0.08678,-0.9904,0.9904,0.08678,22.1,-87.65,1,"_col0"]],[36,["h25",83,0.10408,-0.98872,0.98872,0.10408,22.1,-87.1,1,"_col0"]],[37,["h25",83,0.11612,-0.98775,0.98775,0.11612,22.15,-86.8,1,"_col0"]]]},{"c":"fvh107_6"},{"d":60,"k":[[1,["h106",86,1.18011,-0.0526,0.0526,1.18011,-37.6,-136.9,1,""]],[2,["h106",86,1.17923,-0.06294,0.0941,1.18007,-36.65,-134.9,1,""]],[3,["h106",86,1.1781,-0.07797,0.14034,1.17819,-35.65,-132.85,1,""]],[4,["h106",86,1.17703,-0.09393,0.18776,1.1749,-34.7,-130.65,1,""]],[5,["h106",86,1.18063,-0.01056,0.16699,1.18381,-26.55,-134.15,1,""]],[6,["h106",86,1.17911,0.05666,0.15187,1.1911,-19.9,-137.15,1,""]],[7,["h106",86,1.17737,0.0881,0.14513,1.19482,-16.9,-138.5,1,""]],[8,["h106",86,1.17995,0.04718,0.07887,1.19112,-16.55,-139.55,1,""]],[9,["h106",86,1.18112,0.02098,0.0323,1.18658,-16.35,-140.3,1,""]],[10,["h106",86,1.18152,0.00525,0.0061,1.18297,-16.3,-140.8,1,""]],[11,["h106",86,1.18163,0,0,1.18163,-16.25,-141,1,""]],[12,["h106",86,1.18163,0,0,1.18163,-16.2,-141.4,1,""]],[13,["h106",86,1.18163,0,0,1.18163,-16.1,-142.4,1,""]],[14,["h106",86,1.18163,0,0,1.18163,-16,-143.7,1,""]],[15,["h106",86,1.18163,0,0,1.18163,-15.85,-145.2,1,""]],[16,["h106",86,1.18163,0,0,1.18163,-15.7,-146.75,1,""]],[17,["h106",86,1.18163,0,0,1.18163,-15.5,-148.4,1,""]],[18,["h106",86,1.18163,0,0,1.18163,-15.35,-149.95,1,""]],[19,["h106",86,1.18163,0,0,1.18163,-15.25,-151.45,1,""]],[20,["h106",86,1.18163,0,0,1.18163,-15.1,-152.65,1,""]],[21,["h106",86,1.18163,0,0,1.18163,-15.05,-153.3,1,""]],[22,["h106",86,1.18163,0,0,1.18163,-15,-153.7,1,""]],[23,["h106",86,1.18163,0,0,1.18163,-14.95,-154.05,1,""]],[24,["h106",86,1.18163,0,0,1.18163,-14.95,-154.45,1,""]],[25,["h106",86,1.18163,0,0,1.18163,-14.9,-154.8,1,""]],[26,["h106",86,1.18163,0,0,1.18163,-14.85,-155.2,1,""]],[27,["h106",86,1.18163,0,0,1.18163,-14.9,-154.6,1,""]],[28,["h106",86,1.18163,0,0,1.18163,-15.05,-153,1,""]],[29,["h106",86,1.18163,0,0,1.18163,-15.3,-150.8,1,""]],[30,["h106",86,1.18163,0,0,1.18163,-15.55,-148.3,1,""]],[31,["h106",86,1.18163,0,0,1.18163,-15.8,-145.8,1,""]],[32,["h106",86,1.18163,0,0,1.18163,-16,-143.6,1,""]],[33,["h106",86,1.18163,0,0,1.18163,-16.05,-143.2,1,""]],[34,["h106",86,1.18163,0,0,1.18163,-16.1,-142.65,1,""]],[35,["h106",86,1.18163,0,0,1.18163,-16.15,-142,1,""]],[36,["h106",86,1.18163,0,0,1.18163,-16.2,-141.35,1,""]],[37,["h106",86,1.18163,0,0,1.18163,-16.25,-141,1,""]]]}],"lab":{"loop":11},"sc":{"37":[["gotoAndPlay","loop"]],"1":[]},"nom":"hiko_fla.TankaRespire2Windamorti_80"},"h22":{"n":1,"L":[{"c":"fvh22_0"},{"c":"fvh22_1","mk":1},{"d":4,"k":[[1,["h21",15,1.63409,0.60696,-0.56775,1.52852,37.5,24.1,1,"_w13"]]],"mq":1}],"sc":{"1":[]},"nom":"hiko_fla.mainDmassue_82"},"h21":{"n":1,"L":[{"c":"fvh21_0"}]},"h32":{"n":11,"L":[{"c":"fvh32_0"}]},"h32~bfc0b4":{"n":11,"L":[{"c":"fvh32xbfc0b4_0"}]},"h38":{"n":12,"L":[{"c":"fvh38_0"}]},"h60":{"n":28,"L":[{"d":1,"k":[[1,["h53",30,0.93289,0,0,0.93289,-11,-27.75,1,""]],[2,["h53",30,0.93268,0.00864,-0.00864,0.93268,-11,-27.75,1,""]],[3,["h53",30,0.93208,0.02509,-0.02509,0.93208,-11,-27.75,1,""]],[4,["h53",30,0.93121,0.04144,-0.04144,0.93121,-11,-27.75,1,""]],[5,["h53",30,0.93062,0.05312,-0.05312,0.93062,-11,-27.75,1,""]],[6,["h53",30,0.93102,0.04501,-0.04501,0.93102,-10.95,-27.8,1,""]],[7,["h53",30,0.93175,0.03261,-0.03261,0.93175,-10.95,-27.75,1,""]],[8,["h53",30,0.9324,0.01689,-0.01689,0.9324,-11,-27.75,1,""]],[9,["h53",30,0.93277,0.00465,-0.00465,0.93277,-11,-27.85,1,""]],[10,["h53",30,0.93289,0,0,0.93289,-11,-27.75,1,""]],[11,["h53",30,0.93268,0.00864,-0.00864,0.93268,-11,-27.75,1,""]],[12,["h53",30,0.93208,0.02509,-0.02509,0.93208,-11,-27.75,1,""]],[13,["h53",30,0.93121,0.04144,-0.04144,0.93121,-11,-27.75,1,""]],[14,["h53",30,0.93062,0.05312,-0.05312,0.93062,-11,-27.75,1,""]],[15,["h53",30,0.93102,0.04501,-0.04501,0.93102,-10.95,-27.8,1,""]],[16,["h53",30,0.93175,0.03261,-0.03261,0.93175,-10.95,-27.75,1,""]],[17,["h53",30,0.9324,0.01689,-0.01689,0.9324,-11,-27.75,1,""]],[18,["h53",30,0.93277,0.00465,-0.00465,0.93277,-11,-27.85,1,""]],[19,["h53",30,0.93289,0,0,0.93289,-11,-27.75,1,""]],[20,["h53",30,0.93268,0.00864,-0.00864,0.93268,-11,-27.75,1,""]],[21,["h53",30,0.93208,0.02509,-0.02509,0.93208,-11,-27.75,1,""]],[22,["h53",30,0.93121,0.04144,-0.04144,0.93121,-11,-27.75,1,""]],[23,["h53",30,0.93062,0.05312,-0.05312,0.93062,-11,-27.75,1,""]],[24,["h53",30,0.93102,0.04501,-0.04501,0.93102,-10.95,-27.8,1,""]],[25,["h53",30,0.93175,0.03261,-0.03261,0.93175,-10.95,-27.75,1,""]],[26,["h53",30,0.9324,0.01689,-0.01689,0.9324,-11,-27.75,1,""]],[27,["h53",30,0.93277,0.00465,-0.00465,0.93277,-11,-27.85,1,""]],[28,["h53",30,0.93289,0,0,0.93289,-11,-27.75,1,""]]]},{"c":"fvh60_0"}]},"h53":{"n":1,"L":[{"c":"fvh53_0"},{"d":2,"k":[[1,["h32~51e5f3",27,0.8629,0.5677,-0.5677,0.8629,-0.75,-0.7,1.0,""]]]}]},"h32~51e5f3":{"n":11,"L":[{"c":"fvh32x51e5f3_0"}]},"h81":{"n":1,"L":[{"d":1,"k":[[1,["h80",48,0.9424,0,0,0.9424,-2.55,-20.7,1,"_p3"]]]}]},"h80":{"n":1,"L":[{"c":"fvh80_0"},{"d":2,"k":[[1,["h79",47,0.99582,0.08804,0.0,0.99998,-11.85,26.65,1,""]]]}]},"h79":{"n":2,"L":[{"d":1,"k":[[1,["h78",44,3.54689,0.6759,0.0,3.81291,4.7,2.95,1,"yeux"]]]},{"d":3,"k":[[1,["h78",45,-0.70894,0.06244,0.91394,3.33896,-11.9,-0.75,1,""]]]}]},"h78":{"n":1,"L":[{"d":1,"k":[[1,["h77",43,1,0,0,1,0.25,-2.5,1,""]]]}]},"h77":{"n":57,"L":[{"d":1,"k":[[1,["h73",40,1,0,0,1,0.35,0.95,1,""]],[53,["h73",40,1,0,0,1,0.35,0.95,0.0,""]],[56,["h73",40,1.0,-0.18892,0.0,0.57576,0.35,0.95,1.0,""]]]},{"c":"fvh77_0"},{"d":7,"k":[[1,["h75~a312c6",41,0.27499,-0.07506,0.07306,0.26767,-2,-1.8,1.0,"_col1d"]],[53,["h75~a312c6",41,0.27499,-0.07506,0.07306,0.26767,-2,-1.2,1.0,"_col1d"]],[56,["h75~a312c6",41,0.27499,-0.07506,0.07306,0.26767,-2,-1.6,1.0,"_col1d"]]]}]},"h73":{"n":1,"L":[{"c":"fvh73_0"},{"d":2,"k":[[1,["h71~7f068d",37,1,0,0,1,-0.6,-0.1,1.0,"_col3"]]]},{"c":"fvh73_1"}],"sc":{"1":[["stop"]]},"nom":"hiko_fla.barbare_oeil_base_106"},"h71~7f068d":{"n":1,"L":[{"c":"fvh71x7f068d_0"}]},"h75~a312c6":{"n":1,"L":[{"c":"fvh75xa312c6_0"}]},"h25":{"n":1,"L":[{"c":"fvh25_0"}]},"h106":{"n":34,"L":[{"c":"fvh106_0"}]},"h126":{"n":23,"L":[{"c":"fvh126_0"},{"d":3,"k":[[1,["h22",98,-0.54485,-0.82799,-0.828,0.54485,26.55,-124.7,1,""]],[2,["h22",98,-0.34174,-0.91187,-0.91188,0.34175,41.85,-125.95,1,""]],[3,["h22",98,-0.10921,-0.9505,-0.9505,0.10921,58.55,-127.5,1,""]],[4,["h22",98,0.13457,-0.92825,-0.92827,-0.13457,76.5,-129.05,1,""]],[5,["h22",98,0.47673,-0.82333,-0.82333,-0.47672,73.5,-122.65,1,""]],[6,["h22",98,0.77118,-0.5829,-0.5829,-0.77116,70.35,-115.95,1,""]],[7,["h22",98,0.95819,-0.22545,-0.22543,-0.95818,67,-109,1,""]],[8,["h22",98,0.97621,-0.12883,-0.12881,-0.97618,73.1,-111.9,1,""]],[9,["h22",98,0.9854,-0.02634,-0.02634,-0.9854,79.5,-115,1,""]],[10,["h22",98,0.98351,0.07866,0.07867,-0.98351,86.05,-118.1,1,""]],[11,["h22",98,0.532,-0.83179,-0.83177,-0.532,20.4,-130.05,1,""]],[12,["h22",98,-0.54485,-0.82799,-0.828,0.54485,-49.5,-142.75,1,""]],[13,null],[22,["h22",140,-0.76797,-0.6031,-0.6031,0.76797,-19.45,-86.3,1,""]],[23,["h22",140,-0.52303,-0.84032,-0.8403,0.52304,-14.1,-80.3,1,""]]]},{"c":"fvh126_1"},{"d":14,"k":[[1,["h32",101,-0.73941,0.66254,-0.66254,-0.73941,40.45,-93.1,1,""]],[2,["h32",101,-0.73817,0.66145,-0.66145,-0.73817,44.15,-93.05,1,""]],[3,["h32",101,-0.73817,0.66145,-0.66145,-0.73817,47.95,-93.05,1,""]],[4,["h32",101,-0.73941,0.66254,-0.66254,-0.73941,51.75,-93.1,1,""]],[5,["h32",101,-0.73817,0.66145,-0.66145,-0.73817,51.75,-93.1,1,""]],[7,["h32",101,-0.73941,0.66254,-0.66254,-0.73941,51.75,-93.1,1,""]],[8,["h32",101,-0.73817,0.66145,-0.66145,-0.73817,51.75,-92.65,1,""]],[9,["h32",101,-0.73817,0.66145,-0.66145,-0.73817,51.75,-92.25,1,""]],[10,["h32",101,-0.73941,0.66254,-0.66254,-0.73941,51.75,-91.8,1,""]],[11,["h32",101,-0.73724,0.6606,-0.6606,-0.73724,31.7,-92.5,1,""]],[12,["h32",101,-0.73749,0.66081,-0.66081,-0.73749,11.6,-93.1,1,""]],[13,["h32",101,-0.73854,0.66173,-0.66173,-0.73854,1.55,-93.15,1,""]],[14,["h32",101,-0.73743,0.66075,-0.66075,-0.73743,10,-91.4,1,""]],[15,["h32",101,-0.73874,0.66191,-0.66191,-0.73874,18.3,-89.55,1,""]],[16,["h32",101,-0.73784,0.66113,-0.66113,-0.73784,19.75,-89.2,1,""]],[17,["h32",101,-0.73816,0.66139,-0.66139,-0.73816,21.15,-89,1,""]],[18,["h32",101,-0.73848,0.66168,-0.66168,-0.73848,22.55,-88.65,1,""]],[19,["h32",101,-0.7388,0.66196,-0.66196,-0.7388,23.9,-88.35,1,""]],[20,["h32",101,-0.73912,0.66226,-0.66226,-0.73912,25.3,-88.15,1,""]],[21,["h32",101,-0.74071,0.66356,-0.66356,-0.74071,26.7,-87.85,1,""]],[22,["h32",101,-0.73941,0.66254,-0.66254,-0.73941,30.7,-90.45,1,""]],[23,["h32",101,-0.74071,0.66356,-0.66356,-0.74071,34.55,-93.15,1,""]]]},{"d":16,"k":[[1,["h32~bfc0b4",102,-0.02177,0.8295,-0.8295,-0.02177,28.35,-100.1,1.0,""]],[2,["h32~bfc0b4",102,-0.02174,0.82944,-0.82944,-0.02174,32.1,-100.1,1.0,""]],[3,["h32~bfc0b4",102,-0.02174,0.82944,-0.82944,-0.02174,35.9,-100.1,1.0,""]],[4,["h32~bfc0b4",102,-0.02177,0.8295,-0.8295,-0.02177,39.65,-100.1,1.0,""]],[5,["h32~bfc0b4",102,-0.02174,0.82944,-0.82944,-0.02174,39.65,-100.1,1.0,""]],[7,["h32~bfc0b4",102,-0.02177,0.8295,-0.8295,-0.02177,39.65,-100.1,1.0,""]],[8,["h32~bfc0b4",102,-0.02174,0.82944,-0.82944,-0.02174,39.65,-100.1,1.0,""]],[10,["h32~bfc0b4",102,-0.02177,0.8295,-0.8295,-0.02177,39.65,-100.1,1.0,""]],[11,["h32~bfc0b4",102,-0.02174,0.82939,-0.82939,-0.02174,19.6,-100.1,1.0,""]],[12,["h32~bfc0b4",102,-0.02174,0.82939,-0.82939,-0.02174,-0.5,-100.1,1.0,""]],[13,["h32~bfc0b4",102,-0.02174,0.82945,-0.82945,-0.02174,-10.55,-100.1,1.0,""]],[14,["h32~bfc0b4",102,-0.02173,0.82938,-0.82938,-0.02173,-2.2,-98.3,1.0,""]],[15,["h32~bfc0b4",102,-0.02177,0.82945,-0.82945,-0.02177,6.15,-96.55,1.0,""]],[16,["h32~bfc0b4",102,-0.02174,0.82941,-0.82941,-0.02174,7.55,-96.3,1.0,""]],[17,["h32~bfc0b4",102,-0.02176,0.82942,-0.82942,-0.02176,8.95,-96,1.0,""]],[18,["h32~bfc0b4",102,-0.02177,0.82944,-0.82944,-0.02177,10.35,-95.7,1.0,""]],[19,["h32~bfc0b4",102,-0.02177,0.82945,-0.82945,-0.02177,11.75,-95.4,1.0,""]],[20,["h32~bfc0b4",102,-0.02179,0.82948,-0.82948,-0.02179,13.15,-95.1,1.0,""]],[21,["h32~bfc0b4",102,-0.0219,0.82957,-0.82957,-0.0219,14.55,-94.8,1.0,""]],[22,["h32~bfc0b4",102,-0.02177,0.8295,-0.8295,-0.02177,18.5,-97.45,1.0,""]],[23,["h32~bfc0b4",102,-0.0219,0.82957,-0.82957,-0.0219,22.4,-100.1,1.0,""]]]},{"c":"fvh126_2"},{"d":21,"k":[[1,["h38",104,-0.9928,-0.1133,-0.1133,0.99278,-35.55,-27.7,1,""]],[2,["h38",104,-0.99245,-0.11317,-0.11316,0.99245,-35.55,-27.7,1,""]],[4,["h38",104,-0.9928,-0.1133,-0.1133,0.99278,-35.55,-27.7,1,""]],[5,["h38",104,-0.99245,-0.11317,-0.11316,0.99245,-35.55,-27.7,1,""]],[7,["h38",104,-0.9928,-0.1133,-0.1133,0.99278,-35.55,-27.7,1,""]],[8,["h38",104,-0.99245,-0.11317,-0.11316,0.99245,-35.55,-27.7,1,""]],[10,["h38",104,-0.9928,-0.1133,-0.1133,0.99278,-35.55,-27.7,1,""]],[11,["h38",104,-0.99692,0.05238,0.05238,0.9969,-36.55,-30.25,1,""]],[12,["h38",104,-0.97372,0.21715,0.21713,0.97371,-37.6,-32.7,1,""]],[13,["h38",104,-0.99403,0.09227,0.09227,0.994,-37.65,-31.95,1,""]],[14,["h38",104,-0.99834,0.0224,0.02242,0.99832,-36.9,-30.5,1,""]],[15,["h38",104,-0.99806,-0.04395,-0.04393,0.99805,-36.25,-29.05,1,""]],[16,["h38",104,-0.99754,-0.05315,-0.05313,0.99753,-36.15,-28.85,1,""]],[17,["h38",104,-0.99684,-0.06583,-0.06583,0.99683,-36,-28.6,1,""]],[18,["h38",104,-0.99599,-0.07854,-0.07854,0.99596,-35.9,-28.4,1,""]],[19,["h38",104,-0.99527,-0.08795,-0.08797,0.99525,-35.7,-28.2,1,""]],[20,["h38",104,-0.99409,-0.10063,-0.10063,0.99408,-35.6,-27.9,1,""]],[21,["h38",104,-0.99313,-0.11363,-0.11363,0.99312,-35.55,-27.75,1,""]],[22,["h38",104,-0.9928,-0.1133,-0.1133,0.99278,-35.5,-27.75,1,""]],[23,["h38",104,-0.99313,-0.11363,-0.11363,0.99312,-35.55,-27.75,1,""]]]},{"c":"fvh126_3"},{"d":31,"k":[[1,["h53",109,0.99937,-0.42494,0.42494,0.99937,33.05,-161.8,1,""]],[2,["h53",109,0.99815,-0.42445,0.42445,0.99815,36.9,-161.05,1,""]],[3,["h53",109,0.99815,-0.42445,0.42445,0.99815,40.8,-160.25,1,""]],[4,["h53",109,0.99937,-0.42494,0.42494,0.99937,44.65,-159.5,1,""]],[5,["h53",109,0.99815,-0.42445,0.42445,0.99815,45.8,-160.25,1,""]],[6,["h53",109,0.99815,-0.42445,0.42445,0.99815,46.95,-161.05,1,""]],[7,["h53",109,0.99937,-0.42494,0.42494,0.99937,48.1,-161.8,1,""]],[8,["h53",109,0.99815,-0.42445,0.42445,0.99815,48.55,-161.8,1,""]],[9,["h53",109,0.99815,-0.42445,0.42445,0.99815,48.95,-161.8,1,""]],[10,["h53",109,0.99937,-0.42494,0.42494,0.99937,49.4,-161.8,1,""]],[11,["h53",109,1.07121,-0.1757,0.1757,1.07121,15.3,-157.35,1,""]],[12,["h53",109,1.08347,0.07681,-0.07681,1.08347,-18.7,-152.9,1,""]],[13,["h53",109,0.9834,0.46013,-0.46013,0.9834,-34.4,-150.65,1,""]],[14,["h53",109,1.06215,0.22115,-0.22115,1.06215,-20.95,-152.8,1,""]],[15,["h53",109,1.08516,-0.02927,0.02927,1.08516,-7.65,-154.85,1,""]],[16,["h53",109,1.08038,-0.09998,0.09998,1.08038,-5.35,-155.2,1,""]],[17,["h53",109,1.07103,-0.17082,0.17082,1.07103,-3.2,-155.55,1,""]],[18,["h53",109,1.05623,-0.2444,0.2444,1.05623,-0.95,-155.9,1,""]],[19,["h53",109,1.0374,-0.31335,0.31335,1.0374,1.35,-156.25,1,""]],[20,["h53",109,1.01285,-0.38423,0.38423,1.01285,3.5,-156.65,1,""]],[21,["h53",109,0.98582,-0.45131,0.45131,0.98582,5.75,-157,1,""]],[22,["h53",109,1.0602,-0.23058,0.23058,1.0602,9.7,-159.55,1,""]],[23,["h53",109,1.08725,0,0,1.08725,13.6,-162.2,1,""]]]},{"c":"fvh126_4"},{"d":52,"k":[[1,["h25",119,0.70464,-0.68916,0.68916,0.70464,32.65,-84.3,1,"_col0"]],[2,["h25",119,0.92073,-0.3499,0.3499,0.92073,33.3,-85.8,1,"_col0"]],[3,["h25",119,0.98538,0.04341,-0.04341,0.98538,34.1,-87.2,1,"_col0"]],[4,["h25",119,0.88657,0.43359,-0.43359,0.88657,34.75,-88.75,1,"_col0"]],[5,["h25",119,0.80899,0.56335,-0.56335,0.80899,34.45,-88.1,1,"_col0"]],[6,["h25",119,0.71124,0.68309,-0.68309,0.71124,34.2,-87.5,1,"_col0"]],[7,["h25",119,0.59996,0.78523,-0.78523,0.59996,33.95,-86.8,1,"_col0"]],[8,["h25",119,0.59859,0.7843,-0.7843,0.59859,33.3,-86.8,1,"_col0"]],[9,["h25",119,0.59859,0.7843,-0.7843,0.59859,32.65,-86.8,1,"_col0"]],[10,["h25",119,0.59996,0.78523,-0.78523,0.59996,32,-86.8,1,"_col0"]],[11,["h25",119,0.82942,-0.53564,0.53564,0.82942,14.25,-89.5,1,"_col0"]],[12,["h25",119,-0.4724,-0.8694,0.8694,-0.4724,-3.5,-92.3,1,"_col0"]],[13,["h25",119,-0.56209,-0.81691,0.81691,-0.56209,-12.9,-93.7,1,"_col0"]],[14,["h25",119,-0.41559,-0.89981,0.89981,-0.41559,-3.8,-90.05,1,"_col0"]],[15,["h25",119,-0.25754,-0.95921,0.95921,-0.25754,5.25,-86.3,1,"_col0"]],[16,["h25",119,-0.22816,-0.96602,0.96602,-0.22816,7.85,-85.65,1,"_col0"]],[17,["h25",119,-0.19897,-0.97272,0.97272,-0.19897,10.45,-85.05,1,"_col0"]],[18,["h25",119,-0.1734,-0.97839,0.97839,-0.1734,13.1,-84.4,1,"_col0"]],[19,["h25",119,-0.14365,-0.98328,0.98328,-0.14365,13.5,-83.7,1,"_col0"]],[20,["h25",119,-0.1176,-0.98732,0.98732,-0.1176,13.9,-83.15,1,"_col0"]],[21,["h25",119,-0.09248,-0.99092,0.99092,-0.09248,14.3,-82.5,1,"_col0"]],[22,["h25",119,0.0567,-0.99297,0.99297,0.0567,18.3,-85.1,1,"_col0"]],[23,["h25",119,0.20627,-0.97266,0.97266,0.20627,22.15,-87.8,1,"_col0"]]]},{"d":54,"k":[[1,["h81",120,1.19878,0,0,1.19878,19.7,-104.8,1,""]],[2,["h81",120,1.19878,0,0,1.19878,23.45,-104.85,1,""]],[3,["h81",120,1.19878,0,0,1.19878,27.25,-104.85,1,""]],[4,["h119",126,1.19878,0,0,1.19878,31,-104.8,1,""]],[5,["h119",126,1.19878,0,0,1.19878,32.25,-104.85,1,""]],[6,["h119",126,1.19878,0,0,1.19878,33.5,-104.85,1,""]],[7,["h119",126,1.19878,0,0,1.19878,34.75,-104.8,1,""]],[8,["h119",126,1.19878,0,0,1.19878,35.2,-104.85,1,""]],[9,["h119",126,1.19878,0,0,1.19878,35.6,-104.85,1,""]],[10,["h119",126,1.19878,0,0,1.19878,36.05,-104.8,1,""]],[11,["h119",126,1.19878,0,0,1.19878,1.95,-101.75,1,""]],[12,["h119",126,1.19878,0,0,1.19878,-32.3,-98.65,1,""]],[13,["h22",127,0.95589,0.22961,-0.2296,0.9559,-30,-51.35,1,""]],[14,["h22",127,0.97589,0.1123,-0.1123,0.97592,-10.85,-52.4,1,""]],[15,["h22",127,0.98236,-0.00026,0.00026,0.98236,8.25,-53.4,1,""]],[16,["h22",127,0.98224,-0.00897,0.00897,0.98224,9.9,-53.45,1,""]],[17,["h22",127,0.98207,-0.01785,0.01785,0.98207,11.5,-53.55,1,""]],[18,["h22",127,0.98183,-0.02675,0.02676,0.98183,13.1,-53.6,1,""]],[19,["h22",127,0.98143,-0.03969,0.03972,0.98143,14.7,-53.75,1,""]],[20,["h22",127,0.90306,0.37546,-0.37547,0.90306,-2.65,-62.6,1,""]],[21,["h22",127,-0.84743,-0.48708,-0.48708,0.84743,-20.1,-76.7,1,""]],[22,null]]},{"c":"fvh126_5"},{"d":67,"k":[[13,["h81",130,1.19878,0,0,1.19878,-48.1,-97.1,1,""]],[14,["h81",130,1.19878,0,0,1.19878,-34.65,-97.9,1,""]],[15,["h81",130,1.19878,0,0,1.19878,-21.1,-98.7,1,""]],[16,["h81",130,1.19878,0,0,1.19878,-18.85,-98.85,1,""]],[17,["h81",130,1.19878,0,0,1.19878,-16.6,-98.95,1,""]],[18,["h81",130,1.19878,0,0,1.19878,-14.35,-99.1,1,""]],[19,["h81",130,1.19878,0,0,1.19878,-12.1,-99.25,1,""]],[20,["h81",130,1.19878,0,0,1.19878,-9.85,-99.35,1,""]],[21,["h81",130,1.19878,0,0,1.19878,-7.6,-99.5,1,""]],[22,["h81",130,1.19878,0,0,1.19878,-3.65,-102.15,1,""]],[23,["h81",130,1.19878,0,0,1.19878,0.25,-104.8,1,""]]]},{"c":"fvh126_6"}],"lab":{"loop":1},"sc":{"23":[["stop"],["stop"]]},"nom":"hiko_fla.TankaRespire2WindpunchLight_120"},"h119":{"n":1,"L":[{"d":1,"k":[[1,["h118",94,0.9424,0,0,0.9424,-2.55,-20.7,1,"_p3"]]]}]},"h118":{"n":1,"L":[{"c":"fvh118_0"},{"d":2,"k":[[1,["h117",93,0.84329,0.08804,0.0,0.99998,-22.8,26.65,1,""]]]}]},"h117":{"n":2,"L":[{"d":1,"k":[[1,["h78",91,3.54689,0.6759,0.0,3.81291,4.7,2.95,1,"yeux"]]]}]},"h109":{"n":1,"L":[{"c":"fvh109_0"}]},"h160":{"n":5,"L":[{"c":"fvh160_0"}],"nom":"PartCarCrash"},"halo":{"n":1,"L":[{"c":"fvHalo"}],"nom":"halo (ajout)"}};
const FV_NOMS = {"tapette_bg":"1605","McTapFly":"1603","McTapette":"1596","mcFlyTache":"1586","bossRound_bg":"1537","mcRoundBoss":"1531","mcBossRoundSmall":"1497","mcBossRoundShip":"1493","mcBossRoundShot":"1491","partBossRoundSmall":"1489","pixiz_bg":"1443","pixiz_explosion":"1441","pixiz_twinkle":"1438","Pixiz_faerie":"1435","pixiz_caps":"1361","fx_jetpart":"1356","fx_onde":"1313","pixiz_blink":"1310","pixiz_vanish":"1308","tree_bg":"1290","mcTreeHero":"1288","mcTreeTree":"1269","mcTreeShade":"1267","mcTreeHeroAngry":"1265","mcTreeHerb":"1259","shakeTree_bg":"1257","mcShakeTronc":"1249","mcShakeTreeTop":"1247","mcShakeApple":"1245","mcShakeHerb":"1242","sheep_bg":"1232","mcSheep":"1230","mcSheepDog":"1219","mcSheepBarrier":"1195","glass_bg":"1190","mcGlassBall":"1188","mcGlassShade":"1163","mcGlass":"1161","platjump_bg":"1158","mcPlatMonster":"1156","mcRayPlateforme":"1142","clou_bg":"1124","mcBigHammer":"1119","popballoon_bg":"1092","mcBalloon":"1090","partBalloonBurst":"1086","geyser_bg":"985","mcGeyserRunner":"983","mcCouscous":"974","mcGeyserGlass":"971","mcGeyserTube":"967","McGeyserArrow":"1966","hamburger_bg":"965","mcHamburger":"961","fallApple_bg":"575","mcFallApple":"572","mcPanier":"573","scud_bg":"568","mcScud":"564","mcFireBall":"559","mcScudExplosion":"545","partScudExplosion":"542","mcScudAmmo":"541","mcScudFire":"539","splashPiou_bg":"534","mcPiouPiou":"532","mcPiouSplasherShade":"527","mcPiouSplasher":"525","partPiouDeath":"518","gx_gameColline":"g900","gx_gameColorBall":"g594","gx_gameCrossLazer":"g1351","gx_gameGemTurn":"g1824","gx_gameHedgeHog":"g1029","gx_gameJumpCar":"g1018","gx_gameOctopus":"g1377","gx_gamePair":"g1558","gx_gamePierce":"g606","gx_gamePuzzle":"g986","gx_gameRempart":"g1246","gx_gameRollBlock":"g1118","gx_gameShell":"g1406","gx_gameSource":"g1269","gx_gameWheel":"g795","gx_mcAlgue":"g1387","gx_mcBigWheel":"g793","gx_mcBubble":"g1390","gx_mcBulle":"g1359","gx_mcCollineBall":"g898","gx_mcCollineDalle":"g897","gx_mcColorBall":"g592","gx_mcCrossBad":"g1349","gx_mcCrossBadPart":"g1332","gx_mcCrossHoriLine":"g1343","gx_mcCrossLazer":"g1334","gx_mcCrossMire":"g1340","gx_mcCrossOnde":"g1302","gx_mcCrossRay":"g1299","gx_mcCrossVertiLine":"g1338","gx_mcEncreAnim":"g1373","gx_mcFront":"g1404","gx_mcGem":"g1820","gx_mcGemTurner":"g1818","gx_mcJumpCar":"g996","gx_mcJumpCarHero":"g1016","gx_mcMark":"g1563","gx_mcNailMask":"g1867","gx_mcNidMask":"g1777","gx_mcOcto":"g1368","gx_mcPairCard":"g1556","gx_mcPerl":"g1361","gx_mcPierceBallon":"g604","gx_mcPiercer":"g596","gx_mcPuzzlePiece":"g982","gx_mcRempart":"g1242","gx_mcRempartClimber":"g1240","gx_mcRempartHero":"g1244","gx_mcRempartVegetable":"g1233","gx_mcRollSquare":"g1116","gx_mcRoundTest":"g628","gx_mcSardine":"g1385","gx_mcShell":"g1402","gx_mcShellFish":"g1394","gx_mcSliderShade":"g2397","gx_mcSourceHero":"g1267","gx_mcSourceObstacle":"g1260","gx_mcToken":"g601","gx_partPierceExplo":"g600","gx_partPiercer":"g597","CarBg":"h162","Car":"h154","CarFighter":"h127","PartCarCrash":"h160","fv_halo":"halo"};
// Les cartes de collision (hitTestPoint au pixel) : nom → [image → rangées].
const FV_CARTES = {};

/*
 * Tapette.hx — LA TAPETTE À MOUCHES : écraser toutes les mouches.
 * La tapette suit la souris, son tamis centré sur le pointeur (penchée par
 * sa vitesse) ; un clic frappe tout ce qui est à moins de 24 px du milieu du
 * tamis. Les mouches visent des points au hasard et, aux hautes
 * difficultés, s'écartent de la tapette.
 */
const FV_TAPETTE_TAMIS = 26;
class FvTapette extends JeuFever {
  initFever(dif) {
    this.gameTime = 400 - dif * 100;
    this.timer = 0;
    this.bg = this.dm.attach('tapette_bg', 0);
    FvCol.setColor(this.bg, 0, -20);      // le décor, un peu assombri
    this.fList = [];
    this.toKill = 1 + Math.floor(dif * 12);
    for (let i = 0; i < this.toKill; i++) {
      const sp = this.newPhys('McTapFly');
      this.newTrg(sp);
      sp.x = sp.trg.x;
      sp.y = sp.trg.y;
      sp.frict = 0.95;
      sp.updatePos();
      this.fList.push(sp);
      sp.root.stop();
    }
    this.tap = this.newPhys('McTapette');
    this.tap.x = FV_W * 0.5;
    this.tap.y = FV_H * 0.5;
    this.tap.frict = 0.95;
    this.tap.updatePos();
  }

  majFever() {
    // la tapette CENTRÉE sur la souris : le tamis (y 1 à 51 dans le dessin)
    // a son milieu à 26 px sous l'origine du clip. (Fever la tenait 60 px
    // au-dessus du pointeur.)
    const mp = this.getMousePos();
    mp.y -= FV_TAPETTE_TAMIS;
    const ox = this.tap.x;
    this.tap.toward(mp, 0.2, null);
    const dx = this.tap.x - ox;
    this.tap.root.rotation = -dx * 1.5;

    for (const sp of this.fList) {
      if (sp.weight !== null) continue;
      const dist = sp.getDist(sp.trg);
      if (dist < 20 || this.aleatoire() < 0.04) this.newTrg(sp);
      sp.towardSpeed(sp.trg, 0.1, 0.8);
      // ESQUIVE
      const ray = this.fvDif;
      const td = sp.getDist(this.tap);
      if (td < ray) {
        const a = this.tap.getAng(sp);
        const d = ray - td;
        sp.x += Math.cos(a) * d * 0.04;
        sp.y += Math.sin(a) * d * 0.04;
      }
      // ORIENT
      const a = sp.getAng(sp.trg);
      let fr = Math.trunc((a / 6.28) * 40);
      if (fr < 0) fr += 40;
      sp.root.gotoAndStop(fr + 1);
      // FLY — les ailes battent
      const mc = sp.root;
      const k = Math.trunc(mc.x % 2) + 1;
      if (mc.enfant('a0')) mc.enfant('a0').gotoAndPlay(k);
      if (mc.enfant('a1')) mc.enfant('a1').gotoAndPlay(k);
    }

    if (this.step === 2) {
      this.timer--;
      if (this.timer < 0) this.setWin(true, 10);
    }
    this.majSprites();
  }

  onClick() {
    let flFlash = false;
    for (const sp of this.fList) {
      if (sp.weight !== null) continue;
      // le coup porte au milieu du tamis, sous le pointeur
      const dx = sp.x - this.tap.x;
      const dy = sp.y - (this.tap.y + FV_TAPETTE_TAMIS);
      if (Math.abs(dx) < 24 && Math.abs(dy) < 24) {
        sp.weight = 1;
        sp.vx = 0;
        sp.vy = 0;
        this.toKill--;
        // la dernière mouche écrasée : gagné, même si le chrono finit pendant la pause
        if (this.toKill === 0) { this.step = 2; this.timer = 12; this.flHorsTemps = true; }
        sp.root.gotoAndStop('death');
        sp.root.rotation = this.aleatoire() * 360;
        const mc = this.dm.attach('mcFlyTache', FV_DP.SPRITE2);
        mc.x = sp.x;
        mc.y = sp.y;
        mc.rotation = this.aleatoire() * 360;
        mc.gotoAndStop(this.hasard(mc.totalFrames) + 1);
        flFlash = true;
      }
    }
    this.tap.root.gotoAndPlay('2');
    const flh = this.tap.root.enfant('flh');
    if (flh) flh.visible = flFlash;
  }

  newTrg(sp) {
    const m = 30;
    sp.trg = { x: m + this.aleatoire() * (FV_W - 2 * m), y: m + this.aleatoire() * (FV_H - 2 * m) };
  }
}

/*
 * BossRound.hx — LE BOSS ROND : le vaisseau tourne autour du boss (la souris
 * le fait glisser sur un arc, de gauche à droite) et tire vers le centre à
 * l'appui ; deux anneaux de satellites tournent en sens contraires et
 * arrêtent les tirs. Un tir qui atteint le boss gagne.
 */
class FvBossRound extends JeuFever {
  initFever(dif) {
    this.gameTime = 480;
    this.sList = [];
    this.cooldown = 0;
    this.density = 23 - dif * 12;
    this.timer = null;
    this.bg = this.dm.attach('bossRound_bg', 0);
    this.boss = this.dm.attach('mcRoundBoss', FV_DP.SPRITE);
    this.boss.x = FV_W * 0.5;
    this.boss.y = FV_H * 0.5;
    this.wList = [];
    this.dec = [];
    for (let i = 0; i < 2; i++) {
      this.wList[i] = [];
      this.dec[i] = 0;
      const ray = 44 + i * 28;
      const max = Math.trunc((6.28 * ray) / this.density);
      for (let n = 0; n < max; n++) {
        const sp = this.newSprite('mcBossRoundSmall');
        sp.a = (n / max) * 6.28;
        sp.x = this.boss.x + Math.cos(sp.a) * ray;
        sp.y = this.boss.y + Math.sin(sp.a) * ray;
        sp.ray = ray;
        sp.op = { x: sp.x, y: sp.y };
        sp.updatePos();
        this.wList[i].push(sp);
      }
    }
    this.ship = this.dm.attach('mcBossRoundShip', FV_DP.SPRITE);
    this.ship.x = this.boss.x;
    this.ship.y = this.boss.y + 112;
  }

  majFever() {
    this.moveWaves();
    this.moveShip();
    if (this.timer !== null) {
      this.timer--;
      if (this.timer < 0) this.setWin(true);
      let i = 0;
      for (const a of this.wList) {
        for (const sp of a) { sp.ray += 10 - i * 3; sp.ray *= 1.1; }
        i++;
      }
    } else {
      for (const sp of this.sList.slice()) {
        if (sp.getDist({ x: this.boss.x, y: this.boss.y }) < 22) {
          this.boss.gotoAndPlay('death');
          this.timer = 16;
          this.flHorsTemps = true;      // timeProof
          sp.kill();
        }
      }
    }
    this.majSprites();
  }

  moveWaves() {
    for (let i = 0; i < this.wList.length; i++) {
      const list = this.wList[i];
      const d = this.dec[i];
      this.dec[i] = (d + (3 / (1 + i * 0.8)) * (i * 2 - 1)) % 628;
      for (let n = 0; n < list.length; n++) {
        const sp = list[n];
        const a = sp.a + d / 100;
        sp.x = this.boss.x + Math.cos(a) * sp.ray;
        sp.y = this.boss.y + Math.sin(a) * sp.ray;
        for (let k = 0; k < this.sList.length; k++) {
          const shot = this.sList[k];
          if (shot.getDist(sp) < 8) {
            const vx = sp.x - sp.op.x;
            const vy = sp.y - sp.op.y;
            for (let b = 0; b < 10; b++) {
              const p = this.newPhys('partBossRoundSmall');
              const ang = this.aleatoire() * 6.28;
              const ca = Math.cos(ang), sa = Math.sin(ang);
              const speed = 0.2 + this.aleatoire() * 1.5;
              p.x = sp.x + ca * 3;
              p.y = sp.y + sa * 3;
              p.vx = ca * speed + vx;
              p.vy = sa * speed + vy;
              p.vr = (this.aleatoire() * 2 - 1) * 16;
              p.timer = 12 + this.hasard(12);
              p.frict = 0.97;
              p.fadeType = 0;
              p.updatePos();
              p.root.gotoAndStop(b + 1);
            }
            this.sList.splice(k, 1);
            shot.kill();
            list.splice(n--, 1);
            sp.kill();
            break;
          }
        }
        sp.op = { x: sp.x, y: sp.y };
      }
    }
  }

  moveShip() {
    const mp = this.getMousePos();
    const c = borner(0, mp.x / FV_W, 1);
    let a = 1.57 - (c * 2 - 1) * 1.2;
    this.ship.x = this.boss.x + Math.cos(a) * 112;
    this.ship.y = this.boss.y + Math.sin(a) * 112;
    this.ship.rotation = a / 0.0174;
    if (this.cooldown > 0) {
      this.cooldown--;
    } else if (this.clickFv) {
      a -= 3.14;
      this.cooldown = 16;
      const sp = this.newPhys('mcBossRoundShot');
      sp.x = this.ship.x;
      sp.y = this.ship.y;
      sp.vx = Math.cos(a) * 4;
      sp.vy = Math.sin(a) * 4;
      sp.updatePos();
      sp.root.rotation = a / 0.0174;
      this.sList.push(sp);
    }
  }
}

/*
 * Pixiz.hx — LA FÉE PIXIZ : la fée suit la souris (après un premier survol)
 * et doit ramasser les capsules de SA couleur, couleur après couleur ;
 * toucher une capsule d'une autre couleur, c'est perdu.
 *
 * C'EST LE JEU DE L'ARCHIVE, À UN AJOUT PRÈS (26 décembre 2026) : les capsules à ramasser
 * clignotent vers le blanc, par paliers. Il y eut un clignotement continu et un halo sous
 * chaque capsule : des joueurs ont signalé des ralentissements. Le halo est retiré, le
 * clignotement ne prend plus que quatre teintes. La cause : la toile ne sait pas teinter un
 * clip, donc chaque teinte NOUVELLE fabrique une image (imageTeinte), gardée ensuite. Le
 * clignotement en demandait une par image, et les paillettes d'une capsule ramassée seize
 * d'un coup, toutes différentes. Les teintes tirées au sort sont donc ARRONDIES à quelques
 * paliers (le tirage lui-même reste, pour le rejeu) : les mêmes images resservent.
 *
 * Fever le dessinait en 400 × 400 (pas de zoomOld) : on le réduit à 0,6.
 * Les halos (filtres glow) et le mode ADD des étincelles ne sont pas rendus.
 */
const PIXIZ_COULEURS = [
  [0xEC0202, 0xFC61AE, 0x980A0A],
  [0xEECC44, 0xF4FDA4, 0xFF9900],
  [0xAAEF65, 0x2E8118, 0x3CA321],
  [0x3D84ED, 0x85CCFA, 0x5C16C7],
];
class FvPixiz extends JeuFever {
  constructor(socle) { super(socle); this.fvZoom = 0.6; }

  initFever(dif) {
    this.gameTime = 520 - 100 * dif;
    this.ballScore = 0;
    this.ballMax = 8;
    this.colorMax = 1;
    if (dif > 0.1) this.colorMax++;
    if (dif > 0.35) this.colorMax++;
    if (dif > 0.7) this.colorMax++;
    if (dif > 0.9) this.ballMax++;
    if (dif > 1) this.ballMax++;
    this.ballMax -= this.colorMax;
    this.currentId = 0;
    this.glowTimer = 0;
    this.flyDec = 0;
    this.flh = null;
    this.blink = [];
    this.attachElements();
    this.colorPix(this.currentId);
  }

  attachElements() {
    const W = 400;
    this.bg = this.dm.attach('pixiz_bg', 0);
    const pix = this.newPhys('Pixiz_faerie');
    this.pix = pix;
    pix.x = W * 0.5;
    pix.y = W * 0.5;
    pix.a = 0;
    pix.frict = 0.7;
    pix.updatePos();
    pix.setScale(1.2);
    this.wingDecal = 0;
    this.yInc = 0;
    this.xInc = 0;
    this.particulator = 0;
    this.faerie = pix.root;
    this.faerie.enfant('body').stop();
    this.caps = [];
    const ma = 20;
    for (let cid = 0; cid < this.colorMax; cid++) {
      for (let i = 0; i < this.ballMax; i++) {
        let x = 0, y = 0;
        for (;;) {
          x = ma + this.aleatoire() * (W - 2 * ma);
          y = ma + this.aleatoire() * (W - 2 * ma);
          const dx = W * 0.5 - x, dy = W * 0.5 - y;
          let flBreak = Math.sqrt(dx * dx + dy * dy) > 80;
          if (flBreak) {
            for (const cap of this.caps) {
              const ex = cap.x - x, ey = cap.y - y;
              if (Math.sqrt(ex * ex + ey * ey) < 30) { flBreak = false; break; }
            }
          }
          if (flBreak) break;
        }
        const mc = this.dm.attach('pixiz_caps', FV_DP.SPRITE);
        mc.x = x;
        mc.y = y;
        mc.by = y;
        mc.cid = cid;
        mc.dec = this.hasard(628);
        FvCol.setColor(mc.enfant('smc'), PIXIZ_COULEURS[cid][0]);
        this.caps.push(mc);
      }
    }
  }

  majFever() {
    switch (this.step) {
      case 1: {
        const mp = this.getMousePos();
        const dx = mp.x - this.pix.x, dy = mp.y - this.pix.y;
        if (Math.sqrt(dx * dx + dy * dy) < 30) this.step++;
        break;
      }
      case 2:
        this.movePix();
        this.checkCols();
        break;
      default: break;
    }
    // LES CAPSULES À RAMASSER CLIGNOTENT VERS LE BLANC — sans cela rien ne dit lesquelles
    // prendre (le halo d'époque, un filtre, n'est pas rendu). QUATRE PALIERS seulement
    // (0, 1/3, 2/3, 1) : quatre teintes par couleur, fabriquées une fois et resservies —
    // une teinte par image, c'était le ralentissement.
    this.clignote = ((this.clignote || 0) + 1) % 30;
    const palier = Math.round((0.5 - 0.5 * Math.cos(this.clignote / 30 * 6.2832)) * 3);
    if (palier !== this.palierClignote || this.blink !== this.blinkVu) {
      this.palierClignote = palier;
      this.blinkVu = this.blink;
      for (const mc of this.blink) {
        if (!mc.vivant) continue;
        const c = FvCol.rvb(PIXIZ_COULEURS[mc.cid][0]);
        const m = c.map((v) => Math.round(v + (255 - v) * palier / 3));
        FvCol.setColor(mc.enfant('smc'), (m[0] << 16) | (m[1] << 8) | m[2]);
      }
    }
    // GLOW
    if (this.glowTimer-- <= 0) {
      this.glowTimer = 30;
      for (const mc of this.blink) if (mc.vivant) mc.addChild(new FvClip(this, FV_NOMS.pixiz_blink));
    }
    this.flashPix();
    this.majSprites();
  }

  flashPix() {
    if (!this.pix) return;
    if (this.flh !== null) {
      let prc = this.flh;
      this.flh *= 0.9;
      if (this.flh < 1) { this.flh = null; prc = 0; }
      // par paliers de 20 % : cinq teintes de la fée, pas une par image
      FvCol.setPercentColor(this.pix.root, Math.round(prc / 20) * 0.2, 0xFFFFFF);
    }
  }

  movePix() {
    const pix = this.pix;
    if (!pix) return;
    const f = this.faerie;
    const mp = this.getMousePos();
    const dx = mp.x - pix.x, dy = mp.y - pix.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ta = Math.atan2(dy, dx);
    const da = fvHMod(ta - pix.a, 3.14);
    pix.a += borner(-0.6, da * 0.3, 0.6);
    const acc = Math.min(dist / 80, 1) * 6;
    pix.vx += Math.cos(pix.a) * acc;
    pix.vy += Math.sin(pix.a) * acc;
    // PAS DE TRAÎNÉE : la fée semait une paillette tous les trois pixels parcourus
    // (fxTwinkle, d'époque) ; retirée le 26 décembre 2026 à la demande de Sykka. Les
    // gerbes d'une couleur finie ou d'une capsule ratée (fxBoomTwinkle) restent.
    // GFX
    const ey = borner(0, 0.5 + pix.y * 0.15, 1) - this.yInc;
    this.yInc += ey * 0.2;
    let xi = this.xInc;
    const yi = (1 + Math.sin(ta)) * 0.5;
    xi = Math.cos(ta) * 2;
    const body = f.enfant('body'), w0 = f.enfant('w0'), w1 = f.enfant('w1');
    if (body) body.gotoAndStop(1 + Math.floor(yi * 40));
    const w0w = w0 && w0.enfant('w'), w1w = w1 && w1.enfant('w');
    const w0ww = w0w && w0w.enfant('w'), w1ww = w1w && w1w.enfant('w');
    if (w0ww) w0ww.scaleY = 1 - 0.8 * yi;
    if (w1ww) w1ww.scaleY = 1 - 0.8 * yi;
    // BATTEMENT
    this.wingDecal = (this.wingDecal + (80 - pix.vy * 16)) % 628;
    const sup = Math.cos(this.wingDecal / 100) * 45 * (1 - yi) + 75 * yi;
    if (w0ww) w0ww.scaleX = (50 + sup) * 0.01;
    if (w1w) w1w.scaleX = (50 + sup) * 0.01;
    if (w0w) w0w.rotation = (Math.cos(this.wingDecal / 100) * 70) * yi;
    if (w1w) w1w.rotation = (Math.cos(this.wingDecal / 100) * 70) * yi;
    // DECALAGE
    xi += (pix.vx - xi) * 0.2;
    const mod1 = xi * 12, mod2 = -xi * 50;
    if (w0 && w1) {
      if (pix.vx > 0) { w0.scaleX = 1 + mod1 / 100; w1.scaleX = 1 + mod2 / 100; }
      else { w0.scaleX = 1 - mod2 / 100; w1.scaleX = 1 - mod1 / 100; }
    }
    // PENCHE
    pix.root.rotation = xi * 12;
    if (body) body.rotation = xi * 5;
  }

  colorPix(cid) {
    const col = PIXIZ_COULEURS[cid];
    const f = this.faerie;
    const ch = (...noms) => { let c = f; for (const n of noms) { c = c && c.enfant(n); } return c; };
    FvCol.setColor(ch('w0', 'w'), col[0]);
    FvCol.setColor(ch('w1', 'w'), col[0]);
    FvCol.setColor(ch('body', 'tete', 'kami'), col[1]);
    FvCol.setColor(ch('body', 'epaule', 'm'), col[2]);
    FvCol.setColor(ch('body', 'corps', 'm'), col[2]);
    this.blink = this.caps.filter((mc) => mc.cid === this.currentId);
  }

  checkCols() {
    this.flyDec = (this.flyDec + 23) % 628;
    for (const mc of this.caps.slice()) {
      const d = (this.flyDec + mc.dec) % 628;
      mc.y = mc.by + Math.cos(d * 0.01) * 3;
      const dx = mc.x - this.pix.x, dy = mc.y - this.pix.y;
      const flOk = mc.cid === this.currentId;
      if (Math.sqrt(dx * dx + dy * dy) < (flOk ? 26 : 20)) {
        if (flOk) {
          for (let i = 0; i < 16; i++) {
            const p = this.newPhys('pixiz_vanish');
            p.x = mc.x + (this.aleatoire() * 2 - 1) * 10;
            p.y = mc.y + (this.aleatoire() * 2 - 1) * 10;
            p.sleep = this.hasard(20);
            p.root.visible = false;
            p.root.stop();
            p.weight = -(0.1 + this.aleatoire() * 0.1);
            p.root.alpha = 0.5;
            p.timer = 18;
            // trois teintes par couleur (50, 75, 100 %) : le tirage reste, son résultat s'arrondit
            FvCol.setPercentColor(p.root, Math.round((0.5 + this.aleatoire() * 0.5) * 4) / 4, PIXIZ_COULEURS[mc.cid][0]);
          }
          mc.retirer();
          this.caps.splice(this.caps.indexOf(mc), 1);
          this.blink = this.blink.filter((b) => b !== mc);
          this.ballScore++;
          if (this.ballScore === this.ballMax) {
            this.currentId++;
            this.fxColorOk();
            if (this.currentId === this.colorMax) {
              this.setWin(true, 10);
              this.step = 3;
            } else {
              this.ballScore = 0;
              this.colorPix(this.currentId);
            }
          }
        } else {
          this.setWin(false, 30);
          this.fxEnd(mc);
          this.pix.kill();
          mc.retirer();
          this.pix = null;
          this.step = 3;
          return;
        }
      }
    }
  }

  fxTwinkle() {
    const c = 0.1 + this.aleatoire() * 0.4;
    const p = this.newPhys('pixiz_twinkle');
    p.x = this.pix.x + (this.aleatoire() * 2 - 1) * 6;
    p.y = this.pix.y + (this.aleatoire() * 2 - 1) * 6;
    p.root.gotoAndPlay(this.hasard(10) + 1);
    p.vx = this.pix.vx * c;
    p.vy = this.pix.vy * c;
    p.weight = 0.05 + this.aleatoire() * 0.1;
    p.timer = 16 + this.hasard(10);
    p.setScale(0.3 + this.aleatoire() * 0.5);
    return p;
  }

  fxEnd(mc) {
    const max = 8;
    for (let i = 0; i < max; i++) {
      const c = i / max;
      const ec = c * 20;
      const sp = new FvPhys(this, this.dm.attach('pixiz_explosion', FV_DP.PART));
      sp.setScale(1 - c * 0.5);
      sp.x = mc.x + (this.aleatoire() * 2 - 1) * ec;
      sp.y = mc.y + (this.aleatoire() * 2 - 1) * ec;
      sp.sleep = Math.trunc(c * 6);
      sp.root.stop();
      sp.root.visible = false;
      sp.root.rotation = this.aleatoire() * 360;
      sp.vr = (this.aleatoire() * 2 - 1) * 16;
      sp.fr = 0.92;
      sp.weight = -this.aleatoire() * 0.35 * c;
      sp.timer = 17;
    }
    this.fxBoomTwinkle(48, 6);
  }

  fxBoomTwinkle(max, speedMax) {
    for (let i = 0; i < max; i++) {
      const p = this.fxTwinkle();
      const a = i / max * 6.28;
      const sp = 2 + this.aleatoire() * speedMax;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.frict = 0.92;
      p.x += p.vx * 6;
      p.y += p.vy * 6;
      p.timer += 20;
    }
  }

  fxColorOk() {
    this.flh = 100;
    this.fxBoomTwinkle(24, 4);
    const mc = this.dm.attach('fx_onde', FV_DP.PART);
    mc.x = this.pix.x;
    mc.y = this.pix.y;
    this.glowTimer = 0;
  }
}

/** Num.hMod : ramener n dans [-m, m[. */
function fvHMod(n, m) {
  while (n > m) n -= 2 * m;
  while (n < -m) n += 2 * m;
  return n;
}

/*
 * Tree.hx — L'ARBRE EN ÉQUILIBRE : le bonhomme porte un arbre debout sur sa
 * tête ; il suit la souris et l'arbre penche de plus en plus (son angle se
 * multiplie à chaque image). Il faut tenir jusqu'à la fin du temps — passé
 * 0,8 radian, l'arbre tombe et c'est perdu.
 */
class FvTree extends JeuFever {
  initFever(dif) {
    this.pause = 0;
    this.gameTime = 150 + dif * 300;
    this.lagTimer = 100;
    this.frame = 0;
    this.angle = this.aleatoire() * 0.01;
    this.oldAngle = this.angle;
    this.timer = null;
    this.dm.attach('tree_bg', 0);
    this.shade = this.dm.attach('mcTreeShade', FV_DP.SPRITE);
    this.shade.x = FV_W * 0.5;
    this.shade.y = 216 + 3;
    this.shade.scaleX = 0;
    this.tree = this.newSprite('mcTreeTree');
    this.tree.x = FV_W * 0.5;
    this.tree.y = 197;
    this.tree.updatePos();
    this.hero = this.newSprite('mcTreeHero');
    this.hero.x = FV_W * 0.5;
    this.hero.y = 219;
    this.hero.updatePos();
    this.dm.attach('mcTreeHerb', FV_DP.SPRITE);
    this.step = -1;
    this.weight = 1.03;
  }

  majFever() {
    switch (this.step) {
      case -1:
        if (this.pause++ > 15) this.step = 1;
        break;
      case 1: {
        const dx = this.getMousePos().x - this.hero.x;
        const vx = borner(-4, dx * 0.1, 4);
        this.hero.x += vx;
        this.frame = this.frame + vx * 4;
        this.angle -= vx * 0.005;
        while (this.frame < 0) this.frame += 80;
        while (this.frame > 80) this.frame -= 80;
        this.hero.root.gotoAndStop(Math.trunc(this.frame) + 1);
        let c = 1.0;
        if (this.lagTimer !== null) {
          this.lagTimer--;
          if (this.lagTimer < 0) { c = 1 - this.lagTimer / 100; this.lagTimer = null; }
        }
        this.weight *= 1.0003;
        this.angle *= (this.weight * c) + 1 * (1 - c);
        this.tree.root.rotation = this.angle / 0.0174;
        this.tree.x = this.hero.x;
        if (Math.abs(this.angle) > 0.8 && this.gagnant !== true) this.initFall();
        this.moveShade(this.angle - 1.57);
        this.oldAngle = this.angle;
        break;
      }
      case 2: {
        for (const o of this.pl) {
          o.vy += 0.3;
          o.vx *= 0.95;
          o.vy *= 0.95;
          o.x += o.vx;
          o.y += o.vy;
          if (o.y > 216) { o.y = 216; o.vy *= -0.9; }
        }
        const p0 = this.pl[0], p1 = this.pl[1];
        const dx = p0.x - p1.x, dy = p0.y - p1.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const d = 197 - dist;
        const a = Math.atan2(dy, dx);
        p0.x += Math.cos(a) * d * 0.5;
        p0.y += Math.sin(a) * d * 0.5;
        p1.x -= Math.cos(a) * d * 0.5;
        p1.y -= Math.sin(a) * d * 0.5;
        this.tree.x = p0.x;
        this.tree.y = p0.y;
        this.tree.root.rotation = a / 0.0174 - 90;
        this.moveShade(a + 3.14);
        if (this.timer !== null) {
          this.timer--;
          if (this.timer < 0) {
            this.flHorsTemps = false;
            this.setWin(false, 10);
            this.timer = null;
          }
        }
        break;
      }
      default: break;
    }
    this.majSprites();
  }

  moveShade(a) {
    this.shade.x = this.tree.x;
    this.shade.scaleX = Math.cos(a) * 197 * 0.01;
  }

  initFall() {
    this.flHorsTemps = true;
    this.step = 2;
    this.pl = [{ x: this.tree.x, y: this.tree.y, vx: 0, vy: 0 }];
    let a = this.angle - 1.57;
    const x = this.pl[0].x + Math.cos(a) * 197;
    const y = this.pl[0].y + Math.sin(a) * 197;
    a = this.oldAngle - 1.57;
    const ox = this.pl[0].x + Math.cos(a) * 197;
    const oy = this.pl[0].y + Math.sin(a) * 197;
    this.pl.push({ x, y, vx: x - ox, vy: y - oy });
    const mc = this.dm.attach('mcTreeHeroAngry', FV_DP.SPRITE);
    mc.x = this.hero.x;
    mc.y = this.hero.y;
    this.hero.kill();
    this.timer = 20;
  }

  /** outOfTime : tenir jusqu'au bout, c'est gagner. */
  horsTemps() { if (!this.flHorsTemps) this.gagne(true); }
}

/*
 * ShakeTree.hx — SECOUER LE POMMIER : la souris penche l'arbre de gauche à
 * droite ; chaque pomme tient par une attache qui s'use aux secousses, puis
 * tombe. Gagné quand les huit pommes sont à terre. Une fois l'arbre nu, il
 * revient en se balançant tout seul.
 *
 * Fever le dessinait en 400 × 400 (pas de zoomOld) : on le réduit à 0,6.
 */
class FvShakeTree extends JeuFever {
  constructor(socle) { super(socle); this.fvZoom = 0.6; }

  initFever(dif) {
    this.gameTime = 320 - dif * 200;
    this.yBase = 400 - 50;
    this.hh = 100;
    this.ray = 12;
    this.groundLevel = 400 - 12;
    this.angle = 0;
    this.oldAngle = 0;
    this.angleSpeed = 0;
    this.nbFruit = 8;
    this.attachElements();
    this.updateTronc(0.5);
  }

  attachElements() {
    const W = 400;
    this.bg = this.dm.attach('shakeTree_bg', 0);
    this.bg.enfant('smc').stop();
    this.dShade = this.dm.empty(FV_DP.SPRITE);
    this.tronc = this.newSprite('mcShakeTronc');
    this.tronc.x = W * 0.5;
    this.tronc.y = this.yBase;
    this.tronc.updatePos();
    this.top = this.newSprite('mcShakeTreeTop');
    this.top.x = W * 0.5;
    this.top.y = this.yBase - this.hh;
    this.top.updatePos();
    this.dTop = this.dm.empty(FV_DP.SPRITE);
    this.fList = [];
    for (let i = 0; i < this.nbFruit; i++) {
      let a = 0, d = 0, t = 0;
      for (;;) {
        t++;
        a = -this.aleatoire() * 3.14;
        d = this.aleatoire() * 100;
        const x = this.top.x + Math.cos(this.angle + a) * d;
        const y = this.top.y + Math.sin(this.angle + a) * d;
        let flGood = true;
        for (const f of this.fList) {
          if (f.getDist({ x, y }) < 40 - (t * 0.1)) { flGood = false; break; }
        }
        if (flGood) break;
      }
      const mc = this.newPhys('mcShakeApple');
      mc.flGround = false;
      mc.a = a;
      mc.d = d;
      mc.x = this.top.x + Math.cos(this.angle + mc.a) * mc.d;
      mc.y = this.top.y + Math.sin(this.angle + mc.a) * mc.d;
      mc.lnk = 100 + this.aleatoire() * 200;
      mc.updatePos();
      this.fList.push(mc);
    }
    const herbe = this.dm.attach('mcShakeHerb', FV_DP.SPRITE);
    herbe.y = 400;
  }

  majFever() {
    this.majSprites();
    this.updateTronc(this.getMousePos().x / 400);
    this.updateFruits();
    this.oldAngle = this.angle;
  }

  updateTronc(c) {
    if (this.flHorsTemps) {
      this.angleSpeed -= this.angle * 0.2;
      this.angleSpeed *= 0.95;
      this.angle += this.angleSpeed;
    } else {
      this.angle = Math.min(Math.max(0, c), 1) - 0.5;
    }
    const t = this.tronc, hh = this.hh;
    const ex = t.x + Math.cos(this.angle - 1.57) * hh;
    const ey = t.y + Math.sin(this.angle - 1.57) * hh;
    let g = this.dTop.graphics;
    g.clear();
    g.lineStyle(36, 0x73522B, 100);
    g.moveTo(t.x, t.y);
    g.curveTo(t.x, t.y - hh * 0.5, ex, ey);
    g = this.dShade.graphics;
    g.clear();
    g.lineStyle(40, 0x000000, 100);
    g.moveTo(t.x, t.y);
    g.curveTo(t.x, t.y - hh * 0.5, ex, ey);
    this.top.root.rotation = this.angle / 0.0174;
    this.top.x = ex;
    this.top.y = ey;
  }

  updateFruits() {
    const da = this.oldAngle - this.angle;
    let flFreeTree = true;
    for (const mc of this.fList) {
      if (mc.lnk > 0) {
        flFreeTree = false;
        mc.x = this.top.x + Math.cos(this.angle + mc.a) * mc.d;
        mc.y = this.top.y + Math.sin(this.angle + mc.a) * mc.d;
        mc.lnk -= Math.abs(da) * 10;
        if (mc.lnk < 0) { mc.weight = 1; mc.vx += da * 10; }
      } else if (mc.y > this.groundLevel - this.ray) {
        mc.y = this.groundLevel - this.ray;
        mc.vy *= -0.5;
        mc.vx *= 0.75;
        if (mc.flGround !== true) this.nbFruit--;
        mc.flGround = true;
      }
      mc.root.x = mc.x;
      mc.root.y = mc.y;
    }
    if (!this.flHorsTemps && flFreeTree) {
      this.flHorsTemps = true;          // timeProof
      this.bg.enfant('smc').play();
    }
    if (this.nbFruit === 0) this.setWin(true, 10);
  }
}

/*
 * Sheep.hx — LE CHIEN DE BERGER : le chien suit la souris ; les moutons le
 * fuient (à moins de 80 px) et errent sinon. Un clic aboie : les moutons
 * proches détalent. Gagné quand tous ont passé la porte de l'enclos, en
 * haut (plus étroite avec la difficulté).
 */
const SHEEP_PORTE = [47, 33, 19];
class FvSheep extends JeuFever {
  initFever(dif) {
    this.gameTime = 480;
    this.di = Math.min(2, Math.trunc(dif * 2));
    this.bg = this.dm.attach('sheep_bg', 0);
    this.bar = this.dm.attach('mcSheepBarrier', FV_DP.SPRITE);
    this.bar.gotoAndStop(1 + this.di);
    this.sList = [];
    const m = 20;
    const max = Math.round(1 + dif * 15 - this.di * 2);
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcSheep');
      sp.x = m + this.hasard(240 - 2 * m);
      sp.y = m + this.hasard(240 - 2 * m);
      if (i < 2) sp.y = 240 * 0.75;
      sp.a = this.aleatoire() * 6.28;
      sp.ta = sp.a;
      sp.sp = 0.8;
      sp.pd = this.aleatoire() * 628;
      sp.flIn = false;
      sp.updatePos();
      sp.root.stop();
      this.sList.push(sp);
    }
    const dog = this.newPhys('mcSheepDog');
    this.dog = dog;
    dog.x = 120;
    dog.y = 120;
    dog.a = 0;
    dog.ta = 0;
    dog.pd = 0;
    dog.updatePos();
  }

  majFever() {
    if (this.step === 1) {
      this.moveDog();
      this.sList.sort((a, b) => (a.y > b.y ? 1 : (a.y < b.y ? -1 : 0)));
      for (const sp of this.sList) {
        this.moveSheep(sp);
        if (sp.y > this.dog.y) this.dm.over(this.dog.root);
        this.dm.over(sp.root);
      }
      if (this.sList.every((sp) => sp.flIn)) this.setWin(true, 20);
    }
    this.majSprites();
  }

  moveDog() {
    const dog = this.dog;
    const m = this.getMousePos();
    dog.ta = dog.getAng(m);
    let da = dog.ta - dog.a;
    while (da > 3.14) da -= 6.28;
    while (da < -3.14) da += 6.28;
    dog.a += da * 0.2;
    const sp = borner(0, (dog.getDist(m) - 10) * 0.1, 5);
    dog.vx = Math.cos(dog.a) * sp;
    dog.vy = Math.sin(dog.a) * sp;
    let c = dog.a / 6.28 - 0.25;
    while (c < 0) c += 1;
    while (c > 1) c -= 1;
    dog.root.gotoAndStop(1 + Math.trunc(c * 58));
  }

  moveSheep(sp) {
    const dd = sp.getDist(this.dog);
    if (sp.flIn) {
      sp.ta = -1.57;
      sp.sp = 2;
    } else if (dd < 80) {
      sp.ta = this.dog.getAng(sp);
      sp.sp += (1 - dd / 80) * 0.5;
    } else if (this.hasard(80) === 0 && sp.sp < 0.8) {
      sp.ta = this.aleatoire() * 6.28;
      sp.sp = 0.8;
    }
    sp.pd = sp.pd + sp.sp * 30;
    sp.sp *= 0.9;
    if (!sp.flIn) this.checkBounds(sp);
    let da = sp.ta - sp.a;
    while (da > 3.14) da -= 6.28;
    while (da < -3.14) da += 6.28;
    sp.a += da * 0.1;
    sp.vx = Math.cos(sp.a) * sp.sp;
    sp.vy = Math.sin(sp.a) * sp.sp;
    let c = sp.a / 6.28 - 0.25;
    while (c < 0) c += 1;
    while (c > 1) c -= 1;
    sp.root.gotoAndStop(1 + Math.trunc(c * 58));
    this.checkCol(sp);
  }

  onClick() {
    const smc = this.dog.root.enfant('smc');
    for (const sp of this.sList) {
      if (this.dog.getDist(sp) < 50) sp.sp = 8;
      if (smc) { smc.play(); smc.rotation = this.dog.a / 0.0174; }
    }
  }

  checkCol(sp) {
    for (const spo of this.sList) {
      if (sp === spo) continue;
      const dist = sp.getDist(spo);
      if (dist < 20) {
        const d = (20 - dist) * 0.5;
        const a = sp.getAng(spo);
        sp.x -= Math.cos(a) * d;
        sp.y -= Math.sin(a) * d;
        spo.x += Math.cos(a) * d;
        spo.y += Math.sin(a) * d;
      }
    }
  }

  checkBounds(sp) {
    const m = 10;
    if (sp.x < m || sp.x > 240 - m) {
      sp.x = Math.min(Math.max(m, sp.x), 240 - m);
      this.evade(sp);
    }
    const flEnter = Math.abs(120 - sp.x) < SHEEP_PORTE[this.di];
    if (sp.y < 10 + m && !flEnter) {
      sp.y = Math.max(10 + m, sp.y);
      this.evade(sp);
    }
    if (flEnter && sp.y < 20 + m) sp.flIn = true;
    if (sp.y > 240 - m) {
      sp.y = Math.min(sp.y, 240 - m);
      this.evade(sp);
    }
  }

  evade(sp) {
    let wa = null, bda = 30000;
    for (let i = 0; i < 2; i++) {
      let x = sp.x + Math.cos(sp.ta) * 20;
      let y = sp.y + Math.sin(sp.ta) * 20;
      let a = sp.ta;
      const sens = i * 2 - 1;
      let garde = 0;
      while (this.isOut(x, y) && garde++ < 2000) {
        a += 0.01 * sens;
        x = sp.x + Math.cos(a) * 20;
        y = sp.y + Math.sin(a) * 20;
      }
      let da = a - sp.ta;
      while (da > 3.14) da -= 6.28;
      while (da < -3.14) da += 6.28;
      if (Math.abs(da) < Math.abs(bda)) { bda = da; wa = a; }
    }
    sp.ta = wa;
  }

  isOut(x, y) {
    const fl = y < 10 && Math.abs(120 - x) > SHEEP_PORTE[this.di];
    return x < 0 || x > 240 || y > 240 || fl;
  }
}

/*
 * Glass.hx — LE VERRE ET LA BESTIOLE : une bestiole court au hasard sur la
 * table ; le verre (vu de biais : son ombre suit la souris) tombe au clic.
 * Gagné si elle est dessous.
 */
class FvGlass extends JeuFever {
  initFever(dif) {
    this.gameTime = 200;
    this.speed = 1 + dif * 4;
    this.gy = 60;
    this.run = 0;
    this.timer = 0;
    this.flWillWin = false;
    this.bg = this.dm.attach('glass_bg', 0);
    this.gs = this.newPhys('mcGlassShade');
    this.gs.x = FV_W * 0.5;
    this.gs.y = FV_H * 0.5;
    this.gs.updatePos();
    this.gs.root.y = FV_H * 0.5 + this.gs.y * 0.5;
    this.glassBack = this.dm.attach('mcGlass', FV_DP.SPRITE);
    this.glassBack.gotoAndStop('2');
    const ball = this.newPhys('mcGlassBall');
    this.ball = ball;
    ball.y = FV_H * 0.5;
    ball.x = FV_W * (0.25 + this.aleatoire() * 0.5);
    ball.a = 3.14;
    ball.va = 0;
    ball.updatePos();
    ball.root.y = FV_H * 0.5 + ball.y * 0.5;
    this.glass = this.dm.attach('mcGlass', FV_DP.SPRITE);
    this.glass.x = FV_W * 0.5;
    this.glass.y = FV_H * 0.25;
    this.glass.stop();
    this.updateGlassPos();
  }

  majFever() {
    this.moveBall();
    switch (this.step) {
      case 1:
        this.gs.toward(this.getMousePos(), 0.2, null);
        if (this.clickFv) this.step = 2;
        break;
      case 2:
        this.gy -= 25;
        if (this.gy < 0) {
          this.gy = 0;
          if (this.gs.getDist(this.ball) < 15) {
            this.flHorsTemps = true;
            this.willWin(true);
          } else {
            this.willWin(false);
            if (this.ball.y < this.gs.y) this.dm.under(this.ball.root);
            if (this.ball.y > this.gs.y) this.dm.over(this.ball.root);
          }
          this.recalBall();
        }
        break;
      case 3:
        this.timer--;
        if (this.timer === 0) this.setWin(this.flWillWin);
        break;
      default: break;
    }
    this.majSprites();
    // specialMaj : la table vue de biais (y écrasé de moitié)
    this.gs.root.y = FV_H * 0.5 + this.gs.y * 0.5;
    this.ball.root.y = FV_H * 0.5 + this.ball.y * 0.5;
    this.updateGlassPos();
  }

  moveBall() {
    const ball = this.ball;
    ball.va += (this.aleatoire() * 2 - 1) * 0.05;
    ball.va *= 0.92;
    ball.a += ball.va;
    while (ball.a > 3.14) ball.a -= 6.28;
    while (ball.a < -3.14) ball.a += 6.28;
    let vx = Math.cos(ball.a) * this.speed;
    let vy = Math.sin(ball.a) * this.speed;
    ball.x += vx;
    ball.y += vy;
    if (ball.x < 6 || ball.x > FV_W - 6) { vx *= -1; ball.a = Math.atan2(vy, vx); ball.va *= 0.5; }
    if (ball.y < 6 || ball.y > FV_H - 6) { vy *= -1; ball.a = Math.atan2(vy, vx); ball.va *= 0.5; }
    const fr = Math.trunc(((ball.a / 6.28) + 0.5) * 40);
    ball.root.gotoAndStop(fr + 1);
    this.run = (this.run + this.speed) % 20;
    const p0 = ball.root.enfant('p0'), p1 = ball.root.enfant('p1');
    if (p0) p0.gotoAndStop(Math.trunc(this.run));
    if (p1) p1.gotoAndStop(Math.trunc((this.run + 10) % 20));
    if (this.step === 3) this.recalBall();
  }

  recalBall() {
    const ball = this.ball;
    const dist = this.gs.getDist(ball);
    const a = this.gs.getAng(ball);
    const ca = Math.cos(a), sa = Math.sin(a);
    if (this.flWillWin && dist > 15 - 6) {
      const d = dist - 9;
      ball.x -= ca * d;
      ball.y -= sa * d;
      ball.a = a + 3.14 + (this.aleatoire() * 2 - 1) * 0.3;
    }
    if (!this.flWillWin && dist < 15 + 6) {
      const d = 21 - dist;
      ball.x += ca * d;
      ball.y += sa * d;
      ball.a = a + (this.aleatoire() * 2 - 1) * 0.3;
    }
  }

  // le verre est tombé : l'issue est jouée, le chrono ne la change plus
  willWin(flag) { this.flWillWin = flag; this.step = 3; this.timer = 12; this.flHorsTemps = true; }

  updateGlassPos() {
    this.glass.x = this.gs.root.x;
    this.glassBack.x = this.gs.root.x;
    this.glass.y = this.gs.root.y - this.gy;
    this.glassBack.y = this.gs.root.y - this.gy;
  }
}

/*
 * PlatJump.hx — LE SAUT DE PLATEFORMES : trois plateformes filent de gauche
 * à droite ; on prépare le saut en appuyant, on saute en relâchant. Il faut
 * atteindre la plus haute (celle qui brille). Les plateformes rétrécissent
 * avec la difficulté.
 */
class FvPlatJump extends JeuFever {
  initFever(dif) {
    this.gameTime = 280;
    this.pi = null;
    this.ni = null;
    const max = 3;
    const ec = 240 / (max + 1);
    // Cs.getRandRep : trois parts au hasard, de somme 1
    const r = [];
    let sum = 0;
    for (let i = 0; i < max; i++) { r[i] = this.hasard(100); sum += r[i]; }
    for (let i = 0; i < max; i++) r[i] = r[i] / (sum || 1);
    this.pList = [];
    for (let i = 0; i < max; i++) {
      const mc = this.dm.attach('mcRayPlateforme', FV_DP.SPRITE);
      mc.ray = Math.max(10, 60 - dif * 40);
      mc.speed = 1.5 + r[i] * 3;
      mc.x = mc.ray + this.aleatoire() * (240 - 2 * mc.ray);
      mc.y = (i + 1) * ec;
      mc.gotoAndStop(i === 0 ? 2 : 1);
      this.formerPlat(mc);
      this.pList.push(mc);
    }
    this.hero = this.newPhys('mcPlatMonster');
    this.hero.frict = 0.96;
    this.hero.x = 120;
    this.hero.y = 236;
    this.hero.updatePos();
    this.bg = this.dm.attach('platjump_bg', 0);
  }

  /** La largeur de la plateforme : le milieu étiré, les bouts à ±ray. */
  formerPlat(mc) {
    const m = mc.enfant('m'), s0 = mc.enfant('s0'), s1 = mc.enfant('s1');
    if (m) m.scaleX = mc.ray * 0.02;
    if (s0) s0.x = -mc.ray;
    if (s1) s1.x = mc.ray;
  }

  majFever() {
    const hero = this.hero;
    this.movePlats();
    if (this.pi !== null) hero.x += this.pList[this.pi].speed;
    switch (this.step) {
      case 1:
        if (this.clickFv) { hero.root.gotoAndPlay('prepare'); this.step = 2; }
        break;
      case 2:
        if (!this.clickFv) {
          this.pi = null;
          hero.weight = 0.5;
          hero.vy = -11;
          hero.root.gotoAndPlay('jump');
          this.step = 3;
          this.flHorsTemps = true;    // sur le fil : le saut se juge à l'atterrissage
        }
        break;
      case 3:
        if (hero.vy > 0) {
          this.ni = null;
          for (let id = 0; id < this.pList.length; id++) {
            if (hero.y < this.pList[id].y) { this.ni = id; break; }
          }
          hero.root.gotoAndPlay('jump_end');
          this.step = 4;
        }
        break;
      case 4:
        if (this.ni !== null) {
          const mc = this.pList[this.ni];
          if (hero.y > mc.y) {
            if (Math.abs(hero.x - mc.x) < mc.ray) {
              this.pi = this.ni;
              this.landing(mc.y);
              if (this.ni === 0) {
                this.step = 5;
                hero.root.gotoAndPlay('win');
                mc.gotoAndStop(1);
                this.formerPlat(mc);
                this.setWin(true, 34);
              }
            } else {
              this.ni++;
              if (this.ni === this.pList.length) this.ni = null;
            }
          }
        } else if (hero.y > 236) this.landing(236);
        break;
      default: break;
    }
    this.majSprites();
  }

  movePlats() {
    for (const mc of this.pList) {
      mc.x += mc.speed;
      if (mc.x < mc.ray || mc.x > 240 - mc.ray) {
        mc.x = borner(mc.ray, mc.x, 240 - mc.ray);
        mc.speed *= -1;
      }
    }
  }

  landing(y) {
    if (this.gagnant === null) this.flHorsTemps = false;   // posé ailleurs : le chrono reprend ses droits
    this.hero.weight = null;
    this.hero.y = y;
    this.hero.vy = 0;
    this.hero.root.gotoAndPlay('land');
    this.step = 1;
  }
}

/*
 * Clou.hx — LE CLOU : le marteau suit la souris ; il faut l'abattre fort et
 * bien d'aplomb sur la tête du clou pour l'enfoncer jusqu'au bout. Un coup
 * trop mou ne l'enfonce pas ; le marteau rapetisse et le clou durcit avec la
 * difficulté.
 */
class FvClou extends JeuFever {
  initFever(dif) {
    this.gameTime = 280;
    this.ray = 40 - dif * 25;
    this.seuil = 2 + dif * 6.5;
    this.power = 0;
    this.flLeft = false;
    this.bg = this.dm.attach('clou_bg', 0);
    this.ham = this.newPhys('mcBigHammer');
    this.ham.x = 240;
    this.ham.y = 120;
    this.ham.frict = 0.92;
    this.ham.updatePos();
    this.ham.root.scaleX = this.ray * 0.02;
    this.ham.root.scaleY = this.ray * 0.02;
    this.clou = this.bg.enfant('clou_');
  }

  majFever() {
    const ham = this.ham, clou = this.clou;
    const mp = this.getMousePos();
    const oy = ham.y;
    ham.vx += borner(-1, (mp.x - ham.x) * 0.05, 1);
    const dy = mp.y - ham.y;
    ham.y += dy * (dy > 0 ? 0.5 : 0.2);
    switch (this.step) {
      case 1:
        if (ham.y > clou.y - 65) {
          const dfx = ham.x - clou.x;
          if (Math.abs(dfx) < this.ray + 8) {
            if (this.power > this.seuil) {
              this.power -= this.seuil;
              const max = (192 + 65) - 4;
              clou.y = Math.min(clou.y + this.power, max);
              if (clou.y === max) this.setWin(true, 20);
            }
            ham.y = clou.y - 65;
            ham.vx *= 0.5;
          } else {
            this.step = 2;
            this.flLeft = dfx < 0;
          }
          this.power = 0;
        }
        break;
      case 2:
        if (ham.y < clou.y - 65) {
          this.step = 1;
        } else {
          const lim = 8 + this.ray;
          if (this.flLeft && ham.x > clou.x - lim) { ham.x = clou.x - lim; ham.vx *= 0.1; }
          if (!this.flLeft && ham.x < clou.x + lim) { ham.x = clou.x + lim; ham.vx *= 0.1; }
          if (ham.y > 192) { ham.y = 192; this.power = 0; }
        }
        break;
      default: break;
    }
    const d = ham.y - oy;
    this.power *= 0.5;
    if (d > 0) this.power += d * 0.2;
    ham.root.rotation = 40 * Math.max(0, 1 - (ham.y * 2 / 240));
    this.majSprites();
  }
}

/*
 * PopBalloon.hx — LES BALLONS : une guirlande de ballons dérive ; il faut
 * crever, en le survolant, le ballon désigné (le dernier de la file), puis
 * le suivant… Des coups de vent balaient l'écran en diagonale.
 * Fever forçait la difficulté au maximum (dif = 1) : le jeu suit ici la
 * vraie difficulté : deux ballons de plus par tranche de 10 % (6 à 0 %,
 * 16 à 50 %, 26 à 100 %), des vents de plus en plus forts.
 */
class FvPopBalloon extends JeuFever {
  initFever(dif) {
    this.gameTime = 160;      // Fever : 240 — réduit d'un tiers
    this.wCount = 1;
    this.wind = null;
    this.wx = 0; this.wy = 0;
    this.wList = [];
    this.bg = this.dm.attach('popballoon_bg', 0);
    const ray = 30;
    const speed = 0.1 + dif * 0.3;
    const p = { va: 0, a: this.aleatoire() * 6.28, x: 240 - 2 * ray, y: 240 - 2 * ray };
    // deux ballons de plus par tranche de 10 % : 6 à 0 %, 16 à 50 %, 26 à 100 %
    const tranche = Math.min(10, Math.floor(dif * 10 + 1e-9));
    const max = 6 + tranche * 2;
    this.bList = [];
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcBalloon');
      const a = this.aleatoire() * 6.28;
      sp.x = p.x;
      sp.y = p.y;
      sp.vx += Math.cos(a) * this.aleatoire() * speed;
      sp.vy += Math.sin(a) * this.aleatoire() * speed;
      sp.root.stop();
      sp.updatePos();
      this.bList.push(sp);
      p.va += (this.hasard(2) * 2 - 1) * 0.25;
      p.va *= 0.9;
      p.a += p.va;
      let vx = Math.cos(p.a) * ray;
      let vy = Math.sin(p.a) * ray;
      p.x += vx;
      p.y += vy;
      if (p.x < ray || p.x > 240 - ray) { p.x = borner(ray, p.x, 240 - ray); vx *= -1; p.a = Math.atan2(vy, vx); }
      if (p.y < ray || p.y > 240 - ray) { p.y = borner(ray, p.y, 240 - ray); vy *= -1; p.a = Math.atan2(vy, vx); }
    }
    this.selectNext();
  }

  majFever() {
    if (this.step === 1) {
      const mp = this.getMousePos();
      if (this.next.getDist(mp) < 16) {
        const p = this.newPhys('partBalloonBurst');
        p.x = this.next.x;
        p.y = this.next.y;
        p.root.rotation = this.aleatoire() * 360;
        p.timer = 6;
        p.fadeType = -1;
        p.updatePos();
        this.next.kill();
        this.bList.pop();
        if (this.bList.length > 0) this.selectNext();
        else { this.next = null; this.setWin(true, 15); this.step = 2; }
      }
      for (const b of this.bList) {
        if (b.x < 16 || b.x > 240 - 16) { b.x = borner(16, b.x, 240 - 16); b.vx *= -1; }
        if (b.y < 16 || b.y > 240 - 16) { b.y = borner(16, b.y, 240 - 16); b.vy *= -1; }
      }
      // WIND
      if (this.wind === null) {
        if (this.hasard(Math.trunc((30 - this.fvDif * 10) * this.wCount)) === 0) {
          this.wind = 0;
          const a = this.aleatoire() * 6.28;
          const speed = 0.4 + this.fvDif * 1.5;
          this.wx = Math.cos(a) * speed;
          this.wy = Math.sin(a) * speed;
          this.wList = this.bList.slice();
          this.wCount++;
        }
      } else {
        this.wind += 10;
        for (const b of this.wList.slice()) {
          if (b.x + b.y < this.wind) {
            b.vx += this.wx;
            b.vy += this.wy;
            this.wList.splice(this.wList.indexOf(b), 1);
          }
        }
        if (this.wList.length === 0) this.wind = null;
      }
    }
    this.majSprites();
  }

  selectNext() {
    this.next = this.bList[this.bList.length - 1];
    this.next.root.gotoAndStop(2);
  }
}

/*
 * Geyser.hx — LE GEYSER : un geyser crache du couscous et, de temps en
 * temps, une bille ; le verre (à la souris) recueille les billes, et on le
 * renverse (bouton enfoncé) au-dessus du tube de droite pour l'emplir. Gagné
 * quand le tube est plein. Le petit bonhomme qui court en bas se fait
 * assommer par les billes qui tombent.
 */
class FvGeyser extends JeuFever {
  initFever(dif) {
    this.gameTime = 520;
    this.gRay = 20;
    this.bRay = 4;
    this.tRay = 9;
    this.pression = 0;
    this.gl = 240 - 8;
    this.tubeNum = 0;
    this.tubeObj = 3 + Math.round(dif * 8);
    this.tubeHeight = this.tubeObj * (this.bRay * 2 * 0.85);
    this.fallTimer = 0;
    this.eList = [];
    this.fList = [];
    this.bg = this.dm.attach('geyser_bg', 0);
    this.runner = this.dm.attach('mcGeyserRunner', FV_DP.SPRITE);
    this.runner.x = 120;
    this.runner.y = this.gl;
    this.runner.vx = -4;
    this.tube = this.dm.empty(FV_DP.SPRITE);
    this.tube.x = 240 - (this.tRay + 4);
    this.tube.y = 240;
    const mc = this.tube.addChild(new FvClip(this, FV_NOMS.mcGeyserTube));
    mc.scaleY = this.tubeHeight * 0.01;
    this.rendre();
    this.arrow = this.dm.attach('McGeyserArrow', FV_DP.SPRITE);
    this.arrow.x = this.tube.x;
    this.arrow.y = this.tube.y - (this.tube.bornes().height + 10);
    this.glass = this.newPhys('mcGeyserGlass');
    this.glass.x = 120;
    this.glass.y = 120;
    this.glass.root.stop();
    this.glass.updatePos();
  }

  majFever() {
    this.majSprites();
    if (this.step !== 1) return;
    this.genElements();
    this.moveElements();
    this.moveGlass();
    for (const mc of this.fList.slice()) {
      mc.vy += 0.4;
      mc.vy *= 0.98;
      mc.y += mc.vy;
      if (mc.y > mc.ty) { mc.y = mc.ty; mc.x = mc.tx; this.fList.splice(this.fList.indexOf(mc), 1); }
    }
    const r = this.runner;
    if (r.rotation > 0) {
      r.vx *= 0.9;
    } else {
      if (r.x < 5) { r.x = 5; this.turn(); }
      if (r.x > 240 - 33) { r.x = 240 - 33; this.turn(); }
      if (this.hasard(60) === 0) this.turn();
    }
    r.x += r.vx;
  }

  turn() { this.runner.vx *= -1; this.runner.scaleX *= -1; }

  genElements() {
    const sp = this.newElement();
    if (this.hasard(16) === 0 || this.pression > 16) { this.morphToBall(sp); this.pression = 0; }
    else this.pression++;
    sp.updatePos();
  }

  newElement() {
    const sp = this.newPhys('mcCouscous');
    sp.x = 120 + (this.aleatoire() * 2 - 1) * 10;
    sp.y = 240 + this.aleatoire() * 5 - 55;
    const a = (this.aleatoire() * 2 - 1) * 0.4 - 1.57;
    const p = 5 + this.aleatoire() * 10;
    sp.vx = Math.cos(a) * p;
    sp.vy = Math.sin(a) * p;
    sp.vz = (this.aleatoire() * 2 - 1) * p;
    sp.weight = 0.2;
    sp.ray = 4;
    sp.z = 0;
    sp.tm = 2000;
    sp.vr = this.aleatoire() * 5;
    sp.flGlassUp = null;
    sp.flTubeUp = null;
    sp.root.rotation = this.aleatoire() * 360;
    sp.root.gotoAndStop(this.hasard(2) + 1);
    sp.updatePos();
    this.eList.push(sp);
    return sp;
  }

  morphToBall(el) {
    el.root.gotoAndStop('3');
    el.flGlassUp = false;
    el.flTubeUp = false;
    el.weight = 0.4;
    el.vz = 0;
  }

  moveElements() {
    const glass = this.glass, tube = this.tube, bRay = this.bRay, gRay = this.gRay, tRay = this.tRay;
    for (const sp of this.eList.slice()) {
      sp.vz *= 0.96;
      sp.z += sp.vz;
      const prc = Math.min(Math.max(0, 20 + sp.z * 0.4), 80);
      FvCol.setPercentColor(sp.root, prc * 0.01, 0x479E4B);
      // CHECK GLASS
      if (glass.root.rotation < 5 && sp.vy > 0 && sp.flGlassUp !== null) {
        const flUp = sp.y < glass.y;
        if (!flUp && sp.flGlassUp) {
          const dx = Math.abs(glass.x - sp.x);
          if (dx < gRay - bRay) {
            if (glass.root.currentFrame === 5) {
              sp.vy *= -0.8;
              sp.y = glass.y;
            } else {
              glass.vy += 6;
              glass.root.nextFrame();
              sp.tm = 0;
            }
          }
        }
        sp.flGlassUp = flUp;
      }
      // CHECK TUBE
      if (sp.tm > 0 && sp.vy > 0 && sp.flTubeUp !== null) {
        const flUp = sp.y < (tube.y - this.tubeHeight);
        if (!flUp && sp.flTubeUp) {
          const dx = Math.abs(tube.x - sp.x);
          if (dx < (tRay - bRay) * 1.2) {
            if (this.tubeNum < this.tubeObj) {
              this.tubeNum++;
              const mc = tube.addChild(new FvClip(this, FV_NOMS.mcCouscous));
              tube.ajouts.splice(tube.ajouts.indexOf(mc), 1);
              tube.ajouts.unshift(mc);      // tube.dm.attach(…, 1) : sous le tube (plan 2)
              mc.y = -this.tubeHeight;
              mc.vy = sp.vy;
              mc.ty = bRay - this.tubeNum * (bRay * 2 * 0.85);
              mc.tx = ((this.tubeNum % 2) * 2 - 1) * (tRay - bRay) * 0.7;
              mc.gotoAndStop(3);
              this.fList.push(mc);
              sp.tm = 0;
              if (this.tubeNum === this.tubeObj) this.setWin(true, 10);
            }
            this.arrow.visible = false;
          } else if (dx < tRay + bRay) {
            if (sp.vy > 2) sp.vy *= -0.8;
          }
        }
        sp.flTubeUp = flUp;
      }
      // REBOND
      if (sp.flGlassUp !== null) {
        const r = this.runner;
        if (sp.vy > 2 && r.rotation === 0 && sp.y > this.gl - (bRay + 20) && Math.abs(r.x - sp.x) < bRay * 2) {
          r.gotoAndPlay('dead');
          r.rotation = 0.5;
          sp.y = this.gl - (bRay + 20);
          sp.vy *= -0.5;
          sp.vr = (this.aleatoire() * 2 - 1) * 20;
        }
        if (sp.y > this.gl - bRay) {
          sp.y = this.gl - bRay;
          sp.vy *= -0.5;
          sp.vr = (this.aleatoire() * 2 - 1) * 20;
          if (sp.tm > 20) sp.tm = 10 + this.aleatoire() * 10;
        }
      }
      sp.tm--;
      if (sp.tm < 10) { sp.root.scaleX = sp.tm * 0.1; sp.root.scaleY = sp.root.scaleX; }
      if (sp.x < sp.ray || sp.x > 240 + sp.ray || sp.y > 240 + sp.ray || sp.tm < 0) {
        this.eList.splice(this.eList.indexOf(sp), 1);
        sp.kill();       // hors du jeu : il ne se voit plus (Fever le laissait filer)
      }
    }
  }

  moveGlass() {
    const glass = this.glass;
    const m = this.getMousePos();
    m.y += 10;
    glass.toward(m, 0.4, null);
    let dr = -glass.root.rotation;
    if (this.clickFv) {
      dr = 90 - glass.root.rotation;
      if (dr < 5 && glass.root.currentFrame > 1) {
        this.fallTimer--;
        if (this.fallTimer < 0) {
          const sp = this.newElement();
          sp.x = glass.x + this.bRay;
          sp.y = glass.y + (this.gRay - this.bRay * 2);
          sp.vx = 0.1 + this.aleatoire() * 0.5;
          sp.vy = 0;
          sp.vz = 0;
          this.morphToBall(sp);
          sp.updatePos();
          this.fallTimer = 8;
          glass.root.prevFrame();
        }
      }
    } else {
      this.fallTimer = 0;
    }
    glass.root.rotation += dr * 0.3;
  }
}

/*
 * Hamburger.hx — LE HAMBURGER : les étages tombent en zigzag ; la base suit
 * la souris et il faut les rattraper un à un, bien empilés (à moins de 24 px
 * du dernier).
 * UN ÉTAGE RATÉ ne fait plus perdre : tant qu'il reste du temps, les étages
 * repartent du haut à partir de celui qui manque (lui et ceux qui le
 * suivaient, en l'air ou déjà posés, sont retirés). Seul le temps fait perdre.
 * (Le soleil et les confettis de la victoire venaient d'une autre
 * bibliothèque que bumdum.swf : ils ne sont pas repris.)
 */
class FvHamburger extends JeuFever {
  initFever(dif) {
    // Fever : 650 images. Resserré pour ne laisser le droit qu'à UNE erreur :
    // le temps d'une partie avec un étage raté (le pire, le dernier) mesuré
    // sur quarante parties par difficulté — 550, 340, 224 images à 0, 50,
    // 100 % —, plus un quart de seconde de marge.
    this.gameTime = 565 - 515 * dif + 190 * dif * dif;
    this.gl = 240 - 30;
    this.speed = 1.5 + dif * 2.5;
    this.speedDecal = 3 + dif * 8;
    this.fallTimer = 0;
    this.fallInterval = 35 - dif * 20;
    this.index = 0;
    this.timer = 0;
    this.fList = [];
    this.bg = this.dm.attach('hamburger_bg', 0);
    this.hList = [];
    for (let i = 0; i < 2; i++) {
      const mc = this.dm.attach('mcHamburger', FV_DP.SPRITE);
      mc.gotoAndStop(11 - i * 10);
      mc.y = this.gl;
      this.hList.push({ mc, dx: 0 });
    }
  }

  majFever() {
    switch (this.step) {
      case 1: {
        this.moveAll();
        this.fallTimer--;
        if (this.fallTimer < 0 && this.index < 4) {
          this.index++;
          this.fallTimer = this.fallInterval + this.aleatoire() * this.fallInterval;
          const dec = this.aleatoire() * 628;
          const sd = this.speedDecal + this.aleatoire() * this.speedDecal;
          for (let i = 0; i < 2; i++) {
            const mc = this.dm.attach('mcHamburger', FV_DP.SPRITE);
            mc.gotoAndStop(this.index + 1 + i * 10);
            mc.y = -20;
            if (i === 1) this.dm.under(mc);
            this.fList.push({ mc, decal: dec, flUp: true, sd, idx: this.index });
          }
        }
        for (const info of this.fList.slice()) {
          const mc = info.mc;
          info.decal = (info.decal + info.sd) % 628;
          mc.x = 120 + Math.cos(info.decal / 100) * ((240 - 60) * 0.42);
          mc.y += this.speed;
          if (info.flUp && mc.y > this.gl) {
            mc.y = this.gl;
            info.flUp = false;
            const last = this.hList[this.hList.length - 2];
            const dx = last.mc.x - mc.x;
            if (Math.abs(dx) < 30 * 0.8) {
              this.hList.push({ mc, dx: last.dx - dx, idx: info.idx });
              this.fList.splice(this.fList.indexOf(info), 1);
            }
          }
          if (mc.y > 240) { this.rater(info.idx); break; }
        }
        // le dernier étage posé : gagné, même si le chrono finit pendant le centrage
        if (this.fList.length === 0 && this.index === 4) { this.timer = 0; this.step++; this.flHorsTemps = true; }
        break;
      }
      case 2:
        this.centerAll();
        if (this.timer++ > 6) { this.step++; this.setWin(true, 24); }
        break;
      default: break;
    }
    this.majSprites();
  }

  /** Un étage est tombé : on reprend la chute à partir de lui. */
  rater(k) {
    for (const f of this.fList.slice()) {
      if (f.idx >= k) { f.mc.retirer(); this.fList.splice(this.fList.indexOf(f), 1); }
    }
    for (const h of this.hList.slice()) {
      if (h.idx !== undefined && h.idx >= k) { h.mc.retirer(); this.hList.splice(this.hList.indexOf(h), 1); }
    }
    this.index = k - 1;
    this.fallTimer = this.fallInterval * 0.5;
  }

  moveAll() {
    const x = borner(30, this.getMousePos().x, 240 - 30);
    for (const info of this.hList) info.mc.x = x + info.dx;
  }

  centerAll() {
    const cx = 120, cy = 120 + 14;
    for (const info of this.hList) {
      info.mc.x += ((cx + info.dx) - info.mc.x) * 0.5;
      info.mc.y += (cy - info.mc.y) * 0.5;
    }
  }
}

/*
 * FallApple.hx — LE PANIER DE POMMES : les pommes tombent ; le panier glisse
 * vers la souris (avec de l'inertie) et doit en recueillir huit. Une pomme
 * qui heurte le bord du panier rebondit et le fait tanguer.
 */
class FvFallApple extends JeuFever {
  initFever(dif) {
    this.gameTime = 380 - dif * 60;
    this.aList = [];
    this.ph = 240 - 46;
    this.timer = 10;
    this.bg = this.dm.attach('fallApple_bg', 0);
    const p = this.newPhys('mcPanier');
    this.panier = p;
    p.x = 120;
    p.y = this.ph;
    p.vr = 0;
    p.root.stop();
    p.updatePos();
    p.frict = 0.95;
  }

  majFever() {
    if (this.step === 1) {
      const panier = this.panier;
      panier.towardSpeed({ x: this.getMousePos().x, y: this.ph }, 0.01, 0.7);
      panier.vx *= 0.96;
      const dr = -panier.root.rotation;
      panier.vr += dr * 0.1;
      panier.vr *= 0.97;
      this.timer--;
      if (this.timer < 0) { this.timer = 18; this.addApple(); }
      for (const sp of this.aList) {
        if (sp.step !== 0) continue;
        const adx = Math.abs(panier.x - sp.x);
        if (sp.y > panier.y - 10) {
          sp.step = 1;
          if (adx < 25 - 10 && this.gagnant === null) {
            panier.vy += sp.vy * 0.5;
            sp.kill();
            panier.root.nextFrame();
            if (panier.root.currentFrame === 8) this.setWin(true, 15);
          } else {
            for (let n = 0; n < 2; n++) {
              const sens = n * 2 - 1;
              const pos = { x: panier.x + sens * 25, y: panier.y };
              const dist = sp.getDist(pos);
              if (dist < 10) {
                sp.step = 0;
                const a = sp.getAng(pos);
                const d = 10 - dist;
                const ca = Math.cos(a), sa = Math.sin(a);
                sp.x -= ca * d;
                sp.y -= sa * d;
                const speed = Math.sqrt(sp.vx * sp.vx + sp.vy * sp.vy) * 0.8;
                sp.vx = -ca * speed;
                sp.vy = -sa * speed;
                panier.vr += speed * 0.5 * sens;
                panier.vy += speed * 0.3;
                sp.vr += speed * 2 * sens;
              }
            }
          }
        }
      }
    }
    this.majSprites();
  }

  addApple() {
    const sp = this.newPhys('mcFallApple');
    const r = 10 + 80 * (1 - Math.min(1, this.fvDif));
    sp.x = r + this.aleatoire() * (240 - 2 * r);
    sp.y = -10;
    sp.weight = 0.1 + this.aleatoire() * 0.2;
    sp.frict = 1;
    sp.vr = 0;
    sp.step = 0;
    sp.updatePos();
    this.aList.push(sp);
  }
}

/*
 * Scud.hx — LA DÉFENSE ANTI-MISSILES : des boules de feu tombent sur la
 * ville ; le canon vise la souris et un clic tire un missile qui explose
 * à l'endroit visé. Huit missiles seulement. Tenir jusqu'à la fin du temps
 * sans qu'une boule touche le sol.
 */
class FvScud extends JeuFever {
  initFever(dif) {
    this.gameTime = 420;
    this.rot = 0;
    this.fTimer = 30;
    this.intv = Math.max(1, 30 - dif * 25);
    this.boum = 0.7;
    this.sList = [];
    this.fList = [];
    this.eList = [];
    this.aList = null;
    this.ammo = 8;
    this.displayAmmo();
    this.bg = this.dm.attach('scud_bg', 0);
    this.gun = this.bg.enfant('gun');
  }

  majFever() {
    const gun = this.gun;
    switch (this.step) {
      case 1: {
        const mp = this.getMousePos();
        const dx = mp.x - gun.x, dy = mp.y - gun.y;
        this.rot = borner(-3.14, Math.atan2(dy, dx), 0);
        const grot = this.rot / 0.0174;
        gun.rotation = grot === 0 ? (dx < 0 ? 180 : 0) : grot;
        if (this.clickFv && this.ammo > 0) {
          this.step = 2;
          const sp = this.newPhys('mcScud');
          const srot = this.rot === 0 ? (dx < 0 ? 180 * 0.0174 : 0) : this.rot;
          const ca = Math.cos(srot), sa = Math.sin(srot);
          sp.x = gun.x + ca * 16;
          sp.y = gun.y + sa * 16;
          sp.vx = ca * 2;
          sp.vy = sa * 2;
          sp.d = Math.sqrt(dx * dx + dy * dy) - 16;
          sp.updatePos();
          sp.root.rotation = srot / 0.0174;
          this.sList.push(sp);
          sp.frict = 1;
          this.ammo--;
          this.displayAmmo();
        }
        break;
      }
      case 2:
        if (!this.clickFv) this.step = 1;
        break;
      default: break;
    }
    this.fTimer--;
    while (this.fTimer < 0) {
      this.fTimer += this.intv;
      this.intv *= 1.2;
      this.addFireBall();
    }
    this.updateShots();
    this.updateExplos();
    this.updateFireBalls();
    this.majSprites();
  }

  updateShots() {
    for (const sp of this.sList.slice()) {
      sp.d -= 2;
      if (sp.d < 0) {
        this.explode(sp.x, sp.y, this.boum);
        sp.kill();
        this.sList.splice(this.sList.indexOf(sp), 1);
      }
    }
  }

  updateExplos() {
    for (const sp of this.eList.slice()) {
      sp.vs *= 0.5;
      sp.root.scaleX += sp.vs;
      sp.root.scaleY = sp.root.scaleX;
      for (const fb of this.fList.slice()) {
        if (sp.getDist(fb) < sp.root.scaleX * 50) {
          this.explode(fb.x, fb.y, this.boum * 0.75);
          fb.kill();
          this.fList.splice(this.fList.indexOf(fb), 1);
        }
      }
      if (sp.vs < 0.001) {
        sp.kill();
        this.eList.splice(this.eList.indexOf(sp), 1);
      }
    }
  }

  updateFireBalls() {
    for (const sp of this.fList.slice()) {
      if (sp.y > 240 - 2) {
        const mc = this.dm.attach('mcScudFire', FV_DP.SPRITE);
        mc.x = sp.x;
        mc.y = 240;
        sp.kill();
        this.fList.splice(this.fList.indexOf(sp), 1);
        this.setWin(false, 20);
      }
    }
  }

  explode(x, y, vs) {
    const sp = this.newSprite('mcScudExplosion');
    sp.x = x;
    sp.y = y;
    sp.vs = vs;
    sp.updatePos();
    sp.root.scaleX = 0.06;
    sp.root.scaleY = 0.06;
    this.eList.push(sp);
  }

  addFireBall() {
    const sp = this.newPhys('mcFireBall');
    sp.x = this.aleatoire() * 240;
    sp.y = -10;
    const a = sp.getAng({ x: this.aleatoire() * 240, y: 240 });
    sp.vx = Math.cos(a) * 1.5;
    sp.vy = Math.sin(a) * 1.5;
    sp.frict = 1;
    sp.updatePos();
    sp.root.rotation = a / 0.0174;
    this.fList.push(sp);
  }

  /** outOfTime : la ville a tenu, c'est gagné. */
  horsTemps() { if (!this.flHorsTemps) this.gagne(true); }

  displayAmmo() {
    if (this.aList) while (this.aList.length) this.aList.pop().retirer();
    this.aList = [];
    for (let i = 0; i < this.ammo; i++) {
      const mc = this.dm.attach('mcScudAmmo', FV_DP.SPRITE2);
      mc.x = (240 - (this.ammo * 2 + (this.ammo - 1))) * 0.5 + i * 3;
      mc.y = 240 - 4;
      this.aList.push(mc);
    }
  }
}

/*
 * SplashPiou.hx — LE PIOU ET L'ÉCRASEUR : un poids rôde au-dessus du piou
 * et finit par s'abattre ; le piou (à la souris) doit s'écarter à temps.
 * Plus la difficulté monte, plus le poids est large.
 */
const PIOU_RAY = [16, 22, 31, 50];
class FvSplashPiou extends JeuFever {
  initFever(dif) {
    this.gameTime = 180;
    this.frame = 0;
    this.dec = 0;
    this.tx = 120;
    this.limit = 30 + this.aleatoire() * 80;
    this.size = Math.min(3, Math.round(dif * 3));
    this.shake = 0;
    this.timer = 0;
    this.pvy = 0;
    this.flWillWin = false;
    this.bg = this.dm.attach('splashPiou_bg', 0);
    this.shade = this.dm.attach('mcPiouSplasherShade', FV_DP.SPRITE);
    this.shade.x = 240 * 1.2;
    this.shade.y = 220;
    this.shade.scaleX = PIOU_RAY[this.size] * 0.02;
    const s = this.newPhys('mcPiouSplasher');
    this.splasher = s;
    s.x = 240 * 1.2;
    s.y = 40;
    s.updatePos();
    s.root.gotoAndStop(this.size + 1);
    s.frict = 0.92;
    this.piou = this.dm.attach('mcPiouPiou', FV_DP.SPRITE);
    this.piou.x = 120;
    this.piou.y = 220;
    this.piou.stop();
  }

  majFever() {
    this.majSprites();
    const s = this.splasher;
    switch (this.step) {
      case 1:
        this.moveSplasher();
        this.movePiou();
        if (this.tempsFv < this.limit || (this.tempsFv < 150 && (Math.abs(s.x - this.piou.x) + this.hasard(200)) - PIOU_RAY[this.size] < 2)) {
          this.step = 2;
          s.vx = 0;
          s.vy -= 6;
        }
        break;
      case 2:
        this.movePiou();
        s.vy += 6;
        if (s.y > 220) this.splash();
        break;
      case 3:
        if (this.piou) {
          this.piou.y += this.pvy;
          this.pvy += 1;
          if (this.piou.y > 220) { this.piou.y = 220; this.pvy *= -0.4; }
        }
        this.timer--;
        if (this.timer < 0) this.setWin(this.flWillWin, 20);
        break;
      default: break;
    }
    s.root.x = s.x;
    s.root.y = s.y;
    if (this.shake > 0.1) {
      this.shake *= 0.6;
      this.boxY = (this.aleatoire() * 2 - 1) * this.shake;
    } else this.boxY = 0;
  }

  movePiou() {
    const piou = this.piou;
    const dx = this.getMousePos().x - piou.x;
    if (Math.abs(dx) > 5) {
      const lim = 6 - this.fvDif;
      const dist = borner(-lim, dx * 0.1, lim);
      piou.x = borner(14, piou.x + dist, 240 - 14);
      piou.scaleX = dx < 0 ? -1 : 1;
      this.frame += dist * 0.2;
      while (this.frame < 0) this.frame += 15;
      while (this.frame >= 15) this.frame -= 15;
      piou.gotoAndStop(Math.trunc(this.frame) + 1);
    }
  }

  moveSplasher() {
    const s = this.splasher;
    this.dec = (this.dec + 10) % 628;
    this.tx = this.piou.x + Math.cos(this.dec / 100) * 40;
    s.towardSpeed({ x: this.tx, y: s.y }, 0.2, 2);
    this.shade.x = s.x;
    const ray = PIOU_RAY[this.size];
    s.x = borner(ray, s.x, 240 - ray);
  }

  splash() {
    const s = this.splasher;
    s.y = 220;
    s.vy = 0;
    const dx = this.piou.x - s.x;
    this.flWillWin = Math.abs(dx) > PIOU_RAY[this.size];
    if (this.flWillWin) {
      this.pvy = -8;
    } else {
      for (let i = 0; i < 8; i++) {
        const mc = this.dm.attach('partPiouDeath', FV_DP.SPRITE);
        const f = mc.enfant('f');
        if (f) f.gotoAndPlay(Math.max(1, this.hasard(f.totalFrames + 1)));
        const p = new FvPhys(this, mc);
        p.weight = 0.1 + this.aleatoire() * 0.2;
        p.vx = (this.aleatoire() * 2 - 1) * 3;
        p.vy = -this.aleatoire() * 4;
        p.sleep = this.hasard(3);
        p.x = this.piou.x;
        p.y = this.piou.y - 40;
        p.updatePos();
      }
      this.piou.retirer();
      this.piou = null;
    }
    this.step = 3;
    this.timer = 8;
    this.flHorsTemps = true;      // l'issue est jouée : le chrono ne la change plus
    this.shake = 5 * (this.size + 1);
  }
}

/*
 * CarCrash.hx (hiko.swf) — LA VOITURE À DÉMOLIR : le barbare frappe la
 * voiture. Un appui arme le coup ; tant qu'on tient, il ramène le poing en
 * arrière (relâcher le fait revenir) — arrivé au bout, le coup part et
 * cabosse la voiture. Gagné quand elle est en miettes avant la fin du temps ;
 * elle encaisse davantage avec la difficulté (adoucie : voir maxLife).
 *
 * Fever le dessinait en 400 × 400 (pas de zoomOld) : on le réduit à 0,6.
 */
class FvCarCrash extends JeuFever {
  constructor(socle) { super(socle); this.fvZoom = 0.6; }

  initFever(dif) {
    this.gameTime = 300;
    this.carBg = this.dm.attach('CarBg', 0);
    this.car = this.dm.attach('Car', 0);
    this.fighter = this.dm.attach('CarFighter', 0);
    // Fever : 50 + dif·120 — à 100 %, il fallait quinze coups parfaits pour
    // 7,5 s de jeu : impossible à la main. Ici 50 + dif·60 : dix coups à
    // 100 %, cinq à 0 %.
    this.maxLife = Math.trunc(50 + dif * 60);
    this.life = this.maxLife;
    this.degats = 9;
    this.timer = 0;
    this.majCabosse();
  }

  /** car.c2 : la carrosserie, de plus en plus cabossée (gotoAndStop(0) d'AS3 : image 1). */
  majCabosse() {
    const c2 = this.car.enfant('c2');
    if (c2) c2.gotoAndStop(Math.max(1, Math.trunc(this.life * c2.totalFrames / this.maxLife)));
  }

  majFever() {
    this.majSprites();
    const sub = this.fighter.enfant('sub');
    if (!sub) return;
    switch (this.step) {
      case 1:
        if (this.clickFv && this.gagnant === null) {
          this.fighter.gotoAndStop('punch');
          this.timer = 0;
          this.step++;
          this.flHorsTemps = true;    // sur le fil : un coup armé à temps se juge quand il part
        }
        break;
      case 2: {
        const s = this.fighter.enfant('sub');
        if (this.clickFv) s.nextFrame(); else s.prevFrame();
        if (s.currentFrame === 1) this.back();
        if (s.currentFrame === 11) {
          this.car.play();
          this.life -= this.degats;
          this.step = 5;
          this.timer = 0;
          this.majCabosse();
          s.play();
          const c2 = this.car.enfant('c2');
          if (!(c2 && c2.currentFrame === 1)) this.flHorsTemps = false;   // pas le coup de grâce
          if (c2 && c2.currentFrame === 1 && this.gagnant === null) {
            this.setWin(true, 24);
            this.fxShake(8, 0.75);
            this.fxExplode();
          } else {
            this.fxImpact();
          }
        }
        break;
      }
      case 5:
        if (this.timer++ >= 8 && !this.clickFv) this.back();
        break;
      default: break;
    }
  }

  back() {
    if (this.gagnant === null) this.flHorsTemps = false;
    this.step = 1;
    this.fighter.gotoAndStop('stand');
  }

  fxImpact() {
    for (let i = 0; i < 9; i++) {
      const p = this.getPart();
      p.vx = 1 + this.aleatoire() * 4;
      p.vy = -this.aleatoire() * 5;
    }
  }

  fxExplode() {
    for (let i = 0; i < 64; i++) {
      const p = this.getPart();
      const speed = this.aleatoire() * 8;
      p.vx *= speed;
      p.vy *= speed;
    }
  }

  getPart() {
    const r = { x: 183, y: 217, width: 95, height: 39 };
    const p = this.newPhys('PartCarCrash');
    p.x = r.x + this.aleatoire() * r.width;
    p.y = r.y + this.aleatoire() * r.height;
    p.root.gotoAndStop(this.hasard(4) + 1);
    p.weight = 0.25 + this.aleatoire() * 0.25;
    p.vr = (this.aleatoire() * 2 - 1) * 8;
    p.fr = 0.97;
    p.setScale(1 + this.aleatoire());
    p.gy = 270 + this.aleatoire() * 20;
    p.timer = 10 + this.hasard(50);
    p.groundCol = () => { p.vx *= 0.75; };
    const dx = r.x + r.width * 0.5 - p.x;
    const dy = r.y + r.height * 0.5 - p.y;
    const a = 3.14 + Math.atan2(dy, dx);
    p.vx = Math.cos(a);
    p.vy = Math.sin(a);
    return p;
  }
}

/* Les conditions de victoire des jeux Fever (voir « la seconde chance »). */
FvTapette.prototype.victoireAtteinte = function () { return this.toKill <= 0; };
FvBossRound.prototype.victoireAtteinte = function () { return this.timer !== null; };
FvPixiz.prototype.victoireAtteinte = function () { return this.currentId >= this.colorMax; };
// Pommier : les pommes à terre ; une pomme qui tombe peut compléter le compte.
FvShakeTree.prototype.victoireAtteinte = function () { return this.nbFruit <= 0; };
FvShakeTree.prototype.enSursis = function () { return this.fList.some((f) => f.lnk <= 0 && !f.flGround); };
FvSheep.prototype.victoireAtteinte = function () { return this.sList.every((sp) => sp.flIn); };
FvGlass.prototype.victoireAtteinte = function () { return this.step === 3 && this.flWillWin; };
FvPlatJump.prototype.victoireAtteinte = function () { return this.pi === 0; };
FvClou.prototype.victoireAtteinte = function () { return this.clou && this.clou.y >= (192 + 65) - 4; };
FvPopBalloon.prototype.victoireAtteinte = function () { return this.bList.length === 0; };
FvGeyser.prototype.victoireAtteinte = function () { return this.tubeNum >= this.tubeObj; };
FvHamburger.prototype.victoireAtteinte = function () { return this.index === 4 && this.fList.length === 0 && this.step >= 2; };
// Cueillette : le panier plein ; une pomme juste au-dessus du panier peut le remplir.
FvFallApple.prototype.victoireAtteinte = function () { return this.panier.root.currentFrame >= 8; };
FvFallApple.prototype.enSursis = function () {
  return this.panier.root.currentFrame === 7 && this.aList.some((a) => a.step === 0 && a.root.vivant
    && Math.abs(a.x - this.panier.x) < 25 && a.y > this.panier.y - 80);
};
FvSplashPiou.prototype.victoireAtteinte = function () { return this.step === 3 && this.flWillWin; };
FvCarCrash.prototype.victoireAtteinte = function () { const c2 = this.car.enfant('c2'); return !!c2 && c2.currentFrame === 1; };

/*
 * RollBlock.mt — LA BILLE SUR LA GLACE : la bille glisse tout droit jusqu'à
 * buter contre un bloc. Viser une direction avec la souris (la croix),
 * cliquer pour lancer. L'amener sur la sortie ; si elle file dans l'eau, elle revient au
 * départ (on peut réessayer tant qu'il reste du temps).
 * Chemin plus long (4 à 16 rebonds) avec la difficulté.
 */
const TRB = { EC: 12, XMAX: 21, YMAX: 21, CX: -6, CY: -6, EMPTY: 0, PATH: 1, SEA: 2, BLOCK: 3, OUT: 4,
  DIR: [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }] };
class TRollBlock extends JeuGfx {
  initGfx() {
    this.gameTime = 400;
    this.cmax = 4 + Math.floor(this.dif * 0.12);
    this.gtry = 0;
    this.decor('gameRollBlock');
    this.x = 0; this.y = 0;
  }
  g(x, y) { return (this.grid[x] && this.grid[x][y] !== undefined) ? this.grid[x][y] : TRB.SEA; }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.random(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  genLevel() {
    const { XMAX, YMAX, SEA, EMPTY, OUT, PATH, BLOCK, DIR } = TRB;
    this.grid = [];
    for (let x = 0; x < XMAX; x++) { this.grid[x] = []; for (let y = 0; y < YMAX; y++) this.grid[x][y] = (x === 0 || x === XMAX - 1 || y === 0 || y === YMAX - 1) ? SEA : EMPTY; }
    const m = 4;
    const sx = m + this.random(XMAX - 2 * m), sy = m + this.random(YMAX - 2 * m);
    this.grid[sx][sy] = OUT;
    this.nList = [{ x: sx, y: sy, d: this.random(4) }];
    this.essais = 0;
    this.getRange();
    const last = this.nList[this.nList.length - 1];
    this.x = last.x; this.y = last.y;
    const trace = (val, liste) => {
      let x = m + this.random(XMAX - 2 * m), y = m + this.random(YMAX - 2 * m);
      const d = DIR[this.random(4)];
      for (;;) {
        x += d.x; y += d.y;
        const sq = this.g(x, y);
        if (sq === EMPTY) { this.grid[x][y] = val; if (liste) liste.push({ x, y }); }
        if (sq === SEA) break;
      }
    };
    for (let i = 0; i < 8; i++) trace(PATH);
    let bList = [];
    const max = Math.min(this.dif * 0.2, 8);
    for (let i = 0; i < max; i++) trace(BLOCK, bList);
    this.shuffle(bList);
    for (let i = 0; i < max && bList.length; i++) { const p = bList.pop(); this.grid[p.x][p.y] = EMPTY; }
    for (let i = 0; i < Math.floor(this.dif * 0.1); i++) {
      const x = 1 + this.random(XMAX - 2), y = 1 + this.random(YMAX - 2);
      if (this.grid[x][y] === EMPTY) this.grid[x][y] = BLOCK;
    }
  }
  getRange() {
    const { EMPTY, PATH, BLOCK, DIR } = TRB;
    if (this.nList.length >= this.cmax) return true;
    if (++this.essais > 3000) return true;
    const last = this.nList[this.nList.length - 1];
    const d = DIR[last.d];
    let dList = [];
    for (let n = 1; ; n++) {
      const sq = this.g(last.x + n * d.x, last.y + n * d.y);
      if (sq === EMPTY) dList.push(n);
      else if (sq !== PATH) break;
    }
    this.shuffle(dList);
    while (dList.length > 0) {
      const dist = dList.pop();
      const nx = last.x + dist * d.x, ny = last.y + dist * d.y;
      for (let i = 1; i < dist + 1; i++) this.grid[last.x + i * d.x][last.y + i * d.y] = PATH;
      const dir = this.shuffle([(last.d + 1) % 4, (last.d + 3) % 4]);
      while (dir.length > 0) {
        const nd = dir.pop(), od = (nd + 2) % 4;
        const bx = nx + DIR[od].x, by = ny + DIR[od].y;
        const sq = this.g(bx, by);
        if (sq === EMPTY || sq === BLOCK) {
          this.grid[bx][by] = BLOCK;
          this.nList.push({ x: nx, y: ny, d: nd });
          if (this.getRange()) return true;
          this.nList.pop();
          this.grid[bx][by] = sq;
        }
      }
      for (let i = 1; i < dist + 1; i++) this.grid[last.x + i * d.x][last.y + i * d.y] = EMPTY;
    }
    return false;
  }
  attachElements() {
    for (let x = 0; x < TRB.XMAX; x++) for (let y = 0; y < TRB.YMAX; y++) {
      const sq = this.grid[x][y];
      if (sq === TRB.BLOCK || sq === TRB.OUT) {
        const mc = this.attach('mcRollSquare', GDP.SPRITE);
        mc._x = this.getX(x); mc._y = this.getY(y);
        mc.gotoAndStop(sq === TRB.BLOCK ? 1 : 2);
      }
    }
    this.ball = this.attach('mcRollSquare', GDP.SPRITE);
    this.ball._x = this.getX(this.x); this.ball._y = this.getY(this.y);
    this.ball.gotoAndStop(3);
    this.x0 = this.x; this.y0 = this.y; this.bY0 = this.ball.e('b')._y;
    this.cross = this.attach('mcRollSquare', GDP.SPRITE);
    this.cross._x = this.ball._x; this.cross._y = this.ball._y;
    this.cross.gotoAndStop(4);
  }
  majGfx() {
    const t = this.tmod, EC = TRB.EC;
    switch (this.step) {
      case 1: this.gtry++; this.genLevel(); this.step = 11; break;
      case 11:
        {
        // correctif : bestPath() vaut 100 quand la sortie est inaccessible — l'original l'acceptait
        const bp = this.bestPath();
        if (bp < 100 && (bp >= this.cmax * 0.6 || this.gtry > 5)) { this.attachElements(); this.step = 2; }
        else this.step = 1;
      }
        break;
      case 2: {
        const dx = this._xmouse - (this.ball._x + EC * 0.5), dy = this._ymouse - (this.ball._y + EC * 0.5);
        let a = Math.atan2(dy, dx) + 0.77;
        if (a < 0) a += 6.28;
        const d = Math.floor((a / 6.28) * 4) % 4;
        this.cross.e('d').gotoAndStop(d + 1);
        if (this.flPress) {
          this.cross._visible = false;
          this.cd = d;
          const nd = TRB.DIR[d];
          this.x -= nd.x; this.y -= nd.y;
          this.coef = 1; this.step = 3;
        }
        break;
      }
      case 3: {
        this.coef += 0.66 * t;
        const d = TRB.DIR[this.cd];
        while (this.coef > 1) {
          this.coef--;
          this.x += d.x; this.y += d.y;
          const sq = this.g(this.x, this.y);
          if (sq === TRB.OUT || sq === TRB.SEA) {
            this.flWillWin = sq === TRB.OUT;
            this.ball.e('o')._visible = false;
            this.step = 4; this.coef = 0;
            break;
          }
          if (this.g(this.x + d.x, this.y + d.y) === TRB.BLOCK) { this.initMove(); this.coef = 0; break; }
        }
        this.ball._x = this.getX(this.x + this.coef * d.x); this.ball._y = this.getY(this.y + this.coef * d.y);
        break;
      }
      case 4: {
        const mc = this.ball.e('b');
        mc._xscale *= 0.85; mc._yscale = mc._xscale; mc._y += 0.35;
        if (mc._xscale < 10 || !this.ball.enfant('b')) {
          if (this.flWillWin) { mc.removeMovieClip(); this.step = 5; this.setWin(true); }
          else {
            // tombée à l'eau : on repart du départ tant qu'il reste du temps
            // (l'original perdait aussitôt)
            mc._xscale = 100; mc._yscale = 100; mc._y = this.bY0;
            this.ball.e('o')._visible = true;
            this.x = this.x0; this.y = this.y0;
            this.ball._x = this.getX(this.x); this.ball._y = this.getY(this.y);
            this.initMove();
          }
        }
        break;
      }
      default: break;
    }
  }
  initMove() { this.step = 2; this.cross._visible = true; this.cross._x = this.getX(this.x); this.cross._y = this.getY(this.y); }
  bestPath() {
    let best = 100;
    this.pas = 0;
    for (let d = 0; d < 4; d++) best = Math.min(best, this.go(this.x, this.y, d, 2, []));
    return best;
  }
  go(x, y, di, result, pl) {
    if (++this.pas > 20000) return 999;
    const d = TRB.DIR[di];
    for (let n = 0; ; n++) {
      x += d.x; y += d.y;
      const sq = this.g(x, y);
      if (sq === TRB.BLOCK) {
        if (n === 0) return 999;
        result++;
        const nx = x - d.x, ny = y - d.y;
        if (pl.some((p) => p.x === nx && p.y === ny && result >= p.r)) return 999;
        pl.push({ x: nx, y: ny, r: result });
        let bw = 999;
        for (const ndi of [(di + 1) % 4, (di + 3) % 4]) bw = Math.min(bw, this.go(nx, ny, ndi, result, pl));
        return bw;
      }
      if (sq === TRB.SEA) return 999;
      if (sq === TRB.OUT) return result;
    }
  }
  getX(gx) { return TRB.CX + gx * TRB.EC; }
  getY(gy) { return TRB.CY + gy * TRB.EC; }
}

/*
 * Wheel.mt — LES ANNEAUX : une image découpée en anneaux concentriques
 * mélangés. La souris (gauche/droite) fait tourner les anneaux encore
 * libres : quand l'anneau extérieur libre s'aligne avec celui du dessous,
 * il se verrouille. Tout réaligner pour reformer l'image. Plus d'anneaux
 * (2 à 6) avec la difficulté.
 */
class TWheel extends JeuGfx {
  initGfx() {
    this.gameTime = 250;
    this.decor('gameWheel');
    this.wList = [];
    const img = Math.floor((this.dif / 101) * 4);
    const max = 2 + Math.floor(this.dif * 0.04);
    let prec = 0;
    for (let i = 0; i < max; i++) {
      const mc = this.attach('mcBigWheel', GDP.SPRITE);
      mc._x = GCs.mcw * 0.5; mc._y = GCs.mch * 0.5;
      const scale = (1 - i / max) * 100;
      mc.gotoAndStop(img + 1);
      mc.echelle = scale; // posée à chaque image : l'enfant « mask » n'existe qu'après la 1re image
      let rot;
      for (let k = 0; k < 100; k++) {
        rot = this.rand() * 360;
        let dr = rot - prec;
        while (dr > 180) dr -= 360;
        while (dr < -180) dr += 360;
        if (Math.abs(dr) > 30) break;
      }
      mc._rotation = rot; prec = rot;
      this.wList.push(mc);
    }
    this.current = max - 1;
  }
  majGfx() {
    for (const mc of this.wList) { const mk = mc.e('mask'); if (mk._xscale !== mc.echelle) { mk._xscale = mc.echelle; mk._yscale = mc.echelle; } }
    if (this.step === 1) this.moveWheel();
    else if (this.step === 2) {
      const mc = this.wList[0], t = this.tmod;
      let dr = -mc._rotation;
      while (dr > 180) dr -= 360;
      while (dr < -180) dr += 360;
      this.vitr += GCs.mm(-5, dr * 0.15, 5) * t;
      this.vitr *= Math.pow(0.94, t);
      mc._rotation += this.vitr * t;
      this.timer -= t;
      if (this.timer < 0) { this.step = 3; this.flFreezeResult = false; this.setWin(true); }
    }
  }
  moveWheel() {
    const r = this.wList[this.current - 1]._rotation;
    const rot = GCs.mm(0, this._xmouse / GCs.mcw, 1) * 500;
    let dr = rot - r;
    while (dr > 180) dr -= 360;
    while (dr < -180) dr += 360;
    if (Math.abs(dr) < 1.3) {
      this.current--;
      if (this.current === 0) { this.victory(); return; }
    }
    for (let i = this.current; i < this.wList.length; i++) this.wList[i]._rotation = rot;
  }
  victory() {
    this.flFreezeResult = true;
    this.step = 2; this.timer = 25; this.vitr = 0;
    while (this.wList.length > 1) this.wList.pop().removeMovieClip();
  }
}

/*
 * Pierce.mt — L'AIGUILLE : l'aiguille, sur un bord, suit la souris de haut
 * en bas ; un clic la lance à travers l'écran jusqu'au bord opposé.
 * Crever toutes les bulles (qui dérivent). Plus de bulles, plus petites,
 * avec la difficulté.
 */
class TPierce extends JeuGfx {
  initGfx() {
    this.gameTime = 260;
    this.MARGIN = 8; this.SIDE = 20;
    this.ray = 32 - this.dif * 0.2; this.sens = 1;
    this.decor('gamePierce');
    this.bList = [];
    const max = 2 + this.dif * 0.05;
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcPierceBallon');
      const m = 12;
      sp.x = m + this.rand() * (GCs.mcw - 2 * m); sp.y = m + this.rand() * (GCs.mch - 2 * m);
      sp.skin._xscale = this.ray * 2; sp.skin._yscale = this.ray * 2;
      sp.friction = 0.92; sp.flPhys = false;
      sp.init();
      this.newTarget(sp);
      this.bList.push(sp);
    }
    const h = this.hero = this.newSprite('mcPiercer');
    h.x = this.MARGIN; h.y = GCs.mch * 0.5; h.init();
  }
  majGfx() {
    const t = this.tmod, h = this.hero;
    this.moveBall();
    if (this.step === 1) {
      h.y += (GCs.mm(0, this._ymouse, GCs.mch) - h.y) * 0.1 * t / 0.8;
      const tr = (-this.sens + 1) * 0.5 * 180;
      let dr = tr - h.skin._rotation;
      while (dr > 180) dr -= 360;
      while (dr < -180) dr += 360;
      h.skin._rotation += dr * 0.3 * t;
      if (this.flPress && Math.abs(dr) < 2) { this.step = 2; h.skin._rotation = tr; }
    } else if (this.step === 2) {
      const tx = GCs.mcw * 0.5 + (GCs.mcw * 0.5 - this.MARGIN) * this.sens;
      const dx = (tx - h.x) * t;
      let vx = dx * 0.3;
      while (vx !== 0) {
        const vit = GCs.mm(-3, vx, 3);
        h.x += vit; vx -= vit;
        if (Math.abs(vx) < 1e-9) vx = 0;
        this.checkCol();
        const p = this.attach('partPiercer', GDP.SPRITE2);
        p._x = h.x; p._y = h.y; p._rotation = h.skin._rotation;
      }
      if (Math.abs(dx) < 3) { h.x = tx; this.step = 1; this.sens *= -1; }
    }
  }
  moveBall() {
    const r = this.ray;
    for (const sp of this.bList) {
      sp.towardSpeed(sp.trg, 0.1, 1);
      if (sp.getDist(sp.trg) < 20) this.newTarget(sp);
      for (const spo of this.bList) {
        if (sp === spo) continue;
        const dist = sp.getDist(spo);
        if (dist < 2 * r) {
          const d = 2 * r - dist, a = sp.getAng(spo), ca = Math.cos(a), sa = Math.sin(a);
          sp.x -= ca * d * 0.5; sp.y -= sa * d * 0.5; spo.x += ca * d * 0.5; spo.y += sa * d * 0.5;
        }
      }
      sp.skin._x = sp.x; sp.skin._y = sp.y;
    }
  }
  newTarget(sp) {
    const mx = (this.ray + this.SIDE) + 20, my = this.ray;
    sp.trg = { x: mx + this.rand() * (GCs.mcw - 2 * mx), y: my + this.rand() * (GCs.mch - 2 * my) };
  }
  checkCol() {
    const pos = { x: this.hero.x + 8 * this.sens, y: this.hero.y };
    for (let i = 0; i < this.bList.length; i++) {
      const sp = this.bList[i];
      if (sp.getDist(pos) >= this.ray) continue;
      for (let n = 0; n < 3; n++) {
        const dec = n * (6.28 / 8) * 0.5;
        for (let n2 = 0; n2 < 8; n2++) {
          const p = this.newPart('partPierceExplo');
          const a = dec + (n2 / 8) * 6.28, ca = Math.cos(a), sa = Math.sin(a), sc = 0.8 - n * 0.2;
          p.x = sp.x + ca * this.ray * sc; p.y = sp.y + sa * this.ray * sc;
          p.vitx = ca * 4; p.vity = sa * 4; p.friction = 0.95 - n * 0.05; p.flPhys = false;
          p.timer = 16 + n * 2 + this.rand() * 8; p.timerFadeType = 1; p.vitr = 24 + n * 8;
          p.init(); p.skin._rotation = a / 0.0174;
        }
      }
      sp.kill(); this.bList.splice(i--, 1);
    }
    if (this.bList.length === 0) this.setWin(true);
  }
  victoireAtteinte() { return this.bList.length === 0; }
}

/*
 * Octopus.mt — LA PIEUVRE : elle s'oriente avec la souris ; un clic lui fait
 * cracher son encre et filer dans la direction opposée. Ramasser toutes les
 * perles. Plus de perles, plus près des bords, avec la difficulté.
 */
class TOctopus extends JeuGfx {
  initGfx() {
    this.gameTime = 400;
    this.rebond = -0.5;
    const c = this.dif / 100, r = 15;
    this.m = r + 40 * (1 - c);
    this.timer = 35;
    this.decor('gameOctopus');
    const o = this.octopus = this.newPhys('mcOcto');
    o.x = 120; o.y = 40; o.weight = 0.15;
    o.skin.stop();
    o.init();
    this.perlList = [];
    const x = 2 + this.dif * 0.1;
    for (let i = 0; i < x; i++) {
      const perl = this.newSprite('mcPerl');
      for (let n = 0; n < 300; n++) {
        perl.x = this.m + this.random(Math.floor(GCs.mcw - 2 * this.m));
        perl.y = this.random(190) + 30;
        if (this.perlList.every((p2) => Math.hypot(p2.x - perl.x, p2.y - perl.y) >= 30)) break;
      }
      perl.init();
      this.perlList.push(perl);
    }
  }
  majGfx() {
    const o = this.octopus, eye = o.skin.e('eye'), rb = this.rebond;
    if (this.timer < 35) this.timer = Math.min(35, this.timer + this.tmod / 0.8);
    if (o.y > 200) { o.y = 200; o.vity *= rb; if (o.vity < -1) eye.play(); }
    if (o.y < 20) { o.y = 20; o.vity *= rb; if (o.vity > 1) eye.play(); }
    if (o.x < 20) { o.x = 20; o.vitx *= rb; if (o.vitx > 1) eye.play(); }
    if (o.x > 220) { o.x = 220; o.vitx *= rb; if (o.vitx < -1) eye.play(); }
    o.skin._rotation = (this._xmouse / 240) * 180 - 180;
    for (let i = 0; i < this.perlList.length; i++) {
      const perl = this.perlList[i];
      if (Math.hypot(o.x - perl.x, o.y - perl.y) < 30) {
        const b = this.attach('mcBulle', GDP.SPRITE);
        b._x = perl.x; b._y = perl.y;
        perl.kill(); this.perlList.splice(i--, 1);
      }
    }
    if (this.perlList.length === 0) this.setWin(true);
  }
  clickGfx() {
    if (this.timer < 35) return;
    const o = this.octopus;
    const encre = this.attach('mcEncreAnim', GDP.SPRITE);
    encre._xscale = 120; encre._yscale = 120;
    encre._x = o.skin._x; encre._y = o.skin._y; encre._rotation = o.skin._rotation;
    const angle = o.skin._rotation * (3.14 / 180);
    o.vitx += Math.cos(angle) * 10; o.vity += Math.sin(angle) * 10;
    o.skin.play(); encre.play();
    this.dm.over(o.skin);
    this.timer = 0;
  }
  victoireAtteinte() { return this.perlList.length === 0; }
}

/*
 * Puzzle.mt — LE PUZZLE : un carré de 6 × 6 découpé en pièces, éparpillées
 * autour du cadre central. Cliquer une pièce la prend, cliquer la repose (à
 * la case la plus proche où elle tient). Remplir tout le cadre. De 2 à 6
 * pièces selon la difficulté.
 */
const TPUZ_DIR = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
class TPuzzle extends JeuGfx {
  initGfx() {
    this.gameTime = 600 - this.dif * 0.16;
    this.SIZE = 6; this.EC = 12;
    this.pmax = 2 + Math.floor(this.dif * 0.04);
    this.lvl = [];
    for (let x = 0; x < 20; x++) this.lvl[x] = [];
    this.decor('gamePuzzle');
    this.genLevel();
    for (let i = 0; i < this.pmax; i++) {
      let x, y, n = 0;
      do { x = 1 + this.random(18); y = 1 + this.random(18); } while (!this.fit(i, x, y) && ++n < 2000);
      this.draw(i, x, y);
    }
  }
  L(x, y) { return this.lvl[x] ? this.lvl[x][y] : undefined; }
  genLevel() {
    const free = [], grid = [];
    for (let x = 0; x < this.SIZE; x++) {
      grid[x] = [];
      for (let y = 0; y < this.SIZE; y++) { const e = { id: null, x, y }; grid[x][y] = e; free.push(e); }
    }
    this.gList = [];
    for (let i = 0; i < this.pmax; i++) {
      const e = free.splice(this.random(free.length), 1)[0];
      e.id = i; this.gList[i] = [e];
    }
    while (free.length > 0) {
      for (let i = 0; i < this.pmax; i++) {
        const list = free.filter((e) => TPUZ_DIR.some((d) => { const eo = grid[e.x + d.x] && grid[e.x + d.x][e.y + d.y]; return eo && eo.id === i; }));
        if (list.length > 0) {
          const e = list[this.random(Math.max(1, list.length - 1))];
          e.id = i; free.splice(free.indexOf(e), 1); this.gList[i].push(e);
        }
      }
    }
  }
  fit(i, x, y) {
    for (const e of this.gList[i]) {
      const nx = e.x + x, ny = e.y + y;
      if (this.L(nx, ny) || !this.isIn(nx, ny)) return false;
    }
    return true;
  }
  isIn(x, y) { return x > 1 && x < 19 && y > 1 && y < 19; }
  draw(i, dx, dy) {
    for (const e of this.gList[i]) {
      const nx = e.x + dx, ny = e.y + dy;
      const mc = this.attach('mcPuzzlePiece', GDP.SPRITE2);
      mc.gotoAndStop(i + 1);
      mc._x = nx * this.EC; mc._y = ny * this.EC;
      this.lvl[nx][ny] = mc;
      mc.id = i;
      this.bouton(mc, () => this.take(i, dx, dy));
    }
    for (let x = 0; x < 20; x++) for (let y = 0; y < 20; y++) { const mc = this.L(x, y); if (mc) this.dm.over(mc); }
  }
  take(num, dx, dy) {
    if (this.step !== 1) return;
    const p = this.piece = this.summonPiece(num);
    p._x += (p.dx + dx) * this.EC; p._y += (p.dy + dy) * this.EC;
    for (let x = 0; x < 20; x++) for (let y = 0; y < 20; y++) {
      const mc = this.L(x, y);
      if (mc && mc.id === num) { mc.removeMovieClip(); this.lvl[x][y] = null; }
    }
    this.step = 2;
  }
  summonPiece(num) {
    const list = this.gList[num];
    const p = this.empty(GDP.SPRITE);
    p.id = num;
    let x0 = 99, y0 = 99, x1 = -99, y1 = -99;
    for (const e of list) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x); y1 = Math.max(y1, e.y); }
    p.dx = Math.trunc((x0 + x1) * 0.5); p.dy = Math.trunc((y0 + y1) * 0.5);
    for (const e of list.slice().sort((a, b) => a.y - b.y)) {
      const mc = this.attachIn(p, 'mcPuzzlePiece');
      mc.gotoAndStop(num + 1);
      mc._x = (e.x - p.dx) * this.EC; mc._y = (e.y - p.dy) * this.EC;
    }
    return p;
  }
  majGfx() {
    const t = this.tmod;
    if (this.step === 2) { this.movePiece(); if (!this.flPress) this.step = 3; }
    else if (this.step === 3) { this.movePiece(); if (this.flPress) this.drop(); }
    else if (this.step === 4) {
      for (const mc of this.anim) {
        if (mc.sleep > 0) mc.sleep -= t;
        else { mc.dec = (mc.dec + 30) % 628; mc._y = mc.y0 + (Math.cos(mc.dec / 100) - 1) * 3; }
      }
      this.timer -= t;
      if (this.timer < 0) this.setWin(true);
    }
  }
  movePiece() {
    const p = this.piece, t = this.tmod;
    p._x += GCs.mm(-8, ((this._xmouse - p._x) - this.EC * 0.5) * 0.15, 8) * t;
    p._y += GCs.mm(-8, ((this._ymouse - p._y) - this.EC * 0.5) * 0.15, 8) * t;
  }
  drop() {
    const p = this.piece;
    const dx = Math.round((this._xmouse / this.EC) - 0.5) - p.dx;
    const dy = Math.round((this._ymouse / this.EC) - 0.5) - p.dy;
    for (const d of [{ x: 0, y: 0 }].concat(TPUZ_DIR)) {
      const x = dx + d.x, y = dy + d.y;
      if (this.fit(p.id, x, y)) {
        this.draw(p.id, x, y);
        p.removeMovieClip();
        this.step = 1;
        this.checkWin();
        return;
      }
    }
  }
  checkWin() {
    const anim = [];
    for (let x = 7; x < 13; x++) for (let y = 7; y < 13; y++) {
      const mc = this.L(x, y);
      if (!mc) return;
      mc.dec = 0; mc.y0 = mc._y; mc.sleep = ((x + y) - 14) * 1.5;
      anim.push(mc);
    }
    this.anim = anim;
    this.flTimeProof = true; this.timer = 30; this.step = 4;
  }
}

/*
 * Rempart.mt — LE REMPART : des grimpeurs escaladent la muraille. Le héros,
 * en haut, suit la souris ; un clic lance un légume vers la souris : un
 * grimpeur touché redescend. Un grimpeur arrive en haut : perdu. Tenir
 * jusqu'à la fin : gagné.
 */
class TRempart extends JeuGfx {
  initGfx() {
    this.gameTime = 425 + this.dif * 1.7; // réglage : 500 + dif×2 à l'origine, −15 %
    this.CLIMBER_RAY = 20; this.VEGETABLE_SPEED = 8;
    this.cList = []; this.vList = [];
    this.freq = 52 - this.dif * 0.2; // réglage : 46 à l'origine
    this.delay = 10; this.cd = 0; this.frame = 0;
    this.decor('gameRempart');
    this.hero = this.attach('mcRempartHero', GDP.SPRITE);
    this.hero._x = GCs.mcw * 0.5; this.hero._y = 68;
    this.hero.stop();
    this.attach('mcRempart', GDP.SPRITE);
  }
  majGfx() {
    this.cd -= 0.05 * this.tmod;
    if (this.step !== 1) return;
    this.moveHero();
    if (this.random(Math.floor(this.freq / this.tmod) || 1) === 0 || this.cList.length === 0) this.genClimber();
    this.moveClimber();
    this.updateShoot();
  }
  genClimber() {
    const mc = this.attach('mcRempartClimber', GDP.SPRITE);
    const m = 20;
    mc._x = m + this.rand() * (GCs.mcw - 2 * m); mc._y = GCs.mch + 30;
    mc.step = 0; mc.t = 0;
    mc.stop();
    this.cList.push(mc);
  }
  moveClimber() {
    const t = this.tmod;
    for (const mc of this.cList) {
      if (mc.step === 0) { mc.t -= t; if (mc.t < 0) { mc.t = 6; mc.step = 1; mc.play(); } }
      else if (mc.step === 1) { mc._y -= 2 * t; mc.t -= t; if (mc.t < 0) { mc.t = this.delay; mc.step = 0; } }
      else if (mc.step === 2) { mc._y += 2 * t; mc.t -= t; if (mc.t < 0) { mc.t = 5; mc.step = 0; } }
      this.checkCol(mc);
      if (mc._y < 70) this.setWin(false);
    }
  }
  checkCol(mc) {
    const R = this.CLIMBER_RAY;
    for (const mco of this.cList) {
      if (mco === mc) continue;
      const dx = mc._x - mco._x, dy = mc._y - mco._y, dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < R * 2) {
        const d = (R * 2 - dist) * 0.5, a = Math.atan2(dy, dx);
        mc._x += Math.cos(a) * d; mc._y += Math.sin(a) * d; mco._x -= Math.cos(a) * d; mco._y -= Math.sin(a) * d;
      }
    }
    mc._x = GCs.mm(-R, mc._x, GCs.mcw + R);
  }
  clickGfx() {
    if (this.cd >= 0.5) return;
    this.cd = 1;
    this.hero.gotoAndPlay('shoot');
    const sp = this.newPart('mcRempartVegetable');
    sp.x = this.hero._x + 28; sp.y = 12;
    const a = sp.getAng({ x: this._xmouse, y: this._ymouse });
    sp.vitx = Math.cos(a) * this.VEGETABLE_SPEED; sp.vity = Math.sin(a) * this.VEGETABLE_SPEED - 2;
    sp.vitr = 4 * (this.rand() * 2 - 1); sp.weight = 0;
    sp.init();
    sp.skin.gotoAndStop(this.random(sp.skin._totalframes) + 1);
    sp.skin._rotation = this.rand() * 360;
    sp.timer = 60;
    this.vList.push(sp);
  }
  updateShoot() {
    for (let i = 0; i < this.vList.length; i++) {
      const sp = this.vList[i];
      for (const mc of this.cList) {
        if (sp.getDist({ x: mc._x, y: mc._y }) < this.CLIMBER_RAY) {
          mc.step = 2; mc.t = sp.vity * 10;
          sp.vity *= -1; sp.timer = 20; sp.weight = 0.5; sp.vitr = (this.rand() * 2 - 1) * 36;
          this.vList.splice(i--, 1);
          break;
        }
      }
    }
  }
  moveHero() {
    const dx = this._xmouse - this.hero._x;
    if (this.cd < 0) {
      const vx = GCs.mm(-4, dx * 0.1, 4) * this.tmod;
      this.hero._x += vx;
      this.frame = (this.frame + Math.abs(vx * 0.5)) % 20;
      this.hero.gotoAndStop(Math.floor(this.frame) + 1);
    }
  }
  outOfTime() { this.setWin(true); }
}

/*
 * Shell.mt — LE COQUILLAGE : un petit poisson traverse le fond de gauche à
 * droite. Cliquer referme le coquillage : il faut l'attraper pile quand il
 * passe devant. Plus la difficulté monte, plus il hésite, s'arrête, recule
 * ou file d'un coup (ajout : il passait d'une traite à l'origine). Trop tôt, trop tard ou s'il sort de l'écran : perdu. Plus
 * rapide (et, au-delà de 50 %, il hésite parfois) avec la difficulté.
 */
class TShell extends JeuGfx {
  initGfx() {
    this.gameTime = 320;
    this.decor('gameShell');
    this.time = 0;
    this.behavior = this.random(3);
    // Le poisson imprévisible (ajout) : à partir de ~20 %, il hésite, s'arrête,
    // recule, puis file d'un coup — de plus en plus souvent avec la difficulté.
    this.k = GCs.mm(0, (this.dif - 20) / 80, 1);
    this.depart = 30 + this.rand() * (20 + 70 * this.k);
    this.v = 0; this.cible = 1; this.chrono = 0; this.reculs = 0;
    this.front = this.newSprite('mcFront'); this.front.init();
    const s = this.shell = this.newSprite('mcShell');
    s.x = 108; s.y = 120; s.init();
    s.skin.stop();
    this.trapped = s.skin.e('trapped');
    this.trapped._visible = false;
    this.shellFish = this.attach('mcShellFish', GDP.SPRITE);
    this.shellFish._x = -40; this.shellFish._y = 162.5;
    this.algue = this.newSprite('mcAlgue'); this.algue.x = 29; this.algue.y = 180; this.algue.init();
    this.fishList = [];
    for (let i = 0; i < 20; i++) this.genFish(false);
  }
  majGfx() {
    if (this.random(10) === 0) this.genFish(true);
    this.moveBgFish();
    this.time += this.tmod / 0.8;
    // réglage : 2.08 + dif×0.25 à l'origine (le poisson traversait l'écran en 16 images)
    const base = 1.6 + this.dif * 0.035;
    if (this.time > this.depart && this.shellFish.vivant) this.nager(base);
    if (this.shellFish.vivant && this.shellFish._x > GCs.mcw) this.setWin(false);
    if (this.step === 1 && this.flPress) {
      this.shell.skin.gotoAndPlay(1);
      this.step = 2;
      for (let i = 0; i < 10; i++) {
        const p = this.newPart('mcBubble');
        p.x = 194 - this.random(20); p.y = 185;
        p.vity = -4 - this.random(8); p.timer = 10 + this.random(20); p.scale = 20 + this.random(80); p.flPhys = false;
        p.init();
      }
      const w = this.shell.skin._width;
      if (this.shellFish._x > this.shell.x && this.shellFish._x < this.shell.x + w) {
        this.shellFish.removeMovieClip();
        this.trapped._visible = true;
        this.setWin(true);
      } else this.setWin(false);
    }
  }
  nager(base) {
    const f = this.shellFish, t = this.tmod / 0.8, k = this.k;
    const w = this.shell.skin._width || 85;
    const pres = f._x > this.shell.x - 50 && f._x < this.shell.x + w;
    this.chrono -= t;
    if (this.time > 330) this.cible = 1.6;          // la fin approche : il passe
    else if (this.chrono < 0) {
      this.chrono = 6 + this.rand() * (pres ? 14 : 28);
      const r = this.rand();
      if (r < k * (pres ? 0.35 : 0.2)) this.cible = 0;                         // s'arrête
      else if (r < k * (pres ? 0.55 : 0.32) && this.reculs < 2 && f._x > 0) { this.cible = -0.9; this.reculs++; } // recule
      else if (r < k * (pres ? 0.8 : 0.5)) this.cible = 2.6;                   // file
      else this.cible = 0.6 + this.rand() * 0.8;                                // nage
      if (this.cible === 0 || this.cible < 0) this.chrono *= 0.7;
    }
    // l'élan : changements rapides quand il file, plus doux sinon
    const vise = this.cible * base;
    this.v += (vise - this.v) * Math.min(1, (this.cible > 2 ? 0.45 : 0.2) * t);
    f._x += this.v * t;
    f._xscale = this.v < -0.3 ? -100 : 100;
  }
  genFish(bord) {
    const s = this.attach('mcSardine', GDP.SPRITE);
    const sens = this.random(2), taille = this.random(100) + 1;
    s._x = bord ? -20 + sens * 280 : this.random(240);
    s._y = this.random(200);
    s._xscale = taille * (sens * 2 - 1); s._yscale = taille;
    s.vitx = -((sens * 2 - 1) * (taille / 20));
    this.fishList.push(s);
    this.dm.under(s);
    if (this.fond) this.dm.under(this.fond);
  }
  moveBgFish() {
    for (let i = 0; i < this.fishList.length; i++) {
      const s = this.fishList[i];
      s._x += s.vitx * this.tmod / 0.8;
      if ((s._x < -20 && s.vitx < 0) || (s._x > GCs.mcw + 20 && s.vitx > 0)) { s.removeMovieClip(); this.fishList.splice(i--, 1); }
    }
  }
}

/*
 * CrossLazer.mt — LE LASER : une ligne horizontale balaie l'écran, un clic
 * la fige ; puis une verticale, un second clic la fige et tire au croisement.
 * Le monstre (qui flotte et grossit) touché : il explose, gagné ; raté :
 * on retente tant qu'il reste du temps (au parc ; l'original perdait aussitôt). Balayage plus rapide et monstre plus petit avec la difficulté.
 * (Les coordonnées affichées sur les lignes ne sont pas rendues.)
 */
class TCrossLazer extends JeuGfx {
  initGfx() {
    this.gameTime = 200;
    this.ALPHA = 70;
    this.flTest = false; this.mdy = 0; this.decal = 0;
    this.timer = null; this.blackPrc = null;
    this.lazerList = []; this.bpList = []; this.lineList = [];
    const d = this.decor('gameCrossLazer');
    this.bg = d.e('bg');
    const m = 50;
    const bad = this.bad = this.attach('mcCrossBad', GDP.SPRITE2);
    bad._x = m + this.rand() * (GCs.mcw - 2 * m);
    bad._y = m + this.rand() * (GCs.mch - 2 * m);
    bad._xscale = 80 - this.dif * 0.5; bad._yscale = bad._xscale;
    this.hori = this.attach('mcCrossHoriLine', GDP.SPRITE);
    this.hori._alpha = this.ALPHA;
  }
  majGfx() {
    const t = this.tmod;
    this.moveMonster();
    if (this.step === 1) {
      this.updateDecal();
      this.hori._y = (Math.cos(this.decal / 100) + 1) * GCs.mch * 0.5;
    } else if (this.step === 2) {
      this.updateDecal();
      this.verti._x = (Math.cos(this.decal / 100) + 1) * GCs.mcw * 0.5;
      this.mire._x = this.verti._x; this.mire._y = this.hori._y;
    } else if (this.step === 3) {
      for (const mc of this.lazerList) {
        mc.t -= t;
        if (mc.t < 0) {
          mc._xscale *= 0.8; mc._yscale = mc._xscale;
          if (mc._xscale < 2 && !this.flTest) this.hit();
        }
      }
      if (this.timer !== null) { this.timer -= t; if (this.timer < 0) { this.setWin(true); this.timer = null; } }
      for (const p of this.bpList) {
        if (!p.skin.vivant) continue;
        p.z *= p.cs;
        p.skin._xscale = p.scale * p.z; p.skin._yscale = p.scale * p.z;
        const prc = GCs.mm(0, 100 - p.z * 100, 100);
        FvCol.setPercentColor(p.skin, Math.round(prc / 10) / 10, 0x333399);
      }
      for (let i = 0; i < this.lineList.length; i++) {
        const mc = this.lineList[i];
        mc._rotation += mc.vitr * t; mc._yscale *= 0.75;
        if (mc._yscale < 5) { mc.removeMovieClip(); this.lineList.splice(i--, 1); }
      }
      if (this.blackPrc !== null) {
        FvCol.setPercentColor(this.bg, Math.round(this.blackPrc / 10) / 10, 0x000000);
        this.blackPrc *= 0.5;
        if (this.blackPrc < 1) { this.blackPrc = null; FvCol.setPercentColor(this.bg, 0, 0x000000); }
      }
    }
  }
  moveMonster() {
    const bad = this.bad;
    if (!bad.vivant) return;
    this.mdy = (this.mdy + 20) % 628;
    bad._y += Math.cos(this.mdy / 100) * (bad._xscale / 100);
    bad._xscale *= 1.003; bad._yscale = bad._xscale;
  }
  blastMonster() {
    const bad = this.bad;
    for (let i = 0; i < 10; i++) {
      const mc = this.attach('mcCrossRay', GDP.SPRITE2);
      mc._x = bad._x; mc._y = bad._y; mc._rotation = this.rand() * 360;
      mc._yscale = 80 + this.rand() * 300; mc.vitr = (this.rand() * 2 - 1) * 1.5;
      this.lineList.push(mc);
    }
    const max = 28;
    for (let i = 0; i < max; i++) {
      const p = this.newPart('mcCrossBadPart');
      p.x = bad._x; p.y = bad._y; p.z = 1;
      p.scale = bad._xscale * (1 + (this.rand() * 2 - 1) * 0.2);
      const a = this.rand() * 6.28, sp = 1 + this.rand() * 4;
      p.vitx = Math.cos(a) * sp; p.vity = Math.sin(a) * sp;
      p.cs = 1 + ((i / max) * 2 - 1) * 0.05;
      p.weight = 0;
      p.init();
      p.skin._rotation = this.rand() * 500;
      p.skin.e('p').gotoAndPlay(this.random(2) + 1);
      this.bpList.push(p);
    }
    const onde = this.attach('mcCrossOnde', GDP.SPRITE2);
    onde._x = bad._x; onde._y = bad._y;
    bad.gotoAndPlay('death');
    this.blackPrc = 100;
    this.hori.removeMovieClip(); this.verti.removeMovieClip(); this.mire.removeMovieClip();
  }
  updateDecal() { this.decal = (this.decal + (8 + this.dif * 0.16) * this.tmod / 0.8) % 628; }
  clickGfx() {
    if (this.step === 1) {
      this.step = 2;
      this.verti = this.attach('mcCrossVertiLine', GDP.SPRITE);
      this.mire = this.attach('mcCrossMire', GDP.SPRITE);
      this.verti._alpha = this.ALPHA; this.mire._alpha = this.ALPHA;
      this.verti._x = (Math.cos(this.decal / 100) + 1) * GCs.mcw * 0.5;
    } else if (this.step === 2) {
      this.step = 3;
      for (let i = 0; i < 12; i++) {
        const x = this.verti._x + (this.rand() * 2 - 1) * 3, y = this.hori._y + (this.rand() * 2 - 1) * 3;
        const rot = this.rand() * 360;
        for (let n = 0; n < 3; n++) {
          const mc = this.attach('mcCrossLazer', GDP.SPRITE2);
          mc._x = x; mc._y = y; mc._rotation = rot; mc.t = n * 6;
          this.lazerList.push(mc);
        }
      }
      this.flTimeProof = true;
    }
  }
  hit() {
    if (this.step !== 3) return;          // un tir déjà jugé (raté, les lignes sont reparties)
    this.flTest = true;
    // shapeHitTest : à la boîte du monstre, resserrée (le dessin est rond)
    const b = this.bad.bornes();
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    const rx = (b.right - b.left) * 0.42, ry = (b.bottom - b.top) * 0.42;
    const dx = (this.verti._x - cx) / rx, dy = (this.hori._y - cy) / ry;
    if (dx * dx + dy * dy < 1) { this.blastMonster(); this.timer = 20; }
    else this.retenter();
  }
  /**
   * Un tir RATÉ ne perd plus l'épreuve (l'original, si : `setWin(false)`) : les lignes repartent, on
   * retente tant qu'il reste du temps — le chrono, suspendu pendant le tir, reprend et tranche.
   */
  retenter() {
    for (const mc of this.lazerList) mc.removeMovieClip();
    this.lazerList = [];
    if (this.verti) this.verti.removeMovieClip();
    if (this.mire) this.mire.removeMovieClip();
    this.verti = null; this.mire = null;
    this.flTest = false;
    this.flTimeProof = false;
    this.step = 1;
  }
}

/*
 * GemTurn.mt — LES GEMMES : une grille hexagonale de gemmes, quelques-unes
 * colorées. Appuyer sur une gemme fait tourner l'anneau de ses six voisines
 * (glisser la souris), relâcher le pose. Réunir toutes les gemmes colorées
 * en un seul groupe. Plus de gemmes colorées et moins de temps avec la
 * difficulté.
 */
class TGemTurn extends JeuGfx {
  initGfx() {
    this.gameTime = 400 - this.dif * 2;
    this.dir = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: -1 }];
    this.xMax = 7; this.yMax = 7; this.ray = 10;
    this.max = 2 + Math.round(this.dif * 0.1);
    this.decor('gameGemTurn');
    this.grid = []; this.gList = [];
    for (let x = 0; x < this.xMax; x++) {
      this.grid[x] = [];
      for (let y = 0; y < this.yMax; y++) {
        const sum = Math.abs(x) + Math.abs(y);
        if (sum > 2 && sum < 10) {
          const mc = this.attach('mcGem', GDP.SPRITE);
          mc._x = this.getX(x, y); mc._y = this.getY(x, y);
          mc._xscale = this.ray * 2; mc._yscale = this.ray * 2;
          mc.gotoAndStop(1);
          this.initGem(mc, x, y);
          this.bouton(mc, () => { if (this.step === 1 && mc.cb) mc.cb(); });
          this.grid[x][y] = mc;
          this.gList.push(mc);
        }
      }
    }
    for (let essai = 0; essai < 200; essai++) {
      const list = this.gList.map((_, i) => i);
      for (let i = 0; i < this.max; i++) {
        const index = this.random(list.length);
        this.gList[list[index]].gotoAndStop(2);
        list.splice(index, 1);
      }
      if (!this.checkWin()) break;
      for (const mc of this.gList) mc.gotoAndStop(1);
    }
    this.cx = 0;
  }
  g(x, y) { return this.grid[x] ? this.grid[x][y] : undefined; }
  initGem(mc, x, y) { mc.cb = () => this.select(x, y); }
  majGfx() {
    if (this.step !== 2) return;
    const x = this.getX(this.center.x, this.center.y), y = this.getY(this.center.x, this.center.y);
    let tx = (this._xmouse - x) / GCs.mcw;
    tx = Math.round(tx * 10);
    this.cx = this.cx * 0.5 + tx * 0.5;
    for (let i = 0; i < this.tList.length; i++) {
      const a = ((i / this.tList.length) + ((this.cx + 0.5) / 6)) * 6.28;
      const mc = this.tList[i];
      mc._x = x + Math.cos(a) * this.ray * 2 * 1.1;
      mc._y = y + Math.sin(a) * this.ray * 2 * 1.1;
    }
    if (!this.flPress) {
      for (let i = 0; i < this.tList.length; i++) {
        const mc = this.tList[i];
        let index = ((i + tx) % 6 + 6) % 6;
        const d = this.dir[index];
        const nx = this.center.x + d.x, ny = this.center.y + d.y;
        this.grid[nx][ny] = mc;
        mc._x = this.getX(nx, ny); mc._y = this.getY(nx, ny);
        this.initGem(mc, nx, ny);
      }
      if (this.checkWin()) this.setWin(true);
      this.gemTurner.removeMovieClip();
      this.step = 1;
    }
  }
  select(x, y) {
    const list = [];
    for (const d of this.dir) {
      const mc = this.g(x + d.x, y + d.y);
      if (!mc) return;
      list.push(mc);
    }
    this.tList = list;
    this.center = { x, y };
    this.step = 2;
    const gt = this.gemTurner = this.attach('mcGemTurner', GDP.SPRITE);
    gt._x = this.getX(x, y); gt._y = this.getY(x, y);
    gt._xscale = this.ray * 4 * 1.1; gt._yscale = this.ray * 4 * 1.1;
    this.dm.under(gt);
    this.cx = 0;
  }
  checkWin() {
    let flWillWin = false;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.g(x, y);
        if (mc && mc._currentframe > 1) {
          if (this.getNeighbours(x, y, [mc]) === this.max) flWillWin = true;
          if (flWillWin) mc.gotoAndStop(3);
        }
      }
    }
    return flWillWin;
  }
  getNeighbours(x, y, list) {
    let n = 0;
    for (const d of this.dir) {
      const mc = this.g(x + d.x, y + d.y);
      if (mc && mc._currentframe > 1 && !list.includes(mc)) { list.push(mc); n += this.getNeighbours(x + d.x, y + d.y, list); }
    }
    return n + 1;
  }
  getX(x, y) { return 56 + x * this.ray * 2; }
  getY(x, y) { return 20 + (y * this.ray * 2 + x * 0.5 * this.ray * 2) * 1.1; }
}

/*
 * ColorBall.mt — LES BOULES DE COULEUR : allumer toute la grille à la fois.
 * Survoler une boule l'allume (ou l'éteint) ; allumée, elle s'éteint seule
 * au bout de WAIT. Gagné quand toutes sont pleinement allumées ensemble.
 * Grille de 3×3 (dif 0) à 7×7 (dif 100).
 */
class TColorBall extends JeuGfx {
  initGfx() {
    this.gameTime = 95; // réglage : 380 à l'origine (−75 %)
    this.WAIT = 170; this.ECART = 26;
    this.decor('gameColorBall');
    const c = 3 + Math.floor(this.dif * 0.04);
    const m = (GCs.mcw - (c - 1) * this.ECART) * 0.5;
    this.bList = [];
    for (let x = 0; x < c; x++) {
      for (let y = 0; y < c; y++) {
        const mc = this.attach('mcColorBall', GDP.SPRITE);
        mc._x = m + x * this.ECART; mc._y = m + y * this.ECART;
        mc.stop();
        mc.light = false;
        this.bList.push(mc);
        this.bouton(mc, null, () => this.activate(mc));
      }
    }
  }
  majGfx() {
    const t = this.tmod;
    if (this.step === 1) {
      let flWin = true;
      for (const mc of this.bList) {
        if (mc.light) {
          mc.t -= t;
          if (mc.t < 0) { mc.t = null; this.activate(mc); }
          mc.nextFrame();
        } else mc.prevFrame();
        if (mc._currentframe < 5) flWin = false;
      }
      if (flWin) { this.step = 2; this.timer = 18; this.flHorsTemps = true; }
    } else if (this.step === 2) {
      for (const mc of this.bList) {
        mc.nextFrame();
        mc.t += 6 * t;
        if (mc.t > this.WAIT) { mc._xscale = mc._xscale * 0.7; mc._yscale = mc._xscale; }
      }
      this.timer -= t;
      if (this.timer < 0) this.setWin(true);
    }
  }
  activate(mc) { mc.light = !mc.light; if (mc.light) mc.t = this.WAIT; }
  victoireAtteinte() { return this.step === 2; }
}

/*
 * Pair.mt — LE MEMORY : les cartes se montrent une à une, puis se cachent ;
 * retrouver toutes les paires. De 6 cartes (dif 0) à 18 (dif 100).
 */
const TPAIR_POS = [[3, 2], [4, 2], [5, 2], [4, 3], [4, 4], [6, 3]];
class TPair extends JeuGfx {
  initGfx() {
    this.gameTime = 500;
    this.waitTimer = 80; this.winPoints = 0;
    this.CW = 32; this.CH = 50;
    this.decor('gamePair');
    const index = Math.floor((this.dif / 101) * TPAIR_POS.length);
    const xMax = TPAIR_POS[index][0], yMax = TPAIR_POS[index][1];
    const ec = 5;
    const mx = (GCs.mcw - (xMax * this.CW + (xMax - 1) * ec)) * 0.5;
    const my = (GCs.mch - (yMax * this.CH + (yMax - 1) * ec)) * 0.5;
    const max = xMax * yMax;
    let dispo = [];
    for (let i = 0; i < max; i++) dispo.push(Math.floor(i / 2));
    for (let i = dispo.length - 1; i > 0; i--) { const j = this.random(i + 1); [dispo[i], dispo[j]] = [dispo[j], dispo[i]]; }
    this.cList = [];
    for (let x = 0; x < xMax; x++) {
      for (let y = 0; y < yMax; y++) {
        const card = this.newSprite('mcPairCard');
        // le dessin a son coin en haut à gauche (carte de 32 × 50)
        card.x = mx + x * (ec + this.CW);
        card.y = my + y * (ec + this.CH);
        card.id = dispo.pop();
        card.timer = (x + y) * 8;
        card.flFace = false;
        card.init();
        card.skin.stop();
        this.cList.push(card);
      }
    }
    this.tc = null; this.tc2 = null; this.freezeTimer = null;
  }
  // l'image « face » montre le dessin de la carte : card.gotoAndStop(obj.id+2)
  montrer(card) {
    card.skin.gotoAndPlay('face');
    card.vue = true;
  }
  majGfx() {
    const t = this.tmod;
    for (const card of this.cList) {
      if (card.vue) { const c = card.skin.enfant('card'); if (c) c.gotoAndStop(card.id + 2); }
    }
    if (this.step === 1) {
      let flNext = true;
      for (const card of this.cList) {
        if (card.timer !== null) {
          flNext = false;
          card.timer -= t;
          if (card.timer <= 0) {
            if (!card.flFace) { card.timer = this.waitTimer; this.montrer(card); card.flFace = true; }
            else { card.timer = null; card.skin.gotoAndPlay('back'); card.flFace = false; }
          }
        } else if (card.skin._currentframe > 1 && card.skin._currentframe < 25) flNext = false;
      }
      if (flNext) {
        for (const card of this.cList) { card.skin.gotoAndStop(1); this.initCardAction(card); }
        this.step = 2;
      }
    } else if (this.step === 2) {
      if (this.freezeTimer !== null) {
        this.freezeTimer -= t;
        if (this.freezeTimer < 0) {
          this.freezeTimer = null;
          this.tc.skin.gotoAndPlay('back'); this.tc2.skin.gotoAndPlay('back');
          this.initCardAction(this.tc); this.initCardAction(this.tc2);
          this.tc = null; this.tc2 = null;
        }
      }
      if (Math.floor(this.cList.length * 0.5) === this.winPoints) { this.setWin(true); this.step = 3; }
    }
  }
  initCardAction(card) { card.actif = true; if (!card.bt) { card.bt = true; this.bouton(card.skin, () => { if (card.actif) this.turn(card); }); } }
  turn(card) {
    if (this.tc2 !== null) return;
    card.actif = false;
    this.montrer(card);
    if (this.tc === null) this.tc = card;
    else if (card.id === this.tc.id) { this.winPoints += 1; this.tc = null; }
    else { this.tc2 = card; this.freezeTimer = 18; }
  }
  victoireAtteinte() { return Math.floor(this.cList.length * 0.5) === this.winPoints; }
}

/*
 * HedgeHog.mt — LE HÉRISSON : une planche file au-dessus d'un hérisson qui
 * court ; cliquer la fait tomber. Elle l'écrase : perdu (on doit RATER le
 * hérisson) — ou elle tombe à côté : il saute, gagné.
 */
class THedgeHog extends JeuGfx {
  initGfx() {
    this.gameTime = 350;
    this.HRAY = 40; this.SIZE = 150; this.GL = 200;
    const d = this.decor('gameHedgeHog');
    this.h = d.e('h'); this.s = d.e('s'); this.g = d.e('g');
    this.hdec = this.rand() * 628;
    this.sdec = this.rand() * 628;
    this.speed = 10 + this.dif * 0.2;
    this.s.stop();
    this.shake = null;
  }
  majGfx() {
    const t = this.tmod;
    if (this.step === 1) {
      this.moveHedgehog();
      this.sdec = (this.sdec + this.speed * 0.6 * t / 0.8) % 628;
      this.s._x = this.SIZE + (GCs.mcw - this.SIZE) * (Math.cos(this.sdec / 100) + 1) * 0.5;
    } else if (this.step === 2) {
      this.moveHedgehog();
      this.s._y += 50 * t / 0.8;
      if (this.s._y > this.GL) this.hit();
    } else if (this.step === 3) {
      this.jump *= Math.pow(0.95, t);
      this.h._y += this.jump * t;
      this.jump += 0.6 * t;
      if (this.h._y > this.GL) { this.h._y = this.GL; this.jump = -this.jump * 0.8; }
    }
    if (this.shake !== null) {
      this.shake *= Math.pow(0.8, t);
      const s = (this.rand() * 2 - 1) * this.shake;
      this.boxY = s;
      this.g._y = this.GL + s * 0.5;
      if (Math.abs(this.shake) < 0.05) { this.shake = null; this.boxY = 0; }
    }
  }
  moveHedgehog() {
    this.hdec = (this.hdec + this.speed * this.tmod / 0.8) % 628;
    const c = Math.cos(this.hdec / 100);
    const x = this.HRAY + (GCs.mcw - this.HRAY * 2) * (c + 1) * 0.5;
    this.h._xscale = (x < this.h._x) ? -100 : 100;
    this.h._x = x;
  }
  clickGfx() {
    if (this.step !== 1) return;
    this.step = 2;
    this.s.gotoAndPlay(2);
  }
  hit() {
    this.s._y = this.GL;
    const dx = this.h._x - (this.s._x - this.SIZE * 0.5);
    this.shake = 3;
    if (Math.abs(dx) < (this.SIZE * 0.5 + this.HRAY) * 0.75) {
      this.step = 4; this.h._yscale = 20; this.setWin(false);
    } else {
      this.h._xscale = (dx > 0) ? -100 : 100;
      this.step = 3; this.jump = -8; this.setWin(true);
    }
  }
}

/*
 * Colline.mt — LES DALLES : la balle rebondit sur une rangée de dalles, et
 * chaque dalle touchée tombe. On la guide à la souris ; tomber dans un trou :
 * perdu. Tenir jusqu'à la fin : gagné. Moins de dalles avec la difficulté.
 */
class TColline extends JeuGfx {
  initGfx() {
    this.gameTime = 220;
    this.MARGIN = 6; this.SMARGIN = 2; this.GL = 216; this.BRAY = 11;
    this.flFall = false;
    this.decor('gameColline');
    this.dList = [];
    const max = this.max = Math.floor(16 - this.dif * 0.09);
    this.ec = (GCs.mcw - (2 * this.MARGIN + this.SMARGIN * (max - 1))) / max;
    for (let i = 0; i < max; i++) {
      const p = this.newPart('mcCollineDalle');
      p.x = this.MARGIN + (this.ec + this.SMARGIN) * i;
      p.y = this.GL;
      p.flPhys = false;
      p.init();
      p.skin.e('d')._xscale = this.ec;
      this.dList.push(p);
    }
    const b = this.ball = this.newPhys('mcCollineBall');
    b.x = GCs.mcw * 0.5; b.y = 30;
    b.init();
  }
  majGfx() {
    const t = this.tmod, b = this.ball;
    const dx = GCs.mm(0, this._xmouse, GCs.mcw) - b.x;
    if (!this.flFall && b.y > this.GL - this.BRAY) {
      let index = Math.floor((b.x - this.MARGIN) / (this.ec + this.SMARGIN));
      let p = this.dList[index];
      if (!p) {
        for (let i = 0; i < 2; i++) {
          const sens = i * 2 - 1;
          index = Math.floor((b.x + this.BRAY * sens - this.MARGIN) / (this.ec + this.SMARGIN));
          if (this.dList[index]) { p = this.dList[index]; break; }
        }
      }
      if (p) {
        p.flPhys = true; p.timer = 10;
        this.dList[index] = null;
        b.y = this.GL - this.BRAY;
        b.vitx += dx * 0.04 * t;
        b.vity = -20;
      } else { this.flFall = true; this.flFreezeResult = true; }
    }
    if (b.y > GCs.mch + 20) { this.flFreezeResult = false; this.setWin(false); }
    b.vitx += GCs.mm(-0.15, dx * 0.05, 0.15) * t;
    if (b.x < this.MARGIN + this.BRAY || b.x > GCs.mcw - (this.MARGIN + this.BRAY)) {
      b.x = GCs.mm(this.MARGIN + this.BRAY, b.x, GCs.mcw - (this.MARGIN + this.BRAY));
      b.vitx *= -1;
    }
    b.skin._rotation += b.vitx * 4;
  }
  outOfTime() { this.setWin(true); }
}

/*
 * Source.mt — LA SOURCE : un petit plongeur remonte vers la surface (le haut
 * de l'écran), guidé à la souris ; des rochers tombent et le repoussent.
 * Arriver en haut avant la fin du temps.
 */
class TSource extends JeuGfx {
  initGfx() {
    this.airFriction = 1;
    this.gameTime = 400;
    this.HERO_RAY = 8;
    this.oList = [];
    this.speed = 1;
    this.freq = 16 - Math.floor(this.dif * 0.1);
    this.timer = 0;
    this.decor('gameSource');
    const h = this.hero = this.newPhys('mcSourceHero');
    h.x = GCs.mcw * 0.5; h.y = GCs.mch; h.vity = -this.speed; h.flPhys = false;
    h.init();
  }
  majGfx() {
    const t = this.tmod, h = this.hero;
    if (this.step !== 1) return;
    h.vity = Math.max(h.vity - 0.1 * t, -this.speed);
    if (h.y < 0) this.setWin(true);
    const dx = this._xmouse - h.x;
    h.x += dx * 0.15 * t;
    h.vitx *= Math.pow(0.95, t);
    h.skin._rotation = dx * 0.6;
    const hh = h.skin.e('h').e('h');
    hh._rotation += Math.max(10, -30 * h.vity);
    this.timer -= t;
    if (this.timer < 0) { this.timer = this.freq; this.genObstacle(); }
    this.updateObstacle();
  }
  genObstacle() {
    const sp = this.newPhys('mcSourceObstacle');
    sp.ray = 5 + this.rand() * (15 + this.dif * 0.1);
    let n = 0;
    do {
      sp.ray -= 0.2;
      sp.x = sp.ray + this.rand() * (GCs.mcw - 2 * sp.ray);
    } while ((this.isCol(sp) || (this.hero.y < 40 && Math.abs(sp.x - this.hero.x) < 30)) && ++n < 200);
    sp.y = -sp.ray;
    sp.vity = 1 + this.rand() * 3;
    sp.flPhys = false;
    sp.init();
    sp.skin._xscale = sp.ray * 2; sp.skin._yscale = sp.ray * 2;
    sp.skin.gotoAndStop(1 + Math.round(sp.ray / 20));
    this.oList.push(sp);
  }
  updateObstacle() {
    for (let i = 0; i < this.oList.length; i++) {
      const sp = this.oList[i];
      let flDeath = sp.y > GCs.mch + sp.ray;
      for (const spo of this.oList) {
        if (sp === spo) continue;
        const dist = sp.getDist(spo);
        if (dist < sp.ray + spo.ray) {
          const d = (sp.ray + spo.ray - dist) * 0.5, a = sp.getAng(spo);
          sp.x -= Math.cos(a) * d; sp.y -= Math.sin(a) * d;
          spo.x += Math.cos(a) * d; spo.y += Math.sin(a) * d;
        }
      }
      if (sp.getDist(this.hero) < sp.ray + this.HERO_RAY) {
        const a = sp.getAng(this.hero);
        this.hero.vitx += Math.cos(a) * 5; this.hero.vity += Math.sin(a) * 5;
        const p = this.newPart('mcCrossOnde');
        p.x = sp.x; p.y = sp.y; p.flPhys = false; p.scale = sp.skin._xscale * 1.5;
        p.init();
        flDeath = true;
      }
      if (flDeath) { sp.kill(); this.oList.splice(i--, 1); }
    }
  }
  isCol(sp) {
    for (const spo of this.oList) if (sp !== spo && sp.getDist(spo) < sp.ray + spo.ray) return true;
    return false;
  }
  victoireAtteinte() { return this.hero && this.hero.y < 0; }
}

/*
 * JumpCar.mt — LES VOITURES : un petit bonhomme sur la route, des voitures
 * arrivent de la droite et poussent vers le précipice à gauche. Il court vers
 * la souris ; un clic le fait sauter (il peut atterrir sur le toit d'une
 * voiture). Percuté ou tombé : perdu. Tenir jusqu'à la fin : gagné.
 */
class TJumpCar extends JeuGfx {
  initGfx() {
    this.gameTime = 200;
    this.GL = 171; this.EDGE = 44; this.SIZE = [54, 90]; this.CH = 20;
    this.flJumpReady = true; this.hStep = 0; this.wf = 0; this.startTimer = 20;
    this.freq = 20 - this.dif * 0.17;
    this.speed = 2 + this.dif * 0.04;
    this.flSky = false; this.car = null;
    this.cList = [];
    this.decor('gameJumpCar');
    const h = this.hero = this.newPhys('mcJumpCarHero');
    h.x = 74; h.y = this.GL; h.weight = 0.5; h.flPhys = false;
    h.init();
  }
  majGfx() {
    if (!this.flJumpReady && !this.flPress) this.flJumpReady = true;
    if (this.step !== 1) return;
    if (this.startTimer < 0) {
      const last = this.cList[this.cList.length - 1];
      if (!last || (last.x < GCs.mcw - 60 && this.random(Math.floor(this.freq / this.tmod) || 1) === 0)) this.addCar();
    } else this.startTimer -= this.tmod;
    this.moveCars();
    this.moveHero();
  }
  moveHero() {
    const h = this.hero, t = this.tmod;
    switch (this.hStep) {
      case 0: {
        if (h.x < this.EDGE) { h.flPhys = true; h.vitx -= 1; this.hStep = 1; break; }
        const dx = this._xmouse - h.x;
        const inc = GCs.mm(-0.8, dx * 0.05, 0.8) * t;
        h.vitx += inc; h.vitx *= Math.pow(0.8, t);
        const run = Math.abs(inc);
        if (run < 0.1) { this.wf = 0; h.skin.gotoAndStop(1); }
        else {
          this.wf = (this.wf + run * 1.2) % 11;
          h.skin.gotoAndStop(5 + Math.floor(this.wf));
          if (h.vitx * h.skin._xscale < 0) h.skin._xscale *= -1;
        }
        if (this.car) {
          const d = this.car.x - h.x;
          if (d < 0 || d > this.car.w) { h.skin.gotoAndStop(10); this.flSky = true; h.flPhys = true; this.hStep = 1; this.car = null; }
        }
        if (this.car) { h.x += this.car.vitx * t; h.y += this.car.vity * t; }
        if (this.flPress && this.flJumpReady) {
          this.flJumpReady = false;
          h.skin.gotoAndStop(10);
          this.flSky = true; h.flPhys = true; h.vity = -10; this.hStep = 1; this.car = null;
        }
        break;
      }
      case 1:
        if (h.x < this.EDGE) break;
        if (h.vity > 0) {
          if (this.flSky && h.y > this.GL - this.CH) {
            this.flSky = false;
            for (const sp of this.cList) {
              if (sp.flPhys) continue;
              const dx = sp.x - h.x;
              if (dx > 0 && dx < sp.w) {
                this.hStep = 0; h.flPhys = false; h.vitx = 0; h.vity = 0;
                h.skin.gotoAndPlay('land'); h.y = this.GL - this.CH; this.car = sp;
                break;
              }
            }
          }
          if (h.y > this.GL) {
            h.y = this.GL; this.hStep = 0; h.flPhys = false; h.vitx = 0; h.vity = 0;
            h.skin.gotoAndPlay('land');
          }
        }
        break;
      case 2:
        if (h.y > this.GL - 6 && h.x > this.EDGE) { h.y = this.GL - 6; h.vity *= -1; }
        break;
      default: break;
    }
    if (h.y > GCs.mch || h.x < -10) { this.flFreezeResult = false; this.setWin(false); }
  }
  moveCars() {
    let prev = null;
    const h = this.hero;
    for (let i = 0; i < this.cList.length; i++) {
      const sp = this.cList[i];
      if (prev) {
        const dx = Math.abs(sp.x - prev.x);
        if (dx < sp.w) { const d = sp.w - dx; sp.x += d * 0.5; prev.x -= d * 0.5; }
      }
      if (sp.x - sp.w * 0.5 < this.EDGE) { if (!sp.flPhys) { sp.flPhys = true; sp.vitr = -4; } }
      else prev = sp;
      const ddx = (sp.x - sp.w) - h.x;
      if ((!sp.flLeft && ddx < 0) || (sp.flLeft && ddx > 0)) {
        if (this.flSky) sp.flLeft = !sp.flLeft;
        else if (this.hStep !== 2) {
          this.hStep = 2; h.flPhys = true;
          h.vitx = sp.vitx * 2; h.vity = -(3 + this.rand() * 3); h.vitr = 12;
          h.skin.gotoAndStop('ouch');
          h.y -= 6; sp.vitx *= 0.5;
          this.flFreezeResult = true;
        }
      }
      if (sp.x < 0 || sp.y > GCs.mch + 60) { sp.kill(); this.cList.splice(i--, 1); }
    }
  }
  addCar() {
    const sp = this.newPhys('mcJumpCar');
    sp.vitx = -(this.speed + this.rand() * this.speed);
    sp.w = this.SIZE[0];
    sp.x = GCs.mcw + sp.w + 10; sp.y = this.GL;
    sp.flPhys = false; sp.weight = 0.75; sp.friction = 1; sp.flLeft = false;
    sp.init();
    sp.skin.gotoAndStop(1);
    this.cList.push(sp);
  }
  outOfTime() { this.setWin(true); }
}

const JEUX = [
  { cle: 'gameBasket', nom: 'panier', Classe: Basket },
  { cle: 'gameLander', nom: 'alunissage', Classe: Lander },
  { cle: 'gameFlower', nom: 'arrosage', Classe: Flower },
  { cle: 'gamePong', nom: 'renvoi', Classe: Pong },
  { cle: 'gameAstero', nom: 'astéroïdes', Classe: Astero },
  { cle: 'gameParachute', nom: 'parachute', Classe: Parachute },
  { cle: 'gameGobelet', nom: 'bonneteau', Classe: Gobelet },
  { cle: 'gameMarmite', nom: 'marmite', Classe: Marmite },
  { cle: 'gameGather', nom: 'bourrasque', Classe: Gather },
  { cle: 'gameTubulo', nom: 'pistons', Classe: Tubulo },
  { cle: 'gameTrampoline', nom: 'trampoline', Classe: Trampoline },
  { cle: 'gameOrbital', nom: 'orbite', Classe: Orbital },
  { cle: 'gameJumpFish', nom: 'photo', Classe: JumpFish },
  { cle: 'gamePatate', nom: 'légume', Classe: Patate },
  { cle: 'gameApple', nom: 'pomme', Classe: Apple },
  { cle: 'gameBomb', nom: 'bombe', Classe: Bomb },
  { cle: 'gameFrog', nom: 'grenouille', Classe: Frog },
  { cle: 'gameCliff', nom: 'falaise', Classe: Cliff },
  { cle: 'gameChain', nom: 'chaîne', Classe: Chain },
  { cle: 'gameGhost', nom: 'fantôme', Classe: Ghost },
  { cle: 'gameBalance', nom: 'balance', Classe: Balance },
  { cle: 'gamePicture', nom: 'tableau', Classe: Picture },
  { cle: 'gamePlate', nom: 'assiette', Classe: Plate },
  { cle: 'gamePoint', nom: 'pointillés', Classe: Point },
  { cle: 'gameSpaceDodge', nom: 'esquive', Classe: SpaceDodge },
  { cle: 'gameHammer', nom: 'maillet', Classe: Hammer },
  { cle: 'gameTaquin', nom: 'taquin', Classe: Taquin },
  { cle: 'feverTapette', nom: 'tapette', Classe: FvTapette, zoom: 1,
    dessins: ['feverTapette','fv1586_0','fv1589_0','fv1596_0','fv1601_0','fv1603_0','fv1605_0'] },
  { cle: 'feverBossRound', nom: 'boss rond', Classe: FvBossRound, zoom: 1,
    dessins: ['feverBossRound','fv1489_0','fv1491_0','fv1493_0','fv1497_0','fv1502_0','fv1504_0','fv1506_0','fv1508_0','fv1531_0','fv1537_0'] },
  { cle: 'feverPixiz', nom: 'fée', Classe: FvPixiz, zoom: 0.6,
    dessins: ['feverPixiz','fv1307_0','fv1313_0','fv1356_0','fv1358_0','fv1364_0','fv1366_0','fv1366_1','fv1369_0','fv1372_0','fv1377_0','fv1379_0','fv1379_1','fv1379_2','fv1379_3','fv1382_0','fv1383_0','fv1386_0','fv1386x008184_0','fv1386x00b7ea_0','fv1386x028057_0','fv1386x0300b3_0','fv1386x04c943_0','fv1386x092add_0','fv1386x0af057_0','fv1386x0e3395_0','fv1386x13aef9_0','fv1386x14dacb_0','fv1386x16dc2f_0','fv1386x1b8be8_0','fv1386x1c5b38_0','fv1386x250f65_0','fv1386x251b5e_0','fv1386x2db224_0','fv1386x344dad_0','fv1386x38ba3e_0','fv1386x390576_0','fv1386x39b42c_0','fv1386x3be576_0','fv1386x3bef53_0','fv1386x4274e1_0','fv1386x466c8c_0','fv1386x4d3b18_0','fv1386x4e9aff_0','fv1386x500afd_0','fv1386x576b50_0','fv1386x585ef7_0','fv1386x5bf981_0','fv1386x62459a_0','fv1386x63eb65_0','fv1386x66c6e6_0','fv1386x723ad3_0','fv1386x764096_0','fv1386x832f40_0','fv1386x88f4a3_0','fv1386x94403b_0','fv1386x978f64_0','fv1386x992de7_0','fv1386x9c6520_0','fv1386x9cab6f_0','fv1386xa09b89_0','fv1386xa5cb03_0','fv1386xa9163a_0','fv1386xad63a0_0','fv1386xb3f970_0','fv1386xb67916_0','fv1386xba6d45_0','fv1386xc15bc0_0','fv1386xc42e6c_0','fv1386xc75bca_0','fv1386xca55b9_0','fv1386xe59bf6_0','fv1386xece743_0','fv1386xedd95f_0','fv1386xf50b70_0','fv1386xf852c3_0','fv1386xfbc457_0','fv1396_0','fv1397_0','fv1435_0','fv1435_1','fv1435_2','fv1435_3','fv1435_4','fv1435_5','fv1435_6','fv1435_7','fv1435_8','fv1435_9','fv1438_0','fv1441_0','fv1443_0','fvHalo'] },
  { cle: 'feverTree', nom: 'arbre', Classe: FvTree, zoom: 1,
    dessins: ['feverTree','fv1259_0','fv1265_0','fv1267_0','fv1269_0','fv1283_0','fv1285_0','fv1287_0','fv1288_0','fv1290_0'] },
  { cle: 'feverShakeTree', nom: 'pommier', Classe: FvShakeTree, zoom: 0.6,
    dessins: ['feverShakeTree','fv1242_0','fv1245_0','fv1247_0','fv1249_0','fv1255_0','fv1255_1','fv1255_2','fv1257_0'] },
  { cle: 'feverSheep', nom: 'moutons', Classe: FvSheep, zoom: 1,
    dessins: ['feverSheep','fv1195_0','fv1198x028057_0','fv1198x092add_0','fv1198x14dacb_0','fv1198x1a06c9_0','fv1198x1a7a84_0','fv1198x1d3c70_0','fv1198x2b3540_0','fv1198x3256b0_0','fv1198x3a0e1d_0','fv1198x42ddba_0','fv1198x576b50_0','fv1198x5ad55a_0','fv1198x611d5b_0','fv1198x673c08_0','fv1198x705f80_0','fv1198x764096_0','fv1198x7f3b11_0','fv1198x8e8871_0','fv1198x95e7cd_0','fv1198x978f64_0','fv1198x984a6f_0','fv1198xa135bc_0','fv1198xa9163a_0','fv1198xbcb79a_0','fv1198xbd16a9_0','fv1198xd0dcd4_0','fv1198xd3167b_0','fv1198xf50b70_0','fv1212_0','fv1219_0','fv1219_1','fv1221_0','fv1224_0','fv1227_0','fv1230_0','fv1230_1','fv1230_2','fv1230_3','fv1232_0'] },
  { cle: 'feverGlass', nom: 'verre', Classe: FvGlass, zoom: 1,
    dessins: ['feverGlass','fv1161_0','fv1163_0','fv1184_0','fv1187_0','fv1188_0','fv1190_0'] },
  { cle: 'feverPlatJump', nom: 'plateformes', Classe: FvPlatJump, zoom: 1,
    dessins: ['feverPlatJump','fv1126_0','fv1130_0','fv1141_0','fv1142_0','fv1156_0','fv1156_1','fv1158_0'] },
  { cle: 'feverClou', nom: 'clou', Classe: FvClou, zoom: 1,
    dessins: ['feverClou','fv1119_0','fv1121_0','fv1124_0','fv1124_1'] },
  { cle: 'feverPopBalloon', nom: 'ballons', Classe: FvPopBalloon, zoom: 1,
    dessins: ['feverPopBalloon','fv1086_0','fv1090_0','fv1092_0'] },
  { cle: 'feverGeyser', nom: 'geyser', Classe: FvGeyser, zoom: 1,
    dessins: ['feverGeyser','fv1966_0','fv967_0','fv971_0','fv974_0','fv983_0','fv985_0'] },
  { cle: 'feverHamburger', nom: 'hamburger', Classe: FvHamburger, zoom: 1,
    dessins: ['feverHamburger','fv961_0','fv965_0'] },
  { cle: 'feverFallApple', nom: 'cueillette', Classe: FvFallApple, zoom: 1,
    dessins: ['feverFallApple','fv572_0','fv573_0','fv573_1','fv573_2','fv575_0'] },
  { cle: 'feverScud', nom: 'missiles', Classe: FvScud, zoom: 1,
    dessins: ['feverScud','fv539_0','fv541_0','fv542_0','fv545_0','fv559_0','fv564_0','fv567_0','fv568_0'] },
  { cle: 'feverSplashPiou', nom: 'piou', Classe: FvSplashPiou, zoom: 1,
    dessins: ['feverSplashPiou','fv517_0','fv525_0','fv527_0','fv531_0','fv532_0','fv532_1','fv534_0'] },
  { cle: 'feverCarCrash', nom: 'casse', Classe: FvCarCrash, zoom: 0.6,
    dessins: ['feverCarCrash','fvh145_0','fvh153_0','fvh153_1','fvh154_0','fvh160_0','fvh162_0'] },
  { cle: 'gameRollBlock', nom: 'bille sur glace', Classe: TRollBlock,
    dessins: ['fvg1115_0','fvg1116_0','fvg1116_1','fvg1118_0','fvg421_0','fvg423_0','gameRollBlock'] },
  { cle: 'gameWheel', nom: 'anneaux', Classe: TWheel,
    dessins: ['fvg777_0','fvg788_0','fvg793_0','fvg793_1','fvg795_0','gameWheel'] },
  { cle: 'gamePierce', nom: 'aiguille', Classe: TPierce,
    dessins: ['fvg596_0','fvg597_0','fvg600_0','fvg604_0','fvg606_0','gamePierce'] },
  { cle: 'gameOctopus', nom: 'pieuvre', Classe: TOctopus,
    dessins: ['fvg1359_0','fvg1361_0','fvg1365_0','fvg1368_0','fvg1372_0','fvg1377_0','gameOctopus'] },
  { cle: 'gamePuzzle', nom: 'puzzle', Classe: TPuzzle,
    dessins: ['fvg982_0','fvg986_0','gamePuzzle'] },
  { cle: 'gameRempart', nom: 'rempart', Classe: TRempart,
    dessins: ['fvg1233_0','fvg1240_0','fvg1242_0','fvg1244_0','fvg1246_0','fvg390_0','fvg392_0','fvg394_0','gameRempart'] },
  { cle: 'gameShell', nom: 'coquillage', Classe: TShell,
    dessins: ['fvg1385_0','fvg1387_0','fvg1390_0','fvg1394_0','fvg1396_0','fvg1402_0','fvg1404_0','fvg1406_0','gameShell'] },
  { cle: 'gameCrossLazer', nom: 'laser', Classe: TCrossLazer,
    dessins: ['fvg1299_0','fvg1302_0','fvg1331_0','fvg1334_0','fvg1338_0','fvg1340_0','fvg1343_0','fvg1349_0','fvg328x43fc80_0','gameCrossLazer'] },
  { cle: 'gameGemTurn', nom: 'gemmes', Classe: TGemTurn,
    dessins: ['fvg1818_0','fvg1820_0','fvg1824_0','gameGemTurn'] },
  { cle: 'gameColorBall', nom: 'boules', Classe: TColorBall,
    dessins: ['fvg592_0','fvg594_0','gameColorBall'] },
  { cle: 'gamePair', nom: 'memory', Classe: TPair,
    dessins: ['fvg1555_0','fvg1556_0','fvg1558_0','gamePair'] },
  { cle: 'gameHedgeHog', nom: 'hérisson', Classe: THedgeHog,
    dessins: ['fvg1020_0','fvg1022_0','fvg1025_0','fvg1028_0','fvg1029_0','fvg429_0','fvg431_0','fvg434_0','gameHedgeHog'] },
  { cle: 'gameColline', nom: 'dalles', Classe: TColline,
    dessins: ['fvg896_0','fvg898_0','fvg900_0','gameColline'] },
  { cle: 'gameSource', nom: 'sources', Classe: TSource,
    dessins: ['fvg1260_0','fvg1264_0','fvg1267_0','fvg1267_1','fvg1269_0','fvg1302_0','gameSource'] },
  { cle: 'gameJumpCar', nom: 'voitures', Classe: TJumpCar,
    dessins: ['fvg1016_0','fvg1018_0','fvg995_0','fvg996_0','gameJumpCar'] },
];

const API = { JEUX, Basket, Lander, Pong, Flower, Astero, Parachute, Gobelet, Marmite,
  Gather, Tubulo, Trampoline, Orbital, JumpFish, Patate, Apple, Bomb, Frog, Cliff, Chain,
  Ghost, Balance, Picture, Plate, Point, SpaceDodge, Hammer, Taquin,
  FvTapette, FvBossRound, FvPixiz, FvTree, FvShakeTree, FvSheep, FvGlass, FvPlatJump, FvClou, FvPopBalloon, FvGeyser, FvHamburger, FvFallApple, FvScud, FvSplashPiou, FvCarCrash, TRollBlock, TWheel, TPierce, TOctopus, TPuzzle, TRempart, TShell, TCrossLazer, TGemTurn, TColorBall, TPair, THedgeHog, TColline, TSource, TJumpCar, FvClip, JeuFever };

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else racine.MinifeverJeux = API;

})(typeof window !== 'undefined' ? window : globalThis);

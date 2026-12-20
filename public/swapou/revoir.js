/*
 * SWAPOU — REVOIR UNE PARTIE, AVEC SES ANIMATIONS
 * ════════════════════════════════════════════════
 *
 * Une partie de Challenge ne dépend que de trois choses : sa GRAINE (d'où
 * sortent la couleur et les marques des fruits qui montent, SW.tirage), son
 * PERSONNAGE et la SUITE DES COUPS. Le journal de chaque partie les garde
 * déjà — « s x,y,sens @ms » pour un échange, « d @ms » pour une défense,
 * avec le temps de réflexion du joueur (cf. Challenge.noter, game.js). Rien
 * à enregistrer de plus : rejouer ce journal dans le VRAI jeu, image par
 * image, redonne la partie au fruit près — ses cascades, ses explosions, ses
 * étoiles, son écran de fin.
 *
 * Ce module est ce pilote. Il ne dessine rien et n'écoute personne : il pose
 * la partie dans le jeu, fait avancer l'horloge d'une image (1/40 s, le pas
 * nominal du jeu, tmod = 1), et joue chaque coup quand vient son heure :
 *
 *   · LE COUP PART COMME LE SERVEUR LE REJOUE (swapouRejeu.js) — même paire,
 *     même sens, par Challenge.jouerPaire ; une défense par le bouton de
 *     l'interface (Interf.defend : la jauge descend, le visage réagit, comme
 *     sous le clic du joueur). Le rejeu animé et la vérification ne peuvent
 *     donc pas raconter deux parties différentes ;
 *   · IL PART À L'HEURE DU JOUEUR : le plateau rend la main, on attend son
 *     temps de réflexion (le `@ms` du journal), puis on joue. Une partie se
 *     revoit à son rythme — ou plus vite : `attente(ms)` décide, et la page
 *     propose de raccourcir les longues réflexions ;
 *   · UNE SOURIS VIRTUELLE glisse vers la paire pendant les dernières images
 *     de la réflexion et s'y pose : le sélecteur du jeu, qui suit SW.mouse,
 *     encadre la paire avant qu'elle s'échange, comme sur l'écran du joueur.
 *     Le point visé est le milieu du bord commun des deux cases — celui que
 *     visent le harnais du bot, les tests et le kit de la bande-annonce.
 *
 * ALLER AU COUP N (`allerAuCoup`) : on repart de la graine et on rejoue sans
 * dessiner ni attendre, à grand pas d'image (le jeu n'en dépend pas : c'est
 * ce que vérifie test/swapouRejeu.test.js, et ce que fait le serveur), sons
 * coupés, jusqu'à ce que le plateau rende la main avant le coup N.
 *
 * Node et navigateur : le test (test/swapouRevoir.test.js) fait tourner ce
 * pilote dans le bac à sable des autres tests, et vérifie qu'il finit au
 * score du rejeu du serveur.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.SwapouRevoir = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SENS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  // Le pas du jeu : 40 images par seconde.
  const IMAGE_MS = 25;
  // Les images pendant lesquelles la souris rejoint sa cible, à la fin de la
  // réflexion (un tiers de seconde : un geste vif, pas une téléportation).
  const GLISSE = 12;
  // Le grand pas d'image des sauts (celui du rejeu du serveur).
  const PAS_SAUT = 6;
  const GARDE_IMAGES = 4000000;

  // « s3,5,0@812! » → { t: 's', x: 3, y: 5, sens: 0, ms: 812, ia: true }
  // (la grammaire de swapouRejeu.lireCoups).
  function lireCoups(texte) {
    const coups = [];
    for (const brut of String(texte || '').split(';')) {
      if (!brut) continue;
      const m = /^(s(\d+),(\d+),([0-3])|d)@(\d+)(!?)$/.exec(brut);
      if (!m) return null;
      if (m[1] === 'd') coups.push({ t: 'd', ms: Number(m[5]), ia: m[6] === '!' });
      else coups.push({ t: 's', x: Number(m[2]), y: Number(m[3]), sens: Number(m[4]), ms: Number(m[5]), ia: m[6] === '!' });
    }
    return coups;
  }

  // Le point de la souris pour un échange : le milieu du bord commun des deux
  // cases. Un échange « vers la gauche » ou « vers le haut » se vise comme
  // l'échange inverse depuis la case voisine — c'est le même bord.
  function pointDeLaPaire(info, c) {
    let [dx, dy] = SENS[c.sens];
    let x = c.x, y = c.y;
    if (dx < 0) { x -= 1; dx = 1; }
    if (dy < 0) { y -= 1; dy = 1; }
    const sx = info.sx || 35, sy = info.sy || 35;
    if (dx === 1) return { x: info.px + x * sx + sx - 5, y: info.py + y * sy + Math.floor(sy / 2) };
    return { x: info.px + x * sx + Math.floor(sx / 2), y: info.py + y * sy + sy - 5 };
  }

  // Une courbe douce (en S) pour le geste de la souris.
  const douce = (g) => g * g * (3 - 2 * g);

  /**
   * @param {object} SW  l'espace du jeu (game.js, screens.js), Manager initialisé
   * @param {{ graine:number, coups:string, perso:number, essai?:boolean }} partie
   * @param {{ attente?: function(number):number }} [options]
   *   `attente(ms)` : combien d'IMAGES attendre avant un coup dont le joueur a
   *   réfléchi `ms` millisecondes (par défaut : son vrai temps).
   */
  function Rejeu(SW, partie, options) {
    this.SW = SW;
    this.partie = partie;
    this.options = options || {};
    this.coups = lireCoups(partie.coups);
    if (!this.coups) throw new Error('journal illisible');
    const E = SW.E;
    const perso = Number(partie.perso) | 0;
    if (perso < 0 || perso >= E.CHAR_NAMES.length) throw new Error('personnage inconnu');
    this.perso = perso;
    this.ia = this.coups.some(function (c) { return c.ia; });
    /*
     * L'ÉCRAN DE FIN. Le vrai client y écrit ce que le serveur lui a répondu
     * (le rang, le record battu) ; le rejeu n'a pas cette réponse, et le
     * client autonome inventerait un « record personnel ». On n'écrit donc
     * que ce qui est sûr : le score, et la mention « avec l'IA » quand le
     * journal en porte une — celle que le joueur a lue. Pas de bandeau
     * « titems gagnés » non plus : il dépend de l'inventaire du joueur ce
     * soir-là (un picto déjà possédé ne se regagne pas), que le rejeu ignore.
     * Manager.gameOver pose l'écran de fin, appelle doEndGame, puis winTitem :
     * on le coupe ici, sur cet écran seulement.
     */
    const rejeu = this, M = SW.Manager, tr = SW.U.tr;
    M.client.doEndGame = function (score) {
      const g = M.mode;
      if (!g || !g.setText) return;
      g.winTitem = function () {};
      if (g.netUnlock) g.netUnlock();
      g.setText(tr('swapou.votreScore', 'votre score : {s}', { s: score }) + '\n'
        + (rejeu.ia ? tr('swapou.iaNonClasse', 'partie jouée avec l\'IA : score non classé') + '\n' : ''));
    };
    this.demarrer();
  }

  // La partie, depuis sa graine : le plateau de départ, avant le premier coup.
  Rejeu.prototype.demarrer = function () {
    const SW = this.SW, M = SW.Manager;
    SW.Data.gameMode = SW.Data.CHALLENGE;
    SW.Data.players = [this.perso, -1];
    SW.Data.essai = !!this.partie.essai;
    if (M.mode && M.mode.destroy) M.mode.destroy();
    M.client.partie = { id: 'rejeu', graine: Number(this.partie.graine) >>> 0 };
    M.mode = new SW.Challenge();
    this.chal = M.mode;
    this.i = 0;              // le prochain coup à jouer (indice dans this.coups)
    this.images = 0;         // les images écoulées depuis le début de la partie
    this.depuis = null;      // l'image où le plateau a rendu la main
    this.attente = 0;        // les images à attendre avant le coup suivant
    this.depart = null;      // la souris au début de son geste
    this.cible = null;       // et le point où elle va
    this.souris = { x: 350, y: 330 };
    this.imagesFin = 0;      // les images passées sur l'écran de fin
    this.erreur = null;
    this.dernier = null;     // le dernier coup joué, pour l'affichage
    this.imageClic = -1000;  // l'image où il est parti (le clic de la souris)
    SW.handleMouseMove(this.souris.x, this.souris.y);
  };

  // La partie est-elle finie (l'écran de fin est là) ?
  Rejeu.prototype.fini = function () { return this.SW.Manager.mode !== this.chal; };
  // Le plateau attend-il un coup ?
  Rejeu.prototype.libre = function () {
    const c = this.chal;
    return !this.fini() && !c.lock && !c.pause.activated();
  };
  Rejeu.prototype.score = function () { return this.chal.player.score; };
  Rejeu.prototype.etoiles = function () { return this.chal.player.star_counter; };

  // Les images d'attente avant un coup : celles du joueur, ou ce que la page
  // en a décidé. Jamais moins d'une : le plateau se montre libre.
  Rejeu.prototype.imagesAvant = function (coup) {
    const f = this.options.attente;
    const n = f ? f(coup.ms, coup) : Math.round(coup.ms / IMAGE_MS);
    return Math.max(1, Math.round(Number(n) || 0));
  };

  // Où va la souris pour ce coup : la paire, ou l'icône du pouvoir.
  Rejeu.prototype.pointDuCoup = function (coup) {
    if (coup.t === 'd') {
      const ic = this.chal.interf.defenseIcon;
      return { x: ic.x, y: ic.y };
    }
    return pointDeLaPaire(this.chal.player.animator.getInfos(), coup);
  };

  // Joue le coup i, comme le rejeu du serveur (swapouRejeu.rejouer).
  Rejeu.prototype.jouerCoup = function () {
    const SW = this.SW, chal = this.chal;
    const c = this.coups[this.i];
    if (!c) { this.erreur = 'la partie continue après le dernier coup'; return false; }
    this.i++;
    if (c.t === 'd') {
      // Le bouton du pouvoir, comme sous le clic : jauge, visage, puis la
      // défense elle-même (Challenge.defend). Si la jauge de l'interface
      // refusait (elle suit le compteur d'étoiles, elle ne devrait pas), la
      // défense part quand même, comme au serveur.
      chal.interf.defend();
      if (!chal.lock) chal.defend();
      if (!chal.lock) { this.erreur = 'défense impossible au coup ' + this.i; return false; }
    } else {
      const lvl = chal.player.level;
      const [dx, dy] = SENS[c.sens];
      const col = lvl.fruits[c.x];
      const col2 = lvl.fruits[c.x + dx];
      const paire = {
        x: c.x, y: c.y, dx, dy,
        f1: col ? (col[c.y] === undefined ? null : col[c.y]) : null,
        f2: col2 ? (col2[c.y + dy] === undefined ? null : col2[c.y + dy]) : null,
      };
      if (!paire.f1 || !chal.jouerPaire(paire)) { this.erreur = 'échange impossible au coup ' + this.i; return false; }
      SW.desarmer();
    }
    this.dernier = c;
    this.imageClic = this.images;
    this.depuis = null; this.cible = null;
    return true;
  };

  /*
   * UNE IMAGE (1/40 s) : la souris avance, le coup part s'il est temps, puis
   * le jeu avance d'une image. Rend false quand il n'y a plus rien à voir
   * (erreur, ou la garde).
   */
  Rejeu.prototype.pas = function () {
    const SW = this.SW, M = SW.Manager;
    if (this.erreur || this.images > GARDE_IMAGES) return false;
    if (this.libre()) {
      if (this.i >= this.coups.length) { this.erreur = 'la partie continue après le dernier coup'; return false; }
      const c = this.coups[this.i];
      if (this.depuis === null) {
        this.depuis = this.images;
        this.attente = this.imagesAvant(c);
        this.depart = { x: this.souris.x, y: this.souris.y };
        this.cible = this.pointDuCoup(c);
      }
      const ecoule = this.images - this.depuis;
      const glisse = Math.min(GLISSE, this.attente);
      const g = Math.max(0, Math.min(1, (ecoule + 1 - (this.attente - glisse)) / glisse));
      if (g > 0) {
        const e = douce(g);
        this.souris = { x: this.depart.x + (this.cible.x - this.depart.x) * e, y: this.depart.y + (this.cible.y - this.depart.y) * e };
        SW.handleMouseMove(this.souris.x, this.souris.y);
      }
      if (ecoule + 1 >= this.attente) {
        this.souris = { x: this.cible.x, y: this.cible.y };
        SW.handleMouseMove(this.souris.x, this.souris.y);
        if (!this.jouerCoup()) return false;
      }
    } else if (!this.fini()) {
      this.depuis = null;
    }
    SW.tmod = 1; SW.deltaT = IMAGE_MS / 1000;
    M.main(1, IMAGE_MS / 1000);
    this.images++;
    if (this.fini()) this.imagesFin++;
    return true;
  };

  /*
   * ALLER AU COUP n (1 ≤ n ≤ nombre de coups + 1) : la partie reprend de sa
   * graine, et se rejoue sans dessiner ni attendre jusqu'à ce que le plateau
   * rende la main AVANT le coup n — la réflexion du coup n commence. Sons
   * coupés le temps du saut (cent coups joués en un instant, c'est cent
   * explosions à la fois). `n` au-delà du dernier coup : jusqu'à la fin.
   */
  Rejeu.prototype.allerAuCoup = function (n) {
    const SW = this.SW, M = SW.Manager, A = SW.A;
    const cible = Math.max(0, Math.min(this.coups.length, (Number(n) | 0) - 1));
    const play = A.play;
    A.play = function () {};
    try {
      this.demarrer();
      let garde = 0;
      while (!this.erreur && garde++ < GARDE_IMAGES) {
        if (this.libre()) {
          if (this.i >= cible) break;
          if (!this.jouerCoup()) break;
        }
        if (this.fini()) break;
        SW.tmod = PAS_SAUT; SW.deltaT = PAS_SAUT / 40;
        M.main(PAS_SAUT, PAS_SAUT / 40);
        this.images += PAS_SAUT;
      }
      // Le score affiché défile vers le score réel : on l'y pose.
      const it = this.chal.interf;
      if (it && it.score !== undefined) it.viewScore = it.score;
      // La souris attend là où le dernier coup l'a laissée.
      if (this.dernier) {
        this.souris = this.pointDuCoup(this.dernier);
        SW.handleMouseMove(this.souris.x, this.souris.y);
      }
      this.depuis = null;
    } finally {
      A.play = play;
    }
    return this.i;
  };

  /*
   * LA SOURIS, dessinée par-dessus le jeu (la page et la vidéo) : la flèche
   * d'un système, noire cernée de blanc, la pointe au point visé. Le jeu ne
   * dessine pas le curseur — sur l'écran du joueur, c'est le système qui le
   * fait ; une capture d'écran le montre.
   */
  function dessinerSouris(ctx, p, enfonce) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (enfonce) ctx.scale(0.9, 0.9);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17);
    ctx.lineTo(4.2, 13.2);
    ctx.lineTo(7.2, 19.8);
    ctx.lineTo(10, 18.6);
    ctx.lineTo(7.1, 12.2);
    ctx.lineTo(12.6, 12.2);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#111111';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // La souris est « enfoncée » les quatre images qui suivent un coup : le clic.
  Rejeu.prototype.sourisEnfoncee = function () {
    return this.images - this.imageClic < 4;
  };

  return { Rejeu, lireCoups, pointDeLaPaire, dessinerSouris, IMAGE_MS, GLISSE };
});

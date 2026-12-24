/*
 * Swapou 2 — écrans (Menu.as, HistoMap.as, GameOver.as) + Manager.as,
 * boucle de jeu et entrées.
 */
'use strict';

(function () {
  const E = SwapouEngine;
  const U = SwapouUI;
  const A = SwapouAssets;
  const D = U.D;
  const DATA = SwapouData;
  const random = U.random;
  // Les textes : T() de /js/i18n.js, français en repli (cf. ui.js, « LES
  // LANGUES »). Les noms des persos et les jeux de mots (« pot au feu ») ne se
  // traduisent pas.
  const tr = U.tr;

  // ── Menu (Menu.as) ───────────────────────────────────────────────────────
  function Menu() {
    if (!Manager.start_menu) A.playMusic(A.MUSIC_MENU);
    this.btList = [];
    this.phase = 10;
    this.animPhase = 0;
    this.stack = [];
    this.titles = []; // { text, kill, frame }
    this.onEnd = null;
    this.wait = 10;
    this.selectedButton = 0;
    this.clicked = false;
    this.lock = false;
    this.wins_flag = undefined;
    this.wantedPlayer = 0;
    this.netLocked = false;
    this.helpText = '';
    this.versus = null;
    this.versusHide = 0;

    // gros fruit du menu
    this.menuFruitImg = ['menuPomme', 'menuPoire', 'menuOrange'][random(3)];
    this.fruit = {
      x: D.MENU_FRUIT_X, y: D.MENU_FRUIT_Y, curX: D.MENU_FRUIT_X, curY: D.MENU_FRUIT_Y,
      scale: 20, alpha: 100, cpt: 0, scaleCpt: 0, ds: 0, visible: false,
    };
    this.leftCharX = 200;
    this.rightCharX = D.DOCWIDTH - 200;
    this.charScale = D.CHAR_SCALE;
    this.charsVisible = true;
    this.logoVisible = false;
    this.logoHide = 0;
    this.barVisible = false;
    this.depart = false;    // un visiteur est parti jouer depuis le titre
  }
  Menu.prototype.destroy = function () {};
  const RETRAIT = 60;
  function bordGauche() { return SW.ecran.debout ? SW.ecran.x - RETRAIT : 0; }
  function bordDroit() { return SW.ecran.debout ? SW.ecran.x + SW.ecran.w + RETRAIT : D.DOCWIDTH; }

  /*
   * JOUER EN UNE TOUCHE (visiteur). Du titre à la partie, le jeu d'origine
   * demande quatre écrans : le menu, le mode, le personnage. C'est quatre fois
   * trop pour quelqu'un qui arrive d'une publicité : le titre porte donc un
   * bouton qui ouvre un Challenge, avec Dimitri, et un autre qui mène au menu
   * complet (SW.visite les dessine et dit lequel est touché).
   */
  Menu.prototype.partir = function () {
    A.play(A.MENU_CLICK);
    this.depart = true;
    this.logoHide = 12;
    SW.Data.players = [0, -1];
    SW.Data.gameMode = SW.Data.CHALLENGE;
    SW.Data.essai = false;
    this.onEnd = Manager.startChallenge;
    this.animPhase = 31;
  };

  Menu.prototype.main = function (tmod) {
    const f = this.fruit;
    if (U.getLod() >= D.MEDIUM) {
      f.curX = f.x + Math.cos(f.cpt) * D.MENU_FRUIT_MOVE / 2;
      f.curY = f.y + Math.sin(f.cpt) * D.MENU_FRUIT_MOVE;
    } else { f.curX = f.x; f.curY = f.y; }
    f.cpt += 0.05 * tmod;

    switch (this.animPhase) {
      case 0:
        this.logoVisible = true;
        this.waitClick();
        this.animPhase++;
        break;
      case 1:
        this.wait -= tmod;
        if (this.clicked) {
          this.logoHide = 12;
          this.barVisible = true;
          f.visible = true;
          this.animPhase = 15;
        }
        break;
      case 10:
        this.charScale += (100 - this.charScale) * 0.3;
        if (this.charScale >= D.CHAR_SCALE - 3) {
          this.charScale = D.CHAR_SCALE;
          this.animPhase = 15;
        }
        break;
      case 15:
        // Au bord de la scène — ou à moitié sortis d'un écran debout, plus
        // étroit, où ils cacheraient les boutons.
        this.leftCharX -= (this.leftCharX - bordGauche()) * 0.3;
        this.rightCharX += (bordDroit() - this.rightCharX) * 0.3;
        if (this.leftCharX <= bordGauche() + 5) {
          this.leftCharX = bordGauche();
          this.rightCharX = bordDroit();
          f.ds = 0;
          this.animPhase++;
        }
        break;
      case 16:
        f.scale += tmod * (100 - f.scale) * 0.2;
        if (f.scale >= D.MENU_FRUIT_SCALE - 3) {
          f.scale = D.MENU_FRUIT_SCALE;
          this.animPhase++;
        }
        break;
      case 17:
        if (!this.lock) {
          this.jump(this.phase);
          this.animPhase = 20;
        }
        break;
      case 20:
        if (U.getLod() >= D.HIGH) {
          f.scaleX = Math.sin(f.scaleCpt + Math.PI) * 5 + D.MENU_FRUIT_SCALE;
          f.scaleY = Math.sin(f.scaleCpt) * 5 + D.MENU_FRUIT_SCALE;
        } else { f.scaleX = f.scaleY = D.MENU_FRUIT_SCALE; }
        f.scaleCpt += 0.13 * tmod;
        break;
      case 30:
        f.ds += D.MENU_MOVE * tmod;
        f.scale -= f.ds * tmod;
        f.scaleX = f.scaleY = f.scale;
        f.alpha = f.scale;
        if (f.scale < 0) this.animPhase++;
        break;
      case 31:
        this.leftCharX -= (this.depart ? 30 : 13) * tmod;
        this.rightCharX += (this.depart ? 30 : 13) * tmod;
        if (this.leftCharX <= -220) {
          if ((SW.Data.gameMode === SW.Data.CHALLENGE && !this.lock) ||
            SW.Data.gameMode === SW.Data.HISTORY || SW.Data.gameMode === SW.Data.CLASSIC)
            this.onEnd();
          if (SW.Data.gameMode === SW.Data.DUEL) this.animPhase = 40;
        }
        break;
      case 40:
        this.attachVersus();
        this.waitClick();
        this.animPhase++;
        break;
      case 41:
        if (this.clicked) {
          this.versusHide = 10;
          this.animPhase++;
        }
        break;
      case 42:
        this.versusHide -= tmod;
        if (this.versusHide <= 0) {
          this.versus = null;
          this.animPhase++;
        }
        break;
      case 43:
        if (!this.lock) this.onEnd();
        break;
    }
    /*
     * LE LOGO S'ÉTEINT QUAND ON L'ÉTEINT, PAS AVANT.
     *
     * Le compte à rebours et l'extinction étaient DEUX tests séparés, et le
     * second ne demandait pas si une extinction était seulement en cours :
     * `logoHide` valant zéro tant qu'on n'a pas cliqué, il éteignait le logo
     * à l'image SUIVANT celle qui venait de l'allumer (phase 0). Le logo
     * n'était donc jamais visible une seule image : l'écran d'accueil montrait
     * les deux personnages et rien d'autre, sans le moindre signe qu'il fallait
     * cliquer pour entrer — c'est le clic que `Menu.as` attend (`waitClick()`
     * en phase 0), et le logo est ce qui le dit.
     *
     * Le `<= 0` et non `< 0` reste : à cadence nominale tmod vaut exactement 1
     * et le compte à rebours tombe pile sur zéro sans jamais passer dessous.
     */
    if (this.logoHide > 0) {
      this.logoHide -= tmod;
      if (this.logoHide <= 0) { this.logoHide = 0; this.logoVisible = false; }
    }

    for (let i = 0; i < this.titles.length; i++) {
      const t = this.titles[i];
      if (!t.kill) t.frame = Math.min(t.frame + tmod, 8);
      else {
        t.frame -= tmod;
        if (t.frame <= 0) { this.titles.splice(i, 1); i--; }
      }
    }

    for (let i = 0; i < this.btList.length; i++) {
      const bt = this.btList[i];
      bt.move(tmod);
      if (bt.kill) {
        this.btList.splice(i, 1);
        i--;
        if (this.btList.length === 0) this.onHidden();
      }
    }

    // Survol (souris uniquement). En DEUX passes, et dans cet ordre : Flash
    // envoie onRollOut avant onRollOver quand on glisse d'un bouton à l'autre.
    // Tout traiter dans une seule boucle laissait le « out » du bouton quitté
    // effacer l'aide que le « over » du bouton visé venait d'afficher — selon
    // leur ordre dans la liste, le libellé ne s'affichait donc pas.
    const survole = [];
    for (let i = 0; i < this.btList.length; i++) {
      const bt = this.btList[i];
      const dessus = !!(bt.hitTest && bt.hitTest(SW.mouse.x, SW.mouse.y));
      if (dessus) survole.push(bt);
      else bt.setOver(false);
    }
    for (let i = 0; i < survole.length; i++) survole[i].setOver(true);
  };

  Menu.prototype.attachButton = function (y, label, gotoPhase, help) {
    const bt = new U.RotatorButton(this, y, label, gotoPhase, help);
    if (this.lock) bt.lock();
    this.btList.push(bt);
    return bt;
  };
  Menu.prototype.attachSwitch = function (y, label, func, help) {
    const bt = new U.RotatorButton(this, y, label, this.phase, help);
    bt.releaseCallback = func;
    this.btList.push(bt);
    return bt;
  };
  Menu.prototype.attachFace = function (gridPos, faceId, gotoPhase, help) {
    const bt = new U.RotatorFace(this, gridPos, faceId, gotoPhase, help);
    if (!SW.Data.chars[faceId]) bt.disable();
    if (this.lock) bt.lock();
    this.btList.push(bt);
  };
  Menu.prototype.attachFaces = function (wantedPlayer, gotoPhase, title) {
    this.wantedPlayer = wantedPlayer;
    this.attachTitle(title);
    if (gotoPhase === 51) { // HISTORY
      this.attachFace(0, 0, gotoPhase, E.CHAR_NAMES[0]);
      this.attachFace(2, 1, gotoPhase, E.CHAR_NAMES[1]);
    } else {
      for (let i = 0; i < 6; i++)
        this.attachFace(i, i, gotoPhase, E.CHAR_NAMES[i]);
      this.attachFace(7, 6, gotoPhase, E.CHAR_NAMES[6]);
    }
  };
  Menu.prototype.attachTitle = function (title) {
    this.titles.push({ text: title, kill: false, frame: 0 });
  };
  Menu.prototype.removeAnims = function () {
    for (let i = 0; i < this.titles.length; i++) this.titles[i].kill = true;
  };

  Menu.prototype.jump = function (gotoPhase) {
    for (let i = 0; i < this.btList.length; i++) this.btList[i].hide();
    if (gotoPhase >= 0) {
      if (this.phase !== gotoPhase && this.stack[this.stack.length - 1] !== this.phase)
        this.stack.push(this.phase);
      this.phase = gotoPhase;
    } else {
      if (gotoPhase === -2) Manager.client.savePrefs();
      this.phase = this.stack[this.stack.length - 1];
      this.stack.splice(this.stack.length - 1, 1);
    }
    this.removeAnims();
    this.hideHelp();

    switch (this.phase) {
      case 0:
      case -1:
        break;
      case 10:
        this.attachButton(0, tr('swapou.menu.jouer', ' jouer '), 20, tr('swapou.aide.jouer', 'Choisir un mode de jeu'));
        this.attachButton(1, tr('swapou.menu.options', ' options '), 11, tr('swapou.aide.options', 'Paramètres de jeu'));
        break;
      case 11: {
        this.attachTitle(tr('swapou.titre.options', 'Paramètres de jeu'));
        const me = this;
        // Un interrupteur = une phrase à trou : « son : {etat} ».
        const oui = tr('swapou.menu.oui', ' oui '), non = tr('swapou.menu.non', ' non ');
        this.attachSwitch(0, tr('swapou.menu.son', 'son : {etat}', { etat: A.soundEnabled() ? oui : non }),
          function () { A.toggleSound(); }, tr('swapou.aide.son', 'Activer ou désactiver les effets sonore'));
        this.attachSwitch(1, tr('swapou.menu.musique', 'musique : {etat}', { etat: A.musicEnabled() ? oui : non }),
          function () { A.toggleMusic(); }, tr('swapou.aide.musique', 'Activer ou désactiver la musique'));
        let label = tr('swapou.menu.detailsHauts', ' hauts ');
        if (U.getLod() === D.MEDIUM) label = tr('swapou.menu.detailsMoyens', ' moyens ');
        if (U.getLod() === D.LOW) label = tr('swapou.menu.detailsBas', ' bas ');
        this.attachSwitch(2, tr('swapou.menu.details', 'details : {etat}', { etat: label }), function () {
          switch (U.getLod()) {
            case D.HIGH: U.setLod(D.MEDIUM); break;
            case D.MEDIUM: U.setLod(D.LOW); break;
            case D.LOW: U.setLod(D.HIGH); break;
          }
        }, tr('swapou.aide.details', 'Régler le niveau de qualité graphique du jeu'));
        // Au doigt : viser puis valider (cf. game.js), ou échanger au relâcher
        // comme avant. Le réglage est celui de l'APPAREIL (localStorage), pas
        // du compte : il ne passe pas par savePrefs. Sans écran tactile, pas
        // de ligne — et « retour » reste à sa place.
        let ligne = 3;
        if (SW.tactilePossible()) {
          this.attachSwitch(ligne++, tr('swapou.menu.doigt', 'au doigt : {etat}',
            { etat: SW.viserValider ? tr('swapou.menu.doigtViser', ' viser ') : tr('swapou.menu.doigtDirect', ' direct ') }),
          function () { SW.setViserValider(!SW.viserValider); },
          SW.viserValider ? tr('swapou.aide.doigtViser', 'Un appui vise la paire, un second appui l\'échange')
            : tr('swapou.aide.doigtDirect', 'La paire s\'échange dès qu\'on lève le doigt'));
        }
        this.attachButton(ligne, tr('swapou.menu.retour', ' retour '), -2, '');
        break;
      }
      case 20: {
        this.attachTitle(tr('swapou.titre.modes', ' Modes '));
        this.attachButton(0, tr('swapou.menu.challenge', ' challenge '), 30, tr('swapou.aide.challenge', 'Affrontez les autres Frutiz sur le classement'));
        this.attachButton(1, tr('swapou.menu.essai', ' essai '), 70, tr('swapou.aide.essai', 'Le Challenge pour s\'entraîner : illimité, hors classement (les pictos comptent)'));
        this.attachButton(2, tr('swapou.menu.duel', ' duel '), 40, tr('swapou.aide.duel', 'Match amical en Un contre Un'));
        // « pot au feu » est un jeu de mots (des légumes, un pot-au-feu) : il
        // reste en français pour l'instant ; son aide se traduit.
        this.attachButton(3, 'pot au feu', 50, tr('swapou.aide.potAuFeu', 'Progressez et accédez à de nouveaux personnages'));
        const bt = this.attachButton(4, tr('swapou.menu.classique', ' classique '), 60, tr('swapou.aide.classique', 'La version classique de swapou'));
        const items = Manager.client.slots[0] && Manager.client.slots[0].$items;
        if (!items || !items[6]) bt.disable();
        this.attachButton(5, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      }
      case 70:
        this.attachFaces(0, this.phase + 1, tr('swapou.titre.personnage', ' Personnage '));
        this.attachButton(4, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      case 30:
        this.attachFaces(0, this.phase + 1, tr('swapou.titre.personnage', ' Personnage '));
        this.attachButton(4, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      case 40:
        this.attachFaces(0, this.phase + 1, tr('swapou.titre.personnage', ' Personnage '));
        this.attachButton(4, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      case 41:
        this.attachFaces(1, this.phase + 1, tr('swapou.titre.adversaire', ' Adversaire '));
        this.attachButton(4, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      case 42: {
        let line = 0;
        this.attachTitle(tr('swapou.titre.difficulte', 'Difficulté'));
        this.attachButton(line++, tr('swapou.menu.enfantin', ' enfantin '), this.phase + 1, '');
        this.attachButton(line++, tr('swapou.menu.facile', ' facile '), this.phase + 1, '');
        this.attachButton(line++, tr('swapou.menu.moyen', ' moyen '), this.phase + 1, '');
        this.attachButton(line++, tr('swapou.menu.difficile', ' difficile '), this.phase + 1, '');
        this.attachButton(line++, tr('swapou.menu.sauvage', ' sauvage '), this.phase + 1, '');
        this.attachButton(line++, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
      }
      case 50:
        this.attachFaces(0, this.phase + 1, tr('swapou.titre.personnage', ' Personnage '));
        this.attachButton(4, tr('swapou.menu.retour', ' retour '), -1, '');
        break;
    }
  };

  Menu.prototype.onFaceSelect = function (gotoPhase, faceId) {
    SW.Data.players[this.wantedPlayer] = faceId;
    this.jump(gotoPhase);
  };
  Menu.prototype.onButtonSelect = function (gotoPhase, id) {
    this.selectedButton = id;
    this.jump(gotoPhase);
  };
  Menu.prototype.onHidden = function () {
    switch (this.phase) {
      case 31: SW.Data.essai = false; this.end(SW.Data.CHALLENGE); break;
      case 71:
        SW.Data.essai = true;
        this.end(SW.Data.CHALLENGE);
        this.onEnd = Manager.startEssai;
        break;
      case 41: break;
      case 42: break;
      case 43:
        SW.Data.difficulty = this.selectedButton;
        this.end(SW.Data.DUEL);
        break;
      case 51: this.end(SW.Data.HISTORY); break;
      case 60: this.end(SW.Data.CLASSIC); break;
    }
  };
  Menu.prototype.end = function (mode) {
    SW.Data.gameMode = mode;
    this.animPhase = 30;
    this.fruit.ds = 0;
    this.onEnd = null;
    switch (mode) {
      case SW.Data.CHALLENGE: this.onEnd = Manager.startChallenge; break;
      case SW.Data.DUEL: this.onEnd = Manager.startDuel; break;
      case SW.Data.HISTORY: this.onEnd = Manager.startHistoryMap; break;
      case SW.Data.CLASSIC: this.onEnd = Manager.startClassic; break;
    }
  };

  Menu.prototype.help = function (msg) { this.helpText = msg || ''; };
  Menu.prototype.hideHelp = function () { this.helpText = ''; };
  Menu.prototype.waitClick = function () { this.clicked = false; };
  Menu.prototype.netLock = function () {
    for (let i = 0; i < this.btList.length; i++) this.btList[i].lock();
    this.lock = true;
    this.netLocked = true;
  };
  Menu.prototype.netUnlock = function () {
    for (let i = 0; i < this.btList.length; i++) this.btList[i].unlock();
    this.lock = false;
    this.netLocked = false;
    A.playMusic(A.MUSIC_MENU);
  };

  Menu.prototype.attachVersus = function () {
    const pid1 = SW.Data.players[0];
    const pid2 = SW.Data.players[1];
    let p1bg, p2bg, p1Frame, p2Frame, p1Taunts, p2Taunts, vs;
    if (this.wins_flag === undefined) {
      vs = 1;
      p1Taunts = DATA.TAUNT_QUESTION[pid1];
      p2Taunts = DATA.TAUNT_ANSWER[pid2];
      p1Frame = 2; p2Frame = 2; // colère
      p1bg = 0; p2bg = 1;
    } else if (this.wins_flag) {
      p1Frame = 4; p2Frame = 5; // joie / mort
      p1Taunts = DATA.TAUNT_WINS[pid1];
      p2Taunts = DATA.TAUNT_LOOSE[pid2];
      vs = 3; p1bg = 3; p2bg = 1;
    } else {
      p1Frame = 5; p2Frame = 4;
      p1Taunts = DATA.TAUNT_LOOSE[pid1];
      p2Taunts = DATA.TAUNT_WINS[pid2];
      vs = 2; p1bg = 1; p2bg = 3;
    }
    this.versus = {
      pid1: pid1, pid2: pid2,
      f1: p1Frame, f2: p2Frame, bg1: p1bg, bg2: p2bg, vs: vs,
      t1: p1Taunts[random(p1Taunts.length)],
      t2: p2Taunts[random(p2Taunts.length)],
    };
  };
  Menu.prototype.showVersus = function (wins, fOnEnd) {
    this.wins_flag = wins;
    this.charsVisible = false;
    this.barVisible = false;
    this.animPhase = 40;
    this.onEnd = fOnEnd;
  };

  Menu.prototype.onClickDown = function () {
    // versus / logo : clic global
    if (this.animPhase === 1 || this.animPhase === 41) {
      if (this.animPhase === 1 && SW.visite) {
        if (this.lock) return;                    // pas encore prêt
        if (!SW.visite.surAutresModes(SW.mouse.x, SW.mouse.y)) { this.partir(); return; }
        A.play(A.MENU_CLICK);
      }
      this.clicked = true;
      return;
    }
    for (let i = 0; i < this.btList.length; i++) {
      const bt = this.btList[i];
      if (bt.hitTest && bt.hitTest(SW.mouse.x, SW.mouse.y)) {
        bt.release();
        return;
      }
    }
  };

  // Où le SWF pose ses images de menu, relevé sur la bibliothèque du .fla.
  //
  // Rien n'est centré : chaque dessin a son propre point d'ancrage. Les deux
  // personnages tiennent debout au bord de l'écran (Menu.as les amène à _x = 0
  // et _x = DOCWIDTH), et c'est l'ancrage qui les ramène DANS le cadre — les
  // dessiner centrés sur ces abscisses en coupait la moitié.
  const ANCRE_DIMITRI = { x: -2, y: 33 };
  const ANCRE_NATACHA = { x: -163, y: 2 };
  // Le gros fruit : les trois dessins font 285×439, mais la POMME (frame 1 du
  // clip menuFruit) est ancrée 42 px plus bas que son centre — sur le cœur du
  // fruit, feuilles exclues. La poire et l'orange, elles, sont centrées.
  const ANCRE_FRUIT = {
    menuPomme: { x: -142.5, y: -262.25 },
    menuPoire: { x: -142.5, y: -219.5 },
    menuOrange: { x: -142.5, y: -219.5 },
  };
  // bigShadow (forme #193) : une ellipse noire à 20 %.
  const OMBRE_RX = 116.85, OMBRE_RY = 24.15;

  Menu.prototype.draw = function (ctx) {
    if (SW.ecran.debout) SW.visite.dessinerPapier(ctx);
    else if (!SW.visite || SW.ecran.couche) SW.drawBg(ctx, 'bg');
    // (sinon le papier couvre déjà toute la fenêtre : visite.js, `peindre`)
    const f = this.fruit;
    // ombre + fruit
    if (f.visible && f.scale > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, f.alpha / 100));
      const sx = (f.scaleX || f.scale) / 100;
      const sy = (f.scaleY || f.scale) / 100;
      // Menu.as : l'ombre suit le fruit en x, se pose 200 px sous son ancrage
      // (à l'échelle en y) et prend son échelle.
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(f.curX, f.y + 200 * sy, OMBRE_RX * sx, OMBRE_RY * sy, 0, 0, Math.PI * 2);
      ctx.fill();
      const img = A.img(this.menuFruitImg);
      const a = ANCRE_FRUIT[this.menuFruitImg] || { x: -142.5, y: -219.5 };
      if (img) ctx.drawImage(img, f.curX + a.x * sx, f.curY + a.y * sy,
        img.naturalWidth * sx, img.naturalHeight * sy);
      ctx.restore();
    }
    // personnages
    if (this.charsVisible) {
      const dimi = A.img('fullDimitri');
      const nata = A.img('fullNatacha');
      const cs = this.charScale / 100;
      ctx.save();
      if (dimi) ctx.drawImage(dimi, this.leftCharX + ANCRE_DIMITRI.x * cs, ANCRE_DIMITRI.y * cs,
        dimi.naturalWidth * cs, dimi.naturalHeight * cs);
      if (nata) ctx.drawImage(nata, this.rightCharX + ANCRE_NATACHA.x * cs, ANCRE_NATACHA.y * cs,
        nata.naturalWidth * cs, nata.naturalHeight * cs);
      ctx.restore();
    }
    // titres : la plaque orange du SWF (forme #358), libellé blanc
    for (let i = 0; i < this.titles.length; i++) {
      const t = this.titles[i];
      const k = Math.min(1, t.frame / 8);
      ctx.save();
      ctx.globalAlpha = k;
      const img = A.img('menuTitre');
      if (img) ctx.drawImage(img, D.BUTTON_X - 98.95, D.TITLE_Y - 14.15, 197.95, 28.3);
      // Champ #359 du SWF : Impact 16, ivoire — pas la fonte des boutons. Un
      // titre traduit plus long que la plaque s'y resserre.
      U.text(ctx, t.text, D.BUTTON_X, D.TITLE_Y, { size: 16, color: '#ffe8b7', font: 'impact', maxW: 188 });
      ctx.restore();
    }
    // boutons (arrière puis avant pour l'orbite)
    for (let i = 0; i < this.btList.length; i++)
      if (this.btList[i].behind) this.btList[i].draw(ctx);
    for (let i = 0; i < this.btList.length; i++)
      if (!this.btList[i].behind) this.btList[i].draw(ctx);
    // Barre d'aide : dans le SWF ce n'est pas un encart, juste une ligne de
    // texte posée en haut de l'écran (helpBar en 350;20), champ #357 en
    // Impact 18. Le champ est déclaré blanc mais sort à l'écran en vert pâle —
    // c'est cette teinte-là qu'on reprend, pas celle du tag.
    // Le clip est en y = 20, mais son champ y est posé 15,4 px plus haut : les
    // lettres tombent donc au-dessus de cette ligne.
    if (this.barVisible && this.helpText)
      U.text(ctx, this.helpText, D.DOCWIDTH / 2, 17,
        { size: 18, color: '#b5c77e', font: 'impact', maxW: D.DOCWIDTH - 16 });
    // logo
    if (this.logoVisible || this.logoHide > 0) {
      ctx.save();
      const wob = 1 - Math.cos(this.wait / 5) * 0.03;
      let a = 1, s = wob;
      if (this.logoHide > 0) { a = this.logoHide / 12; s = wob + (1 - a) * 0.6; }
      ctx.globalAlpha = a;
      if (!dessinerLogoTraduit(ctx, D.DOCWIDTH / 2, D.DOCHEIGHT / 2, 0.95 * s))
        U.drawCentered(ctx, A.img('logo'), D.DOCWIDTH / 2, D.DOCHEIGHT / 2, 0.95 * s);
      ctx.restore();
      if (SW.visite) SW.visite.dessinerTitre(ctx, this);
    }
    // versus
    if (this.versus) this.drawVersus(ctx);
    // netBox (visible seulement une fois le menu en place, cf. Menu.as)
    if (this.netLocked && this.animPhase >= 16) {
      const img = A.img('netBox');
      if (img) U.drawCentered(ctx, img, D.DOCWIDTH / 2, D.DOCHEIGHT / 2, 1);
      U.text(ctx, tr('swapou.connexion', 'connexion...'), D.DOCWIDTH / 2, D.DOCHEIGHT / 2, { size: 15, color: '#5a3a10' });
    }
  };

  /* LE LOGO DANS UNE AUTRE LANGUE. logo.png porte, gravé sous « swapou », le
   * sous-titre « les légumes attaquent ! ». Quand le dictionnaire le traduit,
   * on pose à sa place le même logo SANS sous-titre (ui/logo-sans-sous-titre.png,
   * tiré de logo.png par scripts/swapou-logo-sans-sous-titre.js — chargé
   * seulement dans ce cas, cf. assets.js) et l'on écrit le sous-titre dans la
   * fonte et l'habit d'origine (U.lettrage, « vert »), en deux morceaux de part
   * et d'autre de la liane : là où étaient « les légumes » et « attaquent ! »,
   * sur la même ligne de base, inclinée comme elle de 1,3°. Sans traduction ou
   * sans l'image, le logo d'origine (faux : on n'a rien dessiné). */
  const LOGO_SOUS_TITRE = [
    { cle: 'swapou.logo.sousTitre1', x: 57, y: 130 },   // « les légumes »
    { cle: 'swapou.logo.sousTitre2', x: 357, y: 155 },  // « attaquent ! »
  ];
  const LOGO_PENTE = 1.3 * Math.PI / 180;
  function dessinerLogoTraduit(ctx, cx, cy, s) {
    const textes = LOGO_SOUS_TITRE.map(function (m) { return tr(m.cle, ''); });
    if (!textes[0] || !A.has || !A.has('logoSansSousTitre')) return false;
    const img = A.img('logoSansSousTitre');
    const lettres = textes.map(function (t) { return t ? U.lettrage(t, 'vert') : null; });
    if (!lettres[0]) return false;
    ctx.save();
    ctx.translate(cx - img.naturalWidth * s / 2, cy - img.naturalHeight * s / 2);
    ctx.scale(s, s);
    ctx.drawImage(img, 0, 0);
    for (let i = 0; i < LOGO_SOUS_TITRE.length; i++) {
      const l = lettres[i];
      if (!l) continue;
      ctx.save();
      ctx.translate(LOGO_SOUS_TITRE[i].x, LOGO_SOUS_TITRE[i].y);
      ctx.rotate(LOGO_PENTE);
      ctx.drawImage(l.canvas, -l.ox, -l.oy, l.w, l.h);
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  Menu.prototype.drawVersus = function (ctx) {
    const v = this.versus;
    ctx.save();
    if (this.versusHide > 0) ctx.globalAlpha = this.versusHide / 10;
    const cx = D.DOCWIDTH / 2, cy = D.DOCHEIGHT / 2;
    const box = A.img('versusBox');
    // bulle 1 (haut) : visage gauche + texte
    if (box) ctx.drawImage(box, cx - 184 + 40, cy - 150);
    drawVersusFace(ctx, v.pid1, v.f1, v.bg1, cx - 184 - 60, cy - 155, false);
    drawBubbleText(ctx, v.t1, cx - 184 + 40 + 184, cy - 100);
    // bulle 2 (bas) : texte + visage droit
    if (box) ctx.drawImage(box, cx - 184 - 40, cy + 50);
    drawVersusFace(ctx, v.pid2, v.f2, v.bg2, cx + 184 - 50, cy + 45, true);
    drawBubbleText(ctx, v.t2, cx - 184 - 40 + 184, cy + 100);
    // logo VS
    const vsImg = A.img('versus');
    let glow = 1;
    if (v.vs === 2) glow = 0.5;
    ctx.save();
    if (v.vs === 2) ctx.globalAlpha *= 0.8;
    U.drawCentered(ctx, vsImg, cx, cy - 10, 0.9);
    ctx.restore();
    if (v.vs === 3)
      U.text(ctx, tr('swapou.versus.gagne', 'GAGNÉ !'), cx, cy + 38, { size: 20, color: '#fff04a', stroke: '#7a3000', strokeWidth: 4 });
    else if (v.vs === 2)
      U.text(ctx, tr('swapou.versus.perdu', 'PERDU...'), cx, cy + 38, { size: 20, color: '#cfd8ff', stroke: '#20243a', strokeWidth: 4 });
    ctx.restore();
  };

  function drawVersusFace(ctx, pid, state, bg, x, y, flip) {
    const face = new U.Face(pid);
    face.stateId = state;
    face.bgId = bg;
    if (flip) face.flipped = true;
    face.draw(ctx, x, y, 110);
  }
  function drawBubbleText(ctx, txt, cx, cy) {
    const lines = U.wrapText(ctx, txt, 330, 'bold 13px Verdana,Arial,sans-serif');
    for (let i = 0; i < lines.length; i++)
      U.text(ctx, lines[i], cx, cy - (lines.length - 1) * 8 + i * 16, { size: 13, color: '#5a3a10' });
  }

  // ── HistoMap (HistoMap.as) ───────────────────────────────────────────────
  function HistoMap() {
    this.lock = true;
    this.zooming = true;
    this.scale = 0;
    this.target_scale = 100;
    this.dialog_pos = -1;
    this.movie = null;       // index de cinématique courant
    this.walking = false;
    this.walkFrom = null;
    this.walkTo = null;
    this.walkT = 0;
    this.altChar = null;     // { from, to, t, char } — poivre / wasabii en fuite
    this.dial = null;        // { left, txt, face, state, bg }
    this.brumeX = 0;

    // adversaire (HistoMap.as)
    let opponent;
    if (SW.Data.histoPhase === 0) opponent = 2;
    else if (SW.Data.histoPhase === 1) opponent = 1 - SW.Data.players[0];
    else if (SW.Data.histoPhase === 6) opponent = 6;
    else opponent = SW.Data.histoPhase + 1;
    SW.Data.players[1] = opponent;

    this.heroEtape = this.startEtape();
    this.nextDialog();
  }
  HistoMap.prototype.destroy = function () {};

  HistoMap.prototype.startEtape = function () {
    switch (SW.Data.histoPhase) {
      case 0: return 0;
      case 1:
      case 2: return 1;
      default: return SW.Data.histoPhase - 1;
    }
  };
  HistoMap.prototype.endEtape = function () {
    switch (SW.Data.histoPhase) {
      case 0:
      case 1: return 1;
      default: return SW.Data.histoPhase;
    }
  };

  HistoMap.prototype.nextDialog = function () {
    this.dialog_pos++;
    // disparition de wasabii en phase 6 (hack d'origine)
    if (this.dialog_pos === 6 && SW.Data.histoPhase === 6) this.altChar = null;
    const d = DATA.SCENARIO[SW.Data.histoPhase][this.dialog_pos];
    if (d === undefined) return false;
    if (d.walk === 'scenario') {
      this.walking = true;
      this.walkFrom = this.heroEtape;
      this.walkTo = this.endEtape();
      this.walkT = 0;
      this.lock = true;
      return true;
    }
    if (d.walk === 'poivre') {
      this.altChar = { from: 1, to: 2, t: 0, char: 3 };
      return this.nextDialog();
    }
    if (d.walk === 'wasabii') {
      this.altChar = { from: 5, to: 6, t: 0, char: 6 };
      return this.nextDialog();
    }
    if (d.stop) {
      A.stopMusic();
      return this.nextDialog();
    }
    if (d.loop) {
      A.playMusic(d.loop);
      return this.nextDialog();
    }
    if (d.movie !== undefined) {
      this.movie = d.movie;
      this.sucreT = 0;
      return this.nextDialog();
    }
    if (d.txt === undefined) return this.nextDialog();
    this.display(d.left, d.txt, d.face, d.state, d.bg);
    return true;
  };

  HistoMap.prototype.display = function (left, txt, face, state, bg) {
    let pname = E.CHAR_NAMES[SW.Data.players[0]];
    pname = pname.substr(0, pname.length - 1);
    txt = txt.split('$#').join(pname);
    pname = E.CHAR_NAMES[1 - SW.Data.players[0]];
    pname = pname.substr(0, pname.length - 1);
    txt = txt.split('$*').join(pname);
    switch (face) {
      case -1: face = SW.Data.players[0]; left = true; break;
      case -2: face = 1 - SW.Data.players[0]; break;
      case -3: face = SW.Data.players[1]; break;
    }
    this.dial = { left: left, txt: txt, face: face, state: state, bg: bg };
  };

  HistoMap.prototype.onClickDown = function () {
    if (this.lock) return;
    if (!this.nextDialog()) {
      this.zooming = true;
      this.target_scale = 0;
    }
  };

  HistoMap.prototype.main = function (tmod) {
    this.brumeX += tmod * 0.3;
    if (this.movie != null && DATA.CIN_SCENES[this.movie] === 'SUCRE') this.sucreT = (this.sucreT || 0) + tmod;
    if (this.zooming) {
      let s = this.scale + (this.target_scale - this.scale) * Math.pow(0.3, 1 / tmod);
      if (Math.abs(this.scale - this.target_scale) < 2) {
        s = this.target_scale;
        this.zooming = false;
        this.lock = false;
        if (s === 0) {
          if (SW.Data.histoPhase === 7) {
            Manager.startMenu();
            return;
          }
          Manager.startDuel();
          return;
        }
      }
      this.scale = s;
      return;
    }
    if (this.walking) {
      this.walkT += tmod / 80;
      if (this.walkT >= 1) {
        this.walkT = 1;
        this.heroEtape = this.walkTo;
        this.walking = false;
        this.lock = false;
        this.nextDialog();
      }
    }
    if (this.altChar) {
      this.altChar.t = Math.min(1, this.altChar.t + tmod / 100);
    }
  };

  function etapePos(i) {
    const p = DATA.MAP_ETAPES[Math.max(0, Math.min(DATA.MAP_ETAPES.length - 1, i))];
    return { x: p[0], y: p[1] };
  }

  HistoMap.prototype.draw = function (ctx) {
    SW.drawBg(ctx, 'bg');
    if (this.scale <= 0) return;
    const s = this.scale / 100;
    const mapImg = A.img('worldMap');

    // ── carte (à gauche quand une cinématique est affichée) ──
    const showCin = this.movie != null;
    const mapCx = showCin ? 160 : D.DOCWIDTH / 2;
    const mapCy = 165;
    ctx.save();
    ctx.translate(mapCx, mapCy);
    ctx.scale(s, s);
    if (mapImg) ctx.drawImage(mapImg, -mapImg.naturalWidth / 2, -mapImg.naturalHeight / 2);
    const ox = -138.5, oy = -143.5;
    // étapes parcourues
    for (let i = 1; i <= this.startEtape(); i++) {
      const p = etapePos(i);
      ctx.fillStyle = '#d8262a';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ox + p.x, oy + p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // perso en fuite (poivre / wasabii)
    if (this.altChar) {
      const a = etapePos(this.altChar.from), b = etapePos(this.altChar.to);
      const x = a.x + (b.x - a.x) * this.altChar.t;
      const y = a.y + (b.y - a.y) * this.altChar.t;
      U.drawFaceMedallion(ctx, this.altChar.char, ox + x, oy + y, 9, {});
    }
    // héros
    {
      let hx, hy;
      if (this.walking) {
        const a = etapePos(this.walkFrom), b = etapePos(this.walkTo);
        const wob = Math.sin(this.walkT * 30) * 1.5;
        hx = a.x + (b.x - a.x) * this.walkT;
        hy = a.y + (b.y - a.y) * this.walkT + wob;
      } else {
        const p = etapePos(this.heroEtape);
        hx = p.x; hy = p.y;
      }
      U.drawFaceMedallion(ctx, SW.Data.players[0], ox + hx, oy + hy, 11, {});
    }
    ctx.restore();

    // ── cinématique (panneau droit) ──
    if (showCin) {
      const frameImg = A.img('historyAnimBox');
      const cx = 520, cy = 165;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      const sceneName = DATA.CIN_SCENES[this.movie] || 'scene1';
      // La planche de bois (historyAnimBox, 276×287) est OPAQUE : posée
      // après la scène, elle la cachait entièrement — toutes les cinématiques
      // de l'histoire étaient des planches vides. Elle se pose donc d'abord,
      // et la scène (240×240) par-dessus, dans son encadrement.
      if (frameImg) ctx.drawImage(frameImg, -frameImg.naturalWidth / 2, -frameImg.naturalHeight / 2);
      else {
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#6a4520';
        ctx.strokeRect(-124, -124, 248, 248);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(-120, -120, 240, 240);
      ctx.clip();
      if (sceneName === 'TEMPLE') {
        const t = A.img('scene6_temple'), b = A.img('scene6_brume'), p = A.img('scene6_poteau');
        ctx.fillStyle = '#3a1020';
        ctx.fillRect(-120, -120, 240, 240);
        if (t) U.drawCentered(ctx, t, 0, 0, 240 / Math.max(t.naturalWidth, t.naturalHeight));
        if (b) {
          ctx.globalAlpha = 0.5;
          const bx = (this.brumeX % 360) - 180;
          U.drawCentered(ctx, b, bx, 40, 1);
          U.drawCentered(ctx, b, bx + 360, 40, 1);
          ctx.globalAlpha = 1;
        }
        if (p) U.drawCentered(ctx, p, -80, 30, 1);
      } else if (sceneName === 'SUCRE') {
        this.drawSucre(ctx);
      } else {
        const img = A.img(sceneName);
        if (img) ctx.drawImage(img, -120, -120, 240, 240);
      }
      ctx.restore();
      ctx.restore();
    }

    // ── bandeau de dialogue ──
    if (this.dial && !this.walking) {
      const chat = A.img('historyChat');
      const by = D.DOCHEIGHT - 130;
      ctx.save();
      if (chat) ctx.drawImage(chat, (D.DOCWIDTH - 640) / 2, by, 640, 122);
      else {
        U.roundRect(ctx, 30, by, D.DOCWIDTH - 60, 122, 10);
        ctx.fillStyle = '#7a5527';
        ctx.fill();
      }
      const d = this.dial;
      let textX = D.DOCWIDTH / 2, textW = 520;
      if (d.left === true) {
        drawDialFace(ctx, d, 52, by + 8);
        textX = D.DOCWIDTH / 2 + 55;
        textW = 450;
      } else if (d.left === false) {
        drawDialFace(ctx, d, D.DOCWIDTH - 160, by + 8);
        textX = D.DOCWIDTH / 2 - 55;
        textW = 450;
      }
      const lines = U.wrapText(ctx, d.txt, textW, 'bold 14px Verdana,Arial,sans-serif');
      for (let i = 0; i < lines.length; i++)
        U.text(ctx, lines[i], textX, by + 61 - (lines.length - 1) * 9 + i * 18,
          { size: 14, color: '#ffe9b0', stroke: '#4a2a08', strokeWidth: 3 });
      if (!this.lock && Math.floor(Date.now() / 500) % 2 === 0)
        U.text(ctx, '▼', D.DOCWIDTH / 2 + 295, by + 105, { size: 12, color: '#ffe9b0' });
      ctx.restore();
    }
  };

  function drawDialFace(ctx, d, x, y) {
    if (d.face > 6) {
      // visage mystérieux (frame 9 du MC d'origine) : masque sombre
      ctx.save();
      U.roundRect(ctx, x, y, 106, 106, 6);
      const g = ctx.createRadialGradient(x + 53, y + 40, 8, x + 53, y + 53, 70);
      g.addColorStop(0, '#3a4a52');
      g.addColorStop(1, '#0c1014');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = '#cfe8e0';
      ctx.beginPath(); // deux yeux en amande
      ctx.ellipse(x + 36, y + 48, 13, 5, -0.35, 0, Math.PI * 2);
      ctx.ellipse(x + 70, y + 48, 13, 5, 0.35, 0, Math.PI * 2);
      ctx.fill();
      const ft = A.img('faceTop');
      if (ft) ctx.drawImage(ft, x - 10, y - 11, 127, 130);
      ctx.restore();
      return;
    }
    const face = new U.Face(d.face);
    face.stateId = d.state;
    face.bgId = d.bg;
    face.draw(ctx, x, y, 106);
  }

  // LE SUCRE QUI TOMBE À LA MER (cinématique 9). Le .fla l'animait dans le
  // clip ; ici, sur la falaise de la scène 8 : le tas de sucre (les grains
  // blancs du sommet) glisse, bascule dans le vide et s'abîme dans la mer
  // en bas à droite, dans une gerbe d'écume. `sucreT` court depuis l'arrivée
  // sur cette cinématique (HistoMap.main).
  HistoMap.prototype.drawSucre = function (ctx) {
    const img = A.img('scene8');
    if (img) ctx.drawImage(img, -120, -120, 240, 240);
    const t = Math.min(1, (this.sucreT || 0) / 90);     // ~2,2 s à 40 images
    // La falaise : les grains peints du sommet disparaissent sous un peu de
    // pelouse dès que le tas se met en route.
    if (t > 0.05) {
      ctx.fillStyle = '#6fbf3a';
      ctx.beginPath();
      ctx.ellipse(70, -12, 40, 7, -0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    // Le tas : au repos sur le sommet, puis une parabole vers la mer.
    const tas = (x, y, r) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6d8';
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7, d = r * (0.3 + (i % 3) * 0.2);
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.5 - 1, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    if (t < 0.75) {
      const k = t / 0.75;
      const x = 70 + 60 * k;
      const y = -14 + 130 * k * k;
      tas(x, y, 22 - 6 * k);
    } else {
      // L'écume : des arcs qui s'ouvrent puis s'effacent.
      const k = (t - 0.75) / 0.25;
      ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(128, 112, 10 + 24 * k + i * 8, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,' + (1 - k) * 0.9 + ')';
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.arc(104 + i * 8, 112 - 18 * k - (i % 2) * 10 * k, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // ── GameOver (GameOver.as) ───────────────────────────────────────────────
  function GameOver(mode) {
    this.mode = mode;
    this.lock = false;
    this.win_flag = false;
    this.lock_time = SW.visite ? 1.5 : 2;
    this.boxX = D.DOCWIDTH / 2 + D.CHALLENGE_X;
    this.boxY = D.DOCHEIGHT / 2 + 40;
    this.frame = 1; // 1 texte, 2 connexion, 3 win/lose, 4 perso débloqué
    this.text = '';
    this.titemText = null;
    this.unlockedChar = null;
  }
  GameOver.prototype.connecting = function () { this.frame = 2; };
  GameOver.prototype.netLock = function () { this.lock = true; };
  GameOver.prototype.netUnlock = function () { this.lock = false; };
  GameOver.prototype.wins = function (cond) {
    this.boxX = D.DOCWIDTH / 2;
    this.win_flag = cond;
    this.frame = 3;
  };
  GameOver.prototype.unlockCharacter = function (cid) {
    this.wins(true);
    this.frame = 4;
    this.unlockedChar = cid;
  };
  GameOver.prototype.winTitem = function (n) {
    // L'invité n'a pas d'inventaire : rien ne lui est remis, on ne le lui
    // annonce donc pas (le panneau d'inscription dira ce qu'un compte garde).
    if (n === 0 || SW.invite()) return;
    this.titemText = tr.n('swapou.titemGagne', n, {
      one: 'Vous avez gagné un nouveau titem Frutiparc !',
      other: 'Vous avez gagné {n} nouveaux titems Frutiparc !',
    });
  };
  GameOver.prototype.setText = function (txt) {
    this.frame = 1;
    this.text = txt;
  };
  GameOver.prototype.scoreSaved = function (score, oldScore, oldRank, newRank, note) {
    this.netUnlock();
    // Une partie jouée avec l'analyse (l'« IA ») n'est classée nulle part :
    // le serveur le dit, et l'écran de fin le répète — sans rang, sans record
    // battu, juste le score.
    if (note) {
      this.setText(DATA.TXT_VOTRE_SCORE(score) + '\n' + note + '\n');
      return;
    }
    let text = DATA.TXT_VOTRE_SCORE(score) + '\n';
    if (score > oldScore && (oldRank > 0 || Manager.client.isWhite()))
      text += DATA.TXT_SCORE_BATTU + '\n';
    if (newRank < oldRank && oldRank > 0)
      text += DATA.TXT_PLACE_GAGNEES(oldRank - newRank) + '\n';
    if (Manager.client.isWhite())
      text += DATA.TXT_VOTRE_RECORD(Math.max(score, oldScore)) + '\n';
    else if (newRank > 0)
      text += DATA.TXT_VOTRE_PLACE(newRank) + '\n';
    else
      text += DATA.TXT_VOTRE_RECORD(Math.max(score, oldScore)) + '\n';
    this.setText(text);
  };
  GameOver.prototype.onClickDown = function () {
    if (this.lock || this.lock_time > 0) return;
    /*
     * LE MODE INVITÉ : la boîte de fin a dit le score, le joueur clique pour
     * continuer — c'est là, une fois par partie, que se pose le panneau
     * « Tu veux enregistrer tes scores ? Inscris-toi ! » (/js/invite.js).
     * Le retour au menu attend qu'il se ferme (« Rejouer »). Challenge, essai
     * et Classique seulement : ce sont les parties à score (`scoreInvite`,
     * posé par Manager.gameOver) ; le Duel et le Pot au feu n'en ont pas.
     */
    if (this.scoreInvite != null && !this.inviteVu && window.FPInvite) {
      this.inviteVu = true;
      const me = this;
      // (le panneau choisit lui-même entre `libelle` et `libelleEn`)
      const ouvert = window.FPInvite.finDePartie({
        score: String(this.scoreInvite), libelle: 'Ton score', libelleEn: 'Your score',
        // La place au classement des records : le mode Challenge seul s'y compare.
        points: SW.Data.gameMode === SW.Data.CHALLENGE ? this.scoreInvite : null,
        note: SW.visite ? SW.visite.noterScore(this.scoreInvite) : '',
        auto: !!SW.visite,
        // « Rejouer » relance une partie aussitôt ; le menu est à côté.
        surRejouer: function () { if (Manager.mode === me) Manager.rejouer(); },
        autre: tr('swapou.visite.autresModes', 'autres modes'),
        surAutre: function () { if (Manager.mode === me) Manager.startMenu(); },
      });
      if (ouvert) return;
    }
    Manager.endGame(this.win_flag);
  };
  GameOver.prototype.main = function (tmod, deltaT) {
    this.lock_time -= deltaT;
    this.mode.main(tmod, deltaT);
    // Le visiteur n'a pas à toucher pour lire sa place : le panneau s'ouvre de
    // lui-même, une fois la chute des fruits passée.
    if (SW.visite && this.scoreInvite != null && !this.inviteVu) this.onClickDown();
  };
  GameOver.prototype.destroy = function () {
    this.mode.destroy();
  };
  GameOver.prototype.draw = function (ctx) {
    this.mode.draw(ctx);
    if (SW.visite && this.scoreInvite != null) return;   // le panneau du visiteur dit tout
    const box = A.img('box');
    const bw = 316, bh = 296;
    let by = this.boxY;
    if (this.titemText) by -= 30;
    ctx.save();
    if (box) ctx.drawImage(box, this.boxX - bw / 2, by - bh / 2);
    else {
      U.roundRect(ctx, this.boxX - bw / 2, by - bh / 2, bw, bh, 16);
      ctx.fillStyle = '#a8762f';
      ctx.fill();
    }
    if (this.frame === 2) {
      U.text(ctx, tr('swapou.connexion', 'connexion...'), this.boxX, by, { size: 16, color: '#fff3d8', stroke: '#5a3a10', strokeWidth: 3 });
    } else if (this.frame === 3) {
      const img = A.img(this.win_flag ? 'endingWin' : 'endingLose');
      if (!dessinerFinTraduite(ctx, this.win_flag, this.boxX, by - 40, 0.9)) {
        if (img) U.drawCentered(ctx, img, this.boxX, by - 40, 0.9);
        else U.text(ctx, this.win_flag ? tr('swapou.versus.gagne', 'GAGNÉ !') : tr('swapou.versus.perdu', 'PERDU...'), this.boxX, by - 40,
          { size: 26, color: '#fff04a', stroke: '#5a3a10', strokeWidth: 4 });
      }
    } else if (this.frame === 4) {
      const img = A.img('endingWin');
      if (!dessinerFinTraduite(ctx, true, this.boxX, by - 90, 0.75) && img)
        U.drawCentered(ctx, img, this.boxX, by - 90, 0.75);
      const face = new U.Face(this.unlockedChar);
      face.stateId = 4; // joie
      face.bgId = 3;
      face.draw(ctx, this.boxX - 55, by - 55, 110);
      U.text(ctx, tr('swapou.persoDebloque', 'Nouveau personnage débloqué !'), this.boxX, by + 85,
        { size: 14, color: '#fff3d8', stroke: '#5a3a10', strokeWidth: 3, maxW: 290 });
    } else {
      const lines = [];
      this.text.split('\n').forEach(function (l) {
        if (l) U.wrapText(ctx, l, 260, 'bold 14px Verdana,Arial,sans-serif').forEach(function (x) { lines.push(x); });
      });
      for (let i = 0; i < lines.length; i++)
        U.text(ctx, lines[i], this.boxX, by - (lines.length - 1) * 11 + i * 22,
          { size: 14, color: '#fff3d8', stroke: '#5a3a10', strokeWidth: 3 });
    }
    if (this.lock_time <= 0 && !this.lock)
      U.text(ctx, tr('swapou.cliquerPourContinuer', '— cliquez pour continuer —'), this.boxX, by + bh / 2 - 24,
        { size: 11, color: '#ffe9b0', stroke: '#5a3a10', strokeWidth: 2 });
    if (this.titemText) {
      const ty = by + bh / 2 + 26;
      U.roundRect(ctx, this.boxX - 170, ty - 22, 340, 44, 10);
      ctx.fillStyle = 'rgba(60,40,10,0.85)';
      ctx.fill();
      const lines = U.wrapText(ctx, this.titemText, 320, 'bold 12px Verdana,Arial,sans-serif');
      for (let i = 0; i < lines.length; i++)
        U.text(ctx, lines[i], this.boxX, ty - (lines.length - 1) * 7 + i * 14,
          { size: 12, color: '#ffe06a' });
    }
    ctx.restore();
  };

  /* « victoire! » et « perdu! » sont gravés dans endingWin.png et
   * endingLose.png. Quand le dictionnaire les traduit, on les écrit dans la
   * même lettre (U.lettrage, « or »), centrés là où l'image se posait et à la
   * même échelle ; sinon, l'image d'origine (faux). */
  function dessinerFinTraduite(ctx, gagne, cx, cy, s) {
    const texte = gagne ? tr('swapou.fin.victoire', '') : tr('swapou.fin.perdu', '');
    const l = texte ? U.lettrage(texte, 'or') : null;
    if (!l) return false;
    U.drawLettrage(ctx, l, cx, cy, s);
    return true;
  }

  // ── Manager (Manager.as) ─────────────────────────────────────────────────
  const Manager = {
    mode: null,
    start_menu: true,
    client: null,
    init: function (sid) {
      A.enableSoundMusic(true, true);
      this.client = new SW.Client();
      this.client.sid = sid || '';
      this.start_menu = true;
      this.startMenu();
      this.start_menu = false;
      this.mode.netLock();
      const me = this;
      this.client.serviceConnect(function () { me.connected(); });
    },
    main: function (tmod, deltaT) {
      if (this.mode) this.mode.main(tmod, deltaT);
    },
    draw: function (ctx) {
      if (this.mode && this.mode.draw) this.mode.draw(ctx);
    },
    startChallenge: function () {
      // FD : le mode Challenge est rationné (2 parties/jour + pass boutique).
      // On réserve la partie auprès du serveur AVANT de démarrer — même modèle
      // que l'AS2 d'origine (startGame attendait le serveur). Refus → on reste
      // au menu (déverrouillé) et un panneau explique. Panne réseau → on joue
      // (fail-open : le portillon au save protège le classement).
      var sid = (Manager.client && Manager.client.sid) || '';
      if (!sid) { Manager.started(); return; }
      if (Manager.mode && Manager.mode.netLock) Manager.mode.netLock();
      var body = new URLSearchParams();
      body.set('sid', sid);
      body.set('game', 'swapou2');
      // En même temps que la réservation : la graine de la partie (cf.
      // SW.tirage, game.js). Sans elle, la partie ne serait pas classée : le
      // jeu insiste (Client.demanderPartie), et le dit si ça traîne.
      var graine = Manager.attendreGraine(false);
      fetch('/do/fdclaim', { method: 'POST', body: body })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          if (/(^|&)ok=1(&|$)/.test(t)) { graine.then(function () { Manager.started(); }); return; }
          // Refus : le menu reste VERROUILLÉ sous le panneau. Déverrouillé,
          // il relançait la réservation à chaque image (animPhase 31 rappelle
          // onEnd tant que rien ne le retient) : le panneau, à peine fermé,
          // se rouvrait. « Fermer » ramène à l'écran principal du jeu.
          SW.showFdRefus(t);
        })
        .catch(function () { graine.then(function () { Manager.started(); }); });
    },
    // La graine, demandée au serveur — et, si elle tarde, le menu le dit.
    attendreGraine: function (essai) {
      var c = Manager.client;
      if (!c || !c.demanderPartie) return Promise.resolve(null);
      var menu = Manager.mode;
      var mot = setTimeout(function () {
        if (Manager.mode === menu && menu && menu.help) menu.help(tr('swapou.connexionServeur', 'Connexion au serveur…'));
      }, 1500);
      return c.demanderPartie(essai).then(function (p) {
        clearTimeout(mot);
        if (Manager.mode === menu && menu && menu.hideHelp) menu.hideHelp();
        return p;
      });
    },
    // LE MODE ESSAI : la partie de Challenge, sans réserver de FD (rien
    // n'est classé). Elle prend pourtant une graine du serveur, marquée
    // « essai » : la partie se vérifie à la fin, et ses combos ne comptent
    // qu'ainsi.
    startEssai: function () {
      SW.Data.essai = true;
      if (Manager.client) Manager.client.partie = null;
      var sid = (Manager.client && Manager.client.sid) || '';
      if (!sid || Manager.client.standalone) { Manager.started(); return; }
      if (Manager.mode && Manager.mode.netLock) Manager.mode.netLock();
      Manager.attendreGraine(true).then(function () { Manager.started(); });
    },
    startDuel: function () {
      Manager.mode.destroy();
      Manager.client.direEnPartie(true);
      Manager.mode = new SW.Duel();
    },
    startHistoryMap: function () {
      Manager.mode.destroy();
      Manager.client.direEnPartie(true);
      Manager.mode = new HistoMap();
    },
    startClassic: function () {
      Manager.mode.destroy();
      Manager.client.direEnPartie(true);
      Manager.mode = new SW.Classic();
    },
    startMenu: function () {
      if (Manager.mode) Manager.mode.destroy();
      if (Manager.client) Manager.client.direEnPartie(false);
      SW.Data.histoPhase = 0;
      SW.Data.essai = false;
      Manager.mode = new Menu();
    },
    // Une autre partie, tout de suite : même mode, même personnage.
    rejouer: function () {
      if (SW.Data.gameMode === SW.Data.CLASSIC) Manager.startClassic();
      else Manager.started();
    },
    started: function () {
      Manager.mode.destroy();
      Manager.client.direEnPartie(true);
      Manager.mode = new SW.Challenge();
    },
    connected: function () {
      if (Manager.mode && Manager.mode.netUnlock) Manager.mode.netUnlock();
    },
    endGame: function (wins) {
      if (SW.Data.gameMode === SW.Data.HISTORY) {
        if (wins) {
          Manager.client.unlockCharacter(SW.Data.players[1]);
          SW.Data.histoPhase++;
          Manager.startHistoryMap();
        } else {
          const m = new Menu();
          m.showVersus(false, Manager.startMenu);
          Manager.mode.destroy();
          Manager.mode = m;
        }
        return;
      }
      Manager.startMenu();
    },
    gameOver: function (score) {
      const wins = (score !== 0);
      const g = new GameOver(Manager.mode);
      Manager.mode = g;
      // L'invité verra son score au panneau d'inscription (GameOver.onClickDown).
      if (SW.invite() && (SW.Data.gameMode === SW.Data.CHALLENGE || SW.Data.gameMode === SW.Data.CLASSIC))
        g.scoreInvite = score;
      switch (SW.Data.gameMode) {
        case SW.Data.CLASSIC: {
          // Comme le SWF d'origine : le mode classique n'alimente AUCUN
          // classement (swapou2_classic est le bucket du mode Challenge,
          // cf. Client.as:doEndGame → saveScore mode 0). Seul le record
          // personnel $classic_record est conservé sur la fruticard.
          const oldScore = Manager.client.saveClassicScore(score);
          g.scoreSaved(score, oldScore, 0, 0);
          break;
        }
        case SW.Data.CHALLENGE:
          // Essai : pas de classement, pas de record. La partie part au
          // serveur pour être vérifiée : ses combos (et leurs pictos) ne
          // comptent qu'une fois rejouée.
          if (SW.Data.essai) {
            Manager.client.direEnPartie(false);
            g.connecting();
            g.netLock();
            Manager.client.rendreEssai(score, function (j) {
              g.scoreSaved(score, 0, 0, 0, j && j.verifiee
                ? tr('swapou.essaiVerifie', 'Partie d\'essai : score non classé.\nSes combos sont comptés.')
                : tr('swapou.essaiNonClasse', 'Partie d\'essai : score non classé.'));
            });
            break;
          }
          g.connecting();
          g.netLock();
          Manager.client.doEndGame(score);
          break;
        case SW.Data.DUEL:
          g.wins(wins);
          break;
        case SW.Data.HISTORY: {
          const pid = SW.Data.players[1];
          if (wins && !SW.Data.chars[pid]) g.unlockCharacter(pid);
          else g.wins(wins);
          break;
        }
      }
      return g;
    },
    scoreSaved: function (score, oldScore, oldRank, newRank, note) {
      if (Manager.mode && Manager.mode.scoreSaved)
        Manager.mode.scoreSaved(score, oldScore, oldRank, newRank, note);
    },
  };
  SW.Manager = Manager;
  SW.Menu = Menu;
  SW.HistoMap = HistoMap;
  SW.GameOver = GameOver;

  // ── Boucle + entrées ─────────────────────────────────────────────────────
  SW.escDown = false;
  SW.canvasScale = 1; // résolution de rendu (devicePixelRatio × échelle CSS)
  SW.setCanvasScale = function (k) { SW.canvasScale = k; };
  SW.boot = function (canvas, sid) {
    const ctx = canvas.getContext('2d');
    Manager.init(sid);
    let last = performance.now();
    function frame(now) {
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.1) dt = 0.1;
      const tmod = dt * 40;
      SW.tmod = tmod;
      SW.deltaT = dt;
      try {
        Manager.main(tmod, dt);
        if (SW.visite) SW.visite.peindre(ctx, tmod);
        else {
          const k = SW.canvasScale;
          ctx.setTransform(k, 0, 0, k, 0, 0);
          ctx.clearRect(0, 0, D.DOCWIDTH, D.DOCHEIGHT);
          Manager.draw(ctx);
        }
      } catch (e) {
        console.error(e);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };

  // Les seuils du doigt (SW.TOUCHER, game.js) sont en coordonnées logiques —
  // une case fait 35 px. Au-delà de GLISSE, le glissé est une direction
  // d'échange ; en deçà de TAPE, c'est un appui bref, qui vise ou valide
  // (cf. « VISER PUIS VALIDER », game.js).
  SW.handleMouseMove = function (x, y) {
    SW.mouse.x = x;
    SW.mouse.y = y;
    const e = SW.ecran;
    SW.mouse.outside = (x < e.x || y < e.y || x > e.x + e.w || y > e.y + e.h);
    // En tactile, on déduit la direction dominante du glissé depuis le point
    // d'appui. La case de départ reste figée (sx,sy) : viser puis glisser.
    // L'écart se mesure par axe ; `loin` retient le plus grand atteint, et
    // c'est lui qui distingue l'appui bref, l'hésitation et le glissé annulé.
    const g = SW.swipe;
    if (SW.mouse.touching && g.active) {
      const ddx = x - g.sx, ddy = y - g.sy;
      const ecart = Math.max(Math.abs(ddx), Math.abs(ddy));
      if (ecart > g.loin) g.loin = ecart;
      if (ecart >= SW.TOUCHER.GLISSE) {
        if (Math.abs(ddx) >= Math.abs(ddy)) { g.dx = ddx > 0 ? 1 : -1; g.dy = 0; }
        else { g.dx = 0; g.dy = ddy > 0 ? 1 : -1; }
      } else { g.dx = 0; g.dy = 0; }   // revenu près de l'appui : plus de direction
    } else if (!SW.mouse.touching) {
      g.dx = 0; g.dy = 0;   // souris : jamais de direction héritée
      SW.desarmer();        // ni de visée laissée par le doigt — le clic joue
    }
  };
  // action au point courant (clic souris ou relâcher tactile)
  function dispatchPress() {
    const mode = Manager.mode;
    if (!mode) return;
    // bouton pause tactile (modes de jeu uniquement)
    if (mode.pause) {
      const r = SW.pauseBtnRect;
      const x = SW.mouse.x, y = SW.mouse.y;
      if ((x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || mode.pause.flag) {
        mode.pause.want = true;
        return;
      }
    }
    // Un appui que le plateau n'a pas lu (SW.pickPair) — une icône, le bouton
    // de l'IA, un tour verrouillé, un menu — n'a rien visé : la visée tombe.
    SW.viseeLue = false;
    if (mode.onClickDown) mode.onClickDown();
    if (!SW.viseeLue) SW.desarmer();
  }
  SW.handleMouseDown = function (x, y) {
    // souris : pas de balayage, on garde le ciblage par quadrant historique.
    SW.swipe.active = false; SW.swipe.dx = 0; SW.swipe.dy = 0;
    SW.handleMouseMove(x, y);
    A.unlock();
    dispatchPress();
  };
  // tactile : l'appui fige la case de départ et montre le sélecteur de paire,
  // le glissé choisit la direction du voisin. Le relâcher lit le geste
  // (SW.geste) : un glissé franc échange, un appui bref vise — ou valide la
  // paire déjà visée.
  SW.toucheVue = false;   // un doigt s'est posé : l'option du doigt a un sens (menu)
  SW.handleTouchStart = function (x, y) {
    SW.toucheVue = true;
    SW.mouse.touching = true;
    const g = SW.swipe;
    g.active = true; g.sx = x; g.sy = y; g.dx = 0; g.dy = 0; g.loin = 0;
    SW.handleMouseMove(x, y);
    A.unlock();
  };
  SW.handleTouchEnd = function (x, y) {
    SW.handleMouseMove(x, y);   // fige la direction finale du balayage
    dispatchPress();            // onClickDown lit le geste via SW.pickPair
    SW.mouse.touching = false;
    SW.mouse.outside = true;    // pas de survol persistant après le relâcher
    SW.swipe.active = false;    // après le dispatch : laisse pickPair lire la direction
  };
  // Le système reprend le doigt (geste du bord, appel, notification) : rien
  // n'est joué, et rien ne reste visé.
  SW.handleTouchCancel = function () {
    SW.mouse.touching = false;
    SW.mouse.outside = true;
    SW.swipe.active = false; SW.swipe.dx = 0; SW.swipe.dy = 0;
    SW.desarmer();
  };
  // L'appareil sait-il toucher ? L'option du doigt n'apparaît qu'alors : à
  // la souris seule, elle ne voudrait rien dire.
  SW.tactilePossible = function () {
    if (SW.toucheVue) return true;
    try {
      if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
      return typeof window !== 'undefined' && 'ontouchstart' in window;
    } catch (e) { return false; }
  };
  SW.setEsc = function (down) { SW.escDown = down; };

  // LA PAUSE QUAND LA FENÊTRE PASSE DERRIÈRE. Le jeu vit dans une fenêtre du
  // bureau (ou un onglet) : quand le joueur clique le chat à côté, change de
  // fenêtre ou d'application, la partie ne doit pas filer sans lui — le Duel
  // décompte son temps de réflexion, l'IA joue. index.html appelle ceci sur
  // `blur` et sur `visibilitychange` (page cachée). Tous les modes de Swapou
  // sont solo (Challenge, essai, Classique, Duel et Histoire contre l'IA) :
  // seule compte la présence d'une `pause` — les menus, la carte de
  // l'histoire et l'écran de fin n'en ont pas, et continuent. Pas de reprise
  // au retour : on reprend comme d'une pause d'Échap, par Échap ou le bouton.
  SW.pauseAuto = function () {
    // L'Échap tenu au départ lâchera dans une autre fenêtre : on l'oublie.
    SW.escDown = false;
    const mode = Manager.mode;
    if (!mode || !mode.pause || !mode.pause.forcer) return false;
    return mode.pause.forcer();
  };

  // ── Pop-in « Plus de FD » — reproduction de la popin NATIVE Frutiparc ──
  // Même rendu que l'overlay du popup de jeu (game-popup.html) : bordure noire
  // + liseré gris, coins arrondis, ombre portée, icône + titre, bouton
  // /fb/bouton_popin.png (Verdana bold #660000). Un seul bouton « Fermer » :
  // le joueur retourne au menu (Classique/Duel/Pot au feu restent libres).
  // (les textes du panneau viennent du dictionnaire : on les échappe)
  function echapperHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  SW.showFdRefus = function (lvText) {
    if (document.getElementById('fd-overlay')) return;
    var wrap = document.createElement('div');
    wrap.id = 'fd-overlay';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.30)';
    wrap.innerHTML =
      '<div style="background:#fff;border:1px solid #000;border-radius:12px;padding:0;box-shadow:0 7px 8px rgba(0,0,0,.5);max-width:378px;width:calc(100% - 14px)">' +
        '<div style="border:2px solid #ccc;border-radius:11px;padding:13px 16px 16px;font-family:Verdana,Arial,sans-serif;color:#000">' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">' +
            '<img src="/fb/icone_popin.png" alt="" width="19" height="24" style="display:block">' +
            '<b style="font-size:15px">Challenge</b>' +
          '</div>' +
          '<p style="font-family:Verdana,Arial,sans-serif;font-size:14px;line-height:1.5;margin:0 0 20px">' +
            echapperHtml(tr('swapou.fdEpuise', 'Nom d\u2019un Pamplefrousse ! Tu as \u00e9puis\u00e9 ton quota de parties Challenge pour aujourd\u2019hui ! Retente ta chance demain ou ach\u00e8te un pass en boutique !')) + '</p>' +
          '<div style="text-align:center">' +
            '<button id="fd-later" style="width:124px;height:30px;border:0;padding:0 0 2px;background:url(/fb/bouton_popin.png) no-repeat center/100% 100%;font-family:Verdana,Arial,sans-serif;font-weight:bold;font-size:13px;color:#660000;cursor:pointer">' +
            echapperHtml(tr('commun.fermer', 'Fermer')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    var bt = document.getElementById('fd-later');
    bt.onmousedown = function () { bt.style.transform = 'translateY(1px)'; };
    bt.onmouseup = function () { bt.style.transform = ''; };
    var ferme = false;
    function fermer(e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      if (ferme) return;
      ferme = true;
      wrap.remove();
      // Retour à l'écran principal : un menu neuf (l'ancien avait déjà
      // replié son décor pour lancer la partie).
      if (Manager.mode instanceof Menu) Manager.startMenu();
    }
    bt.onclick = fermer;
    // Au doigt : index.html écoute touchstart/touchend sur la FENÊTRE et les
    // neutralise (preventDefault) — le « click » du bouton ne venait jamais,
    // et le toucher partait au menu dessous. Le panneau garde ses touchers.
    bt.addEventListener('touchend', fermer);
    ['touchstart', 'touchmove', 'touchend'].forEach(function (n) {
      wrap.addEventListener(n, function (e) { e.stopPropagation(); });
    });
  };
})();

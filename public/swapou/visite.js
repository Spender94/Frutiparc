/*
 * Swapou 2 — LA PAGE D'UN VISITEUR (mode invité, /js/invite.js).
 *
 * Quelqu'un arrive d'une publicité, sur son téléphone tenu debout, sans compte
 * et sans connaître le jeu. Le Swapou d'époque est une scène de 700 × 480 : on
 * la lui montrait couchée sur le côté, et il traversait quatre menus avant le
 * premier fruit. Ce fichier lui ouvre le jeu autrement — sans toucher aux
 * règles, ni à rien de ce que voit un membre :
 *
 *   · DEBOUT. Le terrain est à l'endroit et prend toute la largeur (les fruits
 *     sont plus gros qu'avant). Le score passe au-dessus, le personnage, la
 *     jauge et le pouvoir au-dessous, sous le pouce ;
 *   · EN UNE TOUCHE. Le titre porte « jouer » (un Challenge avec Dimitri) et
 *     « autres modes » (le menu d'origine, entier) ;
 *   · LES PREMIERS PAS. Le sélecteur du jeu montre un coup à jouer jusqu'à la
 *     première explosion, puis deux phrases disent la suite ;
 *   · LES RECORDS (/js/vitrine.js) sont accrochés au décor : une cloison de
 *     bois à droite de la scène, ou le bandeau du haut.
 *
 * TOUT EST DESSINÉ AVEC LES PIÈCES D'ORIGINE : la planche de dialogue
 * (historyChat), le parchemin et ses rouleaux de cuivre et les encoches en
 * étoile du panneau gauche, le bambou et les lames du panneau droit, les
 * plaques des boutons. Ce qui n'existait pas détouré l'est ici, au démarrage
 * (cf. « Les pièces »).
 *
 * Le Duel, le Pot au feu et sa carte ont besoin de la largeur : sur un
 * téléphone debout, eux seuls restent couchés, avec leur « Tournez votre
 * téléphone » (index.html).
 *
 * Le terrain garde ses coordonnées de toujours ; on ne change que la fenêtre
 * ouverte dessus (SW.ecran, cf. game.js). index.html appelle `disposer` à
 * chaque changement de taille ; le jeu appelle le reste quand SW.visite existe.
 */
'use strict';

(function () {
  if (!SW.invite()) return;
  const U = SW.U, A = SW.A, D = SW.D, E = SW.E;
  const tr = U.tr;

  // Le milieu du terrain (douze colonnes de 35 à partir de x = 182), et la
  // largeur ouverte dessus : le terrain et l'arête de bois de chaque panneau.
  const MILIEU = 392, LARGEUR_JEU = 440;

  // ── Les pièces ────────────────────────────────────────────────────────────
  // Détourées une fois, des images d'origine : le parchemin du score, et une
  // encoche d'étoile du bambou.
  let parchemin = null, encoche = null;
  function toile(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function preparerPieces() {
    const lp = A.img('leftPanel'), etoile = A.img('powerStar');
    parchemin = toile(122, 65);
    let g = parchemin.getContext('2d');
    // La silhouette : la feuille, les deux tubes, leurs quatre bagues.
    g.fillRect(12, 7.5, 97, 47.5);
    g.fillRect(1.5, 5, 13, 54);
    g.fillRect(101, 5, 13.5, 54);
    [1, 109].forEach(function (x) {
      [[0.5, 8], [54.5, 8.5]].forEach(function (y) {
        g.beginPath();
        g.ellipse(x + 6.2, y[0] + y[1] / 2, 7.2, y[1] / 2, 0, 0, Math.PI * 2);
        g.fill();
      });
    });
    g.globalCompositeOperation = 'source-in';
    g.drawImage(lp, -8, -6);
    encoche = toile(26, 26);
    g = encoche.getContext('2d');
    g.drawImage(etoile, 1.5, 1.2, 23, 23.6);
    g.globalCompositeOperation = 'source-in';
    g.drawImage(lp, -132, -241);
    // Le même parchemin habille les listes de la page (visite.css).
    try { document.documentElement.style.setProperty('--parchemin', 'url(' + parchemin.toDataURL() + ')'); } catch (e) { /* sans lui, un aplat */ }
  }

  // Une image étirée par le milieu : les coins gardent leur taille.
  function neuf(ctx, img, x, y, w, h, g, d, hh, b) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const X = [0, g, iw - d, iw], Y = [0, hh, ih - b, ih], U2 = [x, x + g, x + w - d, x + w], V = [y, y + hh, y + h - b, y + h];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const l = X[i + 1] - X[i], t = Y[j + 1] - Y[j];
      // Un recouvrement d'un cheveu : pas de couture entre les morceaux.
      if (l > 0 && t > 0) ctx.drawImage(img, X[i], Y[j], l, t, U2[i], V[j], U2[i + 1] - U2[i] + 0.4, V[j + 1] - V[j] + 0.4);
    }
  }

  // ── L'écran ───────────────────────────────────────────────────────────────
  const visite = SW.visite = { surGenre: null };
  let plan = null;            // la place des panneaux, quand l'écran est debout
  let vue = null;             // la fenêtre affichée, qui glisse vers SW.ecran
  let genreVu = null;

  // Ce que montre le jeu : 'titre', 'menu', 'jeu', ou 'couche' (il lui faut la
  // scène en largeur).
  function genre() {
    let m = SW.Manager && SW.Manager.mode;
    if (!m) return 'titre';
    if (m instanceof SW.GameOver) m = m.mode;
    if (m instanceof SW.Challenge) return 'jeu';
    if (!(m instanceof SW.Menu) || m.versus || m.animPhase >= 40) return 'couche';
    return m.animPhase <= 1 || m.depart ? 'titre' : 'menu';
  }
  visite.enPartie = function () { return !!(SW.Manager.mode && SW.Manager.mode.pause); };

  const BANDEAU = 100;        // la hauteur des records au-dessus du menu, en pixels CSS
  // Le bouton pause, de bois et à la taille d'un doigt, sur les lames de droite.
  // Au Duel, il y a là le visage de l'adversaire : le bouton reste petit.
  const PAUSE = { x: 654, y: 6, w: 42, h: 42 }, PAUSE_DUEL = { x: 667, y: 3, w: 30, h: 30 };
  // La place que prend, en bas du titre, le bandeau de mesure (/js/mesure.js).
  visite.pied = 0;

  /*
   * La fenêtre à ouvrir sur la scène, pour une page de w × h pixels CSS :
   *   { ecran, vitrine } — `vitrine` : où poser les records (FPVitrine.poser) ;
   *   null — la scène d'origine, couchée (index.html la fait pivoter).
   */
  visite.disposer = function (w, h) {
    const g = genreVu = genre();
    const records = FPVitrine.pret();
    SW.pauseBtnRect = g === 'jeu' ? PAUSE : PAUSE_DUEL;
    if (h > w) return g === 'couche' ? null : debout(w, h, g, records);
    plan = null;
    // En largeur : la scène, et à sa droite une cloison pour les records. Le
    // jeu ne lui cède jamais plus d'un quart de sa taille.
    // Au titre, elle se tient au-dessus du bandeau de mesure, qui cacherait
    // « jouer ».
    const H = g === 'titre' ? h - visite.pied : h;
    const s0 = Math.min(w / 700, H / 480);
    const s = Math.min(H / 480, (w - 226) / 700, w / 880);
    if (!records || h < 260 || s < s0 * 0.76) {
      const l = w / s0, t = h / s0;
      return { ecran: { x: 350 - l / 2, y: 240 - H / s0 / 2, w: l, h: t, debout: false, mur: 0 }, vitrine: null };
    }
    const l = w / s, t = h / s;
    const ecran = { x: 0, y: 240 - H / s / 2, w: l, h: t, debout: false, mur: l - 700 };
    // Sur un écran très large, la cloison s'arrête et l'ensemble se centre.
    if (ecran.mur > 360) { ecran.mur = 360; ecran.x = -(l - 1060) / 2; }
    return { ecran: ecran,
      vitrine: { forme: 'cote', x: (700 - ecran.x) * s, y: -ecran.y * s, l: ecran.mur * s, t: 480 * s } };
  };

  function debout(w, h, g, records) {
    if (g === 'jeu') {
      let l = LARGEUR_JEU, t = l * h / w;
      if (t < 480 + 150) { t = 630; l = t * w / h; }      // un écran trapu : le terrain rapetisse un peu
      const reste = t - 480;
      const haut = Math.max(74, Math.min(128, reste * 0.4)), bas = reste - haut;
      const x0 = MILIEU - l / 2, s = w / l;
      const kp = Math.min(1.3, (haut - 8) / 65);
      plan = {
        x: x0, l: l, haut: haut, bas: bas,
        score: { x: x0 + 8, y: -haut + (haut - 65 * kp) / 2 - 1, k: kp },
        visage: Math.min(150, bas - 22),
      };
      // Le visage à gauche ; à sa droite le bambou, à hauteur de son front, et
      // le pouvoir dessous.
      plan.hautVisage = 480 + (bas - plan.visage) / 2 + 1;
      plan.jauge = plan.hautVisage + Math.max(16, plan.visage * 0.2);
      plan.etoile = 14 + plan.visage + 26;
      plan.pas = Math.min(44, (l - plan.etoile - 36) / 5);
      SW.pauseBtnRect = { x: x0 + l - 52, y: -haut + (haut - 48) / 2 - 1, w: 46, h: 46 };
      const gauche = plan.score.x + 122 * kp + 8;
      return { ecran: { x: x0, y: -haut, w: l, h: t, debout: true },
        vitrine: records && SW.Data.gameMode === SW.Data.CHALLENGE ? { forme: 'rival', x: (gauche - x0) * s, y: 0,
          l: (SW.pauseBtnRect.x - 6 - gauche) * s, t: (haut - 6) * s } : null };
    }
    plan = null;
    const l = g === 'titre' ? 600 : LARGEUR_JEU, s = w / l, t = h / s;
    const tete = (records ? BANDEAU : 0) / s;
    const ecran = { x: 350 - l / 2, y: 0, w: l, h: t, debout: true, tete: tete };
    if (g === 'titre') {
      // De haut en bas : les records, les deux héros et le logo, « jouer » et
      // « autres modes », la place du bandeau de mesure.
      const pied = (visite.pied + 14) / s, libre = t - tete - pied - 640;
      ecran.y = 15 - tete - Math.max(0, libre) * 0.45;
      const bas = ecran.y + t - pied;
      plan = { autres: { x: 350, y: Math.min(bas - 34, 640), k: 1.55 } };
      plan.jouer = { x: 350, y: plan.autres.y - 92, k: 2.5 };
    } else ecran.y = Math.min(270 - t / 2, 78 - tete);
    return { ecran: ecran, vitrine: records ? { forme: 'bande', x: 0, y: 0, l: w, t: BANDEAU } : null };
  }

  /*
   * UN TÉLÉPHONE MODESTE. Quand les images de la partie tombent sous trente-
   * trois par seconde, on dessine un cran moins fin (index.html lit `qualite`) :
   * un jeu fluide et un peu moins net vaut mieux que l'inverse.
   */
  visite.qualite = 1;
  let images = 0, duree = 0;
  function surveiller() {
    if (genreVu !== 'jeu' || visite.qualite < 0.6) return;
    images++; duree += SW.deltaT;
    if (images < 90) return;
    const lent = duree / images > 0.03;
    images = duree = 0;
    if (!lent) return;
    visite.qualite *= 0.8;
    if (visite.surGenre) visite.surGenre();
  }

  // Une image du jeu. En largeur, la scène garde son cadre de 700 × 480 : ce
  // qui en sort (un fruit qui tombe, un panneau qui glisse) reste caché.
  visite.peindre = function (ctx, tmod) {
    if (genre() !== genreVu && visite.surGenre) visite.surGenre();
    surveiller();
    const e = SW.ecran;
    if (!e.w || e.couche) {
      const k = SW.canvasScale;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, D.DOCWIDTH, D.DOCHEIGHT);
      SW.Manager.draw(ctx);
      vue = null;
      return;
    }
    // Du titre à la partie, la fenêtre se resserre en un quart de seconde.
    if (!vue || vue.debout !== e.debout || !e.debout) vue = { x: e.x, y: e.y, w: e.w, debout: e.debout };
    else {
      const p = 1 - Math.pow(0.68, tmod);
      ['x', 'y', 'w'].forEach(function (c) { vue[c] = Math.abs(e[c] - vue[c]) < 0.4 ? e[c] : vue[c] + (e[c] - vue[c]) * p; });
    }
    const k = ctx.canvas.width / vue.w;
    ctx.setTransform(k, 0, 0, k, -vue.x * k, -vue.y * k);
    if (e.debout) { SW.Manager.draw(ctx); return; }
    dessinerPapier(ctx);
    dessinerCloison(ctx, e);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, D.DOCWIDTH, D.DOCHEIGHT); ctx.clip();
    SW.Manager.draw(ctx);
    ctx.restore();
  };

  // Le papier peint du jeu (bg.jpg, 105 × 480), agrandi à la hauteur de l'écran.
  function dessinerPapier(ctx) {
    const e = SW.ecran, img = A.img('bg');
    if (!img || !img.naturalWidth) { ctx.fillStyle = '#7da33c'; ctx.fillRect(e.x - 200, e.y, e.w + 400, e.h); return; }
    const l = img.naturalWidth * e.h / 480;
    for (let x = e.x - Math.ceil(200 / l) * l; x < e.x + e.w + 200; x += l) ctx.drawImage(img, x, e.y - 1, l + 0.5, e.h + 2);
  }
  visite.dessinerPapier = function (ctx) {
    dessinerPapier(ctx);
    if (FPVitrine.pret() && SW.ecran.tete) planche(ctx, SW.ecran.y - 30, 30 + SW.ecran.tete);
  };

  // La cloison des records : les lames du panneau droit se poursuivent.
  function dessinerCloison(ctx, e) {
    if (!e.mur) return;
    const rp = A.img('rightPanel'), f = A.img('feuilles'), fin = 700 + e.mur;
    ctx.save();
    ctx.beginPath(); ctx.rect(699, 0, e.mur + 1, 480); ctx.clip();
    for (let x = 699; x < fin; x += 58) ctx.drawImage(rp, 63, 0, 29, 480, x, 0, 58.5, 480);
    ctx.fillStyle = 'rgba(70,30,5,0.16)';
    ctx.fillRect(699, 0, 5, 480);
    if (f) {
      ctx.drawImage(f, 703, 268);
      ctx.save();
      ctx.translate(fin - 3, 0); ctx.scale(-1, 1);
      ctx.drawImage(f, 0, -8);
      ctx.restore();
    }
    ctx.restore();
    // Sur un écran très large, elle s'arrête avant le bord : l'arête et l'ombre
    // du panneau droit, retournées.
    if (fin < e.x + e.w - 2) {
      ctx.save();
      ctx.translate(fin + 5, 0); ctx.scale(-1, 1);
      ctx.drawImage(rp, 0, 0, 14, 480, 0, 0, 14, 480);
      ctx.restore();
    }
  }

  // ── Debout : les deux panneaux ────────────────────────────────────────────
  // Une planche en travers de l'écran, taillée dans celle des dialogues.
  function planche(ctx, y, h) {
    const e = SW.ecran, img = A.img('historyChat');
    if (img && img.naturalWidth) neuf(ctx, img, e.x - 90, y, e.w + 180, h + 8, 20, 20, 16, 24);
  }
  visite.dessinerPause = function (ctx) {
    const r = SW.pauseBtnRect, img = A.img('levelBox');
    const k = Math.min(1, r.w / 42);
    ctx.save();
    ctx.translate(r.x, r.y); ctx.scale(k, k);
    if (img) neuf(ctx, img, 0, 0, r.w / k, r.h / k + 4, 12, 12, 10, 16);
    const x = r.w / k / 2, y = r.h / k / 2 - 11;
    ctx.fillStyle = '#5a2f10';
    ctx.fillRect(x - 8, y + 1.5, 6, 18); ctx.fillRect(x + 3, y + 1.5, 6, 18);
    ctx.fillStyle = '#ffe8b7';
    ctx.fillRect(x - 8.5, y, 6, 18); ctx.fillRect(x + 2.5, y, 6, 18);
    ctx.restore();
  };
  visite.posEtoile = function (i) {
    return { x: plan.x + plan.etoile + (i - 1) * plan.pas, y: plan.jauge };
  };
  visite.posCombo = function () {
    return { x: plan.x + plan.l - 66, y: 480 + Math.max(plan.bas / 2, plan.bas - 74) };
  };

  visite.dessinerFond = function (ctx) {
    const c = SW.Data.gameMode === SW.Data.CLASSIC ? 'Classic' : '';
    SW.drawBg(ctx, 'bg' + c);
    const lp = A.img('leftPanel' + c), rp = A.img('rightPanel' + c);
    if (lp) ctx.drawImage(lp, 0, 0);
    if (rp) ctx.drawImage(rp, D.DOCWIDTH - rp.naturalWidth, 0);
  };

  visite.dessinerPanneaux = function (ctx, interf) {
    const p = plan, joueur = interf.pl[0], classique = !joueur.face.visible, t = interf.entree();
    // En haut : le score sur son parchemin.
    ctx.save();
    ctx.translate(0, -t * p.haut);
    planche(ctx, -p.haut - 30, p.haut + 30);
    ctx.translate(p.score.x, p.score.y);
    ctx.scale(p.score.k, p.score.k);
    ctx.drawImage(parchemin, 0, 0);
    ctx.translate(-8, -6);
    SW.dessinerScore(ctx, interf.viewScore, 68.4, 9.15, 1.6143, '#aa724b');
    U.text(ctx, 'pts', 61.7, 56.25, { size: 12, color: '#b37851', font: 'cipher', align: 'left', baseline: 'alphabetic' });
    ctx.restore();

    // En bas : le personnage, la jauge couchée, le pouvoir à portée de pouce.
    ctx.save();
    ctx.translate(0, t * p.bas);
    planche(ctx, 479, p.bas + 40);
    if (classique) {
      const m = interf.game, img = A.img('levelBox');
      if (img) ctx.drawImage(img, MILIEU - 80, 480 + p.bas / 2 - 34, 160, 69);
      U.text(ctx, tr('swapou.niveau', 'Niveau {n}', { n: m.level }), MILIEU, 480 + p.bas / 2 - 3, { size: 20, color: '#ffe8b7', font: 'impact' });
      ctx.restore();
      return;
    }
    bambou(ctx, p.x + p.etoile - 34, p.jauge);
    for (let i = 1; i <= D.MAX_POWER; i++) {
      const q = visite.posEtoile(i);
      ctx.drawImage(encoche, q.x - 14.5, q.y - 14.5, 29, 29);
    }
    const cout = E.DEFENSE_STARS[SW.Data.players[0]], ic = interf.defenseIcon;
    const libre = p.hautVisage + p.visage - p.jauge - 14;    // sous le bambou
    ic.x = visite.posEtoile(cout).x + 18;
    ic.echelle = Math.max(1.05, Math.min(2, (libre - 8) / 36));
    ic.y = p.jauge + 17 + Math.min(libre / 2, 17.5 * ic.echelle + 8);
    joueur.face.draw(ctx, p.x + 14, p.hautVisage, p.visage);
    const f = A.img('feuilles');
    if (f) {
      ctx.drawImage(f, 0, 140, 42, 58, p.x + p.visage - 2, p.hautVisage + p.visage - 47, 42, 58);
      ctx.save();
      ctx.translate(p.x + p.l + 2, 480 + p.bas - 60); ctx.scale(-1.1, 1.1);
      ctx.drawImage(f, 0, 140, 42, 58, 0, 0, 42, 58);
      ctx.restore();
    }
    // Le pouvoir s'éteint tant que les étoiles manquent, et luit dès qu'il est
    // prêt : sur le bois, rien d'autre ne le dit.
    const pret = joueur.power >= cout && !interf.lock;
    if (pret) {
      const v = 0.5 + 0.5 * Math.sin(Date.now() / 180), r = 34 * ic.echelle;
      const h = ctx.createRadialGradient(ic.x, ic.y, 4, ic.x, ic.y, r);
      h.addColorStop(0, 'rgba(255,240,120,' + (0.55 + 0.35 * v) + ')'); h.addColorStop(1, 'rgba(255,220,60,0)');
      ctx.fillStyle = h; ctx.fillRect(ic.x - r, ic.y - r, 2 * r, 2 * r);
    }
    ctx.globalAlpha = joueur.power >= cout ? 1 : 0.6;
    ic.draw(ctx);
    ctx.restore();
  };
  // Le bambou du panneau droit, couché, de x au bord de l'écran.
  function bambou(ctx, x, y) {
    const rp = A.img('rightPanel');
    if (!rp || !rp.naturalWidth) return;
    ctx.save();
    ctx.fillStyle = 'rgba(70,30,5,0.28)';
    ctx.fillRect(x, y + 12, 400, 8);
    ctx.translate(x, y); ctx.rotate(-Math.PI / 2);
    ctx.drawImage(rp, 13, 14, 28, 290, -15.5, 0, 31, 340);
    ctx.restore();
  }

  visite.dessinerReprise = function (ctx, x, y) {
    U.text(ctx, SW.tactilePossible() ? tr('swapou.visite.reprendre', 'Touche l’écran pour reprendre') : tr('swapou.visite.reprendreClic', 'Clique pour reprendre'),
      x, y + 44, { size: 15, color: '#fff3d8', stroke: '#5a3a10', strokeWidth: 3 });
  };

  // LE MEILLEUR SCORE DU VISITEUR, gardé sur l'appareil : revenir battre le
  // sien est plus à portée que battre le top 10. Le Challenge seulement.
  const CLE_MEILLEUR = 'swapou2_meilleur';
  visite.noterScore = function (score) {
    if (SW.Data.gameMode !== SW.Data.CHALLENGE) return '';
    let avant = 0;
    try {
      avant = Number(localStorage.getItem(CLE_MEILLEUR)) || 0;
      if (score > avant) localStorage.setItem(CLE_MEILLEUR, String(score));
    } catch (e) { return ''; }
    if (!avant) return '';
    return score > avant ? tr('swapou.visite.recordPerso', 'Tu bats ton record !')
      : tr('swapou.visite.meilleur', 'Ton meilleur : {n}', { n: avant.toLocaleString(window.FPI18n && FPI18n.langue === 'en' ? 'en-GB' : 'fr-FR') });
  };

  // ── Le titre ──────────────────────────────────────────────────────────────
  // Les plaques du menu, posées droites et à la taille d'un pouce.
  const rien = function () {};
  function plaque(cle, fr, lien) {
    const b = new U.RotatorButton({ help: rien, hideHelp: rien, onButtonSelect: rien }, 0, tr(cle, fr), lien);
    b.x = 0; b.y = -20; b.cpt = Math.PI * 2; b.visible = b.stable = true; b.behind = false;
    return b;
  }
  let btJouer = null, btAutres = null, pouls = 0;
  function placesTitre() {
    return plan && plan.jouer ? plan : { jouer: { x: 350, y: 392, k: 1.75 }, autres: { x: 350, y: 451, k: 1.05 } };
  }
  visite.dessinerTitre = function (ctx, menu) {
    if (!btJouer) {
      btJouer = plaque('swapou.menu.jouer', ' jouer ', 0);
      btAutres = plaque('swapou.visite.autresModes', 'autres modes', -1);
    }
    // « jouer » passe au doré toutes les deux secondes, comme sous la souris.
    pouls += SW.tmod;
    if (pouls > 80) { pouls = 0; btJouer.frame = 1.01; }
    btJouer.isOver = false;
    btJouer.move(SW.tmod);
    const q = placesTitre();
    [[btAutres, q.autres], [btJouer, q.jouer]].forEach(function (b) {
      ctx.save();
      ctx.globalAlpha = menu.logoHide > 0 ? menu.logoHide / 12 : 1;
      b[0].alpha = ctx.globalAlpha;
      ctx.translate(b[1].x, b[1].y);
      ctx.scale(b[1].k, b[1].k);
      b[0].draw(ctx);
      ctx.restore();
    });
  };
  visite.surAutresModes = function (x, y) {
    const a = placesTitre().autres;
    return Math.abs(x - a.x) <= 90 * a.k && y >= a.y - 22 * a.k;
  };

  // ── Les premiers pas ──────────────────────────────────────────────────────
  const CLE_GUIDE = 'swapou2_premiers_pas';
  const guide = { fini: false, coups: -1, paire: null, montre: null, partie: null, t: 0, alpha: 0, texte: null, montee: 0, pouvoir: 0 };
  try { guide.fini = localStorage.getItem(CLE_GUIDE) === '1'; } catch (e) { /* on guide */ }

  // Le coup qui réunit le plus de fruits pareils, au besoin le plus central.
  function chercherCoup(level) {
    const f = level.getFruits(), W = level.width, H = level.height;
    const lire = (x, y, p) => {
      if (p && x === p.x && y === p.y) { x += p.dx; y += p.dy; }
      else if (p && x === p.x + p.dx && y === p.y + p.dy) { x = p.x; y = p.y; }
      const c = f[x] && f[x][y];
      return c && !c.armure ? c.t : null;
    };
    const groupe = (x, y, p) => {
      const t = lire(x, y, p), vus = {}, pile = [[x, y]];
      let n = 0;
      if (t == null) return 0;
      while (pile.length) {
        const q = pile.pop(), cle = q[0] + ',' + q[1];
        if (vus[cle] || q[0] < 0 || q[1] < 0 || q[0] >= W || q[1] >= H || lire(q[0], q[1], p) !== t) continue;
        vus[cle] = 1; n++;
        pile.push([q[0] + 1, q[1]], [q[0] - 1, q[1]], [q[0], q[1] + 1], [q[0], q[1] - 1]);
      }
      return n;
    };
    let mieux = null, note = 0;
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) [[1, 0], [0, 1]].forEach(function (d) {
      const f1 = f[x][y], f2 = f[x + d[0]] && f[x + d[0]][y + d[1]];
      if (!f1 || !f2 || !f1.canSwap() || !f2.canSwap() || f1.t === f2.t) return;
      const p = { x: x, y: y, dx: d[0], dy: d[1], f1: f1, f2: f2 };
      const n = Math.max(groupe(x, y, p), groupe(x + d[0], y + d[1], p));
      const v = n >= level.min_combo ? n + (d[0] ? 0.5 : 0) - Math.abs(x - W / 2) * 0.05 : 0;
      if (v > note) { note = v; mieux = p; }
    });
    return mieux;
  }

  // Appelé à chaque image de la partie : la paire à montrer, s'il y en a une.
  // `vise` : le joueur en vise déjà une, la phrase seule reste.
  visite.conseil = function (m, tmod, vise) {
    guide.montre = null;
    if (guide.fini || SW.Data.gameMode !== SW.Data.CHALLENGE) { guide.texte = null; return null; }
    if (guide.partie !== m) { guide.partie = m; guide.coups = -1; guide.montee = 0; }
    const coups = m.journal.length, debut = m.player.score === 0 || coups < 2;
    const joueur = m.interf.pl[0], cout = E.DEFENSE_STARS[SW.Data.players[0]];
    // Le temps d'hésitation : il repart à chaque coup, et sous le doigt.
    if (guide.coups !== coups || m.lock || SW.mouse.touching) { guide.coups = coups; guide.paire = null; guide.t = 0; }
    else guide.t += tmod;
    guide.texte = null;
    if (debut) {
      guide.texte = [SW.tactilePossible() ? tr('swapou.visite.pas1', 'Glisse ce fruit vers son voisin :')
        : tr('swapou.visite.pas1Clic', 'Clique pour échanger deux voisins :'), tr('swapou.visite.pas1b', '3 pareils qui se touchent, ça explose !')];
    } else if (guide.montee < 240) {               // six secondes
      guide.montee += tmod;
      guide.texte = [tr('swapou.visite.pas2', 'À chaque coup, une ligne monte.'), tr('swapou.visite.pas2b', 'Vise les gros groupes !')];
    } else if (joueur.power >= cout && guide.pouvoir < 240) {
      guide.pouvoir += tmod;
      guide.texte = [tr('swapou.visite.pas3', 'Une étoile : ton pouvoir est prêt !'), tr('swapou.visite.pas3b', 'Touche le petit parchemin.')];
    } else if (guide.pouvoir > 0) {
      guide.fini = true;
      try { localStorage.setItem(CLE_GUIDE, '1'); } catch (e) { /* on guidera encore */ }
    }
    // Un coup montré d'emblée, puis à qui hésite plus de six secondes.
    if (vise || m.lock || SW.mouse.touching || (!debut && guide.t < 240)) return null;
    if (!guide.paire) guide.paire = chercherCoup(m.player.level);
    return (guide.montre = guide.paire);
  };

  visite.dessinerConseil = function (ctx, m) {
    const actif = guide.texte && SW.Manager.mode === m && !m.pause.flag;
    guide.alpha = Math.max(0, Math.min(1, guide.alpha + (actif ? 0.1 : -0.12) * SW.tmod));
    if (actif) guide.vu = guide.texte;
    if (guide.alpha > 0 && guide.vu) {
      const boite = A.img('versusBox');
      ctx.save();
      ctx.globalAlpha = guide.alpha;
      ctx.translate(MILIEU, 146 - (1 - guide.alpha) * 14);
      if (boite) ctx.drawImage(boite, -188, -42, 376, 84);
      guide.vu.forEach(function (l, i) {
        U.text(ctx, l, 0, -13 + i * 24, { size: 16, color: i ? '#ffe06a' : '#fff3d8', stroke: '#5a3a10', strokeWidth: 3 });
      });
      ctx.restore();
    }
    // La flèche de bois du Duel, qui va d'un fruit à l'autre.
    const p = guide.montre;
    if (!p || m.lock || m.pause.flag || SW.Manager.mode !== m) return;
    const g = m.player.animator.getInfos(), fl = A.img('arrow');
    if (!fl || !fl.naturalWidth) return;
    const c = (guide.t % 44) / 44, a = Math.min(1, c / 0.6), k = a * a * (3 - 2 * a);
    ctx.save();
    ctx.globalAlpha = c < 0.75 ? 1 : 1 - (c - 0.75) / 0.25;
    ctx.translate(g.px + (p.x + 0.5 + p.dx * k) * g.sx, g.py + (p.y + 0.5 + p.dy * k) * g.sy);
    if (p.dy) ctx.rotate(Math.PI / 2);
    ctx.drawImage(fl, -25, -18, 50, 36.4);
    ctx.restore();
  };

  // Les pièces se taillent une fois les images là (index.html, avant le démarrage).
  visite.preparer = preparerPieces;
})();

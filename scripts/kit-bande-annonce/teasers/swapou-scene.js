/*
 * Teaser Swapou — LA SCÈNE (côté page de studio).
 *
 * « Comment sauverais-tu la partie ? » L'histoire, en sept temps (vertical
 * 1080 × 1920, 60 images par seconde) :
 *
 *   1. L'OUVERTURE (≈ 1,3 s). Le plateau est déjà haut. Dimitri joue un
 *      coup, une ligne monte : cette fois, des colonnes touchent le plafond.
 *      Les fruits du haut TREMBLENT (le tremblement du jeu, grossi), le cadre
 *      rougit, et Dimitri — en « facecam », en bas à gauche — prend peur.
 *   2. LA QUESTION (≈ 2,3 s). « Comment sauverais-tu la partie ? », compte à
 *      rebours 3 · 2 · 1. Le curseur hésite — et passe, sans s'arrêter, sur
 *      un coup qui sauvait tout (pour l'œil attentif : « il était LÀ ! »).
 *   3. LE COUP. « Il tente le gros combo… » : le curseur file sur la paire,
 *      la caméra s'y resserre, clic.
 *   4. LA CASCADE. Les phases s'enchaînent, le compteur grimpe, Dimitri
 *      sourit : on y croit.
 *   5. « …SAUF UNE COLONNE. » Le jeu va faire monter la ligne suivante : on
 *      le RETIENT (Challenge.turnDone est mis en attente), la musique se
 *      tait, la caméra va sur la colonne restée pleine, cerclée de rouge,
 *      dont le haut tremble.
 *   6. « PERDU. » On rend la main au jeu : la ligne ne peut plus monter, la
 *      partie est perdue, le plateau saute fruit par fruit (l'animation de
 *      fin du jeu), Dimitri est vaincu.
 *   7. LA LEÇON, puis le CARTON. « N coups sauvaient la partie. Toi, tu
 *      aurais fait mieux. » — « Prouve-le », sur Frutiparc. Le compte N est
 *      VRAI : chaque coup de la position a été joué dans le vrai jeu (voir
 *      teasers/swapou.js).
 *
 * La partie est VRAIE : la graine du serveur et le journal des coups de l'IA
 * du jeu (analyse.js), rejoués par le pilote de revoir.js — celui de la page
 * d'admin « Revoir une partie ». Seul le TEMPS est monté : accéléré,
 * suspendu, ralenti ; et une fois, retenu (l'étape 5 : le jeu ne fait rien
 * pendant ce temps, il attend). Sa logique ne dépend pas du pas d'image
 * (test/swapouRejeu.test.js).
 *
 * Contrat avec le Node (teasers/swapou.js) : SCENE.preparer(options), puis
 * SCENE.image(i) pour i = 0, 1, 2… — compose l'image i dans la toile
 * #teaser et rend { etape, affiche? } ou { fin: true }. SCENE.sons : les
 * bruitages notés, [instant (s), nom, volume]. SCENE.reperes : l'instant de
 * chaque moment (le Node y cale la musique).
 */
(function () {
  'use strict';
  // SwapouAssets est une constante globale du jeu (pas une propriété de window).
  const S = window.Studio, R = window.SwapouRevoir, A = SwapouAssets;
  const W = 1080, H = 1920, FPS = 60;
  const toile = document.getElementById('teaser');
  const ctx = toile.getContext('2d');

  // Le jeu, dessiné hors écran à 2,4 fois sa taille (net une fois recadré).
  const KJ = 2.4;
  const jeu = document.createElement('canvas');
  jeu.width = Math.round(700 * KJ); jeu.height = Math.round(480 * KJ);
  const jctx = jeu.getContext('2d');
  // Le plateau, en coordonnées du jeu (12 colonnes de 35 px à partir de
  // x = 182, et ses deux bambous) : un carré.
  const CADRE = { x: 152, y: 0, w: 480, h: 480 };
  // …et où il se pose dans l'image verticale. Pas tout en bas, ni tout à
  // fait au bord droit : sur TikTok, Reels et Shorts, la légende et le nom
  // du compte recouvrent les ~400 px du bas, les boutons la marge de droite,
  // les onglets les ~120 px du haut. Ce qui doit se lire reste au-dessus de
  // y ≈ 1520.
  const FEN = { x: 70, y: 410, w: 940, h: 940 };
  const HAUT_TEXTE = 275, BAS_TEXTE = 1460;
  // Dimitri, en « facecam » (comme la caméra d'un joueur sur une vidéo de
  // jeu) : en bas à gauche, SOUS le cadre — posé dessus, il cacherait le coin
  // du plateau où le coup se joue. Sa tête reste au-dessus de la légende des
  // réseaux. Les chiffres et le compteur vont à sa droite.
  const VISAGE = { x: 58, y: 1370, taille: 236 };
  const DROITE_X = 700;
  // Le tremblement du jeu (±2 px) se voit à peine sur un téléphone : grossi.
  const TREMBLE = 2.6;

  const SCENE = { sons: [], reperes: {} };
  let o = null, rejeu = null, chal = null, visage = null;
  let t = 0;                      // l'instant de l'image en cours (s)
  let etape = null, debutEtape = 0;
  let souris = { x: 392, y: 300 }, geste = null, clic = -10;
  let cam = { x: 392, y: 240, z: 1 }, camDepart = null;
  let secousse = { force: 0, depuis: -10 };
  let phasesVues = 0, dernierePhase = -10;
  let scoreAffiche = 0;
  const alea = S.hasard(424242);
  const textes = [];              // { lignes, debut, fin, y, x?, … }

  // ── Le son : noté, pas joué ──
  function noter(nom, volume) { SCENE.sons.push([Math.round(t * 1000) / 1000, nom, volume == null ? 1 : volume]); }

  // ── Le jeu ──
  function avancerJeu(vitesse) {
    const tm = vitesse * 40 / FPS;
    SW.tmod = tm; SW.deltaT = tm / 40;
    SW.Manager.main(tm, tm / 40);
  }
  // La souris va de là où elle est vers `cible` en `duree` secondes.
  function allerVers(cible, duree) { geste = { de: { x: souris.x, y: souris.y }, a: cible, debut: t, duree }; }
  function bougerSouris() {
    if (geste) {
      const u = S.lin(t, geste.debut, geste.debut + geste.duree);
      const e = S.douce(u);
      souris = { x: geste.de.x + (geste.a.x - geste.de.x) * e, y: geste.de.y + (geste.a.y - geste.de.y) * e };
      if (u >= 1) geste = null;
    }
    SW.handleMouseMove(souris.x, souris.y);
  }
  // La caméra glisse de là où elle est vers `cible` ({x, y, z}) en `duree` s.
  function viser(cible, duree) { camDepart = { de: Object.assign({}, cam), a: cible, debut: t, duree }; }
  function bougerCamera() {
    if (!camDepart) return;
    const u = S.douce(S.lin(t, camDepart.debut, camDepart.debut + camDepart.duree));
    const d = camDepart.de, a = camDepart.a;
    cam = { x: d.x + (a.x - d.x) * u, y: d.y + (a.y - d.y) * u, z: d.z + (a.z - d.z) * u };
    if (u >= 1) camDepart = null;
  }
  const versEcran = (p, src) => ({ x: FEN.x + (p.x - src.x) / src.w * FEN.w, y: FEN.y + (p.y - src.y) / src.h * FEN.h });
  const infos = () => chal.player.animator.getInfos();
  const point = (c) => R.pointDeLaPaire(infos(), c);

  // Changer d'étape : la nouvelle commence à l'image SUIVANTE, et sa
  // première image a `entree` vrai (le moment de poser ses textes).
  let img = 0, imageEtape = 0, entree = false;
  function changer(nom) { etape = nom; imageEtape = img + 1; debutEtape = imageEtape / FPS; SCENE.reperes[nom] = debutEtape; }
  const dans = () => t - debutEtape;

  // Un texte à l'écran : `lignes` [[texte, options]…] centrées autour de y.
  function poser(lignes, y, debut, fin, extra) {
    textes.push(Object.assign({ lignes, y, debut, fin: fin == null ? Infinity : fin }, extra || {}));
  }
  function effacer(ids, delai) {
    for (const x of textes) if (!ids || ids.includes(x.id)) x.fin = Math.min(x.fin, t + (delai || 0.12));
  }

  SCENE.preparer = function (opts) {
    o = opts;
    A.play = function (nom) { noter(nom, 1); };
    A.playMusic = function () {};
    A.stopMusic = function () {};
    SW.Manager.init('');
    SW.setCanvasScale(KJ);
    rejeu = new R.Rejeu(SW, { graine: o.graine, perso: o.perso, coups: o.coups, essai: false });
    // Le plateau juste avant le coup d'ouverture (sans dessiner ni sonner).
    rejeu.allerAuCoup(o.ouverture + 1);
    if (rejeu.i !== o.ouverture) throw new Error('le rejeu ne tombe pas sur le coup d’ouverture');
    chal = rejeu.chal;
    // La fin de tour retenue (étape 5) : quand le jeu l'appelle après le
    // coup perdant, on la garde de côté ; la scène la rend plus tard.
    const finDeTour = chal.turnDone;
    chal.turnDone = function () {
      const args = arguments;
      if (SCENE.retenir) { SCENE.retenir = false; SCENE.tourEnAttente = () => finDeTour.apply(chal, args); return; }
      return finDeTour.apply(chal, args);
    };
    // Le visage : celui du jeu (Face.as), à nous — il ne suit que la scène.
    visage = new SW.U.Face(o.perso);
    visage.panic(); visage.reset();
    // La souris, un peu à côté de la paire d'ouverture.
    const p0 = point(rejeu.coups[o.ouverture]);
    souris = { x: p0.x - 70, y: p0.y + 60 };
    SW.handleMouseMove(souris.x, souris.y);
    changer('ouverture');
    // L'accroche, là dès la première image.
    poser([['Dimitri est dans', { taille: 104 }], ['le *pétrin*…', { taille: 104 }]], HAUT_TEXTE, -0.12, null, { id: 'accroche' });
    return { ouverture: rejeu.i, hauteurs: hauteurs() };
  };
  function hauteurs() {
    const lv = chal.player.level, hs = [];
    for (let x = 0; x < lv.width; x++) {
      let h = 0;
      for (let y = 0; y < lv.height; y++) if (lv.fruits[x][y]) { h = lv.height - y; break; }
      hs.push(h);
    }
    return hs;
  }
  SCENE.hauteurs = () => hauteurs();

  /*
   * LE TEMPS DE LA CASCADE. La vitesse du jeu suit la phase atteinte : la
   * première explosion au ralenti — on voit ce qui se passe —, puis de plus
   * en plus vite, et la dernière un peu moins, pour qu'on la voie tomber.
   * Ramenée vers sa cible en douceur (pas de saut de vitesse).
   */
  let vitesseCascade = 1;
  function cibleCascade(n) {
    if (n === 0) return 1.1;                                   // l'échange
    if (t - SCENE.reperes.premiere < 0.55) return 0.4;         // la première explosion, au ralenti
    if (n <= 2) return 1.9;
    if (n <= 5) return 3.6;
    if (n >= o.phases - 1) return 2.8;
    return 5.2;
  }

  function avancerScene() {
    entree = img === imageEtape;
    visage.update(40 / FPS);
    switch (etape) {
      case 'ouverture': {
        // Le coup qui mène à la crise : la souris glisse, clic, la ligne monte.
        const d = dans();
        if (entree) allerVers(point(rejeu.coups[rejeu.i]), 0.28);
        bougerSouris();
        if (!SCENE.ouvert && d >= 0.3 && rejeu.libre()) {
          rejeu.jouerCoup(); clic = t; SCENE.ouvert = true; SCENE.reperes.clicOuverture = t;
        }
        avancerJeu(1.5);
        if (SCENE.ouvert && d > 0.45 && rejeu.libre()) changer('question');
        break;
      }
      case 'question': {
        const d = dans();
        if (entree) {
          // LA CRISE : des colonnes au plafond. Dimitri prend peur.
          visage.setHit(1e9);
          secousse = { force: 14, depuis: t };
          noter('sound_menu_activate', 0.8);
          effacer(['accroche'], 0.12);
          poser([['Comment *sauverais*-tu', { taille: 108 }], ['la partie ?', { taille: 108 }]], HAUT_TEXTE, t + 0.12, null, { id: 'question', battement: true });
          viser({ x: 392, y: 205, z: 1.1 }, 0.7);
          // L'hésitation : un coup qui SAUVAIT (survolé, pas joué), un autre,
          // puis un dernier.
          geste = null;
          SCENE.leurres = o.leurres.map(point);
        }
        const L = SCENE.leurres;
        if (!geste) {
          if (d < 0.05) allerVers(L[0], 0.5);
          else if (d > 0.85 && d < 0.9) allerVers(L[1], 0.45);
          else if (d > 1.55 && d < 1.6) allerVers(L[2] || L[0], 0.4);
        }
        bougerSouris();
        bougerCamera();
        // Le compte à rebours : 3 · 2 · 1, un battement par chiffre.
        for (const [k, at] of [[3, 0.5], [2, 1.1], [1, 1.7]]) {
          if (!SCENE.reperes['decompte' + k] && d >= at) {
            SCENE.reperes['decompte' + k] = t;
            noter('sound_menu_click', 1.4);
            poser([[String(k), { taille: 200, couleur: '#ffe066' }]], BAS_TEXTE - 20, t, t + 0.55, { id: 'n' + k, gros: true, x: DROITE_X });
          }
        }
        avancerJeu(1);
        // La question s'en va AVANT « Il tente… » : deux phrases fondues
        // l'une dans l'autre ne se lisent pas.
        if (d >= 2.0 && !SCENE.questionPartie) { SCENE.questionPartie = true; effacer(['question'], 0); }
        if (d >= 2.3) changer('coup');
        break;
      }
      case 'coup': {
        const d = dans();
        if (entree) {
          poser([['Il tente le', { taille: 100 }], ['*gros* combo…', { taille: 100 }]], HAUT_TEXTE, t + 0.05, null, { id: 'tente' });
          SCENE.cible = point(rejeu.coups[rejeu.i]);
          allerVers(SCENE.cible, 0.3);
          viser({ x: 392 + (SCENE.cible.x - 392) * 0.55, y: 240 + (SCENE.cible.y - 240) * 0.55, z: 1.32 }, 0.42);
        }
        bougerSouris();
        bougerCamera();
        avancerJeu(1);
        if (d >= 0.55) {
          effacer(['tente'], 0.05);           // la place au compteur de combo
          SCENE.retenir = true;               // sa fin de tour sera retenue
          rejeu.jouerCoup();
          clic = t;
          SCENE.reperes.clic = t;
          noter('sound_menu_activate', 1);
          secousse = { force: 16, depuis: t };
          changer('cascade');
        }
        break;
      }
      case 'cascade': {
        const d = dans();
        const n = chal.player.combo_number || 0;
        if (n > phasesVues) {
          phasesVues = n;
          dernierePhase = t;
          secousse = { force: Math.min(22, 8 + n * 1.1), depuis: t };
          if (n === 1) SCENE.reperes.premiere = t;
          // Il y croit : le sourire, dès que ça s'enchaîne.
          if (n === 2) { visage.shake = 0; visage.shakeX = visage.shakeY = 0; visage.setHappy(1e9); }
        }
        const cv = cibleCascade(n);
        vitesseCascade += (cv - vitesseCascade) * (cv < vitesseCascade && n === 1 ? 0.5 : 0.12);
        // La souris s'écarte et s'efface : le jeu a la main.
        if (d > 0.4 && !SCENE.souris) { SCENE.souris = true; allerVers({ x: souris.x + 40, y: souris.y + 70 }, 0.6); }
        bougerSouris();
        if (d > 0.15 && !SCENE.camRevient) { SCENE.camRevient = true; viser({ x: 392, y: 240, z: 1 }, 1.0); }
        bougerCamera();
        avancerJeu(vitesseCascade);
        // Le jeu a fini ses explosions et veut faire monter la ligne : retenu.
        if (SCENE.tourEnAttente) changer('sauf');
        break;
      }
      case 'sauf': {
        const d = dans();
        if (entree) {
          SCENE.reperes.gain = chal.player.combo_score;
          SCENE.reperes.phases = phasesVues;
          visage.setHit(1e9);
          noter('sound_menu_click', 1.2);
          // La colonne restée pleine : la caméra s'en approche un peu (tout
          // le plateau reste dans l'image : on voit qu'elle est SEULE), et un
          // projecteur l'isole (dessinerColonne).
          const inf = infos();
          viser({ x: inf.px + o.colonne * inf.sx + inf.sx / 2, y: 240, z: 1.1 }, 0.5);
          poser([['…sauf *une*', { taille: 116, accent: '#ff4b3a' }], ['colonne.', { taille: 116 }]], HAUT_TEXTE, t + 0.25, null, { id: 'sauf', secoue: true });
        }
        bougerCamera();
        avancerJeu(1);
        if (d >= 1.5 && !SCENE.saufParti) { SCENE.saufParti = true; effacer(['sauf'], 0); }
        if (d >= 1.75) {
          // On rend la main au jeu : la ligne ne peut plus monter.
          const f = SCENE.tourEnAttente; SCENE.tourEnAttente = null;
          f();
          changer('perdu');
        }
        break;
      }
      case 'perdu': {
        const d = dans();
        if (entree) {
          SCENE.reperes.finie = rejeu.fini();
          visage.shake = 0; visage.shakeX = visage.shakeY = 0;
          visage.setDead(1e9);
          secousse = { force: 26, depuis: t };
          poser([['*Perdu.*', { taille: 210, accent: '#ff4b3a', angle: -0.04 }]], HAUT_TEXTE, t + 0.05, null, { id: 'perdu', secoue: true });
          viser({ x: 392, y: 240, z: 1 }, 0.45);
        }
        bougerCamera();
        avancerJeu(2.2);
        if (d >= 1.9) changer('lecon');
        break;
      }
      case 'lecon': {
        const d = dans();
        if (entree) {
          effacer(null, 0.15);
          const n = o.sauvent;
          poser([['*' + n + '* coups', { taille: 120, accent: '#7dff5a' }], ['sauvaient la partie.', { taille: 96 }]], 760, t + 0.1, null, { id: 'l1' });
          poser([['Toi, tu aurais', { taille: 112 }], ['fait *mieux*.', { taille: 112, accent: '#ffe066' }]], 1050, t + 0.75, null, { id: 'l2', battement: true });
          noter('sound_show_score', 1);
        }
        avancerJeu(1.5);
        if (d >= 2.1) changer('carton');
        break;
      }
      case 'carton': {
        const d = dans();
        if (entree) { effacer(null, 0.2); noter('sound_menu_activate', 1); }
        avancerJeu(1);
        if (d >= 3.0) changer('fin');
        break;
      }
      default: break;
    }
  }

  // « 5395 » → « 5 395 » (espace simple : la fonte du jeu n'a pas l'insécable).
  function formater(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

  /*
   * LES FRUITS QUI TREMBLENT. Le jeu fait trembler ceux de la rangée du
   * haut — ils ne peuvent plus monter (Animator.suddens). On grossit leur
   * tremblement le temps du dessin, puis on rend au jeu ses décalages. À
   * l'étape 5, la file du jeu est vide (il l'a vidée pour la cascade) :
   * c'est la scène qui fait trembler le haut de LA colonne.
   */
  function trembler() {
    const an = chal.player.animator, lv = chal.player.level;
    let liste = [];
    if (etape === 'sauf') {
      for (let y = 0; y < 3; y++) {
        const f = lv.fruits[o.colonne][y];
        if (f && f.spr) liste.push(f);
      }
    } else if (etape !== 'perdu' && etape !== 'lecon' && etape !== 'carton' && etape !== 'fin') {
      liste = an.suddens.slice();
    }
    const garde = liste.map((f) => [f, f.spr.subx, f.spr.suby]);
    for (const f of liste) {
      if (etape === 'sauf') {
        f.spr.subx = (alea() - 0.5) * 2 * 4.5;
        f.spr.suby = (alea() - 0.5) * 2 * 4.5;
      } else {
        f.spr.subx *= TREMBLE;
        f.spr.suby *= TREMBLE;
      }
    }
    return () => { for (const [f, x, y] of garde) { f.spr.subx = x; f.spr.suby = y; } };
  }

  // ── L'image ──
  function dessiner() {
    // Le jeu, à sa résolution de travail. Une fois perdu, le Manager montre
    // l'écran de fin PAR-DESSUS la partie : on ne dessine que la partie (le
    // plateau qui saute), le teaser dit lui-même « Perdu ».
    const rendre = trembler();
    jctx.setTransform(KJ, 0, 0, KJ, 0, 0);
    jctx.clearRect(0, 0, 700, 480);
    const m = SW.Manager.mode;
    if (m !== chal && m && m.mode === chal) chal.draw(jctx);
    else SW.Manager.draw(jctx);
    jctx.setTransform(1, 0, 0, 1, 0, 0);
    rendre();

    // La caméra : le cadre du plateau, resserré de `z` autour de (x, y),
    // sans jamais sortir du plateau (à droite, le panneau du jeu n'a rien à
    // faire dans l'image).
    const w = CADRE.w / cam.z, h = CADRE.h / cam.z;
    const src = {
      x: S.borne(cam.x - w / 2, CADRE.x, CADRE.x + CADRE.w - w),
      y: S.borne(cam.y - h / 2, 0, 480 - h), w, h,
    };
    const srcPx = { x: src.x * KJ, y: src.y * KJ, w: src.w * KJ, h: src.h * KJ };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    S.fond(ctx, jeu, { x: CADRE.x * KJ, y: CADRE.y * KJ, w: CADRE.w * KJ, h: CADRE.h * KJ }, {});

    // La secousse : forte, puis s'éteint en un quart de seconde.
    const ds = t - secousse.depuis;
    const amp = secousse.force * Math.max(0, 1 - ds / 0.25);
    const dec = { x: (alea() - 0.5) * 2 * amp, y: (alea() - 0.5) * 2 * amp };

    const crise = etape === 'question' || etape === 'coup' || etape === 'sauf';
    const pouls = 0.65 + 0.35 * Math.sin(t * Math.PI * 2 * 1.8);
    const danger = crise ? pouls : (etape === 'ouverture' ? 0.35 * pouls : 0);
    const carton = etape === 'carton' || etape === 'fin';
    const lecon = etape === 'lecon';
    const dc = carton ? dans() : 0;
    const voile = lecon ? S.douce(S.lin(dans(), 0, 0.35)) : 0;

    ctx.save();
    ctx.globalAlpha = 1 - (carton ? 0.6 + 0.25 * S.douce(S.lin(dc, 0, 0.35)) : voile * 0.6);
    S.fenetre(ctx, jeu, srcPx, FEN, { decalage: dec, danger, liseret: danger > 0.2 ? `rgba(255,${Math.round(200 - 120 * danger)},${Math.round(180 - 140 * danger)},0.9)` : null });
    // La colonne coupable, cerclée de rouge (étape 5).
    if (etape === 'sauf') dessinerColonne(src, dec, S.douce(S.lin(dans(), 0.2, 0.5)));
    // Le curseur, par-dessus.
    const alSouris = etape === 'cascade' ? S.fondu(dans(), 0.6, 0.4) : 1;
    const avecSouris = etape === 'ouverture' || etape === 'question' || etape === 'coup' || etape === 'cascade';
    if (avecSouris && alSouris > 0) {
      const p = versEcran(souris, src);
      ctx.globalAlpha *= alSouris;
      S.souris(ctx, p.x + dec.x, p.y + dec.y, 62, t - clic < 0.08);
      S.anneau(ctx, p.x + dec.x, p.y + dec.y, (t - clic) / 0.45, { rayon: 120, epaisseur: 14 });
    }
    ctx.restore();

    // L'éclair du clic du coup perdant : un voile blanc d'un dixième de seconde.
    if (t - clic < 0.12 && SCENE.reperes.clic === clic) {
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - (t - clic) / 0.12);
      ctx.fillStyle = '#fffbe6';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Le compteur de combo, pendant la cascade (et l'arrêt sur la colonne).
    if (phasesVues > 0 && (etape === 'cascade' || (etape === 'sauf' && dans() < 0.3))) {
      const al = etape === 'sauf' ? S.fondu(dans(), 0, 0.2) : 1;
      const p = S.pop(t, dernierePhase, 0.16);
      const teinte = Math.max(0, 50 - phasesVues * 3.5);            // jaune → rouge
      S.texte(ctx, 'combo', W / 2, HAUT_TEXTE - 95, { taille: 84, alpha: al, couleur: '#fff6d0' });
      S.texte(ctx, '×' + phasesVues, W / 2, HAUT_TEXTE + 55, {
        taille: 180 + Math.min(60, phasesVues * 4), echelle: p.echelle, alpha: al,
        couleur: `hsl(${teinte}, 100%, 62%)`, angle: (phasesVues % 2 ? -1 : 1) * 0.04,
      });
    }
    // Les points du coup, à droite du visage, qui courent après le vrai.
    if (etape === 'cascade' || etape === 'sauf' || etape === 'perdu') {
      const cible = etape === 'cascade' ? (chal.player.combo_score || 0) : SCENE.reperes.gain;
      scoreAffiche += Math.max(1, (cible - scoreAffiche) * 0.22);
      if (scoreAffiche > cible) scoreAffiche = cible;
      const al = etape === 'perdu' ? S.fondu(dans(), 0.6, 0.4) : 1;
      if (scoreAffiche >= 1) {
        S.texte(ctx, '+' + formater(scoreAffiche), DROITE_X, BAS_TEXTE - 30, { taille: 140, alpha: al, couleur: etape === 'perdu' ? '#c8c8c8' : '#ffffff', largeurMax: 600 });
        S.texte(ctx, 'points', DROITE_X, BAS_TEXTE + 70, { taille: 58, alpha: al, couleur: '#e8ffd8' });
      }
    }

    // Dimitri, en facecam (jusqu'à la leçon).
    if (!carton && !(lecon && dans() > 0.35)) {
      const al = lecon ? S.fondu(dans(), 0, 0.35) : 1;
      const tremble = (etape === 'question' || etape === 'sauf') ? 5 : 0;
      const vx = VISAGE.x + (alea() - 0.5) * 2 * tremble, vy = VISAGE.y + (alea() - 0.5) * 2 * tremble;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
      visage.draw(ctx, vx, vy, VISAGE.taille);
      ctx.restore();
      S.pastille(ctx, 'Dimitri', VISAGE.x + VISAGE.taille / 2, VISAGE.y + VISAGE.taille + 22, { taille: 40, alpha: al });
    }

    // Les textes posés.
    for (const x of textes) {
      if (t < x.debut - 0.001 || t > x.fin + 0.3) continue;
      const p = S.pop(t, x.debut, x.gros ? 0.18 : 0.24);
      const al = p.alpha * (t > x.fin ? S.fondu(t, x.fin, 0.2) : 1);
      if (al <= 0) continue;
      const battement = x.battement ? 1 + 0.035 * Math.sin((t - x.debut) * Math.PI * 2 * 1.6) : 1;
      const sec = x.secoue && t - x.debut < 0.3 ? (alea() - 0.5) * 14 * (1 - (t - x.debut) / 0.3) : 0;
      const n = x.lignes.length;
      x.lignes.forEach(([l, lo], i) => {
        const taille = lo.taille || 100;
        const y = x.y + (i - (n - 1) / 2) * taille * 1.12;
        S.texte(ctx, l, (x.x || W / 2) + sec, y, Object.assign({}, lo, { echelle: p.echelle * battement, alpha: al }));
      });
    }

    if (carton) dessinerCarton(dc);
  }

  // La colonne restée pleine : le reste du plateau dans l'ombre (un
  // projecteur), et un cadre rouge qui bat, du plafond au fond.
  function dessinerColonne(src, dec, u) {
    if (u <= 0) return;
    const inf = infos();
    const x0 = inf.px + o.colonne * inf.sx - 2, x1 = x0 + inf.sx + 6;
    const a = versEcran({ x: x0, y: 0 }, src), b = versEcran({ x: x1, y: 480 }, src);
    const pouls = 0.7 + 0.3 * Math.sin(t * Math.PI * 2 * 2.2);
    ctx.save();
    ctx.globalAlpha *= u;
    ctx.beginPath();
    ctx.rect(FEN.x, FEN.y, FEN.w, FEN.h);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(FEN.x, FEN.y, FEN.w, FEN.h);
    ctx.rect(a.x + dec.x, FEN.y, b.x - a.x, FEN.h);
    ctx.fillStyle = 'rgba(8,16,6,0.58)';
    ctx.fill('evenodd');
    ctx.shadowColor = 'rgba(255,40,30,0.95)';
    ctx.shadowBlur = 40 * pouls;
    ctx.lineWidth = 12;
    ctx.strokeStyle = `rgba(255,${Math.round(60 + 60 * pouls)},50,1)`;
    S.arrondi(ctx, a.x + dec.x, a.y + dec.y - 30, b.x - a.x, b.y - a.y + 60, 22);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,40,30,${0.12 * pouls})`;
    ctx.fill();
    ctx.restore();
  }

  // Le carton final : le logo, le défi, l'appel.
  function dessinerCarton(d) {
    ctx.save();
    ctx.globalAlpha = S.douce(S.lin(d, 0, 0.35));
    ctx.fillStyle = 'rgba(12,32,10,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const logo = A.img('logo');
    if (logo && logo.naturalWidth) {
      const p = S.pop(d, 0.12, 0.32);
      const lw = 900, lh = lw * logo.naturalHeight / logo.naturalWidth;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(W / 2, 560);
      ctx.rotate(-0.03);
      ctx.scale(p.echelle, p.echelle);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
      ctx.restore();
    }
    const l0 = S.pop(d, 0.4, 0.26), l1 = S.pop(d, 0.7, 0.24), l2 = S.pop(d, 0.85, 0.24), l3 = S.pop(d, 1.05, 0.24), l4 = S.pop(d, 1.3, 0.3);
    S.texte(ctx, '*Prouve*-le.', W / 2, 860, { taille: 150, echelle: l0.echelle, alpha: l0.alpha, accent: '#ffe066', angle: -0.03 });
    S.texte(ctx, 'Joue *gratuitement*', W / 2, 1010, { taille: 88, echelle: l1.echelle, alpha: l1.alpha, accent: '#ffe066' });
    S.texte(ctx, 'sur *Frutiparc*', W / 2, 1110, { taille: 88, echelle: l2.echelle, alpha: l2.alpha, accent: '#ffb02e' });
    // (Vrai : le Challenge a son classement du jour, et ses médailles.)
    S.texte(ctx, 'Un classement *chaque jour*', W / 2, 1225, { taille: 60, echelle: l3.echelle, alpha: l3.alpha, couleur: '#e8ffd8' });
    const pulse = 1 + 0.045 * Math.sin(Math.max(0, d - 1.5) * Math.PI * 2 * 1.4);
    S.pastille(ctx, o.appel || 'Lien en bio', W / 2, 1360, { taille: 76, echelle: l4.echelle * pulse, alpha: l4.alpha });
  }

  SCENE.image = function (i) {
    img = i;
    t = i / FPS;
    if (etape === 'fin') return { fin: true };
    avancerScene();
    if (etape === 'fin') return { fin: true };
    dessiner();
    const r = { etape };
    if (o.affiches) {
      // Les affiches : la crise (la question, Dimitri qui a peur) et
      // l'arrêt sur la colonne.
      if (etape === 'question' && Math.abs(dans() - 1.0) < 0.5 / FPS) r.affiche = 'question';
      if (etape === 'sauf' && Math.abs(dans() - 1.0) < 0.5 / FPS) r.affiche = 'colonne';
    }
    return r;
  };

  window.SCENE = SCENE;
})();

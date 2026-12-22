/*
 * Teaser Swapou — LA SCÈNE (côté page de studio).
 *
 * « Comment sauverais-tu la partie ? » L'histoire, en huit temps (vertical
 * 1080 × 1920, 60 images par seconde, ≈ 23 s) :
 *
 *   1. L'OUVERTURE (≈ 2 s). « La situation est critique. » Le plateau est
 *      déjà haut. Dimitri joue un coup, une ligne monte : cette fois, des
 *      colonnes touchent le plafond. Les fruits du haut TREMBLENT (le
 *      tremblement du jeu, grossi), la ligne de limite du jeu passe au rouge
 *      (dessinerLimite : c'est elle, la règle, sans un mot), et Dimitri — en
 *      « facecam », en bas à gauche — prend peur. On laisse trembler.
 *   2. LA QUESTION (≈ 2,3 s). « Comment sauverais-tu la partie ? », compte à
 *      rebours 3 · 2 · 1. Le curseur hésite — et passe, sans s'arrêter, sur
 *      un coup qui sauvait tout (pour l'œil attentif : « il était LÀ ! »).
 *   3. LE COUP. « Suspense… » : le curseur file sur la paire, s'y arrête un
 *      instant, la caméra s'y resserre, clic.
 *   4. LA CASCADE. Les phases s'enchaînent vite, le compteur grimpe, Dimitri
 *      sourit : on y croit. Puis LA MONTÉE, le suspense : chaque phase marque
 *      un temps, la caméra glisse vers la colonne de droite — encore pleine,
 *      qui rougit —, la musique se retire sous le vent. La dernière phase
 *      tombe au ralenti.
 *   5. « GAME OVER ». Le jeu va faire monter la ligne suivante : on le
 *      RETIENT (Challenge.turnDone est mis en attente), la musique se tait,
 *      un projecteur isole la colonne restée pleine, dont le haut tremble.
 *      Le verdict tombe là, avant la chute : on voit pourquoi.
 *   6. LA CHUTE. On rend la main au jeu : la ligne ne peut plus monter, la
 *      partie est perdue, le plateau saute fruit par fruit (l'animation de
 *      fin du jeu), « Game over » tremble de nouveau, Dimitri est vaincu.
 *   7. LE REMBOBINAGE (1,2 s). Le film repasse à l'envers, comme une
 *      cassette, jusqu'à la position critique — le jeu, lui, s'est rejoué
 *      depuis sa graine jusque-là.
 *   8. LE DÉFI, puis le CARTON. Le haut tremble de nouveau, Dimitri a peur,
 *      plus de curseur : « Tu aurais pu sauver la partie ? » — « Prouve-le »,
 *      sur Frutiparc. C'est VRAI : chaque coup de la position a été joué
 *      dans le vrai jeu, 62 la sauvaient (voir teasers/swapou.js).
 *
 * La partie est VRAIE : la graine du serveur et le journal des coups de l'IA
 * du jeu (analyse.js), rejoués par le pilote de revoir.js — celui de la page
 * d'admin « Revoir une partie ». Seul le TEMPS est monté : accéléré,
 * suspendu, ralenti ; et une fois, retenu (l'étape 5 : le jeu ne fait rien
 * pendant ce temps, il attend). Sa logique ne dépend pas du pas d'image
 * (test/swapouRejeu.test.js). Deux ornements du jeu ne sont pas dessinés :
 * l'étoile du combo (son compte est déjà en grand au-dessus, et le cadrage
 * la coupait en deux, posée sur LA colonne) et l'annonce du cocktail
 * (« orange folie's », qui tombait derrière « Game over »).
 *
 * Contrat avec le Node (teasers/swapou.js) : SCENE.preparer(options), puis
 * SCENE.image(i) pour i = 0, 1, 2… — compose l'image i dans la toile
 * #teaser et rend { etape, affiche? } ou { fin: true }. SCENE.image(i, true)
 * avance sans dessiner (aperçus, son seul, tournage en morceaux) : seules
 * les images de la bande du rembobinage sont composées. SCENE.sons : les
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
  /*
   * …et où il se pose dans l'image verticale. TIKTOK recouvre la vidéo : les
   * onglets en haut, la légende et le nom du compte en bas, et à droite la
   * colonne des boutons (photo du compte, cœur, commentaires, partage). Les
   * gabarits publiés varient ; on prend le plus prudent de chacun, pour une
   * publication normale : rien d'utile au-dessus de y = 240, sous y = 1498,
   * ni à droite de x = 907 entre y = 780 et y = 1498 (Reels et Shorts
   * demandent moins). Or TOUTE l'histoire se joue dans la colonne de droite
   * du plateau : elle était sous les boutons. Le plateau est donc décalé à
   * gauche, et ses textes centrés sur LUI (AXE), pas sur l'image.
   */
  const FEN = { x: 62, y: 462, w: 842, h: 842 };
  const AXE = FEN.x + FEN.w / 2;
  const HAUT_TEXTE = 350, BAS_TEXTE = 1400;
  const LARGE = 842;              // la largeur des textes : celle du plateau
  // Dimitri, en « facecam » (comme la caméra d'un joueur sur une vidéo de
  // jeu) : en bas à gauche, SOUS le cadre — posé dessus, il cacherait le coin
  // du plateau où le coup se joue —, au-dessus de la légende. Les chiffres et
  // le compteur vont à sa droite.
  const VISAGE = { x: 62, y: 1318, taille: 178 };
  const DROITE_X = 580;
  // La ligne de limite du jeu (les pointillés du fond), en px du jeu.
  const LIMITE_Y = 28.6;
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
  let eclair = -10;               // un éclair blanc (le clic perdant, le retour)
  // LA BANDE : des images du film, gardées du coup perdant à la chute,
  // pour les rejouer à l'envers (le rembobinage). À demi-taille : une
  // centaine d'images de 2 Mo, et le flou se perd dans l'effet de bande.
  const bande = [];
  const PAS_BANDE = 8;            // une image gardée toutes les 8
  const REMBOBINE = 1.2;          // la durée du rembobinage (s)
  // La MONTÉE : à partir de cette phase, la cascade ralentit, la caméra
  // glisse vers la colonne de droite, la musique se retire (le suspense).
  const MONTEE = 6;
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
    // L'étoile du combo et l'annonce du cocktail : pas dessinées (en-tête).
    const anim = Object.getPrototypeOf(chal.player.animator);
    if (!anim.drawOverlays || !anim.drawAnnonce) throw new Error('les ornements du Challenge ont changé de nom');
    anim.drawOverlays = anim.drawAnnonce = function () {};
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
    poser([['La situation', { taille: 104 }], ['est *critique*.', { taille: 104, accent: '#ff4b3a' }]], HAUT_TEXTE, -0.3, null, { id: 'accroche' });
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
   * première explosion au ralenti — on voit ce qui se passe —, puis vite :
   * ça s'enchaîne, on y croit. Puis LA MONTÉE (phase MONTEE et après) : le
   * suspense. Chaque nouvelle phase marque un temps (le « ×N » tombe au
   * ralenti), la caméra glisse vers la colonne de droite, encore pleine,
   * qui rougit un peu plus à chaque phase : la chaîne ira-t-elle jusque-là ?
   * La dernière tombe lentement. Ramenée vers sa cible en douceur (pas de
   * saut de vitesse), sauf pour les temps marqués : vite, pour qu'ils se
   * sentent.
   */
  let vitesseCascade = 1;
  function cibleCascade(n) {
    if (n === 0) return 1.1;                                   // l'échange
    if (t - SCENE.reperes.premiere < 0.55) return 0.4;         // la première explosion, au ralenti
    if (n <= 2) return 1.9;
    if (n < MONTEE) return 3.6;
    if (t - dernierePhase < 0.2) return 0.3;                   // le temps marqué
    if (n >= o.phases) return 1.3;                             // la dernière, qu'on regarde tomber
    return 3.4;
  }

  function avancerScene() {
    entree = img === imageEtape;
    visage.update(40 / FPS);
    switch (etape) {
      case 'ouverture': {
        // Le coup qui mène à la crise : la souris glisse, clic, la ligne monte.
        const d = dans();
        // Tout de suite dans le vif : sur TikTok, on zappe en une seconde. La
        // caméra recule d'un coup, le clic part, la ligne monte.
        if (entree) {
          allerVers(point(rejeu.coups[rejeu.i]), 0.16);
          cam = { x: 392, y: 150, z: 1.28 };
          viser({ x: 392, y: 240, z: 1 }, 0.55);
        }
        bougerSouris();
        bougerCamera();
        if (!SCENE.ouvert && d >= 0.16 && rejeu.libre()) {
          rejeu.jouerCoup(); clic = t; SCENE.ouvert = true; SCENE.reperes.clicOuverture = t;
        }
        avancerJeu(1.9);
        // LA CRISE : la ligne est montée, le plateau rend la main. Des
        // colonnes touchent le plafond : Dimitri prend peur. On laisse le
        // haut trembler un moment avant la question.
        if (SCENE.ouvert && !SCENE.reperes.crise && d > 0.45 && rejeu.libre()) {
          SCENE.reperes.crise = t;
          visage.setHit(1e9);
          secousse = { force: 22, depuis: t };
          noter('impact', 1.7);
          noter('sound_menu_activate', 0.8);
        }
        if (SCENE.reperes.crise && t - SCENE.reperes.crise >= 1.0) changer('question');
        break;
      }
      case 'question': {
        const d = dans();
        if (entree) {
          effacer(['accroche'], 0);
          poser([['Comment *sauverais*-tu', { taille: 96 }], ['la partie ?', { taille: 96 }]], HAUT_TEXTE, t + 0.12, null, { id: 'question', battement: true });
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
            poser([[String(k), { taille: 176, couleur: '#ffe066' }]], BAS_TEXTE, t, t + 0.55, { id: 'n' + k, gros: true, x: DROITE_X });
          }
        }
        avancerJeu(1);
        // La question s’en va AVANT « Suspens… » : deux phrases fondues
        // l'une dans l'autre ne se lisent pas.
        if (d >= 2.0 && !SCENE.questionPartie) { SCENE.questionPartie = true; effacer(['question'], 0); }
        if (d >= 2.3) changer('coup');
        break;
      }
      case 'coup': {
        const d = dans();
        if (entree) {
          poser([['*Suspense*…', { taille: 140, angle: -0.03 }]], HAUT_TEXTE, t + 0.05, null, { id: 'tente', battement: true });
          SCENE.cible = point(rejeu.coups[rejeu.i]);
          allerVers(SCENE.cible, 0.3);
          viser({ x: 392 + (SCENE.cible.x - 392) * 0.55, y: 240 + (SCENE.cible.y - 240) * 0.55, z: 1.32 }, 0.42);
        }
        bougerSouris();
        bougerCamera();
        avancerJeu(1);
        // Le curseur arrive sur la paire, s'y arrête un instant : « Suspens… ».
        if (d >= 0.85) {
          SCENE.retenir = true;               // sa fin de tour sera retenue
          rejeu.jouerCoup();
          clic = t; eclair = t;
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
          if (n === 1) { SCENE.reperes.premiere = t; effacer(['tente'], 0.1); }   // la place au compteur de combo
          if (n === MONTEE) {
            SCENE.reperes.montee = t;
            const inf = infos();
            viser({ x: inf.px + o.colonne * inf.sx + inf.sx / 2, y: 250, z: 1.16 }, 2.4);
          }
          if (n === o.phases) SCENE.reperes.derniere = t;
          if (n >= MONTEE) noter('sound_menu_click', 0.9);           // le temps marqué s'entend
          // Il y croit : le sourire, dès que ça s'enchaîne.
          if (n === 2) { visage.shake = 0; visage.shakeX = visage.shakeY = 0; visage.setHappy(1e9); }
        }
        const cv = cibleCascade(n);
        const vif = cv < vitesseCascade && (n === 1 || n >= MONTEE);
        vitesseCascade += (cv - vitesseCascade) * (vif ? 0.45 : 0.12);
        // La souris s'écarte et s'efface : le jeu a la main.
        if (d > 0.4 && !SCENE.souris) { SCENE.souris = true; allerVers({ x: souris.x + 40, y: souris.y + 70 }, 0.6); }
        bougerSouris();
        if (d > 0.15 && !SCENE.camRevient && n < MONTEE) { SCENE.camRevient = true; viser({ x: 392, y: 240, z: 1 }, 1.0); }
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
          // La colonne restée pleine : la caméra s'en approche un peu (tout
          // le plateau reste dans l'image : on voit qu'elle est SEULE), et un
          // projecteur l'isole (dessinerColonne).
          const inf = infos();
          viser({ x: inf.px + o.colonne * inf.sx + inf.sx / 2, y: 240, z: 1.1 }, 0.5);
          // Le verdict tombe AVANT la chute : on voit pourquoi (la colonne),
          // puis le jeu le confirme (étape 6).
          poser([['*Game over*', { taille: 164, accent: '#ff4b3a', angle: -0.04 }]], HAUT_TEXTE, t + 0.25, null, { id: 'gameover', secoue: true });
        }
        // Le gong tombe avec le mot.
        if (!SCENE.gong && d >= 0.25) { SCENE.gong = true; SCENE.reperes.gong = t; noter('gong', 1.9); secousse = { force: 18, depuis: t }; }
        bougerCamera();
        avancerJeu(1);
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
          // « Game over » reste ; il tremble de nouveau quand le plateau saute.
          for (const x of textes) if (x.id === 'gameover') x.secoueDepuis = t;
          viser({ x: 392, y: 240, z: 1 }, 0.45);
        }
        bougerCamera();
        avancerJeu(2.2);
        if (d >= 1.6) changer('rembobine');
        break;
      }
      case 'rembobine': {
        // LE REMBOBINAGE : la bande repasse à l'envers (dessinerRembobinage).
        // Pendant ce temps, le jeu repart de sa graine et se rejoue, sans
        // dessiner, jusqu'à la position critique : juste avant le coup perdant.
        const d = dans();
        if (entree) {
          effacer(null, 0);
          rejeu.allerAuCoup(o.ouverture + 2);
          if (rejeu.i !== o.ouverture + 1) throw new Error('le rembobinage ne retombe pas sur la position critique');
          chal = rejeu.chal;
          // La souris du jeu, hors du plateau : posée dessus, le jeu
          // surlignerait la paire survolée — un indice que le défi ne donne pas.
          SW.handleMouseMove(670, 460);
          SCENE.reperes.retour = rejeu.i;
          SCENE.reperes.hauteursRetour = hauteurs().join(',');
        }
        if (d >= REMBOBINE) changer('defi');
        break;
      }
      case 'defi': {
        // LE DÉFI : la position critique, comme au début — le haut tremble,
        // Dimitri a peur. Plus de curseur : c'est au spectateur de chercher.
        const d = dans();
        if (entree) {
          eclair = t;
          secousse = { force: 12, depuis: t };
          visage.shake = 0; visage.shakeX = visage.shakeY = 0;
          visage.setHit(1e9);
          cam = { x: 392, y: 205, z: 1.1 }; camDepart = null;
          viser({ x: 392, y: 230, z: 1.02 }, 1.6);
          noter('sound_menu_activate', 1);
          poser([['Tu aurais pu', { taille: 100 }], ['*sauver* la partie ?', { taille: 100 }]], HAUT_TEXTE, t + 0.1, null, { id: 'defi', battement: true });
        }
        bougerCamera();
        avancerJeu(1);
        if (d >= 2.4) changer('carton');
        break;
      }
      case 'carton': {
        const d = dans();
        if (entree) { effacer(null, 0.05); noter('sound_show_score', 2); }
        avancerJeu(1);
        if (d >= 3.8) changer('fin');
        break;
      }
      default: break;
    }
  }

  // Les points affichés courent après les vrais (à part du dessin : une image
  // sautée les fait avancer aussi).
  function avancerPoints() {
    if (etape !== 'cascade' && etape !== 'sauf' && etape !== 'perdu') return;
    // À la toute première image de « sauf », le total n'est pas encore relevé :
    // sans ce repli, le compteur devenait NaN et les points s'effaçaient.
    const cible = etape === 'cascade' || SCENE.reperes.gain == null ? (chal.player.combo_score || scoreAffiche) : SCENE.reperes.gain;
    scoreAffiche = Math.min(cible, scoreAffiche + Math.max(1, (cible - scoreAffiche) * 0.22));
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
    } else if (etape !== 'perdu' && etape !== 'rembobine' && etape !== 'fin') {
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
    if (etape === 'rembobine') { dessinerRembobinage(dans()); return; }
    // Le jeu, à sa résolution de travail. Une fois perdu, le Manager montre
    // l'écran de fin PAR-DESSUS la partie : on ne dessine que la partie (le
    // plateau qui saute), le teaser dit lui-même « Game over ».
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

    const crise = etape === 'question' || etape === 'coup' || etape === 'sauf' || etape === 'defi';
    const pouls = 0.65 + 0.35 * Math.sin(t * Math.PI * 2 * 1.8);
    const danger = crise ? pouls * (etape === 'sauf' ? S.lin(dans(), 0, 0.3) : 1) : (etape === 'ouverture' ? (SCENE.reperes.crise ? pouls : 0.35 * pouls) : 0);
    const carton = etape === 'carton' || etape === 'fin';
    const dc = carton ? dans() : 0;

    ctx.save();
    ctx.globalAlpha = 1 - (carton ? 0.6 + 0.25 * S.douce(S.lin(dc, 0, 0.35)) : 0);
    S.fenetre(ctx, jeu, srcPx, FEN, { decalage: dec, danger, liseret: danger > 0.2 ? `rgba(255,${Math.round(200 - 120 * danger)},${Math.round(180 - 140 * danger)},0.9)` : null });
    // La ligne de limite, en rouge, dès que des fruits la dépassent.
    const limite = etape === 'ouverture' ? (SCENE.reperes.crise ? S.lin(t, SCENE.reperes.crise, SCENE.reperes.crise + 0.2) : 0)
      : etape === 'question' || etape === 'coup' || etape === 'defi' ? 1
        : etape === 'cascade' ? S.fondu(dans(), 0, 0.5) : 0;
    dessinerLimite(src, dec, limite);
    // La colonne coupable, cerclée de rouge (étape 5).
    // Pendant la montée, elle rougit à peine plus à chaque phase ; le
    // projecteur part de là (sans s'éteindre), et se retire à la chute.
    const rouge = 0.22 + 0.5 * (phasesVues - MONTEE) / Math.max(1, o.phases - MONTEE);
    if (etape === 'cascade' && phasesVues >= MONTEE) dessinerColonne(src, dec, rouge, 0);
    if (etape === 'sauf') dessinerColonne(src, dec, rouge + (1 - rouge) * S.lin(dans(), 0, 0.5), S.douce(S.lin(dans(), 0.2, 0.5)));
    if (etape === 'perdu') dessinerColonne(src, dec, S.fondu(dans(), 0, 0.25), 1);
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

    // L'éclair (le clic du coup perdant, le retour du rembobinage) : un
    // voile blanc d'un dixième de seconde.
    if (t - eclair < 0.12) {
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - (t - eclair) / 0.12);
      ctx.fillStyle = '#fffbe6';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Le compteur de combo, pendant la cascade (et l'arrêt sur la colonne).
    if (phasesVues > 1 && (etape === 'cascade' || (etape === 'sauf' && dans() < 0.3))) {
      const al = etape === 'sauf' ? S.fondu(dans(), 0, 0.2) : 1;
      const p = S.pop(t, dernierePhase, 0.16);
      const teinte = Math.max(0, 50 - phasesVues * 3.5);            // jaune → rouge
      S.texte(ctx, 'combo', AXE, HAUT_TEXTE - 82, { taille: 72, alpha: al, couleur: '#fff6d0' });
      // « x », pas « × » : la fonte du jeu n'a pas le signe, un maigre de
      // secours le remplaçait.
      S.texte(ctx, 'x' + phasesVues, AXE, HAUT_TEXTE + 26, {
        taille: 150 + Math.min(40, phasesVues * 4), echelle: p.echelle, alpha: al,
        couleur: `hsl(${teinte}, 100%, 62%)`, angle: (phasesVues % 2 ? -1 : 1) * 0.04,
      });
    }
    // Les points du coup, à droite du visage, qui courent après le vrai.
    if (etape === 'cascade' || etape === 'sauf' || etape === 'perdu') {
      const al = etape === 'perdu' ? S.fondu(dans(), 0.6, 0.4) : 1;
      if (scoreAffiche >= 1) {
        S.texte(ctx, '+' + formater(scoreAffiche), DROITE_X, BAS_TEXTE - 24, { taille: 128, alpha: al, couleur: etape === 'perdu' ? '#c8c8c8' : '#ffffff', largeurMax: 600 });
        S.texte(ctx, 'points', DROITE_X, BAS_TEXTE + 62, { taille: 50, alpha: al, couleur: '#e8ffd8' });
      }
    }

    // Dimitri, en facecam (jusqu'au carton).
    if (!carton) {
      const al = 1;
      const tremble = (etape === 'question' || etape === 'sauf' || etape === 'defi') ? 5 : 0;
      const vx = VISAGE.x + (alea() - 0.5) * 2 * tremble, vy = VISAGE.y + (alea() - 0.5) * 2 * tremble;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
      visage.draw(ctx, vx, vy, VISAGE.taille);
      ctx.restore();
      S.pastille(ctx, 'Dimitri', VISAGE.x + VISAGE.taille / 2, VISAGE.y + VISAGE.taille - 14, { taille: 32, alpha: al });
    }

    // Les textes posés.
    for (const x of textes) {
      if (t < x.debut - 0.001 || t > x.fin + 0.3) continue;
      const p = S.pop(t, x.debut, x.gros ? 0.18 : 0.24);
      const al = p.alpha * (t > x.fin ? S.fondu(t, x.fin, 0.2) : 1);
      if (al <= 0) continue;
      const battement = x.battement ? 1 + 0.035 * Math.sin((t - x.debut) * Math.PI * 2 * 1.6) : 1;
      const s0 = x.secoueDepuis != null ? x.secoueDepuis : x.debut;
      const sec = x.secoue && t >= s0 && t - s0 < 0.3 ? (alea() - 0.5) * 14 * (1 - (t - s0) / 0.3) : 0;
      const n = x.lignes.length;
      x.lignes.forEach(([l, lo], i) => {
        const taille = lo.taille || 100;
        const y = x.y + (i - (n - 1) / 2) * taille * 1.12;
        S.texte(ctx, l, (x.x || AXE) + sec, y, Object.assign({ largeurMax: LARGE }, lo, { echelle: p.echelle * battement, alpha: al }));
      });
    }

    if (carton) dessinerCarton(dc);
  }

  /*
   * LA LIMITE. Le fond du jeu porte une ligne en pointillés : au-dessus, un
   * fruit n'a plus la place de monter. C'est toute la règle, et on la montre
   * au lieu de l'écrire : la bande du haut rougit et bat, les pointillés
   * défilent en rouge vif — à leur vraie place.
   */
  function dessinerLimite(src, dec, u) {
    if (u <= 0) return;
    const inf = infos();
    const a = versEcran({ x: inf.px, y: 0 }, src), b = versEcran({ x: inf.px + 12 * inf.sx, y: LIMITE_Y }, src);
    if (b.y < FEN.y + 4) return;
    const pouls = 0.6 + 0.4 * Math.sin(t * Math.PI * 2 * 1.8);
    ctx.save();
    ctx.globalAlpha *= u;
    S.arrondi(ctx, FEN.x + dec.x, FEN.y + dec.y, FEN.w, FEN.h, 34);
    ctx.clip();
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createLinearGradient(0, FEN.y, 0, b.y + 30);
    g.addColorStop(0, `rgba(255,30,20,${0.5 * pouls})`);
    g.addColorStop(0.65, `rgba(255,30,20,${0.32 * pouls})`);
    g.addColorStop(1, 'rgba(255,30,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(a.x + dec.x, FEN.y + dec.y, b.x - a.x, b.y + 30 - FEN.y);
    ctx.setLineDash([30, 18]);
    ctx.lineDashOffset = -t * 70;
    ctx.lineWidth = 7;
    ctx.strokeStyle = `rgba(255,${Math.round(70 + 60 * pouls)},50,${0.75 + 0.25 * pouls})`;
    ctx.shadowColor = 'rgba(255,30,20,0.9)';
    ctx.shadowBlur = 22 * pouls;
    ctx.beginPath();
    ctx.moveTo(a.x + dec.x, b.y + dec.y); ctx.lineTo(b.x + dec.x, b.y + dec.y);
    ctx.stroke();
    ctx.restore();
  }

  // La colonne restée pleine : un cadre rouge qui bat, du plafond au fond ;
  // et, avec `ombre` (0 → 1), le reste du plateau dans le noir.
  function dessinerColonne(src, dec, u, ombre) {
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
    if (ombre > 0) {
      ctx.beginPath();
      ctx.rect(FEN.x, FEN.y, FEN.w, FEN.h);
      ctx.rect(a.x + dec.x, FEN.y, b.x - a.x, FEN.h);
      ctx.fillStyle = `rgba(8,16,6,${0.58 * ombre})`;
      ctx.fill('evenodd');
    }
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

  /*
   * LE REMBOBINAGE. La bande gardée, rejouée à l'envers : lente au départ,
   * vite au milieu, lente à l'arrivée (on reconnaît la position). L'effet
   * d'une cassette qu'on rembobine : couleurs passées, lignes de balayage,
   * tranches décalées, une bande de neige qui descend, et « ◀◀ ».
   */
  function dessinerRembobinage(d) {
    if (!bande.length) return;
    const u = S.douce(S.lin(d, 0, REMBOBINE));
    const im = bande[Math.round((1 - u) * (bande.length - 1))];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.save();
    ctx.filter = 'saturate(0.55) contrast(1.12) brightness(1.06)';
    ctx.drawImage(im, 0, 0, W, H);
    for (let b = 0; b < 3; b++) {
      const y = Math.floor(alea() * H), h = 20 + alea() * 70, dx = (alea() - 0.5) * 90;
      ctx.drawImage(im, 0, y / 2, W / 2, h / 2, dx, y, W, h);
    }
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 3);
    const yb = ((d * 1.6) % 1) * (H + 300) - 150;
    const g = ctx.createLinearGradient(0, yb - 120, 0, yb + 120);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, yb - 120, W, 240);
    ctx.restore();
    if (Math.floor(d * 4) % 2 === 0) dessinerRetour(160, 200, 46);
  }
  // « ◀◀ » : deux triangles, blancs cernés d'ombre.
  function dessinerRetour(x, y, r) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff';
    for (const dx of [-r * 0.55, r * 0.55]) {
      ctx.beginPath();
      ctx.moveTo(x + dx - r * 0.6, y);
      ctx.lineTo(x + dx + r * 0.6, y - r * 0.7);
      ctx.lineTo(x + dx + r * 0.6, y + r * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  // L'image qu'on vient de composer, gardée pour la bande.
  function garderImage() {
    const c = document.createElement('canvas');
    c.width = W / 2; c.height = H / 2;
    c.getContext('2d').drawImage(toile, 0, 0, W / 2, H / 2);
    bande.push(c);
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
      const lw = 860, lh = lw * logo.naturalHeight / logo.naturalWidth;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(W / 2, 480);
      ctx.rotate(-0.03);
      ctx.scale(p.echelle, p.echelle);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
      ctx.restore();
    }
    /*
     * L'appel. Tout est VRAI, vérifié sur le site : l'accueil ouvre les jeux
     * « tout de suite, sans inscription » (le mode invité, version complète),
     * et Swapou se joue au doigt comme à la souris. L'adresse est écrite en
     * clair : le lien d'un profil TikTok n'est cliquable qu'à partir d'un
     * certain nombre d'abonnés (ou d'un compte pro). Ces lignes passent à la
     * hauteur des boutons : 734 px de large au plus.
     */
    const e = (debut, duree) => S.pop(d, debut, duree || 0.24);
    const l0 = e(0.3, 0.26), l1 = e(0.6), l2 = e(0.75), l3 = e(1.0), l4 = e(1.2, 0.3), l5 = e(1.35);
    S.texte(ctx, '*Prouve*-le.', W / 2, 790, { taille: 156, echelle: l0.echelle, alpha: l0.alpha, accent: '#ffe066', angle: -0.03, largeurMax: 734 });
    S.texte(ctx, 'Joue *gratuitement*', W / 2, 945, { taille: 86, echelle: l1.echelle, alpha: l1.alpha, accent: '#ffe066', largeurMax: 734 });
    S.texte(ctx, 'sur *Frutiparc*', W / 2, 1046, { taille: 86, echelle: l2.echelle, alpha: l2.alpha, accent: '#ffe066', largeurMax: 734 });
    S.texte(ctx, 'sans inscription, sur mobile et ordi', W / 2, 1140, { taille: 46, echelle: l3.echelle, alpha: l3.alpha, couleur: '#e8ffd8', largeurMax: 734 });
    const pulse = 1 + 0.04 * Math.sin(Math.max(0, d - 1.5) * Math.PI * 2 * 1.4);
    S.pastille(ctx, o.adresse, W / 2, 1268, { taille: 60, echelle: l4.echelle * pulse, alpha: l4.alpha });
    if (o.appel) S.texte(ctx, o.appel, W / 2, 1382, { taille: 58, echelle: l5.echelle, alpha: l5.alpha, couleur: '#ffffff', largeurMax: 734 });
  }

  SCENE.image = function (i, sauter) {
    img = i;
    t = i / FPS;
    if (etape === 'fin') return { fin: true };
    avancerScene();
    if (etape === 'fin') return { fin: true };
    avancerPoints();
    const filme = etape === 'coup' || etape === 'cascade' || etape === 'sauf' || etape === 'perdu';
    const bandeIci = filme && (img % PAS_BANDE === 0 || (etape === 'coup' && entree));
    if (!sauter || bandeIci) dessiner();
    if (bandeIci) garderImage();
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

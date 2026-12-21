/*
 * Teaser Frutisnake — LA SCÈNE (côté page de studio).
 *
 * « Comment t'en sortirais-tu ? » L'histoire, en sept temps (vertical
 * 1080 × 1920, 60 images par seconde, ≈ 22 s) :
 *
 *   1. L'ACCROCHE (2 s). « La situation est critique. » La caméra part tout
 *      contre la tête du serpent et recule : il fait plus de deux cents
 *      anneaux, il remplit l'arène en allées serrées. Il file vers la gauche
 *      par l'allée du bas.
 *   2. LA QUESTION (≈ 2,2 s). « Comment t'en sortirais-tu ? », 3 · 2 · 1. La
 *      tête remonte le long du bord et s'engage dans la seule allée libre —
 *      celle du milieu, où brillent trois baguettes magiques. Mais l'allée est
 *      fermée au bout, par le serpent lui-même : un cul-de-sac (le bout de
 *      l'allée bat en rouge).
 *   3. LA BOMBE. ESPACE : la bombe se pose à l'entrée de l'allée. « Suspens… »,
 *      la mèche, 5 · 4 · 3 · 2 · 1 (les vraies secondes du jeu). La tête
 *      avance vers le mur ; en chemin, elle prend les baguettes — et des
 *      FRUITS GÉANTS tombent du ciel sur le serpent. La dernière seconde, au
 *      ralenti, la caméra recule : le mur est là.
 *   4. BOUM. Tout ce qui passe dans le rayon de la bombe, et tout ce qui
 *      suit jusqu'au bout de la queue, part d'un coup : près de deux cents
 *      anneaux en éclats. Le mur n'existe plus, la tête passe — une
 *      demi-seconde avant le choc.
 *   5. LE FESTIN. L'arène est vide, les fruits géants y sont posés : le
 *      serpent les mange l'un après l'autre (dix fois leur valeur), ouvre un
 *      coffre, les fruits jaillissent. Le compteur s'emballe.
 *   6. LE REMBOBINAGE (1,2 s), comme une cassette, jusqu'à l'entrée de
 *      l'allée — puis LE DÉFI : « Tu aurais trouvé ? », la tête repart vers
 *      le cul-de-sac, la bombe dans sa case. Et le CARTON : « Prouve-le. »
 *
 * TOUT SE JOUE DANS LE VRAI MOTEUR (public/snake3 : partie.js, bonus.js, la
 * vue de game.js), avec ses vraies règles : la vitesse, le rayon de virage,
 * la collision, la bombe (cinq secondes, 160 px, la coupure de
 * B.coupureBombe), la baguette (le fruit géant, trois fois plus grand, dix
 * fois sa valeur), le coffre. Ce qui est MONTÉ :
 *   · la position de départ — le corps est TRACÉ par le moteur lui-même,
 *     conduit comme au clavier le long d'allées qui ondulent (la genèse,
 *     voir LE TRACÉ), puis le serpent est posé sur cette route, la tête
 *     quelques secondes avant le couloir ; les
 *     baguettes et le coffre sont posés à la main (le tournoi le fait aussi,
 *     niveau.poser_bonus) ; les fruits du hasard sont coupés ;
 *   · la place où tombe chaque fruit géant, et le fruit (le jeu tire les
 *     deux au sort : on les choisit, comme on choisirait une graine) ;
 *   · le pilote : il suit le tracé (gauche/droite, comme un joueur), et
 *     appuie sur ESPACE à l'entrée de l'allée ;
 *   · le TEMPS : la dernière seconde de la mèche au ralenti, le festin un
 *     peu accéléré.
 * Ce que le teaser affirme est vérifié avant le tournage (SCENE.preparer) :
 * sans la bombe, le même pilote MEURT contre le mur (sansBombe) ; avec elle,
 * la bombe emporte la queue et la tête passe (teasers/frutisnake.js relit les
 * repères et refuse un récit faux).
 *
 * Contrat avec le Node (teasers/frutisnake.js) : await SCENE.preparer(options),
 * puis SCENE.image(i) pour i = 0, 1, 2… — compose l'image i dans la toile
 * #teaser et rend { etape, affiche? } ou { fin: true }. SCENE.sons : les
 * bruitages notés, [instant (s), nom, volume]. SCENE.reperes : l'instant de
 * chaque moment, et les faits du récit.
 */
(function () {
  'use strict';
  const S = window.Studio;
  const C = window.SnakeConst, D = window.SnakeDessin, B = window.SnakeBonus, J = window.SnakeJeu;
  const W = 1080, H = 1920, FPS = 60;
  const PI = Math.PI;
  const toile = document.getElementById('teaser');
  const ctx = toile.getContext('2d');

  // Le jeu, dessiné hors écran à trois fois sa taille (net une fois recadré,
  // même au plus près de la tête). Les dessins sont rasterisés à cette
  // densité (D.poserDensite) : ni flous ni crénelés.
  const KJ = 3;
  const jeuC = document.createElement('canvas');
  jeuC.width = 700 * KJ; jeuC.height = 480 * KJ;
  const jctx = jeuC.getContext('2d');
  // Toute la scène du jeu (700 × 480, le score en haut, la frutibarre en
  // bas) dans l'image verticale, et au-dessus de y ≈ 1520 : sur TikTok,
  // Reels et Shorts, la légende recouvre le bas, les boutons la marge de
  // droite, les onglets les ~120 px du haut.
  const FEN = { x: 70, y: 430, w: 940, h: 645 };
  const HAUT_TEXTE = 275, BAS_TEXTE = 1290;

  /*
   * LE TRACÉ. Un serpent de deux cents anneaux ne se pose pas au compas.
   * Un vrai joueur le replie en allées qui ondulent, se resserrent,
   * s'écartent, finissent chacune à sa place ; ses demi-tours sont des
   * renflements — la tête ne tourne pas plus serré que 26 px de rayon
   * (0,125 rad par tmod à 3,3 px par tmod), et ses allées sont plus serrées
   * que ça. Des allées tirées à la règle, des demi-cercles parfaits : ça se
   * voit tout de suite, et ça sonne faux. Alors on ne DESSINE pas le corps,
   * on le fait TRACER par le moteur, conduit comme au clavier :
   *
   *   · l'itinéraire (tracerRoute) : neuf allées, chacune recopiée à vue de
   *     la précédente — à peu près la même ondulation, plus la sienne, et un
   *     peu de dérive —, des bouts qui ne s'alignent pas ; entre la 4e et la
   *     5e, l'allée laissée libre — le couloir —, fermée à droite par le
   *     grand demi-tour : le cul-de-sac. Puis le bas, le bord gauche,
   *     l'entrée du couloir, où se posera la bombe. Une graine fixe : le même
   *     serpent à chaque tournage ;
   *   · la main (laMain) : elle regarde un peu devant la tête, ne décide que
   *     toutes les quatre images, laisse filer en deçà de 5°, et tient la
   *     touche entre deux décisions — le serpent louvoie autour de
   *     l'itinéraire, à 15 px près, comme sous les doigts d'un joueur ;
   *   · la genèse (genese) : une partie muette, un serpent de 400 anneaux
   *     posé au début de l'itinéraire ; la main le conduit jusqu'à ce qu'il
   *     meure au fond du couloir — soixante secondes de jeu, calculées en
   *     une fraction de seconde. La route de sa tête, c'est TOUT : le corps
   *     du départ en est le début, la suite est ce que la tête va parcourir
   *     (le pilote de la scène la suit à 2 ou 3 px près).
   *
   * Pas de tricherie dans la géométrie : chaque virage du corps est un
   * virage que le moteur a pris, chaque écart entre deux allées un écart où
   * la tête est passée sans se mordre. (Plusieurs graines ont été essayées :
   * avec certaines, la main frôle le mur du bas au dernier demi-tour et la
   * genèse échoue — tracer() le refuse. La 7 est la plus ondulée.)
   */
  const GRAINE = 7;
  function alea32(graine) {
    let a = graine >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let u = a;
      u = Math.imul(u ^ (u >>> 15), u | 1);
      u ^= u + Math.imul(u ^ (u >>> 7), u | 61);
      return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Catmull-Rom par les points de passage, à pas d'un pixel.
  function lisser(wp) {
    const pts = [];
    const P = [wp[0]].concat(wp, [wp[wp.length - 1]]);
    for (let i = 1; i < P.length - 2; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
      const n = Math.max(2, Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y)));
      for (let k = 0; k < n; k++) {
        const u = k / n, u2 = u * u, u3 = u2 * u;
        pts.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
        });
      }
    }
    pts.push(wp[wp.length - 1]);
    return pts;
  }
  function reechantillonner(pts, pas) {
    const r = [pts[0]];
    let reste = 0;
    for (let i = 1; i < pts.length; i++) {
      let a = pts[i - 1];
      const b = pts[i];
      let d = Math.hypot(b.x - a.x, b.y - a.y);
      while (reste + d >= pas) {
        const u = (pas - reste) / d;
        const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
        r.push(p); a = p; d = Math.hypot(b.x - a.x, b.y - a.y); reste = 0;
      }
      reste += d;
    }
    return r;
  }
  function tracerRoute(graine) {
    const al = alea32(graine);
    const entre = (a, b) => a + (b - a) * al();
    // Les neuf allées (y moyen), de haut en bas ; le couloir entre la 4e et la 5e.
    const BASE = [83, 123, 163, 204, 288, 328, 365, 401, 435];
    // L'ondulation propre de chaque allée — trois sinus lents, une dérive,
    // un décalage —, plus une part de celle d'au-dessus (le joueur suit son
    // corps à vue).
    const ondes = [];
    for (let k = 0; k < BASE.length; k++) {
      const sinus = [];
      for (let j = 0; j < 3; j++) sinus.push({ a: entre(1.2, 3.8) / (j + 1) * 1.6, l: entre(160, 420) / (j * 0.6 + 1), p: entre(0, 2 * PI) });
      ondes.push({ sinus, derive: entre(-5, 5), herite: k ? entre(0.45, 0.8) : 0, dy: entre(-2.5, 2.5) });
    }
    const onde = (k, x) => {
      const w = ondes[k];
      let v = w.derive * (x - 350) / 300 + w.dy;
      for (const u of w.sinus) v += u.a * Math.sin(2 * PI * x / u.l + u.p);
      return k ? v + w.herite * onde(k - 1, x) : v;
    };
    const y = (k, x) => BASE[k] + onde(k, x);
    // [gauche, droite] de chaque allée ; la première (le bout de la queue)
    // part de la droite. Le couloir (3 et 4) va plus loin : le cul-de-sac
    // est profond.
    const BOUTS = [[96, 600], [88, 624], [92, 618], [104, 640], [102, 640], [94, 616], [116, 628], [98, 622], [60, 632]];
    const wp = [];
    for (let k = 0; k < BASE.length; k++) {
      const versGauche = k % 2 === 0;
      const [xg, xd] = BOUTS[k];
      const de = versGauche ? xd : xg, a = versGauche ? xg : xd;
      const n = Math.max(2, Math.round(Math.abs(a - de) / 60));
      for (let i = 0; i <= n; i++) {
        if (i === 0 && k > 0) continue;
        const x = de + (a - de) * i / n + (i > 0 && i < n ? entre(-8, 8) : 0);
        wp.push({ x, y: y(k, x) });
      }
      if (k === BASE.length - 1) break;
      // Le demi-tour : un renflement un peu plus large que l'écart.
      const y1 = y(k, a), y2 = y(k + 1, BOUTS[k + 1][versGauche ? 0 : 1]);
      const g = y2 - y1, sens = versGauche ? -1 : 1;
      const R = Math.max(g / 2, 30) + entre(-2, 3);
      wp.push({ x: a + sens * R * 0.72, y: y1 + g * 0.08 });
      wp.push({ x: a + sens * R, y: y1 + g * 0.5 });
      wp.push({ x: a + sens * R * 0.72, y: y2 - g * 0.08 });
    }
    // Le coin du bas, le bord gauche, le coude, le couloir jusqu'au fond.
    const milieu = (x) => (y(3, x) + y(4, x)) / 2;
    wp.push({ x: 40, y: 437 }, { x: 32, y: 400 }, { x: 31, y: 332 });
    wp.push({ x: 33, y: milieu(33) + 22 }, { x: 48, y: milieu(48) + 7 });
    for (let x = 80; x <= 700; x += 52) wp.push({ x: x + entre(-6, 6), y: milieu(x) + entre(-3, 3) });
    return lisser(wp);
  }
  // La main au clavier : une décision toutes les `pas` images, une zone
  // morte de `zone` rad, un point visé `vise` px devant.
  function laMain(pts, pas = 4, zone = 0.09, vise = 26) {
    const m = { k: 0, touche: 0 };
    m.decider = function (s, image) {
      let best = m.k, bd = Infinity;
      for (let j = m.k; j < Math.min(pts.length, m.k + 80); j++) {
        const d = (pts[j].x - s.x) ** 2 + (pts[j].y - s.y) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
      m.k = best;
      if (image % pas === 0) {
        const c = pts[Math.min(pts.length - 1, m.k + vise)];
        let e = Math.atan2(c.y - s.y, c.x - s.x) - s.ang;
        while (e > PI) e -= 2 * PI;
        while (e < -PI) e += 2 * PI;
        m.touche = Math.abs(e) < zone ? 0 : (e > 0 ? 1 : -1);
      }
      return { gauche: m.touche < 0, droite: m.touche > 0, haut: false, bas: false, espace: false, echap: false };
    };
    return m;
  }
  function genese(route) {
    const al = alea32(GRAINE * 7919);
    const g = new window.SnakePartie.Partie({ hasard: (n) => Math.floor(al() * (n || 0)), dims: jeu.dims, fruits: {}, evenement: () => {} });
    g.carte = [];
    g.gen_fruit = () => null;
    const s = g.serpent;
    const p0 = route[0], p1 = route[3];
    s.x = p0.x; s.y = p0.y;
    s.ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    s.queue = [];
    for (let i = 0; i < 6; i++) s.queue.push({ x: p0.x, y: p0.y });
    s.len = 400; s.dist = 0;
    const m = laMain(route);
    const tete = [{ x: s.x, y: s.y }];
    const tm = C.WANTED_FPS / FPS;
    let i = 0;
    for (; i < FPS * 120 && !g.game_over_flag; i++) {
      s.speed = C.SNAKE_DEFAULT_SPEED;      // l'accélération lente, coupée : la vitesse du départ
      g.entree = m.decider(s, i);
      g.fbarre = C.FBARRE_MAX;
      g.main(tm, 1 / FPS);
      tete.push({ x: s.x, y: s.y });
    }
    return { tete, mort: g.game_over_flag ? { x: s.x, y: s.y, t: i / FPS } : null };
  }
  // Remplis par tracer(), avant toute chose.
  let TOUT = null, CUMUL = null, I_POSE = 0, POSE = null, FOND = null, COULOIR_Y = 0, BAGUETTES = [];
  function tracer() {
    const g = genese(tracerRoute(GRAINE));
    TOUT = reechantillonner(g.tete, 1);
    const iBas = TOUT.findIndex((p) => p.x < 50 && p.y > 400);
    I_POSE = TOUT.findIndex((p, i) => i > iBas && p.x >= 66);
    // La genèse doit finir au fond du couloir, pas ailleurs.
    if (!g.mort || iBas < 0 || I_POSE < 0 || g.mort.x < 600 || g.mort.y < 205 || g.mort.y > 285) {
      throw new Error('genèse ratée : ' + JSON.stringify(g.mort));
    }
    POSE = TOUT[I_POSE];
    // Au-delà du point de mort, tout droit : le pilote fonce dans le mur
    // (sans ce bout, il viserait derrière lui une fois le point dépassé).
    const a = TOUT[TOUT.length - 1], b = TOUT[TOUT.length - 9];
    const ux = (a.x - b.x) / Math.hypot(a.x - b.x, a.y - b.y), uy = (a.y - b.y) / Math.hypot(a.x - b.x, a.y - b.y);
    for (let k = 1; k <= 60; k++) TOUT.push({ x: a.x + ux * k, y: a.y + uy * k });
    FOND = { x: a.x + ux * 8, y: a.y + uy * 8 };
    CUMUL = [0];
    for (let i = 1; i < TOUT.length; i++) CUMUL.push(CUMUL[i - 1] + Math.hypot(TOUT[i].x - TOUT[i - 1].x, TOUT[i].y - TOUT[i - 1].y));
    const couloir = TOUT.slice(I_POSE, TOUT.length - 60);
    COULOIR_Y = couloir.reduce((v, p) => v + p.y, 0) / couloir.length;
    // Les baguettes, sur la route de la tête dans le couloir.
    BAGUETTES = [238, 372, 521].map((x) => couloir.find((p) => p.x >= x));
    SCENE.reperes.genese = { secondes: +g.mort.t.toFixed(2), mort: { x: Math.round(g.mort.x), y: Math.round(g.mort.y) } };
  }
  // Après le souffle : tout droit là où était le mur, la remontée par la
  // droite, le haut vers la gauche (les fruits géants, le coffre), la
  // descente par la gauche, le retour vers la droite. Dessinée à la main, un
  // peu de travers, comme le reste.
  const FESTIN_ROUTE = [[646, 238], [664, 210], [662, 178], [640, 152], [606, 138], [556, 134], [502, 139], [448, 133],
    [392, 139], [336, 134], [282, 139], [228, 135], [176, 142], [134, 162], [110, 196], [116, 232], [146, 254], [200, 262],
    [270, 256], [350, 252], [430, 258], [510, 252], [600, 256], [650, 252]];
  function festin() {
    const x = serpent.x, y = serpent.y, a = serpent.ang;
    const wp = [{ x, y }, { x: x + 30 * Math.cos(a), y: y + 30 * Math.sin(a) }].concat(FESTIN_ROUTE.map(([u, v]) => ({ x: u, y: v })));
    return reechantillonner(lisser(wp), 1);
  }
  // Les trois fruits géants que font tomber les baguettes, sur la route du
  // festin — et lesquels : le jeu les tire au sort, mais un fruit géant est
  // touché sur toute sa boîte ×3 (cadresSeTouchent, centrée) ; un grand
  // fruit (le n° 150 : 102 × 66, soit 307 × 199 px) descendait jusque dans
  // le couloir, et la tête l'avalait AVANT le souffle. Une orange, une
  // poire, des prunes : assez petits pour rester au-dessus du couloir
  // (au moins 20 px), trois couleurs. Le coffre (option 5), au bout.
  const GEANTS = [{ x: 636, y: 140, id: 34 }, { x: 470, y: 132, id: 98 }, { x: 330, y: 135, id: 113 }];
  const COFFRE = { x: 225, y: 135 };
  // Quelques fruits ordinaires, là où le corps laisse de la place (loin de
  // lui et de toute la route de la tête : au moins 26 px).
  const DECOR = [[32, 140, 61], [668, 318, 87], [668, 392, 34], [34, 90, 125], [670, 118, 152]];

  const SCENE = { sons: [], reperes: {} };
  let o = null;
  let vue = null, partie = null, serpent = null;
  let pilote = null;             // { futur: [points], k } — le tracé à suivre
  let t = 0;                     // l'instant de l'image en cours (s)
  let horloge = 0;               // l'horloge du jeu (jeu.temps(), l'ondulation)
  let tmodImage = 32 / 60;
  let muet = false;              // la répétition (sansBombe) ne note aucun son
  let etape = null, debutEtape = 0;
  let cam = { x: 350, y: 240, z: 1 }, camDepart = null, suivre = null;
  let secousse = { force: 0, depuis: -10 };
  let eclair = -10;
  const alea = S.hasard(20261221);
  const textes = [];
  const bande = [];
  const PAS_BANDE = 8;
  const REMBOBINE = 1.2;
  // Le souffle : ce qu'il emporte (pour la traînée de feu), et quand.
  let souffle = null;            // { t, x, y, corps: [points], coupe, avant, apres }
  let enChaine = null;           // les éclats d'une même image : leurs sons s'égrènent
  let pointsFestin = 0, scoreAffiche = 0;

  // ── Le son : noté, pas joué ──
  function noter(nom, volume, decale) {
    if (muet) return;
    SCENE.sons.push([Math.round((t + (decale || 0)) * 1000) / 1000, nom, volume == null ? 1 : volume]);
  }
  const sons = {
    setVolume() {}, fade() {}, loop() {}, stop() {}, enable() {}, main() {},
    isPlaying() { return false; },
    play(nom) { sons.playSound(nom); },
    playSound(nom) {
      if (nom === C.SOUND_GAME_OVER) return;
      if (nom === 'explose' && enChaine) {
        // Les ~35 éclats du souffle tombent dans la MÊME image : on les
        // égrène en crépitement (35 ms l'un de l'autre), de plus en plus bas.
        const k = enChaine.n++;
        if (k < 24) noter('explose', 1.6 * Math.pow(0.93, k), k * 0.035);
        return;
      }
      noter(nom, 1);
    },
  };

  // Le « jeu » que la vue attend (game.js, classe Jeu) : ses sons, les
  // cadres des dessins (les hitboxes), la collection de fruits, l'horloge, la
  // toile et sa netteté — et pas de pack (l'assistant payant reste au jeu).
  let jeu = null;
  let entree = { gauche: false, droite: false, haut: false, bas: false, espace: false, echap: false };
  function creerJeu() {
    const m = D.manifeste;
    return {
      sons,
      dims: {
        fruit: (id) => m.cadres.fruits[id] || { w: 20, h: 20 },
        bonus: (id) => m.cadres.options[id] || { w: 20, h: 20 },
        col: m.cadres.col, langueCol: m.cadres.langueCol,
      },
      plateforme: { fruits: {}, tournoi: null, record: 0 },
      pack: null,
      temps: () => horloge,
      tmod: 32 / 60,
      entreesPartie: () => entree,
      canvas: jeuC,
      nettete: KJ,
      scene: { w: C.WIDTH, h: C.HEIGHT },
      impulsionOption() {}, forcerMode() {},
    };
  }

  /*
   * LA POSITION : le serpent posé le long du tracé, la tête `avant` secondes
   * de route avant la bombe. Un point de queue tous les 5 px, cinq par
   * anneau — ce que le moteur fait en avançant.
   */
  let permis = 0;                // les fruits ne naissent que quand on le permet
  // La longueur du serpent : celle du départ (o.avant). Reposé plus loin sur
  // le tracé (le défi), il garde ses anneaux — sa queue a avancé d'autant.
  let LONGUEUR = 0;
  function longueurPour(avant) {
    const sTete = CUMUL[I_POSE] - C.SNAKE_DEFAULT_SPEED * C.WANTED_FPS * avant;
    const iTete = CUMUL.findIndex((v) => v >= sTete);
    return Math.floor((reechantillonner(TOUT.slice(0, iTete + 1), 5).length - 1) / 5);
  }
  function construire(avant, avecBombe) {
    vue = new J.VuePartie(jeu, {});
    geantsPoses = 0;
    vue.trouFx = null;            // pas de terrier : la partie est déjà longue
    partie = vue.partie;
    serpent = partie.serpent;
    // Pas de hasard dans l'arène : ni options (la carte vide du tournoi), ni
    // fruits tirés au sort (seuls naissent ceux qu'on pose, et ceux des
    // baguettes et du coffre).
    partie.carte = [];
    const naitre = partie.gen_fruit.bind(partie);
    partie.gen_fruit = () => (permis > 0 ? naitre() : null);
    partie.fbarre = C.FBARRE_MAX;
    partie.score = o.score;
    const sTete = CUMUL[I_POSE] - C.SNAKE_DEFAULT_SPEED * C.WANTED_FPS * avant;
    const iTete = CUMUL.findIndex((v) => v >= sTete);
    const q = reechantillonner(TOUT.slice(0, iTete + 1), 5);
    serpent.queue = q;
    serpent.len = LONGUEUR;
    const h = q[q.length - 1], h0 = q[q.length - 2];
    serpent.x = h.x; serpent.y = h.y;
    serpent.ang = Math.atan2(h.y - h0.y, h.x - h0.x);
    serpent.dist = 0;
    serpent.redraw = true;
    if (avecBombe) partie.add_slot(new B.Bombe(partie));
    for (const b of BAGUETTES) poserOption(16, b.x, b.y);
    poserOption(5, COFFRE.x, COFFRE.y);
    permis++;
    for (const [x, y, id] of DECOR) {
      const f = partie.gen_fruit();
      f.set_id(id); f.set_pos(x, y); f.time = 1e6;
    }
    permis--;
    pilote = { futur: TOUT.slice(iTete), k: 0, iPose: I_POSE - iTete };
    // Les événements du moteur, écoutés au passage (la vue les reçoit aussi).
    const sur = vue.surEvenement.bind(vue);
    vue.surEvenement = (nom, d) => { ecouter(nom, d); sur(nom, d); };
  }
  function poserOption(id, x, y) {
    const b = partie.niveau.poser_bonus(id, x, y, 1e6);
    partie.evenement('bonusPose', { bonus: b });
    return b;
  }

  /*
   * LA BAGUETTE : le jeu fait naître un fruit géant (×3, dix fois sa valeur)
   * à une place tirée au sort, et le fait tomber de haut (z = 100). On garde
   * tout — sauf la place (celle de la route du festin) et le fruit (voir
   * GEANTS). Le coffre, lui, fait
   * jaillir ses fruits autour de lui, au hasard du jeu.
   */
  let geantsPoses = 0;
  const canne = B.Canne.activate, coffre = B.Coffre.activate;
  function brancherOptions() {
    B.Canne.activate = function (game, x, y) {
      permis++;
      try { canne.call(this, game, x, y); } finally { permis--; }
      if (game !== partie) return;
      const f = game.niveau.fruits[game.niveau.fruits.length - 1];
      if (!f || !f.geant) return;
      const p = GEANTS[Math.min(GEANTS.length - 1, geantsPoses++)];
      f.set_id(p.id);
      f.points_fixes = C.fruit_points(p.id) * 10;
      f.majCadre();
      f.x = p.x; f.y = p.y; f.z = 100;
      f.fall(0.08);
      f.time = 1e6;
      f.teaserGeant = { pose: t, tombe: false };
      if (etape === 'meche') noter('ressort', 0.8);
    };
    B.Coffre.activate = function (game, x, y) {
      permis++;
      try { coffre.call(this, game, x, y); } finally { permis--; }
      if (game === partie && !muet) { SCENE.reperes.coffre = t; secousse = { force: 10, depuis: t }; }
    };
  }

  function ecouter(nom, d) {
    if (muet) return;
    if (nom === 'bombePosee') { SCENE.reperes.pose = t; SCENE.bombe = { x: d.x, y: d.y }; }
    if (nom === 'bombeExplose') {
      // Juste AVANT que le moteur coupe : ce que la bombe va emporter.
      const i = B.coupureBombe(serpent, d.x, d.y);
      const q = serpent.queue;
      const garde = Math.max(0, q.length - i * 5);
      const debut = Math.max(0, q.length - serpent.len * 5);
      souffle = { t, x: d.x, y: d.y, corps: q.slice(debut, garde + 1), coupe: i, avant: serpent.len };
      enChaine = { n: 0 };
    }
    if (nom === 'fruitMange' && d.fruit.geant) {
      SCENE.reperes.geantsManges = (SCENE.reperes.geantsManges || 0) + 1;
      secousse = { force: 12, depuis: t };
      if (SCENE.reperes.geantsManges === 1) SCENE.reperes.jackpot = t;
    }
    if (nom === 'fruitMange' && souffle) pointsFestin += d.points;
  }

  // ── Le pilote : il suit le tracé, gauche/droite, comme un joueur ──
  function piloter(tm) {
    const f = pilote.futur;
    let meilleur = pilote.k, md = Infinity;
    for (let j = pilote.k; j < Math.min(f.length, pilote.k + 60); j++) {
      const d = Math.hypot(f[j].x - serpent.x, f[j].y - serpent.y);
      if (d < md) { md = d; meilleur = j; }
    }
    pilote.k = meilleur;
    SCENE.ecart = Math.max(SCENE.ecart || 0, souffle ? 0 : md);
    const cible = f[Math.min(f.length - 1, pilote.k + 14)];
    let d = Math.atan2(cible.y - serpent.y, cible.x - serpent.x) - serpent.ang;
    while (d > PI) d -= 2 * PI;
    while (d < -PI) d += 2 * PI;
    const pas = serpent.delta_ang * tm;
    return { gauche: d < -pas * 0.5, droite: d > pas * 0.5 };
  }

  // Une image de jeu, à `vitesse` fois le temps réel (le jeu tourne à 32
  // tmod par seconde : 32/60 par image du film).
  function avancerJeu(vitesse, espace) {
    const tm = vitesse * C.WANTED_FPS / FPS, dt = vitesse / FPS;
    const p = piloter(tm);
    entree = { gauche: p.gauche, droite: p.droite, haut: false, bas: false, espace: !!espace, echap: false };
    jeu.tmod = tm;
    tmodImage = tm;
    horloge += dt * 10;
    vue.main(tm, dt);
    enChaine = null;
    // Les points d'un fruit géant montent à deux fois la taille des chiffres :
    // mangé près du bord, le nombre en sortait. On le pose à l'intérieur.
    for (const pp of vue.popups) {
      if (pp.cale) continue;
      pp.cale = true;
      const k = pp.max_size / 100, n = partie.niveau;
      const dx = pp.nombre.largeur * k / 2 + 6, dy = pp.nombre.hauteur * k / 2 + 6;
      pp.x = S.borne(pp.x, n.corner.x + dx, n.corner.x + n.width - dx);
      pp.y = S.borne(pp.y, n.corner.y + dy, n.corner.y + n.height - dy);
    }
  }

  /*
   * LA RÉPÉTITION : avant de tourner, le même départ, le même pilote, SANS
   * appuyer sur ESPACE. Le teaser dit « cul-de-sac » : le serpent doit y
   * mourir. (Le moteur tourne seul, rien ne se dessine ni ne sonne.)
   */
  function repeter(avant) {
    muet = true;
    construire(avant, true);
    let mort = null;
    for (let i = 0; i < FPS * 12 && mort == null; i++) {
      avancerJeu(1, false);
      if (partie.game_over_flag) mort = i / FPS;
    }
    const tete = { x: Math.round(serpent.x), y: Math.round(serpent.y) };
    muet = false;
    return { mort, tete };
  }

  // ── La caméra ──
  function viser(cible, duree) { camDepart = { de: Object.assign({}, cam), a: cible, debut: t, duree }; suivre = null; }
  function bougerCamera() {
    if (suivre) {
      // Suivre la tête, en regardant un peu devant elle.
      const v = suivre;
      const cx = serpent.x + Math.cos(serpent.ang) * v.avance, cy = v.y == null ? serpent.y : v.y;
      cam.x += (cx - cam.x) * v.raideur; cam.y += (cy - cam.y) * v.raideur; cam.z += (v.z - cam.z) * v.raideur;
      return;
    }
    if (!camDepart) return;
    const u = S.douce(S.lin(t, camDepart.debut, camDepart.debut + camDepart.duree));
    const d = camDepart.de, a = camDepart.a;
    cam = { x: d.x + (a.x - d.x) * u, y: d.y + (a.y - d.y) * u, z: d.z + (a.z - d.z) * u };
    if (u >= 1) camDepart = null;
  }
  function source() {
    const w = C.WIDTH / cam.z, h = C.HEIGHT / cam.z;
    return { x: S.borne(cam.x - w / 2, 0, C.WIDTH - w), y: S.borne(cam.y - h / 2, 0, C.HEIGHT - h), w, h };
  }

  // ── Les étapes ──
  let img = 0, imageEtape = 0, entreeEtape = false;
  function changer(nom) { etape = nom; imageEtape = img + 1; debutEtape = imageEtape / FPS; SCENE.reperes[nom] = debutEtape; }
  const dans = () => t - debutEtape;
  function poser(lignes, y, debut, finT, extra) {
    textes.push(Object.assign({ lignes, y, debut, fin: finT == null ? Infinity : finT }, extra || {}));
  }
  function effacer(ids, delai) {
    for (const x of textes) if (!ids || ids.includes(x.id)) x.fin = Math.min(x.fin, t + (delai || 0.12));
  }
  const meche = () => (vue.bombes[0] && !vue.bombes[0].explose ? vue.bombes[0].meche : null);

  SCENE.preparer = async function (opts) {
    o = opts;
    D.poserDensite(KJ);
    await D.chargerManifeste();
    for (const lot of ['menu', 'arene', 'fruits2', 'suites']) await D.chargerLot(lot);
    await D.precharger(['fruits', 'options', 'slot', 'tete', 'chiffresVert', 'chiffresRouge', 'chiffresJaune',
      'qparticule', 'bombe', 'langue', 'barreScore', 'fbarre', 'title', 'beurk']);
    D.amorcerAnimations(['options', 'slot']);
    jeu = creerJeu();
    await preparerLogo();
    brancherOptions();
    // Le décor composé (dessinerFondArene) a besoin de ses deux dessins.
    await new Promise((res) => {
      const essai = () => {
        const pf = D.manifeste.cadres.playField;
        if (D.rendreFichier('backgroundBord.svg', pf.bord, 1) && D.rendreFichier('backgroundField.svg', pf.champ, 1)) res();
        else setTimeout(essai, 30);
      };
      essai();
    });

    // Le corps, tracé par le moteur (la genèse).
    tracer();
    LONGUEUR = longueurPour(o.avant);
    // La répétition sans bombe : le cul-de-sac est-il vrai ?
    const r = repeter(o.avant);
    SCENE.reperes.sansBombe = r.mort;
    SCENE.reperes.teteMort = r.tete;
    SCENE.ecart = 0;

    // Le vrai départ.
    construire(o.avant, true);
    SCENE.reperes.longueur = serpent.len;
    cam = { x: serpent.x - 40, y: serpent.y - 30, z: 2.5 };
    changer('accroche');
    poser([['La situation', { taille: 108 }], ['est *critique*.', { taille: 108, accent: '#ff4b3a' }]], HAUT_TEXTE, -0.12, null, { id: 'accroche' });
    // Laisser les dessins du premier plan se rasteriser (les suites
    // d'animation des options se décodent au premier besoin).
    for (let i = 0; i < 3; i++) {
      jctx.setTransform(KJ, 0, 0, KJ, 0, 0);
      vue.dessiner(jctx);
      await new Promise((res) => setTimeout(res, 120));
    }
    return { longueur: serpent.len, sansBombe: r.mort };
  };

  function avancerScene() {
    entreeEtape = img === imageEtape;
    switch (etape) {
      case 'accroche': {
        const d = dans();
        if (entreeEtape) {
          // La caméra recule : la tête, puis le serpent entier.
          camDepart = { de: Object.assign({}, cam), a: { x: 350, y: 240, z: 1 }, debut: 0.2, duree: 1.6 };
          poser([[String(SCENE.reperes.longueur), { taille: 190, couleur: '#ffe066' }], ['anneaux', { taille: 64, couleur: '#e8ffd8' }]],
            BAS_TEXTE - 10, 0.75, 1.95, { id: 'longueur', gros: true, interligne: 0.95 });
        }
        bougerCamera();
        avancerJeu(1);
        if (d >= 2.0) changer('question');
        break;
      }
      case 'question': {
        const d = dans();
        if (entreeEtape) {
          effacer(['accroche'], 0);
          poser([['Comment t\'en', { taille: 108 }], ['*sortirais*-tu ?', { taille: 108 }]], HAUT_TEXTE, t + 0.1, null, { id: 'question', battement: true });
          viser({ x: 350, y: COULOIR_Y, z: 1.04 }, 1.4);
        }
        for (const [k, at] of [[3, 0.3], [2, 0.9], [1, 1.5]]) {
          if (!SCENE.reperes['decompte' + k] && d >= at) {
            SCENE.reperes['decompte' + k] = t;
            noter('selmenu', 1.3);
            poser([[String(k), { taille: 210, couleur: '#ffe066' }]], BAS_TEXTE, t, t + 0.5, { id: 'n' + k, gros: true });
          }
        }
        bougerCamera();
        // ESPACE à l'entrée de l'allée, quand la tête passe le point de pose.
        const ici = pilote.k >= pilote.iPose;
        avancerJeu(1, ici);
        if (SCENE.bombe) {
          effacer(['question'], 0);
          SCENE.reperes.espace = t;
          changer('meche');
        }
        break;
      }
      case 'meche': {
        const d = dans();
        const m = meche();
        if (entreeEtape) {
          poser([['*Suspens*…', { taille: 150, angle: -0.03 }]], HAUT_TEXTE, t + 0.15, null, { id: 'suspens', battement: true });
          secousse = { force: 8, depuis: t };
          noter('dynamite', 0.55);
          suivre = { avance: 120, y: COULOIR_Y - 5, z: 1.42, raideur: 0.06 };
        }
        // Les secondes de la mèche, en grand (les vraies : celles du jeu).
        if (m != null) {
          const n = Math.ceil(m - 1e-6);
          if (n >= 1 && n <= 5 && SCENE.seconde !== n) {
            SCENE.seconde = n;
            SCENE.reperes['meche' + n] = t;
            noter('selmenu', n === 1 ? 1.6 : 1.2);
            effacer(['s' + (n + 1)], 0);
            poser([[String(n), { taille: 230 + (5 - n) * 14, couleur: n <= 2 ? '#ff5a3c' : '#ffd84a' }]], BAS_TEXTE + 10, t, null, { id: 's' + n, gros: true, secoue: n <= 2 });
          }
        }
        // La dernière seconde au ralenti ; la caméra recule pour montrer le
        // mur, la tête, la bombe — et le serpent entier, qui va partir.
        let v = 1;
        if (m != null && m < 0.75) {
          v = 0.36;
          if (!SCENE.reperes.ralenti) { SCENE.reperes.ralenti = t; viser({ x: 350, y: 240, z: 1 }, 0.7); }
        }
        bougerCamera();
        avancerJeu(v);
        if (souffle) {
          // Le souffle, dès l'image où il part : l'éclair, la secousse, le
          // grand bruit (les éclats du jeu crépitent par-dessus).
          effacer(null, 0);
          eclair = t;
          secousse = { force: 34, depuis: t };
          noter('dynamite', 1.4);
          SCENE.reperes.coupe = souffle.coupe;
          SCENE.reperes.avant = souffle.avant;
          SCENE.reperes.apres = serpent.len;
          SCENE.reperes.teteBoum = { x: Math.round(serpent.x), y: Math.round(serpent.y) };
          changer('boum');
        }
        break;
      }
      case 'boum': {
        const d = dans();
        if (entreeEtape) {
          poser([['*BOUM* !', { taille: 190, accent: '#ffb02e', angle: -0.05, largeurMax: 940 }]], HAUT_TEXTE, t + 0.02, t + 1.25, { id: 'boum', secoue: true, gros: true });
          poser([['−' + (souffle.avant - serpent.len), { taille: 170, couleur: '#ff8a5c' }], ['anneaux', { taille: 64, couleur: '#ffe1d0' }]],
            BAS_TEXTE - 10, t + 0.25, t + 1.4, { id: 'perte', gros: true, interligne: 0.95 });
          pilote = { futur: festin(), k: 0 };
          camDepart = null; suivre = null;
        }
        // L'impact se fige un instant, puis le festin, un peu accéléré.
        const v = d < 0.35 ? 0.2 : Math.min(1.55, 0.2 + (d - 0.35) * 3);
        if (d > 0.6 && !suivre) suivre = { avance: 90, z: 1.22, raideur: 0.05 };
        // « Jackpot ! » quand le premier fruit géant est mangé — mais « BOUM ! »
        // reste au moins une seconde, et s'efface tout à fait (0,2 s) avant :
        // deux textes fondus l'un dans l'autre ne se lisent pas.
        if (SCENE.reperes.jackpot && !SCENE.jackpotPose && d >= 0.8) {
          SCENE.jackpotPose = t + 0.22;
          effacer(['boum', 'perte'], 0);
          poser([['*Jackpot* !', { taille: 170, accent: '#ffe066', angle: -0.04, largeurMax: 940 }]], HAUT_TEXTE, SCENE.jackpotPose, null, { id: 'jackpot', battement: true });
        }
        bougerCamera();
        avancerJeu(v);
        if (d >= o.festin) changer('rembobine');
        break;
      }
      case 'rembobine': {
        // La bande repasse à l'envers ; pendant ce temps, la partie est
        // reposée à la position critique (la question), bombe en main.
        const d = dans();
        if (entreeEtape) {
          effacer(null, 0);
          souffle = null; SCENE.bombe = null;
          construire(o.avant - SCENE.reperes.question, true);
          SCENE.reperes.retour = Math.round(serpent.len);
        }
        if (d >= REMBOBINE) changer('defi');
        break;
      }
      case 'defi': {
        const d = dans();
        if (entreeEtape) {
          eclair = t;
          secousse = { force: 10, depuis: t };
          cam = { x: 350, y: COULOIR_Y, z: 1.04 }; camDepart = null; suivre = null;
          viser({ x: 350, y: COULOIR_Y, z: 1.1 }, 2.4);
          noter('selmenu', 1.2);
          poser([['Tu aurais', { taille: 116 }], ['*trouvé* ?', { taille: 132 }]], HAUT_TEXTE, t + 0.1, null, { id: 'defi', battement: true });
        }
        bougerCamera();
        avancerJeu(1);
        if (d >= 2.4) changer('carton');
        break;
      }
      case 'carton': {
        const d = dans();
        if (entreeEtape) { effacer(null, 0.05); noter('option', 1.2); }
        bougerCamera();
        avancerJeu(1);
        if (d >= 3.4) changer('fin');
        break;
      }
      default: break;
    }
    if (partie.game_over_flag && etape !== 'fin') SCENE.reperes.mortEn = SCENE.reperes.mortEn || etape;
  }

  function formater(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

  // ── Les effets posés SUR le jeu (dans ses coordonnées : ils suivent la caméra) ──
  function dessinerSurLeJeu() {
    jctx.save();
    jctx.setTransform(KJ, 0, 0, KJ, 0, 0);
    const n = partie.niveau;
    jctx.beginPath();
    jctx.rect(n.corner.x, n.corner.y, n.width, n.height);
    jctx.clip();
    // Les baguettes brillent : c'est ce qui attire le serpent dans l'allée.
    if (etape === 'accroche' || etape === 'question' || etape === 'meche' || etape === 'defi' || etape === 'carton') {
      for (const b of n.bonuses) {
        if (b.id !== 16) continue;
        const r = 22 + 4 * Math.sin(t * 7 + b.x);
        const g = jctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, r);
        g.addColorStop(0, 'rgba(255,245,170,0.75)');
        g.addColorStop(1, 'rgba(255,220,80,0)');
        jctx.globalCompositeOperation = 'lighter';
        jctx.fillStyle = g;
        jctx.beginPath(); jctx.arc(b.x, b.y, r, 0, 2 * PI); jctx.fill();
        jctx.globalCompositeOperation = 'source-over';
      }
    }
    // Le bout de l'allée : le cul-de-sac bat en rouge, de la question au souffle.
    if (etape === 'question' || etape === 'meche' || etape === 'defi') {
      const p = 0.55 + 0.45 * Math.sin(t * PI * 2 * 2.2);
      const u = etape === 'question' ? S.lin(dans(), 0.4, 0.9) : 1;
      const g = jctx.createRadialGradient(FOND.x, FOND.y, 4, FOND.x, FOND.y, 62);
      g.addColorStop(0, `rgba(255,40,30,${0.55 * p * u})`);
      g.addColorStop(1, 'rgba(255,40,30,0)');
      jctx.fillStyle = g;
      jctx.beginPath(); jctx.arc(FOND.x, FOND.y, 62, 0, 2 * PI); jctx.fill();
    }
    // La bombe posée : la zone du souffle, qui bat de plus en plus vite.
    const m = meche();
    if (m != null && SCENE.bombe) {
      const b = SCENE.bombe;
      const freq = 1.2 + (C.TIME_BOMBE - m) * 0.9;
      SCENE.phase = (SCENE.phase || 0) + freq * tmodImage / C.WANTED_FPS * 2 * PI;
      const p = 0.5 + 0.5 * Math.sin(SCENE.phase);
      const g = jctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, C.RAYON_BOMBE);
      g.addColorStop(0, `rgba(255,90,40,${0.10 + 0.10 * p})`);
      g.addColorStop(0.8, `rgba(255,60,30,${0.12 + 0.12 * p})`);
      g.addColorStop(1, 'rgba(255,60,30,0)');
      jctx.fillStyle = g;
      jctx.beginPath(); jctx.arc(b.x, b.y, C.RAYON_BOMBE, 0, 2 * PI); jctx.fill();
      jctx.lineWidth = 2.5;
      jctx.strokeStyle = `rgba(255,${Math.round(140 - 90 * p)},60,${0.55 + 0.4 * p})`;
      jctx.beginPath(); jctx.arc(b.x, b.y, C.RAYON_BOMBE, 0, 2 * PI); jctx.stroke();
    }
    // La bombe elle-même. Le jeu la dessine SOUS le serpent — posée à la
    // tête, le corps la recouvre aussitôt — : on la remontre par-dessus, un
    // peu grossie, l'étincelle de la mèche qui crépite.
    if (m != null && SCENE.bombe) {
      const b = SCENE.bombe;
      const k = 1.35;
      const cd = D.cadre('bombe', 1);
      jctx.save();
      jctx.shadowColor = 'rgba(0,0,0,0.45)'; jctx.shadowBlur = 6; jctx.shadowOffsetY = 2;
      D.poser(jctx, 'bombe', 1, b.x, b.y + 6, k, k, 0);
      jctx.restore();
      if (cd) {
        const sx = b.x + (cd.x + cd.w * 0.62) * k, sy = b.y + 6 + cd.y * k + 3;
        const r = 7 + 3 * alea();
        const g = jctx.createRadialGradient(sx, sy, 0, sx, sy, r * 2.2);
        g.addColorStop(0, 'rgba(255,255,220,1)');
        g.addColorStop(0.35, 'rgba(255,200,60,0.9)');
        g.addColorStop(1, 'rgba(255,120,20,0)');
        jctx.globalCompositeOperation = 'lighter';
        jctx.fillStyle = g;
        jctx.beginPath(); jctx.arc(sx, sy, r * 2.2, 0, 2 * PI); jctx.fill();
        jctx.globalCompositeOperation = 'source-over';
      }
    }
    // Le souffle : l'onde qui part de la bombe, et le corps emporté qui
    // brûle d'un trait, de la bombe au bout de la queue.
    if (souffle && t - souffle.t < 0.9) {
      const d = t - souffle.t;
      const u = S.sortie(S.borne(d / 0.55, 0, 1));
      jctx.save();
      jctx.globalAlpha = 1 - S.borne(d / 0.55, 0, 1);
      jctx.lineWidth = 14 * (1 - u) + 2;
      jctx.strokeStyle = '#fff3c4';
      jctx.shadowColor = 'rgba(255,170,60,1)'; jctx.shadowBlur = 18;
      jctx.beginPath(); jctx.arc(souffle.x, souffle.y, 20 + 420 * u, 0, 2 * PI); jctx.stroke();
      jctx.restore();
      const al = 1 - S.borne(d / 0.7, 0, 1);
      if (al > 0 && souffle.corps.length > 1) {
        jctx.save();
        jctx.lineCap = 'round'; jctx.lineJoin = 'round';
        jctx.globalCompositeOperation = 'lighter';
        for (const [l, c] of [[30, `rgba(255,120,30,${0.55 * al})`], [14, `rgba(255,230,150,${0.9 * al})`]]) {
          jctx.lineWidth = l * (0.4 + 0.6 * al);
          jctx.strokeStyle = c;
          jctx.beginPath();
          souffle.corps.forEach((p, i) => (i ? jctx.lineTo(p.x, p.y) : jctx.moveTo(p.x, p.y)));
          jctx.stroke();
        }
        jctx.restore();
      }
    }
    jctx.restore();
  }

  // ── L'image ──
  function dessiner() {
    if (etape === 'rembobine') { dessinerRembobinage(dans()); return; }
    jctx.setTransform(KJ, 0, 0, KJ, 0, 0);
    vue.dessiner(jctx);
    dessinerSurLeJeu();
    jctx.setTransform(1, 0, 0, 1, 0, 0);

    const src = source();
    const srcPx = { x: src.x * KJ, y: src.y * KJ, w: src.w * KJ, h: src.h * KJ };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    S.fond(ctx, jeuC, { x: 0, y: 0, w: jeuC.width, h: jeuC.height }, {});

    const ds = t - secousse.depuis;
    const amp = secousse.force * Math.max(0, 1 - ds / 0.3);
    const dec = { x: (alea() - 0.5) * 2 * amp, y: (alea() - 0.5) * 2 * amp };

    const pouls = 0.65 + 0.35 * Math.sin(t * PI * 2 * 1.8);
    const m = meche();
    let danger = 0;
    if (etape === 'question') danger = 0.6 * pouls * S.lin(dans(), 0.3, 1);
    if (etape === 'meche') danger = (m != null && m < 2 ? 1 : 0.6) * pouls;
    if (etape === 'defi') danger = 0.6 * pouls;
    const carton = etape === 'carton' || etape === 'fin';
    const dc = carton ? dans() : 0;

    ctx.save();
    ctx.globalAlpha = 1 - (carton ? 0.6 + 0.25 * S.douce(S.lin(dc, 0, 0.35)) : 0);
    S.fenetre(ctx, jeuC, srcPx, FEN, { decalage: dec, danger, liseret: danger > 0.2 ? `rgba(255,${Math.round(200 - 120 * danger)},${Math.round(180 - 140 * danger)},0.9)` : null });
    ctx.restore();

    // L'éclair (la pose, le souffle, le retour) : un voile blanc bref.
    if (t - eclair < 0.16) {
      ctx.save();
      ctx.globalAlpha = 0.5 * (1 - (t - eclair) / 0.16);
      ctx.fillStyle = '#fffbe6';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // La touche ESPACE, enfoncée au moment de la pose.
    if (SCENE.reperes.espace != null && t - SCENE.reperes.espace < 1.3 && (etape === 'meche')) {
      const d = t - SCENE.reperes.espace;
      dessinerTouche(W / 2, FEN.y + FEN.h + 75, d < 0.18, S.pop(t, SCENE.reperes.espace - 0.12, 0.2), S.fondu(d, 1.0, 0.3));
    }

    // Les points du festin, qui courent après le vrai compte.
    if (etape === 'boum' && pointsFestin > 0 && SCENE.jackpotPose && t >= SCENE.jackpotPose) {
      scoreAffiche += Math.max(1, (pointsFestin - scoreAffiche) * 0.2);
      if (scoreAffiche > pointsFestin) scoreAffiche = pointsFestin;
      const p = S.pop(t, SCENE.jackpotPose + 0.1, 0.25);
      S.texte(ctx, '+' + formater(scoreAffiche), W / 2, BAS_TEXTE - 30, { taille: 170, echelle: p.echelle, alpha: p.alpha, couleur: '#ffffff', largeurMax: 900 });
      S.texte(ctx, 'points', W / 2, BAS_TEXTE + 85, { taille: 62, alpha: p.alpha, couleur: '#e8ffd8' });
    }

    // Les textes posés.
    for (const x of textes) {
      if (t < x.debut - 0.001 || t > x.fin + 0.3) continue;
      const p = S.pop(t, x.debut, x.gros ? 0.18 : 0.24);
      const al = p.alpha * (t > x.fin ? S.fondu(t, x.fin, 0.2) : 1);
      if (al <= 0) continue;
      const battement = x.battement ? 1 + 0.035 * Math.sin((t - x.debut) * PI * 2 * 1.6) : 1;
      const sec = x.secoue && t - x.debut < 0.35 ? (alea() - 0.5) * 18 * (1 - (t - x.debut) / 0.35) : 0;
      const n = x.lignes.length;
      let y0 = x.y - (n - 1) / 2 * 1.12 * (x.lignes[0][1].taille || 100);
      x.lignes.forEach(([l, lo], i) => {
        const taille = lo.taille || 100;
        if (i > 0) y0 += ((x.lignes[i - 1][1].taille || 100) * 0.5 + taille * 0.5) * (x.interligne || 1.12);
        S.texte(ctx, l, (x.x || W / 2) + sec, y0, Object.assign({}, lo, { echelle: p.echelle * battement, alpha: al }));
      });
    }

    if (carton) dessinerCarton(dc);
  }

  // La touche ESPACE (la pastille de l'appel final), qui s'enfonce.
  function dessinerTouche(x, y, enfoncee, p, al) {
    if (p.alpha <= 0 || al <= 0) return;
    // (En capitales, la fonte des titres devient illisible : une Impact.)
    S.pastille(ctx, 'ESPACE', x, y + (enfoncee ? 8 : 0), { taille: 62, police: '"Impact SW"', echelle: p.echelle * (enfoncee ? 0.92 : 1), alpha: p.alpha * al });
  }

  // Le rembobinage : la bande gardée, à l'envers (comme le teaser de Swapou).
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
  function garderImage() {
    const c = document.createElement('canvas');
    c.width = W / 2; c.height = H / 2;
    c.getContext('2d').drawImage(toile, 0, 0, W / 2, H / 2);
    bande.push(c);
  }

  // Le carton final : le logo du jeu, le défi, l'appel.
  function dessinerCarton(d) {
    ctx.save();
    ctx.globalAlpha = S.douce(S.lin(d, 0, 0.35));
    ctx.fillStyle = 'rgba(10,28,8,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    // Le logo : le lettrage du titre du jeu (voir preparerLogo).
    if (logo) {
      const p = S.pop(d, 0.12, 0.32);
      const lw = 700, lh = lw * logo.height / logo.width;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(W / 2, 545);
      ctx.rotate(-0.04);
      ctx.scale(p.echelle, p.echelle);
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
      ctx.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
      ctx.restore();
    }
    const l0 = S.pop(d, 0.4, 0.26), l1 = S.pop(d, 0.7, 0.24), l2 = S.pop(d, 0.85, 0.24), l3 = S.pop(d, 1.05, 0.24), l4 = S.pop(d, 1.3, 0.3);
    S.texte(ctx, '*Prouve*-le.', W / 2, 860, { taille: 150, echelle: l0.echelle, alpha: l0.alpha, accent: '#ffe066', angle: -0.03 });
    S.texte(ctx, 'Joue *gratuitement*', W / 2, 1010, { taille: 88, echelle: l1.echelle, alpha: l1.alpha, accent: '#ffe066' });
    S.texte(ctx, 'sur *Frutiparc*', W / 2, 1110, { taille: 88, echelle: l2.echelle, alpha: l2.alpha, accent: '#ffb02e' });
    // (Vrai : le Challenge de Frutisnake a son classement du jour.)
    S.texte(ctx, 'Un classement *chaque jour*', W / 2, 1225, { taille: 60, echelle: l3.echelle, alpha: l3.alpha, couleur: '#e8ffd8' });
    const pulse = 1 + 0.045 * Math.sin(Math.max(0, d - 1.5) * PI * 2 * 1.4);
    S.pastille(ctx, o.appel || 'Lien en bio', W / 2, 1360, { taille: 76, echelle: l4.echelle * pulse, alpha: l4.alpha });
  }

  /*
   * LE LOGO. Le titre du menu (title001.svg) dit « Frutisnake 2 » — le
   * « 2 » est un grand paraphe à droite. Sur Frutiparc le jeu s'appelle
   * Frutisnake (et Frutisnake 2 VK est un autre jeu) : on ne garde que le
   * lettrage. Le SVG est peint en grand, et coupé au plus large vide de
   * colonnes entre le mot et le paraphe (cherché, pas mesuré à l'œil).
   */
  let logo = null;
  async function preparerLogo() {
    const im = new Image();
    im.src = '/snake3/sprites/title001.svg';
    await im.decode();
    const c = document.createElement('canvas');
    c.width = 2400; c.height = Math.round(2400 * im.naturalHeight / im.naturalWidth);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, c.width, c.height);
    const px = x.getImageData(0, 0, c.width, c.height).data;
    const plein = (col) => { for (let y = 0; y < c.height; y++) if (px[(y * c.width + col) * 4 + 3] > 8) return true; return false; };
    let meilleur = null, debut = -1;
    for (let col = Math.round(c.width * 0.4); col < Math.round(c.width * 0.85); col++) {
      if (!plein(col)) { if (debut < 0) debut = col; continue; }
      if (debut >= 0 && (!meilleur || col - debut > meilleur.l)) meilleur = { x: debut, l: col - debut };
      debut = -1;
    }
    if (!meilleur) throw new Error('le titre du jeu n’a plus de vide entre le mot et le « 2 »');
    // Le mot seul, rogné à ses bords (haut et bas compris).
    let gauche = 0, haut = c.height, bas = 0;
    while (gauche < meilleur.x && !plein(gauche)) gauche++;
    for (let y = 0; y < c.height; y++) {
      for (let col = gauche; col < meilleur.x; col++) {
        if (px[(y * c.width + col) * 4 + 3] > 8) { haut = Math.min(haut, y); bas = Math.max(bas, y); break; }
      }
    }
    const l = document.createElement('canvas');
    l.width = meilleur.x - gauche + 8; l.height = bas - haut + 9;
    l.getContext('2d').drawImage(c, gauche - 4, haut - 4, l.width, l.height, 0, 0, l.width, l.height);
    logo = l;
    SCENE.reperes.logo = { coupe: Math.round(meilleur.x / c.width * 1000) / 1000, vide: meilleur.l };
  }

  // Les fruits géants qui touchent le sol : une petite secousse.
  // (Le « +31 300 » de la bouchée, c'est le jeu qui l'affiche, en grand.)
  function surveillerChutes() {
    for (const f of partie.niveau.fruits) {
      const g = f.teaserGeant;
      if (g && !g.tombe && f.z === 0 && !f.moving) {
        g.tombe = true;
        if (etape !== 'meche') continue;
        secousse = { force: Math.max(secousse.force * Math.max(0, 1 - (t - secousse.depuis) / 0.3), 9), depuis: t };
        noter('fdisp', 0.5);
        SCENE.reperes['geant' + geantsPoses] = t;
      }
    }
  }

  SCENE.image = function (i) {
    img = i;
    t = i / FPS;
    if (etape === 'fin') return { fin: true };
    avancerScene();
    if (etape === 'fin') return { fin: true };
    surveillerChutes();
    dessiner();
    const filme = etape === 'question' || etape === 'meche' || etape === 'boum';
    if (filme && img % PAS_BANDE === 0) garderImage();
    const r = { etape };
    if (o.affiches) {
      if (etape === 'meche' && SCENE.seconde === 2 && !SCENE.afficheMeche) { SCENE.afficheMeche = true; r.affiche = 'meche'; }
      if (etape === 'boum' && Math.abs(dans() - 0.1) < 0.5 / FPS) r.affiche = 'boum';
    }
    return r;
  };

  window.SCENE = SCENE;
})();

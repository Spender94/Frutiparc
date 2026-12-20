/*
 * Teaser Swapou — LA SCÈNE (côté page de studio).
 *
 * L'histoire, en cinq temps (vertical 1080 × 1920, 60 images par seconde) :
 *
 *   1. L'EMPILEMENT (≈ 2,5 s). La partie démarre et file en accéléré : l'IA du
 *      jeu laisse le plateau se remplir, ligne après ligne, jusqu'en haut.
 *      « On remplit TOUT le plateau… » — « …exprès. » Le cadre rougit avec le
 *      danger.
 *   2. LA QUESTION (≈ 2,4 s). Plus une case de marge. Le curseur hésite d'une
 *      paire à l'autre ; « Tu jouerais où ? », compte à rebours 3 · 2 · 1.
 *      Celui qui regarde cherche — et reste.
 *   3. LE COUP. Le curseur file sur la bonne paire (tout en haut à droite :
 *      on ne l'aurait pas vue), la caméra s'y resserre, clic.
 *   4. LA CASCADE (≈ 6 s). Vingt-six phases d'explosions en chaîne : la
 *      première au ralenti, puis de plus en plus vite ; « COMBO ×N » saute à
 *      chaque phase, le score grimpe, l'image tremble.
 *   5. LE BILAN, puis le CARTON. « +5 395 points — en UN SEUL coup. » Le logo,
 *      « Joue gratuitement sur Frutiparc », « Un classement chaque jour » (le Challenge),
 *      et l'appel : « Lien en bio » (ou l'adresse donnée).
 *
 * La partie est VRAIE : la graine du serveur et le journal des coups de l'IA
 * (analyse.js), rejoués par le pilote de revoir.js — le même que la page
 * d'admin « Revoir une partie ». Seul le TEMPS est monté : accéléré,
 * suspendu, ralenti. Le jeu, lui, n'est pas touché : sa logique ne dépend
 * pas du pas d'image (test/swapouRejeu.test.js).
 *
 * Contrat avec le Node (teasers/swapou.js) : SCENE.preparer(options), puis
 * SCENE.image(i) pour i = 0, 1, 2… — compose l'image i dans la toile
 * #teaser et rend { etape, affiche? } ou { fin: true }. SCENE.sons : les
 * bruitages notés, [instant (s), nom, volume].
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
  // les onglets les ~120 px du haut. Ce qui doit se lire (le compteur, la
  // chute) reste au-dessus de y ≈ 1520.
  const FEN = { x: 70, y: 410, w: 940, h: 940 };
  const HAUT_TEXTE = 275, BAS_TEXTE = 1460;

  const SCENE = { sons: [], reperes: {} };
  let o = null, rejeu = null, chal = null;
  let t = 0;                      // l'instant de l'image en cours (s)
  let etape = null, debutEtape = 0;
  let souris = { x: 392, y: 300 }, geste = null, clic = -10;
  let cam = { x: 392, y: 240, z: 1 };
  let secousse = { force: 0, depuis: -10 };
  let phasesVues = 0, dernierePhase = -10;
  let scoreAffiche = 0;
  const alea = S.hasard(424242);
  const textes = [];              // { lignes, debut, fin, y, taille, … }

  // ── Le son : noté, pas joué ──
  function noter(nom, volume) { SCENE.sons.push([Math.round(t * 1000) / 1000, nom, volume == null ? 1 : volume]); }

  // ── Le jeu ──
  function avancerJeu(vitesse) {
    const tm = vitesse * 40 / FPS;
    SW.tmod = tm; SW.deltaT = tm / 40;
    SW.Manager.main(tm, tm / 40);
  }
  function hauteur() {
    const lv = chal.player.level;
    let h = 0;
    for (let x = 0; x < lv.width; x++) {
      const col = lv.fruits[x] || [];
      for (let y = 0; y < lv.height; y++) if (col[y]) { h = Math.max(h, lv.height - y); break; }
    }
    return h;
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
  const versEcran = (p, src) => ({ x: FEN.x + (p.x - src.x) / src.w * FEN.w, y: FEN.y + (p.y - src.y) / src.h * FEN.h });

  // Changer d'étape : la nouvelle commence à l'image SUIVANTE, et sa
  // première image a `entree` vrai (le moment de poser ses textes).
  let img = 0, imageEtape = 0, entree = false;
  function changer(nom) { etape = nom; imageEtape = img + 1; debutEtape = imageEtape / FPS; SCENE.reperes[nom] = debutEtape; }
  const dans = () => t - debutEtape;

  // Un texte à l'écran : `lignes` [[texte, options]…] centrées autour de y.
  function poser(lignes, y, debut, fin, extra) {
    textes.push(Object.assign({ lignes, y, debut, fin: fin == null ? Infinity : fin }, extra || {}));
  }

  SCENE.preparer = function (opts) {
    o = opts;
    A.play = function (nom) { noter(nom, 1); };
    A.playMusic = function () {};
    A.stopMusic = function () {};
    SW.Manager.init('');
    SW.setCanvasScale(KJ);
    rejeu = new R.Rejeu(SW, { graine: o.graine, perso: o.perso, coups: o.coups, essai: false });
    chal = rejeu.chal;
    souris = { x: 392, y: 330 };
    changer('empile');
    // 1. L'accroche, là dès la première image.
    // (Les capitales de la fonte du jeu sont des lettres ornées, peu lisibles
    // sur un téléphone : les mots forts sont en minuscules, et en couleur.)
    poser([['On remplit *tout*', { taille: 124 }], ['le plateau…', { taille: 124 }]], HAUT_TEXTE, -0.12, null, { id: 'accroche' });
    return { heros: o.heros };
  };

  /*
   * LE TEMPS DE LA CASCADE. La vitesse du jeu suit la phase atteinte : la
   * première explosion au ralenti — on voit ce qui se passe —, puis de plus
   * en plus vite, et les deux dernières un peu moins, pour qu'on les voie
   * tomber. Ramenée vers sa cible en douceur (pas de saut de vitesse).
   */
  let vitesseCascade = 1;
  function cibleCascade(n) {
    if (n === 0) return 1.1;                                   // l'échange
    if (t - SCENE.reperes.premiere < 0.7) return 0.35;         // la première explosion, au ralenti
    if (n <= 2) return 1.5;
    if (n <= 4) return 3.0;
    if (n <= 9) return 4.8;
    if (n >= o.phases - 1) return 2.8;
    return 6.6;
  }

  function avancerScene() {
    entree = img === imageEtape;
    switch (etape) {
      case 'empile': {
        // Les coups de l'empilement, en accéléré : la souris file à la paire
        // (0,1 s), clic, la ligne monte.
        if (rejeu.libre()) {
          if (rejeu.i >= o.heros) { changer('question'); break; }
          // La souris part vers la paire ; arrivée, elle clique.
          if (!geste && !SCENE.enRoute) { allerVers(rejeu.pointDuCoup(rejeu.coups[rejeu.i]), 0.1); SCENE.enRoute = true; }
        }
        bougerSouris();
        if (SCENE.enRoute && !geste && rejeu.libre()) { rejeu.jouerCoup(); clic = t; SCENE.enRoute = false; }
        if (!SCENE.reperes.expres && hauteur() >= 12) {
          SCENE.reperes.expres = t;
          poser([['…*exprès*.', { taille: 170, accent: '#ff4b3a', angle: -0.05 }]], BAS_TEXTE, t, null, { id: 'expres', secoue: true });
          secousse = { force: 10, depuis: t };
        }
        avancerJeu(2.7);
        break;
      }
      case 'question': {
        if (entree) {
          // L'accroche s'efface, la question arrive.
          for (const x of textes) if (x.id === 'accroche' || x.id === 'expres') x.fin = t + 0.15;
          poser([['Un seul coup peut', { taille: 72 }], ['*tout* faire sauter.', { taille: 72 }]], HAUT_TEXTE - 85, t + 0.1, null, { id: 'q1' });
          poser([['Tu jouerais *où* ?', { taille: 124 }]], HAUT_TEXTE + 72, t + 0.35, null, { id: 'q2', battement: true });
          const info = chal.player.animator.getInfos();
          // L'hésitation : deux paires qu'on aurait jouées, et un retour au milieu.
          const leurre = (x, y, sens) => R.pointDeLaPaire(info, { x, y, sens });
          geste = null;
          SCENE.leurres = [leurre(3, 9, 0), leurre(7, 6, 1), leurre(5, 8, 0)];
        }
        const d = dans();
        const L = SCENE.leurres;
        if (!geste) {
          if (d < 0.05) allerVers(L[0], 0.45);
          else if (d > 0.75 && d < 0.8) allerVers(L[1], 0.4);
          else if (d > 1.4 && d < 1.45) allerVers(L[2], 0.45);
        }
        bougerSouris();
        // Le compte à rebours : 3 · 2 · 1, un battement par chiffre.
        for (const [k, at] of [[3, 0.55], [2, 1.15], [1, 1.75]]) {
          if (!SCENE.reperes['decompte' + k] && d >= at) {
            SCENE.reperes['decompte' + k] = t;
            noter('sound_menu_click', 1.4);
            poser([[String(k), { taille: 190, couleur: '#ffe066' }]], BAS_TEXTE, t, t + 0.55, { id: 'n' + k, gros: true });
          }
        }
        cam.z = 1 + 0.06 * S.douce(S.lin(d, 0, 2.3));
        avancerJeu(1);
        if (d >= 2.35) changer('coup');
        break;
      }
      case 'coup': {
        const d = dans();
        if (entree) {
          for (const x of textes) if (x.id === 'q1' || x.id === 'q2') x.fin = t + 0.12;
          const c = rejeu.coups[rejeu.i];
          SCENE.cible = rejeu.pointDuCoup(c);
          allerVers(SCENE.cible, 0.22);
          noter('sound_menu_activate', 0.9);
        }
        bougerSouris();
        // La caméra se resserre sur la paire.
        const u = S.douce(S.lin(d, 0, 0.28));
        cam = { x: 392 + (SCENE.cible.x - 392) * u * 0.55, y: 240 + (SCENE.cible.y - 240) * u * 0.55, z: 1.06 + 0.3 * u };
        avancerJeu(1);
        if (d >= 0.3) {
          SCENE.scoreAuClic = chal.player.score;
          rejeu.jouerCoup();
          clic = t;
          SCENE.reperes.clic = t;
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
          secousse = { force: Math.min(24, 8 + n * 0.8), depuis: t };
          if (n === 1) SCENE.reperes.premiere = t;
        }
        // Vers sa cible en douceur — sauf l'entrée du ralenti, franche.
        const cv = cibleCascade(n);
        vitesseCascade += (cv - vitesseCascade) * (cv < vitesseCascade && n === 1 ? 0.5 : 0.12);
        // La souris s'écarte et s'efface : le jeu a la main.
        if (d > 0.4 && !SCENE.souris) { SCENE.souris = true; allerVers({ x: souris.x + 40, y: souris.y + 70 }, 0.6); }
        bougerSouris();
        // La caméra se desserre pendant le ralenti, puis montre tout.
        const u = S.douce(S.lin(d, 0.15, 1.1));
        const depart = { x: 392 + (SCENE.cible.x - 392) * 0.55, y: 240 + (SCENE.cible.y - 240) * 0.55 };
        cam = { x: depart.x + (392 - depart.x) * u, y: depart.y + (240 - depart.y) * u, z: 1.36 - 0.36 * u };
        avancerJeu(vitesseCascade);
        if (d > 0.5 && rejeu.libre()) changer('bilan');
        break;
      }
      case 'bilan': {
        const d = dans();
        if (entree) {
          SCENE.reperes.score = chal.player.score;
          const s = formater(chal.player.score);
          poser([['+' + s + ' points', { taille: 150, couleur: '#ffe066' }]], HAUT_TEXTE + 20, t + 0.16, null, { id: 'b1' });
          poser([['en *un seul* coup.', { taille: 124, accent: '#7dff5a' }]], BAS_TEXTE, t + 0.4, null, { id: 'b2' });
          noter('sound_show_score', 1);
        }
        cam = { x: 392, y: 240, z: 1 };
        avancerJeu(1);
        if (d >= 2.0) changer('carton');
        break;
      }
      case 'carton': {
        const d = dans();
        if (entree) {
          for (const x of textes) x.fin = Math.min(x.fin, t + 0.2);
          noter('sound_menu_activate', 1);
        }
        avancerJeu(1);
        if (d >= 3.0) changer('fin');
        break;
      }
      default: break;
    }
  }

  // « 5395 » → « 5 395 » (espace simple : la fonte du jeu n'a pas l'insécable).
  function formater(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

  // ── L'image ──
  function dessiner() {
    // Le jeu, à sa résolution de travail.
    jctx.setTransform(KJ, 0, 0, KJ, 0, 0);
    jctx.clearRect(0, 0, 700, 480);
    SW.Manager.draw(jctx);
    jctx.setTransform(1, 0, 0, 1, 0, 0);

    // La caméra : le cadre du plateau, resserré de `z` autour de (x, y),
    // sans jamais sortir de l'image du jeu.
    const w = CADRE.w / cam.z, h = CADRE.h / cam.z;
    const src = {
      x: S.borne(cam.x - w / 2, 0, 700 - w),
      y: S.borne(cam.y - h / 2, 0, 480 - h), w, h,
    };
    const srcPx = { x: src.x * KJ, y: src.y * KJ, w: src.w * KJ, h: src.h * KJ };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    S.fond(ctx, jeu, { x: CADRE.x * KJ, y: CADRE.y * KJ, w: CADRE.w * KJ, h: CADRE.h * KJ }, {});

    // La secousse : forte, puis s'éteint en un quart de seconde.
    const ds = t - secousse.depuis;
    const amp = secousse.force * Math.max(0, 1 - ds / 0.25);
    const dec = { x: (alea() - 0.5) * 2 * amp, y: (alea() - 0.5) * 2 * amp };

    const haut = hauteur();
    const enDanger = etape === 'empile' || etape === 'question' || etape === 'coup';
    const danger = enDanger ? S.borne((haut - 9) / 5, 0, 1) * (0.65 + 0.35 * Math.sin(t * Math.PI * 2 * 1.6)) : 0;
    const carton = etape === 'carton' || etape === 'fin';
    const dc = carton ? dans() : 0;
    const voileCarton = carton ? S.douce(S.lin(dc, 0, 0.35)) : 0;

    if (voileCarton < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - voileCarton * 0.85;
      S.fenetre(ctx, jeu, srcPx, FEN, { decalage: dec, danger, liseret: danger > 0.2 ? `rgba(255,${Math.round(200 - 120 * danger)},${Math.round(180 - 140 * danger)},0.9)` : null });
      // Le curseur, par-dessus (sauf au carton).
      const alSouris = etape === 'cascade' ? S.fondu(dans(), 0.6, 0.4) : 1;
      if (etape !== 'bilan' && !carton && alSouris > 0) {
        const p = versEcran(souris, src);
        ctx.globalAlpha *= alSouris;
        S.souris(ctx, p.x + dec.x, p.y + dec.y, 62, t - clic < 0.08);
        S.anneau(ctx, p.x + dec.x, p.y + dec.y, (t - clic) / 0.45, { rayon: 120, epaisseur: 14 });
      }
      ctx.restore();
    }

    // L'éclair du clic : un voile blanc d'un dixième de seconde.
    if (t - clic < 0.12 && SCENE.reperes.clic === clic) {
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - (t - clic) / 0.12);
      ctx.fillStyle = '#fffbe6';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Le compteur de combo, pendant la cascade et le bilan.
    // (Au bilan, il s'efface vite : « +5 395 points » prend sa place.)
    if (phasesVues > 0 && (etape === 'cascade' || (etape === 'bilan' && dans() < 0.2))) {
      const al = etape === 'bilan' ? S.fondu(dans(), 0, 0.16) : 1;
      const p = S.pop(t, dernierePhase, 0.16);
      const teinte = Math.max(0, 50 - phasesVues * 2.2);            // jaune → rouge
      S.texte(ctx, 'combo', W / 2, HAUT_TEXTE - 95, { taille: 84, alpha: al, couleur: '#fff6d0' });
      S.texte(ctx, '×' + phasesVues, W / 2, HAUT_TEXTE + 55, {
        taille: 180 + Math.min(60, phasesVues * 2.4), echelle: p.echelle, alpha: al,
        couleur: `hsl(${teinte}, 100%, 62%)`, angle: (phasesVues % 2 ? -1 : 1) * 0.04,
      });
    }
    // Le score, en bas, qui court après le vrai.
    if (etape === 'cascade' || etape === 'bilan') {
      const cible = etape === 'cascade' ? SCENE.scoreAuClic + (chal.player.combo_score || 0) : chal.player.score;
      scoreAffiche += Math.max(1, (cible - scoreAffiche) * 0.22);
      if (scoreAffiche > cible) scoreAffiche = cible;
      const al = etape === 'bilan' ? S.fondu(dans(), 0.05, 0.3) : 1;
      S.texte(ctx, formater(scoreAffiche), W / 2, BAS_TEXTE - 10, { taille: 150, alpha: al, couleur: '#ffffff' });
      S.texte(ctx, 'points', W / 2, BAS_TEXTE + 95, { taille: 60, alpha: al, couleur: '#e8ffd8' });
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
        S.texte(ctx, l, W / 2 + sec, y, Object.assign({}, lo, { echelle: p.echelle * battement, alpha: al }));
      });
    }

    if (carton) dessinerCarton(dc);
  }

  // Le carton final : le logo, la promesse, l'appel.
  function dessinerCarton(d) {
    ctx.save();
    ctx.globalAlpha = S.douce(S.lin(d, 0, 0.35));
    ctx.fillStyle = 'rgba(12,32,10,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const logo = A.img('logo');
    if (logo && logo.naturalWidth) {
      const p = S.pop(d, 0.12, 0.32);
      const lw = 940, lh = lw * logo.naturalHeight / logo.naturalWidth;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(W / 2, 580);
      ctx.rotate(-0.03);
      ctx.scale(p.echelle, p.echelle);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
      ctx.restore();
    }
    const l1 = S.pop(d, 0.45, 0.24), l2 = S.pop(d, 0.6, 0.24), l3 = S.pop(d, 0.85, 0.24), l4 = S.pop(d, 1.15, 0.3);
    S.texte(ctx, 'Joue *gratuitement*', W / 2, 900, { taille: 100, echelle: l1.echelle, alpha: l1.alpha, accent: '#ffe066' });
    S.texte(ctx, 'sur *Frutiparc*', W / 2, 1020, { taille: 100, echelle: l2.echelle, alpha: l2.alpha, accent: '#ffb02e' });
    // (Vrai : le Challenge a son classement du jour, et ses médailles.)
    S.texte(ctx, 'Un classement *chaque jour*', W / 2, 1160, { taille: 64, echelle: l3.echelle, alpha: l3.alpha, couleur: '#e8ffd8' });
    const pulse = 1 + 0.045 * Math.sin(Math.max(0, d - 1.3) * Math.PI * 2 * 1.4);
    S.pastille(ctx, o.appel || 'Lien en bio', W / 2, 1340, { taille: 76, echelle: l4.echelle * pulse, alpha: l4.alpha });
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
      // Les affiches : la question (le plateau plein, la question posée)
      // et le plus fort de la cascade.
      if (etape === 'question' && Math.abs(dans() - 1.0) < 0.5 / FPS) r.affiche = 'question';
      if (etape === 'cascade' && phasesVues === Math.max(1, o.phases - 6) && t - dernierePhase < 0.5 / FPS) r.affiche = 'cascade';
    }
    return r;
  };

  window.SCENE = SCENE;
})();

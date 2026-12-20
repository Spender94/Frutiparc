/*
 * JamaJama — la racine : la boucle à 32 images par seconde, le clavier, la
 * souris, le doigt, et la ronde des états — menu, aventure (packs puis
 * parchemin), partie. La logique de chaque état est la transcription de son
 * State du SWF ; la partie rejoue les lots d'animations du moteur de règles
 * et n'accepte une entrée que quand tout est retombé, comme GameManager.
 *
 * Au doigt (le jeu d'origine était clavier seul) : en partie, une MANETTE
 * s'affiche — une croix directionnelle (maintenue, elle enchaîne les pas
 * comme une flèche tenue) et un bouton d'action (la barre d'espace : le
 * fantôme). Glisser sur le plateau fait aussi un pas ; le bouton en haut à
 * droite = Échap.
 */
'use strict';

(function () {
  const R = window.JamaRegles;
  const Rendu = window.JamaRendu;
  const Ecrans = window.JamaEcrans;
  const Vue = window.JamaVue;
  const { Consts, Direction, Replay } = R;
  // LES LANGUES (/js/i18n.js) : T() rend l'anglais quand la page est en
  // anglais (le dictionnaire du jeu : /jamajama/lang/en.js) ; sans le module,
  // le français écrit ici, gabarits remplis. La langue part aussi avec la
  // demande de l'aide : le serveur a help.xml et help-en.xml.
  const T = window.T || ((cle, fr, p) => String(fr).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? p[k] : m)));
  const LANGUE = (window.FPI18n && window.FPI18n.langue) || 'fr';
  // Le seul texte du jeu écrit dans la page : le bouton d'action de la manette.
  if (window.FPI18n) window.FPI18n.appliquer(document);

  const canvas = document.getElementById('jama');
  const ctx = canvas.getContext('2d');
  // LE MODE INVITÉ (/js/invite.js) : un visiteur sans compte, lancé depuis
  // l'accueil. Pas de sid, jamais ; l'Aventure entière et les niveaux gravés
  // du tournoi, en partie libre, tout en mémoire.
  const invite = !!(window.FPInvite && FPInvite.actif);
  const sid = invite ? '' : ((window.FPSid && FPSid.sid) || new URLSearchParams(location.search).get('sid') || '');
  const plateforme = new window.JamaPlateforme.Plateforme(sid, { invite });

  // ── l'échelle : 384 logique, net sur tout écran ──
  let K = 1;
  let E = 1;                                   // l'échelle (entière) du dessin dans le canevas
  let manette = false;                         // la manette au doigt est-elle affichée ?
  /*
   * LE CANEVAS SE PEINT À UNE ÉCHELLE ENTIÈRE. Le plateau est une mosaïque :
   * chaque case d'eau, de mur, de bord, de pont est un dessin à part, posé
   * bord à bord contre ses voisines. À une échelle quelconque (K·dpr = 2,37,
   * disons), la frontière de deux cases tombe au milieu d'un pixel : chacune
   * le couvre à moitié, l'anticrénelage du canevas les compose l'une sur
   * l'autre et le fond transparaît — un quadrillage de fines lignes dans
   * l'eau, les « trous » du testeur. Le lecteur Flash (et Ruffle) peint toute
   * la scène d'un seul tenant et n'en montre aucun. Peint à l'échelle entière
   * supérieure, chaque frontière tombe sur un bord de pixel ; c'est ensuite le
   * navigateur qui réduit l'image entière à la taille de la page, d'un bloc.
   */
  function echelleDuCanevas(k, dpr) {
    return Math.max(1, Math.ceil(k * dpr - 1e-6));
  }
  function dimensionner() {
    const l = window.innerWidth, h = window.innerHeight;
    let taille = Math.min(l, h);
    // La manette prend sa place dans la marge : sous le plateau (téléphone
    // debout), ou de part et d'autre (couché). Quand la marge manque, le
    // plateau cède un peu — jamais plus de trente pour cent.
    const debout = h >= l;
    if (manette) {
      taille = Math.max(taille * 0.7, Math.min(taille, debout ? h - 178 : l - 2 * 172));
    }
    document.body.classList.toggle('debout', debout);
    const dpr = window.devicePixelRatio || 1;
    K = taille / Consts.WIDTH;
    canvas.style.width = taille + 'px';
    canvas.style.height = taille + 'px';
    E = echelleDuCanevas(K, dpr);
    canvas.width = Consts.WIDTH * E;
    canvas.height = Consts.HEIGHT * E;
  }
  window.addEventListener('resize', dimensionner);
  dimensionner();

  // ── le clavier ──
  //
  // Le jeu d'origine interroge Key.isDown à chaque image : maintenir une
  // flèche enchaîne les pas. On garde ce comportement, mais on retient aussi
  // le dernier appui non encore servi (`enAttente`) — sans quoi une pression
  // brève tombée entre deux tours de boucle, ou pendant qu'une animation
  // joue, serait perdue. C'est la différence entre un jeu qui répond et un
  // jeu qui « saute » des touches.
  //
  // Un appui = un pas : la répétition automatique du clavier (e.repeat) ne
  // remet rien en attente — sans quoi, la flèche lâchée, un pas de plus
  // partait encore. Le maintien, lui, avance au rythme du fichier : un pas
  // chaque fois que le tour est rendu (dix images de glissade par case).
  // Les flèches tenues se suivent par TOUCHE PHYSIQUE (e.code) : si e.key
  // change entre l'appui et le relâché (Maj sur le pavé numérique, Verr
  // Num…), le relâché retrouve quand même sa flèche, qui ne reste pas
  // « enfoncée » à faire courir le personnage tout seul.
  const touches = {};
  const flechesTenues = new Map();             // e.code → direction
  let enAttente = null;
  let toucheTexte = null;                      // pour le champ de recherche
  let espaceAppuye = false, espaceBascule = false, echapDemande = false;
  let reprise = false;                         // R : recommencer le niveau
  const FLECHES = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };
  window.addEventListener('keydown', (e) => {
    touches[e.key] = true;
    if (FLECHES[e.key] !== undefined) {
      flechesTenues.set(e.code || e.key, FLECHES[e.key]);
      if (!e.repeat) enAttente = FLECHES[e.key];
      e.preventDefault();
    }
    if (e.key === ' ') { espaceAppuye = true; e.preventDefault(); }
    if (e.key === 'Escape') echapDemande = true;
    // R recommence le niveau, sans question (un appui, pas un maintien).
    if ((e.key === 'r' || e.key === 'R') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) reprise = true;
    if (e.key === 'Enter' || e.key === 'Backspace' || (e.key.length === 1 && !e.ctrlKey && !e.metaKey)) {
      toucheTexte = e.key;
    }
  });
  window.addEventListener('keyup', (e) => {
    touches[e.key] = false;
    flechesTenues.delete(e.code || e.key);
    if (e.key === ' ' && espaceAppuye) { espaceBascule = true; espaceAppuye = false; }
  });
  // La fenêtre passe derrière (clic à côté, autre fenêtre, onglet caché) :
  // les `keyup` partiront ailleurs, on LÂCHE donc tout ce qui est tenu —
  // flèches, espace, doigt posé. Pas de pause à poser : la partie est un
  // puzzle au tour par tour, rien n'y tourne sans le joueur (pas de chrono,
  // les animations ne font que finir le coup joué).
  function lacherTout() {
    for (const k of Object.keys(touches)) touches[k] = false;
    flechesTenues.clear();
    enAttente = null;
    espaceAppuye = false;
    doigt = null;
    geste = null;
  }
  window.addEventListener('blur', lacherTout);
  document.addEventListener('visibilitychange', () => { if (document.hidden) lacherTout(); });

  // ── la souris et le doigt, en coordonnées 384 ──
  const souris = { x: -1, y: -1, clic: false };
  function versJeu(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / K, y: (e.clientY - r.top) / K };
  }
  canvas.addEventListener('mousemove', (e) => {
    const p = versJeu(e);
    souris.x = p.x; souris.y = p.y;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = versJeu(e);
    souris.x = p.x; souris.y = p.y; souris.clic = true;
    canvas.focus();
  });
  let doigt = null;
  canvas.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    const p = versJeu(t);
    doigt = { x: p.x, y: p.y, t: Date.now() };
    souris.x = p.x; souris.y = p.y;
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => {
    if (!doigt) return;
    const t = e.changedTouches[0];
    const p = versJeu(t);
    const dx = p.x - doigt.x, dy = p.y - doigt.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 12) {
      // un TOUCHER : un clic pour les écrans, la barre d'espace en partie
      souris.x = p.x; souris.y = p.y; souris.clic = true;
      // (en partie : sauf sur le bouton Échap, et sauf devant un dialogue —
      // « Abandonner ? », « Rejouer ? » —, qui se touchent comme des boutons.)
      if (etat && etat.nom === 'partie') {
        if (etat.clicEsc && etat.clicEsc(p.x, p.y)) { echapDemande = true; souris.clic = false; }
        else if (etat.clicReprise && etat.clicReprise(p.x, p.y)) { reprise = true; souris.clic = false; }
        else if (!(etat.enDialogue && etat.enDialogue())) { espaceBascule = true; souris.clic = false; }
      }
    } else if (etat && etat.nom === 'partie') {
      geste = Math.abs(dx) > Math.abs(dy)
        ? (dx > 0 ? Direction.EAST : Direction.WEST)
        : (dy > 0 ? Direction.SOUTH : Direction.NORTH);
    }
    doigt = null;
    e.preventDefault();
  }, { passive: false });
  let geste = null;

  // ── la manette (au doigt, en partie) ──
  //
  // Elle n'apparaît qu'après un premier toucher (un ordinateur ne la voit
  // jamais) et seulement en partie. Une direction TENUE vaut une flèche
  // tenue : elle entre dans `flechesTenues`, et le personnage enchaîne les
  // pas au rythme du jeu ; un appui bref est gardé par `enAttente`.
  let auDoigt = false;
  window.addEventListener('touchstart', () => { auDoigt = true; }, { passive: true, capture: true });
  const boiteManette = document.getElementById('jama-manette');
  function reglerManette() {
    const voulue = !!(auDoigt && etat && etat.nom === 'partie');
    if (voulue === manette) return;
    manette = voulue;
    document.body.classList.toggle('manette', manette);
    if (!manette) for (const b of boiteManette.querySelectorAll('button')) lacherBouton(b);
    dimensionner();
  }
  function lacherBouton(b) {
    b.classList.remove('tenu');
    if (b.dataset.dir !== undefined) flechesTenues.delete('manette' + b.dataset.dir);
  }
  for (const b of (boiteManette ? boiteManette.querySelectorAll('button') : [])) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* tant pis */ }
      b.classList.add('tenu');
      if (b.dataset.dir !== undefined) {
        const d = Number(b.dataset.dir);
        flechesTenues.set('manette' + d, d);
        enAttente = d;
      } else espaceBascule = true;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(n, () => lacherBouton(b));
    }
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ── la ronde des états ──
  let etat = null;
  function passer(nouvel) {
    // Un état peut garder la main sur la suite : la partie d'ESSAI de
    // l'éditeur (edition.js) laisse jouer la vraie partie, qui croit
    // retourner au menu — c'est l'essai qui décide où l'on va.
    if (etat && etat.intercepter && etat.intercepter(nouvel)) return;
    // Un écran qui a posé quelque chose HORS du canevas (l'aide et son texte)
    // le retire en partant.
    if (etat && etat.quitter) etat.quitter();
    etat = nouvel;
  }

  // — l'ÉDITION, les STATISTIQUES et la PROGRESSION vivent dans edition.js,
  // stats.js et pictos.js ;
  // leurs états reçoivent ce qu'il leur faut d'ici. —
  const hote = {
    plateforme, souris, ctx, canvas,
    echelle: () => K,
    passer: (e) => passer(e),
    menu: () => EtatMenu(),
    partie: (niveau, source) => EtatPartie(niveau, source, null),
    // Échap, consommé : rend vrai une fois par appui.
    echap() { const e = echapDemande; echapDemande = false; return e; },
  };

  // — le menu —
  function EtatMenu() {
    // L'invité n'a ni éditeur (ses niveaux s'écrivent sur le serveur, à son
    // nom) ni statistiques ni progression (celles d'un compte) : le menu ne les montre pas.
    const ecran = new Ecrans.EcranMenu(invite ? [1, 2, 6, 7] : undefined);
    return {
      nom: 'menu',
      update(tmod) {
        const id = ecran.update(tmod, souris);
        if (id === 2) passer(EtatAventure());
        if (id === 1) passer(EtatTournoi());
        if (id === 6) passer(EtatAide());
        if (id === 7) passer(EtatOptions());
        // L'éditeur (editlist.State) et les statistiques (statlist.State).
        // Le fichier montrait jama_gui_Banned aux joueurs privés de création
        // (canCreateLevel) ; ici tout joueur connecté crée.
        if (id === 4) passer(window.JamaEdition.EtatEdition(hote));
        if (id === 5) passer(window.JamaStats.EtatStats(hote));
        // Et la progression vers les pictos, qui n'est pas du fichier.
        if (id === 3) passer(window.JamaPictos.EtatPictos(hote));
      },
      dessiner() { ecran.dessiner(ctx); },
    };
  }

  // — l'aventure : les packs, puis le parchemin (adventure.State) —
  function EtatAventure(memoire) {
    const moi = {
      nom: 'aventure',
      packId: memoire ? memoire.packId : -1,
      index: memoire ? memoire.index : null,
      niveaux: null,
      jokers: 3,
      lastCompleted: -1,
      ecran: new Ecrans.EcranPacks(plateforme.packsOuverts()),
      select: null,
    };
    function surPack(packId) {
      const pack = plateforme.packs[packId];
      // Un pack sans niveau (hors session, le serveur n'en a rien envoyé) :
      // il n'y a pas de parchemin à ouvrir, on reste sur la liste — sans quoi
      // le parchemin lisait le titre d'un niveau qui n'existe pas et plantait.
      if (!pack || !pack.niveaux || !pack.niveaux.length) return;
      moi.packId = packId;
      moi.niveaux = pack.niveaux.map((n, i) => ({
        titre: n.titre,
        complete: plateforme.aventure.hasCompletedLevel(packId, i),
      }));
      let dernier = -1, faits = 0;
      moi.niveaux.forEach((n, i) => { if (n.complete) { faits += 1; dernier = i; } });
      moi.lastCompleted = dernier;
      moi.jokers = dernier > -1 ? 3 - (dernier - faits) : 3;
      // L'invité a la version complète : des jokers sans fond, il va où il
      // veut dans le pack (le parchemin montre ses trois flammes allumées).
      if (invite) moi.jokers = Infinity;
      moi.index = 0;
      moi.ecran = null;
      moi.select = new Ecrans.EcranSelect();
      majSelect();
      moi.select.prevActif = false;
      moi.select.nextActif = moi.niveaux.length > 1;
    }
    function majSelect() {
      moi.select.prevActif = moi.index - 1 >= 0;
      moi.select.nextActif = moi.index + 1 < moi.niveaux.length;
      moi.select.titre = moi.niveaux[moi.index].titre;
      moi.select.jokers = moi.jokers;
      moi.select.complete = moi.niveaux[moi.index].complete;
    }
    function suivant() {
      moi.index += 1;
      if (moi.index >= moi.niveaux.length) { moi.index -= 1; return; }
      if (moi.jokers - 1 < 0) { moi.index -= 1; return; }
      if (moi.index > moi.lastCompleted) moi.jokers -= 1;
      majSelect();
    }
    function precedent() {
      moi.index -= 1;
      if (moi.index < 0) { moi.index += 1; return; }
      if (moi.index + 1 > moi.lastCompleted) moi.jokers += 1;
      majSelect();
    }
    if (moi.packId >= 0) {
      const vise = moi.index;
      surPack(moi.packId);
      // setIndex : rejouer les pas pour retrouver l'endroit mémorisé.
      if (vise != null) {
        let i = Math.min(Math.max(0, vise), moi.niveaux.length - 1);
        while (i > moi.index && moi.jokers > 0) { const avant = moi.index; suivant(); if (moi.index === avant) break; }
        while (i < moi.index) precedent();
      }
    }
    return {
      nom: 'aventure',
      update(tmod) {
        if (echapDemande) {
          echapDemande = false;
          if (moi.select) passer(EtatAventure());
          else passer(EtatMenu());
          return;
        }
        if (moi.ecran) {
          const p = moi.ecran.update(tmod, souris);
          if (p >= 0) surPack(p);
        } else if (moi.select) {
          const a = moi.select.update(tmod, souris);
          if (a === 'prev') precedent();
          if (a === 'next') suivant();
          if (a === 'play') {
            // Trois packs ne contiennent qu'une entrée sans contenu : des
            // paliers d'attente que levels.xml pose pour barrer la route au
            // pack suivant. Leur titre est le message ; il n'y a rien à
            // lancer, et le bouton reste sans effet.
            const niveau = plateforme.niveauAventure(moi.packId, moi.index);
            if (niveau) {
              passer(EtatPartie(niveau, { type: 'aventure', pack: moi.packId, niveau: moi.index },
                { packId: moi.packId, index: moi.index }));
            }
          }
        }
      },
      dessiner() {
        if (moi.ecran) moi.ecran.dessiner(ctx);
        else if (moi.select) moi.select.dessiner(ctx);
      },
    };
  }

  // — l'AIDE (help.State) —
  //
  // Le fichier d'aide est du HTML : Toad06 l'a réécrit en 2024 avec sa
  // feuille de style, ses illustrations et ses renvois d'une rubrique à
  // l'autre. Le champ de Flash le rendait tel quel ; ici c'est un vrai
  // élément de page posé sur le canevas, dans la fenêtre dessinée par
  // jama_gui_BigHelp — le texte se sélectionne, se fait lire à voix haute et
  // défile au doigt, ce que le champ Flash ne savait pas faire. La navigation
  // (retour, sommaire, précédent, suivant) est celle de help.Window.
  function EtatAide() {
    const boite = document.createElement('div');
    boite.className = 'jama-aide';
    document.body.appendChild(boite);
    // Les dix rubriques, dans l'ordre où l'extension les fait défiler : ses
    // flèches ne remontent pas l'historique (comme le faisait le fichier
    // d'origine) mais tournent en boucle d'une rubrique à la suivante.
    const ORDRE = ['index', 'index_controls', 'index_adventure', 'index_tournament',
      'index_tournament_2', 'index_edition', 'index_edition_2', 'index_progression', 'index_stats',
      'index_annex', 'index_credits'];
    let rang = 0;
    let section = 'index';
    let sections = null;
    let style = '';

    function poser() {
      const html = (sections && sections[section]) || '<p>…</p>';
      boite.innerHTML = '<style>' + style + '</style>' + html;
      boite.scrollTop = 0;
      // Trois illustrations que l'aide appelle (help_illuspictos1..3) ne sont
      // pas dans le jeu livré — elles manquaient déjà à la version Flash, qui
      // ne montrait alors rien du tout. On garde ce silence plutôt que
      // l'icône d'image brisée du navigateur.
      for (const img of boite.querySelectorAll('img')) {
        img.addEventListener('error', () => img.remove());
      }
      // Les renvois du fichier d'aide appellent showSection(clé) : ici, un
      // clic sur le lien correspondant.
      for (const a of boite.querySelectorAll('a[href]')) {
        const cible = (a.getAttribute('href') || '').replace(/^asfunction:[^,]*,/, '');
        a.addEventListener('click', (e) => {
          e.preventDefault();
          if (!sections || !(cible in sections)) return;
          section = cible;
          const i = ORDRE.indexOf(cible);
          if (i >= 0) rang = i;
          poser();
        });
      }
    }
    fetch('/api/jamajama/aide?lang=' + LANGUE).then((r) => r.json()).then((d) => {
      if (!d.ok) return;
      sections = d.sections;
      style = d.style;
      poser();
    }).catch(() => {});
    poser();

    function placer() {
      // La fenêtre d'aide vit dans le canevas : on aligne la boîte de texte
      // sur le champ que le fichier lui réserve, à l'échelle de l'écran.
      const r = canvas.getBoundingClientRect();
      const champ = Rendu.manifeste().champs[740];
      const x = 33.5, y = 30;                    // le cadre, dans jama_gui_BigHelp
      boite.style.left = (r.left + (x + 4) * K) + 'px';
      boite.style.top = (r.top + (y + 4) * K) + 'px';
      boite.style.width = ((champ ? champ.rect.w : 317) - 12) * K + 'px';
      boite.style.height = ((champ ? champ.rect.h : 263) - 8) * K + 'px';
      boite.style.fontSize = (12 * K) + 'px';
    }

    const zones = {
      btnBack: Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'btnBack'),
      btnTop: Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'btnTop'),
      btnPrev: Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'btnPrev'),
      btnNext: Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'btnNext'),
    };
    const dedans = (r, x, y) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    function partir() {
      boite.remove();
      passer(EtatMenu());
    }
    return {
      nom: 'aide',
      update(tmod) {
        placer();
        if (echapDemande) { echapDemande = false; partir(); return; }
        if (!souris || !souris.clic) return;
        const x = souris.x, y = souris.y;
        if (dedans(zones.btnBack, x, y)) { partir(); return; }
        if (dedans(zones.btnTop, x, y)) {
          rang = 0; section = ORDRE[0]; poser();
        } else if (dedans(zones.btnPrev, x, y)) {
          rang = (rang - 1 + ORDRE.length) % ORDRE.length;
          section = ORDRE[rang];
          poser();
        } else if (dedans(zones.btnNext, x, y)) {
          rang = (rang + 1) % ORDRE.length;
          section = ORDRE[rang];
          poser();
        }
      },
      dessiner() {
        ctx.fillStyle = '#' + Consts.BROWN.toString(16).padStart(6, '0');
        ctx.fillRect(0, 0, Consts.WIDTH, Consts.HEIGHT);
        try { Rendu.dessiner(ctx, 'jama_gui_BigHelp', 1, { champs: { content: '' } }); } catch (e) {}
      },
      quitter() { boite.remove(); },
    };
  }

  // — les OPTIONS (options.State) : les deux fondus, gardés côté serveur —
  function EtatOptions() {
    const ecran = new Ecrans.EcranOptions(plateforme.options);
    return {
      nom: 'options',
      update(tmod) {
        if (echapDemande) { echapDemande = false; passer(EtatMenu()); return; }
        const a = ecran.update(tmod, souris);
        if (a === 'annuler') passer(EtatMenu());
        if (a === 'sauver') {
          plateforme.options.showBeginFade = ecran.debut;
          plateforme.options.showVictoFade = ecran.fin;
          plateforme.sauverOptions();
          passer(EtatMenu());
        }
      },
      dessiner() { ecran.dessiner(ctx); },
    };
  }

  // — le TOURNOI (playlist.State) : la liste des niveaux de la communauté —
  //
  // Le fichier va chercher sa liste par le réseau (listLevels / getLevel) ;
  // ici tout est arrivé d'un coup avec /api/jamajama/donnees, et le serveur
  // tient les statuts. Une victoire y va au classement.
  function EtatTournoi(memoire) {
    const ecran = new Ecrans.EcranListe(plateforme.tournoi);
    if (memoire) {
      ecran.page = memoire.page || 0;
      ecran.filtre = memoire.filtre || '';
      ecran.recherche = memoire.recherche || '';
      ecran.choisi = plateforme.tournoi.find((n) => n.id === memoire.choisi) || null;
    }
    let fiche = null;
    return {
      nom: 'tournoi',
      update(tmod) {
        if (fiche) {
          if (fiche.update(tmod, souris) === 'fermer') fiche = null;
          echapDemande = false;
          return;
        }
        if (echapDemande) { echapDemande = false; passer(EtatMenu()); return; }
        const a = ecran.update(tmod, souris, toucheTexte);
        toucheTexte = null;
        if (a === 'proprietes' && ecran.choisi) fiche = new Ecrans.FicheNiveau(ecran.choisi);
        if (a === 'jouer' && ecran.choisi) {
          const n = ecran.choisi;
          passer(EtatPartie(R.Level.depuisChaine(n.contenu), { type: 'tournoi', id: n.id },
            { page: ecran.page, filtre: ecran.filtre, recherche: ecran.recherche, choisi: n.id }));
        }
      },
      dessiner() {
        ecran.dessiner(ctx);
        if (fiche) fiche.dessiner(ctx);
      },
    };
  }

  // — la partie (game.State/adventure.PlayState + GameManager) —
  function EtatPartie(niveau, source, memoire) {
    const partie = new R.Partie(niveau.clone());
    const vue = new Vue.VueJeu(partie, plateforme.options);
    vue.jouer({ lots: partie._lots.map((l) => ({
      rapides: l.rapides.map((a) => a.desc), effets: l.effets.map((a) => a.desc) })),
    evenements: [] });
    let dialogue = null;
    let fini = false;
    let envoye = false;

    function envoyer(puis) {
      if (envoye) { puis(); return; }
      envoye = true;
      const p = source.type === 'aventure' && partie.isVictorious()
        ? (plateforme.aventure.setLevelCompleted(source.pack, source.niveau),
          plateforme.sauverAventure())
        : Promise.resolve();
      Promise.resolve(p)
        .then(() => plateforme.envoyerScore(source, partie.getMovements()))
        .then(() => finInvite(puis), () => finInvite(puis));
    }
    /*
     * LE MODE INVITÉ (/js/invite.js) : la partie FINIE — gagnée ou perdue, pas
     * abandonnée ni relancée en cours de route —, le panneau « Inscris-toi ! »
     * se pose sur le plateau final. La suite du jeu (la liste, le « Perdu !
     * Recommencer ? ») n'attend que lui : elle repart quand il se ferme. Une
     * partie d'essai de l'éditeur n'en est pas une.
     */
    function finInvite(puis) {
      if (invite && source.type !== 'essai' && partie.isEnded() && window.FPInvite
        && window.FPInvite.finDePartie({
          titre: partie.isVictorious() ? 'Niveau réussi !' : 'Perdu !',
          titreEn: partie.isVictorious() ? 'Level complete!' : 'You lost!',
          score: partie.countMoves(), libelle: 'Coups joués', libelleEn: 'Moves', surRejouer: puis,
        })) return;
      puis();
    }
    function retour() {
      // Niveau réussi : la sélection s'ouvre sur le SUIVANT (le dernier d'un
      // pack y reste). Perdu ou abandonné, on retrouve celui qu'on jouait.
      if (source.type === 'aventure') {
        passer(EtatAventure(memoire && partie.isVictorious()
          ? Object.assign({}, memoire, { index: memoire.index + 1 }) : memoire));
      }
      else passer(EtatMenu());
    }
    reprise = false;                           // un « r » tapé dans une recherche ne compte pas
    function recommencer() {
      passer(EtatPartie(niveau, source, memoire));
    }

    return {
      nom: 'partie',
      enDialogue() { return !!dialogue; },
      update(tmod) {
        vue.update(tmod);
        if (dialogue) {
          reprise = false;
          const r = dialogue.update(tmod, souris);
          if (r === 'oui') { dialogue = null; envoyer(retour); }
          else if (r === 'non') { dialogue = null; echapDemande = false; }
          else if (r === 'encore') { dialogue = null; envoyer(recommencer); }
          return;
        }
        if (fini) return;
        if (partie.isEnded() && vue.libre()) {
          fini = true;
          if (partie.isVictorious()) {
            envoyer(retour);
          } else if (source.type === 'aventure') {
            // La défaite d'aventure revient à la sélection, sans question —
            // c'est adventure.PlayState.
            envoyer(retour);
          } else {
            envoyer(() => {
              fini = false;
              envoye = false;
              dialogue = new Ecrans.Dialogue('confirm', T('jamajama.recommencer', 'Perdu ! Recommencer le niveau ?'));
              dialogue.update = ((maj) => (tmod2, s) => {
                const r = maj(tmod2, s);
                if (r === 'oui') { dialogue = null; recommencer(); }
                if (r === 'non') { dialogue = null; retour(); }
                return null;
              })(dialogue.update.bind(dialogue));
            });
          }
          return;
        }
        if (echapDemande && vue.libre() && !partie.isEnded()) {
          echapDemande = false;
          dialogue = new Ecrans.Dialogue('retry', T('jamajama.abandonner', 'Abandonner la partie ?'));
          return;
        }
        echapDemande = false;
        if (reprise) { reprise = false; recommencer(); return; }
        if (!vue.libre() || partie.isEnded()) return;
        // Les entrées, dans l'ordre de _processInputs : l'espace d'abord,
        // puis les flèches (maintien ou appui en attente), puis le doigt.
        let resultat = null;
        let direction = null;
        const tenues = new Set(flechesTenues.values());
        if (tenues.has(Direction.NORTH)) direction = Direction.NORTH;
        else if (tenues.has(Direction.SOUTH)) direction = Direction.SOUTH;
        else if (tenues.has(Direction.WEST)) direction = Direction.WEST;
        else if (tenues.has(Direction.EAST)) direction = Direction.EAST;
        else if (enAttente != null) direction = enAttente;
        else if (geste != null) direction = geste;
        if (espaceBascule) {
          espaceBascule = false;
          resultat = partie.jouer(partie._inGhostMode ? Replay.STOP_GHOST : Replay.START_GHOST);
        } else if (direction != null) {
          resultat = partie.jouer(direction);
        }
        enAttente = null;
        geste = null;
        if (resultat) vue.jouer(resultat);
      },
      dessiner() {
        vue.dessiner(ctx);
        if (dialogue) dialogue.dessiner(ctx);
        else {
          // Le bouton Échap du tactile, discret en haut à droite.
          ctx.save();
          ctx.globalAlpha = 0.6;
          ctx.fillStyle = '#000000';
          ctx.fillRect(Consts.WIDTH - 26, 4, 22, 16);
          ctx.fillStyle = '#ffffff';
          ctx.font = '9px Verdana, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('ESC', Consts.WIDTH - 15, 12);
          // Et celui qui recommence, à sa gauche : la touche R.
          ctx.fillStyle = '#000000';
          ctx.fillRect(Consts.WIDTH - 46, 4, 17, 16);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('R', Consts.WIDTH - 37.5, 12);
          ctx.restore();
        }
      },
      clicReprise(x, y) {
        return !dialogue && x >= Consts.WIDTH - 46 && x <= Consts.WIDTH - 29 && y >= 4 && y <= 20;
      },
      clicEsc(x, y) {
        return !dialogue && x >= Consts.WIDTH - 26 && x <= Consts.WIDTH - 4 && y >= 4 && y <= 20;
      },
    };
  }

  canvas.addEventListener('mousedown', (e) => {
    const p = versJeu(e);
    if (etat && etat.clicEsc && etat.clicEsc(p.x, p.y)) { echapDemande = true; souris.clic = false; }
    else if (etat && etat.clicReprise && etat.clicReprise(p.x, p.y)) { reprise = true; souris.clic = false; }
  });

  // ── la boucle : le Timer du fichier (32 i/s, tmod lissé à 0,95) ──
  let avant = performance.now();
  let tmodCalc = 1;
  function boucle(maintenant) {
    let delta = (maintenant - avant) / 1000;
    avant = maintenant;
    if (delta < 0.5) tmodCalc = tmodCalc * 0.95 + 0.05 * delta * 32;
    const tmod = tmodCalc;
    // Le temps du lecteur avance pour tout le monde : c'est lui qui fait
    // battre les clips que le jeu ne pilote pas (la flamme d'un joker…).
    Rendu.avancer(tmod);
    ctx.setTransform(E, 0, 0, E, 0, 0);
    if (etat) {
      etat.update(tmod);
      if (etat) etat.dessiner();
    }
    reglerManette();
    souris.clic = false;
    requestAnimationFrame(boucle);
  }

  // ── le chargement ──
  ctx.setTransform(E, 0, 0, E, 0, 0);
  ctx.fillStyle = teinteHex(Consts.BROWN);
  ctx.fillRect(0, 0, Consts.WIDTH, Consts.HEIGHT);
  function teinteHex(n) { return '#' + n.toString(16).padStart(6, '0'); }
  Promise.all([Rendu.charger(''), plateforme.charger().catch(() => null)])
    .then(() => {
      passer(EtatMenu());
      requestAnimationFrame((t) => { avant = t; boucle(t); });
    })
    .catch((e) => {
      ctx.fillStyle = '#ffffff';
      ctx.font = '12px Verdana, sans-serif';
      ctx.fillText(T('jamajama.chargementImpossible', 'Chargement impossible : {erreur}', { erreur: e.message || e }), 20, 40);
    });
})();

/*
 * /light façon Frutiz — LE BUREAU (étape 1 : le shell).
 *
 * Le module ne s'active QUE sur desktop (≥ 768 px) : light.html appelle
 * demarrer() après la connexion, et tout le reste suit par deux crochets —
 * apresActivateTab(tab) à la fin du routeur de rubriques, poserFond(fond)
 * dans l'application des fonds d'écran. Sur mobile, aucun crochet ne fait
 * rien : la page reste exactement celle d'avant.
 *
 * Le principe est le REPARENTAGE, jamais la copie : la main bar, la grille
 * des rubriques et la ligne du compte quittent le tiroir mobile pour se poser
 * sur le bureau ; chaque panneau de rubrique quitte le flux plein écran pour
 * le corps d'une fenêtre, et y retourne à la fermeture. Les gestionnaires de
 * clics, les voyants, les chargements paresseux : tout reste branché, ce sont
 * les mêmes nœuds.
 *
 * Les fenêtres refont le bureau Flash : barre-titre à pastille de couleur
 * (la fraise des salons, la poire orange de l'historique…), bouton replier
 * (l'enroulement) et fermer, déplacement à la souris, premier plan au clic.
 */
'use strict';

window.BureauFrutiz = (function () {

  // Chaque rubrique fenêtrable : son panneau, son titre de fenêtre, son FRUIT
  // de pastille, et son gabarit. La pastille d'époque n'est pas un disque
  // teinté : c'est la BANDE DE FRUITS #198 de main.swf (une frame étiquetée
  // par type — gotoAndStop(type)), et une étiquette inconnue laisse la
  // frame 1 : L'ORANGE. D'où la loi : winChat → la fraise, alertes → le
  // citron, boutique → le fruit vert, et TOUT LE RESTE l'orange par défaut —
  // exactement le comportement du SWF (public/frutiz/PLAN.md).
  // `evenements` et `historique` partagent le panneau #evt-panel : la fenêtre
  // est UNIQUE et se retitre selon l'onglet demandé.
  // LES TITRES passent par T() (/js/i18n.js) : le français reste écrit ici,
  // l'anglais vit dans /i18n/en/bureau.js. Les noms propres — Forum, Scores,
  // le Bouilloscope, Gaspard, les Prunostics, les jeux — ne se traduisent pas.
  var RUBRIQUES = {
    // PAS DE RUBRIQUE « chat » ICI — et ce n'est pas un oubli non plus.
    // `box.Chat` est une instance PAR SALON (`chatMng.setBox(user, this)`
    // 0x29fdc pour un privé, `channelMng.pushUniq(group)` 0x2a065 pour un
    // public) et `Slot.addBox` (0x35c98) en tient une LISTE : le bureau
    // d'époque ouvre autant de fenêtres de conversation qu'on veut. Chacune
    // est bâtie à la volée par `ouvrirSalon`, sous la clé « salon:<id> ».
    /* LE FORUM — un ÉCART VOULU. `win.Forum` (0x6e136) est la seule rubrique
       que le bureau d'époque n'ouvre pas SUR le bureau : son `init` n'attache
       aucun contenu, il renvoie dehors, dans une fenêtre de navigateur à elle
       (voir le grand commentaire de `ouvrirForum`). Le portage a suivi
       longtemps, et le forum sortait de la page dès qu'on cliquait sa tuile.

       Il s'ouvre maintenant comme les autres, dans la fenêtre principale, et
       la sortie est un CHOIX — l'entrée « Déporter » du menu de son onglet,
       celle des jeux portés. Le gabarit est celui que la fenêtre de navigateur
       recevait déjà (860 × 640) : le forum a besoin de sa largeur.
       `winType` : le forum n'est pas dans la bande de fruits #198, sa pastille
       retombe donc sur l'ORANGE par défaut — celle de son propre `ico.gif`. */
    forum:      { panneau: '#forum-panel',     titre: 'Forum',          l: 860, h: 640,
                  min: minFenetre(420, 300) },
    // LES SCORES — `box.Score` (0xade18). Relevé 1:1 : 610 × 328, cadre
    // `#444444` compris ; la colonne de gauche fait 160 et celle de droite
    // 430, six pixels entre les deux.
    // `win.Score.initFrameSet` (sprite#869) : l'arbre à gauche et le tableau à
    // droite, côte à côte — `tree` min 160×60, `showFrame` min 300×200.
    scores:     { panneau: '#scores-panel',    titre: 'Scores',         l: 610, h: 328,
                  min: minFenetre(160 + 300, 200) },
    // LA BOUTIQUE — `win.Shop`. Relevé 1:1 : la fenêtre tient en 476 × 404,
    // contour compris, et s'ouvre au milieu. `winType = "winShop"` : le fruit
    // VERT en pastille.
    boutique:   { panneau: '#shop-sheet',      titre: T('bureau.titreBoutique', 'Boutique'), fruit: 'winShop',
                  l: 476, h: 404, min: minFenetre(140 + 300, 200), centre: true },
    // « MODIFIER MA FICHE » — `win.EditInfo`, la fenêtre que le bouton d'édition
    // (image 10, `frutiz_edit_info`) ouvre sur SA fiche. Le formulaire — mêmes
    // champs, même /do/smi — vient du panneau mobile #profil-sheet, rhabillé en
    // écorce verte (`frSheet`). EditInfo n'est pas dans la bande de fruits
    // (#198) : sa pastille retombe sur l'ORANGE par défaut, comme la recherche.
    'fiche-edit': { panneau: '#profil-sheet',  titre: T('bureau.titreModifierFiche', 'Modifier ma fiche'),
                    l: 404, h: 470, min: minFenetre(320, 300), centre: true },
    // LA MESSAGERIE — d'époque c'est un EXPLORATEUR (`box.Explorer` sur
    // `fileMng.inbox`), donc la fenêtre jaune et son gabarit : `win.Explorer`
    // pose `pos = {50, 50, 400, 400}` et s'ouvre AU MILIEU. Le relevé 1:1 la
    // donne en x 486..896 / y 146..546 — 411 × 401, contour compris. Le titre
    // vient du dossier (`setTitle(this.list.desc[0])`).
    mail:       { panneau: '#mail-panel',      titre: T('bureau.boiteReception', 'Boîte de réception'),
                  fruit: 'winExplorer', l: 412, h: 402,
                  min: minFenetre(100, 28 + 100), centre: true },
    // LES DEUX JOURNAUX — `box.SiteLog` et `box.UserLog`, qui n'ajoutent rien
    // à `win.Log` (0x57281) qu'une icône : `linkIco` vaut « icoSiteLog » ou
    // « icoUserLog ». Et `win.Log.init` pose `flResizable = false` : ces
    // fenêtres-là ne se redimensionnent pas. Le gabarit vient du relevé 1:1 —
    // 314 × 246, cadre `#444444` compris.
    evenements: { panneau: '#evt-panel',       titre: T('bureau.titreEvenements', 'Événements'), l: 314, h: 246, fixe: true,
                  min: minFenetre(300, 200) },
    historique: { panneau: '#evt-panel',       titre: T('bureau.titreHistorique', 'Mon historique'), l: 314, h: 246, fixe: true,
                  min: minFenetre(300, 200) },
    // `box.KikoozLog` (0x8b46e) : un TROISIÈME journal, du même `win.Log` que
    // les deux autres — d'où le même panneau et le même gabarit. Son titre est
    // celui de la table (`kikooz_log.title`), et il n'a pas de raccourci : on
    // y entre par le petit bouton blanc du haut de la boutique.
    kikoozlog:  { panneau: '#evt-panel',       titre: T('bureau.historiqueKikooz', 'Historique Kikooz'), l: 314, h: 246, fixe: true,
                  min: minFenetre(300, 200) },
    trombi:     { panneau: '#trombi-panel',    titre: 'Bouilloscope',   l: 780, h: 620 },
    // `win.Pref` (sprite#831) : l'arbre des rubriques (menuFrame min 140×60)
    // et le panneau de droite (showFrame min 200×200), côte à côte. Le titre
    // est celui du constructeur (`box.Pref`, 0xc9af5) : `pref.title` vaut
    // « Mes préférences » dans lang_french.as, pas « Préférences ».
    reglages:   { panneau: '#reglages-panel',  titre: T('bureau.titrePreferences', 'Mes préférences'), l: 560, h: 620,
                  min: minFenetre(140 + 200, 200) },
    grapiz:     { panneau: '#grapiz-panel',    titre: 'Grapiz',         l: 900, h: 660 },
    bandas:     { panneau: '#bandas-panel',    titre: 'Frutibandas',    l: 900, h: 660 },
    swapou:     { panneau: '#swapou-panel',    titre: 'Swapou',         l: 900, h: 660 },
    miniwave:   { panneau: '#miniwave-panel',  titre: 'Mini-Wave',      l: 900, h: 700 },
    minipixiz:  { panneau: '#minipixiz-panel', titre: 'Mini-Pixiz',      l: 900, h: 700 },
    snake3:     { panneau: '#snake3-panel',    titre: 'Frutisnake',     l: 880, h: 740 },
    // Frutisnake 2 VK : la réécriture de Kobbs, même fenêtre que l'ancien.
    snake2vk:   { panneau: '#snake2vk-panel',  titre: 'Frutisnake 2 VK', l: 880, h: 740 },
    // Kaluga : sa scène fait 700×480 (l'en-tête du SWF), et la fenêtre la
    // montre à l'échelle 1 — 12 et 26 de plus pour le cadre (minFenetre).
    kaluga:     { panneau: '#kaluga-panel',    titre: 'Kaluga',         l: 712, h: 506 },
    // MotionBall : sa scène fait 610×410, montrée à l'échelle 1 plus le cadre.
    mb2:        { panneau: '#mb2-panel',       titre: 'Motion-Ball 2',  l: 622, h: 436 },
    // Burning Kiwi : sa scène fait 350×350, montrée à l'échelle 1 plus le cadre.
    bkiwi:      { panneau: '#bkiwi-panel',     titre: 'Burning Kiwi',   l: 362, h: 376 },
    minifever:  { panneau: '#minifever-panel', titre: 'Mini-Fever',     l: 880, h: 760 },
    // Zibal (la cartouche) : sa scène fait 600×400, montrée à l'échelle 1 plus le cadre.
    zibal:      { panneau: '#zibal-panel',     titre: 'Zibal',          l: 612, h: 426 },
    // MiniCorridor : sa scène fait 400×232 — montrée au double, plus la ligne
    // d'état et l'aide sous le jeu, et le cadre.
    corridor:   { panneau: '#corridor-panel',  titre: 'Mini-Corridor',   l: 840, h: 590 },
    // Mini-Corridor 2 (la cartouche) : le jeu est au format 2:1, plus le cadre.
    corridor2:  { panneau: '#corridor2-panel', titre: 'Mini-Corridor',   l: 912, h: 476 },
    // Poulpi (la cartouche) : sa scène fait 500×500, montrée à l'échelle 1 plus le cadre.
    poulpi:     { panneau: '#poulpi-panel',    titre: 'Poulpi',          l: 512, h: 526 },
    // Costomate Symphonie (la cartouche) : la scène 600×500, plus la ligne des touches dessous.
    costomate:  { panneau: '#costomate-panel', titre: 'Costomate Symphonie', l: 612, h: 588 },
    // Utopiz : sa planche fait 700 × 628 (la scène et la barre des blocs) ;
    // la page la met à l'échelle de la fenêtre.
    utopiz:     { panneau: '#utopiz-panel',    titre: 'Utopiz',         l: 760, h: 700 },
    jamajama:   { panneau: '#jamajama-panel',  titre: 'JamaJama',       l: 620, h: 640 },
    // « Salons publics » — la SEULE fenêtre du bureau qui n'existe pas côté
    // mobile : le light y met un menu déroulant, main.swf une fenêtre à part
    // entière (`win.RoomList`, 0xbebb6). Son gabarit vient du bytecode et du
    // relevé 1:1 : `min: {w: 200, h: 240}` est écrit dans `initFrameSet`
    // (0xbec80), et la fenêtre s'ouvre à 265×288 sur le rendu d'époque.
    salons:     { panneau: '#salons-panel',    titre: T('bureau.titreSalonsPublics', 'Salons publics'), fruit: 'winChat',
                  l: 265, h: 288, min: minFenetre(200, 240) },
    // « Recherche » — `win.Search` (0x855db). L'autre fenêtre sans équivalent
    // mobile. Son gabarit est écrit dans `init` : `mWidth = 270` et
    // `flResizable = false`. La largeur suit la loi du journal (300 de contenu
    // → 314 de fenêtre) : 270 + 14 = 284. La HAUTEUR, elle, ne se fixe pas —
    // `flDocumentFit` la fait suivre le contenu, et `ajusterFenetreRecherche`
    // la recalcule à chaque dépliage et à chaque page de résultats. Le `h` ci-
    // dessous n'est donc que celui de la fenêtre VIDE, à l'ouverture.
    // `winType = "winSearchFrutiz"` : une étiquette que la bande de fruits
    // #198 ne connaît pas, donc l'ORANGE par défaut en pastille.
    // Le TITRE est celui du fichier de langue, au mot près :
    // `_global.langText.search.title = "Recherche de frutiz"`
    // (frutiparc/lang_french.as), que `box.Search` lit par
    // `Lang.fv("search.title")` (0x9854c).
    recherche:  { panneau: '#recherche-panel', titre: T('bureau.titreRecherche', 'Recherche de frutiz'), fruit: 'winSearchFrutiz',
                  l: 284, h: 84, fixe: true, min: minFenetre(270, 20 + 24) },
    // GASPARD — `box.Help` / `win.Help` (0xbd7db). C'est une fenêtre de
    // DIALOGUE, comme un salon : `win.Help` étend `win.Dialog`, et
    // `getIconLabel` renvoie « winChat » — d'où la pastille du chat.
    // Son gabarit ne s'écrit nulle part : `win.Help` ne pose ni `pos` ni
    // `moveToCenter`, donc `recal` en fait le MINIMUM de son contenu, comme
    // pour une conversation neuve. C'est `minGaspard` qui le calcule, cadre
    // par cadre — 240 × 248 fenêtre nue, plus large quand on ouvre les
    // bouilles ou les présents. Le `l`/`h` à zéro laisse `recal` décider.
    // LES PRUNOSTICS (les paris) — pas de fenêtre d'époque : la page /paris/
    // dans un cadre, logé dans la feuille mobile que la fenêtre adopte (comme
    // la boutique). Une fenêtre standard, posée dans le coin comme les autres ;
    // sa pastille est la PRUNE de la bande #198 (`winDebug`), que la fenêtre
    // de débogage d'époque était seule à porter.
    // 550 de large : les jeux du Défi médaille tiennent sur TROIS colonnes
    // (3 × 155 + les écarts = 475 px de grille), barre de défilement comprise
    // — à 520, elle les faisait retomber à deux.
    paris:      { panneau: '#paris-sheet',     titre: 'Prunostics', fruit: 'winDebug', l: 550, h: 600,
                  min: minFenetre(380, 300) },
    // LA PÉPINIÈRE — la page /pepins/ dans un cadre, comme les Prunostics.
    pepins:     { panneau: '#pepins-sheet',    titre: T('bureau.titrePepins', 'Pépinière'), fruit: 'default', l: 780, h: 520,
                  min: minFenetre(420, 340) },
    // LES QUÊTES DE GROMELIN — pas de fenêtre d'époque non plus : la feuille
    // mobile adoptée, comme les Prunostics. Pastille : l'orange par défaut
    // (aucune étiquette de la bande #198 ne lui revient).
    quetes:     { panneau: '#quetes-sheet',    titre: T('bureau.titreQuetes', 'Les quêtes de Gromelin'), fruit: 'winQuetes', l: 540, h: 640,
                  min: minFenetre(360, 320) },
    // LA QUESTION D'UN ANIMATEUR (/question) — pas de fenêtre d'époque : le
    // formulaire du light, dans le champ jaune de l'explorateur, et un micro
    // en pastille. Sa hauteur suit son contenu (cf. la feuille).
    question:   { panneau: '#qa-panel', titre: 'Question', fruit: 'question',
                  l: 320, h: 200, fixe: true, min: minFenetre(300, 120), centre: true },
    // LA FENÊTRE « PÈRE MELIN » DU MENEUR (/peremelin) : le gabarit de la
    // question, en vert — le panneau du light (`pmBatir`), les kikooz en pastille.
    peremelin:  { panneau: '#pm-panel', titre: T('light.pm.titre', 'Père Melin'), fruit: 'peremelin',
                  l: 476, h: 200, fixe: true, min: minFenetre(440, 120), centre: true },
    // L'AVERTISSEMENT D'UN LIEN EXTERNE posté dans un salon : la même fenêtre
    // que la question (le champ jaune), la flèche du lien en pastille. Une
    // question qui attend sa réponse : elle ne se range pas en onglet.
    lienext:    { panneau: '#lx-panel', titre: T('light.lienExterne', 'Lien externe'), fruit: 'lienext',
                  l: 320, h: 160, fixe: true, min: minFenetre(260, 120), centre: true, sansOnglet: true, lien: true },
    // L'APERÇU D'UNE OPTION DE JEU (rubrique Packs de la boutique) : une
    // fenêtre de la boutique — son melon en pastille, sa fiche verte —, posée
    // au milieu, qui ne se range pas en onglet. Le titre est celui du pack.
    apercu:     { panneau: '#ap-panel', titre: T('light.boApercu', 'Aperçu'), fruit: 'winShop',
                  l: 560, h: 200, fixe: true, min: minFenetre(300, 120), centre: true, sansOnglet: true },
    // UNE IMAGE POSTÉE DANS UN SALON : la même fenêtre que l'aperçu, le petit
    // tableau de l'étiquette en pastille.
    image:      { panneau: '#im-panel', titre: T('light.imageTitre', 'Image'), fruit: 'image',
                  l: 560, h: 200, fixe: true, min: minFenetre(300, 120), centre: true, sansOnglet: true, lien: true },
    gaspard:    { panneau: '#gaspard-panel', titre: 'Gaspard', fruit: 'winChat',
                  l: 0, h: 0, min: function () { return minGaspard(); } },
    // L'EXPLORATEUR — `win.Explorer`, la fenêtre JAUNE (winType « winExplorer »,
    // d'où la banane en pastille). Son gabarit est écrit dans `init` :
    // `pos = {x:50, y:50, w:400, h:400}` — 402 × 402 le contour compris, ce
    // que le relevé 1:1 confirme. Deux dossiers l'ouvrent depuis le bureau ;
    // c'est la MÊME fenêtre, seul l'uid de départ change.
    // `init` finit par `moveToCenter()` : l'explorateur est la SEULE fenêtre du
    // bureau à s'ouvrir au milieu — toutes les autres se posent dans le coin.
    'ex-disques':    { panneau: '#ex-disques-panel',    titre: T('bureau.mesDisques', 'Mes disques'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
    // « Mes cartouches » (à l'essai, cf. `poserFrusion`) : la même fenêtre.
    'ex-cartouches': { panneau: '#ex-cartouches-panel', titre: T('bureau.mesCartouches', 'Mes cartouches'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
    'ex-inventaire': { panneau: '#ex-inventaire-panel', titre: T('bureau.inventaire', 'Inventaire'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
    // LE CARNET et LA LISTE NOIRE — le MÊME `win.Explorer` que les deux
    // au-dessus : d'époque il n'existe pas de fenêtre de contacts à part,
    // « Mes contacts » est un DOSSIER (`fileMng.mycontact`) qu'on ouvre dans
    // l'explorateur, et la liste noire un autre (`FPFileMng.onLoadDesktop`
    // pose son icône sur le bureau : `{type:"folder", uid:"blacklist",
    // desc:["Liste noire","blacklist"]}`).
    //
    // Seule la PEAU de la liste change : `box.Explorer` prend
    // `mainStyleName = folderType.styleName`, et le dossier « blacklist »
    // porte `frFileBlackList` — la famille POURPRE de `_global.colorSet`,
    // là où tous les autres dossiers portent le jaune `frFileStandard`.
    'ex-contacts':   { panneau: '#ex-contacts-panel',   titre: T('bureau.mesContacts', 'Mes contacts'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
    'ex-noire':      { panneau: '#ex-noire-panel',      titre: T('bureau.listeNoire', 'Liste noire'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
    // LA CORBEILLE — encore le même `win.Explorer`, sur `fileMng.recyclebin`.
    // Sa peau est `frFileTrash`, le VERT, et sa barre d'outils porte le seul
    // bouton qu'elle ait : `flRemoveAll`, « Vider la corbeille ».
    'ex-corbeille':  { panneau: '#ex-corbeille-panel',  titre: T('bureau.corbeille', 'Corbeille'), fruit: 'winExplorer',
                       l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true },
  };

  /* `gotoAndStop(type)` SUR LA BANDE #198, et rien d'autre : une étiquette que
     la bande ne connaît pas laisse le clip sur sa PREMIÈRE image, l'orange.
     Le portage bâtissait l'adresse à partir du nom sans vérifier qu'il en
     existe un dessin — `winSearchFrutiz`, qui n'est pas dans la bande, donnait
     un fichier absent et la fenêtre de recherche n'avait plus de pastille du
     tout. La liste ci-dessous est celle des images ÉTIQUETÉES, telle que
     `scripts/extract-frutiz-bureau.js` les sort. */
  var FRUITS_CONNUS = ['winDebug', 'winChat', 'winExplorer', 'winShop', 'winAlert'];
  function fruitUrl(nom) {
    // Le micro de /question : un dessin du site, hors de la bande d'époque.
    if (nom === 'question') return '/frutiz/sprites/pastille-question.png?v=2';
    // La flèche des liens externes (celle de l'étiquette dans le salon).
    if (nom === 'lienext') return '/fb/arrow.gif';
    // Père Melin : la banane des explorateurs, sur sa fenêtre verte.
    if (nom === 'peremelin') nom = 'winExplorer';
    if (nom === 'image') return '/frutiz/sprites/ico_wallpaper.svg';
    var n = FRUITS_CONNUS.indexOf(String(nom || '')) >= 0 ? nom : 'default';
    return '/frutiz/sprites/fruit_' + n + '.svg';
  }

  var actif = false;
  var fenetres = {};                    // id de panneau → { fen, corps, panneau, origine, txt, pastille }
  var zCourant = 20;                    // premier plan : le dernier cliqué
  var fondCourant = null;               // le dernier fond posé (repeint au resize)

  function $(s) { return document.querySelector(s); }

  // ── Reparentage réversible ────────────────────────────────────────────
  // On note d'où vient le nœud pour l'y remettre à l'identique : le parent et
  // le voisin suivant du moment suffisent (les panneaux ne bougent pas entre
  // eux pendant qu'une fenêtre est ouverte).
  function deplacer(noeud, vers) {
    var origine = { parent: noeud.parentNode, suivant: noeud.nextSibling };
    vers.appendChild(noeud);
    return origine;
  }
  function rendre(noeud, origine) {
    if (!origine || !origine.parent) return;
    // Le voisin noté peut être PARTI à son tour dans une fenêtre : on rend
    // alors le nœud en fin de parent plutôt que de viser un repère absent.
    var suivant = (origine.suivant && origine.suivant.parentNode === origine.parent)
      ? origine.suivant : null;
    origine.parent.insertBefore(noeud, suivant);
  }

  // « Avec évidemment un petit arbre mort par ci par là, un bon gros ciel gris
  // nuageux et une lune blafarde. » L'arbre attendra qu'on le dessine ; le
  // ciel et la lune, eux, tiennent en quatre dégradés. La lune se pose à
  // droite et sous la rangée d'icônes : c'est la seule étendue que le bureau
  // laisse libre quelle que soit la taille de l'écran.
  var CIEL_DE_NUIT =
    'radial-gradient(circle at 84% 38%, hsl(48 26% 88%) 0 30px,'
    + ' hsl(48 26% 88% / .16) 31px 56px, transparent 57px),'
    + 'radial-gradient(60% 38% at 22% 12%, hsl(272 26% 27%) 0%, transparent 72%),'
    + 'radial-gradient(46% 26% at 62% 46%, hsl(288 22% 23%) 0%, transparent 74%),'
    + 'linear-gradient(hsl(258 32% 17%), hsl(252 30% 9%))';

  /*
   * LE DÉCOR DU PARC DE NUIT — le vert pomme du jour a son équivalent.
   *
   * Les quatre dégradés ci-dessus ont tenu la place le temps qu'on dessine
   * quelque chose ; c'est fait. Utopiz endormie garde tout ce que la
   * présentation d'époque promettait — le gros ciel nuageux, la lune blafarde,
   * et jusqu'aux petits fruits qui dorment sur leur butte.
   *
   * Il se pose en `cover` et non « contenu, jamais agrandi » comme un fond
   * d'écran : ce n'est pas une illustration que le joueur a choisie et qu'on
   * doit montrer entière, c'est le CIEL du mode nuit, et un ciel remplit
   * l'écran. Cadré un peu haut (`center 38%`) pour garder la lune et la butte
   * quand l'écran est très large. Le dégradé reste DESSOUS et reprend seul si
   * l'image manque : le mode nuit ne retombe jamais sur le vert pomme.
   */
  var FOND_DE_NUIT = '/fb/boutique/background_utopiz_dark.jpg';
  var DECOR_DE_NUIT =
    'url("' + FOND_DE_NUIT + '") center 38% / cover no-repeat, ' + CIEL_DE_NUIT;

  // ── Le fond d'écran du bureau ─────────────────────────────────────────
  // La transcription de WallPaperMng.onStageResize, comme le tiroir mobile —
  // mais en PAYSAGE : l'image d'origine (fond.url), contenue sans jamais être
  // agrandie, centrée dans la zone qui commence sous la main bar (cornerY).
  function clarte(couleur) {
    var v = parseInt(couleur.slice(1), 16);
    return 0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255);
  }
  function poserFond(fond) {
    fondCourant = fond || null;
    if (!actif) return;
    var bureau = $('#bureau');
    if (!bureau) return;
    // LE DÉCOR DU MODE NUIT. Le fond du bureau est posé ICI, en `style=""` :
    // aucune feuille de style ne peut l'atteindre, /nuit.css pas davantage.
    // Sans fond d'écran choisi, le vert pomme laisse donc place à Utopiz
    // endormie, sur son ciel de dégradés. AVEC un fond d'écran, c'est celui du
    // joueur qui passe — dans son dessin de NUIT s'il en a un (`urlNuit`,
    // déposé sous « background_<nom>_dark.jpg », cf. server.js), sinon tel
    // quel : mieux vaut son illustration de jour qu'un aplat vide.
    var nuit = document.documentElement.getAttribute('data-nuit') === '1';
    if (!fond || !fond.url) {
      bureau.style.background = nuit ? DECOR_DE_NUIT : '#ADE76B';
      bureau.style.removeProperty('--fond-txt');
      bureau.style.removeProperty('--fond-halo');
      return;
    }
    var source = (nuit && fond.urlNuit) || fond.url;
    var arr = String(fond.color || '').split(';');
    var hex = function (v) {
      v = String(v || '').trim();
      return /^[0-9a-fA-F]{6}$/.test(v) ? '#' + v : null;
    };
    // La couleur du bureau de NUIT se règle dans l'admin (`colorNuit`) ; sinon
    // c'est le bleu nuit du thème.
    var couleurNuit = hex(fond.colorNuit);
    bureau.style.backgroundColor = nuit ? (couleurNuit || '#171232') : (hex(arr[0]) || '#ADE76B');
    bureau.style.backgroundImage = 'url("' + source + '")';
    bureau.style.backgroundRepeat = 'no-repeat';
    // La couleur de légende annoncée par le fond d'écran vaut SUR l'image ;
    // de nuit, l'image ne couvre plus qu'une partie du bureau et le reste est
    // presque noir. On laisse donc parler /nuit.css, qui pose une légende
    // pâle valable partout — d'où le retrait, et non la pose, des variables.
    // Sauf si l'admin a choisi une couleur de nuit CLAIRE : la légende pâle y
    // disparaîtrait, on la passe au noir.
    var nuitClaire = nuit && couleurNuit && clarte(couleurNuit) >= 140;
    var txt = nuit ? (nuitClaire ? '#000000' : null) : (arr.length >= 2 ? (hex(arr[1]) || '#000000') : null);
    if (txt) bureau.style.setProperty('--fond-txt', txt);
    else bureau.style.removeProperty('--fond-txt');
    if (nuit && !nuitClaire) {
      bureau.style.removeProperty('--fond-halo');
    } else {
      var halo = '255,255,255';
      if (txt && clarte(txt) > 140) halo = '0,0,0';
      bureau.style.setProperty('--fond-halo', 'rgba(' + halo + ',.85)');
    }
    var img = new Image();
    img.onload = function () {
      var dispo = bureau.getBoundingClientRect();
      var coin = $('#bureau-coin');
      // La barre REPLIÉE (« mode rapide ») libère le haut de l'écran : le
      // fond se recentre sur toute la hauteur, comme après `main.onResize()`.
      var cornerY = coin
        ? Math.max(0, coin.offsetHeight + coin.offsetTop + repli.barre) : 0;
      var largeur = dispo.width;
      var hauteur = Math.max(0, dispo.height - cornerY);
      var w = img.naturalWidth, h = img.naturalHeight;
      var e = (w <= largeur && h <= hauteur) ? 1 : Math.min(largeur / w, hauteur / h);
      bureau.style.backgroundSize = Math.round(w * e) + 'px ' + Math.round(h * e) + 'px';
      bureau.style.backgroundPosition =
        Math.round((largeur - w * e) / 2) + 'px ' +
        Math.round(cornerY + (hauteur - h * e) / 2) + 'px';
    };
    img.onerror = function () {
      bureau.style.backgroundSize = 'contain';
      bureau.style.backgroundPosition = 'center center';
    };
    img.src = source;
  }

  // ── Les fenêtres — le protocole FANTÔME de WinStandard ────────────────
  // Transcrit du bytecode (public/frutiz/PLAN.md porte les décalages) : on ne
  // déplace jamais la fenêtre en direct. La prise attache un FANTÔME — la
  // silhouette blanche win.Ghost — qui suit la souris rigidement pendant que
  // la fenêtre reste en place ; au lâcher, applyGhost recopie la position du
  // fantôme, recal borne au bureau, et moveToPos fait GLISSER la fenêtre vers
  // sa place, si l'animation est active.
  var FLUIDE = true;                    // la préférence win_flMoveAnim du SWF

  /*
   * LA VITESSE DU GLISSEMENT, relevée au pas près.
   *
   * `moveToPos` (0x55b47) ne bouge rien lui-même : il confie la fenêtre à
   * `AnimList.addSlide` (0x51514), qui pose un `setInterval` de **25 ms** et
   * appelle `AnimList.slide` (0x515d1) à chaque battement —
   *
   *     var k = Math.pow(0.8, tmod × ratio);
   *     regular.x = regular.x × k + pos.x × (1 − k);
   *     regular.y = regular.y × k + pos.y × (1 − k);
   *     _x = regular.x; _y = regular.y;
   *     if (Math.round(regular.y) == Math.round(pos.y)
   *      && Math.round(regular.x) == Math.round(pos.x)) { _x = pos.x; _y = pos.y; remove(); }
   *
   * `ratio` vaut 1 (addSlide le met à 1 quand il n'est pas donné, et
   * `moveToPos` n'en passe pas), et `tmod` vaut 1 : `_global.tmod = 1` est
   * posé une fois pour toutes par le CLIENT FRUSION (frusion_client.swf,
   * offset 5813) et main.swf ne fait que le lire — vingt-trois fois, jamais
   * en écriture.
   *
   * Donc **k = 0,8** : la fenêtre couvre UN CINQUIÈME du chemin restant tous
   * les 25 ms. Le portage en prenait un tiers — d'où une arrivée deux fois
   * trop vive. Il faut ~10,3 pas (258 ms) pour en faire 90 %, contre 5,7
   * (142 ms) avec un tiers.
   *
   * L'ARRÊT n'est pas « à moins d'un demi-pixel » mais « dans le même pixel
   * entier », les deux coordonnées ARRONDIES : c'est plus tolérant sur un
   * axe (1,6 → 2,4 s'arrête) et plus strict sur l'autre (1,4 → 1,6 continue).
   */
  var GLISSE_K = 0.8;                   // Math.pow(0.8, tmod × ratio), tmod = ratio = 1
  var GLISSE_MS = 25;                   // le setInterval d'addSlide

  function premierPlan(fen) { fen.style.zIndex = String(++zCourant); }

  /*
   * UN CLIC N'IMPORTE OÙ DANS LA FENÊTRE LA PASSE DEVANT. L'écoute se fait à
   * la CAPTURE : un bouton qui garde son clic pour lui (`stopPropagation`) ne
   * l'empêche pas.
   */
  function devantAuClic(fen) {
    fen.addEventListener('pointerdown', function () { premierPlan(fen); }, true);
  }
  /*
   * Les CADRES (le forum, les jeux, la Pépinière…) avalent les clics : la page
   * du dedans les reçoit, jamais la nôtre, et il fallait viser le titre. On
   * écoute donc dans la page du cadre, et dans les cadres qu'elle contient ;
   * chaque chargement apporte un document neuf, d'où l'écoute de `load` (qui
   * ne remonte pas, mais se capture).
   */
  function ecouterCadre(cadre, racine) {
    racine = racine || cadre;            // le cadre de NOTRE page, celui que la fenêtre contient
    var doc = null;
    try { doc = cadre.contentDocument; } catch (e) { /* cadre d'un autre site */ }
    if (!doc || doc._devantAuClic) return;
    doc._devantAuClic = true;
    doc.addEventListener('pointerdown', function () {
      var f = racine.closest('.fen');
      if (f) premierPlan(f);
    }, true);
    var suivre = function (c) { ecouterCadre(c, racine); };
    doc.addEventListener('load', function (ev) {
      if (ev.target && ev.target.tagName === 'IFRAME') suivre(ev.target);
    }, true);
    Array.prototype.forEach.call(doc.querySelectorAll('iframe'), suivre);
  }
  document.addEventListener('load', function (ev) {
    if (ev.target && ev.target.tagName === 'IFRAME') ecouterCadre(ev.target);
  }, true);
  Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (c) { ecouterCadre(c); });
  // Un cadre d'un AUTRE site (un extrait vidéo) ne se laisse pas écouter, mais
  // la page perd le focus à son profit : c'est à cela qu'on voit le clic.
  window.addEventListener('blur', function () {
    var c = document.activeElement;
    if (!c || c.tagName !== 'IFRAME') return;
    var doc = null;
    try { doc = c.contentDocument; } catch (e) { /* cadre d'un autre site */ }
    var f = doc ? null : c.closest('.fen');
    if (f) premierPlan(f);
  });

  /* ── L'ARRIVÉE DES ENTRÉES D'UN MENU (`cp.Tree.addPhysElement`, 0x7b6xx) ──
   *
   * Une entrée d'arbre — un classement dans la fenêtre des scores, une
   * rubrique ou un article dans la boutique — ne PARAÎT pas à sa place : elle
   * y arrive. Le bytecode, dans l'ordre :
   *
   *     content.attachMovie(link, "caps" + n, 80000 - n, …);
   *     caps.pos.x = x + marginLeft;  caps._x = caps.pos.x;
   *     caps._y = last._y + last.height / 2;          ← elle NAÎT au milieu
   *     if (last !== undefined) {                        de la précédente
   *       caps.moveTo(last.pos.y + last.height);      ← puis GLISSE à sa place
   *       caps.fadeIn();                              ← en se colorant
   *       caps.id = last.id + 1;
   *     } else {
   *       caps.moveTo(0, true);                       ← la première se pose net
   *       caps.id = 0;
   *     }
   *
   * `Capsule.moveTo(y, flDirect)` (0x9f0aa) pose `pos.y` puis, sans
   * `flDirect`, confie le trajet à `tree.animList.addSlide(…, 2)` — le même
   * amortissement que les fenêtres, au ratio 2 près. `Capsule.fadeIn`
   * (0x9f147) peint la capsule de la couleur du panneau
   * (`FEMC.setPColor(this, c, 0)`) et laisse `addPaint` la ramener à 100 : de
   * la teinte du fond à ses propres couleurs.
   *
   * LA LISTE EST BÂTIE D'UN COUP : `last._y` n'a pas encore bougé quand la
   * suivante naît, si bien que les décalages se cumulent de moitié en moitié.
   * Chaque entrée démarre donc à LA MOITIÉ de son décalage final, et la
   * colonne entière se déplie depuis le haut. C'est tout ce que cette
   * fonction écrit : le reste est une transition CSS, dont la courbe est
   * l'équivalent continu de `_y = _y × 0.64 + cible × 0.36` toutes les 25 ms.
   */
  function animerEntrees(hote) {
    if (!hote || !FLUIDE) return;
    // Une copie : la collection d'enfants est VIVANTE, et la colonne peut se
    // refaire entre les deux battements ci-dessous.
    var l = [].slice.call(hote.children);
    if (l.length < 2) return;
    var haut = l[0].getBoundingClientRect().top;
    var pris = [];
    for (var i = 1; i < l.length; i++) {
      var dy = l[i].getBoundingClientRect().top - haut;
      if (dy <= 0) continue;
      l[i].style.setProperty('--cy', (-dy / 2) + 'px');
      l[i].classList.add('caps-entre');
      pris.push(l[i]);
    }
    if (!pris.length) return;
    // DEUX battements : le premier PEINT l'état de départ, le second lâche la
    // transition. Un simple recalcul forcé ne suffit pas — le navigateur
    // fusionne les deux styles quand ils tombent dans le même cycle, et
    // l'entrée se fait alors sans mouvement du tout.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        for (var j = 0; j < pris.length; j++) pris[j].classList.remove('caps-entre');
      });
    });
  }

  function posDe(fen) {
    // La FICHE se place par `--fx`/`--fy` — sa feuille tactile occupe déjà
    // `left`/`top`. On lit l'une ou l'autre paire, et tout ce qui suit
    // (`recal`, `glisserVers`, `bornerDansEcran`) vaut pour elle comme pour
    // n'importe quelle fenêtre : c'en est une (`win.Frutiz extends
    // WinStandard`).
    var x = parseFloat(fen.style.left);
    var y = parseFloat(fen.style.top);
    if (isNaN(x)) x = parseFloat(fen.style.getPropertyValue('--fx'));
    if (isNaN(y)) y = parseFloat(fen.style.getPropertyValue('--fy'));
    return {
      x: isNaN(x) ? 0 : x,
      y: isNaN(y) ? 0 : y,
      w: fen.offsetWidth,
      h: fen.offsetHeight,
    };
  }

  // recal (0x54126) : la taille bornée aux minima et au bureau, la position
  // gardée dans la zone visible.
  // Le coin du bureau : main.cornerY = 106 (MainBar.init, 0x6b5e2) — la
  // barre (76) plus la rangée d'onglets. recal (0x54126) borne les fenêtres
  // à ce coin : une fenêtre ne passe JAMAIS au-dessus de la zone de la barre
  // (et la barre, plus profonde, recouvre ce qui s'en approche).
  // Et `main.cornerX = wSide` (SideList.init, 0xa0a5b) : le bureau commence
  // après la bande des contacts — 9 px, ou 129 quand la liste est dépliée.
  var CORNER_Y = 106, CORNER_X = 9;
  // ── LES MINIMA D'UNE FENÊTRE ─────────────────────────────────────────────
  // `WinStandard.minimum` n'est pas une constante : c'est `frameSet.minInt`,
  // le minimum INTERNE de l'arbre de cadres, recalculé à chaque changement
  // (`onFrameSetUpdate`, 0x5493d). Ouvrir un panneau RELÈVE donc le minimum,
  // et `recal` fait grandir la fenêtre si elle était en dessous. Un minimum
  // peut donc être une fonction ici, et non un couple figé.
  function minDe(m) { return typeof m === 'function' ? m() : (m || { w: 160, h: 60 }); }

  /*
   * LE MINIMUM D'UNE FENÊTRE, À PARTIR DE CELUI DE SON CONTENU.
   *
   * `Frame.updateMinInt` (0x479ba) remonte l'arbre : un cadre de type « w »
   * empile ses enfants (largeur = le plus large, hauteur = la somme), un cadre
   * de type « h » les range côte à côte (l'inverse), et chacun prend au moins
   * son propre `min`. L'arbre qu'`initFrameSet` (0x547f9) bâtit autour du
   * contenu est toujours le même —
   *
   *     frameSet   type w
   *       top      type w   min { w: 0, h: 6 }  + winTopBar (compo, min 200×20)
   *       center   type h
   *         left   type w   min { w: 6, h: 0 }
   *         center type w   ← LE CONTENU (`this.main`)
   *         right  type w   min { w: 6, h: 0 }
   *       bottom   type w   min { w: 0, h: 6 }
   *
   * — d'où, en deux lignes : la largeur ajoute les deux bandes de 6 et ne
   * descend jamais sous les 200 de la barre de titre ; la hauteur ajoute la
   * barre (20) et la bande du bas (6).
   *
   * Ces minima ne changent RIEN à la taille d'ouverture : `recal` ne fait que
   * remonter une fenêtre trop petite, et chaque relevé 1:1 est déjà au-dessus.
   * Ils bornent la POIGNÉE de redimensionnement, et c'est tout.
   */
  function minFenetre(w, h) { return { w: Math.max(200, w + 12), h: h + 26 }; }

  function recal(pos, minimum) {
    var vw = window.innerWidth, vh = window.innerHeight;
    minimum = minDe(minimum);
    pos.w = Math.max(minimum.w, Math.min(pos.w, vw - CORNER_X));
    pos.h = Math.max(minimum.h, Math.min(pos.h, vh - CORNER_Y));
    pos.x = Math.max(CORNER_X, Math.min(pos.x, vw - pos.w));
    pos.y = Math.max(CORNER_Y, Math.min(pos.y, vh - pos.h));
    return pos;
  }

  // `WinStandard.onStageResize` (0x54709) ne fait qu'un `update()` — donc, en
  // mode bureau, `recal(); moveToPos()`. Une fenêtre que l'écran rétréci
  // repousse ne SAUTE donc pas dans le cadre : elle y glisse, comme après un
  // déplacement. (Rien à faire quand elle y est déjà : le SWF appelle bien
  // `moveToPos`, mais l'animation s'arrête au premier battement.)
  function bornerDansEcran(fen) {
    var f = null;
    for (var id in fenetres) if (fenetres[id].fen === fen) f = fenetres[id];
    // `recal` corrige SUR PLACE et rend le même objet : on garde une copie de
    // l'avant, sans quoi la comparaison se ferait avec elle-même.
    var avant = posDe(fen);
    var pos = recal(posDe(fen), (f && f.minimum) || { w: 160, h: 60 });
    if (Math.round(avant.x) === Math.round(pos.x)
      && Math.round(avant.y) === Math.round(pos.y)) return;
    glisserVers(fen, pos);
  }

  // moveToPos (0x55b47) → AnimList.slide (0x515d1) : voir la note de GLISSE_K.
  // Le SWF garde la position EXACTE dans `regular` et n'arrondit que pour
  // l'affichage — arrondir la position elle-même à chaque pas ferait boiter
  // la fin du trajet, où l'on n'avance plus que d'une fraction de pixel.
  // Le troisième argument, `poser`, dit COMMENT écrire la position. Les
  // fenêtres l'écrivent dans `left`/`top` ; la fiche, dont la feuille tactile
  // occupe déjà ces deux propriétés, l'écrit dans ses variables `--fx`/`--fy`.
  // Le mouvement, lui, est le même — c'est tout l'intérêt.
  function glisserVers(fen, cible, poser) {
    poser = poser || function (x, y) {
      fen.style.left = x + 'px';
      fen.style.top = y + 'px';
    };
    if (fen._glisse) clearInterval(fen._glisse);
    if (!FLUIDE) { poser(Math.round(cible.x), Math.round(cible.y)); return; }
    // `addSlide` remet `regular` sur la position courante du clip.
    var depart = posDe(fen);
    var reg = { x: depart.x, y: depart.y };
    fen._glisse = setInterval(function () {
      reg.x = reg.x * GLISSE_K + cible.x * (1 - GLISSE_K);
      reg.y = reg.y * GLISSE_K + cible.y * (1 - GLISSE_K);
      poser(Math.round(reg.x), Math.round(reg.y));
      if (Math.round(reg.y) === Math.round(cible.y)
        && Math.round(reg.x) === Math.round(cible.x)) {
        reg.x = cible.x; reg.y = cible.y;
        poser(Math.round(cible.x), Math.round(cible.y));
        clearInterval(fen._glisse); fen._glisse = null;
      }
    }, GLISSE_MS);
  }

  // `hote` : la couche où poser la silhouette. Les fenêtres la posent dans
  // `#bureau-fenetres` ; la fiche, qui vit une couche au-dessus, la pose chez
  // elle — sans quoi le fantôme passerait DERRIÈRE ce qu'on déplace.
  function creerFantome(pos, hote) {
    var fantome = document.createElement('div');
    fantome.className = 'fen-fantome';
    fantome.style.left = pos.x + 'px';
    fantome.style.top = pos.y + 'px';
    // border-box : la bordure de 2 px du fantôme compte dans sa taille, comme
    // la silhouette du clip couvrait exactement le cadre de la fenêtre.
    fantome.style.boxSizing = 'border-box';
    fantome.style.width = pos.w + 'px';
    fantome.style.height = pos.h + 'px';
    (hote || $('#bureau-fenetres')).appendChild(fantome);
    return fantome;
  }

  // initDrag/endDrag (0x53b7b/0x53d6d) : le déplacement au fantôme.
  function rendreDeplacable(fen, titre) {
    titre.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('.fen-btn')) return;
      ev.preventDefault();
      premierPlan(fen);
      var pos = posDe(fen);
      var fantome = creerFantome(pos);
      var decalx = ev.clientX, decaly = ev.clientY;
      var glisser = function (e2) {
        fantome.style.left = Math.round(pos.x + e2.clientX - decalx) + 'px';
        fantome.style.top = Math.round(pos.y + e2.clientY - decaly) + 'px';
      };
      var lacher = function (e2) {
        document.removeEventListener('pointermove', glisser);
        document.removeEventListener('pointerup', lacher);
        // applyGhost : la position du fantôme devient la position voulue,
        // recal la borne, moveToPos y fait glisser la fenêtre.
        var cible = recal({
          x: pos.x + e2.clientX - decalx,
          y: pos.y + e2.clientY - decaly,
          w: pos.w, h: pos.h,
        }, { w: pos.w, h: pos.h });
        fantome.remove();
        glisserVers(fen, cible);
      };
      // LA SOURIS RESTE À NOUS. Sans capture, relâcher au-dessus d'une autre
      // fenêtre qui porte un cadre (forum, jeu, Prunostics…) donnait le
      // `pointerup` à la page de ce cadre, pas à la nôtre : le geste ne
      // finissait jamais. Capturé, le pointeur nous revient où qu'il soit.
      try { titre.setPointerCapture(ev.pointerId); } catch (e) { /* vieux navigateur */ }
      document.addEventListener('pointermove', glisser);
      document.addEventListener('pointerup', lacher);
    });
  }

  // ── LE PANNEAU DES CONTACTS (SideList, DoInitAction #847 0xa05b7) ──────
  // `toggle` (0xa0e2a) appelle `activate` ou `deActivate`, et toute la
  // différence tient dans UNE borne : `main.cornerX` passe de `wSide` (9) à
  // `wMain + wSide` (129). Le bureau entier suit — la barre, l'onglet, la
  // rangée d'icônes et le bornage des fenêtres —, ce que la feuille de style
  // reproduit avec `--cornerX`. Relevé 1:1 : la première icône passe du
  // centre 53 au centre 173, soit exactement +120 = wMain.
  //
  // La liste elle-même vient de `buildList`/`buildElement` : une ligne fait
  // **18 px**, chaque niveau de dossier décale de **5 px**, et un dossier
  // REPLIÉ ajoute un cinquième de ligne (`currentLine += 0.2`). Les dossiers
  // se replient au clic sur leur titre (`fond.onPress` bascule `element.open`
  // puis rebâtit la liste).
  // Les voyants de la bande VIVENT : d'époque le serveur pousse le statut de
  // chaque contact (`onStatusObj`) et `userSlot` change d'icône sur-le-champ.
  // Le light n'a pas cette poussée hors salon — il relit donc le carnet à
  // chaque ouverture, puis toutes les trente secondes tant qu'il est ouvert.
  var contactsMinuteur = null;

  function basculerContacts() {
    var ouvert = document.body.classList.toggle('contacts-ouverts');
    CORNER_X = ouvert ? 129 : 9;
    // `activate` termine par `main.onResize()` : les fenêtres sont rebornées.
    for (var id in fenetres) bornerDansEcran(fenetres[id].fen);
    bornerFiche();
    if (contactsMinuteur) { clearInterval(contactsMinuteur); contactsMinuteur = null; }
    if (!ouvert) return;
    chargerContacts();
    contactsMinuteur = setInterval(chargerContacts, 30000);
  }

  // `UserSlot.onStatusObj` donne l'ordre exact de ce que porte l'icône :
  //
  //     status == undefined   → rien
  //     présence 0            → image 1 de `ico` : la pastille SAUMON
  //     status.internal       → l'icône du JEU, à la place de la pastille
  //     status.external       → celle du jeu externe
  //     sinon                 → image 2 : la pastille VERTE
  //
  // Et le carnet passe `statusDspMode: "all"` (SideList.buildElement) : il
  // montre TOUT, hors ligne compris. C'est le même clip `userSlot` que la
  // liste des connectés d'un salon — seul le voyant de jeu manquait ici.
  /*
   * CE QUE PORTE UNE LIGNE — et ce qui change quand l'activité change.
   *
   * L'ÉTAT VIENT DU FIL, PAS DE LA PAGE. Le carnet arrivait par `/api/light/
   * contacts`, relu toutes les trente secondes : la même personne pouvait
   * donc être « en ligne » dans la bande, « en partie » dans le salon et
   * « hors ligne » sur sa fiche, chacun ayant lu à un moment différent. Les
   * trois lisent maintenant `StatutsLight.de`, que les trames du serveur
   * tiennent à jour — la réponse HTTP ne fait plus qu'AMORCER la table.
   */
  function habillerLigneContact(b, c) {
    var a = activiteDe(c);
    var enLigne = a.enLigne, jeu = a.jeu;
    var absence = (enLigne && !jeu && ABSENCE_NOM[a.absence]) ? a.absence : '';
    b.classList.toggle('en-ligne', enLigne);
    b.classList.toggle('hors-ligne', !enLigne);
    b.title = c.pseudo + ' — ' + (jeu ? libelleJeu(jeu)
      : (absence ? ABSENCE_NOM[absence].toLowerCase()
        : (enLigne ? T('bureau.enLigneMin', 'en ligne') : T('bureau.horsLigneMin', 'hors ligne'))));
    var v = b.querySelector('.voyant');
    // On ne remplace QUE la couche du dessus (cf. `--etat` dans la feuille) :
    // le cadre reste à la feuille, qui sait le changer quand le parc s'éteint.
    // Réécrire `background-image` ici emportait le cadre avec l'icône.
    if (jeu || absence) {
      v.classList.add('jeu');
      v.style.setProperty('--etat',
        "url('" + (jeu ? voyantUrl(jeu) : absenceUrl(absence)) + "')");
    } else {
      v.classList.remove('jeu');
      v.style.removeProperty('--etat');
    }
  }

  function ligneContact(c) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sl-contact';
    b.setAttribute('data-frutiz', String(c.pseudo || '').toLowerCase());
    b.innerHTML = '<span class="voyant"></span><span class="nom"></span>';
    b.querySelector('.nom').textContent = c.pseudo;
    // L'encre du pseudo suit le GENRE (`UserSlot.onInfoBasic`, 0x63a51) : les
    // règles vivent dans light.html, elles valent pour le carnet comme pour la
    // liste des connectés — c'est le même `userSlot`.
    if (c.genre) b.setAttribute('data-genre', c.genre);
    b._fbFiche = c;
    habillerLigneContact(b, c);
    b.addEventListener('click', function (ev) {
      if (Date.now() - dernierDepot < 250) return;   // c'était un GLISSÉ
      // SOI-MÊME AU CARNET : un clic sur sa pastille choisit son statut.
      if (ev.target.closest('.voyant') && estMoi(c.pseudo)) { menuStatut(ev.target.closest('.voyant')); return; }
      ouvrirFiche(c.pseudo);
    });
    // Un contact du carnet s'ATTRAPE. `UserSlot.initButtons` ne passe pas par
    // le contrôle de distance des fichiers : il branche `createDragIcon` sur
    // `onDragOut` — le glissé part dès que le curseur QUITTE le bouton, sans
    // seuil. Et ce qu'il emporte est un fichier « à naître » :
    //
    //     createDragIcon({ uid: "new", type: "contact",
    //                      desc: [userName + "@frutiparc.com"],
    //                      name: userName, fbouille: this.fbouille })
    //
    // — l'uid « new » est ce qui fait prendre à `FPDesktop.onDrop` la branche
    // `fileMng.make` : déposer un contact CRÉE le raccourci.
    attraperContact(b, c);
    return b;
  }

  // `onDragOut` : le bouton perd le curseur alors qu'il est enfoncé.
  function attraperContact(b, c) {
    b.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.preventDefault();
      var parti = false;
      var boite = b.getBoundingClientRect();
      var dehors = function (e) {
        if (!parti) {
          if (e.clientX >= boite.left && e.clientX <= boite.right
            && e.clientY >= boite.top && e.clientY <= boite.bottom) return;
          parti = true;
          glisseur.source = null;              // le slot RESTE en place
          creerIconeGlissee({
            uid: 'new', type: 'contact',
            desc: [c.pseudo + '@frutiparc.com', c.bouille || ''],
            name: c.pseudo,
          }, dessinBouille(c.bouille || ''), e.clientX, e.clientY);
        }
        glisseur.ctrl = !!(e.ctrlKey || e.metaKey);
        glisseur.el.style.left = e.clientX + 'px';
        glisseur.el.style.top = e.clientY + 'px';
      };
      var lache = function (e) {
        document.removeEventListener('pointermove', dehors);
        document.removeEventListener('pointerup', lache, true);
        if (!parti) return;
        e.preventDefault(); e.stopPropagation();
        finirGlisser(e.clientX, e.clientY);
      };
      document.addEventListener('pointermove', dehors);
      document.addEventListener('pointerup', lache, true);
    });
  }

  // Le voyant d'un jeu, celui-là même que la liste des connectés pose à
  // gauche du pseudo. Seul Swapou change de nom au passage (swapou2 côté
  // serveur), comme dans `VOYANT_ASSET_KEY` du light.
  // `?v=` : le voyant redessiné — /fb est « immutable », même table que
  // `VOYANT_VERSION` du light.
  var VOYANT_VERSION = { jamajama: 3, minifever: 4, utopiz: 2, corridor: 4, poulpi: 2 };
  function voyantUrl(jeu) {
    return '/fb/voyant_' + (jeu === 'swapou2' ? 'swapou' : jeu) + '.png' + (VOYANT_VERSION[jeu] ? '?v=' + VOYANT_VERSION[jeu] : '');
  }
  /*
   * Le STATUT D'ABSENCE (`/status work`) : l'autre chose que le clip `status`
   * peut poser à la place de la pastille. `UserSlot.display` (0xc8241) essaie
   * `internal` — le jeu —, puis `external` — l'absence —, et ne retombe sur la
   * présence qu'à défaut des deux. Les cinq dessins sortent de la bande #252
   * par scripts/extract-statuts-absence.js, sous leurs étiquettes d'origine.
   */
  function absenceUrl(nom) { return '/fb/statut_' + nom + '.png'; }
  var ABSENCE_NOM = {
    away: T('bureau.absent', 'Absent'), phone: T('bureau.auTelephone', 'Au téléphone'),
    zzz: T('bureau.dort', 'Dort'), work: T('bureau.auTravail', 'Au travail'),
    eat: T('bureau.aTable', 'À table'),
  };
  var JEUX_NOM = {
    forum: 'Forum', bkiwi: 'Burning Kiwi', mb2: 'MotionBall 2', swapou: 'Swapou',
    swapou2: 'Swapou', snake3: 'Frutisnake', snake2vk: 'Frutisnake 2 VK', bandas: 'Frutibandas', grapiz: 'Grapiz',
    kaluga: 'Kaluga', miniwave: 'Mini-Wave', minipixiz: 'Mini-Pixiz',
    minifever: 'Mini-Fever', jamajama: 'JamaJama', zibal: 'Zibal', corridor: 'Mini-Corridor',
    utopiz: 'Utopiz', poulpi: 'Poulpi', costomate: 'Costomate Symphonie',
  };
  function libelleJeu(jeu) {
    var n = JEUX_NOM[jeu] || jeu;
    return jeu === 'forum' ? T('bureau.litLeForum', 'lit le forum') : T('bureau.joueA', 'joue à {jeu}', { jeu: n });
  }

  /*
   * `win.Alert` (DoInitAction sprite#812) — LA BOÎTE D'ALERTE DU BUREAU.
   *
   * Deux cadres et rien d'autre, écrits dans son `initFrameSet` :
   *
   *     frameDoc     cpDocument frSystem   min { w: 200, h: 80 }
   *     frameButton  cpDocument frSystem   min { w: 200, h: 24 }
   *
   * `init` finit par `moveToCenter()` : elle s'ouvre au milieu, comme
   * l'explorateur. Le bouton dit « Fermer » — `_global.langText.close`.
   *
   * C'est ce que `openErrorAlert` ouvre, et c'est par là que passe le refus de
   * `createChannel` : « Impossible de créer ce salon : » suivi du motif.
   */
  var alerteSeq = 0;
  function alerte(titre, texte) {
    var phrase = String(titre || '') + String(texte || '');
    if (!actif) { window.alert(phrase); return null; }
    var id = 'fb-alerte-' + (++alerteSeq);
    var p = document.createElement('div');
    p.id = id;
    p.className = 'fb-alerte-panneau';
    var doc = document.createElement('div');
    doc.className = 'fb-alerte-doc';
    doc.textContent = phrase;
    var pied = document.createElement('div');
    pied.className = 'fb-alerte-pied';
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'fb-alerte-ok';
    ok.textContent = T('commun.fermer', 'Fermer');
    pied.appendChild(ok);
    p.appendChild(doc);
    p.appendChild(pied);
    $('#app').appendChild(p);
    RUBRIQUES[id] = {
      panneau: '#' + id, titre: 'Frutiparc', fruit: 'winAlert',
      l: 260, h: 130, min: minFenetre(200, 80 + 24), centre: true, fixe: true,
    };
    var partir = function () {
      fermerFenetre(id);
      delete RUBRIQUES[id];
      p.remove();
    };
    ok.addEventListener('click', partir);
    ouvrirFenetre(id);
    var f = fenetres[id];
    // Une alerte se lit PAR-DESSUS l'onglet qui a la main : sans cela, elle
    // s'ouvrait sur le bureau escamoté, invisible derrière le jeu en onglet.
    if (f && f.fen) f.fen.classList.add('fen-par-dessus');
    if (f && f.fen) {
      var croix = f.fen.querySelector('.fen-btn.fermer');
      if (croix) croix.addEventListener('click', function () { delete RUBRIQUES[id]; p.remove(); });
    }
    ok.focus();
    return id;
  }

  /*
   * LA MÊME BOÎTE, AVEC UN CHOIX. `win.Alert` n'a qu'un bouton ; la question
   * du déport en demande trois. Même fenêtre, mêmes gélules, une par choix —
   * chacune referme la boîte avant d'agir.
   */
  function demander(titre, texte, choix) {
    var id = alerte(titre, texte);
    if (!id) return;                       // hors bureau : window.alert a suffi
    var p = document.getElementById(id);
    var f = fenetres[id];
    var pied = p && p.querySelector('.fb-alerte-pied');
    if (!pied) return;
    pied.innerHTML = '';
    pied.classList.add('fb-alerte-choix');
    choix.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fb-alerte-ok';
      b.textContent = c.titre;
      b.addEventListener('click', function () {
        fermerFenetre(id);
        delete RUBRIQUES[id];
        p.remove();
        c.faire();
      });
      pied.appendChild(b);
      if (i === 0) b.focus();
    });
    // Le texte est plus long qu'une alerte : la boîte s'élargit d'autant.
    if (f && f.fen) { f.fen.style.width = '360px'; f.fen.style.height = '170px'; }
  }

  /*
   * LES QUESTIONS DU BUREAU, DANS UNE FENÊTRE DU BUREAU.
   *
   * `window.confirm` et `window.prompt` ouvrent une boîte du NAVIGATEUR : elle
   * ne ressemble pas au parc, et certains navigateurs la refusent tout net
   * (« prompt() is not supported ») — le geste échouait alors en silence, sans
   * dossier créé ni contact retiré. Elles passent donc par `win.Alert`, comme
   * toutes les autres boîtes du bureau.
   */
  function confirmer(texte, oui) {
    if (!actif) { if (window.confirm(texte)) oui(); return; }
    demander('', texte, [
      { titre: T('commun.ok', 'OK'), faire: oui },
      { titre: T('commun.annuler', 'Annuler'), faire: function () {} },
    ]);
  }

  // `faire(nom)` reçoit le texte tapé, sans espaces autour ; rien si on annule
  // ou qu'on valide un champ vide.
  function demanderNom(question, defaut, faire) {
    if (!actif) {
      var v = null;
      try { v = window.prompt(question, defaut); } catch (e) { v = null; }
      v = String(v || '').trim();
      if (v) faire(v);
      return;
    }
    // LA FENÊTRE DU « LIEN EXTERNE », EN JAUNE : même gabarit (texte, champ,
    // gélules verte et rouge, hauteur à la mesure du contenu), mais le champ
    // jaune de l'explorateur et la pastille du dossier — c'est un dossier
    // qu'on nomme, pas un avertissement.
    var id = 'fb-nom-' + (++alerteSeq);
    var p = document.createElement('div');
    p.id = id;
    p.className = 'fb-nom-panneau';
    var champ = document.createElement('input');
    champ.type = 'text';
    champ.className = 'fb-nom-champ';
    champ.maxLength = 40;
    champ.value = defaut || '';
    champ.setAttribute('aria-label', question);
    var pied = document.createElement('div');
    pied.className = 'qa-rang';
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'lx-aller';
    ok.textContent = T('bureau.creer', 'Créer');
    var non = document.createElement('button');
    non.type = 'button';
    non.className = 'lx-fermer';
    non.textContent = T('commun.annuler', 'Annuler');
    pied.appendChild(ok);
    pied.appendChild(non);
    p.appendChild(champ);
    p.appendChild(pied);
    $('#app').appendChild(p);
    RUBRIQUES[id] = {
      panneau: '#' + id, titre: T('bureau.nouveauDossier', 'Nouveau dossier'), fruit: 'winExplorer',
      l: 230, h: 160, fixe: true, min: minFenetre(200, 120), centre: true, sansOnglet: true,
    };
    var fini = false;
    var partir = function (valider) {
      if (fini) return;
      fini = true;
      var v = champ.value.trim();
      fermerFenetre(id);
      delete RUBRIQUES[id];
      p.remove();
      if (valider && v) faire(v);
    };
    ok.addEventListener('click', function () { partir(true); });
    non.addEventListener('click', function () { partir(false); });
    champ.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); partir(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); partir(false); }
    });
    ouvrirFenetre(id);
    var f = fenetres[id];
    if (f && f.fen) {
      f.fen.classList.add('fen-par-dessus');
      var croix = f.fen.querySelector('.fen-btn.fermer');
      if (croix) croix.addEventListener('click', function () { partir(false); });
    }
    champ.focus();
    champ.select();
  }

  // ── « Salons publics » (`win.RoomList` 0xbebb6, `cp.RoomList` 0x70733) ──
  //
  // Sur mobile, choisir son salon c'est dérouler un `<select>`. Sur le bureau
  // d'époque, c'est une FENÊTRE : la liste des salons avec leur affluence, une
  // rangée par salon, et sous elle une barre pour en créer un.
  //
  // `cp.RoomList.setList` (0x70881) donne la loi au mot près :
  //
  //     pal.bg = style.color[0]                  // frRoomList → colorSet.pink
  //     pour chaque salon i :
  //       texte  = nom + " (" + nbUser + ")"
  //       hauteur = 20                            // reg7, écrit en dur
  //       clic   = win.box.join(salon.id)
  //       si i % 2 == 0 : fond = pal.bg.shade     // UNE rangée sur deux
  //       butText._y = i * 20
  //
  // Les teintes sont relevées au pixel sur le rendu Ruffle 1:1 (scratchpad/
  // ref3-salons.png) : rangée paire `#FEABAB`, impaire `#FEC9C9`, survol
  // `#FFF2F2` (paires ET impaires), encre `#BA4444`. Le SWF ne marque PAS le
  // salon courant — on ne le marque pas non plus.
  var salonsPanneau = null;

  function panneauSalons() {
    if (salonsPanneau) return salonsPanneau;
    var p = document.createElement('section');
    p.className = 'panel';
    p.id = 'salons-panel';
    var liste = document.createElement('div');
    liste.className = 'sp-liste';
    // La barre du bas : `initFrameSet` (0xbec4d) y pose, dans cet ordre, un
    // espace de 4, un `<b l="butPushStandard">` étiqueté `chat.create_channel`,
    // un espace de 10, puis le champ `<i v="roomName">`.
    var pied = document.createElement('div');
    pied.className = 'sp-pied';
    var creer = document.createElement('button');
    creer.type = 'button';
    creer.className = 'sp-creer';
    creer.textContent = T('bureau.creerSalon', 'créer un salon');
    var nom = document.createElement('input');
    nom.type = 'text';
    nom.className = 'sp-nom';
    nom.maxLength = 60;
    nom.setAttribute('aria-label', T('bureau.sujetSalonACreer', 'Sujet du salon à créer'));
    /*
     * `box.RoomList.createChannel(n)` (0xa65a5), au mot près :
     *
     *     if (n === undefined || n.length === 0) {
     *       openErrorAlert(Lang.fv("error.chat.topic_required"));
     *       return;
     *     }
     *     channelMng.create(n);
     *     this.close();
     *
     * Le salon porte le SUJET qu'on lui donne, et il est PRIVÉ au sens du
     * listing : il n'apparaît que dans la fenêtre de ceux qui y sont (c'est le
     * serveur qui le retire du `<q>` des autres). Redonner un sujet déjà pris
     * y entre au lieu d'ouvrir un doublon — c'est ainsi qu'on invite.
     */
    var lancerCreation = function () {
      var S = window.SalonsBureau;
      if (!S || !S.creer || creer.disabled) return;
      var sujet = nom.value.trim();
      if (!sujet) {
        alerte(T('bureau.salonSansSujet',
          'Impossible de créer ce salon : Vous devez spécifier un sujet pour créer un salon.'));
        nom.focus();
        return;
      }
      creer.disabled = true;
      S.creer(sujet).then(function () {
        nom.value = '';
        creer.disabled = false;
        // `this.close()` : la fenêtre des salons se referme derrière soi, celle
        // du salon vient de s'ouvrir. (La clé d'une fenêtre est celle de son
        // PANNEAU, pas de sa rubrique — cf. `ouvrirFenetre`.)
        fermerFenetre('salons-panel');
      }, function (e) {
        creer.disabled = false;
        // Le motif vient du serveur, tel quel (il le rend dans la langue du joueur).
        alerte(T('bureau.salonImpossible', 'Impossible de créer ce salon : {motif}',
          { motif: (e && e.message) || '' }));
      });
    };
    creer.addEventListener('click', lancerCreation);
    nom.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); lancerCreation(); }
    });
    pied.appendChild(creer);
    pied.appendChild(nom);
    p.appendChild(liste);
    p.appendChild(pied);
    salonsPanneau = p;
    return p;
  }

  function majSalons() {
    if (!salonsPanneau) return;
    var pont = window.SalonsBureau;
    if (!pont) return;
    var liste = salonsPanneau.querySelector('.sp-liste');
    var salons = pont.liste() || [];
    liste.textContent = '';
    salons.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-salon' + (i % 2 === 0 ? ' paire' : '');
      b.textContent = s.nom + ' (' + s.nbUser + ')';
      // `box.join` instancie une `box.Chat` de plus : le salon prend SA
      // fenêtre, et celles déjà ouvertes restent où elles sont.
      b.addEventListener('click', function () { pont.rejoindre(s.id); });
      liste.appendChild(b);
    });
  }

  function ouvrirSalonsPublics() {
    if (!actif) return;
    ouvrirFenetre('salons');
    majSalons();
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LA RECHERCHE DE FRUTIZ
     `win.Search` (0x855db) · `win.search.Frutiz` (0x86170) · `box.Search`
     (0x984e7) · `cp.SearchSlot` (0xc79dd)

     Une deuxième fenêtre sans équivalent mobile — comme « Salons publics », on
     la bâtit ici de toutes pièces. Deux portes y mènent, et ce sont celles de
     l'époque : le bouton du bas de la bande des contacts
     (`SideList.buildList` 0xa115b : `butSearch.onPress = uniqWinMng.open("search")`)
     et l'entrée « Recherche » du menu de l'onglet Bureau (`FPDesktop.getMenu`).

     ── LE GABARIT ──────────────────────────────────────────────────────────
     `win.Search.init` (0x85629) tient en trois lignes :

         mWidth = 270 ; flResizable = false ; flAdvance = false

     et `initFrameSet` (0x8567a) empile, de haut en bas :

         doc          cpDocument « search », style frSystem, min {w:270, h:20},
                      marge y.min = 6 / y.ratio = 0, args {flDocumentFit:true}
         showFrame    un cadre nu, min {w:270, h:0} — c'est là que vont les blocs
         pageSelector cpPageSelector, min {w:270, h:24}, dans margin.bottom,
                      marge x.min = 10

     `flDocumentFit` : la fenêtre PREND LA TAILLE DE SON CONTENU. Elle grandit
     donc quand la recherche avancée se déplie, et quand les résultats
     arrivent — d'où `updateSize()` appelé (deux fois !) par `toggleAdvance` et
     `frameSet.update()` après chaque `displayBloc`.

     ── LE FORMULAIRE ───────────────────────────────────────────────────────
     `getSearchLines` (0x862c9) rend UNE ligne, dans cet ordre :

         text   width 60   « pseudo : »
         input             variable "pseudo", maxChars 18, restrict "0-9a-zA-Z"
         spacer width 4
         button            « ok »       → launchSearch
         button dx 3       « avancée »  → toggleAdvance   [si flAdvanceAvailable]

     `getAdvanceSearchLines` (0x8646d) en rend QUATRE :

         text 48 « sexe : »   radio 76 « Masculin » M
                              radio 76 « Feminin »  F
                              radio 60 « Tous »     ""
         text 66 « age min : » input 40 (maxChars 2, restrict "0-9")
         spacer 12
         text 66 « age max : » input 40 (maxChars 2, restrict "0-9")
         text 50 « pays : »    comboBox big 100, variable "country"
         text 50 « region : »  comboBox big 100, variable "region"

     L'ORDRE DES TROIS BOUTONS DE SEXE est bien celui-là : `InitArray` renverse
     l'ordre d'empilement, et le bytecode empile Tous, Feminin, Masculin, puis
     l'étiquette. Le menu d'origine disait donc « sexe : Masculin Feminin
     Tous » — c'est contre-intuitif, et c'est ce qu'il disait. On le garde. (Le
     « Feminin » sans accent est d'origine aussi.)

     `launchSearch` de la fenêtre Frutiz (0x86a57) commence par une trappe de
     mise au point : si la touche ENTRÉE est enfoncée pendant l'appui sur « ok »,
     elle affiche quatre « bumdum » de Bordeaux au lieu d'interroger le serveur.
     ÉCART ASSUMÉ : on ne reproduit pas l'outillage des auteurs.

     ── UNE ENTRÉE DU LISTING ───────────────────────────────────────────────
     `cp.SearchSlot`, `th = 44`, `mLeft = 24`, bloc de 270 × 50 :

         status     (le voyant)  16 × 16 en (2, 0), bg figé sur son image 2
         countryBox (le drapeau) 16 × 16 en (2, th·0.5 = 22)
         frutiScreen (la bouille) fix 44 × 44 en (mLeft = 24, 0)
         doc         cpDocument 190 × 44 en (mLeft + th + 8 = 76, 1), deux
                     lignes : [pseudo 110 en gras 11 | région, taille 10, à
                     droite] et [« $age ans » 60 | ville, taille 10, à droite]

     et derrière le doc, `updateInfoBackground` (0xc8026) peint un carré
     arrondi (`drawCustomSquare`, chrome compris) :

         x = th + mLeft + 6 = 74   w = width − (x + 2)   h = th
         inline 2, outline 2, curve 4
         color.main    = colorSet.pink | colorSet.green
         color.inline  = la même en .shade
         color.outline = win.style.global.color[0].shade = #DDDDDD

     LE GENRE DÉCIDE DE TOUT : `info.gender == "M"` donne le VERT (frSheet), et
     tout le reste — les filles ET le genre inconnu — le ROSE (frRoomList).
     C'est la même règle que la couleur des pseudos dans les salons.

     Enfin, `select()` (0xc830e) : `frutizInfMng.open(info.nickname)` — cliquer
     une entrée ouvre la fiche, où que l'on clique dessus (la bouille comme le
     document ont le même `onPress`).
  */
  var RC_LARGEUR = 270;                 // `mWidth`
  var RC_BLOC_MAX = 6;                  // `blocMax`
  var RC_TH = 44, RC_MLEFT = 24;        // `cp.SearchSlot.th` et `.mLeft`
  var RC_BLOC_H = 50;                   // `displayBloc` : h = 50, en dur
  var RC_LIGNE = 22;                    // une ligne du formulaire
  var RC_PIED = 24;                     // `cpPageSelector` min h
  /*
   * LES DRAPEAUX DU LISTING, dans l'ordre de la table <ct>.
   *
   * Les six premières images sont celles de `countryBox`, dans leur ordre de
   * clip. Elles se recoupent exactement avec la table de lang_french.xml
   * (France 1, Belgique 2, Luxembourg 3, Canada 4, Suisse 5) :
   * `gotoAndStop(info.countryCode)` reçoit l'INDEX en chaîne, ne trouve pas
   * d'étiquette « 3 » et retombe sur le numéro d'image — d'où la coïncidence,
   * qui n'en est pas une. Un code vide devient « ot » (`initScreen` le
   * réécrit), et Flash borne les autres : au-dessous de 1 on reste sur la
   * France, au-delà de la table on tombe sur « ot ».
   *
   * ── TROIS PAYS DE PLUS, ET « ot » RESTE LE DERNIER ────────────────────────
   *
   * Le Maroc, les Pays-Bas et le Royaume-Uni ont rejoint la table (indices 6,
   * 7 et 8) : des joueurs les demandaient, et la fiche n'offrait que cinq
   * pays. Leurs drapeaux ne sortent donc PAS du SWF — c'est un ajout du
   * portage, et `recherche.json`, qui est le relevé de ce que le clip
   * contient, n'en parle pas.
   *
   * L'ordre de ce tableau est celui de la table, et « ot » y reste EN
   * DERNIER : c'est lui qui sert de repli au-delà du dernier pays connu, et
   * le borneur ci-dessous en dépend. Un pays ajouté à la table doit donc
   * venir ici AVANT « ot », jamais après.
   *
   * (Le client Flash d'origine, lui, ne connaît que ses six images : un
   * Marocain y verra le drapeau générique dans le listing, et son pays
   * correctement nommé partout ailleurs — la table, elle, est commune.)
   */
  var RC_DRAPEAUX = ['fr', 'be', 'lu', 'ca', 'ch', 'mo', 'nl', 'uk', 'ot'];
  function drapeauDe(co) {
    var s = String(co == null ? '' : co);
    if (s === '') return 'ot';
    var n = Number(s);
    if (!isFinite(n)) return 'ot';
    if (n < 1) return RC_DRAPEAUX[0];
    return RC_DRAPEAUX[Math.min(Math.round(n), RC_DRAPEAUX.length) - 1];
  }

  var rcPanneau = null;
  var rcEtat = {
    avance: false,        // `flAdvance`
    charge: false,        // `flLoading`
    depart: 0,            // `currentSearch.s`
    total: 0,             // `nbResult`
    resultats: [],
    pays: null,           // la table <ct>, une fois chargée
  };

  function panneauRecherche() {
    if (rcPanneau) return rcPanneau;
    var p = document.createElement('section');
    p.className = 'panel';
    p.id = 'recherche-panel';

    var form = document.createElement('div');
    form.className = 'rc-form';

    // ── La ligne simple ────────────────────────────────────────────────────
    var l1 = ligneRecherche();
    l1.appendChild(etiquetteRecherche(T('bureau.rcPseudo', 'pseudo :'), 60));
    var pseudo = document.createElement('input');
    pseudo.type = 'text';
    pseudo.className = 'rc-in rc-pseudo';
    pseudo.maxLength = 18;
    pseudo.setAttribute('aria-label', T('bureau.rcPseudoCherche', 'Pseudo cherché'));
    l1.appendChild(pseudo);
    l1.appendChild(espaceRecherche(4));
    var ok = boutonRecherche('ok', 'rc-ok');
    l1.appendChild(ok);
    // « avancée » : le bouton n'EXISTE que si l'on a le Bananocle
    // (`flAdvanceAvailable`). `dx: 3` — trois pixels de plus que l'espace
    // ordinaire entre deux éléments d'une ligne.
    var avance = boutonRecherche(T('bureau.rcAvancee', 'avancée'), 'rc-avance');
    avance.style.marginLeft = '3px';
    l1.appendChild(avance);
    form.appendChild(l1);

    // ── Les quatre lignes avancées ─────────────────────────────────────────
    var av = document.createElement('div');
    av.className = 'rc-avancee';

    var lS = ligneRecherche();
    lS.appendChild(etiquetteRecherche(T('bureau.rcSexe', 'sexe :'), 48));
    lS.appendChild(radioRecherche('M', T('bureau.rcMasculin', 'Masculin'), 76));
    lS.appendChild(radioRecherche('F', T('bureau.rcFeminin', 'Feminin'), 76));
    lS.appendChild(radioRecherche('', T('bureau.rcTous', 'Tous'), 60, true));
    av.appendChild(lS);

    var lA = ligneRecherche();
    lA.appendChild(etiquetteRecherche(T('bureau.rcAgeMin', 'age min :'), 66));
    lA.appendChild(champAge('rc-agemin', T('bureau.rcAgeMinimum', 'Âge minimum')));
    lA.appendChild(espaceRecherche(12));
    lA.appendChild(etiquetteRecherche(T('bureau.rcAgeMax', 'age max :'), 66));
    lA.appendChild(champAge('rc-agemax', T('bureau.rcAgeMaximum', 'Âge maximum')));
    av.appendChild(lA);

    var lP = ligneRecherche();
    lP.appendChild(etiquetteRecherche(T('bureau.rcPays', 'pays :'), 50));
    var selP = document.createElement('select');
    selP.className = 'rc-combo rc-pays';
    selP.setAttribute('aria-label', T('bureau.rcPaysAria', 'Pays'));
    lP.appendChild(selP);
    av.appendChild(lP);

    var lR = ligneRecherche();
    lR.appendChild(etiquetteRecherche(T('bureau.rcRegion', 'region :'), 50));
    var selR = document.createElement('select');
    selR.className = 'rc-combo rc-region';
    selR.setAttribute('aria-label', T('bureau.rcRegionAria', 'Région'));
    lR.appendChild(selR);
    av.appendChild(lR);

    form.appendChild(av);
    p.appendChild(form);

    // ── Le listing, puis le sélecteur de page ──────────────────────────────
    var liste = document.createElement('div');
    liste.className = 'rc-liste';
    p.appendChild(liste);

    var pied = document.createElement('div');
    pied.className = 'rc-pied';
    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'rc-page rc-prev';
    prev.title = T('bureau.rcPagePrecedente', 'Page précédente');
    prev.innerHTML = '<img src="/fb/fleche_gauche.svg" alt="" aria-hidden="true">';
    var compte = document.createElement('span');
    compte.className = 'rc-compte';
    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'rc-page rc-next';
    next.title = T('bureau.rcPageSuivante', 'Page suivante');
    next.innerHTML = '<img src="/fb/fleche_droite.svg" alt="" aria-hidden="true">';
    pied.appendChild(prev);
    pied.appendChild(compte);
    pied.appendChild(next);
    p.appendChild(pied);

    // ── Le câblage ─────────────────────────────────────────────────────────
    ok.addEventListener('click', lancerRecherche);
    // La touche entrée dans un champ vaut l'appui sur « ok » : `cpInput` d'époque
    // relaie `onEnter` au premier bouton de sa ligne.
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); lancerRecherche(); }
    });
    // `restrict` d'un champ Flash : les touches interdites ne s'écrivent pas.
    filtrerSaisie(pseudo, /[^0-9A-Za-z]/g);
    filtrerSaisie(av.querySelector('.rc-agemin'), /[^0-9]/g);
    filtrerSaisie(av.querySelector('.rc-agemax'), /[^0-9]/g);
    avance.addEventListener('click', basculerAvancee);
    selP.addEventListener('change', majComboRegion);
    prev.addEventListener('click', pagePrecedente);
    next.addEventListener('click', pageSuivante);

    rcPanneau = p;
    return p;
  }

  function ligneRecherche() {
    var d = document.createElement('div');
    d.className = 'rc-ligne';
    return d;
  }
  function etiquetteRecherche(txt, largeur) {
    var s = document.createElement('span');
    s.className = 'rc-lbl';
    s.style.width = largeur + 'px';
    s.textContent = txt;
    return s;
  }
  function espaceRecherche(largeur) {
    var s = document.createElement('span');
    s.className = 'rc-espace';
    s.style.width = largeur + 'px';
    return s;
  }
  function boutonRecherche(txt, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'rc-but ' + cls;
    b.textContent = txt;
    return b;
  }
  function radioRecherche(val, txt, largeur, coche) {
    var l = document.createElement('label');
    l.className = 'rc-radio';
    l.style.width = largeur + 'px';
    var r = document.createElement('input');
    r.type = 'radio';
    r.name = 'rc-sexe';
    r.value = val;
    if (coche) r.checked = true;
    l.appendChild(r);
    l.appendChild(document.createTextNode(txt));
    return l;
  }
  function champAge(cls, aria) {
    var i = document.createElement('input');
    i.type = 'text';
    i.className = 'rc-in ' + cls;
    i.maxLength = 2;
    i.style.width = '40px';
    i.setAttribute('aria-label', aria);
    return i;
  }
  // `restrict` : Flash refuse la frappe, il ne nettoie pas après coup. On s'en
  // approche au plus près — la position du curseur est conservée.
  function filtrerSaisie(champ, interdit) {
    if (!champ) return;
    champ.addEventListener('input', function () {
      var propre = champ.value.replace(interdit, '');
      if (propre === champ.value) return;
      var p = champ.selectionStart;
      champ.value = propre;
      try { champ.setSelectionRange(p - 1, p - 1); } catch (e) {}
    });
  }

  // Le formulaire tel que `win.Search.launchSearch` (0x859f9) le ramasse :
  // `for (n in doc.card) obj[n] = doc.card[n].value`.
  function formulaireRecherche() {
    if (!rcPanneau) return {};
    var sexe = rcPanneau.querySelector('.rc-avancee input[name="rc-sexe"]:checked');
    var pays = rcPanneau.querySelector('.rc-pays');
    var reg = rcPanneau.querySelector('.rc-region');
    var f = { pseudo: rcPanneau.querySelector('.rc-pseudo').value };
    // Une recherche SIMPLE n'envoie que le pseudo : les champs avancés ne
    // figurent dans `doc.card` que lorsque leurs lignes sont montées.
    if (rcEtat.avance) {
      f.gender = sexe ? sexe.value : '';
      f.ageMin = rcPanneau.querySelector('.rc-agemin').value;
      f.ageMax = rcPanneau.querySelector('.rc-agemax').value;
      f.country = pays ? pays.value : '';
      f.region = reg ? reg.value : '';
    }
    return f;
  }

  function pontRecherche() { return window.RechercheBureau || null; }

  /*
   * `win.Search.launchSearch` : la boîte part chercher, le sélecteur de page
   * dit « chargement... » et la fenêtre se remet à jour. Le premier appel
   * repart toujours de zéro (`box.launchSearch` pose `q.s = 0`).
   */
  function lancerRecherche() {
    var P = pontRecherche();
    if (!P || rcEtat.charge) return;
    rcEtat.depart = 0;
    envoyerRecherche();
  }
  function envoyerRecherche() {
    var P = pontRecherche();
    if (!P) return;
    if (!P.chercher(formulaireRecherche(), rcEtat.depart)) return;
    rcEtat.charge = true;
    texteDePage(T('bureau.rcChargement', 'chargement...'));
  }
  // `box.nextPage` (0x98cfe) : rien à faire si l'on charge déjà, et rien non
  // plus si l'on est sur la dernière page — la condition est écrite en clair,
  // `currentSearch.s < nbResult − nbPerPage`.
  function pageSuivante() {
    if (rcEtat.charge) return;
    if (!(rcEtat.depart < rcEtat.total - RC_BLOC_MAX)) return;
    rcEtat.depart = Math.min(rcEtat.total, rcEtat.depart + RC_BLOC_MAX);
    envoyerRecherche();
  }
  function pagePrecedente() {
    if (rcEtat.charge) return;
    if (!(rcEtat.depart > 0)) return;
    rcEtat.depart = Math.max(rcEtat.depart - RC_BLOC_MAX, 0);
    envoyerRecherche();
  }

  /*
   * `win.Search.toggleAdvance` (0x8597f), au mot près :
   *
   *     flAdvance = !flAdvance
   *     box.onAdvanceSearch(flAdvance)      // ← LE BANANOCLE SUR LE NEZ
   *     updateSearchFrame() ; updateSize() ; updateSize()
   */
  function basculerAvancee() {
    if (!rcPanneau) return;
    rcEtat.avance = !rcEtat.avance;
    rcPanneau.classList.toggle('avancee-ouverte', rcEtat.avance);
    var P = pontRecherche();
    if (P && P.porterBananocle) P.porterBananocle(rcEtat.avance);
    if (rcEtat.avance) chargerCombosPays();
    ajusterFenetreRecherche();
  }

  /*
   * Les deux menus déroulants. `box.Search` (0x98564) bâtit `countryList` avec
   * un TITRE en tête, dont la clé est `undefined` : tant qu'on ne descend pas
   * dedans, aucun `co` ne part. `onCountryChange` (0x986db) refait alors celui
   * des régions, titre compris, et `updateRegionCombo` (0x867be) le repose sur
   * sa première entrée.
   *
   * Les libellés des trois titres viennent du fichier de langue, et ils ne
   * sont plus reconstruits : `frutiparc/lang_french.as` les porte au mot près.
   *
   *     search.country_combo_title  = "Tout Pays..."
   *     search.region_combo_title   = "Tout(e) $n..."
   *     search.region_combo_none    = "non disponible"
   *     search.choose_country_first = "Choisissez votre pays en premier..."
   *
   * La SUBSTITUTION du titre des régions est `fv(clé, {n:
   * regionName.toLowerCase()})`, où `regionName` est l'attribut `tn` de la
   * table <ct>. Il ne vaut « département » que pour la France — les quatre
   * autres pays y portent leur propre code (« be », « lu », « ca », « ch »).
   * C'est la donnée d'origine, on ne la corrige pas : le Canada affiche donc
   * « Tout(e) ca... », et c'était bien ainsi en 2005.
   */
  var RC_TITRE_PAYS = T('bureau.rcToutPays', 'Tout Pays...');
  var RC_TITRE_AVANT_PAYS = T('bureau.rcPaysEnPremier', 'Choisissez votre pays en premier...');
  var RC_TITRE_SANS_REGION = T('bureau.rcNonDisponible', 'non disponible');
  function chargerCombosPays() {
    var P = pontRecherche();
    if (!P || !P.tablePays || rcEtat.pays) { majComboPays(); return; }
    P.tablePays(function (table) {
      rcEtat.pays = table || [];
      majComboPays();
      // La table peut arriver APRÈS une première page de résultats (elle passe
      // par le réseau) : les entrées déjà posées porteraient « Inconnu » pour
      // toujours. On les redessine, elles seules.
      if (rcEtat.resultats.length) redessinerResultats();
      ajusterFenetreRecherche();
    });
  }
  function majComboPays() {
    if (!rcPanneau) return;
    var sel = rcPanneau.querySelector('.rc-pays');
    if (!sel) return;
    var garde = sel.value;
    sel.textContent = '';
    sel.appendChild(optionRecherche('', RC_TITRE_PAYS));
    (rcEtat.pays || []).forEach(function (c) {
      sel.appendChild(optionRecherche(c.code, c.nom));
    });
    sel.value = garde || '';
    if (!sel.value) sel.selectedIndex = 0;
    majComboRegion();
  }
  function majComboRegion() {
    if (!rcPanneau) return;
    var selP = rcPanneau.querySelector('.rc-pays');
    var sel = rcPanneau.querySelector('.rc-region');
    if (!selP || !sel) return;
    sel.textContent = '';
    var pays = null;
    (rcEtat.pays || []).forEach(function (c) {
      if (String(c.code) === String(selP.value)) pays = c;
    });
    if (!pays) {
      sel.appendChild(optionRecherche('', RC_TITRE_AVANT_PAYS));
    } else if (!(pays.regions || []).length) {
      sel.appendChild(optionRecherche('', RC_TITRE_SANS_REGION));
    } else {
      var n = String(pays.nomRegion || '').toLowerCase();
      // Le nom de la subdivision (« département »…) vient de la table des pays.
      sel.appendChild(optionRecherche('', T('bureau.rcToutLieu', 'Tout(e) {lieu}...',
        { lieu: n || T('bureau.rcLieu', 'lieu') })));
      pays.regions.forEach(function (r) {
        // `displayCode` : « 01 - Ain » plutôt que « Ain » tout court.
        sel.appendChild(optionRecherche(r.code,
          pays.afficherCode ? (r.code + ' - ' + r.nom) : r.nom));
      });
    }
    // `updateRegionCombo` finit par `valSetTo(0)` : le menu revient sur son
    // titre chaque fois qu'on change de pays.
    sel.selectedIndex = 0;
  }
  function optionRecherche(valeur, texte) {
    var o = document.createElement('option');
    o.value = valeur;
    o.textContent = texte;
    return o;
  }

  /*
   * `win.Search.displayBloc` (0x86863) :
   *
   *     cleanPage()
   *     pour chaque info : newElement cpSearchSlot, min {w: mWidth, h: 50}
   *     nbPages = Math.ceil(searchMax / blocMax)
   *     setText(page + "/" + nbPages + " - " + searchMax + " réponse[s]")
   *     frameSet.update()
   *
   * Le pluriel se décide sur `searchMax > 1` — « 1 réponse », « 0 réponse ».
   */
  function afficherResultats(liste, page, total, erreur) {
    rcEtat.charge = false;
    if (!rcPanneau) return;
    if (erreur) {
      // `openErrorAlert(Lang.fv("error.cbee." + k))` : le code d'erreur du
      // serveur, que ce portage n'émet pas — on dit au moins qu'on a échoué.
      alerte(T('bureau.rcRefusee', 'Recherche impossible : le serveur a refusé la demande.'));
      texteDePage('');
      return;
    }
    if (total !== null && total !== undefined) rcEtat.total = Number(total) || 0;
    rcEtat.resultats = liste || [];
    redessinerResultats();
    var nbPages = Math.ceil(rcEtat.total / RC_BLOC_MAX);
    // « 0 réponse » au singulier en français, « 0 answers » en anglais : T.n.
    texteDePage(T.n('bureau.rcReponses', rcEtat.total,
      { one: '{page}/{pages} - {n} réponse', other: '{page}/{pages} - {n} réponses' },
      { page: page, pages: nbPages }));
    ajusterFenetreRecherche();
  }
  function redessinerResultats() {
    if (!rcPanneau) return;
    var zone = rcPanneau.querySelector('.rc-liste');
    if (!zone) return;
    zone.textContent = '';
    rcEtat.resultats.forEach(function (info) { zone.appendChild(blocRecherche(info)); });
  }
  function texteDePage(t) {
    if (!rcPanneau) return;
    var c = rcPanneau.querySelector('.rc-compte');
    if (c) c.textContent = t;
  }

  // Une entrée : `cp.SearchSlot.initScreen` (0xc7a79) et `initDoc` (0xc7cbe).
  function blocRecherche(info) {
    var d = document.createElement('div');
    d.className = 'rc-slot';
    // La couleur du bloc ET l'encre du document : `gender == "M"` → le vert,
    // TOUT LE RESTE → le rose. (Le genre inconnu suit les filles, d'époque.)
    d.setAttribute('data-genre', info.genre === 'M' ? 'M' : 'F');

    // Le voyant. `bg.gotoAndStop(2)` puis `updateStatus` (0xc818a) :
    //   presence == 0                → image « presence », ico = presence + 1
    //   status.internal défini       → image « internal », ico = le jeu
    //   status.external défini       → image « external », ico = l'absence
    //   sinon                        → image « presence », ico = presence + 1
    var voyant = document.createElement('span');
    voyant.className = 'rc-voyant';
    var ico = document.createElement('img');
    if (info.presence !== 0 && info.jeu) {
      ico.src = voyantUrl(info.jeu);
      ico.className = 'jeu';
      voyant.title = libelleJeu(info.jeu);
    } else if (info.presence !== 0 && ABSENCE_NOM[info.absence]) {
      // L'étiquette « external » du même clip. Le commentaire ci-dessus disait
      // « jamais émise ici » : elle l'est, depuis que `/status` existe — la
      // recherche reçoit la chaîne de statut entière, absence comprise.
      ico.src = absenceUrl(info.absence);
      ico.className = 'jeu';
      voyant.title = ABSENCE_NOM[info.absence];
    } else {
      // Le pip de `presence` : 0 rouge (hors ligne), 1 vert (en ligne),
      // 2 gris (invisible). Flash borne au-delà de la troisième image.
      var pr = Math.max(0, Math.min(2, Number(info.presence) || 0));
      ico.src = '/frutiz/sprites/recherche-presence-' + pr + '.svg';
      ico.className = 'pip';
      voyant.title = pr === 1 ? T('bureau.enLigne', 'En ligne')
        : (pr === 2 ? T('bureau.invisible', 'Invisible') : T('bureau.horsLigne', 'Hors ligne'));
    }
    ico.alt = '';
    voyant.appendChild(ico);
    d.appendChild(voyant);

    // Le drapeau.
    var dr = document.createElement('img');
    dr.className = 'rc-drapeau';
    dr.src = '/frutiz/sprites/recherche-pays-' + drapeauDe(info.pays) + '.svg';
    dr.alt = '';
    var P = pontRecherche();
    if (P && P.nomPays) dr.title = P.nomPays(info.pays);
    d.appendChild(dr);

    // La bouille, 44 × 44 — `attachMovie("frutiScreen", …, {fix:{w:th,h:th}})`
    // puis `onStatusObj({fbouille, status, presence})` : l'humeur voyage avec.
    var ec = document.createElement('div');
    ec.className = 'rc-bouille';
    if (info.bouille && info.bouille.length >= 4) {
      ec.innerHTML = FPBouilleVignette.html(info.bouille, { humeur: Number(info.humeur) || 0 });
      FPBouilleVignette.brancher(ec);
    }
    d.appendChild(ec);

    var doc = document.createElement('div');
    doc.className = 'rc-doc';
    var l1 = document.createElement('div');
    l1.className = 'rc-l1';
    var nom = document.createElement('span');
    nom.className = 'rc-nom';
    nom.textContent = info.pseudo;
    var reg = document.createElement('span');
    reg.className = 'rc-reg';
    reg.textContent = (P && P.nomRegion) ? P.nomRegion(info.pays, info.region) : '';
    l1.appendChild(nom);
    l1.appendChild(reg);
    var l2 = document.createElement('div');
    l2.className = 'rc-l2';
    var age = document.createElement('span');
    age.className = 'rc-age';
    // La date de naissance est FACULTATIVE (elle se renseigne dans la fiche) :
    // sans elle, `birthdayToAge` rend zéro, et « 0 ans » ne veut rien dire. On
    // laisse alors la case vide. (Avant, une naissance était posée d'office sur
    // chaque compte : tout le monde affichait le même âge, inventé.)
    age.textContent = info.age ? T('bureau.ageAns', '{age} ans', { age: info.age }) : '';
    var ville = document.createElement('span');
    ville.className = 'rc-ville';
    ville.textContent = info.ville || '';
    l2.appendChild(age);
    l2.appendChild(ville);
    doc.appendChild(l1);
    doc.appendChild(l2);
    d.appendChild(doc);

    // `select()` : la fiche s'ouvre, qu'on clique la bouille ou le document.
    d.addEventListener('click', function () {
      if (P && P.ouvrirFiche) P.ouvrirFiche(info.pseudo);
    });
    d.title = T('bureau.voirFiche', 'Voir la fiche de {nom}', { nom: info.pseudo });
    return d;
  }

  /*
   * `flDocumentFit` + `updateSize()` : la fenêtre fait la taille de ce qu'elle
   * contient. On la recalcule à chaque changement — dépliage de la recherche
   * avancée, arrivée d'une page de résultats — comme le SWF le fait par son
   * `frameSet.update()`.
   */
  function hauteurRecherche() {
    var lignes = 1 + (rcEtat.avance ? 4 : 0);
    // 6 : `Standard.getMargin().y.min` du document du formulaire.
    return 26 + 6 + lignes * RC_LIGNE + 4
      + rcEtat.resultats.length * RC_BLOC_H + RC_PIED + 4;
  }
  function ajusterFenetreRecherche() {
    var f = fenetres['recherche-panel'];
    if (!f) return;
    f.fen.style.height = Math.min(hauteurRecherche(),
      window.innerHeight - CORNER_Y - 12) + 'px';
    bornerDansEcran(f.fen);
  }

  function ouvrirRechercheFenetre() {
    if (!actif) return;
    ouvrirFenetre('recherche');
    // `flAdvanceAvailable` se relit à chaque ouverture : l'objet a pu être
    // acquis (ou perdu) entre deux. La réponse peut arriver en différé la
    // toute première fois — l'inventaire n'est demandé qu'une fois.
    var P = pontRecherche();
    if (P && P.bananocle) {
      P.bananocle(function (dispo) {
        if (!rcPanneau) return;
        rcPanneau.classList.toggle('avance-possible', dispo);
        if (!dispo && rcEtat.avance) basculerAvancee();
        else ajusterFenetreRecherche();
      });
    }
    /* LA TABLE <ct> SE CHARGE DÈS L'OUVERTURE, et pas seulement quand la
       recherche avancée se déplie. Les deux menus déroulants n'en sont pas les
       seuls clients : chaque ENTRÉE du listing y lit le nom de sa région
       (`cp.SearchSlot.initDoc` affiche `regionName`, pas l'index). Sans elle,
       `nomRegion` ne trouvait rien et tout le monde était « Inconnu » — le
       Québec de 3l_Professor comme le reste. `box.Search` d'époque la tient
       depuis son constructeur (`langText.countries`), donc bien avant tout
       résultat. */
    chargerCombosPays();
    ajusterFenetreRecherche();
    var champ = rcPanneau.querySelector('.rc-pseudo');
    if (champ) champ.focus();
  }

  /* ══════════════════════════════════════════════════════════════════════════
     L'EXPLORATEUR (`win.Explorer` 0x91d21, `box.Explorer` 0x86eb4)

     La fenêtre jaune qui montre un DOSSIER : « Mes disques », « Inventaire »,
     et tout ce qu'ils contiennent. Une seule classe pour les deux, comme
     d'époque — c'est le dossier ouvert qui décide de tout.

     `win.Explorer.init` donne le gabarit : `pos = {x:50, y:50, w:400, h:400}`,
     puis trois compos empilés,

         initNavigatorIconList()      la barre d'outils, si elle a des boutons
         displayNavigatorIconList()   compo « navigatorFrame », min {w:80,h:28}
                                      struct {x:{size:24,space:2}, y:{…}}
         displayExplorer()            compo « fileIconListFrame », le champ

     et la barre d'outils N'EXISTE PAS quand elle est vide (`if(!length) return`)
     — c'est pourquoi la racine de l'inventaire n'a pas de rangée de boutons et
     « Accessoires » en a une. Les boutons viennent de `butPushNavigator`, une
     image par action :

         flUp          → image 2, « explorer_up »              box.getParent
         flNewDirectory→ image 3, « explorer_new_folder »      nouveau dossier
         flRemoveAll   → image 4, « explorer_empty_recyclebin »
         flMail        → image 5, « explorer_new_mail »

     et `box.Explorer.onLoadList` décide lesquels selon le dossier :

         uid commence par « inv »  → ni nouveau dossier ni vidage
         uid == corbeille          → vidage
         uid ∈ {boîtes mail, inventaire, liste noire} → pas de nouveau dossier
         sinon                     → nouveau dossier
         flUp = le dossier a un parent

     La NAVIGATION se fait SUR PLACE : `IconFileBox.click` appelle
     `box.getList(uid)` pour un dossier, et la fenêtre se retitre du nom du
     dossier ouvert (`setTitle(this.list.desc[0])`). Rien ne s'empile.

     Le clic sur un FICHIER passe d'abord par `box.Explorer.specialClick` :

         uid commence par « invpicto, » → la pop-up des pictos du forum
         type == « bouille »            → mainCnx.cmd("fbouille", {f: desc[1]})
                                          (+ la fenêtre « recherche » pour le
                                          Bananocle — la blague d'origine)
         type == « wallpaper »          → wallPaper.loadWP(desc[1], desc[2])

     et sinon `_global.onFileClick`.

     Enfin les BANDEAUX D'AVERTISSEMENT, `window.displayAlert` : une phrase
     selon le dossier, prise telle quelle dans lang_french.as.

     Tout cela se branche sur `/ff/ls`, l'API que main.swf interroge déjà : le
     serveur du revival la sert pour tous ces dossiers. Le portage lit donc
     EXACTEMENT la même chose que le bureau Flash. */

  // Le cadre de chaque dessin sorti de fileIcon.swf (scripts/extract-frutiz-
  // explorer.js). Il donne l'origine du dessin par rapport au point
  // d'enregistrement du clip — c'est ce qui le pose au bon endroit dans sa case.
  var CADRES = null;
  function cadresExplorateur() {
    if (CADRES) return CADRES;
    CADRES = {};
    var x = new XMLHttpRequest();
    try {
      x.open('GET', '/frutiz/sprites/explorateur.json', false);
      x.send(null);
      if (x.status >= 200 && x.status < 300) CADRES = JSON.parse(x.responseText);
    } catch (e) { /* les icônes se poseront à leur taille naturelle */ }
    return CADRES;
  }

  // `but.icon.Standard.display` (0x842e0), au chiffre près :
  //     bx = 3, by = 4, textRatio = 0.5, icoRatio = 1.66 (1 pour une bouille)
  //     r4 = width × (1 − textRatio)          // width = case − 2×bx
  //     ico._xscale = ico._yscale = r4 × icoRatio        (en POUR CENT)
  //     ico._x = (width − r4) / 2
  //     titleField.pos = {x: 0, y: r4, w: width, h: height × textRatio}
  var EX_CASE = 80;                      // la case d'une icône, mesurée 1:1
  var EX_BX = 3, EX_BY = 4;
  var EX_LARGEUR = EX_CASE - 2 * EX_BX;  // 74
  var EX_R4 = EX_LARGEUR / 2;            // 37 — hauteur de l'icône ET y du titre

  // Les dossiers de l'inventaire, la boîte à disques, le carnet et la liste
  // noire : les racines que le bureau ouvre depuis ses icônes.
  var EXPLORATEURS = {
    disques:    { panneau: '#ex-disques-panel',    uid: 'disccollector', titre: T('bureau.mesDisques', 'Mes disques') },
    cartouches: { panneau: '#ex-cartouches-panel', uid: 'cartridges',    titre: T('bureau.mesCartouches', 'Mes cartouches'),
                  // le violet de la Liste noire
                  style: 'noire' },
    inventaire: { panneau: '#ex-inventaire-panel', uid: 'inventory',     titre: T('bureau.inventaire', 'Inventaire') },
    contacts:   { panneau: '#ex-contacts-panel',   uid: 'mycontact',     titre: T('bureau.mesContacts', 'Mes contacts') },
    // `styleName` : la liste de l'explorateur ne déclare pas sa peau en dur,
    // elle prend celle du DOSSIER (`mainStyleName = folderType.styleName`,
    // 0x930be). Le pourpre est donc porté par la fenêtre, pas par la classe.
    noire:      { panneau: '#ex-noire-panel',      uid: 'blacklist',     titre: T('bureau.listeNoire', 'Liste noire'),
                  style: 'noire' },
    // `frFileTrash` : le VERT. Même règle que la liste noire — c'est le
    // dossier qui donne sa peau à la liste.
    corbeille:  { panneau: '#ex-corbeille-panel',  uid: 'recyclebin',    titre: T('bureau.corbeille', 'Corbeille'),
                  style: 'corbeille' },
  };
  var exEtats = {};                      // clé → { uid, panneau, liste, titre }

  function panneauExplorateur(cle) {
    var conf = EXPLORATEURS[cle];
    var p = document.createElement('section');
    p.className = 'panel ex-panel' + (conf.style ? ' ex-' + conf.style : '');
    p.id = conf.panneau.slice(1);
    // `box.Explorer` EST un `dropBox` : `IconFileBox.onDrop` prend l'uid du
    // dossier affiché pour cible et appelle `fileMng.move`. Le portage n'en
    // avait fait aucun — rendre à « Mes disques » un disque qu'on venait
    // d'éjecter tombait dans le vide.
    p.setAttribute('data-depot', 'explorateur');
    p.setAttribute('data-cle', cle);
    p.innerHTML = '<div class="ex-nav" hidden></div>'
      + '<div class="ex-alerte" hidden></div>'
      + '<div class="ex-champ"></div>';
    // Le clic droit dans la fenêtre : le menu du bureau, « Nouveau dossier ».
    // Une icône qui a son propre menu a déjà pris l'événement.
    p.addEventListener('contextmenu', function (ev) {
      if (ev.defaultPrevented) return;
      var creer = exEtats[cle] && creationDossier(cle, exEtats[cle].uid);
      if (!creer) return;
      ev.preventDefault();
      menuContextuel(ev.clientX, ev.clientY,
        [{ titre: T('bureau.nouveauDossier', 'Nouveau dossier'), faire: creer }]);
    });
    return p;
  }

  // Le bouton d'une action de la barre d'outils.
  function boutonNav(action, titre, faire) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ex-nav-but';
    b.title = titre;
    b.style.backgroundImage = 'url(/frutiz/sprites/nav_' + action + '.svg)';
    if (faire) b.addEventListener('click', faire);
    else { b.disabled = true; }
    return b;
  }

  // Une case d'icône : le dessin posé comme `but.icon.Standard` le pose, et
  // l'étiquette dessous, centrée, sur deux lignes au plus.
  function caseExplorateur(opts) {
    var d = document.createElement('div');
    d.className = 'ex-slot' + (opts.classe ? ' ' + opts.classe : '');
    if (opts.titre) d.title = opts.titre;
    if (opts.faire) {
      d.tabIndex = 0;
      d.addEventListener('click', opts.faire);
      d.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.faire(e); }
      });
    } else {
      d.classList.add('inerte');
    }
    // Un second geste sur la même case (la revente d'un accessoire) : le clic
    // simple garde son sens, le double en ajoute un.
    if (opts.faireDouble) d.addEventListener('dblclick', opts.faireDouble);
    if (opts.dessin) d.appendChild(opts.dessin);
    if (opts.nom !== undefined) {
      var l = document.createElement('span');
      l.className = 'ex-lbl';
      l.textContent = opts.nom;
      d.appendChild(l);
    }
    return d;
  }

  // Le dessin d'une icône « standard » : le SVG sorti du SWF, à l'échelle du
  // bureau (r4 × icoRatio) et posé sur l'origine de son clip.
  // `cadre` permet d'imposer une autre boîte que celle du manifeste : c'est
  // par lui que les icônes ANIMÉES passent, dont le cadre est l'union des huit
  // images et non celui de la seule image au repos.
  // Les icônes de fileIcon.swf ressorties couche par couche (le carnet, la boîte
  // à disques, le coffre) : /frutiz/sprites est « immutable », l'adresse change.
  var VERSION_ICONES = '?v=3';
  function dessinStandard(nom, ratio, cadre) {
    var c = cadre || cadresExplorateur()[nom];
    var img = document.createElement('img');
    img.className = 'ex-img';
    img.alt = '';
    img.src = '/frutiz/sprites/' + nom + '.svg' + VERSION_ICONES;
    if (!c) return img;
    var e = EX_R4 * (ratio === undefined ? 1.66 : ratio) / 100;
    img.style.width = (c.w * e) + 'px';
    img.style.height = (c.h * e) + 'px';
    // `ico._y` n'est jamais posé : le clip s'accroche en haut de la marge, et
    // c'est l'origine du dessin qui décide du reste.
    img.style.top = (EX_BY + c.y * e) + 'px';
    return img;
  }

  /* ── LES ICÔNES QUI S'ANIMENT AU SURVOL ──────────────────────────────────
   *
   * `but.Icon` ne change pas de dessin au passage de la souris : il fait
   * JOUER le clip qui vit sous l'icône (`ico.s1.s2`, quinze images) —
   *
   *     playAnimRollOver : animList.addPlayFrame(mc.ico.s1.s2, "move_"+id,
   *                          { end: 8, sens:  1, speed: 2 })
   *     playAnimRollOut  :                      { end: 1, sens: -1, speed: 2 }
   *
   * et `AnimList.playFrame` (0x51bd3) avance de `Math.round(speed × tmod)`
   * images toutes les 25 ms. Deux images par battement, de la 1 à la 8 : la
   * boîte aux lettres lève son drapeau en une centaine de millisecondes, la
   * boîte à disques soulève son couvercle, le carnet s'entrouvre. Toutes les
   * icônes n'en ont pas — la corbeille, le coffre et la liste noire sont des
   * formes nues dans fileIcon.swf, et elles ne bougeaient pas non plus
   * d'époque. Le manifeste dit lesquelles bougent
   * (scripts/extract-icones-animees.js).
   */
  var ANIMEES = null;
  function cadresAnimes() {
    if (ANIMEES) return ANIMEES;
    ANIMEES = { images: 8, intervalle: 25, pas: 2, types: {}, cadres: {}, repos: {} };
    var x = new XMLHttpRequest();
    try {
      x.open('GET', '/frutiz/sprites/icones-animees.json' + VERSION_ICONES, false);
      x.send(null);
      if (x.status >= 200 && x.status < 300) ANIMEES = JSON.parse(x.responseText);
    } catch (e) { /* pas d'animation : les icônes restent au repos */ }
    return ANIMEES;
  }

  // Le jeu d'images d'un TYPE DE DOSSIER, ou rien s'il n'en a pas.
  function jeuAnime(type) { return cadresAnimes().types[type] || null; }

  function fichierAnime(jeu, n) { return '/frutiz/sprites/ico_anim_' + jeu + '_' + n + '.svg' + VERSION_ICONES; }

  /*
   * Branche l'animation : `zone` reçoit le survol (le bouton tout entier,
   * comme `but.Icon`), `img` porte le dessin. Les huit images sont demandées
   * tout de suite — sans quoi le premier survol montrerait des trous, le temps
   * que chaque fichier arrive.
   */
  function animerIcone(zone, img, jeu) {
    var man = cadresAnimes();
    if (!zone || !img || !man.cadres[jeu]) return;
    var fin8 = man.images, fin15 = man.ouverture || man.images;
    for (var p = 2; p <= fin15; p++) (new Image()).src = fichierAnime(jeu, p);
    var n = 1, minuteur = 0, grande = null;
    // Les images 9 → 15 débordent de la case : elles se dessinent dans le
    // GRAND cadre, sur une image posée par-dessus la page, calée pour que la
    // partie commune tombe pile sur l'icône. La case ne bouge pas d'un pixel.
    function montrer() {
      if (n <= fin8) {
        if (grande) { grande.remove(); grande = null; img.style.visibility = ''; }
        img.src = fichierAnime(jeu, n);
        return;
      }
      var c = man.cadres[jeu], g = (man.grands || {})[jeu] || c;
      var r = img.getBoundingClientRect();
      if (!r.width) return;
      var e = r.width / c.w;
      if (!grande) {
        grande = document.createElement('img');
        grande.className = 'fb-ico-grande';
        grande.alt = '';
        document.body.appendChild(grande);
      }
      grande.src = fichierAnime(jeu, n);
      grande.style.left = (r.left + (g.x - c.x) * e) + 'px';
      grande.style.top = (r.top + (g.y - c.y) * e) + 'px';
      grande.style.width = (g.w * e) + 'px';
      grande.style.height = (g.h * e) + 'px';
      img.style.visibility = 'hidden';
    }
    function jouer(fin, pas) {
      if (minuteur) { clearInterval(minuteur); minuteur = 0; }
      if (n === fin) return;
      minuteur = setInterval(function () {
        n = pas > 0 ? Math.min(n + pas, fin) : Math.max(n + pas, fin);
        montrer();
        if (n === fin) { clearInterval(minuteur); minuteur = 0; }
      }, man.intervalle);
    }
    // Une icône EN MAIN : le survol ordinaire se tait, c'est `survolerEnGlissant`
    // qui décide (le dossier ne s'ouvre en grand que s'il PREND l'icône).
    zone.addEventListener('pointerenter', function () { if (!glisseur.el) jouer(fin8, man.pas); });
    zone.addEventListener('pointerleave', function () { if (!glisseur.el) jouer(1, -man.pas); });
    // `playAnimDragRollOver` : { end: 15, sens: 1, speed: 2 } — et au départ
    // de l'icône, retour à l'image 1 par le même chemin.
    zone._ouvrirEnGrand = function (oui) { jouer(oui ? fin15 : 1, oui ? man.pas : -man.pas); };
    zone.classList.add('fb-anime');
  }

  /*
   * `listener.dragIconMouse.onMouseMove` : à chaque mouvement d'une icône en
   * main, on cherche le `dropBox` sous le curseur ; quand il change, l'ancien
   * reçoit `myIconGFX.onDragRollOut` et le nouveau `onDragRollOver` — le
   * dossier animé s'ouvre alors EN GRAND (images 9 → 15) pour dire « lâche-la
   * ici ». Seul un dossier qui reçoit le dépôt (`data-depot`) s'ouvre.
   */
  var dossierSurvole = null;
  function survolerEnGlissant(x, y) {
    var z = null;
    if (glisseur.el && x !== undefined) {
      var sous = document.elementFromPoint(x, y);
      z = sous && sous.closest ? sous.closest('.fb-anime') : null;
      if (z && !z.hasAttribute('data-depot')) z = null;
      // Un dossier de contacts ne va qu'à la corbeille : rien ne s'ouvre pour lui.
      if (glisseur.info && glisseur.info.type === 'dossier-carnet') z = null;
      // Une cartouche entre dans un dossier jaune, pas dans « Mes disques »,
      // le carnet ou la messagerie.
      if (z && glisseur.info && glisseur.info.type === 'cartouche'
        && z.getAttribute('data-depot') === 'tuile') z = null;
    }
    if (z === dossierSurvole) return;
    if (dossierSurvole && dossierSurvole._ouvrirEnGrand) dossierSurvole._ouvrirEnGrand(false);
    dossierSurvole = z;
    if (z) z._ouvrirEnGrand(true);
  }
  document.addEventListener('pointermove', function (ev) {
    if (glisseur.el || dossierSurvole) survolerEnGlissant(ev.clientX, ev.clientY);
  }, true);

  // LE DISQUE, tel que `but.icon.Full` le dessine : pas d'étiquette, l'anneau
  // du type de FD et par-dessus la jaquette du jeu — les deux images que
  // `ico.disc.gotoAndStop(desc[0] + 1)` et `ico.disc.label.gotoAndStop(desc[1])`
  // choisissent.
  var JAQUETTES = {
    Grapiz: 'grapiz', grapiz: 'grapiz', bandas: 'bandas', bkiwi: 'bkiwi',
    kaluga: 'kaluga', kalugaPreview: 'kalugaPreview', swapou2: 'swapou2',
    miniwave: 'miniwave', minipixiz: 'minipixiz', minifever: 'minifever',
    snake3: 'snake', snake: 'snake', snake2vk: 'snake2vk', jama: 'jama', mb2: 'mb2',
    mele: 'mele', tower: 'tower', tuberculoz: 'tuberculoz',
    // Utopiz : jamais eu de jaquette d’époque (scripts/make-jaquettes.js).
    corridor: 'corridor',
    utopiz: 'utopiz',
  };
  // Jaquettes REDESSINÉES : /frutiz/sprites est servi « immutable » (sept jours,
  // rechargement compris), seule une nouvelle adresse fait arriver le nouveau
  // dessin. On incrémente le numéro à chaque remplacement.
  // (Et dans DISCS de light.html : les deux listes disent le même numéro.)
  var VERSIONS_JAQUETTE = {
    snake2vk: 4, snake: 2, bandas: 2, grapiz: 2, swapou2: 2, mele: 2, miniwave: 2,
    minipixiz: 2, minifever: 3, kaluga: 2, mb2: 2, bkiwi: 2, jama: 2, utopiz: 2, corridor: 2,
  };
  function dessinDisque(type, jeu) {
    var d = document.createElement('span');
    d.className = 'ex-disque';
    var anneau = document.createElement('img');
    anneau.alt = '';
    // Contour NOIR pour tous les disques, quel que soit `type` (le discType) :
    // ce type reste une règle du jeu côté serveur (éclatement, modes ouverts),
    // il ne se voit plus ici.
    anneau.src = '/frutiz/sprites/disc_anneau_noir.svg';
    d.appendChild(anneau);
    var nom = JAQUETTES[jeu] || JAQUETTES[String(jeu).toLowerCase()];
    if (nom) {
      var jaq = document.createElement('img');
      jaq.alt = '';
      jaq.className = 'jaquette';
      jaq.src = '/frutiz/sprites/disc_jaquette_' + nom + '.svg' + (VERSIONS_JAQUETTE[nom] ? '?v=' + VERSIONS_JAQUETTE[nom] : '');
      d.appendChild(jaq);
    }
    return d;
  }

  // La bouille d'un accessoire : `but.Icon.display` remplace l'icône par un
  // `frutibouille` et met `icoRatio` à 1 — l'aperçu fait donc r4 de côté.
  function dessinBouille(etat) {
    var c = document.createElement('span');
    c.className = 'ex-bouille';
    // Un canevas du moteur JS : c'était un lecteur Flash par accessoire, et
    // l'inventaire en aligne des dizaines.
    c.innerHTML = FPBouilleVignette.html(etat);
    FPBouilleVignette.brancher(c);
    return c;
  }

  // Le fond d'écran : l'icône du type « wallpaper », et dedans l'image du fond
  // — le SWF, lui, ne montre que le cadre ; on y met la vignette, qui dit tout
  // de suite lequel c'est.
  function dessinFond(url, couleur) {
    var img = dessinStandard('ico_wallpaper');
    if (!url) return img;
    var c = document.createElement('span');
    c.className = 'ex-fond';
    c.style.width = img.style.width;
    c.style.height = img.style.height;
    c.style.top = img.style.top;
    var v = document.createElement('span');
    v.className = 'vign';
    v.style.backgroundImage = 'url("' + url + '")';
    var arr = String(couleur || '').split(';')[0];
    if (/^[0-9a-fA-F]{6}$/.test(arr)) v.style.backgroundColor = '#' + arr;
    c.appendChild(v);
    c.appendChild(img);
    img.style.top = '0';
    return c;
  }

  // L'ARBRE DES DOSSIERS (`/ff/tree`), que `FFileMng` lit une fois pour toutes
  // au démarrage. C'est LUI qui nomme et TYPE un dossier : `onLoadDesktop` fait
  // `var i = fileMng.tree[uid]; desc: [i.name, i.type]`. Le listing, lui, ne
  // porte qu'un `t="folder"` générique — sans l'arbre, les trois dossiers de
  // l'inventaire perdraient leur coffre.
  var arbre = null, arbreEnCours = null;
  function chargerArbre() {
    if (arbre) return Promise.resolve(arbre);
    if (arbreEnCours) return arbreEnCours;
    var sid = (window.state && window.state.sid) || '';
    arbreEnCours = fetch('/ff/tree?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var doc = new DOMParser().parseFromString(t, 'text/xml');
        var m = {};
        var noeuds = doc.getElementsByTagName('f');
        for (var i = 0; i < noeuds.length; i++) {
          var n = noeuds[i];
          m[n.getAttribute('u')] = { nom: n.getAttribute('n') || '', type: n.getAttribute('t') || 'default' };
        }
        arbre = m;
        return m;
      })
      .catch(function () { arbre = {}; return arbre; });
    return arbreEnCours;
  }

  // ── Ce que `box.Explorer.onLoadList` décide du dossier ouvert ───────────
  var MAIL_UIDS = { messages: 1, inbox: 1, outbox: 1, draftbox: 1, blackbox: 1 };
  function typeDeDossier(uid, aParent) {
    var t = { flUp: !!aParent, flNewDirectory: false, flRemoveAll: false, flMail: false };
    if (String(uid).indexOf('inv') === 0) return t;
    if (uid === 'recyclebin') { t.flRemoveAll = true; return t; }
    t.flNewDirectory = !(MAIL_UIDS[uid] || uid === 'inventory' || uid === 'blacklist');
    t.flMail = !!MAIL_UIDS[uid];
    return t;
  }

  // `window.displayAlert` — la phrase du dossier, mot pour mot (lang_french.as).
  // `tirage` : le `random(100)` du carnet, tiré À L'OUVERTURE et gardé tant
  // qu'on reste dans le dossier — sans quoi la phrase du glisser-déposer
  // clignoterait à chaque relecture silencieuse (un contact déplacé en relit
  // deux, celle d'où il part et celle où il arrive).
  function alerteDossier(uid, entrees, tirage) {
    var n = entrees.length;
    if (uid === 'disccollector') {
      var noir = entrees.some(function (e) { return e.type === 'disc' && e.desc[0] === '0'; });
      if (noir) {
        return T('bureau.alerteDisquesJouer', 'Pour jouer, faîtes glisser les disques dans la Frusion : '
          + 'la console en haut à droite de Frutiparc');
      }
      if (!entrees.some(function (e) { return e.type === 'disc'; })) {
        return T('bureau.alerteDisquesVide', 'Vous n’avez plus de Fruti-Disque ? Les FD noirs sont distribués tous les jours '
          + 'à minuit, mais vous pouvez dès maintenant acheter des FD blancs ou des Pass '
          + 'dans la boutique !');
      }
      return '';
    }
    if (uid === 'cartridges') return T('bureau.alerteCartouches', 'Anciens jeux de Frutiparc 1 ou versions Frutiparc Revival. Glissez la cartouche dans la Mini Frusion en haut à droite pour jouer.');
    // La phrase de l'inventaire vide. D'époque elle ne sort que sur la RACINE
    // (`uid == fileMng.inventory && listSize() < 2`) — mais la racine du
    // revival porte toujours ses trois dossiers, si bien qu'elle ne sortirait
    // jamais. On la garde donc AUSSI pour un dossier d'inventaire vide : c'est
    // là qu'elle a quelque chose à dire, et c'est la phrase d'origine, dans le
    // bandeau d'origine.
    if ((uid === 'inventory' || String(uid).indexOf('inv') === 0) && n < 2) {
      return T('bureau.alerteInventaire', 'Vous trouverez dans votre inventaire des objets achetés dans la boutique '
        + 'ou accumulés en jouant.');
    }
    // Les accessoires : le double-clic qui les rend à la boutique ne se devine
    // pas. Le bandeau le dit, là où « Mes disques » dit comment jouer.
    if (uid === 'inv_accessories') {
      return T('bureau.alerteAccessoires', 'Vous pouvez revendre un accessoire pour la moitié '
        + 'de son prix en double-cliquant dessus.');
    }
    /*
     * LE CARNET ET LA LISTE NOIRE — `box.Explorer.onLoadList` (0x8831c…),
     * branche par branche, avec les phrases de lang_french.as :
     *
     *   uid == blacklist                            → alert.blacklist
     *   uid == mycontact && listSize() < 3
     *                    && !checkFolderInList()     → alert.create_contact
     *   uid == mycontact && getNbContactInList() > 15 → alert.too_much_contact
     *   uid == mycontact && random(100) < 10        → alert.invite_contact
     *
     * La dernière est un CLIN D'ŒIL : une fois sur dix, l'explorateur rappelle
     * qu'on invite quelqu'un en le glissant sur une fenêtre de chat. On garde
     * le tirage — c'est ce que fait le bureau d'époque, à l'appel de
     * `random` près.
     */
    if (uid === 'blacklist') {
      return T('bureau.alerteListeNoire', 'Vous pouvez refuser les discussions privées et invitations des contacts '
        + 'qui sont dans votre liste noire (voir préférences). Les emails reçus sont '
        + 'placés dans le dossier "Boite noire".');
    }
    if (uid === 'mycontact') {
      var aDossier = entrees.some(function (e) { return e.type === 'folder'; });
      if (n < 3 && !aDossier) {
        return T('bureau.alerteContactsAjouter', 'Vous pouvez ajouter un contact depuis la fiche d’un frutiz, en faisant '
          + 'glisser un frutiz depuis un salon ou les scores vers ce répertoire ou en '
          + 'cliquant sur une adresse e-mail.');
      }
      var nbContacts = entrees.filter(function (e) { return e.type === 'contact'; }).length;
      if (nbContacts > 15) {
        return T('bureau.alerteContactsDossier', 'Pour créer un dossier, il vous suffit de cliquer sur le bouton avec '
          + 'une étoile ci-dessus.');
      }
      if ((tirage === undefined ? Math.random() * 100 : tirage) < 10) {
        return T('bureau.alerteContactsInviter', 'Pour inviter un de vos contacts dans une discussion privée ou un salon, '
          + 'il suffit de le faire glisser vers la fenêtre du chat.');
      }
    }
    /*
     * LA CORBEILLE. `box.Explorer.onLoadList` ne lui donne AUCUNE phrase : son
     * bandeau reste vide d'époque, et son seul mot est l'infobulle du bouton
     * (« Vider la corbeille »). Le portage, lui, a une chose à dire que
     * l'époque n'avait pas à dire — le bureau Flash se jette au clavier
     * (`Key.isDown(DELETEKEY)`) ou par le menu contextuel, gestes qu'un
     * portage n'offre pas ; ici on jette EN GLISSANT. Une corbeille vide le
     * rappelle, et se tait dès qu'elle a servi.
     */
    if (uid === 'recyclebin' && !n) {
      return T('bureau.alerteCorbeille', 'Pour jeter quelque chose, faites-le glisser sur la corbeille : '
        + 'un frutiz de vos contacts, un raccourci du bureau, un courrier.');
    }
    return '';
  }

  // ── La lecture d'un dossier ────────────────────────────────────────────
  // `/ff/ls` rend le XML que `FFileMng.analyseXml` sait lire : `<e>` un
  // fichier (le contenu = les lignes de `desc`), `<f>` un dossier.
  //
  // LES NOMS DE DOSSIER viennent du serveur. Ceux de l'arbre fixe
  // (`FILE_TREE_XML`, server.js) ont un uid STABLE : le client peut alors
  // montrer le sien, traduit — repéré par l'uid, jamais par le nom. Le nom du
  // serveur reste le repli : en français, rien ne change. Les dossiers que le
  // joueur crée gardent le nom qu'il leur a donné.
  var CLES_DOSSIERS = {
    inv_accessories: 'bureau.dossierAccessoires',
    inv_incarnations: 'bureau.dossierIncarnations',
    inv_wallpapers: 'bureau.dossierFonds',
    inv_pictos: 'bureau.dossierPictos',
  };
  function nomDeDossier(uid, nomServeur) {
    var cle = Object.prototype.hasOwnProperty.call(CLES_DOSSIERS, uid) ? CLES_DOSSIERS[uid] : null;
    return cle ? T(cle, nomServeur) : nomServeur;
  }
  function lireDossier(xml) {
    var racine = xml && xml.documentElement;
    var out = [];
    if (!racine) return out;
    for (var n = racine.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      if (n.nodeName === 'e') {
        out.push({
          uid: n.getAttribute('u') || '',
          type: n.getAttribute('t') || 'default',
          // `v="1"` : un accessoire que la boutique REPREND (elle seule le
          // sait — prix payé, cadeau, rubrique). Attribut ajouté par le
          // revival ; le SWF d'époque ignore ce qu'il ne connaît pas.
          vendable: n.getAttribute('v') === '1',
          // `l="…"` : un disque d'époque qui a un disque de PORTAGE au
          // catalogue (attribut du revival, lui aussi). Ici, où les deux
          // ouvrent le même portage, c'est un doublon — cf. `dessinerDossier`.
          portage: n.getAttribute('l') || '',
          desc: String(n.textContent || '').split(/\r\n|\r|\n/),
        });
      } else if (n.nodeName === 'f') {
        // `onLoadDesktop` : le nom ET le type d'un dossier viennent de
        // l'ARBRE (`fileMng.tree[uid]`), pas du listing.
        var uid = n.getAttribute('u') || '';
        var i = (arbre && arbre[uid]) || null;
        out.push({
          uid: uid,
          type: 'folder',
          desc: [nomDeDossier(uid, (i && i.nom) || n.getAttribute('n') || ''),
            (i && i.type) || n.getAttribute('t') || 'default'],
        });
      }
    }
    return out;
  }

  // Les deux explorateurs qui montrent des CONTACTS : le carnet et la liste
  // noire. Ce sont les seuls à avoir besoin des bouilles.
  function contactsDe(cle) { return cle === 'contacts' || cle === 'noire'; }

  /*
   * `silencieux` : on RELIT le même dossier, on ne l'ouvre pas.
   *
   * Éjecter un disque, en poser un sur le bureau — tout cela relit « Mes
   * disques ». Et relire, c'était vider le champ, afficher l'attente, puis
   * refaire les quinze pastilles : à chaque geste, toute la fenêtre clignotait.
   * Un rafraîchissement ne doit rien effacer avant d'avoir la réponse.
   */
  function ouvrirDossier(cle, uid, titre, silencieux) {
    var etat = exEtats[cle];
    if (!etat) return;
    // Le dossier jaune affiché a été supprimé : on se retrouve à la racine.
    if (explorateurJaune(cle) && !boiteJaune(uid) && !dossierJaune(uid)) {
      if (uid === EXPLORATEURS[cle].uid) return;
      uid = EXPLORATEURS[cle].uid; titre = ''; silencieux = false;
    }
    etat.uid = uid;
    etat.titre = titre || EXPLORATEURS[cle].titre;
    if (!silencieux || etat.tirage === undefined) etat.tirage = Math.random() * 100;
    retitrer(etat.panneau.id, etat.titre);
    var sid = (window.state && window.state.sid) || '';
    var champ = etat.panneau.querySelector('.ex-champ');
    if (!silencieux) etat.entrees = null;
    if (!silencieux) {
      champ.textContent = '';
      champ.classList.add('attente');
    }
    // Un dossier jaune ne se demande pas au serveur : le bureau tient déjà
    // tout ce qu'il contient.
    if (explorateurJaune(cle) && uid !== 'disccollector') { dessinerDossier(cle, uid, []); return; }
    Promise.all([
      chargerArbre(),
      // `light=1` : le bureau du light voit aussi les disques « light
      // seulement » (Zibal), que le bureau d'époque ne saurait pas lire.
      fetch('/ff/ls?uid=' + encodeURIComponent(uid) + '&light=1&sid=' + encodeURIComponent(sid),
        { cache: 'no-store' }).then(function (r) { return r.text(); }),
      // Le carnet donne à chaque contact son visage — le listing, lui, ne
      // porte que l'adresse (cf. `IconFileBox`/`atrace` plus bas).
      contactsDe(cle) ? carnetPret() : null,
    ])
      .then(function (r) {
        if (etat.uid !== uid) return;     // un autre dossier a été demandé entre-temps
        var xml = new DOMParser().parseFromString(r[1], 'text/xml');
        dessinerDossier(cle, uid, lireDossier(xml));
      })
      .catch(function () {
        champ.classList.remove('attente');
        champ.textContent = '';
        var m = document.createElement('div');
        m.className = 'ex-vide';
        m.textContent = T('bureau.dossierIndisponible', 'Dossier indisponible.');
        champ.appendChild(m);
      });
  }

  // Les fenêtres qui montrent des dossiers jaunes : « Mes disques », « Mes
  // cartouches », et celle d'un dossier posé sur le bureau (clé « dossier:<uid> »).
  function explorateurJaune(cle) {
    return cle === 'disques' || cle === 'cartouches' || String(cle).indexOf('dossier:') === 0;
  }

  // Les deux boîtes qui portent des dossiers jaunes sans en être un.
  function boiteJaune(uid) { return uid === 'disccollector' || uid === 'cartridges'; }

  // Un dossier jaune du joueur (un objet du bureau), ou `null`.
  function dossierJaune(uid) {
    var o = trouverObjet(uid);
    return o && o.type === 'folder' ? o : null;
  }

  // Un objet du bureau, vu comme une entrée de listing.
  function entreeDeLObjet(o) {
    return {
      uid: o.uid, type: o.type, objet: o,
      desc: o.type === 'folder' ? [o.name || T('bureau.dossier', 'Dossier'), 'default'] : (o.desc || []),
    };
  }

  function dessinerDossier(cle, uid, entrees) {
    var etat = exEtats[cle];
    var conf = EXPLORATEURS[cle];
    var racine = uid === conf.uid;
    var t = typeDeDossier(uid, !racine);
    var jaune = explorateurJaune(cle) ? dossierJaune(uid) : null;
    // « Mes cartouches » ne vient pas du serveur : les dossiers du joueur,
    // puis la liste ci-dessous.
    if (jaune || uid === 'cartridges') entrees = objetsDuDossier(uid).map(entreeDeLObjet);
    if (uid === 'cartridges') {
      // Celle qui est dans la mini-Frusion, sur le bureau ou dans un dossier
      // jaune a quitté la boîte, comme un disque.
      entrees = entrees.concat(mesCartouches().filter(function (k) {
        return k !== mini.cartouche && !trouverObjet('cart_' + k.jeu);
      }).map(infoCartouche));
    }

    // La barre d'outils, dans l'ordre de `initNavigatorIconList`.
    var nav = etat.panneau.querySelector('.ex-nav');
    nav.textContent = '';
    if (t.flUp) {
      // Le dossier du dessus : la racine, sauf pour un dossier jaune rangé
      // dans un autre.
      var dessus = jaune && dossierJaune(jaune.parent);
      var monter = boutonNav('up', T('bureau.remonterDossier', 'Remonter d’un dossier'), function () {
        if (dessus) ouvrirDossier(cle, dessus.uid, dessus.name);
        else ouvrirDossier(cle, conf.uid, conf.titre);
      });
      // Et l'on y lâche ce qu'on veut sortir du dossier.
      if (jaune) {
        monter.setAttribute('data-depot', dessus ? 'dossier' : 'tuile');
        monter.setAttribute(dessus ? 'data-uid' : 'data-cle', dessus ? dessus.uid : cle === 'cartouches' ? cle : 'disques');
      }
      nav.appendChild(monter);
    }
    if (t.flNewDirectory) {
      // L'ÉTOILE. D'époque elle déplie un champ « nouveau dossier » et appelle
      // `fileMng.make({type:"folder", desc:[nom]}, uid)`. Deux dossiers savent
      // en recevoir : « Mes contacts » et « Mes disques ». Ailleurs (dans un
      // sous-dossier) le bouton reste là, mais sans rien à faire.
      var creer = creationDossier(cle, uid);
      var b = creer
        ? boutonNav('new_folder', T('bureau.nouveauDossierMin', 'nouveau dossier'), creer)
        : boutonNav('new_folder', T('bureau.creationDossierFermee', 'La création de dossiers n’est pas ouverte sur le revival'), null);
      nav.appendChild(b);
    }
    if (t.flRemoveAll) {
      // `explorer.empty_recyclebin` — l'infobulle, puis la question, mot pour
      // mot (lang_french.as). `fileMng.emptyRecycleBin` appelle `ff/erb` et
      // prévient ses écoutants ; on fait les deux.
      nav.appendChild(boutonNav('empty_recyclebin', T('bureau.viderCorbeille', 'Vider la corbeille'), function () {
        confirmer(T('bureau.viderCorbeilleSur', 'Etes-vous sûr de vouloir vider votre corbeille ?'), function () {
          var sid = (window.state && window.state.sid) || '';
          fetch('/ff/erb?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
            .then(function (r) { return r.text(); })
            .then(function () { ouvrirDossier(cle, uid, etat.titre, true); })
            .catch(function () { ouvrirDossier(cle, uid, etat.titre, true); });
        });
      }));
    }
    nav.hidden = !nav.firstChild;

    var alerte = etat.panneau.querySelector('.ex-alerte');
    var phrase = !jaune ? alerteDossier(uid, entrees, etat.tirage)
      : entrees.length ? '' : T('bureau.dossierVide', 'Ce dossier est vide. Glissez-y ce que vous voulez y ranger.');
    alerte.textContent = phrase;
    alerte.hidden = !phrase;

    var champ = etat.panneau.querySelector('.ex-champ');
    champ.classList.remove('attente');
    if (uid === 'disccollector') {
      // Gardée telle que reçue : `redessinerJaune` la remontre sans
      // redemander la liste au serveur.
      etat.entrees = entrees;
      // Les dossiers jaunes du joueur : des objets du bureau dont le parent
      // est la boîte à disques.
      entrees = entrees.concat(objetsBureau.filter(function (o) {
        return o.type === 'folder' && o.parent === 'disccollector';
      }).map(entreeDeLObjet));
    }
    // `fileMng.frusionOn` : le disque QUI TOURNE n'est plus dans la boîte —
    // il est dans le lecteur. Il y revient quand on l'éjecte.
    // Et `fileMng.move` : un disque POSÉ AILLEURS — sur le bureau, dans un
    // dossier — a QUITTÉ la boîte. Un déménagement, pas une copie : sans ce
    // filtre, glisser un disque sur le bureau en laissait un second dans
    // « Mes disques », et l'on se retrouvait avec deux fois le même FD.
    //
    // UN DISQUE PAR JEU. Le disque d'époque d'un jeu porté (`portage`) n'est
    // pas montré : sur ce bureau il ouvre le même portage que son voisin
    // rouge — deux pastilles Kaluga pour une seule chose. Il reste au
    // catalogue pour le bureau Flash, le seul où il lance encore son SWF.
    entrees = entrees.filter(function (x) {
      if (x.objet) return true;            // un dossier jaune et son contenu
      if (x.type !== 'disc') return true;
      if (uid === 'disccollector' && x.portage) return false;
      return !dansLeLecteur(x) && !trouverObjet(x.uid);
    });
    // `box.Explorer.displayList` trie par NOM, croissant, sans tenir compte de
    // la casse — les dossiers ne passent pas devant. Deux retouches : un
    // nombre compte comme un nombre (« Fruit 2 » avant « Fruit 19 », et 190
    // bien après), et les pictos d'un jeu gardent l'ordre du serveur
    // (pictosRangesParJeu), le même qu'au forum et sur le téléphone.
    var dejaRange = /^inv_pictos_/.test(uid);
    entrees = entrees.slice().sort(function (a, b) {
      // Les disques n'ont pas d'étiquette : perdu parmi eux selon son nom, un
      // dossier jaune ne se trouvait plus. Il ouvre la marche.
      var da = a.objet && a.type === 'folder', db = b.objet && b.type === 'folder';
      if (!da !== !db) return da ? -1 : 1;
      if (estDisqueTest(a) !== estDisqueTest(b)) return estDisqueTest(a) ? 1 : -1;
      if (dejaRange) return 0;
      return String(nomDe(a)).toLowerCase().localeCompare(String(nomDe(b)).toLowerCase(), 'fr', { numeric: true });
    });
    /*
     * ON RÉUTILISE LES CASES QUI N'ONT PAS CHANGÉ.
     *
     * Le champ était vidé puis refait de zéro à chaque lecture : éjecter un
     * disque refaisait les quinze, avec leur jaquette à recharger et leur
     * survol perdu. On garde donc les nœuds par CLÉ (le type et l'uid), on ne
     * crée que ce qui manque, on ne retire que ce qui est parti — et l'ordre
     * se rétablit en déplaçant, ce qui ne coûte pas un nouveau dessin.
     *
     * Un dossier vide reste VIDE : le bureau d'époque n'écrit rien dans le
     * champ, c'est le bandeau d'avertissement qui parle à sa place.
     */
    var connues = {};
    var vieilles = champ.children;
    for (var v = 0; v < vieilles.length; v++) {
      var k = vieilles[v].getAttribute('data-cle');
      if (k && !connues[k]) connues[k] = vieilles[v];
    }
    var gardees = {};
    var precedent = null;
    for (var i = 0; i < entrees.length; i++) {
      var cleCase = entrees[i].type + ':' + (entrees[i].uid || nomDe(entrees[i]));
      // Un accessoire se dessine SUR SA BOUILLE : si elle a changé, la case
      // n'est plus la même, il faut la refaire.
      if (entrees[i].type === 'bouille') cleCase += ':' + (entrees[i].desc[1] || '');
      var noeud = connues[cleCase];
      if (!noeud) {
        noeud = caseDe(cle, entrees[i]);
        noeud.setAttribute('data-cle', cleCase);
      } else if (!(glisseur.el && glisseur.source === noeud)) {
        // Une case qu'on vient de glisser est restée éteinte ; si la relecture
        // la trouve toujours là, elle se rallume (sauf si on la tient encore).
        noeud.style.visibility = '';
      }
      gardees[cleCase] = true;
      // `insertBefore` sur un nœud DÉJÀ placé au bon endroit ne fait rien de
      // visible : pas de rechargement d'image, pas de survol perdu.
      champ.insertBefore(noeud, precedent ? precedent.nextSibling : champ.firstChild);
      precedent = noeud;
    }
    for (var k2 in connues) {
      if (!gardees[k2] && connues[k2].parentNode === champ) champ.removeChild(connues[k2]);
    }
    // Ce qui traîne sans clé (un message « dossier indisponible ») s'en va.
    var restes = champ.querySelectorAll(':scope > :not([data-cle])');
    for (var r2 = 0; r2 < restes.length; r2++) restes[r2].remove();
    if (uid === 'cartridges' && !entrees.length && !mesCartouches().length) {
      var rien = document.createElement('div');
      rien.className = 'ex-vide';
      rien.textContent = T('bureau.cartouchesVide', 'Aucune cartouche pour le moment.');
      champ.appendChild(rien);
    }
  }

  function nomDe(e) { return e.desc[0] || ''; }

  // Un jeu EN VERSION TEST ferme la marche dans « Mes disques ». La liste est
  // celle de la feuille du téléphone (`DISQUES_TEST`, light.html).
  function estDisqueTest(e) {
    return e.type === 'disc' && (window.DISQUES_TEST || {})[String(e.desc[1] || '').toLowerCase()] === true;
  }

  // Le clic droit d'un dossier : le menu du bureau, puis la question.
  function menuSupprimerDossier(el, question, faire) {
    el.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      menuContextuel(ev.clientX, ev.clientY, [{
        titre: T('bureau.supprimerDossier', 'Supprimer le dossier'),
        faire: function () { confirmer(question, faire); },
      }]);
    });
  }

  function caseDe(cle, e) {
    var conf = EXPLORATEURS[cle];
    if (e.type === 'folder') {
      var typeDossier = e.desc[1] || 'default';
      var nomIco = cadresExplorateur()['ico_dossier_' + typeDossier]
        ? 'ico_dossier_' + typeDossier : 'ico_dossier_default';
      // Un dossier qui BOUGE au survol se dessine dans le cadre de son
      // animation — l'union des huit images. Le manifeste garantit que
      // l'image au repos y occupe EXACTEMENT la boîte du dessin fixe : posée
      // par l'origine du clip, elle tombe au pixel près au même endroit, et
      // le débord ne sert qu'au drapeau qui se lève.
      var jeu = jeuAnime(typeDossier);
      var ico = jeu
        ? dessinStandard('ico_anim_' + jeu + '_1', undefined, cadresAnimes().cadres[jeu])
        : dessinStandard(nomIco);
      var dossier = caseExplorateur({
        nom: nomDe(e), dessin: ico, titre: nomDe(e),
        faire: function () {
          if (Date.now() - dernierDepot < 250) return;   // c'était un GLISSÉ
          ouvrirDossier(cle, e.uid, nomDe(e));
        },
      });
      if (jeu) animerIcone(dossier, ico, jeu);
      // `IconFileBox.onDrop` : une icône de DOSSIER est un `dropBox` qui prend
      // SON PROPRE uid pour cible —
      //
      //     if(this.type == "folder"){ var destUid = this.uid; }
      //     ...
      //     _global.fileMng.move(ico.uid, destUid);
      //
      // C'est ce qui range un contact dans un sous-dossier du carnet sans
      // avoir à l'ouvrir : on le lâche SUR le dossier.
      if (contactsDe(cle)) {
        dossier.setAttribute('data-depot', 'dossier-carnet');
        dossier.setAttribute('data-uid', e.uid);
        // `getFileContextMenu` : le clic droit propose de JETER le fichier.
        // Un sous-dossier du carnet jeté rend ses contacts à la racine — c'est
        // ce que fait le serveur (branche `recyclebin` + `isCustomContactFolder`).
        menuSupprimerDossier(dossier, T('bureau.supprimerDossierCarnet',
          'Supprimer le dossier « {nom} » ?\nSes contacts reviendront dans « Mes contacts ».',
          { nom: nomDe(e) }), function () { deplacerFichier(e.uid, 'recyclebin'); });
        // Et il s'attrape, pour la corbeille. Un type à lui : le bureau, les
        // autres dossiers et la Frusion ne le prennent pas.
        rendreAttrapable(dossier, { uid: e.uid, type: 'dossier-carnet', desc: [], name: nomDe(e) },
          function () { return dessinStandard(nomIco); });
      } else if (e.objet) {
        // Un dossier jaune de « Mes disques » : le même objet que sur le
        // bureau, il se remplit, se déplace et se jette pareil.
        dossier.setAttribute('data-depot', 'dossier');
        dossier.setAttribute('data-uid', e.uid);
        menuSupprimerDossier(dossier, cle === 'cartouches'
          ? T('bureau.supprimerDossierCartouches', 'Supprimer le dossier « {nom} » ?', { nom: nomDe(e) })
          : T('bureau.supprimerDossierDisques',
            'Supprimer le dossier « {nom} » ?\nSes disques reviendront dans « Mes disques ».',
            { nom: nomDe(e) }), function () { retirerObjetBureau(e.uid); });
        rendreAttrapable(dossier, { uid: e.uid, type: 'folder', desc: [], name: nomDe(e) },
          function () { return dessinStandard(nomIco); });
      }
      return dossier;
    }
    if (e.objet) return caseObjetBureau(e.objet);
    if (e.type === 'disc') return caseDisque(e);
    if (e.type === 'cartouche') return caseCartouche(e.cartouche);
    if (e.type === 'contact') return caseContact(cle, e);
    if (e.type === 'mail') {
      // UN COURRIER JETÉ. `encodeMailDesc` : expéditeur, sujet, destinataires,
      // corps — c'est le SUJET qui nomme l'icône (`FPFileMng.getName` rend
      // `desc[1]` pour un mail), et le dessin est celui d'un document.
      var sujet = (e.desc[1] || '').trim() || T('bureau.sansSujet', '(sans sujet)');
      var lettre = caseExplorateur({
        nom: sujet, dessin: dessinStandard('ico_text'),
        titre: e.desc[0] ? T('bureau.mailSujetDe', '{sujet} — de {de}', { sujet: sujet, de: e.desc[0] }) : sujet,
      });
      // Il s'ATTRAPE, comme tout fichier : lâché sur la tuile Messagerie, il
      // retourne dans la boîte de réception (`fileMng.move(uid, "inbox")`).
      rendreAttrapable(lettre, {
        uid: e.uid, type: 'mail', desc: e.desc, name: sujet,
        parent: (exEtats[cle] && exEtats[cle].uid) || EXPLORATEURS[cle].uid,
      }, function () { return dessinStandard('ico_text'); });
      return lettre;
    }
    if (e.type === 'bouille') {
      // Un accessoire ACHETÉ se rend à la boutique d'un DOUBLE-clic, ici comme
      // dans la grille du mobile : c'est l'inventaire qu'on regarde quand on
      // décide de se séparer de quelque chose, pas le rayon du magasin.
      return caseExplorateur({
        nom: nomDe(e), dessin: dessinBouille(e.desc[1]), classe: 'ex-slot-bouille',
        titre: e.vendable
          ? T('bureau.porterVendable', 'Porter « {nom} » (double-clic : le revendre à la boutique)', { nom: nomDe(e) })
          : T('bureau.porter', 'Porter « {nom} »', { nom: nomDe(e) }),
        faire: function () { poserAccessoire(nomDe(e), e.desc[1]); },
        faireDouble: e.vendable ? function () { revendreAccessoire(e.uid, nomDe(e), e.desc[1]); } : null,
      });
    }
    if (e.type === 'wallpaper') {
      // Une entrée d'UNE seule ligne — pas d'url, pas de couleur — c'est le
      // retour au thème d'origine : `loadWP(undefined)` efface la préférence.
      var vide = e.uid === '__fond_defaut__' || !e.desc[1];
      return caseExplorateur({
        nom: nomDe(e), dessin: dessinFond(vide ? '' : e.desc[1], e.desc[2]),
        titre: T('bureau.poserFond', 'Poser « {nom} » sur le bureau', { nom: nomDe(e) }),
        faire: function () { poserFondInventaire(vide ? '' : e.uid); },
      });
    }
    if (e.type === 'url') {
      // `<e t="url">` porte une ligne `javascript:fp_openPopup('url', nom, spec)` :
      // le bureau l'exécute tel quel. On en tire l'adresse et on ouvre la
      // fenêtre nous-mêmes.
      var lien = ouvrirPopup(e.desc[1]);
      // Un PICTO se montre lui-même : le dossier alignait la même icône pour
      // chacun, et il fallait ouvrir la fenêtre de chaque picto pour savoir
      // lequel c'était. (« Voir tous mes pictos », qui ouvre la galerie, garde
      // l'icône d'origine.)
      var picto = /\/picto-view\.html\?item=([^&']+)/.exec(String(e.desc[1] || ''));
      return caseExplorateur({
        nom: nomDe(e), dessin: picto ? dessinPicto(picto[1]) : dessinStandard('ico_pictoForum'), titre: nomDe(e),
        faire: lien,
      });
    }
    return caseExplorateur({ nom: nomDe(e), dessin: dessinStandard('ico_default'), titre: nomDe(e) });
  }

  // Le picto dans sa case : son image (40 × 40, comme au forum), centrée dans
  // la boîte de l'icône qu'elle remplace. `item` arrive déjà encodé — il sort
  // de l'adresse de la fenêtre du picto. Image introuvable : l'icône d'origine.
  function dessinPicto(item) {
    var img = dessinStandard('ico_pictoForum');
    var origine = { src: img.src, l: img.style.width, h: img.style.height, y: img.style.top };
    var h = parseFloat(img.style.height) || 40, y = parseFloat(img.style.top) || 0;
    img.className = 'ex-img ex-picto';
    img.loading = 'lazy';
    img.style.width = '40px';
    img.style.height = '40px';
    img.style.top = Math.round(y + (h - 40) / 2) + 'px';
    img.onerror = function () {
      img.onerror = null;
      img.className = 'ex-img';
      img.style.width = origine.l; img.style.height = origine.h; img.style.top = origine.y;
      img.src = origine.src;
    };
    img.src = '/api/picto/' + item;
    return img;
  }

  function ouvrirPopup(commande) {
    var m = /fp_openPopup\('([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/.exec(String(commande || ''));
    if (!m) return null;
    return function () { window.open(m[1], m[2], m[3]); };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     UN CONTACT DANS UNE FENÊTRE (`but.Icon`, type « contact »)

     `FPFileMng.getName` donne l'étiquette : l'adresse moins « @frutiparc.com ».
     Le DESSIN, lui, n'est pas dans le listing — `IconFileBox` s'abonne au
     statut du frutiz (`mainCnx.atrace`) et `onStatusObj` pose sa frutibouille
     à la place de l'icône, avec `icoRatio = 1`. Ici c'est le carnet
     (`/api/light/contacts`) qui la fournit, d'un coup pour tout le monde.

     Le CLIC suit `openFunctions.as`, mot pour mot :

         case "contact":
           if(obj.name.indexOf("@") < 0){
             if(obj.name.toLowerCase() == Lang.fv("help.name").toLowerCase()){
               _global.chatNow(obj.name);            ← GASPARD
             }else{
               _global.frutizInfMng.open(obj.name, _global.desktop);
             }
           }                                          ← la FICHE du frutiz  */
  function nomDeContact(e) {
    var a = String(nomDe(e) || e.uid || '');
    return /@frutiparc\.com$/i.test(a) ? a.slice(0, -14) : a;
  }

  function caseContact(cle, e) {
    var adresse = nomDe(e) || (e.uid + '@frutiparc.com');
    var f = ficheDe(adresse) || ficheDe(e.uid);
    var nom = (f && f.pseudo) || nomDeContact(e);
    var bouille = (f && f.bouille) || '';
    var c = caseExplorateur({
      nom: nom, dessin: dessinBouille(bouille), classe: 'ex-slot-contact',
      faire: function () {
        if (Date.now() - dernierDepot < 250) return;   // c'était un GLISSÉ
        if (estGaspard(nom)) ouvrirGaspard(); else ouvrirFiche(nom);
      },
    });
    // L'encre du pseudo suit le GENRE, comme partout ailleurs
    // (`UserSlot.onInfoBasic`) — même règle que la bande latérale.
    if (f && f.genre) c.setAttribute('data-genre', f.genre);
    // Et l'activité vient de la même table que la bande et les salons : la
    // fenêtre du carnet ne dit pas autre chose que la bande d'à côté.
    c.setAttribute('data-frutiz', String(nom).toLowerCase());
    c._fbFiche = f || { pseudo: nom };
    habillerCaseContact(c, c._fbFiche);
    // `getFileContextMenu` : jeter le contact. À la corbeille il quitte le
    // carnet (ou la liste noire) — c'est la branche `recyclebin` de /ff/mv.
    c.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      var question = cle === 'noire'
        ? T('bureau.retirerListeNoire', 'Retirer « {nom} » de votre liste noire ?', { nom: nom })
        : T('bureau.retirerContacts', 'Retirer « {nom} » de vos contacts ?', { nom: nom });
      // La fenêtre d'où l'on retire, pour que le serveur touche à CETTE
      // liste-là : le carnet et la liste noire montrent parfois le même nom.
      var depuis = (exEtats[cle] && exEtats[cle].uid) || EXPLORATEURS[cle].uid;
      menuContextuel(ev.clientX, ev.clientY, [{
        titre: cle === 'noire' ? T('bureau.retirerDeListeNoire', 'Retirer de la liste noire')
          : T('bureau.retirerDesContacts', 'Retirer de mes contacts'),
        faire: function () {
          confirmer(question, function () { deplacerFichier(e.uid, 'recyclebin', depuis); });
        },
      }]);
    });
    rendreAttrapable(c, {
      uid: e.uid, type: 'contact', desc: [adresse, bouille], name: nom,
      // `parent` : `IconFileBox.onDrop` s'en sert quand on lâche SUR une icône
      // qui n'est pas un dossier — le dépôt file alors au dossier qui la tient.
      parent: (exEtats[cle] && exEtats[cle].uid) || EXPLORATEURS[cle].uid,
    }, function () { return dessinBouille(bouille); });
    return c;
  }

  /*
   * `fileMng.move(file, newFolder)` — le seul verbe du carnet.
   *
   * Ranger un contact dans un sous-dossier, le passer en liste noire, l'en
   * sortir, le jeter : d'époque tout cela est UN déplacement de fichier, et
   * `/ff/mv` du serveur les tient déjà tous (il tient même la suppression d'un
   * sous-dossier, qui rend ses contacts à la racine). Le portage n'avait
   * simplement aucune fenêtre pour l'appeler.
   */
  function deplacerFichier(file, dossier, depuis) {
    var sid = (window.state && window.state.sid) || '';
    // `p`, LA PROVENANCE — `FPFileMng.move` la connaît, nous la taisions. Sans
    // elle, jeter à la corbeille quelqu'un qui figure au carnet ET en liste
    // noire laissait au serveur le soin de deviner : il retirait du carnet, et
    // la liste noire ne bougeait pas. On la dit quand on la sait.
    var q = '/ff/mv?sid=' + encodeURIComponent(sid) + '&f=' + encodeURIComponent(file)
      + (dossier && dossier !== 'root' ? '&folder=' + encodeURIComponent(dossier) : '')
      + (depuis ? '&p=' + encodeURIComponent(depuis) : '');
    return fetch(q, { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function () { relireCarnet(); return true; })
      .catch(function () { relireCarnet(); return false; });
  }

  // `callListeners` : tout ce qui montre le carnet se relit — les deux
  // fenêtres et la bande latérale (que `lireCarnet` redessine au passage).
  function relireCarnet() {
    lireCarnet().then(function () {
      ['contacts', 'noire'].forEach(function (cle) {
        var e = exEtats[cle];
        if (e && e.uid && $(EXPLORATEURS[cle].panneau)) ouvrirDossier(cle, e.uid, e.titre, true);
      });
    });
  }

  // L'ÉTOILE de la barre d'outils : `explorer_new_folder`. D'époque le champ
  // se déplie dans la fenêtre ; le portage demande le nom comme il le fait
  // déjà pour un dossier du bureau.
  // Ce que fait l'étoile du dossier ouvert (et son clic droit), ou `null` là
  // où l'on ne crée pas de dossier.
  function creationDossier(cle, uid) {
    if (uid === 'mycontact') return function () { nouveauDossierCarnet(cle); };
    if (explorateurJaune(cle)) return function () { nouveauDossierDisques(uid); };
    return null;
  }

  // Un dossier jaune dans « Mes disques » ou dans un autre dossier jaune : un
  // dossier du bureau, rangé là.
  function nouveauDossierDisques(parent) {
    demanderNom(T('bureau.nomDossier', 'Nom du dossier ?'), T('bureau.nouveauDossierMin', 'nouveau dossier'), function (nom) {
      creerObjetBureau({ type: 'folder', desc: [], name: nom.slice(0, 40) }, parent, { x: 0, y: 0 });
    });
  }

  function nouveauDossierCarnet(cle) {
    demanderNom(T('bureau.nomDossier', 'Nom du dossier ?'), T('bureau.nouveauDossierMin', 'nouveau dossier'), function (nom) {
      var sid = (window.state && window.state.sid) || '';
      fetch('/ff/mk?sid=' + encodeURIComponent(sid) + '&t=folder&folder=mycontact'
        + '&d=' + encodeURIComponent(nom.slice(0, 40)), { cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function () {
          // L'arbre porte le NOM et le TYPE des dossiers : il vient de changer.
          arbre = null; arbreEnCours = null;
          relireCarnet();
        })
        .catch(function () {});
    });
  }

  // LES DISQUES. `but.icon.Full` ne met pas d'étiquette : le disque se
  // reconnaît à sa jaquette. Le libellé d'un disque (`desc[1]`) est celui qui
  // CHOISIT la jaquette dans fileIcon.swf — c'est aussi ce qui nous dit quel
  // jeu lancer.
  var JEUX_LIGHT = {
    grapiz: 'grapiz', bandas: 'bandas', swapou2: 'swapou', miniwave: 'miniwave',
    miniwaved: 'miniwave', minipixiz: 'minipixiz', minipixizd: 'minipixiz',
    snake3: 'snake3', snake: 'snake3', minifever: 'minifever',
    jama: 'jamajama', jamajama: 'jamajama',
    // Kaluga : le FD noir et le disque light portent le même libellé
    // (« kaluga »), comme les deux disques de Frutisnake — sur le bureau HTML
    // les deux ouvrent le portage, et c'est le serveur qui fait la part du
    // Fruit Défendu au classement. Sous Ruffle, le FD noir joue le SWF.
    kaluga: 'kaluga',
    // MotionBall, pareil : le FD gris et le disque light ouvrent le portage.
    mb2: 'mb2',
    // Frutisnake 2 VK : SON libellé de disque lance SON jeu (pas l'ancien).
    snake2vk: 'snake2vk',
    // MiniCorridor, Utopiz : light seulement.
    corridor: 'corridor',
    utopiz: 'utopiz',
    // Burning Kiwi, pareil : le FD noir et le disque rouge ouvrent le portage
    // (/bkiwi/) ; le quota de Fruits Défendus se règle au serveur (/do/fdclaim).
    bkiwi: 'bkiwi',
  };
  /*
   * PLUS AUCUN DISQUE EN FLASH.
   *
   * Un disque sans portage JS se lisait sous Ruffle, dans une fenêtre à
   * part. Le bureau les MONTRAIT — le bureau d'époque montre tous les
   * disques du joueur — mais les laissait INERTES : pas attrapables, donc
   * impossibles à glisser dans la Frusion, alors que main.swf accepte
   * n'importe quel disque dans sa console. Kaluga, Motion-Ball 2 puis
   * Burning Kiwi ont chacun quitté cette liste avec leur portage.
   *
   * Le catalogue vit dans `light.html` (`window.JeuxFlash`), avec les mêmes
   * dimensions et le même rognage que le bureau donne à `game-popup.html` —
   * un seul endroit pour les deux ; il est vide aujourd'hui.
   */
  function jeuFlashDe(jeu) {
    var P = window.JeuxFlash;
    return P && P.parDisque ? P.parDisque(jeu) : null;
  }
  /*
   * LES CARTOUCHES (à l'essai). Trois pièces communes à tous les jeux, dans
   * /frutiz/cartouches/ : le `contour` (bord noir, gris dedans), la `coque` blanche qu'on TEINTE,
   * et la `fenetre`, le masque de l'illustration. Un jeu n'apporte donc que sa
   * teinte et une image à son nom (<jeu>.webp), cadrée par le bas.
   * `onglet` : la rubrique qu'elle lance, quand ce n'est pas celle de son nom —
   * la cartouche « corridor » joue Mini-Corridor 2 ; le DISQUE, le premier jeu.
   * Pour qu'elle se pose sur le bureau, le serveur doit la connaître aussi
   * (`CARTOUCHES_BUREAU`, server.js).
   */
  var CARTOUCHES = [
    { jeu: 'corridor', onglet: 'corridor2', nom: 'Mini-Corridor', teinte: '#FFFFFF' },
    // Zibal : la tête à crinière ; elle lance le Zibal d'origine de sources/zibal/ (sans score).
    { jeu: 'zibal', nom: 'Zibal', teinte: '#FFFFFF', lueur: '255,170,60', bulle: '#FFD08A' },
    // Poulpi : le titre du jeu sur son étang ; elle lance le Poulpi de sources/poulpi/ (sans score pour l'instant).
    { jeu: 'poulpi', nom: 'Poulpi', teinte: '#FFFFFF', lueur: '120,200,255', bulle: '#CDEBFF' },
    // Costomate Symphonie : la tomate de l'écran titre sur son fond violet ; elle lance le remake de sources/costomate/ (sans score).
    { jeu: 'costomate', nom: 'Costomate Symphonie', teinte: '#FFFFFF', lueur: '225,160,225', bulle: '#F3D6F0' },
  ];

  function dessinCartouche(k) {
    var d = document.createElement('span'), dir = '/frutiz/cartouches/';
    d.className = 'ex-cartouche';
    d.innerHTML = '<img src="' + dir + 'contour.webp?v=6" alt="">'
      + '<span class="coque"><img src="' + dir + 'coque.webp?v=3" alt=""></span>'
      + '<span class="fenetre"><img src="' + dir + k.jeu + '.webp?v=8" alt=""></span>';
    d.querySelector('.coque').style.backgroundColor = k.teinte;
    return d;
  }

  function infoCartouche(k) {
    return { uid: 'cart_' + k.jeu, type: 'cartouche', desc: [k.nom], name: k.nom, cartouche: k };
  }
  // Son uid la nomme partout (dossier, bureau, serveur) : « cart_<jeu> ».
  function cartoucheDe(uid) {
    return mesCartouches().filter(function (k) { return 'cart_' + k.jeu === uid; })[0] || null;
  }
  // CELLES DU JOUEUR : le serveur les nomme avec la clé de la console
  // (`cartouches`, /api/light/bureau/objets). Les comptes de l'essai les ont
  // toutes ; un Frutiz à qui Père Melin a offert la console n'a que celles
  // qu'il a reçues. Sans liste, aucune.
  var cartouchesPermises = [];
  function mesCartouches() {
    return CARTOUCHES.filter(function (k) { return cartouchesPermises.indexOf('cart_' + k.jeu) >= 0; });
  }
  function titreCartouche(k) {
    return T('bureau.glisserMini', '{nom} : glissez-la dans la Mini Frusion', { nom: k.nom });
  }

  // Comme un disque : muette au clic, on la joue en la GLISSANT dans sa console.
  function caseCartouche(k) {
    var c = caseExplorateur({
      classe: 'ex-slot-cartouche', dessin: dessinCartouche(k),
      titre: titreCartouche(k),
    });
    c.classList.remove('inerte');
    rendreAttrapable(c, infoCartouche(k), function () { return dessinCartouche(k); });
    return c;
  }

  // Un jeu qu'on vient de lancer S'AFFICHE : `FPSlotList.addSlot(slot, flGo)`
  // avec flGo vrai, l'onglet s'active dans la foulée.
  function mettreJeuEnOnglet(tab) {
    var rub = RUBRIQUES[tab];
    var panneau = rub && $(rub.panneau);
    if (panneau && fenetres[panneau.id] && !fenetres[panneau.id].onglet) mettreEnOnglet(panneau.id, true);
  }

  function caseDisque(e) {
    var type = e.desc[0], jeu = e.desc[1] || '';
    var tab = JEUX_LIGHT[String(jeu).toLowerCase()];
    var flash = tab ? null : jeuFlashDe(jeu);
    // D'époque, `_global.onFileClick` ne fait RIEN d'un disque — la branche
    // « disc » est commentée dans openFunctions.as. On joue en le GLISSANT
    // dans la Frusion, et le bandeau de la fenêtre le dit : « Pour jouer,
    // faîtes glisser les disques dans la Frusion ». Le clic reste donc muet,
    // comme d'époque ; c'est le glisser qui ouvre le tiroir.
    var c = caseExplorateur({
      classe: 'ex-slot-disque',
      dessin: dessinDisque(type, jeu),
      titre: flash ? T('bureau.glisserFrusionAPart', 'Glissez-le dans la Frusion (il s’ouvre en fenêtre à part)')
        : T('bureau.glisserFrusion', 'Glissez-le dans la Frusion'),
    });
    // Muet au clic ne veut pas dire INERTE : un disque s'attrape, qu'il soit
    // porté en JS ou joué sous Ruffle.
    if (tab || flash) {
      c.classList.remove('inerte');
      rendreAttrapable(c, e, function () { return dessinDisque(type, jeu); });
    }
    return c;
  }

  // `specialClick` : un accessoire se PORTE (la commande `fbouille`), un fond
  // d'écran se POSE. Le light sait déjà faire les deux — on lui passe la main.
  function poserAccessoire(nom, etat) {
    if (window.InventaireBureau && InventaireBureau.porterAccessoire) {
      InventaireBureau.porterAccessoire(nom, etat);
    }
  }
  function poserFondInventaire(id) {
    if (window.InventaireBureau && InventaireBureau.poserFond) InventaireBureau.poserFond(id);
  }
  // Rendre un accessoire à la boutique : le light tient la question (« Voulez-
  // vous vendre … ? ») et l'échange, comme pour l'achat.
  function revendreAccessoire(uid, nom, etat) {
    if (window.InventaireBureau && InventaireBureau.revendre) InventaireBureau.revendre(uid, nom, etat);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LE GLISSER-DÉPOSER DE FICHIERS (`_global.createDragIcon`, `dragListener`)

     Au bureau d'époque on n'ouvre pas un disque : on l'ATTRAPE et on le POSE
     dans la Frusion. `IconFileBox.pressIcon` arme un contrôle toutes les 25 ms
     et, dès que la souris a bougé de plus de `dragDistMin = 4`, appelle
     `createDragIcon` : l'icône quitte sa fenêtre (elle s'y fait invisible) et
     suit le curseur. `onEndDrag` la rend, `IconFileBox.onDrop` la reçoit.

     Le lecteur, lui, s'abonne au TYPE de fichier :

         dragListener.addListener("disc", {obj: this,
             startMethod: "onStartDragDisc", stopMethod: "onEndDragDisc"})

     — c'est ce qui fait sortir le tiroir DÈS QU'ON ATTRAPE un disque, avant
     même de savoir où il ira. */
  var DIST_MIN_GLISSER = 4;             // IconFileBox.dragDistMin
  var glisseur = { info: null, el: null, source: null };
  var abonnesGlisser = {};              // type → [{ debut, fin }]

  function ecouterGlisser(type, obj) {
    (abonnesGlisser[type] = abonnesGlisser[type] || []).push(obj);
  }
  function prevenirGlisser(type, phase) {
    var l = abonnesGlisser[type] || [];
    for (var i = 0; i < l.length; i++) if (l[i][phase]) l[i][phase]();
  }

  // `_global.createDragIcon` : le dessin du fichier, à la taille de l'icône,
  // centré sur le curseur et transparent aux clics (c'est ce qu'il y a DESSOUS
  // qui reçoit le dépôt).
  function creerIconeGlissee(info, dessin, x, y) {
    var el = document.createElement('div');
    el.className = 'fb-glisse-icone';
    el.appendChild(dessin);
    // Le nom part avec l'icône, dans l'encre qu'il avait dans sa case.
    var nom = glisseur.source && glisseur.source.querySelector('.fb-r-lbl, .ex-lbl');
    if (nom && nom.textContent) {
      var encre = getComputedStyle(nom);
      var suit = document.createElement('span');
      suit.className = 'fb-glisse-nom';
      suit.textContent = nom.textContent;
      suit.style.font = encre.font;
      suit.style.color = encre.color;
      el.appendChild(suit);
    }
    document.body.appendChild(el);
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    glisseur.info = info;
    glisseur.el = el;
    prevenirGlisser(info.type, 'debut');
    return el;
  }

  // `listener.dragIconMouse.onMouseUp` : on cherche ce qu'il y a sous le
  // curseur ; le premier parent porteur d'un `dropBox` reçoit le dépôt, et
  // QUAND IL N'Y EN A PAS, c'est le BUREAU qui le prend —
  //
  //     if (mc == undefined) this.desktop.onDrop(this.dragIconOrig);
  //
  // d'où le comportement d'époque : lâcher n'importe où sur le fond pose
  // l'objet là.
  function finirGlisser(x, y) {
    if (!glisseur.el) return;
    var info = glisseur.info;
    var ctrl = glisseur.ctrl;           // `Key.isDown(17)` : Ctrl = COPIER
    glisseur.el.remove();
    glisseur.el = null;
    glisseur.info = null;
    glisseur.ctrl = false;
    survolerEnGlissant();               // le dossier ouvert en grand se referme
    // La CIBLE : ce qui se trouve sous le curseur au lâcher. L'icône glissée
    // ne compte pas (elle ne reçoit pas les clics).
    var cible = document.elementFromPoint(x, y);
    var boite = cible && cible.closest ? cible.closest('[data-depot]') : null;
    var quoi = boite ? boite.getAttribute('data-depot') : null;
    var pris = false, inseree = false;
    if (quoi === 'frusion' || (info.type === 'disc' && frusion.vise(x, y))) pris = frusion.deposer(info);
    // Une cartouche se joue dans la mini-Frusion ; ailleurs, elle se range
    // comme un disque.
    else if (info.type === 'cartouche' && mini.vise(x, y)) pris = inseree = mini.deposer(info, x, y);
    else if (quoi === 'dossier') pris = deposerDansDossier(info, boite.getAttribute('data-uid'));
    // Un SOUS-DOSSIER du carnet : `IconFileBox.onDrop` prend son uid pour cible.
    else if (quoi === 'dossier-carnet') pris = deposerDansCarnet(info, boite.getAttribute('data-uid'));
    // LA CORBEILLE DU BUREAU : son icône est un `dropBox` comme les autres
    // dossiers, et ce qu'on y lâche part à `fileMng.recyclebin`.
    else if (quoi === 'corbeille') pris = jeter(info);
    // LES TUILES « Mes disques » et « Mes contacts » : un disque rentre dans sa
    // boîte, un contact à la racine du carnet. Le reste n'y entre pas.
    else if (quoi === 'tuile') {
      var tuileCle = boite.getAttribute('data-cle');
      if (tuileCle === 'contacts') pris = info.type === 'contact' && deposerDansCarnet(info, 'mycontact');
      else if (tuileCle === 'mail') pris = rendreCourrier(info);
      else pris = deposerDansExplorateur(info, tuileCle === 'cartouches' ? tuileCle : 'disques', true);
    }
    else if (quoi === 'explorateur') pris = deposerDansExplorateur(info, boite.getAttribute('data-cle'));
    else if (quoi === 'bureau' || (!boite && surLeBureau(cible))) pris = deposerSurBureau(info, x, y, ctrl);
    // `IconFileBox.onEndDrag` note l'heure (`IconFileBox.dragEnd = getTimer()`)
    // pour que le clic de fin de geste n'ouvre rien.
    dernierDepot = Date.now();
    if (pris) {
      // `fileMng` prévient ses ÉCOUTEURS : « Mes disques » se relit, le disque
      // posé n'y est plus.
      if (info.type === 'disc') relireExplorateurs();
      if (info.type === 'cartouche' && !inseree) mini.vider(info);
    }
    prevenirGlisser(info.type, 'fin');
    if (!pris && glisseur.source) glisseur.source.style.visibility = '';
    // Un disque REPRIS DU LECTEUR (`comeFromFrusion`) et lâché nulle part n'a
    // plus d'icône source à faire réapparaître : il quittait l'écran jusqu'au
    // F5 suivant. Il retourne dans le tiroir, d'où on l'a pris.
    if (!pris && info.comeFromFrusion) frusion.reprendre(info);
    // Posé, il n'est plus au curseur : le bureau et ses dossiers le montrent.
    else if (info.comeFromFrusion) rafraichirBureau();
    glisseur.source = null;
  }

  // Le fond du bureau, ou l'un de ses raccourcis : dans les deux cas c'est le
  // bureau qui reçoit — `findDropTargetIn` ne s'arrête que sur un `dropBox`,
  // et un raccourci n'en est pas un.
  function surLeBureau(el) {
    if (!el || !el.closest) return false;
    return !!el.closest('#bureau') && !el.closest('.fen') && !el.closest('#side-list');
  }

  /* ══════════════════════════════════════════════════════════════════════════
     CE QU'ON POSE SUR LE BUREAU (`FPDesktop`, DoInitAction sprite#883 0xb8cae)

     Le bureau d'époque est un DOSSIER comme un autre : `FPDesktop` s'abonne à
     `fileMng` sur l'uid « root » et tient sa liste d'`IconFileBox`. Déposer
     quelque chose dessus passe par `onDrop` :

         onDrop(ico, mc) :
           si l'uid est DÉJÀ dans ma liste  → on le REPOSITIONNE seulement
               pos = globalToLocal(dragIcon._x, _y) ; removeFromList/addToList
           sinon si ico.uid == "new"        → fileMng.make(ico, "root", {pos})
           sinon si Key.isDown(17)          → fileMng.copy(ico.uid, "root", …)
           sinon                            → fileMng.move(ico.uid, "root", …)

     Et `displayIconList` monte le tout dans un `cpDragIconList` avec une marge
     de 18 en x, 12 en y, la couleur de texte du fond d'écran (ou
     `colorSet.green.overdark` s'il n'en impose pas) et `flMask: false`.

     La grille est celle de `cp.DragIconList` :

         gridSpace = displayParameters.icon.size.large + 4      → 84
         initGrid  : xMax = floor(width / gridSpace), idem en y
         fitInGrid : sans pos → getNextAvailablePos() ; hors cadre → on
                     ramène par pas entiers puis findNear()
         getNextAvailablePos : balayage LIGNE PAR LIGNE (y dehors, x dedans)
         addToGrid : la case est round(pos / gridSpace) — et elle peut en
                     contenir PLUSIEURS : la grille sert à trouver du vide,
                     pas à empêcher les recouvrements.
         updateIcons : _x = pos.x, _y = pos.y — aucune animation, ça claque. */
  var GRILLE_PAS = 84;                  // icon.size.large (80) + 4
  var GRILLE_MX = 18, GRILLE_MY = 12;   // `Standard.getMargin()` + x.min/y.min
  /*
   * LES COLONNES SONT CELLES DE LA RANGÉE DU HAUT. Les icônes posées suivaient
   * un pas de 84 depuis la marge de 18 ; la rangée d'icônes, elle, avance de
   * 76 (centres en 53 + 76·k). Deux grilles qui ne tombent jamais juste : la
   * deuxième ligne semblait de travers sous la première. Les colonnes
   * reprennent donc le pas de la rangée (76) et son départ — mesuré sur la
   * rangée elle-même, qui suit `--cornerX`. Les lignes gardent leur pas de 84.
   */
  var GRILLE_PAS_X = 76;                // le pas de la rangée (`#home-grid`)
  function grilleMX() {
    var b = $('#bureau'), g = b && b.querySelector('#home-grid');
    if (!b || !g) return GRILLE_MX;
    // La case d'une icône posée fait 80 de large, une tuile 76 : on centre
    // l'une sur l'autre.
    return Math.round(g.getBoundingClientRect().left - b.getBoundingClientRect().left
      + GRILLE_PAS_X / 2 - 40);
  }
  var objetsBureau = [];                // la liste « root » de FPDesktop
  var bureauCharge = false;

  function jetonSid() { return (window.state && window.state.sid) || ''; }

  var essaisBureau = 0;
  function chargerObjetsBureau() {
    var sid = jetonSid();
    if (!sid) return;
    // LE FILET NE COUVRE QUE LA LECTURE. Il enveloppait aussi le DESSIN, si
    // bien qu'une erreur de code y disparaissait sans un mot — c'est ainsi
    // qu'un bureau entier a pu rester nu sur un `o.pos.x` de trop. Le rendu
    // est donc sorti de sa portée : s'il casse, ça se voit.
    fetch('/api/light/bureau/objets?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .catch(function () { return null; })   // hors ligne : rien à lire
      .then(function (d) {
        // Une lecture RATÉE au démarrage (réseau, serveur qui redémarre)
        // laissait le bureau sans mémoire pour toute la session : tout ce
        // qu'on y reposait ensuite passait pour neuf, et le serveur — qui,
        // lui, savait — répondait « déjà là ». On réessaie, trois fois.
        if (!d || !d.ok) {
          if (++essaisBureau < 4) setTimeout(chargerObjetsBureau, 2000 * essaisBureau);
          return;
        }
        if (d.miniFrusion === true) {
          cartouchesPermises = Array.isArray(d.cartouches) ? d.cartouches : [];
          ouvrirEssaiMini(sid);
        }
        // Une cartouche inconnue de cette page, ou restée dans un dossier
        // disparu, ne se pose pas : « Mes cartouches » la montre.
        objetsBureau = (d.objets || []).filter(function (o, i, tous) {
          return o.type !== 'cartouche' || (miniPermise() && cartoucheDe(o.uid)
            && (o.parent === 'root' || tous.some(function (p) { return p.uid === o.parent; })));
        });
        tuilesPosees = d.tuiles || {};
        bureauCharge = true;
        rafraichirBureau();
        var g = $('#home-grid'), b2 = $('#bureau');
        if (g && b2) reposerTuiles(g, b2);
      });
  }

  function ecrireObjetBureau(corps) {
    var sid = jetonSid();
    if (!sid) return Promise.resolve(null);
    corps.sid = sid;
    return fetch('/api/light/bureau/objets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }

  /*
   * `initGrid` + `getNextAvailablePos` : la première case libre, en balayant
   * ligne par ligne. Les cases occupées sont celles des objets DÉJÀ POSÉS —
   * et « posé » veut dire : qui a une position.
   *
   * IL Y EN A QUI N'EN ONT PAS, et c'est le cas le plus courant : quand
   * main.swf pose un disque sur le bureau, `/ff/mv` appelle `desktopAdd` SANS
   * coordonnées, et `bureauObjetEnrichi` renvoie `pos: null`. Or on entre ici
   * précisément pour donner une place à ces objets-là : la boucle les
   * rencontrait donc avec leur `pos` encore nul et lisait `o.pos.x`.
   *
   * Le TypeError partait dans le `.catch` de `chargerObjetsBureau` — celui
   * qui devait couvrir la coupure réseau — et le bureau restait NU. Pas une
   * icône, pas un message : un seul disque posé depuis le Flash suffisait à
   * effacer tout le bureau du portage.
   */
  function caseLibreBureau(parent) {
    var g = casesPrises(parent);
    for (var y = 0; y < g.yMax; y++) {
      for (var x = 0; x < g.xMax; x++) {
        if (!g.prises[x + ':' + y]) return { x: x * GRILLE_PAS_X, y: y * GRILLE_PAS };
      }
    }
    return { x: 0, y: 0 };
  }

  // Les cases OCCUPÉES d'un dossier du bureau (`sauf` : l'objet qu'on déplace,
  // qui libère la sienne).
  function casesPrises(parent, sauf) {
    var bureau = $('#bureau');
    var l = bureau ? bureau.clientWidth : 1200, h = bureau ? bureau.clientHeight : 700;
    var xMax = Math.max(1, Math.floor((l - grilleMX()) / GRILLE_PAS_X));
    var yMax = Math.max(1, Math.floor(h / GRILLE_PAS));
    var prises = {};
    objetsBureau.forEach(function (o) {
      if ((o.parent || 'root') !== parent) return;
      if (sauf && o.uid === sauf) return;
      if (!o.pos) return;               // pas encore placé : il ne prend rien
      prises[Math.round(o.pos.x / GRILLE_PAS_X) + ':' + Math.round(o.pos.y / GRILLE_PAS)] = true;
    });
    // LES ICÔNES DE BASE POSÉES (courrier, forum, contacts…) prennent aussi
    // leur case : un dossier ne se pose pas dessous, ni elles sur lui.
    if (parent === 'root' && bureau && bureau.querySelectorAll) {
      bureau.querySelectorAll('.home-tile.posee').forEach(function (t) {
        if (sauf && sauf === 'tuile:' + t.getAttribute('data-go')) return;
        var c = caseDeTuile(t);
        prises[c.x + ':' + c.y] = true;
      });
    }
    // ET LA RANGÉE D'ICÔNES PREND SES CASES. D'époque il n'y a qu'UNE liste :
    // `/ff/ls?uid=root` sert la boîte de réception, les disques, l'inventaire,
    // les contacts, la corbeille ET ce que le joueur a posé, dans le même
    // `cp.DragIconList` — `getNextAvailablePos` saute donc naturellement les
    // cases des premières. Le portage, lui, montre les fixes dans `#home-grid`
    // et le reste en absolu : sans cela, la première case libre tombe en
    // (18, 12), c'est-à-dire DERRIÈRE la barre du haut. Une icône sans
    // position y disparaissait — celle de Gaspard, et tout disque que
    // main.swf pose sans coordonnées.
    // La rangée commence à `main.cornerY` : au-dessus d'elle il n'y a pas de
    // case du tout — c'est la barre du haut. On barre donc TOUT ce qui précède
    // sa dernière ligne, pas seulement les lignes qu'elle recouvre.
    var rangee = bureau && bureau.querySelector('#home-grid');
    if (rangee) {
      var rb = rangee.getBoundingClientRect(), bb = bureau.getBoundingClientRect();
      var y1 = Math.ceil((rb.bottom - bb.top - GRILLE_MY) / GRILLE_PAS);
      for (var ry = 0; ry < y1; ry++) {
        for (var rx = 0; rx < xMax; rx++) prises[rx + ':' + ry] = true;
      }
    }
    return { prises: prises, xMax: xMax, yMax: yMax };
  }

  // `fitInGrid` : une position hors cadre revient par pas ENTIERS de
  // `gridSpace`, puis `findNear` cherche une case libre à moins de dix.
  function rangerDansGrille(pos, parent, sauf) {
    var bureau = $('#bureau');
    var l = bureau ? bureau.clientWidth : 1200, h = bureau ? bureau.clientHeight : 700;
    var xMax = Math.max(1, Math.floor((l - grilleMX()) / GRILLE_PAS_X));
    var yMax = Math.max(1, Math.floor(h / GRILLE_PAS));
    var x = pos.x, y = pos.y;
    while (x > (xMax - 1) * GRILLE_PAS_X) x -= GRILLE_PAS_X;
    while (y > (yMax - 1) * GRILLE_PAS) y -= GRILLE_PAS;
    // CALÉ SUR LA GRILLE : une icône posée tombe au milieu de la case la plus
    // proche, pour un bureau rangé. (D'époque elle restait au pixel près où on
    // l'avait lâchée, et le bureau finissait de travers.)
    var cx = Math.min(Math.round(Math.max(0, x) / GRILLE_PAS_X), xMax - 1);
    var cy = Math.min(Math.round(Math.max(0, y) / GRILLE_PAS), yMax - 1);
    // UNE ICÔNE PAR CASE. Calées sur la grille, deux icônes lâchées au même
    // endroit tombaient l'une SUR l'autre : un nouveau dossier créé là
    // disparaissait sous l'ancien, comme si le menu n'avait rien fait. On
    // prend donc la case libre la plus proche — `findNear`, à moins de dix.
    var g = casesPrises(parent || 'root', sauf);
    if (g.prises[cx + ':' + cy]) {
      var mieux = null, d2 = Infinity;
      for (var r = 1; r <= 10 && !mieux; r++) {
        for (var dy = -r; dy <= r; dy++) {
          for (var dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            var nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= xMax || ny >= yMax || g.prises[nx + ':' + ny]) continue;
            var dd = Math.pow(nx * GRILLE_PAS_X - x, 2) + Math.pow(ny * GRILLE_PAS - y, 2);
            if (dd < d2) { d2 = dd; mieux = [nx, ny]; }
          }
        }
      }
      if (mieux) { cx = mieux[0]; cy = mieux[1]; }
    }
    return { x: cx * GRILLE_PAS_X, y: cy * GRILLE_PAS, parent: parent };
  }

  // `FPDesktop.onDrop`, branche par branche.
  function deposerSurBureau(info, x, y, ctrl) {
    var bureau = $('#bureau');
    if (!bureau) return false;
    var app = bureau.getBoundingClientRect();
    // `globalToLocal` : la position du curseur DANS la liste d'icônes, dont
    // l'origine est la marge de `displayIconList`.
    // L'icône glissée est CENTRÉE sur le curseur : son coin est une
    // demi-case plus haut et plus à gauche, c'est lui qu'on cale.
    // Un objet DÉJÀ du bureau ne se recrée pas : il se repositionne — et sa
    // propre case ne compte pas comme prise.
    var dedans = objetDeLIcone(info);
    var pos = rangerDansGrille({
      x: Math.round(x - app.left - grilleMX() - GRILLE_PAS_X / 2),
      y: Math.round(y - app.top - GRILLE_MY - GRILLE_PAS / 2),
    }, 'root', dedans && !ctrl && (dedans.parent || 'root') === 'root' ? dedans.uid : null);

    if (dedans && !ctrl) {
      dedans.pos = { x: pos.x, y: pos.y };
      dedans.parent = 'root';
      rafraichirBureau();
      ecrireObjetBureau({ action: 'move', uid: dedans.uid, parent: 'root', pos: dedans.pos });
      return true;
    }
    return creerObjetBureau(info, 'root', pos);
  }

  /*
   * L'OBJET DU BUREAU QUE DÉSIGNE UNE ICÔNE GLISSÉE.
   *
   * Un contact ne porte pas le même identifiant selon d'où on l'attrape : le
   * bureau le range sous son ADRESSE (c'est l'uid que `fileMng` lui donne), la
   * fenêtre du carnet sous son nom court (`<e u="bob">bob@frutiparc.com</e>`),
   * et la bande latérale sous « new ». Chercher `info.uid` tel quel ne trouvait
   * donc rien : reposer sur le bureau un frutiz qui y était déjà retombait sur
   * la branche « création », que `creerObjetBureau` refuse en doublon — l'icône
   * revenait à sa place sans rien dire.
   */
  function objetDeLIcone(info) {
    if (!info) return null;
    if (info.uid && info.uid !== 'new') {
      var o = trouverObjet(info.uid);
      if (o) return o;
    }
    if (info.type !== 'contact') return null;
    var adresse = (info.desc || [])[0];
    return (adresse && trouverObjet(adresse)) || null;
  }

  function deposerDansDossier(info, uid) {
    if (!uid) return false;
    var dedans = objetDeLIcone(info);
    if (dedans) {
      // Un dossier dans lui-même, ou dans l'un de ceux qu'il contient.
      for (var o = trouverObjet(uid), n = 0; o && n < 50; o = trouverObjet(o.parent), n++) {
        if (o.uid === dedans.uid) return false;
      }
      var avant = { parent: dedans.parent, pos: dedans.pos };
      dedans.parent = uid;
      dedans.pos = caseLibreBureau(uid);
      rafraichirBureau();
      ecrireObjetBureau({ action: 'move', uid: dedans.uid, parent: uid, pos: dedans.pos })
        .then(function (d) {
          // Le serveur ne connaît PAS cet objet (bureau et base désaccordés) :
          // l'icône revient d'où elle vient, plutôt que d'afficher un
          // rangement que le F5 suivant démentirait.
          if (d && d.ok === false) { dedans.parent = avant.parent; dedans.pos = avant.pos; rafraichirBureau(); }
        });
      return true;
    }
    return creerObjetBureau(info, uid, caseLibreBureau(uid));
  }

  /*
   * RANGER DANS UNE FENÊTRE D'EXPLORATEUR (`fileMng.move(uid, dossier)`).
   *
   * « Mes disques » est la BOÎTE du serveur : un disque y est TOUJOURS. Ce qui
   * l'en sort, ce n'est pas un déménagement mais un raccourci posé ailleurs —
   * sur le bureau ou dans un dossier. L'y ranger, c'est donc retirer ce
   * raccourci-là ; et un disque qui sort du lecteur sans raccourci y rentre de
   * lui-même, le geste réussit quand même.
   *
   * L'inventaire, lui, ne range rien : ses accessoires, fonds et pictos ne se
   * posent pas sur le bureau d'époque (ils s'APPLIQUENT — cf.
   * `box.Explorer.specialClick`), il n'y a donc rien à lui rendre.
   */
  function deposerDansExplorateur(info, cle, racine) {
    if (!info) return false;
    // La fenêtre montre un dossier jaune : c'est lui qui reçoit. (`racine` :
    // lâché sur la tuile ou sur la flèche, on vise la boîte elle-même.)
    var ouvert = explorateurJaune(cle) && !racine && exEtats[cle] && exEtats[cle].uid;
    if (ouvert && dossierJaune(ouvert)) return deposerDansDossier(info, ouvert);
    // LE CARNET ET LA LISTE NOIRE reçoivent des CONTACTS, et la cible est le
    // dossier AFFICHÉ — `box.Explorer` est un `dropBox` dont l'uid est celui
    // de la liste ouverte (`IconFileBox.onDrop` → `fileMng.move(ico.uid, uid)`).
    if (contactsDe(cle)) {
      if (info.type !== 'contact') return false;
      return deposerDansCarnet(info,
        (exEtats[cle] && exEtats[cle].uid) || EXPLORATEURS[cle].uid);
    }
    if (cle === 'corbeille') return jeter(info);
    // Une cartouche rentre dans SA boîte : son raccourci s'en va, ou la
    // mini-Frusion la rend (`mini.vider`). Déjà dedans, elle reprend sa place.
    if (info.type === 'cartouche') {
      if (cle !== 'cartouches') return false;
      var posee = trouverObjet(info.uid);
      if (posee) retirerObjetBureau(posee.uid);
      return !!posee || mini.tient(info);
    }
    if ((cle === 'disques' || cle === 'cartouches') && info.type === 'folder') {
      var boite = EXPLORATEURS[cle].uid;
      // Un dossier jaune rangé dans la boîte (ou qui en ressort : cf.
      // `deposerSurBureau`). Déjà là, il reprend sa place.
      var range = trouverObjet(info.uid);
      if (!range || range.parent === boite) return false;
      range.parent = boite;
      rafraichirBureau();
      ecrireObjetBureau({ action: 'move', uid: range.uid, parent: boite });
      return true;
    }
    if (cle !== 'disques' || info.type !== 'disc') return false;
    var dedans = info.uid && trouverObjet(info.uid);
    // Pris dans la boîte et relâché dedans : rien ne bouge, l'icône reprend sa
    // place. (Dire « déposé » la laissait invisible, comme si elle était partie.)
    if (!dedans && !info.comeFromFrusion) return false;
    if (dedans) retirerObjetBureau(dedans.uid);
    return true;
  }

  /*
   * JETER — `fileMng.moveToRecycleBin(uid)`, c'est-à-dire `move(uid, "recyclebin")`.
   *
   * C'est le geste de la corbeille d'époque, et le SEUL moyen de supprimer quoi
   * que ce soit au bureau : on lâche le fichier sur son icône (ou dans sa
   * fenêtre), et `IconFileBox.onDrop` fait le déplacement. Le portage n'avait
   * pas de corbeille du tout — un raccourci ne se retirait que par le menu du
   * clic droit.
   *
   * Ce qui vit SUR LE BUREAU (raccourcis, disques, dossiers posés) quitte le
   * bureau ; ce qui vit dans le gestionnaire de fichiers (un contact, un
   * courrier) part au serveur. Souvent les deux : un frutiz posé sur le fond
   * est un raccourci ET une entrée du carnet.
   */
  function jeter(info) {
    if (!info) return false;
    var pose = objetDeLIcone(info);
    if (pose) retirerObjetBureau(pose.uid);
    // Un dossier de « Mes contacts » : le serveur rend ses contacts à la racine.
    if (info.type === 'dossier-carnet') { deplacerFichier(info.uid, 'recyclebin'); return true; }
    if (info.type === 'contact') {
      var adresse = (info.desc || [])[0] || info.uid;
      // Un raccourci du bureau n'a pas de dossier d'origine : `info.parent` est
      // alors vide, et le serveur le retire des deux listes — ce qui est bien
      // ce qu'on veut d'une icône jetée sans autre précision.
      if (info.uid && info.uid !== 'new') deplacerFichier(info.uid, 'recyclebin', info.parent);
      else if (adresse) deplacerFichier(adresse, 'recyclebin', info.parent);
      return true;
    }
    // Un disque ne se DÉTRUIT pas : il retourne au catalogue, comme d'époque
    // (`/ff/ls?uid=disccollector` le reliste dès qu'il n'est plus posé).
    if (info.type === 'disc') { relireExplorateurs(); return !!pose; }
    return !!pose;
  }

  /*
   * DÉPOSER UN CONTACT DANS UN DOSSIER DU CARNET.
   *
   * Trois provenances, une seule règle — celle d'`IconFileBox.onDrop` :
   *
   *     if(ico.uid == "new"){ fileMng.make(ico, destUid); }
   *     else                { fileMng.move(ico.uid, destUid); }
   *
   * « new » est ce que porte un frutiz attrapé dans un salon, dans les scores
   * ou dans la bande latérale (`UserSlot.initButtons`) : il n'a pas encore de
   * fichier, on le CRÉE. Un contact venu d'une fenêtre ou du bureau, lui, en a
   * un : on le DÉPLACE. Et l'icône du bureau suit — un contact passé en liste
   * noire ou jeté quitte le bureau, comme le fait `desktopRemove` côté serveur.
   */
  function deposerDansCarnet(info, dossier) {
    if (!info || info.type !== 'contact' || !dossier) return false;
    var adresse = (info.desc || [])[0] || (info.uid + '@frutiparc.com');
    var sid = (window.state && window.state.sid) || '';
    if (info.uid === 'new' || !info.uid) {
      fetch('/ff/mk?sid=' + encodeURIComponent(sid) + '&t=contact'
        + '&folder=' + encodeURIComponent(dossier)
        + '&d=' + encodeURIComponent(adresse), { cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function () { relireCarnet(); })
        .catch(function () { relireCarnet(); });
      return true;
    }
    // Un contact posé sur le bureau ET rendu au carnet : le raccourci s'en va
    // seulement s'il change de camp (liste noire, corbeille) — sinon il reste,
    // car un frutiz du bureau est un RACCOURCI, pas un déménagement.
    if (dossier === 'blacklist' || dossier === 'recyclebin') {
      var pose = objetDeLIcone(info);
      if (pose) retirerObjetBureau(pose.uid);
    }
    // `info.parent` : le dossier qui tenait l'icône attrapée (`rendreAttrapable`).
    deplacerFichier(info.uid, dossier, info.parent);
    return true;
  }

  // UN COURRIER RENDU À LA BOÎTE : lâché sur la tuile Messagerie, un courrier
  // de la corbeille repart dans la boîte de réception. La corbeille se relit,
  // la messagerie aussi.
  function rendreCourrier(info) {
    if (!info || info.type !== 'mail' || !info.uid || info.parent === 'inbox') return false;
    deplacerFichier(info.uid, 'inbox', info.parent).then(function () {
      relireExplorateurs();
      if (window.relireMessagerie) window.relireMessagerie();
    });
    return true;
  }

  // `fileMng.addListener` : chaque explorateur ouvert écoute SON dossier et se
  // relit quand il change. Le portage relit simplement ce qui est affiché.
  function relireExplorateurs() {
    for (var cle in exEtats) {
      var e = exEtats[cle];
      if (e && e.uid) ouvrirDossier(cle, e.uid, e.titre, true);
    }
  }

  function creerObjetBureau(info, parent, pos) {
    // `fileMng.make` ne connaît que ce que l'icône glissée porte : son type,
    // son `desc` et son nom. Un accessoire ou un fond ne se posent pas sur le
    // bureau d'époque (ils s'appliquent), on ne prend que ce qui s'y pose.
    if (info.type !== 'cartouche'
      && info.type !== 'contact' && info.type !== 'disc' && info.type !== 'folder') return false;
    // L'UID est celui du fichier : l'identifiant du disque au catalogue,
    // l'adresse pour un contact. C'est ce que `fileMng` manipule d'époque, et
    // c'est ce qui fait qu'un disque posé quitte « Mes disques ».
    var uid = info.type === 'contact' ? (info.desc || [])[0] : info.uid;
    var provisoire = {
      uid: uid || ('tmp' + Math.random().toString(36).slice(2)),
      parent: parent, type: info.type,
      desc: (info.desc || []).slice(),
      name: info.name || '',
      pos: { x: pos.x, y: pos.y },
    };
    if (trouverObjet(provisoire.uid)) return false;      // déjà posé
    objetsBureau.push(provisoire);
    rafraichirBureau();
    ecrireObjetBureau({
      action: 'make', parent: parent, type: info.type, uid: uid,
      desc: provisoire.desc, name: provisoire.name, pos: provisoire.pos,
    }).then(function (d) {
      var i = objetsBureau.indexOf(provisoire);
      if (!d || !d.ok || !d.objet) { if (i >= 0) objetsBureau.splice(i, 1); rafraichirBureau(); return; }
      /*
       * « DÉJÀ LÀ » N'EST PAS UN REFUS.
       *
       * Quand le serveur connaissait déjà l'objet, on retirait l'icône — comme
       * si `fileMng` avait renvoyé une erreur. Or `desktopAdd` ne refuse rien :
       * il REPLACE l'objet là où on vient de le lâcher, et le renvoie. Le cas
       * se produit quand le bureau a perdu l'objet de vue (lecture ratée au
       * démarrage, réponse avalée par le réseau) : le disque repris du lecteur
       * et posé dans « Jeux » disparaissait alors de l'écran… pour réapparaître
       * dans le dossier au F5 suivant, puisque la base, elle, avait tout noté.
       * On prend donc la version du serveur, dans tous les cas.
       */
      if (i >= 0) objetsBureau[i] = d.objet;
      else if (!trouverObjet(d.objet.uid)) objetsBureau.push(d.objet);
      rafraichirBureau();
      if (d.deja && d.objet.type === 'disc') relireExplorateurs();
    });
    return true;
  }

  function trouverObjet(uid) {
    for (var i = 0; i < objetsBureau.length; i++) if (objetsBureau[i].uid === uid) return objetsBureau[i];
    return null;
  }

  // Un dossier emporte tout ce qu'il contient, dossiers rangés dedans compris :
  // sinon leurs disques, sans dossier pour les montrer, n'étaient plus nulle part.
  function retirerObjetBureau(uid) {
    var partis = [uid];
    for (var p = 0; p < partis.length; p++) {
      for (var i = objetsBureau.length - 1; i >= 0; i--) {
        var o = objetsBureau[i];
        if (o.uid !== partis[p] && o.parent !== partis[p]) continue;
        if (o.uid !== partis[p]) partis.push(o.uid);
        objetsBureau.splice(i, 1);
      }
      oublierDossierBureau(partis[p]);
    }
    rafraichirBureau();
    // Les disques qu'il tenait sont rendus par le serveur : on le relit après.
    ecrireObjetBureau({ action: 'remove', uid: uid }).then(function () {
      var e = exEtats.disques;
      if (e && e.uid && $(EXPLORATEURS.disques.panneau)) ouvrirDossier('disques', e.uid, e.titre, true);
    });
  }

  // `newIconObj` : un disque prend `fileIconFull` (pas d'étiquette), tout le
  // reste `fileIconStandard`. Et `but.Icon.display` remplace le dessin d'un
  // contact par sa FRUTIBOUILLE.
  function dessinObjet(o) {
    if (o.type === 'disc') return dessinDisque(o.desc[0], o.desc[1] || '');
    if (o.type === 'cartouche') return dessinCartouche(cartoucheDe(o.uid));
    // `ico_dossier_default` — le dossier jaune ordinaire. On demandait
    // « ico_folder », qui n'existe dans aucune feuille : l'image ne se
    // chargeait pas, et un dossier posé sur le bureau n'avait pas de dessin
    // du tout (juste son étiquette).
    if (o.type === 'folder') return dessinStandard('ico_dossier_default');
    return dessinBouille(o.desc[1] || '');
  }

  function dessinerObjetsBureau() {
    var bureau = $('#bureau');
    if (!bureau) return;
    var vieux = bureau.querySelectorAll('.fb-raccourci');
    for (var v = 0; v < vieux.length; v++) vieux[v].remove();
    // `fitInGrid` : ce qui n'a pas de position prend la première case libre.
    objetsBureau.forEach(function (o) {
      if (!o.pos) o.pos = caseLibreBureau(o.parent || 'root');
    });
    objetsBureau.forEach(function (o) {
      if ((o.parent || 'root') !== 'root') return;
      if (dansLeLecteur(o)) return;      // `fileMng.frusionOn` : il n'est plus là
      bureau.appendChild(raccourciBureau(o));
    });
  }

  /*
   * `fileMng.frusionOn(info)` / `frusionOff()` — LE DISQUE QUI TOURNE N'EST
   * NULLE PART AILLEURS.
   *
   * D'époque, insérer un disque le retire du GESTIONNAIRE DE FICHIERS : tous
   * ceux qui l'écoutent se relisent, et il disparaît d'un coup de la boîte à
   * disques, du bureau et de tout dossier ouvert. Il y revient à l'éjection.
   *
   * Le portage ne filtrait que la fenêtre « Mes disques » : un disque posé sur
   * le bureau restait sur le bureau pendant qu'il tournait dans le lecteur —
   * on en voyait deux, et l'éjecter en donnait un troisième.
   *
   * ÉCART ASSUMÉ : éjecté, il attend dans le tiroir et n'est toujours PAS dans
   * son dossier, ni pendant qu'on le tient au bout du curseur. D'époque il y
   * revenait aussitôt, et on voyait deux fois le même disque. Il y rentre quand
   * on l'y repose (ou quand le tiroir se referme dessus).
   */
  function dansLeLecteur(o) {
    if (!o) return false;
    if (o.type === 'cartouche') return mini.tient(o);
    var tenu = glisseur.info;
    return !!(frusion && frusion.disque && frusion.disque.uid === o.uid)
      || !!(tenu && tenu.comeFromFrusion && tenu.uid === o.uid);
  }

  function raccourciBureau(o) {
    var d = document.createElement('div');
    d.className = 'fb-raccourci fb-r-' + o.type;
    d.setAttribute('data-uid', o.uid);
    // Un DOSSIER est un `dropBox` : `IconFileBox.onDrop` prend son propre uid
    // pour cible. Les autres n'en sont pas — le dépôt file au bureau.
    if (o.type === 'folder') { d.setAttribute('data-depot', 'dossier'); }
    d.style.left = (grilleMX() + o.pos.x) + 'px';
    d.style.top = (GRILLE_MY + o.pos.y) + 'px';
    // Un dossier du bureau est le même `but.Icon` que dans une fenêtre : il
    // s'entrouvre au survol, et s'ouvre EN GRAND quand on lui tend une icône.
    // Son dessin est celui de l'animation ; les marges négatives rendent à la
    // case la largeur du dessin au repos, pour qu'il reste centré au pixel.
    var dessin = dessinObjet(o);
    var man = cadresAnimes(), cadre = man.cadres['default'], repos = man.repos['default'];
    if (o.type === 'folder' && cadre && repos) {
      var k = EX_R4 * 1.66 / 100;
      dessin = dessinStandard('ico_anim_default_1', undefined, cadre);
      dessin.style.marginLeft = (-(repos.x - cadre.x) * k) + 'px';
      dessin.style.marginRight = (-(cadre.x + cadre.w - repos.x - repos.w) * k) + 'px';
      animerIcone(d, dessin, 'default');
    }
    d.appendChild(dessin);
    if (o.type !== 'disc' && o.type !== 'cartouche') {   // `but.icon.Full` ne met pas d'étiquette
      var l = document.createElement('span');
      l.className = 'fb-r-lbl';
      l.textContent = o.name || o.desc[0] || '';
      d.appendChild(l);
    }
    d.title = o.type === 'cartouche' ? titreCartouche(cartoucheDe(o.uid)) : (o.name || '');

    /*
     * `IconFileBox.click` : le contrôle de glissé court encore ⇒ c'était un
     * CLIC. Un disque ne fait RIEN, comme d'époque (la branche « disc »
     * d'`openFunctions.as` est commentée). Un contact, lui, suit la règle
     * qu'écrit `openFunctions.as` mot pour mot :
     *
     *     case "contact":
     *       if(obj.name.indexOf("@") < 0){
     *         if(obj.name.toLowerCase() == Lang.fv("help.name").toLowerCase()){
     *           _global.chatNow(obj.name);              ← GASPARD
     *         }else{
     *           _global.frutizInfMng.open(obj.name, _global.desktop);
     *         }
     *       }
     *
     * et `chatMng.open` renvoie Gaspard sur `uniqWinMng.open("help")` : son
     * icône n'ouvre donc pas une fiche, elle ouvre SA FENÊTRE.
     */
    d.addEventListener('click', function (ev) {
      if (Date.now() - dernierDepot < 250) { ev.stopPropagation(); return; }
      if (o.type === 'contact') {
        if (estGaspard(o.name || o.desc[0])) ouvrirGaspard();
        else ouvrirFiche(o.name || o.desc[0]);
      } else if (o.type === 'folder') ouvrirDossierBureau(o);
    });
    // `getFileContextMenu` : d'époque le clic droit offre de jeter le fichier.
    d.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      confirmer(T('bureau.retirerDuBureau', 'Retirer « {nom} » du bureau ?', { nom: o.name || o.desc[0] }),
        function () { retirerObjetBureau(o.uid); });
    });
    rendreAttrapable(d, {
      uid: o.uid, type: o.type, desc: o.desc, name: o.name,
    }, function () { return dessinObjet(o); });
    return d;
  }

  // `Lang.fv("help.name")` — le nom que `openFunctions.as` compare, en
  // minuscules, pour reconnaître Gaspard parmi les contacts.
  function estGaspard(nom) {
    return String(nom || '').split('@')[0].toLowerCase() === GS_MOTS.nom.toLowerCase();
  }

  /*
   * L'ICÔNE DE GASPARD DANS LA RANGÉE DU BUREAU.
   *
   * D'époque il n'y a qu'une liste d'icônes, et Gaspard y est un CONTACT :
   * `/ff/ls?uid=root` sert, entre l'inventaire et le carnet,
   *
   *     <e u="Gaspard" t="contact" s="10" d="0" a="0">Gaspard@frutiparc.com</e>
   *
   * et `but.Icon.display` remplace le dessin d'un contact par sa
   * FRUTIBOUILLE. Le portage montre les icônes fixes dans `#home-grid` : la
   * tuile de Gaspard y était, mais avec le point d'interrogation de la barre
   * du haut — un dessin de 15 × 14 en `#A2EB56`, vert clair sur vert clair.
   * On ne voyait rien. On lui rend sa bouille, celle que le serveur garde
   * pour lui.
   */
  function habillerIconeGaspard() {
    var t = $('#home-grid .home-tile[data-go="gaspard"]');
    var ico = t && t.querySelector('.ico');
    if (!ico || ico._gsHabille) return;
    ico._gsHabille = true;
    ico.textContent = '';
    ico.appendChild(dessinBouille(GS_BOUILLE));
  }

  /*
   * LES TUILES QUI S'ANIMENT. Trois des rubriques du bureau sont, d'époque,
   * des DOSSIERS de la rangée d'icônes, et leur dessin porte donc le clip que
   * `playAnimRollOver` fait jouer : la boîte aux lettres (`mail`), la boîte à
   * disques (`disccollector`) et le carnet de contacts (`mycontact`). Les
   * autres tuiles du portage sont des raccourcis (`linkScore`, `linkShop`…) ou
   * des formes nues (la corbeille, la liste noire) : rien à jouer.
   *
   * La tuile CENTRE son dessin dans une case de 64 × 44 (`.ico`, en flex),
   * quand l'explorateur, lui, le pose par l'origine du clip. Le cadre d'une
   * animation étant l'union des huit images, il déborde du dessin au repos —
   * vers le haut pour le drapeau qui se lève. Centré tel quel, le dessin
   * descendrait de la moitié de ce débord. Les MARGES NÉGATIVES le rendent :
   * la case mesure alors l'image au repos, exactement comme avant, et le
   * débord s'étale par-dessus sans rien pousser.
   */
  // « 0,60 de leur taille native » — la règle des dessins de fileIcon.swf sur
  // le bureau, celle que la feuille de style applique déjà aux autres tuiles.
  var TUILE_ECHELLE = 0.6;
  var TUILES_ANIMEES = { mail: 'mail', disques: 'disccollector', contacts: 'contact' };
  var TUILES_DEPOT = { disques: true, contacts: true, mail: true };

  function animerTuilesBureau(grille) {
    if (!grille) return;
    var man = cadresAnimes();
    for (var go in TUILES_ANIMEES) {
      if (!Object.prototype.hasOwnProperty.call(TUILES_ANIMEES, go)) continue;
      var jeu = TUILES_ANIMEES[go];
      var cadre = man.cadres[jeu], repos = man.repos[jeu];
      if (!cadre || !repos) continue;
      var tuile = grille.querySelector('.home-tile[data-go="' + go + '"]');
      var img = tuile && tuile.querySelector('.ico img');
      if (!img || img._anime) continue;
      img._anime = true;
      img.classList.add('ico-anim');
      img.src = fichierAnime(jeu, 1);
      var k = TUILE_ECHELLE;
      img.style.width = (cadre.w * k) + 'px';
      img.style.height = (cadre.h * k) + 'px';
      img.style.marginTop = (-(repos.y - cadre.y) * k) + 'px';
      img.style.marginBottom = (-(cadre.y + cadre.h - repos.y - repos.h) * k) + 'px';
      img.style.marginLeft = (-(repos.x - cadre.x) * k) + 'px';
      img.style.marginRight = (-(cadre.x + cadre.w - repos.x - repos.w) * k) + 'px';
      // « Mes disques » et « Mes contacts » sont, d'époque, des DOSSIERS de la
      // rangée : des `dropBox`. On y lâche un disque, un contact — et tenir une
      // icône au-dessus les ouvre en grand (`playAnimDragRollOver`).
      if (TUILES_DEPOT[go]) {
        tuile.setAttribute('data-depot', 'tuile');
        tuile.setAttribute('data-cle', go);
      }
      animerIcone(tuile, img, jeu);
    }
  }

  /*
   * L'ICÔNE « MES CARTOUCHES » — À L'ESSAI, pour les seuls comptes que le serveur
   * désigne (`MINI_FRUSION_POUR`, cf. `ouvrirEssaiMini`). Trois calques découpés à
   * la même toile (/frutiz/frusion/) : la console, la cartouche qui coulisse
   * dans sa fente, et l'écran allumé, avec son logo. Le script ne pose qu'une classe ;
   * tout le mouvement est en transitions CSS, donc fluide et réversible en
   * plein milieu. Un clic ouvre « Mes cartouches », encore sans cartouche.
   */
  var miniSid = '';                     // la session à qui le serveur l'a accordée
  function miniPermise() { return !!miniSid && miniSid === jetonSid(); }
  // Rien n'est monté avant cette réponse : ni l'icône, ni la console.
  function ouvrirEssaiMini(sid) {
    miniSid = sid;
    if (!miniPermise()) return;
    poserFrusion($('#home-grid'));
    var haut = $('#bureau-haut');
    if (haut && !mini.boite) haut.appendChild(batirMini());
  }

  // Survolée, ou tant que son dossier est OUVERT : cartouche enfoncée, écran allumé.
  var allumerIconeCartouches = function () {};
  function poserFrusion(grille) {
    if (!grille || !miniPermise() || grille.querySelector('[data-go="frusion"]')) return;
    var tuile = document.createElement('button');
    tuile.type = 'button';
    tuile.className = 'home-tile home-tile-bureau';
    tuile.setAttribute('data-go', 'frusion');
    tuile.setAttribute('data-depot', 'tuile');
    tuile.setAttribute('data-cle', 'cartouches');
    var d = '/frutiz/frusion/';
    tuile.innerHTML = '<span class="ico"><span class="fb-frusion">'
      + '<img src="' + d + 'console.webp?v=4" alt="">'
      + '<span class="fente"><img src="' + d + 'cartouche.webp?v=4" alt=""></span>'
      + '<img class="ecran" src="' + d + 'ecran.webp?v=4" alt="">'
      + '</span></span><span class="lbl"></span>';
    tuile.querySelector('.lbl').textContent = T('bureau.mesCartouches', 'Mes cartouches');
    var console_ = tuile.querySelector('.fb-frusion');
    var survol = false;
    allumerIconeCartouches = function () {
      console_.classList.toggle('allumee', survol || !!fenetres['ex-cartouches-panel']);
    };
    tuile.addEventListener('pointerenter', function () { survol = !glisseur.el; allumerIconeCartouches(); });
    tuile.addEventListener('pointerleave', function () { survol = false; allumerIconeCartouches(); });
    tuile.addEventListener('click', function () { ouvrirExplorateur('cartouches'); });
    grille.appendChild(tuile);
    allumerIconeCartouches();
  }

  var dernierDepot = 0;

  // LE MENU DU CLIC DROIT, le même partout : fond d'écran, dossiers, contacts.
  // `entrees` : [{ titre, faire }].
  function menuContextuel(x, y, entrees) {
    var vieux = document.querySelector('.fb-menu-bureau');
    if (vieux) vieux.remove();
    var m = document.createElement('div');
    m.className = 'fb-menu-bureau';
    entrees.forEach(function (e) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = e.titre;
      b.addEventListener('click', function () { m.remove(); e.faire(); });
      m.appendChild(b);
    });
    document.body.appendChild(m);
    // Près d'un bord, il reste tout entier à l'écran.
    m.style.left = Math.max(2, Math.min(x, window.innerWidth - m.offsetWidth - 4)) + 'px';
    m.style.top = Math.max(2, Math.min(y, window.innerHeight - m.offsetHeight - 4)) + 'px';
    // Un appui DANS le menu ne le ferme pas : il se refermait dès le
    // `pointerdown` sur « Nouveau dossier », et le bouton, retiré de la page
    // avant le relâcher, ne recevait jamais son clic — rien ne s'ouvrait.
    // Chaque bouton referme le menu lui-même.
    var fermer = function (ev) {
      if (ev && ev.target && m.contains(ev.target)) return;
      m.remove();
      document.removeEventListener('pointerdown', fermer, true);
    };
    setTimeout(function () { document.addEventListener('pointerdown', fermer, true); }, 0);
  }

  // `FPDesktop.getMenu` : le menu du fond d'écran. D'époque il tient la
  // déconnexion, le mode light, le repli de la barre et la recherche — tout
  // cela vit déjà ailleurs dans le portage. Ne reste ici que ce qui manquait :
  // créer un dossier, comme `explorer_new_folder` le fait dans une fenêtre.
  function menuDuBureau(x, y) {
    menuContextuel(x, y, [
      { titre: T('bureau.nouveauDossier', 'Nouveau dossier'), faire: function () {
        demanderNom(T('bureau.nomDossier', 'Nom du dossier ?'), T('bureau.nouveauDossier', 'Nouveau dossier'), function (nom) {
          var bureau = $('#bureau');
          var app = bureau.getBoundingClientRect();
          creerObjetBureau({ type: 'folder', desc: [], name: nom.slice(0, 40) }, 'root',
            rangerDansGrille({ x: Math.round(x - app.left - grilleMX() - GRILLE_PAS_X / 2),
              y: Math.round(y - app.top - GRILLE_MY - GRILLE_PAS / 2) }, 'root'));
        });
      } },
      // « Se déconnecter » : c'est ICI qu'elle vit d'époque, dans le menu du fond
      // d'écran — le bureau n'a pas de pied de page. On appuie sur le bouton du
      // tiroir mobile, qui reste la seule porte de sortie du light.
      { titre: T('bureau.seDeconnecter', 'Se déconnecter'), faire: function () {
        var q = $('#logout-btn');
        if (q) q.click();
      } },
    ]);
  }

  // Un dossier du bureau s'ouvre dans une fenêtre, comme
  // `_global.explorerMng.open(ico.uid)` le fait d'époque. Elle est bâtie à la
  // volée — même procédé que « Salons publics », qui n'a pas non plus de
  // panneau mobile à emprunter.
  //
  // C'est un explorateur comme « Mes disques » : la même barre de boutons (la
  // flèche pour remonter, l'étoile), et ses sous-dossiers s'ouvrent sur place.
  function ouvrirDossierBureau(o) {
    var cle = 'dossier:' + o.uid;
    if (!EXPLORATEURS[cle]) {
      var titre = o.name || T('bureau.dossier', 'Dossier');
      EXPLORATEURS[cle] = { panneau: '#fb-dossier-' + o.uid, uid: o.uid, titre: titre };
      $('#app').appendChild(panneauExplorateur(cle));
      RUBRIQUES[cle] = {
        panneau: EXPLORATEURS[cle].panneau, titre: titre, fruit: 'winExplorer',
        // Même gabarit (400 × 400 + contour) et même arrivée au milieu —
        // `explorer_new_folder` ne fait rien d'autre.
        l: 402, h: 402, min: minFenetre(100, 28 + 100), centre: true,
      };
      exEtats[cle] = { panneau: $(EXPLORATEURS[cle].panneau), uid: null, titre: titre };
    }
    ouvrirFenetre(cle);
    ouvrirDossier(cle, o.uid, EXPLORATEURS[cle].titre);
  }

  // Un dossier supprimé emporte sa fenêtre.
  function oublierDossierBureau(uid) {
    var cle = 'dossier:' + uid, conf = EXPLORATEURS[cle];
    if (!conf) return;
    var p = exEtats[cle].panneau;
    if (fenetres[p.id]) fermerFenetre(p.id);
    p.remove();
    delete exEtats[cle];
    delete EXPLORATEURS[cle];
    delete RUBRIQUES[cle];
  }

  // Ce que le bureau tient dans un dossier donné — le disque qui tourne dans
  // le lecteur en sort, comme partout ailleurs (`fileMng.frusionOn`).
  function objetsDuDossier(uid) {
    return objetsBureau.filter(function (o) {
      return (o.parent || 'root') === uid && !dansLeLecteur(o);
    });
  }

  // La case d'un disque ou d'un contact rangé dans un dossier jaune (un
  // sous-dossier passe par `caseDe`).
  function caseObjetBureau(o) {
    var c = caseExplorateur({
      classe: o.type === 'disc' ? 'ex-slot-disque' : o.type === 'cartouche' ? 'ex-slot-cartouche' : 'ex-slot-contact',
      dessin: dessinObjet(o),
      nom: o.type === 'disc' || o.type === 'cartouche' ? undefined : (o.name || o.desc[0] || ''),
      titre: o.type === 'cartouche' ? titreCartouche(cartoucheDe(o.uid)) : (o.name || ''),
      faire: o.type === 'contact' ? function () {
        if (Date.now() - dernierDepot < 250) return;
        ouvrirFiche(o.name || o.desc[0]);
      } : undefined,
    });
    c.classList.remove('inerte');
    rendreAttrapable(c, { uid: o.uid, type: o.type, desc: o.desc, name: o.name },
      function () { return dessinObjet(o); });
    return c;
  }

  // Redessiner le bureau ET les dossiers ouverts : un objet peut passer de
  // l'un à l'autre.
  function rafraichirBureau() {
    dessinerObjetsBureau();
    for (var cle in exEtats) if (explorateurJaune(cle)) redessinerJaune(cle);
  }

  // Ce que montrent ces fenêtres vient du bureau, sans rien demander au
  // serveur — sauf la liste des disques, gardée de la dernière lecture.
  function redessinerJaune(cle) {
    var e = exEtats[cle];
    if (!e || !e.uid || !$(EXPLORATEURS[cle].panneau)) return;
    if (e.uid !== 'disccollector') ouvrirDossier(cle, e.uid, e.titre, true);
    else if (e.entrees) dessinerDossier(cle, e.uid, e.entrees);
  }

  // Rendre une case d'explorateur ATTRAPABLE. Le clic simple reste possible :
  // c'est la distance parcourue qui décide, comme `IconFileBox.checkDrag`.
  function rendreAttrapable(el, info, dessine) {
    el.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      // Sans cela, tirer sur une icône déclenche la SÉLECTION du navigateur et
      // tout le bureau vire au bleu.
      ev.preventDefault();
      var x0 = ev.clientX, y0 = ev.clientY, parti = false;
      var bouge = function (e) {
        if (!parti) {
          var d = Math.sqrt(Math.pow(e.clientX - x0, 2) + Math.pow(e.clientY - y0, 2));
          if (d <= DIST_MIN_GLISSER) return;
          parti = true;
          el.style.visibility = 'hidden';     // `path._visible = false`
          glisseur.source = el;
          creerIconeGlissee(info, dessine(), e.clientX, e.clientY);
        }
        // `Key.isDown(17)` est lu AU DÉPÔT d'époque ; on retient donc l'état
        // de la touche à chaque pas, le dernier fait foi.
        glisseur.ctrl = !!(e.ctrlKey || e.metaKey);
        glisseur.el.style.left = e.clientX + 'px';
        glisseur.el.style.top = e.clientY + 'px';
      };
      /*
       * LE DÉSABONNEMENT DOIT PORTER LE MÊME DRAPEAU QUE L'ABONNEMENT.
       *
       * `pointerup` était écouté en CAPTURE (`true`) et retiré sans — deux
       * clés différentes pour le navigateur : le retrait ne retirait rien. Un
       * écouteur restait donc accroché au document à CHAQUE glissé, avec son
       * `parti` figé à vrai, et tous les anciens se réveillaient au relâchement
       * suivant : chacun faisait son `stopPropagation()` et appelait
       * `finirGlisser` à vide. De là l'impression, au bout de quelques gestes,
       * qu'« on ne peut plus rien lâcher ».
       */
      var lache = function (e) {
        document.removeEventListener('pointermove', bouge);
        document.removeEventListener('pointerup', lache, true);
        document.removeEventListener('pointercancel', lache, true);
        if (parti) {
          e.preventDefault(); e.stopPropagation();
          glisseur.ctrl = !!(e.ctrlKey || e.metaKey);
          finirGlisser(e.clientX, e.clientY);
        }
      };
      document.addEventListener('pointermove', bouge);
      document.addEventListener('pointerup', lache, true);
      // Un glissé que le navigateur interrompt (le doigt sort de l'écran, une
      // fenêtre passe devant) doit rendre l'icône, pas la laisser invisible.
      document.addEventListener('pointercancel', lache, true);
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LE LECTEUR FRUSION (`_global.Frusion`, DoInitAction 0x990e0)

     Le clip `frusion` (#324) n'est pas un décor : c'est une MACHINE. Son
     bytecode donne toute la mécanique, au chiffre près.

         init :  width = 116, margin = 16, slot._y = 71
                 flOpen = flDisc = flRotating = flRunning = false
                 slot.dropBox = this
                 dragListener.addListener("disc", {startMethod:
                     "onStartDragDisc", stopMethod: "onEndDragDisc"})

         openSlot  : moveSlot vers 140      closeSlot : moveSlot vers 71
         moveSlot(y) :
             r = 0,8 ^ tmod
             slot._y = slot._y × r + y × (1 − r)      ← approche exponentielle
             fondSlot._y = slot._y
             si arrondi(slot._y) == arrondi(y) :
                 slot._y = y ; on arrête
                 si y == 71 et flDisc : runDisc()      ← le disque démarre
         rotateDisc(sens) :
             d.speed += tmod × sens ; d._rotation −= d.speed
             si sens > 0 et speed > 140 : on arrête, et la jaquette JOUE son
                 animation de rotation (les anneaux flous du rendu d'époque)
             si sens < 0 et speed < 0   : on arrête, flRotating = false,
                 et `this[discDestiny]()` — c'est ainsi que l'éjection enchaîne

         onStartDragDisc : si !flDisc et !flOpen → openSlot()
         onEndDragDisc   : si !flDisc et flOpen  → closeSlot()
         onDrop(o) : si o.type == "disc" et !flDisc et flOpen :
             flDisc = true ; le disque s'attache au tiroir (fileIconFull) ;
             closeSlot() ; frusionMng.launchDisc(uid) ; fileMng.frusionOn(info)
         pushEject : frusionMng.eject()  → le jeu se ferme, puis
                     stopDisc("releaseDisc")
         releaseDisc : fileMng.frusionOff() ; openSlot() ; le disque devient
                     CLIQUABLE → takeDisc() le rend au curseur
         pushReset : frusionMng.reset() — le jeu redémarre

     Les deux boutons ronds sont des DefineButton2 du clip : #317 à gauche
     appelle `pushReset`, #313 à droite `pushEject` (lu dans leurs actions).

     La GÉOMÉTRIE vient du clip et du relevé 1:1 (scratchpad/fr-*.png) :
     le clip fait 119 × 77,5 et son origine tombe à x 117,5 dans la boîte ;
     le tiroir est posé à (−58, 71), donc à x 59,5 dans la boîte, et descend
     de 69 px ; le disque, lui, fait 63 px et son centre se pose 32,25 px
     AU-DESSUS de l'origine du tiroir — c'est-à-dire au ras du haut de la
     cuve, dont l'ouverture ne laisse voir que sa moitié basse. */
  var FR_L = 119, FR_H = 77.5;          // le cadre du clip
  var FR_X0 = 117.5;                    // l'origine du clip dans la boîte
  var FR_SLOT_X = FR_X0 - 58;           // 59,5 — l'axe du tiroir
  var FR_FERME = 71, FR_OUVERT = 140;   // slot._y, fermé et ouvert
  var FR_DISQUE = 63;                   // la jaquette, à l'échelle 1
  var FR_DISQUE_DY = -32.25;            // son centre, sous l'origine du tiroir
  var FR_VMAX = 140;                    // rotateDisc : au-delà, la jaquette file

  var frusion = {
    boite: null, tiroirs: null, disqueEl: null, cible: null,
    y: FR_FERME, cibleY: FR_FERME, ouvert: false,
    disque: null, vitesse: 0, sens: 0, destin: null, anim: null, dernier: 0,
    // `jeu` : l'onglet du portage. `jeuFlash` : la fenêtre de Ruffle, pour
    // les trois disques qui n'ont pas de portage.
    jeu: null, jeuFlash: null,
  };

  function couche(nom) {
    var d = document.createElement('div');
    d.className = 'fr-couche fr-' + nom;
    return d;
  }

  function batirFrusion() {
    var b = document.createElement('div');
    b.id = 'frusion-boite';
    b.appendChild(couche('arriere'));
    // Le berceau et le tiroir descendent ENSEMBLE (`fondSlot._y = slot._y`),
    // mais de part et d'autre de la plaque du milieu : deux enveloppes.
    var mFond = document.createElement('div');
    mFond.className = 'fr-mobile fr-m-fond';
    mFond.appendChild(couche('fondslot'));
    b.appendChild(mFond);
    b.appendChild(couche('milieu'));
    var mSlot = document.createElement('div');
    mSlot.className = 'fr-mobile fr-m-slot';
    mSlot.appendChild(couche('slot'));
    // Le disque vit DANS le tiroir : il descend avec lui, et la façade ne
    // laisse voir que ce qui passe par la cuve.
    var disque = document.createElement('div');
    disque.className = 'fr-disque';
    // `releaseDisc` pose `slot.disc.onPress = takeDisc` : une fois rendu, le
    // disque se reprend d'un clic — et repart au bout du curseur.
    disque.addEventListener('pointerdown', function (ev) {
      if (!disque.classList.contains('reprenable')) return;
      ev.preventDefault();
      frusion.takeDisc(ev);
    });
    mSlot.appendChild(disque);
    // La zone de dépôt : `slot.dropBox = this`, c'est le TIROIR qu'on vise.
    //
    // Elle est posée SUR LA CONSOLE, pas dans le tiroir. Ses 71 px de haut de
    // page DISENT DÉJÀ le tiroir sorti — c'est la place qu'il occupe une fois
    // descendu. Rangée parmi les pièces mobiles, elle recevait EN PLUS leur
    // translation de 69 et se retrouvait à 140, sous le tiroir, dans le vide :
    // le disque tombait à côté à chaque fois. (Le banc d'essai visait la cible
    // par son propre rectangle — il ne pouvait pas voir la faute.)
    //
    // Et elle passe AVANT le tiroir : le disque rendu, lui, se reprend d'un
    // clic (`slot.disc.onPress = takeDisc`) et doit donc rester au-dessus.
    var cible = document.createElement('div');
    cible.className = 'fr-cible';
    cible.setAttribute('data-depot', 'frusion');
    b.appendChild(cible);
    b.appendChild(mSlot);
    b.appendChild(couche('avant'));
    var casque = document.createElement('button');
    casque.type = 'button';
    casque.className = 'fr-but fr-casque';
    casque.title = T('bureau.redemarrerJeu', 'Redémarrer le jeu');
    casque.addEventListener('click', function () { frusion.pushReset(); });
    var eject = document.createElement('button');
    eject.type = 'button';
    eject.className = 'fr-but fr-eject';
    eject.title = T('bureau.ejecterDisque', 'Éjecter le disque');
    eject.addEventListener('click', function () { frusion.pushEject(); });
    b.appendChild(casque);
    b.appendChild(eject);

    frusion.boite = b;
    frusion.tiroirs = [mFond, mSlot];
    frusion.disqueEl = disque;
    frusion.cible = cible;
    frusion.poser();
    // Le lecteur s'abonne au glisser des DISQUES, comme d'époque.
    ecouterGlisser('disc', {
      debut: function () { frusion.onStartDragDisc(); },
      fin: function () { frusion.onEndDragDisc(); },
    });
    return b;
  }

  frusion.poser = function () {
    var d = this.y - FR_FERME;
    for (var i = 0; i < this.tiroirs.length; i++) {
      this.tiroirs[i].style.transform = 'translateY(' + d.toFixed(2) + 'px)';
    }
  };

  // `AnimList` bat toutes les 25 ms ; `tmod` mesure le temps réellement passé
  // en multiples de ce battement. Une boucle d'animation du navigateur donne
  // la même chose, sans minuterie.
  frusion.battre = function () {
    var self = this;
    if (this.anim) return;
    this.dernier = 0;
    var pas = function (t) {
      self.anim = null;
      var tmod = self.dernier ? Math.min(4, (t - self.dernier) / 25) : 1;
      self.dernier = t;
      var encore = false;
      if (self.y !== self.cibleY) { self.moveSlot(self.cibleY, tmod); encore = true; }
      if (self.sens) { self.rotateDisc(self.sens, tmod); encore = true; }
      // LE DISQUE NE S'ARRÊTE PAS UNE FOIS LANCÉ. `rotateDisc` met `sens` à
      // zéro quand la vitesse atteint 140 — d'époque, c'est là que la JAQUETTE
      // prend le relais et joue son animation de rotation. Ici il n'y avait
      // rien derrière : la boucle s'arrêtait et le disque restait FIGÉ sur son
      // dernier angle. Il continue donc de tourner à cette vitesse-là, ce qui
      // est le même mouvement, sans dessin supplémentaire.
      else if (self.file) { self.tournerAVide(tmod); encore = true; }
      if (encore) self.anim = requestAnimationFrame(pas);
    };
    this.anim = requestAnimationFrame(pas);
  };

  frusion.moveSlot = function (y, tmod) {
    var r = Math.pow(0.8, tmod);
    this.y = this.y * r + y * (1 - r);
    if (Math.round(this.y) === Math.round(y)) {
      this.y = y;
      // « si y == 71 et flDisc : runDisc() » — le tiroir refermé sur un
      // disque, la machine le lance.
      if (y === FR_FERME && this.disque) this.runDisc();
    }
    this.poser();
  };

  frusion.openSlot = function () {
    this.cibleY = FR_OUVERT; this.ouvert = true;
    this.boite.classList.add('fr-ouvert');
    this.battre();
  };
  frusion.closeSlot = function () {
    this.cibleY = FR_FERME; this.ouvert = false;
    this.boite.classList.remove('fr-ouvert');
    this.battre();
  };

  frusion.runDisc = function () { this.sens = 1; this.battre(); };
  frusion.stopDisc = function (destin) {
    this.destin = destin || null;
    this.sens = -2;
    this.battre();
  };
  frusion.rotateDisc = function (sens, tmod) {
    this.vitesse += tmod * sens;
    this.rotation = (this.rotation || 0) - this.vitesse;
    if (this.disqueEl) this.disqueEl.style.transform = 'rotate(' + this.rotation.toFixed(1) + 'deg)';
    if (sens > 0 && this.vitesse > FR_VMAX) {
      // D'époque le clip s'arrête là et la JAQUETTE joue son animation de
      // rotation — les anneaux flous du rendu 1:1. Ici, c'est le disque qui
      // continue de tourner à cette vitesse-là : le même flou, sans dessin
      // supplémentaire.
      this.vitesse = FR_VMAX;
      this.file = true;                 // il file — et il continue de filer
      if (this.disqueEl) this.disqueEl.classList.add('file');
      this.sens = 0;
    }
    if (sens < 0 && this.vitesse < 0) {
      this.sens = 0;
      this.vitesse = 0;
      this.file = false;
      if (this.disqueEl) this.disqueEl.classList.remove('file');
      var d = this.destin;
      this.destin = null;
      if (d && this[d]) this[d]();
    }
  };

  // La rotation d'entretien, à vitesse constante : celle que la jaquette
  // d'époque jouait toute seule une fois le disque lancé.
  frusion.tournerAVide = function (tmod) {
    // Le modulo replie l'angle dans un tour à chaque image. D'époque le
    // bytecode écrit `d._rotation -= d.speed` sans borne, mais `_rotation`
    // est une propriété de Flash, que le lecteur ramène lui-même entre -180
    // et 180 : c'est le même mouvement. Une transformation CSS, elle,
    // accepterait un angle qui enfle sans fin — des millions de degrés au
    // bout d'une partie, et la précision du dixième finirait par y passer.
    this.rotation = ((this.rotation || 0) - FR_VMAX * tmod) % 360;
    if (this.disqueEl) this.disqueEl.style.transform = 'rotate(' + this.rotation.toFixed(1) + 'deg)';
  };

  /*
   * UNE SEULE CONSOLE À LA FOIS. Tant qu'un jeu occupe l'une, l'autre ne se montre pas et ne prend
   * rien : il faut d'abord fermer le jeu en cours. Un dépôt qui passerait outre est refusé, sans
   * rien dire — le disque ou la cartouche retourne d'où il vient.
   *   · la Frusion est occupée dès qu'un disque est dedans ;
   *   · la Mini-Frusion, dès qu'une cartouche y est engagée (pas celle, éjectée, qui dépasse et
   *     attend qu'on la reprenne).
   */
  function frusionOccupee() { return !!frusion.disque; }
  function miniOccupee() { return !!mini.cartouche && !mini.ejectee; }

  frusion.onStartDragDisc = function () { if (!this.disque && !this.ouvert && !miniOccupee()) this.openSlot(); };
  frusion.onEndDragDisc = function () { if (!this.disque && this.ouvert) this.closeSlot(); };

  // Quand elle revient de derrière la mini-Frusion, un geste vif lâche le disque
  // avant qu'elle soit redescendue : on vise sa place D'ARRIVÉE.
  frusion.vise = function (x, y) {
    var b = this.boite, c = this.cible, p = b && b.offsetParent && b.offsetParent.getBoundingClientRect();
    if (!p || !this.ouvert || this.disque || miniOccupee()) return false;
    var g = p.left + b.offsetLeft + c.offsetLeft, h = p.top + b.offsetTop + c.offsetTop;
    return x >= g && x <= g + c.offsetWidth && y >= h && y <= h + c.offsetHeight;
  };

  // `onDrop` : le disque entre, le tiroir se referme, et le jeu se lance.
  frusion.deposer = function (info) {
    if (!info || info.type !== 'disc' || this.disque || !this.ouvert || miniOccupee()) return false;
    this.disque = info;
    mini.devant = false;
    this.disqueEl.textContent = '';
    this.disqueEl.appendChild(dessinDisque(info.desc[0], info.desc[1]));
    this.disqueEl.classList.add('plein');
    this.disqueEl.classList.remove('file');
    this.file = false;
    this.rotation = 0;
    this.vitesse = 0;
    this.closeSlot();
    this.lancer(info);
    rafraichirDisques();
    return true;
  };

  // `frusionMng.launchDisc` + `FPSlotList.addSlot(slot, true)` : le jeu ne
  // s'ouvre pas en fenêtre flottante, il prend l'espace de travail et se
  // donne un ONGLET à côté de « Bureau ».
  frusion.lancer = function (info) {
    if (miniOccupee()) return;                 // une cartouche joue : rien ne se lance ici
    var tab = JEUX_LIGHT[String(info.desc[1] || '').toLowerCase()];
    this.jeu = null;
    this.jeuFlash = null;
    // Un jeu déporté par un disque précédent n'a plus rien à voir avec
    // celui-ci : sa fenêtre est déjà partie avec l'éjection.
    this.jeuDeporte = null;
    // UN DISQUE RESTÉ EN FLASH (il n'y en a plus) : pas d'onglet, une FENÊTRE
    // À PART (game-popup.html + Ruffle) — celle que la Frusion d'époque
    // ouvrait déjà pour eux depuis `ruffle.html`.
    if (!tab) {
      var f = jeuFlashDe(info.desc[1] || '');
      if (f && window.JeuxFlash) { this.jeuFlash = f; window.JeuxFlash.ouvrir(f); }
      return;
    }
    if (!window.activateTab) return;
    // UN REBOOT EST PRÉVU : la fenêtre rouge d'abord. « Annuler » rend le
    // disque ; et si on l'a éjecté entre-temps, « Jouer » ne lance rien.
    var self = this;
    if (window.avertirReboot && window.avertirReboot(tab, function () {
      if (self.disque === info && self.sens >= 0) self.lancer(info);
    }, function () { self.rendreRefuse(info); })) return;
    this.jeu = tab;
    window.activateTab(tab);
    mettreJeuEnOnglet(tab);
  };

  // Le disque refusé ressort — une fois le tiroir refermé dessus : l'éjecter en
  // pleine course, c'est la machine qui le relancerait en arrivant (`moveSlot`).
  frusion.rendreRefuse = function (info) {
    var self = this;
    if (self.disque !== info || self.jeu || self.sens < 0) return;
    if (self.y !== FR_FERME) { setTimeout(function () { self.rendreRefuse(info); }, 60); return; }
    self.pushEject();
  };

  frusion.pushEject = function () {
    if (!this.disque || this.sens < 0) return;
    // `frusionMng.eject()` demande au jeu de se fermer ; quand il a rendu la
    // main, la machine ralentit le disque et le rend.
    if (this.jeu) {
      var rub = RUBRIQUES[this.jeu];
      var panneau = rub && $(rub.panneau);
      if (panneau && fenetres[panneau.id]) fermerFenetre(panneau.id);
      this.jeu = null;
    }
    // Un jeu Flash n'a pas d'onglet à fermer : c'est sa fenêtre qui s'en va.
    if (this.jeuFlash) {
      if (window.JeuxFlash) window.JeuxFlash.fermer();
      this.jeuFlash = null;
    }
    // Un jeu DÉPORTÉ non plus : il est parti dans une fenêtre de navigateur,
    // et éjecter son disque doit la refermer comme elle refermerait l'onglet.
    if (this.jeuDeporte) {
      if (window.JeuxPortes) window.JeuxPortes.refermer();
      this.jeuDeporte = null;
    }
    this.stopDisc('releaseDisc');
  };

  frusion.pushReset = function () {
    // `frusionMng.reset()` vaut pour les deux : l'onglet du portage comme la
    // fenêtre de Ruffle.
    if (this.disque && !this.jeu && this.jeuFlash) {
      var f = this.jeuFlash;
      if (window.JeuxFlash) { window.JeuxFlash.fermer(); window.JeuxFlash.ouvrir(f); }
      return;
    }
    // Un jeu déporté redémarre dans SA fenêtre : on la recharge, comme on
    // rouvre celle de Ruffle.
    if (this.disque && !this.jeu && this.jeuDeporte) {
      var d = this.jeuDeporte;
      var rd = RUBRIQUES[d];
      if (window.JeuxPortes) {
        window.JeuxPortes.refermer();
        window.JeuxPortes.deporter(d, rd && rd.l, rd && rd.h);
      }
      return;
    }
    if (!this.disque || !this.jeu) return;
    // `frusionMng.reset()` : le jeu redémarre. Le portage n'a pas le canal du
    // Frusion Server — on refait ce qu'il fait de visible : on referme le jeu
    // et on le relance sur le même disque.
    var jeu = this.jeu;
    var rub = RUBRIQUES[jeu];
    var panneau = rub && $(rub.panneau);
    /*
     * REDÉMARRER N'EST PAS ÉJECTER — et c'est tout le sens des deux boutons.
     *
     * `fermerFenetre` rend le disque dès qu'elle reconnaît la fenêtre du jeu
     * en cours (« fermer le jeu, c'est éjecter » : d'époque, c'est
     * `FrusionSlot.onReadyToClose` qui prévient le lecteur). Le remise à zéro
     * passait par là : le tiroir s'ouvrait, le disque ressortait, et le jeu se
     * relançait 80 ms plus tard sur une console vide. On retire donc le jeu au
     * lecteur AVANT de fermer sa fenêtre — la fermeture ne le reconnaît plus,
     * le disque reste dedans, et `lancer` le repose.
     */
    this.jeu = null;
    if (panneau && fenetres[panneau.id]) fermerFenetre(panneau.id);
    var self = this;
    setTimeout(function () { self.lancer(self.disque); }, 80);
  };

  // `releaseDisc` : le tiroir ressort et le disque, posé dedans, redevient
  // attrapable — un clic dessus le remet au bout du curseur (`takeDisc`).
  frusion.releaseDisc = function () {
    // Il ne rentre dans son dossier qu'une fois reposé (cf. `dansLeLecteur`).
    this.openSlot();
    this.disqueEl.classList.add('reprenable');
    mini.devant = false;
    mini.suivre();
  };

  frusion.takeDisc = function (ev) {
    if (!this.disque) return;
    var info = this.disque;
    // `iconInfo.comeFromFrusion = true` : le disque revient du lecteur.
    info = Object.assign({}, info, { comeFromFrusion: true });
    glisseur.source = null;
    creerIconeGlissee(info, dessinDisque(info.desc[0], info.desc[1]), ev.clientX, ev.clientY);
    // Le tiroir se vide APRÈS : les dossiers se relisent en le sachant tenu.
    this.removeDisc();
    var bouge = function (e) {
      if (!glisseur.el) return;
      glisseur.el.style.left = e.clientX + 'px';
      glisseur.el.style.top = e.clientY + 'px';
    };
    var lache = function (e) {
      document.removeEventListener('pointermove', bouge);
      document.removeEventListener('pointerup', lache, true);
      finirGlisser(e.clientX, e.clientY);
    };
    document.addEventListener('pointermove', bouge);
    document.addEventListener('pointerup', lache, true);
  };

  frusion.removeDisc = function () {
    this.disque = null;
    this.disqueEl.textContent = '';
    this.disqueEl.classList.remove('plein', 'file', 'reprenable');
    rafraichirDisques();
  };

  // Le disque revient dans le tiroir OUVERT, tel qu'il y était après
  // l'éjection : attrapable à nouveau. C'est le
  // geste manqué (`takeDisc` sans dépôt) qui l'y ramène.
  frusion.reprendre = function (info) {
    if (!info || info.type !== 'disc' || this.disque) return;
    this.disque = info;
    this.disqueEl.textContent = '';
    this.disqueEl.appendChild(dessinDisque(info.desc[0], info.desc[1]));
    this.disqueEl.classList.add('plein', 'reprenable');
    this.disqueEl.classList.remove('file');
    this.file = false;
    if (!this.ouvert) this.openSlot();
    rafraichirDisques();
  };

  /* ══ LA MINI-FRUSION (à l'essai) ═══════════════════════════════════════════
     Le lecteur des cartouches. Elle PREND LA PLACE de la grande Frusion, en haut
     à droite : dès qu'on attrape une cartouche, la Frusion remonte hors de
     l'écran et elle descend, assez bas pour qu'on lui présente la cartouche par
     le haut. La cartouche avalée, elle remonte se caler — son haut dépasse, et
     les deux font les 77 px de la Frusion — l'écran s'allume et le jeu part.
     Un clic sur l'écran ou la cartouche ferme le jeu : elle redescend et la cartouche ressort à moitié. */
  var mini = { boite: null, fente: null, cartouche: null, jeu: null, ejectee: false, tour: 0,
    glisse: null, devant: false };        // ce qu'on tient ('disc', 'cartouche') ; la dernière console servie
  /* L'ANIMATION DE DÉMARRAGE D'ÉPOQUE (`animfrusion.swf`), à 25 images par
     seconde sur une planche de 12 colonnes : les trois fruits tournent et
     fusionnent dans un éclair. La fin est à nous, sur le fond vert de l'icône :
     « Mini » s'abat, « Frusion » s'ouvre depuis un trait de lumière, un reflet
     passe sur les deux. L'écran de repos (`mini.reposer`) prend la suite. */
  var DEMARRAGE = { l: 192, h: 125, col: 12, debut: 1, fin: 88, img: 40, planche: null, pieces: null };
  function chargerDemarrage() {
    if (DEMARRAGE.planche) return;
    DEMARRAGE.planche = new Image();
    DEMARRAGE.planche.src = '/frutiz/frusion/demarrage.webp?v=6';
    // Le même logo en cinq pièces empilées : fond, trois fruits, les mots.
    DEMARRAGE.pieces = new Image();
    DEMARRAGE.pieces.src = '/frutiz/frusion/repos.webp?v=2';
  }

  // Au-dessus de la console ; enfoncée (le haut dépasse, comme sur l'icône du
  // bureau) ; éjectée (elle remonte nettement, à reprendre).
  var MINI_HAUT = 'translateY(0)', MINI_FOND = 'translateY(75.3%)', MINI_MOITIE = 'translateY(36%)';

  /*
   * LES BOUTONS S'ENFONCENT — les quatre touches de la croix, les deux fruits
   * et les gâchettes. Seuls les deux fruits commandent quelque chose : ils
   * changent l'image de l'écran de repos. Le reste, c'est pour le plaisir. Il faut
   * pour cela le dessin DANS la page : il y remplace son image, qui reste si la
   * lecture échoue.
   */
  function brancherBoutonsMini(b) {
    var image = b.querySelector('.mf-console');
    fetch(image.getAttribute('src')).then(function (r) { return r.ok ? r.text() : ''; }).then(function (texte) {
      var svg = texte && new DOMParser().parseFromString(texte, 'image/svg+xml').documentElement;
      if (!svg || svg.nodeName !== 'svg') return;
      svg.setAttribute('class', 'mf-console');
      image.replaceWith(document.importNode(svg, true));
    }).catch(function () { /* l'image reste */ });
    // Le jeu garde le clavier : appuyer ici ne lui prend pas la main.
    b.addEventListener('mousedown', function (ev) {
      if (ev.target.closest('[data-zone]')) ev.preventDefault();
    });
    b.addEventListener('pointerdown', function (ev) {
      var zone = ev.button === 0 && ev.target.closest('[data-zone]');
      if (!zone) return;
      var bouton = b.querySelector('[data-b="' + zone.getAttribute('data-zone') + '"]');
      var t0 = Date.now();
      bouton.classList.add('enfonce');
      // Les deux fruits changent l'image de l'écran de repos (`mini.basculer`).
      if (bouton.getAttribute('data-b') === 'orange' || bouton.getAttribute('data-b') === 'fraise') mini.basculer();
      var lacher = function (e) {
        if (e.pointerId !== ev.pointerId) return;
        document.removeEventListener('pointerup', lacher, true);
        document.removeEventListener('pointercancel', lacher, true);
        // Un clic très bref se voit quand même.
        setTimeout(function () { bouton.classList.remove('enfonce'); }, Math.max(0, 110 - (Date.now() - t0)));
      };
      document.addEventListener('pointerup', lacher, true);
      document.addEventListener('pointercancel', lacher, true);
    });
  }

  function batirMini() {
    var b = document.createElement('div');
    b.id = 'mini-frusion';
    b.innerHTML = '<span class="mf-fente"></span>'
      + '<img class="mf-console" src="/frutiz/frusion/mini.svg?v=8" alt="">'
      + '<span class="mf-ecran"></span><span class="mf-verre"></span>'
      + '<svg class="mf-fleche" viewBox="0 0 30 25"><path d="M12.5 1.5h5q3 0 3 3v5h4.5q4.5 0 1.5 3.5l-8.5 9q-3 3-6 0l-8.5-9q-3-3.5 1.5-3.5h4.5v-5q0-3 3-3z" fill="#fff" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>';
    mini.boite = b;
    mini.fente = b.querySelector('.mf-fente');
    // Un clic sur l'ÉCRAN ou sur la CARTOUCHE éjecte (la coque, non) : le jeu se ferme, la cartouche ressort à moitié.
    brancherBoutonsMini(b);
    var ejecte = function (el) { return !!el.closest('.mf-ecran, .mf-verre, .mf-cartouche'); };
    b.addEventListener('pointerover', function (ev) {
      b.title = (mini.jeu || mini.avalee) && ejecte(ev.target) ? T('bureau.ejecterMini', 'Éjecter la cartouche') : '';
    });
    b.addEventListener('click', function (ev) {
      if (!ejecte(ev.target)) return;
      if (mini.avalee && !mini.jeu) return mini.rendre();       // aucun jeu lancé, rien à fermer
      var rub = mini.jeu && RUBRIQUES[mini.jeu], p = rub && $(rub.panneau);
      if (p && fenetres[p.id]) fermerFenetre(p.id);
    });
    ecouterGlisser('cartouche', {
      debut: function () { mini.glisse = 'cartouche'; mini.suivre(); chargerDemarrage(); },
      fin: function () { mini.glisse = null; mini.suivre(); },
    });
    ecouterGlisser('disc', {
      debut: function () { mini.glisse = 'disc'; mini.suivre(); },
      fin: function () { mini.glisse = null; mini.suivre(); },
    });
    return b;
  }

  function attendre(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function animer(el, images, duree, courbe) {
    var a = el.animate(images, { duration: duree, easing: courbe || 'ease-in-out', fill: 'forwards' });
    // Une animation coupée (l'élément retiré) ne doit pas bloquer la suite.
    return Promise.race([a.finished.catch(function () {}), attendre(duree + 150)]);
  }

  // On vise sa place D'ARRIVÉE, un peu élargie : un geste vif lâche la cartouche
  // avant qu'elle ait fini d'entrer. (`offset…` ignore le glissement en cours.)
  mini.vise = function (x, y) {
    var b = this.boite, p = b && b.offsetParent && b.offsetParent.getBoundingClientRect();
    if (!p || frusionOccupee()) return false;
    // Vers le haut, la hauteur d'une cartouche : on la présente au-dessus de la fente.
    var g = p.left + b.offsetLeft, h = p.top + b.offsetTop, m = 14;
    return x >= g - m && x <= g + b.offsetWidth + m && y >= h - 45 && y <= h + b.offsetHeight + m;
  };

  // LAQUELLE DES DEUX CONSOLES est en haut : celle de ce qu'on tient, sinon
  // celle du jeu à l'écran, sinon la dernière servie — pleine, évidemment.
  mini.suivre = function () {
    if (!this.boite) return;
    var s = slotDe(slotActif);
    var joue = function (jeu) {
      var rub = jeu && RUBRIQUES[jeu];
      return !!(rub && s && rub.panneau === '#' + s.panneau);
    };
    if (joue(this.jeu)) this.devant = true;
    else if (joue(frusion.jeu)) this.devant = false;
    // Un disque tourne dans la Frusion : la mini reste cachée, même pour une cartouche qu'on tient.
    // Une cartouche est engagée ici : la mini reste devant, même pour un disque qu'on tient.
    var montree = frusionOccupee() ? false
      : miniOccupee() ? true
      : this.glisse ? this.glisse === 'cartouche'
      : !!this.cartouche && (this.devant || !frusion.disque);
    this.boite.classList.toggle('sortie', montree);
    // La flèche : pas pour la cartouche éjectée, qu'on reprend pour la ranger.
    this.boite.classList.toggle('attend', this.glisse === 'cartouche' && !this.cartouche);
    this.boite.classList.toggle('basse', this.glisse === 'cartouche' || !!this.cartouche && !this.avalee);
    document.body.classList.toggle('mf-en-haut', montree);
  };

  mini.deposer = function (info, x, y) {
    // Une seule à la fois ; celle qui dépasse, elle, peut être renfoncée.
    if (!info || info.type !== 'cartouche' || frusionOccupee()) return false;
    var self = this, k = cartoucheDe(info.uid);
    if (!k || (this.cartouche && !(this.ejectee && k === this.cartouche))) return false;
    var tour = ++this.tour;
    this.cartouche = k;
    this.ejectee = false;
    this.avalee = false;
    this.devant = true;
    this.suivre();
    this.boite.querySelector('.mf-ecran').innerHTML = '<canvas width="192" height="125"></canvas>';
    // L'écran de repos repart du logo ; la jaquette de la cartouche se charge.
    this.jaquette = false;
    this.auRepos = 0;
    this.imageJaquette = new Image();
    this.imageJaquette.src = '/frutiz/cartouches/' + k.jeu + '-ecran.webp?v=4';
    this.fente.textContent = '';
    var piece = document.createElement('span');
    piece.className = 'mf-cartouche';
    piece.appendChild(dessinCartouche(k));
    this.fente.appendChild(piece);
    // Du point où on l'a lâchée jusqu'au-dessus de la fente. En vol elle
    // passe DEVANT la console ; elle n'est derrière que pour descendre.
    piece.style.transform = 'none';
    var r = piece.getBoundingClientRect();
    piece.style.transform = '';
    this.fente.classList.add('en-vol');
    animer(piece, [
      { transform: 'translate(' + (x - r.left - r.width / 2) + 'px,' + (y - r.top - r.height / 2) + 'px) scale(' + (63 / r.width) + ')' },
      { transform: 'translate(0,0) scale(1)' },
    ], 280).then(function () {
      self.fente.classList.remove('en-vol');
      return animer(piece, [{ transform: MINI_HAUT }, { transform: MINI_FOND }], 480, 'cubic-bezier(.5, 0, .3, 1)');
    }).then(function () {
      if (self.tour !== tour) return;
      self.boite.classList.add('allumee');
      self.avalee = true;                     // elle remonte se caler
      self.suivre();
      // Le jeu part AUSSITÔT ; l'écran de la console joue sa séquence à côté.
      self.lancer();
      attendre(450).then(function () { self.demarrer(tour); });
    });
    rafraichirBureau();                       // elle quitte l'endroit d'où elle vient
    return true;
  };

  mini.demarrer = function (tour) {
    var self = this, d = DEMARRAGE, p = d.planche;
    var ctx = this.boite.querySelector('canvas').getContext('2d');
    var t0 = performance.now();
    (function dessine() {
      if (self.tour !== tour) return;
      var n = Math.min(d.fin, d.debut + Math.floor((performance.now() - t0) / d.img));
      var prete = p && p.complete && p.naturalWidth;
      if (prete) ctx.drawImage(p, (n % d.col) * d.l, Math.floor(n / d.col) * d.h, d.l, d.h, 0, 0, d.l, d.h);
      // Un onglet caché suspend la boucle : elle reprend, à l'heure, au retour.
      if (n < d.fin || !prete) requestAnimationFrame(dessine);
      else self.reposer(tour, ctx);
    })();
  };

  /*
   * L'ÉCRAN DE REPOS, tant que la cartouche est en place : une lueur se
   * promène sur le fond, des bulles montent, et de temps en temps un reflet
   * passe sur les fruits, puis sur les mots. Le logo, lui, ne bouge pas. Tout part de zéro, à l'image
   * exacte où le démarrage s'arrête. À 25 images par seconde, sur une toile de
   * 192 × 125 : rien que le jeu ne sente — et rien du tout pour qui demande
   * moins de mouvement.
   */
  mini.reposer = function (tour, ctx) {
    var self = this, d = DEMARRAGE, L = d.l, H = d.h;
    var calme = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var toile = function () {
      var c = document.createElement('canvas');
      c.width = L; c.height = H;
      return c;
    };
    var calque = toile(), cc = calque.getContext('2d');
    // La seconde image, le temps d'un fondu.
    var autre = toile(), ca = autre.getContext('2d');
    var bulles = [];
    for (var i = 0; i < 11; i++) {
      bulles.push({ x: (i * 73 + 14) % L, r: 1.8 + (i * 5 % 4) * .9, v: 9 + (i * 7 % 5) * 2.6, d: i * 1.3 });
    }
    var t0 = performance.now(), vu = -1, dose = 0, avant = t0;
    /*
     * DEUX IMAGES, que les deux fruits échangent (`mini.basculer`) : le logo de
     * la console, puis la JAQUETTE de la cartouche — l'illustration de la face
     * de sa boîte en boutique. Même lueur, mêmes bulles, même reflet ; seules
     * les teintes suivent le fond. Une image = des pièces empilées, le fond
     * en tête.
     */
    var VUES = {
      logo: { img: function () { return d.pieces; }, pieces: [1, 2, 3, 4], lueur: '190,255,90', bulle: '#C6F58A',
        reflets: [{ pieces: [1, 2, 3], de: 0, a: .7, x: 58, dx: 76, y: 41, force: .85 },
          { pieces: [4], de: .5, a: 1.3, x: 20, dx: 150, y: 80, force: 1 }] },
      jaquette: { img: function () { return self.imageJaquette; }, pieces: [1],
        // La lueur et les bulles prennent la couleur du jeu (violet par défaut : Mini-Corridor).
        lueur: (self.cartouche && self.cartouche.lueur) || '170,150,255', bulle: (self.cartouche && self.cartouche.bulle) || '#CFC6FF',
        reflets: [{ pieces: [1], de: 0, a: .9, x: 30, dx: 132, y: 62, force: .9 }] },
    };
    var prete = function (p) { return !!(p && p.complete && p.naturalWidth); };
    // Un trait de lumière penché, en (x, y), sur ces pièces et rien d'autre.
    var reflet = function (ctx, p, pieces, x, y, force) {
      cc.globalCompositeOperation = 'source-over';
      cc.clearRect(0, 0, L, H);
      pieces.forEach(function (n) { cc.drawImage(p, 0, n * H, L, H, 0, 0, L, H); });
      var g = cc.createLinearGradient(x - 16, y - 6, x + 16, y + 6);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(.5, 'rgba(255,255,255,' + force + ')');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      cc.globalCompositeOperation = 'source-atop';
      cc.fillStyle = g;
      cc.fillRect(0, 0, L, H);
      ctx.drawImage(calque, 0, 0);
    };
    // L'image `v` à l'instant `t`, sur `ctx` ; `fixe` : ni lueur, ni bulles, ni reflet.
    var peindreVue = function (ctx, v, t, fixe) {
      var p = v.img();
      if (!prete(p)) return false;
      var piece = function (n) { ctx.drawImage(p, 0, n * H, L, H, 0, 0, L, H); };
      var entree = Math.min(1, t / 1.5);
      ctx.globalAlpha = 1;
      piece(0);
      if (!fixe) {
        // La lueur, qui part du centre et fait lentement le tour de l'écran.
        var lx = L / 2 + Math.sin(t * .8) * 62, ly = H / 2 + Math.sin(t * 1.15) * 34;
        var lueur = ctx.createRadialGradient(lx, ly, 0, lx, ly, 70);
        lueur.addColorStop(0, 'rgba(' + v.lueur + ',' + .34 * entree + ')');
        lueur.addColorStop(1, 'rgba(' + v.lueur + ',0)');
        ctx.fillStyle = lueur;
        ctx.fillRect(0, 0, L, H);

        // Les bulles : elles naissent sous l'écran, et s'effacent en montant.
        bulles.forEach(function (b) {
          var age = t - b.d * .5;
          if (age < 0) return;
          var h = (age * b.v) % (H + 12);
          ctx.globalAlpha = .5 * Math.min(1, (H + 12 - h) / 50);
          ctx.fillStyle = v.bulle;
          ctx.beginPath();
          ctx.arc(b.x + Math.sin(age * 1.4 + b.d) * 4, H + 6 - h, b.r, 0, 6.2832);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      }

      // Le dessin, et le reflet qui le traverse toutes les 6 s (sur le logo :
      // les fruits d'abord, les mots dans la foulée).
      v.pieces.forEach(piece);
      if (fixe) return true;
      var q = (t % 6) - 3.8;
      v.reflets.forEach(function (r) {
        if (q > r.de && q < r.a) reflet(ctx, p, r.pieces, r.x + (q - r.de) / (r.a - r.de) * r.dx, r.y, r.force);
      });
      return true;
    };

    // `dose` : 0, le logo ; 1, la jaquette ; entre les deux, le FONDU de l'une
    // à l'autre. La jaquette pas encore arrivée : le logo reste.
    var peindre = function (t, fixe) {
      var d1 = prete(self.imageJaquette) ? dose : 0;
      if (d1 >= 1) return peindreVue(ctx, VUES.jaquette, t, fixe);
      if (!peindreVue(ctx, VUES.logo, t, fixe)) return false;
      if (d1 > 0 && peindreVue(ca, VUES.jaquette, t, fixe)) {
        ctx.globalAlpha = d1 * d1 * (3 - 2 * d1);       // départ et arrivée en douceur
        ctx.drawImage(autre, 0, 0);
        ctx.globalAlpha = 1;
      }
      return true;
    };

    this.auRepos = tour;
    // LE DÉMARRAGE FINI, L'ÉCRAN PASSE DE LUI-MÊME AU VISUEL DU JEU : le logo
    // tient une seconde, puis fond vers la jaquette. Les fruits la rappellent
    // ou la renvoient ensuite, du même fondu.
    attendre(calme ? 0 : 1000).then(function () {
      if (self.tour !== tour) return;
      self.jaquette = true;
      if (self.repeindre) self.repeindre();
    });
    // Qui demande moins de mouvement garde une image fixe, sans fondu.
    if (calme) {
      this.repeindre = function () {
        dose = self.jaquette ? 1 : 0;
        if (!peindre(0, true)) setTimeout(function () { if (self.tour === tour) self.repeindre(); }, 200);
      };
      return;
    }
    this.repeindre = null;
    (function dessine() {
      if (self.tour !== tour) return;
      requestAnimationFrame(dessine);
      var m = performance.now(), n = Math.floor((m - t0) / d.img);
      // Le fondu dure 0,7 s, à l'heure même si l'onglet a dormi.
      var but = self.jaquette ? 1 : 0, pas = Math.min(.1, (m - avant) / 700);
      avant = m;
      if (n === vu && dose === but) return;
      dose = but > dose ? Math.min(but, dose + pas) : Math.max(but, dose - pas);
      if (peindre(n * d.img / 1000, false)) vu = n;
    })();
  };

  // Les deux fruits : du logo à la jaquette, et retour. Seulement sur l'écran
  // de repos — pendant le démarrage, ou sans cartouche, ils ne font rien.
  mini.basculer = function () {
    if (!this.avalee || this.auRepos !== this.tour) return;
    this.jaquette = !this.jaquette;
    if (this.repeindre) this.repeindre();
  };

  mini.lancer = function () {
    var self = this, k = this.cartouche;
    if (!k || !window.activateTab || frusionOccupee()) return;   // un disque joue : rien ne se lance ici
    var tab = k.onglet || k.jeu;
    if (window.avertirReboot && window.avertirReboot(tab, function () { self.lancer(); },
      function () { self.rendre(); })) return;
    this.jeu = tab;
    window.activateTab(tab);
    mettreJeuEnOnglet(tab);
  };

  // Fermer le jeu, c'est éjecter — la règle de la grande Frusion.
  mini.jeuFerme = function (idPanneau) {
    var rub = this.jeu && RUBRIQUES[this.jeu];
    if (rub && rub.panneau === '#' + idPanneau) this.rendre();
  };

  // Éjectée, la cartouche ressort À MOITIÉ et attend : c'est au joueur de la
  // reprendre, pour la ranger (son dossier, le bureau) ou la renfoncer.
  mini.rendre = function () {
    var self = this, k = this.cartouche, piece = this.fente.firstChild, tour = ++this.tour;
    this.jeu = null;
    this.avalee = false;                      // elle redescend, puis la rend
    this.devant = true;
    this.boite.classList.remove('allumee');
    this.suivre();
    if (!piece) return;
    attendre(350).then(function () {
      if (self.tour !== tour) return;
      animer(piece, [{ transform: MINI_FOND }, { transform: MINI_MOITIE }], 380, 'cubic-bezier(.3, 1.5, .5, 1)');
      // Attrapable dès qu'elle pointe : on n'attend pas la fin du mouvement.
      self.ejectee = true;
      piece.classList.add('reprenable');
      piece.title = T('bureau.reprendreCartouche', 'Glissez la cartouche dans « Mes cartouches » ou sur le bureau');
      rendreAttrapable(piece, infoCartouche(k), function () { return dessinCartouche(k); });
    });
  };

  mini.tient = function (info) {
    return !!(this.cartouche && info && 'cart_' + this.cartouche.jeu === info.uid);
  };

  // Reprise et rangée ailleurs : la console, vide, s'en va.
  mini.vider = function (info) {
    if (this.ejectee && this.tient(info)) {
      this.tour++;
      this.cartouche = null;
      this.ejectee = false;
      this.fente.textContent = '';
      this.suivre();
    }
    rafraichirBureau();
  };

  // L'inventaire seul : la bouille a changé, ses accessoires se redessinent.
  function relireInventaire() {
    var e = exEtats.inventaire;
    if (e && e.uid && $(EXPLORATEURS.inventaire.panneau)) ouvrirDossier('inventaire', e.uid, e.titre, true);
  }

  // TOUS les écoutants de `fileMng` suivent l'état du lecteur : la fenêtre
  // « Mes disques », le bureau, et les dossiers ouverts. Le disque inséré les
  // quitte, le disque éjecté y rentre.
  function rafraichirDisques() {
    var e = exEtats.disques;
    if (e && e.uid && $(EXPLORATEURS.disques.panneau)) ouvrirDossier('disques', e.uid, e.titre, true);
    rafraichirBureau();
  }

  // `forceCloseSlot` : le disque s'en va sans qu'on le reprenne (on a fermé
  // le jeu autrement, ou quitté le bureau).
  frusion.forceCloseSlot = function () {
    if (!this.ouvert) return;
    if (this.disque) this.removeDisc();
    this.closeSlot();
  };

  // L'ouverture depuis le bureau : la fenêtre, puis la racine du dossier.
  function ouvrirExplorateur(cle) {
    if (!actif || (cle === 'cartouches' && !miniPermise())) return;
    var conf = EXPLORATEURS[cle];
    if (!conf) return;
    if (!$(conf.panneau)) $('#app').appendChild(panneauExplorateur(cle));
    var neuf = !exEtats[cle];
    ouvrirFenetre('ex-' + cle);
    exEtats[cle] = exEtats[cle] || { panneau: $(conf.panneau), uid: null, titre: conf.titre };
    // Rouverte, la fenêtre revient à la RACINE : `box.Explorer.init` refait
    // `getList()` sans argument, et `close()` a effacé l'uid courant.
    if (neuf || exEtats[cle].uid === null) ouvrirDossier(cle, conf.uid, conf.titre);
    else ouvrirDossier(cle, exEtats[cle].uid, exEtats[cle].titre);
  }

  // La fenêtre du salon porte le NOM du salon SUIVI DE SON AFFLUENCE, comme
  // le bureau d'époque — « Salon Fraise (1) » sur le rendu de référence.
  // « Salons » tout court ne disait rien de l'endroit où l'on parle.
  function majTitreSalon(salon) {
    var S = window.SalonsBureau;
    if (!S) return;
    // Sans salon nommé, on retitre TOUTES les fenêtres de conversation :
    // l'affluence d'un salon bouge sans qu'on lui parle.
    var cles = salon ? ['salon:' + salon] : Object.keys(fenetres);
    cles.forEach(function (cle) {
      var f = fenetres[cle];
      if (!f || !f.salon) return;
      var nom = S.titreDe(f.salon);
      if (!nom) return;
      var n = S.affluenceDe(f.salon);
      var entier = nom + (n === null ? '' : ' (' + n + ')');
      var sujet = S.sujetDe ? S.sujetDe(f.salon) : '';
      retitrer(cle, entier, sujet ? entier + ' — ' + sujet : entier);
    });
  }

  // LE QUATRIÈME BOUTON de la colonne du salon : `chat_warning`, qui d'époque
  // appelle `box.whining` — un appel au modérateur. Le serveur du revival n'a
  // pas ce fil-là ; le bouton est dessiné parce qu'il fait partie de la
  // fenêtre, mais il est désactivé et le dit. (Le cri modérateur « !texte »
  // du light, lui, marche toujours.)
  // LE BOUTON DES BOUILLES. D'époque (`toggleScreenList`, 0x69646) il ouvre un
  // PANNEAU qui reste — `cpScreenList`, 100 de large, dans la marge gauche — et
  // range du même coup la colonne des icônes en RANGÉE (`min.h` passe à
  // `lefIconListHMaxLarge`). Le light, lui, s'en sert pour une préférence :
  // afficher ou non la bouille de qui vient de parler, en surimpression du fil.
  //
  // Sur le bureau, c'est le geste d'époque qui l'emporte : le clic est
  // intercepté AVANT d'atteindre le bouton (capture sur le corps de la
  // fenêtre), et il ouvre ou ferme le panneau. La préférence du light reste
  // celle du mobile, où rien ne change.
  function brancherBouillesSalon(f) {
    if (f.bouillesBranchees) return;
    f.bouillesBranchees = true;
    var panneau = f.panneau;
    f.corps.addEventListener('click', function (e) {
      if (!actif) return;
      var c = e.target && e.target.closest ? e.target : null;
      if (!c) return;
      if (c.closest('#bouille-toggle')) {
        e.stopPropagation();
        e.preventDefault();
        var t = panneau.querySelector('#topbar');
        var ouvert = panneau.classList.toggle('bouilles-ouvertes');
        if (t) t.classList.toggle('en-rangee', ouvert);
        /*
         * OUVRIR LA COLONNE, C'EST VOULOIR LES BOUILLES.
         *
         * Le light a une préférence « masquer les bouilles » (l'icône du
         * mobile, retenue dans localStorage). Sur le bureau, ce clic-ci
         * l'intercepte AVANT le bouton : la préférence n'était plus jamais
         * remise à « oui » — et un joueur qui l'avait coupée un jour sur son
         * téléphone (même navigateur) gardait, sur le bureau, une icône
         * blanchie, une colonne qui s'ouvrait… et des écrans où personne
         * n'apparaissait, ni en parlant ni en émotant : `showBouilleOverlay`
         * s'arrêtait à la porte. Ouvrir la colonne rallume donc les bouilles.
         */
        if (ouvert && window.SalonsBureau && SalonsBureau.activerBouilles
            && SalonsBureau.bouillesActives && !SalonsBureau.bouillesActives()) {
          SalonsBureau.activerBouilles(true);
        }
        // La fenêtre grandit D'ABORD s'il le faut : c'est sa hauteur qui dit
        // combien d'écrans tiennent, donc lequel des deux visages la zone
        // prend.
        appliquerMinimum(f);
        if (ouvert) majBouilles(panneau);
        return;
      }
      // Les feutres et les connectés, eux, sont bien branchés côté light : on
      // repasse APRÈS lui pour relever le minimum, comme `onFrameSetUpdate`.
      if (c.closest('#pen-btn') || c.closest('#users-btn')) {
        setTimeout(function () { appliquerMinimum(f); majBouilles(panneau); }, 0);
      }
    }, true);
    brancherEcrans(f);
  }

  /*
   * LE CLIC ET LE SURVOL D'UN ÉCRAN — communs à TOUTES les fenêtres qui en
   * portent. `cp.ScreenList` est le même composant partout : le salon en
   * empile un par membre, `win.Help` en empile un par personne de sa liste
   * (soi et Gaspard). Les deux gestes viennent donc du même endroit, au lieu
   * de n'exister que dans la fenêtre de salon.
   *
   *   clic    `attachFrutiScreen` (0xb6597) pose
   *           `setAction({obj: win.box, method: 'openFrutizInfo', args: u})`
   *   survol  `cp.FrutiScreen.setTip` (0x6299a) : `onRollOver` appelle
   *           `tip.displayCallBack({id, cb})`, `onRollOut` `tip.remove(id)`.
   *           La bulle se pose UNE FOIS, au point d'entrée, et n'y bouge plus
   *           — vérifié sur Ruffle : trois survols, trois bulles au même écart
   *           du curseur.
   */
  function brancherEcrans(f) {
    if (f.ecransBranches) return;
    f.ecransBranches = true;
    var panneau = f.panneau;
    f.corps.addEventListener('click', function (e) {
      if (!actif) return;
      var ec = e.target && e.target.closest ? e.target.closest('.bo-ecran:not(.clb)') : null;
      if (!ec || !ec.getAttribute('data-nom')) return;
      e.stopPropagation();
      e.preventDefault();
      tipCacher();
      var nom = ec.getAttribute('data-nom');
      // Gaspard n'a pas de fiche : `openFunctions.as` renvoie son nom sur
      // `chatNow`, et `chatMng.open` sur `uniqWinMng.open("help")`.
      if (estGaspard(nom)) { ouvrirGaspard(); return; }
      var S = window.SalonsBureau;
      // Le SALON de cette fenêtre-là : c'est lui que la fiche retiendra pour
      // son kick (`box.Frutiz` est ouverte PAR un salon, `openFrutizInfo`).
      if (S && S.ouvrirFiche) S.ouvrirFiche(nom, panneau.getAttribute('data-salon'));
    }, true);
    f.corps.addEventListener('mouseover', function (e) {
      if (!actif) return;
      var ec = e.target && e.target.closest ? e.target.closest('.bo-ecran:not(.clb)') : null;
      if (!ec || !ec.getAttribute('data-nom') || ec === tipCible) return;
      tipMontrer(ec, e.clientX, e.clientY);
    });
    f.corps.addEventListener('mouseout', function (e) {
      if (!tipCible) return;
      var ec = e.target && e.target.closest ? e.target.closest('.bo-ecran:not(.clb)') : null;
      if (ec !== tipCible) return;
      if (e.relatedTarget && ec.contains(e.relatedTarget)) return;
      tipCacher();
    });
  }

  // ── LA BULLE DE SURVOL ────────────────────────────────────────────────────
  // `TipTextMng.display` attache le clip `tipText` sur `main`, à la profondeur
  // `Depths.tipText` : au-dessus de tout, et SANS jamais intercepter la souris.
  // Le relevé 1:1 (Ruffle, fenêtre 626×486) donne la géométrie exacte :
  //   coin haut-gauche = (souris.x − 1, souris.y + 19)
  //   boîte 122 × 48, arrondi 6, liserés (de l'extérieur vers la chair)
  //   1 px #66AA22 · 2 px #DDFFBB · 2 px #94DB39 · 1 px #ADE76B · chair #CCF599
  //   reflet blanc en haut de la chair : .72 → 0 sur 9 px (les neuf valeurs
  //   mesurées tombent au centième)
  //   texte Verdana 10 px, interligne 12, encre noire, 3 px de marge à gauche
  // La LARGEUR NE S'ADAPTE PAS au texte : « zoe » comme « Gaspard » donnent
  // 122 de large. Et le pseudo tient sa ligne à lui seul — c'est ainsi que le
  // champ HTML du SWF rend `<b>$u</b> : …`.
  var tipCible = null;
  var tipBoite = null;
  function tipMontrer(ec, x, y) {
    var pseudo = ec.getAttribute('data-nom');
    var S = window.SalonsBureau;
    if (!S || !S.infoBasique) return;
    tipCible = ec;
    if (!tipBoite) {
      tipBoite = document.createElement('div');
      tipBoite.className = 'bo-tip';
      // Sur le corps du document, pas dans `#bureau-haut` : la couche haute
      // rend la souris à tous ses enfants, et une bulle qui intercepte le
      // curseur se ferait fuir elle-même.
      document.body.appendChild(tipBoite);
    }
    // (souris.x − 1, souris.y + 19) est le coin de la boîte VISIBLE, anneaux
    // compris ; l'élément, lui, commence 5 px plus loin — les trois anneaux
    // sont des ombres portées, hors boîte.
    tipBoite.style.left = (x + 4) + 'px';
    tipBoite.style.top = (y + 24) + 'px';
    tipEcrire(pseudo, S.infoBasique(pseudo));
    // La table des pays peut arriver après coup : on réécrit alors la bulle,
    // si elle parle encore du même écran.
    S.infoBasique(pseudo, function (i) {
      if (tipCible === ec) tipEcrire(pseudo, i);
    });
    tipBoite.classList.add('vue');
  }
  function tipEcrire(pseudo, i) {
    if (!tipBoite) return;
    // « <b>$u</b> : $a ans, $r ($c), niveau $l » (langText.chat.u_tip_long).
    var b = document.createElement('b');
    b.textContent = pseudo;
    tipBoite.textContent = '';
    tipBoite.appendChild(b);
    // L'âge saute quand on ne le connaît pas — la naissance est facultative,
    // et « 0 ans » n'est pas une information. Le reste de la bulle tient.
    // La région et le pays sont des noms du serveur : ils passent tels quels.
    tipBoite.appendChild(document.createTextNode(!i ? ''
      : i.age ? T('bureau.tipAvecAge', ' : {age} ans, {region} ({pays}), niveau {niveau}',
        { age: i.age, region: i.region, pays: i.pays, niveau: i.niveau })
        : T('bureau.tipSansAge', ' : {region} ({pays}), niveau {niveau}',
          { region: i.region, pays: i.pays, niveau: i.niveau })));
  }
  function tipCacher() {
    tipCible = null;
    if (tipBoite) tipBoite.classList.remove('vue');
  }

  // ── LE MINIMUM DE LA FENÊTRE DU SALON ────────────────────────────────────
  // L'arbre de cadres du salon : `margin.left` porte la colonne d'icônes et,
  // quand elle s'ouvre, la pile des bouilles ; `main` porte le fil, les
  // feutres et la saisie ; `margin.right` les connectés. Un cadre de type
  // « w » empile ses enfants EN HAUTEUR (les hauteurs s'ajoutent, les largeurs
  // se maximisent) ; un cadre « h » les range en largeur (`updateMinInt`,
  // 0x479e9). Les mins sont écrits dans le bytecode :
  //   colonne d'icônes   min {w:24}          marge 8   (0x694b0)
  //   cpScreenList       min {w:100, h:200}  marge 12  (0x6973d)
  //   multiTextField     min {w:100, h:100}  marge INTÉRIEURE 8 (0x68b1f)
  //   cpPenList          min {w:120, h:48}   marge 6   (0x69849)
  //   cpUserList         min {w:122, h:100}  marge 6   (0x66c9f)
  //   inputField         14 de haut,         marge 6   (0x68c46)
  // et la colonne d'icônes passe de 104 (quatre gélules au pas de 26) à 28
  // quand les bouilles l'obligent à se mettre en rangée (0x69646).
  //
  // Vérifié sur Ruffle : on rétrécit la fenêtre à fond par sa poignée, puis on
  // ouvre les panneaux un à un — elle grandit d'elle-même jusqu'au nouveau
  // minimum. Relevé au pixel sur le cadre `#444444` :
  //   nu 202×156 · +bouilles 228×256 · +connectés 356×256 · +feutres 374×256.
  // Les 8 px de chrome en largeur et les 28 en hauteur (12 de cadre, 16 de
  // bandeau) tombent de ces quatre mesures, et le PLANCHER de 202 est celui du
  // bandeau-titre, que le contenu n'atteint jamais tout seul.
  function minSalon(p) {
    if (!p) return { w: 202, h: 156 };
    var bouilles = !!p.classList.contains('bouilles-ouvertes');
    var tiroir = p.querySelector('#users-drawer');
    var connectes = !!(tiroir && tiroir.classList.contains('open'));
    var barre = p.querySelector('#pen-bar');
    var feutres = !!(barre && barre.classList.contains('show'));
    // Le planning des animations (light.html) : une colonne de 176 entre le
    // fil et les connectés, avec ses 8 px de marges — le SWF n'en avait pas.
    // Haute de 156 au moins : ses deux gélules, et de quoi lire une carte
    // entière entre elles.
    var planning = p.querySelector('#anims-drawer');
    var anims = !!(planning && planning.classList.contains('open'));
    var gauche = { w: bouilles ? 112 : 32, h: bouilles ? 228 : 104 };
    var milieu = { w: feutres ? 126 : 108, h: 128 + (feutres ? 48 : 0) };
    var droite = { w: (connectes ? 128 : 0) + (anims ? 184 : 0),
      h: Math.max(connectes ? 100 : 0, anims ? 156 : 0) };
    return {
      w: Math.max(202, 8 + gauche.w + milieu.w + droite.w),
      h: 28 + Math.max(milieu.h, gauche.h, droite.h),
    };
  }

  // `recal` après un changement d'arbre : la fenêtre grandit si elle est
  // passée sous le nouveau minimum, et ne bouge pas sinon.
  function appliquerMinimum(f) {
    if (!f || !f.fen) return;
    var cible = recal(posDe(f.fen), f.minimum);
    f.fen.style.width = Math.round(cible.w) + 'px';
    f.fen.style.height = Math.round(cible.h) + 'px';
    f.fen.style.left = Math.round(cible.x) + 'px';
    f.fen.style.top = Math.round(cible.y) + 'px';
  }

  // ── LA ZONE DES BOUILLES (`cp.ScreenList`, 0xb6088) ───────────────────────
  // Ce panneau a DEUX visages, et le bytecode dit lequel au pixel près :
  //
  //     size = width                              // un écran est CARRÉ
  //     max  = Math.floor(height / (size + ecart))   // ecart = 2 (prototype)
  //     win.box.userList.wantList(max, 'setUserList', this)
  //
  //     setUserList(list, userTotal):
  //       si max >= userTotal  →  removeCLBScreen(), attachMultiScreen(),
  //                               updateMultiScreen()
  //       sinon                →  removeMultiScreen(), attachCLBScreen(),
  //                               updateCLBScreen()
  //
  // • MULTI — tout le monde tient : UN écran par personne, empilé au pas de
  //   `size + 2` (`screen<i>._y = i × (size + ecart)`), chacun cliquable vers
  //   sa fiche (`openFrutizInfo`) et coiffé d'une infobulle.
  // • CLB — il y a plus de monde que d'écrans : un SEUL `frutiScreen`, monté
  //   avec `flCLB: true`, qui prend TOUTE la zone (`extWidth = width`,
  //   `extHeight = height`) et que `box.addUserActionListener(…, 'onCLBEvent')`
  //   branche sur les actions du salon. D'où la grande zone verticale — et ce
  //   n'est pas une bouille qui remplace l'autre, c'est un AQUARIUM.
  //   `cp.FrutiScreen.onCLBEvent` (0x62361) :
  //     – la bouille de qui s'exprime est attachée à l'échelle `minSide` =
  //       `min(width, height)`, posée hors champ à gauche (`_x = −width`) ;
  //     – on lui cherche une hauteur au HASARD dans `[0, height − minSide[`,
  //       en refusant celles qui tombent à moins de `minSide / 2` d'une
  //       voisine — vingt essais, puis tant pis (`checkContentCollide`) ;
  //     – elle glisse jusqu'à `x = 0` (`animList.addSlide`, 1,5) ;
  //     – si la personne est DÉJÀ là, rien de neuf : elle re-glisse et joue
  //       son émotion ;
  //     – au-delà de `maxContent` = **3**, la plus ancienne repart par la
  //       gauche (`launchIntoTheSpace`) et disparaît.
  //   QUIRK d'époque : la nouvelle venue est poussée dans la liste AVANT le
  //   tirage de sa hauteur, et son `_y` vaut alors 0 — le tirage se refuse
  //   donc lui-même le haut de la zone. On garde le biais.
  //
  // Le light rend les deux, et remplit les écrans d'IMAGES — le cache PNG
  // partagé du site (`FPBouilleThumb`, le même que le Bouilloscope et le
  // trombinoscope) — plutôt que d'un lecteur Flash par personne : un salon
  // plein ne coûte alors que des images déjà en cache. Le lecteur, il n'y en a
  // qu'UN, et il ne s'allume que le temps d'une émotion (cf. `ecranDe`).
  var ECRAN_ECART = 2;               // `ScreenList.prototype.ecart` (0xb68ee)
  var CLB_MAX = 3;                   // `FrutiScreen.maxContent` (0x61b61)

  // L'écran qui doit jouer l'émotion de quelqu'un : le sien en mode MULTI, et
  // en mode CLB la bouille qu'on fait entrer dans l'aquarium.
  function ecranDe(pseudo, panneau) {
    var p = panneau || $('#chat-panel');
    var col = p && p.querySelector('#bouille-overlay');
    if (!col || !p.classList.contains('bouilles-ouvertes')) return null;
    if (col.querySelector('.bo-ecran.clb')) return clbAccueille(pseudo, p);
    var ec = col.querySelector('.bo-ecran[data-qui="' + cleCss(String(pseudo).toLowerCase()) + '"]');
    // La même règle qu'en CLB : l'animation, elle, lit le cache et joue le BON
    // accessoire ; la vignette figée qui reparaît derrière elle doit dire la
    // même chose, sinon on voit le bon dessin quatre secondes puis l'ancien.
    var m = ec && membreDe(pseudo, p);
    if (m) poserBouille(ec, m.bouille, m.pseudo, m.humeur);
    return ec;
  }

  // `onCLBEvent` : quelqu'un s'exprime, sa bouille entre dans l'aquarium.
  function clbAccueille(pseudo, panneau) {
    var ec = (panneau || document).querySelector('#bouille-overlay .bo-ecran.clb');
    if (!ec) return null;
    var cle = String(pseudo).toLowerCase();
    var cote = Math.min(ec.clientWidth, ec.clientHeight);
    var b = ec.querySelector('.bo-clb[data-qui="' + cleCss(cle) + '"]');
    // ELLE REPARTAIT ? ELLE RESTE. `onCLBEvent` (0x62318) ne fait `addContent`
    // que si la personne n'est pas déjà dans `contentList` — et une bouille qui
    // s'en va y EST ENCORE : `removeCLBContent` ne l'en retire qu'au bout du
    // glissement. Elle reprend donc son `addSlide(1.5, …, "contentSlide" +
    // user)`, et comme le glissement porte son nom, le nouveau REMPLACE
    // l'ancien — callback de suppression compris. Le portage laissait au
    // contraire son minuteur courir : sept dixièmes plus tard la bouille
    // s'effaçait en pleine parole, EN EMPORTANT LE LECTEUR qu'on venait d'y
    // loger. C'est ce clignotement-là qu'on voyait « parfois ».
    if (b) revenirDeLEspace(b);
    if (!b) {
      b = document.createElement('div');
      b.className = 'bo-clb';
      b.setAttribute('data-qui', cle);
      b.style.width = cote + 'px';
      b.style.height = cote + 'px';
      b.style.left = (-ec.clientWidth) + 'px';   // hors champ, à gauche
      ec.appendChild(b);                         // AVANT le tirage : cf. le quirk
      b.style.top = Math.round(hauteurLibre(ec, cote)) + 'px';
    }
    // Le dessin se refait à CHAQUE passage, pas seulement à l'arrivée : la
    // vignette figée qui reparaît à la fin de l'émotion doit porter la bouille
    // du moment, et pas celle de la première prise de parole. (D'époque, la
    // règle vient de `frutiScreen.onStatusObj` — cf. `bouilleUnique`.)
    var m = membreDe(pseudo, panneau);
    poserBouille(b, m && m.bouille, pseudo, m && m.humeur);
    void b.offsetWidth;                          // que le départ soit enregistré
    b.style.left = '0px';
    // L'ORDRE DE DÉPART SE POSE SUR LA BOUILLE, PAS SUR LA FENÊTRE : c'est
    // `content.actionCallBack` (cf. `armerDepart`). On l'arme à chaque passage,
    // puisque reparler relance l'animation — donc le compte à rebours.
    armerDepart(b, ec);
    var tous = ec.querySelectorAll('.bo-clb:not(.part)');
    if (tous.length > CLB_MAX) partirDansLEspace(tous[0], ec);
    return b;
  }

  /*
   * `content.actionCallBack` — UN ORDRE DE DÉPART PAR BOUILLE.
   *
   * `cp.FrutiScreen.onAction` (0x62245) le pose sur le CONTENU, pas sur
   * l'écran :
   *
   *     content.action(o.id, o.length);
   *     if (this.flCLB) {
   *       content.actionCallBack = { obj: this, method: "launchIntoTheSpace",
   *                                  args: content };
   *     }
   *
   * et il se déclenche à la fin de SON animation, quoi qu'il arrive ailleurs.
   *
   * LE PORTAGE N'AVAIT QU'UN MINUTEUR PAR FENÊTRE (`overlayMinuteur`), parce
   * qu'il n'a qu'un lecteur par fenêtre. Chaque nouvelle émotion l'écrasait
   * (`clearTimeout`), et la bouille précédente ne comptait plus que sur la
   * boucle `.bo-anime` de `showBouilleOverlay` pour être renvoyée. Il suffisait
   * qu'elle rate ce rendez-vous — une émotion venue d'un salon dont la fenêtre
   * est fermée (le minuteur global remplace alors celui du cadre), la colonne
   * des bouilles refermée puis rouverte, les bouilles coupées dans les
   * préférences — pour qu'elle reste là POUR TOUJOURS : plus personne n'avait
   * de raison de la faire partir.
   *
   * Chaque bouille porte donc maintenant son propre compte à rebours. C'est la
   * règle d'époque, et elle rend le figeage impossible : ce qui entre dans
   * l'aquarium en ressort, sans dépendre de ce que fait la fenêtre.
   */
  var EMOTE_MS = 4200;               // = OVERLAY_HOLD_MS (light.html)
  function armerDepart(b, ec) {
    if (b.bfEmote) clearTimeout(b.bfEmote);
    b.bfEmote = setTimeout(function () {
      b.bfEmote = null;
      // L'écran a pu être remplacé entre-temps (bascule MULTI/CLB) : on part de
      // celui qui la porte AUJOURD'HUI.
      if (b.parentNode) partirDansLEspace(b, b.parentNode);
    }, EMOTE_MS);
  }

  // Une hauteur au hasard qui ne tombe pas à moins d'un demi-côté d'une
  // voisine — vingt essais, puis tant pis (`checkContentCollide`, 0x62693).
  function hauteurLibre(ec, cote) {
    var libre = Math.max(0, ec.clientHeight - cote);
    var pris = Array.prototype.map.call(ec.querySelectorAll('.bo-clb'), function (e) {
      return parseFloat(e.style.top) || 0;
    });
    for (var i = 0; i < 20; i++) {
      var y = Math.random() * libre, bon = true;
      for (var k = 0; k < pris.length; k++) if (Math.abs(pris[k] - y) < cote / 2) { bon = false; break; }
      if (bon) return y;
    }
    return Math.random() * libre;
  }

  // `launchIntoTheSpace` (0x62565) : la bouille repart par la gauche, jusqu'à
  // `pos.x = −minSide`, et `removeCLBContent` (0x625ee) la retire de la liste
  // et du plan au bout du glissement.
  function partirDansLEspace(b, ec) {
    if (b.classList.contains('part')) return;
    if (b.bfEmote) { clearTimeout(b.bfEmote); b.bfEmote = null; }   // elle s'en va
    b.classList.add('part');
    rendreScene(b);
    b.style.left = (-Math.min(ec.clientWidth, ec.clientHeight)) + 'px';
    b.bfDepart = setTimeout(function () {
      b.bfDepart = null;
      // Ceinture ET bretelles : le lecteur ne part JAMAIS avec l'écran qui le
      // loge, quoi qu'il se soit passé entre-temps.
      rendreScene(b);
      if (b.parentNode) b.remove();
    }, 700);
  }
  // Le glissement de départ est annulé : la bouille reprend sa place.
  function revenirDeLEspace(b) {
    if (b.bfDepart) { clearTimeout(b.bfDepart); b.bfDepart = null; }
    b.classList.remove('part');
  }

  /*
   * UNE BOUILLE NE RESTE PAS DANS L'AQUARIUM : ELLE Y PASSE.
   *
   * `cp.FrutiScreen.onAction` (0x62245) joue l'émotion, puis — en mode CLB, et
   * seulement là — pose sur la bouille son ordre de départ :
   *
   *     content.action(o.id, o.length);
   *     if (this.flCLB) {
   *       content.actionCallBack = { obj: this,
   *                                  method: "launchIntoTheSpace",
   *                                  args: content };
   *     }
   *
   * `actionCallBack` se déclenche à la FIN de l'animation : qui a fini de
   * parler s'en va. Le portage n'avait gardé que le débordement
   * (`maxContent` = 3, la plus ancienne chassée par la nouvelle), si bien que
   * les bouilles s'accumulaient, figées sur leur vignette, jusqu'au quatrième
   * arrivant.
   *
   * DEUX MOMENTS l'appellent, parce que le light n'a qu'UN lecteur par fenêtre
   * là où l'époque en avait un par bouille :
   *   · la fin du minuteur — l'animation est allée à son terme ;
   *   · l'arrivée d'une AUTRE émotion, qui prend le lecteur — celle d'avant
   *     est interrompue, donc finie elle aussi. C'est ce cas-là qui laissait
   *     « parfois » une bouille en plan.
   */
  function finirEmote(ecran) {
    if (!ecran || !ecran.classList.contains('bo-clb')) return;   // MULTI : on reste
    if (ecran.parentNode) partirDansLEspace(ecran, ecran.parentNode);
  }

  function bouilleDe(pseudo, panneau) {
    var g = membreDe(pseudo, panneau);
    return g ? g.bouille : null;
  }
  function membreDe(pseudo, panneau) {
    return dansListe(membresDuPanneau(panneau), String(pseudo).toLowerCase());
  }
  function dansListe(gens, cle) {
    for (var i = 0; i < gens.length; i++) {
      if (String(gens[i].pseudo).toLowerCase() === cle) return gens[i];
    }
    return null;
  }

  // On ne refait la vignette que si quelque chose a changé : sinon elle
  // clignoterait à chaque relevé des connectés.
  //
  // « Quelque chose », c'est la CHAÎNE (accessoire, couleurs, coupe) ET
  // L'HUMEUR — les deux voyagent avec chaque trace `<z>`, et la fenêtre montrait
  // jusqu'ici l'état figé au moment où l'on y était entré. Quand seule l'humeur
  // bouge, `rafraichir` suffit : l'arbre est déjà monté, on ne recharge rien.
  //
  // Le pseudo ne va PAS dans `title` : l'infobulle du navigateur ferait
  // doublon — et concurrence — avec celle du SWF, qu'on refait ici.
  function poserBouille(ecran, bouille, pseudo, humeur) {
    if (pseudo) ecran.setAttribute('data-nom', pseudo);
    if (!bouille) return;
    var em = String(Number(humeur) || 0);
    var memeEtat = ecran.getAttribute('data-bouille') === bouille;
    var memeHumeur = ecran.getAttribute('data-humeur') === em;
    if (memeEtat && memeHumeur) return;
    ecran.setAttribute('data-bouille', bouille);
    ecran.setAttribute('data-humeur', em);
    // ENFANTS DIRECTS SEULEMENT : pendant une émotion, l'écran héberge AUSSI la
    // scène du light (`#bouille-overlay-stage`), qui contient son propre canevas
    // animé. Une recherche en profondeur pourrait tomber dessus et l'arracher au
    // milieu de son animation.
    var toile = ecran.querySelector(':scope > canvas.fp-bvig');
    if (memeEtat && toile) { FPBouilleVignette.rafraichir(toile, bouille, Number(em)); return; }
    var vieux = ecran.querySelector(':scope > img, :scope > canvas.fp-bvig');
    // `oublier` avant de retirer : une bouille qui anime un accessoire tient
    // une boucle de rendu, et un canevas arraché du document la garderait
    // ouverte le temps d'une image de plus.
    if (vieux) { if (vieux.tagName === 'CANVAS') FPBouilleVignette.oublier(vieux); vieux.remove(); }
    // Le moteur JS dessine sur fond TRANSPARENT : c'est le dégradé de l'écran
    // qui se voit derrière la bouille. (Le cache PNG peignait la capture sur le
    // vert plat des cartes du forum, d'où le `detourer` qu'il fallait lui
    // demander — plus rien à détourer ici.)
    // ET UN PEU D'AIR AUTOUR. La scène d'une bouille fait 100 × 100 et l'écran
    // aussi : les coiffures les plus hautes se faisaient couper net par le bord.
    // `MARGE_ECRAN` élargit la fenêtre de 8 % — la bouille est un peu plus
    // petite dans l'écran, mais entière (cf. bouille-vignette.js).
    ecran.insertAdjacentHTML('afterbegin', FPBouilleVignette.html(bouille,
      { humeur: Number(em), marge: FPBouilleVignette.MARGE_ECRAN }));
    FPBouilleVignette.brancher(ecran);
  }
  // `CSS.escape` n'est pas partout ; un pseudo n'a de toute façon que des
  // lettres, des chiffres, `_` et `-`, on s'en tient là.
  function cleCss(s) { return s.replace(/["\\\]]/g, ''); }

  // ── LA LISTE DES CONNECTÉS ────────────────────────────────────────────────
  // La bande d'une personne va d'un bord à l'autre de la boîte, liseré compris.
  // Or un `overflow` rogne à la zone de remplissage, DANS la bordure : la boîte
  // ne peut donc pas défiler elle-même sans couper les bandes de 10 px. On
  // glisse une enveloppe qui déborde de la bordure et qui, elle, défile. Le
  // light refait la liste à chaque relevé des connectés : on la ré-enveloppe
  // au même moment.
  function majListeConnectes(panneau) {
    if (!actif) return;
    // Sans panneau nommé : toutes les fenêtres de conversation ouvertes.
    if (!panneau) {
      for (var cle in fenetres) if (fenetres[cle].salon) majListeConnectes(fenetres[cle].panneau);
      return;
    }
    var l = panneau.querySelector('#users-list');
    if (!l) return;
    if (l.children.length === 1 && l.firstElementChild.className === 'ul-defile') return;
    var d = document.createElement('div');
    d.className = 'ul-defile';
    while (l.firstChild) d.appendChild(l.firstChild);
    l.appendChild(d);
  }

  // Sans panneau nommé : toutes les fenêtres de conversation ouvertes.
  function majBouilles(panneau) {
    // Un écran qui disparaît emporte sa bulle : `remove(id)` d'époque.
    if (tipCible && !document.documentElement.contains(tipCible)) tipCacher();
    if (!panneau) {
      for (var cle in fenetres) if (fenetres[cle].salon) majBouilles(fenetres[cle].panneau);
      return;
    }
    var col = panneau.querySelector('#bouille-overlay');
    if (!col || !panneau.classList.contains('bouilles-ouvertes')) return;
    var gens = membresDuPanneau(panneau);
    var cote = col.clientWidth || 100;
    var max = Math.floor((col.clientHeight || 0) / (cote + ECRAN_ECART));
    if (max >= gens.length) pileDeBouilles(col, gens);
    else bouilleUnique(col, gens);
  }

  // Les membres du salon d'une fenêtre — c'est le panneau qui dit lequel.
  function membresDuPanneau(panneau) {
    var S = window.SalonsBureau;
    var salon = panneau && panneau.getAttribute('data-salon');
    if (!S || !salon || !S.membresDe) return [];
    return S.membresDe(salon) || [];
  }

  // MULTI : un écran par personne, au pas de `size + ecart`.
  function pileDeBouilles(col, gens) {
    col.classList.remove('un-seul-ecran');
    var seul = col.querySelector('.bo-ecran.clb');
    if (seul) rendreScene(seul), seul.remove();
    var vus = {};
    gens.forEach(function (g) {
      var cle = String(g.pseudo).toLowerCase();
      vus[cle] = true;
      var ecran = col.querySelector('.bo-ecran[data-qui="' + cleCss(cle) + '"]');
      if (!ecran) {
        ecran = document.createElement('div');
        ecran.className = 'bo-ecran';
        ecran.setAttribute('data-qui', cle);
        col.appendChild(ecran);
      }
      poserBouille(ecran, g.bouille, g.pseudo, g.humeur);
    });
    // Qui a quitté le salon perd son écran — sauf s'il est en train de jouer
    // une émotion : la scène du light y est logée, on ne l'arrache pas.
    Array.prototype.slice.call(col.querySelectorAll('.bo-ecran')).forEach(function (e) {
      if (!vus[e.getAttribute('data-qui')] && !e.querySelector('#bouille-overlay-stage')) e.remove();
    });
  }

  // CLB : un seul écran, qui prend toute la zone. Les bouilles de qui
  // s'exprime y entrent par la gauche et s'y installent (cf. `clbAccueille`).
  //
  // LE REDESSIN, ET L'ÉCART ASSUMÉ AVEC L'ÉPOQUE. En MULTI, chaque écran est
  // INSCRIT auprès de son propriétaire — `attachFrutiScreen` (0xb646f) finit par
  // `win.box.userList.defineMc(user, screen)`, et `UserMng.User.setMc` (0x268d0)
  // le range dans un `mcList`. Quand le statut de la personne change,
  // `User.onStatusObj` (0x26a28) parcourt ce `mcList` et appelle
  // `mc.onInfoBasic(o)` ; `frutiScreen.onInfoBasic` (0x62226) renvoie sur
  // `onStatusObj` (0x620fe), qui, l'arbre déjà monté, fait
  // `last.apply(o.fbouille)` puis `last.applyEmote(o.status.emote)`. La bouille
  // se refait donc SUR PLACE, accessoire et humeur compris.
  //
  // L'aquarium, lui, n'est inscrit nulle part : `attachCLBScreen` (0xb6717) ne
  // pose qu'un `addUserActionListener(..., 'onCLBEvent')`, et `updateCLBScreen`
  // (0xb67f5) ne fait que retailler. D'époque, une bouille déjà dans l'aquarium
  // gardait donc l'accessoire qu'elle avait en y entrant — `onCLBEvent` (0x62318)
  // n'appelle `addContent` QUE si la personne n'y est pas encore. On ne garde
  // pas ce trou-là : la règle de l'époque (« un statut qui change refait la
  // bouille ») s'applique ici aussi, sans quoi la fenêtre étroite — celle qui
  // s'ouvre à la connexion, et qui bascule en CLB dès qu'on est deux — ne
  // montrerait jamais un accessoire mis en cours de route.
  function bouilleUnique(col, gens) {
    col.classList.add('un-seul-ecran');
    var seul = col.querySelector('.bo-ecran.clb');
    Array.prototype.slice.call(col.querySelectorAll('.bo-ecran')).forEach(function (e) {
      if (e !== seul) { rendreScene(e); e.remove(); }
    });
    if (!seul) {
      seul = document.createElement('div');
      seul.className = 'bo-ecran clb';
      col.appendChild(seul);
      return;
    }
    // La zone a pu changer de taille : les bouilles suivent son petit côté.
    var cote = Math.min(seul.clientWidth, seul.clientHeight);
    var liste = gens || [];
    Array.prototype.forEach.call(seul.querySelectorAll('.bo-clb'), function (b) {
      b.style.width = cote + 'px';
      b.style.height = cote + 'px';
      var y = parseFloat(b.style.top) || 0;
      b.style.top = Math.min(y, Math.max(0, seul.clientHeight - cote)) + 'px';
      // Et le DESSIN suit l'état courant : `poserBouille` ne refait rien si
      // rien n'a bougé.
      var m = dansListe(liste, b.getAttribute('data-qui'));
      if (m) poserBouille(b, m.bouille, m.pseudo, m.humeur);
    });
  }

  // La scène du light (le lecteur Flash) ne doit jamais partir avec l'écran
  // qui la loge : on la remet dans la colonne avant de retirer celui-ci.
  function rendreScene(ecran) {
    var scene = ecran.querySelector('#bouille-overlay-stage');
    ecran.classList.remove('bo-anime');   // sa vignette figée revient
    // La colonne de CETTE fenêtre-là : chaque cadre a sa scène et son lecteur.
    var col = ecran.closest ? ecran.closest('#bouille-overlay') : null;
    if (scene && col) { scene.classList.remove('joue'); col.appendChild(scene); }
  }

  /*
   * Un bouton par fenêtre de conversation : la colonne d'icônes appartient à
   * la fenêtre, pas au bureau.
   *
   * `box.whining` (0x313e5) pose TROIS questions avant d'envoyer quoi que ce
   * soit, et l'on repose les mêmes ici — le serveur les repose de son côté,
   * mais autant dire non tout de suite plutôt que d'aller le demander :
   *
   *   · salon public seulement ;
   *   · pas d'appel si un modérateur est déjà là (`userList.modePresent`) ;
   *   · une minute de repos entre deux appels.
   *
   * Puis l'alerte d'époque et ses trois boutons — « Oui », « Non »,
   * « C'est quoi ? » (qui ouvre l'aide à la rubrique « appel »).
   */
  var APPEL_MODO_REPOS = 60000;         // `now − lastCallModerator < 60000`
  var dernierAppelModo = 0;

  function warningSalon(salon) {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'chat-warning';
    b.className = 'icon-btn bare';
    b.title = T('bureau.prevenirModerateurs', 'Prévenir les modérateurs');
    // Dans le salon des animations, quand l'équipe est déjà là, le bouton
    // devient le MICRO des animations (cf. `majBoutonAnims` du light) :
    // il ouvre ou range le calendrier au lieu de prévenir qui est présent.
    b.addEventListener('click', function () {
      if (b.classList.contains('anims') && window.basculerAnims) window.basculerAnims(salon);
      else appelerLesModerateurs(salon);
    });
    return b;
  }

  // Un appel qui ne part pas : une alerte, donc en rouge, avec son seul « OK ».
  function refuserAppel(texte) {
    questionRouge(T('bureau.erreur', 'Erreur'), texte, T('commun.ok', 'OK'), '', function () {});
  }
  function appelerLesModerateurs(salon) {
    var S = window.SalonsBureau;
    if (!S || !S.appelerModerateur) return;
    var g = salon || (S.courant && S.courant());
    if (!S.estPublic || !S.estPublic(g)) {
      return refuserAppel(T('bureau.modoSalonsPublics', "Cette action n'est disponible que sur les salons publics."));
    }
    if (S.moderateurPresent && S.moderateurPresent(g)) {
      return refuserAppel(T('bureau.modoDejaLa', 'Un ou plusieurs modérateurs sont déjà présents sur ce salon.'));
    }
    if (dernierAppelModo && Date.now() - dernierAppelModo < APPEL_MODO_REPOS) {
      return refuserAppel(T('bureau.modoDejaPrevenus', 'Vous venez de prévenir les modérateurs !'));
    }
    // `chat.call_moderator`, mot pour mot, dans la petite fenêtre de
    // « Nouveau dossier » — en ROUGE : on sonne l'alarme.
    questionRouge(T('bureau.prevenirModerateurs', 'Prévenir les modérateurs'),
      T('bureau.modoConfirmer', "Etes-vous sûr de vouloir prévenir les modérateurs qu'il y a un problème"
        + " sur ce salon ?<br><b>Attention !</b> à n'utiliser qu'en cas de véritable"
        + ' problème. Tout abus sera puni.'),
      T('bureau.oui', 'Oui'), T('bureau.non', 'Non'),
      function () {
        dernierAppelModo = Date.now();
        S.appelerModerateur(g);
      });
  }

  /*
   * LA PETITE FENÊTRE DE « NOUVEAU DOSSIER », EN ROUGE, POUR UNE QUESTION
   * GRAVE : le texte (du HTML de nos traductions, jamais d'un
   * joueur), puis deux gélules rouges, « oui » et « non », sur toute
   * la largeur. Pas de mise en onglet : seule la croix, qui vaut « non ».
   */
  // `refuser`, facultatif : ce qu'on fait d'un « non ». Sans `non`, un seul
  // bouton : c'est une alerte, qu'on lit et qu'on ferme.
  function questionRouge(titre, html, oui, non, faire, refuser) {
    return fenetreQuestion('fb-rouge', '', titre, html, oui, non, faire, refuser);
  }
  /*
   * LA MÊME, EN BLANC, pour ce qui n'alarme pas : acheter, offrir, un accusé.
   * Le blanc de la fenêtre d'un salon, sans rien dedans que le texte et ses
   * gélules roses. `picto` : l'image de la pastille, facultative.
   */
  function questionBlanche(titre, html, oui, non, faire, refuser, picto) {
    return fenetreQuestion('fb-blanc', picto, titre, html, oui, non, faire, refuser);
  }
  // Rend de quoi la refermer sans répondre (ce qui vaut « non »).
  function fenetreQuestion(habit, picto, titre, html, oui, non, faire, refuser) {
    if (!actif) {
      var tmp = document.createElement('div');
      tmp.innerHTML = html;
      if (!non) { window.alert(tmp.textContent); faire(); }
      else if (window.confirm(tmp.textContent)) faire(); else if (refuser) refuser();
      return function () {};
    }
    var id = 'fb-question-' + (++alerteSeq);
    var p = document.createElement('div');
    p.id = id;
    p.className = 'fb-nom-panneau ' + habit;
    var texte = document.createElement('p');
    texte.className = 'lx-texte';
    texte.innerHTML = html;
    var pied = document.createElement('div');
    pied.className = 'qa-rang';
    var bOui = document.createElement('button');
    bOui.type = 'button';
    bOui.className = habit === 'fb-rouge' ? 'lx-fermer' : '';
    bOui.textContent = oui;
    var bNon = document.createElement('button');
    bNon.type = 'button';
    bNon.className = bOui.className;     // les deux gélules sont pareilles
    bNon.textContent = non;
    pied.appendChild(bOui);
    if (non) pied.appendChild(bNon); else pied.classList.add('seul');
    p.appendChild(texte);
    p.appendChild(pied);
    $('#app').appendChild(p);
    RUBRIQUES[id] = {
      panneau: '#' + id, titre: titre, fruit: 'winAlert',
      l: 280, h: 160, fixe: true, min: minFenetre(240, 120), centre: true, sansOnglet: true,
    };
    var fini = false;
    var partir = function (valider) {
      if (fini) return;
      fini = true;
      fermerFenetre(id);
      delete RUBRIQUES[id];
      p.remove();
      if (valider) faire(); else if (refuser) refuser();
    };
    bOui.addEventListener('click', function () { partir(true); });
    bNon.addEventListener('click', function () { partir(false); });
    p.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); partir(false); }
    });
    ouvrirFenetre(id);
    var f = fenetres[id];
    if (f && f.fen) {
      f.fen.classList.add('fen-par-dessus');
      var croix = f.fen.querySelector('.fen-btn.fermer');
      if (picto) f.pastille.style.backgroundImage = 'url("' + picto + '")';
      if (croix) croix.addEventListener('click', function () { partir(false); });
    }
    (non ? bNon : bOui).focus();
    return function () { partir(false); };
  }

  function enTeteDossier(nom, bloc) {
    var t = document.createElement('button');
    t.type = 'button';
    t.className = 'sl-titre';
    t.innerHTML = '<span class="plaque"></span><span class="bout"></span><span class="nom"></span>';
    t.querySelector('.nom').textContent = nom;
    t.addEventListener('click', function () { bloc.classList.toggle('replie'); });
    return t;
  }

  /*
   * LE CARNET, LU UNE FOIS POUR TOUS CEUX QUI L'AFFICHENT.
   *
   * D'époque, un contact ne porte PAS sa bouille dans le listing : `/ff/ls`
   * ne rend que l'adresse, et `IconFileBox` va chercher le reste au fil de
   * l'eau —
   *
   *     if(this.type == "contact" && this.name.indexOf("@") < 0){
   *       _global.mainCnx.atrace(this.name, this, "onStatusObj", false);
   *     }
   *
   * — un abonnement au statut de chacun sur la socket du chat, qui rend
   * `{fbouille, status, presence}` et fait vivre l'icône. Le portage n'a pas
   * cette poussée : il lit `/api/light/contacts`, qui donne la même chose
   * d'un coup pour tout le carnet ET la liste noire. Une seule requête sert
   * donc la bande latérale et les deux fenêtres.
   */
  var carnet = { dossiers: [], contacts: [], noire: [] };
  var fiches = {};                       // adresse en minuscules → la fiche

  function noterFiches(d) {
    fiches = {};
    var tout = (d.contacts || []).concat(d.noire || []);
    (d.dossiers || []).forEach(function (f) { tout = tout.concat(f.contacts || []); });
    tout.forEach(function (c) {
      if (c && c.addr) fiches[String(c.addr).toLowerCase()] = c;
      if (c && c.pseudo) fiches[String(c.pseudo).toLowerCase() + '@frutiparc.com'] = c;
    });
  }

  /*
   * LE CARNET SE MET À L'ÉCOUTE. D'époque le serveur pousse le statut de chaque
   * contact (`onStatusObj`) et `userSlot` change d'icône sur-le-champ. Le
   * portage n'avait jamais demandé cette poussée — d'où la relecture toutes
   * les trente secondes, et des voyants en retard d'une demi-minute. La trame
   * `trace` existe pour ça : elle abonne, et répond aussitôt avec l'état
   * courant. On lui donne tout le carnet, liste noire comprise.
   */
  function suivreLeCarnet(d) {
    if (!window.StatutsLight) return;
    var noms = [];
    var prendre = function (c) {
      if (!c || !c.pseudo) return;
      noms.push(c.pseudo);
      StatutsLight.amorcer(c.pseudo, c.enLigne, c.jeu, c.absence);
    };
    (d.contacts || []).forEach(prendre);
    (d.noire || []).forEach(prendre);
    (d.dossiers || []).forEach(function (f) { (f.contacts || []).forEach(prendre); });
    StatutsLight.suivre(noms);
  }

  // L'ACTIVITÉ D'UN CONTACT, telle que le fil la connaît — et à défaut, telle
  // que la dernière page l'a dite.
  function activiteDe(c) {
    var st = (window.StatutsLight && c && c.pseudo) ? StatutsLight.de(c.pseudo) : null;
    if (st && st.connu) return st;
    return { enLigne: !!(c && c.enLigne), jeu: (c && c.jeu) || '',
      absence: (c && c.absence) || '' };
  }

  // La case du carnet en fenêtre : elle n'a ni voyant ni pastille, seulement
  // l'infobulle et le liseré des connectés — mais elle dit la même chose.
  function habillerCaseContact(c, f) {
    var a = activiteDe(f);
    var nom = (f && f.pseudo) || '';
    c.title = nom + ' — ' + (a.jeu ? libelleJeu(a.jeu)
      : (a.absence && ABSENCE_NOM[a.absence] ? ABSENCE_NOM[a.absence].toLowerCase()
        : (a.enLigne ? T('bureau.enLigneMin', 'en ligne') : T('bureau.horsLigneMin', 'hors ligne'))));
    c.classList.toggle('en-ligne', a.enLigne);
  }

  // Un voyant a bougé : on rhabille ce que cette personne occupe à l'écran —
  // la bande latérale, et les fenêtres du carnet si elles sont ouvertes.
  function majStatutContact(cle) {
    var sel = '[data-frutiz="' + String(cle).replace(/"/g, '') + '"]';
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (n) {
      if (!n._fbFiche) return;
      if (n.classList.contains('sl-contact')) habillerLigneContact(n, n._fbFiche);
      else habillerCaseContact(n, n._fbFiche);
    });
  }

  // La fiche d'une adresse OU d'un pseudo — c'est l'un ou l'autre selon d'où
  // vient l'icône (`<e u="bob">bob@frutiparc.com</e>` porte les deux).
  function ficheDe(qui) {
    var s = String(qui || '').toLowerCase();
    return fiches[s] || fiches[s.split('@')[0] + '@frutiparc.com'] || null;
  }

  var carnetEnCours = null;
  function lireCarnet() {
    var sid = (window.state && window.state.sid) || '';
    carnetEnCours = fetch('/api/light/contacts?sid=' + encodeURIComponent(sid),
      { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        carnetEnCours = null;
        if (d && d.ok) { carnet = d; noterFiches(d); suivreLeCarnet(d); }
        dessinerCarnetLateral(carnet);
        return carnet;
      })
      .catch(function () { carnetEnCours = null; return carnet; });
    return carnetEnCours;
  }

  // Un seul aller-retour à la fois : deux fenêtres qui s'ouvrent coup sur coup
  // n'en demandent pas deux.
  function carnetPret() { return carnetEnCours || lireCarnet(); }

  function chargerContacts() { lireCarnet(); }

  function dessinerCarnetLateral(d) {
    var liste = $('#side-list .sl-liste');
    if (!liste) return;
    // `element.open` survit à `buildList` : un dossier replié le reste quand
    // la liste se refait. On note donc l'état avant de tout jeter.
    var replies = {};
    Array.prototype.forEach.call(liste.querySelectorAll('.sl-dossier'), function (b) {
      if (b.classList.contains('replie')) replies[b.getAttribute('data-nom')] = true;
    });
    liste.textContent = '';
    if (!d) return;
    // Carnet vide : la bande reste BLANCHE, sans un mot. C'est ce que fait le
    // SWF — `buildList` ne parcourt rien et n'écrit rien.
    (d.dossiers || []).forEach(function (f) {
      var bloc = document.createElement('div');
      bloc.className = 'sl-dossier';
      bloc.setAttribute('data-nom', f.nom);
      if (replies[f.nom]) bloc.classList.add('replie');
      var contenu = document.createElement('div');
      contenu.className = 'sl-contenu';
      (f.contacts || []).forEach(function (c) { contenu.appendChild(ligneContact(c)); });
      bloc.appendChild(enTeteDossier(f.nom, bloc));
      bloc.appendChild(contenu);
      liste.appendChild(bloc);
    });
    (d.contacts || []).forEach(function (c) { liste.appendChild(ligneContact(c)); });
  }


  // ── LA MESSAGERIE ────────────────────────────────────────────────────────
  //
  // D'époque ce ne sont pas trois vues d'une même fenêtre mais TROIS fenêtres :
  // la boîte de réception est un EXPLORATEUR (la fenêtre jaune, `winExplorer`),
  // lire un courrier ouvre `winViewMail` (500 × 400) et en écrire un ouvre
  // `winMail`. Le light n'a qu'un panneau `#mail-panel` à reparenter : on y
  // rejoue les trois GABARITS, l'un après l'autre.
  //
  // LA BOÎTE — `box.Explorer.init` monte le type de dossier :
  //
  //     flNewDirectory = false ; flRemoveAll = false ; flMail = true
  //     styleName      = "frFileStandard"                     (le jaune)
  //     lister         = [ {De|À, 140}, {Sujet, 200, big}, {Date, 80} ]
  //     currentSort    = { field: "date", sens: "DESC" }
  //
  // et `win.Explorer.displayList` passe le gabarit « mail » : chaque entrée
  // devient un `fileIconDetail` — l'icône, puis les trois colonnes.
  //
  // Relevé 1:1 (fenêtre en x 486..896 / y 146..546, soit 411 × 401) :
  //   · le bandeau des colonnes est une BOÎTE à lui — contour 2 px #DDDDDD,
  //     liseré 2 px #EAEA0F, chair #F9F977 sous le reflet, 18 px de haut ;
  //   · le champ dessous a la même écorce, chair #F8F866 ;
  //   · une rangée fait 22 px, la suivante s'en sépare d'un trait #EAEA0F ;
  //   · les colonnes se séparent de 2 px de #F1F13B, à 140 et à « largeur−80 » ;
  //   · l'encre du bandeau est #404000, celle des rangées #5A5A00.
  var MAIL_COLONNES = [
    { cle: 'qui', titre: T('bureau.mailExpediteur', 'Expéditeur'),
      titreEnvoi: T('bureau.mailDestinataire', 'Destinataire'), tri: 'from', l: 140 },
    { cle: 'subject', titre: T('bureau.mailColSujet', 'Sujet'), tri: 'name', big: true },
    { cle: 'date', titre: T('bureau.mailColDate', 'Date'), tri: 'date', l: 80 },
  ];
  var mailTri = { champ: 'date', desc: true };   // `currentSort` en mode mail
  var mailHabille = false;

  function navBouton(image, titre, faire) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ex-nav-but mx-nav-but';
    b.title = titre;
    b.textContent = titre;
    b.style.backgroundImage = "url('/frutiz/sprites/" + image + ".svg')";
    b.addEventListener('click', faire);
    return b;
  }

  /*
   * Les deux gabarits de citation, au mot près (lang_french.as) :
   *
   *   mail.reply_tpl   = '<br><br><b>--- En réponse au message ---</b><br>…'
   *   mail.forward_tpl = '<br><br><b>--- Message transféré ---</b><br>…'
   *
   * suivis de « Date : $d », « De : $f », « A : $t », « Sujet : $s », une
   * ligne vide, puis « $c ». Le courrier du portage est du texte simple d'un
   * bout à l'autre : les `<br>` deviennent des retours à la ligne et le gras
   * tombe, le reste ne bouge pas.
   *
   * `mail.reply_subject` = « Re: $s », `mail.forward_subject` = « Tr: $s » —
   * avec les deux-points COLLÉS, comme dans le SWF.
   *
   * Chaque gabarit est UNE clé de traduction, comme il était une seule entrée
   * de lang_french.as : l'anglais y met « Fwd: », « From: », « To: »… Le corps
   * du message cité, lui, ne se traduit jamais : il s'ajoute après.
   */
  function citerMail(quoi, ev) {
    var M = window.MessagerieLight;
    var m = M && M.lu && M.lu();
    if (!m) return;
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    var s = String(m.subject || '');
    var sujetCite = function (x) {
      return quoi === 'reply' ? T('bureau.mailSujetReponse', 'Re: {sujet}', { sujet: x })
        : T('bureau.mailSujetTransfert', 'Tr: {sujet}', { sujet: x });
    };
    var deja = quoi === 'reply' ? /^re\s*:/i : /^tr\s*:/i;
    // Le préfixe de la langue compte aussi (« Fwd: » en anglais) ; en
    // français, c'est celui d'époque et `deja` le reconnaissait déjà.
    var prefixe = sujetCite('').trim().toLowerCase();
    var dejaLa = deja.test(s) || s.toLowerCase().indexOf(prefixe) === 0;
    // `$d` vaut `Lang.formatDateString(date, "long")` dans les deux gabarits
    // (0xaec2b et 0xaed9b) : la date en toutes lettres, pas l'horodatage brut.
    var champs = { date: mailDateLongue(m.date), de: m.from || '', a: m.to || '', sujet: s };
    var corps = (quoi === 'reply'
      ? T('bureau.mailCitationReponse',
        '\n\n--- En réponse au message ---\nDate : {date}\nDe : {de}\nA : {a}\nSujet : {sujet}\n\n', champs)
      : T('bureau.mailCitationTransfert',
        '\n\n--- Message transféré ---\nDate : {date}\nDe : {de}\nA : {a}\nSujet : {sujet}\n\n', champs))
      + (m.body || m.text || '');
    // `reply` répond à l'expéditeur ; `forward` laisse le destinataire à
    // choisir — le SWF ouvre la fenêtre d'écriture avec le champ vide.
    M.ecrire(quoi === 'reply' ? (m.from || '') : '',
      dejaLa ? s : sujetCite(s || T('bureau.sansSujet', '(sans sujet)')), corps);
  }

  function habillerMail(panneau) {
    if (mailHabille || !panneau) return;
    mailHabille = true;
    // LA BARRE D'OUTILS (`initNavigatorIconList`) : pour une boîte aux lettres
    // `flNewDirectory` et `flRemoveAll` sont faux, `flUp` et `flMail` vrais —
    // deux boutons, la flèche du dossier parent et l'enveloppe.
    var nav = document.createElement('div');
    nav.className = 'mx-nav';
    nav.appendChild(navBouton('nav_up', T('bureau.dossierParent', 'Dossier parent'), function () {
      // Un second appui revient au dossier d'où l'on vient.
      if (panneau.classList.contains('mx-dossiers')) retitrerMail('liste');
      else dossiersMail();
    }));
    nav.appendChild(navBouton('nav_new_mail', T('bureau.ecrireCourrier', 'Écrire un courrier'), function () {
      if (window.MessagerieLight) MessagerieLight.ecrire('', '');
    }));
    panneau.insertBefore(nav, panneau.firstChild);

    // LE DOSSIER PARENT (`fileMng.messages`) : ses boîtes, en icônes, comme
    // n'importe quel dossier de l'explorateur. Leurs noms sont ceux du CLIENT,
    // par uid (stable) : on peut donc les traduire ici.
    var dossiers = document.createElement('div');
    dossiers.className = 'mx-champ mx-dossiers-champ';
    [['inbox', MAIL_DOSSIERS.inbox], ['outbox', MAIL_DOSSIERS.outbox],
      ['blackbox', MAIL_DOSSIERS.blackbox]].forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ex-slot mx-slot';
      b.innerHTML = '<img alt=""><span></span>';
      b.querySelector('img').src = '/frutiz/sprites/ico_dossier_' + d[0] + '.svg';
      b.querySelector('span').textContent = d[1];
      b.addEventListener('click', function () {
        panneau.classList.remove('mx-dossiers');
        if (window.MessagerieLight) MessagerieLight.charger(d[0]);
      });
      dossiers.appendChild(b);
    });
    panneau.insertBefore(dossiers, $('#mail-vue-liste'));

    // LE BANDEAU DES COLONNES, sa propre boîte au-dessus du champ.
    var entete = document.createElement('div');
    entete.className = 'mx-entete';
    MAIL_COLONNES.forEach(function (c) {
      var t = document.createElement('button');
      t.type = 'button';
      t.className = 'mx-col' + (c.big ? ' big' : '');
      t.setAttribute('data-col', c.cle);
      if (!c.big) t.style.width = c.l + 'px';
      t.innerHTML = '<span class="t"></span><i class="fl"></i>';
      t.addEventListener('click', function () {
        // Un second clic sur la même colonne retourne le sens.
        if (mailTri.champ === c.tri) mailTri.desc = !mailTri.desc;
        else { mailTri.champ = c.tri; mailTri.desc = (c.tri === 'date'); }
        majMessagerie(mailDerniere, mailDossierVu);
      });
      entete.appendChild(t);
    });
    var vue = $('#mail-vue-liste');
    if (vue) vue.insertBefore(entete, $('#mail-liste'));

    /*
     * LA BARRE DU BAS DE LA LECTURE. `win.ViewMail.attachEndButton` (0xc8e72)
     * la compose en XML, et il n'y a rien à interpréter :
     *
     *   <b t="{mail.move_to_recyclebin}" l="butPushStandard" m="moveToRecycleBin"/>
     *   <s b="1"/>                                     ← un espace ÉLASTIQUE
     *   <b t="{mail.reply}"   l="butPushStandard" m="reply"/>
     *   <s w="8"/>
     *   <b t="{mail.forward}" l="butPushStandard" m="forward"/>
     *
     * Les trois libellés sortent de lang_french.as, et deux d'entre eux
     * n'étaient pas ceux qu'on affichait : `mail.move_to_recyclebin` vaut
     * « Supprimer » (et non « Mettre à la corbeille »), `mail.forward` vaut
     * « Transférer » (et non « Faire suivre »). Le troisième bouton manquait
     * tout court.
     *
     * Le « Retour » du light n'existait pas d'époque — les trois fenêtres se
     * fermaient — mais il n'a nulle part où aller ici : il passe en tête.
     */
    var pou = $('#mail-supprimer');
    if (pou) pou.textContent = T('bureau.mailSupprimer', 'Supprimer');
    // Les chevrons du gabarit tactile n'ont pas d'équivalent d'époque : un
    // `butPushStandard` ne porte que son mot.
    var ret = $('#mail-retour');
    if (ret) ret.textContent = T('bureau.mailRetour', 'Retour');
    var ann = $('#mail-annuler');
    if (ann) ann.textContent = T('commun.annuler', 'Annuler');
    var env = $('#mail-envoyer');
    if (env) env.textContent = T('bureau.mailEnvoyer', 'Envoyer');

    // RÉPONDRE ET TRANSFÉRER CITENT LE MESSAGE. `mail.reply_tpl` et
    // `mail.forward_tpl` (lang_french.as) sont deux gabarits à quatre
    // substitutions — $d la date, $f l'expéditeur, $t le destinataire,
    // $s le sujet, $c le corps — que le SWF pose dans le nouveau message.
    // Le light répondait sur une page blanche.
    var rep = $('#mail-repondre');
    // `mail.reply` : le mot du bouton, posé ici comme les trois autres.
    if (rep) rep.textContent = T('bureau.mailRepondre', 'Répondre');
    if (rep && !rep.dataset.epoque) {
      rep.dataset.epoque = '1';
      rep.addEventListener('click', citerMail.bind(null, 'reply'), true);
    }
    if (rep && !$('#mail-transferer')) {
      var tr = document.createElement('button');
      tr.type = 'button';
      tr.className = 'ma-btn';
      tr.id = 'mail-transferer';
      tr.textContent = T('bureau.mailTransferer', 'Transférer');
      tr.addEventListener('click', citerMail.bind(null, 'forward'));
      rep.parentNode.insertBefore(tr, rep.nextSibling);
    }

    // L'EN-TÊTE DE LECTURE (`win.ViewMail.attachInfo`) : quatre lignes de 20,
    // étiquette de 60 alignée à DROITE — Date, De, À, Sujet. Le light n'en
    // affiche que trois valeurs ; on monte le gabarit complet et on le
    // remplit à l'ouverture.
    var lect = $('#mail-vue-lecture');
    if (lect) {
      var info = document.createElement('div');
      info.className = 'mx-info';
      // Les étiquettes portent leurs DEUX-POINTS, et le « A » n'a pas
      // d'accent : `mail.date` = « Date : », `mail.from` = « De : »,
      // `mail.to` = « A : », `mail.subject` = « Sujet : » (lang_french.as).
      [['date', T('bureau.mailDate', 'Date :')], ['from', T('bureau.mailDe', 'De :')],
        ['to', T('bureau.mailA', 'A :')], ['subject', T('bureau.mailSujet', 'Sujet :')]].forEach(function (l) {
        var ligne = document.createElement('div');
        ligne.className = 'mx-ligne';
        ligne.innerHTML = '<span class="mx-lab"></span><span class="mx-val" data-champ="'
          + l[0] + '"></span>';
        ligne.querySelector('.mx-lab').textContent = l[1];
        info.appendChild(ligne);
      });
      lect.insertBefore(info, lect.firstChild);
    }

    // L'EN-TÊTE DE RÉDACTION (`win.Mail.attachInfo`) : trois lignes de 20,
    // étiquette de 60 — De (en clair, sur fond), À, Sujet. Le light a déjà les
    // deux champs ; il lui manque la ligne « De », que `preInit` remplit avec
    // « pseudo <pseudo@frutiparc.com> ».
    var form = $('#mail-vue-ecriture .mail-form');
    if (form && !form.querySelector('.mx-de')) {
      var de = document.createElement('div');
      de.className = 'mx-de';
      de.innerHTML = '<span class="mx-lab"></span><span class="mx-val"></span>';
      de.querySelector('.mx-lab').textContent = T('bureau.mailDe', 'De :');
      var moi = (window.state && window.state.user) || '';
      de.querySelector('.mx-val').textContent = moi + ' <' + moi + '@frutiparc.com>';
      form.insertBefore(de, form.firstChild);
    }
    // Les deux étiquettes du light prennent elles aussi les mots du SWF. On
    // les réécrit ICI, et pas dans light.html : le gabarit tactile garde les
    // siens (« À », « Sujet »), qui vont mieux à une colonne de champs.
    var lblA = $('#mail-vue-ecriture .mail-form label[for="mail-a"]');
    if (lblA) lblA.textContent = T('bureau.mailA', 'A :');
    var lblS = $('#mail-vue-ecriture .mail-form label[for="mail-sujet"]');
    if (lblS) lblS.textContent = T('bureau.mailSujet', 'Sujet :');

    /*
     * LA BARRE DE STYLE (`win.Mail.attachEditTool`, 0x78048).
     *
     * Un `cpDocument` de 28 px, style `frSystem`, dont le `lineList` tient —
     * après le retournement d'InitArray (0x781a5) — dans cet ordre :
     *
     *   {type:'link', link:'butFlag', width:20,
     *    param:{variable:'flBold',      link:'butFlagSmallPink', frame:2}}
     *   … idem flItalic (image 3) et flUnderline (image 4)
     *   {type:'spacer', big:1}
     *   {type:'comboBox', width:100, dy:4,
     *    param:{variable:'textSize', def:'normal', text:Lang.fv('mail.font_size')}}
     *
     * `win.Mail.endInit` (0x77d4d) les branche sur un `AdvancedTextInput` :
     *   {field: mainDoc.console.content, docPanel: panelToolDoc,
     *    btBold:'flBold', btItalic:'flItalic', btUnderline:'flUnderline',
     *    cbColor:'', cbSize:'textSize'}
     * et le champ du corps porte `fieldProperty.html = true` — d'époque le
     * message EST du HTML, que `box.Mail.sendMail` fait passer par
     * `FEString.simplifyHTML` avant de l'envoyer.
     *
     * ÉCART ASSUMÉ : le courrier du portage est du texte simple d'un bout à
     * l'autre (le lecteur écrit `textContent`, et ce lecteur est PARTAGÉ avec
     * le gabarit tactile, qui ne doit pas bouger). Les trois drapeaux et le
     * menu des corps agissent donc sur TOUT le champ, à l'écran seulement :
     * la mise en forme ne survit pas à l'envoi. La rendre réelle demande
     * d'ouvrir le corps à une liste blanche d'époque (`<b> <i> <u> <br>
     * <font size>`) des DEUX côtés — c'est un changement à part.
     */
    var form2 = $('#mail-vue-ecriture .mail-form');
    if (form2 && !form2.querySelector('.mx-outils')) {
      var outils = document.createElement('div');
      outils.className = 'mx-outils';
      MAIL_DRAPEAUX.forEach(function (f) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mx-flag mx-flag-' + f[0];
        b.title = f[2];
        b.textContent = f[2];
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          var on = b.getAttribute('aria-pressed') !== 'true';
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          var champ = $('#mail-texte');
          if (champ) champ.classList.toggle('mx-' + f[1], on);
        });
        outils.appendChild(b);
      });
      var esp = document.createElement('span');
      esp.className = 'mx-outils-esp';
      outils.appendChild(esp);
      var taille = document.createElement('select');
      taille.className = 'mx-taille';
      taille.id = 'mail-taille';
      taille.title = T('bureau.mailTailleTexte', 'Taille du texte');
      MAIL_CORPS.forEach(function (t) {
        var o = document.createElement('option');
        o.value = String(t[1]);
        o.textContent = t[0];
        taille.appendChild(o);
      });
      taille.value = '12';                 // « Normal », le `def` du comboBox
      taille.addEventListener('change', function () {
        var champ = $('#mail-texte');
        if (champ) champ.style.fontSize = taille.value + 'px';
      });
      outils.appendChild(taille);
      form2.insertBefore(outils, $('#mail-texte'));
    }

    // LA CASE « garder une copie » (`attachEndButton`, 0x784b0) :
    // `{type:'checkBox', width:210, param:{variable:'savetooutbox',
    // text: Lang.fv('mail.add_in_outbox')}}`, cochée par défaut — c'est ce
    // que `box.Mail.sendMail` relaie au serveur dans `o` (0x8a9d6).
    var barre = $('#mail-vue-ecriture .mail-actions');
    if (barre && !barre.querySelector('.mx-copie')) {
      var lab = document.createElement('label');
      lab.className = 'mx-copie';
      lab.innerHTML = '<input type="checkbox" id="mail-copie" checked><span></span>';
      lab.querySelector('span').textContent = MAIL_COPIE;
      barre.insertBefore(lab, barre.firstChild);
    }
  }

  // `mail.font_size` (lang_french.as) : les sept mots du `comboBox`, du plus
  // gros au plus petit. Les corps ne se devinent pas — `AdvancedTextInput`
  // les porte en clair (0x7970d) : `cbSizeEqui = [6, 8, 10, 12, 14, 16, 18]`,
  // que l'InitArray retourne en [18, 16, 14, 12, 10, 8, 6]. Le quatrième,
  // « Normal », vaut donc 12 — la taille de départ du champ
  // (`tFormat.size = 12`, 0x796cc), et son encre est 3364113 = #335511.
  var MAIL_CORPS = [[T('bureau.mailTropGros', 'Trop gros'), 18], [T('bureau.mailTresGros', 'Très gros'), 16],
    [T('bureau.mailGros', 'Gros'), 14], [T('bureau.mailNormal', 'Normal'), 12], [T('bureau.mailPetit', 'Petit'), 10],
    [T('bureau.mailTresPetit', 'Très petit'), 8], [T('bureau.mailIllisible', 'Illisible'), 6]];
  var MAIL_DRAPEAUX = [['gras', 'g', T('bureau.mailGras', 'Gras')], ['italique', 'i', T('bureau.mailItalique', 'Italique')],
    ['souligne', 's', T('bureau.mailSouligne', 'Souligné')]];
  var MAIL_COPIE = T('bureau.mailCopie', 'Ajouter dans "Messages envoyés"');

  var mailDerniere = [], mailDossierVu = 'inbox';

  /**
   * La LISTE, au gabarit « mail » de l'explorateur.
   *
   * `box.Explorer` trie côté client (`currentSort`), et le SWF ne recharge
   * rien pour cela : on fait de même sur la liste que le light vient de
   * recevoir.
   */
  function majMessagerie(liste, dossier) {
    var panneau = $('#mail-panel');
    if (!panneau || !actif) return;
    habillerMail(panneau);
    mailDerniere = liste || [];
    mailDossierVu = dossier || 'inbox';
    var envoi = (mailDossierVu === 'outbox');
    // `lister` change de première colonne selon la boîte : « Expéditeur » à
    // l'arrivée, « Destinataire » au départ.
    Array.prototype.forEach.call(panneau.querySelectorAll('.mx-col'), function (t, i) {
      var c = MAIL_COLONNES[i];
      t.querySelector('.t').textContent = (envoi && c.titreEnvoi) ? c.titreEnvoi : c.titre;
      t.classList.toggle('trie', mailTri.champ === c.tri);
      t.classList.toggle('desc', mailTri.desc);
    });
    var champ = $('#mail-liste');
    if (!champ) return;
    var rangs = mailDerniere.slice();
    var sens = mailTri.desc ? -1 : 1;
    rangs.sort(function (a, b) {
      var va, vb;
      if (mailTri.champ === 'date') { va = a.date || ''; vb = b.date || ''; }
      else if (mailTri.champ === 'name') { va = (a.subject || '').toLowerCase(); vb = (b.subject || '').toLowerCase(); }
      else { va = ((envoi ? a.to : a.from) || '').toLowerCase(); vb = ((envoi ? b.to : b.from) || '').toLowerCase(); }
      return va < vb ? -sens : va > vb ? sens : 0;
    });
    champ.textContent = '';
    rangs.forEach(function (m) {
      var r = document.createElement('button');
      r.type = 'button';
      r.className = 'mx-rang' + (!m.read && !envoi ? ' neuf' : '');
      var ico = document.createElement('i');
      ico.className = 'mx-ico';
      r.appendChild(ico);
      [envoi ? (m.to || '?') : (m.from || '?'), m.subject || T('bureau.sansSujet', '(sans sujet)'),
        mailDateCourte(m.date)].forEach(function (txt, i) {
        var c = document.createElement('span');
        c.className = 'mx-cell' + (MAIL_COLONNES[i].big ? ' big' : '');
        if (!MAIL_COLONNES[i].big) c.style.width = MAIL_COLONNES[i].l + 'px';
        c.textContent = txt;
        r.appendChild(c);
      });
      r.addEventListener('click', function () {
        if (window.MessagerieLight) MessagerieLight.ouvrir(m.uid);
      });
      champ.appendChild(r);
    });
  }

  /**
   * `win.ViewMail.setMail` : les quatre champs de l'en-tête, dans l'ordre.
   *
   * `box.ViewMail.init` compose les deux adresses avec
   * `FPString.toDisplayMail` — « pseudo <pseudo@frutiparc.com> ». On garde la
   * forme, elle dit d'un coup d'œil de qui vient le courrier et où il est allé.
   */
  function majLectureMail(m) {
    var panneau = $('#mail-panel');
    if (!panneau || !actif || !m) return;
    var moi = (window.state && window.state.user) || '';
    var adr = function (p) { return p ? (p + ' <' + p + '@frutiparc.com>') : ''; };
    var val = {
      // `win.ViewMail.setMail` (0xaeb22) demande le format « long », pas le
      // « numeric » de la liste : `Lang.formatDateString(date, "long")`.
      date: mailDateLongue(m.date),
      from: adr(m.from || (m.folder === 'outbox' ? moi : '')),
      to: adr(m.to || (m.folder === 'outbox' ? '' : moi)),
      subject: m.subject || T('bureau.sansSujet', '(sans sujet)'),
    };
    Array.prototype.forEach.call(panneau.querySelectorAll('.mx-val[data-champ]'), function (e) {
      e.textContent = val[e.getAttribute('data-champ')] || '';
    });
    // D'ÉPOQUE C'EST UNE FENÊTRE PAR MESSAGE : `win.ViewMail` porte le SUJET
    // en bandeau, pas le nom de la boîte. Le portage n'a qu'un panneau, mais
    // il peut au moins se retitrer — c'est ce que le bandeau annonce.
    retitrer('mail-panel', val.subject);
  }

  /*
   * Le bandeau suit la VUE, comme les trois fenêtres d'époque suivaient leur
   * classe : `win.Explorer` pour la boîte (titre = le dossier), `win.ViewMail`
   * pour la lecture (titre = le sujet), `win.Mail` pour l'écriture
   * (`mail.write_new_mail` = « Composer un nouveau message »).
   */
  var MAIL_DOSSIERS = {
    inbox: T('bureau.boiteReception', 'Boîte de réception'),
    outbox: T('bureau.messagesEnvoyes', 'Messages envoyés'),
    blackbox: T('bureau.indesirables', 'Indésirables'),
  };
  function retitrerMail(vue, dossier) {
    if (dossier) mailDossierVu = dossier;
    if (!actif) return;
    // Trois fenêtres d'époque dans un seul panneau : la classe dit LAQUELLE
    // on regarde, et la feuille de style rend à chacune ses couleurs (la
    // liste est un explorateur JAUNE, lire et écrire sont VERTES).
    var panneau = $('#mail-panel');
    if (panneau) {
      // Demander une vue, c'est quitter le choix du dossier (sinon un courrier
      // à écrire s'ouvrirait caché dessous).
      panneau.classList.remove('mx-dossiers');
      panneau.classList.toggle('mx-lit', vue === 'lecture');
      panneau.classList.toggle('mx-ecrit', vue === 'ecriture');
    }
    if (vue === 'ecriture') retitrer('mail-panel', T('bureau.composerMessage', 'Composer un nouveau message'));
    else if (vue === 'liste') retitrer('mail-panel', MAIL_DOSSIERS[mailDossierVu] || T('bureau.courrier', 'Courrier'));
  }

  /*
   * LE CHOIX DU DOSSIER (`fileMng.messages`) : les trois boîtes en icônes.
   * C'est là que s'ouvre la Messagerie, et là que mène la flèche du haut.
   */
  function dossiersMail() {
    var panneau = $('#mail-panel');
    if (!actif || !panneau) return;
    habillerMail(panneau);
    panneau.classList.add('mx-dossiers');
    retitrer('mail-panel', T('light.messagerie', 'Messagerie'));
  }

  // `but.icon.Detail.display` (0x524c7) : `dateDsp = Lang.formatDateString(
  // date, "numeric")`, et `date.format_numeric` vaut « $D/$N $H:$I »
  // (lang_french.as) — le quantième, le mois et l'heure. PAS D'ANNÉE : la
  // colonne d'époque n'en montre pas. C'est le style « jourHeure » de T.date :
  // « 27/08 20:17 » en français, « 08/27 20:17 » en anglais (le mois d'abord).
  function mailDateCourte(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s || ''));
    return m ? T.date(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), 'jourHeure') : String(s || '');
  }

  // `date.format_long` = « $a $d $m $H:$I » : le jour de la semaine en toutes
  // lettres, le quantième SANS zéro, le mois en toutes lettres, puis l'heure
  // et les minutes AVEC zéro — « jeudi 27 aout 20:17 ». Les douze mois et les
  // sept jours sortent de `lang_french.as`, « aout » compris, sans accent
  // circonflexe comme d'époque. Ces deux tables sont le FRANÇAIS : l'anglais
  // (« Thursday, August 27 20:17 ») vient de la clé `bureau.mailDateLongue`,
  // qui reçoit aussi les rangs du jour et du mois (`js`, `ms`).
  var MAIL_JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi',
    'samedi', 'dimanche'];
  var MAIL_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'décembre'];
  function mailDateLongue(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s || ''));
    if (!m) return String(s || '');
    // `$b` va de 1 (lundi) à 7 (dimanche) : le dimanche de `getDay()` vaut 0.
    var js = (new Date(+m[1], +m[2] - 1, +m[3]).getDay() + 6) % 7;
    return T('bureau.mailDateLongue', '{jour} {j} {mois} {heure}', {
      jour: MAIL_JOURS[js], j: Number(m[3]), mois: MAIL_MOIS[+m[2] - 1], heure: m[4] + ':' + m[5],
      js: js, ms: +m[2] - 1,
    });
  }


  // ── LA BOUTIQUE (`win.Shop`, `box.Shop`) ─────────────────────────────────
  //
  // `initFrameSet` monte la fenêtre en DEUX colonnes :
  //
  //   margin.left (140)  · `bar` : le compteur de kikooz (`cpCounter`, style
  //                        `frKikooz`, Verdana 14 GRAS en brun sombre, avec la
  //                        pièce `iconCounter`) et, calé à DROITE, deux
  //                        `butPushSmallWhite` — le journal des kikooz
  //                        (`uniqWinMng.open("kikoozLog")`) et « en obtenir »
  //                        (`box.obtainKikooz`) ;
  //                      · `menuFrame` : un `cpTree` de 140 de large, dont les
  //                        puces sont `shopBullet` — dossier fermé, dossier
  //                        ouvert.
  //   main               · `showFrame` → `menuInfoFrame`, un `cpDocument` au
  //                        style `frSheet` (le VERT) : la fiche de l'article ;
  //                      · `bar` → `pushKikooz`, la grande plaque orange
  //                        « OBTENIR DES KIKOOZ » (`butPushMoreKikooz`),
  //                        min 100 × 60, calée à droite.
  //
  // Relevé 1:1 (scratchpad/sr-1-boutique.png — fenêtre en x 8..483 / y 104..507,
  // soit 476 × 404) :
  //   · le compteur est une pilule de 26 px — contour 2 px #DDDDDD, liseré
  //     2 px #F3BE8C, chair #F8D5BC, encre #764A34 ;
  //   · la colonne de gauche fait 140, son arbre est une boîte blanche ;
  //   · la fiche a l'écorce verte : contour #DDDDDD, liseré #ADE76B, chair
  //     #CCF599 sous un reflet blanc, encre #5A7D33 ;
  //   · le gros bouton se pose sous la fiche, à droite.
  var boutiqueHabillee = false;

  function habillerBoutique(feuille) {
    if (boutiqueHabillee || !feuille) return;
    boutiqueHabillee = true;
    var haut = feuille.querySelector('#bo-haut');
    if (!haut) return;
    // LES DEUX PETITS BOUTONS BLANCS (`iconList`) : `butPushSmallWhite` porte
    // la plaque, et la bande d'icônes donne l'image — 20 le journal, 21 la
    // main qui en donne.
    var barre = document.createElement('div');
    barre.className = 'bq-icones';
    // Le premier bouton ouvre l'HISTORIQUE KIKOOZ — `box.KikoozLog` (0x8b46e),
    // `uniqWinMng.open("kikoozLog")`, titre `kikooz_log.title`. Il renvoyait
    // vers le Club, faute de fenêtre ; c'en est une maintenant, la même que
    // les deux autres journaux.
    // On passe par `activateTab`, PAS par `ouvrirFenetre` : c'est lui qui
    // déclenche le chargement du journal (`loadJournal`) avant de nous rendre
    // la main par `apresActivateTab`. Ouvrir la fenêtre directement montrerait
    // le panneau du journal précédent, ou un panneau vide.
    [['shop-ico-journal', T('bureau.historiqueKikooz', 'Historique Kikooz'), function () {
      if (window.activateTab) window.activateTab('kikoozlog');
      else ouvrirFenetre('kikoozlog');
    }], ['shop-ico-kikooz', T('bureau.obtenirKikooz', 'Obtenir des kikooz'), function () {
      window.open('/kikooz', '_blank');
    }]].forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bq-ico';
      b.title = d[1];
      b.textContent = d[1];
      b.innerHTML = '<i style="background-image:url(\'/frutiz/sprites/' + d[0] + '.svg\')"></i>';
      b.addEventListener('click', d[2]);
      barre.appendChild(b);
    });
    haut.appendChild(barre);

    // LA GRANDE PLAQUE, sous la fiche et à droite (`main.bar.pushKikooz`).
    var pied = document.createElement('div');
    pied.className = 'bq-pied';
    var gros = document.createElement('button');
    gros.type = 'button';
    gros.className = 'bq-plus';
    gros.title = T('bureau.obtenirKikooz', 'Obtenir des kikooz');
    gros.textContent = T('bureau.obtenirKikooz', 'Obtenir des kikooz');
    gros.addEventListener('click', function () { window.open('/kikooz', '_blank'); });
    pied.appendChild(gros);
    var corps = feuille.querySelector('#bo-corps');
    if (corps) corps.appendChild(pied);
  }

  /** Les paris aussi : la feuille entre dans une fenêtre, PUIS le cadre se
   *  charge — déplacer un cadre le recharge, autant ne le faire qu'une fois. */
  function ouvrirParis() {
    ouvrirFenetre('paris');
    if (window.ParisPorte) ParisPorte.charger();
  }

  /** La Pépinière : la même porte que les paris. */
  function ouvrirPepins() {
    ouvrirFenetre('pepins');
    if (window.PepinsPorte) PepinsPorte.charger();
  }

  /** Les quêtes : la feuille entre dans une fenêtre, puis Gromelin parle. */
  function ouvrirQuetes() {
    ouvrirFenetre('quetes');
    if (window.QuetesLight) QuetesLight.ouvert();
  }

  /** La question d'un animateur : le light donne le titre, qui dit le salon. */
  function ouvrirQuestion(titre) {
    ouvrirFenetre('question');
    retitrer('qa-panel', titre);
  }

  /** La boutique s'ouvre en FENÊTRE sur le bureau, pas en feuille. */
  function ouvrirBoutique() {
    // Une fenêtre NEUVE s'ouvre rayons repliés ; rappeler la tuile sur une
    // boutique déjà ouverte la remet au premier plan sans la replier.
    var neuve = !fenetres['shop-sheet'];
    ouvrirFenetre('boutique');
    if (window.MagasinLight && MagasinLight.charger) MagasinLight.charger(neuve);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LE FORUM — LA RUBRIQUE QUI SORTAIT DU BUREAU

     `win.Forum` (0x6e136) n'est pas une fenêtre du bureau : c'est un renvoi
     vers l'EXTÉRIEUR. Son `init` n'attache aucun contenu, il appelle le pont
     JavaScript de la page qui portait le lecteur Flash —

         getURL("javascript:fp_goURLResize('/fb/?sid=" + sid + "',1)")

     — puis pose sur le bureau un simple `ForumSlot` (le témoin qui dit « le
     forum est ouvert, là-bas »). L'ouverture réelle se fait à l'activation :

         onActivate:   cwm == "1" ? fp_resizeMe(1) : fp_activatePopupForum()
                       me.status.setInternal("forum")   // le voyant « lit le forum »
                       wallPaper.hide()
         onDeactivate: cwm == "1" ? fp_resizeMe(0) : (rien — la popup reste)
                       me.status.unsetInternal("forum")
         close:        fp_closeFrame(1) / fp_closePopupForum()

     Deux modes, donc : un CADRE dans la page (`cwm`, le mode « une seule
     fenêtre »), ou une VRAIE FENÊTRE de navigateur.

     LE PORTAGE A CHOISI LE PREMIER, et c'est un écart voulu. Le revival
     gardait la fenêtre de navigateur — ce que fait la page du lecteur Flash
     (`ruffle.html`, `fp_activatePopupForum`) —, mais le forum sortait alors du
     bureau dès qu'on cliquait sa tuile : plus de barre-titre à pastille, plus
     d'onglet, plus de bureau derrière. Il s'ouvre maintenant DANS la fenêtre
     principale comme les autres rubriques, avec sa fenêtre du bureau et son
     gabarit d'antan (860 × 640 — le forum a besoin de sa largeur).

     Et la sortie reste offerte : « Déporter », dans le menu de son onglet,
     l'envoie dans une fenêtre de navigateur à lui — exactement l'entrée que
     les jeux portés ont déjà. `ForumPorte` (light.html) tient cette
     fenêtre-là ; elle porte le même nom que celle du chemin Flash
     (`frutiparc_forum`), si bien que les deux bureaux ouvrent LA MÊME et que
     passer de l'un à l'autre ne laisse pas deux forums côte à côte.

     Le voyant « lit le forum » ne demande rien ici : c'est le serveur qui le
     pose en voyant passer `/fb/?sid=…` (server.js, route du forum) — la même
     chose qu'il faisait pour le cadre du light. */

  function forumDeporte() {
    return !!(window.ForumPorte && ForumPorte.ouverte());
  }
  function ouvrirForum(sujet) {
    // Déjà dehors : on ramène sa fenêtre, on n'ouvre pas une seconde lecture.
    if (forumDeporte()) { ForumPorte.viser(sujet); return true; }
    // Le chemin ordinaire d'une rubrique : le light bascule l'onglet, remplit
    // le cadre, et `apresActivateTab` nous rappelle pour en faire une fenêtre.
    // Un sujet demandé recharge le cadre dessus — c'est le light qui sait le
    // faire (`routerOuverture`), on ne le double pas ici.
    if (sujet && window.routerOuverture) { routerOuverture('forum', null, sujet); return true; }
    if (window.activateTab) activateTab('forum');
    else ouvrirFenetre('forum');
    return true;
  }
  // « Déporter » : le forum passe dans une fenêtre de navigateur, et QUITTE la
  // page — comme un jeu. Sa fenêtre du bureau se referme donc avec.
  function deporterForum() {
    if (!window.ForumPorte || !ForumPorte.deporter) return;
    if (!ForumPorte.deporter()) {
      alerte(T('bureau.forumBloque', 'Fenêtre bloquée : le navigateur a refusé d’ouvrir la fenêtre du forum.'));
      return;
    }
    if (fenetres['forum-panel']) fermerFenetre('forum-panel');
  }
  // Le « Fermer » du forum lui-même (`fp_closeFrame`, appelé sur la page qui
  // porte son cadre) : il referme la fenêtre du bureau.
  function fermerForum() {
    if (fenetres['forum-panel']) fermerFenetre('forum-panel');
  }

  /* ══════════════════════════════════════════════════════════════════════════
     « MES PRÉFÉRENCES » (`win.Pref` sprite#831, `box.Pref` 0xc9a6e)

     `box.Pref.init` demande `do/prefForm` en XML, `analysePrefForm` en fait un
     arbre de rubriques et de préférences, et `win.Pref.initFrameSet` (0x9146b)
     monte les trois cadres décrits dans la feuille de style : l'arbre blanc de
     140 à gauche, le document VERT (`frSheet`) à droite, et la barre du bas
     avec deux gélules roses.

     Le cycle d'édition vient du bytecode, et il n'est pas celui d'un panneau
     de réglages moderne :

       · `displayPref(pref)` remplit le document avec le formulaire de la
         préférence choisie ; `updateFromForm` (0xca16a) recopie le widget dans
         la COPIE de travail (`prefDetails[i].value`) ;
       · `useDefault` (0xca17f) remet TOUTES les préférences de la copie à leur
         `defVal` — sans rien enregistrer ;
       · `save` (0xca24e) fait `updateFromForm`, `userPref.setFromCopy`,
         `userPref.save()`… puis `close()`. La fenêtre se FERME en
         enregistrant.

     Rien n'est écrit avant « Enregistrer » : c'est un brouillon, et on le
     reproduit tel quel.

     Le serveur sert le MÊME formulaire aux deux clients — `/do/prefForm` pour
     le SWF, `/api/light/prefs` pour ici, tous deux bâtis sur `prefDefs`,
     `PREF_LABELS` et `PREF_CATEGORIES`. L'écriture passe par entrée, comme
     `prefsavepartial` : `/do/prefsave` écraserait la chaîne entière. */

  var prefHabillee = false;
  var prefEtat = null;     // { categories, valeurs, defauts, brouillon, choix }

  // Les rubriques que le serveur ne connaît pas : elles ne touchent pas au
  // compte mais au navigateur qui l'affiche (voir l'ÉCART ASSUMÉ en CSS) —
  // sauf la dernière, qui touche au compte mais n'a pas de préférence.
  // Chaque entrée montre une des cartes déjà présentes dans `#reg-corps`.
  //
  // Elles sont désignées par IDENTIFIANT, pas par rang : une carte ajoutée en
  // tête de `#reg-corps` décalait toutes les autres, et « Notifications »
  // ouvrait la carte du voisin. C'est arrivé deux fois.
  //
  // LA LANGUE n'a pas de carte dans `#reg-corps` : c'est le bureau qui dessine
  // son choix (`champLangue`). Son libellé est écrit dans les DEUX langues,
  // pour qu'on le trouve quelle que soit celle qu'on lit.
  var PF_LOCALES = [{
    name: T('bureau.prefCetAppareil', 'Cet appareil'),
    prefs: [
      { local: 'reg-carte-nuit', label: T('bureau.prefNuit', 'Le parc, la nuit') },
      { local: 'reg-carte-notifs', label: T('bureau.prefNotifications', 'Notifications') },
      { local: 'reg-carte-appli', label: T('bureau.prefAppli', "L'appli") },
      { local: 'reg-carte-diag', label: T('bureau.prefDiag', 'Rien ne sonne ?') },
    ],
  }, {
    name: T('bureau.prefMonCompte', 'Mon compte'),
    prefs: [
      { local: 'reg-carte-donnees', label: T('bureau.prefMesDonnees', 'Mes données') },
      { langue: true, label: 'Langue / Language',
        desc: T('bureau.prefLangueDesc', 'La langue du parc, pour ce compte. La page se recharge aussitôt.') },
    ],
  }];

  // ET L'INVERSE : une préférence de COMPTE qui a mieux à offrir qu'un widget.
  // L'accessoire par défaut vaut neuf caractères de queue d'état de bouille —
  // cela ne se tape pas, cela se choisit en vignettes ; la carte du mobile fait
  // déjà exactement cela, on la montre à sa place. La préférence garde sa
  // rubrique (« Apparence ») et son libellé, servis par le serveur.
  var CARTE_DE_PREF = { default_accessory: 'reg-carte-accessoire', default_pen: 'reg-carte-feutre' };

  function habillerReglages(panneau) {
    if (!panneau) return;
    // L'écorce ne se monte qu'une fois ; les VALEURS, elles, se relisent à
    // chaque ouverture — `box.Pref.init` redemande `do/prefForm` à chaque
    // fois, et une fenêtre rouverte ne doit pas rouvrir sur un vieux
    // brouillon.
    if (prefHabillee) { chargerPrefs(panneau); return; }
    prefHabillee = true;
    var boite = panneau.querySelector('.fenetre') || panneau;

    var fen = document.createElement('div');
    fen.className = 'pf-fen';
    var arbre = document.createElement('div');
    arbre.className = 'pf-arbre';
    var feuille = document.createElement('div');
    feuille.className = 'pf-feuille';
    var outils = document.createElement('div');
    outils.className = 'pf-outils';
    // `<b t="{pref.use_default}" …/><s w="10"/><b t="{pref.save}" …/>` — les
    // deux libellés sortent de lang_french.as (« Valeurs par défaut »,
    // « Enregistrer »), dans cet ordre.
    outils.appendChild(prefBouton(T('bureau.prefValeursDefaut', 'Valeurs par défaut'), prefUseDefault));
    outils.appendChild(prefBouton(T('bureau.prefEnregistrer', 'Enregistrer'), prefSave));
    fen.appendChild(arbre);
    fen.appendChild(feuille);
    fen.appendChild(outils);
    boite.appendChild(fen);

    // Les cartes de l'appli descendent dans le document vert : le JS du
    // mobile les cherche par identifiant, elles gardent donc les leurs.
    var corps = panneau.querySelector('#reg-corps');
    if (corps) feuille.appendChild(corps);

    chargerPrefs(panneau);
  }

  function prefBouton(libelle, action) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pf-but';
    b.textContent = libelle;
    b.addEventListener('click', action);
    return b;
  }

  function chargerPrefs(panneau) {
    var sid = jetonSid();
    if (!sid) return;
    fetch('/api/light/prefs?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return;
        prefEtat = {
          categories: (j.categories || []).concat(PF_LOCALES),
          defauts: j.defaults || {},
          // Le BROUILLON : `box.Pref.prefDetails`, la copie de travail que
          // seul « Enregistrer » reverse dans le compte.
          brouillon: Object.assign({}, j.values || {}),
          choix: null,
          panneau: panneau,
        };
        dessinerArbrePrefs();
        // `box.Pref.onPrefForm` finit par `displayPref()` sans argument :
        // le document reste vide tant qu'on n'a rien choisi.
        afficherPref(null);
      })
      .catch(function () {});
  }

  function dessinerArbrePrefs() {
    if (!prefEtat) return;
    var arbre = prefEtat.panneau.querySelector('.pf-arbre');
    if (!arbre) return;
    arbre.textContent = '';
    prefEtat.categories.forEach(function (cat) {
      var r = document.createElement('button');
      r.type = 'button';
      r.className = 'pf-rub';
      r.textContent = cat.name;
      arbre.appendChild(r);
      // `cp.Tree` ouvre tout : `analysePrefForm` ne pose pas `flOpen`, mais
      // les rubriques d'une fenêtre de préférences n'ont que deux niveaux et
      // le SWF les déplie d'un clic. Ici tout est visible d'emblée — une
      // rubrique repliée cacherait la moitié des réglages sans raison.
      (cat.prefs || []).forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pf-pref';
        b.textContent = p.label;
        b.addEventListener('click', function () { afficherPref(p); });
        arbre.appendChild(b);
      });
    });
    marquerPrefChoisie();
  }

  function marquerPrefChoisie() {
    if (!prefEtat) return;
    var arbre = prefEtat.panneau.querySelector('.pf-arbre');
    if (!arbre) return;
    var voulu = prefEtat.choix ? (prefEtat.choix.name || prefEtat.choix.local) : null;
    var i = 0;
    var boutons = arbre.querySelectorAll('.pf-pref');
    prefEtat.categories.forEach(function (cat) {
      (cat.prefs || []).forEach(function (p) {
        var cle = p.name || p.local;
        if (boutons[i]) boutons[i].classList.toggle('on', cle === voulu);
        i++;
      });
    });
  }

  /**
   * `win.Pref.displayPref` (0x9181b) : sans argument, il vide le document.
   * Avec une préférence, il monte son formulaire — et le formulaire lit la
   * COPIE (`prefDetails[i].value`), jamais la valeur enregistrée.
   */
  function afficherPref(p) {
    if (!prefEtat) return;
    var feuille = prefEtat.panneau.querySelector('.pf-feuille');
    if (!feuille) return;
    prefEtat.choix = p;
    marquerPrefChoisie();
    // Le document se vide de ses widgets, mais les cartes de l'appli restent
    // dans le DOM : ce sont elles qu'on montre ou cache.
    var corps = feuille.querySelector('#reg-corps');
    [].slice.call(feuille.children).forEach(function (n) {
      if (n !== corps) n.remove();
    });
    // La carte à montrer, s'il y en a une : celle d'une rubrique de l'appareil,
    // ou celle d'une préférence de compte qui a mieux à offrir qu'un widget.
    var carte = p ? (p.local !== undefined ? p.local : CARTE_DE_PREF[p.name]) : null;
    if (corps) corps.hidden = !carte;
    if (!p) return;

    if (carte) {
      if (!corps) return;
      var cartes = corps.querySelectorAll('.reg-carte');
      for (var k = 0; k < cartes.length; k++) cartes[k].hidden = (cartes[k].id !== carte);
      return;
    }

    var titre = document.createElement('div');
    titre.className = 'pf-titre';
    titre.textContent = p.label;
    var desc = document.createElement('div');
    desc.className = 'pf-desc';
    desc.textContent = p.desc || '';
    feuille.insertBefore(desc, feuille.firstChild);
    feuille.insertBefore(titre, feuille.firstChild);

    // La langue : pas de brouillon ni de valeur d'origine, le choix s'applique.
    if (p.langue) { feuille.appendChild(champLangue()); return; }

    var valeur = prefEtat.brouillon[p.name];
    if (valeur === undefined) valeur = p.def;
    feuille.appendChild(champPref(p, valeur));

    // « Valeurs par défaut » ne dit pas ce qu'il va faire : cette ligne le
    // dit pour lui.
    var d = document.createElement('div');
    d.className = 'pf-defaut';
    d.textContent = T('bureau.prefValeurOrigine', 'Valeur d’origine : {valeur}', { valeur: libellePref(p, p.def) });
    feuille.appendChild(d);
  }

  // Le libellé d'une valeur — celui du choix quand il y en a, la valeur brute
  // sinon (un booléen d'époque vaut 'Y' ou 'N', jamais true/false).
  function libellePref(p, v) {
    for (var i = 0; i < (p.choices || []).length; i++) {
      if (p.choices[i].v === v) return p.choices[i].label;
    }
    if (p.type === 'b') return v === 'N' ? T('bureau.non', 'Non') : T('bureau.oui', 'Oui');
    return v === '' ? T('bureau.prefVide', '(vide)') : String(v);
  }

  /**
   * Le widget, tel que `Standard.getPrefForm` le décrit par type — deux radios
   * Oui/Non pour un booléen, un champ de saisie sinon — ou la liste de choix
   * que le serveur envoie à sa place.
   */
  function champPref(p, valeur) {
    var boite = document.createElement('div');
    var choix = p.choices && p.choices.length
      ? p.choices
      : (p.type === 'b' ? [{ v: 'Y', label: T('bureau.oui', 'Oui') }, { v: 'N', label: T('bureau.non', 'Non') }] : null);
    // Une longue liste (le salon par défaut : onze choix) se replie en liste
    // déroulante ; le serveur le dit par `liste`.
    if (choix && p.liste) {
      var s = document.createElement('select');
      s.className = 'pf-liste';
      s.setAttribute('aria-label', p.label || '');
      choix.forEach(function (c) {
        var o = document.createElement('option');
        o.value = c.v;
        o.textContent = c.label;
        o.selected = (c.v === valeur);
        s.appendChild(o);
      });
      s.addEventListener('change', function () { prefEtat.brouillon[p.name] = s.value; });
      boite.appendChild(s);
      return boite;
    }
    if (choix) {
      choix.forEach(function (c) {
        var l = document.createElement('label');
        l.className = 'pf-choix';
        var r = document.createElement('input');
        r.type = 'radio';
        r.name = 'pf-' + p.name;
        r.value = c.v;
        r.checked = (c.v === valeur);
        r.addEventListener('change', function () {
          if (r.checked) prefEtat.brouillon[p.name] = c.v;
        });
        l.appendChild(r);
        l.appendChild(document.createTextNode(c.label));
        boite.appendChild(l);
      });
      return boite;
    }
    var i = document.createElement('input');
    i.type = 'text';
    i.className = 'pf-saisie';
    i.value = valeur === undefined ? '' : String(valeur);
    // `r="0-9"` : un entier d'époque ne prend que des chiffres. La chaîne
    // stockée est en base 62, mais le champ montre le nombre — la conversion
    // est faite ici, comme `AdvancedTextInput` la faisait là-bas.
    if (p.type === 'i') {
      i.value = String(decode62Bureau(valeur));
      i.inputMode = 'numeric';
      i.addEventListener('input', function () {
        i.value = i.value.replace(/[^0-9]/g, '');
        prefEtat.brouillon[p.name] = encode62Bureau(Number(i.value) || 0);
      });
    } else {
      i.addEventListener('input', function () { prefEtat.brouillon[p.name] = i.value; });
    }
    boite.appendChild(i);
    return boite;
  }

  // Les deux moitiés de la base 62 du SWF (`encode62`/`decode62` du serveur) :
  // 0-9, puis a-z, puis A-Z.
  var BASE62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function decode62Bureau(s) {
    var r = 0, t = String(s === undefined || s === null ? '' : s);
    for (var i = 0; i < t.length; i++) {
      var v = BASE62.indexOf(t.charAt(i));
      r = r * 62 + (v < 0 ? 0 : v);
    }
    return r;
  }
  function encode62Bureau(n) {
    if (!n) return '0';
    var r = '', x = Math.floor(n);
    while (x > 0) { r = BASE62.charAt(x % 62) + r; x = Math.floor(x / 62); }
    return r;
  }

  // `box.Pref.useDefault` (0xca17f) : TOUTE la copie retombe sur ses valeurs
  // d'origine, et le document se redessine sur la préférence en cours. Rien
  // n'est enregistré — il faut encore « Enregistrer ».
  function prefUseDefault() {
    if (!prefEtat) return;
    prefEtat.brouillon = Object.assign({}, prefEtat.defauts);
    afficherPref(prefEtat.choix);
  }

  /*
   * LE CHOIX DE LA LANGUE — « Langue / Language », dans « Mon compte ».
   *
   * Pas de préférence d'époque derrière (main.swf ne parlait que français) :
   * la langue est celle du COMPTE, que le serveur garde (`POST
   * /api/light/langue {sid, lang}`) pour lui écrire ses propres messages, puis
   * `FPI18n.changer` la retient dans le navigateur et recharge la page — le
   * bureau entier repart dans l'autre langue. Le choix s'applique tout de
   * suite, sans attendre « Enregistrer » : qui ne lit pas encore la langue de
   * la fenêtre n'a pas à deviner le bon bouton.
   */
  var PF_LANGUES = [['fr', 'Français'], ['en', 'English']];
  function champLangue() {
    var boite = document.createElement('div');
    boite.className = 'pf-langue';
    PF_LANGUES.forEach(function (c) {
      var l = document.createElement('label');
      l.className = 'pf-choix';
      l.lang = c[0];
      var r = document.createElement('input');
      r.type = 'radio';
      r.name = 'pf-langue';
      r.value = c[0];
      r.checked = (c[0] === FPI18n.langue);
      r.addEventListener('change', function () { if (r.checked) changerLangue(c[0]); });
      l.appendChild(r);
      l.appendChild(document.createTextNode(c[1]));
      boite.appendChild(l);
    });
    return boite;
  }
  function changerLangue(lang) {
    var fini = function () { FPI18n.changer(lang); };
    var sid = jetonSid();
    if (!sid) { fini(); return; }
    // Le serveur peut refuser (session échue) : la page change de langue quand même.
    fetch('/api/light/langue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: sid, lang: lang }),
    }).then(fini, fini);
  }

  // `box.Pref.save` (0xca24e) : la copie passe dans le compte, puis
  // `close()` — la fenêtre s'en va.
  function prefSave() {
    if (!prefEtat) return;
    var sid = jetonSid();
    if (!sid) return;
    fetch('/api/light/prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: sid, prefs: prefEtat.brouillon }),
    }).then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok) appliquerPrefsLocales(j.values || {});
      })
      .catch(function () {})
      .then(function () { fermerFenetre('reglages-panel'); });
  }

  /* ── CE QUE LE BUREAU FAIT DES PRÉFÉRENCES ──────────────────────────────
     Une préférence sans effet n'est qu'un décor. Le bureau light honore
     celles dont il a le moyen :

       win_flMoveAnim  → l'animation d'ouverture et de déplacement (`FLUIDE`) ;
       ch_dsp_h        → l'horodatage devant chaque message ;
       ch_dsp_join/leave/kick/ban → les lignes d'arrivée, de départ,
                         d'expulsion et de bannissement dans le fil.

     Les autres restent servies et enregistrées — le SWF s'en sert, et un
     réglage posé ici doit le suivre là-bas — mais le light ne les consulte
     pas ici : `default_channel` est lu par light.html à la première
     connexion (`salonParDefaut`), `cl_open` touche au démarrage,
     `cache_length` au cache du lecteur Flash, `wallpaper` passe par
     l'inventaire, et les deux comportements d'invitation par le serveur. */
  function appliquerPrefsLocales(valeurs) {
    if (!valeurs) return;
    FLUIDE = valeurs.win_flMoveAnim !== 'N';
    if (window.SalonsBureau && SalonsBureau.poserPrefsAffichage) {
      SalonsBureau.poserPrefsAffichage({
        heure: valeurs.ch_dsp_h !== 'N',
        arrivees: valeurs.ch_dsp_join !== 'N',
        departs: valeurs.ch_dsp_leave !== 'N',
        expulsions: valeurs.ch_dsp_kick !== 'N',
        bannissements: valeurs.ch_dsp_ban !== 'N',
        avertirLiens: valeurs.chat_link_warn !== 'N',
      });
    }
  }

  // À la connexion, le bureau lit une fois les préférences pour se régler —
  // c'est le `userPref` que `do/onident` remet au SWF.
  function relirePrefs() {
    var sid = jetonSid();
    if (!sid) return;
    fetch('/api/light/prefs?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok) appliquerPrefsLocales(j.values); })
      .catch(function () {});
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LA FICHE (`win.Frutiz`, DoInitAction sprite#753 0x583ad)

     `win.Frutiz extends WinStandard` : une FENÊTRE. Rien ne s'assombrit
     derrière elle, et `initInterface` la rend glissable par son cadre —

         mcInterface.onPress = function() {
           this._parent.box.activate(); this._parent.initDrag();
         }
         mcInterface.onRelease = mcInterface.onReleaseOutside = endDrag

     Le mobile en fait une carte modale (sur un téléphone, une fenêtre
     flottante n'a nulle part où flotter) ; le bureau lui rend sa nature. */

  function ouvrirFiche(pseudo) {
    if (!window.ouvrirFicheJoueur) return;
    // C'est le light qui tient la liste des fiches ouvertes : il crée (ou
    // rappelle) celle de ce pseudo, puis nous rend la main par `poserFiche`.
    window.ouvrirFicheJoueur(pseudo);
  }

  /* ── PLUSIEURS FICHES À LA FOIS ────────────────────────────────────────────
   *
   * `box.Frutiz` est une instance PAR JOUEUR : le bureau d'époque en empile
   * autant qu'on veut, comme il empile les conversations. Chacune est une
   * `win.Frutiz extends WinStandard` de plus dans le MÊME `slotList`, d'où
   * deux conséquences qu'on reprend telles quelles :
   *
   *   • UNE SEULE PILE DE PROFONDEUR, partagée avec les autres fenêtres.
   *     `WinStandard.initInterface` branche `mcInterface.onPress` sur
   *     `this._parent.box.activate()`, et `Box.activate` (0x232f4) fait un
   *     `swapDepths` : le dernier cliqué passe devant, que ce soit une fiche
   *     ou une fenêtre. La fiche quitte donc `#fiche-backdrop` — une couche à
   *     part, au-dessus de tout — pour rejoindre `#bureau-fenetres`, et prend
   *     son étage du même compteur `zCourant` que les fenêtres.
   *   • ELLES SE POSENT TOUTES DANS LE COIN. `win.Frutiz` n'écrit pas de `pos`
   *     et n'appelle pas `moveToCenter` : `recal` en fait (cornerX, cornerY).
   *     Il n'y a pas d'escalier d'ouverture dans main.swf — pas plus pour les
   *     fiches que pour les fenêtres (cf. la note d'`ouvrirFenetre`). La
   *     seconde couvre donc la première, et on l'écarte à la souris.
   *
   * Le bureau ne garde ici que ce qui le regarde : le NŒUD de chaque fiche
   * posée, pour la borner au redimensionnement et la rendre au fond sombre du
   * mobile quand elle se referme.
   */
  var fichesPosees = {};

  function poserFiche(cle, racine, pseudo) {
    if (!actif) return;                    // sur mobile, la feuille suffit
    var f = racine || $('#fiche');
    if (!f) return;
    cle = cle || 'fiche';
    if (!fichesPosees[cle]) {
      fichesPosees[cle] = { cle: cle, fen: f, pseudo: pseudo || '' };
      var couche = $('#bureau-fenetres');
      if (couche && f.parentNode !== couche) couche.appendChild(f);
      f.style.setProperty('--fx', CORNER_X + 'px');
      f.style.setProperty('--fy', CORNER_Y + 'px');
      // Le CÂBLAGE est du ressort du nœud, pas de la fiche : le panneau
      // d'origine sert tour à tour à plusieurs joueurs, on ne lui rebranche
      // pas ses écouteurs à chaque fois. (Une propriété, pas un `data-` : un
      // clone recopie les attributs, mais pas les propriétés — sans quoi il
      // se croirait câblé et resterait immobile.)
      if (!f._ficheCablee) {
        f._ficheCablee = true;
        glisserFiche(f);
        // `box.activate()` : un clic n'importe où sur la fenêtre la ramène
        // devant — le même écouteur que `batirFenetre` pose sur les siennes.
        devantAuClic(f);
      }
      var rangee = f.querySelector('.fiche-actions');
      if (rangee) completerIconesFiche(f, rangee, pseudo);
    }
    habillerIconesFiche(f);
    // Rouvrir la fiche de quelqu'un dont la fenêtre est déjà là ne la déplace
    // pas : elle revient simplement au premier plan (`Box.init`, branche
    // `else` — swapDepths, et `moveToPos` part d'où elle est).
    premierPlan(f);
    /*
     * OUVERTE DEPUIS UN ONGLET, LA FICHE ATTEND SUR LE BUREAU.
     *
     * `win.Frutiz` est `desktopable` et se pose dans le coin du BUREAU — pas
     * dans l'onglet d'où l'on vient. Cliquer un pseudo dans une conversation
     * en plein écran ne fait donc rien VOIR : la fiche est là, deux clics plus
     * loin. C'est à quoi sert l'avertissement d'un slot (`Slot.warning`) —
     * l'onglet Bureau clignote, on y va, on la trouve posée.
     *
     * `avertirSlot` se garde tout seul du cas où l'on y est déjà : un slot
     * ACTIF n'avertit jamais.
     */
    avertirSlot('bureau');
  }

  // La fiche s'en va. Le panneau D'ORIGINE retourne au fond sombre, qui le
  // garde hors de vue jusqu'à la prochaine ouverture ; les CLONES, eux, sont
  // détruits par le light — il n'y a rien à leur rendre.
  function fermerFiche(cle) {
    var p = fichesPosees[cle || 'fiche'];
    if (!p) return;
    delete fichesPosees[cle || 'fiche'];
    var f = p.fen;
    if (f && f._glisse) { clearInterval(f._glisse); f._glisse = null; }
    if (f && f.id === 'fiche') {
      var fond = $('#fiche-backdrop');
      if (fond && f.parentNode !== fond) fond.appendChild(f);
    }
  }

  /* `box.Frutiz.getIconList` compose la rangée de boutons blancs, et l'ordre
     comme les conditions viennent du bytecode :

       si c'est MA fiche  → image 10 seule (frutiz_edit_info)
       sinon, dans l'ordre :
         image  2  frutiz_chat_now
         image  3  frutiz_new_mail
         image 13  frutiz_blog
         image  4  frutiz_add_to_contact       si pas déjà au carnet
         image  5  frutiz_add_to_blacklist     sinon image 12, l'en retirer
         si me.flMode :
           image 6 frutiz_kick   (seulement quand la fiche vient d'un SALON)
           image 7 frutiz_ban  ·  image 8 frutiz_mute

     Le light n'en montrait que deux : le mobile avait écarté le blog, le
     carnet et la liste noire faute de place. Au bureau il y a la place, et
     l'époque les met. */
  /* Tout se vise PAR CLASSE et SOUS LA RACINE de la fiche : les fiches
     suivantes sont des clones du même gabarit, et un clone ne peut pas
     emporter les ids de l'original — deux `#fiche-mail` dans le document, et
     `getElementById` habillerait toujours le premier. */
  var FICHE_ICONES = [
    { cls: 'fiche-mp',       art: 'fiche-ico-chat' },
    { cls: 'fiche-mail',     art: 'fiche-ico-mail' },
    { cls: 'fiche-blog',     art: 'fiche-ico-blog',    titre: T('bureau.ficheBlog', 'Son blog') },
    { cls: 'fiche-contact',  art: 'fiche-ico-contact', titre: T('bureau.ficheAjouterContact', 'Ajouter à mes contacts') },
    { cls: 'fiche-noire',    art: 'fiche-ico-noire',   titre: T('bureau.ficheListeNoire', 'Mettre en liste noire') },
    { cls: 'fiche-kick',     art: 'fiche-ico-kick' },
    { cls: 'fiche-ban',      art: 'fiche-ico-ban' },
    { cls: 'fiche-totoche',  art: 'fiche-ico-mute' },
    { cls: 'fiche-editer',   art: 'fiche-ico-editer' },
  ];

  // Les trois que le mobile n'a pas : on les monte à leur place d'époque, et
  // on les câble sur ce que le light sait faire. Un CLONE les porte déjà (il
  // copie le gabarit) mais sans leurs écouteurs — on les retrouve alors au
  // lieu de les rebâtir, et on ne recâble que ce qui manque.
  function completerIconesFiche(racine, rangee, pseudoDeLaFiche) {
    /*
     * UN SEUL ÉCOUTEUR PAR BOUTON, QUI LIT LE PSEUDO AU MOMENT DU CLIC.
     *
     * Le panneau d'origine (#fiche) sert tour à tour à tous les joueurs qu'on
     * ouvre : on lui rebranchait un écouteur À CHAQUE ouverture, chacun tenant
     * le pseudo de SA fiche dans sa fermeture. Après avoir regardé A, B puis
     * C, un clic sur « Ajouter à mes contacts » envoyait TROIS demandes — A, B
     * et C — et la liste noire faisait de même (trois confirmations, trois
     * bannis). C'est le « ça ajoute parfois d'autres users » des joueurs.
     *
     * Le pseudo se pose donc SUR LE NŒUD, refait à chaque ouverture, et le
     * bouton n'est câblé qu'une fois : il lit ce que la fiche montre à
     * l'instant du clic.
     */
    racine._fichePseudo = pseudoDeLaFiche || '';
    var pseudo = function () {
      if (racine._fichePseudo) return racine._fichePseudo;
      var e = racine.querySelector('.fiche-pseudo');
      return e ? e.textContent.trim() : '';
    };
    var neuf = function (cls, art, titre, faire) {
      var b = racine.querySelector('.' + cls);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.title = titre;
        b.innerHTML = '<img src="/frutiz/sprites/' + art + '.svg" alt="">';
        // `getIconList` les pousse APRÈS le courrier et AVANT la modération.
        var apres = racine.querySelector('.fiche-mail');
        if (apres && apres.parentNode === rangee) rangee.insertBefore(b, apres.nextSibling);
        else rangee.appendChild(b);
      }
      // (Une propriété, pas un `data-` : un clone recopie les attributs et se
      // croirait câblé — cf. _ficheCablee.)
      if (!b._ficheClic) {
        b._ficheClic = true;
        b.addEventListener('click', faire);
      }
      return b;
    };
    // `getIconList` les veut dans l'ordre blog · carnet · liste noire. Chacun
    // se glissant juste APRÈS le courrier, on les monte à REBOURS : le dernier
    // posé finit en tête.
    neuf('fiche-noire', 'fiche-ico-noire', T('bureau.ficheListeNoire', 'Mettre en liste noire'), function () {
      var sid = jetonSid(), u = pseudo();
      if (!sid || !u) return;
      confirmer(T('bureau.ficheListeNoireSur', 'Mettre « {nom} » en liste noire ?', { nom: u }), function () {
        fetch('/ff/mk?sid=' + encodeURIComponent(sid) + '&folder=blacklist&t=contact&u='
          + encodeURIComponent(u)).then(function () { chargerContacts(); });
      });
    });
    neuf('fiche-contact', 'fiche-ico-contact', T('bureau.ficheAjouterContact', 'Ajouter à mes contacts'), function (ev) {
      var sid = jetonSid(), u = pseudo();
      if (!sid || !u) return;
      // AJOUTÉ, IL DISPARAÎT. `getIconList` ne pose le cœur que « si pas déjà
      // au carnet » : une fois la personne dedans, il n'a plus rien à faire.
      // On ne l'attend pas — la fiche ne se relit pas d'elle-même, et la
      // réponse ne changera pas ce qu'on vient de demander.
      if (ev && ev.currentTarget) ev.currentTarget.hidden = true;
      fetch('/ff/mk?sid=' + encodeURIComponent(sid) + '&folder=mycontact&t=contact&u='
        + encodeURIComponent(u)).then(function () { chargerContacts(); });
    });
    neuf('fiche-blog', 'fiche-ico-blog', T('bureau.ficheBlog', 'Son blog'), function () {
      window.open('/bouilloscope/?u=' + encodeURIComponent(pseudo()), '_blank');
    });  }

  // Le petit menu des statuts, sous la pastille : en ligne, puis les cinq
  // absences d'époque dans l'ordre de `StatusMng.externalList`.
  var ABSENCES_ORDRE = ['', 'eat', 'work', 'zzz', 'phone', 'away'];
  function estMoi(pseudo) {
    return !!window.monPseudo && !!pseudo
      && String(pseudo).toLowerCase() === String(window.monPseudo() || '').toLowerCase();
  }
  // SA PROPRE PASTILLE (celle à côté du pseudo, sur SA fiche) ouvre le choix
  // du statut. Les fiches sont des clones : un seul écouteur, sur le document.
  document.addEventListener('click', function (ev) {
    var st = ev.target.closest && ev.target.closest('.fiche-boite .fiche-statut');
    if (!st) return;
    var racine = st.closest('.fiche-boite');
    var p = racine && racine.querySelector('.fiche-pseudo');
    if (!p || !estMoi(p.textContent.trim())) return;
    ev.stopPropagation();
    menuStatut(st);
  });
  // Les dessins d'absence sont BLANCS : ils se posent sur le petit fond rond
  // (`.fb-ico-statut`), comme à côté d'un pseudo. « En ligne » est la pastille
  // verte de présence.
  function iconeAbsence(nom) { return nom ? absenceUrl(nom) : '/frutiz/sprites/sl-presence-1.svg'; }
  function menuStatut(bouton) {
    var vieux = document.querySelector('.fb-menu-bureau');
    if (vieux) vieux.remove();
    var r = bouton.getBoundingClientRect();
    var m = document.createElement('div');
    m.className = 'fb-menu-bureau fb-menu-statut';
    m.style.left = Math.round(r.left) + 'px';
    m.style.top = Math.round(r.bottom + 4) + 'px';
    var actuel = window.monAbsence ? window.monAbsence() : '';
    ABSENCES_ORDRE.forEach(function (nom, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      if (nom === actuel) b.classList.add('actuel');
      // Le dessin, dans son petit cadre carré.
      var cadre = document.createElement('span');
      cadre.className = 'fb-cadre-statut';
      var img = document.createElement('img');
      img.alt = '';
      img.src = iconeAbsence(nom);
      img.className = 'fb-ico-statut' + (nom ? ' absence' : '');
      cadre.appendChild(img);
      b.appendChild(cadre);
      b.appendChild(document.createTextNode(nom ? ABSENCE_NOM[nom] : T('bureau.enLigne', 'En ligne')));
      b.addEventListener('click', function () {
        fermer();
        if (window.changerMonAbsence) window.changerMonAbsence(idx);
      });
      m.appendChild(b);
    });
    document.body.appendChild(m);
    var fermer = function (ev) {
      if (ev && ev.target && m.contains(ev.target)) return;
      m.remove();
      document.removeEventListener('pointerdown', fermer, true);
    };
    setTimeout(function () { document.addEventListener('pointerdown', fermer, true); }, 0);
  }

  // Les glyphes d'époque, à la place des PNG du mobile.
  function habillerIconesFiche(racine) {
    var r = racine || $('#fiche');
    if (!r) return;
    FICHE_ICONES.forEach(function (d) {
      var b = r.querySelector('.' + d.cls);
      if (!b) return;
      var i = b.querySelector('img');
      if (i) i.src = '/frutiz/sprites/' + d.art + '.svg';
    });
  }

  // `UserSlot.onInfoBasic` : le pseudo prend la couleur du GENRE — le bleu
  // #242169 pour un garçon, le rouge #BB4444 pour une fille.
  // (`majGenreFiche` guettait ici l'arrivée des données pour teinter le pseudo
  // en rose. C'est `renderFiche` qui pose l'attribut désormais, au moment où il
  // écrit le pseudo — il a la donnée sous la main, plus rien à guetter.)

  // OÙ LA FICHE SE POSE — dans `--fx`/`--fy`, mais avec la même arithmétique
  // que `left`/`top` d'une fenêtre. Le poseur est fabriqué POUR UN NŒUD : il y
  // en a plusieurs à l'écran, et `glisserVers` ne passe que des coordonnées.
  function poseurFiche(f) {
    return function (x, y) {
      f.style.setProperty('--fx', x + 'px');
      f.style.setProperty('--fy', y + 'px');
    };
  }

  /* `initDrag` / `endDrag` : la fiche se déplace COMME UNE FENÊTRE, parce que
     c'en est une — `win.Frutiz extends WinStandard`, et `initInterface` lui
     branche le même couple :

         mcInterface.onPress = function() { box.activate(); initDrag(); }
         mcInterface.onRelease = mcInterface.onReleaseOutside = endDrag

     `WinStandard.initDrag` (0x53b7b) n'attache pas la fenêtre au curseur : il
     sort le FANTÔME (`win.Ghost`, la silhouette blanche à quatre arcs) et
     c'est lui qui suit la souris. `endDrag` (0x53d6d) reprend sa place,
     `recal` la borne à la zone du bureau, `moveToPos` y fait GLISSER la
     fenêtre.

     Le portage attachait la fiche au curseur, sans silhouette, et ne la
     bornait qu'à zéro : elle pouvait passer sous la main bar et derrière la
     bande des contacts, et elle sautait sans glisser. Elle suit maintenant le
     même chemin que les autres — au même code près. */
  function glisserFiche(f) {
    f.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      if (ev.target.closest('button, a, input, .fiche-corps')) return;
      ev.preventDefault();
      var pos = posDe(f);
      // Le fantôme naît chez la fiche — c'est-à-dire, depuis qu'elle a rejoint
      // les fenêtres, dans `#bureau-fenetres` : la même couche pour tout le
      // monde, et sa silhouette (z-index 1400) par-dessus.
      var fantome = creerFantome(pos, f.parentNode);
      var decalx = ev.clientX, decaly = ev.clientY;
      var glisser = function (e2) {
        fantome.style.left = Math.round(pos.x + e2.clientX - decalx) + 'px';
        fantome.style.top = Math.round(pos.y + e2.clientY - decaly) + 'px';
      };
      var lacher = function (e2) {
        document.removeEventListener('pointermove', glisser);
        document.removeEventListener('pointerup', lacher);
        var cible = recal({
          x: pos.x + e2.clientX - decalx,
          y: pos.y + e2.clientY - decaly,
          w: pos.w, h: pos.h,
        }, { w: pos.w, h: pos.h });
        fantome.remove();
        glisserVers(f, cible, poseurFiche(f));
      };
      document.addEventListener('pointermove', glisser);
      document.addEventListener('pointerup', lacher);
    });
  }

  // `main.onResize()` reborne TOUT ce qui est posé sur le bureau — les fiches
  // comprises, TOUTES. C'est le même appel qui suit `SideList.activate` quand
  // la bande des contacts s'ouvre et pousse `cornerX` de 9 à 129.
  function bornerFiche() {
    for (var cle in fichesPosees) bornerUneFiche(fichesPosees[cle].fen);
  }

  function bornerUneFiche(f) {
    if (!f || !f.offsetWidth) return;
    var avant = posDe(f);
    var pos = recal(posDe(f), { w: avant.w, h: avant.h });
    if (Math.round(avant.x) === Math.round(pos.x)
      && Math.round(avant.y) === Math.round(pos.y)) return;
    glisserVers(f, pos, poseurFiche(f));
  }

  // ── Le GLISSER-DÉPOSER des icônes du bureau ────────────────────────────
  // `cpDragIconList` + `FPDesktop.onDrop` (0xb9ca9). Le comportement a été
  // relevé sur le rendu 1:1 (une icône prise, promenée, lâchée, puis un
  // rechargement), et il ne ressemble PAS à celui des fenêtres :
  //
  //   • l'icône elle-même suit le curseur — pas de fantôme, pas de glissade
  //     de retour ; sa case d'origine se VIDE pendant la prise ;
  //   • lâchée, elle reste où on l'a mise : `onDrop` inscrit un `pos` libre
  //     sur l'entrée de la liste, et `DragIconList.fitInGrid` ne fait que la
  //     BORNER (il retranche `gridSpace` tant qu'on dépasse), sans arrondir ;
  //   • les voisines ne bougent pas : le trou reste ouvert dans la rangée ;
  //   • et RIEN n'est retenu — après rechargement, l'icône est revenue à sa
  //     place (relevé : la corbeille déposée au milieu du bureau retrouve sa
  //     6e case). Le `pos` ne vit qu'en mémoire.
  //
  // QUIRK D'ÉPOQUE : au relâché, l'icône sautait de +9 en x et +6 en y
  // (`onDrop` oubliait le décalage de la liste, `cornerX` 9 et `margin` 6).
  // Depuis que les tuiles se calent sur la grille du bureau, il n'a plus lieu
  // d'être : elles tombent dans la case la plus proche (calerTuile).

  /*
   * LES ICÔNES DE BASE SUR LA GRILLE. Une tuile de la rangée fait 76 de large,
   * une icône posée 80 : à la même case, la tuile se pose 2 px plus à droite
   * pour que leurs dessins soient centrés l'un sur l'autre. En hauteur, le
   * dessin d'une tuile (44 depuis le haut) et celui d'une icône (37, 4 px plus
   * bas) ont le même milieu : même `top`.
   */
  var TUILE_DX = 2;
  function caseDeTuile(t) {
    return {
      x: Math.round(((parseFloat(t.style.left) || 0) - grilleMX() - TUILE_DX) / GRILLE_PAS_X),
      y: Math.round(((parseFloat(t.style.top) || 0) - GRILLE_MY) / GRILLE_PAS),
    };
  }
  /*
   * LA PLACE VIDE DE LA RANGÉE DU HAUT la plus proche de la tuile, si elle est
   * plus près que `d2` (une distance au carré). La grille barre toute la rangée
   * — les dossiers et les disques n'y vont pas — mais une icône de base peut
   * toujours y reprendre une place libre : la sienne ou celle d'une autre.
   */
  function placeDansRangee(t, d2) {
    var bureau = $('#bureau'), mieux = null;
    if (!bureau) return null;
    var app = bureau.getBoundingClientRect();
    var x = parseFloat(t.style.left) || 0, y = parseFloat(t.style.top) || 0;
    bureau.querySelectorAll('#home-grid > .home-trou').forEach(function (trou) {
      var r = trou.getBoundingClientRect();
      if (!r.width) return;
      var d = Math.pow(r.left - app.left - x, 2) + Math.pow(r.top - app.top - y, 2);
      if (d <= d2) { d2 = d; mieux = trou; }
    });
    return mieux;
  }
  // La tuile reprend la place de l'espaceur, et redevient une icône de la
  // rangée : elle la suit quand la barre du haut se replie.
  function rentrerDansRangee(t, trou) {
    t.style.left = t.style.top = '';
    t.style.order = trou.style.order;
    t.setAttribute('data-place', trou.getAttribute('data-place'));
    t.classList.remove('posee');
    trou.parentNode.replaceChild(t, trou);
  }

  // Une tuile lâchée tombe au milieu de la case libre la plus proche, comme
  // les autres icônes du bureau — ou dans une place vide de la rangée.
  function calerTuile(t) {
    var pos = rangerDansGrille({
      x: (parseFloat(t.style.left) || 0) - grilleMX() - TUILE_DX,
      y: (parseFloat(t.style.top) || 0) - GRILLE_MY,
    }, 'root', 'tuile:' + t.getAttribute('data-go'));
    var x = grilleMX() + TUILE_DX + pos.x, y = GRILLE_MY + pos.y;
    var trou = placeDansRangee(t, Math.pow((parseFloat(t.style.left) || 0) - x, 2)
      + Math.pow((parseFloat(t.style.top) || 0) - y, 2));
    if (trou) { rentrerDansRangee(t, trou); return; }
    t.style.left = x + 'px';
    t.style.top = y + 'px';
  }
  var dernierGlisse = 0;

  /*
   * OÙ LE JOUEUR A RANGÉ SES ICÔNES — et pourquoi ça se garde en compte.
   *
   * Une tuile déposée restait où on l'avait mise… jusqu'au rechargement, où
   * elle retournait dans la rangée. Ranger son bureau pour le retrouver en
   * désordre à chaque visite, ce n'est pas ranger.
   *
   * Les positions rejoignent donc `desktop_items`, la liste que le serveur tient
   * déjà pour les raccourcis posés — sous le type `tuile`, l'identifiant étant
   * la rubrique (`data-go`). Rien de neuf à migrer, et la disposition suit le
   * COMPTE : on la retrouve d'un ordinateur à l'autre.
   */
  var tuilesPosees = {};                // data-go → { x, y }

  function retenirTuile(tuile) {
    var go = tuile.getAttribute('data-go');
    if (!go) return;
    // Revenue à SA place dans la rangée : il n'y a plus rien à retenir.
    if (!tuile.classList.contains('posee') && tuile.getAttribute('data-place') === go) {
      delete tuilesPosees[go];
      ecrireObjetBureau({ action: 'remove', uid: go });
      return;
    }
    var r = tuile.getBoundingClientRect(), app = $('#bureau').getBoundingClientRect();
    var pos = { x: Math.round(r.left - app.left), y: Math.round(r.top - app.top) };
    tuilesPosees[go] = pos;
    ecrireObjetBureau({ action: 'make', type: 'tuile', uid: go, parent: 'root', pos: pos });
  }

  // Au montage du bureau : on repose chaque tuile là où elle était. Celles
  // qu'on n'a jamais bougées restent dans la rangée, à leur place native.
  /*
   * L'ESPACEUR QUI TIENT LA CASE D'UNE TUILE PARTIE SUR LE BUREAU.
   *
   * ET SON `order`, SANS QUOI IL NE TIENT RIEN. La rangée est une boîte
   * flexible, et les tuiles y sont rangées par `order` : le DOM garde l'ordre
   * du mobile, la feuille du bureau impose celui d'époque (mail 0, disques 1,
   * inventaire 2, forum 3…). Les quatre rubriques que le light n'a pas —
   * Gaspard, Mes contacts, Corbeille, Liste noire — n'ont pas de règle et
   * valent donc 0, comme tout ce qui n'en a pas.
   *
   * Un espaceur nu vaut 0 lui aussi : il ne se posait PAS dans la case
   * libérée mais au début de la rangée, dans le groupe des zéros. Traîner le
   * forum poussait donc les six tuiles d'avant d'une case vers la droite — ce
   * qu'aucun geste ne devrait faire. On lui donne l'`order` de la tuile qu'il
   * remplace, et il reste exactement là où elle était.
   */
  function espaceurDeTuile(tuile, boite) {
    var trou = document.createElement('div');
    trou.className = 'home-trou';
    trou.style.width = boite.width + 'px';
    trou.style.height = boite.height + 'px';
    trou.style.order = getComputedStyle(tuile).order;
    // À qui est cette place : à la tuile, sauf si elle occupait celle d'une autre.
    trou.setAttribute('data-place', tuile.getAttribute('data-place') || tuile.getAttribute('data-go'));
    return trou;
  }

  function reposerTuiles(grille, bureau) {
    for (var go in tuilesPosees) {
      if (!Object.prototype.hasOwnProperty.call(tuilesPosees, go)) continue;
      var t = grille.querySelector('.home-tile[data-go="' + go + '"]')
        || bureau.querySelector('.home-tile[data-go="' + go + '"]');
      if (!t) continue;
      // La case libérée reste ouverte, comme lors du glissé : sans l'espaceur,
      // la rangée se refermerait et tout le reste se décalerait.
      if (!t.classList.contains('posee')) {
        var boite = t.getBoundingClientRect();
        if (t.parentNode === grille) grille.insertBefore(espaceurDeTuile(t, boite), t);
      }
      t.classList.add('posee');
      t.style.left = tuilesPosees[go].x + 'px';
      t.style.top = tuilesPosees[go].y + 'px';
      bureau.appendChild(t);
    }
    // Celles posées avant la grille (au pixel près) s'y rangent à l'affichage ;
    // leur nouvelle place ne s'écrit qu'au prochain déplacement.
    bureau.querySelectorAll('.home-tile.posee').forEach(calerTuile);
  }

  function rendreIconesDeplacables(grille, bureau) {
    // Un glissé ne doit pas OUVRIR la rubrique. On ne peut pas s'appuyer sur
    // le clic de fin de geste : la tuile ayant changé de parent en cours de
    // route, le navigateur n'en émet aucun. On garde donc l'heure du dernier
    // dépôt et on n'avale que ce qui arrive dans la foulée.
    bureau.addEventListener('click', function (ev) {
      if (Date.now() - dernierGlisse > 250) return;
      if (!ev.target.closest('.home-tile')) return;
      ev.stopPropagation();
      ev.preventDefault();
    }, true);

    /*
     * L'ÉCOUTE EST SUR LE BUREAU, PAS SUR LA GRILLE.
     *
     * Elle était sur la grille — et une tuile déposée en SORT : elle devient
     * enfant du bureau, en position absolue. Le `pointerdown` suivant ne
     * remontait donc plus jusqu'à l'écouteur, et la tuile ne bougeait plus
     * jamais. C'est le « on ne peut la déplacer qu'une fois » : la première
     * marchait parce que la tuile était encore dans la grille.
     *
     * Le bureau contient la grille ET les tuiles posées : il les voit toutes,
     * avant comme après le premier voyage.
     */
    bureau.addEventListener('pointerdown', function (ev) {
      var tuile = ev.target.closest('.home-tile');
      if (!tuile || ev.button !== 0) return;
      if (tuile.parentNode !== grille && tuile.parentNode !== bureau) return;
      // Sans cela le navigateur démarre une SÉLECTION DE TEXTE : le libellé
      // et tout ce que le geste balaie virent au bleu pendant le glissé. Le
      // même remède que pour les disques de la Frusion.
      ev.preventDefault();
      var departX = ev.clientX, departY = ev.clientY;
      var bouge = false;
      // Le décalage du curseur DANS la tuile, pour qu'elle ne saute pas sous
      // la main au premier pixel de mouvement.
      var boite = tuile.getBoundingClientRect();
      var decalX = ev.clientX - boite.left, decalY = ev.clientY - boite.top;
      var trou = null;
      // La capture suit le pointeur PARTOUT — au-dessus d'une fenêtre, hors
      // du bureau, hors de la page. Sans elle, un survol malencontreux volait
      // les événements et la tuile restait collée au curseur.
      try { tuile.setPointerCapture(ev.pointerId); } catch (e) { /* vieux navigateur */ }

      var glisser = function (e2) {
        if (e2.pointerId !== ev.pointerId) return;
        if (!bouge) {
          if (Math.abs(e2.clientX - departX) < 4 && Math.abs(e2.clientY - departY) < 4) return;
          bouge = true;
          // La case libérée reste OUVERTE : on laisse un espaceur de la même
          // largeur, sinon la rangée se refermerait — d'époque elle ne le
          // fait pas. Une tuile DÉJÀ posée a laissé le sien au premier voyage.
          if (!tuile.classList.contains('posee')) {
            trou = espaceurDeTuile(tuile, boite);
            grille.insertBefore(trou, tuile);
          }
          tuile.classList.add('posee', 'en-main');
          bureau.appendChild(tuile);
          // REPOSER LA CAPTURE. Un élément qui change de parent est d'abord
          // RETIRÉ du document, et le retrait libère la capture de pointeur :
          // sans ce rappel, la tuile ne recevait plus rien après son premier
          // pas et restait figée là, `en-main`, sans jamais se déposer.
          try { tuile.setPointerCapture(ev.pointerId); } catch (e) { /* vieux navigateur */ }
        }
        // Le repère est relu à CHAQUE pas : le bureau bouge (la barre se
        // replie, la bande des contacts s'ouvre) et une boîte figée au départ
        // décalait la tuile de tout ce que le bureau avait bougé depuis.
        var app = bureau.getBoundingClientRect();
        tuile.style.left = Math.round(e2.clientX - app.left - decalX) + 'px';
        tuile.style.top = Math.round(e2.clientY - app.top - decalY) + 'px';
      };

      var lacher = function (e2) {
        if (e2.pointerId !== ev.pointerId) return;
        document.removeEventListener('pointermove', glisser);
        document.removeEventListener('pointerup', lacher);
        document.removeEventListener('pointercancel', lacher);
        try { tuile.releasePointerCapture(e2.pointerId); } catch (e) { /* déjà rendu */ }
        if (!bouge) return;                       // simple clic : la rubrique s'ouvre
        tuile.classList.remove('en-main');
        // Calée sur la grille, la tuile ne fait plus le saut d'époque
        // (ICONE_SAUT) : elle tombe dans la case la plus proche de la main.
        calerTuile(tuile);
        dernierGlisse = Date.now();
        retenirTuile(tuile);
      };

      // Sur le DOCUMENT, et la capture par-dessus : les deux se complètent.
      // Capture posée, l'événement va à la tuile PUIS remonte jusqu'ici — on
      // le voit. Capture perdue (le reparentage, une fenêtre qui passe
      // dessous), le document le reçoit quand même. Écouter la tuile seule
      // laissait le geste en plan dès qu'elle changeait de parent.
      document.addEventListener('pointermove', glisser);
      document.addEventListener('pointerup', lacher);
      document.addEventListener('pointercancel', lacher);
    });
  }

  // initResize/endResize (0x53a2e/0x53b2a) : le redimensionnement au fantôme —
  // decalSize garde l'écart entre la souris et le coin, les minima s'imposent
  // pendant le suivi, la taille ne s'applique qu'au lâcher.
  /* ══ LA POIGNÉE, ET CE QU'ELLE MONTRE ══════════════════════════════════
     Deux clips, et il ne faut pas les confondre.

     LA ZONE SENSIBLE. `initButtons` (0x5449d) attache le symbole `transp` —
     un DefineButton2 dont la seule forme de hit (#130) fait 100 × 100 — sous
     le nom d'instance `butResize`, puis le met à `_xscale = _yscale = 30`
     (0x544b7). `updateDeskSize` (0x5400c) le pose à `pos.w − 20, pos.h − 20`.
     Elle couvre donc un carré de **30** ancré 20 px avant le coin : elle
     DÉBORDE de 10 px, et c'est ce débordement qu'on attrape.

     LE DESSIN N'EXISTE QU'AU SURVOL. `onRollOver → startResizeAnim`
     (0x568c1), `onRollOut → endResizeAnim` (0x56d7d). Avec `s = 18`, la
     méthode crée un clip vide et y trace trois `drawOval` concentriques
     autour de (−9, −9), plus l'icône `resizeIcon` (#355, 12 × 12) au centre :

       outline  Ø 20  `darkest`   #444444      (x = −(s+1), w = s+2)
       shade    Ø 18  `shade`     #DDDDDD      (x = −s,     w = s)
       main     Ø 14  `main`      #FFFFFF      (x = 2−s,    w = s−4)

     Les teintes viennent de `style.global.color[0]`, et `getWinStyle` (0x4957f)
     donne à `global` la famille **white** : la pastille est blanche cerclée de
     gris, quel que soit le fruit de la fenêtre.

     LE MOUVEMENT. Le clip naît en `(pos.w − s, pos.h − s)` à l'échelle 0, puis
     `animList.addSlide(…, ratio 2)` l'envoie vers `(pos.w + s/2, pos.h + s/2)`
     pendant qu'`addResize` (ratio 1) le porte à 100 %. À l'arrivée l'origine du
     clip est en (w+9, h+9) et les cercles, centrés en (−9, −9), tombent donc
     EXACTEMENT SUR LE COIN de la fenêtre. Au départ du curseur, cible
     `(pos.w − 20, pos.h − 20)` à l'échelle 0, ratio 1, puis suppression.

     La loi est celle de toutes les animations de la maison — `AnimList.slide`
     (0x515d1) et `AnimList.resize` (0x518c8) écrivent le même
     `Math.pow(0.8, tmod × ratio)` toutes les 25 ms. Ratio 2 → k = 0,64.

     Le portage posait une icône fixe à 8 px des bords, sans pastille et sans
     mouvement : elle ne tombait donc jamais sur le coin. */
  var POIGNEE_S = 18;                  // le `var s = 18` de startResizeAnim
  var POIGNEE_ANCRE = 20;              // `pos.w − 20`, la pose de butResize

  // `pos.w`/`pos.h` sont les dimensions de la fenêtre BORD COMPRIS, alors qu'un
  // enfant en position absolue se règle sur la boîte de remplissage — laquelle
  // commence 1 px plus loin, après le liseré. D'où le pixel retranché : sans
  // lui, la pastille tomberait un cran à côté du coin.
  var POIGNEE_BORD = 1;
  function poseVue(fen, x, y, echelle) {
    var v = fen._poigneeVue;
    if (!v) return;
    v.style.left = (x - POIGNEE_BORD) + 'px';
    v.style.top = (y - POIGNEE_BORD) + 'px';
    v.style.transform = 'scale(' + (echelle / 100) + ')';
  }

  // `startResizeAnim` / `endResizeAnim`, avec leur cible et leur ratio.
  function animerPoignee(fen, entrante) {
    var reg = fen._poigneeReg;
    if (!reg) return;
    if (fen._poigneeAnim) clearInterval(fen._poigneeAnim);
    var pos = posDe(fen);
    var cible = entrante
      ? { x: pos.w + POIGNEE_S / 2, y: pos.h + POIGNEE_S / 2, e: 100 }
      : { x: pos.w - POIGNEE_ANCRE, y: pos.h - POIGNEE_ANCRE, e: 0 };
    var kMouv = Math.pow(GLISSE_K, entrante ? 2 : 1);   // le `ratio` d'addSlide
    fen._poigneeAnim = setInterval(function () {
      reg.x = reg.x * kMouv + cible.x * (1 - kMouv);
      reg.y = reg.y * kMouv + cible.y * (1 - kMouv);
      reg.e = reg.e * GLISSE_K + cible.e * (1 - GLISSE_K);   // addResize, ratio 1
      poseVue(fen, reg.x, reg.y, reg.e);
      if (Math.round(reg.x) === Math.round(cible.x)
        && Math.round(reg.y) === Math.round(cible.y)
        && Math.round(reg.e) === Math.round(cible.e)) {
        clearInterval(fen._poigneeAnim); fen._poigneeAnim = null;
        poseVue(fen, cible.x, cible.y, cible.e);
        // `removeResizeArrow` : au repos, le dessin n'existe pas.
        if (!entrante && fen._poigneeVue) {
          fen._poigneeVue.remove(); fen._poigneeVue = null; fen._poigneeReg = null;
        }
      }
    }, GLISSE_MS);
  }

  function montrerPoignee(fen) {
    if (fen._poigneeVue) { animerPoignee(fen, true); return; }
    var v = document.createElement('div');
    v.className = 'fen-poignee-vue';
    v.innerHTML = '<i class="pv-anneau"></i><i class="pv-ombre"></i>'
      + '<i class="pv-chair"></i><i class="pv-icone"></i>';
    fen.appendChild(v);
    fen._poigneeVue = v;
    var pos = posDe(fen);
    fen._poigneeReg = { x: pos.w - POIGNEE_S, y: pos.h - POIGNEE_S, e: 0 };
    poseVue(fen, fen._poigneeReg.x, fen._poigneeReg.y, 0);
    void v.offsetWidth;                // que le départ soit enregistré
    animerPoignee(fen, true);
  }
  function cacherPoignee(fen) {
    if (!fen._poigneeVue) return;
    animerPoignee(fen, false);
  }

  function rendreRedimensionnable(fen, poignee, minimum) {
    poignee.addEventListener('pointerenter', function () { montrerPoignee(fen); });
    poignee.addEventListener('pointerleave', function () {
      if (!poignee._tient) cacherPoignee(fen);
    });
    poignee.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      premierPlan(fen);
      var pos = posDe(fen);
      var min = minDe(minimum);          // les panneaux ne bougent pas pendant le glissé
      var fantome = creerFantome(pos);
      var decalSizeX = pos.w - ev.clientX;
      var decalSizeY = pos.h - ev.clientY;
      var taille = { w: pos.w, h: pos.h };
      var suivre = function (e2) {
        taille.w = Math.max(min.w, e2.clientX + decalSizeX);
        taille.h = Math.max(min.h, e2.clientY + decalSizeY);
        fantome.style.width = Math.round(taille.w) + 'px';
        fantome.style.height = Math.round(taille.h) + 'px';
      };
      var lacher = function () {
        document.removeEventListener('pointermove', suivre);
        document.removeEventListener('pointerup', lacher);
        fantome.remove();
        var cible = recal({ x: pos.x, y: pos.y, w: taille.w, h: taille.h }, minimum);
        fen.style.width = Math.round(cible.w) + 'px';
        fen.style.height = Math.round(cible.h) + 'px';
        fen.style.left = Math.round(cible.x) + 'px';
        fen.style.top = Math.round(cible.y) + 'px';
        // `onRelease` rend la main au survol ; `onReleaseOutside` (0x54593)
        // range la pastille dans la foulée — ici, c'est le curseur qui décide.
        poignee._tient = false;
        if (!poignee.matches(':hover')) cacherPoignee(fen);
        else animerPoignee(fen, true);        // elle suit le nouveau coin
        // La zone des bouilles compte combien d'écrans tiennent dans sa
        // hauteur : elle change de visage quand la fenêtre change de taille.
        majBouilles();
      };
      // Tant qu'on tient la poignée, le curseur peut sortir de sa zone : la
      // pastille ne doit pas s'en aller sous la main.
      poignee._tient = true;
      // Capturée, comme le déplacement : relâcher au-dessus d'une fenêtre à
      // cadre (forum, jeu…) finit bien le geste au lieu de le laisser pendre.
      try { poignee.setPointerCapture(ev.pointerId); } catch (e) { /* vieux navigateur */ }
      document.addEventListener('pointermove', suivre);
      document.addEventListener('pointerup', lacher);
    });
  }

  // ════════════════════════════════════════════════════════════════════════
  //   LES ONGLETS — `SlotList`, `FPDesktop` et `FPTab`
  // ════════════════════════════════════════════════════════════════════════
  //
  // Le bureau d'époque n'est pas un simple gestionnaire de fenêtres
  // flottantes : c'est un ESPACE DE TRAVAIL À ONGLETS. `_global.slotList`
  // (SlotList.as) tient une liste de SLOTS dont un seul est actif ; le premier
  // est le BUREAU (`FPDesktop`, l'onglet « Bureau »), et chaque fenêtre mise
  // en onglet prend un `FPTab` à elle.
  //
  //   · le bouton « ─ » du bandeau appelle `WinStandard.putInTab()` : la
  //     fenêtre GLISSE d'abord hors de l'écran par le haut
  //     (`pos.y = −(pos.h + 100)`, sauf si Ctrl est enfoncée — le raccourci
  //     d'époque pour y aller sans animation), puis passe au slot ;
  //   · `FPDesktop.tab(box)` crée le `FPTab` et le rend actif ;
  //   · `WinStandard.initTabMode()` RETIRE le bandeau (`winTopBar`) et masque
  //     la poignée : en onglet la fenêtre n'a plus de barre de titre — l'onglet
  //     EST sa barre de titre — et elle occupe tout l'espace du bureau
  //     (`tab.w = mcw − cornerX`, `tab.h = mch − cornerY`) ;
  //   · `FPDesktop.onDeactivate()` cache le fond du bureau ET sa rangée
  //     d'icônes : passer sur un onglet escamote le bureau entier ;
  //   · `FPTab.getMenu()` donne le menu de l'onglet : « Vers bureau »
  //     (`moveToDesktop`) et « Fermer » (`tryToClose`).
  // ── LA GÉOMÉTRIE D'UN ONGLET (`MainBarTab`, sprite #781) ──────────────
  //
  // Le clip `tab` n'est pas d'une pièce : c'est une PLAQUE étirable (`barre`)
  // au-dessus d'un PIED (`bottom`), doublés d'une silhouette sombre
  // (`tabFond`) que `init` attache non pas au clip mais à `bar.mcTabBlack` —
  // un conteneur posé SOUS toute la rangée.
  //
  // La plaque est bornée en BAS par `barre._y` et monte de `barre._height` :
  // elle occupe `_y − _height` .. `_y`, et ce qui dépasse au-dessus de 0
  // passe sous la barre principale. Le pied la suit (`bottom._y = barre._y`).
  // D'où les trois positions de repos :
  //
  //     scrollUp   : barre._y → flActive × 4 ; à l'arrivée _height = _y et
  //                  `removeMenu()` — l'onglet rangé est plat, l'actif garde
  //                  4 px de plaque qui le raccordent à la barre ;
  //     activate   : barre._height = max(4, _height) puis scrollDown ;
  //     attachMenu : barre._height = tabMenuMargeUp + n × tabMenuSpace, et
  //                  scrollDown fait DESCENDRE l'onglet d'autant.
  //
  // Le menu ne se pose donc pas SUR l'onglet : les entrées sont attachées
  // DANS le clip (`menuMc`, à `_y = barre._y`), et c'est la plaque étirée qui
  // leur sert de fond. C'était là tout l'écart avec le portage précédent, qui
  // posait un panneau blanc par-dessus.
  //
  // Les deux défilements sont la même interpolation, celle de tout le SWF :
  // `v = v × 0,8^tmod + cible × (1 − 0,8^tmod)`, battue par un
  // `setInterval(…, 25)`. On garde le pas de 25 ms comme unité de tmod : la
  // vitesse est celle d'époque, quelle que soit la cadence d'affichage.
  var TAB_ESPACE = 110;                 // _global.main.tabSpace
  var TAB_PLAQUE = 4;                   // la plaque au repos (yscale 0,2222 de 18)
  var TAB_ARRIVEE = -30;                // `init` : this._y = −30, puis addSlide vers 0
  var MENU_ESPACE = 18, MENU_MARGE_HAUT = 8, MENU_MARGE_GAUCHE = 4, MENU_LARGEUR = 100;
  var slots = [];                       // [{ id, titre, fruit, panneau }] — 'bureau' en tête
  var slotActif = 'bureau';
  var ongletBureau = null;
  var ongletOuvert = null;              // celui dont le menu est déroulé

  function pieceOnglet(cls) {
    var i = document.createElement('i');
    i.className = cls;
    return i;
  }

  // `updateFond` : la silhouette recopie `barre._y`, `barre._height` et
  // `bottom._y`. Ici les trois tiennent dans deux variables.
  function poserOnglet(o) {
    var y = o.etat.y.toFixed(2) + 'px', h = o.etat.h.toFixed(2) + 'px';
    o.style.setProperty('--y', y); o.style.setProperty('--h', h);
    o.fond.style.setProperty('--y', y); o.fond.style.setProperty('--h', h);
  }

  function animerOnglet(o) {
    var e = o.etat;
    if (e.anim) return;                 // la boucle en cours suivra la cible
    e.dernier = 0;
    var pas = function (t) {
      if (!o.parentNode) { e.anim = null; return; }
      // Le premier pas vaut un tick d'époque ; ensuite on mesure, borné pour
      // qu'un onglet resté en arrière-plan ne saute pas d'un coup.
      var dt = e.dernier ? Math.min(t - e.dernier, 200) : 25;
      e.dernier = t;
      var r = Math.pow(0.8, dt / 25);
      e.y = e.y * r + e.cible * (1 - r);
      if (Math.round(e.y) === Math.round(e.cible)) {
        e.y = e.cible;
        // `scrollUp` : arrivé, il rabat la plaque sur le pied — et c'est LUI
        // qui retire le menu, jamais avant : la plaque le porte jusqu'en haut.
        // (`scrollDown`, lui, arrive à `cible = _height` et n'y touche pas.)
        if (e.h > e.cible) e.h = e.cible;
        if (ongletOuvert !== o) retirerMenu(o);
        e.anim = null;
        poserOnglet(o);
        return;
      }
      poserOnglet(o);
      e.anim = requestAnimationFrame(pas);
    };
    e.anim = requestAnimationFrame(pas);
  }

  function creerOnglet(id, titre, fruit) {
    var o = document.createElement('div');
    o.className = 'fb-onglet';
    o.setAttribute('data-slot', id);
    // `tabFond` va dans `mcTabBlack`, pas dans le clip : rangée dans
    // l'onglet, la silhouette du rang 0 déborderait par-dessus la plaque du
    // rang 1 (les onglets se chevauchent de treize pixels).
    var fond = document.createElement('div');
    fond.className = 'fb-onglet-fond';
    fond.setAttribute('data-slot', id);
    fond.appendChild(pieceOnglet('ot-fondh'));
    fond.appendChild(pieceOnglet('ot-fondb'));
    o.fond = fond;
    o.appendChild(pieceOnglet('ot-barre'));
    o.appendChild(pieceOnglet('ot-pied'));
    var lab = document.createElement('span');
    lab.textContent = titre;
    // L'onglet coupe un titre long : le survol le donne en entier.
    o.title = titre;
    o.appendChild(lab);
    // LA PASTILLE EST UN BOUTON. `MainBarTab.init` accroche `bottom.but`, et
    // c'est SON `onPress` qui déroule le menu du slot (`slot.getMenu()`). La
    // plaque extraite du SWF est NUE : la pastille porte le fruit que
    // `getIconLabel()` choisit — l'orange du bureau, la banane d'un
    // explorateur, la fraise d'un salon.
    var ico = document.createElement('button');
    ico.type = 'button';
    ico.className = 'fb-onglet-ico';
    ico.title = T('bureau.menuOnglet', 'Menu de l\'onglet');
    ico.style.backgroundImage = 'url(' + fruitUrl(fruit) + ')';
    ico.addEventListener('click', function (e) {
      e.stopPropagation();              // le clic sur la plaque ACTIVE ; ici, non
      menuOnglet(id);
    });
    o.appendChild(ico);
    // La COUTURE (#205, profondeur 13) : la bande grise qui recoud l'onglet au
    // liseré de la barre, par-dessus la plaque comme par-dessus le pied.
    o.appendChild(pieceOnglet('ot-couture'));
    // `warning()` ne pose PAS de calque : `FEMC.setColor` décale les canaux du
    // clip entier (cf. `#fb-onglet-flash` et la note de bureau-frutiz.css).
    // Les deux teintes masquées qui vivaient ici éclaircissaient là où
    // l'époque assombrit ; elles ont été retirées.
    o.addEventListener('click', function () { activerSlot(id); });
    // Le clic droit ouvre le même menu : commodité du portage, sans coût.
    o.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      menuOnglet(id);
    });
    o.etat = { y: 0, h: TAB_PLAQUE, cible: 0, anim: null, dernier: 0 };
    poserOnglet(o);
    // `init` pose le clip à `_y = −30` et lui donne un `addSlide` vers 0 :
    // l'onglet TOMBE de sous la barre.
    o.style.top = TAB_ARRIVEE + 'px';
    fond.style.top = TAB_ARRIVEE + 'px';
    $('#bureau-onglets-noir').appendChild(fond);
    $('#bureau-onglets').appendChild(o);
    requestAnimationFrame(function () {
      o.classList.add('pose'); fond.classList.add('pose');
      o.style.top = '0px'; fond.style.top = '0px';
    });
    return o;
  }

  // `_global.main.tabSpace` : les onglets se posent à `rang × 110`, le premier
  // à l'origine de la barre (cornerX).
  function dessinerOnglets() {
    var barre = $('#bureau-onglets');
    if (!barre) return;
    var liste = [{ id: 'bureau' }].concat(slots);
    var vus = document.querySelectorAll('.fb-onglet');
    for (var i = 0; i < vus.length; i++) {
      var o = vus[i];
      var id = o.getAttribute('data-slot');
      var rang = -1;
      for (var j = 0; j < liste.length; j++) if (liste[j].id === id) rang = j;
      if (rang < 0) { if (o.fond) o.fond.remove(); o.remove(); continue; }
      o.style.left = (rang * TAB_ESPACE) + 'px';
      o.fond.style.left = o.style.left;
      // L'EMPILEMENT. `MainBar.addTab` attache l'onglet à
      // `dp_tab + (tabMax − id × 2)` : plus le rang est GRAND, plus la
      // profondeur est BASSE — le nouvel onglet passe SOUS les précédents, et
      // « Bureau » reste devant. L'activation, elle, ne change pas la
      // profondeur : elle ne fait que DESCENDRE l'onglet de quatre pixels.
      o.style.zIndex = String(500 - rang);
      o.fond.style.zIndex = o.style.zIndex;
      var etait = o.classList.contains('actif');
      var est = (id === slotActif);
      if (est === etait) continue;
      o.classList.toggle('actif', est);
      if (est) {
        // `activate` : la plaque prend au moins 4 px, puis scrollDown. Un menu
        // encore déroulé garde sa hauteur ; un menu qu'on vient de refermer
        // laisse la sienne derrière lui — on vise alors le repos, et c'est
        // `scrollUp` qui rabattra la plaque en arrivant.
        o.etat.h = Math.max(TAB_PLAQUE, o.etat.h);
        o.etat.cible = ongletOuvert === o ? o.etat.h : TAB_PLAQUE;
      } else {
        // `deactivate` : flMenu = false, puis scrollUp vers flActive × 4 = 0.
        o.etat.cible = 0;
      }
      animerOnglet(o);
    }
  }

  /*
   * LA PAGE GARDE SA LIGNE. Changer d'onglet MASQUE des fenêtres
   * (`display: none` : l'onglet quitté, ou celles du bureau) — et une page
   * dans un cadre masqué perd sa hauteur : le navigateur la remet tout en
   * haut. Le forum rouvrait donc en tête de sujet chaque fois qu'on passait
   * par le bureau. On note, avant la bascule, où en était chaque cadre
   * visible (la page et ses zones qui défilent), et on l'y remet dès qu'il
   * réapparaît. Les cadres d'un autre site (refusés) gardent leur sort.
   */
  function noterDefilements() {
    var cadres = document.querySelectorAll('.fen iframe');
    for (var i = 0; i < cadres.length; i++) {
      var fr = cadres[i];
      if (!fr.getClientRects().length) continue;      // déjà caché : sa note tient
      try {
        var doc = fr.contentDocument;
        if (!doc || !doc.documentElement) continue;
        var notes = [];
        var tous = doc.querySelectorAll('*');
        for (var j = 0; j < tous.length; j++) {
          var el = tous[j];
          if (el.scrollTop > 0 || el.scrollLeft > 0) notes.push([el, el.scrollTop, el.scrollLeft]);
        }
        fr._defilements = notes;
      } catch (e) { /* cadre d'un autre site */ }
    }
  }
  function rendreDefilements() {
    var cadres = document.querySelectorAll('.fen iframe');
    for (var i = 0; i < cadres.length; i++) {
      var fr = cadres[i];
      if (!fr._defilements || !fr.getClientRects().length) continue;
      var notes = fr._defilements;
      fr._defilements = null;
      for (var j = 0; j < notes.length; j++) {
        if (!notes[j][0].isConnected) continue;          // la page a changé depuis
        notes[j][0].scrollTop = notes[j][1];
        notes[j][0].scrollLeft = notes[j][2];
      }
    }
  }

  function activerSlot(id) {
    if (slotActif === id) return;
    var avant = slotActif;
    noterDefilements();
    slotActif = id;
    // `Slot.deactivate` remet flMenu à faux : changer de slot referme le menu.
    fermerMenuOnglet();
    // Le bureau s'escamote quand un onglet prend la main (FPDesktop.onDeactivate
    // cache `mcDesk` ET la rangée d'icônes), et revient quand on le rappelle.
    document.body.classList.toggle('fb-onglet-actif', id !== 'bureau');
    document.body.classList.toggle('fb-onglet-jeu', !!jeuDuSlot(id));
    if (id === 'bureau') {
      Array.prototype.forEach.call(document.querySelectorAll('.fen-dessus'),
        function (e) { e.classList.remove('fen-dessus'); });
    }
    // `Slot.onActivate` : « if (this.flWarning) this.onStopWarning() » — le
    // slot qui prend la main cesse d'avertir (`MainBarTab.stopWarning`).
    var neuf = document.querySelector('.fb-onglet[data-slot="' + id + '"]');
    if (neuf) neuf.classList.remove('clignote');
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      var f = fenetres[s.panneau];
      if (!f) continue;
      f.fen.classList.toggle('fen-onglet-vue', s.id === id);
    }
    mini.suivre();
    if (avant !== id) dessinerOnglets();
    veillerSurLesJeux();
    rendreDefilements();
  }

  /**
   * `Slot.warning()` — un slot réclame l'attention.
   *
   * Le garde-fou est dans `Slot.warning` lui-même : un slot ACTIF n'avertit
   * jamais (« if (this.flActive) return false »), et un slot déjà en alerte
   * ne relance pas l'animation (« if (this.flWarning) return false »).
   * `FPTab.onWarning` appelle alors `MainBarTab.warning()`, qui teinte
   * l'onglet de `0xFFB1AB` à 30 %, une demi-seconde sur deux.
   */
  function avertirSlot(id) {
    if (!actif || !id || id === slotActif) return false;
    var o = document.querySelector('.fb-onglet[data-slot="' + id + '"]');
    if (!o || o.classList.contains('clignote')) return false;
    o.classList.add('clignote');
    return true;
  }

  /**
   * LE LIEN D'UN SALON EN PLEIN ÉCRAN s'ouvre par-dessus l'onglet : l'image,
   * l'avertissement d'un lien externe, le forum partaient sinon sur le bureau
   * escamoté, et l'on croyait le clic sans effet. Elles seules (et les boîtes
   * d'alerte, `fen-par-dessus`) : une fiche ou un message privé attend
   * toujours sur le bureau, dont l'onglet clignote.
   *
   * JAMAIS SUR UN JEU : rien ne doit couvrir une partie. Une fenêtre déjà
   * posée par-dessus s'y cache (`fb-onglet-jeu`) et revient avec l'onglet
   * suivant ; repasser par le bureau la lui rend.
   *
   * Rend vrai si la fenêtre se voit par-dessus l'onglet.
   */
  var lienEnCours = false;                // le temps d'ouvrir un « Lien Forum »
  function montrerDessus(fen) {
    if (slotActif === 'bureau' || jeuDuSlot(slotActif)) {
      fen.classList.remove('fen-dessus');
      return false;
    }
    fen.classList.add('fen-dessus');
    return true;
  }

  /**
   * Un message est arrivé dans une conversation (`box.Chat.onSend`).
   *
   *     if (cmode == "private" || cmode == "channel" && passwd != undefined) {
   *       if (mode == "desktop") this.activate();
   *       this.slot.warning();
   *     }
   *
   * Chaque conversation a SA fenêtre, ici comme d'époque : c'est l'onglet qui
   * porte CELLE DU SALON CONCERNÉ qui clignote — ou celui du BUREAU si elle y
   * est restée, exactement comme le fait `box.Chat` en remontant d'abord la
   * fenêtre au premier plan avant d'avertir le slot.
   *
   * (Quirk d'origine, laissé de côté : `onSend` exige `passwd != undefined`
   * pour un salon, `onSendUser` exige l'inverse — les deux gardes se
   * contredisent. Le light avertit dans les deux cas, salons et privés.)
   */
  function avertirConversation(salon) {
    var f = salon ? fenetres['salon:' + salon] : null;
    // Sans salon nommé (une annonce globale), c'est la conversation qu'on
    // regarde qui s'agite.
    if (!f) f = fenetres['salon:' + salonCourant()];
    if (!f) return false;
    return avertirSlot(f.onglet || 'bureau');
  }

  /**
   * Le « ─ » du bandeau : la fenêtre quitte le bureau pour un onglet.
   *
   * `flGo` dit si l'onglet PREND LA MAIN dans la foulée. Ce n'est pas un
   * détail : `WinStandard.putInTab` passe `Key.isDown(17)` — donc VRAI sous
   * Ctrl seulement — jusqu'à `FPSlotList.addSlot(slot, flGo)`, qui ne fait
   * `slot.mc.activate()` que si flGo. Au clic ordinaire, la fenêtre SE RANGE :
   * l'onglet se pose dans la barre et on reste sur le bureau, fond d'écran
   * compris. On l'activait toujours — la fenêtre s'étalait aussitôt en plein
   * écran et le bureau disparaissait sous elle.
   */
  function mettreEnOnglet(idPanneau, flGo) {
    var f = fenetres[idPanneau];
    if (!f || f.onglet) return;
    var id = 'tab-' + idPanneau;
    // On retient la pose du bureau : « Vers bureau » la rendra telle quelle.
    f.poseBureau = {
      left: f.fen.style.left, top: f.fen.style.top,
      width: f.fen.style.width, height: f.fen.style.height,
    };
    f.onglet = id;
    slots.push({ id: id, titre: f.txt.textContent, fruit: f.fruit, panneau: idPanneau });
    creerOnglet(id, f.txt.textContent, f.fruit).title = f.txt.title || f.txt.textContent;
    f.fen.classList.remove('fen-dessus');
    f.fen.classList.add('fen-en-onglet');
    f.fen.style.left = ''; f.fen.style.top = '';
    f.fen.style.width = ''; f.fen.style.height = '';
    if (flGo) activerSlot(id);
    dessinerOnglets();
    majBouilles();
    veillerSurLesJeux();
  }

  /** `FPTab.moveToDesktop` : l'onglet rend sa fenêtre au bureau. */
  function versBureau(idOnglet) {
    var s = null;
    for (var i = 0; i < slots.length; i++) if (slots[i].id === idOnglet) s = slots[i];
    if (!s) return;
    var f = fenetres[s.panneau];
    slots.splice(slots.indexOf(s), 1);
    if (f) {
      f.onglet = null;
      f.fen.classList.remove('fen-en-onglet', 'fen-onglet-vue');
      if (f.poseBureau) {
        f.fen.style.left = f.poseBureau.left; f.fen.style.top = f.poseBureau.top;
        f.fen.style.width = f.poseBureau.width; f.fen.style.height = f.poseBureau.height;
      }
      /*
       * …MAIS DANS LA ZONE UTILE. Un jeu lancé depuis la Frusion passe en
       * onglet à peine sa fenêtre bâtie, avant qu'elle ait glissé du coin à
       * sa place : la pose retenue était (0, 0), SOUS la main bar (bouille,
       * mandala), et « Vers bureau » l'y rendait telle quelle — sa barre de
       * titre cachée, il fallait passer en mode rapide pour l'attraper.
       * `WinStandard.moveToDesktop` repasse par `updateDeskPos`, donc par
       * `recal` : la fenêtre revient bornée au coin, comme toute fenêtre.
       */
      // La taille se lit dans la pose, pas à l'écran : la fenêtre est encore
      // cachée avec son onglet, et `offsetWidth` y vaut zéro (elle revenait
      // à son minimum).
      var pose = posDe(f.fen);
      pose.w = parseFloat(f.fen.style.width) || pose.w;
      pose.h = parseFloat(f.fen.style.height) || pose.h;
      var pos = recal(pose, f.minimum || { w: 160, h: 60 });
      f.fen.style.left = pos.x + 'px'; f.fen.style.top = pos.y + 'px';
      f.fen.style.width = pos.w + 'px'; f.fen.style.height = pos.h + 'px';
      premierPlan(f.fen);
    }
    slotActif = null;                   // pour forcer la bascule
    activerSlot('bureau');
    dessinerOnglets();
    majBouilles();
    veillerSurLesJeux();
  }

  // ── LE MENU D'UN ONGLET (`MainBarTab.attachMenu`) ─────────────────────
  //
  // Ce n'est pas un menu contextuel flottant, et ce n'est pas non plus un
  // panneau posé sur l'onglet : `attachMenu` crée un clip VIDE dans l'onglet,
  // étire la plaque —
  //
  //     barre._height = tabMenuMargeUp + n × tabMenuSpace     (8 + n × 18)
  //
  // — puis `scrollDown` fait descendre l'onglet jusqu'à cette hauteur, ce qui
  // dégage la place au-dessus de l'étiquette. Les entrées sont des `butText`
  // de 100 × tabMenuSpace, gras, posées à `_x = tabMenuMargeLeft` (4) et
  // `_y = −(i × tabMenuSpace + 16)` : l'index 0 EN BAS. `FPTab.getMenu`
  // rendant [« Vers bureau », « Fermer »], on lit donc, de haut en bas,
  // « Fermer » puis « Vers bureau ».
  /*
   * LE MENU DE L'ONGLET « BUREAU » — il existe, et il tient quatre entrées.
   *
   * Le portage avait conclu que `FPDesktop` n'en avait pas ; c'était faux, et
   * la pastille de l'onglet ne faisait donc rien. `FPDesktop.getMenu`
   * (0xb97cd) se lit d'un bloc :
   *
   *     getMenu = function () {
   *       var m;
   *       if (me.name est l'un de bumdum, deepnight, yota, whitetigle, skool,
   *           warp, roger, test, ernest, hiko, ou (en minuscules) gaspard ou
   *           snowstar)
   *         m = [ {title: "Invisibilité",      → mainCnx.cmd("invisible")},
   *               {title: "Créer accessoires", → desktop.addBox(new
   *                                               box.NewBouille())},
   *               {title: "Afficher debug",    → moveDebugToDesktop()} ];
   *       else m = [];
   *       var t = main.mainBar.flHalfHide ? "Afficher barre" : "Mode rapide";
   *       m.push({title: "Se déconnecter", → logout()});
   *       m.push({title: "Mode light",     → golight()});
   *       m.push({title: t,                → main.mainBar.toggleHalfHide()});
   *       m.push({title: "Recherche",      → uniqWinMng.open("search")});
   *       return m;
   *     };
   *
   * Les trois premières sont l'outillage des AUTEURS (les pseudos sont ceux de
   * Motion-Twin) : elles n'ont pas cours ici. Restent les quatre de tout le
   * monde, et chacune existait déjà ailleurs dans le portage — il ne manquait
   * que de les rassembler là où l'époque les mettait.
   *
   * UNE SEULE A CHANGÉ DE SENS. « Mode light » menait du bureau Flash à la
   * version légère ; les deux ont échangé leurs rôles — se connecter mène
   * désormais au portage natif — et l'entrée dit donc « Mode Flash » et ouvre
   * main.swf. La place dans le menu, elle, ne bouge pas.
   *
   * C'est aussi le menu du CLIC DROIT sur le fond d'écran (cf. `menuDuBureau`,
   * qui n'y ajoute que « Nouveau dossier »).
   */
  function menuDuSlot(idOnglet) {
    if (idOnglet === 'bureau') {
      return [
        { titre: T('bureau.seDeconnecter', 'Se déconnecter'), faire: deconnecter },
        // L'entrée d'époque menait au light ; les deux ont échangé leurs
        // rôles (cf. `passerEnFlash`) et c'est main.swf qu'elle ouvre.
        { titre: T('bureau.modeFlash', 'Mode Flash'), faire: passerEnFlash },
        // `flHalfHide` décide du libellé, pas de l'action : c'est la même
        // bascule dans les deux sens.
        { titre: repli.actif ? T('bureau.afficherBarre', 'Afficher barre') : T('bureau.modeRapide', 'Mode rapide'),
          faire: function () { basculerRepli(); } },
        { titre: T('bureau.recherche', 'Recherche'), faire: ouvrirRecherche },
      /* LE COSTUME — une entrée de plus, tout en haut (le dernier index), pour
         le joueur à qui l'admin a confié celui d'un personnage du parc
         (Gromelin) : elle porte son nom et ouvre la loge (/loge/), d'où on
         l'incarne au chat. Le profil du light dit qui y a droit
         (`state.costumes`) ; les autres gardent les quatre entrées de tout
         le monde. */
      ].concat(costumesConfies().map(function (c) {
        return { titre: c.nom, faire: ouvrirLoge };
      }));
    }
    var m = [
      { titre: T('bureau.versBureau', 'Vers bureau'), faire: function () { versBureau(idOnglet); } },
      { titre: T('commun.fermer', 'Fermer'), faire: function () {
        var s = slotDe(idOnglet);
        if (s) fermerFenetre(s.panneau);
      } },
    ];
    /* « DÉPORTER » — l'index le plus GRAND se dessine le plus HAUT (`_y =
       −(i × tabMenuSpace + 16)`), l'entrée arrive donc au-dessus de
       « Fermer », comme demandé. Elle n'existe que pour les onglets qui
       PORTENT UN JEU : c'est le seul contenu qui vaille d'être vu seul, à sa
       taille, sur son écran. Les trois jeux restés en Flash n'en ont pas
       besoin — ils s'ouvrent DÉJÀ ainsi et n'ont pas d'onglet. */
    var jeu = jeuDuSlot(idOnglet);
    if (jeu) m.push({ titre: T('bureau.deporter', 'Déporter'), faire: function () { deporterJeu(jeu, idOnglet); } });
    // LE FORUM AUSSI. Il l'avait d'office — le bureau d'époque l'envoie
    // dehors, et le portage a longtemps suivi ; il s'ouvre maintenant ici
    // comme les autres rubriques, et sortir redevient un choix. C'est le seul
    // contenu non-jeu qui vaille d'être vu seul : il a sa largeur, ses
    // brouillons, et l'on continue de discuter à côté.
    var s = slotDe(idOnglet);
    if (s && s.panneau === 'forum-panel') m.push({ titre: T('bureau.deporter', 'Déporter'), faire: deporterForum });
    return m;
  }

  function slotDe(idOnglet) {
    for (var i = 0; i < slots.length; i++) if (slots[i].id === idOnglet) return slots[i];
    return null;
  }
  /** La rubrique de jeu que porte ce panneau, s'il en porte une. */
  function jeuDuPanneau(idPanneau) {
    for (var cle in JEUX_LIGHT) {
      if (!Object.prototype.hasOwnProperty.call(JEUX_LIGHT, cle)) continue;
      var tab = JEUX_LIGHT[cle];
      var rub = RUBRIQUES[tab];
      if (rub && rub.panneau === '#' + idPanneau) return tab;
    }
    // Un jeu de CARTOUCHE n'a pas de disque : il se reconnaît à sa cartouche.
    for (var i = 0; i < CARTOUCHES.length; i++) {
      var t = CARTOUCHES[i].onglet || CARTOUCHES[i].jeu, r = RUBRIQUES[t];
      if (r && r.panneau === '#' + idPanneau) return t;
    }
    return null;
  }
  /** La rubrique de jeu que porte cet onglet, s'il en porte une. */
  function jeuDuSlot(idOnglet) {
    var s = slotDe(idOnglet);
    return s ? jeuDuPanneau(s.panneau) : null;
  }
  // Le bureau montre ou cache une fenêtre sans passer par `activateTab` : il
  // fait mesurer tout de suite quels jeux sont à l'écran (light.html,
  // `veillerSurLesJeux` — le jeu caché se met en veille, le jeu revenu repart).
  function veillerSurLesJeux() {
    var P = window.JeuxPortes;
    if (P && P.veiller) P.veiller();
  }
  /*
   * Le jeu passe dans une fenêtre de navigateur, et QUITTE la page : deux
   * instances du même jeu écriraient la même sauvegarde chacune de son côté.
   * On referme donc sa fenêtre du bureau — et la Frusion le sait, pour que
   * l'éjection du disque referme la bonne chose.
   */
  function deporterJeu(tab, idOnglet, confirme) {
    var P = window.JeuxPortes;
    var rub = RUBRIQUES[tab];
    if (!P || !P.deporter || !rub) return;
    /* UNE PARTIE EN COURS SERAIT PERDUE. La fenêtre du navigateur repart d'une
       page neuve : un navigateur ne sait pas y faire passer un jeu en marche.
       On prévient donc — et on propose « Vers bureau », qui, lui, détache la
       fenêtre du jeu sur le bureau SANS l'interrompre. Un jeu à peine ouvert
       (rien cliqué, rien tapé) se déporte sans question. */
    if (!confirme && P.entame && P.entame(tab)) {
      var nom = JEUX_NOM[tab] || T('bureau.ceJeu', 'ce jeu');
      demander(T('bureau.deporterQuestion', 'Déporter {jeu} ? '
        + 'Ta partie en cours sera relancée : le jeu repart de zéro dans la nouvelle fenêtre. '
          + 'Pour la garder, choisis « Vers bureau » : le jeu passe en fenêtre sur le bureau, sans s’arrêter.',
        { jeu: nom }), '',
        [
          { titre: T('bureau.versBureau', 'Vers bureau'), faire: function () { if (idOnglet) versBureau(idOnglet); } },
          { titre: T('bureau.deporter', 'Déporter'), faire: function () { deporterJeu(tab, idOnglet, true); } },
          { titre: T('commun.annuler', 'Annuler'), faire: function () {} },
        ]);
      return;
    }
    if (!P.deporter(tab, rub.l, rub.h)) {
      alerte(T('bureau.jeuBloque', 'Fenêtre bloquée : le navigateur a refusé d’ouvrir la fenêtre du jeu.'));
      return;
    }
    var panneau = $(rub.panneau);
    if (panneau && fenetres[panneau.id]) fermerFenetre(panneau.id);
    if (frusion && frusion.jeu === tab) { frusion.jeu = null; frusion.jeuDeporte = tab; }
  }

  // `FPDesktop.logout` : on part. La confirmation en deux temps est une
  // prudence du TIROIR mobile, où le doigt dérape ; on repasse par son bouton
  // pour ne pas dédoubler le chemin (fermeture de la socket comprise), en
  // l'armant puis en le confirmant d'un seul geste.
  function deconnecter() {
    var b = $('#logout-btn');
    if (!b) return;
    b.click();
    b.click();
  }

  /*
   * `FPDesktop.golight`, DANS L'AUTRE SENS.
   *
   * D'époque, l'entrée menait du bureau Flash à la version légère : le Flash
   * était la porte d'entrée, le light la sortie de secours. Les deux ont
   * échangé leurs rôles — se connecter mène désormais ici, au portage natif —
   * et l'entrée mène donc à main.swf, la vérité historique, pour qui veut
   * continuer d'y jouer.
   *
   * On emporte le SID dans l'adresse : `/legacy` le vérifie côté serveur et
   * renvoie à l'accueil sans lui. Il vit dans le `localStorage` du light
   * (`fp_light_session`), là où la reprise de session le range.
   */
  function passerEnFlash() {
    var sid = '';
    try {
      var s = window.state && window.state.sid;
      if (!s) {
        var j = JSON.parse(localStorage.getItem('fp_light_session') || '{}');
        s = j && j.sid;
      }
      sid = s || '';
    } catch (e) { sid = ''; }
    window.location.href = '/legacy' + (sid ? '?sid=' + encodeURIComponent(sid) : '');
  }

  /** Les costumes que ce joueur peut porter : [{ pnj, nom }], d'après son profil. */
  function costumesConfies() {
    var l = window.state && window.state.costumes;
    return Array.isArray(l) ? l.filter(function (c) { return c && c.nom; }) : [];
  }
  // La loge est une page à part, dans sa propre fenêtre : le bureau reste
  // ouvert à côté, sous le nom du joueur. Elle retrouve la session toute seule
  // (le stockage du navigateur) : rien ne passe par l'adresse. Une fenêtre
  // refusée par le navigateur ? On y va dans celle-ci.
  function ouvrirLoge() {
    var f = null;
    try { f = window.open('/loge/', 'fp-loge'); } catch (e) { f = null; }
    if (!f) window.location.href = '/loge/';
  }

  // `uniqWinMng.open("search")` : la fenêtre de recherche, celle-là même que le
  // bouton du bas de la bande des contacts ouvre. (Elle tenait lieu jusqu'ici
  // d'un renvoi vers le Bouilloscope, faute d'annuaire ; il y en a un.)
  function ouvrirRecherche() { ouvrirRechercheFenetre(); }

  function retirerMenu(o) {
    var m = o.querySelector('.ot-menu');
    if (m) m.remove();
  }

  function fermerMenuOnglet() {
    var o = ongletOuvert;
    ongletOuvert = null;
    if (!o) return;
    o.classList.remove('menu-ouvert');
    // `bottom.but.onPress` quand flMenu : scrollUp. C'est LUI qui retire le
    // menu — à l'arrivée seulement : la plaque le porte jusqu'en haut.
    o.etat.cible = o.classList.contains('actif') ? TAB_PLAQUE : 0;
    animerOnglet(o);
  }

  function menuOnglet(idOnglet) {
    var onglet = document.querySelector('.fb-onglet[data-slot="' + idOnglet + '"]');
    if (!onglet) return;
    // Un second appui referme, comme `bottom.but.onPress` quand `flMenu`.
    if (ongletOuvert === onglet) { fermerMenuOnglet(); return; }
    fermerMenuOnglet();
    var entrees = menuDuSlot(idOnglet);
    if (!entrees.length) { activerSlot(idOnglet); return; }
    retirerMenu(onglet);
    var m = document.createElement('div');
    m.className = 'ot-menu';
    m.style.left = MENU_MARGE_GAUCHE + 'px';
    entrees.forEach(function (e, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = e.titre;
      b.style.top = (-(i * MENU_ESPACE + 16)) + 'px';
      b.style.width = MENU_LARGEUR + 'px';
      b.style.height = MENU_ESPACE + 'px';
      b.style.lineHeight = MENU_ESPACE + 'px';
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        fermerMenuOnglet();
        e.faire();
      });
      m.appendChild(b);
    });
    onglet.appendChild(m);
    onglet.etat.h = MENU_MARGE_HAUT + entrees.length * MENU_ESPACE;
    onglet.etat.cible = onglet.etat.h;
    animerOnglet(onglet);
    onglet.classList.add('menu-ouvert');
    ongletOuvert = onglet;
    setTimeout(function () {
      document.addEventListener('pointerdown', function fermer(ev) {
        if (m.contains(ev.target)) return;
        document.removeEventListener('pointerdown', fermer);
        fermerMenuOnglet();
      });
    }, 0);
  }

  function fermerFenetre(idPanneau) {
    var f = fenetres[idPanneau];
    if (!f) return;
    // Une fenêtre en onglet emporte son onglet avec elle.
    if (f.onglet) {
      for (var i = slots.length - 1; i >= 0; i--) {
        if (slots[i].id === f.onglet) slots.splice(i, 1);
      }
      if (slotActif === f.onglet) { slotActif = null; activerSlot('bureau'); }
      dessinerOnglets();
    }
    f.panneau.classList.remove('active');
    // On le dit à la page : la fenêtre « /gift » renvoie Père Melin en se fermant.
    try { document.dispatchEvent(new CustomEvent('fb:fenetre-fermee', { detail: idPanneau })); } catch (e) {}
    /*
     * FERMER LA FENÊTRE D'UN JEU, C'EST L'ARRÊTER.
     *
     * Le panneau rendu à sa place emporte son cadre — et déplacer un cadre
     * dans le document RECRÉE son contexte de navigation : un cadre encore
     * adressé rechargeait le jeu, caché, derrière le bureau. Il y vivait à
     * plein régime (boucle d'images, guetteur, sons) jusqu'à la fois
     * suivante, où l'ouverture le rechargeait encore. Trois chargements par
     * partie, et les parties d'avant jamais fermées — le « de plus en plus
     * lent » des joueurs qui enchaînent. On décharge AVANT de déplacer : le
     * cadre voyage vide, et la prochaine ouverture repart de zéro, comme un
     * disque qu'on remet dans la Frusion.
     */
    var jeuFerme = jeuDuPanneau(idPanneau);
    if (jeuFerme && window.JeuxPortes && JeuxPortes.decharger) JeuxPortes.decharger(jeuFerme);
    // LE FORUM EST UN CADRE COMME EUX, et pour la même raison : rendu à sa
    // place, il rechargerait sa page derrière le bureau — une seconde lecture,
    // un second voyant, des sujets marqués « vus » que personne n'a ouverts.
    if (idPanneau === 'forum-panel' && window.ForumPorte && ForumPorte.decharger) ForumPorte.decharger();
    if (idPanneau === 'paris-sheet' && window.ParisPorte) ParisPorte.decharger();
    if (idPanneau === 'pepins-sheet' && window.PepinsPorte) PepinsPorte.decharger();
    if (idPanneau === 'quetes-sheet' && window.QuetesLight) QuetesLight.ferme();
    rendre(f.panneau, f.origine);
    f.fen.remove();
    delete fenetres[idPanneau];
    allumerIconeCartouches();
    // `box.Chat.close` (0x2a0be) : fermer la fenêtre d'une conversation, c'est
    // la quitter — `channelMng.remove(group)` pour un salon public,
    // `chatMng.unsetBox(user)` pour un privé. Le cadre s'en va avec elle, et
    // la rubrique aussi : celle-ci retient le panneau, qui n'existe plus.
    if (f.salon) {
      delete RUBRIQUES[idPanneau];
      if (window.SalonsBureau && SalonsBureau.fermerCadre) SalonsBureau.fermerCadre(f.salon);
    }
    // `box.Explorer.close` oublie le dossier courant : rouverte, la fenêtre
    // repart de sa racine.
    for (var cle in exEtats) {
      if (exEtats[cle].panneau && exEtats[cle].panneau.id === idPanneau) exEtats[cle].uid = null;
    }
    // FERMER LE JEU, C'EST ÉJECTER. D'époque le jeu ne se ferme pas tout
    // seul : c'est `FrusionSlot.onReadyToClose` qui prévient le lecteur, et le
    // lecteur rend le disque. Ici la fenêtre du jeu joue le rôle du slot.
    if (frusion && frusion.jeu) {
      var rub = RUBRIQUES[frusion.jeu];
      if (rub && rub.panneau === '#' + idPanneau) {
        frusion.jeu = null;
        frusion.stopDisc('releaseDisc');
      }
    }
    mini.jeuFerme(idPanneau);
  }

  function creerFenetre(rub, panneau, cle) {
    cle = cle || panneau.id;
    var fen = document.createElement('div');
    fen.className = 'fen';
    fen.style.width = Math.min(rub.l, window.innerWidth - 24) + 'px';
    fen.style.height = Math.min(rub.h, window.innerHeight - CORNER_Y - 12) + 'px';
    /*
     * OÙ ELLE SE POSE — dans le COIN, et elle y reste.
     *
     * `WinStandard.init` (0x53807) ne donne aucune position à la fenêtre :
     *
     *     if (this.pos === undefined) this.pos = { x: 0, y: 0, w: 0, h: 0 };
     *
     * et c'est `recal` (0x5411f) qui en fait une place réelle, en bornant au
     * coin de la zone utile :
     *
     *     pos.x = max(cornerX, min(mcw - pos.w, pos.x))   →   cornerX
     *     pos.y = max(cornerY, min(mch - pos.h, pos.y))   →   cornerY
     *
     * Une fenêtre neuve se pose donc SOUS LA MAIN BAR ET CONTRE LA BANDE DES
     * CONTACTS, et elle n'en bouge plus : il n'y a pas d'escalier d'ouverture
     * dans main.swf. Celui qu'on avait ici — 450 + n×26, 185 + n×24 — était une
     * invention, et c'est elle qui envoyait les fenêtres au milieu du bureau.
     *
     * DEUX FENÊTRES dérogent, et elles le font en écrivant leur propre `pos`
     * dans leur `init` :
     *
     *     win.Explorer  (0x92447)  pos = { x: 50, y: 50, w: 400, h: 400 }
     *                              puis moveToCenter()      → au milieu
     *     win.ViewMail  (0xc8910)  pos = { x: 50, y: 50, w: 500, h: 400 }
     *                              sans moveToCenter        → à (50, cornerY)
     *
     * Rouvrir une fenêtre déjà bâtie ne la déplace pas non plus : `Box.init`
     * prend alors sa branche `else` (swapDepths + onChangeMode), et
     * `moveToPos` part de là où elle est.
     */
    var place;
    if (rub.centre) {
      // `WinStandard.moveToCenter` (0x55bee) — et ce n'est PAS « le milieu de
      // la zone utile » :
      //
      //     pos.x = (mcw - (main.cornerX + pos.w)) / 2
      //     pos.y = (mch - (main.cornerY + pos.h)) / 2
      //
      // Le coin est SOUSTRAIT, pas ajouté : la fenêtre se pose donc un demi-
      // coin plus haut et plus à gauche que le vrai centre. `recal` la ramène
      // ensuite dans le cadre si elle en sort, puis `moveToPos` l'y fait
      // GLISSER depuis le coin : une fenêtre centrée ne saute pas au milieu.
      place = {
        x: (window.innerWidth - (CORNER_X + parseFloat(fen.style.width))) / 2,
        y: (window.innerHeight - (CORNER_Y + parseFloat(fen.style.height))) / 2,
      };
    } else if (rub.pos) {
      // Une fenêtre qui écrit son `pos` : `recal` la bornera au coin si sa
      // place tombe dessous (c'est le cas de `y` = 50 sous une main bar de 106).
      place = { x: rub.pos.x, y: rub.pos.y };
    } else {
      place = { x: 0, y: 0 };            // `recal` en fera (cornerX, cornerY)
    }
    /*
     * L'ARRIVÉE : la fenêtre VIENT DU COIN, elle n'apparaît pas à sa place.
     *
     * `Box.init` (0x23286) attache le clip sans lui donner de position —
     *
     *     this.slot.slotList.mc.attachMovie(this.winType, id, this.depth, this.winOpt)
     *
     * et `winOpt` ne porte que `box` et `title`. Un clip fraîchement attaché
     * est donc à (0, 0) de `slotList.mc`, c'est-à-dire au coin de la scène.
     * La suite pose sa place et l'y envoie EN GLISSANT :
     *
     *     endInit → onChangeMode (0x543d5) → initDesktopMode → update (0x53e06)
     *             → updatePos (0x53e3d) → updateDeskPos (0x53f47)
     *             → recal(); moveToPos()
     *
     * D'où la fenêtre qui sort de sous la main bar en diagonale. Ce n'est vrai
     * qu'à la PREMIÈRE ouverture : rouvrir une fenêtre déjà bâtie prend la
     * branche `else` de `Box.init` (swapDepths + onChangeMode), et `moveToPos`
     * part alors de la place où elle est déjà — donc ne bouge pas.
     */
    fen.style.left = '0px';
    fen.style.top = '0px';
    fen._entree = recal(
      { x: place.x, y: place.y, w: parseFloat(fen.style.width), h: parseFloat(fen.style.height) },
      rub.min || { w: 320, h: 220 });
    // `recal` borne la TAILLE autant que la place (`pos.w`, `pos.h`) : une
    // rubrique peut donc déclarer un gabarit plus petit que son minimum — ou
    // ne rien déclarer du tout, comme `win.Chat` dont le `pos` reste à zéro —
    // et la fenêtre s'ouvre au minimum de son contenu. Sans cette ligne, la
    // largeur écrite plus haut restait telle quelle et le minimum n'agissait
    // qu'à la poignée.
    fen.style.width = Math.round(fen._entree.w) + 'px';
    fen.style.height = Math.round(fen._entree.h) + 'px';

    var titre = document.createElement('div');
    titre.className = 'fen-titre';
    var pastille = document.createElement('span');
    pastille.className = 'fen-pastille';
    pastille.style.backgroundImage = 'url(' + fruitUrl(rub.fruit) + ')';
    var txt = document.createElement('span');
    txt.className = 'txt';
    txt.textContent = rub.titre;
    // Les vrais boutons du bandeau (butGroupWinTop) : la MISE EN ONGLET puis
    // la croix, la croix au bord — l'ordre du bureau Flash. Le premier n'est
    // pas un « replier » : `WinStandard.putInTab()` fait glisser la fenêtre
    // hors de l'écran par le haut, puis la donne à un onglet
    // (`FPDesktop.tab`). Ctrl enfoncée, la glissade est sautée — c'est écrit
    // tel quel dans le moteur (`if(Key.isDown(17))`).
    var plier = document.createElement('button');
    plier.className = 'fen-btn plier';
    plier.title = T('bureau.mettreEnOnglet', 'Mettre en onglet');
    plier.addEventListener('click', function (e) {
      // Ctrl : pas de glissade, ET l'onglet prend la main — c'est le même
      // `Key.isDown(17)` qui commande les deux (`putInTab` → `addSlot(…, true)`).
      if (e.ctrlKey || e.metaKey) { mettreEnOnglet(cle, true); return; }
      fen.classList.add('fen-glisse');
      var apres = function () {
        fen.removeEventListener('transitionend', apres);
        fen.classList.remove('fen-glisse');
        // Clic ordinaire : la fenêtre se RANGE, on reste sur le bureau.
        mettreEnOnglet(cle, false);
      };
      fen.addEventListener('transitionend', apres);
      // Filet : si la transition ne part pas (fenêtre déjà hors flux), on
      // bascule quand même.
      setTimeout(function () {
        if (fen.classList.contains('fen-glisse')) apres();
      }, 420);
    });
    var fermer = document.createElement('button');
    fermer.className = 'fen-btn fermer';
    fermer.title = T('commun.fermer', 'Fermer');
    titre.appendChild(pastille);
    titre.appendChild(txt);
    // `sansOnglet` : une petite question (le nom d'un dossier) ne se range pas
    // en onglet — seule la croix reste.
    if (!rub.sansOnglet) titre.appendChild(plier);
    titre.appendChild(fermer);

    var corps = document.createElement('div');
    corps.className = 'fen-corps';
    fen.appendChild(titre);
    fen.appendChild(corps);
    // La poignée de redimensionnement (butResize) : flResizable vaut vrai par
    // défaut dans WinStandard — toutes nos fenêtres l'ont.
    var minimum = rub.min || { w: 320, h: 220 };
    devantAuClic(fen);
    rendreDeplacable(fen, titre);
    // `flResizable` vaut vrai par défaut dans WinStandard, mais pas partout :
    // `win.Log.init` le met à FAUX. Une fenêtre `fixe` n'a donc pas de
    // poignée du tout — pas même invisible.
    if (!rub.fixe) {
      var poignee = document.createElement('div');
      poignee.className = 'fen-poignee';
      poignee.title = T('bureau.redimensionner', 'Redimensionner');
      fen.appendChild(poignee);
      rendreRedimensionnable(fen, poignee, minimum);
    } else {
      fen.classList.add('fen-fixe');
    }
    $('#bureau-fenetres').appendChild(fen);
    premierPlan(fen);
    // `updateDeskPos` : la fenêtre, encore au coin, part vers sa place.
    glisserVers(fen, fen._entree);
    fen._entree = null;

    var f = {
      fen: fen, corps: corps, panneau: panneau, minimum: minimum, cle: cle,
      origine: deplacer(panneau, corps),
      // Le salon d'une fenêtre de conversation ; nul pour toutes les autres.
      salon: rub.salon || null,
      txt: txt, pastille: pastille, topbar: null,
      // Le fruit du type de fenêtre : le bandeau ET l'onglet le portent —
      // c'est `getIconLabel()` qui le donne, une fois pour les deux.
      fruit: rub.fruit || null, onglet: null, poseBureau: null,
    };
    fermer.addEventListener('click', function () { fermerFenetre(cle); });
    return f;
  }

  // ── LA FENÊTRE D'UN JOURNAL GRANDIT AVEC SA PAGE ─────────────────────────
  // `win.Log` n'est pas redimensionnable, mais sa hauteur n'est pas fixe pour
  // autant : le `frameSet` la recalcule à chaque `update()`. `main.showFrame`
  // a `min.h = 200`, et les blocs de la page ont chacun `min.h = 60` avec 6 px
  // d'écart — quand ils dépassent les 200, c'est la fenêtre qui cède.
  //   hauteur = 3 (cadre+liseré) + 16 (bandeau) + zone + 24 (pied) + 2 + 3
  //   zone    = max(200, somme des blocs + (n − 1) × 6)
  // Vérifié sur le relevé : deux blocs → zone 200 → 246 de haut, au pixel.
  // Un bloc fait 60 au moins ; un texte long l'agrandit, d'où `hauteur`, la
  // somme MESURÉE par le light (blocs et écarts).
  function ajusterJournal(hauteur) {
    if (!actif) return;
    var p = $('#evt-panel');
    var f = p && fenetres[p.id];
    if (!f || !f.fen || f.fen.classList.contains('pliee')) return;
    // + 4 : le blanc du haut (2) et le contour du dernier bloc (2).
    var h = (46 + Math.max(200, Math.ceil(hauteur || 0) + 4)) + 'px';
    // En onglet, la fenêtre occupe tout : la hauteur attend son retour.
    if (f.onglet) { if (f.poseBureau) f.poseBureau.height = h; return; }
    if (f.fen.style.height === h) return;
    f.fen.style.height = h;
    // Plus haute, elle peut dépasser le bas de l'écran : elle remonte. Pas
    // pendant son entrée, qui la mène déjà à sa place.
    if (!f.fen._glisse) bornerDansEcran(f.fen);
  }
  // Ce qu'une page de journal peut occuper sans que la fenêtre sorte de l'écran.
  function placeJournal() {
    return Math.max(200, window.innerHeight - CORNER_Y - 50);
  }

  // Le bandeau des SCORES ne dit pas « Scores » mais « Scores - Burning kiwi -
  // mer 26 aout » : `win.Score` le retitre à chaque classement choisi. Le
  // light compose déjà cette phrase pour son propre bandeau — il nous la
  // passe, on la met où le bureau la met.
  // `bulle` : ce que dit le survol, quand c'est plus que le titre (le sujet
  // d'un salon) — l'onglet et le bandeau coupent l'un comme l'autre.
  function retitrer(idPanneau, texte, bulle) {
    var f = fenetres[idPanneau];
    if (!f || !texte) return;
    if (f.txt) { f.txt.textContent = texte; f.txt.title = bulle || texte; }
    // `FPTab.setTitle` suit le titre de sa fenêtre : l'onglet se retitre avec
    // le bandeau.
    if (f.onglet) {
      for (var i = 0; i < slots.length; i++) if (slots[i].id === f.onglet) slots[i].titre = texte;
      var o = document.querySelector('.fb-onglet[data-slot="' + f.onglet + '"] span');
      if (o) { o.textContent = texte; o.parentNode.title = bulle || texte; }
    }
  }

  /* ══ UNE FENÊTRE PAR SALON ═════════════════════════════════════════════
     `box.Chat` est une instance PAR SALON — `chatMng.setBox(this.user, this)`
     (0x29fdc) pour une discussion privée, `channelMng.pushUniq(this.group)`
     (0x2a065) pour un salon public — et `Slot.addBox` (0x35c98) range les
     boîtes d'un slot dans une LISTE. Le bureau d'époque tient donc autant de
     fenêtres de conversation qu'on en ouvre ; rejoindre un salon n'en ferme
     aucune.

     Le panneau, lui, vient du light : `SalonsBureau.cadre(id)` recopie le
     panneau du chat et le branche sur CE salon (son fil, sa saisie, ses
     feutres, ses connectés). Ici on ne fait que le loger dans une fenêtre —
     avec son bouton d'appel au modérateur et le geste des bouilles, qui
     appartiennent au bureau.

     La rubrique est bâtie à la volée, sous la clé « salon:<id> », comme
     `ouvrirDossierBureau` le fait pour « dossier:<uid> ». */
  function salonCourant() {
    var S = window.SalonsBureau;
    if (!S) return null;
    var id = S.courant && S.courant();
    if (id) return id;
    // Aucune conversation ouverte : le « Salon par défaut » des préférences
    // (lu par le light au démarrage), puis le premier salon public.
    var depart = S.depart && S.depart();
    if (depart) return depart;
    var l = (S.liste && S.liste()) || [];
    return l.length ? l[0].id : null;
  }
  function ouvrirSalon(salon, enFond) {
    if (!actif || !salon) return;
    var S = window.SalonsBureau;
    if (!S || !S.cadre) return;
    var cle = 'salon:' + salon;
    var neuve = !fenetres[cle];
    if (!RUBRIQUES[cle]) {
      var panneau = S.cadre(salon);
      if (!panneau) return;
      // Hors écran tant qu'il n'est pas `.active` — c'est de là que le
      // reparentage le prendra, et c'est là qu'il retournera à la fermeture.
      if (!panneau.parentNode) $('#app').appendChild(panneau);
      RUBRIQUES[cle] = {
        panneau: '[data-salon="' + String(salon).replace(/["\\\]]/g, '') + '"]',
        cle: cle, salon: salon, titre: S.titreDe(salon), fruit: 'winChat',
        // `win.Chat` n'écrit PAS de `pos` : ni `win.Chat.init` (0x69154, qui ne
        // fait que fermer ses trois panneaux et appeler `win.Dialog.init`), ni
        // `win.Dialog.init` (0x68ac3), ni `win.Advance` au-dessus. Le `pos` de
        // `WinStandard.init` reste donc à zéro, et `recal` en fait le MINIMUM
        // du contenu, dans le coin. Une conversation s'ouvre étroite, et c'est
        // à l'usage qu'on l'étire — le portage l'ouvrait à 780 × 580, c'est-
        // à-dire plus grande que la moitié du bureau.
        //   `h: 0` dit exactement cela : la hauteur est celle de `minSalon`.
        //   La largeur est celle qu'on veut voir à l'ouverture (220), et elle
        //   remonte d'elle-même quand la colonne des bouilles ou la liste des
        //   connectés relève le minimum (`appliquerMinimum`).
        l: 220, h: 0, min: function () { return minSalon(panneau); },
      };
    }
    // EN FOND, et déjà rangée en onglet : elle y reste. `ouvrirFenetre` irait
    // à cet onglet — et le salon par défaut, rappelé à la connexion, passait
    // ainsi devant le forum qu'un lien (`?ouvre=forum`) venait d'ouvrir.
    if (enFond && !neuve && fenetres[cle].onglet) { avertirSlot(fenetres[cle].onglet); return; }
    ouvrirFenetre(cle);
    var f = fenetres[cle];
    if (enFond) {
      // `chatMng.open(p, g, u, trashSlot)` (0x8d599) : une conversation qu'on
      // n'a pas demandée s'ouvre DANS LE SLOT D'ATTENTE, pas sur le bureau.
      // C'est l'onglet qui prévient — `box.Chat.onSend` finit par
      // `this.slot.warning()` — et non la fenêtre qui s'impose.
      if (f && neuve && !f.onglet) mettreEnOnglet(cle, false);
      if (f) avertirSlot(f.onglet || 'bureau');
      return;
    }
    // La fenêtre qu'on vient d'ouvrir (ou de rappeler) est celle qu'on
    // regarde : c'est elle que le reste du light suit.
    if (S.regarder) S.regarder(salon);
  }

  /* ═══ GASPARD ════════════════════════════════════════════════════════════
   *
   * La PREMIÈRE des six icônes de l'encart, et la fenêtre qu'elle ouvre.
   *
   * `initNameList` (0xb56c0) nomme la rangée. Attention à l'ordre : `InitArray`
   * dépile, la dernière valeur empilée devient l'indice 0 —
   *
   *     Push "jeux","evenements","historique","messages","forum","gaspard", 6
   *     InitArray                → [gaspard, forum, messages, historique,
   *                                 evenements, jeux]
   *
   * `initIcons` (0x6cbbc) les pose de gauche à droite, `icon<i>._x = 42 + i×15`
   * et `_y = 33`, chacune arrêtée sur l'image `i+1` de `digitalIcon` ; un clip
   * `transp` de 15 % leur sert de zone sensible, décalé de −7,5 px puisque les
   * dessins sont centrés. Le survol écrit `nameList[id]` dans le champ du
   * classement, la sortie y remet le rang, et l'appui appelle `select(id)` :
   *
   *     0 → uniqWinMng.open("help")      3 → uniqWinMng.open("userLog")
   *     1 → openForum()                  4 → uniqWinMng.open("siteLog")
   *     2 → openInbox()                  5 → openGame()
   *
   * Gaspard, c'est donc l'aide — et sa fenêtre est une CONVERSATION :
   * `box.Help` (0x7fc9f) étend `box.Standard`, `win.Help` (0xbd7db) étend
   * `win.Dialog` comme le salon, et `getIconLabel` renvoie « winChat » — la
   * pastille du chat. La liste des présents contient deux noms (`nbUser = 2`) :
   * soi et Gaspard.
   *
   *     init          userList.addUser(me.name) puis addUser(help.name)
   *                   loadContent(openContent || { i: 1 })
   *     getContent(id)      previousArr.push(current) ; loadContent({i: id})
   *     getPrevious()       loadContent(previousArr.pop())
   *     analyseInput(s)     trim ; vide → non ; moins de 2500 ms depuis la
   *                         dernière → non ; sinon search(s)
   *     search(s)           HTTP("fh/search", {s: s})
   *     loadContent(o)      HTTP("fh/get", o)
   *     onWheel(d)          window.scrollText(−10 × d)
   *
   * CE QUE LE SWF N'A PAS : le TEXTE de l'aide. Il vivait sur le serveur de
   * 2005, derrière ces deux adresses ; le portage le tient en base, et
   * l'administration l'y écrit (`/api/admin/gaspard/topics`).
   */
  /*
   * LA FENÊTRE, cadre par cadre. `win.Help` (0xbd7db) étend `win.Dialog` —
   * c'est donc l'écorce d'un salon, avec DEUX gélules au lieu de quatre :
   *
   *   init()                       flUserList = false ; flScreenList = false
   *                                super.init()   → initMainField, initInputField
   *                                nbUser = 2
   *                                genLeftIconList() ; displayLeftIconList()
   *
   *   genLeftIconList (0xbd8bc)    deux `butPush` de param `butPushSmallPink`,
   *                                `outline: 2`, `curve: 4` —
   *                                  image 3 → toggleScreenList (les bouilles)
   *                                  image 2 → toggleUserList   (les présents)
   *                                lefIconListHMaxThin  = 4 + 26 × 2  = 56
   *                                lefIconListHMaxLarge = 4 + 26 × ⌈2/3⌉ = 30
   *
   *   displayLeftIconList (0xbd9e5)  `basicIconList` min {w: 32, h: 0}, struct
   *                                limitée en x, cases de 24, écart 2, marge 2,
   *                                alignement « center », dans `margin.left`.
   *                                (Le salon écrit la même chose autrement —
   *                                cases de 22, écart 4, compo de 24 et marge
   *                                de 8 : PAS de 26 et 32 de large des deux
   *                                côtés. Les deux colonnes se dessinent donc
   *                                pareil, d'où la feuille de style partagée.)
   *
   *   initMainField (0xbddd9)      RÉÉCRIT celui du dialogue : là où le salon
   *                                pose un `multiTextField`, Gaspard pose un
   *                                cadre `showFrame` (type « h », min 200×200,
   *                                fond) contenant un `cpDocument` de style
   *                                « frSheet », min 200 × 200 lui aussi.
   *
   *   initInputField (0x68bee)     hérité tel quel : `inputField` sous la page,
   *                                marge `y.min = 6`, `y.ratio = 1`.
   *
   *   displayScreenList (0xbdd14)  `cpScreenList` min {w: 100, h: 200}, marge
   *                                12, dans `margin.left` — sous la colonne
   *                                d'icônes, qui se couche en rangée.
   *   displayUserList  (0xbdbc8)   `cpUserList` dans `margin.right`, marge 12.
   *
   * LE STYLE `frSheet` (Standard.as) donne la couleur des trois encres :
   *   color = [green, green, pink]
   *   s[0]  vert `#558811`, 10 px, retrait 6   → le corps et les liens
   *   s[2]  vert `#335511`, 12 px GRAS, retrait 2 → les intertitres, le retour
   *   s[4]  rose `#852929`, 15 px GRAS          → le titre de la page
   * et `Standard.getStyleSheet()` peint les liens en `#344D67`, soulignés au
   * survol seulement.
   */
  var GASPARD_ATTENTE = 2500;           // `analyseInput` : le pas entre deux recherches
  var GS_ICONE = 26;                    // le pas d'une gélule (24 de case + 2 d'écart)
  var gsPanneau = null;
  var gsEtat = { precedents: [], courant: null, charge: false, derniere: 0 };

  /*
   * LES MOTS SONT CEUX DE 2005 — `frutiparc/lang_french.as`, au caractère près :
   *
   *   help.title            « Gaspard - $t »
   *   help.name             « Gaspard »
   *   help.search           « Recherche »
   *   help.link             <a href="asfunction:win.box.getContent,$i">$n</a>
   *   help.link_back        « Précédent » - « Index de l'aide »
   *   help.link_type.cat_tree  « Rubriques : »
   *   help.link_type.cat_ls    « Dans cette rubrique : »
   *   help.link_type.seealso   « Voir également : »
   *   help.results_exact    « J'ai trouvé $n résultats correspondants… »
   *   help.results_similar  « J'ai trouvé $n résultats proches… »
   *   help.no_result        « Désolé, je n'ai rien trouvé… »
   *   help.contact_me       le conseil de recherche + l'adresse de Gaspard
   *   please_wait           « Veuillez patienter... »
   *
   * (Le portage avait inventé « Voir aussi » et « Les rubriques », qui
   * n'existaient pas, et un « retour » là où l'époque offre DEUX liens.)
   */
  // La bouille de Gaspard, celle du serveur (`HARDCODED_FRUTIZ`, server.js) :
  // douze paires en base 62, la première `0n` = 0×62 + 23, soit la FAMILLE 23
  // (public/fbouille/famille23.swf), et tout le reste à zéro.
  var GS_BOUILLE = '0n0000000000000000000000';
  // EN TENUE DE FÊTE (Noël), le serveur lui prête une autre bouille : on la lui
  // demande une fois, et son icône se rhabille. Hors saison la réponse est vide.
  try {
    fetch('/api/light/pnj-bouilles').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var b = j && j.bouilles && j.bouilles.gaspard;
      if (!b || b === GS_BOUILLE) return;
      GS_BOUILLE = String(b);
      var t = $('#home-grid .home-tile[data-go="gaspard"]');
      var ico = t && t.querySelector('.ico');
      if (ico && ico._gsHabille) { ico._gsHabille = false; habillerIconeGaspard(); }
    }).catch(function () {});
  } catch (e) { /* pas de réseau : la bouille de toujours */ }
  var GS_MOTS = {
    nom: 'Gaspard',
    recherche: T('bureau.recherche', 'Recherche'),
    attente: T('bureau.gsAttente', 'Veuillez patienter...'),
    injoignable: T('bureau.gsInjoignable', 'L’accès au serveur Frutiparc semble impossible. '
      + 'Pensez à vérifier votre connexion internet.'),
    // Le `$n` d'époque reste dans les deux langues : `resultatsGaspard` le remplace.
    resultats: {
      e: T('bureau.gsResultatsExacts', 'J’ai trouvé $n résultats correspondants à votre recherche :'),
      s: T('bureau.gsResultatsProches', 'J’ai trouvé $n résultats proches de votre recherche :'),
    },
    rien: T('bureau.gsRien', 'Désolé, je n’ai rien trouvé correspondant à votre recherche.'),
    conseil: T('bureau.gsConseil', 'Essayez de faire une recherche plus large : indiquez un seul mot '
      + 'plutôt qu’une phrase. Par exemple, cherchez <i>titems</i> plutôt que '
      + '<i>C’est quoi les titems ?</i>. Vérifiez également l’orthographe.'
      + '<br/><br/>Si vous avez besoin de <b>support technique</b>, vous pouvez '
      + 'envoyer un mail à : '
      + '<a href="mailto:gaspard@frutiparc.com">gaspard@frutiparc.com</a>'),
    groupes: {
      cat_tree: T('bureau.gsRubriques', 'Rubriques :'),
      cat_ls: T('bureau.gsDansRubrique', 'Dans cette rubrique :'),
      seealso: T('bureau.gsVoirEgalement', 'Voir également :'),
    },
  };
  // « error.http.<k> », les motifs que le serveur peut renvoyer (0x8045e).
  var GS_ERREURS = {
    1: T('bureau.gsErreur1', 'Une erreur inconue s’est produite sur le serveur (HTTP)'),
    2: T('bureau.gsErreur2', 'Action non autorisée'),
    3: T('bureau.gsErreur3', 'Requête non valide'),
    4: T('bureau.gsErreur4', 'Une erreur s’est produite sur le serveur'),
    5: T('bureau.gsErreur5', 'Cette action vous est interdite pour le moment'),
  };

  function panneauGaspard() {
    if (gsPanneau) return gsPanneau;
    var p = document.createElement('section');
    p.className = 'panel';
    p.id = 'gaspard-panel';

    // `displayLeftIconList` : la colonne, dans `margin.left`.
    var icones = document.createElement('div');
    icones.className = 'gs-icones';
    icones.appendChild(gelule('ecrans', T('bureau.gsAfficherBouilles', 'Afficher les bouilles')));
    icones.appendChild(gelule('users', T('bureau.gsAfficherPresents', 'Afficher les frutiz présents')));
    p.appendChild(icones);

    // `displayScreenList` : la pile des bouilles, sous la colonne. Fermée à
    // l'ouverture (`flScreenList = false`).
    var ecrans = document.createElement('div');
    ecrans.className = 'gs-ecrans';
    p.appendChild(ecrans);

    // `main` : la page, puis la ligne de saisie.
    var page = document.createElement('div');
    page.className = 'gs-page';
    p.appendChild(page);
    var bas = document.createElement('div');
    bas.className = 'gs-saisie';
    var champ = document.createElement('input');
    champ.type = 'text';
    champ.className = 'gs-in';
    champ.setAttribute('aria-label', T('bureau.gsQuestion', 'Poser une question à Gaspard'));
    bas.appendChild(champ);
    p.appendChild(bas);

    // `displayUserList` : les présents, dans `margin.right`. Fermée elle aussi.
    var users = document.createElement('div');
    users.className = 'gs-users';
    users.innerHTML = '<div class="gs-ul-fleche haut"></div>'
      + '<div class="gs-ul-boite"><div class="gs-ul-defile"></div></div>'
      + '<div class="gs-ul-fleche bas"></div>';
    p.appendChild(users);

    // `onEnter` : la saisie part, et ne se vide QUE si elle est partie.
    champ.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      if (analyserSaisieGaspard(champ.value)) champ.value = '';
    });
    // `onWheel` : la molette fait défiler la page, pas la fenêtre.
    page.addEventListener('wheel', function (ev) {
      if (page.scrollHeight <= page.clientHeight) return;
      ev.stopPropagation();
    });
    // Un lien de la page : une rubrique, le précédent, l'index, une fiche.
    page.addEventListener('click', function (ev) {
      if (!ev.target.closest) return;
      var a = ev.target.closest('a[data-gs]');
      if (a) {
        ev.preventDefault();
        var quoi = a.getAttribute('data-gs');
        if (quoi === 'precedent') pagePrecedenteGaspard();
        else if (quoi === 'index') contenuGaspard();
        else contenuGaspard(Number(quoi));
        return;
      }
      var f = ev.target.closest('a[data-gs-fiche]');
      if (f) { ev.preventDefault(); ouvrirFiche(f.getAttribute('data-gs-fiche')); return; }
      /*
       * LE GARDE-FOU. `traduireLiensGaspard` traite le corps qui nous arrive
       * du serveur ; celui-ci ne traite pas ce qu'un animateur écrirait
       * demain, ni les schémas que Flash connaissait et pas le navigateur.
       * Un lien qu'on ne sait pas suivre ne doit JAMAIS partir dans la barre
       * d'adresse : il ne ferait rien, et salirait la console.
       */
      var mort = ev.target.closest('a[data-gs-inerte], a[href^="asfunction:"], a[href^="FSCommand:"]');
      if (mort) ev.preventDefault();
    });
    // Les deux gélules.
    icones.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.icon-btn') : null;
      if (!b) return;
      basculerPanneauGaspard(b.getAttribute('data-gs-but'));
    });

    gsPanneau = p;
    return p;
  }

  // Une gélule de la colonne : le même bouton que le salon, au même dessin.
  function gelule(quoi, titre) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn gs-but-' + quoi;
    b.setAttribute('data-gs-but', quoi);
    b.title = titre;
    b.setAttribute('aria-label', titre);
    return b;
  }

  /*
   * `toggleScreenList` (0xbdc67) et `toggleUserList` (0xbdb4d).
   *
   * Le premier fait DEUX choses : il pose (ou retire) la pile des bouilles, et
   * il change le minimum de la colonne d'icônes — `lefIconListHMaxLarge` quand
   * la pile est là (30 : les gélules se couchent en rangée pour lui laisser la
   * hauteur), `lefIconListHMaxThin` sinon (56 : elles se remettent debout).
   * Les deux finissent par `frameSet.update()`, qui RELÈVE le minimum de la
   * fenêtre — d'où `appliquerMinimum`, comme au salon.
   */
  function basculerPanneauGaspard(quoi) {
    var p = panneauGaspard();
    var ouvert = p.classList.toggle(quoi === 'ecrans' ? 'gs-a-ecrans' : 'gs-a-users');
    var b = p.querySelector('.gs-but-' + quoi);
    if (b) b.classList.toggle('on', ouvert);
    if (quoi === 'ecrans') p.querySelector('.gs-icones').classList.toggle('en-rangee', ouvert);
    var f = fenetres['gaspard-panel'];
    if (f) appliquerMinimum(f);
    if (quoi === 'ecrans') majEcransGaspard();
    else majPresentsGaspard();
  }

  /*
   * LE MINIMUM DE LA FENÊTRE, par le même chemin que celui du salon —
   * `Frame.updateMinInt` remonte l'arbre que `win.Help` a bâti :
   *
   *   margin.left   colonne d'icônes   min {w: 32}, hauteur 56 debout / 30 couchée
   *                 cpScreenList       min {w: 100, h: 200}, marge 12
   *   main (« w »)  showFrame          min {w: 200, h: 200}
   *                 inputField         14 de haut, marge 6
   *   margin.right  cpUserList         min {w: 122, h: 100}, marge 12
   *
   * Les 8 px de chrome en largeur et les 28 en hauteur sont ceux relevés au
   * pixel sur la fenêtre de salon (12 de cadre, 16 de bandeau) : c'est la même
   * écorce. Nue, la fenêtre s'ouvre donc à 240 × 248.
   */
  /*
   * LA FENÊTRE S'OUVRE À LA TAILLE DE SA PAGE, pas à celle du gabarit nu.
   *
   * `win.Help` ne pose ni `pos` ni `moveToCenter` : `recal` en fait le MINIMUM
   * de son contenu, et le `cpDocument` de l'aide annonce 200 × 200. Ces deux
   * cents pixels tenaient le texte d'époque ; ils ne tiennent pas le NÔTRE —
   * l'aide du portage vit en base, l'administration l'écrit, et l'index y fait
   * trois cents pixels de haut. Ses six liens de rubrique tombaient donc SOUS
   * le bord de la page : elle défilait bien, mais rien ne le disait (sur les
   * plateformes à ascenseur superposé — macOS, et Windows sur demande — la
   * barre ne se montre qu'en cours de défilement). D'où le symptôme :
   * « cliquer sur les liens de l'index ne fait rien » — il n'y avait aucun
   * lien à cliquer, ils étaient hors du cadre.
   *
   * `gsHauteurPage` porte donc la hauteur de la page RENDUE, et la fenêtre
   * s'ouvre dessus. Deux garde-fous : jamais moins que les 200 d'époque, et
   * jamais plus que `GS_PAGE_MAX` — une rubrique très longue défile, comme
   * elle doit, plutôt que d'occuper l'écran.
   */
  var GS_PAGE_MAX = 420;
  var gsHauteurPage = 0;

  function minGaspard() {
    var p = gsPanneau;
    var ecrans = !!(p && p.classList.contains('gs-a-ecrans'));
    var users = !!(p && p.classList.contains('gs-a-users'));
    var gauche = { w: ecrans ? 112 : 32, h: ecrans ? 30 + 200 + 12 : 4 + GS_ICONE * 2 };
    var page = Math.max(200, Math.min(GS_PAGE_MAX, gsHauteurPage || 0));
    var milieu = { w: 200, h: page + 6 + 14 };
    var droite = { w: users ? 134 : 0, h: users ? 100 : 0 };
    return {
      w: Math.max(202, 8 + gauche.w + milieu.w + droite.w),
      h: 28 + Math.max(milieu.h, gauche.h, droite.h),
    };
  }

  /*
   * LES PRÉSENTS — `nbUser = 2`, et `box.Help.init` (0x7fdf6) dit lesquels :
   *
   *     if (me.logged) userList.addUser(me.name);
   *     userList.addUser(Lang.fv("help.name"));
   *
   * soit le joueur puis Gaspard, dans cet ordre. La bande est le `userSlot`
   * (#261) du salon, et l'alternance des fonds suit la même règle : une ligne
   * sur deux seulement porte le dessin.
   */
  function gensDeGaspard() {
    var moi = (window.state && window.state.user) || '';
    var gens = [];
    if (moi) gens.push(moi);
    gens.push(GS_MOTS.nom);
    return gens;
  }
  // LA BANDE EST CELLE DU SALON, pas une imitation : `cp.UserList` monte le
  // même `userSlot` partout où il y a des présents, et le light sait déjà la
  // fabriquer (`ligneConnecte`). On la lui demande — d'où le voyant, la
  // couleur du genre et le clic vers la fiche, que la version d'ici n'avait
  // pas. Gaspard, lui, n'a pas de fiche : son nom renvoie sur SA fenêtre,
  // comme `chatMng.open` (openFunctions.as).
  function majPresentsGaspard() {
    var p = gsPanneau;
    if (!p || !p.classList.contains('gs-a-users')) return;
    var liste = p.querySelector('.gs-ul-defile');
    if (!liste) return;
    var S = window.SalonsBureau;
    liste.textContent = '';
    gensDeGaspard().forEach(function (nom) {
      var d = (S && S.ligne) ? S.ligne(nom) : null;
      if (!d) {
        d = document.createElement('div');
        d.className = 'u';
        d.innerHTML = '<span class="nom"></span>';
        d.querySelector('.nom').textContent = nom;
      }
      if (estGaspard(nom)) {
        d.title = T('bureau.gsParlerA', 'Parler à {nom}', { nom: GS_MOTS.nom });
        d.addEventListener('click', function (ev) {
          ev.stopImmediatePropagation();
          ouvrirGaspard();
        }, true);
      }
      liste.appendChild(d);
    });
  }
  // LA BOUILLE DE QUELQU'UN, dans l'ordre où le light la connaît : celle du
  // carnet de session d'abord (un accessoire posé en cours de route y arrive
  // par la trace `<z>`), et pour SOI celle que la tuile d'accueil montre déjà
  // — c'est la même règle que `refreshHomeAvatar`. À défaut, le sac à patates.
  function bouilleDeGaspard(pseudo) {
    var cle = String(pseudo).toLowerCase();
    // LUI, il n'est dans aucun carnet : il n'a pas de compte. Sa bouille est
    // celle que le serveur garde en dur (HARDCODED_FRUTIZ) et sert au SWF —
    // douze paires en base 62 dont la première vaut 23 : la FAMILLE 23, le
    // rouquin à la feuille, tout le reste à zéro. On la montrait en sac à
    // patates faute de la chercher.
    if (cle === GS_MOTS.nom.toLowerCase()) return GS_BOUILLE;
    var carnet = (window.state && window.state.bouilleByUser) || {};
    if (carnet[cle]) return carnet[cle];
    var moi = String((window.state && window.state.user) || '').toLowerCase();
    if (cle === moi) {
      var c = document.querySelector('#home-avatar canvas.fp-bvig');
      var s = c && c.getAttribute('data-s');
      if (s) return s;
    }
    return '000000010000000000000000';
  }

  // LES BOUILLES — `cp.ScreenList` empile un écran carré par personne, au pas
  // de `size + 2`. À deux, elles tiennent toujours : le mode CLB (l'aquarium)
  // ne se déclenche jamais ici.
  function majEcransGaspard() {
    var p = gsPanneau;
    if (!p || !p.classList.contains('gs-a-ecrans')) return;
    var col = p.querySelector('.gs-ecrans');
    if (!col) return;
    var vus = {};
    gensDeGaspard().forEach(function (nom) {
      var cle = String(nom).toLowerCase();
      vus[cle] = true;
      var ecran = col.querySelector('.bo-ecran[data-qui="' + cleCss(cle) + '"]');
      if (!ecran) {
        ecran = document.createElement('div');
        ecran.className = 'bo-ecran';
        ecran.setAttribute('data-qui', cle);
        col.appendChild(ecran);
      }
      poserBouille(ecran, bouilleDeGaspard(nom), nom, 0);
    });
    Array.prototype.slice.call(col.querySelectorAll('.bo-ecran')).forEach(function (e) {
      if (!vus[e.getAttribute('data-qui')]) e.remove();
    });
  }

  // `analyseInput` (0x806f3), au mot près : rien à envoyer si la saisie est
  // vide, rien non plus si la précédente a moins de 2500 ms. Le compteur ne
  // se remet à zéro QUE lorsqu'une recherche part réellement.
  function analyserSaisieGaspard(brut) {
    var s = String(brut || '').replace(/^\s+|\s+$/g, '');
    if (!s.length) return false;
    var t = Date.now();
    if (!(t - gsEtat.derniere > GASPARD_ATTENTE)) return false;
    gsEtat.derniere = t;
    chercherGaspard(s);
    return true;
  }

  // `getContent(id)` (0x7ff27) : sans argument c'est l'INDEX (`id = 1`), et la
  // page courante entre dans la pile avant qu'on parte.
  function contenuGaspard(id) {
    if (id === undefined) id = 1;
    if (gsEtat.courant) gsEtat.precedents.push(gsEtat.courant);
    chargerGaspard({ i: id });
  }
  // `getPrevious()` : on ne dépile que s'il y a de quoi.
  function pagePrecedenteGaspard() {
    if (!gsEtat.precedents.length) return;
    chargerGaspard(gsEtat.precedents.pop());
  }

  // Hors du français, la langue suit (`lang=`) : le serveur sert alors la
  // version anglaise des rubriques qui en ont une.
  function urlGaspard(base, params) {
    var q = [];
    for (var k in params) if (params[k] !== undefined && params[k] !== null) {
      q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
    }
    if (window.FPI18n && FPI18n.langue && FPI18n.langue !== 'fr') q.push('lang=' + encodeURIComponent(FPI18n.langue));
    return base + (q.length ? '?' + q.join('&') : '');
  }

  // `loadContent(o)` (0x8032b) : la fenêtre affiche l'attente, puis
  // `HTTP("fh/get", o)`. Le TITRE ne bouge pas ici — c'est `onGetContent` qui
  // le pose, une fois la page arrivée.
  function chargerGaspard(o) {
    gsEtat.courant = o;
    gsEtat.charge = true;
    attendreGaspard();
    lireXmlGaspard(urlGaspard('/fh/get', o), function (doc) {
      gsEtat.charge = false;
      if (!doc) return erreurGaspard(GS_MOTS.injoignable);
      var h = doc.documentElement;
      // `onGetContent` : la racine doit s'appeler `h` et n'avoir aucun `k`.
      if (!h || h.nodeName !== 'h' || h.getAttribute('k') !== null) {
        var k = (h && h.getAttribute('k')) || 1;
        return erreurGaspard(GS_ERREURS[k] || GS_ERREURS[1]);
      }
      var groupes = {};                 // t → [ {i, n}, … ], dans l'ordre du XML
      var ordre = [];
      var corps = '';
      var enfants = h.childNodes;
      for (var i = 0; i < enfants.length; i++) {
        var e = enfants[i];
        if (e.nodeType !== 1) continue;
        if (e.nodeName === 'c') { corps = e.textContent || ''; continue; }
        if (e.nodeName !== 'l') continue;
        var dedans = e.childNodes;
        for (var j = 0; j < dedans.length; j++) {
          var l = dedans[j];
          if (l.nodeType !== 1) continue;
          var t = l.getAttribute('t') || '';
          if (!groupes[t]) { groupes[t] = []; ordre.push(t); }
          groupes[t].push({ i: Number(l.getAttribute('i')), n: l.getAttribute('n') || '' });
        }
      }
      afficherGaspard({
        id: Number(h.getAttribute('i')),
        titre: h.getAttribute('n') || '',
        corps: corps,
        groupes: groupes,
        ordre: ordre,
        retour: gsEtat.precedents.length > 0,
      });
    });
  }

  // `search(s)` (0x800b3) : même attente, `HTTP("fh/search", {s: s})`. Le titre
  // devient « Gaspard - Recherche » DÈS LE RETOUR, avant même le dépouillement.
  function chercherGaspard(s) {
    gsEtat.charge = true;
    attendreGaspard();
    lireXmlGaspard(urlGaspard('/fh/search', { s: s }), function (doc) {
      gsEtat.charge = false;
      if (!doc) return erreurGaspard(GS_MOTS.injoignable);
      titrerGaspard(GS_MOTS.recherche);
      var r = doc.documentElement;
      var n = Number(r && r.getAttribute('n'));
      // `onSearch` : moins d'un résultat, on le dit ; un seul, on l'ouvre.
      if (!(n >= 1)) return sansResultatGaspard();
      var liste = [];
      var enfants = r.childNodes;
      for (var i = 0; i < enfants.length; i++) {
        var e = enfants[i];
        if (e.nodeType !== 1) continue;
        liste.push({ i: Number(e.getAttribute('i')), n: e.getAttribute('n') || '' });
      }
      if (n === 1 && liste.length) return contenuGaspard(liste[0].i);
      resultatsGaspard(n, (r.getAttribute('m') || '') === 'e', liste);
    });
  }

  function lireXmlGaspard(url, suite) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var doc = null;
      try {
        doc = x.responseXML
          || new DOMParser().parseFromString(x.responseText || '', 'text/xml');
        if (doc && doc.getElementsByTagName('parsererror').length) doc = null;
      } catch (e) { doc = null; }
      suite(x.status >= 200 && x.status < 300 ? doc : null);
    };
    try { x.send(); } catch (e) { suite(null); }
  }

  // ── Ce que la fenêtre montre ──────────────────────────────────────────
  // `displayContent` (0xbdef4) empile des LIGNES DE TEXTE dans le document, et
  // chacune porte son style : le titre en `sid: 4` (rose, 15 gras), le corps
  // et les liens sans `sid` (vert, 10), les intertitres et le retour en
  // `sid: 2` (vert foncé, 12 gras).
  function pageGaspard() {
    var p = panneauGaspard();
    var page = p.querySelector('.gs-page');
    page.textContent = '';
    return page;
  }
  function ligneGaspard(page, cls, html) {
    var d = document.createElement('div');
    d.className = 'gs-l ' + cls;
    d.innerHTML = html;
    page.appendChild(d);
    return d;
  }
  function echapperGaspard(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // `help.link` : <a href="asfunction:win.box.getContent,$i">$n</a>
  function lienGaspard(l) {
    return '<a href="#" data-gs="' + l.i + '">' + echapperGaspard(l.n) + '</a>';
  }

  /*
   * LE CORPS D'UNE RUBRIQUE PARLE ENCORE FLASH.
   *
   * Les liens que le portage FABRIQUE portent `data-gs` et fonctionnent. Mais
   * le CORPS d'une rubrique est de l'HTML libre, écrit par l'animateur — et
   * celui d'époque, recopié du Frutiparc de 2005, est truffé de
   *
   *     <a href="asfunction:win.box.getContent,5">…</a>
   *
   * `asfunction:` est une invention de Flash : le lecteur y voyait un appel de
   * méthode sur le champ de texte. Un navigateur, lui, n'y voit qu'un schéma
   * d'URL inconnu — il refuse la navigation et l'écrit dans la console
   * (« Failed to launch 'asfunction:…' because the scheme does not have a
   * registered handler »), et le clic ne fait RIEN. C'est le symptôme rapporté :
   * « je clique sur une entrée de l'index et rien ne se passe ».
   *
   * On traduit donc les trois appels que l'aide employait, vers le vocabulaire
   * du portage. Ce qu'on ne sait pas traduire est neutralisé plutôt que laissé
   * à la barre d'adresse (cf. le garde-fou du gestionnaire de clic).
   *
   *     getContent,<id>          → la rubrique <id>
   *     getContent               → l'index
   *     getPrevious              → la page précédente
   *     openFrutizInfo,<pseudo>  → la fiche du joueur
   */
  function traduireLiensGaspard(html) {
    return String(html || '').replace(
      /href\s*=\s*(["'])\s*asfunction:([^"']*)\1/gi,
      function (tout, guillemet, appel) {
        var bouts = appel.split(',');
        var methode = (bouts[0] || '').replace(/^.*\./, '').trim();
        var arg = bouts.length > 1 ? bouts.slice(1).join(',').trim() : '';
        if (methode === 'getContent') {
          var id = parseInt(arg, 10);
          return 'href="#" data-gs="' + (Number.isFinite(id) && id > 0 ? id : 'index') + '"';
        }
        if (methode === 'getPrevious') return 'href="#" data-gs="precedent"';
        if (methode === 'openFrutizInfo' && arg) {
          return 'href="#" data-gs-fiche="' + echapperGaspard(arg).replace(/"/g, '&quot;') + '"';
        }
        return 'href="#" data-gs-inerte="1"';
      });
  }
  // `help.link_back` : DEUX liens séparés d'un tiret — `getPrevious` et
  // `getContent` sans argument, qui ramène à l'index.
  var GS_RETOUR = '<a href="#" data-gs="precedent">' + T('bureau.gsPrecedent', 'Précédent') + '</a> - '
    + '<a href="#" data-gs="index">' + T('bureau.gsIndexAide', 'Index de l’aide') + '</a>';

  // `displayWait` (0xbe2a8) : une seule ligne, en `sid: 2`. Le bandeau garde
  // le nom de la page qu'on quitte — le SWF ne le retitre pas ici.
  function attendreGaspard() {
    ligneGaspard(pageGaspard(), 'gs-groupe', echapperGaspard(GS_MOTS.attente));
  }
  // `openErrorAlert` : une ALERTE, pas une ligne dans la page. La page reste
  // sur ce qu'elle montrait — d'époque `displayWait` l'a déjà vidée, on fait
  // pareil, l'alerte se pose par-dessus.
  function erreurGaspard(txt) {
    ligneGaspard(pageGaspard(), 'gs-groupe', echapperGaspard(GS_MOTS.attente));
    alerte('', txt);
  }
  function afficherGaspard(o) {
    var page = pageGaspard();
    ligneGaspard(page, 'gs-titre', echapperGaspard(o.titre));
    // Le corps est de l'HTML libre, souvent recopié du Frutiparc d'époque :
    // ses liens `asfunction:` deviennent ici des liens que le portage sait
    // suivre (cf. traduireLiensGaspard).
    ligneGaspard(page, 'gs-corps', traduireLiensGaspard(o.corps || ''));
    for (var i = 0; i < o.ordre.length; i++) {
      var t = o.ordre[i];
      var g = o.groupes[t];
      if (!g || !g.length) continue;    // `if (arr.length == 0) continue`
      ligneGaspard(page, 'gs-groupe', echapperGaspard(GS_MOTS.groupes[t] || t));
      for (var j = 0; j < g.length; j++) ligneGaspard(page, 'gs-lien', lienGaspard(g[j]));
    }
    if (o.retour) ligneGaspard(page, 'gs-retour', GS_RETOUR);
    page.scrollTop = 0;
    titrerGaspard(o.titre);
    ajusterGaspard(page);
  }

  /* La page vient de changer : la fenêtre se remet à sa taille (cf.
     `minGaspard`). `appliquerMinimum` ne fait que GRANDIR — une fenêtre que
     le joueur a agrandie garde sa taille, et une page plus courte ne la
     rétrécit pas sous ses doigts. */
  function ajusterGaspard(page) {
    if (!page) return;
    // `scrollHeight` compte le remplissage ; les bordures, non — d'où les 4.
    gsHauteurPage = page.scrollHeight + 4;
    var f = fenetres['gaspard-panel'];
    if (f) { f.minimum = minGaspard(); appliquerMinimum(f); }
  }
  // `displayResult({nb, method, list})` (0xbe3c0) : l'intertitre porte le
  // COMPTE, et la méthode dit s'il est exact — `m == "e"`, la lettre seule.
  function resultatsGaspard(nb, exact, liste) {
    var page = pageGaspard();
    ligneGaspard(page, 'gs-groupe',
      echapperGaspard(GS_MOTS.resultats[exact ? 'e' : 's'].replace('$n', nb)));
    for (var i = 0; i < liste.length; i++) ligneGaspard(page, 'gs-lien', lienGaspard(liste[i]));
    ligneGaspard(page, 'gs-retour', GS_RETOUR);
    page.scrollTop = 0;
    ajusterGaspard(page);
  }
  // `displayNoResult` (0xbe6b0) : l'excuse, le conseil, puis le retour.
  function sansResultatGaspard() {
    var page = pageGaspard();
    ligneGaspard(page, 'gs-groupe', echapperGaspard(GS_MOTS.rien));
    ligneGaspard(page, 'gs-corps', GS_MOTS.conseil);
    ligneGaspard(page, 'gs-retour', GS_RETOUR);
    page.scrollTop = 0;
  }
  // `setTitle(Lang.fv("help.title", {t: …}))` : « Gaspard - $t ».
  function titrerGaspard(t) {
    var f = fenetres['gaspard-panel'];
    if (f) f.txt.textContent = 'Gaspard - ' + t;
  }

  /*
   * LA RANGÉE DE L'ENCART, telle que `initIcons` la câble.
   *
   * Trois gestes, trois méthodes, et le light n'en branchait aucun sur la
   * première icône : l'aide n'a pas de rubrique mobile, son bouton restait
   * donc muet. Ici il ouvre Gaspard, comme `select(0)`.
   *
   *     onPress     → _parent.select(id)
   *     onRollOver  → _parent.rollOver(id)  →  field.text = nameList[id]
   *     onRollOut   → _parent.rollOut(id)   →  field.text = ladderPos
   *
   * Le champ, c'est celui du RANG (le chiffre sous la coupe) : survoler une
   * icône y écrit le nom de la rubrique, en sortir y remet le classement.
   *
   * Les mots s'écrivent dans la fonte LcdSwf, qui n'a QUE des minuscules a-z,
   * les chiffres, `%` et `.` : en anglais aussi, pas de capitale, d'accent,
   * d'apostrophe ni de trait d'union (history, events, games…).
   */
  var GS_NOMS = {                       // `nameList`, après le retournement
    Aide: T('bureau.lcdAide', 'gaspard'), Forum: T('bureau.lcdForum', 'forum'),
    Mail: T('bureau.lcdMail', 'messages'), Historique: T('bureau.lcdHistorique', 'historique'),
    Warning: T('bureau.lcdEvenements', 'evenements'), Jeux: T('bureau.lcdJeux', 'jeux'),
  };
  /*
   * LES NEUF BARRES D'XP DE L'ENCART — DEUX BOÎTES PEINTES, ET NON NEUF.
   *
   * `barLevel` (#431) découpe la progression du niveau en neuf filets de 2 px
   * séparés de 1 : un pas de 3, vingt-six px en tout. Le portage en faisait
   * neuf éléments, et la mise en page était JUSTE — relevé au banc, dpr = 1 :
   * neuf boîtes de 2 px aux ordonnées 0, 3, 6 … 24, huit écarts de 1.
   *
   * Mais un écran DENSE ne peint pas des pixels CSS. À dpr 1,5 un filet de 2
   * vaut 3 rangées d'écran et un écart 1,5 : le navigateur cale chaque boîte
   * séparément, et le relevé (bench-xp2, capture à la résolution de l'écran)
   * donne 2, 3, 2, 3, 2, 3… — une barre sur deux la moitié plus épaisse. À
   * 1,25 et à 2, même chose sur d'autres rangs. C'est ce qu'on voit à l'œil,
   * et ce n'était pas une impression.
   *
   * Le remède ne peut pas être un réglage de plus sur neuf boîtes : tant
   * qu'elles sont neuf, elles se calent neuf fois. On les remplace donc par
   * DEUX SURFACES peintes d'un dégradé répété, que le navigateur rastérise
   * d'un seul tenant — le rythme y est alors le même d'un bout à l'autre,
   * quelle que soit la densité :
   *
   *   · le fond du composant   les neuf filets VIDES  (#A2EB56)
   *   · `::after`              les filets PLEINS (#73B01E), une boîte ancrée
   *                            EN BAS dont la hauteur vaut le nombre de
   *                            barres pleines — le remplissage monte du bas,
   *                            comme d'époque
   *   · `::before`             la barre EN COURS, la seule qui soit partielle
   *                            (cf. `setHomeProgress` : une seule à la fois)
   *
   * Il ne reste qu'à donner à la feuille de style ce que le light a calculé.
   * On le lit sur les neuf éléments eux-mêmes (leur `--f`), sans toucher au
   * calcul : le gabarit tactile garde ses neuf boîtes et son rendu.
   */
  function brancherBarresXp() {
    // L'ENCART N'EST PAS ENCORE DANS LE COIN à cet instant : il est emprunté au
    // gabarit tactile et reparenté plus tard (même piège que la rangée
    // d'icônes, cf. `brancherRangeeEncart`). On vise donc le document, où le
    // nœud existe depuis le premier rendu.
    var boite = $('#home-progress');
    if (!boite || boite._xpBranche) return;
    boite._xpBranche = true;
    var relire = function () {
      var barres = boite.querySelectorAll('i');
      if (!barres.length) return;
      // Le DOM va du haut vers le bas, le remplissage du bas vers le haut :
      // on compte donc à rebours.
      var pleines = 0, partielle = 0, rangPartiel = -1;
      for (var i = barres.length - 1; i >= 0; i--) {
        var f = parseFloat(barres[i].style.getPropertyValue('--f')) || 0;
        if (f >= 99.95) { pleines++; continue; }
        if (f > 0) { partielle = f; rangPartiel = barres.length - 1 - i; }
        break;
      }
      boite.style.setProperty('--xp-pleines', pleines);
      boite.style.setProperty('--xp-part', partielle + '%');
      // L'ordonnée de la barre en cours, comptée depuis le BAS : la première
      // au-dessus des pleines.
      boite.style.setProperty('--xp-part-bas',
        (rangPartiel < 0 ? -10 : rangPartiel * 3) + 'px');
    };
    relire();
    // Le light réécrit les `--f` à chaque relevé de profil : on repasse
    // derrière lui, sans lui demander de nous prévenir.
    new MutationObserver(relire).observe(boite, {
      attributes: true, attributeFilter: ['style'], subtree: true,
    });
  }

  function brancherRangeeEncart(coin) {
    if (!coin || coin._rangeeBranchee) return;
    coin._rangeeBranchee = true;
    // On écoute LE COIN, pas la rangée : l'encart est emprunté au mobile et
    // reparenté ici plus tard, la rangée n'existe pas encore à cet instant.
    var quelBouton = function (ev) {
      return ev.target && ev.target.closest ? ev.target.closest('.mb-shortcuts .sc-btn') : null;
    };
    var champDuRang = function () { return coin.querySelector('.enc-trophy .val'); };
    var rang = null;                    // `ladderPos`, retenu à l'entrée
    coin.addEventListener('mouseover', function (ev) {
      var b = quelBouton(ev);
      var champ = champDuRang();
      if (!b || !champ) return;
      if (rang === null) rang = champ.textContent;
      champ.textContent = GS_NOMS[b.getAttribute('data-sc')] || '';
      champ.classList.add('gs-survol');
    });
    coin.addEventListener('mouseout', function (ev) {
      var champ = champDuRang();
      if (!champ || rang === null) return;
      // Passer d'une icône à l'autre ne repasse pas par le rang : on ne le
      // rend qu'en QUITTANT la rangée pour de bon.
      var vers = ev.relatedTarget;
      if (vers && vers.closest && vers.closest('.mb-shortcuts')) return;
      champ.textContent = rang;
      rang = null;
      champ.classList.remove('gs-survol');
    });
    coin.addEventListener('click', function (ev) {
      var b = quelBouton(ev);
      if (!b || b.getAttribute('data-sc') !== 'Aide') return;
      ev.preventDefault();
      ev.stopPropagation();
      ouvrirGaspard();
    });
  }

  // `select(0)` → `uniqWinMng.open("help")`. La fenêtre s'ouvre sur la page
  // d'accueil, `loadContent({i: 1})`, à la PREMIÈRE ouverture seulement : la
  // rouvrir la rappelle telle qu'on l'a laissée (`Box.init` prend sa branche
  // `else`, elle ne se recharge pas). `box.Help.init` charge SANS empiler —
  // `loadContent` directement, pas `getContent` : l'index n'est pas un
  // « précédent » de lui-même.
  function ouvrirGaspard() {
    var neuve = !fenetres['gaspard-panel'];
    // Fermer, c'est `uniqWinMng.unsetBox("help")` : la boîte s'en va tout
    // entière. Rouvrir en construit une NEUVE — `previousArr = []`,
    // `lastSearchTimer = 0`, `flUserList` et `flScreenList` à faux. Le portage
    // garde le même nœud de panneau ; on lui rend donc son état de naissance.
    if (neuve && gsPanneau) {
      gsEtat.precedents = [];
      gsEtat.courant = null;
      gsEtat.derniere = 0;
      ['gs-a-ecrans', 'gs-a-users'].forEach(function (c) { gsPanneau.classList.remove(c); });
      gsPanneau.querySelector('.gs-icones').classList.remove('en-rangee');
      Array.prototype.slice.call(gsPanneau.querySelectorAll('.icon-btn'))
        .forEach(function (b) { b.classList.remove('on'); });
    }
    ouvrirFenetre('gaspard');
    // Ses écrans sont ceux d'un salon : mêmes gestes, même bulle de survol.
    var f = fenetres['gaspard-panel'];
    if (f) brancherEcrans(f);
    if (!neuve) return;
    titrerGaspard(GS_MOTS.attente);     // le titre du constructeur (0x7fcfa)
    chargerGaspard({ i: 1 });
  }

  function ouvrirFenetre(tab) {
    // « Le salon » n'est pas une fenêtre : c'est une par salon.
    if (tab === 'chat') return ouvrirSalon(salonCourant());
    var rub = RUBRIQUES[tab];
    if (!rub) return;
    // « Salons publics » n'a pas de panneau mobile à emprunter : on le bâtit
    // au premier appel et on le range dans #app, hors écran tant qu'il n'est
    // pas `.active` — c'est de là que le reparentage le prendra, et c'est là
    // qu'il retournera à la fermeture.
    if (tab === 'salons' && !$(rub.panneau)) $('#app').appendChild(panneauSalons());
    // Idem pour « Recherche » : elle non plus n'a pas de panneau mobile.
    if (tab === 'recherche' && !$(rub.panneau)) $('#app').appendChild(panneauRecherche());
    // Et pour Gaspard : le mobile n'a pas d'aide, son icône y est muette.
    if (tab === 'gaspard' && !$(rub.panneau)) $('#app').appendChild(panneauGaspard());
    var panneau = $(rub.panneau);
    if (!panneau) return;
    // Les panneaux de salon portent tous le même identifiant (ce sont des
    // copies) : c'est la rubrique qui donne la clé de leur fenêtre.
    var cle = rub.cle || panneau.id;
    var f = fenetres[cle];
    if (!f) {
      f = creerFenetre(rub, panneau, cle);
      fenetres[cle] = f;
      allumerIconeCartouches();
      if (rub.salon) {
        f.salon = rub.salon;
        // La colonne d'icônes appartient à la MARGE GAUCHE de la fenêtre, pas
        // à un bandeau au-dessus : `displayLeftIconList` (0x69384) la pose
        // dans `margin.left`, et la pile des bouilles vient dessous quand elle
        // s'ouvre. Le cadre l'apporte déjà, en tête de panneau ; le bureau n'y
        // ajoute que son quatrième bouton.
        var topbar = panneau.querySelector('#topbar');
        if (topbar && !topbar.querySelector('#chat-warning')) {
          topbar.appendChild(warningSalon(rub.salon));
          if (window.majBoutonAnims) window.majBoutonAnims();
        }
        brancherBouillesSalon(f);
      }
    } else if (f.onglet) {
      // Déjà en onglet : on y va.
      activerSlot(f.onglet);
    } else {
      premierPlan(f.fen);
    }
    // Le bureau reçoit la fenêtre alors qu'un ONGLET a la main : d'époque il
    // ne se met pas au premier plan tout seul, il AVERTIT — `FPDesktop.addBox`
    // fait `if(!this.flActive) this.warning()`, et l'onglet « Bureau »
    // clignote jusqu'à ce qu'on le rappelle.
    // Exception : le lien cliqué dans un salon (`montrerDessus`).
    var dessus = !f.onglet && (rub.lien || lienEnCours) && montrerDessus(f.fen);
    if (!f.onglet && !dessus) avertirSlot('bureau');
    // #evt-panel sert deux rubriques : la fenêtre prend le titre demandé.
    f.txt.textContent = rub.titre;
    f.pastille.style.backgroundImage = 'url(' + fruitUrl(rub.fruit) + ')';
    // La messagerie prend son écorce d'explorateur AVANT le premier listing :
    // sans quoi la fenêtre s'ouvrirait un instant en habits de mobile.
    if (tab === 'mail') habillerMail(panneau);
    if (tab === 'boutique') habillerBoutique(panneau);
    if (tab === 'reglages') habillerReglages(panneau);
    panneau.classList.add('active');
    if (rub.salon) { majTitreSalon(rub.salon); majBouilles(panneau); }
    if (dessus) { veillerSurLesJeux(); rendreDefilements(); }
  }

  // Remet au milieu une fenêtre dont la taille vient de changer.
  function centrerFenetre(cle) {
    var f = fenetres[cle];
    if (!f) return;
    glisserVers(f.fen, {
      x: Math.max(0, (window.innerWidth - (CORNER_X + f.fen.offsetWidth)) / 2),
      y: Math.max(0, (window.innerHeight - f.fen.offsetHeight) / 2),
    });
  }

  // ── Les crochets appelés par light.html ───────────────────────────────
  // À la fin d'activateTab : la rubrique demandée s'ouvre en fenêtre, et les
  // panneaux DÉJÀ fenêtrés restent visibles (activateTab n'en laisse qu'un
  // actif — l'invariant du plein écran, qui ne vaut plus ici).
  function apresActivateTab(tab) {
    if (!actif) return;
    // Un seul jeu à la fois, ici comme dans le light (qui vient de décharger
    // les autres cadres) : la fenêtre d'un autre jeu, encore ouverte, ne
    // montrerait plus qu'un cadre vide — elle se ferme, disque rendu.
    if (jeuDuPanneau((RUBRIQUES[tab] && RUBRIQUES[tab].panneau || '').slice(1))) {
      for (var cle in fenetres) {
        var autre = jeuDuPanneau(cle);
        if (autre && autre !== tab) fermerFenetre(cle);
      }
    }
    ouvrirFenetre(tab);
    for (var id in fenetres) fenetres[id].panneau.classList.add('active');
  }

  // ═══ LA FRUTIMANDALA ═════════════════════════════════════════════════
  // `cp.WheelMng` (DoInitAction 0x6a7c2) n'est pas un décor : c'est un
  // TOURNE-DISQUE à deux faces. Le clip cpWheelMng (#640) pose, dans cet
  // ordre de profondeurs :
  //
  //      1  mask   (#609)   le châssis — et le masque du cadran
  //      3         (#613)   le fond du cadran
  //      8  inside (#407)   le CONTENEUR des roues (vide dans le SWF)
  //   12/14        (#618, #623)   les deux triangles rouges
  //   17/21        (#629, #635)   l'échange (« G ») et la validation
  //     25  cadran (#639)   le verre
  //
  // `init` pose `list = ["whDayNight", "whFruitMonth"]` puis appelle
  // `swapWheel()` : `currentPos` passe de 0 à 1 — c'est donc la roue des
  // FRUTISIGNES qui s'affiche en premier, et le bouton du bas-gauche
  // (`pressSwap`) fait tourner l'autre à sa place.
  var MD_L = 200, MD_H = 80;              // le dessin du châssis
  var MD_DX = 6.3, MD_DY = 4.35;          // …dont l'origine du clip est à −6,3 ; −4,35
  // `inside` est posé à (1862 ; −750) twips dans le clip : le CENTRE des deux
  // cadrans, à 99,4 du bord gauche du dessin et 33,15 AU-DESSUS de son haut.
  // Seule la calotte basse des roues se voit donc dans la fenêtre.
  var MD_CX = 93.1 + MD_DX, MD_CY = -37.5 + MD_DY;
  // Le clip nommé `mask` (#609, profondeur 1) DÉCOUPE les cadrans : la
  // feuille de style s'en sert en `mask-image`, à l'échelle du dessin.
  var MD_RAY = 100;                       // `ray` : la roue entre par la gauche, à −2·ray
  // Les quatre boutons, aux places du clip (plus l'origine du dessin) et à la
  // taille de leur état UP.
  var MD_BOUTONS = [
    { cle: 'mandalaGauche', x: 0.75, y: 21.7, l: 19.25, h: 20, act: 'pressLeft',
      titre: '' },
    { cle: 'mandalaDroite', x: 167.15 + 0.1, y: 21.8, l: 19.25, h: 20, act: 'pressRight',
      titre: '' },
    { cle: 'mandalaSwap', x: 0.75, y: 43.7, l: 50.05, h: 20, act: 'pressSwap',
      titre: T('bureau.changerCadran', 'Changer de cadran') },
    { cle: 'mandalaValider', x: 136.35, y: 43.8, l: 50.1, h: 20, act: 'pressValidate',
      titre: T('bureau.modeRapide', 'Mode rapide') },
  ];
  // Les deux peaux, chargées d'ordinaire par `Wheel.loadSkin` depuis
  // /wheel/wheel<wheelId>.swf : ici, leurs dessins déjà sortis.
  var MD_ROUES = {
    whFruitMonth: { fichier: 'frutimandala-roue', x: -126.01, y: -125.99, l: 252.01, h: 252.01 },
    whDayNight: { fichier: 'frutimandala-jour', x: -102, y: -102, l: 204, h: 204 },
  };
  // La bande `police` (#47) de wheel0.swf : un glyphe par image. Chacun garde
  // sa LARGEUR propre — c'est de `mc._width` que `setNum` avance — et son bord
  // gauche, le même pour tous les chiffres (−3,8) sauf les deux-points.
  var MD_CHIFFRE = { x: -3.8, y: -5.25, l: 37.95, h: 34.55 };
  var MD_GLYPHES = {
    '0': { n: '0', w: 37.85 }, '1': { n: '1', w: 22.85 }, '2': { n: '2', w: 37.5 },
    '3': { n: '3', w: 37.55 }, '4': { n: '4', w: 37.5 }, '5': { n: '5', w: 37.5 },
    '6': { n: '6', w: 37.95 }, '7': { n: '7', w: 37.55 }, '8': { n: '8', w: 37.4 },
    '9': { n: '9', w: 37.5 }, ':': { n: 'deuxpoints', w: 19.2, x: -1.2 },
  };
  var MD_ECHELLE = 0.85;                  // `scale: 85` de l'objet d'init
  var MD_HEURE_Y = 52;                    // `_y: 52`, sous le centre du cadran

  var mandala = {
    boite: null, cadran: null, inside: null,
    liste: ['whDayNight', 'whFruitMonth'],
    pos: 0, dp: 0, roues: {},             // dp → { el, lien, art, display, heure, gx }
    tour: 0, accel: 0, flRoue: false, flSwap: false,
    anim: null, dernier: 0, aidHeure: null,
  };

  // `Wheel.setRot(deg) { this._rotation = deg }`, et `wheel.DayNight` y ajoute
  // `display._rotation = −deg` : le cadran tourne, l'heure reste droite.
  // `onBaseTurn` en dit autant pendant l'échange, où c'est `inside` qui vire :
  // `display._rotation = −(this._rotation + this._parent._rotation)`.
  mandala.poserRoue = function (r) {
    r.el.style.transform = 'translateX(' + r.gx.toFixed(2) + 'px) rotate('
      + r.rot.toFixed(2) + 'deg)';
    if (r.display) {
      r.display.style.transform = 'rotate(' + (-(r.rot + this.tour * 6)).toFixed(2) + 'deg)';
    }
  };

  mandala.setRot = function (r, deg) { r.rot = deg; this.poserRoue(r); };

  // `loadWheel(link)` : la roue s'attache à la profondeur 10000 − dp — la
  // NOUVELLE passe donc DESSOUS, et c'est l'ancienne qui s'efface au-dessus
  // d'elle. Première roue : elle entre en glissant depuis −2·ray. Les
  // suivantes : le plateau s'emballe (`animDisk`).
  mandala.loadWheel = function (lien) {
    this.dp += 1;
    var dp = this.dp;
    var conf = MD_ROUES[lien];
    var el = document.createElement('div');
    el.className = 'md-roue';
    el.style.zIndex = String(10000 - dp);
    var art = document.createElement('div');
    art.className = 'md-art';
    art.style.left = conf.x + 'px'; art.style.top = conf.y + 'px';
    art.style.width = conf.l + 'px'; art.style.height = conf.h + 'px';
    art.style.backgroundImage = 'url(/frutiz/sprites/' + conf.fichier + '.svg)';
    art.style.backgroundSize = conf.l + 'px ' + conf.h + 'px';
    el.appendChild(art);
    var r = { el: el, art: art, lien: lien, gx: 0, rot: 0, dp: dp, mort: false };
    // Le cadran JOUR/NUIT porte son afficheur : `display` (profondeur 30 de
    // wheel0.swf), posé à l'origine du disque, où `wheelInit` attache
    // `extGameNumb` sous le nom « hour ».
    if (lien === 'whDayNight') {
      r.display = document.createElement('div');
      r.display.className = 'md-display';
      r.heure = document.createElement('div');
      r.heure.className = 'md-heure';
      r.display.appendChild(r.heure);
      el.appendChild(r.display);
    }
    this.roues[dp] = r;
    this.inside.appendChild(el);
    if (this.flRoue) {
      this.tour = 2; this.accel = 0.3;
      this.sortante = this.roues[dp - 1] || null;
      this.flSwap = true;
      this.battre();
    } else {
      r.gx = -MD_RAY * 2;
      r.cible = 0;
      this.battre();
    }
    this.flRoue = true;
    if (lien === 'whDayNight') this.majJourNuit(r);
    else this.majFrutisigne(r);
    return r;
  };

  mandala.swapWheel = function () {
    this.pos = (this.pos + 1) % this.liste.length;
    this.loadWheel(this.liste[this.pos]);
  };

  // `pressSwap` : rien tant que l'échange court (`if (!flSwap) swapWheel()`).
  mandala.pressSwap = function () { if (!this.flSwap) this.swapWheel(); };
  // Les deux triangles rouges sont MUETS d'époque : `pressLeft` et
  // `pressRight` sont des fonctions vides. On les garde tels quels.
  mandala.pressLeft = function () {};
  mandala.pressRight = function () {};
  mandala.pressValidate = function () { basculerRepli(); };

  // `AnimList` bat toutes les 25 ms ; `tmod` mesure le temps réellement passé
  // en multiples de ce battement.
  mandala.battre = function () {
    var self = this;
    if (this.anim) return;
    this.dernier = 0;
    var pas = function (t) {
      self.anim = null;
      var tmod = self.dernier ? Math.min(4, (t - self.dernier) / 25) : 1;
      self.dernier = t;
      var encore = false;
      if (self.flSwap) { self.animDisk(tmod); encore = encore || self.flSwap; }
      if (self.glisser(tmod)) encore = true;
      if (encore) self.anim = requestAnimationFrame(pas);
    };
    this.anim = requestAnimationFrame(pas);
  };

  // `AnimList.slide` : regular = regular × r + pos × (1 − r), r = 0,8 ^ tmod.
  // Ici il n'y a qu'un axe à faire glisser, l'entrée de la première roue.
  mandala.glisser = function (tmod) {
    var encore = false;
    for (var dp in this.roues) {
      var r = this.roues[dp];
      if (r.cible === undefined) continue;
      var e = Math.pow(0.8, tmod);
      r.gx = r.gx * e + r.cible * (1 - e);
      if (Math.round(r.gx) === Math.round(r.cible)) { r.gx = r.cible; delete r.cible; }
      else encore = true;
      this.poserRoue(r);
    }
    return encore;
  };

  // `animDisk(mcIn, mcOut)` — le plateau s'emballe puis rend la main :
  //     accel −= tmod / 90 ;  r = (1 + accel) ^ tmod ;  turning ×= r
  //     inside._rotation = turning × 6
  //     r < 1 ? (l'ancienne roue encore là : turning ×= −1) et on la tue
  //           : mcOut._alpha = (r − 1) × 400
  //     |turning| < 0,1 → on s'arrête.
  mandala.animDisk = function (tmod) {
    this.accel -= tmod / 90;
    var r = Math.pow(1 + this.accel, tmod);
    this.tour *= r;
    this.inside.style.transform = 'rotate(' + (this.tour * 6).toFixed(2) + 'deg)';
    // `inside["wheel" + dp].onBaseTurn()` : la NOUVELLE roue redresse son
    // afficheur pendant que le plateau vire.
    var neuve = this.roues[this.dp];
    if (neuve) this.poserRoue(neuve);
    var s = this.sortante;
    if (r < 1) {
      // Le plateau a fini d'accélérer : l'ancienne roue s'en va, et le sens
      // s'INVERSE — le plateau se dévide jusqu'à revenir droit.
      if (s && !s.mort) {
        this.tour *= -1;
        s.mort = true;
        clearTimeout(s.aid);
        if (s.el.parentNode) s.el.parentNode.removeChild(s.el);
        delete this.roues[s.dp];
      }
    } else if (s && !s.mort) {
      s.el.style.opacity = String(Math.min(1, (r - 1) * 4));
    }
    if (Math.abs(this.tour) < 0.1) {
      this.tour = 0;
      this.flSwap = false;
      this.sortante = null;
      // ÉCART assumé : d'époque `inside._rotation` garde sa dernière valeur
      // (jusqu'à 0,6°, `turning` valant encore moins de 0,1 quand la boucle
      // s'arrête) ; on le remet droit, ce qui ne se voit pas mais évite de
      // traîner un cadran de travers.
      this.inside.style.transform = 'rotate(0deg)';
      for (var k in this.roues) this.poserRoue(this.roues[k]);
    }
  };

  // ── LA ROUE DES FRUTISIGNES (wheel.FruitMonth #777, RunDate.getCurrentFSign
  // 0xbbf73). La loi d'époque, au chiffre près :
  //     t     = getTime() / 1000
  //     signe = floor(((t − 345600) / 604800) % 10)
  //     part  =      ((t − 345600) / 604800) % 1
  // 604800 s = UNE SEMAINE par signe, dix signes qui tournent ; 345600 = le
  // décalage d'origine (4 jours). Et update() pose la rotation :
  //     setRot((signe + part) × 36)   — 36° par signe, 360 pour le tour.
  // Vérifié : au moment de la capture de référence le signe était le KIWI,
  // et c'est bien le kiwi qui trône au centre du cadran, citron à sa gauche
  // et raisin à sa droite. `wheel.FruitMonth` se remet à jour toutes les
  // heures ; on suit la même cadence.
  mandala.majFrutisigne = function (r) {
    var t = Date.now() / 1000;
    var signe = Math.floor(((t - 345600) / 604800) % 10);
    var part = ((t - 345600) / 604800) % 1;
    this.setRot(r, (signe + part) * 36);
    var self = this;
    clearTimeout(r.aid);
    r.aid = setTimeout(function () { if (!r.mort) self.majFrutisigne(r); }, 3600000);
  };

  // ── LE CADRAN JOUR/NUIT (wheel.DayNight #800, 0x7d97f) ──────────────────
  //     dayCoef = (h + m / 60) / 24 ;  setRot(dayCoef × 360)
  // À minuit le disque est droit — la LUNE est en bas, dans la fenêtre ; à
  // midi il a fait un demi-tour et c'est le SOLEIL qu'on y voit. L'heure,
  // elle, s'écrit droite au centre : `display` contre-tourne d'autant.
  // `wheelInit` cale le premier réveil sur la MINUTE suivante
  // (`60 − getSeconds()`), puis passe à 60 s pile.
  mandala.majJourNuit = function (r) {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    this.setRot(r, ((h + m / 60) / 24) * 360);
    ecrireHeure(r.heure, (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m);
    var self = this;
    clearTimeout(r.aid);
    r.aid = setTimeout(function () {
      if (!r.mort) self.majJourNuit(r);
    }, (60 - d.getSeconds()) * 1000 + 500);
  };

  // `ext.game.Numb.setNum` — la classe partagée que la rustine
  // scripts/patch-main-heure-mandala.js a rendue à main.swf, et qui écrit
  // l'heure du cadran :
  //     un clip par caractère, `mc._x = x` puis `x += mc._width` ;
  //     `compteur._xscale = _yscale = scale` (85) ;
  //     `compteur._x = (−compteur._width / 2) × align` (align = 1).
  // La dernière ligne CENTRE la boîte d'encre, pas le texte : l'origine part
  // à −largeur/2 sans corriger le bord gauche du premier glyphe — l'écriture
  // penche donc de 3 px vers la gauche. C'est ainsi d'époque, on le garde.
  function ecrireHeure(el, txt) {
    if (!el) return;
    el.textContent = '';
    var x = 0, g0 = 1e9, g1 = -1e9, i, g, bx;
    for (i = 0; i < txt.length; i++) {
      g = MD_GLYPHES[txt.charAt(i)];
      if (!g) continue;
      bx = g.x === undefined ? MD_CHIFFRE.x : g.x;
      g0 = Math.min(g0, x + bx);
      g1 = Math.max(g1, x + bx + g.w);
      var img = document.createElement('i');
      img.style.left = (x + MD_CHIFFRE.x) + 'px';
      img.style.top = MD_CHIFFRE.y + 'px';
      img.style.backgroundImage = 'url(/frutiz/sprites/mandala-chiffre-' + g.n + '.svg)';
      el.appendChild(img);
      x += g.w;
    }
    if (g1 < g0) return;
    el.style.left = (-MD_ECHELLE * (g1 - g0) / 2).toFixed(2) + 'px';
  }

  function batirMandala() {
    var boite = document.createElement('div');
    boite.id = 'frutimandala';
    var cadran = document.createElement('div');
    cadran.className = 'md-cadran';
    var inside = document.createElement('div');
    inside.className = 'md-inside';
    inside.style.left = MD_CX + 'px';
    inside.style.top = MD_CY + 'px';
    cadran.appendChild(inside);
    var dessus = document.createElement('div');
    dessus.className = 'md-dessus';
    boite.appendChild(cadran);
    boite.appendChild(dessus);
    for (var i = 0; i < MD_BOUTONS.length; i++) {
      (function (b) {
        var but = document.createElement('button');
        but.type = 'button';
        but.className = 'md-but md-' + b.cle;
        but.style.left = (b.x + MD_DX) + 'px';
        but.style.top = (b.y + MD_DY) + 'px';
        but.style.width = b.l + 'px';
        but.style.height = b.h + 'px';
        if (b.titre) but.title = b.titre;
        but.addEventListener('click', function () { mandala[b.act](); });
        boite.appendChild(but);
      })(MD_BOUTONS[i]);
    }
    mandala.boite = boite;
    mandala.cadran = cadran;
    mandala.inside = inside;
    mandala.swapWheel();                  // `init` : la roue des frutisignes d'abord
    return boite;
  }

  // ═══ LE REPLI DE LA BARRE (MainBar.toggleHalfHide) ════════════════════
  //     hideHeight = 220
  //     replié   : pos.y = −220 ; frusion.jumpTo(−220) ; on attache
  //                `testRetour` à `_y = hideHeight` — donc au ras du haut de
  //                l'écran — invisible jusqu'à la fin du glissement
  //                (`endMove` le rend visible) ;
  //     déplié   : testRetour.removeMovieClip() ; pos.y = 0 ; frusion.jumpTo(0)
  //     puis     : animList.addSlide("barSlide", this, …, 2)  — la barre
  //                glisse DEUX FOIS plus vite que la frusion (ratio 1) ;
  //                main.cornerY = 10 + 96 × !flHalfHide  → 106 ou 10 ;
  //                main.onResize().
  var MD_CACHE = 220;
  var repli = { actif: false, barre: 0, frusion: 0, cible: 0, anim: null, dernier: 0 };

  function posterRepli() {
    var coin = $('#bureau-coin');
    var coinNoir = $('#bureau-coin-noir');
    var onglets = $('#bureau-onglets');
    var t = 'translateY(' + repli.barre.toFixed(2) + 'px)';
    if (coin) coin.style.transform = t;
    if (coinNoir) coinNoir.style.transform = t;   // le contour suit la barre
    // `mcTab` est un enfant de la barre (`_y = height`) : la rangée d'onglets
    // monte avec elle.
    if (onglets) onglets.style.transform = t;
    var f = 'translateY(' + repli.frusion.toFixed(2) + 'px)';
    if (frusion.boite) frusion.boite.style.transform = f;
  }

  function basculerRepli(force) {
    repli.actif = force === undefined ? !repli.actif : !!force;
    var nub = $('#mode-rapide');
    if (repli.actif) {
      repli.cible = -MD_CACHE;
      if (!nub) document.getElementById('bureau-haut').appendChild(batirNub());
      else nub.classList.remove('vu');
    } else {
      repli.cible = 0;
      if (nub && nub.parentNode) nub.parentNode.removeChild(nub);
    }
    CORNER_Y = 10 + 96 * (repli.actif ? 0 : 1);
    // Le bureau suit le coin : la rangée d'icônes remonte, comme d'époque.
    document.body.style.setProperty('--cornerY', CORNER_Y + 'px');
    battreRepli();
    // `main.onResize()` : les fenêtres se recalent sous le nouveau coin.
    for (var id in fenetres) bornerDansEcran(fenetres[id].fen);
    bornerFiche();
    poserFond(fondCourant);
  }

  function battreRepli() {
    if (repli.anim) return;
    repli.dernier = 0;
    var pas = function (t) {
      repli.anim = null;
      var tmod = repli.dernier ? Math.min(4, (t - repli.dernier) / 25) : 1;
      repli.dernier = t;
      // La barre : ratio 2. La frusion : `jumpTo` → addSlide sans ratio, donc 1.
      var rb = Math.pow(0.8, tmod * 2), rf = Math.pow(0.8, tmod);
      repli.barre = repli.barre * rb + repli.cible * (1 - rb);
      repli.frusion = repli.frusion * rf + repli.cible * (1 - rf);
      var fini = Math.round(repli.barre) === Math.round(repli.cible)
        && Math.round(repli.frusion) === Math.round(repli.cible);
      if (fini) { repli.barre = repli.cible; repli.frusion = repli.cible; }
      posterRepli();
      if (!fini) repli.anim = requestAnimationFrame(pas);
      else if (repli.actif) {
        // `endMove` : la languette ne se montre qu'une fois la barre partie.
        var nub = $('#mode-rapide');
        if (nub) nub.classList.add('vu');
      }
    };
    repli.anim = requestAnimationFrame(pas);
  }

  // `testRetour` (#587) : le dessin de 14×14 et son champ « mode rapide » en
  // Verdana gras 10 `#4D7417`, posés à l'origine de la barre — soit, une fois
  // la barre remontée de 220, au coin haut-gauche de l'écran.
  function batirNub() {
    var nub = document.createElement('button');
    nub.type = 'button';
    nub.id = 'mode-rapide';
    nub.title = T('bureau.revenirBarre', 'Revenir à la barre');
    var img = document.createElement('i');
    var txt = document.createElement('span');
    txt.textContent = T('bureau.modeRapideMin', 'mode rapide');
    nub.appendChild(img);
    nub.appendChild(txt);
    nub.addEventListener('click', function () { basculerRepli(false); });
    return nub;
  }

  // ── LE CLIGNOTEMENT DU PREMIER SURVOL ────────────────────────────────
  //
  // Les états d'un bouton sont trois DESSINS distincts (`_up`, `_over`,
  // `_down`) posés en `background-image`. Le navigateur ne va chercher un
  // dessin qu'au moment où la règle s'applique : au tout premier survol, la
  // pièce disparaît le temps du chargement, puis revient — et ne cligne plus
  // jamais. Flash, lui, avait tout en mémoire dès la première image.
  //
  // On demande donc TOUS les dessins de l'interface d'un coup, en deux
  // inventaires : la LISTE d'époque (`chargement.json`, ce que l'extracteur a
  // sorti de main.swf) et les images citées par la feuille de style du bureau.
  // C'est exactement ce que la page de chargement promet — « tous les éléments
  // de l'interface de frutiparc » — et c'est elle qui compte les arrivées.
  var precharge = [];                   // on garde les Image vivantes le temps du chargement
  function inventaireDuChargement(declarer, fini) {
    var restants = 2;
    var termine = function () { if (--restants === 0 && fini) fini(); };
    var demander = function (url) {
      var img = new Image();
      var arrive = declarer(url);
      img.onload = arrive; img.onerror = arrive;   // une image absente est « réglée » aussi
      img.src = url;
      precharge.push(img);
    };
    var vues = {};
    var unique = function (url) {
      // Une jaquette redessinée se précharge à l'adresse où on la demandera.
      var j = /\/disc_jaquette_(\w+)\.svg$/.exec(url);
      if (j && VERSIONS_JAQUETTE[j[1]]) url += '?v=' + VERSIONS_JAQUETTE[j[1]];
      if (vues[url]) return; vues[url] = true; demander(url);
    };
    // 1. les dessins sortis du SWF (scripts/extract-chargement.js)
    fetch('/frutiz/sprites/chargement.json', { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) { if (m && m.interface) m.interface.forEach(unique); })
      .catch(function () { /* pas de manifeste : la feuille de style suffira */ })
      .then(termine, termine);
    // 2. celles que la feuille de style pose en `background-image`
    fetch('/bureau-frutiz.css', { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (css) {
        var re = /url\(\s*['"]?(\/[^'")]+)['"]?\s*\)/g;
        var m;
        while ((m = re.exec(css))) unique(m[1]);
      })
      .catch(function () { /* tant pis, le premier survol clignotera */ })
      .then(termine, termine);
  }

  /*
   * ── LA PAGE DE CHARGEMENT — `loadingProcess` (#154) ───────────────────
   *
   * La toute première chose que main.swf montrait : un écran vert, le mot
   * CHARGEMENT, et une BARRE ROSE qui se remplit. `loadingInit()` (0x08641)
   * l'attache à la profondeur 512, `updateLoadingSize()` (0x087ba) la pose,
   * `loadingLoop()` (0x08a52) la fait vivre — une fois par image, à 100 im/s.
   *
   *     ratio = (mLoaded + iLoaded) / (mTotal + iTotal)
   *     coef  = coef × 0,9 + ratio × 0,1
   *     mid._width = coef × midMax        b2._x = b1._x + mid._width
   *     fieldInfo.text = « fichiers restants : » + round((1 − coef) × 100) + « % »
   *     fini quand tout est là ET coef > 0,995 → gotoAndPlay("fin"),
   *     puis icon.removeMovieClip() et lp.removeMovieClip()
   *
   * DEUX CHOSES D'ÉPOQUE QU'ON GARDE TELLES QUELLES :
   *
   *  · LA BARRE MONTE PENDANT QUE LE NOMBRE DESCEND. Le libellé dit
   *    « fichiers restants » et affiche (1 − coef) : à barre pleine il marque
   *    0 %. Le texte par défaut du champ dit d'ailleurs « fichiers
   *    téléchargés », preuve que l'un des deux a été changé sans l'autre.
   *    C'est le bug d'origine, il reste.
   *  · LE PLANCHER DE DEMI-SECONDE. Le lissage part de coef = 0 : même tout
   *    en cache, il faut une cinquantaine d'images d'époque pour franchir
   *    0,995 (0,9⁵⁰ ≈ 0,005). La page ne clignote donc jamais.
   *
   * Ce que le ruban MESURE : là où le SWF pesait ses propres octets et ceux de
   * fileIcon.swf, le portage pèse les dessins de l'interface — un fichier
   * réglé, un pas de plus. Le reste (la loi, la géométrie, les mots) est au
   * chiffre près celui du SWF ; la géométrie vit dans la feuille de style.
   */
  var CH_LISSAGE = 0.9;          // coef = coef × 0,9 + ratio × 0,1, par image
  var CH_SEUIL = 0.995;          // et fini au-delà
  var CH_CADENCE = 10;           // une image d'époque = 10 ms (100 im/s)
  // Les mots de `textes` (chargement.json, le relevé français) : l'anglais
  // vit dans /i18n/en/bureau.js, chargé avant cette page.
  var CH_TITRE = T('bureau.chargementTitre', 'CHARGEMENT');
  var CH_PREFIXE = T('bureau.chargementPrefixe', 'fichiers restants : ');
  var CH_INFO_TITRE = T('bureau.chargementInfoTitre', 'Information :');
  var CH_INFO = T('bureau.chargementInfo', 'Ce chargement comprend tous les éléments de l’interface de'
    + ' frutiparc ce qui vous permettra de naviguer plus rapidement ensuite !');

  var pageChargement = null;
  function ouvrirChargement() {
    if (pageChargement) return;
    var page = document.createElement('div');
    page.id = 'fb-chargement';
    // Les neuf enfants de `loadingProcess`, dans l'ordre de leurs profondeurs :
    // la gouttière (image 2 des clips), le ruban (image 1), puis les champs.
    page.innerHTML =
      '<div class="ch-barre">'
      + '<i class="ch-g1"></i><i class="ch-gm"></i><i class="ch-g2"></i>'
      + '<div class="ch-ruban"><i class="ch-b1"></i><i class="ch-mid"></i><i class="ch-b2"></i></div>'
      + '</div>'
      + '<div class="ch-titre"></div>'
      + '<div class="ch-champ"></div>'
      + '<div class="ch-info-titre"></div>'
      + '<div class="ch-info"></div>';
    page.querySelector('.ch-titre').textContent = CH_TITRE;
    page.querySelector('.ch-info-titre').textContent = CH_INFO_TITRE;
    page.querySelector('.ch-info').textContent = CH_INFO;
    var champ = page.querySelector('.ch-champ');
    document.body.appendChild(page);
    pageChargement = page;

    var total = 0, regles = 0, pret = false, coef = 0, dernier = 0;
    // `mTotal` était connu dès la première image : tant qu'on ne sait pas
    // combien de fichiers on attend, le ratio reste à zéro — sans quoi le
    // ruban avancerait puis RECULERAIT quand le second inventaire arrive.
    inventaireDuChargement(
      function (url) { total++; return function () { regles++; }; },
      function () { pret = true; }
    );

    var poser = function (c) {
      // `mid._width = coef × midMax` et `b2._x = b1._x + mid._width` : ici, la
      // feuille de style tire la même largeur de `--ch-coef`, et le bout droit
      // suit tout seul (il est collé à `left: 100%` du ruban).
      page.style.setProperty('--ch-coef', String(c));
      champ.textContent = CH_PREFIXE + Math.round((1 - c) * 100) + '%';
    };
    poser(0);

    var fermer = function () {
      // « fin » : `lp.removeMovieClip()`, sans fondu — la page disparaît.
      if (page.parentNode) page.parentNode.removeChild(page);
      if (pageChargement === page) pageChargement = null;
    };

    var boucle = function (ts) {
      if (!page.parentNode) return;                 // fermée entre-temps
      var dt = dernier ? Math.max(0, ts - dernier) : CH_CADENCE;
      dernier = ts;
      var ratio = pret ? (total ? regles / total : 1) : 0;
      // `loadingLoop` lisse de 0,9 UNE FOIS PAR IMAGE, à 100 im/s. On garde la
      // constante de temps plutôt que le compte d'images : `coef − ratio` est
      // multiplié par 0,9 tous les 10 ms, ce que la forme fermée donne
      // exactement pour un intervalle quelconque.
      coef = ratio + (coef - ratio) * Math.pow(CH_LISSAGE, dt / CH_CADENCE);
      poser(coef);
      if (pret && regles === total && coef > CH_SEUIL) { fermer(); return; }
      requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
    return fermer;
  }

  function demarrer() {
    // Un autre compte se connecte sans que la page ait été relue : on la relit,
    // pour ne pas lui laisser la mini-Frusion du précédent.
    if (actif && miniSid && !miniPermise()) location.reload();
    if (actif) return;
    actif = true;
    document.body.classList.add('bureau-frutiz');
    // La page de chargement passe DEVANT (profondeur 512, au-dessus de tout) :
    // le bureau se monte derrière elle pendant que les dessins arrivent, et
    // elle s'efface d'elle-même. C'est aussi elle qui précharge — d'où le
    // `flLoading` d'époque, vrai le temps du montage.
    ouvrirChargement();
    var app = $('#app');

    var bureau = document.createElement('div');
    bureau.id = 'bureau';
    // `listener.dragIconMouse.onMouseUp` : quand rien sous le curseur ne porte
    // de `dropBox`, c'est le BUREAU qui reçoit. Ici il le dit franchement.
    bureau.setAttribute('data-depot', 'bureau');
    // `FPDesktop.getMenu` : le clic droit sur le fond ouvre le menu du bureau.
    bureau.addEventListener('contextmenu', function (ev) {
      if (ev.target !== bureau) return;      // un raccourci a le sien
      ev.preventDefault();
      menuDuBureau(ev.clientX, ev.clientY);
    });
    var couche = document.createElement('div');
    couche.id = 'bureau-fenetres';
    // La couche HAUTE : la barre et ses meubles, AU-DESSUS des fenêtres —
    // les profondeurs du SWF (la main bar recouvre ce qui s'en approche,
    // recal borne d'ailleurs les fenêtres sous cornerY).
    var haut = document.createElement('div');
    haut.id = 'bureau-haut';
    var coin = document.createElement('div');
    coin.id = 'bureau-coin';
    // `drawInterface` dessine la barre en DEUX clips, et pas au même étage :
    // le contour sombre dans `mcInterfaceBlack` (profondeur 2), le liseré et
    // le fond blanc dans `mcInterface` (10). Entre les deux, `mcTabBlack` (4)
    // et `mcTab` (8) — les onglets. Le liseré du bas passe donc SOUS eux, et
    // c'est la couture de l'onglet qu'on lit à sa place.
    var coinNoir = document.createElement('div');
    coinNoir.id = 'bureau-coin-noir';
    app.appendChild(bureau);
    app.appendChild(couche);
    app.appendChild(haut);

    // LA BARRE D'ONGLETS (MainBarTab #781) : les deux clips extraits —
    // tabFond (la silhouette sombre) sous tab (la plaque + la pastille) — dans
    // leur cadre commun (x −17.5, y −18, 123×41.5), posés à l'origine de la
    // barre d'onglets (mcTab._y = height = 76). Le label est le champ #190 :
    // Verdana 10 gras #000000, lié au titre du slot.
    //
    // Ce n'est pas UN onglet mais une LISTE : `_global.slotList` (SlotList.as)
    // tient un slot par espace de travail — le bureau (FPDesktop, l'onglet
    // « Bureau ») et un FPTab par fenêtre mise en onglet. Un seul est actif à
    // la fois : `activate()` désactive le précédent.
    var barreOnglets = document.createElement('div');
    barreOnglets.id = 'bureau-onglets';
    // `mcTabBlack` : la silhouette sombre de TOUS les onglets, sous TOUS les
    // onglets (`init` y attache « tabFond », pas dans le clip de l'onglet).
    var noirOnglets = document.createElement('div');
    noirOnglets.id = 'bureau-onglets-noir';
    barreOnglets.appendChild(noirOnglets);
    haut.appendChild(coinNoir);        // mcInterfaceBlack (2)
    haut.appendChild(barreOnglets);    // mcTabBlack (4) puis mcTab (8)
    haut.appendChild(coin);            // mcInterface (10)
    ongletBureau = creerOnglet('bureau', T('bureau.ongletBureau', 'Bureau'), null);
    dessinerOnglets();

    // LE LECTEUR FRUSION (le clip `frusion` #324, en couches), avec sa
    // mécanique : le tiroir qui sort, le disque qu'on y pose, celui qu'on
    // reprend.
    haut.appendChild(batirFrusion());

    // LA FRUTIMANDALA (cpWheelMng #640) : le châssis, ses deux cadrans qui
    // s'échangent et ses quatre boutons. Elle vit DANS la barre (c'est le
    // dernier élément de son frameSet), pas sur l'écran : sa marge droite se
    // compte donc depuis le bord de la barre — et elle monte avec elle quand
    // le « mode rapide » la replie.
    coin.appendChild(batirMandala());
    brancherRangeeEncart(coin);
    brancherBarresXp();

    // PAS DE PILULE « N EN LIGNE ». C'était une invention du portage, posée en
    // surimpression du coin haut-droit ; main.swf n'a rien de tel — le compte
    // des présents se lit dans la liste des connectés d'une fenêtre de salon,
    // et le titre du salon le porte déjà entre parenthèses.

    // LE PANNEAU DES CONTACTS (SideList) : la bande blanche de 9 px (wSide)
    // au liseré de 3 (wShade), son ombre de 2 px (le clip carreFond) posée à
    // cornerX, et la POIGNÉE — le DefineButton2 `sideListContact` extrait tel
    // quel, collé en bas comme `butContact._y = 800`.
    var bande = document.createElement('div');
    bande.id = 'side-list';
    // Le libellé est celui d'époque — `_global.langText.help.search`
    // (lang_french.as) —, et l'infobulle le titre de la fenêtre qu'il ouvre,
    // `langText.search.title`. Le dessin (la gélule grise et sa loupe) est le
    // bouton du SWF extrait tel quel : recherche.svg.
    bande.innerHTML = '<div class="sl-liste"></div>'
      + '<button type="button" class="sl-recherche"></button>';
    var rechercheBande = bande.querySelector('.sl-recherche');
    rechercheBande.title = T('bureau.titreRecherche', 'Recherche de frutiz');
    rechercheBande.textContent = T('bureau.recherche', 'Recherche');
    var ombre = document.createElement('div');
    ombre.id = 'side-list-ombre';
    var languette = document.createElement('button');
    languette.type = 'button';
    languette.id = 'languette-contacts';
    languette.title = 'Contacts';
    languette.textContent = 'CONTACTS';
    haut.appendChild(bande);
    haut.appendChild(ombre);
    haut.appendChild(languette);
    languette.addEventListener('click', basculerContacts);
    // `butSearch.onPress = uniqWinMng.open("search")` (0xa1172).
    bande.querySelector('.sl-recherche').addEventListener('click', ouvrirRechercheFenetre);

    // La main bar quitte le tiroir : c'est le meuble du bureau maintenant.
    // (La bannière quotidienne reste au tiroir : main.swf n'a pas de bandeau
    // — la « Connexion quotidienne : +10 kikooz » se lit dans l'historique.)
    var mainbar = $('#home-panel .mainbar');
    if (mainbar) coin.appendChild(mainbar);
    var grille = $('#home-grid');
    if (grille) { bureau.appendChild(grille); rendreIconesDeplacables(grille, bureau); }
    habillerIconeGaspard();
    animerTuilesBureau(grille);
    // LA LIGNE DU COMPTE RESTE AU TIROIR. Le bureau d'époque n'a pas de pied de
    // page : « Se déconnecter » y vit dans le MENU DU FOND D'ÉCRAN (cf.
    // `menuDuBureau`), et la confidentialité n'a rien à faire sur un bureau.

    poserFond(fondCourant);
    // Ce que le joueur a posé sur son bureau : `FPDesktop` s'abonne à `fileMng`
    // sur « root » dès son `init`, et le portage relit la même liste.
    chargerObjetsBureau();
    // Les préférences se lisent une fois au démarrage — c'est le `userPref`
    // que `do/onident` remet au SWF avant même le premier écran.
    relirePrefs();
    window.addEventListener('resize', function () {
      poserFond(fondCourant);
      for (var id in fenetres) bornerDansEcran(fenetres[id].fen);
      bornerFiche();
      majBouilles();
      // `cpDragIconList.updateSize` relance `initGrid` + `fitInGrid` : la
      // grille change de taille, les icônes hors cadre reviennent dedans.
      rafraichirBureau();
    });
  }

  return {
    demarrer: demarrer,
    apresActivateTab: apresActivateTab,
    poserFond: poserFond,
    // Le fond est posé en `style=""` : aucune feuille ne l'atteint. Quand le
    // light bascule en mode nuit, il redemande donc le MÊME fond — qui se
    // repose alors sous le ciel gris plutôt que sur le vert pomme.
    rafraichirFond: function () { poserFond(fondCourant); },
    // Le décor du parc de nuit, pour que le tiroir de /light pose le même que
    // le bureau et qu'il n'existe qu'à un seul endroit.
    FOND_DE_NUIT: FOND_DE_NUIT,
    DECOR_DE_NUIT: DECOR_DE_NUIT,
    // La tuile « Salons » du bureau ouvre la LISTE, pas la conversation :
    // c'est le double-clic sur « Les salons » du bureau d'époque.
    ouvrirSalonsPublics: ouvrirSalonsPublics,
    // LA RECHERCHE : le bureau ouvre la fenêtre, le light lui rend la réponse
    // du serveur (`box.Search.onSearch` → `win.displayBloc`).
    ouvrirRecherche: ouvrirRechercheFenetre,
    resultatsRecherche: afficherResultats,
    // UNE FENÊTRE PAR SALON : le light appelle ici pour ouvrir (ou rappeler
    // au premier plan) la conversation d'un salon, public ou privé.
    ouvrirSalon: ouvrirSalon,
    // La même, mais RANGÉE : une invitation reçue s'ouvre en onglet qui
    // clignote, sans prendre le bureau (`chatMng.open(…, trashSlot)`).
    ouvrirSalonEnFond: function (salon) { ouvrirSalon(salon, true); },
    // ET SON CONTRAIRE : quand le SERVEUR nous met dehors (une expulsion, un
    // bannissement), la fenêtre doit partir comme si on l'avait fermée —
    // `box.Chat.onKick` fait `channelMng.rm(this.group)`. `fermerFenetre`
    // rappelle `SalonsBureau.fermerCadre` au passage : le cadre, le journal et
    // la liste des connectés s'en vont avec elle.
    fermerSalon: function (salon) { fermerFenetre('salon:' + salon); },
    // GASPARD, la première icône de l'encart : `select(0)` d'époque.
    ouvrirGaspard: ouvrirGaspard,
    // Les explorateurs : « Mes disques », « Inventaire », le carnet et la
    // liste noire — la même fenêtre jaune, quatre dossiers de départ.
    ouvrirDisques: function () { ouvrirExplorateur('disques'); },
    ouvrirInventaire: function () { ouvrirExplorateur('inventaire'); },
    // Ce que le light change dans les dossiers (une revente, par exemple) doit
    // se voir dans les fenêtres ouvertes : elles se relisent.
    relireExplorateurs: relireExplorateurs,
    relireInventaire: relireInventaire,
    /*
     * UNE CARTE QUI S'ENREGISTRE TOUTE SEULE le dit au BROUILLON.
     *
     * Les cartes du mobile écrivent à chaque clic (`/api/light/prefs`), la
     * fenêtre des préférences garde une COPIE que seul « Enregistrer » reverse
     * dans le compte. Sans cette ligne, régler l'accessoire par défaut dans la
     * carte puis enregistrer une autre préférence reposterait l'ancienne
     * valeur par-dessus.
     */
    noterPref: function (nom, valeur) {
      if (prefEtat && prefEtat.brouillon) prefEtat.brouillon[nom] = valeur;
    },
    // Un voyant qui change : le light nous prévient, la bande des contacts se
    // rhabille sans relire quoi que ce soit.
    majStatutContact: majStatutContact,
    ouvrirContacts: function () { ouvrirExplorateur('contacts'); },
    ouvrirListeNoire: function () { ouvrirExplorateur('noire'); },
    ouvrirCorbeille: function () { ouvrirExplorateur('corbeille'); },
    /*
     * ATTRAPER UN FRUTIZ LÀ OÙ IL PARAÎT (`UserSlot.initButtons`).
     *
     * Un frutiz n'est pas un fichier : il n'a pas d'uid. `UserSlot` en fait
     * donc une icône « à naître » —
     *
     *     createDragIcon({ uid: "new", type: "contact",
     *                      desc: [userName + "@frutiparc.com"],
     *                      name: userName, fbouille: this.fbouille })
     *
     * — et c'est cet uid « new » qui fait prendre la branche `fileMng.make`
     * au dépôt : glissé sur « Mes contacts », le frutiz s'y AJOUTE ; glissé
     * sur le bureau, il y pose son raccourci. C'est le geste que le bandeau
     * du carnet annonce (« en faisant glisser un frutiz depuis un salon »).
     * Le carnet le fait déjà pour SES lignes ; on ouvre la même porte à la
     * liste des connectés d'un salon.
     */
    attraperFrutiz: function (el, pseudo, bouille) {
      if (!el || !pseudo || el._fbAttrape) return;
      el._fbAttrape = true;
      attraperContact(el, { pseudo: String(pseudo), bouille: bouille || '' });
    },
    // La boutique : une FENÊTRE sur le bureau, la feuille du mobile ailleurs.
    ouvrirBoutique: ouvrirBoutique,
    ouvrirParis: ouvrirParis,
    ouvrirPepins: ouvrirPepins,
    ouvrirQuetes: ouvrirQuetes,
    ouvrirQuestion: ouvrirQuestion,
    ouvrirPereMelin: function () { ouvrirFenetre('peremelin'); },
    fermerPereMelin: function () { fermerFenetre('pm-panel'); },
    questionRouge: questionRouge,
    questionBlanche: questionBlanche,
    ouvrirLienExterne: function () { ouvrirFenetre('lienext'); },
    fermerLienExterne: function () { fermerFenetre('lx-panel'); },
    // `large` : l'aperçu à plusieurs captures, où l'on montre un bureau entier.
    ouvrirApercu: function (titre, large) {
      ouvrirFenetre('apercu'); retitrer('ap-panel', titre);
      var f = fenetres['ap-panel'];
      if (!f) return;
      f.fen.style.width = Math.min(large ? 780 : 560, window.innerWidth - CORNER_X - 20) + 'px';
      if (large) centrerFenetre('ap-panel');
    },
    fermerApercu: function () { fermerFenetre('ap-panel'); },
    // Ce que `faire` ouvre vient d'un lien de salon (`montrerDessus`).
    depuisLien: function (faire) {
      lienEnCours = true;
      try { faire(); } finally { lienEnCours = false; }
    },
    ouvrirImage: function () { ouvrirFenetre('image'); },
    fermerImage: function () { fermerFenetre('im-panel'); },
    // La fenêtre s'est ouverte avant de connaître la hauteur de l'image.
    centrerImage: function () { centrerFenetre('im-panel'); },
    // « Modifier ma fiche » (`win.EditInfo`) : une FENÊTRE aussi. Le light
    // remplit les champs après l'ouverture ; la fermeture remet la feuille en
    // place (et l'enregistrement, comme d'époque, ferme la fenêtre).
    ouvrirProfil: function () { ouvrirFenetre('fiche-edit'); },
    fermerProfil: function () { fermerFenetre('profil-sheet'); },
    // Le forum : une fenêtre du bureau comme les autres depuis qu'il s'ouvre
    // dans la fenêtre principale — et « Déporter » l'envoie dehors, au choix.
    ouvrirForum: ouvrirForum,
    // Son bouton « Fermer » appelle `fp_closeFrame` sur la page qui le porte ;
    // celle-ci nous le renvoie, et c'est la fenêtre du bureau qui se ferme.
    fermerForum: fermerForum,
    // La fiche : au bureau c'est une fenêtre, elle se pose et se glisse — et
    // il y en a UNE PAR JOUEUR, chacune à son étage de la pile des fenêtres.
    // Le light nomme la sienne (`cle`) et nous rend son nœud ; à la fermeture
    // il nous la reprend, pour que le panneau d'origine retrouve son fond.
    poserFiche: poserFiche,
    fermerFiche: fermerFiche,
    // Les entrées d'un menu arrivent en glissant : le light rappelle ici
    // chaque fois qu'il refait la colonne des scores ou celle de la boutique.
    animerEntrees: animerEntrees,
    // Ce que le joueur a posé sur son bureau, pour le banc et pour le light.
    objetsBureau: function () { return objetsBureau.slice(); },
    rafraichirBureau: rafraichirBureau,
    // Rappelé par renderRoomOptions : l'affluence des salons bouge, la
    // fenêtre la suit — et la fenêtre du salon se retitre au changement.
    majSalons: function () { majSalons(); majTitreSalon(); },
    // Rappelés par le light : la colonne des bouilles suit la liste des
    // connectés, et une émotion joue dans l'écran de la personne.
    ajusterJournal: ajusterJournal, placeJournal: placeJournal,
    // La messagerie du light, rhabillée en explorateur : mêmes données, le
    // gabarit « mail » de `box.Explorer` par-dessus.
    majMessagerie: majMessagerie,
    majLectureMail: majLectureMail,
    // Le light prévient à chaque changement de vue : le bandeau suit.
    retitrerMail: retitrerMail,
    dossiersMail: dossiersMail,
    retitrer: retitrer,
    // `box.Chat.onSend` : une trame de conversation avertit son slot. L'onglet
    // qui porte la fenêtre des salons (ou celui du bureau si elle y est
    // restée) se teinte de rose tant qu'on ne l'a pas rappelé.
    avertirConversation: avertirConversation,
    majBouilles: majBouilles,
    majListeConnectes: majListeConnectes,
    // Le panneau d'un salon a changé d'arbre (le planning des animations s'est
    // ouvert ou refermé) : sa fenêtre relève son minimum.
    recalerSalon: function (panneau) {
      for (var cle in fenetres) {
        if (fenetres[cle].panneau === panneau) { appliquerMinimum(fenetres[cle]); return true; }
      }
      return false;
    },
    ecranDe: ecranDe,
    finirEmote: finirEmote,
    actif: function () { return actif; },
  };
})();

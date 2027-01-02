/*
 * Minipixiz — l'inventaire, sur les dessins du jeu.
 *
 * Inventory.mt, à la coordonnée près. La scène fait 240 × 240 comme le reste :
 *
 *     invBg          le fond, sous tout                        (DP_BG   = 7)
 *     les cases      32 px, centrées dans 154 × 140 depuis y=20 (DP_SLOT = 4)
 *     invFace        le panneau de la fée, en 200,41           (DP_SLOT2= 6)
 *     msgPanel       le bandeau de message, en y = 240-60      (DP_MSG  = 9)
 *     invFront       le cadre, par-dessus                      (DP_FRONT=12)
 *     mcTrashcan     la poubelle, en y = 240
 *
 * La grille du sac vient de INV_SHAPE = [0,2,3,4,3] : deux colonnes avec le
 * premier sac, trois avec le deuxième, quatre avec le troisième. C'est ce qui
 * fait que l'inventaire CHANGE DE FORME à mesure qu'on trouve mieux.
 *
 * Le panneau de la fée a quatre volets, que le bouton de gauche fait tourner
 * (SECTION) : ses caractéristiques, ses sortilèges, son sac, sa santé. Un
 * CINQUIÈME s'y ajoute le jour où le joueur trouve sa première parure
 * (accessoires.js) — avant, rien ne change.
 *
 * ── Le geste ──
 *
 * Le jeu tient une MAIN : on prend un objet, on le repose ailleurs, et le poser
 * sur le portrait le donne à manger (Inventory.giveItem). On garde exactement
 * ça, au doigt plutôt qu'à la souris.
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

// items.js s'expose sur `window` dans le navigateur et par module.exports sous
// Node : les tests peuvent ainsi vérifier la géométrie sans navigateur.
const O = (typeof module !== 'undefined' && module.exports)
  ? require('./items.js') : coffre.MinipixizObjets;
const N = (typeof module !== 'undefined' && module.exports)
  ? require('./nuit.js') : null;
const nuit = () => N || coffre.MinipixizNuit;

// LES LANGUES (/js/i18n.js). FPI18n est cherché à CHAQUE appel ; sans lui —
// sous Node, aux tests —, le français, gabarits remplis. Les tables d'ici
// (SECTION, FLASK_ACTION, LETTRES…) restent françaises ; on les lit au même
// rang dans la langue du joueur (minipixiz.inv.<TABLE>, T.table) au moment
// d'écrire — et un tirage au sort se fait toujours dans la table française.
function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}
T.n = function (cle, n, formes, p) {
  const I = racine.FPI18n;
  if (I && I.T && I.T.n) return I.T.n(cle, n, formes, p);
  const q = Object.assign({}, p, { n });
  return remplir(Math.abs(n) < 2 ? formes.one : formes.other, q);   // la règle française
};
function dans(table, fr, i) {
  const I = racine.FPI18n;
  const t = (I && I.T && I.T.table) ? I.T.table('minipixiz.inv.' + table, null) : null;
  let v = t, f = fr;
  for (const k of [].concat(i)) { v = (v === null || v === undefined) ? v : v[k]; f = f[k]; }
  return (v === null || v === undefined || typeof v !== typeof f) ? f : v;
}
// Le nom d'une caractéristique, dans la langue du joueur (faerie.js).
function nomCarac(c) {
  const F = coffre.MinipixizFee || (typeof module !== 'undefined' && module.exports ? require('./faerie.js') : null);
  if (!F || !F.NOM_CARAC || F.NOM_CARAC[c] === undefined) return undefined;
  return F.nomCarac ? F.nomCarac(c) : F.NOM_CARAC[c];
}

// Les constantes d'Inventory.mt, telles quelles.
const SCENE = 240;
const MARGIN_UP = 20;
const SLOT_SIZE = 32;
const INV_WIDTH = 154;
const INV_HEIGHT = 140;
const INV_SHAPE = [0, 2, 3, 4, 3];
const SECTION = ['voir les caractéristiques', 'voir les sortilèges',
  'voir l\'équipement', 'voir la santé'];
// L'infobulle du bouton qui tourne les volets : la même chose, avec sa
// majuscule — c'est un titre, pas une phrase.
const SECTION_BULLE = SECTION.map((t) => t.charAt(0).toUpperCase() + t.slice(1));
const VOLET_PARURES = 4;          // le cinquième, hors du jeu de 2006

/*
 * Lang.FLASK_ACTION — ce que fait la fée dans son bocal, selon son moral
 * (cinq humeurs, de la plus sombre à la plus gaie). it/Flask.getDesc en
 * tire une au hasard à chaque survol :
 *
 *     action = FLASK_ACTION[ floor( (moral − 0,1) / 4 ) ]
 *     « Noisette ( niv.3 ) » + action + « dans ce bocal. »
 *
 * Recopiées telles quelles des sources (Lang.mt), fautes de frappe comprises
 * — « poême », les guillemets doublés —, sauf les espaces manquantes au bout
 * de quatre phrases, qui collaient le mot suivant.
 */
const FLASK_ACTION = [
  ['pleure', 'pleure à chaudes larmes', 'gémit', 'déprime', 'dépérit',
    'se cogne la tête contre les parois', 'chante un air lugubre', 'est démoralisée',
    'gratte contre le bord', 'grave un nouveau trait sur les parois',
    'lit \'\'comment s\'évader d\'un bocal\'\''],
  ['s\'ennuie', 'n\'a pas le moral', 'parle toute seule', 'trouve le temps long',
    'se ronge les ongles', 'chante un air triste', 'vous regarde tristement',
    'se tourne les pouces', 'regarde ailleurs', 'fixe la paroi du bocal', 'tourne en rond',
    'bavarde avec la paroi..', 'parle avec son reflet'],
  ['vous attend', 'chante un air de musique', 'attend votre retour',
    'attend la prochaine aventure', 'joue aux cartes toute seule', 'vole tranquillement',
    'nettoie ses ailes', 's\'étire', 'dort', 'fait une bulle de chewing-gum',
    'installe son hamac', 'fait un pictionary toute seule', 'se brosse les dents',
    'se vernit les ongles', 'médite paisiblement'],
  ['fait des tourbillons', 'fait un château de cartes', 'agite ses ailes',
    'vous fait un clin d\'oeil', 'vole joyeusement', 'se coiffe', 'lit un roman',
    'se fait un collier de perles', 'a senti qu\'on la regardait',
    'se parfume à la violette', 'teste ses chapeaux', 'téléphone à Clochette',
    'sautille dans tous les sens', 'se fait un bain de pied aux bulles magiques'],
  ['fait du jokari', 'chante un air joyeux', 'joue du micro-banjo', 'rigole toute seule',
    'danse', 'écrit un poême', 'virevolte', 'fait des pompes', 'fait des loopings',
    'dessine sur un parchemin', 'fait des paillettes', 'grignote un chocapic',
    'joue à sa mini-frusion', 'fait des biscuits au chocolat'],
];
// La ligne « Prochain niveau » du tableau de bois s'efface passé ce niveau
// (affiché) : au-delà, c'est une surprise.
const NIVEAU_SURPRISE = 15;

// Le panneau de la fée et ses volets (initFaeriePanel / initFaerieIntMode).
const PANNEAU = { x: 200, y: 41 };
const BARRE = { x: 173, y: 97, pas: 14, point0: 9, pointPas: 6, points: 8 };
const SORT = { x: 175, y: 98, pas: 17, colonnes: 4, lignes: 5 };
const SAC_FEE = { x: 184, pas: 32, colonnes: 2 };
// Le volet des parures : la place libre sous la pastille de niveau.
const PARURES = { x: PANNEAU.x, y: 134, l: 64, h: 82 };
const SANTE = { coeurY: 92, coeurPas: 9, coeurEchelle: 60, cadranX: 200, cadranY: 137 };
// Le demi-cadran de mcManPower : la roue fait 71 pixels, une aiguille par côté.
const CADRAN = 35.5;
const MSG_Y = SCENE - 60;

// La rangée du bas (initExtraDisplay) : la clé, l'étoile, cinq diamants.
const EXTRA = { y: 168, cleX: 19, etoileX: 54, diamX: 85, diamPas: 15, diamants: 5 };
// Où chaque contenu se pose dans son alvéole, et à quelle taille. Ce sont les
// matrices de placement de `invSmallSlot`, lues telles quelles : la clé est un
// dessin de cent unités réduit à 14,8 %, l'étoile est à sa taille, le diamant
// à 72,9 %.
const DEDANS = {
  cle: { echelle: 14.825, dx: -2.2, dy: 0.45 },
  etoile: { echelle: 100, dx: -2.85, dy: -0.3 },
  diamant: { echelle: 72.897, dx: 0, dy: 0 },
};

// Les lettres des six barres. Le fichier les porte en texte STATIQUE (chars 622
// à 627, Berlin Sans FB Demi 10 px, rgb(73,116,186)), une par image du clip —
// et un texte statique n'est pas une forme : l'extracteur ne peut pas le sortir.
// On les redessine donc, à la place que donnent les matrices : le coin haut
// gauche de la lettre tombe à 2,45 px à gauche du repère de la barre, sa ligne
// de base 3,3 px en dessous.
const LETTRES = ['F', 'R', 'V', 'I', 'C', 'M'];
const LETTRE_COULEUR = 'rgb(73,116,186)';
// La lettre vit AU CENTRE du disque de la barre (le disque est à l'origine du
// dessin). On la centre sur sa propre boîte d'encre, mesurée à chaque rendu :
// un décalage fixe la mettait de travers selon la police que le navigateur
// a sous la main.
const LETTRE_X = 0;
const LETTRE_BASE = 3.3;              // repli, si le navigateur ne mesure pas l'encre
// Les points au-delà de huit : dorés, posés par-dessus les premiers.
const POINT_OR = 0xFFD040;
const POINT_OR_DX = 1.6, POINT_OR_DY = -1.8;
// La bille d'un sort qui ne tient qu'à un objet (voir le volet MAGIE) : dorée
// comme la reliure des grimoires, rose pour le parchemin. Une teinte de Flash
// (Mc.setColor), donc un décalage : la bille blanche prend la couleur, le
// symbole posé dessus reste lisible. Un sort appris garde sa bille d'origine.
const TEINTE_SORT = { grimoire: 0xFFC850, parchemin: 0xFFA8D8 };
// Ce que la phrase ajoute, selon les sources du sort (Fee.sortsConnus).
// Court : la phrase s'ajoute à la description du sort, dans un tableau de
// bois de trois lignes.
const ORIGINE_SORT = {
  naissance: 'connu de naissance',
  niveau: 'appris en montant de niveau',
  grimoire: 'grimoire du sac',
  parchemin: 'parchemin porté',
};
function origineEnClair(sources) {
  const l = (sources || []).map((s) => (ORIGINE_SORT[s] ? dans('ORIGINE_SORT', ORIGINE_SORT, s) : ORIGINE_SORT[s]))
    .filter(Boolean);
  // « appris en montant de niveau + grimoire du sac » : le grimoire fait
  // doublon, le jeter ne lui ôtera rien.
  return l.join(' + ');
}
// Les sorts du volet MAGIE : une bille par sort. Une fée sans `sortsConnus`
// (un appelant qui fabrique la sienne) garde l'affichage d'avant.
function sortsAffiches(fee) {
  if (fee && typeof fee.sortsConnus === 'function') return fee.sortsConnus();
  return ((fee && fee.sorts) || []).map((sid) => ({ sid, origine: 'niveau', sources: [] }));
}
// Le compteur de clés et d'étoiles : même fonte, deux fois plus haute, centrée
// dans une boîte qui déborde à droite de l'alvéole, et à peine opaque.
const COMPTE_COULEUR = 'rgba(67,100,175,.70)';
const COMPTE_X = 13;
const COMPTE_BASE = 4;
const FONTE = '"Berlin Sans FB Demi", "Trebuchet MS", Verdana, sans-serif';

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// FaerieSeed — les deux états qui retirent une fée du jeu : partie en mission
// ($mission désigne sa mission dans $mis), ou rangée dans un bocal ($pos est la
// case du sac où le bocal se trouve).
const enMission = (fs) => !!fs && fs.$mission !== null && fs.$mission !== undefined;
const enBocal = (fs) => !!fs && fs.$pos !== null && fs.$pos !== undefined;

// Item.getPic : quel dessin, et sur quelle image, pour un type donné.
function dessinObjet(type) {
  // Une parure (accessoires.js) n'entre jamais dans le sac ; elle se dessine
  // dans la bulle de la forêt et dans la garde-robe.
  const A = (typeof module !== 'undefined' && module.exports)
    ? require('./accessoires.js') : coffre.MinipixizAccessoires;
  if (A && A.estAccessoire(type)) {
    return A.info(type) ? { cle: 'itAccessoire', frame: Number(type) - A.PREMIER + 1 } : null;
  }
  const it = O.info(type);
  if (!it) return null;
  switch (it.famille) {
    case 'carac': return { cle: 'itCarac', frame: it.type + 1 };
    case 'pouvoir': return { cle: 'itPouvoir', frame: it.id + 1 };
    case 'globe': return { cle: 'itGlobe', frame: it.id + 1 };
    // it.Color.getPic teinte le sous-clip `col` de la couleur de la mèche.
    case 'coloration': return { cle: 'itColoration', frame: 1, parties: { col: it.couleur } };
    case 'potion': return { cle: 'itPotion', frame: it.id + 1 };
    case 'parchemin': return { cle: 'itParchemin', frame: it.sort + 1 };
    case 'grimoire': return { cle: 'itGrimoire', frame: it.sort + 1 };
    case 'bocal': return { cle: 'itBocal', frame: 1 };
    // Le sac et la clé n'entrent jamais dans une case du sac (l'un devient de
    // la place, l'autre monte le trousseau) — mais sur la GRILLE de la forêt,
    // ils doivent se voir : sans dessin, la bulle paraissait vide.
    case 'sac': return { cle: 'mSac', frame: (it.id || 0) + 1 };
    case 'cle': return { cle: 'invCle', frame: 1 };
    // L'aliment se lit à deux index : lequel, et quelle part il en reste.
    case 'aliment': return { cle: 'itAliment' + (it.taille + 1), frame: it.id + 1 };
    default: return null;
  }
}

/**
 * @param {object} o
 *   canvas       le canevas 240 × 240 de l'inventaire
 *   plateforme   la Plateforme, pour lire et écrire la fiche
 *   sprites      le manifeste des dessins
 *   surChangement appelé à chaque modification de la fiche
 *   surFermeture appelé quand le joueur referme
 */
class Inventaire {
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.plateforme = o.plateforme;
    this.sprites = o.sprites;
    this.surChangement = o.surChangement || null;
    this.surFermeture = o.surFermeture || null;
    this.garderobe = o.garderobe || null;   // accessoires.js — absente : quatre volets

    this.main = null;                 // l'objet tenu : {sac, case}
    this.feeCourante = 0;
    this.volet = 0;                   // faerieIntMode
    this.aConfirmer = null;           // la fée qu'on s'apprête à relâcher
    this.poubelleAConfirmer = false;  // « Tout jeter ? » posé, en attente du oui
    this.message = '';
    this.titre = '';
    this.zones = [];                  // les rectangles cliquables, refaits à chaque rendu
    this.dpr = 1;
    this.nettete = 1;               // pixels physiques par unité de scène (redimensionner)
    // Cm.withdraw écrivait ses adieux dans le courrier (Manager.addMsg).
    this.surCourrier = o.surCourrier || null;
    // Inventory.extraList — les objets ramassés en forêt SANS place au sac.
    // Tant qu'il en reste, la sortie est condamnée.
    this.extraList = null;
    this.extraIndex = 0;
    this.extraMax = 0;

    this.canvas.addEventListener('click', (ev) => this.clic(ev));
    /*
     * Le GLISSER — inv/Hand.mt et inv/Slot.take : au bureau, cliquer un objet
     * le prenait en main et la main suivait la souris ; pour un BOCAL, c'était
     * même le seul déplacement possible, l'échange de fée passant par
     * ESPACE+clic. Au doigt, pas de touche ESPACE : l'appui court reste le
     * geste de la fée (bocal() — « quand on clique dessus la fée va dedans »),
     * et c'est le GLISSER qui déplace, bocaux compris. Les autres objets
     * gardent en plus le porter-par-touches (main) qui existait déjà.
     */
    this.glisse = null;               // {sac, case, x, y, x0, y0, pris}
    this.clicApresGlisse = false;     // le navigateur émet un click après le lâcher
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (ev) => this.doigtPose(ev));
    this.canvas.addEventListener('pointermove', (ev) => this.doigtBouge(ev));
    this.canvas.addEventListener('pointerup', (ev) => this.doigtLeve(ev));
    this.canvas.addEventListener('pointercancel', () => {
      if (this.glisse && this.glisse.pris) this.rendreApresGlisse();
      this.glisse = null;
    });
    // Le coin de sortie s'allume au survol (mcButQuit image 2). L'écran ne se
    // redessine que quand l'état change — pas à chaque mouvement.
    this.surLeCoin = false;
    // La pastille de niveau a son INFOBULLE (Mc.makeHint : « niveau 3
    // (42.3%) »), et le portrait dit les goûts de la fée au survol
    // (Inventory.setFaerieFace : trgMsg sur facePanel.pic).
    this.surPastille = false;
    this.surPortrait = false;
    this.surVolet = false;            // le bouton des volets : son infobulle
    this.survol = null;               // inv.trgMsg : {cle, message, titre} de la case survolée
    this.souris = { x: 0, y: 0 };
    this.sourisDedans = false;
    // inv/Hand.mt — LA MAIN SUIT LA SOURIS. Prendre un objet au clic le
    // retire de sa case et le fait voler derrière le pointeur (moveHand :
    // un tiers du chemin par image), jusqu'au clic qui le pose. Au doigt,
    // pas de pointeur à suivre : la case reste marquée, et le glisser
    // (ci-dessous) fait le reste.
    this.mainPos = null;              // {x, y} de l'objet tenu, à la souris
    this.dernierPointeur = 'mouse';   // 'mouse' | 'touch' | 'pen' : le dernier appui
    /*
     * LE BOCAL QUI NE RÉPONDAIT PAS AU DOIGT. Après un toucher, le navigateur
     * émet ses événements souris « de compatibilité » : mousemove, mousedown,
     * mouseup, puis click. Le mousemove ci-dessous écrivait alors
     * `dernierPointeur = 'mouse'` juste avant le click. Chrome s'en remettait
     * puisque son click porte `pointerType: 'touch'` ; mais celui de Safari
     * (iPhone, iPad) est un simple MouseEvent, sans pointerType — et, depuis
     * iOS 26, un PointerEvent qui se dit `'mouse'` (mesuré sur 26.5). Le toucher
     * passait pour un clic de souris sans ESPACE, et PRENAIT le bocal en main
     * au lieu d'y faire entrer la fée — « impossible de faire entrer/sortir
     * une fée d'un bocal sur mobile ». Seuls pointerdown, pointerup et
     * pointermove disent vrai : eux seuls écrivent `dernierPointeur`. Après un
     * doigt, une souris n'est crue que si un pointermove l'annonce — la souris
     * émulée n'en a pas, si tard qu'elle arrive (0,7 s mesurées).
     */
    // inv/Slot.click — la fée entre et sort de son bocal TOUCHE ENFONCÉE
    // (ESPACE au bureau ; on accepte aussi Ctrl, le geste qu'on attend
    // aujourd'hui). Un clic simple prend le bocal en main, comme tout objet.
    // Au doigt, pas de touche : l'appui simple reste le geste de la fée.
    this.espace = false;
    window.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.code === 'Space') this.espace = true; });
    window.addEventListener('keyup', (ev) => { if (ev.key === ' ' || ev.code === 'Space') this.espace = false; });
    window.addEventListener('blur', () => { this.espace = false; });
    this.canvas.addEventListener('mousemove', (ev) => {
      // La souris émulée d'un toucher n'est pas un survol : sinon l'infobulle
      // de la case (prise AVANT le geste, et qui passe devant tout message)
      // restait affichée et cachait la réponse — « Noisette s'installe dans
      // le bocal » s'effaçait sous « Pour y loger votre fée, touchez-le » :
      // au doigt, on croyait que rien ne s'était passé.
      if (this.sourisEmulee()) return;
      const r = this.canvas.getBoundingClientRect();
      const x = (ev.clientX - r.left) / this.echelle;
      const y = (ev.clientY - r.top) / this.echelle;
      this.souris = { x, y };
      this.sourisDedans = true;
      const dessus = x > SCENE - 46 && y > SCENE - 46;
      const z = this.zoneSous(x, y);
      const pastille = !!(z && z.pastille !== undefined);
      const volet = z === 'volet' && !this.main;
      const portrait = z === 'portrait' && !this.main && !(this.glisse && this.glisse.pris);
      if (portrait && !this.surPortrait) this.montrerGouts();
      this.surPortrait = portrait;
      const survol = this.survolDe(z);
      const changeSurvol = (survol && survol.cle) !== (this.survol && this.survol.cle);
      if (changeSurvol) this.survol = survol;
      if (dessus !== this.surLeCoin || pastille || pastille !== this.surPastille
        || volet || volet !== this.surVolet || changeSurvol) {
        this.surLeCoin = dessus; this.surPastille = pastille; this.surVolet = volet; this.rendre();
      }
      if (this.main && !this.anime) this.animer();
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.surPortrait = false;
      this.sourisDedans = false;
      const avait = this.survol;
      this.survol = null;
      if (this.surLeCoin || this.surPastille || this.surVolet || avait) {
        this.surLeCoin = false; this.surPastille = false; this.surVolet = false; this.rendre();
      }
    });
    // L'IRIS (Manager.fadeSlot) : le sac s'ouvre dans l'étoile, comme les
    // autres lieux — et la boucle d'images qui la fait grandir sert aussi à
    // la main qui suit la souris.
    this.iris = null;
    this.anime = 0;
    this.tmod = 1;
    this.redimensionner();
    window.addEventListener('resize', () => { this.redimensionner(); this.rendre(); });
  }

  get carte() { return this.plateforme.carte; }

  redimensionner() {
    const parent = this.canvas.parentElement || document.body;
    const dispo = Math.min((parent.clientWidth || SCENE) / SCENE,
      (parent.clientHeight || SCENE) / SCENE);
    const entier = Math.floor(dispo);
    this.echelle = (entier >= 1 && entier / dispo >= 0.8) ? entier : dispo;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    // Les pixels PHYSIQUES de la surface affichee, pas seulement SCENE x dpr :
    // sur bureau (echelle 2-3) l'ancien tampon de 240 etait etire par le
    // navigateur — flou. Les caches de rendre() suivent via poserDensite.
    this.nettete = this.echelle * this.dpr;
    this.canvas.width = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.height = Math.max(1, Math.round(SCENE * this.nettete));
    this.canvas.style.width = (SCENE * this.echelle) + 'px';
    this.canvas.style.height = (SCENE * this.echelle) + 'px';
    const C = coffre.MinipixizClient;
    if (C && C.poserDensite) C.poserDensite(this.nettete);
  }

  // La fée regardée, vivante — avec tout ce qu'elle porte appliqué.
  fee() {
    const fs = (this.carte.$faerie || [])[this.feeCourante];
    return fs ? new coffre.MinipixizFee.Fee(fs, null, this.carte) : null;
  }

  // ── La grille du sac (Inventory.initSlot) ──
  grilleJoueur() {
    const bag = Math.max(0, Math.min(nombre(this.carte.$bag), INV_SHAPE.length - 1));
    const max = O.PLACES_SAC[bag];
    if (!max) return { max: 0, cases: [] };
    const xMax = INV_SHAPE[bag];
    const yMax = Math.ceil(max / xMax);
    const smx = (INV_WIDTH - xMax * SLOT_SIZE) * 0.5;
    const smy = MARGIN_UP + (INV_HEIGHT - yMax * SLOT_SIZE) * 0.5;
    const cases = [];
    let x = 0, y = 0;
    for (let i = 0; i < max; i++) {
      cases.push({ i, cx: smx + (x + 0.5) * SLOT_SIZE, cy: smy + (y + 0.5) * SLOT_SIZE });
      if (++x === xMax) { x = 0; y++; }
    }
    return { max, cases };
  }

  // Le sac de la fée, dans le volet « équipement ».
  grilleFee() {
    const fs = (this.carte.$faerie || [])[this.feeCourante];
    if (!fs) return { max: 0, cases: [] };
    const max = O.placesFee(fs);
    const by = 130 - Math.floor(max / 2) * 16;
    const cases = [];
    let x = 0, y = 0;
    for (let i = 0; i < max; i++) {
      cases.push({ i, cx: SAC_FEE.x + x * SAC_FEE.pas, cy: by + y * SAC_FEE.pas });
      if (++x === SAC_FEE.colonnes) { x = 0; y++; }
    }
    return { max, cases };
  }

  // ── La garde-robe (accessoires.js) ──
  // Le volet des parures n'existe que si l'on en possède une.
  voletSuivant() {
    const n = (this.garderobe && !this.garderobe.vide()) ? SECTION.length + 1 : SECTION.length;
    return (this.volet + 1) % n;
  }

  // Les mêmes alvéoles que le sac de la fée, une par parure trouvée. Le sac n'en
  // a jamais beaucoup ; une collection, si : la case rétrécit, et un rang en
  // prend trois quand deux ne suffisent plus, pour que tout tienne sous la
  // pastille de niveau. La dernière, seule sur son rang, se met au milieu.
  grilleParures() {
    const l = this.garderobe ? this.garderobe.liste() : [];
    let colonnes = SAC_FEE.colonnes, pas = 0;
    for (let c = SAC_FEE.colonnes; c <= 4; c++) {
      const p = Math.min(SAC_FEE.pas, PARURES.l / c, PARURES.h / Math.ceil(l.length / c));
      if (p > pas) { pas = p; colonnes = c; }
    }
    const rangs = Math.ceil(l.length / colonnes);
    return l.map((it, i) => {
      const rang = Math.floor(i / colonnes);
      const surLeRang = (rang === rangs - 1) ? l.length - rang * colonnes : colonnes;
      return { it, pas,
        cx: PARURES.x + ((i % colonnes) - (surLeRang - 1) / 2) * pas,
        cy: PARURES.y + (rang - (rangs - 1) / 2) * pas };
    });
  }

  // Une parure : son nom, ce qu'elle est, et sur quelle tête elle se trouve.
  survolParure(type) {
    const it = this.garderobe && coffre.MinipixizAccessoires.info(type);
    if (!it) return null;
    const qui = this.garderobe.porteuse(type);
    return {
      cle: 'parure:' + type + ':' + (qui ? qui.$name : ''),
      titre: T('minipixiz.inv.titre', '{nom} :', { nom: it.nom }),
      message: qui ? T('minipixiz.inv.parurePortee', '{desc} Accessoire porté par {nom}.', { desc: it.desc, nom: qui.$name })
        : it.desc,
    };
  }

  /**
   * Toucher une parure la met à la fée qu'on regarde, ou la lui retire. Une
   * autre la porte ? Elle la prête — sauf si elle est partie en mission avec.
   */
  toucherParure(type) {
    const g = this.garderobe;
    const it = g && coffre.MinipixizAccessoires.info(type);
    if (!it) return;
    const fs = (this.carte.$faerie || [])[this.feeCourante];
    if (!fs) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return; }
    if (enMission(fs)) { this.dire(this.descMission(fs)); return; }
    const p = { nom: fs.$name, objet: it.le };
    const qui = g.porteuse(type);
    if (qui === fs) {
      g.retirer(type);
      this.dire(T('minipixiz.inv.parureRetiree', '{nom} range {objet}.', p));
      return;
    }
    if (qui && enMission(qui)) {
      this.dire(T('minipixiz.inv.parureEnMission', '{nom} est en mission, avec {objet}.', { nom: qui.$name, objet: it.le }));
      return;
    }
    g.mettre(type, fs);
    this.dire(qui ? T('minipixiz.inv.parurePretee', '{autre} prête {objet} à {nom}.', Object.assign({ autre: qui.$name }, p))
      : T('minipixiz.inv.parureMise', '{nom} porte {objet}.', p));
  }

  // ── Le rendu ──
  rendre() {
    const C = coffre.MinipixizClient;
    const ctx = this.ctx, s = this.sprites;
    ctx.setTransform(this.nettete, 0, 0, this.nettete, 0, 0);
    ctx.clearRect(0, 0, SCENE, SCENE);
    this.zones = [];

    const poser = (cle, frame, taille, x, y, couleur, parties) => {
      if (!s[cle]) return;
      C.poserRendu(ctx, C.rendre(s[cle], frame, taille, couleur, parties), x, y);
    };

    // 1. Le dessin de l'ÉCRAN lui-même : le grand panneau clair. Ce n'est pas un
    //    décor attaché, c'est le clip « inventory » que Manager.genSlot pose, et
    //    sans lui tout l'inventaire flottait sur du noir.
    poser('invEcran', 1, 100, 0, 0);

    // 2. Les cases du sac du joueur, et ce qu'elles portent (DP_SLOT = 4).
    const g = this.grilleJoueur();
    const liste = O.contenu(this.carte.$inv, g.max);
    for (const c of g.cases) {
      this.caseAvecObjet(c.cx, c.cy, SLOT_SIZE, liste[c.i], 'joueur', c.i);
    }
    if (!g.max) {
      this.texte(T('minipixiz.inv.pasDeSac', 'Pas encore de sac'), INV_WIDTH / 2, MARGIN_UP + INV_HEIGHT / 2, '#6b5b3a', 10);
    }

    // 3. La rangée du bas : ce qu'on a rapporté du monde (DP_SLOT lui aussi).
    //    En mode « objets à ranger », les nouveaux venus prennent sa place —
    //    c'est le flNoExtraDisplay de Base.tryToClose, les deux rangées se
    //    marcheraient dessus.
    if (this.extraList) this.rendreARanger();
    else this.rendreExtra();

    // 4. Le volet de la fée, puis son panneau par-dessus (DP_SLOT2 = 6).
    const fee = this.fee();
    if (fee || this.volet === VOLET_PARURES) this.rendreVolet(fee);
    this.rendrePanneau(fee);

    // 5. Les lianes (invBg) : malgré son nom, le jeu les pose à DP_BG = 7, donc
    //    PAR-DESSUS les cases et le panneau. Elles retombent sur l'écran.
    poser('invFond', 1, 100, 0, 0);

    // 6. Le bandeau de message, le cadre, la poubelle.
    // Inventory.setMsg : ce qu'on survole passe devant, le temps du survol
    // (trgMsg : onRollOver pose, onRollOut efface) ; sinon le dernier mot dit ;
    // sinon, sur les volets des caractéristiques et des sortilèges, ce que la
    // fée apprendra à sa prochaine montée.
    const mot = (this.survol && !(this.glisse && this.glisse.pris)) ? this.survol
      : this.message ? { message: this.message, titre: this.titre, taille: this.messageTaille }
        : this.volet === VOLET_PARURES
          ? { message: T('minipixiz.inv.paruresAide', 'Touchez un accessoire pour le mettre ou le retirer.') }
          : this.prochainNiveau(fee);
    poser('invMessage', mot && mot.titre ? 2 : 1, 100, 0, MSG_Y);
    let lignesMot = 0;
    if (mot && mot.message) {
      lignesMot = this.texte(mot.message, SCENE / 2, MSG_Y + (mot.titre ? 25 : 22), '#2a2416', mot.taille || 9, 200);
      if (mot.titre) this.texte(mot.titre, SCENE / 2, MSG_Y + 10, '#6b3a1a', 10);
    }
    // La légende des billes, sous le mot par défaut du volet des sortilèges —
    // seulement si une bille est teintée : sans grimoire ni parchemin, toutes
    // sont blanches et il n'y a rien à expliquer.
    if (fee && this.volet === 1 && !this.message && !(this.survol && !(this.glisse && this.glisse.pris))) {
      this.legendeSorts(fee, MSG_Y + (mot && mot.titre ? 25 : 22) + lignesMot * 11 + 2);
    }
    poser('invDevant', 1, 100, 0, 0);
    if (this.extraList) this.rendreFlechesARanger();
    poser('invPoubelle', 1, 100, 0, SCENE);
    this.zoneRect('poubelle', 0, SCENE - 32, 24, 32);

    // 7. Le coin de sortie — Slot.initButQuit : mcButQuit posé en (mcw, mch),
    //    image 2 au survol, et le clic ramène à la clairière.
    poser('boutonQuitter', this.surLeCoin ? 2 : 1, 100, SCENE, SCENE);
    this.zoneRect('quitter', SCENE - 46, SCENE - 46, 46, 46);

    // 5. L'objet tenu. À la souris, il VOLE derrière le pointeur (inv/Hand.mt,
    //    DP_HAND, par-dessus tout), sa case laissée vide. Au doigt, il n'y a
    //    pas de pointeur à suivre : la case reste marquée.
    if (this.main) {
      if (this.mainSuitSouris()) {
        const d = dessinObjet(this.typeEnMain());
        if (d && s[d.cle] && this.mainPos) {
          C.poserRendu(ctx, C.rendre(s[d.cle], d.frame, SLOT_SIZE * 0.82, undefined, d.parties),
            this.mainPos.x, this.mainPos.y);
        }
      } else {
        const r = this.caseDeLaMain();
        if (r) {
          ctx.strokeStyle = '#ffd76a';
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x - 16, r.y - 16, 32, 32);
        }
      }
    }

    // Le bouton des volets dit où il mène (Mc.makeHint), au lieu de l'écrire
    // dans le tableau de bois.
    if (this.surVolet && fee && !(this.glisse && this.glisse.pris)) {
      const v = this.voletSuivant();
      this.infobulle(v === VOLET_PARURES ? T('minipixiz.inv.voirParures', 'Voir les accessoires')
        : dans('SECTION_BULLE', SECTION_BULLE, v));
    }

    // 7. L'infobulle de la pastille (mcHint : fond vert pâle à 80 %, Verdana
    //    10 vert sombre), posée en haut à gauche de la souris et gardée dans
    //    la scène, comme Hint.mt.
    if (this.surPastille && fee && !(this.glisse && this.glisse.pris)) {
      this.infobulle(this.libelleNiveau(fee));
    }

    // 6. Le GLISSER : l'objet suit le doigt (inv/Hand.mt suivait la souris), sa
    //    case d'origine reste marquée le temps du geste.
    if (this.glisse && this.glisse.pris) {
      const type = (this.glisse.sac === 'joueur' ? (this.carte.$inv || [])[this.glisse.case]
        : this.glisse.sac === 'extra' ? (this.extraList || [])[this.glisse.case]
          : (((this.carte.$faerie || [])[this.glisse.sac] || {}).$inv || [])[this.glisse.case]);
      const d = dessinObjet(type);
      const g = this.grillePour(this.glisse.sac);
      const org = g && g.cases.find((q) => q.i === this.glisse.case);
      if (org) {
        ctx.strokeStyle = 'rgba(255,215,106,.6)';
        ctx.lineWidth = 2;
        ctx.strokeRect(org.cx - 16, org.cy - 16, 32, 32);
      }
      if (d && s[d.cle]) {
        C.poserRendu(ctx, C.rendre(s[d.cle], d.frame, SLOT_SIZE * 0.9, undefined, d.parties),
          this.glisse.x, this.glisse.y);
      }
    }
  }

  /**
   * « ● grimoire du sac   ● parchemin porté » — une pastille de la teinte de
   * la bille, puis son sens, centrés dans le tableau de bois. Les billes
   * blanches (sorts appris) n'ont pas besoin d'y figurer : c'est la bille
   * telle que le jeu l'a toujours dessinée.
   */
  legendeSorts(fee, y) {
    const connus = sortsAffiches(fee);
    const vues = ['grimoire', 'parchemin'].filter((o) => connus.some((k) => k.origine === o));
    if (!vues.length) return false;
    const ctx = this.ctx;
    const mots = {
      grimoire: dans('ORIGINE_SORT', ORIGINE_SORT, 'grimoire'),
      parchemin: dans('ORIGINE_SORT', ORIGINE_SORT, 'parchemin'),
    };
    ctx.save();
    ctx.font = 'bold 8px Verdana, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const r = 3, ecart = 10;
    const largeurs = vues.map((o) => 2 * r + 3 + ctx.measureText(mots[o]).width);
    const total = largeurs.reduce((a, b) => a + b, 0) + ecart * (vues.length - 1);
    let x = SCENE / 2 - total / 2;
    const cy = y + 4;
    vues.forEach((o, i) => {
      const c = TEINTE_SORT[o];
      ctx.beginPath();
      ctx.arc(x + r, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#' + ('00000' + c.toString(16)).slice(-6);
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#6b3a1a';
      ctx.stroke();
      ctx.fillStyle = '#2a2416';
      ctx.fillText(mots[o], x + 2 * r + 3, cy + 0.5);
      x += largeurs[i] + ecart;
    });
    ctx.restore();
    return true;
  }

  /**
   * mcHint — l'infobulle du jeu : fond vert pâle à 80 %, Verdana 10 vert
   * sombre, posée en haut à gauche de la souris et gardée dans la scène.
   */
  infobulle(t) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '10px Verdana, Arial, sans-serif';
    const l = Math.ceil(ctx.measureText(t).width) + 8, h = 16;
    const bx = Math.max(0, Math.min(SCENE - l, this.souris.x - l));
    const by = Math.max(0, Math.min(SCENE - h, this.souris.y - h));
    ctx.fillStyle = 'rgba(189,240,199,0.9)';
    ctx.fillRect(bx, by, l, h);
    ctx.fillStyle = 'rgb(18,78,24)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, bx + 4, by + h / 2 + 0.5);
    ctx.restore();
  }

  /**
   * « Prochain niveau : … » — ce n'est pas dans le jeu, c'est une envie de
   * joueur : savoir ce que la prochaine montée réserve motive à la chercher.
   * La fiche le sait déjà (`$next`, préparé par setNextLevelUp : une
   * caractéristique, et un sort quand il en existe un à sa portée). Passé le
   * niveau 15, c'est une surprise — et c'est aussi plus honnête quand tout
   * est au plafond, où le tirage n'a plus grand sens.
   *
   * Seulement sur les volets des caractéristiques et des sortilèges : c'est
   * là qu'on se demande ce qui vient.
   */
  prochainNiveau(fee) {
    if (!fee || (this.volet !== 0 && this.volet !== 1)) return null;
    const fs = fee.fs;
    const titre = T('minipixiz.inv.prochainNiveau', 'Prochain niveau :');
    if (nombre(fs.$level) + 1 > NIVEAU_SURPRISE) return { titre, message: T('minipixiz.inv.surprise', 'surprise !') };
    const nx = Array.isArray(fs.$next) ? fs.$next : null;
    if (!nx) return null;
    const F = coffre.MinipixizFee;
    const c = Number(nx[0]);
    const carac = (Number.isInteger(c) && F && F.NOM_CARAC && F.NOM_CARAC[c])
      ? T('minipixiz.inv.plusUn', '+1 en {carac}', { carac: nomCarac(c) }) : null;
    let sort = null;
    if (nx[1] !== null && nx[1] !== undefined) {
      const S = coffre.MinipixizSorts;
      const sp = S && S.nouveauSort ? S.nouveauSort(nx[1], null) : null;
      sort = (sp && sp.nom && sp.nom()) || T('minipixiz.inv.nouveauSort', 'un nouveau sort');
    }
    const t = [carac, sort].filter(Boolean).join(T('minipixiz.inv.ou', ' ou '));
    return t ? { titre, message: t } : null;
  }

  /**
   * inv.trgMsg — ce que dit une case au SURVOL : le nom de l'objet et sa
   * description (It.getInfoMsg), et pour un bocal ce que fait sa locataire
   * (it/Flask.getDesc). Tiré une fois en entrant dans la case : la phrase ne
   * change pas à chaque pixel de souris.
   */
  survolDe(z) {
    if (this.main || (this.glisse && this.glisse.pris)) return null;
    if (z && z.parure !== undefined) return this.survolParure(z.parure);
    if (!z || z.sac === undefined) return null;
    const it = this.objetA(z.sac, z.case);
    if (!it) return null;
    const cle = z.sac + ':' + z.case;
    if (this.survol && this.survol.cle === cle) return this.survol;
    if (z.sac === 'joueur' && it.famille === 'bocal') {
      return { cle, titre: T('minipixiz.inv.bocalTitre', 'Bocal résidentiel :'), message: this.descBocal(z.case) };
    }
    return { cle, titre: T('minipixiz.inv.titre', '{nom} :', { nom: it.nom || '' }), message: it.desc || '' };
  }

  // it/Flask.getDesc — vide, en mission, ou habité.
  descBocal(index, alea) {
    const dedans = (this.carte.$faerie || []).find((f) => f && f.$pos === index);
    if (!dedans) {
      return T('minipixiz.inv.bocalVide', 'Il sert à abriter les fées. Pour y loger votre fée, cliquez dessus en appuyant sur Ctrl'
        + ' (ou la barre espace) ; au doigt, touchez-le simplement.');
    }
    if (enMission(dedans)) return this.descMission(dedans);
    // floor((moral − 0,1) / 4) : un moral à zéro donnait −1 dans le jeu (et une
    // phrase « undefined ») — on le garde dans la première humeur.
    const h = Math.max(0, Math.min(FLASK_ACTION.length - 1, Math.floor((nombre(dedans.$moral) - 0.1) / 4)));
    const l = FLASK_ACTION[h];
    const tirage = (alea || Math.random)();
    const j = Math.min(l.length - 1, Math.floor(tirage * l.length));
    return T('minipixiz.inv.dansCeBocal', '{nom} ( niv.{niveau} ) {action} dans ce bocal.', {
      nom: dedans.$name, niveau: nombre(dedans.$level) + 1, action: dans('FLASK_ACTION', FLASK_ACTION, [h, j]),
    });
  }

  // ── La main à la souris (inv/Hand.mt) ──
  mainSuitSouris() {
    return !!this.main && this.dernierPointeur === 'mouse' && this.sourisDedans;
  }
  typeEnMain() {
    if (!this.main) return null;
    const m = this.main;
    return m.sac === 'joueur' ? (this.carte.$inv || [])[m.case]
      : m.sac === 'extra' ? (this.extraList || [])[m.case]
        : (((this.carte.$faerie || [])[m.sac] || {}).$inv || [])[m.case];
  }

  /**
   * La boucle d'images de l'inventaire. Il ne se redessine d'ordinaire qu'aux
   * gestes ; elle ne tourne que le temps d'une transition (l'iris) ou tant
   * qu'un objet vole derrière la souris.
   */
  animer() {
    if (this.anime) return;
    let dernier = 0;
    const pas = (t) => {
      const dt = dernier ? Math.min(0.1, (t - dernier) / 1000) : 1 / 40;
      dernier = t;
      this.tmod = Math.max(0.25, dt * 40);
      // moveHand : un tiers du chemin par image (c = 0,3 × tmod).
      if (this.main && this.mainSuitSouris()) {
        if (!this.mainPos) this.mainPos = this.departDeLaMain();
        const c = Math.min(1, 0.3 * this.tmod);
        this.mainPos.x += (this.souris.x - this.mainPos.x) * c;
        this.mainPos.y += (this.souris.y - this.mainPos.y) * c;
      }
      this.rendre();
      if (this.iris && !this.iris.dessiner(this.ctx, this.tmod)) this.iris = null;
      const encore = this.iris || (this.main && this.mainSuitSouris()
        && this.mainPos && (Math.abs(this.souris.x - this.mainPos.x) > 0.3
          || Math.abs(this.souris.y - this.mainPos.y) > 0.3));
      this.anime = encore ? requestAnimationFrame(pas) : 0;
    };
    this.anime = requestAnimationFrame(pas);
  }
  departDeLaMain() {
    const r = this.caseDeLaMain();
    return r ? { x: r.x, y: r.y } : { x: this.souris.x, y: this.souris.y };
  }

  // Manager.fadeSlot : le sac s'ouvre dans l'étoile, depuis le point touché.
  irisDepuis(source, x, y) {
    const C = coffre.MinipixizClient;
    if (!source || !C || !C.Iris) return;
    this.iris = new C.Iris(source, x, y);
    this.animer();
  }

  grillePour(sac) {
    if (sac === 'joueur') return this.grilleJoueur();
    if (sac === 'extra') return null;
    return this.grilleFee();
  }

  caseDeLaMain() {
    if (!this.main) return null;
    if (this.main.sac === 'extra') {
      // L'alvéole n'est encadrée que si elle est encore à l'écran — la file a
      // pu défiler sous la main.
      const i = this.main.case - this.extraIndex;
      if (i < 0 || i >= this.extraMax) return null;
      return { x: INV_WIDTH * 0.5 + (i - (this.extraMax - 1) * 0.5) * SLOT_SIZE, y: 158 };
    }
    const g = this.main.sac === 'joueur' ? this.grilleJoueur() : this.grilleFee();
    const c = g.cases.find((q) => q.i === this.main.case);
    return c ? { x: c.cx, y: c.cy } : null;
  }

  // Une case, son objet, et sa zone cliquable.
  caseAvecObjet(cx, cy, taille, type, sac, index) {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    if (s.invCase) {
      const r = C.rendre(s.invCase, 1, taille);
      C.poserRendu(ctx, r, cx, cy);
    }
    // inv/Slot.take : prendre l'objet le RETIRE de sa case (removeItem) ; il
    // vole à la souris. Au doigt, il reste visible sous sa case marquée.
    const tenu = this.mainSuitSouris() && this.main.sac === sac && this.main.case === index;
    const d = tenu ? null : dessinObjet(type);
    if (d && s[d.cle]) {
      // Un objet occupe la case sans la remplir : le jeu le pose à l'échelle de
      // la case, comme n'importe quel dessin de cent unités.
      const r = C.rendre(s[d.cle], d.frame, taille * 0.82, undefined, d.parties);
      C.poserRendu(ctx, r, cx, cy);
    }
    // inv/Item.updatePic : un bocal habité montre SA locataire. Sans ce dessin,
    // rien ne dirait au joueur laquelle de ses fées Gromelin acceptera.
    if (sac === 'joueur' && type === O.IT_BOCAL && !tenu) {
      const dedans = (this.carte.$faerie || []).find((f) => f && f.$pos === index);
      if (dedans && enMission(dedans)) {
        // it/Flask.updatePic : partie en mission, la locataire cède la place à
        // l'icône (mcIconMission à 360 % dans le dessin de l'objet).
        if (s.iconeMission) {
          C.poserRendu(ctx, C.rendre(s.iconeMission, 1, taille * 0.82 * 3.6), cx, cy);
        }
      } else if (dedans && s.fee) {
        const a = new coffre.MinipixizFee.Fee(dedans, null, null).apparence();
        C.poserVif(ctx, this.dessinDeFee('fee', dedans), 1, {
          x: cx, y: cy + taille * 0.12, sx: 52, sy: 52,
          parties: C.partiesDeCorps(a.couleurs),
        });
      }
    }
    this.zoneRect({ sac, case: index }, cx - taille / 2, cy - taille / 2, taille, taille);
  }

  /**
   * Inventory.initExtraDisplay — la clé, l'étoile et les cinq diamants.
   *
   * Chaque alvéole existe toujours ; c'est son CONTENU qui s'efface quand on n'a
   * rien. Et sous la clé comme sous l'étoile s'affiche un compte, qui disparaît
   * lui aussi à zéro.
   */
  rendreExtra() {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    const c = this.carte;
    const alveole = (frame, x) => {
      if (s.invPetiteCase) C.poserRendu(ctx, C.rendre(s.invPetiteCase, frame, 100), x, EXTRA.y);
    };
    const dedans = (cle, frame, x, d) => {
      if (!s[cle]) return;
      C.poserRendu(ctx, C.rendre(s[cle], frame, d.echelle), x + d.dx, EXTRA.y + d.dy);
    };

    alveole(1, EXTRA.cleX);
    if (nombre(c.$key) > 0) {
      dedans('invCle', 1, EXTRA.cleX, DEDANS.cle);
      this.compte(String(nombre(c.$key)), EXTRA.cleX);
    }

    alveole(2, EXTRA.etoileX);
    if (nombre(c.$star) > 0) {
      dedans('invEtoile', 1, EXTRA.etoileX, DEDANS.etoile);
      this.compte(String(nombre(c.$star)), EXTRA.etoileX);
    }

    for (let i = 0; i < EXTRA.diamants; i++) {
      const x = EXTRA.diamX + i * EXTRA.diamPas;
      alveole(3, x);
      // `sub.gotoAndStop(1+i)` : le i-ième diamant a sa propre teinte.
      if (nombre(c.$diam) > i) dedans('invDiamant', i + 1, x, DEDANS.diamant);
    }
  }

  compte(t, x) {
    const ctx = this.ctx;
    ctx.font = 'bold 11px ' + FONTE;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COMPTE_COULEUR;
    ctx.fillText(t, x + COMPTE_X, EXTRA.y + COMPTE_BASE);
    ctx.textBaseline = 'top';
  }

  /**
   * Inventory.setExtraList — la rangée des objets ramassés sans place, à ranger
   * avant de repartir. Quatre alvéoles au plus, centrées sous la grille du sac
   * (y = 158), et une flèche de chaque côté quand la file dépasse.
   */
  setExtraList(list) {
    this.poubelleAConfirmer = false;
    this.extraList = (list && list.length) ? list.slice() : null;
    this.extraIndex = 0;
    this.extraMax = this.extraList ? Math.min(this.extraList.length, 4) : 0;
    if (this.extraList) {
      this.dire(T('minipixiz.inv.rangezAvantDePartir', 'Rangez vos nouveaux objets avant de partir!'),
        T('minipixiz.inv.sacPlein', 'Le sac était plein'));
    } else {
      this.rendre();
    }
  }

  // Reste-t-il des objets dans la rangée ? Tant que oui, la sortie est fermée.
  resteARanger() {
    return !!(this.extraList
      && this.extraList.some((v) => v !== null && v !== undefined));
  }

  rendreARanger() {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    const y = 158;                                     // setExtraList : _y = 158
    for (let i = 0; i < this.extraMax; i++) {
      const x = INV_WIDTH * 0.5 + (i - (this.extraMax - 1) * 0.5) * SLOT_SIZE;
      const type = this.extraList[this.extraIndex + i];
      if (s.invCase) C.poserRendu(ctx, C.rendre(s.invCase, 1, SLOT_SIZE), x, y);
      const d = (type === null || type === undefined) ? null : dessinObjet(type);
      if (d && s[d.cle]) {
        C.poserRendu(ctx, C.rendre(s[d.cle], d.frame, SLOT_SIZE * 0.82, undefined, d.parties), x, y);
      }
      this.zoneRect({ sac: 'extra', case: this.extraIndex + i },
        x - SLOT_SIZE / 2, y - SLOT_SIZE / 2, SLOT_SIZE, SLOT_SIZE);
    }
  }

  // initExtraArrowBut : à cinq pixels des alvéoles, l'aile gauche retournée
  // (mc._xscale = 100 × sens). Chacune ne se montre que si la file continue de
  // son côté (updateExtraList) — et elles vivent à DP_FRONT, PAR-DESSUS les
  // lianes : dessinées avec la rangée, elles disparaissaient dessous.
  rendreFlechesARanger() {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    const y = 158;
    const portee = 5 + (this.extraMax * 0.5) * SLOT_SIZE;
    for (const sens of [-1, 1]) {
      const visible = sens < 0 ? this.extraIndex > 0
        : this.extraIndex < this.extraList.length - this.extraMax;
      if (!visible || !s.flecheExtra) continue;
      const x = INV_WIDTH * 0.5 + portee * sens;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sens, 1);
      C.poserRendu(ctx, C.rendre(s.flecheExtra, 1, 100), 0, 0);
      ctx.restore();
      this.zoneRect({ extraDefile: sens }, x - 12, y - 14, 24, 28);
    }
  }

  /**
   * Les échanges avec la rangée du bas.
   *
   * Trois destinations possibles, comme dans le fichier : la rangée elle-même,
   * le sac du JOUEUR, et le sac d'une FÉE. `inv/Item.setCardPos` le dit en
   * trois branches — `faerie.fs.$inv[index]`, `inv.extraList[…]`,
   * `Cm.card.$inv[index]` —, et n'importe laquelle peut échanger avec n'importe
   * quelle autre.
   *
   * Le portage n'en avait câblé que deux : la rangée ne causait qu'avec le sac
   * du joueur. Au retour de forêt, un objet à ranger ne pouvait donc pas aller
   * DROIT sur la fée — il fallait le poser dans une case du sac, puis le
   * reprendre pour l'équiper, ce qui demande une case libre alors qu'on revient
   * justement les poches pleines. C'est le retour d'un joueur, et il avait
   * raison.
   *
   * Une pose sur une case occupée ÉCHANGE, comme setCardPos qui écrivait chaque
   * moitié.
   */
  deplacerExtra(de, vers) {
    const bag = Math.max(0, Math.min(nombre(this.carte.$bag), INV_SHAPE.length - 1));
    const places = O.PLACES_SAC[bag] || 0;
    const feeDe = (p) => ((this.carte.$faerie || [])[p.sac] || null);
    const dansSac = (p) => p.sac === 'joueur' && p.case >= 0 && p.case < places;
    const dansFee = (p) => {
      const fs = feeDe(p);
      return !!fs && p.case >= 0 && p.case < O.placesFee(fs);
    };
    const dansRang = (p) => p.sac === 'extra' && !!this.extraList
      && p.case >= 0 && p.case < this.extraList.length;
    const connu = (p) => dansSac(p) || dansFee(p) || dansRang(p);
    if (!connu(de) || !connu(vers)) return false;
    // Un échange qui ne touche pas la rangée n'est pas de son ressort : il
    // repasse par les règles du jeu (la locataire qui suit son bocal, les trous
    // qui se gardent). On ne doit pas court-circuiter ça ici.
    if (!dansRang(de) && !dansRang(vers)) return O.deplacer(this.carte, de, vers);
    if (!Array.isArray(this.carte.$inv)) this.carte.$inv = [];

    // UN BOCAL HABITÉ NE SORT PAS DU SAC DU JOUEUR : `$pos` est un index de CE
    // sac-là, et la locataire n'aurait plus d'adresse ailleurs (même règle que
    // `O.deplacer`, qui la refuse pour les mêmes raisons).
    const habite = (p) => {
      const v = p.sac === 'joueur' ? this.carte.$inv[p.case] : null;
      return v === O.IT_BOCAL
        && (this.carte.$faerie || []).some((f) => f && f.$pos === p.case);
    };
    if (habite(de) || habite(vers)) return false;

    const listeDe = (p) => {
      if (p.sac === 'extra') return this.extraList;
      if (p.sac === 'joueur') return this.carte.$inv;
      const fs = feeDe(p);
      fs.$inv = fs.$inv || [];
      return fs.$inv;
    };
    const a = listeDe(de), b = listeDe(vers);
    const x = (a[de.case] === undefined) ? null : a[de.case];
    const y = (b[vers.case] === undefined) ? null : b[vers.case];
    if (x === null && y === null) return false;
    b[vers.case] = x;
    a[de.case] = y;
    // Les trous se gardent dans les SACS (la rangée, elle, se vide case à case
    // et garde sa longueur).
    for (const p of [de, vers]) {
      if (p.sac === 'extra') continue;
      const l = listeDe(p);
      const n = p.sac === 'joueur' ? places : O.placesFee(feeDe(p));
      for (let i = 0; i < n; i++) if (l[i] === undefined) l[i] = null;
      l.length = n;
    }
    return true;
  }

  // Le dessin de cette fée, avec sa parure si elle en porte une.
  dessinDeFee(cle, fs) {
    const A = coffre.MinipixizAccessoires;
    return A ? A.dessinDe(this.sprites, cle, fs) : this.sprites[cle];
  }

  rendreVolet(fee) {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    switch (this.volet) {
      case 0: {                        // CARACS
        for (let i = 0; i < 6; i++) {
          const y = BARRE.y + i * BARRE.pas;
          if (s.invBarre) C.poserRendu(ctx, C.rendre(s.invBarre, i + 1, 100), BARRE.x, y);
          ctx.font = 'bold 10px ' + FONTE;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = LETTRE_COULEUR;
          const lettre = dans('LETTRES', LETTRES, i);
          const mes = ctx.measureText(lettre);
          const asc = mes.actualBoundingBoxAscent, desc = mes.actualBoundingBoxDescent;
          const base = (asc > 0) ? (asc - (desc || 0)) / 2 : LETTRE_BASE;
          ctx.fillText(lettre, BARRE.x + LETTRE_X, y + base);
          ctx.textBaseline = 'top';
          const val = nombre(fee.carac[i]);
          for (let p = 0; p < BARRE.points; p++) {
            if (!s.invPoint) break;
            C.poserRendu(ctx, C.rendre(s.invPoint, p < val ? 2 : 1, 100),
              BARRE.x + BARRE.point0 + p * BARRE.pointPas, y);
          }
          // AU-DELÀ DE HUIT. La barre n'a que huit cases, mais une fée qui
          // continue de monter après le plafond des sept passe à neuf, dix…
          // et la fiche n'en montrait rien. Les points suivants reviennent sur
          // la rangée, DORÉS et posés par-dessus les premiers : le neuvième
          // coiffe le premier, le dixième le deuxième… La page se remplit, et
          // chaque point doré se lit « celui-ci compte deux fois ».
          for (let p = BARRE.points; p < val && p < BARRE.points * 2; p++) {
            if (!s.invPoint) break;
            C.poserRendu(ctx, C.rendre(s.invPoint, 2, 100, POINT_OR),
              BARRE.x + BARRE.point0 + (p - BARRE.points) * BARRE.pointPas + POINT_OR_DX, y + POINT_OR_DY);
          }
        }
        break;
      }
      case 1: {                        // MAGIE
        // Un sort par bille, appris deux fois ou non (Fee.sortsConnus), et la
        // bille dit d'où il vient : blanche s'il est APPRIS — de naissance ou
        // au passage de niveau, il reste —, dorée s'il ne tient qu'à un
        // grimoire du sac, rose s'il ne tient qu'au parchemin qu'elle porte.
        // Les deux derniers s'en vont avec l'objet : c'est ce qu'on veut
        // savoir au moment de choisir entre un sort et un point.
        const connus = sortsAffiches(fee);
        let i = 0;
        for (let y = 0; y < SORT.lignes; y++) {
          for (let x = 0; x < SORT.colonnes; x++, i++) {
            const px = SORT.x + x * SORT.pas, py = SORT.y + y * SORT.pas;
            const k = connus[i];
            const t = k ? k.sid : null;
            const vide = (t === undefined || t === null);
            const teinte = vide ? undefined : TEINTE_SORT[k.origine];
            if (s.sortBille) C.poserRendu(ctx, C.rendre(s.sortBille, vide ? 2 : 1, 100, teinte), px, py);
            if (!vide && s.sortSymbole && s.sortSymbole.etats.some((e) => e.frame === t + 1)) {
              C.poserRendu(ctx, C.rendre(s.sortSymbole, t + 1, 100), px, py);
            }
            // Toucher un sort en dit le nom et l'effet (Spell.getDesc du
            // bureau, montré là-bas en infobulle) — et d'où il vient.
            if (!vide) this.zoneRect({ sort: t, sources: k.sources }, px - 9, py - 9, 18, 18);
          }
        }
        break;
      }
      case 2: {                        // ÉQUIPEMENT
        const g = this.grilleFee();
        const fs = (this.carte.$faerie || [])[this.feeCourante];
        const l = O.contenu(fs && fs.$inv, g.max);
        for (const c of g.cases) {
          this.caseAvecObjet(c.cx, c.cy, SLOT_SIZE, l[c.i], this.feeCourante, c.i);
        }
        break;
      }
      case 3: {                        // SANTÉ
        const max = fee.vieMax();
        for (let i = 0; i < max; i++) {
          if (!s.coeur) break;
          C.poserRendu(ctx, C.rendre(s.coeur, i < nombre(fee.fs.$life) ? 2 : 1, SANTE.coeurEchelle),
            SANTE.cadranX - 4 + (i - (max - 1) * 0.5) * SANTE.coeurPas, SANTE.coeurY);
        }
        // mcManPower : deux aiguilles, faim et moral, sur un demi-tour.
        if (s.invSante) {
          C.poserRendu(ctx, C.rendre(s.invSante, 1, 100, undefined, null, null, {
            'h0.h': 180 + (nombre(fee.fs.$hunger) / 20) * 180,
            'h1.h': 180 + (nombre(fee.fs.$moral) / 20) * 180,
          }), SANTE.cadranX, SANTE.cadranY);
        }
        // `Mc.makeHint( mc.h0, " faim " )` et `( mc.h1, " moral " )` : le SWF
        // nommait ses deux aiguilles au survol. Sur un téléphone il n'y a pas
        // de survol, et la jauge qui décide si la fée vient restait donc
        // indéchiffrable. On les nomme à la touche, chiffre à l'appui —
        // l'aiguille de gauche est la faim, celle de droite le moral, comme
        // dans le cadran d'origine.
        this.zoneRect('faim', SANTE.cadranX - CADRAN, SANTE.cadranY - CADRAN, CADRAN, CADRAN * 2);
        this.zoneRect('moral', SANTE.cadranX, SANTE.cadranY - CADRAN, CADRAN, CADRAN * 2);
        this.zoneRect('vie', SANTE.cadranX - 4 - (max * SANTE.coeurPas) * 0.5 - 6,
          SANTE.coeurY - 9, max * SANTE.coeurPas + 12, 18);
        break;
      }
      case VOLET_PARURES: {
        const fs = (this.carte.$faerie || [])[this.feeCourante];
        for (const c of this.grilleParures()) {
          const k = c.pas / SAC_FEE.pas;     // une case plus petite, quand il y en a beaucoup
          if (s.invCase) C.poserRendu(ctx, C.rendre(s.invCase, 1, SLOT_SIZE * k), c.cx, c.cy);
          const d = dessinObjet(c.it.type);
          const qui = this.garderobe.porteuse(c.it.type);
          ctx.save();
          // Sur la tête d'une autre : l'icône pâlit, elle n'est pas au placard.
          if (qui && qui !== fs) ctx.globalAlpha = 0.45;
          if (d && s[d.cle]) C.poserRendu(ctx, C.rendre(s[d.cle], d.frame, SLOT_SIZE * 0.82 * k), c.cx, c.cy);
          ctx.restore();
          if (qui && qui === fs) {
            ctx.strokeStyle = '#ffd76a';
            ctx.lineWidth = 2;
            ctx.strokeRect(c.cx - 14 * k, c.cy - 14 * k, 28 * k, 28 * k);
          }
          this.zoneRect({ parure: c.it.type }, c.cx - c.pas / 2, c.cy - c.pas / 2, c.pas, c.pas);
        }
        break;
      }
      default: break;
    }
  }

  rendrePanneau(fee) {
    const C = coffre.MinipixizClient, s = this.sprites, ctx = this.ctx;
    if (!s.invPanneau) return;
    const px = PANNEAU.x, py = PANNEAU.y;

    // `Mc.setPic(facePanel.pic, fi.skin)` fait DEUX choses : il envoie le clip du
    // portrait sur l'image du visage tiré — d'où une sortie du panneau par
    // visage —, et il teinte ses mèches, ce que `parties` applique ici. Le
    // médaillon est un disque, et c'est le masque du fichier qui le découpe.
    if (fee) {
      const a = fee.apparence();
      C.poserRendu(ctx, C.rendre(this.dessinDeFee('invPanneau', fee.fs), a.num + 1, 100, undefined,
        C.partiesDeFee(a.couleurs, 'pic.'), null), px, py);
    } else {
      // Sans fée, le médaillon reste vide : le panneau n'a plus que son cadre.
      C.poserRendu(ctx, C.rendre(s.invPanneau, 1, 100, undefined, null, '>pic'), px, py);
    }

    // La zone du portrait, POSÉE EN PREMIER : zoneSous() prend la dernière
    // posée, comme Flash prend le clip le plus haut, et ce carré de 58,8
    // déborde sur les deux boutons (swap est ancré en -23.4, 27.15, à cheval
    // sur son bord bas) comme sur la pastille de niveau. Posée après eux, elle
    // leur volait le clic : viser le bouton de gauche donnait à manger à la
    // fée (ses préférences) au lieu de tourner le volet. Dans le SWF, swapBut,
    // quitBut et level sont AU-DESSUS de pic.
    this.zoneRect('portrait', px - 29.4, py - 29.4, 58.8, 58.8);

    // Les deux boutons et la pastille de niveau, aux ancres que le fichier
    // donne. Le bouton de gauche montre le volet SUIVANT — c'est ce qu'on
    // obtiendra en le touchant —, celui de droite toujours l'image 6, la fée
    // qu'on relâche.
    const a = (s.invPanneau.ancrages) || {};
    const pose = (cle, frame, an) => {
      if (!s[cle] || !an) return;
      C.poserRendu(ctx, C.rendre(s[cle], frame, 100), px + an.x, py + an.y);
    };
    const suivant = this.voletSuivant();
    if (suivant === VOLET_PARURES) pose('boutonAccessoires', 1, a.swap);
    else pose('invBouton', suivant + 1, a.swap);
    if (fee) {
      pose('invBouton', 6, a.quit);
      pose('invNiveau', 1, a.level);
      // Le niveau, dans sa pastille (facePanel.level.field) : la police et le
      // bleu des lettres des caractéristiques. La progression vers le niveau
      // suivant n'est PAS écrite dessous — elle débordait sur la première
      // barre : comme au bureau, elle vit dans l'infobulle de la pastille
      // (et un toucher la dit dans le bandeau).
      if (a.level) {
        ctx.save();
        ctx.font = 'bold 12px ' + FONTE;
        ctx.fillStyle = LETTRE_COULEUR;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(nombre(fee.fs.$level) + 1), px + a.level.x, py + a.level.y + 0.5);
        ctx.restore();
        this.zoneRect({ pastille: 1 }, px + a.level.x - 10, py + a.level.y - 10, 20, 20);
      }
    }

    // Les zones des deux boutons, par-dessus celle du portrait (voir plus
    // haut) — sur le dessin de chacun.
    const zone = (quoi, an, r) => {
      if (an) this.zoneRect(quoi, px + an.x - r, py + an.y - r, r * 2, r * 2);
    };
    zone('volet', a.swap, 10);
    if (fee) zone('liberer', a.quit, 10);

    // Plusieurs fées : de quoi passer de l'une à l'autre.
    const l = this.carte.$faerie || [];
    if (l.length > 1) {
      for (let i = 0; i < l.length && i < 6; i++) {
        const bx = 150 + i * 15, by = 8;
        ctx.fillStyle = i === this.feeCourante ? '#ffd76a' : 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(bx, by, 5, 0, 6.28); ctx.fill();
        this.zoneRect({ fee: i }, bx - 7, by - 7, 14, 14);
      }
    }
  }

  texte(t, x, y, couleur, taille, largeurMax) {
    const ctx = this.ctx;
    ctx.font = 'bold ' + (taille || 10) + 'px Verdana, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = couleur;
    if (largeurMax && ctx.measureText(t).width > largeurMax) {
      // Le bandeau coupe au dernier espace qui tient — sur autant de lignes
      // qu'il faut (il n'en prenait que deux, et la seconde débordait).
      const lignes = [];
      let l = '';
      for (const m of t.split(' ')) {
        const essai = l ? l + ' ' + m : m;
        if (l && ctx.measureText(essai).width > largeurMax) { lignes.push(l); l = m; } else l = essai;
      }
      if (l) lignes.push(l);
      lignes.forEach((li, i) => ctx.fillText(li, x, y + i * ((taille || 10) + 2)));
      return lignes.length;
    }
    ctx.fillText(t, x, y);
    return 1;
  }

  zoneRect(quoi, x, y, l, h) { this.zones.push({ quoi, x, y, l, h }); }

  // ── Les gestes ──
  pointDe(ev) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / this.echelle, y: (ev.clientY - r.top) / this.echelle };
  }

  // La dernière zone posée est la plus haute : on cherche à l'envers.
  zoneSous(x, y) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (x >= z.x && x <= z.x + z.l && y >= z.y && y <= z.y + z.h) return z.quoi;
    }
    return null;
  }

  // Une souris émulée par le navigateur à la suite d'un toucher ?
  sourisEmulee() {
    return this.dernierPointeur !== 'mouse';
  }

  // pointerdown / pointerup : le type d'appui.
  noterAppui(ev) {
    const type = ev.pointerType || 'mouse';
    if (type !== 'mouse') this.survol = null;   // au doigt, pas de survol qui traîne
    this.dernierPointeur = type;
  }

  doigtPose(ev) {
    this.noterAppui(ev);
    this.clicApresGlisse = false;      // un nouvel appui : le click attendu ne viendra plus
    const p = this.pointDe(ev);
    const quoi = this.zoneSous(p.x, p.y);
    if (quoi && quoi.sac !== undefined && this.objetA(quoi.sac, quoi.case)) {
      this.glisse = {
        sac: quoi.sac, case: quoi.case, x: p.x, y: p.y, x0: p.x, y0: p.y, pris: false,
        pointeur: ev.pointerId, quand: Date.now(), loin: 0,
      };
    }
  }

  doigtBouge(ev) {
    if (ev.pointerType === 'mouse') this.dernierPointeur = 'mouse';
    if (!this.glisse) return;
    const p = this.pointDe(ev);
    this.glisse.x = p.x;
    this.glisse.y = p.y;
    this.glisse.loin = Math.max(this.glisse.loin || 0, Math.hypot(p.x - this.glisse.x0, p.y - this.glisse.y0));
    if (!this.glisse.pris) {
      const dx = p.x - this.glisse.x0, dy = p.y - this.glisse.y0;
      if (dx * dx + dy * dy < 36) return;              // moins de six pixels : un appui
      // inv/Slot.mt : tant qu'il reste des objets à ranger, un bocal HABITÉ ne
      // se déplace pas — le même verrou que pour l'échange à mains pleines.
      const it = this.objetA(this.glisse.sac, this.glisse.case);
      if (this.extraList && this.glisse.sac === 'joueur' && it && it.famille === 'bocal'
        && (this.carte.$faerie || []).some((f) => f && f.$pos === this.glisse.case)) {
        this.dire(T('minipixiz.inv.rangezAvantBocal', 'Rangez vos nouveaux objets avant de déplacer ce bocal.'));
        this.glisse = null;
        return;
      }
      this.glisse.pris = true;
      this.main = null;                                // le glisser remplace la main
      try { this.canvas.setPointerCapture(this.glisse.pointeur); } catch (e) { /* vieux navigateur */ }
    }
    this.rendre();
  }

  doigtLeve(ev) {
    if (ev && ev.pointerType) this.noterAppui(ev);
    const g = this.glisse;
    this.glisse = null;
    if (!g || !g.pris) return;                         // l'appui simple : le click suivra
    // Après un vrai glisser, le navigateur émet encore un click : à ignorer.
    this.clicApresGlisse = true;
    clearTimeout(this.finClicApresGlisse);
    this.finClicApresGlisse = setTimeout(() => { this.clicApresGlisse = false; }, 1000);
    const p = this.pointDe(ev);
    const quoi = this.zoneSous(p.x, p.y);
    // Un doigt qui tremble en touchant un bocal n'a rien déplacé : bref et resté
    // sur la case, c'est le geste de la fée, pas un glisser.
    const it = this.objetA(g.sac, g.case);
    if (this.dernierPointeur !== 'mouse' && g.sac === 'joueur' && it && it.famille === 'bocal'
      && quoi && quoi.sac === g.sac && quoi.case === g.case
      && g.loin < SLOT_SIZE / 2 && Date.now() - g.quand < 400) {
      this.bocal(g.case);
      return;
    }
    this.deposer(g, quoi);
  }

  // Là où le doigt lâche : une case (déplacer/échanger), la poubelle (jeter),
  // le portrait (donner à manger) — sinon l'objet reste où il était.
  deposer(g, quoi) {
    this.poubelleAConfirmer = false;
    const de = { sac: g.sac, case: g.case };
    if (quoi && quoi.sac !== undefined) {
      if (quoi.sac === de.sac && quoi.case === de.case) { this.rendre(); return; }
      const vers = { sac: quoi.sac, case: quoi.case };
      const bouge = (de.sac === 'extra' || vers.sac === 'extra')
        ? this.deplacerExtra(de, vers)
        : O.deplacer(this.carte, de, vers);
      if (!bouge) { this.dire(T('minipixiz.inv.impossible', 'Impossible de poser là.')); return; }
      if (this.extraList && !this.resteARanger()) {
        this.dire(T('minipixiz.inv.toutRange', 'Tout est rangé. Vous pouvez repartir.'));
      } else {
        this.dire('');
      }
      this.changer();
      return;
    }
    if (quoi === 'poubelle') { this.jeterDepuis(de); return; }
    if (quoi === 'portrait') { this.donnerDepuis(de); return; }
    this.rendre();
  }

  rendreApresGlisse() { this.rendre(); }

  clic(ev) {
    if (this.clicApresGlisse) { this.clicApresGlisse = false; return; }
    const p = this.pointDe(ev);
    // inv/Slot.click : `Key.isDown(Key.SPACE)` — à la souris, la fée n'entre
    // et ne sort du bocal que touche enfoncée ; un clic simple PREND le bocal
    // en main. Au doigt (et pour tout autre appel de toucher), l'appui reste
    // le geste de la fée.
    this.clicSimple = this.dernierPointeur === 'mouse'
      && !(ev.ctrlKey || ev.metaKey || this.espace);
    this.souris = p;
    const quoi = this.zoneSous(p.x, p.y);
    if (quoi !== null) this.agir(quoi);
    this.clicSimple = false;
  }

  agir(quoi) {
    // Un geste, quel qu'il soit, annule la libération qu'on venait d'annoncer
    // — et la poubelle qu'on s'apprêtait à vider.
    if (quoi !== 'liberer') this.aConfirmer = null;
    if (quoi !== 'poubelle') this.poubelleAConfirmer = false;
    if (quoi === 'volet') {
      // Le bouton fait tourner les volets, mais pas les mains pleines :
      // `if( me.hand == null )` dans initFaerieIntMode.
      if (this.main) { this.dire(T('minipixiz.inv.reposez', 'Reposez d\'abord ce que vous tenez.')); return; }
      this.volet = this.voletSuivant();
      // Où mène le bouton se lit dans son infobulle ; le tableau de bois,
      // lui, retrouve son mot par défaut (« Prochain niveau », s'il y a lieu).
      this.dire('');
      return;
    }
    if (quoi === 'faim' || quoi === 'moral' || quoi === 'vie') { this.direSante(quoi); return; }
    if (quoi === 'portrait') { this.donnerALaFee(); return; }
    if (quoi === 'liberer') { this.liberer(); return; }
    if (quoi === 'poubelle') { this.jeter(); return; }
    if (quoi === 'quitter') { this.fermer(); return; }
    // incExtraIndex — un cran par pression, et pas les mains pleines
    // (initExtraArrowBut : `if( me.hand == null )`).
    if (quoi && quoi.extraDefile !== undefined) {
      if (!this.main && this.extraList) {
        const bout = Math.max(0, this.extraList.length - this.extraMax);
        this.extraIndex = Math.max(0, Math.min(this.extraIndex + quoi.extraDefile, bout));
        this.rendre();
      }
      return;
    }
    // Le sort touché se présente : son nom, puis son effet (Spell.getDesc),
    // puis d'où il vient — la couleur de la bille le dit, la phrase l'explique.
    if (quoi && quoi.sort !== undefined) {
      const S = coffre.MinipixizSorts;
      const sort = S && S.nouveauSort ? S.nouveauSort(quoi.sort, null) : null;
      if (sort) {
        const d = sort.description();
        const o = origineEnClair(quoi.sources);
        const t = o ? d + ' (' + o + ')' : d;
        // Le tableau de bois tient trois lignes à 9 px : au-delà, un cran plus
        // petit, comme pour les goûts (montrerGouts).
        this.dire(t, T('minipixiz.inv.titre', '{nom} :', { nom: sort.nom() }), t.length > 120 ? 8 : 0);
      }
      return;
    }
    if (quoi && quoi.parure !== undefined) { this.toucherParure(quoi.parure); return; }
    // La pastille de niveau dit la progression, comme l'infobulle du bureau.
    if (quoi && quoi.pastille !== undefined) {
      const fee = this.fee();
      if (fee) this.dire(this.libelleNiveau(fee));
      return;
    }
    if (quoi && quoi.fee !== undefined) {
      this.feeCourante = quoi.fee;
      // Choisir une fée ici, c'est choisir la fée JOUÉE : la forêt lit
      // $current (Cm.getCurrentFaerie), pas l'affichage du sac. Sans cette
      // écriture, on regardait une fée et on en jouait une autre.
      //
      // Mais une fée EN BOCAL ou EN MISSION ne se prend pas du regard : dans
      // le jeu, la main passe par son bocal (inv/Slot.mt), et une fée partie
      // n'est pas là du tout. On la regarde, sans la choisir.
      const fs = (this.carte.$faerie || [])[quoi.fee];
      if (fs && !enMission(fs) && !enBocal(fs) && this.carte.$current !== quoi.fee) {
        this.carte.$current = quoi.fee;
        if (this.surChangement) this.surChangement();
      }
      this.main = null; this.dire(''); return;
    }
    if (quoi && quoi.sac !== undefined) { this.toucher(quoi.sac, quoi.case); return; }
  }

  objetA(sac, index) {
    const liste = sac === 'joueur' ? this.carte.$inv
      : sac === 'extra' ? this.extraList
        : ((this.carte.$faerie || [])[sac] || {}).$inv;
    return O.info(Array.isArray(liste) ? liste[index] : null);
  }

  /**
   * inv/Item.addFaerie — la fée entre dans son BOCAL.
   *
   * `$pos` est l'index de la case du sac où se trouve le bocal qui l'abrite.
   * C'est une notion de session : le serveur ne l'enregistre jamais (une fée
   * persistée « en bocal » apparaissait à la fois dedans et dehors, ce qui la
   * dupliquait). On la repose donc à chaque visite — comme le SWF.
   *
   * Et ce n'est pas un détail décoratif : Gromelin ne prend QUE les fées en
   * bocal. Sans ce geste, ses missions sont hors d'atteinte.
   */
  bocal(index) {
    const l = this.carte.$faerie || [];
    const dedans = l.find((f) => f && f.$pos === index);
    if (dedans) {
      // inv/Slot.mt : une fée EN MISSION ne sort pas de son bocal — c'est
      // it/Flask.getDesc qui répond à sa place, avec l'échéance.
      if (enMission(dedans)) {
        this.dire(this.descMission(dedans), dedans.$name);
        return true;
      }
      // L'ÉCHANGE de Slot.mt : la fée du bocal passe en main ($current), et
      // celle qu'on avait en main prend sa place dans le bocal. C'est ce
      // va-et-vient qui garantit qu'une fée n'est jamais « en main » ET « en
      // bocal » à la fois.
      const c = this.carte.$current;
      const courante = (c !== null && c !== undefined) ? l[nombre(c)] : null;
      dedans.$pos = null;
      this.carte.$current = l.indexOf(dedans);
      // inv/Slot.mt : `inv.updateCurrent()` — le panneau suit la fée qui vient
      // de sortir, il ne reste pas sur celle qu'on regardait avant.
      this.feeCourante = l.indexOf(dedans);
      let msg = T('minipixiz.inv.sortDuBocal', '{nom} sort de son bocal.', { nom: dedans.$name });
      if (courante && courante !== dedans && !enMission(courante) && !enBocal(courante)) {
        courante.$pos = index;
        msg = T('minipixiz.inv.echangeBocal', '{nom} sort du bocal, {autre} s\'y installe.',
          { nom: dedans.$name, autre: courante.$name });
      }
      this.dire(msg);
      this.changer();
      return true;
    }
    const fs = l[this.feeCourante];
    if (!fs) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return true; }
    if (enBocal(fs)) {
      this.dire(T('minipixiz.inv.dejaEnBocal', '{nom} est déjà dans un bocal.', { nom: fs.$name }));
      return true;
    }
    fs.$pos = index;
    // Slot.mt : entrer en bocal retire la main — Cm.card.$current = null. Sans
    // cette ligne, la fée serait en bocal ET en forêt à la fois : c'est le bug
    // de la fée en mission qui accompagne encore.
    if (this.carte.$current !== null && this.carte.$current !== undefined
      && nombre(this.carte.$current) === l.indexOf(fs)) {
      this.carte.$current = null;
    }
    this.dire(enMission(fs) ? this.descMission(fs)
      : T('minipixiz.inv.entreEnBocal', '{nom} s\'installe dans le bocal. Gromelin l\'acceptera.', { nom: fs.$name }));
    this.changer();
    return true;
  }

  // it/Flask.getDesc — le bocal d'une fée en mission parle à sa place :
  // « … Elle reviendra demain / après-demain / dans N jours. »
  descMission(fs) {
    const d = nombre(((this.carte.$mis || [])[fs.$mission] || {}).$d);
    const p = { nom: fs.$name, n: d };
    if (d === 1) return T('minipixiz.inv.enMissionDemain', '{nom} est actuellement en mission. Elle reviendra demain.', p);
    if (d === 2) return T('minipixiz.inv.enMissionApresDemain', '{nom} est actuellement en mission. Elle reviendra après-demain.', p);
    return T('minipixiz.inv.enMission', '{nom} est actuellement en mission. Elle reviendra dans {n} jours.', p);
  }

  toucher(sac, index) {
    const it = this.objetA(sac, index);
    // Un bocal du sac du JOUEUR se touche pour y mettre — ou en sortir — la fée
    // qu'on regarde. Les mains pleines, il redevient un objet ordinaire qu'on
    // peut déplacer.
    //
    // inv/Slot.mt, à la lettre : le verrou de fin de partie (« PAS DE MANIP DE
    // FEE EN FIN DE MATCH ») n'interdit que de DÉPLACER un bocal habité tant
    // qu'il reste des objets à ranger — l'échange de fée (ESPACE+clic au
    // bureau, l'appui simple ici) reste permis. Le portage bloquait TOUT, en
    // silence : la fée rangée « pour un test » pendant le rangement devenait
    // imprenable jusqu'à la prochaine visite du sac.
    if (!this.main && sac === 'joueur' && it && it.famille === 'bocal' && !this.clicSimple) {
      return this.bocal(index);
    }
    // Le bocal habité, en pleine partie de rangement, ne se déplace pas
    // (inv/Slot.click : « PAS DE MANIP DE FEE EN FIN DE MATCH »).
    if (!this.main && this.extraList && sac === 'joueur' && it && it.famille === 'bocal'
      && (this.carte.$faerie || []).some((f) => f && f.$pos === index)) {
      this.dire(T('minipixiz.inv.rangezAvantBocal', 'Rangez vos nouveaux objets avant de déplacer ce bocal.'));
      return;
    }
    if (this.extraList && this.main && sac === 'joueur' && it && it.famille === 'bocal'
      && (this.carte.$faerie || []).some((f) => f && f.$pos === index)) {
      this.dire(T('minipixiz.inv.rangezAvantBocal', 'Rangez vos nouveaux objets avant de déplacer ce bocal.'));
      return;
    }
    if (!this.main) {
      if (!it) { this.dire(''); return; }
      this.main = { sac, case: index };
      this.survol = null;
      // La main part de la case et file vers la souris (setHand : hand._x = it._x).
      const r = this.caseDeLaMain();
      this.mainPos = r ? { x: r.x, y: r.y } : null;
      this.dire(it.desc, it.nom);
      if (this.mainSuitSouris()) this.animer();
      return;
    }
    if (this.main.sac === sac && this.main.case === index) { this.main = null; this.dire(''); return; }
    // La rangée des objets à ranger n'est pas dans la fiche : ses échanges se
    // règlent ici (inv/Item.setCardPos écrivait dans extraList).
    if (this.main.sac === 'extra' || sac === 'extra') {
      const bouge = this.deplacerExtra(
        { sac: this.main.sac, case: this.main.case }, { sac, case: index });
      this.main = null;
      if (!bouge) { this.dire(T('minipixiz.inv.impossible', 'Impossible de poser là.')); return; }
      if (this.extraList && !this.resteARanger()) {
        this.dire(T('minipixiz.inv.toutRange', 'Tout est rangé. Vous pouvez repartir.'));
      } else {
        this.dire('');
      }
      this.changer();
      return;
    }
    const bouge = O.deplacer(this.carte,
      { sac: this.main.sac, case: this.main.case }, { sac, case: index });
    this.main = null;
    if (!bouge) { this.dire(T('minipixiz.inv.impossible', 'Impossible de poser là.')); return; }
    this.changer();
  }

  /**
   * Cm.withdraw — on rend sa liberté à la fée.
   *
   * Le jeu demande confirmation (`attachChoice`) avant : on ne relâche pas une
   * compagne de quinze niveaux d'un doigt qui glisse. Et à partir du niveau 15,
   * elle laisse une étoile en souvenir.
   */
  liberer() {
    const fs = (this.carte.$faerie || [])[this.feeCourante];
    if (!fs) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return; }
    if (this.aConfirmer !== this.feeCourante) {
      this.aConfirmer = this.feeCourante;
      this.dire(T('minipixiz.inv.libererConfirme', 'Touchez encore pour rendre sa liberté à {nom}.', { nom: fs.$name }),
        T('minipixiz.inv.etesVousSur', 'Êtes-vous sûr ?'));
      return;
    }
    this.aConfirmer = null;
    let msg = T('minipixiz.inv.liberee', '{nom} est repartie au pays des fées ! ', { nom: fs.$name });
    if (nombre(fs.$level) >= 15) {
      msg += T('minipixiz.inv.etoile', 'En souvenir de vos aventures, elle vous offre une étoile !');
      this.carte.$star = nombre(this.carte.$star) + 1;
    }
    // Une fée en bocal doit d'abord en sortir, sinon le bocal garderait un
    // occupant qui n'existe plus.
    fs.$pos = null;
    nuit().effacerFee(this.carte, fs);
    this.feeCourante = Math.max(0, Math.min(this.feeCourante,
      (this.carte.$faerie || []).length - 1));
    this.main = null;
    this.dire(msg);
    // Cm.withdraw finissait par Manager.addMsg : l'adieu se relit au courrier.
    if (this.surCourrier) this.surCourrier(msg);
    this.changer();
  }

  // Inventory.trash : ce qu'on jette ne revient pas — les objets en attente de
  // rangement aussi peuvent y passer, c'est même souvent le prix de la place.
  jeter() {
    if (!this.main) { this.toutJeter(); return; }
    this.poubelleAConfirmer = false;
    const src = this.main;
    this.main = null;
    this.jeterDepuis(src);
  }

  /*
   * TOUT À LA POUBELLE. Le retour d'une longue course, le sac plein : dix,
   * quinze objets à ranger, et la sortie condamnée tant qu'il en reste
   * (Inventory.update). Les jeter un à un, c'était autant d'allers-retours
   * jusqu'à la poubelle. Toucher la poubelle LES MAINS VIDES propose donc de
   * jeter toute la rangée ; la toucher une seconde fois confirme — la même
   * confirmation que pour rendre sa liberté à une fée (`attachChoice`, voir
   * liberer) : la question dans le tableau de bois, le geste répété pour dire
   * oui, n'importe quel autre geste pour dire non.
   *
   * Seule la rangée des objets à ranger y passe : ils ne sont encore à
   * personne. Le sac du joueur (ses grimoires, ses bocaux — habités ou non)
   * et ce que portent les fées ne se vident pas d'un geste ; pour eux, la
   * poubelle reste un objet à la fois.
   */
  toutJeter() {
    if (!this.resteARanger()) {
      this.poubelleAConfirmer = false;
      this.dire(T('minipixiz.inv.prenezUnObjet', 'Prenez un objet, puis touchez la poubelle.'));
      return;
    }
    const n = this.extraList.filter((v) => v !== null && v !== undefined).length;
    // n vaut au moins 1 (resteARanger) ; le pluriel est celui du jeu : « 1 objet ».
    if (!this.poubelleAConfirmer) {
      this.poubelleAConfirmer = true;
      this.dire(n > 1
        ? T('minipixiz.inv.jeterLes', 'Touchez encore la poubelle pour jeter les {n} objets à ranger.', { n })
        : T('minipixiz.inv.jeterLObjet', 'Touchez encore la poubelle pour jeter l\'objet à ranger.', { n }),
      T('minipixiz.inv.toutJeter', 'Tout jeter ?'));
      return;
    }
    this.poubelleAConfirmer = false;
    for (let i = 0; i < this.extraList.length; i++) this.extraList[i] = null;
    this.extraIndex = 0;
    this.dire(n > 1
      ? T('minipixiz.inv.jetes', '{n} objets jetés. Tout est rangé. Vous pouvez repartir.', { n })
      : T('minipixiz.inv.jete', '{n} objet jeté. Tout est rangé. Vous pouvez repartir.', { n }));
    this.changer();
  }

  jeterDepuis(src) {
    this.poubelleAConfirmer = false;
    const it = this.objetA(src.sac, src.case);
    // Un bocal HABITÉ ne part pas à la poubelle avec sa locataire dedans.
    if (src.sac === 'joueur' && it && it.famille === 'bocal') {
      const dedans = (this.carte.$faerie || []).find((f) => f && f.$pos === src.case);
      if (dedans) { this.dire(T('minipixiz.inv.sortezDAbord', 'Sortez d\'abord {nom} du bocal.', { nom: dedans.$name })); return; }
    }
    const liste = src.sac === 'joueur' ? this.carte.$inv
      : src.sac === 'extra' ? this.extraList
        : ((this.carte.$faerie || [])[src.sac] || {}).$inv;
    if (Array.isArray(liste)) liste[src.case] = null;
    if (this.extraList && !this.resteARanger()) {
      this.dire(T('minipixiz.inv.toutRange', 'Tout est rangé. Vous pouvez repartir.'));
    } else {
      this.dire(it ? T('minipixiz.inv.objetJete', '{nom} jeté.', { nom: it.nom }) : '');
    }
    this.changer();
  }

  // Inventory.giveItem : l'objet tenu est consommé sur la fée.
  donnerALaFee() {
    const fee = this.fee();
    if (!fee) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return; }
    if (!this.main) {
      // setFaerieFace : la regarder, c'est apprendre ce qu'elle aime — le jeu
      // met son nom en titre du bandeau et ses goûts en dessous, et rien
      // d'autre. (Son état — à bout de forces, sans moral — se lit dans le
      // volet santé, et au départ pour la forêt.)
      this.montrerGouts();
      return;
    }
    // Un aliment se donne en TROIS parts (it.taille). Reposer la main entre
    // chaque obligeait à retourner chercher l'aliment dans le sac deux fois de
    // plus pour finir la portion — trois allers-retours pour un seul repas. On
    // garde donc en main ce qui reste du même aliment ; la case vidée relâche
    // d'elle-même.
    const src = this.main;
    if (!this.donnerDepuis(src)) return;
    const reste = this.objetA(src.sac, src.case);
    if (!reste || !reste.flUse) this.main = null;
  }

  // Le repas lui-même, depuis n'importe quelle case — la main qui touche le
  // portrait, ou l'objet qu'on y fait GLISSER (Inventory.giveItem).
  donnerDepuis(src) {
    const fee = this.fee();
    if (!fee) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return false; }
    const it = this.objetA(src.sac, src.case);
    if (!it || !it.flUse) {
      this.dire(it ? T('minipixiz.inv.pasAManger', '{nom} ne se donne pas à manger.', { nom: it.nom })
        : T('minipixiz.inv.cetObjetPasAManger', 'Cet objet ne se donne pas à manger.'));
      return false;
    }
    const r = O.donner(this.carte,
      { sac: src.sac, case: src.case, extra: this.extraList }, fee);
    if (!r.ok) { this.dire(r.message); return false; }

    // La fée vit dans la fiche : ce que `donner` a changé doit y retourner.
    const fs = (this.carte.$faerie || [])[this.feeCourante];
    fs.$life = fee.fs.$life; fs.$mana = fee.fs.$mana;
    fs.$hunger = fee.fs.$hunger; fs.$moral = fee.fs.$moral;

    let msg;
    const nom = { nom: fee.fs.$name };
    if (r.effet.genre === 'repas') {
      msg = r.effet.moral > 0 ? T('minipixiz.inv.seRegale', '{nom} se régale !', nom)
        : r.effet.moral < 0 ? T('minipixiz.inv.sansEnthousiasme', '{nom} mange sans enthousiasme.', nom)
          : T('minipixiz.inv.mange', '{nom} mange.', nom);
    } else {
      // « 0 cœur », « 1 cœur », « 2 cœurs » : le pluriel du jeu, au-delà de un.
      msg = r.effet.gagne > 1
        ? T('minipixiz.inv.recupereCoeurs', '{nom} récupère {n} cœurs.', { nom: fee.fs.$name, n: r.effet.gagne })
        : T('minipixiz.inv.recupereCoeur', '{nom} récupère {n} cœur.', { nom: fee.fs.$name, n: r.effet.gagne });
    }
    if (r.pictos.length) msg += T('minipixiz.inv.album', ' Album : +{n} !', { n: r.pictos.length });
    this.dire(msg);
    this.changer();
    return true;
  }

  /**
   * Ce que dit une aiguille du cadran de santé, ou la rangée de cœurs.
   *
   * Les deux jauges ne se valent pas : la faim se remplit avec n'importe quoi,
   * le moral seulement avec ce qu'elle aime. Et c'est le moral qui décide si
   * elle vient en forêt (`isReadyForBattle`) — autant le dire là où on le lit.
   */
  direSante(quoi) {
    const fee = this.fee();
    if (!fee) { this.dire(T('minipixiz.inv.aucuneFee', 'Aucune fée ne vous accompagne encore.')); return; }
    const fs = fee.fs;
    if (quoi === 'vie') {
      // On dit par quoi les cœurs remontent, et de COMBIEN. La nuit les rend à
      // hauteur du ventre (Fee.vieDeLaNuit : `ceil(faim/20 × cœurs)`) — jamais
      // plus. Tant que la fée est jeune l'arrondi rend toujours tout ; passé
      // cinq ou six cœurs, un ventre à seize n'en rend plus que cinq, et le
      // joueur croit la régénération cassée. Autant l'annoncer là où il la
      // regarde. Seule une potion soigne sur-le-champ.
      const v = nombre(fs.$life);
      const max = fee.vieMax();
      let t = T('minipixiz.inv.vie', 'vie {v} / {max}', { v, max });
      if (v < max) {
        const nuit = fee.vieDeLaNuit();
        const p = { nuit, max, faim: nombre(fs.$hunger) };
        t += nuit < max
          ? T('minipixiz.inv.vieLaNuitTous', ' — la nuit les remonte à hauteur du ventre : {nuit} / {max}'
            + ' avec {faim} de faim (20 les rendrait tous)', p)
          : T('minipixiz.inv.vieLaNuit', ' — la nuit les remonte à hauteur du ventre : {nuit} / {max}'
            + ' avec {faim} de faim', p);
      }
      if (v <= 0) t += T('minipixiz.inv.potion', ' ; une potion la soigne tout de suite.');
      this.dire(t, fs.$name);
      return;
    }
    if (quoi === 'faim') {
      const f = nombre(fs.$hunger);
      this.dire(f < 10 ? T('minipixiz.inv.faimBasse', 'faim {f} / 20 — elle a faim, donnez-lui à manger.', { f })
        : T('minipixiz.inv.faim', 'faim {f} / 20', { f }), fs.$name);
      return;
    }
    const m = nombre(fs.$moral);
    this.dire(m > 0 ? T('minipixiz.inv.moral', 'moral {m} / 20', { m })
      : T('minipixiz.inv.moralZero', 'moral {m} / 20 — à zéro, elle ne vous suit plus. Seul un aliment'
        + ' qu\'elle aime le fait remonter.', { m }), fs.$name);
  }

  dire(message, titre, taille) {
    this.message = message || '';
    this.titre = titre || '';
    this.messageTaille = taille || 0;
    this.rendre();
  }

  // « niveau 3 (42.3 %) » — Inventory.mt:384, la progression vers le suivant.
  libelleNiveau(fee) {
    const prc = Math.min(99.9, Math.round((nombre(fee.fs.$exp) / fee.limiteExp()) * 1000) / 10);
    return T('minipixiz.inv.niveau', 'niveau {niveau} ({prc} %)', { niveau: nombre(fee.fs.$level) + 1, prc });
  }

  // Ce qu'elle aime, ce qu'elle déteste : en clair et en petit, au survol du
  // portrait comme au toucher.
  montrerGouts() {
    const fee = this.fee();
    if (!fee) return;
    const g = fee.goutsCourts ? fee.goutsCourts() : null;
    const t = g
      ? T('minipixiz.inv.gouts', 'Aime : {aime}  ·  Déteste : {deteste}', {
        aime: g.aime.length ? g.aime.join(', ') : T('minipixiz.inv.rienDeSpecial', 'rien de spécial'),
        deteste: g.deteste.length ? g.deteste.join(', ') : T('minipixiz.inv.rien', 'rien'),
      })
      : (fee.gouts() || T('minipixiz.inv.amenezUnAliment', 'Amenez un aliment ici pour la nourrir.'));
    this.dire(t, fee.fs.$name, 8);
  }

  changer() {
    this.rendre();
    if (this.surChangement) this.surChangement();
  }

  ouvrir() {
    this.poubelleAConfirmer = false;
    this.main = null;
    this.mainPos = null;
    this.glisse = null;
    this.survol = null;
    this.surVolet = false;
    // Inventory.mt s'ouvre sur la fée COURANTE (Cm.getCurrentFaerie lit
    // $faerie[$current]) — et sur PERSONNE quand la main est vide : $current
    // nul donne un médaillon vide, pas la première fée venue. Le portage
    // retombait sur la fée 0, et le joueur dont la compagne dormait au bocal
    // retrouvait « une ancienne fée niveau 12 présente comme fée active » —
    // qui « disparaissait » sitôt la vraie ressortie du bocal.
    const l = this.carte.$faerie || [];
    const c = this.carte.$current;
    this.feeCourante = (c !== null && c !== undefined
      && nombre(c) >= 0 && nombre(c) < l.length && l[nombre(c)]) ? nombre(c) : null;
    this.redimensionner();
    this.dire('');
  }

  fermer() {
    // Inventory.update : la porte est CONDAMNÉE tant que la rangée des objets
    // à ranger n'est pas vide — placés dans le sac, ou jetés à la poubelle.
    if (this.resteARanger()) {
      this.dire(T('minipixiz.inv.rangezAvantDePartir', 'Rangez vos nouveaux objets avant de partir!'));
      return;
    }
    if (this.extraList) this.setExtraList(null);
    if (this.surFermeture) this.surFermeture();
  }
}

const API = { Inventaire, dessinObjet, INV_SHAPE, SLOT_SIZE, INV_WIDTH, INV_HEIGHT,
  SECTION, PANNEAU, EXTRA, BARRE, LETTRES, FLASK_ACTION, SECTION_BULLE, NIVEAU_SURPRISE,
  TEINTE_SORT, ORIGINE_SORT, origineEnClair, sortsAffiches };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizInventaire = API;

})(typeof window !== 'undefined' ? window : globalThis);

/*
 * Minipixiz — le pont avec Frutiparc, et la réparation des fiches abîmées.
 *
 * Le serveur sait déjà lire la fiche de Minipixiz : extractGameItemsFromSlot en
 * tire les pictos de l'album (cent objets, cinquante-sept aliments, cinq
 * diamants), et computeConsecration le pourcentage. On écrit donc la fiche dans
 * le format d'origine (Card.mt) et tout suit.
 *
 * ── Pourquoi ce module est plus qu'un pont ──
 *
 * server.js porte SEPT fonctions de rattrapage écrites uniquement pour
 * Minipixiz : isMinipixizSlot0Corrupted, looksLikeMinipixizDefault,
 * padMinipixizSlot0, isMinipixizSlotHealthy, minipixizHasRichFaerie,
 * mergeFaerieByIdentity et parseMinipixizPipe. Elles compensent des dégâts que
 * Ruffle inflige au SWF :
 *
 *   • Array.toString() renvoie "" sur un tableau passé par le pont JSON, si
 *     bien que $item, $eat, $kill et $game partaient VIDES à la sauvegarde ;
 *   • le eval() de fromJSON renvoie null, la fiche chargée est perdue, le jeu
 *     repart sur formatFruticard() et écrase la vraie ;
 *   • les fées repassaient en {$level:N} nus, perdant nom, sorts et carac.
 *
 * Le portage natif supprime la CAUSE : plus de Ruffle, plus de pont JSON, plus
 * d'Array.toString(). Mais les fiches déjà abîmées, elles, sont en base. Ce
 * module les répare au chargement au lieu de propager le dégât — voir reparer().
 *
 * ── La règle qui protège tout le reste ──
 *
 * On ne sauvegarde JAMAIS sans avoir chargé, et jamais après une fiche
 * illisible. Une fiche neuve écrite par-dessus une vraie n'a pas d'erreur à
 * signaler : elle efface, simplement.
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

const VERSION = 1.2;                  // Cm.VERSION
const NB_ZONES = 5;                   // $stat.$game : forêt, bassin, château, arc-en-ciel, arbre
// $stat.$kill a lui aussi cinq cases, mais elles ne comptent PAS des zones :
// Imp.harm fait $kill[level]++ — un compteur par RANG d'impy (0 à 4).
const PAS_CHECKPOINT = 20;            // base/Forest.endGame : un relais tous les vingt niveaux

// Lang.checkpointName : les relais de la forêt, dans l'ordre. Le premier est
// toujours ouvert ; chacun se gagne en franchissant vingt niveaux depuis le
// précédent. Sept noms, donc sept relais — au-delà, le jeu d'origine n'avait
// plus rien à afficher.
const RELAIS = [
  'L’orée de la forêt',
  'La clairière sereine',
  'L’épaisse sommière',
  'Le cœur de la forêt',
  'L’antre sylvaine',
  'Le seuil empirique',
  'Le sentier oublié',
];

// Le nom d'un relais dans la langue du joueur (minipixiz.relais.<rang>) — et
// au-delà des sept, « Relais 8 ». FPI18n est cherché à CHAQUE appel ; sans lui
// (Node), le français.
function nomDuRelais(i) {
  const I = racine.FPI18n;
  const T = (cle, fr, p) => (I && I.T ? I.T(cle, fr, p)
    : String(fr).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m)));
  return RELAIS[i] ? T('minipixiz.relais.' + i, RELAIS[i]) : T('minipixiz.relais.n', 'Relais {n}', { n: i + 1 });
}

// Cs.bagLimit : combien de places l'inventaire offre selon le sac possédé.
// Sans sac — $bag à zéro — il n'y a AUCUNE place, et c'est voulu : Item.getRandomId
// ne fait alors tomber que des sacs. Le premier sac ouvre le jeu.
const PLACES_SAC = [0, 4, 6, 8, 9];
// L'arbre creux vérifié : trois secondes pour obtenir la graine du serveur, et
// une minute de nouveaux essais (toutes les cinq secondes) pour rendre la
// partie quand le serveur ne répond pas.
const DELAI_PARTIE = 3000;
const ENVOI_ESSAIS = 12;
const ENVOI_DELAI = 5000;
const IT_CLE = 31;                    // it/Key  — flGeneral : va au trousseau
const IT_SAC = 80;                    // it/Bag  — flGeneral : agrandit l'inventaire
const IT_FLASQUE = 30;
const PREMIER_ALIMENT = 300;

// Cm.formatFruticard, au champ près. C'est la forme que le serveur range et
// relit ; aucune traduction en route.
//
// $time part de MAINTENANT, et $s de l'heure qu'il est :
//
//     $t : Manager.date.getTime()
//     $s : int( Manager.date.getHours() * 60 * 60000 )
//
// Ce n'est pas de la décoration. Cm.updateTime calcule `et = maintenant - $t`
// et l'ajoute à $s ; avec $t à zéro, l'écart vaut cinquante-six ans, la boucle
// « tant que $s > un jour » tourne vingt mille fois et l'entretien du bassin,
// du vent, du donjon et de l'arc-en-ciel part en vrille. Et $s posé à l'heure
// réelle, c'est ce qui fait que la forêt est de nuit quand il fait nuit.
// `maintenant` est là pour les tests, qui ont besoin d'une fiche reproductible.
function carteNeuve(maintenant) {
  const d = new Date(maintenant === undefined ? Date.now() : maintenant);
  return {
    $time: { $t: d.getTime(), $d: 0, $s: Math.floor(d.getHours() * 60 * 60000) },
    $current: null,
    $vs: VERSION,
    $bag: 0,
    $wind: 0,
    $help: [],
    $key: 0,
    $star: 0,
    $diam: 0,
    $checkpoint: 0,
    $god: [false, false, false],
    $frog: false,
    $inv: [],
    $faerie: [],
    $pond: { $fs: null, $d: 0, $q: null },
    $dungeon: { $lvl: 0, $f: false, $day: 0, $loop: 0 },
    $rainbow: { $f: false, $day: null, $it: null },
    $mission: null,
    $mis: [],
    $stat: {
      $run: 0,
      $game: new Array(NB_ZONES).fill(0),
      $item: [],
      $eat: [],
      $kill: new Array(NB_ZONES).fill(0),
      $forestMax: 0,
      $treeMax: 0,
      $misNum: 0,
    },
  };
}

/*
 * LA FICHE DU MODE INVITÉ (/js/invite.js).
 *
 * Un visiteur sans compte, lancé depuis l'accueil, joue la VERSION COMPLÈTE.
 * Or tout Minipixiz se gagne en jouant, et surtout en REVENANT : la forêt
 * ouvre ses relais vingt niveaux par vingt niveaux, le bassin donne la fée,
 * les nuits bâtissent le donjon et font passer l'arc-en-ciel, Gromelin
 * affiche ses missions au matin (nuit.js). Un invité, qui ne revient pas — sa
 * fiche ne vit que dans la page —, ne verrait rien de tout cela. On lui pose
 * donc une fiche d'habitué, faite de ce que le jeu donne lui-même, et rien
 * de plus :
 *
 *   $bag 4, $key 9      le dernier sac (neuf places, PLACES_SAC) et le
 *                       trousseau plein (Cm.incKey le borne à neuf) : neuf
 *                       entrées au donjon, une clé chacune ;
 *   $checkpoint 6       les sept relais de la forêt (RELAIS), donc tous les
 *                       départs de 1 à 121 ; `$forestMax` les a atteints ;
 *   $stat.$run 6000     les niveaux courus : au-delà des 5 000 qu'il faut pour
 *                       bâtir la petite tour (Cm.upkeep), et des 1 000 sans
 *                       lesquels Gromelin n'a pas de mission ;
 *   $frog               Ornegon, que le deuxième donjon libère d'ordinaire ;
 *   $dungeon.$f         la petite tour (rang 0) debout dans la clairière ;
 *   $rainbow            un arc-en-ciel ce matin, et son lot — tiré comme la
 *                       nuit le tire (objetArcEnCiel) ;
 *   $pond               une lueur au fond du bassin : une seconde fée, née
 *                       comme celles des nuits (genererGraine, qualité 0) ;
 *   $faerie, $current 0 une fée EN MAIN, née au bassin (genererGraine) puis
 *                       montée au niveau 8 par les vraies montées de niveau
 *                       (Fee.monterNiveau) : quatre sorts tirés à sa portée
 *                       (Spell.getRandomId), et quatre points de carac — deux
 *                       de vie, un de mana, un d'intelligence —, pour qu'elle
 *                       tienne la forêt et s'offre ses sorts. Repue, pleine de
 *                       moral, ses cœurs et sa mana au plein ;
 *   $mission            les six offres de Gromelin (genererMissions), qui
 *                       d'ordinaire attendent une nuit.
 *
 * Rien qui ne soit à l'album ($stat.$item, les pictos), ni diamant, ni
 * étoile : ce sont des souvenirs, pas des portes. Et l'horloge est celle de
 * carteNeuve — maintenant —, si bien qu'aucune nuit ne passe d'ici la fin de
 * la visite.
 *
 * @param {number} [maintenant]  l'heure de la fiche (les tests la fixent)
 * @param {function} [alea]      le tirage, pour une fiche reproductible
 */
const FEE_INVITE_MONTEES = ['vie', 'sort', 'mana', 'sort', 'vie', 'sort', 'intelligence', 'sort'];

function carteInvite(maintenant, alea) {
  const sousNode = (typeof module !== 'undefined' && module.exports);
  const F = sousNode ? require('./faerie.js') : coffre.MinipixizFee;
  const N = sousNode ? require('./nuit.js') : coffre.MinipixizNuit;
  const tirer = alea || Math.random;
  const c = carteNeuve(maintenant);
  c.$bag = PLACES_SAC.length - 1;
  c.$key = 9;
  c.$checkpoint = RELAIS.length - 1;
  c.$stat.$forestMax = c.$checkpoint * PAS_CHECKPOINT + 1;     // cf. fusionner
  c.$stat.$run = 6000;
  c.$frog = true;
  c.$dungeon = { $lvl: 0, $f: true, $day: 0, $loop: 0 };
  c.$rainbow = { $f: true, $day: 0, $it: N.objetArcEnCiel(c, (n) => Math.floor(tirer() * n)) };
  c.$pond = { $fs: F.genererGraine(tirer), $d: 0, $q: 0 };

  const fs = F.genererGraine(tirer);
  for (const montee of FEE_INVITE_MONTEES) {
    const fi = new F.Fee(fs, tirer, c);
    fs.$exp = fi.limiteExp();
    if (montee === 'sort') {
      fi.monterNiveau(1);
    } else {
      // La caractéristique de la montée se tire au hasard (setNextLevelUp) ;
      // ici on la choisit, comme le joueur aurait choisi ses montées.
      fs.$next[0] = F.CARAC[montee === 'vie' ? 'VIE' : montee === 'mana' ? 'MANA' : 'INTELLIGENCE'];
      fi.monterNiveau(0);
    }
  }
  const fi = new F.Fee(fs, tirer, c);
  fs.$exp = 0;
  fs.$hunger = 20;
  fs.$moral = 20;
  fs.$life = fi.vieMax();
  fs.$mana = fi.manaMax();
  c.$faerie = [fs];
  c.$current = 0;

  N.genererMissions(c, tirer);
  return c;
}

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Un tableau de compteurs d'au moins `n` cases. $game et $kill en ont toujours
// cinq — c'est d'ailleurs à leur longueur que le serveur reconnaît une fiche
// abîmée (isMinipixizSlot0Corrupted).
function compteurs(v, n) {
  const a = new Array(n).fill(0);
  if (Array.isArray(v)) for (let i = 0; i < Math.max(n, v.length); i++) a[i] = nombre(v[i]);
  return a;
}

/**
 * Répare une fiche, et dit ce qu'elle avait.
 *
 * Ce n'est pas de la défense au hasard : ce sont les dégâts CONNUS, ceux que les
 * garde-fous de server.js décrivent. On les corrige à la source plutôt que de
 * les traîner.
 *
 *   fiche absente ou scalaire      → on repart d'une fiche neuve
 *   $game / $kill de moins de cinq → signature du dégât « tableau → chaîne vide »
 *   $item / $eat non tableaux      → le même, sur les listes de l'album
 *   sous-objets absents            → $pond, $dungeon, $rainbow, $time
 *
 * Ce qu'on ne comprend PAS est recopié tel quel : une fiche peut porter des
 * champs des modes non encore portés, et les perdre serait pire que le dégât.
 *
 * @returns {{carte: object, reparations: string[]}}
 */
function reparer(brut) {
  const reparations = [];
  const neuve = carteNeuve();
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) {
    return {
      carte: neuve,
      reparations: (brut === undefined || brut === null) ? [] : ['fiche illisible'],
    };
  }
  // On part de ce qui existe : tout champ inconnu survit.
  const c = Object.assign({}, brut);

  for (const [cle, defaut] of Object.entries(neuve)) {
    // $current et $mission valent null par nature : leur absence n'est pas un
    // dégât, et les remplacer effacerait un choix du joueur.
    if (cle === '$current' || cle === '$mission') continue;
    if (c[cle] === undefined || c[cle] === null) {
      c[cle] = defaut;
      reparations.push(cle + ' absent');
    }
  }
  if (c.$current === undefined) c.$current = null;
  if (c.$mission === undefined) c.$mission = null;

  // Les tableaux, là où le dégât frappe.
  for (const cle of ['$help', '$inv', '$faerie', '$mis', '$god']) {
    if (!Array.isArray(c[cle])) {
      c[cle] = neuve[cle].slice();
      reparations.push(cle + ' n\'était pas un tableau');
    }
  }

  // Les sous-objets : on complète sans écraser.
  for (const cle of ['$time', '$pond', '$dungeon', '$rainbow']) {
    if (!c[cle] || typeof c[cle] !== 'object' || Array.isArray(c[cle])) {
      c[cle] = Object.assign({}, neuve[cle]);
      reparations.push(cle + ' reconstruit');
    } else {
      c[cle] = Object.assign({}, neuve[cle], c[cle]);
    }
  }

  // Une horloge à zéro n'est pas une horloge neuve : c'est une horloge de 1970,
  // et Cm.updateTime lui ferait rattraper cinquante-six ans d'entretien d'un
  // coup. On la remet à l'heure sans toucher au compteur de jours acquis.
  if (!(nombre(c.$time.$t) > 0)) {
    c.$time.$t = neuve.$time.$t;
    c.$time.$s = nombre(c.$time.$s) || neuve.$time.$s;
    reparations.push('$time.$t remis à l\'heure');
  }

  // $stat : le cœur de l'album, et la cible principale des dégâts.
  if (!c.$stat || typeof c.$stat !== 'object' || Array.isArray(c.$stat)) {
    c.$stat = neuve.$stat;
    reparations.push('$stat reconstruit');
  } else {
    const s = Object.assign({}, c.$stat);
    // $game et $kill ont TOUJOURS cinq cases : moins, c'est le dégât signé.
    for (const cle of ['$game', '$kill']) {
      if (!Array.isArray(s[cle]) || s[cle].length < NB_ZONES) {
        if (s[cle] !== undefined) reparations.push('$stat.' + cle + ' tronqué');
        s[cle] = compteurs(s[cle], NB_ZONES);
      } else {
        s[cle] = s[cle].map(nombre);
      }
    }
    for (const cle of ['$item', '$eat']) {
      if (!Array.isArray(s[cle])) {
        if (s[cle] !== undefined) reparations.push('$stat.' + cle + ' perdu');
        s[cle] = [];
      }
    }
    for (const cle of ['$run', '$forestMax', '$treeMax', '$misNum']) s[cle] = nombre(s[cle]);
    c.$stat = s;
  }

  for (const cle of ['$bag', '$key', '$star', '$diam', '$checkpoint']) c[cle] = nombre(c[cle]);
  if (!Number(c.$vs)) c.$vs = VERSION;
  return { carte: c, reparations };
}

/**
 * Le cinquième diamant des fiches d'AVANT le correctif.
 *
 * Ce n'est pas un dégât — `reparer` n'y touche donc pas —, c'est la trace du
 * défaut d'origine : Cm.winDungeon ne donnait jamais le diamant du rang 4 et
 * laissait $diam à quatre au bout d'un tour complet (voir Donjon.gagnerLeDonjon
 * dans lieux.js). Une boucle faite ($loop > 0) avec moins de cinq diamants,
 * c'est donc un joueur qui a vaincu le cinquième donjon sans rien en rapporter :
 * on lui rend l'alvéole qui manque. Le serveur garde le plus grand $diam, et
 * dérive de toute façon les cinq pictos de la boucle faite.
 *
 * @returns {boolean} vrai si la fiche a changé
 */
function rendreLeCinquiemeDiamant(c) {
  if (!c || !c.$dungeon) return false;
  if (!(nombre(c.$dungeon.$loop) > 0) || nombre(c.$diam) >= 5) return false;
  c.$diam = 5;
  return true;
}

// La fiche porte-t-elle une vraie progression ? Même règle que
// isMinipixizSlotHealthy côté serveur — on la relit pour savoir si une
// sauvegarde risquerait d'écraser quelque chose.
function porteUneProgression(c) {
  if (!c) return false;
  const s = c.$stat || {};
  if (nombre(s.$run) > 0) return true;
  if (Array.isArray(s.$item) && s.$item.some((v) => v)) return true;
  if (Array.isArray(s.$eat) && s.$eat.some((v) => nombre(v) > 0)) return true;
  if (Array.isArray(c.$faerie) && c.$faerie.length > 0) return true;
  if (nombre(c.$diam) > 0 || nombre(c.$star) > 0 || nombre(c.$key) > 0) return true;
  if (c.$dungeon && nombre(c.$dungeon.$lvl) > 0) return true;
  return false;
}

// /api/loadFrutiSlots répond en LoadVars — le format de Flash, pas du JSON.
function lireLoadVars(texte, slot) {
  const cible = 'slot' + (slot === undefined ? '0' : slot);
  for (const morceau of String(texte).split('&')) {
    const eq = morceau.indexOf('=');
    if (eq < 0) continue;
    if (morceau.slice(0, eq) !== cible) continue;
    try { return decodeURIComponent(morceau.slice(eq + 1).replace(/\+/g, ' ')); } catch (e) { return null; }
  }
  return null;
}

/**
 * Ce que le joueur porte, pour le tirage des objets (Item.scanInventory).
 * Le compte des flasques additionne l'inventaire du joueur ET celui de chaque
 * fée : c'est ce total qui rend la flasque suivante plus rare (cube du compte).
 */
function fiche(carte, parures) {
  let flasques = 0;
  const compter = (l) => {
    if (!Array.isArray(l)) return;
    for (const v of l) if (nombre(v) === IT_FLASQUE) flasques++;
  };
  compter(carte && carte.$inv);
  for (const f of ((carte && carte.$faerie) || [])) if (f) compter(f.$inv);
  const f = { sac: nombre(carte && carte.$bag), flasques };
  // Ce qu'il reste à trouver pour parer ses fées (accessoires.js) — en forêt
  // seulement ; sans rien à trouver, la fiche est celle de toujours.
  if (parures && parures.length) f.parures = parures;
  return f;
}

/**
 * Cm.getCurrentFaerie — la fée que le joueur EMMÈNE, `$faerie[$current]`.
 *
 * C'est la notion que le jeu appelle « une fée en liberté » : sortie de son
 * bocal, elle suit le joueur partout. Trois écrans en dépendent — la forêt
 * (Aventure.initFaerie), Ornegon (Menu : « ne peut communiquer qu'avec les
 * fées ») et le bassin (« on ne plonge pas avec une fée en liberté »). Ils
 * doivent tous lire la MÊME chose, sans quoi l'un s'ouvre quand l'autre se
 * ferme.
 *
 * Une fée EN MISSION ou EN BOCAL ne compte pas : son bocal montre l'icône de
 * mission et refuse de s'ouvrir (inv/Slot.mt), et entrer en bocal retire la
 * main ($current = null).
 *
 * Le repli sur la première fée libre ne sert qu'aux fiches d'AVANT `$current` :
 * sans lui, ces comptes-là partiraient sans fée alors qu'ils en ont une. Il ne
 * se déclenche donc que si RIEN dans la fiche ne dit que le joueur a
 * délibérément les mains vides — c'est-à-dire tant qu'aucune fée ne dort en
 * bocal.
 *
 * @returns {object|null} la GRAINE de la fée portée, ou null
 */
function feeEnMain(carte) {
  const l = (carte && carte.$faerie) || [];
  const i = carte && carte.$current;
  const enMission = (fs) => fs.$mission !== null && fs.$mission !== undefined;
  const enBocal = (fs) => fs.$pos !== null && fs.$pos !== undefined;
  let fs = (i !== null && i !== undefined && l[i]) ? l[i] : null;
  if (fs && (enMission(fs) || enBocal(fs))) fs = null;
  if (!fs && !l.some((f) => f && enBocal(f))) {
    for (const f of l) if (f && !enMission(f)) { fs = f; break; }
  }
  return fs || null;
}

/**
 * Ramasser un objet, exactement comme Base.grab(type).
 *
 * Trois choses arrivent, dans cet ordre, et il ne faut en oublier aucune :
 *
 *   1. Cm.getItem — l'album. Sauf la clé du donjon (31) et les aliments (300+),
 *      qui ne s'y montrent pas ; c'est de là que viennent les pictos.
 *   2. les objets `flGeneral` ne vont PAS dans l'inventaire mais agissent
 *      aussitôt : la clé monte le trousseau (Cm.incKey, borné à neuf), le sac
 *      remplace le précédent (Cm.getNewBag).
 *   3. tout le reste cherche la première place LIBRE de l'inventaire, dans la
 *      limite du sac. Plus de place, l'objet est perdu — le jeu l'écrit
 *      lui-même, et sans sac il n'y a aucune place du tout.
 *
 * @returns {string} 'album' | 'cle' | 'sac' | 'inventaire' | 'perdu'
 */
function ramasser(c, type) {
  const n = nombre(type);
  if (n !== IT_CLE && n < PREMIER_ALIMENT && c.$stat.$item[n] !== true) c.$stat.$item[n] = true;

  if (n === IT_CLE) {                              // it/Key.grab → Cm.incKey(1)
    c.$key = Math.max(0, Math.min(nombre(c.$key) + 1, 9));
    return 'cle';
  }
  if (n >= IT_SAC && n < IT_SAC + PLACES_SAC.length) {   // it/Bag.grab → Cm.getNewBag(id+1)
    c.$bag = n - IT_SAC + 1;
    return 'sac';
  }

  const places = PLACES_SAC[Math.max(0, Math.min(nombre(c.$bag), PLACES_SAC.length - 1))];
  if (!Array.isArray(c.$inv)) c.$inv = [];
  for (let i = 0; i < places; i++) {
    if (c.$inv[i] === undefined || c.$inv[i] === null) { c.$inv[i] = n; return 'inventaire'; }
  }
  return 'perdu';
}

/**
 * Ce qu'une course en forêt ajoute à la fiche.
 *
 * Une course est une SUITE de niveaux : on gagne, on passe au suivant, jusqu'à
 * la défaite ou au relais. C'est elle que l'on solde, comme base/Forest.endGame.
 *
 *   niveaux    les niveaux FRANCHIS ($stat.$run += (n+1)² chacun)
 *   dernier    le niveau atteint ($stat.$forestMax, relais)
 *   entree     vrai si c'est une nouvelle entrée en forêt ($stat.$game[0]++)
 *
 * ── Les objets ? Déjà sur la fiche ──
 *
 * Base.grab agit à l'INSTANT du ramassage : l'album, le trousseau, le sac,
 * l'inventaire — tout est écrit quand l'objet se dégage, pas en fin de course.
 * C'est ce qui fait que le sac du niveau 3 change le tirage du niveau 4, et
 * que l'inventaire ouvert en pleine course dit la vérité. La fusion n'ajoute
 * donc que ce que endGame ajoute ; `run.objets` n'est qu'une trace.
 *
 * ── Le carré, et son décalage d'un ──
 *
 * base/Forest.setWin fait `level += 1` AVANT d'appeler endGame, qui fait
 * `$stat.$run += int(Math.pow(level,2))`. Terminer le niveau n rapporte donc
 * (n+1)², et non n². Ça n'est pas un détail : le tout premier niveau, numéroté
 * zéro, ne rapporterait rien du tout — et $run est ce qui ouvre le donjon
 * ($run > 1000) et les fées ($run > (lvl+1)²×5000).
 */
function fusionner(carte, run) {
  const c = JSON.parse(JSON.stringify(carte));
  run = run || {};
  const s = c.$stat;

  if (run.entree) s.$game[0] = nombre(s.$game[0]) + 1;

  for (const n of (run.niveaux || [])) {
    const gagne = nombre(n) + 1;
    s.$run += Math.floor(gagne * gagne);
  }

  // base/Forest.kill : le meilleur niveau atteint ne redescend jamais.
  const dernier = nombre(run.dernier);
  s.$forestMax = Math.max(nombre(s.$forestMax), dernier + 1);

  // base/Forest.endGame : le relais SUIVANT, et lui seul.
  //
  //     if( level == (Cm.card.$checkpoint+1)*20 ) Cm.card.$checkpoint += 1
  //
  // On n'en gagne donc jamais deux d'un coup, et repartir d'un vieux relais
  // pour refaire ses vingt niveaux n'en rapporte aucun : il faut atteindre le
  // premier qu'on n'a pas.
  if (dernier === (nombre(c.$checkpoint) + 1) * PAS_CHECKPOINT) c.$checkpoint = nombre(c.$checkpoint) + 1;

  return c;
}

// Le relais où s'arrête une course partie de `depart` : base/Forest.endGame
// ferme la partie dès que le niveau atteint est un multiple de vingt.
function finDeCourse(depart) {
  return (Math.floor(nombre(depart) / PAS_CHECKPOINT) + 1) * PAS_CHECKPOINT;
}

// Ce que la course vient d'ouvrir, dit au joueur avant que le serveur ne le
// confirme. Même règle que extractGameItemsFromSlot.
function nouveauxPictos(avant, apres) {
  const l = [];
  const a = (avant.$stat && avant.$stat.$item) || [];
  const b = (apres.$stat && apres.$stat.$item) || [];
  for (let i = 0; i < b.length; i++) if (b[i] && !a[i]) l.push({ genre: 'objet', num: i });
  return l;
}

// Cm.formatPref — les préférences du joueur, telles que le SWF les écrit au
// slot 1 : la souris, les deux volumes, et les CINQ touches — gauche, droite,
// tourner, descendre, sort (callHelp). Les codes sont ceux de Key.getCode,
// identiques aux keyCode du navigateur : LEFT 37, RIGHT 39, SPACE 32, DOWN 40,
// UP 38. C'est le moulin (Option.mt) qui les remappe — c'est là que les
// joueurs historiques ont mis leur sort sur espace.
//
// `$arbreCourt` n'est pas du SWF : c'est l'option « arbre creux raccourci » du
// moulin (lieux.js, ARBRE_RACCOURCI). Absente des fiches d'avant, elle vaut non.
const PREF_DEFAUT = { $mouse: false, $sound: [1, 1], $key: [37, 39, 32, 40, 38], $arbreCourt: false };

function normaliserPref(o) {
  const p = { $mouse: PREF_DEFAUT.$mouse, $sound: PREF_DEFAUT.$sound.slice(), $key: PREF_DEFAUT.$key.slice(),
    $arbreCourt: PREF_DEFAUT.$arbreCourt };
  if (!o || typeof o !== 'object') return p;
  if (typeof o.$mouse === 'boolean') p.$mouse = o.$mouse;
  if (o.$arbreCourt === true) p.$arbreCourt = true;
  if (Array.isArray(o.$sound)) {
    for (let i = 0; i < 2; i++) if (o.$sound[i] !== undefined) p.$sound[i] = nombre(o.$sound[i]);
  }
  if (Array.isArray(o.$key)) {
    for (let i = 0; i < 5; i++) {
      const k = nombre(o.$key[i]);
      if (k > 0) p.$key[i] = k;
    }
  }
  return p;
}

class Plateforme {
  constructor(sid, options) {
    // LE MODE INVITÉ : jamais de sid — rien ne se lit ni ne s'écrit sur le
    // serveur, pas même l'arbre creux, qui se joue sur une graine locale —,
    // et la fiche d'habitué de carteInvite, en mémoire seulement.
    this.invite = !!(options && options.invite);
    this.sid = this.invite ? '' : (sid || '');
    this.carte = carteNeuve();
    this.pref = normaliserPref(null);
    this.charge = false;
    this.reparations = [];
    this.parures = null;              // le slot 2 : la garde-robe (accessoires.js)
  }

  // Sans session (le jeu ouvert hors du site), on joue sans rien enregistrer.
  // L'invité aussi, sur sa fiche d'habitué ; `charge` reste faux. Pas de nuit
  // à passer : l'horloge de la fiche est celle de maintenant.
  charger() {
    if (this.invite) {
      this.carte = carteInvite();
      return Promise.resolve(this.carte);
    }
    if (!this.sid) return Promise.resolve(this.carte);
    // `parures=1` : le slot 2 ne part qu'à qui le demande — le jeu du bureau ne
    // le connaît pas.
    return fetch('/api/loadFrutiSlots?sid=' + encodeURIComponent(this.sid) + '&game=minipixiz&parures=1',
      { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((txt) => {
        // Le slot 1, les préférences — celles que le SWF du bureau écrit et
        // relit : les touches remappées au moulin voyagent entre les versions.
        const brutPref = lireLoadVars(txt, '1');
        let oPref = null;
        if (brutPref) { try { oPref = JSON.parse(brutPref); } catch (e) { oPref = null; } }
        this.pref = normaliserPref(oPref);

        const brutParures = lireLoadVars(txt, '2');
        if (brutParures) { try { this.parures = JSON.parse(brutParures); } catch (e) { this.parures = null; } }

        const brut = lireLoadVars(txt, '0');
        let o = null;
        if (brut) { try { o = JSON.parse(brut); } catch (e) { o = null; } }
        // Une fiche PRÉSENTE mais illisible n'est pas une fiche neuve : la
        // remplacer effacerait tout. On joue, mais on n'enregistre pas.
        if (brut && o === null) {
          this.charge = false;
          this.reparations = ['fiche illisible — enregistrement suspendu'];
          return this.carte;
        }
        const r = reparer(o);
        this.carte = r.carte;
        this.reparations = r.reparations;
        this.charge = true;
        // Avant les nuits : si l'une d'elles écrit la fiche, autant qu'elle
        // parte complète.
        rendreLeCinquiemeDiamant(this.carte);
        this.passerLesNuits();
        return this.carte;
      })
      .catch(() => this.carte);        // charge reste faux : on ne sauvera pas
  }

  /**
   * La garde-robe, au slot 2. Comme la fiche, rien ne part si elle n'a pas été
   * LUE : un chargement raté ne doit pas écrire « aucune parure » par-dessus.
   * `keepalive` : la trouvaille s'écrit en pleine partie, et l'onglet peut se
   * fermer aussitôt.
   */
  ecrireParures(etat) {
    this.parures = etat;
    if (!this.sid || !this.charge) return Promise.resolve(false);
    const corps = JSON.stringify({ sid: this.sid, game: 'minipixiz', slotId: '2', data: JSON.stringify(etat) });
    const envoyer = () => fetch('/api/saveFrutiSlot', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps, keepalive: true,
    }).then((r) => (r.ok ? true : Promise.reject(new Error('HTTP ' + r.status))));
    return envoyer()
      .catch(() => new Promise((res) => setTimeout(res, 800)).then(envoyer))
      .catch(() => false);
  }

  // Les préférences remaniées au moulin repartent au slot 1 — le SWF du
  // bureau les relira telles quelles.
  ecrirePref() {
    if (!this.sid) return Promise.resolve(false);
    return fetch('/api/saveFrutiSlot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sid: this.sid, game: 'minipixiz', slotId: '1', data: JSON.stringify(this.pref),
      }),
    }).then((r) => r.ok).catch(() => false);
  }

  /**
   * Cm.updateTime — le retour du joueur.
   *
   * Toute l'aventure se passe LÀ : les fées mangent, le bassin s'allume, le
   * donjon se construit, les missions se soldent. Rien de tout cela n'arrive
   * pendant qu'on joue ; ça arrive entre deux visites, et c'est ce qui fait de
   * Minipixiz un jeu qu'on habite plutôt qu'un jeu qu'on finit.
   *
   * On enregistre aussitôt : une nuit passée doit l'être une seule fois.
   */
  passerLesNuits(maintenant) {
    const N = (typeof module !== 'undefined' && module.exports)
      ? require('./nuit.js') : coffre.MinipixizNuit;
    if (!N) return null;
    const avant = JSON.parse(JSON.stringify(this.carte));
    const r = N.passerLeTemps(this.carte, maintenant === undefined ? Date.now() : maintenant);
    this.messagesDeNuit = r.messages;
    // Ce qu'une mission achevée a rapporté sans trouver de place : la clairière
    // ouvrira l'inventaire dessus, comme au retour de forêt (cf. la rangée « à
    // ranger » de public/minipixiz/index.html).
    this.objetsDeNuitEnAttente = r.enAttente || [];
    // Les mêmes nouvelles, datées du jour de la fiche — pour la lettre du
    // courrier (Manager.addMsg garde {d, txt}, Menu.displayLog groupe par jour).
    this.courrier = r.courrier || [];
    if (r.nuits > 0) this.ecrire(avant);
    return r;
  }

  ecrire(avant) {
    const gagnes = nouveauxPictos(avant, this.carte);
    if (!this.sid || !this.charge) {
      return Promise.resolve({ enregistre: false, carte: this.carte, gagnes });
    }
    const corps = JSON.stringify({
      sid: this.sid, game: 'minipixiz', slotId: '0', data: JSON.stringify(this.carte),
    });
    // `keepalive` : la requête survit à la fermeture de la page. La fée du
    // bassin s'écrit à l'INSTANT où la bulle cède ('feeLiberee') — mais le
    // joueur qui quittait aussitôt, sans finir le niveau, tuait l'envoi en
    // vol : au retour, la lueur (et la fée) étaient revenues au fond du
    // bassin, et il « replongeait le même jour ». Le drapeau a une limite de
    // taille (64 Ko) ; une fiche n'en fait que quelques-uns, mais on la mesure
    // quand même. Et un envoi qui échoue (réseau mobile) se retente une fois.
    const envoyer = () => fetch('/api/saveFrutiSlot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: corps,
      keepalive: corps.length < 60000,
    });
    return envoyer()
      .then((r) => (r.ok ? r : new Promise((res) => setTimeout(res, 800)).then(envoyer)))
      .then((r) => ({ enregistre: r.ok, carte: this.carte, gagnes }))
      .catch(() => envoyer()
        .then((r) => ({ enregistre: r.ok, carte: this.carte, gagnes }))
        .catch(() => ({ enregistre: false, carte: this.carte, gagnes })));
  }

  // Appelé à la fin d'une course. `avant` est la photo de la fiche à l'ENTRÉE
  // en forêt : les ramassages ont déjà écrit la fiche vivante (Base.grab), et
  // c'est contre cette photo que se comptent les pictos gagnés.
  enregistrer(run, avant) {
    const base = this.carte;
    this.carte = fusionner(base, run);
    return this.ecrire(avant || base);
  }

  /**
   * L'ARBRE CREUX SE PROUVE (rejeu.js, et antitricheLight.js côté serveur).
   *
   * Le score ne part plus seul : il voyageait par la porte générique des
   * scores (saveScore), et une ligne de console suffisait à en poser un faux.
   * Au départ, on demande au serveur la graine de la partie et le jeton qui
   * la scelle ; à la fin, on lui rend le journal de ce qu'on a joué, et il
   * rejoue la partie pour la classer.
   *
   * Sans session, ou sans réponse dans les trois secondes, la partie se joue
   * quand même (graine locale) — mais elle ne se classera pas, et on le dit.
   *
   * @returns {Promise<{id, graine, jeton}|null>}
   */
  demanderPartieArbre(court) {
    if (!this.sid) return Promise.resolve(null);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const minuteur = setTimeout(() => { if (ctrl) ctrl.abort(); }, DELAI_PARTIE);
    return fetch('/api/minipixiz/arbre/partie', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // `court` : l'arbre raccourci du moulin — le jeton le retient (mode 1).
      body: JSON.stringify(Object.assign({ sid: this.sid }, court ? { court: '1' } : {})),
      signal: ctrl ? ctrl.signal : undefined,
    })
      .then((r) => r.json())
      .then((j) => (j && j.ok && j.jeton ? { id: j.id, graine: Number(j.graine) >>> 0, jeton: j.jeton } : null))
      .catch(() => null)
      .then((p) => { clearTimeout(minuteur); return p; });
  }

  /**
   * Le score d'une partie d'arbre part au classement du jour, AVEC sa preuve.
   *
   * Le challenge quotidien veut le meilleur score DU JOUR, pas le record
   * personnel : on envoie donc à CHAQUE fin de partie, et c'est le serveur qui
   * garde le meilleur (persistScore). N'envoyer qu'au record personnel
   * priverait de classement le joueur déjà bien installé.
   *
   * Un serveur injoignable (mise en ligne, réseau coupé) se réessaie une
   * minute durant ; un refus, lui, est définitif et se dit.
   *
   * @param {{jeton}} partie  ce que demanderPartieArbre a rendu
   * @param {number} score
   * @param {string} journal  le journal de l'enregistreur (rejeu.js)
   * @returns {Promise<object>} la réponse du serveur ({ ok, error, raison… })
   */
  envoyerPartieArbre(partie, score, journal) {
    const n = Math.max(0, Math.round(Number(score) || 0));
    if (!this.sid || n <= 0) return Promise.resolve({ ok: false, error: 'rien' });
    if (!partie || !partie.jeton) return Promise.resolve({ ok: false, error: 'hors_ligne' });
    const corps = JSON.stringify({ sid: this.sid, jeton: partie.jeton, score: n, journal: String(journal || '') });
    let essais = 0;
    const envoyer = () => {
      essais++;
      return fetch('/api/minipixiz/arbre/fin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps,
      })
        .then((r) => r.json().catch(() => null))
        .then((j) => (j && typeof j === 'object' ? j : { ok: false, error: 'reseau' }))
        .catch(() => ({ ok: false, error: 'reseau' }))
        .then((j) => {
          if (j.error !== 'reseau' || essais >= ENVOI_ESSAIS) return j;
          return new Promise((res) => setTimeout(res, ENVOI_DELAI)).then(envoyer);
        });
    };
    return envoyer();
  }

  // Où le joueur peut reprendre : les relais acquis, tous les vingt niveaux
  // (base/Forest.initCheckpoint). Le premier est toujours ouvert.
  departs() {
    const l = [];
    for (let i = 0; i <= nombre(this.carte.$checkpoint); i++) l.push(i * PAS_CHECKPOINT);
    return l;
  }

  // La carte de la forêt : un relais par départ, avec son nom et le numéro
  // affiché au joueur (le jeu compte les niveaux à partir de un).
  carteDesRelais() {
    return this.departs().map((niveau, i) => ({
      index: i,
      niveau,
      affiche: niveau + 1,
      nom: nomDuRelais(i),
      fin: finDeCourse(niveau),
    }));
  }

  // Ce que le moteur doit savoir du joueur pour tirer ses objets.
  fiche() { return fiche(this.carte); }

  progression() {
    const s = this.carte.$stat || {};
    return {
      forestMax: nombre(s.$forestMax),
      run: nombre(s.$run),
      parties: nombre((s.$game || [])[0]),
      objets: (s.$item || []).filter(Boolean).length,
      checkpoint: nombre(this.carte.$checkpoint),
      sac: nombre(this.carte.$bag),
      cles: nombre(this.carte.$key),
      inventaire: (this.carte.$inv || []).filter((v) => v !== null && v !== undefined).length,
    };
  }
}

const API = {
  Plateforme, carteNeuve, carteInvite, reparer, rendreLeCinquiemeDiamant, fusionner, ramasser, fiche,
  lireLoadVars, feeEnMain,
  normaliserPref, PREF_DEFAUT,
  nouveauxPictos, porteUneProgression, finDeCourse,
  VERSION, NB_ZONES, PAS_CHECKPOINT, PLACES_SAC, RELAIS, nomDuRelais,
};

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizPlateforme = API;

})(typeof window !== 'undefined' ? window : globalThis);

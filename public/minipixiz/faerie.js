/*
 * Minipixiz — les fées.
 *
 * Une fée n'est pas un compteur de plus : c'est le personnage du jeu. Elle a un
 * nom tiré au sort, six caractéristiques, un portrait, des goûts, parfois un
 * travers de caractère ; elle mange, s'ennuie, monte de niveau, apprend des
 * sorts, et finit par s'en aller si on la néglige. Tout le reste du jeu — le
 * bassin qui en fait apparaître une, le donjon qu'on ne peut affronter sans
 * elle, les missions — tourne autour d'elle.
 *
 * Ce fichier porte Cm.genFaerieSeed, FaerieSeed et FaerieInfo.
 *
 * ── Deux écarts assumés, tous deux vérifiés par un test ──
 *
 * 1. SETNEXTLEVELUP_HUIT_CARAC. FaerieInfo.setNextLevelUp tire la
 *    caractéristique à améliorer avec `Std.random(8)`. Or il n'y en a que SIX
 *    (Cs.POWER…Cs.MANA, et it.Carac.carNameList en compte six). Un tirage sur
 *    quatre désignait donc une case qui n'existe pas : la montée de niveau ne
 *    donnait rien, et `fs.$carac[6]++` inscrivait un NaN dans la fiche — une fée
 *    dont la caractéristique devient NaN a une barre de vie vide et ne peut plus
 *    se battre. C'est l'un des « fées cassées » remontés. On tire donc parmi les
 *    six vraies.
 *
 * 2. UPKEEP_MORAL_PLANCHER. upkeep() décrémente $moral puis le remet à zéro
 *    s'il est négatif — mais teste `$moral < 3` AVANT ce redressement. L'ordre
 *    est conservé tel quel : c'est ce qui fait qu'une fée peut s'enfuir. On ne
 *    change que ce qui casse, pas ce qui est dur.
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

// ── Les six caractéristiques (Cs) ─────────────────────────────────────────
const FORCE = 0, RAPIDITE = 1, VIE = 2, INTELLIGENCE = 3, CONCENTRATION = 4, MANA = 5;
const CARAC = { FORCE, RAPIDITE, VIE, INTELLIGENCE, CONCENTRATION, MANA };
const NB_CARAC = 6;                   // it.Carac.carNameList — six, pas huit
const CARAC_MAX = 7;                  // setNextLevelUp : on n'améliore pas au-delà
const NIVEAU_MAX = 50;                // Cs.FAERIE_LEVEL_MAX
const POW_EXP = 4;                    // Cs.POW_EXP — l'index dans sPow / pouvoirs
// genFaerieSeed : `$spell = [20, 0]` — le tir de lumière et l'échange. La
// table de tirage ne les offre jamais (20 a une fréquence nulle, 0 n'y est
// pas) : s'ils sont dans `$spell`, c'est de naissance.
const SORTS_DE_NAISSANCE = [20, 0];

const NOM_CARAC = ['force', 'rapidité', 'vie', 'intelligence', 'concentration', 'mana'];

// Lang.caracResume — ce que chaque caractéristique fait, mot pour mot. Le jeu
// d'origine les montre en bulle (`Mc.makeHint`) sous la case du panneau de
// montée de niveau ; au doigt il n'y a pas de survol, on les écrit.
const RESUME_CARAC = [
  'La force de votre fée lui permet de mieux résister aux chocs des démons, ainsi qu\'à donner des coups plus puissants.',
  'Plus votre fée est rapide mieux elle esquive les tirs ennemis.',
  'Votre total de coeur maximum dépend de la caractéristique vie.',
  'L\'intelligence permet à votre fée de choisir les meilleurs sorts, ainsi que les meilleures options pour ceux-ci.',
  'La concentration permet à votre fée de voir les pièces en avance, elle augmente aussi la puissance ou la durée de certains sorts.',
  'La mana détermine votre réserve de magie maximum pour une partie.',
];

// ── Les travers de caractère (Cs.PSYCHOANALYST…) ──────────────────────────
const PSYCHANALYSTE = 0, CANNIBALISME = 1, CLEPTOMANIE = 2, APATHIE = 3, SCHIZOPHRENIE = 4;
// Cs.HYPOCONDREAC — l'upkeep le lit, mais genFaerieSeed ne le tire jamais : il
// dort dans le fichier, seule une ligne de mise au point le posait. On le garde
// pour que le code dise la même chose que l'original.
const HYPOCONDRIE = 5;
const NOM_COMPORTEMENT = ['psychanalyste', 'cannibalisme', 'cleptomanie', 'apathie', 'schizophrénie'];

// Leur rareté, telle que genFaerieSeed la tire : une chance sur N.
const RARETE_COMPORTEMENT = [80, 100, 60, 60, 100];

// ── Les humeurs qui empêchent de se battre (Cs.M_NUMB / M_DISEASE) ────────
const ENGOURDIE = 0, MALADE = 1;

// ── Le nom (Lang.nameSyl0 / nameSyl1) ─────────────────────────────────────
// Le jeu range ses chaînes préfixées d'un « $ » et le retire à la lecture
// (`substring(1)`) : une astuce de sérialisation, pas une partie du nom.
const SYLLABES_1 = [
  'Al', 'Ami', 'Fri', 'Aphro', 'Gili', 'Ho', 'Game', 'Ali', 'Sisi', 'Nami', 'Gi',
  'Mali', 'Pi', 'Aso', 'Ni', 'Aho', 'Cyn', 'Mo', 'Dani', 'Ju', 'Sou', 'Li',
  'Chomi', 'Kolchi', 'Chi', 'Kumi', 'Yari', 'Za', 'Pi', 'Gami', 'Soli', 'Bama',
  'Lumi', 'Api', 'Sumi', 'Dama', 'Jima', 'Magi', 'Tosta', 'Sandi', 'Sulme', 'Go', 'Hi',
];
const SYLLABES_2 = [
  'meria', 'ana', 'kine', 'ne', 'line', 'am', 'yim', 'lia', 'milie', 'lie',
  'gine', 'a', 'ka', 'ma', 'dine', 'e', 'ria', 'lyne', 'cie', 'nia', 'dea',
  'mone', 'gone',
];

// ── Les aliments, pour les goûts ──────────────────────────────────────────
// $taste = [ ce qu'elle aime, ce qu'elle déteste ], en indices d'aliment.
const NB_ALIMENTS_COURANTS = 5;       // les cinq premiers sont les aliments de base

const borner = (min, v, max) => Math.max(min, Math.min(v, max));
const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// ── Les langues (/js/i18n.js) ─────────────────────────────────────────────
// FPI18n est cherché à CHAQUE appel ; sans lui — sous Node : le serveur, qui
// charge ce fichier, et les tests —, le français, gabarits remplis. Les
// tables d'ici (NOM_CARAC, NOM_COMPORTEMENT…) restent françaises : ce sont
// aussi des données. On traduit ce qu'on AFFICHE (nomCarac, resumeCarac,
// nomComportement), et la phrase entière, jamais des morceaux recollés.
//
// LE HASARD NE PARLE PAS. Une phrase tirée au sort l'est dans la liste
// française (sa longueur, ses trous), puis lue au même rang dans la langue
// du joueur : la fée tire exactement la même chose dans les deux langues.
function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}
function dansLaLangue(cle, fr, i) {
  const I = racine.FPI18n;
  const t = (I && I.T && I.T.table) ? I.T.table(cle, null) : null;
  return (t && typeof t[i] === 'string') ? t[i] : fr[i];
}
const majuscule = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const nomCarac = (i) => (NOM_CARAC[i] === undefined ? NOM_CARAC[i]
  : dansLaLangue('minipixiz.fee.NOM_CARAC', NOM_CARAC, i));
const resumeCarac = (i) => (RESUME_CARAC[i] === undefined ? RESUME_CARAC[i]
  : dansLaLangue('minipixiz.fee.RESUME_CARAC', RESUME_CARAC, i));
const nomComportement = (i) => (NOM_COMPORTEMENT[i] === undefined ? NOM_COMPORTEMENT[i]
  : dansLaLangue('minipixiz.fee.NOM_COMPORTEMENT', NOM_COMPORTEMENT, i));
// « a, b et c », le dernier lien dans la langue du joueur.
function enumerer(noms) {
  const et = T('minipixiz.liste.et', ' et ');
  return noms.reduce((s, v, i) => {
    if (i === 0) return v;
    return s + (i === noms.length - 1 ? et : ', ') + v;
  }, '');
}

// Le tirage du jeu : Std.random(n) = un entier de 0 à n-1, Math.random() = un
// réel. Les deux viennent du même générateur pour qu'une graine donne toujours
// la même fée.
function tirages(alea) {
  const reel = alea || Math.random;
  return { reel, entier: (n) => Math.floor(reel() * n) };
}

function genererNom(alea) {
  const { entier } = tirages(alea);
  return SYLLABES_1[entier(SYLLABES_1.length)] + SYLLABES_2[entier(SYLLABES_2.length)];
}

/**
 * Cm.genFaerieSeed — une fée toute neuve.
 *
 * Elle naît avec un en tout ; c'est le bassin qui la rend exceptionnelle, en
 * lui ajoutant des points avant de la déposer (voir enrichirGraine).
 *
 * @param {function} [alea] le tirage, pour un résultat reproductible
 */
function genererGraine(alea) {
  const { reel, entier } = tirages(alea);

  const fs = {
    $name: genererNom(reel),
    $humor: entier(8),
    $carac: [1, 1, 1, 1, 1, 1],
    // num : lequel des six corps ; puis trois couleurs libres.
    $skin: [entier(6), entier(0xFFFFFF), entier(0xFFFFFF), entier(0xFFFFFF)],
    $mood: [],
    $next: [0, 0],
    $pos: null,
    $level: 0,
    $exp: 0,
    $hunger: 4,
    $moral: 10,
    $shot: 0,
    // Tout le monde commence avec la boule de lumière (20) et l'échange (0).
    $spell: [20, 0],
    $spellCoef: [],
    $taste: [],
    $behaviour: [],
    $inv: [],
    $mission: null,
    $bagMax: 2,
    $life: 0,
    $mana: 0,
  };
  fs.$life = Math.ceil(fs.$carac[VIE]);
  fs.$mana = fs.$carac[MANA] * 2;

  // GOÛTS — chaque goût de plus est bien plus rare que le précédent : la table
  // fait qu'une fée à trois préférences est déjà remarquable.
  const table = [1.1, 2, 8, 40, 100, 1000];
  const aime = [], deteste = [];
  while (reel() * table[aime.length] < 1) {
    let n = entier(NB_ALIMENTS_COURANTS);
    if (entier(100) > 0) n += 5;      // presque toujours un aliment rare
    if (aime.indexOf(n) < 0) aime.push(n);
  }
  while (reel() * table[deteste.length] < 1) {
    let n = entier(NB_ALIMENTS_COURANTS);
    if (entier(30) === 0) n += 5;
    if (aime.indexOf(n) < 0 && deteste.indexOf(n) < 0) deteste.push(n);
  }
  fs.$taste = [aime, deteste];

  // TRAVERS DE CARACTÈRE — rares, et c'est ce qui rend chaque fée mémorable.
  for (let i = 0; i < RARETE_COMPORTEMENT.length; i++) {
    if (entier(RARETE_COMPORTEMENT[i]) === 0) fs.$behaviour[i] = 1;
  }

  new Fee(fs, alea, null).preparerProchainNiveau();
  return fs;
}

/**
 * Cm.upkeep, branche du bassin : la fée qui dort au fond gagne des avantages
 * selon l'ancienneté de la partie.
 *
 *     q = borner(0, pow(random($time.$d), 0.3) - 1, 5)
 *
 * puis q tirages : presque toujours un point de caractéristique, une fois sur
 * cent une PLACE DE SAC EN PLUS (le fameux « atlas »), qui coûte deux tirages.
 *
 * En 2005, la place s'ajoute à `$inv` mais jamais à `$bagMax`, le nombre de
 * cases affichées : l'atlas coûte ses points et ne se voit pas. Sans
 * `reglages`, cette fonction rejoue 2005 à l'identique. Le vrai bassin
 * (nuit.js) montre désormais la place, comme `affiche` ici ; `chance`
 * remplace le « un sur cent » (simulations seulement).
 */
function qualiteDuTirage(tire) {
  return Math.floor(borner(0, Math.pow(tire, 0.3) - 1, 5));
}
function enrichirGraine(fs, jour, alea, reglages) {
  const r = reglages || {};
  const seuil = r.chance === undefined ? 0.99 : 1 - r.chance;
  const { reel, entier } = tirages(alea);
  const q = qualiteDuTirage(entier(Math.max(1, nombre(jour))));
  for (let i = 0; i < q; i++) {
    if (reel() > seuil && i < q + 1) {
      i++;
      fs.$inv.push(null);
      if (r.affiche) fs.$bagMax++;
    }
    else fs.$carac[entier(NB_CARAC)]++;
  }
  fs.$life = Math.ceil(fs.$carac[VIE]);
  fs.$mana = fs.$carac[MANA] * 2;
  return q;
}

/**
 * Les chances d'atlas `jour` jours après la première partie, sans tirage : toutes les
 * valeurs de random(jour) se valent, on les compte.
 *
 * @returns {{q:number[], max:number, atlas:number}} la part de chaque qualité
 *   (0 à 5), la plus haute possible, et la chance d'avoir au moins un atlas.
 */
function chancesAtlas(jour, chance) {
  const n = Math.max(1, Math.floor(nombre(jour)));
  const c = chance === undefined ? 0.01 : chance;
  const q = [0, 0, 0, 0, 0, 0];
  for (let t = 0; t < n; t++) q[qualiteDuTirage(t)]++;
  let max = 0, atlas = 0;
  for (let i = 0; i < q.length; i++) {
    if (q[i]) max = i;
    q[i] /= n;
    atlas += q[i] * (1 - Math.pow(1 - c, i));
  }
  return { q, max, atlas };
}

/**
 * FaerieInfo — la fée vivante, autour de sa graine.
 *
 * `fs` est ce qui est écrit dans la fiche ; tout le reste se recalcule.
 */
class Fee {
  /**
   * @param {object} fs    la graine, telle qu'elle vit dans la fiche
   * @param {function} [alea]
   * @param {object} [carte] la fiche du joueur — nécessaire pour que les objets
   *                 de SON sac (globes, grimoires) profitent aussi à la fée
   */
  constructor(fs, alea, carte) {
    this.fs = fs;
    this.alea = alea;
    this.carac = (fs.$carac || []).slice();
    this.sorts = (fs.$spell || []).slice();
    this.pouvoirs = [];               // FaerieInfo.sPow
    this.couleurCheveux = null;       // posée par une coloration portée
    this.messages = [];               // ce que Manager.addMsg aurait dit
    // D'où viennent les sorts que les objets ajoutent (voir sortsConnus) :
    // sid → ['parchemin', 'grimoire']. Recalculé comme les effets eux-mêmes.
    this.sourcesSorts = {};
    this.initItems(carte);
    this.assainirProchain();
  }

  /**
   * SETNEXTLEVELUP_HUIT_CARAC, suite — les fiches de l'ère Flash. Le jeu
   * d'origine tirait sur huit pour six caractéristiques, et une fée sur quatre
   * est arrivée ici avec un `$next[0]` à 6 ou 7 : sa prochaine montée offrait
   * « +1 en null », un niveau pour rien. Le tirage est corrigé (voir
   * tirerCarac), mais la fiche, elle, garde ce qu'elle porte jusqu'à la
   * montée suivante — on la redresse donc dès qu'on la lit, et encore au
   * moment de monter, au cas où. Le sort réservé n'est pas touché.
   */
  prochaineCaracValide() {
    const n = this.fs.$next ? Number(this.fs.$next[0]) : NaN;
    return (Number.isInteger(n) && n >= 0 && n < NB_CARAC) ? n : null;
  }
  assainirProchain() {
    if (!Array.isArray(this.fs.$next)) return false;
    if (this.prochaineCaracValide() !== null) return false;
    const sort = (this.fs.$next[1] === undefined) ? null : this.fs.$next[1];
    this.fs.$next = [this.tirerCarac(), sort];
    return true;
  }

  /**
   * FaerieInfo.initItems — rejoue les effets de tout ce qu'elle porte, et de
   * tout ce que le joueur garde dans son propre sac.
   *
   *     pour chaque objet de fs.$inv          → it.faerieEffect()
   *     pour chaque objet de Cm.card.$inv     → it.groupEffect(this)
   *
   * Rien de tout cela n'est écrit dans la fiche : les effets se recalculent à
   * chaque chargement. C'est ce qui fait qu'il n'y a pas d'« équiper » dans ce
   * jeu — porter suffit, et reposer l'objet annule le bonus.
   */
  initItems(carte) {
    const O = (typeof module !== 'undefined' && module.exports)
      ? require('./items.js')
      : coffre.MinipixizObjets;
    if (!O) return;
    for (const n of (this.fs.$inv || [])) {
      const it = O.info(n);
      if (!it) continue;
      O.effetPorte(it, this);
      if (it.famille === 'parchemin') this.noterSourceSort(it.sort, 'parchemin');
    }
    for (const n of ((carte && carte.$inv) || [])) {
      const it = O.info(n);
      if (!it) continue;
      O.effetGroupe(it, this);
      if (it.famille === 'grimoire') this.noterSourceSort(it.sort, 'grimoire');
    }
  }

  noterSourceSort(sid, source) {
    const l = this.sourcesSorts[sid] || (this.sourcesSorts[sid] = []);
    if (l.indexOf(source) < 0) l.push(source);
  }

  /**
   * LES SORTS QU'ELLE SAIT, UNE FOIS CHACUN, ET D'OÙ ILS LUI VIENNENT.
   *
   * `this.sorts` est la liste de combat (FaerieInfo.spellList) : `$spell`
   * d'abord, puis ce qu'ajoutent les parchemins qu'elle porte et les grimoires
   * du sac du joueur. Deux choses la rendent impropre à l'AFFICHAGE :
   *
   *   · elle peut porter un sort DEUX FOIS. setNextLevelUp tire au plus cent
   *     fois un sort qu'elle ne connaît pas, puis garde le dernier tiré : une
   *     jeune fée dont tous les sorts à portée sont déjà sus se voit offrir un
   *     doublon, et `levelUp` le pousse dans `$spell` sans regarder. La fiche
   *     en garde la trace — on n'y touche pas, et le combat non plus —, mais
   *     Ornegon montrait deux barres pour un même goût, et la fiche deux billes ;
   *
   *   · elle ne dit pas d'où vient le sort. Or c'est toute la différence au
   *     moment de monter : un sort APPRIS reste, celui d'un grimoire s'en va
   *     avec le livre, celui d'un parchemin avec le parchemin.
   *
   * L'origine n'a pas besoin d'être écrite dans la fiche, elle s'y lit déjà :
   * `$spell` ne reçoit que la naissance (le tir de lumière 20 et l'échange 0,
   * que la table de tirage n'offre jamais) et les passages de niveau ; les
   * objets, eux, ne laissent rien dans `$spell` et se rejouent à chaque
   * chargement. Les vieilles fiches se lisent donc comme les neuves.
   *
   * @returns {Array<{sid:number, origine:string, sources:string[], fois:number}>}
   *   `origine` est la première des `sources` — 'naissance', 'niveau',
   *   'parchemin' ou 'grimoire' —, `fois` le nombre d'apprentissages.
   */
  sortsConnus() {
    const appris = Array.isArray(this.fs.$spell) ? this.fs.$spell : [];
    const vus = new Set();
    const liste = [];
    for (const sid of this.sorts) {
      if (sid === null || sid === undefined || vus.has(sid)) continue;
      vus.add(sid);
      const fois = appris.filter((s) => s === sid).length;
      const sources = [];
      if (fois) sources.push(SORTS_DE_NAISSANCE.indexOf(sid) >= 0 ? 'naissance' : 'niveau');
      for (const s of (this.sourcesSorts[sid] || [])) sources.push(s);
      if (!sources.length) sources.push('niveau');
      liste.push({ sid, origine: sources[0], sources, fois });
    }
    return liste;
  }

  dire(texte) { this.messages.push(texte); }

  // ── Les bornes (FaerieInfo.inc*) ──
  vieMax() { return nombre(this.carac[VIE]); }
  manaMax() { return nombre(this.carac[MANA]) * 2; }
  // base/Aventure.new : `fi.fs.$mana = fi.carac[Cs.MANA]*2` — la réserve est
  // pleine à l'ENTRÉE D'UN LIEU (une course en forêt, un donjon), et là
  // seulement : d'un niveau au suivant, la fée garde ce qu'il lui reste.
  rechargerMana() { this.fs.$mana = this.manaMax(); }

  /*
   * CE QUE LA NUIT RENDRA DE CŒURS — `FaerieInfo.upkeep` :
   *
   *     maxLife = ceil( ($hunger / 20) × carac[LIFE] )
   *
   * La régénération est PROPORTIONNELLE AU VENTRE : couchée repue (20 / 20),
   * la fée se relève au complet ; couchée à seize, elle ne récupère que les
   * quatre cinquièmes de ses cœurs. Le jeu ne l'a jamais dit nulle part, et la
   * règle est invisible tant que la fée est jeune — à deux ou trois cœurs,
   * l'arrondi au supérieur rend toujours tout. Elle n'apparaît qu'à partir de
   * cinq ou six, c'est-à-dire le jour où la fée a grandi : d'où le sentiment,
   * parfaitement fondé, que les cœurs « ne se régénèrent PLUS complètement ».
   *
   * Le calcul vit ici, et ici seulement : la nuit l'applique (`entretien`) et
   * l'écran l'annonce (`raisonDeRester`, et le cadran de santé de
   * l'inventaire). Les deux ne peuvent donc pas se contredire.
   */
  vieDeLaNuit() {
    return Math.ceil((nombre(this.fs.$hunger) / 20) * this.vieMax());
  }

  incVie(n) { this.fs.$life = Math.round(borner(0, nombre(this.fs.$life) + n, this.vieMax())); }
  incMana(n) { this.fs.$mana = Math.round(borner(0, nombre(this.fs.$mana) + n, this.manaMax())); }
  incMoral(n) { this.fs.$moral = Math.round(borner(0, nombre(this.fs.$moral) + n, 20)); }
  incFaim(n) { this.fs.$hunger = Math.round(borner(0, nombre(this.fs.$hunger) + n, 20)); }
  // FaerieInfo.incExp — le pouvoir POW_EXP (sPow[4], donné par un objet porté)
  // rapporte moitié plus. Pas d'arrondi dans le fichier : 5 points en font 7,5.
  incExp(n) {
    this.fs.$exp = nombre(this.fs.$exp) + (this.pouvoirs[POW_EXP] ? n * 1.5 : n);
  }

  // ── L'expérience ──
  // getNextExpLimit : (niveau+1)² × 50. Le premier niveau coûte 50 points, le
  // dixième 5 000 : la courbe est ce qui rend une fée de niveau 15 précieuse.
  limiteExp() { return Math.pow(nombre(this.fs.$level) + 1, 2) * 50; }
  // Le chemin fait vers le niveau suivant, en pour cent ENTIERS, de 0 à 100 :
  // 100, c'est « de quoi monter » — le panneau de choix s'ouvrira à la fin du
  // niveau en cours. Au plafond (NIVEAU_MAX), il n'y a plus de chemin : null.
  pourcentExp() {
    if (nombre(this.fs.$level) >= NIVEAU_MAX) return null;
    return Math.max(0, Math.min(100, Math.floor((nombre(this.fs.$exp) / this.limiteExp()) * 100)));
  }
  // Les mêmes, en points : ce qu'elle a, et ce qu'il faut. Null au plafond.
  pointsExp() {
    if (nombre(this.fs.$level) >= NIVEAU_MAX) return null;
    return { acquis: Math.floor(nombre(this.fs.$exp)), limite: this.limiteExp() };
  }
  peutMonter() { return nombre(this.fs.$exp) >= this.limiteExp() && nombre(this.fs.$level) < NIVEAU_MAX; }

  /**
   * setNextLevelUp — ce que la fée apprendra à sa prochaine montée : une
   * caractéristique OU un sort, au choix du joueur.
   *
   * L'original tire le sort LUI-MÊME (`Spell.getRandomId(this)`), y compris à
   * la naissance de la graine (Cm.genFaerieSeed appelle setNextLevelUp) : dès
   * le niveau 0, la table offre toujours un sort à une fée d'un point de mana.
   * Le portage l'avait rendu injectable et `genererGraine` ne passait rien —
   * la fée du bassin arrivait donc avec `$next = [cid, null]` et son premier
   * passage de niveau disait « rien à apprendre » en face du +1. On retombe
   * ici sur le tirage du jeu quand personne n'en fournit un.
   *
   * @param {function} [sortDisponible] tire un sort qu'elle ne connaît pas
   */
  preparerProchainNiveau(sortDisponible) {
    const { entier } = tirages(this.alea);

    // Spell.getRandomId, si l'appelant n'a pas le sien (les tests en injectent).
    let tirerUnSort = sortDisponible;
    if (!tirerUnSort) {
      const S = (typeof module !== 'undefined' && module.exports)
        ? require('./sorts.js') : coffre.MinipixizSorts;
      if (S && S.idAleatoire) tirerUnSort = (fee) => S.idAleatoire(fee, entier);
    }

    // Le sort : on retire tant qu'il est déjà connu, avec le même garde-fou de
    // cent essais que l'original.
    let sid = null;
    if (tirerUnSort) {
      for (let t = 0; t < 100; t++) {
        sid = tirerUnSort(this);
        if (sid === null || this.fs.$spell.indexOf(sid) < 0) break;
      }
    }

    this.fs.$next = [this.tirerCarac(), sid];
    return this.fs.$next;
  }

  /**
   * La caractéristique de la prochaine montée. SETNEXTLEVELUP_HUIT_CARAC —
   * voir l'en-tête : l'original tire sur huit pour six caractéristiques. On
   * tire parmi les six, en évitant celles déjà au plafond ; quand TOUTES y
   * sont (une fée qui continue de monter), n'importe laquelle des six fait
   * l'affaire — jamais une case qui n'existe pas.
   */
  tirerCarac() {
    const { entier } = tirages(this.alea);
    let cid = 0;
    for (let t = 0; t < 100; t++) {
      cid = entier(NB_CARAC);
      if (nombre(this.fs.$carac[cid]) < CARAC_MAX) break;
    }
    return cid;
  }

  /**
   * levelUp(n) — 0 pour la caractéristique, 1 pour le sort.
   * Monter de niveau remonte le moral de quatre : c'est une bonne journée.
   */
  monterNiveau(choix, sortDisponible) {
    this.incMoral(4);
    const cout = this.limiteExp();
    if (nombre(this.fs.$exp) < cout) return null;
    this.fs.$exp -= cout;
    this.fs.$level = nombre(this.fs.$level) + 1;

    let appris = null;
    if (choix === 1 && this.fs.$next[1] !== null && this.fs.$next[1] !== undefined) {
      const sid = this.fs.$next[1];
      this.fs.$spell.push(sid);
      this.sorts.push(sid);
      appris = { genre: 'sort', id: sid };
    } else {
      this.assainirProchain();          // une fiche d'avant : jamais « +1 en null »
      const car = this.fs.$next[0];
      this.fs.$carac[car] = nombre(this.fs.$carac[car]) + 1;
      this.carac[car] = nombre(this.carac[car]) + 1;
      appris = { genre: 'carac', id: car, nom: NOM_CARAC[car] };
    }
    this.preparerProchainNiveau(sortDisponible);
    return appris;
  }

  /**
   * eat(id) — la nourrir. C'est le geste central du jeu : ça la rassasie, ça
   * compte pour l'album (Cm.incEatStat), et ça lui plaît ou non.
   *
   * @returns {{eat:number, moral:number}} de quoi mettre $stat.$eat à jour
   */
  manger(id) {
    this.incFaim(4);
    const n = nombre(id);
    let moral = 0;
    // Les aliments rares (10 et plus) font toujours plaisir.
    if ((this.fs.$taste[0] || []).indexOf(n) >= 0 || n >= 10) { this.incMoral(3); moral = 3; }
    if ((this.fs.$taste[1] || []).indexOf(n) >= 0) { this.incMoral(-3); moral -= 3; }
    return { eat: n, moral };
  }

  // isReadyForBattle : sans vie ni moral, elle reste au bocal — et une fée
  // engourdie ou malade non plus ne se bat.
  preteAuCombat() {
    if (!(nombre(this.fs.$life) > 0 && nombre(this.fs.$moral) > 0)) return false;
    const h = this.fs.$mood || [];
    return !(h[ENGOURDIE] === 1 || h[MALADE] === 1);
  }

  /*
   * POURQUOI elle ne vient pas.
   *
   * `isReadyForBattle` ne rend qu'un oui ou un non, et le jeu d'origine n'en
   * disait rien de plus : le joueur voyait sa fée fatiguée dans le panneau de
   * santé et comprenait. Le portage, lui, ne montre RIEN — la colonne de
   * droite reste nue et le plateau se joue seul, sans qu'on sache si c'est un
   * bug ou une règle. On rend donc la raison lisible, sans changer la règle.
   */
  raisonDeRester() {
    if (this.preteAuCombat()) return null;
    const h = this.fs.$mood || [];
    if (h[ENGOURDIE] === 1) return T('minipixiz.fee.resteEngourdie', 'est engourdie et dort toute la journée');
    if (h[MALADE] === 1) return T('minipixiz.fee.resteMalade', 'est malade : elle ne quittera pas le sac aujourd\'hui');
    // Manger ne rend PAS de vie — ni ici ni dans le jeu d'origine :
    // `FaerieInfo.eat` ne touche que la faim et le moral. La vie se répare la
    // nuit (`upkeep` la remonte à hauteur du ventre) ou d'un coup avec une
    // potion (it/Potion). Dire « nourrissez-la » tout court envoyait donc le
    // joueur nourrir sa fée en boucle sans que rien ne bouge.
    //
    // Et l'on dit COMBIEN : « elle récupérera cette nuit » promettait tout, là
    // où la nuit ne rend qu'à hauteur du ventre (cf. `vieDeLaNuit`). Un joueur
    // qui la couche à seize de faim retrouve cinq cœurs sur six et croit à un
    // bug — il n'y en a pas, il manquait quatre bouchées.
    if (!(nombre(this.fs.$life) > 0)) {
      const nuit = this.vieDeLaNuit(), max = this.vieMax();
      const p = { nuit, max, faim: nombre(this.fs.$hunger) };
      return nuit < max
        ? T('minipixiz.fee.resteEpuiseeTous', 'est à bout de forces — la nuit lui rend les cœurs à hauteur de son'
          + ' ventre : {nuit} sur {max} avec {faim} de faim (tous à 20)', p)
        : T('minipixiz.fee.resteEpuisee', 'est à bout de forces — la nuit lui rend les cœurs à hauteur de son'
          + ' ventre : {nuit} sur {max} avec {faim} de faim', p);
    }
    // Le moral ne remonte que de trois façons (les trois seuls `incMoral` du
    // jeu) : un aliment qu'elle aime, une montée de niveau, ou une nuit passée
    // au bocal. La dernière est un piège sous trois de moral — elle en profite
    // pour s'enfuir — donc on ne conseille que la première.
    if (!(nombre(this.fs.$moral) > 0)) {
      return T('minipixiz.fee.resteSansMoral', 'n\'a plus le moral — offrez-lui ce qu\'elle aime');
    }
    return T('minipixiz.fee.resteHorsDEtat', 'n\'est pas en état de vous suivre');
  }

  /**
   * FaerieInfo.reactItem — la fée salue l'objet qui décolle vers le sac.
   *
   * Pour un aliment, la rangée vient de ses goûts : aimé, détesté (le dégoût
   * l'emporte si les deux se contredisent, comme dans le fichier), rare — dix
   * et plus — ou ordinaire ; puis son humeur choisit la ligne, et $food prend
   * la forme « à l'unité » (it.Food.NAME.qt2 : « une brioche »). Pour un
   * objet, SENT_GET_ITEM et la famille (Lang.getItemFamily) : elle ne connaît
   * jamais le nom exact de ce qu'elle trouve.
   *
   * Une case nulle est un silence — comme partout dans ses dialogues. Le
   * $other d'un éventuel partage reste à l'appelant (getRichStr).
   *
   * @returns {string|null} la phrase, $food/$item résolus — ou null, muette
   */
  salutObjet(type) {
    const L = (typeof module !== 'undefined' && module.exports)
      ? require('./langue.js') : coffre.MinipixizLangue;
    const O = (typeof module !== 'undefined' && module.exports)
      ? require('./items.js') : coffre.MinipixizObjets;
    const alea = this.alea || Math.random;
    const n = nombre(type);
    const h = borner(0, nombre(this.fs.$humor), 8);
    // Le rang de la ligne, tiré dans la liste française ; la ligne, lue au même
    // rang dans la langue du joueur (MinipixizLangue.dansLaLangue).
    const tirer = (liste) => (liste && liste.length
      ? Math.floor(alea() * liste.length) : null);
    // L'anglais pose parfois le mot en tête de phrase : « $Food! » rend
    // « Some bread! ». Les lignes françaises n'ont pas ce jeton.
    const poser = (brut, jeton, mot) => brut.split('$' + majuscule(jeton)).join(majuscule(mot))
      .split('$' + jeton).join(mot);

    if (n >= 300 && n < 400) {
      const id = Math.floor((n - 300) / 3);
      const gouts = this.fs.$taste || [];
      let rang = null;
      if (((gouts[0] || []).map(nombre).indexOf(id) >= 0)) rang = 0;
      if (((gouts[1] || []).map(nombre).indexOf(id) >= 0)) rang = 1;
      if (rang === null) rang = id >= 10 ? 2 : 3;
      const j = tirer((L.SENT_GET_FOOD[rang] || [])[h]);
      const brut = j === null ? null : L.dansLaLangue('SENT_GET_FOOD', [rang, h, j]);
      if (brut === null || brut === undefined) return null;
      return poser(brut, 'food', (O.aLUnite ? O.aLUnite(id) : O.ALIMENT_QT2[id])
        || T('minipixiz.fee.nourriture', 'de la nourriture'));
    }
    const j = tirer(L.SENT_GET_ITEM[h]);
    const brut = j === null ? null : L.dansLaLangue('SENT_GET_ITEM', [h, j]);
    if (brut === null || brut === undefined) return null;
    return poser(brut, 'item', L.getItemFamily(n, alea));
  }

  /**
   * upkeep — ce qui arrive à la fée pendant la nuit. Appelé une fois par jour
   * écoulé (Cm.updateTime).
   *
   * @param {boolean} libre  vraie si elle n'est PAS enfermée dans un bocal
   *                         (Cm.card.$current != son index)
   * @returns {{partie:boolean, messages:string[]}}
   */
  entretien(libre, ctx) {
    this.messages = [];
    const fs = this.fs;

    // Elle se régénère à hauteur de ce qu'elle a mangé : une fée à jeun ne
    // récupère rien, et finit par mourir. (Le calcul est celui de
    // `vieDeLaNuit`, que l'écran annonce au joueur.)
    const vieMax = this.vieDeLaNuit();
    fs.$life = Math.max(nombre(fs.$life), vieMax);
    if (vieMax === 0) {
      if (nombre(fs.$life) > 0) {
        this.dire(T('minipixiz.fee.tresFaim', '{nom} a vraiment très faim !', { nom: fs.$name }));
        fs.$life--;
      } else {
        // FaerieInfo.upkeep : c'est la fée LIBRE — celle restée au sac — qui
        // meurt dans son bocal, et celle qu'on trimballe qui s'enfuit. Le sens
        // surprend, mais c'est celui de l'original, à la lettre.
        this.dire(libre
          ? T('minipixiz.fee.morteDeFaim', '{nom} est morte de faim dans son bocal...', { nom: fs.$name })
          : T('minipixiz.fee.enfuieDeFaim', '{nom} s\'est enfuie car elle avait trop faim !', { nom: fs.$name }));
        return { partie: true, messages: this.messages };
      }
    } else if (nombre(fs.$hunger) < 10) {
      this.dire(T('minipixiz.fee.faim', '{nom} a faim !', { nom: fs.$name }));
    }

    // La faim descend de quatre par nuit : il faut la nourrir souvent.
    fs.$hunger = nombre(fs.$hunger) - 4;
    if (fs.$hunger <= 0) { fs.$hunger = 0; fs.$moral = nombre(fs.$moral) - 1; }

    // `libre` = elle n'est PAS celle que le joueur emmène (FaerieInfo.upkeep :
    // `flFree = $current != getFaerieIndex(fs)`). Celle qu'on trimballe s'use
    // d'un point de moral par nuit ; celle qui reste au calme se remet — mais
    // si son moral est déjà tombé sous trois, elle profite de la nuit pour
    // s'en aller, et elle quitte la fiche pour de bon.
    if (!libre) {
      fs.$moral = nombre(fs.$moral) - 1;
    } else {
      if (nombre(fs.$moral) < 10) fs.$moral = nombre(fs.$moral) + 1;
      // UPKEEP_MORAL_PLANCHER : le test précède le redressement à zéro.
      if (nombre(fs.$moral) < 3) {
        this.dire(T('minipixiz.fee.enfuie', '{nom} s\'est enfuie pendant la nuit !', { nom: fs.$name }));
        return { partie: true, messages: this.messages };
      }
    }
    if (nombre(fs.$moral) <= 0) fs.$moral = 0;

    // Ce qui suit demande de connaître les AUTRES fées : on ne le fait donc que
    // si l'appelant a passé la fiche du joueur.
    if (ctx && ctx.carte) {
      this.jouerLesTravers(ctx);
      this.tirerLHumeur(ctx);
    }

    return { partie: false, messages: this.messages };
  }

  /**
   * Les travers de caractère, une fois la nuit tombée. Ils sont rares — une fée
   * sur soixante est cleptomane, une sur cent cannibale — mais ce sont eux
   * qu'on raconte. Ils n'agissent qu'entre fées LIBRES : une fée en mission est
   * ailleurs.
   */
  jouerLesTravers(ctx) {
    const bl = this.fs.$behaviour || [];
    for (let i = 0; i < bl.length; i++) {
      if (bl[i] !== 1) continue;
      switch (i) {
        case PSYCHANALYSTE:
          if (ctx.entier(5) === 0) this.psychanalyser(ctx);
          break;
        case CANNIBALISME:
          if (nombre(this.fs.$hunger) === 0 && nombre(this.fs.$life) <= 1) this.devorer(ctx);
          break;
        case CLEPTOMANIE:
          if (ctx.entier(3) === 0) this.voler(ctx);
          break;
        case APATHIE:
          break;                        // son effet est dans l'humeur
        case SCHIZOPHRENIE:
          if (ctx.entier(10) === 0) this.echangerSesCaracs();
          break;
        default: break;
      }
    }
  }

  // Les sœurs disponibles, dans un ordre brassé (Tools.shuffle).
  soeurs(ctx) {
    const l = (ctx.carte.$faerie || []).filter((o) => o !== this.fs && o.$mission === null);
    for (let i = l.length - 1; i > 0; i--) {
      const j = ctx.entier(i + 1);
      const t = l[i]; l[i] = l[j]; l[j] = t;
    }
    return l;
  }

  // CANNIBALISME : elle ne s'en prend qu'à plus faible qu'elle, et il lui faut
  // le DOUBLE de niveau pour y arriver. Sinon, elle essaie et le raconte.
  devorer(ctx) {
    for (const fso of this.soeurs(ctx)) {
      if (nombre(this.fs.$level) > nombre(fso.$level) * 2) {
        this.dire(T('minipixiz.fee.devore', '{nom} a dévoré {autre}, elle se sent beaucoup mieux à présent.',
          { nom: this.fs.$name, autre: fso.$name }));
        this.fs.$hunger = nombre(this.fs.$hunger) + 15;
        ctx.effacer(fso);
        return;
      }
      if (nombre(this.fs.$level) > nombre(fso.$level)) {
        this.dire(T('minipixiz.fee.essayeDeManger', '{nom} a tellement faim qu\'elle a essayé de manger {autre} !!',
          { nom: this.fs.$name, autre: fso.$name }));
        return;
      }
    }
  }

  // CLEPTOMANIE : elle ÉCHANGE un objet — la victime perd le sien et récupère
  // ce que la voleuse avait dans la case visée, souvent rien.
  voler(ctx) {
    for (const fso of this.soeurs(ctx)) {
      let i0 = null, i1 = null;
      for (let n = 0; n < nombre(this.fs.$bagMax); n++) {
        if (i0 === null || !this.fs.$inv[n]) i0 = n;
      }
      for (let n = 0; n < nombre(fso.$bagMax); n++) {
        if (fso.$inv[n] !== null && fso.$inv[n] !== undefined) i1 = n;
      }
      if (i1 === null || i0 === null) continue;
      const id0 = this.fs.$inv[i0];
      const id1 = fso.$inv[i1];
      this.fs.$inv[i0] = id1;
      fso.$inv[i1] = (id0 === undefined) ? null : id0;
      this.dire(T('minipixiz.fee.vol', 'Pendant la nuit, {nom} a perdu l\'objet suivant : {objet}.',
        { nom: fso.$name, objet: ctx.nomObjet(id1) }));
      return;
    }
  }

  /**
   * PSYCHANALYSTE : elle devine les travers de ses sœurs et les annonce.
   *
   * PSY_BOUCLE_INFINIE — l'original écrit `for(var n=1; n<fso.$behaviour.length; i++)`
   * et incrémente `i` au lieu de `n` : la boucle ne se termine jamais et le jeu
   * se fige dès qu'une psychanalyste côtoie une autre fée. On corrige, avec en
   * prime le travers 0 (que le `n=1` sautait) et une seule annonce par sœur.
   */
  psychanalyser(ctx) {
    for (const fso of this.soeurs(ctx)) {
      const bl = fso.$behaviour || [];
      for (let n = 0; n < bl.length; n++) {
        if (bl[n] !== 1) continue;
        this.dire(T('minipixiz.fee.psychanalyse', '{nom} pense avoir décelé en {autre} une forme de {travers}.',
          // String() : le travers 5 (l'hypocondrie, que la naissance ne tire
          // jamais) n'a pas de nom — le jeu écrivait « undefined », on aussi.
          { nom: this.fs.$name, autre: fso.$name, travers: String(nomComportement(n)) }));
      }
    }
  }

  // SCHIZOPHRÉNIE : ses six caractéristiques permutent en bloc, force contre
  // intelligence. Une fée schizophrène n'est jamais la même deux jours de suite.
  echangerSesCaracs() {
    const l = this.fs.$carac.slice();
    for (let i = 0; i < 6; i++) this.fs.$carac[i] = nombre(l[(i + 3) % 6]);
    this.carac = this.fs.$carac.slice();
  }

  /**
   * L'humeur du matin. Une fée engourdie ou malade ne se bat pas de la journée
   * (isReadyForBattle) : c'est le seul aléa qui puisse gâcher une partie prévue.
   * L'apathie et l'hypocondrie la ramènent un jour sur trois, sans tirage.
   */
  tirerLHumeur(ctx) {
    const fs = this.fs;
    const bl = fs.$behaviour || [];
    const jour = nombre(ctx.jour);
    fs.$mood = [];
    const nom = { nom: fs.$name };
    if (ctx.entier(30) === 0) {
      this.dire(ctx.choisir([
        T('minipixiz.fee.endormie', '{nom} est un peu endormie aujourd\'hui !', nom),
        T('minipixiz.fee.laFete', '{nom} a un peu trop fait la fête hier soir.', nom),
        T('minipixiz.fee.nuitBlanche', '{nom} n\'a pas réussi à fermer l\'œil de la nuit.', nom),
        T('minipixiz.fee.malAuReveil', '{nom} a du mal à se réveiller ce matin.', nom),
        T('minipixiz.fee.pasLaForme', '{nom} n\'a pas du tout la forme ce matin.', nom),
      ]));
      fs.$mood[ENGOURDIE] = 1;
    } else if (bl[APATHIE] === 1 && jour % 3 === 0) {
      this.dire(T('minipixiz.fee.endormie', '{nom} est un peu endormie aujourd\'hui !', nom));
      fs.$mood[ENGOURDIE] = 1;
    }
    if (ctx.entier(50) === 0) {
      this.dire(ctx.choisir([
        T('minipixiz.fee.pasBien', '{nom} ne se sent pas très bien aujourd\'hui.', nom),
        T('minipixiz.fee.pasDansSonAssiette', '{nom} n\'est pas dans son assiette ce matin.', nom),
        T('minipixiz.fee.malade', '{nom} est malade aujourd\'hui, elle ne pourra pas vous aider.', nom),
        T('minipixiz.fee.fievre', '{nom} semble avoir de la fièvre ce matin.', nom),
      ]));
      fs.$mood[MALADE] = 1;
    } else if (bl[HYPOCONDRIE] === 1 && jour % 3 === 1) {
      this.dire(T('minipixiz.fee.pasBien', '{nom} ne se sent pas très bien aujourd\'hui.', nom));
      fs.$mood[MALADE] = 1;
    }
  }

  // Ce qu'il faut au client pour la dessiner.
  apparence() {
    const p = this.fs.$skin || [];
    // it.Color.faerieEffect écrit `fi.skin.col1` : une coloration portée
    // remplace la couleur de cheveux, sans toucher à la fiche.
    const cheveux = (this.couleurCheveux === null || this.couleurCheveux === undefined)
      ? nombre(p[1]) : this.couleurCheveux;
    return {
      num: nombre(p[0]) % 6,
      couleurs: [cheveux, nombre(p[2]), nombre(p[3])],
    };
  }

  /**
   * getMsgTaste — ce qu'elle aime et ce qu'elle déteste, dit avec ses mots.
   * C'est le texte que le jeu affiche quand on la regarde, et c'est par lui
   * qu'on apprend quoi lui donner.
   */
  gouts() {
    const O = (typeof module !== 'undefined' && module.exports)
      ? require('./items.js') : coffre.MinipixizObjets;
    const nom = (n) => (O && (O.quantite ? O.quantite(n) : O.QUANTITE[n])) || T('minipixiz.fee.ca', 'ça');
    const liste = (l) => enumerer(l.map(nom));
    const aime = (this.fs.$taste && this.fs.$taste[0]) || [];
    const deteste = (this.fs.$taste && this.fs.$taste[1]) || [];
    const p = { nom: this.fs.$name, aime: liste(aime), deteste: liste(deteste) };
    let str = '';
    if (aime.length) str += T('minipixiz.fee.aime', '{nom} aime {aime}. ', p);
    if (deteste.length) {
      str += aime.length ? T('minipixiz.fee.elleDeteste', 'Elle déteste {deteste}.', p)
        : T('minipixiz.fee.deteste', '{nom} déteste {deteste}.', p);
    }
    return str.trim();
  }

  // Les mêmes goûts, en deux listes de noms d'aliments (it.Food.NAME) : ce
  // que la fiche affiche en clair — « Aime : Glace, Brioche · Déteste : Pain ».
  goutsCourts() {
    const O = (typeof module !== 'undefined' && module.exports)
      ? require('./items.js') : coffre.MinipixizObjets;
    const nom = (n) => (O && (O.nomAliment ? O.nomAliment(n) : O.ALIMENTS[n])) || '?';
    return {
      aime: ((this.fs.$taste && this.fs.$taste[0]) || []).map(nom),
      deteste: ((this.fs.$taste && this.fs.$taste[1]) || []).map(nom),
    };
  }

  // Un résumé lisible, pour l'interface.
  etat() {
    return {
      nom: this.fs.$name,
      niveau: nombre(this.fs.$level),
      exp: nombre(this.fs.$exp),
      prochain: this.limiteExp(),
      vie: nombre(this.fs.$life), vieMax: this.vieMax(),
      mana: nombre(this.fs.$mana), manaMax: this.manaMax(),
      faim: nombre(this.fs.$hunger),
      moral: nombre(this.fs.$moral),
      carac: this.carac.slice(),
      pouvoirs: this.pouvoirs.slice(),
      sorts: this.sorts.slice(),
      prete: this.preteAuCombat(),
    };
  }
}

const API = {
  Fee, genererGraine, genererNom, enrichirGraine, chancesAtlas,
  CARAC, NOM_CARAC, RESUME_CARAC, NB_CARAC, CARAC_MAX, NIVEAU_MAX, SORTS_DE_NAISSANCE,
  nomCarac, resumeCarac, nomComportement,
  NOM_COMPORTEMENT, RARETE_COMPORTEMENT,
  PSYCHANALYSTE, CANNIBALISME, CLEPTOMANIE, APATHIE, SCHIZOPHRENIE, HYPOCONDRIE,
  ENGOURDIE, MALADE, SYLLABES_1, SYLLABES_2,
};

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizFee = API;

})(typeof window !== 'undefined' ? window : globalThis);

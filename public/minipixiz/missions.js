/*
 * Minipixiz (miniTroll) — les missions de Gromelin.
 *
 * Traduction de Mission.mt (l'écran) et de ce que Cm en garde.
 *
 * C'est la seule façon de gagner des objets sans jouer. On confie une ou
 * plusieurs fées à Gromelin, elles partent pour trois à trente jours, et au
 * retour on gagne — ou pas. Pendant tout ce temps elles ne sont plus là : ni
 * pour courir en forêt, ni pour manger, ni pour déprimer.
 *
 * ── Le texte ──
 *
 * Une mission n'est pas écrite, elle est ASSEMBLÉE. Le canevas dit
 * « Libérer $victims du terrible $badName » ; la GRAINE, tirée une fois pour
 * toutes à la génération, choisit dans chaque liste de mots. La même mission
 * raconte donc toujours la même histoire, d'une visite à l'autre — sans que la
 * sauvegarde ait à retenir une phrase.
 *
 * La graine se transforme entre deux mots :
 *
 *     mot = liste[graine % liste.length]
 *     graine = (graine²) % (10000 + mot.length)
 *
 * C'est rudimentaire, et c'est justement pour ça qu'il faut le reproduire au
 * caractère près : une mission tirée par le SWF et relue ici doit donner
 * exactement la même phrase.
 *
 * ── La réussite ──
 *
 * Chaque canevas dit quelles caractéristiques il met à l'épreuve. On fait la
 * moyenne sur les fées envoyées, on divise par la difficulté, et on obtient un
 * pourcentage — que le joueur voit AVANT d'accepter. Envoyer deux fées aide,
 * mais pas au double : le groupe compte pour `1 + (n-1)×0,3`, ce qui punit les
 * expéditions inutiles.
 */
'use strict';

(function (racine) {

// Les modules du jeu se rangent dans le COFFRE (coffre.js), pas sur `window` ;
// sans coffre (Node, les bacs à sable des tests, une page tierce), `racine`.
const coffre = racine.MinipixizCoffre || racine;

const sousNode = (typeof module !== 'undefined' && module.exports);
const L = sousNode ? require('./langue.js') : coffre.MinipixizLangue;
const O = sousNode ? require('./items.js') : coffre.MinipixizObjets;
const F = sousNode ? require('./faerie.js') : coffre.MinipixizFee;

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const borner = (a, v, b) => Math.min(Math.max(a, v), b);

// LES LANGUES (/js/i18n.js, chargé en tête de page). FPI18n est cherché à
// CHAQUE appel ; sans lui — sous Node, au serveur et aux tests —, le français,
// gabarits remplis.
function remplir(s, p) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m));
}
function T(cle, fr, p) {
  const I = racine.FPI18n;
  return I && I.T ? I.T(cle, fr, p) : remplir(fr, p);
}

// Mission.getNameList : les jetons à remplacer, dans CET ordre. Il compte —
// `$2fromLocation` doit passer avant `$fromLocation`, sans quoi le remplacement
// du second couperait le premier en deux.
const JETONS = [
  ['$thief', 'WORD_THIEF'],
  ['$kingdom', 'WORD_KINGDOM'],
  ['$history', 'WORD_HISTORY'],
  ['$funGame', 'WORD_FUN_GAME'],
  ['$longTime', 'WORD_LONG_TIME'],
  ['$victims', 'WORD_VICTIMS'],
  ['$2fromLocation', 'WORD_FROM_LOCATION'],
  ['$fromLocation', 'WORD_FROM_LOCATION'],
  ['$2atLocation', 'WORD_AT_LOCATION'],
  ['$atLocation', 'WORD_AT_LOCATION'],
  ['$badName', 'WORD_BAD_NAME'],
  ['$actionPastFun', 'WORD_ACTION_PAST_FUN'],
  ['$lostObject', 'WORD_LOST_OBJECT'],
  ['$period', 'WORD_PERIOD'],
  ['$super', 'WORD_SUPER'],
  ['$fromInvader', 'WORD_FROM_INVADER'],
];

/**
 * Le tirage semé de Mission.mt. Un objet, parce que la graine se transforme à
 * chaque mot pris et que l'ordre des prises fait toute la phrase.
 */
class Semeur {
  constructor(graine) { this.graine = nombre(graine); }

  // `rang` retient la case tirée : c'est par lui que la phrase passe d'une
  // langue à l'autre (voir motsDansLaLangue).
  mot(liste) {
    if (!liste || liste.length === 0) { this.rang = null; return ''; }
    this.rang = this.graine % liste.length;
    const s = liste[this.rang];
    this.graine = Math.floor(Math.pow(this.graine, 2) % (10000 + s.length));
    return s;
  }

  // Mission.getSeedFaerieName : deux syllabes, prises à la même graine — les
  // deux listes n'ayant pas la même longueur, on n'obtient pas deux fois la
  // même moitié.
  nomDeFee() {
    const p0 = L.nameSyl0[this.graine % L.nameSyl0.length];
    const p1 = L.nameSyl1[this.graine % L.nameSyl1.length];
    const s = p0 + p1;
    this.graine = Math.floor(Math.pow(this.graine, 2) % (10000 + s.length));
    return s;
  }
}

/**
 * Mission.getNameList — la table de remplacement d'une mission, tirée de sa
 * graine. On la construit une seule fois : les quatre phrases (titre, énoncé,
 * réussite, échec) partagent les mêmes mots, ce qui fait qu'elles se répondent.
 */
function motsDeLaMission(graine) {
  const s = new Semeur(graine);
  const table = [];
  for (const [jeton, cle] of JETONS) table.push([jeton, s.mot(L[cle])]);
  table.push(['$2faerieName', s.nomDeFee()]);
  table.push(['$faerieName', s.nomDeFee()]);
  return table;
}

/**
 * LA MÊME TABLE, DANS LA LANGUE DU JOUEUR.
 *
 * La graine tourne sur les mots FRANÇAIS — c'est leur LONGUEUR qui la
 * transforme d'un mot au suivant, et une mission doit raconter la même
 * histoire dans les deux langues. On retient donc le RANG de chaque mot tiré,
 * et l'on prend le mot de même rang dans la liste traduite
 * (minipixiz.langue.WORD_*, cf. MinipixizLangue.dansLaLangue). Les noms de
 * fées ne se traduisent pas. Sans traduction, c'est motsDeLaMission.
 */
function motsDansLaLangue(graine) {
  const s = new Semeur(graine);
  const table = [];
  for (const [jeton, cle] of JETONS) {
    const fr = s.mot(L[cle]);
    table.push([jeton, s.rang === null ? fr : L.dansLaLangue(cle, [s.rang])]);
  }
  table.push(['$2faerieName', s.nomDeFee()]);
  table.push(['$faerieName', s.nomDeFee()]);
  return table;
}

/**
 * Mission.getMissionText — remplace, dans l'ordre.
 *
 * `$faerieName` restant après la table est remplacé par un nom TIRÉ AU HASARD à
 * chaque affichage, dans l'original (Cm.genFaerieName). Ce n'est pas une
 * négligence : la table le pose déjà, et ce dernier passage n'attrape que les
 * occurrences en trop. On garde le geste, avec le tirage de l'appelant pour
 * rester reproductible.
 */
function texte(canevas, table, alea) {
  let s = canevas;
  for (const [jeton, mot] of table) s = s.split(jeton).join(mot);
  if (s.indexOf('$faerieName') >= 0) {
    s = s.split('$faerieName').join(F.genererNom(alea || Math.random));
  }
  return s;
}

/*
 * LE GABARIT TRADUIT. L'anglais range ses articles et ses prépositions dans
 * ses propres canevas (« the $victims of $fromLocation »), et non dans les
 * listes de mots comme le français (« les nains du moulin ») : chaque langue
 * fait sa grammaire chez elle. Il lui faut une chose de plus — la MAJUSCULE
 * d'un mot posé en tête de phrase : « $Kingdom » rend « The kingdom of… » là
 * où « $kingdom » rend « the kingdom of… ». Ce jeton n'existe pas dans les
 * canevas français : ce passage ne change pas un octet de leurs phrases.
 */
const majuscule = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
function texteDansLaLangue(canevas, table, alea) {
  let s = canevas;
  for (const [jeton, mot] of table) {
    const Jeton = '$' + majuscule(jeton.slice(1));
    if (Jeton !== jeton && s.indexOf(Jeton) >= 0) s = s.split(Jeton).join(majuscule(mot));
    s = s.split(jeton).join(mot);
  }
  if (s.indexOf('$faerieName') >= 0) {
    s = s.split('$faerieName').join(F.genererNom(alea || Math.random));
  }
  return s;
}

/**
 * Ce que l'écran de Gromelin affiche pour une mission proposée.
 *
 * En FRANÇAIS, toujours : c'est d'ici que `accepter` tire la phrase de fin
 * qu'il range dans la sauvegarde ($mis[].$string, que le SWF du bureau relit
 * telle quelle). L'écran, lui, passe par decrireDansLaLangue.
 *
 * @param {Array} info  [difficulté, type, jours, cadeau, graine]
 */
function decrire(info, alea) {
  const canevas = L.MISSION[info[1]] || L.MISSION[0];
  const table = motsDeLaMission(info[4]);
  const objet = O.info(info[3]);
  return {
    titre: texte(canevas.desc[0], table, alea),
    enonce: texte(canevas.desc[1], table, alea)
      .split('$day').join(info[2] + ' jours')
      .split('$dif').join(L.MISSION_DIF[info[0]] || ''),
    reussite: texte(canevas.desc[2], table, alea),
    echec: texte(canevas.desc[3], table, alea),
    type: canevas.type,
    rang: (L.MISSION_DIF_RANK[info[0]] || '').trim(),
    difficulte: info[0],
    jours: info[2],
    cadeau: info[3],
    nomCadeau: objet ? objet.nom : '?',
    test: canevas.test,
  };
}

/**
 * Ce que l'écran affiche, dans la langue du joueur : les canevas traduits
 * (minipixiz.langue.MISSION), les mots de même rang (motsDansLaLangue), la
 * difficulté, la durée et le nom du type. Tout le reste — le rang, les jours,
 * le cadeau, ce que la mission met à l'épreuve — est celui de `decrire`. Sans
 * traduction, c'est `decrire` au caractère près.
 */
function decrireDansLaLangue(info, alea) {
  const d = decrire(info, alea);
  const type = L.MISSION[info[1]] ? info[1] : 0;
  const table = motsDansLaLangue(info[4]);
  const canevas = (k) => L.dansLaLangue('MISSION', [type, 'desc', k]);
  return Object.assign(d, {
    titre: texteDansLaLangue(canevas(0), table, alea),
    enonce: texteDansLaLangue(canevas(1), table, alea)
      .split('$day').join(T('minipixiz.mission.jours', '{n} jours', { n: info[2] }))
      .split('$dif').join(L.dansLaLangue('MISSION_DIF', [info[0]]) || ''),
    reussite: texteDansLaLangue(canevas(2), table, alea),
    echec: texteDansLaLangue(canevas(3), table, alea),
    type: L.dansLaLangue('MISSION', [type, 'type']),
  });
}

/**
 * LA PHRASE DE FIN, DANS LA LANGUE DU JOUEUR — celle que la nuit lit le jour
 * de l'échéance (nuit.js, validerMission).
 *
 * La sauvegarde garde la phrase FRANÇAISE, pas la graine ($mis[] = {$d,
 * $gift, $type, $string} : le format du SWF du bureau, qui la relit). Or la
 * phrase est entièrement fixée par le canevas ($type), l'issue (un cadeau, ou
 * rien) et la graine : on retrouve donc la graine en refaisant la phrase
 * française — dix mille graines au plus, la plage de Cm.genMissions —, puis on
 * écrit la même avec les mots traduits.
 *
 * @returns {string|null} la phrase traduite ; null sans traduction (le
 *          français), ou pour une phrase qu'aucune graine ne refait (une fiche
 *          d'une autre version) — l'appelant garde alors le français.
 */
const phrasesRetrouvees = new Map();
function phraseDeFinDansLaLangue(mis) {
  if (!mis || typeof mis.$string !== 'string') return null;
  const type = nombre(mis.$type);
  if (!L.MISSION[type]) return null;
  const k = (mis.$gift !== null && mis.$gift !== undefined) ? 2 : 3;
  const fr = L.MISSION[type].desc[k];
  const traduit = L.dansLaLangue('MISSION', [type, 'desc', k]);
  if (traduit === fr) return null;
  const cle = type + ':' + k + ':' + mis.$string;
  if (phrasesRetrouvees.has(cle)) return phrasesRetrouvees.get(cle);
  let trouve = null;
  for (let g = 0; g < 10000; g++) {
    if (texte(fr, motsDeLaMission(g)) === mis.$string) {
      trouve = texteDansLaLangue(traduit, motsDansLaLangue(g));
      break;
    }
  }
  phrasesRetrouvees.set(cle, trouve);
  return trouve;
}

/**
 * Mission.getCoef — les chances de réussite, entre 0 et 1.
 *
 * On fait la moyenne des caractéristiques éprouvées pour chaque fée, on
 * additionne, on divise par `1 + (n-1)×0,3` — un groupe rapporte, mais moins
 * que la somme de ses membres — puis par `2 + difficulté×2`.
 */
function chances(info, fiches, carte) {
  const canevas = L.MISSION[info[1]] || L.MISSION[0];
  const test = canevas.test;
  if (!fiches.length || !test.length) return 0;
  let somme = 0;
  for (const fs of fiches) {
    const fi = new F.Fee(fs, null, carte);
    let m = 0;
    for (const c of test) m += nombre(fi.carac[c]);
    somme += m / test.length;
  }
  const resultat = somme / (1 + (fiches.length - 1) * 0.3);
  return Math.min(resultat / (2 + info[0] * 2), 1);
}

/**
 * FaerieInfo.isAvailable + Mission.init — quelles fées Gromelin accepte.
 *
 * Deux conditions, et la seconde surprend : il faut que la fée soit DANS UN
 * BOCAL (`$pos != null`). « Je ne m'occupe que des fées correctement
 * conditionnées », dit-il. Une fée libre n'a pas de laisse, et il ne veut pas
 * courir après.
 */
function feesDisponibles(carte) {
  return (carte.$faerie || []).filter(
    (fs) => (fs.$mission === null || fs.$mission === undefined)
      && (fs.$pos !== null && fs.$pos !== undefined));
}

/**
 * Cm.addMission — le joueur accepte. Le sort en est jeté MAINTENANT : on tire
 * la réussite tout de suite et on range la phrase de fin dans la sauvegarde. Le
 * jour de l'échéance, il n'y aura plus qu'à la lire.
 */
function accepter(carte, index, fiches, alea, forcer) {
  const info = carte.$mission[index];
  if (!info || !fiches.length) return null;
  const d = decrire(info, alea);
  const c = chances(info, fiches, carte);
  const victoire = (forcer === undefined) ? ((alea || Math.random)() < c) : !!forcer;

  const id = carte.$mis.length;
  carte.$mis[id] = {
    $d: info[2],
    $gift: victoire ? info[3] : null,
    $type: info[1],
    $string: victoire ? d.reussite : d.echec,
  };
  for (const fs of fiches) {
    if (fs.$mission === null || fs.$mission === undefined) fs.$mission = id;
  }
  carte.$mission.splice(index, 1);
  carte.$stat.$misNum = nombre(carte.$stat.$misNum) + 1;
  return { id, victoire, chances: c, mission: carte.$mis[id], description: d };
}

/**
 * Mission.init — ce que Gromelin dit quand on frappe.
 *
 * Il ne travaille pas la nuit (getNightCoef < 0,2) et n'a rien à dire sans
 * missions : dans ces deux cas on toque dans le vide. Sinon il ouvre, et la
 * suite dépend de ce qu'on lui amène.
 */
function accueil(carte, coefNuit, dejaVu) {
  const dial = [];
  const nuit = (coefNuit === undefined) ? 0.5 : coefNuit;
  if (!carte.$mission || nuit < 0.2) {
    return {
      ouvre: false,
      dial: [T('minipixiz.gromelin.toc', 'Toc, toc...'), '...',
        T('minipixiz.gromelin.tocToc', 'Toc, toc, toc...'),
        T('minipixiz.gromelin.personne', 'Apparemment, il n\'y a personne...')],
    };
  }
  dial.push(T('minipixiz.gromelin.toc', 'Toc, toc...'));
  if (!dejaVu) {
    dial.push(T('minipixiz.gromelin.queFaisTu', 'Que fais-tu là petit homme ?'));
    if ((carte.$faerie || []).length > 0) {
      dial.push(T('minipixiz.gromelin.uneFee', 'Ho mais c\'est une fée que tu as là ?'));
      dial.push(T('minipixiz.gromelin.duTravail', 'J\'ai peut-être du travail pour tes fées...'));
    } else {
      dial.push(T('minipixiz.gromelin.pasIci', 'C\'est pas ici que tu trouveras une fée, tu ferais mieux d\'aller voir '
        + 'du côté du bassin...'));
    }
    dial.push(T('minipixiz.gromelin.envoieMoi', 'Si tu veux gagner de chouettes objets sans te fatiguer, envoie-moi tes fées...'));
    dial.push(T('minipixiz.gromelin.cePays', '...Je peux leur trouver du travail, je connais bien ce pays.'));
    dial.push(T('minipixiz.gromelin.reviens', 'Reviens me voir avec tes fées !'));
    dial.push(T('minipixiz.gromelin.conditionnees', 'Attention ! Je ne m\'occupe que des fées correctement conditionnées... '
      + 'Pas de fées sans bocal !'));
    return { ouvre: true, dial, missions: false };
  }
  if ((carte.$faerie || []).length === 0) {
    dial.push(T('minipixiz.gromelin.pasDeFees', 'Grrr... Reviens me voir quand tu auras des fées, petit homme...'));
    return { ouvre: true, dial, missions: false };
  }
  // Accepter une mission RETIRE l'offre de la liste (`accepter` la splice, comme
  // Cm.addMission), et les six ne se renouvellent qu'à la nuit. Prendre les
  // dernières vide donc le tableau — et un tableau vide n'est pas `null` : le
  // test d'entrée le laissait passer, la porte s'ouvrait, et le joueur se
  // retrouvait devant un parchemin nu sans un mot d'explication. Le jeu
  // d'origine a le même trou ; on le bouche du seul côté qui manquait.
  if (!(carte.$mission || []).length) {
    dial.push(T('minipixiz.gromelin.plusRien', 'Grumph... Je n\'ai plus rien sous la main aujourd\'hui.'));
    dial.push(T('minipixiz.gromelin.repasse', 'Repasse demain, j\'aurai retrouvé du travail pour tes fées.'));
    return { ouvre: true, dial, missions: false };
  }
  const libres = feesDisponibles(carte);
  if (libres.length === 0) {
    dial.push(T('minipixiz.gromelin.pourRien', 'Grumph.... Tu m\'as dérangé pour rien...'));
    dial.push(T('minipixiz.gromelin.pasPretes', 'Tu n\'as pas de fées prêtes à recevoir une mission...'));
    dial.push(T('minipixiz.gromelin.bocal', 'N\'oublie pas que je ne m\'occupe que des fées qui sont dans un bocal !'));
    return { ouvre: true, dial, missions: false };
  }
  dial.push(T('minipixiz.gromelin.voyons', 'Voyons voir...'));
  dial.push(T('minipixiz.gromelin.duBoulot', 'Mmmmhhh... J\'ai peut-être du boulot pour {fees}.',
    { fees: enumerer(libres.map((f) => f.$name)) }));
  dial.push(T('minipixiz.gromelin.rentre', 'Rentre donc à l\'intérieur...'));
  return { ouvre: true, dial, missions: true, fees: libres };
}

// « a, b et c » — la façon dont Gromelin et Cm.validateMission énumèrent.
// Le dernier lien est un mot de la langue : « a, b and c ».
function enumerer(noms) {
  const et = T('minipixiz.liste.et', ' et ');
  return noms.reduce((s, v, i) => {
    if (i === 0) return v;
    return s + (i === noms.length - 1 ? et : ', ') + v;
  }, '');
}

const API = {
  Semeur, motsDeLaMission, texte, decrire, chances, feesDisponibles, accepter,
  accueil, enumerer, JETONS,
  motsDansLaLangue, texteDansLaLangue, decrireDansLaLangue, phraseDeFinDansLaLangue,
};

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else coffre.MinipixizMissions = API;

})(typeof window !== 'undefined' ? window : globalThis);

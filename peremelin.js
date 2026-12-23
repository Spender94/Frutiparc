'use strict';
/*
 * PÈRE MELIN — le bonhomme des fêtes : bonnet rouge, barbe blanche, une hotte.
 * Le meneur le fait entrer dans un salon (« !peremelin », server.js) ; il
 * demande qui a été sage, écoute les réponses, et le meneur distribue les
 * cadeaux depuis sa fenêtre.
 *
 * Ce fichier ne contient QUE ce qu'on viendra retoucher de temps en temps :
 *   · ses RÉPLIQUES — plusieurs variantes par moment, une tirée à chaque
 *     fois. En ajouter une, c'est une ligne ici et sa traduction dans
 *     i18n-serveur/en/melin.js (la clé est `melin.<moment>.<rang>`) ;
 *   · les RÉPONSES qu'il sait entendre (`entend`).
 * (Rien ici ne doit dire d'où il vient ni qui il est : c'est un secret.)
 */

const REPLIQUES = {
  // Il entre. Deux lignes : son rire, puis qui il est.
  entree: [
    'Ho ho ho !',
    'Ho ho hooo !',
    'Ho ! Ho ! Ho !',
    'Ho ho ho… atchoum ! Ho ho !',
  ],
  bonjour: [
    'Bonjour mes petits frutiz ! C’est moi, Père Melin, descendu tout droit du Grand Nord avec ma hotte.',
    'Mes petits frutiz ! Père Melin est de passage, et sa hotte n’est pas encore vide.',
    'Approchez, mes petits frutiz, approchez ! Père Melin fait sa tournée.',
    'Bien le bonsoir, mes petits frutiz ! J’ai garé le traîneau devant le parc, je ne reste pas longtemps.',
  ],
  // LA QUESTION — toujours un « qui… ? », pour qu’on y réponde « moi ».
  question: [
    'Alors dites-moi… qui a été bien sage cette année ?',
    'Voyons voir… qui a été sage sur le parc ces derniers temps ?',
    'Qui parmi vous mérite un petit quelque chose de ma hotte ?',
    'Qui n’a pas dit un seul gros mot de l’année ? Hmm ? Qui ?',
    'Qui a été gentil avec ses petits camarades frutiz ?',
    'Qui veut un cadeau du Père Melin ?',
  ],
  // Personne n’a encore répondu, à mi-chemin.
  relance: [
    'Allons, pas de timides ! Qui a été sage ?',
    'Je n’entends rien sous ce bonnet… Qui a dit « moi » ?',
    'Ho ho, on se fait prier ? Qui a été sage, alors ?',
  ],
  // LES RÉPONSES FUSENT : sa réaction, juste AVANT de fouiller dans la hotte.
  // `foule` quand ils sont trois ou plus à avoir répondu, `peu` sinon.
  foule: [
    'Ola !! Héhé, pas tous en même temps !',
    'Ho ho ho, doucement, doucement ! Un à la fois, mes petits frutiz !',
    'Eh bien, eh bien ! Que de monde autour de ma hotte !',
    'Holà, on se calme ! Ma barbe n’y résistera pas !',
    'Du calme, du calme ! Il n’y en aura pas pour tout le monde, mais presque. Ho ho !',
    'Oh oh oh, quel vacarme ! J’en ai le bonnet de travers !',
  ],
  peu: [
    'Ah ! J’entends une petite voix par ici…',
    'Ho ho ! Voilà qui fait plaisir à entendre.',
    'Tiens, tiens… on a été sage, par ici ?',
    'Héhé, je savais bien qu’il y en avait au moins un !',
  ],
  // Puis il fouille.
  hotte: [
    'Ho ho ! Laissez-moi voir ce qu’il me reste dans ma hotte…',
    'Que de frutiz bien sages ! Voyons ce qui traîne au fond de la hotte…',
    'Hmm hmm… un instant, je fouille dans ma hotte…',
    'Très bien, très bien ! Il doit bien me rester quelque chose là-dedans…',
  ],
  // LE CADEAU, annoncé au Frutiz qui le reçoit : {nom}, et {cadeau} (l’icône
  // et le gras sont posés par le light autour de {cadeau}). Trois listes,
  // selon ce que dit sa fiche : un garçon (M), une fille (F), ou rien (N).
  cadeauM: [
    'Pour mon petit frutiz bien sage, @{nom} : {cadeau} !',
    'Tiens, @{nom}, mon grand : {cadeau} !',
    '@{nom} a été sage comme une image. Voilà pour lui : {cadeau} !',
    'Approche, @{nom}, mon garçon… pour toi : {cadeau} !',
    'Ho ho ho ! @{nom}, regarde ce que j’ai trouvé pour toi, mon petit : {cadeau} !',
    'Et pour @{nom}, qui l’a bien mérité, lui : {cadeau} !',
    'Ah, @{nom} ! Je t’avais gardé ça bien au chaud, mon bonhomme : {cadeau} !',
    'Tends les mains, @{nom}, mon petit frutiz… et hop : {cadeau} !',
  ],
  cadeauF: [
    'Pour ma petite frutiz bien sage, @{nom} : {cadeau} !',
    'Tiens, @{nom}, ma grande : {cadeau} !',
    '@{nom} a été sage comme une image. Voilà pour elle : {cadeau} !',
    'Approche, @{nom}, ma belle… pour toi : {cadeau} !',
    'Ho ho ho ! @{nom}, regarde ce que j’ai trouvé pour toi, ma petite : {cadeau} !',
    'Et pour @{nom}, qui l’a bien mérité, elle : {cadeau} !',
    'Ah, @{nom} ! Je t’avais gardé ça bien au chaud, ma jolie : {cadeau} !',
    'Tends les mains, @{nom}, ma petite frutiz… et hop : {cadeau} !',
  ],
  cadeauN: [
    'Pour @{nom}, qui a été bien sage : {cadeau} !',
    'Tiens, @{nom} : {cadeau} !',
    'Approche, @{nom}… pour toi : {cadeau} !',
    'Ho ho ho ! @{nom}, regarde ce que j’ai trouvé pour toi : {cadeau} !',
    'Et pour @{nom}, bien mérité : {cadeau} !',
    'Ah, @{nom} ! Je t’avais gardé ça bien au chaud : {cadeau} !',
    'Tends les mains, @{nom}… et hop : {cadeau} !',
  ],
  // Avec la console, dans une SECONDE phrase : le jeu qui va avec.
  jeu: [
    'Et puisqu’une console sans jeu ne servirait pas à grand-chose… voici un jeu : {cadeau} !',
    'Une console sans jeu, c’est un sapin sans boules ! Tiens, @{nom}, de quoi jouer : {cadeau} !',
    'Attends, @{nom}, ne file pas ! Il te faut un jeu pour aller avec : {cadeau} !',
    'Et pour ne pas regarder un écran vide, @{nom}… {cadeau} !',
    'Ho ho ! J’allais oublier le jeu qui va avec, @{nom} : {cadeau} !',
    'Et que serait une console sans son jeu ? Voilà pour toi, @{nom} : {cadeau} !',
  ],
  // Personne n’a répondu.
  personne: [
    'Ho ho… personne ? Tant pis, je repasserai. Soyez sages !',
    'Pas un seul frutiz sage ici ? Je garde ma hotte pleine, alors. Ho ho !',
    'Bon… je reviendrai quand vous serez réveillés. Ho ho ho !',
  ],
  // « DEMANDER » : le meneur lui fait demander à un tiré au sort ce qui lui
  // plairait dans la boutique…
  demande: [
    'Dis-moi, @{nom}, qu’est-ce qui te ferait plaisir dans la boutique ?',
    'Alors @{nom}… si tu pouvais choisir une chose dans la boutique, ce serait quoi ?',
    '@{nom}, approche ! Qu’as-tu repéré dans la boutique, ces temps-ci ?',
    'Ho ho ! @{nom}, souffle-moi à l’oreille ce que tu aimerais trouver dans la boutique.',
    'Voyons, @{nom}… y a-t-il un article de la boutique qui te fait de l’œil ?',
  ],
  // … ou, s'il n'a pas encore la console, si elle lui ferait plaisir.
  demandeFrusion: [
    'Dis-moi, @{nom}… une console toute neuve, ça te ferait plaisir ?',
    '@{nom}, j’ai peut-être une console toute neuve au fond de ma hotte. Ça te dirait ?',
    'Ho ho ! @{nom}, que dirais-tu d’une console toute neuve ?',
    'Alors @{nom}, on rêve d’une console toute neuve, cette année ?',
  ],
  // « GRUMPF! » : le meneur le fait ronchonner — pour temporiser pendant que
  // les frutiz répondent, ou qu'il fouille. Le masque glisse une seconde…
  grumpf: [
    'Grumpf ! J’ai pas tout mon temps, moi !',
    'Grumpf… ça traîne, ça traîne !',
    'Grumpf ! Vous croyez que ma hotte se vide toute seule ?',
    'Grumpf ! On ne va pas y passer la nuit, tout de même !',
    'Grumpf… toujours à faire attendre les vieux, ces frutiz.',
    'Grumpf ! J’ai les pieds gelés, dépêchez-vous un peu !',
    'Grumpf ! Plus vite que ça, bande de… hum.',
    'Grumpf ! Elle pèse, cette hotte, figurez-vous !',
  ],
  // … et il se reprend aussitôt, dans son rôle.
  reprise: [
    'Enfin, je veux dire… Ho ho ho ! Dépêchons, il y a plein de frutiz à gâter !',
    'Hum hum… pardon. Ho ho ho ! Prenez votre temps, mes petits frutiz, je suis là pour vous !',
    'Euh… Ho ho ho ! C’est la joie des fêtes qui me rend impatient, voilà tout !',
    'Ahem. Ho ho ho ! Ce doit être le froid du Grand Nord. Allez, on continue dans la bonne humeur !',
    'Enfin… Ho ho ho ! Ce que je voulais dire, c’est que j’ai hâte de vous gâter !',
    'Je… Ho ho ho ! Oubliez ça, mes petits frutiz. Joyeuses fêtes à tous !',
  ],
  // Il repart.
  adieu: [
    'Joyeux Noël mes petits frutiz ! Ho ho ho !',
    'Soyez sages, je repasse bientôt ! Ho ho ho !',
    'Allez, le traîneau m’attend. À très vite mes petits frutiz ! Ho ho !',
    'Ho ho ho ! Et n’oubliez pas : les frutiz sages sont les mieux servis !',
  ],
};

// Ce qu’il a dans la hotte — le nom qui s’écrit en gras dans le salon. Il part
// ENTRE DEUX MARQUES invisibles (U+2060) : c’est là que le light pose l’icône
// et le gras. Les traductions (i18n-serveur/en/melin.js) portent les mêmes.
const MARQUE = '\u2060';
const LOTS = {
  frusion: 'une Mini-Frusion',
  cartouche: 'une cartouche Mini-Corridor',
  cartouchePoulpi: 'une cartouche Poulpi',
  cartoucheCostomate: 'une cartouche Costomate Symphonie',
  kikooz: '{n} kikooz',
};

// Une variante au hasard, en TEXTE TRADUISIBLE (clé `melin.<moment>.<rang>`).
// SANS REDITE : chaque moment a son sac de phrases, vidé au hasard — une
// phrase ne revient qu'une fois toutes les autres dites. (Le pur hasard, sur
// quatre phrases, ressortait trois fois la même d'affilée.) L'annonce d'un
// cadeau au garçon et à la fille partage UN sac : la phrase n° i est la même
// tournure dans les deux listes.
const sacs = {};
function piocher(moment, n) {
  const cle = /^cadeau[MF]$/.test(moment) ? 'cadeauMF' : moment;
  let sac = sacs[cle];
  if (!sac || !sac.length) {
    sac = [];
    for (let i = 0; i < n; i++) sac.push(i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sac[i], sac[j]] = [sac[j], sac[i]]; }
    // La dernière dite ne rouvre pas le sac suivant.
    if (n > 1 && sac[sac.length - 1] === sacs[cle + ':dernier']) sac.unshift(sac.pop());
    sacs[cle] = sac;
  }
  const i = sac.pop();
  sacs[cle + ':dernier'] = i;
  return i % Math.max(1, n);
}
function replique(moment, p, hasard) {
  const liste = REPLIQUES[moment] || [];
  const i = hasard ? Math.floor(hasard() * liste.length) % Math.max(1, liste.length) : piocher(moment, liste.length);
  const t = { k: 'melin.' + moment + '.' + i, fr: liste[i] || '' };
  if (p) t.p = p;
  return t;
}
function lot(type, n) {
  const t = { k: 'melin.lot.' + type, fr: MARQUE + (LOTS[type] || type) + MARQUE };
  if (n !== undefined) t.p = { n };
  return t;
}

/*
 * LES RÉPONSES QU’IL ENTEND. La ligne est d’abord mise à nu : minuscules, sans
 * accents, sans ponctuation, lettres répétées réduites à une seule (« moiiii »
 * → « moi », « ouiii » → « oui » ; d’où « ausi », « presente »…). Puis :
 *   · une ligne trop longue (plus de 60 caractères) n’est pas une réponse ;
 *   · un refus (« pas moi », « non », « jamais »…) n’en est pas une ;
 *   · sinon il suffit qu’un des mots ou tournures de `OUI` y figure, ou que
 *     la ligne soit, à elle seule, l’un des mots de `SEULS`.
 */
const OUI = [
  // « moi » sous toutes ses formes
  'moi', 'mwa', 'moua', 'moa', 'moah', 'cmoi', 'bibi', 'mezigue', 'ma pomme',
  // oui
  'oui', 'ouais', 'ouai', 'ouep', 'yep', 'yes', 'yup', 'carement', 'evidement', 'bien sur', 'grave',
  // sage
  'sage', 'sages', 'gentil', 'gentile', 'gentils', 'mignon', 'adorable', 'un ange', 'exemplaire',
  // présent
  'present', 'presente', 'par ici', 'je suis la',
  // nous
  'nous tous', 'tout le monde',
  // le cadeau
  'cadeau', 'cadeaux', 'kdo', 'hote', 'je veux', 'j en veux', 'jen veux',
  // la politesse
  'stp', 'svp', 's il te plait', 's il vous plait', 'please', 'pls', 'plz',
  // en anglais
  'i did', 'i have', 'i was', 'gift', 'mine', 'me please', 'me too', 'pick me',
];
// Ceux-là ne comptent que SEULS sur la ligne : dans une phrase, ce sont des
// mots de tous les jours (« la », « me », « nous »…).
const SEULS = ['la', 'ici', 'nous', 'tous', 'je', 'me', 'us', 'here', 'good', 'nice', 'si'];
const NON = ['pas', 'non', 'nan', 'nope', 'jamais', 'aucun', 'personne', 'not', 'no', 'never', 'nobody'];
// La main levée, sans un mot.
const MAINS = /[\u270B\u{1F64B}\u{1F590}\u{1F44B}\u{1F91A}\u261D]|(^|\s)\\?o\/(\s|$)/u;

function nu(texte) {
  return String(texte || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/([a-z])\1+/g, '$1')
    .trim();
}
const contient = (ligne, tournure) => (' ' + ligne + ' ').includes(' ' + tournure + ' ');

function entend(texte) {
  const brut = String(texte || '');
  if (!brut.trim() || brut.length > 60) return false;
  const ligne = nu(brut);
  if (NON.some((m) => contient(ligne, m))) return false;
  if (MAINS.test(brut)) return true;
  return SEULS.includes(ligne) || OUI.some((m) => contient(ligne, nu(m)));
}

module.exports = { REPLIQUES, LOTS, OUI, SEULS, NON, MARQUE, replique, lot, entend, nu };

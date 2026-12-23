'use strict';
/*
 * DICTIONNAIRE ANGLAIS DU SERVEUR — PÈRE MELIN, le bonhomme des fêtes
 * (« PÈRE MELIN », server.js ; ses répliques françaises : peremelin.js).
 * Une clé par variante : `melin.<moment>.<rang>`, le rang de la réplique
 * française dans sa liste. En ajouter une là-bas, c'est en ajouter une ici.
 *
 * Les lots (`melin.lot.*`) partent ENTRE DEUX MARQUES invisibles (U+2060),
 * comme en français : c'est là que le light pose l'icône et le gras.
 */
const M = '\u2060';

module.exports = {
  'melin.entree.0': 'Ho ho ho!',
  'melin.entree.1': 'Ho ho hooo!',
  'melin.entree.2': 'Ho! Ho! Ho!',
  'melin.entree.3': 'Ho ho ho… achoo! Ho ho!',

  'melin.bonjour.0': 'Hello my little frutiz! It\'s me, Father Melin, straight down from the Far North with my sack.',
  'melin.bonjour.1': 'My little frutiz! Father Melin is passing through, and his sack isn\'t empty yet.',
  'melin.bonjour.2': 'Gather round, my little frutiz, gather round! Father Melin is on his rounds.',
  'melin.bonjour.3': 'Good evening, my little frutiz! I parked the sleigh outside the park, I can\'t stay long.',

  'melin.question.0': 'So tell me… who has been good this year?',
  'melin.question.1': 'Let\'s see… who has been good around the park lately?',
  'melin.question.2': 'Who among you deserves a little something from my sack?',
  'melin.question.3': 'Who hasn\'t said a single rude word all year? Hmm? Who?',
  'melin.question.4': 'Who has been kind to their little frutiz friends?',
  'melin.question.5': 'Who wants a present from Father Melin?',

  'melin.relance.0': 'Come on, don\'t be shy! Who has been good?',
  'melin.relance.1': 'I can\'t hear a thing under this hat… Who said "me"?',
  'melin.relance.2': 'Ho ho, playing hard to get? Who has been good, then?',

  // His reaction to the answers, right before he rummages (many / few).
  'melin.foule.0': 'Whoa!! Hehe, not all at once!',
  'melin.foule.1': 'Ho ho ho, easy, easy! One at a time, my little frutiz!',
  'melin.foule.2': 'Well, well! What a crowd around my sack!',
  'melin.foule.3': 'Steady on! My beard won\'t survive this!',
  'melin.foule.4': 'Calm down, calm down! There won\'t be enough for everyone, but nearly. Ho ho!',
  'melin.foule.5': 'Oh oh oh, what a racket! You\'ve knocked my hat sideways!',
  'melin.peu.0': 'Ah! I hear a little voice over here…',
  'melin.peu.1': 'Ho ho! Now that is nice to hear.',
  'melin.peu.2': 'Well, well… has someone been good around here?',
  'melin.peu.3': 'Hehe, I knew there was at least one!',

  'melin.hotte.0': 'Ho ho! Let me see what I have left in my sack…',
  'melin.hotte.1': 'So many good frutiz! Let\'s see what is lying at the bottom of the sack…',
  'melin.hotte.2': 'Hmm hmm… one moment, I\'m rummaging in my sack…',
  'melin.hotte.3': 'Very good, very good! There must be something left in here…',

  // To a boy (M), a girl (F), or when the profile does not say (N).
  'melin.cadeauM.0': 'For my good little frutiz, @{nom}: {cadeau}!',
  'melin.cadeauM.1': 'Here you go, @{nom}, my lad: {cadeau}!',
  'melin.cadeauM.2': '@{nom} has been good as gold. This is for him: {cadeau}!',
  'melin.cadeauM.3': 'Come closer, @{nom}, my boy… for you: {cadeau}!',
  'melin.cadeauM.4': 'Ho ho ho! @{nom}, look what I found for you, my little one: {cadeau}!',
  'melin.cadeauM.5': 'And for @{nom}, who truly earned it: {cadeau}!',
  'melin.cadeauM.6': 'Ah, @{nom}! I kept this nice and warm for you, my little man: {cadeau}!',
  'melin.cadeauM.7': 'Hold out your hands, @{nom}, my little frutiz… and there: {cadeau}!',
  'melin.cadeauF.0': 'For my good little frutiz, @{nom}: {cadeau}!',
  'melin.cadeauF.1': 'Here you go, @{nom}, my dear: {cadeau}!',
  'melin.cadeauF.2': '@{nom} has been good as gold. This is for her: {cadeau}!',
  'melin.cadeauF.3': 'Come closer, @{nom}, my girl… for you: {cadeau}!',
  'melin.cadeauF.4': 'Ho ho ho! @{nom}, look what I found for you, my little one: {cadeau}!',
  'melin.cadeauF.5': 'And for @{nom}, who truly earned it: {cadeau}!',
  'melin.cadeauF.6': 'Ah, @{nom}! I kept this nice and warm for you, my pretty one: {cadeau}!',
  'melin.cadeauF.7': 'Hold out your hands, @{nom}, my little frutiz… and there: {cadeau}!',
  'melin.cadeauN.0': 'For @{nom}, who has been very good: {cadeau}!',
  'melin.cadeauN.1': 'Here you go, @{nom}: {cadeau}!',
  'melin.cadeauN.2': 'Come closer, @{nom}… for you: {cadeau}!',
  'melin.cadeauN.3': 'Ho ho ho! @{nom}, look what I found for you: {cadeau}!',
  'melin.cadeauN.4': 'And for @{nom}, well earned: {cadeau}!',
  'melin.cadeauN.5': 'Ah, @{nom}! I kept this nice and warm for you: {cadeau}!',
  'melin.cadeauN.6': 'Hold out your hands, @{nom}… and there: {cadeau}!',

  'melin.personne.0': 'Ho ho… nobody? Never mind, I\'ll be back. Be good!',
  'melin.personne.1': 'Not one good frutiz in here? Then I keep my sack full. Ho ho!',
  'melin.personne.2': 'Well… I\'ll come back when you are awake. Ho ho ho!',

  'melin.demande.0': 'Tell me, @{nom}, what would you like from the shop?',
  'melin.demande.1': 'So @{nom}… if you could pick one thing from the shop, what would it be?',
  'melin.demande.2': '@{nom}, come closer! What have you had your eye on in the shop lately?',
  'melin.demande.3': 'Ho ho! @{nom}, whisper in my ear what you\'d love to find in the shop.',
  'melin.demande.4': 'Let\'s see, @{nom}… is there something in the shop that tempts you?',
  'melin.demandeFrusion.0': 'Tell me, @{nom}… would a brand new console make you happy?',
  'melin.demandeFrusion.1': '@{nom}, I may have a brand new console at the bottom of my sack. Fancy it?',
  'melin.demandeFrusion.2': 'Ho ho! @{nom}, what would you say to a brand new console?',
  'melin.demandeFrusion.3': 'So @{nom}, dreaming of a brand new console this year?',
  // The "Grumpf!" button: he grumbles… then catches himself.
  'melin.grumpf.0': 'Grumpf! I haven\'t got all day, you know!',
  'melin.grumpf.1': 'Grumpf… this is dragging on!',
  'melin.grumpf.2': 'Grumpf! Do you think my sack empties itself?',
  'melin.grumpf.3': 'Grumpf! We\'re not going to spend all night on this!',
  'melin.grumpf.4': 'Grumpf… always keeping old folks waiting, these frutiz.',
  'melin.grumpf.5': 'Grumpf! My feet are frozen, hurry up a bit!',
  'melin.grumpf.6': 'Grumpf! Faster than that, you bunch of… ahem.',
  'melin.grumpf.7': 'Grumpf! This sack is heavy, I\'ll have you know!',
  'melin.reprise.0': 'I mean… Ho ho ho! Let\'s hurry, there are plenty of frutiz to spoil!',
  'melin.reprise.1': 'Ahem… sorry. Ho ho ho! Take your time, my little frutiz, I\'m here for you!',
  'melin.reprise.2': 'Er… Ho ho ho! It\'s the holiday cheer making me impatient, that\'s all!',
  'melin.reprise.3': 'Ahem. Ho ho ho! Must be the cold of the Far North. Come on, let\'s carry on in good spirits!',
  'melin.reprise.4': 'I mean… Ho ho ho! What I meant is that I can\'t wait to spoil you!',
  'melin.reprise.5': 'I… Ho ho ho! Forget that, my little frutiz. Happy holidays to all!',
  // With the console, in a second line: the game that goes with it.
  'melin.jeu.0': 'And since a console without a game wouldn\'t be much use… here is a game: {cadeau}!',
  'melin.jeu.1': 'A console without a game is a tree without baubles! Here, @{nom}, something to play: {cadeau}!',
  'melin.jeu.2': 'Wait, @{nom}, don\'t run off! You need a game to go with it: {cadeau}!',
  'melin.jeu.3': 'And so you don\'t stare at an empty screen, @{nom}… {cadeau}!',
  'melin.jeu.4': 'Ho ho! I nearly forgot the game that goes with it, @{nom}: {cadeau}!',
  'melin.jeu.5': 'And what would a console be without its game? Here you go, @{nom}: {cadeau}!',
  'melin.adieu.0': 'Merry Christmas my little frutiz! Ho ho ho!',
  'melin.adieu.1': 'Be good, I\'ll be back soon! Ho ho ho!',
  'melin.adieu.2': 'Off I go, the sleigh is waiting. See you very soon my little frutiz! Ho ho!',
  'melin.adieu.3': 'Ho ho ho! And remember: good frutiz get the best presents!',

  'melin.lot.frusion': M + 'a Mini-Frusion' + M,
  'melin.lot.cartouche': M + 'a Mini-Corridor cartridge' + M,
  'melin.lot.cartouchePoulpi': M + 'a Poulpi cartridge' + M,
  'melin.lot.cartoucheCostomate': M + 'a Costomate Symphonie cartridge' + M,
  'melin.lot.kikooz': M + '{n} kikooz' + M,
};

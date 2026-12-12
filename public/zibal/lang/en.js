/*
 * DICTIONNAIRE ANGLAIS — ZIBAL (public/zibal/index.html, game.js).
 *
 * Chargé par FPI18n.charger('/zibal/lang/{lang}.js') seulement quand la page
 * est en anglais ; le français reste écrit dans le code (argument de repli de
 * T()). Une clé absente retombe sur le français. Les entrées en { one, other }
 * sont des pluriels (T.n).
 *
 * Les messages du JEU (zibal.msg.*, zibal.titre.*, zibal.papillon.*) sont ceux
 * de son auteur, passés par T() à l'intégration (scripts/zibal-integrer.js) ;
 * ils s'écrivent sur le canvas, en une ligne : on les garde courts. « Grotte »
 * se dit CAVE, « chute » (une vie perdue : la grotte recommence) FALL.
 */
FPI18n.ajouter('en', {
  // ── Le jeu : chargement, pannes ─────────────────────────────────────────
  'zibal.chargement': 'Loading…',
  'zibal.chargementGrotte': 'Loading the cave…',
  'zibal.erreur': 'Oops, something went wrong.',
  'zibal.recharger': 'Reload',
  'zibal.grotteImpossible': 'This cave could not be created ({erreur}). Try another seed.',

  // ── Le jeu : le titre de la grotte, en haut de l'écran ──────────────────
  'zibal.titre.classique': 'Cave {n} / {total}',
  'zibal.titre.defi': 'Cave of the day {n} / {total}',
  'zibal.titre.generee': 'Generated cave no. {n}',
  'zibal.titre.eau': 'Rising water no. {n}',
  'zibal.titre.espaces': 'Open skies no. {n}',
  'zibal.titre.sombre': ' · dark cave',

  // ── Le jeu : les messages en cours de partie ────────────────────────────
  'zibal.msg.portail': 'The portal is open!',
  'zibal.msg.fruits': { one: '{n} fruit left', other: '{n} fruits left' },
  'zibal.msg.cachette': 'A hideout!',
  'zibal.msg.passage': 'A secret passage!',
  'zibal.msg.escargot': 'Snail caught!',
  'zibal.msg.eau': 'The water is rising!',
  'zibal.msg.sauve': 'You saved {nom}!',
  'zibal.msg.bebes': { one: 'Baby saved!', other: '{n} babies saved!' },
  'zibal.msg.noyes': { one: 'Oh no… a baby drowned', other: 'Oh no… {n} babies drowned' },

  // ── Le jeu : les papillons ──────────────────────────────────────────────
  'zibal.papillon.heal': 'Fully healed!',
  'zibal.papillon.shield': 'Shield!',
  'zibal.papillon.door': 'The portal opens!',
  'zibal.papillon.star': 'Invincible for 10 s!',
  'zibal.papillon.magnet': 'Fruit magnet for 60 s!',
  'zibal.papillon.stamina': 'Stamina +50%!',

  // ── Le jeu : les outils d'essai de l'auteur (modes libres) ──────────────
  'zibal.test.camera': 'Free camera: arrows / WASD or drag',
  'zibal.test.invincible': 'Invincible',

  // ── Le menu ─────────────────────────────────────────────────────────────
  'zibal.menu.jouer': 'Play',
  'zibal.menu.jouerSous': 'a new cave on every level',
  'zibal.menu.eau': 'Rising water',
  'zibal.menu.eauSous': 'climb before it catches you',
  'zibal.menu.espaces': 'Open skies',
  'zibal.menu.espacesSous': 'floating islands in the void',
  'zibal.menu.reprendre': 'resume at no. {n}',
  'zibal.menu.graine': 'Seed',
  'zibal.menu.nouvelleGen': 'New generated game',
  'zibal.menu.nouvelleEau': 'New “Rising water” game',
  'zibal.menu.nouvelleEspaces': 'New “Open skies” game',
  'zibal.menu.aide': 'Click / tap: throw the oldest leg at the crosshair · Space: let go · R: restart · Esc: menu',
  'zibal.credit': '“Zibal 2”, a remake by Sykka7 — after Zibal, by Motion Twin (Frutiparc, 2002)',

  // ── Le défi du jour ─────────────────────────────────────────────────────
  'zibal.defi.titre': 'Daily Challenge',
  'zibal.defi.indisponible': 'the server is not answering: try again in a moment',
  'zibal.defi.sous': 'today’s {n} caves, the same for everyone — against the clock',
  'zibal.defi.sousInvite': 'today’s {n} caves, against the clock',
  'zibal.defi.sousLibre': 'today’s {n} caves, against the clock — unranked',
  'zibal.defi.sousEssai': 'today’s {n} caves, against the clock — for practice, unranked',
  'zibal.essai': 'Experimental version: the game is not finished. Try it freely; it does not count in the Challenge yet.',
  'zibal.fin.essai': 'experimental version: this time is not ranked',
  'zibal.defi.sousRepos': 'practice — Zibal is back in the Challenge on {date}',
  'zibal.defi.sousRecord': 'your best time today: {temps}',
  'zibal.defi.preparation': 'Getting the challenge ready…',

  // ── Le menu ouvert en plein défi ────────────────────────────────────────
  'zibal.pause.titre': 'Cave of the day {n} / {total}',
  'zibal.pause.chrono': 'The clock is still running!',
  'zibal.pause.reprendre': 'Resume',
  'zibal.pause.abandon': 'Give up',

  // ── L'écran de fin du défi ──────────────────────────────────────────────
  'zibal.fin.bravo': { one: 'Well done! Today’s cave in', other: 'Well done! Today’s {n} caves in' },
  'zibal.fin.morts': { one: '{n} fall on the way', other: '{n} falls on the way' },
  'zibal.fin.sansMort': 'without a single fall!',
  'zibal.fin.rejouer': 'Play the challenge again',
  'zibal.fin.menu': 'Menu',
  'zibal.fin.invite': 'sign up to enter today’s ranking',
  'zibal.fin.connecte': 'log in to save your time',
  'zibal.fin.entrainement': ': that one was for practice',
  'zibal.fin.nonEnregistre': 'time NOT saved: {motif}',
  'zibal.fin.enAttente': 'time on hold: server unreachable, trying again in a few seconds…',
  'zibal.fin.envoi': 'sending your time…',
  'zibal.fin.classe': 'in today’s ranking',
  'zibal.fin.classePremier': 'in today’s ranking — no. 1 for now!',
  'zibal.fin.classeRang': 'in today’s ranking — no. {rang} for now',
  'zibal.fin.meilleurReste': 'your best time today is still {temps}',

  // ── Les refus du serveur ────────────────────────────────────────────────
  'zibal.motif.session': 'your session has expired — log in again, then replay',
  'zibal.motif.reseau': 'the server did not answer',
  'zibal.motif.jeton': 'game not recognised by the server',
  'zibal.motif.dejaRendu': 'this game has already been submitted',
  'zibal.motif.jour': 'game started before midnight: it does not count for the new day’s Challenge',
  'zibal.motif.temps': 'the server rejected this time',
  'zibal.motif.repos': 'Zibal is not in the Challenge at the moment',
  'zibal.motif.exclu': 'your account is not being ranked on this game at the moment',
});

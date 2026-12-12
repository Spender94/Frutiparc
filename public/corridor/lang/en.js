/*
 * DICTIONNAIRE ANGLAIS — MINICORRIDOR (public/corridor/index.html, corridor.js).
 *
 * Chargé par FPI18n.charger('/corridor/lang/{lang}.js') seulement quand la
 * page est en anglais ; le français reste celui du SWF (les tracés du jeu) et
 * du code (argument de repli de T()). Une clé absente retombe sur le français.
 *
 * LES TEXTES DU JEU. Ceux du SWF sont de deux sortes (voir
 * scripts/minicorridor-integrer.js) :
 *
 *   · `corridor.texte.<id>` — les tracés dans la police embarquée (« Perdu ! »,
 *     « Felicitation ! »…). Cette police ne porte que les lettres dont le jeu
 *     français avait besoin :  ! . 0-9 : C F M P a c d e g h i j l m n o p r s
 *     t u v è é. Les traductions sont écrites AVEC CES LETTRES-LÀ (pas de b, f,
 *     k, w, y… : « Congrats ! », pas « Well done ! ») ; une lettre absente
 *     s'écrirait en Verdana au milieu du mot. Un libellé qui finit par « : »
 *     reste collé à la valeur qui le suit ; les autres sont centrés.
 *     Même contrainte pour `corridor.sansRang`, que le panneau écrit à la
 *     place d'un rang.
 *   · `corridor.champ.<id>` — les champs en Verdana (boutons, écran d'aide) :
 *     n'importe quel texte, « \n » sépare deux lignes.
 */
FPI18n.ajouter('en', {
  // ── Le jeu : les tracés dans la police du SWF ───────────────────────────
  'corridor.texte.8': 'Crashed !',            // « Perdu ! » (l'ombre claire)
  'corridor.texte.16': 'Crashed !',           // « Perdu ! »
  'corridor.texte.17': 'the ship is gone',    // « le vaisseau est détruit »
  'corridor.texte.18': 'the ship is gone',
  'corridor.texte.20': 'Congrats !',          // « Felicitation ! »
  'corridor.texte.23': 'Congrats !',
  'corridor.texte.21': 'position :',          // « votre position : »
  'corridor.texte.24': 'position :',
  'corridor.sansRang': 'none',                // « aucune »

  // ── Le jeu : les boutons ────────────────────────────────────────────────
  'corridor.champ.12': 'Back',
  'corridor.champ.14': 'Back',
  'corridor.champ.36': 'Play!',
  'corridor.champ.37': 'Play!',
  'corridor.champ.39': 'Help',
  'corridor.champ.40': 'Help',

  // ── Le jeu : l'écran d'aide ─────────────────────────────────────────────
  'corridor.champ.45': 'GOAL:',
  'corridor.champ.55': 'Fly the ship to the end of the tunnel.\n(yes, yes, the tunnel does have an end)',
  'corridor.champ.56': 'Score points by accelerating.\nLose points by scraping the walls.',
  'corridor.champ.47': 'If you ever doubt it, though, at the critical moment you can\npress Enter to bank your score and leave the tunnel.',
  'corridor.champ.48': 'CONTROLS:',
  'corridor.champ.49': 'Up and down keys:',
  'corridor.champ.50': 'climb and dive',
  'corridor.champ.51': 'Space bar:',
  'corridor.champ.52': 'accelerate',
  'corridor.champ.53': 'Enter key:',
  'corridor.champ.54': 'bank the run',

  // ── La page : sous le jeu ───────────────────────────────────────────────
  'corridor.aide.clavier': 'Up / down: climb and dive · Space: accelerate · Enter: bank your score.',
  'corridor.aide.doigt': 'By touch: drag to aim, right half to accelerate, two fingers to bank.',
  'corridor.points': '{n} pts',
  'corridor.record': 'your best score today: {record}',
  'corridor.envoi': 'sending your score…',
  'corridor.enAttente': 'score on hold: server unreachable, trying again in a few seconds…',
  'corridor.classe': '{points} — in today’s ranking',
  'corridor.meilleurReste': '{points} — your best today is still {record}: the ranking keeps the best',
  'corridor.nonEnregistre': 'score NOT saved: {motif}',
  'corridor.perdu': 'ship destroyed: nothing to rank — bank (Enter) before you lose it all',
  'corridor.invite': '{points} — sign up to enter today’s ranking',
  'corridor.connecte': '{points} — log in to save your score',
  'corridor.repos': 'MiniCorridor is not in the Challenge at the moment: no daily ranking',
  'corridor.reposRetour': 'MiniCorridor is resting for now: no daily ranking — back in the Challenge on {date}',

  // ── Les refus du serveur ────────────────────────────────────────────────
  'corridor.motif.session': 'your session has expired — log in again, then replay',
  'corridor.motif.reseau': 'the server did not answer',
  'corridor.motif.jeton': 'game not recognised by the server',
  'corridor.motif.dejaRendu': 'this game has already been submitted',
  'corridor.motif.jour': 'game started before midnight: it does not count for the new day’s Challenge',
  'corridor.motif.score': 'the server rejected this score',
  'corridor.motif.debit': 'too many games at once — take a minute',
  'corridor.motif.exclu': 'your account is not being ranked on this game at the moment',
});

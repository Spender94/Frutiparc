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
 *   · `corridor.champ.<id>` — les champs en Verdana repris du SWF (boutons,
 *     titres de l'écran Options) : n'importe quel texte, « \n » sépare deux
 *     lignes.
 *   · `corridor.v.*` et `corridor.touche.*` — les textes que le jeu écrit
 *     lui-même en Verdana depuis sa version du 13 décembre 2026 (l'écran
 *     Options, la pause, les noms des touches) et la zone du pouce du parc :
 *     n'importe quel texte.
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
  'corridor.v.options': 'Options',

  // ── Le jeu : l'écran Options (le but, les touches) ──────────────────────
  'corridor.champ.45': 'GOAL:',
  'corridor.champ.48': 'CONTROLS:',
  'corridor.v.but.0': 'Steer the ship through the tunnel without touching the walls.',
  'corridor.v.but.1': 'Accelerate to score points.',
  'corridor.v.but.2': 'Hitting the walls costs you points.',
  'corridor.v.but.3': 'Bank the run before the tunnel closes up!',
  'corridor.v.action.up': 'Climb:',
  'corridor.v.action.down': 'Dive:',
  'corridor.v.action.boost': 'Accelerate:',
  'corridor.v.action.validate': 'Bank the run:',
  'corridor.v.action.pause': 'Pause:',
  'corridor.v.appuyez': 'Press a key…',
  'corridor.v.parDefaut': 'Default',
  // Les noms des touches (« Espace », « Flèche haut »…).
  'corridor.touche.Space': 'Space',
  'corridor.touche.Enter': 'Enter',
  'corridor.touche.ArrowUp': 'Up arrow',
  'corridor.touche.ArrowDown': 'Down arrow',
  'corridor.touche.ArrowLeft': 'Left arrow',
  'corridor.touche.ArrowRight': 'Right arrow',
  'corridor.touche.Shift': 'Shift',
  'corridor.touche.Control': 'Ctrl',
  'corridor.touche.Alt': 'Alt',
  'corridor.touche.AltGraph': 'Alt Gr',
  'corridor.touche.Backspace': 'Backspace',
  'corridor.touche.CapsLock': 'Caps Lock',
  'corridor.touche.Delete': 'Delete',
  'corridor.touche.Insert': 'Insert',
  'corridor.touche.Home': 'Home',
  'corridor.touche.End': 'End',
  'corridor.touche.PageUp': 'Page Up',
  'corridor.touche.PageDown': 'Page Down',

  // ── Le jeu : la pause (le titre « Pause » s'écrit pareil) ───────────────
  'corridor.v.reprendreTouche': 'Press {touche} to resume.',
  'corridor.v.reprendreDoigt': 'Tap “Resume” to carry on.',
  'corridor.v.reprendre': 'Resume',

  // ── La zone du pouce (téléphone tenu debout) ────────────────────────────
  'corridor.v.pouce.viser': 'aim',
  'corridor.v.pouce.accelerer': 'aim and accelerate',
  'corridor.v.pouce.valider': 'two fingers: bank the run',

  // ── La page : sous le jeu ───────────────────────────────────────────────
  'corridor.aide.clavier': 'Default keys: up / down to climb and dive, Space to accelerate, Enter to bank your score, P to pause — change them in Options.',
  'corridor.aide.doigt': 'By touch: your thumb’s height steers the ship, on the right it accelerates; two fingers bank the run.',
  'corridor.points': '{n} pts',
  'corridor.record': 'your best score today: {record}',
  'corridor.envoi': 'sending your score…',
  'corridor.enAttente': 'score on hold: server unreachable, trying again in a few seconds…',
  'corridor.classe': '{points} — in today’s ranking',
  'corridor.meilleurReste': '{points} — your best today is still {record}: the ranking keeps the best',
  'corridor.nonEnregistre': 'score NOT saved: {motif}',
  'corridor.perdu': 'ship destroyed: nothing to rank — bank the run before you lose it all',
  'corridor.invite': '{points} — sign up to enter today’s ranking',
  'corridor.connecte': '{points} — log in to save your score',
  'corridor.repos': 'Mini-Corridor is not in the Challenge at the moment: no daily ranking',
  'corridor.surCartouche': 'This version no longer ranks: the daily ranking is played in Challenge mode, on the Mini-Corridor cartridge',
  'corridor.reposRetour': 'Mini-Corridor is resting for now: no daily ranking — back in the Challenge on {date}',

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

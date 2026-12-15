/*
 * DICTIONNAIRE ANGLAIS — UTOPIZ (public/utopiz/index.html, utopiz.js).
 *
 * Chargé par FPI18n.charger('/utopiz/lang/{lang}.js') seulement quand la page
 * est en anglais ; le français reste écrit dans la page et dans le code
 * (argument de repli de T()). Une clé absente retombe sur le français.
 *
 * LE VOCABULAIRE. Les quatre blocs gardent les noms du prototype de Motion
 * Twin (Attack, Defense, Supply, Builder — sources/utopiz/src/Common.hx). Une
 * « manche » est un « round » ; un « jeton », un « token » ; « au sommet » et
 * « à la base » : « on top », « at the base ». Les libellés des cartes sont
 * courts (la carte fait moins de cent pixels sur un téléphone).
 */
FPI18n.ajouter('en', {
  // ── La scène, les cadres, la barre ──────────────────────────────────────
  'utopiz.quitter': 'Quit',
  'utopiz.quitter.confirmer': 'Give up this game?',
  'utopiz.aide': 'Help',
  'utopiz.hauteur': 'Tower height',
  'utopiz.actions': 'Actions this round',
  'utopiz.jetons': 'Tokens',
  'utopiz.pret': 'Ready',
  'utopiz.auSommet': 'On top',
  'utopiz.aLaBase': 'At the base',
  'utopiz.annuler': 'Remove the last planned block',
  'utopiz.bloc.A': 'Attack',
  'utopiz.bloc.D': 'Defense',
  'utopiz.bloc.S': 'Supply',
  'utopiz.bloc.B': 'Builder',
  'utopiz.effet.A': 'fires across',
  'utopiz.effet.D': '3 hit points',
  'utopiz.effet.S': '+1 token/round',
  'utopiz.effet.B': '+1 action/round',
  'utopiz.bourse': 'Actions: {a} · Tokens: {j}',
  'utopiz.manche': 'Round {n} of {max} — plan your move',
  'utopiz.attente': 'Waiting for your opponent…',
  'utopiz.presse': '{s} s left…',
  'utopiz.construction': 'Building…',
  'utopiz.feu': 'Fire!',
  'utopiz.vous': 'You',
  'utopiz.robot.0': 'Apprentice robot',
  'utopiz.robot.1': 'Builder robot',
  'utopiz.robot.2': 'Architect robot',
  'utopiz.ferme': 'Utopiz is closed for now.',

  // ── Le menu ─────────────────────────────────────────────────────────────
  'utopiz.accroche': 'Two towers, seven rounds: the tallest one wins.',
  'utopiz.contreRobot': 'Against the robot',
  'utopiz.niveau.0': 'Apprentice',
  'utopiz.niveau.1': 'Builder',
  'utopiz.niveau.2': 'Architect',
  'utopiz.contreJoueur': 'Against a player',
  'utopiz.ouvrirSalon': 'Open the lobby',
  'utopiz.menu.invite': 'The daily challenge and the lobby are for signed-in members; the robot is for everyone.',
  'utopiz.regles': 'Rules',
  'utopiz.credit': 'Utopiz is a game Motion Twin was making for CaféJeux (2007) and never released. The artwork is theirs (CC BY-NC-SA 4.0); the combat rules were written at the park.',
  'utopiz.menu': 'Menu',
  'utopiz.rejouer': 'Play again',
  'utopiz.retour': 'Back',
  'utopiz.compris': 'Got it',

  // ── Le défi du jour (le Challenge) ──────────────────────────────────────
  'utopiz.defi.titre': 'Daily challenge',
  'utopiz.defi.jouer': 'Take on the Architect',
  'utopiz.defi.note': 'In the Challenge: a win scores 100 points per floor of lead, plus 10 per hit point left in your tower.',
  'utopiz.defi.record': 'In the Challenge: only a win scores. Your best today: {points} points.',
  'utopiz.defi.repos': 'Utopiz is not in the Challenge right now.',
  'utopiz.defi.reposRetour': 'Utopiz is resting from the Challenge: back on {date}.',
  'utopiz.defi.trop': 'Lots of games in a row: take a minute’s breather.',
  'utopiz.defi.perdue': 'This game is no longer running (started elsewhere, or left too long).',
  'utopiz.defi.reseau': 'The server is not answering. Try again in a moment.',
  'utopiz.defi.fin.jour': 'Daily challenge: the game went past midnight, it does not count.',
  'utopiz.defi.fin.repos': 'Daily challenge: Utopiz has left the Challenge, the game does not count.',
  'utopiz.defi.fin.rien': 'Daily challenge: only a win scores points.',
  'utopiz.defi.fin.classe': 'Daily challenge: {points} points — rank {rang} in today’s ranking!',
  'utopiz.defi.fin.moins': 'Daily challenge: {points} points. Your best today is still {record}.',
  'utopiz.defi.fin.points': 'Daily challenge: {points} points.',

  // ── Le salon ────────────────────────────────────────────────────────────
  // L'état de la connexion est dit par le fil partagé avec Frutisnake
  // (/snake3/reseau.js), sous SES clés : on les traduit ici aussi, la page
  // d'Utopiz ne chargeant pas le dictionnaire de Frutisnake.
  'snake3.salon.identification': 'Logging in…',
  'snake3.salon.reconnexion': 'Reconnecting…',
  'snake3.salon.connecte': 'Connected',
  'utopiz.salon.titre': 'The Utopiz lobby',
  'utopiz.salon.chercher': 'Find an opponent',
  'utopiz.salon.annuler': 'Stop searching',
  'utopiz.salon.note': 'Games between players do not count for any ranking: in the Challenge, the daily challenge is what counts.',
  'utopiz.salon.vide': 'Nobody else for now. Start a search: the game begins as soon as a player comes in.',
  'utopiz.salon.enPartie': 'in a game',
  'utopiz.salon.cherche': 'looking for an opponent',
  'utopiz.salon.defier': 'Challenge',
  'utopiz.salon.occupe': 'This player is already in a game.',
  'utopiz.salon.parti': 'This player has just left.',
  'utopiz.salon.retour': 'Back to the lobby',

  // ── Les règles ──────────────────────────────────────────────────────────
  'utopiz.regles.titre': 'The rules of Utopiz',
  'utopiz.regles.but': 'After <b>seven rounds</b>, the <b>tallest</b> tower wins.',
  'utopiz.regles.manche': 'Each round you get <b>2 tokens</b> and <b>1 action</b>. An action places one block, paid in tokens: <b>on top</b> of your tower, or <b>at its base</b> — and building at the base lifts the whole tower by one floor.',
  'utopiz.regles.secret': 'Both players plan their move <b>at the same time</b>, without seeing the other’s. When both are <b>READY</b>, everything happens: blocks are placed, then the cannons fire.',
  'utopiz.regles.tir': 'A cannon fires straight ahead, at the opposite block <b>on the same floor</b>. It <b>charges</b> during the round it is placed: it fires from the next round on, then every round.',
  'utopiz.regles.chute': 'A block that is hit loses one hit point. At zero it is destroyed, and whatever it carried <b>drops one floor</b>.',
  'utopiz.regles.viseur': 'The <b>dotted lines</b> show where each charged cannon will fire if nobody moves. It is up to you to move — or to guess that the other player will.',
  'utopiz.regles.A': '<b>Attack</b> — 2 tokens, 1 hit point. Fires every round, once charged.',
  'utopiz.regles.D': '<b>Defense</b> — 1 token, 3 hit points. The wall takes the hits; it glows as it wears down.',
  'utopiz.regles.S': '<b>Supply</b> — 1 token, 1 hit point. One more token every round (12 in the bank at most).',
  'utopiz.regles.B': '<b>Builder</b> — 1 token, 1 hit point. One more action every round (4 at most).',
  'utopiz.regles.defi': '<b>The daily challenge</b> (members): against the Architect, a <b>win</b> scores <b>100 points per floor of lead</b> and <b>10 per hit point</b> left in your tower. Your best game of the day counts in the Challenge.',
  'utopiz.regles.egalite': 'At <b>equal height</b>: the tower with the most hit points, then the player with the most tokens. A tower cannot exceed 12 floors.',

  // ── La fin ──────────────────────────────────────────────────────────────
  'utopiz.fin.victoire': 'Victory!',
  'utopiz.fin.defaite': 'Defeat',
  'utopiz.fin.nulle': 'Draw',
  'utopiz.fin.hauteur.moi': 'Your tower is the tallest.',
  'utopiz.fin.hauteur.lui': 'Their tower is the tallest.',
  'utopiz.fin.solidite.moi': 'Equal heights — your tower is the sturdiest.',
  'utopiz.fin.solidite.lui': 'Equal heights — their tower is the sturdiest.',
  'utopiz.fin.jetons.moi': 'Equal towers — you have more tokens left.',
  'utopiz.fin.jetons.lui': 'Equal towers — they have more tokens left.',
  'utopiz.fin.egalite': 'Two towers equal in every way.',
  'utopiz.fin.abandon.lui': 'Your opponent gave up.',
  'utopiz.fin.abandon.moi': 'You gave up.',
  'utopiz.fin.deconnexion.lui': 'Your opponent did not come back.',
  'utopiz.fin.deconnexion.moi': 'You were away for too long.',
});

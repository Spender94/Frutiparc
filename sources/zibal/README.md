# Zibal

Le jeu de Frutiparc 1 (Motion-Twin, 2003), rejoué dans le navigateur à partir de son SWF.
Rien n'est redessiné ni réinventé : dessins, scénarios, textes, niveaux et règles sortent du fichier d'origine.

## Le dossier

- `origine/zibal.swf` — le fichier d'origine, tel qu'il a été apporté (Flash 6, 600 × 400, 24 images/s). Ne pas le modifier.
- `src/assets.js` — dessins, scénarios, textes et fontes. **Généré** par `node scripts/extract-zibal.js` : ne pas l'éditer.
- `src/core.js` — le jeu : les scénarios des clips et les scripts du SWF, réécrits un pour un. Tourne aussi sous Node (tests).
- `src/game.js` — l'affichage (canvas), le clavier, la souris, la cadence.
- `index.html` — page de démonstration (`?tout` ouvre les quatorze niveaux).
- `page-parc.html` — la page servie par le parc à `/zibal/`, à qui a la cartouche.
- `tools/original.html` — le SWF d'origine joué par Ruffle, pour comparer.

## Commandes

- Flèches gauche / droite : tourner la tête (dans le menu : changer de niveau).
- Espace : lancer une patte dans la direction de la tête.
- Flèche haut : rappeler toutes les pattes.

## Ce qui diffère du SWF

- **Plus fluide.** Les animations restent à 24 images/s ; les règles avancent à 60 pas/s, avec l'échelle de temps (`tmod`) que le jeu porte déjà.
- **Le menu** propose deux modes à la place de « jouer » : **Challenge** et **Entraînement**. « Zapper » (et le compte des jokers), « meilleurs temps » et « Quitter » n'y sont plus ; le menu du SWF reste dans le code, éteint (`menuOrigine`, `zapper`, `meilleursTemps`).
- **Challenge** : on part du premier niveau et les niveaux s'enchaînent seuls, sans repasser par le menu ; la partie s'arrête à la première chute (ou après le quatorzième). Le chrono affiché est celui de toute la partie. Chaque niveau atteint s'ouvre à l'entraînement.
- **Entraînement** : le niveau choisi aux flèches, parmi ceux déjà atteints en Challenge (le premier l'est toujours). Il n'ouvre aucun niveau.
- **Le dernier niveau ouvert** ne dépasse pas le quatorzième (le SWF l'incrémentait dans le vide).
- Le vol de mise au point du SWF (Maj + flèches) est gardé tel quel.

## Intégration

Avant de charger les scripts, la page peut poser `window.ZibalConfig` :

- `container` — sélecteur ou élément (défaut `#zibal`) ;
- `niveauMax` — le dernier niveau ouvert à l'entraînement, de 0 à 13 ;
- `onProgress(niveauMax)` — un niveau de plus est ouvert ;
- `onGameStart({ mode, niveau })` ;
- `onGameEnd({ mode: 'challenge', niveaux, temps, detail })` ou `onGameEnd({ mode: 'entrainement', niveau, victoire, temps })`.

Une fois chargé, `window.Zibal` donne `informer(texte)` (une ligne sous le menu) et `ouvrir(niveauMax)`.

## Au parc (`page-parc.html`)

Rien n'est gardé dans le navigateur. La page demande au serveur les niveaux ouverts (`GET /api/zibal/etat`), prend un jeton au départ de chaque partie (`POST /api/zibal/partie`) et le rend avec le résultat (`POST /api/zibal/score`). Le mode Challenge entre au classement du jour `zibal_challenge` (niveau atteint, puis temps le plus court) avec ses médailles ; la fruticard « Zibal » montre le record du Challenge et le meilleur temps de chaque niveau à l'entraînement. Le serveur ne rejoue pas la partie : il vérifie le jeton, que le temps tient dans le temps écoulé, et qu'aucun niveau n'est franchi en moins d'une seconde et demie.

## Le menu du parc (26 décembre 2026)

- **Accueil** : deux boutons, « Challenge » et « Entraînement ». Plus de flèches ni de nom de niveau.
- **Challenge** : un décompte 3, 2, 1 sur le premier niveau, sous un voile sombre ; le chrono ne part qu'après. Pas de décompte entre deux niveaux.
- **Entraînement** : une grille, une case par niveau ouvert, avec le meilleur temps du joueur et son rang parmi les autres (« 3e sur 12 »). Le serveur calcule ce rang (`/api/zibal/etat`, et la réponse de `/api/zibal/score`) ; la page le redemande à chaque ouverture de la grille. Après une partie, on revient à la grille.

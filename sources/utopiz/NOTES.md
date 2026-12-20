# Utopiz — le prototype de Motion Twin : d'où viennent ces fichiers

## Ce que c'est

*Utopiz* est un jeu à deux que **Motion Twin** préparait pour CaféJeux (2007) et n'a jamais sorti. Il n'en reste qu'un **prototype** : deux tours qu'on monte bloc à bloc, quatre sortes de blocs avec leur prix, la pose « au sommet » ou « à la base », six tours de jeu, et pour score la hauteur de la tour. Et des **dessins complets**, qui racontent ce que le code n'a pas eu le temps de faire : un laser d'une tour à l'autre, des blocs qui s'abîment et s'effondrent, un bouton « PRÊT » par joueur, sept voyants de manche.

Le parc le termine : les règles du combat sont écrites dans `public/utopiz/engine.js` (elles gardent tout ce que le prototype fixait), l'écran est refait en HTML avec les dessins d'origine.

## La provenance

- **Dépôt** : https://github.com/Spender94/WebGamesArchives — une copie des archives publiées par Motion Twin (« Motion Twin Web Games Archives » : les sources et les données de leurs jeux web de 2001 à 2015).
- **Révision** : `8b8e2f202e1fa8cdf1d96e4140dad0cba458054e` (2 novembre 2023).
- **Chemin** : `CafeJeux/games/utopiz/`.

| Fichier (ici) | Dans l'archive | Octets | SHA-256 |
|---|---|---:|---|
| `gfx.swf` | `swf/gfx.swf` | 324 586 | `a0219a4a3161af0fcdf25ba99c1a937ceb6accaa6baaf839d805069162f9b58a` |
| `src/Anim.hx` | `src/Anim.hx` | 1 561 | `6c2de72a5ba04ade225f24c7ccdc5382b84258ffd5737d9d3d6183b990767c8c` |
| `src/Block.hx` | `src/Block.hx` | 2 386 | `61a9a1984c2c89e48efdfb3cfab410711e608748c7af2d1b4c3a6ffe3222265e` |
| `src/BlockChooser.hx` | `src/BlockChooser.hx` | 117 | `1854db46f6444bdc8b9da1f60ccb81cce7ed28ef237df93dfe3a9bd5389f1bc7` |
| `src/ChoiceBar.hx` | `src/ChoiceBar.hx` | 4 044 | `05f4133e2161ed784cd4f8219ed4e31c5d1506c89a98149203f8a471de8fc21e` |
| `src/Common.hx` | `src/Common.hx` | 836 | `18b1b67b1f6a555f34db7fb95262f38af1573a3e4fab86f3f0d03e7d1e862b19` |
| `src/Game.hx` | `src/Game.hx` | 4 998 | `329b492e7ac618a40ccfc11bc7e26e65ff22fe1761e8717983e79c710353a642` |
| `src/Tower.hx` | `src/Tower.hx` | 4 316 | `02cd7bbfe6899f3ab72f99b4964cd84d72f710be6e46523503d72d228c99c539` |
| `game.html`, `game.hxml` | idem | 244, 45 | (la page et la recette de compilation d'époque) |

Tout est repris **octet pour octet**, rien n'a été modifié.

**Ce qui n'est PAS au dépôt** : `fla/utopiz.fla` (9 452 544 octets — le fichier de travail du graphiste, Flash 8 ; SHA-256 `55bf9bd574b4b15880ee2000bee96825a94f6f429d8b82bee17848da4bf0406e`). Trop lourd pour ce qu'on en tire, et l'on en tire tout ce qui sert : les images retenues sont dans `public/utopiz/assets/`, sorties par `scripts/utopiz-dessins.py` (qui explique le format). Pour le rejouer, reprendre le FLA dans l'archive.

## La licence

L'archive de Motion Twin est publiée sous **Creative Commons Attribution – Pas d'Utilisation Commerciale – Partage dans les Mêmes Conditions 4.0 International** (CC BY-NC-SA 4.0, http://creativecommons.org/licenses/by-nc-sa/4.0/). Trois conséquences pour Utopiz au parc :

- **citer** Motion Twin — c'est fait dans l'aide du jeu et ici ;
- **pas d'usage commercial** : le jeu ne se vend pas, ne se monnaye pas ;
- **partage à l'identique** : ce qui en dérive (les sprites de `public/utopiz/assets/`, les planches d'animation, l'écran qui les pose) est sous la même licence.

## Ce que disent les sources du prototype

- `Common.hx` — les constantes : `MAXTURNS = 6`, `TURN_TOKENS = 2`, `TURN_ACTIONS = 1`, et les quatre blocs : `BAttack`, `BDefense`, `BBuilder`, `BSupply`.
- `Block.hx` — les prix (`getCost`) : Attack 2, Defense 1, Supply 2, Builder 1 ; un bloc Builder donne une action de plus. Chaque bloc porte une `attack` et une `defense`… que rien ne lit.
- `Tower.hx` — la tour : `addBlock(type, bottom)` (poser à la base soulève tout, de `BLOCK_HEIGHT` par bloc), un socle, le budget de jetons et d'actions.
- `ChoiceBar.hx`, `BlockChooser.hx` — le choix d'un bloc : quatre icônes à côté de la tour, grisées quand les jetons manquent.
- `Game.hx` — la partie : on joue **chacun son tour** (l'API de CaféJeux), le score affiché est le nombre de blocs de chaque tour. `checkVictory()` est vide : **ni combat, ni fin de partie** — pas de tir, pas de dégât, pas de destruction.
- `gfx.swf` — la bibliothèque de dessins (54 symboles exportés, scène 700 × 480, 40 images/s). On y trouve ce que le code n'utilise pas : `laser`, `impact`, `deterioration`, `collapse`, `delete`, les boucliers, un cadre par joueur avec son bouton « PRÊT », sept voyants.

## Ce que le parc a décidé (là où le prototype se taisait)

- **Les deux joueurs choisissent en même temps**, en secret, puis appuient sur PRÊT — c'est ce que disent les deux boutons « PRÊT » et l'absence de « à toi de jouer » dans les dessins.
- **Sept manches** (les sept voyants), pas six.
- **Le combat** : un bloc Attaque tire droit devant lui, sur le bloc d'en face au même étage ; la Défense encaisse trois coups (ses trois dessins) ; un bloc détruit fait retomber ce qu'il portait.
- **Deux règles trouvées par simulation** (voir l'en-tête de `engine.js`) : un canon se **charge** une manche avant de tirer ; le Ravitaillement coûte **un** jeton, pas deux.

## Les dessins au dépôt

- `scripts/utopiz-dessins.py <utopiz.fla>` → les images fixes (blocs, cadres, boutons, décor).
- `scripts/utopiz-animations.js` → les planches d'animation (`construction.png`, `effondrement.png`, `impact.png`), jouées avec Ruffle à partir de `gfx.swf`.
- `sources/jaquettes/utopiz.png` → la jaquette du disque, dessinée par Sykka (décembre 2026), mise au gabarit par `scripts/make-jaquettes.js`. Elle remplace celle qui était composée avec les dessins du jeu.
- `scripts/make-utopiz-medailles.js` → ce qu'il faut à un jeu du Challenge : les trois médailles (`public/fb/medal_<métal>_utopiz.png`) et la vignette de l'accueil du téléphone (`public/images/m/utopiz.webp`). La vignette est faite de ces mêmes dessins.
- `sources/voyants/utopiz.png` → le voyant (`public/fb/voyant_utopiz.png`), une tour de trois blocs montée avec ces dessins et cernée de noir, réduite par `scripts/make-voyants.js`.
- `medailles/utopiz-{or,argent,bronze}-relief.png` → les **médailles dessinées à la main** (304 px, déposées le 15 décembre 2026) : une tour du jeu en relief sur chaque métal, au gabarit des médailles des autres jeux (le jeton en haut à gauche, le disque vert du bureau en bas à droite), au triple de leur taille. Le script les réduit à 103 px. Elles remplacent les premières (le jeton vierge d'`awards.swf` gravé d'une pile de trois blocs). Ces originaux restent ici, hors de `public/` : rien ne les appelle, seules leurs réductions sont servies.
- Une médaille remplacée garde son nom, et `/fb` est gardé en cache sans revalidation : l'adresse porte donc un numéro de version (`MEDAILLE_VERSION` dans `public/light.html` et `public/paris/index.html`, `utopiz: 2`). Une prochaine retouche l'incrémente aux deux endroits.

## Au Challenge : le défi du jour

Depuis son lancement (13 décembre 2026), Utopiz est un jeu invité ouvert d'office, au roulement du Challenge. Le classement (`utopiz_classic`) est celui du **défi du jour** : une partie contre l'Architecte (le robot le plus serré), que le serveur tient de bout en bout — le plan du robot est arrêté au début de chaque manche et reste chez lui, la page envoie le sien et rejoue les deux. Seule une **victoire** marque : 100 points par étage d'avance, plus 10 par point de vie de sa tour ; la meilleure partie du jour compte. Les parties entre joueurs ne comptent pour aucun classement.

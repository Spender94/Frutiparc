# Mini Corridor 2 — la suite, par Sykka : d'où viennent ces fichiers

## La version servie : celle du 23 décembre 2026

- **Origine** : le dossier de travail de l'auteur (`mini-corridor-2`), copié le 23 décembre 2026. Pas de dépôt public à cette date.
- **Repris ici octet pour octet** (rien n'a été modifié) : `README.md`, `index.html`, `src/`, `tools/`, et les petites sources d'images et de sons (`bgCycle.png`, `decor/`, `menu/`, `sounds/`).

| Fichier | Octets | SHA-256 (début) |
|---|---:|---|
| `README.md` | 18 859 | `0a9a0e4d589d91e3…` |
| `index.html` | 1 551 | `a5ae4b4468ac23c5…` |
| `src/core.js` | 23 256 | `f6156a86a10498a6…` |
| `src/game.js` | 55 513 | `d041175f00917813…` |
| `src/style.css` | 30 693 | `6097e1b2b4cfa339…` |
| `src/font.js` | 18 013 | `dee4912246b93065…` |
| `src/bg.js` | 48 362 | `fd41fcd806a0e0d6…` |
| `src/ship.js` | 17 175 | `f62b5c441905bf6c…` |
| `src/home.js` | 365 109 | `bd5254b51d9fbe0a…` |
| `src/menu.js` | 164 127 | `723bf599e2b4c5d1…` |
| `src/sfx.js` | 97 643 | `5582a46b892b01da…` |
| `tools/replay.js` | 799 | `e6fe728f8ad22f60…` |
| `tools/verify.js` | 5 556 | `af127c4b612c8227…` |

- **Laissés chez l'auteur** (lourds, et déjà intégrés dans `src/`) : `home_source.png` (4,4 Mo), `ship8.png` (1,7 Mo), les projets de jaquette de disque `FDisc*.png/.svg`.

## Ce que le parc en fait

- **Le jeu est servi TEL QUEL** depuis `src/` : aucun script d'intégration, aucune retouche. Une nouvelle version de l'auteur : remplacer les fichiers ici, mettre le tableau à jour.
- **`page-parc.html`** est la page du parc autour du jeu, servie à `/corridor2/` ; `index.html` (la page de l'auteur) n'est pas servie.
- **RÉSERVÉ** : le dossier n'est pas sous `public/`. `server.js` (« MINI-CORRIDOR 2 ») ne rend la page et chaque fichier du jeu qu'aux comptes qui voient la Mini Frusion (`MINI_FRUSION_POUR`), sur leur `sid`.
- **On y joue par la CARTOUCHE « Mini-Corridor »** de la Mini Frusion (`CARTOUCHES`, `public/bureau-frutiz.js`, onglet `corridor2`). Le DISQUE Mini-Corridor ouvre toujours le premier jeu (`public/corridor/`). Les deux jeux sont indépendants.
- **Les scores** (23 décembre 2026) : `page-parc.html` demande un jeton avant chaque partie (`/api/corridor2/partie`, qui donne la graine du jour) et rend la partie avec lui (`/api/corridor2/score`). Le serveur la REJOUE (`tools/verify.js`) avant d'écrire : seul le record du joueur dans le mode joué est tenu (voir plus bas). Aucun classement, médaille, compteur ou quête.
- **Pas encore branché** : le tableau du jour, la trace des parties chez l'admin, le voyant « en partie », l'anglais, le tactile.

- **Illustration du mode Challenge** (23 décembre 2026) : la page du parc remplace celle du jeu, provisoire, par `public/images/m/corridor-tunnel.webp` — le vaisseau dans le tunnel, l'ancienne étiquette de la cartouche. Le fichier de l'auteur n'est pas touché (`illustrerChallenge`, page-parc.html).
- **Plus d'onglet Stand** (26 décembre 2026) : le jeu n'aura qu'un seul vaisseau. La page du parc retire le bouton « stand » du menu et donne son illustration (le porte-vaisseaux, `CORRIDOR2_MENU.stand`) au mode Challenge, à la place du vaisseau dans le tunnel. Toujours sans toucher au fichier de l'auteur. Dans le même mouvement, la fruticard n'affiche plus de vaisseaux et les scores n'ont plus de colonne « Vaisseau ».

## Les records, mode par mode — et la bascule (23 décembre 2026)

- **Une table à part** : `corridor_records` (db.js), une ligne par joueur et par mode (`classique`, `challenge`). Ni le classement du jour (il se vide chaque nuit) ni une case de fruticard (les clients les écrivent).
- **Mode classique = les records du Mini-Corridor du site** : à chaque démarrage, le meilleur score de chaque joueur dans `corridor_classic` (en place et archive) y est repris, pour TOUS les comptes ; chaque partie classée le tient à jour ; un score annulé par l'admin le refait. Un record ne fait que monter.
- **Mode challenge** : écrit par les parties de Mini-Corridor 2, une fois rejouées. Ses parties du **mode classique** font monter le record classique de la même façon.
- **La fruticard** (light seulement, `carteCorridor` dans fruticard.js) : le titre « Mini-Corridor » n'entre dans la liste d'un joueur que s'il a la cartouche (`cartoucheCorridor`) ; tant que la cartouche est réservée, seuls ceux qui voient la Mini Frusion la voient (`carteCorridorVisible`).
- **À LA BASCULE** (le tableau du jour passe au mode Challenge) : passer `CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT` à `false` dans server.js AVANT que `corridor_classic` ne reçoive un score du mode Challenge. La table garde alors les records classiques tels quels ; les parties du mode classique de Mini-Corridor 2 les feront monter par `corridorRecordNoter(pseudo, 'classique', score)`.
- Essai des requêtes : `test/corridorRecords.test.js` (sans base) ; les requêtes SQL ont été passées sur un moteur PostgreSQL (PGlite) le 23 décembre 2026.

## Le vaisseau d'un score (23 décembre 2026)

- La donnée d'un score de Mini-Corridor vaut « chocs:vaisseau » (`corridorDonnee`, server.js), dans le classement `corridor_classic` comme dans la table des records. Un score d'avant ne porte que les chocs : il est lu comme le vaisseau n° 1, le seul qui existait.
- Le jeu n'envoie PAS encore son vaisseau : le serveur écrit `CORRIDOR_VAISSEAU_ACTUEL` (1). Le jour où le stand propose d'autres vaisseaux, il faudra que la partie dise lequel (et que le contrôle le vérifie), puis remplacer cette constante aux trois endroits où elle sert.
- Affichage : colonne « Vaisseau » de la page des scores (`SCORE_DATA_CORRIDOR`, vignette `corridor_ship` dans light.html) ; sur la fruticard, chaque record tient sur une ligne — vaisseau, score, date du record.

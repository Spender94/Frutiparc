# MiniCorridor — le remake de Sykka : d'où viennent ces fichiers

## La version servie : la mise à jour du 13 décembre 2026

- **Dépôt** : https://github.com/Sykka/corridormaj (public), auteur `Sykka`.
- **Révision** : `003e18561e9962fb7b85fa63a89039fe65c24ac5` (« Add files via upload », 13 décembre 2026, 15:29 +0100) — la seule du dépôt ce jour-là.
- **Contenu repris ici, octet pour octet** (rien n'a été modifié) :

| Fichier | Octets | SHA-256 (début) |
|---|---:|---|
| `README.md` | 9 190 | `c73a4e7addb4f829…` |
| `index.html` | 1 562 | `ac6668c8e245b1c4…` |
| `src/corridor.js` | 18 159 | `34efffe6bfe9d935…` |
| `src/assets.js` | 25 490 | `f752f3c666eb2980…` (inchangé) |
| `tools/replay.js` | 4 262 | `453315d1d9bffe9d…` |
| `tools/verify.js` | 4 815 | `46a63dd481ea0010…` |

- **Ce qu'elle change** (README de l'auteur) : les touches se paramètrent (un écran Options remplace l'Aide : monter, descendre, accélérer, valider, pause) — Entrée pour valider faisait débat ; une pause (P), qui masque le terrain ; le tunnel se tire d'une GRAINE (le même pour tous, si la graine l'est) ; le jeu rend avec son score des statistiques (chaque image, son pas de temps et ses touches ; les pauses ; l'horloge du navigateur) ; `tools/replay.js` rejoue une partie au serveur et `tools/verify.js` la juge (ok / à vérifier / triche probable). Le tactile de la première version n'y est plus (« version PC ») : l'auteur laisse le mobile à l'intégration, en conseillant une zone pour le pouce sous la scène.
- **`Corridor.svg`** vient de la première version (ci-dessous) : la mise à jour ne le reprend pas.

## La première version (12 décembre 2026)

- **Dépôt** : https://github.com/Sykka/MiniCorridor, révision `99d064d05fce8e2071bfb71b5b8d9663ecbcadde` (11 décembre 2026, 17:50 +0100). Ses `README.md`, `index.html` et `src/corridor.js` ont été remplacés par ceux de la mise à jour ; `Corridor.svg` (412 643 octets, SHA-256 `bb0e3384b7149c61…`) reste.
- **Ce que c'est** (README de l'auteur) : un remake du jeu Flash *Mini Corridor* (`corridorrrrr.swf`, Flash 6 / ActionScript 2, scène 400 × 232). Graphismes, police et positions sont extraits du SWF ; la logique est une traduction directe de l'ActionScript. HTML + Canvas 2D + JavaScript, sans dépendance ni build.
- **`Corridor.svg`** : un disque percé (le vaisseau blanc dans son tunnel vert) — la jaquette du jeu, livrée par l'auteur. Le disque en était tiré jusqu'en décembre 2026 ; il vient maintenant de `jaquette-2026-12.png`, le nouveau dessin de l'auteur, agrandi de 7 % et descendu pour que le vaisseau sorte du moyeu (`sources/jaquettes/corridor.png`, `scripts/make-jaquettes.js`).
- **Licence** : aucun des deux dépôts ne contient de fichier de licence ni de mention de droits.

## Ce que le parc en fait

- `scripts/minicorridor-integrer.js` PRODUIT `public/corridor/corridor.js` et `assets.js` à partir de `src/`, en posant des retouches décrites une à une : les langues (dont les textes de l'écran Options), le DOIGT (remis, et passé par les mêmes entrées que le clavier pour que le rejeu tienne), la zone du pouce sous la scène sur un téléphone tenu debout, le compte des chocs, une poignée de test locale. Une nouvelle version de l'auteur : remplacer les fichiers ici, relancer le script.
- `tools/verify.js` (et `tools/replay.js`, qu'il appelle) est chargé TEL QUEL par le serveur (`server.js`, « LE CONTRÔLE D'UNE PARTIE DE MINICORRIDOR ») : la graine attendue est celle du jour, portée par le jeton ; le chronomètre est celui du serveur, du jeton à la réception. **Si l'auteur change la logique du jeu, il change `replay.js` avec : les deux se remplacent ensemble.**
- `public/corridor/index.html` est la page du parc autour du jeu ; `index.html` d'ici (la page de l'auteur) n'est pas servie.

## Ce qui existait déjà dans le dépôt du parc pour ce jeu

Frutiparc 2 avait prévu Corridor sans jamais le sortir : ses dessins attendaient dans deux SWF du bureau.

- `public/awards.swf`, étiquette `corridor` : les trois médailles (le vaisseau sur fond or, argent, bronze) → `public/fb/medal_{gold,silver,bronze}_corridor.png` (`scripts/extract-medailles-pilotes.js corridor`).
- `legacy/main.swf`, clip 246 (la feuille des voyants), étiquette `corridor`, image 24 : le voyant « en partie » → `public/fb/voyant_corridor.png` (`scripts/extract-voyants-jeux.js corridor`). Le dessin est le vaisseau, blanc : pour le light, il est posé sur une pastille du vert du tunnel (il disparaissait sur les listes claires) ; le bureau d'époque garde le dessin nu. La liste des statuts du bureau le nomme depuis `scripts/patch-main-statusmng-corridor.js`.
- `sources/voyants/corridor.png` → le voyant du light (`public/fb/voyant_corridor.png`) depuis décembre 2026 : le vaisseau du jeu (dessin de Sykka), incliné et poussé par une flamme turquoise pour ne pas se confondre avec celui de Mini-Wave, réduit par `scripts/make-voyants.js`. Il remplace celui du SWF.
- Rien d'autre : pas de jaquette dans `fileIcon.swf`, pas de SWF du jeu.

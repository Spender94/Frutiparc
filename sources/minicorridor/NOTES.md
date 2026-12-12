# MiniCorridor — le remake de Sykka : d'où viennent ces fichiers

Relevé du 12 décembre 2026.

- **Dépôt** : https://github.com/Sykka/MiniCorridor (public), auteur `Sykka`.
- **Révision** : `99d064d05fce8e2071bfb71b5b8d9663ecbcadde` (« Add files via upload », 11 décembre 2026, 17:50 +0100) — la seule du dépôt ce jour-là.
- **Contenu repris ici, octet pour octet** (rien n'a été modifié) :

| Fichier | Octets | SHA-256 (début) |
|---|---:|---|
| `README.md` | 4 948 | `6aee6e6ef2119fa1…` |
| `index.html` | 1 798 | `aec67729daeb4329…` |
| `src/corridor.js` | 12 337 | `a549e77ce409a425…` |
| `src/assets.js` | 25 490 | `f752f3c666eb2980…` |
| `Corridor.svg` | 412 643 | `bb0e3384b7149c61…` |

- **Ce que c'est** (README de l'auteur) : un remake du jeu Flash *Mini Corridor* (`corridorrrrr.swf`, Flash 6 / ActionScript 2, scène 400 × 232). Graphismes, police et positions sont extraits du SWF ; la logique est une traduction directe de l'ActionScript. HTML + Canvas 2D + JavaScript, sans dépendance ni build.
- **Fait pour être branché** : le README décrit `window.MiniCorridorConfig` (`canPlay`, `submitScore`, `onGameStart`, `onGameEnd`) « pour l'intégration dans le site (scores, comptes…) », et recommande des bornes de plausibilité côté serveur. C'est ce que fait le parc.
- **`Corridor.svg`** : un disque percé (le vaisseau blanc dans son tunnel vert) — la jaquette du jeu, livrée par l'auteur. Le disque du light et la vignette d'accueil en sont tirés (`scripts/make-corridor-jaquette.js`).
- **Licence** : le dépôt ne contient ni fichier de licence ni mention de droits.

## Ce que le parc en fait

- `scripts/minicorridor-integrer.js` PRODUIT `public/corridor/corridor.js` et `assets.js` à partir de `src/`, en posant quelques retouches décrites une à une (les langues, le relevé de partie, le format carré pour le téléphone tenu debout — l'aire de jeu s'étire en hauteur, la logique ne change pas —, une poignée de test locale). Une nouvelle version de l'auteur : remplacer les fichiers ici, relancer le script.
- `public/corridor/index.html` est la page du parc autour du jeu ; `index.html` d'ici (la page de l'auteur) n'est pas servie.

## Ce qui existait déjà dans le dépôt du parc pour ce jeu

Frutiparc 2 avait prévu Corridor sans jamais le sortir : ses dessins attendaient dans deux SWF du bureau.

- `public/awards.swf`, étiquette `corridor` : les trois médailles (le vaisseau sur fond or, argent, bronze) → `public/fb/medal_{gold,silver,bronze}_corridor.png` (`scripts/extract-medailles-pilotes.js corridor`).
- `legacy/main.swf`, clip 246 (la feuille des voyants), étiquette `corridor`, image 24 : le voyant « en partie » → `public/fb/voyant_corridor.png` (`scripts/extract-voyants-jeux.js corridor`). Le dessin est le vaisseau, blanc : pour le light, il est posé sur une pastille du vert du tunnel (il disparaissait sur les listes claires) ; le bureau d'époque garde le dessin nu. La liste des statuts du bureau le nomme depuis `scripts/patch-main-statusmng-corridor.js`.
- Rien d'autre : pas de jaquette dans `fileIcon.swf`, pas de SWF du jeu.

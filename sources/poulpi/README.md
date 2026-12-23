# Poulpi

Version navigateur du jeu Flash **Poulpi** (Flash MX, 500 × 500, 40 images/s), refaite dans la même technologie que
Mini Corridor 2 : HTML + Canvas 2D + JavaScript, sans dépendance et sans étape de construction.

Ce n'est pas une réécriture « à l'œil » : la page rejoue les scénarios du SWF d'origine (dessins vectoriels, animations,
masques, teintes, sons) et exécute les scripts d'origine, portés ligne à ligne. Voir `NOTES.md` pour les sources, la
correspondance clip par clip et les rares hypothèses.

Pour jouer : ouvrir `index.html` (directement, ou derrière n'importe quel serveur de fichiers).
Flèches pour se déplacer et sauter, **Espace** pour soulever une dalle quand on est dessous, dans l'eau.

## Structure

```
index.html            page de démonstration
src/core.js           LE jeu : lecteur de scénarios, scripts d'image, règles — partagé navigateur / serveur
src/game.js           affichage (canvas), clavier, souris, manette tactile, sons, points d'intégration
src/assets.js         dessins, animations, polices, images du SWF (généré)
src/sfx.js            les 13 sons du SWF (généré)
src/style.css         mise en page de la scène et de la manette tactile
tools/replay.js       rejoue une partie côté serveur
tools/verify.js       contrôle d'une partie côté serveur (anti-triche)
tools/planche.html    planche de contrôle : chaque clip, dessiné sans ses scripts
origine/poulpi.swf    le SWF d'origine (copie ; source de src/assets.js et src/sfx.js)
```

`src/assets.js` et `src/sfx.js` se régénèrent depuis la racine du dépôt : `node scripts/extract-poulpi.js`.

## Intégration dans le site

Tout passe par `window.PoulpiConfig`, à définir **avant** de charger `src/game.js`. Tout est facultatif.

```html
<div id="poulpi"></div>
<script>
window.PoulpiConfig = {
  container: '#poulpi',                 // où placer le jeu (sélecteur ou élément)
  canPlay: async () => true,            // appelé quand le joueur clique « Jouer ! » ; false = retour au menu
  onCannotPlay: () => {},               // … et ce qu'on lui dit alors
  getSeed: async () => 'graine',        // graine de la partie, fournie par le serveur (sinon tirée sur place)
  onGameStart: ({ seed }) => {},        // la partie commence (le serveur lance son chronomètre)
  submitScore: async (score, stats) => position,   // fin de partie : enregistre le score
  onGameEnd: ({ result, score, position, stats }) => {},
};
</script>
<script src="src/assets.js"></script>
<script src="src/sfx.js"></script>
<script src="src/core.js"></script>
<script src="src/game.js"></script>
```

`canPlay` et `getSeed` correspondent à l'image « Veuillez patienter… » du jeu d'origine (`loadParam`).

### Statistiques envoyées avec le score (`stats`)

```js
{ game: 'poulpi', rules: 1,     // version des règles (R.RULES dans src/core.js)
  seed: '…',                    // graine du hasard
  t0: 12345,                    // horloge du jeu au début de la partie (ms)
  inp: '0011118880…',           // une touche par image, en base 32 : haut 1, bas 2, gauche 4, droite 8, espace 16
  frames, level, mort }         // informatif : nombre d'images, niveau atteint, 1 = asphyxie, 2 = dévoré
```

## Contrôle anti-triche — invisible pour le joueur

Le jeu est déterministe : avec la graine et les touches, le serveur rejoue la partie et retrouve le score au point près.

```js
const { verify } = require('./tools/verify.js');
const v = verify({ score, stats, serverElapsed, expectedSeed });
// { suspect, level: 'ok' | 'a_verifier' | 'triche_probable', reasons: [...], details }
```

- la graine doit être celle fournie par le serveur ;
- le score rejoué doit être le score annoncé ;
- la partie ne peut pas avoir duré moins longtemps, en temps réel, que son temps de jeu (jeu accéléré).

Une partie de 5 minutes se rejoue en un dixième de seconde environ.

## Options du jeu

Le menu « options » d'origine est conservé : détails (LOW / MEDIUM / HIGH : résolution du dessin), sons, musique, aides.
Le décor suit l'heure du joueur, comme dans l'original : jour de 8 h à 18 h, nuit sinon.

# Mini Corridor — remake navigateur

Remake fidèle du jeu Flash *Mini Corridor* (`corridorrrrr.swf`, Flash 6 / ActionScript 2, scène 400×232).
Graphismes, police, textes et positions sont extraits du SWF ; la logique est une traduction directe de l'ActionScript d'origine.

Aucune dépendance, aucun build : HTML + Canvas 2D + JavaScript.

## Structure

```
mini-corridor/
├── index.html        page hôte (canvas + configuration d'intégration)
├── src/corridor.js   moteur de rendu + logique du jeu
└── src/assets.js     données graphiques extraites du SWF (générées, ne pas éditer)
```

Lancer : ouvrir `index.html` dans un navigateur (fonctionne aussi en `file://`).

## Intégration dans le site (scores, comptes…)

Définir `window.MiniCorridorConfig` **avant** de charger `src/corridor.js` (le bloc est déjà prévu dans `index.html`).
Toutes les clés sont facultatives ; sans configuration, les scores sont classés en local (`localStorage`).

```html
<script>
window.MiniCorridorConfig = {
  // Appelé quand le joueur valide sa partie (touche Entrée) et que le vaisseau sort du tunnel.
  // Doit renvoyer la position du joueur : un nombre (affiché « 1er », « 12ème »)
  // ou une chaîne affichée telle quelle. En cas d'erreur ou de null → classement local.
  submitScore: async (score) => {
    const r = await fetch('/api/corridor/score', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ score })
    });
    return (await r.json()).position;
  },

  // Appelé au clic sur « Jouer ! ». Renvoyer false pour bloquer la partie
  // (ex. joueur non connecté, plus de parties disponibles).
  canPlay: async () => true,
  onCannotPlay: () => { /* ex. rediriger vers la page de connexion */ },

  onGameStart: () => {},
  // { result: 'valide', score, position } ou { result: 'perdu', score }
  onGameEnd: (e) => {}
};
</script>
<script src="src/assets.js"></script>
<script src="src/corridor.js"></script>
```

API exposée : `window.MiniCorridor.start()` (lance une partie) et `window.MiniCorridor.menu()` (retour au menu).

### Points d'attention côté serveur

- Le score est calculé côté client : il est falsifiable. Pour un classement sérieux, prévoir au minimum
  des bornes de plausibilité côté serveur (score max par seconde de jeu, durée minimale…).
- Comme dans l'original, seule une partie **validée** (Entrée) envoie un score. Une partie « Perdu ! »
  (score tombé à 0 en touchant les parois) n'envoie rien ; `onGameEnd` est quand même appelé.
- Le panneau « Felicitation ! » attend la réponse de `submitScore` avant de s'afficher, comme l'original
  attendait la réponse du serveur.

## Correspondance avec l'ActionScript d'origine

| AS2 d'origine      | Rôle                                                                  |
|--------------------|-----------------------------------------------------------------------|
| `init()`           | création du vaisseau, tunnel initial, constantes                       |
| `main()`           | boucle : `timer`, `general`, `scrollTunnel`, puis `control`, `moveShip`, `checkCol` |
| `timer()`          | calcule `tmod` (temps réel lissé, base 24 i/s)                         |
| `general()`        | resserrement du tunnel, accélération, score, sortie / mort du vaisseau |
| `scrollTunnel()`   | défilement et génération aléatoire des points du tunnel                |
| `control()`        | Espace = accélérer, Haut/Bas = monter/descendre, Entrée = valider      |
| `moveShip()`       | friction et déplacement                                                 |
| `checkCol()`       | contact paroi : rebond, −100 points, « Perdu ! » si score ≤ 0          |
| `getY(x)`          | hauteur du centre du tunnel en x                                       |
| `receiveScore(pos)`| panneau « Felicitation ! » → ici branché sur `submitScore`             |

Constantes d'origine : écartement des points 120 px, variation ±30 px, bord 5 px, friction 0,95,
vitesse de défilement initiale 10 (+0,001/image), largeur du tunnel 100 px (−0,01/image).

## Écarts volontaires avec l'original

- **Rendu fluide** : le jeu tourne à la fréquence de l'écran (60/120 Hz) au lieu de 24 i/s. Grâce à `tmod`,
  la vitesse de jeu est identique ; les quelques animations « à l'image » (sortie du vaisseau, clignotement
  du score, descente des panneaux) ont été converties en temps.
- **Verdana** n'était pas embarquée dans le SWF (police système) : même chose ici, avec repli sur une police proche.
- **Écran de chargement** et paramètres `loadParam`/`url_dry` (redirection boimp.net) retirés ; remplacés par `canPlay`/`onCannotPlay`.
- **Touche Entrée** prise en compte dès l'appui (l'original pouvait rater un appui très bref).
- **Tactile** ajouté : glisser pour viser, moitié droite pour accélérer, deux doigts pour valider.

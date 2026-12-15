# Mini Corridor — remake navigateur

Remake fidèle du jeu Flash *Mini Corridor* (`corridorrrrr.swf`, Flash 6 / ActionScript 2, scène 400×232).
Graphismes, police, textes et positions sont extraits du SWF ; la logique est une traduction directe de l'ActionScript d'origine.

Aucune dépendance, aucun build : HTML + Canvas 2D + JavaScript.

## Structure

```
mini-corridor/
├── index.html        page hôte (canvas + configuration d'intégration)
├── src/corridor.js   moteur de rendu + logique du jeu
├── src/assets.js     données graphiques extraites du SWF (générées, ne pas éditer)
├── tools/replay.js   rejoue une partie côté serveur (Node.js)
└── tools/verify.js   contrôle complet d'une partie → ok / à vérifier / triche probable
```

Lancer : ouvrir `index.html` dans un navigateur (fonctionne aussi en `file://`).

## Intégration dans le site (scores, comptes…)

Définir `window.MiniCorridorConfig` **avant** de charger `src/corridor.js` (le bloc est déjà prévu dans `index.html`).
Toutes les clés sont facultatives ; sans configuration, les scores sont classés en local (`localStorage`).

```html
<script>
window.MiniCorridorConfig = {
  // Graine du tunnel. Même graine = même tunnel pour tous les joueurs.
  // Par défaut : 'mini-corridor'. getSeed() (asynchrone) est prioritaire si fourni,
  // par ex. pour une graine du jour ou de la semaine servie par le serveur.
  seed: 'mini-corridor',
  getSeed: async () => (await (await fetch('/api/corridor/seed')).json()).seed,

  // Appelé quand le joueur valide sa partie et que le vaisseau sort du tunnel.
  // Doit renvoyer la position du joueur : un nombre (affiché « 1er », « 12ème »)
  // ou une chaîne affichée telle quelle. En cas d'erreur ou de null → classement local.
  submitScore: async (score, stats) => {
    const r = await fetch('/api/corridor/score', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ score, stats })
    });
    return (await r.json()).position;
  },

  // Appelé au clic sur « Jouer ! ». Renvoyer false pour bloquer la partie.
  canPlay: async () => true,
  onCannotPlay: () => {},

  onGameStart: ({ seed }) => {},          // le serveur peut noter l'heure de départ ici
  // { result: 'valide', score, position, stats } ou { result: 'perdu', score, stats }
  onGameEnd: (e) => {}
};
</script>
```

API exposée : `window.MiniCorridor.start()`, `.menu()`, `.pause()`, `.resume()`.

### Statistiques envoyées avec le score (`stats`)

| Champ         | Contenu                                                                    |
|---------------|----------------------------------------------------------------------------|
| `seed`        | graine utilisée pour la partie                                             |
| `frames`      | nombre d'images calculées                                                  |
| `simTime`     | temps de jeu simulé, en secondes (somme des `tmod` ÷ 24)                    |
| `clientTime`  | temps écoulé selon l'horloge du navigateur, pauses exclues, en secondes     |
| `maxDt`       | plus long écart entre deux images, en ms (repère un gel / un lag)           |
| `pauses`      | liste `[image, durée en ms]` de chaque pause                                |
| `pauseTime`   | durée totale des pauses, en secondes                                       |
| `replay`      | `tm` (pas de temps × 10 000 par image) et `inp` (touches par image, 1 caractère hexa : 1 haut, 2 bas, 4 accélérer, 8 partie validée) |

Une partie de 2 minutes pèse quelques dizaines de Ko (moins de 2 Ko pour une partie courte).

### Contrôle anti-triche — invisible pour le joueur

Règle : **le joueur ne doit jamais voir de différence.** Son score est toujours enregistré, il reçoit toujours
sa position normalement. Le contrôle se fait après coup, et une partie suspecte est seulement signalée dans le panel admin.

Déroulé côté serveur :

1. **Départ** (`onGameStart` → appel au serveur) : le serveur note l'heure de départ et, idéalement, fournit la graine
   (`getSeed`) — une graine choisie par le serveur rend le replay infalsifiable.
2. **Réception du score** (`submitScore(score, stats)`) : le serveur note l'heure d'arrivée, **enregistre le score
   et répond la position tout de suite**, sans attendre le contrôle et sans rien laisser paraître.
3. **En arrière-plan** (tâche différée, file de traitement…) :
   ```js
   const { verify } = require('./tools/verify.js');
   const v = verify({ score, stats, serverElapsed: (arrivee - depart) / 1000, expectedSeed });
   // v.level : 'ok' | 'a_verifier' | 'triche_probable'   —   v.reasons : liste lisible des motifs
   if (v.suspect) enregistrerAlerteAdmin(partieId, v);   // notification dans le panel admin
   ```
4. **Panel admin** : liste des parties signalées avec le niveau, les motifs (ex. « partie plus lente que le temps réel (×1,8) »,
   « score annoncé 900, score rejoué 8 ») et les `stats` conservées pour revoir la partie. La décision reste humaine.

Ce que `verify` contrôle :

| Contrôle | Signale |
|---|---|
| Graine | graine différente de celle fournie par le serveur |
| Replay | score non reproductible, partie qui ne se termine pas par une validation |
| Vraisemblance | plus de 45,6 points par seconde de jeu |
| Vitesse | chronomètre serveur > temps de jeu + pauses + marges (le lag ne déclenche rien : le jeu rattrape le temps perdu) |
| Horloge | horloge du navigateur plus lente que celle du serveur |
| Pauses | beaucoup de pauses, ou beaucoup de pauses très courtes (jeu image par image) |

Les seuils sont regroupés en haut de `tools/verify.js` ; à ajuster après quelques semaines de données réelles.
Test manuel : `node tools/verify.js partie.json` avec `{ "score", "stats", "serverElapsed", "expectedSeed" }`.

À savoir : un joueur curieux peut voir passer les statistiques dans les outils de développement de son navigateur.
Ça ne l'aide pas à tricher sans être repéré, mais ne pas en parler publiquement garde l'effet de surprise.
Aucun contrôle ne détecte à coup sûr un robot qui jouerait à la place du joueur : pour le haut du classement,
la revue humaine des parties reste la meilleure protection.

**Si la logique de jeu change dans `src/corridor.js`, `tools/replay.js` doit changer pareil.**

## Correspondance avec l'ActionScript d'origine

| AS2 d'origine      | Rôle                                                                  |
|--------------------|-----------------------------------------------------------------------|
| `init()`           | création du vaisseau, tunnel initial, constantes                       |
| `main()`           | boucle : `timer`, `general`, `scrollTunnel`, puis `control`, `moveShip`, `checkCol` |
| `timer()`          | calcule `tmod` (temps réel lissé, base 24 i/s)                         |
| `general()`        | resserrement du tunnel, accélération, score, sortie / mort du vaisseau |
| `scrollTunnel()`   | défilement et génération aléatoire des points du tunnel                |
| `control()`        | accélérer, monter, descendre (touches paramétrables dans Options)      |
| `moveShip()`       | friction et déplacement                                                 |
| `checkCol()`       | contact paroi : rebond, −100 points, « Perdu ! » si score ≤ 0          |
| `getY(x)`          | hauteur du centre du tunnel en x                                       |
| `receiveScore(pos)`| panneau « Felicitation ! » → ici branché sur `submitScore`             |

Constantes d'origine : écartement des points 120 px, variation ±30 px, bord 5 px, friction 0,95,
vitesse de défilement initiale 10 (+0,001/image), largeur du tunnel 100 px (−0,01/image).

## Écarts volontaires avec l'original

- **Rendu fluide** : le jeu tourne à la fréquence de l'écran au lieu de 24 i/s. Grâce à `tmod`, la vitesse de jeu
  est identique ; les animations « à l'image » (sortie du vaisseau, clignotement du score, panneaux) sont converties en temps.
- **Pas de plafond sur `tmod`** : un lag est rattrapé sur les images suivantes, comme dans l'original.
- **Menu Options** (à la place d'Aide) : but du jeu et touches paramétrables (monter, descendre, accélérer,
  valider, pause), mémorisées dans le navigateur.
- **Pause** (touche P par défaut) : terrain masqué, temps de pause exclu et enregistré.
  Le jeu se met aussi en pause tout seul quand la fenêtre perd le focus ou que l'onglet est masqué.
- **Graine commune** : le tunnel est généré par un générateur pseudo-aléatoire à graine (mulberry32) au lieu de `random()`.
- **Version mobile** : non incluse (commandes tactiles et affichage mobile à concevoir par l'intégration).
- **Verdana** n'était pas embarquée dans le SWF (police système) : même chose ici, avec repli sur une police proche.
- **Écran de chargement** et paramètres `loadParam`/`url_dry` (redirection boimp.net) retirés ; remplacés par `canPlay`/`onCannotPlay`.
- **Touche de validation** prise en compte dès l'appui (l'original pouvait rater un appui très bref).

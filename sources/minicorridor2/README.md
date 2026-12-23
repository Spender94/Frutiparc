# Mini Corridor 2

À l'écran, le jeu s'appelle **Mini Corridor** (sans le 2) ; le dossier, les clés de stockage et `MiniCorridor2Config` gardent leur nom.

Suite de *Mini Corridor* : même pilotage, mais le tunnel démarre plus large, rétrécit peu à peu,
et **se resserre ou se divise en deux tous les 1000 points gagnés, pendant 4 secondes la première fois**. Graphismes et interface refaits.

Projet indépendant de Mini Corridor 1 : autre dossier, autres clés de stockage, autre nom de configuration.
Les deux jeux peuvent être en ligne côte à côte sur le même site.

Aucune dépendance, aucun build : HTML + CSS + Canvas 2D + JavaScript.

## Structure

```
mini-corridor-2/
├── index.html        page hôte (conteneur + configuration d'intégration)
├── src/core.js       RÈGLES du jeu : physique, tunnel, contacts, replay — chargé par le navigateur ET par le serveur
├── src/game.js       affichage, interface (accueil, options, fin de partie), clavier
├── src/style.css     style de l'interface
├── src/font.js       lettrage « Alba » d'origine (généré, ne pas éditer)
├── src/ship.js       visuel du vaisseau (généré depuis ship8.png ; sans ce fichier, le jeu dessine la flèche blanche)
├── ship8.png         image source du vaisseau
├── src/home.js       illustration de l'écran d'accueil (générée depuis home_source.png ; sans ce fichier, l'accueil est dessiné par le jeu)
├── home_source.png   image source de l'accueil
├── src/bg.js         fond étoilé (généré depuis bgCycle.png ; sans ce fichier, le fond est uni, à la couleur du thème)
├── bgCycle.png       image source du fond
├── decor/            images sources des galaxies et planètes qui passent en arrière-plan (intégrées dans src/bg.js)
├── tools/replay.js   rejoue une partie côté serveur (Node.js)
└── tools/verify.js   contrôle complet d'une partie → ok / à vérifier / triche probable
```

Lancer : ouvrir `index.html` dans un navigateur (fonctionne aussi en `file://`).

### Écran d'accueil

Le menu reprend celui de Mini-Wave (Frutiparc) : des cadres arrondis qui s'ouvrent l'un après l'autre, les boutons à gauche
(« challenge », « classique », puis en bas « stand » et « options ») et à droite un cadre de description (titre, illustration, texte tapé lettre à lettre)
qui change selon le bouton survolé. « challenge » lance le jeu actuel ; « classique » et « stand » n'ont pas encore de fonction (`data-act="classic"`, `data-act="stand"`).
Les libellés des boutons du menu sont en Outfit SemiBold (licence SIL Open Font License 1.1), incluse en base64 dans `src/style.css`.
Les sons d'interface viennent aussi de Mini-Wave 2 (survol, clic, ouverture d'un cadre, changement de page) : `src/sfx.js`, facultatif,
généré à partir des fichiers de `sounds/`. Le navigateur ne joue aucun son avant le premier clic ou la première touche.
L'onglet « Sons » des options permet de les couper et de régler leur volume (réglages `son` et `vol`).
L'écran Options suit le même principe (un grand cadre, puis « défaut » et « retour » dessous). Entre l'accueil et les options,
les cadres de la page quittée se replient vers leur coin bas-droit pendant que ceux de la nouvelle s'ouvrent (classe `mw-out`).
Textes et illustrations des pages : tableau `MW_PAGES` dans `src/game.js`. Illustrations : `src/menu.js` (facultatif, sources dans `menu/`) reprend celles de Mini-Wave 2 pour l'accueil (emblème passé en « MC »), le stand et les options ; celles de « challenge » et « classique » sont provisoires.

## Règles

Toutes les constantes sont en tête de `src/core.js` (objet `R`). Les temps sont en « images Flash » (1/24 s),
comme dans l'original ; le jeu tourne à la fréquence de l'écran et la vitesse de jeu ne dépend pas de l'écran.

| Règle | Valeur | Constante |
|---|---|---|
| Compte à rebours de départ | 3 s : tunnel droit, pas de score ; on peut déjà accélérer pour partir à pleine vitesse | `COUNTDOWN` |
| Largeur de départ du tunnel | 130 (100 dans Mini Corridor 1) | `START_WIDTH` |
| Rétrécissement continu | −0,01 par image Flash (−14 par minute) | `SHRINK` |
| Resserrement | après 1000 points gagnés tunnel ouvert ; dure 4 s la 1re fois (182 points au compteur), puis 2 s de plus (91 points) à chaque nouvel événement, resserrement ou bifurcation : 4 s, 6 s, 8 s… | `SQ_EVERY`, `SQ_LEN`, `SQ_GROW` |
| Malus d'immobilité | points ×0,5 si le vaisseau ne bouge pas de plus de 1 px en hauteur pendant 1,5 s ; levé dès qu'il bouge. Ne s'applique que sous 3000 points de score et jamais pendant un resserrement | `IDLE_DIST`, `IDLE_TIME`, `IDLE_MULT`, `IDLE_UNTIL` |
| Ligne de trajectoire parfaite | par moments (tous les 9800 px parcourus, sur 2800 px, soit ≈ 4 s toutes les 14 s à pleine vitesse), une ligne suit le centre du tunnel. Elle n'apparaît et ne compte que pendant que le joueur accélère ; à moins de 10 px d'elle, la jauge du multiplicateur se remplit, et chaque jauge pleine (2 s passées sur la ligne) ajoute +1 au multiplicateur de points. Ce multiplicateur vaut ×1 au départ, s'applique en permanence à tous les points gagnés (sur la ligne ou non) et se garde toute la partie | `LINE_START`, `LINE_EVERY`, `LINE_LEN`, `LINE_TOL`, `LINE_MULT0`, `LINE_STEP`, `LINE_FILL` |
| Bifurcation | une fois sur deux (1 resserrement, 1 bifurcation…), le tunnel ne se resserre pas. Dès l'annonce, il s'élargit (deux voies de 85 % de la largeur normale chacune, 60 px au minimum, plus un îlot d'au moins 20 px ; 230 px au maximum en tout) et l'affichage dézoome à 65 % pour le montrer en entier. Puis un îlot central arrive par la droite, en pointe, et le divise en deux. Ses deux faces ondulent indépendamment : les deux voies ont des tracés différents et des largeurs qui varient (jamais sous 70 % de la largeur normale, 52 px au minimum), sans se chevaucher. Pendant ce temps, le défilement est multiplié par 1,5 (`FORK_SPEED`) sans changer les points gagnés. Elle dure autant qu'un resserrement et va toujours jusqu'au bout : un contact ne l'annule pas. L'îlot est infranchissable : une fois dans une voie, le vaisseau y reste jusqu'à la fin, même pendant le clignotement d'après contact ou sous bouclier. Ensuite l'îlot se referme en pointe, le tunnel revient à sa largeur normale et l'affichage à son échelle | `FORK_EVERY`, `FORK_LANE`, `FORK_LANE_MIN`, `FORK_ISLAND`, `FORK_WAVE`, `FORK_NARROW`, `FORK_NARROW_MIN`, `FORK_MAX`, `FORK_ZOOM`, `FORK_PAD`, `FORK_TRANS`, `FORK_RAMP` |
| Pause et reprise | touche Échap par défaut (réglable), ou bouton « Reprendre » : le jeu est figé mais reste visible derrière la fenêtre de pause ; à la reprise, compte à rebours de 3 s, jeu toujours figé. Le jeu repart ensuite progressivement : la vitesse monte de presque 0 à la normale en 0,5 s (`RAMP_MS` dans `game.js`), pour les 2 premières pauses d'une partie seulement (`RAMP_MAX`) : ensuite la reprise est directe, sans indication à l'écran. Une touche restée enfoncée pendant la pause agit dès la reprise. La fenêtre propose aussi « Recommencer » et « Menu principal » | — |
| Recommencer | bouton « Recommencer » de la fenêtre de pause : abandonne la partie en cours et en lance une nouvelle, dans le même mode (comme « Rejouer » : `canPlay`, `getSeed` et `onGameStart` sont rappelés ; aucun score n'est envoyé pour la partie abandonnée) | — |
| Bouclier | touche Maj par défaut (réglable) : pendant 5 s, les contacts ne comptent plus (le vaisseau rebondit toujours). Une seule utilisation par partie | `SHIELD` |
| Largeur pendant un resserrement | 75 % de la largeur normale (plancher 34) | `SQ_FACTOR`, `SQ_MIN` |
| Transition | 1 seconde, à l'entrée comme à la sortie | `SQ_TRANS` |
| Contact avec une paroi | −20 % du score (arrondi à l'entier), une fois par choc | `HIT_LOSS` |
| Protection après un contact | 1 seconde (le vaisseau clignote) | `INVULN` |
| Contacts permis | 2 ; le 3e détruit le vaisseau et termine la partie. Ce dernier contact ne retire pas de points : le score à cet instant est le score final | `MAX_HITS` |

À savoir :

- Le resserrement dépend d'un **compteur invisible** (`S.cyc`) : les points gagnés, sans les retraits dus aux
  contacts. Tunnel ouvert, il monte jusqu'à 1000 et le resserrement commence ; resserré, il monte jusqu'à la durée
  du resserrement, puis repart de 0 (il faut donc 1000 points tunnel ouvert entre deux resserrements).
- **Pendant un resserrement, le compteur avance tout seul**, au rythme d'un vaisseau à pleine vitesse
  (`SQ_RATE` = 1,9 point par image Flash). Le 1er événement dure donc 4 s, le 2e 6 s, etc., que le
  joueur accélère ou non. Il n'y a pas de bonus de points pendant un resserrement ou une bifurcation : ce sont
  seulement des passages plus difficiles. On peut donc lever le pied pour les passer plus lentement.
- **Un contact pendant un resserrement l'interrompt** : le tunnel se rouvre et le compteur repart de 0.
  Un contact tunnel ouvert ne change pas le compteur.
- Chaque resserrement commencé allonge le suivant de 200 points, même s'il a été interrompu par un contact.
- Dans le tunnel, la **zone centrale plus claire** montre la largeur qu'aura le tunnel au prochain resserrement ;
  les bords plus sombres sont ceux qui se referment.
- La largeur se resserre partout à la fois (les parois se rapprochent en 1 seconde). Le joueur est prévenu
  100 points avant : le liseré des parois et la jauge en haut de l'écran clignotent en corail.
- La jauge en haut de l'écran se remplit jusqu'au prochain resserrement, puis se vide pendant le resserrement.
- **Il n'y a pas de validation** : la partie se termine quand le vaisseau est détruit (3e contact), et le score à cet instant
  est le score final, toujours envoyé. Le tunnel rétrécit sans cesse : toute partie finit ainsi.
- Le centre du tunnel suit une courbe lissée entre ses points (l'original reliait les points par des droites).
  L'affichage dessine exactement la bande utilisée pour les contacts.

### Mode Classique

Bouton « classique » de l'accueil (`C.create(seed, 'classique')`). Même tunnel, même pilotage, même graine, mais **rien d'autre que le
tunnel qui rétrécit** : ni resserrement, ni bifurcation, ni ligne de multiplicateur, ni bouclier, ni malus d'immobilité, ni limite de contacts. Le joueur valide sa partie quand il le décide.

| Règle | Valeur | Constante |
|---|---|---|
| Largeur de départ | 100 (celle du Corridor du site, `public/corridor`) ; 130 en Challenge | `CL_START_WIDTH` |
| Rétrécissement | 0,01 par image Flash (1/24 s), comme le Corridor du site | `CL_SHRINK` |
| Contact avec une paroi | −100 points, comme le Corridor du site (jamais sous 0). Une seule fois par choc : le vaisseau clignote 1 s et ne peut pas être pénalisé de nouveau pendant ce temps (le Corridor du site, lui, retire 100 points à chaque image passée en contact) | `CL_HIT_LOSS`, `INVULN` |
| Valider | touche Entrée par défaut (réglable) : le score est figé à cet instant ; le vaisseau accélère vers la sortie en se recentrant (comme le Corridor du site) et, une fois sorti de l'écran, le score est envoyé (`result: 'valide'`). Le temps de cette sortie est compté dans `pauseTime` | bit 8 des entrées |
| Partie perdue | un contact fait tomber le score à 0 avant la validation : rien n'est envoyé, `onGameEnd` reçoit `result: 'perdu'` | — |

**Tout changement de gameplay doit incrémenter `R.RULES`** : les scores envoyés par une ancienne version restée
en cache chez un joueur sont alors refusés par le replay.

## Intégration dans le site

```html
<link rel="stylesheet" href="src/style.css">
<div id="mini-corridor-2"></div>   <!-- le jeu prend toute la largeur du conteneur, au format 2:1 -->
<script>
window.MiniCorridor2Config = {
  container: '#mini-corridor-2',   // sélecteur ou élément (défaut : '#mini-corridor-2')

  // Graine du tunnel. Même graine = même tunnel pour tous les joueurs. Défaut : 'mini-corridor-2'.
  // getSeed() (asynchrone) est prioritaire : une graine choisie par le serveur rend le replay infalsifiable.
  seed: 'mini-corridor-2',
  getSeed: async () => (await (await fetch('/api/corridor2/seed')).json()).seed,

  // Appelé à la fin de chaque partie, quand le vaisseau est détruit, avec le score final.
  // Peut renvoyer la position du joueur (elle est transmise à onGameEnd ; le jeu ne l'affiche pas).
  // En cas d'erreur ou de null → classement local (localStorage).
  submitScore: async (score, stats) => {
    const r = await fetch('/api/corridor2/score', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ score, stats }) });
    return (await r.json()).position;
  },

  canPlay: async () => true,       // renvoyer false pour bloquer la partie (joueur non connecté…)
  onCannotPlay: () => {},
  onGameStart: ({ seed, mode }) => {}, // le serveur note l'heure de départ ici ; mode : 'challenge' ou 'classique'
  onGameEnd: (e) => {}             // { result, mode, score, position, stats } ; result : 'fin' (Challenge), 'valide' ou 'perdu' (Classique)
};
</script>
<script src="src/font.js"></script>
<script src="src/core.js"></script>
<script src="src/game.js"></script>
```

API exposée : `window.MiniCorridor2.start()`, `.menu()`.

Stockage local (clés distinctes de Mini Corridor 1) : `mini-corridor-2-scores30` (un classement par mode), `mini-corridor-2-keys`,
`mini-corridor-2-settings`. Le réglage « Sens du jeu » (vers la droite par défaut, ou vers la gauche) n'est qu'un miroir de l'affichage : le jeu, les scores et le replay sont strictement les mêmes dans les deux sens.

### Statistiques envoyées avec le score (`stats`)

| Champ | Contenu |
|---|---|
| `game` | `mini-corridor-2` |
| `rules` | version des règles (`R.RULES`) |
| `seed` | graine utilisée |
| `mode` | `'challenge'` ou `'classique'` : à enregistrer avec le score (deux classements distincts) ; le replay s'en sert pour rejouer la bonne partie |
| `hits` | nombre de contacts pénalisés |
| `frames` | nombre d'images calculées |
| `simTime` | temps de jeu simulé, en secondes |
| `clientTime` | temps écoulé selon l'horloge du navigateur, en secondes |
| `maxDt` | plus long écart entre deux images, en ms (repère un gel) |
| `pauses`, `pauseTime` | nombre de pauses et temps total passé en pause, en secondes (compte à rebours de reprise compris, ainsi que le temps « perdu » pendant le redémarrage progressif de 0,5 s qui suit). Ce temps n'est pas dans `clientTime` ni dans le replay : le jeu est figé, ou ralenti |
| `replay` | `tm` (pas de temps de chaque image, en 1/10 000 d'image Flash) et `inp` (touches de chaque image, 1 caractère en base 32, de 0 à v : 1 haut, 2 bas, 4 accélérer, 8 valider (mode Classique), 16 bouclier) |

Une partie de 2 minutes pèse quelques dizaines de Ko.

## Contrôle anti-triche — invisible pour le joueur

Même principe que pour Mini Corridor 1 : **le score est toujours enregistré et la réponse au joueur est toujours
la même** ; le contrôle tourne ensuite en arrière-plan et signale les parties suspectes dans le panel admin.

1. **Départ** (`onGameStart`) : le serveur note l'heure et, idéalement, fournit la graine (`getSeed`).
2. **Réception du score** (`submitScore(score, stats)`) : le serveur note l'heure, enregistre le score et répond
   la position tout de suite.
3. **En arrière-plan** :
   ```js
   const { verify } = require('./tools/verify.js');
   const v = verify({ score, stats, serverElapsed: (arrivee - depart) / 1000, expectedSeed });
   // v.level : 'ok' | 'a_verifier' | 'triche_probable'   —   v.reasons : motifs lisibles
   if (v.suspect) enregistrerAlerteAdmin(partieId, v);
   ```

| Contrôle | Signale |
|---|---|
| Jeu et règles | statistiques d'un autre jeu ou d'une autre version des règles |
| Graine | graine différente de celle fournie par le serveur |
| Replay | score non reproductible, partie rejouée qui ne va pas jusqu'à la destruction du vaisseau, contacts déclarés ≠ contacts rejoués |
| Vraisemblance | plus de 45,6 points par seconde de jeu × le multiplicateur atteint en fin de partie |
| Pauses | une partie qui n'entre dans les temps que grâce aux pauses déclarées, quand celles-ci dépassent 2 min ou la durée de jeu : « à vérifier » (le temps de pause est déclaré par le navigateur, le serveur ne peut pas le mesurer) |
| Vitesse | chronomètre serveur > temps de jeu simulé + 5 % + 5 s (un lag ne déclenche rien : le jeu rattrape le temps perdu) |
| Horloge | horloge du navigateur plus lente que celle du serveur |

Deux différences avec Mini Corridor 1, qui rendent le replay plus sûr :

- **Les règles ne sont écrites qu'une fois.** `tools/replay.js` charge `src/core.js`, le fichier même que le
  navigateur exécute : il n'y a plus de copie des règles à tenir à jour côté serveur.
- **Calculs identiques sur tous les navigateurs.** Le cœur n'utilise que les quatre opérations (pas de `Math.pow`,
  `Math.exp` ni `Math.cos`, dont le dernier chiffre peut varier entre Chrome, Firefox et Safari). Une partie
  honnête ne peut donc pas être signalée à tort à cause du navigateur du joueur.

Test manuel : `node tools/verify.js partie.json` avec `{ "score", "stats", "serverElapsed", "expectedSeed" }`,
ou `node tools/replay.js stats.json`.

Limites : le score est calculé dans le navigateur, et aucun contrôle ne détecte à coup sûr un robot qui jouerait
à la place du joueur. Pour le haut du classement, la revue humaine des parties reste la meilleure protection.

## Affichage et réglages du joueur

- Écrans : accueil, options (onglets Règles / Contrôles / Affichage), partie, fin de partie (« Victoire ! » / « Perdu ! »).
- Touches paramétrables : monter, descendre, accélérer, bouclier, pause, valider (mode Classique).
- Affichage : score derrière le vaisseau entier (1234) ou réduit (1.2K), taille du score, 12 couleurs
  (6 claires, 6 sombres — les teintes de Mini Corridor 1 ; « Vert sombre » par défaut).
- Repères en partie : contacts restants (en haut à gauche), jauge du prochain resserrement (en haut au centre).
- Effets purement visuels (filets de vitesse, sillage, éclats, tremblement à l'impact) : ils n'utilisent jamais
  le générateur aléatoire du jeu et sont coupés si le système demande de réduire les animations.
- Le titre, le score et les titres des panneaux utilisent le lettrage « Alba » du jeu Flash d'origine.

Non inclus : pause (retirée dans Mini Corridor 1 car elle permettait d'étudier le tunnel figé) et version mobile
(commandes tactiles à concevoir par l'intégration ; elles doivent produire les quatre mêmes entrées que le clavier).

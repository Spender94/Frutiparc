# Snake 3 : suivi du portage

Source d'origine : `../../../WebGamesArchives-Frutiparc/Games/snake3/`
(Motion Twin, 2004, AS2 compilé avec `asml`, 4 700 lignes, 55 fichiers `.as`).

## Lancer

```bash
pnpm install
pnpm dev:snake3      # http://localhost:5180/frutisnake3/
pnpm test            # tests unitaires (moteur + règles + serpent)
```

Commandes : ← → pour tourner, ↑ pour accélérer, Espace pour utiliser la case active
(ciseaux, langue, bombe), ↓ avec l'inverseur, Échap pour la pause.

Dans le menu, ← → font tourner le carrousel et Entrée valide. **M** (ou le bouton rond en haut
à gauche, sur tous les écrans) coupe ou rétablit le son ; le choix est mémorisé. Les cases de
bonus sont décalées de 32 px vers la droite pour lui laisser la place.

**Titre « Frutisnake 3 »** : l'atlas HD du titre est retouché par `scripts/fla/title3.py` (appelé
par `export_hd.py`) : le « 2 » est remplacé par un « 3 » fait de sa propre boucle, empilée sur sa
copie retournée ; leur raccord se termine par une boule ronde, comme les autres extrémités
du titre. Le reflet gris du fond de menu (calque « Layer 2 » du symbole 220), qui
apparaissait derrière ce « 3 », est retiré à l'export (`hide_layers`).
Les flèches du menu sont rentrées de 36 px (`ARROW_INSET`) : l'original les plaçait sur les
bords, à moitié coupées.

**Événement actif** : variable `VITE_EVENT` du fichier `.env` (ex. `VITE_EVENT=halloween`, vide
pour le jeu normal), lue au démarrage du serveur de dev ou du build.

## Correspondance des fichiers

| Original (AS2) | Port (TypeScript) | État |
|---|---|---|
| `asml.UpdateList`, `Std.tmod`, `Std.deltaT`, `random`, `Key` | `packages/mt-engine` | Fait |
| `Const.as` | `game/const.ts`, `game/fruitNames.ts` | Pour le Challenge |
| `Const.fruit_points`, `Game.gen_fruit_id` | `game/rules.ts` | Testé |
| `Snake.as` | `game/snake.ts` (logique) + `game/views.ts` (dessin) | Testé |
| `Level.as`, `Fruit.as`, `Moveable.as` | `game/entities.ts`, `game/game.ts` | Sauts, chutes et ombres compris |
| `Popup.as` | `views.ts → Popup` | Fait |
| `Game.as` (Challenge) | `game/game.ts` | Fait |
| `Menu.as` | `game/menu.ts` | Fait, avec navigation clavier |
| `Text.as` | `game/textScreen.ts` | Fait |
| `Transition.as` | `game/transition.ts` | Masque « snakeMask » d'origine |
| `Manager.as` | `game/manager.ts` | Partiel |
| `SnakeClient.as` (FrutiCard / FrutiScore) | `game/save.ts` (localStorage) | Hors-ligne, en mode « disque blanc » |
| `Bonus.as` + `bonus/*.as` (37 bonus, slots) | `game/bonuses.ts` | Les 37 bonus et les cases du bandeau |
| `Battle.as` (2 à 4 joueurs sur le même clavier) | - | À faire |
| `Encyclo.as` + `book/` (encyclopédie des 322 fruits) | - | À faire (images `book/` déjà copiées) |
| `MenuOptions.as` (touches, musique) | - | À faire |
| `BackgroundFX.as` | - | À faire |
| Sons (`asml.SoundManager`) | `packages/mt-engine/src/sound.ts` (Web Audio) | Musiques menu/jeu en fondu, jingle, bruitages |
| Graphismes (symboles du `.fla`) | `game/assets.ts` + `public/assets/sprites` | Via les extractions Eternaltwin |

## Ajouts Frutiback (absents de l'original)

- **Mode nuit** (difficulté « Difficile » d'un événement) : le terrain est plongé dans le noir,
  seul un faible halo autour de la tête éclaire. Les fruits sont fluorescents mais la nuit passe
  par-dessus : on ne devine que leur silhouette (8 à 20 % selon la rareté, pourris en vert acide).
  **Fruits lumineux** : 1 fruit sur 20 brille en doré à travers la nuit ; le manger agrandit la
  lumière pendant 15 s (cumulable jusqu'à ×3,2), puis elle se rétracte doucement en vacillant.
  Lumière par défaut : **lanterne** (chaude, vacillante). Un bonus n'apparaît que de nuit :
  l'**os phosphorescent** (id 39, rare), 25 s pendant lesquelles le squelette vire au cyan
  fluorescent et une lumière douce et continue enveloppe tout le corps : plus le serpent est
  long, plus il éclaire le terrain. Posé au sol, l'os traverse la nuit avec un léger halo cyan
  (comme un fruit lumineux), sans éclairer le terrain autour de lui. Dessins : `os.png` et sa case
  d'inventaire `os_slot.png` dans `public/assets/bonus/` (losange vert d'origine, calque
  « Layer 2 » du symbole 58 de snake3.fla), chargés par `src/game/nightIcons.ts`. (Une lampe
  frontale, id 38, a été retirée.)
  Tous les réglages sont en tête de `src/game/night.ts`.

- **Skins** (imposés par un événement, champ `skin`) : la tête devient une image (normale / bouche ouverte après un
  fruit), le corps un ruban texturé qui suit la courbe avec la largeur d'origine (`src/game/skinView.ts`),
  la queue un embout, les particules d'explosion et la couleur de la lanterne de nuit sont propres au skin.
  Pipeline : éléments détourés dans `reference/skins/<id>/parts/`,
  puis `python3 apps/snake3/scripts/import_skin.py <id>` → `public/assets/skins/<id>/` + `skin.json`.
  Skins disponibles : `halloween`, `squelette`, `fantome` (translucide). Les deux derniers sont dessinés
  **sur le gabarit** `reference/skins/gabarit_serpent.png` (silhouette exacte du serpent
  d'origine, ×8) : proportions respectées et découpage automatique (`import_skin.py`, mode gabarit).
  Limites : la potion verte n'efface que l'embout de queue, la potion noire garde l'apparence d'origine.

- **Événements saisonniers** (choisis dans `.env` : `VITE_EVENT`) : un thème
  qui habille **la scène de jeu seulement** (le menu ne change pas). Chaque événement vit dans
  `public/assets/events/<id>/event.json` (`src/game/events.ts`) et peut remplacer le fond du terrain
  (`playField`), la couleur du cadre, du bandeau de score, de l'onglet « FRUTIBARRE », et teinter le
  fond des panneaux de partie (`panelMatrix`, matrice ColorMatrixFilter, le texte reste intact).
  Ce qui n'est pas précisé garde le style d'origine. Événement disponible : `halloween` (fond
  illustré : toiles, crânes, citrouilles ; couleurs violet sombre).
  Ajouter un événement : créer son dossier + `event.json`, puis ajouter son id à `EVENT_IDS`.
  Variantes recolorées d'atlas (section `hd` de `event.json`) : les vecteurs du .fla sont
  redessinés avec des règles de couleur (remplacement exact `from`/`to`, rotation de teinte
  `hue`), via `python3 apps/snake3/scripts/fla/export_hd.py --event <id>`, dans `<id>/hd/`.
  Halloween : frutibarre (onglet violet du bandeau de score, texte orange, jauge en gel orange).
  `event.json` peut aussi imposer un skin (`"skin": "squelette"`) et
  proposer un choix de difficulté (`"difficulty": true`) : « Challenge » ouvre alors un panneau
  Facile / Difficile (`src/game/difficulty.ts`, ← → Entrée, Échap pour revenir) ; Difficile
  lance la partie en mode nuit, et les fruits y rapportent `hardScore` fois plus de points
  (Halloween : le double).
  Sons d'événement (`"sounds"` dans `event.json`) : fichiers `<id>/sounds/<nom>.m4a` qui
  remplacent les sons du même nom, préparés par `scripts/import_event_sounds.py` (découpe,
  fondus, volume) depuis `reference/sounds/<id>/` ; sources CC0 listées dans `sounds/CREDITS.md`.
  Halloween : musique de partie « Hallow Quest », os qui s'entrechoquent quand on mange,
  ricanement de sorcière à l'apparition d'un bonus, rire maléfique au game over. Le menu garde
  sa musique ; chaque fruit mangé fait craquer un os (deux variantes). `"thunder": [min, max]` : orage de fond dans les deux modes,
  un coup de tonnerre toutes les min à max secondes, toujours avec son éclair qui illumine le
  terrain. `"lightning": [min, max]` : en Difficile seulement, éclairs silencieux tenus ~½ s
  toutes les min à max secondes (6 à 9 s), pour revoir régulièrement le terrain (jamais en même
  temps qu'un coup de tonnerre). Dans les deux modes, chaque coup de tonnerre fait trembler le sol :
  fruits et bonus tremblent sur place pendant 1 s (4 px, en s'atténuant), et chaque fruit fait en
  cours de route un petit saut de 15 à 40 px ; la lumière du serpent vacille 1,4 s (baisses
  brusques, presque éteinte par instants), en Difficile seulement. `"scares"` : frissons du mode Difficile
  (`src/game/scares.ts`), toutes les 18 à 40 s : nuée de chauves-souris qui traverse le terrain
  d'un coin au coin opposé en vol groupé, ou 2 à 3 fantômes qui arrivent l'un après l'autre,
  rôdent autour du serpent puis s'enfuient. Tous deux sont animés (6 images chacun,
  `public/assets/events/halloween/bat.png` et `ghost.png`, le drap du fantôme ondulant en
  aller-retour) et découpés aux limites du terrain. Les chauves-souris volent sous la nuit : on ne
  les voit que dans la lueur du serpent (ou à la lumière d'un éclair). Les fantômes, translucides,
  flottent au-dessus de la nuit : à peine devinés dans le noir (13 %, teintés de bleu nuit), ils
  se précisent en approchant de la lueur du serpent (60 %).
  (Un screamer à visage, essayé avant, a été
  abandonné : il ne collait pas à la DA ; les images restent dans `reference/events/halloween/`.)

- **Graphismes HD redessinés depuis le .fla** (`scripts/fla/`, `public/assets/hd/`) : les atlas
  d'Eternaltwin sont des exports bitmap à ×1, flous une fois le jeu agrandi. Les dessins d'origine
  sont vectoriels dans `snake3.fla` (format binaire Flash MX 2004, conteneur OLE d'objets MFC
  CArchive) ; on les relit et on les redessine à ×4 (×3 pour les grands décors).
  - `flaparse.py` : lecture stricte des flux « Symbol N » (calques, images clés, formes, groupes,
    instances de symboles `CPicSymbol`/`CPicSprite`, textes sautés). Géométrie bas niveau :
    [fla-decoder](https://github.com/eddiemoore/fla-decoder) (MIT), cloné dans `reference/fla-decoder`.
    Corrections par rapport à fla-decoder, vérifiées sur ce fichier : table MFC (chaque objet créé
    prend une entrée), ordre des styles d'arête (trait, gauche, droite), unité (1 px = 5120),
    transformations de couleur rangées alpha, rouge, vert, bleu.
  - `render.py` / `compose.py` : contours fermés par remplissage, calques du bas vers le haut
    (guides exclus), groupes, symboles graphiques (image de départ `fb0`, mode `fcc`), clips.
  - `calibrate.py` : trouve symbole, origine et mode d'images de chaque atlas.
  - `export_hd.py` : rendu, recalage image par image sur l'atlas d'origine (IoU affichée),
    rognage et empaquetage ; le jeu charge `hd/index.json` et garde l'atlas ×1 pour le reste
    (`Library.loadHd`, textures avec `orig`/`trim` : mêmes cases, mêmes ancrages).
  - Relancer : `python3 apps/snake3/scripts/fla/export_hd.py [atlas ...]`.
  - Convertis : fruits, bonus, cases de bonus, tête, terrain, menu, fond du menu, panneaux, pause,
    titre, chiffres du score (`police` ← « police src »), polices de points, frutibarre (onglet
    avec son texte statique, milieu, bouts), trou, beurk, barre de score, flèches, sonnette,
    langue, particules, masque. Restent en ×1 : `page` (bitmap dans le .fla), `encyclo`
    (correspondance à établir) ; boutons et panneau d'options pas encore lisibles.
  - Cases de bonus : l'atlas d'Eternaltwin contient une image parasite en 3e position, ce qui
    décalait d'un cran toutes les icônes suivantes (potion rouge, stéroïdes…). L'atlas HD suit
    la timeline réelle, appelée par `gotoAndStop(1 à 46)` comme dans `Slot.as`.
- **Chargement** (retours de la version test, novembre 2026 : « chargement un peu long »,
  « petit lag au démarrage de l'Arène ») :
  - Build en WebP qualité 90 (`scripts/webp.mjs`, appelé par `vite.config.ts`) : images HD et
    de l'Arène de 12 Mo à 5 Mo. Les sources restent en PNG. Sans `cwebp`, le build garde ses PNG.
  - Le menu n'attend que ses images et ses sons (`MENU_ATLASES`, `MENU_SOUNDS`, environ 1,6 Mo) ;
    le reste se charge derrière lui. Une transition vers un autre écran garde le masque fermé
    jusqu'à la fin (« Chargement… » au-delà d'un tiers de seconde).
  - Pendant le menu, les images sont envoyées une à une à la carte graphique (`warmup.ts`) :
    plus d'à-coup à l'ouverture d'une partie (233 et 267 ms mesurés avant sur le Challenge).
  - Arène : classement et noms des serpents en police bitmap, noms créés à la première
    apparition à l'écran.
  - Toutes les adresses de public/ portent `?v=<empreinte des ressources>` (`assetUrl.ts`) : le
    serveur de Frutiparc garde `/snake2vk/assets` une semaine sans revalidation.

### Mode Arène (en cours, branche `slither`)

Mode inspiré de slither.io : grande arène bordée de murs, caméra qui suit le serpent, bots aux
noms de fruits, 7 bonus adaptés (coffre, canne, pilule, potion bleue, poupée, bombe, dynamite).
Clavier : ← → pour tourner, ↑ pour accélérer (coûte de la longueur). Visible au menu seulement
avec `VITE_ARENA=1`.

- Simulation : `packages/arena-core` (pas fixe de 1/40 s, hasard à graine, sans affichage).
  Vitesse et virage d'origine × `TICK_TMOD` (0,8 : `Std.wantedFPS = 32` pour 40 images/s), comme
  au Challenge. Fruits et bonus apparaissent avec la timeline d'origine (`SpriteLayer`), et
  les potions (bleue, mélasse) gardent leur liquide animé, la bombe sa mèche qui crépite.
- Écran : `src/arena/` (`arenaMode.ts`, vues, HUD, saisie du pseudo).
- Conception : `docs/superpowers/specs/2026-10-14-arena-mode-design.md`.
- Sol propre au mode, par thème (jeu normal, événements) : `public/assets/arena/` et
  `public/assets/events/<id>/arena/`, voir `docs/arena-assets.md`.

## Écarts volontaires avec l'original

- **Cadence** : `Std.wantedFPS` vaut 32 dans le SWF (40 images/s à l'écran). `clock.tmod` compte
  sur 32 comme l'original ; `clock.frames` compte les images Flash (1/40 s) pour le code qui
  avançait d'un cran par image (flèche bleue, traînées de fruits, timelines) et pour les ajouts
  Frutiback (aide, difficulté, nuit, frissons, arène), réglés sur cette base.
- **Sons superposés** : un même bruitage ne se joue pas plus de deux fois à la fois
  (`SoundManager.maxOverlap`), à la demande des joueurs (disparitions de fruits en rafale).
- **Cases de bonus** : seules celles de gauche sont décalées de 32 px pour le bouton son ; les
  bonus uniques, à droite, gardent leur place d'origine.

- **Collision du corps** : l'original faisait un `hitTest` au pixel sur le dessin. Ici on calcule la distance du point
  testé à chaque tronçon, avec la même largeur de trait. C'est équivalent à quelques pixels près dans les courbes.
- **Trajectoire mémorisée** : l'original ne vidait jamais `queue`. On la tronque à la longueur utile.
- **Clavier** : un appui plus court qu'une image n'était pas vu par Flash. Il l'est désormais (`Keyboard.endFrame`).
- **Pause** : le portail envoyait `forcePause`. On l'émule quand l'onglet est caché ou que la fenêtre perd le focus.
- **Hors-ligne** : pas d'écran « connexion », pas de classement du jour. On affiche le record personnel.
- **Nouveau fruit débloqué** : la mention « utilisable sur le Forum » est remplacée par « rejoint votre encyclopédie ».

## Ressources d'origine

Les graphismes, sons et polices viennent du dépôt Eternaltwin
[`eternaltwin/frutiparc/frutisnake3`](https://gitlab.com/eternaltwin/frutiparc/frutisnake3) (AGPL-3.0),
qui a extrait chaque symbole du `.fla` en atlas de frames ancrées au centre. Le dépôt contient aussi
un port Haxe → JS du jeu, incomplet (pas de son, popups et animations de panneaux désactivés),
utilisé ici comme référence pour les positions et ancrages.

```bash
# Télécharger la référence dans ../../reference/frutisnake3, puis :
python3 apps/snake3/scripts/import_assets.py   # atlas, polices, sons .wav → .m4a
```

## Points encore approximatifs

- [x] **Sons** : les bruitages sont ceux du SWF publié (`scripts/import_swf_sounds.py`, qui les
      identifie par l'ordre des constantes de `Const`). Seules les deux boucles de musique
      restent les .wav de `scripts/import_assets.py`.
- [ ] **Yeux qui clignent** (sous-clips `o1`/`o2`) : non extraits, la tête est statique.
- [x] **Animations « apparait » / « disparait »** des fruits et des bonus : échelles relues image par
      image dans le SWF (`APPEAR_FRUIT`, `APPEAR_BONUS`, `DISAPPEAR` dans `entities.ts`).
- [x] **Clips animés** (retours de la version test, décembre 2026 : ciseaux immobiles, liquide
      inerte, explosion de la bombe sans son halo rouge-orange) : dessinés image par image depuis le
      SWF publié, qui contient les interpolations que le .fla ne garde pas (`scripts/swf/export_clips.py
      /chemin/snake3.swf`). Lames des ciseaux (21 images), liquide morphé des 9 potions (15 images),
      étincelle de la mèche (7 images, boucle sur 2 à 7) dans `bonus_anim` ; bombe posée dans `bombe` ;
      boule de feu et anneau dans `bombe_fx`, avec la chronologie des images 2 à 22 du clip « bombe »
      (onde teintée, échelles, opacités) dans `src/game/swfClips.ts`. Le serpent saute à la 6e image,
      comme l'appel à `bombe_explose`.
- [ ] **PopupFX** : réimplémenté à l'œil.
- [x] **Score** : les chiffres bitmap « police » devenaient flous une fois le jeu agrandi. Ils
      viennent maintenant de leur source vectorielle dans le .fla (symbole « police src »),
      redessinée en HD avec les autres atlas (voir « Graphismes HD »).
- [ ] **Clip « bombe »** : absent des extractions ; la bombe posée reprend l'icône du bonus et
      l'explosion est un flash blanc.
- [ ] **Animations des bonus** (apparition, disparition, étincelles `snake3_fla.*`) : simplifiées.
- [x] **Bitmaps agrandis** : redessinés en HD depuis le .fla (voir « Graphismes HD »).

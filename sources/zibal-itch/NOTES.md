# Zibal — reproduction itch.io de sykka7 : notes factuelles

> **Dans ce dépôt** : seuls `jeu/` (les trois fichiers du jeu, octet pour octet)
> et ces notes sont gardés. `page/page.html` et `captures/`, cités plus bas,
> n'ont pas été repris. Le jeu servi par le parc (`public/zibal/`) est PRODUIT
> à partir de `jeu/` par `scripts/zibal-integrer.js`, qui décrit chaque retouche.

Relevé du 2026-12-11 (≈ 16:42 UTC). Fichiers récupérés par simples GET (curl puis Chromium headless), sans connexion ni formulaire. Rien n'a été modifié : les octets de `page/page.html` et de `jeu/*` sont ceux servis.

## Page itch.io

- URL : https://sykka7.itch.io/5ibal2 (HTTP 200, 19 945 octets, enregistrée dans `page/page.html`)
- Titre affiché : `2ibal2` (`<title>` : `2ibal2 by Sykka7`). Le slug de l'URL est `5ibal2`. Le `<title>` du jeu lui-même (index.html) est `Zibal 2`.
- Auteur : `Sykka7` (https://sykka7.itch.io)
- Identifiant itch du jeu : `games/5578230` (meta `itch:path`)
- Description de la page : **absent from the page** (aucun bloc de description ; seule la meta `twitter:description` générique d'itch : « Play in your browser »).
- Tableau « More information », en entier :
  - Published : `11 December 2026 @ 12:13 UTC` (affiché « 4 hours ago »)
  - Status : Released
  - Platforms : HTML5
  - Author : Sykka7
- « Updated » (pied de page) : `11 December 2026 @ 12:13 UTC`
- Tags : absent from the page
- Genre : absent from the page
- « Made with » / moteur : absent from the page
- Prix / classement : fil d'Ariane « Games › Free »
- Fichiers téléchargeables (zip/exe/apk…) : absent from the page (aucune section de téléchargement, uniquement le bouton « Run game »).
- Commentaires : le widget de commentaires est présent mais vide (« Log in with itch.io to leave a comment. »). Aucun commentaire, donc aucune mention de Frutiparc, Motion Twin, Zibal, code source ou réutilisation.

## Licence / permissions / code source / crédits

- Sur la page itch.io : **aucune** mention de licence, de permission, de code source ni de crédits.
- Dans les fichiers du jeu : aucun fichier LICENSE/README, aucun écran de crédits. Les seules mentions d'origine sont des commentaires de code, cités tels quels :
  - `jeu/assets.js`, ligne 1 :
    > `// Généré par tools/build_assets.py depuis le SWF original de Zibal (Motion Twin). Ne pas éditer à la main.`
  - `jeu/game.js`, lignes 1-5 :
    > `/* Zibal 2 — prototype navigateur (JS + Canvas, sans moteur)`
    > ` * Mécanique portée de Zibal.hx (Fever, Motion Twin) + règles de Zibal 1 (Frutiparc) :`
    > ` * 4 pattes-ressorts, on relance toujours la plus ancienne, gravité, vie qui baisse`
    > ` * selon la violence des chocs, fruits à ramasser pour ouvrir le portail, monstres à ne pas réveiller.`
    > ` */`
  - `jeu/game.js`, ligne 10 : `const FPS = 40;                 // cadence d'origine des jeux Fever`
  - `jeu/game.js`, ligne 67 : `// Version de présentation (presentation.html) : Zibal seul, grottes générées seulement.`
  - Texte de menu présent dans le code mais non affiché dans cette version (`presentation: true`) : `Grottes de Zibal 1`, `Bravo ! Les 8 grottes de Zibal 1 sont terminées. Les grottes générées t'attendent.`
- Aucune déclaration de licence explicite n'existe donc, ni sur la page ni dans les fichiers.

## Intégration et moteur

- Intégration : attribut `data-iframe` du bouton « Run game » (`iframe_placeholder`), iframe `game_drop` vers
  `https://html-classic.itch.zone/html/21307056/index.html?v=1796991227`
- Moteur : **aucun moteur** — JavaScript + Canvas 2D écrits à la main. Preuves : `index.html` ne charge que `assets.js` et `game.js` ; en-tête de `game.js` « prototype navigateur (JS + Canvas, sans moteur) » ; `canvas.getContext('2d')` ; pas de wasm, pas de pack de données.
- `index.html` contient `<script>window.ZIBAL_CONFIG = { presentation: true };</script>`.
- Tous les graphismes sont des chaînes SVG embarquées dans `assets.js` (`window.ZIBAL_ASSETS`, clés : head, leg, legBase, seed, light, bar, fruits[4], monsterSleep, monsterAwake[15], portal[18], debris[3], caves[8], props{29}, islands[7], kalugaParts{17}, kbutterfly, fishPoulpi[25], poulpi[61], snails[2]). Aucun fichier image, audio, police ou JSON séparé.
- La dernière ligne de l'`index.html` servi est ajoutée par itch.io après `</html>` : `<script defer src="https://static.itch.io/htmlgame.js" type="text/javascript"></script>` (voir « Blocked »).

## Fichiers reproduits

| Chemin | Taille (octets) | SHA-256 | URL source |
|---|---:|---|---|
| page/page.html | 19945 | `92c3f6ebcccd532a69be58647185521f1e402a95b88f50cab174eb7bc6075f0c` | https://sykka7.itch.io/5ibal2 |
| jeu/index.html | 3316 | `999f84c7398046765a781391d25cb483e241d053fde9eb0ae8c73934326488d3` | https://html-classic.itch.zone/html/21307056/index.html?v=1796991227 |
| jeu/assets.js | 1892115 | `c83eebdc59206cc1cf9fcfe1cc563c0f30987a5f3bf17f32482ac6b5084464dd` | https://html-classic.itch.zone/html/21307056/assets.js |
| jeu/game.js | 258644 | `629f5665b479b414374143cd119e1c665dbf99b322f91988e15830ba6453f952` | https://html-classic.itch.zone/html/21307056/game.js |

Total `jeu/` : 3 fichiers, 2154075 octets.

Passe statique (curl, suivi des `script src` et recherche de noms de fichiers dans le JS) et passe dynamique (Chromium headless, ≈ 2 min de jeu dans les trois modes, toutes les réponses du domaine du jeu enregistrées) : mêmes 3 fichiers, octets identiques (`cmp`). Aucun chargement différé observé.

En-têtes observés : `index.html` `text/html; charset=utf-8`, `last-modified: Fri, 11 Dec 2026 12:13:47 GMT` ; `.js` `text/javascript; charset=utf-8`.

Captures (`captures/`, 960 × 720, deviceScaleFactor 1) : `01-menu.png`, `02-jeu-grotte.png`, `03-jeu-en-cours.png`, `04-mort.png`, `06-eau-qui-monte.png`, `07-grands-espaces.png` (en ligne) et `copie-locale.png` (copie hors ligne).

## Copie hors ligne

`jeu/` servi par un serveur statique local (127.0.0.1, `text/html` / `text/javascript` ; pas de COOP/COEP nécessaire : pas de wasm ni de SharedArrayBuffer), chargé dans Chromium headless avec toute requête hors 127.0.0.1 interrompue :

- **La copie fonctionne** : menu affiché, clic sur « Jouer », grotte générée, pattes lancées, vie et chrono actifs, sauvegarde `localStorage` écrite (`captures/copie-locale.png`). Aucune erreur JS.
- Une seule requête échoue : `https://static.itch.io/htmlgame.js` (la balise ajoutée par itch.io en fin d'`index.html`), interrompue ; le jeu démarre sans elle. Les 3 requêtes locales répondent 200.

## Le jeu, tel qu'observé (headless) et lu dans le code non minifié

- **Langue de l'interface** : français uniquement (`<html lang="fr">`).
- **Écrans** : « Chargement… » → menu (carte HTML dans `#ui` par-dessus le canvas) → jeu (canvas). Pas d'écran « game over » ni d'écran de score séparé. Écran d'erreur prévu (« Oups, un problème est survenu. » + bouton « Recharger »).
- **Menu de cette version** (texte exact) : `Zibal 2` ; boutons `Jouer`, `Eau qui monte` (« grimpe avant d'être rattrapé » / « reprendre au n° N »), `Grands espaces` (« des îles flottantes dans le vide ») ; champ `Graine` (nombre, aléatoire par défaut) ; petits boutons `Nouvelle partie générée`, `Nouvelle partie « Eau qui monte »`, `Nouvelle partie « Grands espaces »` ; aide : `Clic / tap : lancer la patte la plus ancienne vers le viseur · Espace : lâcher Zibal · R : recommencer · Échap : menu`.
- **Modes** (`run.kind`) : `gen` (grottes générées à partir de la graine), `rise` (eau qui monte), `sky` (îles flottantes). Le code contient aussi `classic` (8 grottes « Zibal 1 », données `caves[8]` présentes dans `assets.js`) et un second personnage « Zibelle » (`pink`) : les deux sont désactivés ici par `ZIBAL_CONFIG.presentation = true`.
- **Commandes** :
  - Souris / tactile (événements pointer sur le canvas) : clic/tap = lancer la patte la plus ancienne vers le viseur ; clic droit = « fil collant » ; curseur système masqué (`cursor: none`), viseur dessiné.
  - Clavier : `Espace` = lâcher toutes les pattes, `R` = recommencer le niveau, `Échap` = menu. Entrée et flèches sans effet en jeu normal (flèches / ZQSD seulement en « caméra libre »).
  - Boutons HUD en haut à droite : `≡` menu, `↺` recommencer, `⤓` lâcher ; plus deux boutons de test visibles (`TEST_BTNS = true`) : `◎` caméra libre, `∞` invincible.
- **Niveaux** : générés procéduralement (graine + numéro `n`), suite sans fin observée ; certains niveaux sombres (`isDarkRun`). Contenu vu/lu : fruits, portail, monstres endormis qui se réveillent et crachent des graines, toiles avec créatures à délivrer, lagons/cascades, poissons, « Poulpi », escargots, papillons (bonus), courants d'air, passages secrets, cages de bébés (mode eau qui monte).
- **But / fin de niveau** : ramasser tous les fruits ouvre le portail (« le portail s'ouvre dès le dernier fruit mangé ») ; entrer dans le portail fait passer au niveau suivant (`n++`, vie regagnée en partie).
- **Fin de partie** : barre de vie (100) qui baisse selon la violence des chocs, le frottement contre les parois, les graines des monstres (et l'eau : barres de respiration / mouillé). À 0 : petite animation de mort (saut puis chute, 100 images à 40 i/s) puis **le même niveau redémarre automatiquement** avec la vie à 100 — observé : `life 0 → 100`, même `seed`/`n`, le chrono continue. Pas de vies limitées, pas de « game over » définitif.
- **Score** : pas de score en points. HUD : fruits ramassés (icônes), barre de vie, chrono général `MM:SS:mmm` (tourne pendant toute la partie, morts comprises ; en pause au menu), compteur de bébés sauvés `x / y` dans le mode à cages. La progression affichée au menu est le numéro de niveau (« reprendre au n° N »).
- **Stockage** : `localStorage` uniquement, préfixe `zibal2.` — clés observées : `zibal2.gen`, `zibal2.rise`, `zibal2.sky` (JSON `{seed, n, status, timeMs, saved}`, écrites toutes les 5 s, à la mort, au menu, à `pagehide`/`visibilitychange`) ; dans le code aussi `zibal2.char` (personnage choisi) et `zibal2.classic` (nombre de grottes terminées). Pas d'IndexedDB, pas de cookies.
- **Réseau** : aucun `fetch` / `XMLHttpRequest` / WebSocket dans le code ; aucune requête observée hors des 3 fichiers (plus le script d'itch.io). Le jeu émet des `CustomEvent` locaux sur `window` : `zibal:trophy`, `zibal:catch`, `zibal:secret`. Objet de débogage global `window.ZIBAL`.
- **Paramètres d'URL lus** : `gen`, `sky`, `rise` (graine), `n`, `char`, `cave` (ignoré en présentation), `dark`, `magnet`, `stamina`, `falls`, `poulpi`.
- **Canvas** : monde logique 600 × 450 (4:3), 40 images/s de simulation ; le canvas prend la plus grande taille 4:3 tenant dans la fenêtre (960 × 720 pour une fenêtre 960 × 720), multipliée par `devicePixelRatio` plafonné à 2 ; se redimensionne avec la fenêtre (vérifié à chaque image). Caméra reculée de 25 % dans les modes générés.
- **Son** : aucun (pas d'`AudioContext`, pas d'`<audio>`, aucun fichier audio).

## Source lisible

Oui, intégralement : `game.js` (4 174 lignes, 258 644 octets) est du JavaScript non minifié et commenté en français ; `assets.js` est une seule affectation JSON contenant les SVG. Pas de source map, pas de wasm, pas de `.pck`. Le commentaire d'`assets.js` cite un outil `tools/build_assets.py` et `game.js` cite `presentation.html` et `Zibal.hx` : ces fichiers ne sont pas publiés sur la page.

## Blocked

- `https://static.itch.io/htmlgame.js` — hôte `static.itch.io` refusé par le proxy (HTTP 403 à la connexion, `ERR_TUNNEL_CONNECTION_FAILED`). Script ajouté par itch.io à l'`index.html`, non récupéré.
- Les autres ressources de la page itch.io elle-même (CSS/JS/images d'itch sur d'autres hôtes) n'ont pas été demandées : seule la page HTML a été téléchargée.

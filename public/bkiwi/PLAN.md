# Burning Kiwi — portage natif JS

Objectif : reproduire **Burning Kiwi** (Flash AS2, scène 350×350 à 40 images
par seconde, Motion-Twin 2004, build 1422 du 12 juillet 2004) en JS natif,
**sans rien changer au jeu** — mêmes dessins, mêmes fontes, mêmes musiques et
sons, mêmes animations de clips, mêmes circuits, même physique des voitures,
même timer de secours, mêmes règles de vitesse —, pour le jouer dans `/light`
(onglet Burning Kiwi) et sur le bureau (fenêtre « Burning Kiwi », disque
`bkiwilight`). Le SWF d'origine reste au catalogue (`bkiwi1`) et se joue
toujours sous Ruffle.

Sources de fidélité :

- **tout le source AS2 du jeu** est dans `Games/burningKiwi/inc/` (code.as,
  mainGame.as, IA.as, gameMovies.as, sounds.as, preload.as, main.as, menu.as,
  mainFinal.as, gameData.as) : le portage en est une **traduction fonction
  par fonction** (`jeu/moteur.js`, `jeu/menu.js`, `jeu/final.js`), les
  variables de la timeline du clip principal devenant `M.<nom>` ;
- `Games/burningKiwi/burningkiwi.swf` est le disque joué (non obfusqué, les
  noms d'auteur sont dans le fichier) : ses scripts d'image et de bouton ont
  été **désassemblés** (`scripts/disasm-as2.js --sprites`) et transcrits à
  la main dans `jeu/scripts-images.js` ; le clip principal (sprite 637)
  tient tout le code à son image 1, `main()` à l'image 2, le retour à la 3 ;
- les bibliothèques compilées sans source : `timer.as` (`_global.gtmod`,
  la moyenne glissante 0,97 / 0,03 de `delta × 0,032` — PAS `delta / 32` :
  la bibliothèque a deux branches et le fichier compilé prend celle de
  `timerConstant = 32 / 1000`, d'où un gtmod de 0,800 à 40 i/s et non
  0,78125 ; la transcription les avait inversées, et le portage roulait
  2,4 % moins vite qu'en Flash à chrono égal — voir `jeu/biblio.js`),
  `depth.as` (initDepth,
  calcDepth, unlockDepth), `sounds.as` (playSound, fadeSound, forceSoundMC),
  `keyNames` (les noms de touches en français) → `jeu/biblio.js` ;
- `gameData.as` est **évalué tel quel** par `scripts/gen-bkiwi-donnees.js`
  pour produire `jeu/donnees.js` — les cinq voitures (carStats), les
  constantes de la physique (roadFriction 0,99, stepMax 9, borderMaxSpeed 3,
  nitroMaxSpeed 18, baseNitroTimer 60…), les six circuits et le tutorial,
  leurs 218 checkpoints ; le seul écart de la source au fichier compilé
  (`demoLabel`) est celui du fichier ;
- les circuits `track00..05.swf` et `track99.swf` (le square du tutorial),
  l'intro `intro.swf` : extraits en bibliothèques à part
  (`data/track0N.json`, `data/intro.json`) qui prennent la place d'un clip
  vide comme `loadClip` le faisait (`startPreload`) ;
- les musiques `bk00..05.mp3`, `bkMenu.mp3` se lisent là où le disque Flash
  les prenait : `/swf/games/burningKiwi/`.

## Le jeu (résumé du source)

Une course vue de dessus, la caméra suit la voiture du joueur (`scrolling`).
La physique (`manageGame`) : une vitesse `speed` poussée par
`gtmod × ((currentMaxSpeed − speed) / (currentMaxSpeed + 15)) × statAccel ×
accelBoost`, freinée par `roadFriction^gtmod`, une vitesse « d'inertie »
`speedA` qui suit `speed` à 0,9^gtmod, un angle d'accélération `accelAng`
qui rattrape la rotation, et un **stepping** par pas de `stepMax` pixels où
chaque pas est testé contre `borderZone` (la terre : pas ramenés à
borderMaxSpeed / borderMaxAccelSpeed) et `outZone` (le vide : vitesse à 1,
demi-tour forcé). La rotation perd de son efficacité avec la vitesse
(rotationVitesseRapide / Lente), la nitro (les kiwis) porte currentMaxSpeed à
18 pendant baseNitroTimer, le super départ (accélérateur tenu pendant le
décompte, `fakeSpeed` proche de `optimalStartSpeed`) donne une nitro
proportionnelle. Les IA (`moveIA`) suivent les checkpoints, avec leurs
propres stats (carStatsIA × facteur du circuit) et une part de hasard
(`randomT`). Les collisions entre voitures (`testHitCar`) échangent les
vitesses. Le chrono est `getTimer() − timerLap`.

Modes : Challenge (ARCADE, la course du jour, classée), essais (TRAINING),
tutorial, évolution (FRUTICUP, SURVIVOR, GHOSTRUN), épreuves (TIMETRIAL,
DUEL, KIWIRUN). La fruticard (slot 0) garde les coupes ($ws, $wss, $wc, $wcs),
les écuries ($ac) et les records par circuit ($ts) ; le slot 1 les
préférences, le slot 2 les modes débloqués.

## Le lecteur

Le lecteur de liste d'affichage de Kaluga (`/kaluga/moteur/`) : formes
vectorielles, morphs, images, fontes embarquées, champs de texte (HTML
compris — le résumé de la FrutiCoupe), boutons, masques (`setMask` : le
décompte 3-2-1-GO découpe le circuit à la forme des chiffres), hitTest par
forme (les zones des circuits), horloge virtuelle à 40 images par seconde
(`getTimer()`), scripts d'image dans l'ordre du lecteur.

## Le mode fantôme (Ghost-Run), rendu jouable

Le mode est compilé dans le SWF — enregistrement d'une position toutes les
deux images, relecture interpolée, voiture translucide à vingt pour cent —
mais son bouton de menu est resté EN COMMENTAIRE (`inc/menu.as`, après
« elite ») et `unlockMode` n'a jamais été appelé pour lui : personne n'y a
jamais joué. Le portage repose le bouton au mot et au pixel près (identifiant
65, place −23 ; 240, « Rivalisez avec votre pire adversaire: vous ! ») et
ouvre le mode comme le contre-la-montre.

Deux choses que le fichier ne faisait pas :

- **la trace survit à la page.** Elle part au serveur, une par joueur et par
  circuit, celle du meilleur temps (`/api/bkiwi/ghost`, table `bkiwi_ghosts`).
  Le codec (`jeu/fantome.js`) écrit cinq octets par point — position au pixel,
  rotation absolue sur un octet, donc sans le saut de +179 à −179 — en base64
  d'URL sans remplissage : une course entière tient dans dix kilo-octets et
  traverse un formulaire sans qu'un caractère soit ré-encodé. Elle ne voyage
  qu'à l'entrée en Ghost-Run, jamais avec la fruticard ;
- **le fantôme tient toute la course.** D'origine, la fin de chaque tour
  comparait le temps CUMULÉ à celui d'une COURSE ENTIÈRE
  (`if ( ghost.raceTime < previousGhost.raceTime || previousGhost == undefined )`) :
  au premier tour le cumul d'un tour gagne toujours, et le fantôme affronté
  était remplacé par l'enregistrement en cours — le lecteur relisait alors le
  tableau qu'il écrivait, et la voiture fantôme collait à la nôtre. Le bouton
  n'ayant jamais été posé, ce défaut n'a jamais été vu par un joueur ; le
  remplacement se décide donc à l'arrivée, sur les temps complets.

Le fantôme court avec l'écurie qui a fait le temps, pas avec celle qu'on a
choisie aujourd'hui. Une course abandonnée ou trichée n'en laisse pas.

## Le pont Frutiparc (`plateforme.js`)

`J.Client` tient lieu de `bkiwi.KiwiClient` : les mêmes drapeaux que le jeu
sonde d'image en image (fl_success, fl_localScore, connected, error,
reseting, forcePause, gameRunning), `dailyData = '<daily trk="N"/>'` demandé
à `/api/bkiwi/daily` (le même calcul que le classement), les slots sur
`/api/loadFrutiSlots` / `/api/saveFrutiSlot` (Infinity ↔ 9999999, comme le
SWF rustiné), le claim de Fruit Défendu sur `/do/fdclaim` (mode = vs.gameMode,
seul ARCADE consomme), le score sur `/api/saveScore` avec le circuit en clair
(`track`) et le mode (`gm` : seul le Challenge alimente la cuve du jour).

La session est **blanche** (tous les modes ouverts, la fruticard tenue) ;
c'est le quota de FD qui décide si le premier bouton dit « challenge » ou
« essais » (`checkMode`, `Client.isRanked`).

## La cadence et les touches (`jeu/cadence.js`)

Le lecteur avance la physique à pas fixes de 25 ms sur une horloge virtuelle
(`Scene.demarrer`, flash.js) : `getTimer()` — donc le chrono, `getTimer() −
timerLap`, et le gtmod du timer de secours — ne connaît que les pas, et une
image qui tarde est rattrapée par autant de pas (jusqu'à 500 ms). Mesuré au
pilote automatique jouant dans le pas : 21,350 s au tour sur Green Hill, que
les images durent 16,7 ms, 33 ms (processeur ralenti quatre fois) ou 150 ms
(fil occupé 90 ms toutes les 200 ms, six pas par image).

Mais le joueur pilote au temps, et chaque pas lisait le clavier à l'instant de
son exécution : six pas joués en rafale lisaient tous le clavier tel qu'il est
à la fin de la rafale — une flèche lâchée au milieu des 150 ms l'était pour
les six pas. Le chrono était juste, la course n'était plus la même. Chaque
frappe est donc **datée** (`ev.timeStamp`, l'heure de la touche) et appliquée
devant le pas dont c'est l'instant (`tPrecedent − accumule`, l'heure à
laquelle ce pas aurait dû tomber) : la règle du Flash Player d'époque, dont le
minuteur exécutait l'image k à 25·k ms. La physique ne dépend plus que de la
suite des frappes et de leurs dates : le même rejeu de touches donne la même
course, au millième de pixel, à 25 ms réguliers, à 16,7 / 33,3 ms et à
10 / 40 / 70 ms (`test/bkiwiCadence.test.js`), là où l'ancienne lecture ne
bouclait même plus le tour sous les rafales. Le pilote de test et les bancs
qui jouent *dans* le pas posent l'état du clavier directement
(`K.Key.$cadence.presser0`).

## Vérification contre Ruffle

Le SWF sous Ruffle (game-popup.html) et le portage, pilotés au clavier avec
les mêmes entrées et les mêmes délais (Playwright) : accélérateur tenu
pendant tout le décompte puis en course, la voiture du joueur est au même
pixel près à 0,93 s de course (y 1308 sous Ruffle contre 1315), même super
départ, même sortie de piste au même endroit, même demi-tour forcé dans le
vide, mêmes voitures IA ; un virage à gauche d'une seconde au même instant
amène les deux voitures contre la même bordure, à la même hauteur. Seule
différence : le préchargement du circuit prend 0,3 s au portage (les
bibliothèques se reconstruisent), et rien au SWF en cache — hors course.

## Le mode en ligne (MULTI) et la X Violet

Un mode qui n'existait pas dans le fichier : des courses à deux, trois ou
quatre pilotes du parc, sur n'importe lequel des six circuits, bouton
« en ligne » des modes de jeu. Rien n'y est classé : c'est pour s'amuser.

**Pourquoi ça ne lague pas.** Le Battle de Frutisnake fait jouer la partie
par le serveur, parce que deux serpents qui se touchent, c'est la fin de l'un
des deux. Une course n'a rien à trancher : chacun pilote *sa* voiture, avec
la physique du jeu, au pas, exactement comme en solo — la touche agit à
l'image même où on l'enfonce, le réseau n'est jamais entre le doigt et le
virage. Vingt fois par seconde, la voiture dit où elle est (`multi.js`,
`tickCourse` : x, y, cap, vitesse, nitro, tour, balise), et le serveur
(`server/net.js`, balise `<kw>` — « bk » était déjà un code du protocole
d'époque) le relaie aux autres pilotes du salon, sans le lire. Les voitures
des autres se dessinent entre deux positions reçues, un dixième de seconde en
arrière du présent (`avancerDistants`) : ce retard absorbe la gigue du
réseau ; quand une position tarde, la voiture est prolongée sur son cap à sa
vitesse, puis s'arrête plutôt que d'inventer. Les voitures ne se cognent pas
(elles se traversent, comme un fantôme) : une collision à cent millisecondes
de distance ne serait la même pour personne.

**Le départ et l'arrivée.** L'hôte lance quand les autres sont prêts ; chacun
charge le circuit et le dit ; le serveur donne alors l'heure du GO, la même
pour tous (traduite en heure locale par l'écart d'horloge relevé au ping,
`reseau.js`, `heureLocale`). Le décompte 3-2-1 attend ce GO, le voyant réseau
tournant en attendant. Le chrono de chacun est le sien ; à l'arrivée il part
au serveur, qui classe **au temps** (deux pilotes partis au même instant : le
meilleur chrono est devant, qu'il ait ou non le réseau le plus court). Quand
tous sont arrivés — ou ont renoncé (échap), ou quatre-vingt-dix secondes après
le premier — le résultat tombe, et le salon est prêt pour la revanche. Pas de
pause en ligne : les autres ne s'arrêtent pas avec vous.

**La X Violet.** La voiture du mode, et de lui seul (sixième bouton du choix
des voitures, pour tout le monde) : la meilleure valeur de chaque colonne de
`carStats` parmi les cinq écuries (rotation 9, accélération 1,8, frein 0,93,
maniabilité 0,992, vitesse 16,2, adhérence 0,7), sept nitros — le plafond du
jeu —, et une carrosserie à part : celle de l'UltraCop (habillage 41 du clip
`car`, la seule entourée de rayons de lumière), teinte en violet
(`Color.setTransform`), phares allumés même de jour (`phares` dans ses stats,
lu par `attachCar`). Les cinq écuries n'ont rien de tel : on la reconnaît de
loin. Dans le menu, c'est le dessin de l'UltraCop (`car_5`) teint qui la
figure.

Le salon (hub des courses ouvertes, pilotes au stand, circuit, voitures,
prêt, lancer) est un panneau HTML posé sur la scène (`index.html`,
`#bk-multi`) : des listes et des boutons, ce que le canevas fait mal. Le fil
est celui du Battle de Frutisnake (`/snake3/reseau.js`, options `balise` et
`salon`), qui mesure l'aller-retour et l'écart d'horloge.

Tests : `public/bkiwi/server/net.test.js` (le pont à blanc, horloge
injectée) et `test/bkiwiMulti.test.js` (deux pilotes sur la WebSocket du
parc, de bout en bout).

## Sirocco, le septième circuit

**D'où il vient.** Les vignettes laissées par Motion-Twin
(`Games/burningKiwi/images/`) sont huit, le jeu n'en montre que sept :
`teaserDesert.jpg` n'a jamais servi. Un circuit du désert était prévu, il n'est
pas sorti. Sirocco le fait, avec les dessins d'origine : rochers, cristaux,
buissons, tubes, bulles Frutiparc et coquillages sont repris des planches des
autres circuits (`scripts/bkiwi-sirocco/planche.js`), ses feux de nuit sont ceux
de Banana Derby, l'eau de son mirage celle de Terre Grise, sa musique celle de
Jupiter IV.

**Ses décors inédits.** Le désert n'ayant jamais été dessiné, quatorze objets
sont neufs : cactus, figuiers de Barbarie, dattiers, virevoltants, scarabées, et
ce qu'un explorateur a semé en route (boussole, chapeau, gourde-kiwi, pastèque).
Ils suivent la règle des planches d'origine — un kart parmi des jouets et des
fruits plus grands que lui. `scripts/bkiwi-sirocco/objets.js` les modèle,
`atelier.js` les peint (rampes de teintes, brosse, trait brun, ombre plate, pied
pris dans le sable), sans dépendance et toujours à l'identique. Ce n'est que du
paysage : aucun n'arrête une voiture.

**Ce qu'il a d'inédit.** Partout ailleurs la route ne change pas. Ici
(`jeu/sirocco.js`) :

* *le vent* pousse vers l'est, par rafales que le sable annonce : vent dans le
  dos on va plus vite, de travers on vise à côté de la route pour y rester ;
* *les dunes avancent* et mangent la chaussée, un peu plus à chaque seconde :
  trois tours, trois circuits. Au plus serré, à la fin, il reste 30 pixels ;
* *la Passe*, le raccourci qui évite l'épingle, se referme : 81 pixels libres au
  premier tour, 39 au deuxième, barrée au troisième — et on s'y enlise ;
* *l'oasis* s'efface quand on approche.

Rien n'est tiré au sort : tout dépend du temps écoulé depuis le GO, compté en
pas de physique. Un temps se compare, un fantôme a couru la même course, et en
ligne chacun voit le même désert.

**Où il se branche.** `track06.json` a la forme des autres circuits ; `M.tracks[6]`
et `M.CP[6]` s'ajoutent, `M.nbTracks` reste 6. `moteur.js` consulte
`J.sirocco` aux endroits utiles (entrée sur le circuit, pas de physique, test
du bas-côté, déplacement des voitures) ; ailleurs, l'objet est inerte. La
vignette et la ligne du palmarès sont greffées en mémoire sur `bkiwi.json`
(`J.sirocco.greffer`). Il est dans la liste des courses, avec les quatre circuits
ouverts à tous (Jupiter IV et Mistral kiwi se gagnent toujours à la coupe élite),
et dans celle des circuits en ligne. Les coupes n'y passent pas.

**Classé comme les autres** (depuis janvier 2027). Il a son record permanent et
son Challenge (`bkiwi_track6_classic`, `bkiwi_track6_challenge`), sa mise à prix
et son défi au doigt. `getBkiwiDailyTrack` (server.js) fait tourner les sept
circuits : chacun passe une fois par bloc de sept jours, et l'ordre avance d'un
cran chaque semaine pour qu'aucun ne reste cloué à un jour de la semaine.
L'archive d'avant 2027 se relit avec l'ancienne rotation, à six.

**Son écusson.** Un picto (`pictos/sirocco.png`, 40 × 40), sur la charpente des
écussons d'écurie : `scripts/bkiwi-sirocco/picto.js`. Il va à qui finit le
circuit une fois, en solo comme en ligne (`bkiwiDonnerPictoSirocco`, server.js) ;
ceux qui l'avaient déjà bouclé le trouvent à leur connexion. Il ne compte pas
dans la consécration. Test : `test/bkiwiSiroccoPicto.test.js`.

**Le redessiner.** `scripts/bkiwi-sirocco/trace.js` (route, dunes, raccourci),
`decor.js` (objets), puis `node scripts/bkiwi-sirocco/generer.js`, qui calcule
aussi la trajectoire des adversaires pour qu'ils passent quand les dunes sont
arrivées. Un objet ajouté ou retouché : `planche.js` d'abord, qui refait la
planche. Tests : `test/bkiwiSirocco.test.js`.

## Au doigt : la piste est la commande

Sur un écran tactile, pas de manette (une rangée de boutons sous la piste,
c'était six cibles minuscules à viser sans les regarder pendant que la
voiture file). On touche la piste **là où l'on veut aller** : à chaque pas
du jeu, le cap de la voiture est comparé à la direction du doigt (la caméra
suit la voiture, elle est au milieu de l'écran), et la touche gauche ou
droite est tenue jusqu'à ce qu'elle pointe dessus ; le doigt posé est
l'accélérateur, relevé la voiture roule sur son erre ; un second doigt posé
freine tant qu'il reste là (le premier continue de viser : on freine en
braquant) ; un double-tap met la nitro ; une pastille en haut à gauche met en
pause. (Le frein « doigt sur la voiture » de la première version demandait de
viser une cible de vingt pixels en mouvement : trop dur.) Tout
passe par les touches du jeu (`K.Key`, datées par la cadence) : la physique
ne sait pas qu'on joue au doigt. Pendant le décompte, le doigt posé fait
monter la fausse vitesse du super départ. Une pastille de visée suit le
doigt (rouge quand on freine), et le mode d'emploi s'affiche au
premier départ sur l'appareil (`localStorage`). À la souris, rien de tout
cela : on a le clavier. (`index.html`, « LA PISTE EST LA COMMANDE ».)

**La course au doigt, déclarée.** Pour le défi au doigt des quêtes (une
quête par semaine : un circuit à boucler au doigt à moins de quinze
secondes du record absolu du parc), l'arrivée dit au serveur si la course a
été pilotée au toucher et sans une touche du clavier (`saveScore … doigt=1`,
`J.courseAuDoigt`). Le suivi se fait par voiture (`M.carPJ`, neuve à chaque
course) : une touche de pilotage frappée au clavier pendant la course la
disqualifie, une course neuve repart de zéro. C'est une déclaration du
client, comme le reste du score : elle se triche aussi facilement qu'un
temps.

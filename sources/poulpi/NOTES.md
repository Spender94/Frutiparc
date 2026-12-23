# Poulpi — d'où viennent ces fichiers, et comment le jeu a été reconstitué

Poulpi 1.2 (Motion-Twin, Flash MX / ActionScript 1, scène 500 × 500, 40 images/s).

## Les sources d'origine (hors dépôt, dossier de travail de Sykka : `Games/poulpi`)

| Fichier | Ce qu'on en tire |
|---|---|
| `poulpi.swf` (202 405 octets, copié dans `origine/`) | Ré-export Animate du `.fla` : TOUS les dessins, scénarios, textes, images et sons — mais AUCUN script et aucun nom de liaison (export AS3, version 43). |
| `poulpi.fla` (Flash MX, conteneur OLE) | Les scripts d'image et de bouton, avec leur numéro d'image exact, et les noms de liaison de la bibliothèque. |
| `inc/code.as`, `inc/mainProgram.as` | Toute la logique du jeu. |
| `timer-v3.as` (Games/kaluga/anim/credits) | Le minuteur Motion-Twin : `adjustTimer`, `adjustTimerFact`, `randomT`, `FPS`. |

## Lecture du `.fla`

Chaque symbole est un flux OLE « Symbol N ». Une image-clé s'y reconnaît à ses 24 octets
`17 <durée u16> … ff ff ff 3f ff ff`, suivis de son étiquette puis de son script (chaînes `ff fe ff <n>` UTF-16).
Le nom du calque suit ses images. On en tire, par symbole : étiquettes, scripts, image de départ et durée.
Les étiquettes retrouvées sont exactement celles du SWF, ce qui apparie les symboles du `.fla` aux clips du SWF.

## Clips du SWF ↔ noms de liaison

| Clip SWF | Liaison | Scripts d'image (image : script) |
|---:|---|---|
| 250 | main (scénario du jeu) | 1 : musique, stop · 2 : loadParam (serveur), stop · 4 `init` · 5 `boucleMain` : mainProgram() · 6 : gotoAndPlay("boucleMain") · 7 `gameOver` : cleanAll() · 12 : attache killEat/killAir en (250,200) · 18 : sonGameOver, stop |
| 77 | pj | 1 : stop · 2 `under` : stop — enfants hitMask(28), tir(36), skin(71), peur(76) |
| 71 | pj SKIN | 12 : →marche · 23 : →arretUW · 34 : →marcheUW · 53 : →freeze · 59 : stop · 61 : stop |
| 36 | tir | 1 `off` : stop, _visible=false · 2 `start` : _visible=true · 5 : stop · 10 : gotoAndStop("off") |
| 34 | tir sous-anim | 5 : gotoAndPlay(1) |
| 76 | gouttes peur | 1 : stop · 6 : gotoAndPlay("boucle") (boucle = 2) |
| 80 | bulle | 1 : stop · 3 : stop, kill=true |
| 95 | item (1 pomme, 2 ruche ; skin = 93, 5 images) | — |
| 98 | itemUnderWater | — |
| 110 / 111 | chiffres / compteur | compteur : 1 init · 2 `boucle` : pose les chiffres · 3 : gotoAndPlay("boucle") |
| 161 | fish | 19 : gotoAndPlay("mache") (mache = 4, normal = 20) |
| 148 / 164 | killEat / killAir | 144 (dans killEat) : attentes getTimer aux images 30-38 et 69-71, 72 `boucle` : nonos._y-=tmod*1.5, 73 : →boucle · 125 : 2 : if(random(8)) gotoAndPlay(1), 6 : gotoAndPlay(1) · 143 : 40 : gotoAndPlay(1) |
| 187 | levelIndicator | 6 : timerFin=getTimer()+2000 · 8 : if(getTimer()<timerFin) →boucle (7) · 15 : stop, removeMovieClip |
| 190 | dunk | 33 : stop, removeMovieClip |
| 193 | etoile | 21 : removeMovieClip |
| 194 | infoBulle | 7 : stop · 13 : removeMovieClip |
| 181 | popUpBonus | aucun script |
| 239 | intro + menu | 19 `menu` : poulpe1/2 cachés, options, stop() · 27 : stop · 34 : gotoAndPlay("menu") · 44 : updateBackground(decor) · 47 : stop, _parent.play() |
| 249 | game over | 1 : scoreFinal · 24 : stop · 39 : poulpe1 visible · 40 : stop |
| 205 | intro du préchargeur | 10 : sonPiqure · 38 : sonVerreExplose (pan -70) · 59 : stop, _root.play() |
| 213 | étoiles du titre | 1 `boucle` : 1 fois sur 10, une étoile dans maskTitle · 2 : →boucle |
| 220 | qualité | LOW/MEDIUM/HIGH : stop |
| 14, 125 | yeux | 2 : if(random(20|8)) gotoAndPlay(1) · 6 : gotoAndPlay(1) |
| 118 | aile | 5 : gotoAndPlay(1) |

Sons (bibliothèque) : sonDanger auSecours · sonDevore glup · sonDing ding1 · sonGameOver ohno! · musicIntro/musicLoop worldOfChip ·
sonPiqure aieAigu · sonPlouf1/2 plouf1Grave(-v2) · sonSaut boing02 · sonSautUW couinement · sonVerreExplose glassbreak · sonYahou yahou.

## Minuteur (timer-v3)

`initTimer(32)` : lagFactor = 32. À chaque image : `lagFactor = 0.97*lagFactor + 0.03*écart_ms` ;
`timerFactor = lagFactor*32/1000` ; `FPS = 32/timerFactor` ; `adjustTimer(v) = v*timerFactor` ;
`adjustTimerFact(f) = f^timerFactor` ; `randomT(n) = random(round(n/timerFactor))`.

## Hypothèses (ce que les sources ne disent pas)

- `deep.as` (`getd`) est introuvable. `getd("_global.DEPTH_X")` est rendu ici par « une profondeur libre du plan X » :
  base du plan + rang, le rang tournant sur 100 (les plans sont espacés de 100). Seul l'ordre d'empilement en dépend.
- `sounds.as` (`playSound`, `playSoundPan`, `startMusic`, `stopMusic`) est introuvable : `musicIntro` est joué une fois, puis
  `musicLoop` en boucle. `sonPlouf1`/`sonPlouf2` (sons 168/169) sont appariés par leur durée seulement.
- Le script `playSoundPan("sonVerreExplose",-70)` de l'intro n'a pas d'image lisible dans le `.fla` ; il suit `sonPiqure` dans
  le fichier et le calque ACTIONS a une image-clé vide à l'image 38 (là où la pomme s'écrase) : il est placé là.
- Dans killEat, `nonos._y-=tmod*(1.5)` fait remonter l'os après le passage du requin. `tmod` est l'alias du minuteur
  (`timerFactor`). Dans `timer-v3.as` il est posé sur le scénario qui inclut le minuteur, d'où le clip ne le verrait pas
  (l'os resterait hors champ et l'animation finirait sur un écran vide) ; le minuteur propre à Poulpi est perdu. On suppose
  donc qu'il était visible : l'os remonte de 1,5 × timerFactor pixel par image.
- Boutons invisibles (clip 232) : leurs actions sont appariées aux boutons par leur position (menu : jouer, options ;
  options : ok, détails, sons, musique, aides ; fin : écran entier → « menu », puis « rejouer »).

## Écarts voulus avec le SWF

- Horloge : le SWF mesure le temps réel (`getTimer`) ; ici chaque image dure exactement 25 ms (40 images/s), ce qui est la
  cadence nominale du film. Le minuteur `timer-v3` se stabilise donc à `timerFactor = 0,8`, comme sur une machine qui tient
  les 40 images/s. C'est ce qui rend une partie rejouable à l'identique.
- Hasard : `random()` est un tirage à graine (la graine vient du site). Les clignements d'yeux et les étoiles du titre ont
  leur propre tirage, pour ne jamais décaler celui des règles.
- `Math.pow`, `Math.sin`, `Math.cos` sont remplacés par des séries (`dpow`, `dsincos`) : mêmes valeurs à 1e-15 près, mais
  identiques sur toutes les machines.
- Chargement : tout est dans la page, la jauge du préchargeur est pleine d'emblée. `loadParam` (image 2 de `main`) devient
  `canPlay` / `getSeed` ; l'envoi du score devient `submitScore`.
- Champs de texte : « Arial » n'est pas embarquée dans le SWF (police du système) : même chose ici. Les textes en
  Helvetica (niveau, score final) sont dessinés avec les contours embarqués.

## Contrôle des dessins

`tools/planche.html` dessine chaque clip sans ses scripts. Les 130 images de contrôle (première, médiane et dernière image
des 72 clips) ont été comparées à l'export image par image du SWF (FFDec) : mêmes formes, mêmes couleurs, mêmes positions ;
seul le lissage des bords diffère (celui du navigateur).

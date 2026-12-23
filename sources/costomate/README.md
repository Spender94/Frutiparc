# Costomate Symphonie — remake navigateur

Remake fidèle du jeu Flash *Costomate Symphonie* (costo.swf), avec le mini-jeu *Chorale* (choral.swf) en Mode Fun.

**Jouer :** ouvrir `index.html` dans un navigateur (tout est inclus dans ce fichier, aucun réseau requis ;
seule la police des menus Aide/Options vient de Google Fonts, avec repli sur une police système).

- Flèches : rouler / sauter / stopper le rebond · Espace : jouer la mélodie · M : son · Entrée : jouer / rejouer
- Touches configurables dans Options (gardées dans le navigateur)

## Contenu
- `index.html` — le jeu complet, autonome
- `sources/` — moteur (rendu vectoriel Canvas, timelines Flash), logique du jeu transcrite de l'AS1, menus, Chorale
- `outils/` — extraction des SWF en Python (sans décompilateur externe) et reconstruction
- `originaux/` — les deux SWF d'origine et l'écran titre HD
- `donnees/` — bibliothèques extraites (formes, sprites, textes, polices) et sons
- `images/` — personnage de Costomate en PNG transparent, écran titre sans menu

## Reconstruire
```
python3 outils/export.py originaux/costo.swf donnees/costo_lib.json 31
python3 outils/export.py originaux/choral.swf donnees/choral_lib.json 51
python3 outils/build.py
```
(le 3e argument liste les formes dont la silhouette est complétée : feuilles de la tomate abîmées à l'export du SWF d'origine)
Pour lire le code AS1 : `python3 outils/dumpas.py originaux/costo.swf > as.txt` puis `python3 outils/decomp.py as.txt`.

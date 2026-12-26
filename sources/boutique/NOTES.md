# Les vignettes de boutique dessinées par Sykka

## `shopItemPerso.swf` (23 décembre 2026)

- **Origine** : le `shopitem.swf` du bureau, repris et complété par Sykka dans Flash (221 150 octets, SHA-256 début `0f54b99d621f4e8a…`). Copié tel quel. Il n'est PAS servi : le bureau Flash garde `public/swf/shopitem.swf`.
- **Ce qu'on en tire** : la boîte du **Pack Mini Frusion** → `public/fb/boutique/pack_minifrusion.png` (256 × 256).
  - C'est l'image 31 du clip des packs (clip n° 177 de ce fichier, sur l'image « pack » de la pellicule racine).
  - La console sur la face est une IMAGE (bitmap n° 166, 2224 × 1216) posée en remplissage de la forme n° 167 : il faut la sortir avec `scripts/extract-swf-bitmaps.js` et la passer à `scripts/extract-swf-shapes.js --bitmaps`, sinon la face sort vide.
  - Le titre « MINI FRUSION » est du TEXTE (DefineText n° 168, fonte Impact en DefineFont3) : `scripts/lib/swf-texte.js` ne lit que DefineFont2, il a fallu lire le format 3 (mêmes tracés, vingt fois plus fins).
  - Le logo Frusion du côté n'est PAS posé sur l'image 31 du fichier publié (il est retiré à cette image) : repris des autres packs (forme n° 149, image 12 du même clip, sans ses aplats de fond).
  - La petite DIAGONALE qui remonte après le titre (le vert monte de cinq unités, de x = 61,5 à 66,5 sur la face) n'est pas dans le fichier non plus : ajoutée à la demande de Sykka, sur le modèle des autres packs.
  - Les VERTS : le dessin de Sykka reprenait le vert vif d'un pack KadoKado (`#aeff00`, rayons `#dafe7a`) ; ramenés aux verts de Frutiparc (`#a9dc50`, rayons `#c4e87d`) à sa demande.
  - Le reste suit `scripts/extract-boutique-pictos.js` (clip aplati, masques compris, rendu dans Chrome).
- Le fichier contient aussi des émoticônes animées (pomme, banane, cerises) et d'autres boîtes : rien n'en est utilisé pour l'instant.
- **Les deux cases du côté** : vides dans le fichier de Sykka, remplies à sa demande après coup — la cartouche (`case-cartouche.png`) et la console (`case-console.png`), découpés dans sa planche de visuels redressés (leurs lignes mises à plat, sans miroir) puis posés en perspective sur le rendu en 1024 px, avant la réduction à 256. Ils ne sont donc PAS dans le SWF : refaire l'extraction seule rendrait les cases vides.

## La boîte de la cartouche Mini-Corridor (même fichier, republié à 11 h 28, puis à 11 h 36 avec le côté refait)

- Le fichier a été republié par Sykka avec cette boîte : la copie d'ici est la NOUVELLE version (308 621 octets). Les numéros de clips cités plus haut valent toujours pour le pack de la console (clip n° 177, image 31, inchangée).
- **Où** : image 1 du clip « mini » (clip n° 193, image 7 de la pellicule racine) → `public/fb/boutique/cartouche_minicorridor.png`.
- Quatre images en remplissage : n° 179 (le ciel, un JPEG sans son en-tête — lui rendre ses deux octets `FF D8`), 183 (le logo MC), 186 (le vaisseau, JPEG + masque : le rendre en PNG), 187.
- Le titre « CARTOUCHE » est du texte (n° 182, Impact), rendu comme celui du pack.
- La bande blanche du BAS de la face manque dans le dessin (on voyait le gris du contour) : ajoutée, comme sur les autres boîtes.

## Le contour gris des boîtes (23 décembre 2026)

- Le trait gris qui cerne un pass ou un pack n'est pas dans leur clip : c'est une forme de la pellicule racine, posée sous le clip. `scripts/extract-boutique-pictos.js` la dessine désormais (`contourDe`) ; les pass et packs d'origine ont été refaits.
- Les quatre pass des jeux du light (`pass_minipixiz`, `pass_miniwave`, `pass_minifever`, `pass_utopiz`) n'ont pas de script : leur ancienne image a été reposée sur le nouveau `pass_1.png` (réduite de 1,4 %, le cadrage ayant grandi du contour).
- La boîte Mini-Frusion reçoit le même contour (forme sous le clip des packs, image 6 de la racine) ; celle de la cartouche portait déjà le sien.
- Le titre « FRUSION » des packs d'origine est du texte figé : `extract-boutique-pictos.js` ouvre maintenant le fichier avec `textesEnFormes` et le rend avec sa fonte (`scripts/lib/swf-texte.js`).
- **Le halo derrière la console** (boîte Mini-Frusion) : une lueur blanche en dégradé rond, ajoutée à la demande de Sykka juste sous l'image de la console (centre 35,3 ; 46,6 de la face, rayons 40 × 29, opacité 0,85 au centre, 0,8 à 62 %, nulle au bord). Elle n'est pas dans le SWF.
- Le rayon de ces articles s'appelle « Cartouches » en boutique (il s'appelait « Mini-Frusion »).
- **L'écran de la Mini Frusion** : les deux fruits de la console (orange, fraise) échangent le logo contre la JAQUETTE de la cartouche, `public/frutiz/cartouches/<jeu>-ecran.webp` — deux pièces de 192 × 125 empilées, le fond puis le dessin. Pour Mini-Corridor : le ciel (image n° 179) et le logo MC (n° 183) de la face de sa boîte. Une nouvelle cartouche doit apporter la sienne (sans elle, le logo reste).
- Le démarrage fini, l'écran passe DE LUI-MÊME à la jaquette : le logo tient une seconde, puis fond en 0,7 s. Les deux fruits font ensuite l'aller-retour, du même fondu.
- **Le logo sur l'écran de la console** (boîte Mini-Frusion) : l'écran de repos de la vraie console (`public/frutiz/frusion/repos.webp`, ses cinq pièces à plat), posé sur l'écran de l'image n° 166 (x 527 à 1697, y 242 à 1013), sous le reflet de la vitre. Il n'est pas dans le SWF : `ecran-console.png` est le calque à reposer sur l'image n° 166 avant le rendu.

## La boîte de la cartouche Zibal (même fichier, republié le 25 décembre 2026 à 23 h 08)

- La copie d'ici est la version du 25 décembre (323 462 octets). **Les numéros ont bougé** : la boîte Mini-Corridor est maintenant le clip n° 188 (image 7 de la racine, « mini »), son titre le texte n° 181, ses images les n° 179, 182, 184, 185.
- **Où** : la boîte Zibal n'est pas une image du clip mais l'**image 21 de la pellicule racine** (les mêmes pièces posées à plat : la face n° 196 avec l'image n° 195, le logo n° 198 avec l'image n° 197) → `public/fb/boutique/cartouche_zibal.png`.
- Les images n° 184, 195 et 197 sont des JPEG + masque : rendues en PNG avant le rendu. La bande blanche du bas de la face est ajoutée, comme sur Mini-Corridor.
- **Le côté** : le fichier publié garde celui de Mini-Corridor (violet, le vaisseau). Le bon est l'IMAGE 2 du symbole `_mini/_elements/cote` du fichier de dessin (`shopItemPerso.fla`, une archive zip : `LIBRARY/_mini/_elements/cote.xml`) — marron, l'œil orange de Zibal dans la case. Il a été redessiné depuis ce XML (tracés `edges`, la matrice propre à chaque forme appliquée) et posé à la place de la forme n° 186, même matrice.

## Essais de boîtes Poulpi et Costomate Symphonie (25 décembre 2026) — `essais/`

- Demandés par Sykka « dans le même thème », puis mis **en boutique** le soir même : `public/fb/boutique/cartouche_poulpi.png` et `cartouche_costomate.png` (256 px). Les trois rendus en 1024 px sont dans `sources/boutique/essais/`.
- Même gabarit que la boîte Zibal (image 21 de la racine), dont on remplace l'illustration de face (n° 195), le logo (n° 197), les filets sombres (`#652d00`) et le côté (image 2 de `cote`, ses bruns changés de couleur, l'œil de la case remplacé par un personnage).
- **Poulpi** : le décor du jeu (clip 238) en façade, le titre du menu (clips 208 et 212) SANS son « ! » (les deux morceaux les plus à droite du masque retirés), côté dans le bleu du ciel (`#6EA3C0`), Poulpi rouge (clip 71) dans la case. Le visuel de la cartouche (`public/frutiz/cartouches/poulpi.webp`, `poulpi-ecran.webp`) a perdu son « ! » de la même façon.
- **Costomate Symphonie** : l'écran-titre (`sources/costomate/originaux/ecran-titre-hd.jpg`) en façade, sans logo à part, côté mauve (`#B48CB4`), la tomate (`images/Costomate - personnage.png`) dans la case.

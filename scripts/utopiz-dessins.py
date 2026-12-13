#!/usr/bin/env python3
"""
LES DESSINS D'UTOPIZ, tirés du fichier de travail de Motion Twin.

    python3 scripts/utopiz-dessins.py chemin/vers/utopiz.fla
        → public/utopiz/assets/*.png, *.webp, *.jpg

Utopiz n'est jamais sorti : il n'en reste qu'un prototype (sources/utopiz/) et
le FLA du graphiste. Le SWF du prototype (gfx.swf) ne porte qu'une partie des
dessins, et recomposés en animations ; le FLA, lui, garde chaque image telle
qu'elle a été peinte — les blocs dans leurs deux couleurs, les trois états du
mur, le cadre des joueurs, les boutons « PRÊT », le décor. C'est de là qu'on
les sort, une fois pour toutes ; le FLA lui-même (9 Mo) n'est pas au dépôt, sa
provenance et son empreinte sont dans sources/utopiz/NOTES.md.

LE FORMAT. Un FLA de Flash 8 est un « document composé » de Microsoft (OLE) :
un petit système de fichiers, dont chaque image importée est un flux nommé
« Media N ». Deux sortes :
  · un JPEG, rangé tel quel (il commence par FF D8) ;
  · une image sans perte : un en-tête (03 05, puis la largeur d'une ligne en
    octets, la largeur et la hauteur en pixels, sur deux octets chacune ;
    l'octet 24 dit s'il y a de la transparence, l'octet 25 si c'est comprimé),
    puis, dès l'octet 26, les pixels en morceaux « longueur sur deux octets,
    données » jusqu'à une longueur nulle — le tout comprimé en zlib. Les
    pixels sont en ARGB, les couleurs DÉJÀ multipliées par la transparence
    (on les divise pour retrouver un PNG ordinaire).

Il faut `olefile` et `Pillow` (pip install olefile pillow). Le FLA est une
donnée, jamais du code : on ne fait que le lire.
"""
import os
import struct
import sys
import zlib

import olefile
from PIL import Image

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, 'public', 'utopiz', 'assets')

# Ce qu'on garde, et sous quel nom. Le numéro est celui du flux « Media N ».
# (Le FLA compte cent dix images : des essais, des doublons, une capture
# d'écran oubliée… on ne prend que ce que l'écran de jeu pose.)
CHOIX = {
    # Les blocs : <lettre>-<joueur> (0 l'orange, 1 le bleu).
    2: 'bloc-A-0.png', 41: 'bloc-A-1.png',          # Attaque : le canon
    16: 'bloc-S-0.png', 43: 'bloc-S-1.png',         # Ravitaillement : les cuves
    73: 'bloc-B-0.png', 74: 'bloc-B-1.png',         # Constructeur : le hublot
    # La Défense est un mur de briques, sans couleur ; il rougeoie en s'abîmant.
    17: 'bloc-D-3.png', 18: 'bloc-D-2.png', 19: 'bloc-D-1.png',
    108: 'socle.png',
    # Le cadre de chaque joueur, ses boutons, sa jauge.
    123: 'cadre-0.png', 128: 'cadre-1.png',
    125: 'pret-0-oui.png', 124: 'pret-0-non.png',
    127: 'pret-1-oui.png', 126: 'pret-1-non.png',
    79: 'orbe-0.png', 80: 'orbe-0-vide.png',
    83: 'orbe-1.png', 81: 'orbe-1-vide.png',
    114: 'voyant-eteint.png', 115: 'voyant-allume.png',
    90: 'aide.png',
    70: 'robot.jpg',                                # le portrait du graphiste : il sera le visage du robot
    # Le décor.
    121: 'ciel.jpg',
    118: 'collines.webp', 119: 'sol.webp',
    60: 'nuage-1.png', 63: 'nuage-2.png',
}


def decoder(donnees):
    """Un flux « Media N » → une image Pillow (ou None s'il est illisible)."""
    if donnees[:2] == b'\xff\xd8':
        return 'jpeg', None
    _ligne, largeur, hauteur = struct.unpack_from('<HHH', donnees, 2)
    alpha, comprime = donnees[24], donnees[25]
    o, flux = 26, b''
    while o + 2 <= len(donnees):
        n = struct.unpack_from('<H', donnees, o)[0]
        o += 2
        if n == 0:
            break
        flux += donnees[o:o + n]
        o += n
    pixels = zlib.decompress(flux) if comprime else flux
    if len(pixels) < largeur * hauteur * 4:
        return None, None
    sortie = bytearray(largeur * hauteur * 4)
    for i in range(largeur * hauteur):
        a, r, g, b = pixels[i * 4:i * 4 + 4]
        if alpha and 0 < a < 255:
            r = min(255, r * 255 // a)
            g = min(255, g * 255 // a)
            b = min(255, b * 255 // a)
        sortie[i * 4:i * 4 + 4] = bytes((r, g, b, a if alpha else 255))
    return 'image', Image.frombytes('RGBA', (largeur, hauteur), bytes(sortie))


def main():
    if len(sys.argv) < 2:
        sys.exit('usage : utopiz-dessins.py chemin/vers/utopiz.fla')
    fla = olefile.OleFileIO(sys.argv[1])
    os.makedirs(SORTIE, exist_ok=True)
    flux = {int(e[0].split()[1]): e[0] for e in fla.listdir() if e[0].startswith('Media ')}
    for numero, nom in sorted(CHOIX.items()):
        if numero not in flux:
            sys.exit('Media %d : absent de ce FLA' % numero)
        donnees = fla.openstream(flux[numero]).read()
        sorte, image = decoder(donnees)
        chemin = os.path.join(SORTIE, nom)
        if sorte == 'jpeg':
            # Un JPEG ne se recomprime pas : on range les octets du graphiste.
            if not nom.endswith('.jpg'):
                sys.exit('Media %d est un JPEG : son nom doit finir par .jpg' % numero)
            with open(chemin, 'wb') as f:
                f.write(donnees)
        elif sorte == 'image':
            if nom.endswith('.webp'):
                # Les grands décors : en WebP (deux cents kilo-octets de PNG
                # pour un sol, c'est trop pour un téléphone).
                image.save(chemin, 'WEBP', quality=88, method=6)
            else:
                image.save(chemin, 'PNG', optimize=True)
        else:
            sys.exit('Media %d : illisible' % numero)
        print('%-22s ← Media %-3d %7d octets' % (nom, numero, os.path.getsize(chemin)))


if __name__ == '__main__':
    main()

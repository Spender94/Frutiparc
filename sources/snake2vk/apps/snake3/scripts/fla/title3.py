#!/usr/bin/env python3
"""
Titre « Frutisnake 3 » (ajout Frutiback) : retouche de l'atlas HD du titre d'origine
(« Frutisnake 2 »). Le « 2 » est effacé et remplacé par un « 3 » fait de sa propre boucle du
haut, empilée sur sa copie retournée : même coup de pinceau que le reste du titre.

Appelé par export_hd.py après l'export de « title » ; peut aussi être lancé seul.
Usage : python3 apps/snake3/scripts/fla/title3.py
"""
import json
from pathlib import Path

from PIL import Image

HD = Path(__file__).resolve().parents[2] / "public" / "assets" / "hd"

# Repères dans la case d'origine (374×147, px ×1) : le « 2 » commence à x = 220 ; sa boucle va de
# y = 8 à 83 (la diagonale démarre ensuite). La copie retournée chevauche la boucle de 13 px.
DIGIT_X = 220
BOWL_TOP, BOWL_BOTTOM = 8, 83
LOWER_TOP = 70
# Le raccord des deux boucles laisse un ergot à gauche : on l'arrondit en demi-disque, comme les
# extrémités rondes des autres lettres (centre TIP, rayon = demi-épaisseur du raccord).
TIP_X, TIP_Y, TIP_R = 238, 76.5, 6.5


def round_tip(im: Image.Image, X, Y, r: int) -> None:
    """Efface ce qui dépasse à gauche du demi-disque de centre TIP (bord anticrénelé)."""
    px = im.load()
    for py in range(Y(LOWER_TOP - 4), Y(BOWL_BOTTOM + 4)):
        y = (py - Y(0)) / r
        dy = abs(y - TIP_Y)
        edge = TIP_X - (TIP_R * TIP_R - dy * dy) ** 0.5 if dy < TIP_R else TIP_X
        for qx in range(X(DIGIT_X), X(DIGIT_X + 30)):
            x = (qx - X(0)) / r
            cover = min(1.0, max(0.0, (x - edge) * r + 0.5))
            if cover < 1:
                c = px[qx, py]
                px[qx, py] = c[:3] + (round(c[3] * cover),)


def main() -> None:
    meta = json.loads((HD / "title.json").read_text())
    page, x, y, w, h, ox, oy = meta["frames"][0]
    r = meta["res"]
    path = HD / meta["pages"][page]
    sheet = Image.open(path).convert("RGBA")
    im = sheet.crop((x, y, x + w, y + h))
    X = lambda v: (v - ox) * r
    Y = lambda v: (v - oy) * r
    bowl = im.crop((X(DIGIT_X), Y(BOWL_TOP), w, Y(BOWL_BOTTOM)))
    im.paste((0, 0, 0, 0), (X(DIGIT_X), 0, w, h))
    im.alpha_composite(bowl, (X(DIGIT_X), Y(BOWL_TOP)))
    im.alpha_composite(bowl.transpose(Image.FLIP_TOP_BOTTOM), (X(DIGIT_X), Y(LOWER_TOP)))
    round_tip(im, X, Y, r)
    sheet.paste(im, (x, y))
    sheet.save(path, optimize=True)
    print("titre : « 2 » remplacé par « 3 »")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Génère la texture de sol raccordable du mode Arène pour Halloween (ajout Frutiback).

Silhouettes d'Halloween (citrouilles, tombes, chauves-souris, fantômes, os, lunes, étoiles)
dans UNE seule teinte unie, à peine plus claire que le sol : on devine le décor sans jamais le
confondre avec les fruits et les bonus, eux en couleurs vives. Les découpes (yeux, croix…) sont
de la couleur du sol. Chaque motif est dessiné aussi à ±512 px pour que la tuile se raccorde
sur ses quatre bords. Dessiné à 4× puis réduit, pour des bords lissés.

Usage : python3 scripts/arena_ground.py [graine]
Écrit public/assets/events/halloween/arena/ground.png (voir docs/arena-assets.md).
"""

import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw

TILE = 512
SS = 4  # suréchantillonnage
GROUND = (0x46, 0x35, 0x5D)  # couleur du sol (arena.json)
MOTIF = (0x54, 0x42, 0x6F)  # teinte unie des silhouettes

OUT = Path(__file__).resolve().parent.parent / 'public/assets/events/halloween/arena/ground.png'


def ellipse_pts(cx, cy, rx, ry, n=48):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def arc_pts(cx, cy, r, a0, a1, n=24):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def rect_pts(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


# Chaque motif : liste de (polygone, plein) dans un repère d'environ [-1, 1] ;
# plein=False = découpe à la couleur du sol, dessinée après les pleins.


def pumpkin():
    shapes = [(ellipse_pts(-0.42, 0.1, 0.5, 0.62), True), (ellipse_pts(0.42, 0.1, 0.5, 0.62), True),
              (ellipse_pts(0, 0.1, 0.55, 0.68), True), (rect_pts(-0.08, -0.82, 0.1, -0.45), True)]
    shapes += [([(-0.42, -0.08), (-0.18, -0.08), (-0.3, -0.3)], False),
               ([(0.18, -0.08), (0.42, -0.08), (0.3, -0.3)], False),
               ([(-0.45, 0.22), (-0.25, 0.32), (-0.1, 0.22), (0.05, 0.34), (0.2, 0.22), (0.45, 0.22),
                 (0.3, 0.45), (-0.3, 0.45)], False)]
    return shapes


def tombstone():
    top = arc_pts(0, -0.25, 0.55, math.pi, 2 * math.pi)
    body = top + [(0.55, 0.9), (-0.55, 0.9)]
    cross = [(rect_pts(-0.07, -0.45, 0.07, 0.25), False), (rect_pts(-0.25, -0.25, 0.25, -0.11), False)]
    return [(body, True)] + cross


def bat():
    pts = [(0, -0.12), (0.12, -0.32), (0.16, -0.12), (0.45, -0.38), (1.0, -0.2), (0.82, 0.02),
           (0.62, -0.02), (0.5, 0.18), (0.3, 0.05), (0.14, 0.28), (0, 0.18)]
    left = [(-x, y) for x, y in reversed(pts[1:])]
    return [(pts + left, True)]


def ghost():
    top = arc_pts(0, -0.2, 0.55, math.pi, 2 * math.pi)
    waves = []
    for i in range(7):
        x = 0.55 - i * (1.1 / 6)
        waves.append((x, 0.85 if i % 2 == 0 else 0.68))
    body = top + [(0.55, 0.85)] + waves[1:]
    eyes = [(ellipse_pts(-0.2, -0.25, 0.09, 0.14), False), (ellipse_pts(0.2, -0.25, 0.09, 0.14), False),
            (ellipse_pts(0, 0.08, 0.12, 0.1), False)]
    return [(body, True)] + eyes


def bone():
    return [(rect_pts(-0.7, -0.12, 0.7, 0.12), True)] + [
        (ellipse_pts(x, y, 0.2, 0.2), True) for x in (-0.75, 0.75) for y in (-0.15, 0.15)]


def moon():
    # Croissant : cercle plein, mordu par un cercle décalé à la couleur du sol.
    return [(ellipse_pts(0, 0, 0.7, 0.7), True), (ellipse_pts(0.32, -0.18, 0.6, 0.6), False)]


def star():
    pts = []
    for i in range(8):
        r = 0.8 if i % 2 == 0 else 0.22
        a = math.pi / 4 * i - math.pi / 2
        pts.append((r * math.cos(a), r * math.sin(a)))
    return [(pts, True)]


# (motif, taille min, taille max en px de rayon, poids)
MOTIFS = [(pumpkin, 22, 30, 3), (tombstone, 20, 28, 3), (bat, 28, 36, 3), (ghost, 20, 26, 2),
          (bone, 16, 22, 2), (moon, 16, 20, 1), (star, 6, 9, 5)]


def place(rng):
    """Positions sans chevauchement, distances mesurées sur le tore (la tuile se répète)."""
    placed = []
    weights = [m[3] for m in MOTIFS]
    tries = 0
    while tries < 6000 and len(placed) < 40:
        tries += 1
        motif = rng.choices(MOTIFS, weights)[0]
        r = rng.uniform(motif[1], motif[2])
        x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
        ok = True
        for (_, _, px, py, pr) in placed:
            dx = min(abs(x - px), TILE - abs(x - px))
            dy = min(abs(y - py), TILE - abs(y - py))
            if math.hypot(dx, dy) < (r + pr) * 1.25 + 26:
                ok = False
                break
        if ok:
            placed.append((motif[0], rng.uniform(-0.45, 0.45), x, y, r))
    return placed


def main():
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 31
    rng = random.Random(seed)
    img = Image.new('RGB', (TILE * SS, TILE * SS), GROUND)
    draw = ImageDraw.Draw(img)
    placed = place(rng)
    for filled in (True, False):
        for (fn, rot, x, y, r) in placed:
            c, s = math.cos(rot), math.sin(rot)
            for poly, full in fn():
                if full != filled:
                    continue
                for ox in (-TILE, 0, TILE):
                    for oy in (-TILE, 0, TILE):
                        pts = [((x + ox + (px * c - py * s) * r) * SS, (y + oy + (px * s + py * c) * r) * SS)
                               for px, py in poly]
                        draw.polygon(pts, fill=MOTIF if full else GROUND)
    img = img.resize((TILE, TILE), Image.LANCZOS)
    img.save(OUT, optimize=True)
    print(f'{OUT} : {len(placed)} motifs (graine {seed})')


if __name__ == '__main__':
    main()

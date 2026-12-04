"""
Export HD d'une grille SVG (produite par atlas.py) : rendu Chrome à ×RES par bandes, rognage de
chaque case sur son dessin, puis empaquetage en pages PNG + manifeste JSON.

Manifeste : { w, h, res, frames: [[page, x, y, w, h, ox, oy], ...] }
  - (x, y, w, h) : rectangle dans la page, en pixels HD ;
  - (ox, oy)     : position du rognage dans la case d'origine, en pixels ×1.

La grille peut être rendue avec une marge (--pad) autour des cases d'origine (--orig-w/-h),
pour ne rien couper ; --offsets donne le recalage (dx, dy) de chaque image sur l'original.
"""
import argparse
import json
import os
import subprocess
import tempfile

import numpy as np
from PIL import Image

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

p = argparse.ArgumentParser()
p.add_argument('svg'); p.add_argument('out_prefix')
p.add_argument('--w', type=int, required=True); p.add_argument('--h', type=int, required=True)
p.add_argument('--cols', type=int, required=True); p.add_argument('--frames', type=int, required=True)
p.add_argument('--res', type=int, default=4); p.add_argument('--page', type=int, default=4096)
p.add_argument('--orig-w', type=int); p.add_argument('--orig-h', type=int)
p.add_argument('--pad', type=int, default=0); p.add_argument('--offsets')
a = p.parse_args()
offsets = json.load(open(a.offsets)) if a.offsets else [[0, 0]] * a.frames

rows = (a.frames + a.cols - 1) // a.cols
gw = min(a.frames, a.cols) * a.w
band = max(1, 2400 // (a.h * a.res))  # rangées par capture
tmp = tempfile.mkdtemp()
svg_dir, svg_name = os.path.split(os.path.abspath(a.svg))
crops = []
for r0 in range(0, rows, band):
    nr = min(band, rows - r0)
    html = os.path.join(svg_dir, f'_band.html')
    with open(html, 'w') as f:
        f.write(f'<html><body style="margin:0;background:transparent;overflow:hidden">'
                f'<div style="width:{gw}px;height:{nr * a.h}px;overflow:hidden">'
                f'<img src="{svg_name}" style="display:block;margin-top:{-r0 * a.h}px"></div></body></html>')
    png = os.path.join(tmp, f'band{r0}.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
                    f'--force-device-scale-factor={a.res}', f'--screenshot={png}', f'--window-size={gw},{nr * a.h}',
                    'file://' + html], stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL, check=True)
    im = Image.open(png).convert('RGBA')
    for r in range(nr):
        for c in range(a.cols):
            i = (r0 + r) * a.cols + c
            if i >= a.frames:
                break
            cell = im.crop((c * a.w * a.res, r * a.h * a.res, (c + 1) * a.w * a.res, (r + 1) * a.h * a.res))
            box = cell.getchannel('A').getbbox()
            if not box:
                crops.append((i, None, 0, 0))
                continue
            # Rognage aligné sur la grille ×1 pour garder des décalages entiers.
            x0, y0 = box[0] // a.res, box[1] // a.res
            x1, y1 = -(-box[2] // a.res), -(-box[3] // a.res)
            dx, dy = offsets[i]
            crops.append((i, cell.crop((x0 * a.res, y0 * a.res, x1 * a.res, y1 * a.res)), x0 - a.pad + dx, y0 - a.pad + dy))

# Empaquetage par étagères, du plus haut au plus bas.
order = sorted((c for c in crops if c[1] is not None), key=lambda c: -c[1].height)
pages, frames = [], [None] * a.frames
x = y = shelf = 0
page = None
for i, im, ox, oy in order:
    w, h = im.size
    if page is None or x + w > a.page:
        x, y, shelf = 0, y + shelf, 0
    if page is None or y + h > a.page:
        page = Image.new('RGBA', (a.page, a.page), (0, 0, 0, 0))
        pages.append(page)
        x = y = shelf = 0
    page.paste(im, (x, y))
    frames[i] = [len(pages) - 1, x, y, w, h, ox, oy]
    # Marges multiples de RES : les positions restent entières une fois ramenées à ×1.
    x += w + a.res
    shelf = max(shelf, h + a.res)
for i, im, ox, oy in crops:
    if im is None:
        frames[i] = [0, 0, 0, 0, 0, 0, 0]

names = []
for k, pg in enumerate(pages):
    # Recadre la dernière page sur son contenu.
    bb = pg.getchannel('A').getbbox() or (0, 0, 1, 1)
    r = a.res
    pg = pg.crop((0, 0, max(-(-bb[2] // r) * r, r), max(-(-bb[3] // r) * r, r)))
    name = f'{os.path.basename(a.out_prefix)}_{k}.png'
    pg.save(os.path.join(os.path.dirname(a.out_prefix), name), optimize=True)
    names.append(name)
meta = {'w': a.orig_w or a.w, 'h': a.orig_h or a.h, 'res': a.res, 'pages': names, 'frames': frames}
with open(a.out_prefix + '.json', 'w') as f:
    json.dump(meta, f, separators=(',', ':'))
area = sum(f[3] * f[4] for f in frames)
print(f'{a.frames} images, {len(pages)} page(s), {area / 1e6:.1f} Mpx HD')

"""Rendu d'une grille de dessins SVG en PNG transparent, par Chrome sans fenêtre (comme scripts/fla/hd_export.py)."""
import os
import subprocess
import tempfile

from PIL import Image

CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def render_grid(cells, cell_w, cell_h, res, cols, ox, oy):
    """
    `cells` : corps SVG (et leurs <defs>) en coordonnées Flash, point d'ancrage en (ox, oy) dans la case.
    Renvoie les images PIL de chaque case, à ×res.
    """
    rows = (len(cells) + cols - 1) // cols
    W, H = cell_w * cols, cell_h * rows
    parts, defs = [], []
    for i, (body, d) in enumerate(cells):
        x, y = (i % cols) * cell_w + ox, (i // cols) * cell_h + oy
        parts.append(f'<g transform="translate({x},{y})">{body}</g>')
        defs.extend(d)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W * res}" height="{H * res}" viewBox="0 0 {W} {H}">'
           f'<defs>{"".join(defs)}</defs>{"".join(parts)}</svg>')
    html = f'<html><body style="margin:0;background:transparent">{svg}</body></html>'
    with tempfile.TemporaryDirectory() as tmp:
        page = os.path.join(tmp, 'grid.html')
        png = os.path.join(tmp, 'grid.png')
        with open(page, 'w') as f:
            f.write(html)
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                        f'--window-size={W * res},{H * res}', '--default-background-color=00000000',
                        f'--screenshot={png}', f'file://{page}'], check=True, capture_output=True)
        im = Image.open(png).convert('RGBA')
        im.load()
    out = []
    for i in range(len(cells)):
        x, y = (i % cols) * cell_w * res, (i // cols) * cell_h * res
        out.append(im.crop((x, y, x + cell_w * res, y + cell_h * res)))
    return out

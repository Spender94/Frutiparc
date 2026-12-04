"""Rend les images d'un symbole en grille SVG (une case par image, comme les atlas du jeu)."""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import compose
p = argparse.ArgumentParser()
p.add_argument('fla'); p.add_argument('sid', type=int); p.add_argument('out')
p.add_argument('--cols', type=int, default=18); p.add_argument('--w', type=float, required=True); p.add_argument('--h', type=float, required=True)
p.add_argument('--ox', type=float, required=True); p.add_argument('--oy', type=float, required=True)
p.add_argument('--scale', type=float, default=1); p.add_argument('--frames', type=int, default=0)
p.add_argument('--first', type=int, default=0)
p.add_argument('--keyframes', action='store_true', help='une case par image clé du calque le plus découpé')
p.add_argument('--skip-empty', action='store_true', help='ignore les images vides')
p.add_argument('--hide', default='', help="noms d'instances à masquer (séparés par des virgules)")
p.add_argument('--hide-layers', default='', help='noms de calques du symbole à masquer (séparés par des virgules)')
p.add_argument('--flip', action='store_true', help='miroir horizontal (ex. bout_droite)')
p.add_argument('--times', help="liste explicite d'images (ex. images étiquetées)")
p.add_argument('--sprite-frames', default='', help="image de clips imbriqués, ex. 23:5 (symbole:image)")
p.add_argument('--only', default='', help="cases à dessiner (les autres restent vides), ex. 5,8,14")
a = p.parse_args()
lib = compose.Library(a.fla)
root = lib.symbol(a.sid)
if a.times:
    times = [int(t) for t in a.times.split(',')]
elif a.keyframes:
    main = max((L for L in root['children'] if L.get('mode') != compose.GUIDE), key=lambda L: len(L['children']))
    times, t = [], 0
    for F in main['children']:
        times.append(t); t += F['f18c']
else:
    times = list(range(a.first, a.first + (a.frames or compose.frame_count(root))))
n = min(len(times), a.frames) if a.frames else len(times)
c = compose.Composer(lib)
c.hidden = set(filter(None, a.hide.split(',')))
c.hidden_layers = set(filter(None, a.hide_layers.split(',')))
c.sprite_frames = {int(k): int(v) for k, v in (x.split(':') for x in filter(None, a.sprite_frames.split(',')))}
only = {int(x) for x in filter(None, a.only.split(','))}
bodies = [c.symbol_svg(root, t) if not only or i in only else '' for i, t in enumerate(times)]
if a.skip_empty:
    bodies = [b for b in bodies if b.replace('<g>', '').replace('</g>', '')]
n = min(len(bodies), a.frames) if a.frames else len(bodies)
cells = []
for i in range(n):
    body = bodies[i]
    x, y = (i % a.cols) * a.w + a.ox * a.scale / a.scale, (i // a.cols) * a.h
    cells.append(f'<g transform="translate({(i % a.cols) * a.w + a.ox} {(i // a.cols) * a.h + a.oy}) scale({-a.scale if a.flip else a.scale} {a.scale})">{body}</g>')
rows = (n + a.cols - 1) // a.cols
W, H = min(n, a.cols) * a.w, rows * a.h
open(a.out, 'w').write(c.document(''.join(cells), (0, 0, W, H)))
print(n, 'images', int(W), 'x', int(H), 'manquants', sorted(c.missing))

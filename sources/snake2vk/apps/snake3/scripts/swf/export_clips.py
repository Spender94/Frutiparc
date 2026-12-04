"""
Dessine en HD, image par image et depuis le SWF publié, les clips animés que le portage montrait
figés : bonus animés sur le terrain (ciseaux, liquide des potions, étincelle de la bombe), bombe
posée, et explosion de la bombe.

    python3 apps/snake3/scripts/swf/export_clips.py /chemin/snake3.swf

Écrit, dans apps/snake3 :
  public/assets/hd/bonus_anim.json (+ pages)  bonus du terrain, cases comme bonus_type
  public/assets/hd/bombe.json (+ page)        bombe posée, mèche qui crépite
  public/assets/hd/bombe_fx.json (+ page)     boule de feu et anneau de l'explosion
  src/game/swfClips.ts                        tables des clips et chronologie de l'explosion

Chaque série d'un bonus est recalée sur l'image de bonus_type.json (sa première image tombe pile
sur l'image HD actuelle) : le bonus ne saute pas en passant d'une image à l'autre.
Prérequis : Google Chrome (rendu des SVG), Pillow.
"""
import json
import sys
from pathlib import Path

from swf import Swf, apply_cx
from render import render_grid

HERE = Path(__file__).resolve().parent
APP = HERE.parents[1]
HD = APP / 'public' / 'assets' / 'hd'
RES = 4
PAGE = 4096

# Clips du SWF (numéros de caractère de snake3.swf).
BONUS_TYPE = 449      # bonus_type : une image par bonus
BOMBE = 393           # clip « bombe » attaché par Bombe.use
CISEAUX = 399         # lames qui s'ouvrent et se ferment, 21 images en boucle
LIQUIDE = 410         # liquide des potions : formes morphées, 15 images en boucle
ETINCELLE = 386       # étincelle de la mèche : 7 images, puis boucle sur 2 à 7
ETINCELLE_2 = 382     # seconde étincelle de la bombe posée, même boucle
FEU = 389             # boule de feu (dégradé blanc, jaune, rouge)
ANNEAU = 391          # anneau de l'onde de choc (dans le bouton 392)
ONDE = 387            # disque de l'onde

# Bonus animés : id → (clip imbriqué, images, image où reprend la boucle).
BONUS_CLIPS = {
    **{i: (CISEAUX, 21, 1) for i in (1, 2, 3)},
    **{i: (LIQUIDE, 15, 1) for i in (6, 9, 10, 11, 15, 20, 25, 26, 37)},
    19: (ETINCELLE, 7, 2),
}


def trim(im):
    box = im.getbbox()
    return (im.crop(box), box) if box else (None, None)


def pack(images):
    """Rangement en étagères dans des pages de PAGE px. Renvoie [(page, x, y)] et la taille des pages."""
    pos, pages = [], []
    x = y = shelf = 0
    page = 0
    pages.append([0, 0])
    for im in images:
        if im is None:
            pos.append(None)
            continue
        w, h = im.size
        if x + w > PAGE:
            x, y, shelf = 0, y + shelf + 2, 0
        if y + h > PAGE:
            page += 1
            pages.append([0, 0])
            x = y = shelf = 0
        pos.append((page, x, y))
        pages[page][0] = max(pages[page][0], x + w)
        pages[page][1] = max(pages[page][1], y + h)
        x += w + 2
        shelf = max(shelf, h)
    return pos, pages


def write_atlas(name, cell_w, cell_h, cells, shifts=None):
    """`cells` : images rendues de la case (point d'ancrage au centre), `shifts` : recalage (dx, dy) ×1 par image."""
    from PIL import Image
    trimmed = [trim(im) for im in cells]
    pos, sizes = pack([t[0] for t in trimmed])
    pages = [Image.new('RGBA', tuple(s)) for s in sizes]
    frames = []
    for i, ((im, box), p) in enumerate(zip(trimmed, pos)):
        if im is None:
            frames.append([0, 0, 0, 0, 0, 0, 0])
            continue
        page, x, y = p
        pages[page].paste(im, (x, y))
        dx, dy = shifts[i] if shifts else (0, 0)
        frames.append([page, x, y, im.width, im.height, round(box[0] / RES + dx, 3), round(box[1] / RES + dy, 3)])
    names = []
    for k, page in enumerate(pages):
        n = f'{name}_{k}.png'
        page.save(HD / n, optimize=True)
        names.append(n)
    (HD / f'{name}.json').write_text(json.dumps({'w': cell_w, 'h': cell_h, 'res': RES, 'pages': names, 'frames': frames}, separators=(',', ':')))
    print(f'{name} : {len(cells)} images, {len(pages)} page(s)')


def render(swf, specs, cell_w, cell_h, pad):
    """specs : [(caractère, image, {clip: image})]. Cases agrandies de `pad` px de chaque côté, ancrage au centre."""
    cells = []
    for cid, frame, frames in specs:
        defs = []
        cells.append((swf.svg_body(cid, frame, frames=frames, defs=defs), defs))
    W, H = cell_w + 2 * pad, cell_h + 2 * pad
    cols = max(1, min(len(cells), 4000 // (W * RES)))
    # Par lots : une capture de Chrome reste sous 4000 px de côté.
    per = cols * max(1, 4000 // (H * RES))
    out = []
    for i in range(0, len(cells), per):
        out += render_grid(cells[i:i + per], W, H, RES, cols, W / 2, H / 2)
    return out


def export_bonus(swf):
    hd = json.loads((HD / 'bonus_type.json').read_text())
    pad = 20
    table, specs, ids = {}, [], []
    for bid, (clip, n, loop) in BONUS_CLIPS.items():
        table[bid] = [len(specs) + 1, n, loop]
        for k in range(1, n + 1):
            specs.append((BONUS_TYPE, bid, {clip: k}))
            ids.append(bid)
    cells = render(swf, specs, hd['w'], hd['h'], pad)
    # Recalage : la première image de chaque série sur l'image HD actuelle du bonus.
    shifts, first = [], {}
    for bid, im in zip(ids, cells):
        if bid not in first:
            box = im.getbbox()
            ox, oy = hd['frames'][bid - 1][5:7]
            first[bid] = (ox - box[0] / RES, oy - box[1] / RES)
        shifts.append(first[bid])
    write_atlas('bonus_anim', hd['w'], hd['h'], cells, shifts)
    return table


def export_bombe(swf):
    w, h, pad = 60, 80, 10
    # Image 1 du clip, les deux étincelles en phase (1 à 7, puis boucle sur 2 à 7).
    specs = [(BOMBE, 1, {ETINCELLE: k, ETINCELLE_2: k}) for k in range(1, 8)]
    cells = render(swf, specs, w, h, pad)
    write_atlas('bombe', w, h, cells, [(-pad, -pad)] * len(cells))


def export_fx(swf):
    specs = [(FEU, 1, {}), (ANNEAU, 1, {})]
    w = h = 300
    cells = render(swf, specs, w, h, 0)
    write_atlas('bombe_fx', w, h, cells)


def onde_radius(swf):
    xs = [e[3] for e in swf.chars[ONDE]['edges']]
    return (max(xs) - min(xs)) / 2


def explosion_timeline(swf):
    """Images 2 à 22 du clip « bombe » : échelle et couleur de l'onde, de la boule de feu et de l'anneau."""
    base = swf.chars[ONDE]['fills'][0]['color']
    out = []
    for frame in range(2, 23):
        dl = swf.display_list(BOMBE, frame)
        step = {}
        for depth, o in dl.items():
            sx = round(o['matrix'][0], 4)
            if depth == 1:
                r, g, b, a = apply_cx(base, o['cx'])
                step['onde'] = [sx, (r << 16) | (g << 8) | b, round(a / 255, 3)]
            elif depth == 5:
                mul, add = o['cx']
                step['feu'] = [sx, round(max(0, min(1, mul[3] / 256 + add[3] / 255)), 3)]
            elif depth == 3:
                step['anneau'] = [sx]
        out.append(step)
    return out


def write_ts(table, timeline, radius):
    lines = [
        '// Généré par scripts/swf/export_clips.py depuis snake3.swf : ne pas modifier à la main.',
        '',
        '/** Bonus animés sur le terrain (atlas bonus_anim) : id → [première image, images, image de reprise de la boucle]. */',
        'export const BONUS_ANIM: Readonly<Record<number, readonly [number, number, number]>> = {',
        *[f'  {k}: [{v[0]}, {v[1]}, {v[2]}],' for k, v in table.items()],
        '};',
        '',
        '/** Bombe posée (atlas bombe) : 7 images, puis boucle sur 2 à 7 (étincelles de la mèche). */',
        'export const BOMBE_IDLE: readonly [number, number] = [7, 2];',
        '',
        '/** Rayon du disque de l\'onde (px, à l\'échelle 1). */',
        f'export const ONDE_RADIUS = {radius};',
        '',
        '/** Images 2 à 22 du clip « bombe » : onde [échelle, couleur, opacité], feu [échelle, opacité], anneau [échelle]. */',
        'export interface ExplosionStep {',
        '  onde?: readonly [number, number, number];',
        '  feu?: readonly [number, number];',
        '  anneau?: readonly [number];',
        '}',
        'export const EXPLOSION: readonly ExplosionStep[] = [',
        *[f'  {json.dumps(s, separators=(", ", ": ")).replace(chr(34), "")},' for s in timeline],
        '];',
        '',
        '/** Image du clip où Flash appelait `bombe_explose` (le serpent saute), comptée depuis la première image d\'explosion. */',
        'export const EXPLOSION_HIT = 4;',
        '',
    ]
    (APP / 'src' / 'game' / 'swfClips.ts').write_text('\n'.join(lines))


def main():
    if len(sys.argv) < 2:
        sys.exit('Usage : export_clips.py /chemin/snake3.swf')
    swf = Swf(sys.argv[1])
    table = export_bonus(swf)
    export_bombe(swf)
    export_fx(swf)
    write_ts(table, explosion_timeline(swf), onde_radius(swf))
    index = json.loads((HD / 'index.json').read_text())
    for n in ('bonus_anim', 'bombe', 'bombe_fx'):
        if n not in index:
            index.append(n)
    (HD / 'index.json').write_text(json.dumps(sorted(index)))


if __name__ == '__main__':
    main()

"""
Compose l'image `frame` d'un symbole du FLA en SVG : calques (hors guides), forme de l'image
clé, groupes et instances de symboles imbriquées, avec matrices et transformations de couleur.
"""
import os
import sys

import olefile

sys.path.insert(0, os.path.dirname(__file__))
import flaparse  # noqa: E402
import render  # noqa: E402
from fla_decoder import to_svg  # noqa: E402

GUIDE = 1
# Polices des textes statiques (installées sur macOS) et ascendante relative (Verdana : 1,005).
FONTS = {'verdana': 'Verdana'}
ASCENT = 1.005
MODE = os.environ.get('FLA_GROUP_MODE', 'mat')


class Library:
    def __init__(self, fla):
        self.ole = olefile.OleFileIO(fla)
        self.cache = {}

    def symbol(self, sid):
        if sid not in self.cache:
            try:
                root, _ = flaparse.parse(self.ole.openstream(f'Symbol {sid}').read())
            except Exception as e:  # symbole illisible : on le signale et on l'ignore
                print(f'  symbole {sid} illisible : {e}', file=sys.stderr)
                root = None
            self.cache[sid] = root
        return self.cache[sid]


def frame_count(root):
    return max((sum(F['f18c'] for F in L['children']) for L in root['children']), default=0)


def keyframe_at(layer, frame):
    t = 0
    for F in layer['children']:
        if frame < t + F['f18c']:
            return F, frame - t
        t += F['f18c']
    return None, 0


def is_identity_ct(ct):
    return all(abs(m - 1) < 1e-6 and a == 0 for m, a in ct)


class Composer:
    def __init__(self, lib):
        self.lib = lib
        self.defs = []
        self.idx = [0]
        self.filters = {}
        self.missing = set()
        # Images écoulées depuis l'image clé en cours (pour les symboles graphiques).
        self.elapsed = 0
        # Noms d'instances masquées par le code du jeu (ex. zone de collision « col »).
        self.hidden = set()
        # Calques du symbole racine à ne pas dessiner (ex. reflet du fond de menu).
        self.hidden_layers = set()
        # Image à dessiner pour certains clips (numéro de symbole -> image) : un clip est sinon
        # dessiné à sa première image (ex. liquide animé des potions, symbole 23).
        self.sprite_frames = {}

    def shape_svg(self, node, depth=0):
        """Forme (ou groupe) : sa propre géométrie puis ses enfants (groupes imbriqués, instances)."""
        frag, _ = render.shape_fragment(node, self.defs, self.idx)
        kids = self.children_svg(node, depth)
        if not frag and not kids:
            return ''
        m = node.get('matrix') or {}
        if MODE == 'abs':  # tracés déjà dans le repère de l'image : matrice ignorée
            return f'<g>{frag}</g>{kids}'
        return f'<g transform="{to_svg.matrix_to_svg(m)}">{frag}</g>{kids}'

    def children_svg(self, node, depth):
        parts = []
        for c in node.get('children', []):
            cls = c.get('class')
            if cls == 'CPicShape':
                parts.append(self.shape_svg(c, depth))
            elif cls in ('CPicSymbol', 'CPicSprite'):
                parts.append(self.instance_svg(c, depth))
            elif cls == 'CPicText':
                parts.append(self.text_svg(c))
        return ''.join(parts)

    def text_svg(self, node):
        """Texte statique (les champs dynamiques, nommés par une variable, sont remplis par le jeu)."""
        text = node.get('text')
        if not text or node.get('variable'):
            return ''
        m = node.get('matrix') or {}
        size = node.get('size', 12)
        u = node.get('color', 0xFF000000)
        color = render._argb_to_css(u)
        bold = ' font-weight="bold"' if node.get('style', 0) & 0x20 else ''
        left, _, top, _ = node.get('bounds', (0, 0, 0, 0))
        # Cadre Flash : première ligne à 2 px du haut, posée sur l'ascendante ; pas de marge à
        # gauche (mesuré sur l'onglet « FRUTIBARRE » d'origine).
        x = left / 20
        y = top / 20 + 2 + size * ASCENT
        family = FONTS.get(node.get('font', '').lower(), node.get('font', 'sans-serif'))
        safe = text.replace('&', '&amp;').replace('<', '&lt;')
        return (f'<g transform="{to_svg.matrix_to_svg(m)}"><text x="{x:.2f}" y="{y:.2f}" font-family="{family}"{bold} '
                f'font-size="{size}" fill="{color}" xml:space="preserve">{safe}</text></g>')

    def ct_filter(self, ct):
        key = tuple(ct)
        if key not in self.filters:
            fid = f'ct{len(self.filters)}'
            # Ordre stocké dans le .fla : alpha, rouge, vert, bleu.
            (am, aa), (rm, ra), (gm, ga), (bm, ba) = ct
            mat = f'{rm} 0 0 0 {ra/255:.4f} 0 {gm} 0 0 {ga/255:.4f} 0 0 {bm} 0 {ba/255:.4f} 0 0 0 {am} {aa/255:.4f}'
            self.defs.append(f'<filter id="{fid}" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">'
                             f'<feColorMatrix type="matrix" values="{mat}"/></filter>')
            self.filters[key] = fid
        return self.filters[key]

    def instance_svg(self, inst, depth):
        if inst.get('instance') in self.hidden:
            return ''
        sid = inst['ref']
        root = self.lib.symbol(sid)
        if root is None:
            self.missing.add(sid)
            return ''
        frame = 0
        if inst['class'] == 'CPicSprite':
            frame = min(self.sprite_frames.get(sid, 0), max(frame_count(root), 1) - 1)
        if inst['class'] == 'CPicSymbol':
            # Symbole graphique : suit la timeline du parent à partir de son image de départ.
            n = max(frame_count(root), 1)
            first, mode = inst['fb0'], inst['fcc']
            if mode == 2:  # image unique
                frame = first
            elif mode == 1:  # lire une fois
                frame = min(first + self.elapsed, n - 1)
            else:  # boucle
                frame = (first + self.elapsed) % n
        saved = self.elapsed
        body = self.symbol_svg(root, frame, depth + 1)
        self.elapsed = saved
        if not body:
            return ''
        m = inst.get('matrix') or {}
        attrs = f'transform="{to_svg.matrix_to_svg(m)}"'
        if not is_identity_ct(inst['ct']):
            attrs += f' filter="url(#{self.ct_filter(inst["ct"])})"'
        return f'<g {attrs}>{body}</g>'

    def frame_content(self, F, depth):
        return self.shape_svg(F, depth)

    def symbol_svg(self, root, frame, depth=0):
        if depth > 12:
            return ''
        parts = []
        # Les calques sont rangés du bas vers le haut : on les dessine dans l'ordre.
        for L in root['children']:
            if L.get('mode') == GUIDE or (depth == 0 and L.get('name') in self.hidden_layers):
                continue
            F, offset = keyframe_at(L, frame)
            if F is not None:
                self.elapsed = offset
                parts.append(self.frame_content(F, depth))
        return ''.join(parts)

    def document(self, body, viewbox, size=None):
        w, h = size or (viewbox[2], viewbox[3])
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
                f'viewBox="{" ".join(str(v) for v in viewbox)}"><defs>{"".join(self.defs)}</defs>{body}</svg>')

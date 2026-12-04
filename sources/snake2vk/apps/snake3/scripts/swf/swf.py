"""
Lecture d'un SWF (Flash 8) et rendu SVG d'un clip à une image donnée.

Le .fla ne garde que les images clés : les interpolations de mouvement et de forme (morphs) sont
calculées par Flash à la publication. Le SWF publié, lui, contient chaque image telle que les
joueurs la voyaient : matrices et couleurs interpolées, et le `ratio` de chaque forme morphée.
C'est donc la source à suivre pour les animations (ciseaux, liquide des potions, bombe).

Pris en charge : DefineShape 1 à 3, DefineMorphShape, DefineSprite, PlaceObject2/RemoveObject2,
remplissages unis et dégradés (linéaires, radiaux), traits unis, transformations de couleur.
"""
import itertools
import struct
import zlib


# ---------------------------------------------------------------------------- lecture bas niveau

class Bits:
    def __init__(self, data, pos):
        self.d = data
        self.p = pos * 8

    def ub(self, n):
        v = 0
        for _ in range(n):
            v = (v << 1) | ((self.d[self.p >> 3] >> (7 - (self.p & 7))) & 1)
            self.p += 1
        return v

    def sb(self, n):
        v = self.ub(n)
        if n and v & (1 << (n - 1)):
            v -= 1 << n
        return v

    def align(self):
        self.p = (self.p + 7) // 8 * 8

    @property
    def pos(self):
        return (self.p + 7) // 8


class Reader:
    def __init__(self, data, pos=0):
        self.d = data
        self.p = pos

    def u8(self):
        v = self.d[self.p]
        self.p += 1
        return v

    def u16(self):
        v = struct.unpack_from('<H', self.d, self.p)[0]
        self.p += 2
        return v

    def rgb(self):
        r, g, b = self.d[self.p:self.p + 3]
        self.p += 3
        return (r, g, b, 255)

    def rgba(self):
        r, g, b, a = self.d[self.p:self.p + 4]
        self.p += 4
        return (r, g, b, a)

    def matrix(self):
        b = Bits(self.d, self.p)
        sx = sy = 1.0
        r0 = r1 = 0.0
        if b.ub(1):
            n = b.ub(5)
            sx, sy = b.sb(n) / 65536, b.sb(n) / 65536
        if b.ub(1):
            n = b.ub(5)
            r0, r1 = b.sb(n) / 65536, b.sb(n) / 65536
        n = b.ub(5)
        tx, ty = b.sb(n) / 20, b.sb(n) / 20
        self.p = b.pos
        return (sx, r0, r1, sy, tx, ty)

    def rect(self):
        b = Bits(self.d, self.p)
        n = b.ub(5)
        v = [b.sb(n) / 20 for _ in range(4)]
        self.p = b.pos
        return v  # xmin, xmax, ymin, ymax

    def cxform(self, alpha):
        b = Bits(self.d, self.p)
        has_add, has_mul, n = b.ub(1), b.ub(1), b.ub(4)
        k = 4 if alpha else 3
        mul = [256] * 4
        add = [0] * 4
        if has_mul:
            mul[:k] = [b.sb(n) for _ in range(k)]
        if has_add:
            add[:k] = [b.sb(n) for _ in range(k)]
        self.p = b.pos
        return (tuple(mul), tuple(add))


def tags(data, pos, end):
    while pos < end:
        h = struct.unpack_from('<H', data, pos)[0]
        pos += 2
        code, ln = h >> 6, h & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', data, pos)[0]
            pos += 4
        yield code, pos, ln
        pos += ln
        if code == 0:
            break


# Identifiants des dégradés : uniques dans tout le document (plusieurs dessins partagent une grille).
_GRADIENT_IDS = itertools.count()


# ---------------------------------------------------------------------------- matrices, couleurs

IDENTITY = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
NO_CX = ((256, 256, 256, 256), (0, 0, 0, 0))


def mat_mul(m, n):
    """m ∘ n : applique n, puis m (matrices Flash sx, r0, r1, sy, tx, ty)."""
    a, b, c, d, e, f = m
    a2, b2, c2, d2, e2, f2 = n
    return (a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2,
            a * e2 + c * f2 + e, b * e2 + d * f2 + f)


def cx_mul(outer, inner):
    """Transformation de couleur composée : inner, puis outer."""
    (om, oa), (im, ia) = outer, inner
    mul = tuple(om[i] * im[i] / 256 for i in range(4))
    add = tuple(om[i] * ia[i] / 256 + oa[i] for i in range(4))
    return (mul, add)


def apply_cx(color, cx):
    mul, add = cx
    return tuple(max(0, min(255, round(color[i] * mul[i] / 256 + add[i]))) for i in range(4))


def css(color):
    r, g, b, a = color
    return f'#{r:02x}{g:02x}{b:02x}', a / 255


def lerp(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------------------- formes

def read_gradient(r, alpha, morph=False):
    head = r.u8()
    n = head & 0x0F
    stops = []
    for _ in range(n):
        if morph:
            s0, c0, s1, c1 = r.u8(), r.rgba(), r.u8(), r.rgba()
            stops.append(((s0, c0), (s1, c1)))
        else:
            ratio = r.u8()
            stops.append((ratio, r.rgba() if alpha else r.rgb()))
    return stops


def read_fill(r, alpha, morph=False):
    t = r.u8()
    if t == 0x00:
        if morph:
            return {'type': 'solid', 'color': (r.rgba(), r.rgba())}
        return {'type': 'solid', 'color': r.rgba() if alpha else r.rgb()}
    if t in (0x10, 0x12, 0x13):
        if morph:
            m0, m1 = r.matrix(), r.matrix()
            g = read_gradient(r, True, True)
            return {'type': 'linear' if t == 0x10 else 'radial', 'matrix': (m0, m1), 'stops': g}
        m = r.matrix()
        g = read_gradient(r, alpha)
        if t == 0x13:
            r.p += 2
        return {'type': 'linear' if t == 0x10 else 'radial', 'matrix': m, 'stops': g}
    if 0x40 <= t <= 0x43:
        r.u16()
        r.matrix()
        if morph:
            r.matrix()
        return {'type': 'none'}
    raise ValueError(f'remplissage {t:#x} non géré')


def read_styles(r, alpha, morph=False):
    n = r.u8()
    if n == 0xFF:
        n = r.u16()
    fills = [read_fill(r, alpha, morph) for _ in range(n)]
    n = r.u8()
    if n == 0xFF:
        n = r.u16()
    lines = []
    for _ in range(n):
        if morph:
            w0, w1 = r.u16(), r.u16()
            lines.append({'width': (w0 / 20, w1 / 20), 'color': (r.rgba(), r.rgba())})
        else:
            w = r.u16()
            lines.append({'width': w / 20, 'color': r.rgba() if alpha else r.rgb()})
    return fills, lines


def read_records(data, pos, alpha, version, fills, lines, styles_ok=True):
    """Enregistrements de forme → arêtes [(fill0, fill1, line, x0, y0, segment)], segment = ('L', x, y) ou ('Q', cx, cy, x, y)."""
    b = Bits(data, pos)
    nf, nl = b.ub(4), b.ub(4)
    x = y = 0.0
    f0 = f1 = ln = 0
    base_f, base_l = 0, 0
    style_sets = [(fills, lines)]
    edges = []
    while True:
        if b.ub(1) == 0:
            flags = b.ub(5)
            if flags == 0:
                break
            if flags & 1:
                n = b.ub(5)
                x, y = b.sb(n) / 20, b.sb(n) / 20
            if flags & 2:
                f0 = b.ub(nf)
                f0 = f0 + base_f if f0 else 0
            if flags & 4:
                f1 = b.ub(nf)
                f1 = f1 + base_f if f1 else 0
            if flags & 8:
                ln = b.ub(nl)
                ln = ln + base_l if ln else 0
            if flags & 16:
                b.align()
                r = Reader(data, b.pos)
                nfills, nlines = read_styles(r, alpha)
                base_f, base_l = len(fills), len(lines)
                fills.extend(nfills)
                lines.extend(nlines)
                b = Bits(data, r.p)
                nf, nl = b.ub(4), b.ub(4)
                f0 = f1 = ln = 0
        else:
            if b.ub(1):
                n = b.ub(4) + 2
                if b.ub(1):
                    dx, dy = b.sb(n) / 20, b.sb(n) / 20
                elif b.ub(1):
                    dx, dy = 0.0, b.sb(n) / 20
                else:
                    dx, dy = b.sb(n) / 20, 0.0
                edges.append((f0, f1, ln, x, y, ('L', x + dx, y + dy)))
                x, y = x + dx, y + dy
            else:
                n = b.ub(4) + 2
                cx, cy = x + b.sb(n) / 20, y + b.sb(n) / 20
                ax, ay = cx + b.sb(n) / 20, cy + b.sb(n) / 20
                edges.append((f0, f1, ln, x, y, ('Q', cx, cy, ax, ay)))
                x, y = ax, ay
    return edges


def edge_end(e):
    s = e[5]
    return (s[1], s[2]) if s[0] == 'L' else (s[3], s[4])


def reverse_edge(x0, y0, seg):
    if seg[0] == 'L':
        return seg[1], seg[2], ('L', x0, y0)
    return seg[3], seg[4], ('Q', seg[1], seg[2], x0, y0)


def key(x, y):
    return (round(x * 20), round(y * 20))


def fill_paths(edges, nfills):
    """Pour chaque remplissage : contours fermés (arêtes orientées le remplissage à droite, puis chaînées)."""
    out = {}
    for fi in range(1, nfills + 1):
        segs = []
        for f0, f1, _, x0, y0, seg in edges:
            if f1 == fi:
                segs.append((x0, y0, seg))
            if f0 == fi:
                segs.append(reverse_edge(x0, y0, seg))
        if not segs:
            continue
        by_start = {}
        for i, (x0, y0, _) in enumerate(segs):
            by_start.setdefault(key(x0, y0), []).append(i)
        used = [False] * len(segs)
        d = []
        for i in range(len(segs)):
            if used[i]:
                continue
            x0, y0, seg = segs[i]
            d.append(f'M{x0:.2f} {y0:.2f}')
            j = i
            start = key(x0, y0)
            while True:
                used[j] = True
                x0, y0, seg = segs[j]
                if seg[0] == 'L':
                    d.append(f'L{seg[1]:.2f} {seg[2]:.2f}')
                    end = key(seg[1], seg[2])
                else:
                    d.append(f'Q{seg[1]:.2f} {seg[2]:.2f} {seg[3]:.2f} {seg[4]:.2f}')
                    end = key(seg[3], seg[4])
                if end == start:
                    d.append('Z')
                    break
                nxt = next((k for k in by_start.get(end, []) if not used[k]), None)
                if nxt is None:
                    break
                j = nxt
        out[fi] = ' '.join(d)
    return out


def line_paths(edges):
    out = {}
    for _, _, ln, x0, y0, seg in edges:
        if not ln:
            continue
        if seg[0] == 'L':
            out.setdefault(ln, []).append(f'M{x0:.2f} {y0:.2f}L{seg[1]:.2f} {seg[2]:.2f}')
        else:
            out.setdefault(ln, []).append(f'M{x0:.2f} {y0:.2f}Q{seg[1]:.2f} {seg[2]:.2f} {seg[3]:.2f} {seg[4]:.2f}')
    return {k: ' '.join(v) for k, v in out.items()}


# ---------------------------------------------------------------------------- le fichier

class Swf:
    def __init__(self, path):
        data = open(path, 'rb').read()
        if data[:3] == b'CWS':
            data = data[:8] + zlib.decompress(data[8:])
        elif data[:3] != b'FWS':
            raise ValueError('pas un SWF')
        self.data = data
        self.version = data[3]
        r = Reader(data, 8)
        r.rect()
        r.p += 4
        self.chars = {}
        self.exports = {}
        for code, q, ln in tags(data, r.p, len(data)):
            if code in (2, 22, 32):
                self._shape(code, q, ln)
            elif code == 46:
                self._morph(q, ln)
            elif code == 34:
                self._button(q, ln)
            elif code == 39:
                sid, fc = struct.unpack_from('<HH', data, q)
                self.chars[sid] = {'kind': 'sprite', 'fc': fc, 'frames': self._timeline(q + 4, q + ln)}
            elif code == 56:
                n = struct.unpack_from('<H', data, q)[0]
                p = q + 2
                for _ in range(n):
                    i = struct.unpack_from('<H', data, p)[0]
                    e = data.index(b'\0', p + 2)
                    self.exports[data[p + 2:e].decode('latin1')] = i
                    p = e + 1

    def _shape(self, code, q, ln):
        r = Reader(self.data, q)
        sid = r.u16()
        r.rect()
        alpha = code == 32
        fills, lines = read_styles(r, alpha)
        edges = read_records(self.data, r.p, alpha, code, fills, lines)
        self.chars[sid] = {'kind': 'shape', 'fills': fills, 'lines': lines, 'edges': edges}

    def _button(self, q, ln):
        """DefineButton2 : seuls les caractères de l'état « relâché » (up) sont dessinés."""
        r = Reader(self.data, q)
        bid = r.u16()
        r.u8()
        r.u16()
        layers = []
        while True:
            flags = r.u8()
            if flags == 0:
                break
            cid, depth = r.u16(), r.u16()
            m = r.matrix()
            cx = r.cxform(True)
            if flags & 0x10:
                raise ValueError(f'filtres de bouton non gérés ({bid})')
            if flags & 0x20:
                r.u8()
            if flags & 1:
                layers.append((depth, cid, m, cx))
        self.chars[bid] = {'kind': 'button', 'layers': sorted(layers)}

    def _morph(self, q, ln):
        r = Reader(self.data, q)
        sid = r.u16()
        r.rect()
        r.rect()
        offset = struct.unpack_from('<I', self.data, r.p)[0]
        r.p += 4
        end_pos = r.p + offset
        fills, lines = read_styles(r, True, morph=True)
        start = read_records(self.data, r.p, True, 46, [], [])
        end = read_records(self.data, end_pos, True, 46, [], [])
        self.chars[sid] = {'kind': 'morph', 'fills': fills, 'lines': lines, 'start': start, 'end': end}

    def _timeline(self, pos, end):
        frames, cur = [], []
        for code, q, ln in tags(self.data, pos, end):
            if code == 1:
                frames.append(cur)
                cur = []
            elif code == 26:
                cur.append(('place', self._place(q)))
            elif code == 28:
                cur.append(('remove', struct.unpack_from('<H', self.data, q)[0]))
        return frames

    def _place(self, q):
        r = Reader(self.data, q)
        f = r.u8()
        o = {'depth': r.u16(), 'move': bool(f & 1)}
        if f & 2:
            o['id'] = r.u16()
        if f & 4:
            o['matrix'] = r.matrix()
        if f & 8:
            o['cx'] = r.cxform(True)
        if f & 16:
            o['ratio'] = r.u16() / 65535
        if f & 32:
            e = self.data.index(b'\0', r.p)
            o['name'] = self.data[r.p:e].decode('latin1')
            r.p = e + 1
        return o

    # ------------------------------------------------------------------------ liste d'affichage

    def display_list(self, sid, frame):
        """Objets affichés à l'image `frame` (1 = première) : {profondeur: {id, matrix, cx, ratio, age}}."""
        dl = {}
        for i, actions in enumerate(self.chars[sid]['frames'][:frame]):
            for kind, a in actions:
                if kind == 'remove':
                    dl.pop(a, None)
                    continue
                d = a['depth']
                if a['move'] and d in dl:
                    o = dl[d]
                    if 'id' in a and a['id'] != o['id']:
                        o['id'] = a['id']
                        o['born'] = i
                else:
                    o = {'id': a.get('id'), 'matrix': IDENTITY, 'cx': NO_CX, 'ratio': 0.0, 'born': i}
                    dl[d] = o
                for k in ('matrix', 'cx', 'ratio'):
                    if k in a:
                        o[k] = a[k]
        for o in dl.values():
            o['age'] = frame - 1 - o['born']
        return dl

    # ------------------------------------------------------------------------ rendu SVG

    def svg_body(self, cid, frame=1, matrix=IDENTITY, cx=NO_CX, ratio=0.0, frames=None, defs=None, age=None):
        """
        SVG du caractère `cid`. `frames` : image imposée par clip ({id: image}) ; sinon un clip
        imbriqué avance avec son âge (images depuis sa pose), en boucle.
        """
        frames = frames or {}
        c = self.chars.get(cid)
        if c is None:
            return ''
        if c['kind'] == 'sprite':
            if cid in frames:
                frame = frames[cid]
            elif age is not None:
                frame = age % max(c['fc'], 1) + 1
            out = []
            dl = self.display_list(cid, frame)
            for depth in sorted(dl):
                o = dl[depth]
                out.append(self.svg_body(o['id'], 1, mat_mul(matrix, o['matrix']), cx_mul(cx, o['cx']),
                                         o['ratio'], frames, defs, o['age']))
            return ''.join(out)
        if c['kind'] == 'button':
            return ''.join(self.svg_body(i, 1, mat_mul(matrix, m), cx_mul(cx, x), 0.0, frames, defs, 0)
                           for _, i, m, x in c['layers'])
        if c['kind'] == 'shape':
            return self._shape_svg(c['fills'], c['lines'], c['edges'], matrix, cx, defs)
        if c['kind'] == 'morph':
            fills = [self._morph_fill(f, ratio) for f in c['fills']]
            lines = [{'width': lerp(*l['width'], ratio), 'color': tuple(round(lerp(a, b, ratio)) for a, b in zip(*l['color']))} for l in c['lines']]
            return self._shape_svg(fills, lines, morph_edges(c['start'], c['end'], ratio), matrix, cx, defs)
        return ''

    def _morph_fill(self, f, t):
        if f['type'] == 'solid':
            a, b = f['color']
            return {'type': 'solid', 'color': tuple(round(lerp(x, y, t)) for x, y in zip(a, b))}
        if f['type'] in ('linear', 'radial'):
            m = tuple(lerp(x, y, t) for x, y in zip(*f['matrix']))
            stops = [(round(lerp(s0, s1, t)), tuple(round(lerp(x, y, t)) for x, y in zip(c0, c1))) for (s0, c0), (s1, c1) in f['stops']]
            return {'type': f['type'], 'matrix': m, 'stops': stops}
        return f

    def _shape_svg(self, fills, lines, edges, matrix, cx, defs):
        tr = 'matrix({:.5f},{:.5f},{:.5f},{:.5f},{:.3f},{:.3f})'.format(*matrix)
        out = [f'<g transform="{tr}">']
        for fi, d in fill_paths(edges, len(fills)).items():
            paint = self._paint(fills[fi - 1], cx, defs)
            if paint:
                out.append(f'<path d="{d}" fill-rule="nonzero" {paint}/>')
        for li, d in line_paths(edges).items():
            l = lines[li - 1]
            col, op = css(apply_cx(l['color'], cx))
            w = max(l['width'], 0.05)
            out.append(f'<path d="{d}" fill="none" stroke="{col}" stroke-opacity="{op:.3f}" stroke-width="{w:.2f}" stroke-linecap="round" stroke-linejoin="round"/>')
        out.append('</g>')
        return ''.join(out)

    def _paint(self, f, cx, defs):
        if f['type'] == 'solid':
            col, op = css(apply_cx(f['color'], cx))
            return f'fill="{col}" fill-opacity="{op:.3f}"' if op > 0 else ''
        if f['type'] in ('linear', 'radial'):
            gid = f'g{next(_GRADIENT_IDS)}'
            stops = ''.join(
                '<stop offset="{:.4f}" stop-color="{}" stop-opacity="{:.3f}"/>'.format(r / 255, *css(apply_cx(c, cx)))
                for r, c in f['stops'])
            tr = 'matrix({:.6f},{:.6f},{:.6f},{:.6f},{:.3f},{:.3f})'.format(*f['matrix'])
            if f['type'] == 'linear':
                defs.append(f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="-819.2" y1="0" x2="819.2" y2="0" gradientTransform="{tr}">{stops}</linearGradient>')
            else:
                defs.append(f'<radialGradient id="{gid}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="819.2" gradientTransform="{tr}">{stops}</radialGradient>')
            return f'fill="url(#{gid})"'
        return ''


def morph_edges(start, end, t):
    """Arêtes interpolées d'une forme morphée : départ et arrivée ont autant d'arêtes, dans le même ordre."""
    out = []
    ends = list(end)
    for i, (f0, f1, ln, x0, y0, s) in enumerate(start):
        _, _, _, ex0, ey0, e = ends[i]
        s = as_curve(x0, y0, s)
        e = as_curve(ex0, ey0, e)
        out.append((f0, f1, ln, lerp(x0, ex0, t), lerp(y0, ey0, t),
                    ('Q', lerp(s[1], e[1], t), lerp(s[2], e[2], t), lerp(s[3], e[3], t), lerp(s[4], e[4], t))))
    return out


def as_curve(x0, y0, seg):
    if seg[0] == 'Q':
        return seg
    return ('Q', (x0 + seg[1]) / 2, (y0 + seg[2]) / 2, seg[1], seg[2])

"""
Rendu SVG fidèle des formes d'un FLA binaire (décodées par fla_decoder).

Flash stocke chaque forme comme une « soupe » d'arêtes portant un remplissage à gauche
(fill0) et à droite (fill1). Pour chaque remplissage, on rassemble les arêtes qui le
bordent (orientées pour l'avoir du même côté), on les chaîne en contours fermés, puis
on remplit en nonzero. Les traits sont dessinés ensuite, par style de ligne.
"""
import colorsys
import json
import os

from fla_decoder import to_svg

# 1 px = 20 twips × 256 (fla_decoder suppose ×128, d'où des dessins deux fois trop grands).
UNIT = 5120.0


# Recoloration (variantes d'événement) : liste de règles en JSON dans FLA_RECOLOR, ex.
#   [{"from": "#ffffff", "to": "#4a3a6b"}, {"hue": 28, "min_sat": 0.15}]
# « from/to » remplace une couleur précise (à 8 près par canal) ; « hue » fait tourner la teinte
# des couleurs assez saturées. La première règle qui s'applique gagne ; l'alpha est conservé.
RECOLOR = json.loads(os.environ.get('FLA_RECOLOR', '[]'))


def _hex(c: str):
    return int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)


def recolor(r: int, g: int, b: int):
    for rule in RECOLOR:
        if 'from' in rule:
            fr = _hex(rule['from'])
            if max(abs(r - fr[0]), abs(g - fr[1]), abs(b - fr[2])) <= rule.get('tolerance', 8):
                return _hex(rule['to'])
        elif 'hue' in rule:
            h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            if s >= rule.get('min_sat', 0.15) and 0.05 < l < 0.97:
                h = (h + rule['hue'] / 360) % 1
                s = min(1, s * rule.get('sat', 1))
                l = min(1, l * rule.get('light', 1))
                return tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, l, s))
    return r, g, b


def _argb_to_css(u32: int) -> str:
    """Couleur RGBA (octets R, V, B, A) ; une couleur transparente reste une couleur.

    fla_decoder renvoie « none » pour alpha = 0, invalide comme arrêt de dégradé (rendu noir).
    """
    r, g, b, a = u32 & 0xFF, (u32 >> 8) & 0xFF, (u32 >> 16) & 0xFF, (u32 >> 24) & 0xFF
    r, g, b = recolor(r, g, b)
    return f'#{r:02x}{g:02x}{b:02x}' if a == 255 else f'rgba({r},{g},{b},{a / 255:.3f})'


to_svg.argb_to_css = _argb_to_css


def _key(p):
    return (round(p[0] / 16), round(p[1] / 16))


def _chain(edges):
    """Chaîne des arêtes orientées (from, ctrl, to, kind) en sous-chemins SVG."""
    by_start = {}
    for i, e in enumerate(edges):
        by_start.setdefault(_key(e[0]), []).append(i)
    used = [False] * len(edges)
    out = []
    for i in range(len(edges)):
        if used[i]:
            continue
        j = i
        start = edges[i][0]
        out.append(f'M {start[0]/UNIT:.2f} {start[1]/UNIT:.2f}')
        while j is not None:
            used[j] = True
            f, c, t, kind = edges[j]
            if kind == 'line':
                out.append(f'L {t[0]/UNIT:.2f} {t[1]/UNIT:.2f}')
            else:
                out.append(f'Q {c[0]/UNIT:.2f} {c[1]/UNIT:.2f} {t[0]/UNIT:.2f} {t[1]/UNIT:.2f}')
            nxt = None
            for k in by_start.get(_key(t), []):
                if not used[k]:
                    nxt = k
                    break
            j = nxt
        out.append('Z')
    return ' '.join(out)


def _open_paths(edges):
    """Traits : même chaînage, sans fermer les chemins."""
    return _chain(edges).replace(' Z', '')


def shape_fragment(shape_node, defs, defs_idx):
    """Fragment SVG d'une forme (dans son propre repère) + liste de points pour la boîte."""
    shape = shape_node['shape']
    edges = [e for e in shape.get('byte_edges', []) if 'from' in e]
    if not edges:
        return '', []
    fills = shape.get('fills', [])
    lines = shape.get('lines', [])
    body = []
    for i in range(1, len(fills) + 1):
        oriented = []
        for e in edges:
            # fla_decoder nomme mal les champs : (fill0, fill1, line_style) = (trait, gauche, droite).
            if e['line_style'] == i:
                oriented.append((e['from'], e['ctrl'], e['to'], e['kind']))
            if e['fill1'] == i:
                oriented.append((e['to'], e['ctrl'], e['from'], e['kind']))
        if not oriented:
            continue
        css = to_svg.fill_to_svg(fills[i - 1], defs, defs_idx)
        if css == 'none':
            continue
        body.append(f'<path d="{_chain(oriented)}" fill="{css}" fill-rule="nonzero"/>')
    for i in range(1, len(lines) + 1):
        seg = [(e['from'], e['ctrl'], e['to'], e['kind']) for e in edges if e['fill0'] == i]
        if not seg:
            continue
        ln = lines[i - 1]
        color = to_svg.argb_to_css(ln.get('stroke_color_u32', 0))
        if color == 'none':
            continue
        w = max(0.1, ln.get('flags16', 20) / 20)
        body.append(f'<path d="{_open_paths(seg)}" fill="none" stroke="{color}" stroke-width="{w:.2f}" '
                    f'stroke-linecap="round" stroke-linejoin="round"/>')
    pts = [(x / UNIT, y / UNIT) for e in edges for (x, y) in (e['from'], e['to'])]
    return '\n'.join(body), pts


def shapes_group(shapes, defs, defs_idx):
    """Groupe SVG de plusieurs formes, chacune avec sa matrice."""
    parts, pts = [], []
    for s in shapes:
        frag, p = shape_fragment(s, defs, defs_idx)
        if not frag:
            continue
        m = s.get('matrix') or {}
        parts.append(f'<g transform="{to_svg.matrix_to_svg(m)}">{frag}</g>')
        pts += [to_svg._apply_matrix(m, q) for q in p]
    return ''.join(parts), pts

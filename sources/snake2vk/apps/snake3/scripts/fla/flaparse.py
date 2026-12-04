"""
Analyseur strict des flux « Symbol N » / « Page N » d'un FLA binaire (Flash MX 2004 / 8).

Reprend de fla_decoder uniquement les lecteurs bas niveau (Reader, matrice, géométrie des
formes) et réimplémente l'archive MFC correctement : chaque classe ET chaque objet créé
prend une entrée dans la table de chargement (CArchive::m_pLoadArray), et une étiquette
sans le bit 0x8000 désigne un objet déjà chargé.
"""
import struct
from fla_decoder import decoder as fd
from fla_decoder.decoder import Reader, read_matrix_6, read_shape_data, _read_flash_cstring


class ParseError(Exception):
    pass


class Archive:
    def __init__(self, data: bytes, trace=False):
        self.r = Reader(data)
        self.map = [None]  # index 0 = nul
        self.trace = trace
        self.depth = 0

    def read_object(self):
        r = self.r
        at = r.pos
        tag = r.u16()
        if tag == 0:
            return None
        if tag == 0x7FFF:
            tag = r.u32()
            big = True
        else:
            big = False
        if tag == 0xFFFF and not big:
            schema = r.u16()
            n = r.u16()
            name = r.bytes(n).decode('ascii')
            self.map.append(('class', name, schema))
            cls = name
        elif (tag & 0x8000) and not big:
            idx = tag & 0x7FFF
            if idx >= len(self.map) or not self.map[idx] or self.map[idx][0] != 'class':
                raise ParseError(f'réf. de classe invalide {idx} @0x{at:x}')
            cls = self.map[idx][1]
        else:
            if tag >= len(self.map):
                raise ParseError(f'réf. d\'objet invalide {tag} @0x{at:x}')
            return {'ref': tag, 'obj': self.map[tag]}
        obj = {'class': cls, '_at': at}
        self.map.append(obj)
        if self.trace:
            print('  ' * self.depth + f'{cls} @0x{at:x}')
        self.depth += 1
        fn = READERS.get(cls)
        if fn is None:
            raise ParseError(f'classe non gérée {cls} @0x{at:x}')
        fn(self, obj)
        self.depth -= 1
        return obj


def read_cpicobj(ar, o):
    r = ar.r
    o['schema'] = r.u8()
    o['flags'] = r.u8()
    kids = []
    while True:
        k = ar.read_object()
        if k is None:
            break
        kids.append(k)
    o['children'] = kids
    if o['schema'] >= 1:
        o['point'] = struct.unpack('<ii', r.bytes(8))
    if o['schema'] >= 3:
        o['extra1'] = r.u8()
    if o['schema'] >= 4:
        o['extra2'] = r.u8()


def read_page(ar, o):
    r = ar.r
    read_cpicobj(ar, o)
    ps = o['page_schema'] = r.u8()
    if ps != 4:
        o['f78'] = r.u16()
    if ps >= 5:
        o['f7c'] = r.u16()
    if ps >= 7:
        o['fb4'] = r.u32()
    if ps >= 3:
        n = r.u32()
        o['f84'] = [(r.u32(), r.u32()) for _ in range(n)]


def read_layer(ar, o):
    r = ar.r
    read_cpicobj(ar, o)
    ls = o['layer_schema'] = r.u8()
    o['name'] = _read_flash_cstring(r)
    if ls <= 3:
        o['ftype'] = r.u8()
    if ls >= 4:
        o['type'] = r.u8()
        o['locked'] = r.u8()
        o['visible'] = r.u8()
    if ls >= 5:
        o['color'] = r.u32()
    if ls >= 6:
        o['f8c'] = r.u32()
        o['f90'] = r.u32()
    if ls >= 8:
        o['f98'] = r.u32()
    o['mode'] = r.u8()
    o['parent'] = ar.read_object()
    if 7 <= ls < 9:
        o['obj79'] = ar.read_object()
    if 2 <= ls < 6:
        o['u25'] = r.u8()
    if 3 <= ls < 9:
        o['u38'] = r.u8()
    if ls >= 9:
        o['u9'] = r.u8()
    if ls >= 10:
        o['u10'] = r.u8()


def read_shape(ar, o):
    r = ar.r
    read_cpicobj(ar, o)
    o['shape_schema'] = r.u8()
    o['matrix'] = read_matrix_6(r)
    o['shape'] = read_shape_data(r, o['shape_schema'] > 2)


def read_timeline(ar):
    """FUN_8facd0 (décrit par fla_decoder)."""
    r = ar.r
    t = {'type_id': r.u32(), 'format': r.u32()}
    if t['type_id'] >= 1:
        t['init'] = r.u32()
        n = r.u32()
        t['ids'] = [r.u32() for _ in range(n)]
    if t['format'] == 1 and t['type_id'] >= 4:
        t['label'] = _read_flash_cstring(r)
    elif t['format'] == 0:
        t['pf_schema'] = r.u32()
        n = r.u32()
        t['pf_ids'] = [r.u32() for _ in range(n)]
    return t


def read_frame(ar, o):
    r = ar.r
    read_shape(ar, o)
    fs = o['frame_schema'] = r.u8()
    o['f18c'] = r.u16()
    o['f188'] = r.u16() if fs > 2 else r.u8()
    if fs > 1:
        o['f190'] = r.s16()
    if fs > 4:
        o['sound'] = r.u16()
    if fs > 5:
        n = r.u16()
        o['entries'] = [(r.u32(), r.u16(), r.u16()) for _ in range(n)]
    if fs > 6:
        o['f238'] = (r.u16(), r.u8(), r.u32(), r.s32())
    if fs > 7:
        o['f248'] = r.u16()
    if fs > 8:
        if fs >= 23:
            o['f250'] = _read_flash_cstring(r)
        if fs >= 19:
            o['timeline'] = read_timeline(ar)
        else:
            raise ParseError(f'queue de CPicFrame schéma {fs} non gérée @0x{r.pos:x}')
    if fs > 10:
        o['f258'] = (r.u32(), r.u32())
    if fs > 11:
        o['f254'] = r.u32()
    if fs > 12:
        o['morph'] = ar.read_object()
    if fs > 13:
        o['f1e4'] = r.u32()
    if fs > 14:
        o['oblist'] = ar.read_object()
    if fs > 15 and fs >= 23:
        o['f298'] = _read_flash_cstring(r)
    if fs > 19:
        o['f294'] = r.u32()
    if fs > 20:
        o['f24c'] = r.u32()
    if fs >= 22:
        o['f264'] = r.u32()
    if fs >= 24:
        o['f194'] = (r.u32(), r.u32())


def read_symbol(ar, o):
    """CPicSymbol (schéma 14, Flash MX 2004) : instance d'un symbole graphique de la bibliothèque."""
    r = ar.r
    read_cpicobj(ar, o)
    o['symbol_schema'] = r.u8()
    o['matrix'] = read_matrix_6(r)
    o['fb0'] = r.u16()
    o['fcc'] = r.u16()
    o['ct_flag'] = r.u8()
    # Transformation de couleur : (multiplicateur 8.8, ajout) pour R, V, B, A.
    o['ct'] = [(r.u16() / 256, r.s16()) for _ in range(4)]
    o['ct_extra'] = (r.u16(), r.u16(), r.u32())
    o['name1'] = _read_flash_cstring(r)
    o['ref'] = r.u32()  # numéro du symbole (= flux « Symbol N »)
    o['loop'] = (r.u16(), r.u8())


def read_sprite(ar, o):
    """CPicSprite : instance de clip (CPicSymbol + sous-timeline, nom d'instance…)."""
    r = ar.r
    read_symbol(ar, o)
    o['sprite_schema'] = r.u8()
    o['timeline'] = read_timeline(ar)
    o['instance'] = _read_flash_cstring(r)
    o['tail'] = r.bytes(1 + 12 + 4 + 1 + 4)
    o['name3'] = _read_flash_cstring(r)


class _Shim:
    """Adapte notre archive aux lecteurs de fla_decoder (objets feuilles : pas d'enfants)."""
    def __init__(self, ar):
        self.ar = ar
        self.r = ar.r

    def read_class_tag(self):
        if self.ar.r.u16() != 0:
            raise ParseError(f'enfant inattendu @0x{self.ar.r.pos - 2:x}')
        return ('null', {})


END = b'\x00\x00\x00\x00\x00\x80\x00\x00\x00\x80'


def _next_object(ar, start):
    """Position du prochain objet frère (étiquette de classe valide) ou de la fin de liste."""
    buf = ar.r.buf
    end = buf.find(END, start)
    end = len(buf) if end < 0 else end
    best = end
    i = start
    while i < best - 2:
        j = buf.find(b'\x80', i + 1, best)
        if j < 0:
            break
        idx = buf[j - 1] | ((buf[j] & 0x7F) << 8)
        cls = ar.map[idx] if idx < len(ar.map) else None
        if isinstance(cls, tuple) and cls[0] == 'class' and cls[1].startswith('CPic') and buf[j + 1] in (1, 2) and buf[j + 2] < 8:
            best = j - 1
            break
        i = j
    k = buf.find(b'\xff\xff\x01\x00', start, best)
    if 0 <= k and buf[k + 6:k + 10] == b'CPic':
        best = k
    return best


def _read_text_run(r, o):
    """Premier bloc de style et contenu (schéma 12). Champs observés sur snake3.fla :
    u16 longueur, u8 schéma, u16 taille (twips), u8 n + n×2 police, u32 couleur, octets de
    mise en forme, puis le texte en UTF-16."""
    try:
        o['f124'] = r.u16()
        o['variable'] = _read_flash_cstring(r)  # nom de variable : vide pour un texte statique
        if (o['f120'] >> 8) & 0x20:
            o['f12c'] = _read_flash_cstring(r)
        n = r.u16()
        r.u8()
        o['size'] = r.u16() / 20
        k = r.u8()
        o['font'] = r.bytes(2 * k).decode('utf-16le')
        o['color'] = r.u32()
        o['style'] = r.u8()
        # Le texte suit quelques octets de mise en forme : on le cherche (n caractères imprimables).
        buf = r.buf
        for skip in range(0, 48):
            s = buf[r.pos + skip:r.pos + skip + 2 * n]
            if len(s) == 2 * n:
                t = s.decode('utf-16le', 'replace')
                if t and all((c.isprintable() and ord(c) < 0x250) or c in '\r\n' for c in t) and any(c.isalnum() for c in t):
                    o['text'] = t
                    break
    except Exception:  # texte atypique : on garde au moins la position
        pass


def read_text(ar, o):
    """CPicText : en-tête (position, cadre), puis style et contenu du premier bloc ; la fin de
    l'objet est retrouvée en cherchant l'objet suivant."""
    r = ar.r
    read_cpicobj(ar, o)
    o['text_schema'] = r.u8()
    o['matrix'] = read_matrix_6(r)
    o['bounds'] = struct.unpack('<iiii', r.bytes(16))
    start = r.pos
    o['fc8'] = r.u8()
    r.u8()
    o['f120'] = r.u32()
    _read_text_run(r, o)
    r.pos = _next_object(ar, start)


def read_morph_curve(ar, o):
    """CMorphCurve : contrôle et ancre, au début puis à la fin de l'interpolation."""
    r = ar.r
    o['pts'] = struct.unpack('<8i', r.bytes(32))
    o['flag'] = r.u32()


def read_morph_segment(ar, o):
    """CMorphSegment : styles, point de départ (début / fin) et courbes."""
    r = ar.r
    o['styles'] = struct.unpack('<4I', r.bytes(16))
    o['start'] = struct.unpack('<4i', r.bytes(16))
    n = r.u16()
    o['curves'] = [ar.read_object() for _ in range(n)]


def read_morph(ar, o):
    """CPicMorphShape (interpolation de forme). La forme de départ est celle de l'image clé,
    on ne s'en sert pas pour le rendu ; on la lit pour garder la table d'objets exacte."""
    r = ar.r
    o['morph_schema'] = r.u8()
    o['m0'] = read_matrix_6(r)
    o['m1'] = read_matrix_6(r)
    o['head'] = r.bytes(8)
    n = r.u8()
    o['unk'] = r.u8()
    o['segments'] = [ar.read_object() for _ in range(n)]
    # Fin non décodée (~20 octets). L'objet est lu en fin de CPicFrame, suivi de : u32,
    # référence nulle (00 00) et chaîne vide (FF FE FF 00) ; on se recale sur ce repère.
    k = r.buf.find(b'\x00\x00\xff\xfe\xff', r.pos)
    if k < 0:
        raise ParseError(f'fin de morphing introuvable @0x{r.pos:x}')
    o['tail'] = r.bytes(k - 4 - r.pos)


def read_bitmap(ar, o):
    o.update(fd.read_cpicbitmap(ar.r, _Shim(ar)))


READERS = {
    'CPicMorphShape': read_morph,
    'CMorphSegment': read_morph_segment,
    'CMorphCurve': read_morph_curve,
    'CPicText': read_text,
    'CPicBitmap': read_bitmap,
    'CPicSymbol': read_symbol,
    'CPicSprite': read_sprite,
    'CPicFrame': read_frame,
    'CPicPage': read_page,
    'CPicLayer': read_layer,
    'CPicShape': read_shape,
}


def parse(data: bytes, trace=False):
    ar = Archive(data, trace)
    if ar.r.u8() != 1:
        raise ParseError('en-tête inattendu')
    root = ar.read_object()
    return root, ar

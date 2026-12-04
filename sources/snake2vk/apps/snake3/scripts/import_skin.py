#!/usr/bin/env python3
"""
Importe un skin (ajout Frutiback) dans le jeu.

Entrée : reference/skins/<id>/parts/*.png : éléments déjà détourés (fond retiré).
Sortie : apps/snake3/public/assets/skins/<id>/ + skin.json (manifeste lu par le jeu).

Les images sont gardées à ~4× leur taille d'affichage pour rester nettes une fois le jeu
agrandi (fenêtre plein écran + écran Retina).

Usage : python3 apps/snake3/scripts/import_skin.py halloween
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[3]

# Réglages propres à chaque skin : comment lire les éléments générés.
SKINS = {
    "halloween": {
        "name": "Halloween",
        # Tête : largeur affichée en jeu (px, à l'échelle 1), point d'ancrage (cou) en fraction.
        "head": {"file": "tete.png", "width": 33, "anchor": [0.38, 0.5]},
        "head_eat": {"file": "tete_bouche.png"},
        # Corps : une période de rayures découpée dans la partie droite du tube généré
        # (colonnes 50→147 : rayure noire + rayure orange, raccord exact).
        "body": {"file": "corps.png", "crop": [50, 0, 147, 106]},
        # Queue : pas d'embout (la bougie écrasait le serpent) ; le corps finit en pointe.
        "tail": None,
        "particles": ["chauve_souris.png", "bonbon.png", "braise.png", "fantome.png"],
        # Couleur de la lanterne en mode nuit (la citrouille éclaire en orange).
        "light": "#ff7a1a",
    },
    # Skins peints sur le gabarit (reference/skins/gabarit_serpent.png) : chaque élément est à
    # un emplacement connu et déjà à 4× la taille du jeu.
    "squelette": {
        "name": "Squelette",
        "template": True,
        # Les crânes du bas sont de profil : on prend la tête vue de dessus du serpent complet.
        "head": "top",
        "head_eat": "top",
        "particle_color": "#f4efe0",
        "light": "#b6ff6a",
    },
    "fantome": {
        "name": "Fantôme",
        "template": True,
        "head": "bottom_left",
        "head_eat": "bottom_right",
        "particle_color": "#c9fff4",
        "light": "#a8fff0",
        # Translucide en jeu.
        "alpha": 0.72,
    },
}

# Emplacements du gabarit (pixels de la planche 1024×1024), voir la génération du gabarit.
TEMPLATE_RECTS = {
    # Tête du serpent complet : zone large (le dessin déborde souvent du gabarit, ex. museau plus long).
    "top": (800, 140, 1000, 320),
    "bottom_left": (84, 684, 360, 936),
    "bottom_right": (554, 684, 830, 936),
    # Bande avec son contour (6 px au-dessus et au-dessous du gris du gabarit).
    "band": (84, 463, 940, 569),
}
# Tête du gabarit = tête d'origine (33×30 px) : mêmes ancrages que le jeu.
TEMPLATE_HEAD_ANCHOR = [13 / 33, 15 / 30]
# Position du cou (point d'ancrage) de la tête du serpent complet, en pixels de la planche :
# tête collée en (828, 170) à ×4, ancrage d'origine (13, 15).
TOP_NECK = (828 + 13 * 4, 170 + 15 * 4)

RES = 4  # sur-échantillonnage des images par rapport à leur taille en jeu


def fit(im: Image.Image, width: int | None = None, height: int | None = None) -> Image.Image:
    if width:
        k = width / im.width
    else:
        k = height / im.height
    return im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)


def tube_height(im: Image.Image) -> int:
    """Hauteur opaque de la première colonne utile (épaisseur du bout de tube de la queue)."""
    a = np.array(im.getchannel("A"))
    for x in range(2, im.width):
        ys = np.nonzero(a[:, x] > 128)[0]
        if len(ys) > 5:
            return int(ys.max() - ys.min() + 1)
    return im.height


def unmagenta(im: Image.Image) -> Image.Image:
    """Retire le fond magenta pur, avec un fondu sur les bords et sans liseré rose."""
    a = np.array(im.convert("RGBA")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = np.sqrt((r - 255) ** 2 + g**2 + (b - 255) ** 2)
    alpha = np.clip((d - 60) / 80, 0, 1)
    spill = np.minimum(r, b) - g
    fix = (alpha < 1) & (spill > 0)
    a[..., 0] = np.where(fix, r - spill * (1 - alpha) * 0.9, r)
    a[..., 2] = np.where(fix, b - spill * (1 - alpha) * 0.9, b)
    a[..., 3] = alpha * 255
    return Image.fromarray(a.clip(0, 255).astype("uint8"))


def seamless_band(band: Image.Image) -> Image.Image:
    """
    Découpe dans la bande une longueur qui se répète au mieux (autocorrélation horizontale),
    puis fond les deux extrémités l'une dans l'autre pour supprimer la couture.
    """
    a = np.array(band).astype(float)
    lum = a[..., :3].mean(axis=2)
    lum -= lum.mean()
    w = lum.shape[1]
    best, best_p = -1e18, w // 2
    for p in range(48, min(480, w - 40)):
        score = (lum[:, : w - p] * lum[:, p:]).sum() / (w - p)
        if score > best:
            best, best_p = score, p
    tile = a[:, :best_p].copy()
    fade = max(8, best_p // 6)
    nxt = a[:, best_p : best_p + fade]
    for i in range(fade):
        t = i / fade
        tile[:, i] = tile[:, i] * t + nxt[:, i] * (1 - t)
    return Image.fromarray(tile.clip(0, 255).astype("uint8"))


def head_mask() -> Image.Image:
    """
    Masque de la tête du serpent complet (zone TEMPLATE_RECTS["top"]) : forme de la tête
    d'origine élargie de ~12 px, plus tout ce qui est devant le cou (museau qui déborde).
    Retire le morceau de corps peint derrière la tête, qui tournerait d'un bloc avec elle.
    """
    x0, y0, x1, y1 = TEMPLATE_RECTS["top"]
    tete = Image.open(ROOT / "apps" / "snake3" / "public" / "assets" / "sprites" / "tete.png").convert("RGBA")
    shape = tete.crop((0, 0, 33, 30)).getchannel("A").resize((132, 120), Image.BICUBIC).point(lambda a: 255 if a > 100 else 0)
    mask = Image.new("L", (x1 - x0, y1 - y0), 0)
    mask.paste(shape, (828 - x0, 170 - y0))
    mask = mask.filter(ImageFilter.MaxFilter(25))
    front = Image.new("L", mask.size, 0)
    front.paste(255, (TOP_NECK[0] - x0, 0, mask.width, mask.height))
    return ImageChops.lighter(mask, front)


def main_template(skin_id: str, cfg: dict, out: Path) -> dict:
    planche = Image.open(ROOT / "reference" / "skins" / skin_id / "planche_v1.png").convert("RGBA")
    clean = unmagenta(planche)

    def crop(key: str) -> Image.Image:
        return clean.crop(TEMPLATE_RECTS[key])

    def save_head(key: str, name: str) -> list[float]:
        """Enregistre la tête et renvoie son point d'ancrage (fraction de l'image)."""
        im = crop(key)
        if key == "top":
            # Pas de recadrage dans un cadre fixe : on garde tout le dessin, et l'ancrage est
            # recalculé à partir de la position du cou dans la planche.
            im.putalpha(ImageChops.multiply(im.getchannel("A"), head_mask()))
            box = im.getchannel("A").getbbox() or (0, 0, im.width, im.height)
            x0, y0 = TEMPLATE_RECTS["top"][0] + box[0], TEMPLATE_RECTS["top"][1] + box[1]
            im = im.crop(box)
            im.save(out / name)
            return [(TOP_NECK[0] - x0) / im.width, (TOP_NECK[1] - y0) / im.height]
        # Les têtes du bas sont dessinées à 8× : on les ramène à 4× comme le reste.
        if key != "top":
            im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        # Recadre sur un cadre 132×120 (= 33×30 ×4) centré comme la tête d'origine.
        frame = Image.new("RGBA", (132, 120), (0, 0, 0, 0))
        frame.alpha_composite(im, ((132 - im.width) // 2, (120 - im.height) // 2))
        frame.save(out / name)
        return TEMPLATE_HEAD_ANCHOR

    head_anchor = save_head(cfg["head"], "head.png")
    eat_anchor = save_head(cfg["head_eat"], "head_eat.png")
    band = seamless_band(planche.crop(TEMPLATE_RECTS["band"]).convert("RGBA"))
    band.save(out / "body.png")
    return {
        "id": skin_id,
        "name": cfg["name"],
        "res": RES,
        "head": {"file": "head.png", "anchor": head_anchor},
        "headEat": {"file": "head_eat.png", "anchor": eat_anchor},
        "body": {"file": "body.png", "aspect": band.width / band.height},
        "tail": None,
        "particles": [],
        "particleColor": cfg["particle_color"],
        "light": cfg["light"],
        "alpha": cfg.get("alpha", 1),
    }


def main(skin_id: str) -> None:
    cfg = SKINS[skin_id]
    if cfg.get("template"):
        out = ROOT / "apps" / "snake3" / "public" / "assets" / "skins" / skin_id
        out.mkdir(parents=True, exist_ok=True)
        manifest = main_template(skin_id, cfg, out)
        (out / "skin.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
        print(json.dumps(manifest, indent=1))
        return
    src = ROOT / "reference" / "skins" / skin_id / "parts"
    out = ROOT / "apps" / "snake3" / "public" / "assets" / "skins" / skin_id
    out.mkdir(parents=True, exist_ok=True)

    head = Image.open(src / cfg["head"]["file"]).convert("RGBA")
    k = cfg["head"]["width"] * RES / head.width
    fit(head, width=round(head.width * k)).save(out / "head.png")
    eat = Image.open(src / cfg["head_eat"]["file"]).convert("RGBA")
    # Même échelle que la tête normale, pour que la bouche ouverte ne « saute » pas.
    fit(eat, width=round(eat.width * k)).save(out / "head_eat.png")

    body = Image.open(src / cfg["body"]["file"]).convert("RGBA").crop(tuple(cfg["body"]["crop"]))
    body = fit(body, height=96)
    body.save(out / "body.png")

    tail_meta = None
    if cfg["tail"]:
        tail = fit(Image.open(src / cfg["tail"]["file"]).convert("RGBA"), height=64)
        tail.save(out / "tail.png")
        tail_meta = {"file": "tail.png", "tube": tube_height(tail), "height": tail.height, "overlap": cfg["tail"]["overlap"]}
    elif (out / "tail.png").exists():
        (out / "tail.png").unlink()

    particles = []
    for i, f in enumerate(cfg["particles"]):
        p = fit(Image.open(src / f).convert("RGBA"), height=56)
        name = f"particle_{i}.png"
        p.save(out / name)
        particles.append(name)

    manifest = {
        "id": skin_id,
        "name": cfg["name"],
        "res": RES,
        "head": {"file": "head.png", "anchor": cfg["head"]["anchor"]},
        "headEat": {"file": "head_eat.png", "anchor": cfg["head"]["anchor"]},
        "body": {"file": "body.png", "aspect": body.width / body.height},
        "tail": tail_meta,
        "particles": particles,
        "light": cfg["light"],
    }
    (out / "skin.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    print(json.dumps(manifest, indent=1))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "halloween")

#!/usr/bin/env python3
"""
Importe les ressources d'origine de Frutisnake 2 depuis le dépôt Eternaltwin
(reference/frutisnake3, gitlab.com/eternaltwin/frutiparc/frutisnake3, AGPL-3.0).

- Atlas : chaque symbole Flash est une bande verticale de frames de taille fixe,
  ancrées au centre (convention de common-haxe-avm1). On recopie `sprite.png`
  et on note la taille de frame (SpriteData.hx).
- Polices bitmap : frames 1..10 = chiffres 0..9 ; on mesure la largeur utile
  de chaque chiffre pour les espacer comme NumberMC.
- Sons : les .wav d'origine sont convertis en AAC (.m4a) avec afconvert (macOS).

Usage : python3 apps/snake3/scripts/import_assets.py
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
REF = ROOT / "reference" / "frutisnake3"
OUT = ROOT / "apps" / "snake3" / "public" / "assets"

# Variante retenue pour chaque son de Const.as. Plusieurs prises existent par son ;
# celles réellement intégrées au .fla sont inconnues : on prend la première.
SOUNDS = {
    "sound_menu_loop": "musiques/loop menu.wav",
    "sound_game_loop": "musiques/loop jeu.wav",
    "sound_game_over": "musiques/jingle game over 01.wav",
    "sound_fapp": "bruitages/Fruit/apparition fruit 01.wav",
    "sound_glurps": "bruitages/Fruit/gulp 01.wav",
    "sound_glurps_2": "bruitages/Fruit/gulp 02.wav",
    "sound_fdisp": "bruitages/Fruit_et_Options/disparition_terrain 01.wav",
    "sound_option": "bruitages/Option/attraper option 01.wav",
    "sound_oapp": "bruitages/Option/apparition option 01.wav",
    "sound_potion": "bruitages/Option/avaler potion 01.wav",
    "sound_ciseaux": "bruitages/Option/ciseaux 01.wav",
    "sound_cloche": "bruitages/Option/clochette 01.wav",
    "sound_sonnette": "bruitages/Option/clochette 02.wav",
    "sound_coffre": "bruitages/Option/coffre 01.wav",
    "sound_dynamite": "bruitages/Option/dynamite 01.wav",
    "sound_effect_end": "bruitages/Option/fin effet option 01.wav",
    "sound_langue": "bruitages/Option/langue 01.wav",
    "sound_ressort": "bruitages/Option/ressort 01.wav",
    "sound_sabre": "bruitages/Option/sabre 01.wav",
    "sound_explose": "bruitages/Option/snake 01.wav",
    "sound_page": "bruitages/Encyclop*/page 01.wav",  # dossier « Encyclopéfruit » (accent)
    "sound_retmenu": "bruitages/Menu/retour menu 01.wav",
    "sound_rotmenu": "bruitages/Menu/rotation 01.wav",
    "sound_selmenu": "bruitages/Menu/selection menu 01.wav",
}

# Atlas disposés en grille plutôt qu'en bande (attachMovie(..., squareness)).
COLUMNS = {"fruit_type": 18}

DIGIT_FONTS = ["police", "policePointRed", "policePointYellow"]


def sprite_sizes() -> dict[str, list[int]]:
    src = (REF / "src" / "SpriteData.hx").read_text(encoding="utf-8")
    block = src[src.index("data = [") : src.index("];")]
    return {m[0]: [int(m[1]), int(m[2])] for m in re.findall(r'"([^"]+)" => \[(\d+), (\d+)\]', block)}


def digit_metrics(png: Path, w: int, h: int) -> list[list[int]]:
    """Pour chaque chiffre 0..9 : [x de début, largeur] de la partie opaque dans la frame."""
    im = Image.open(png).convert("RGBA")
    out = []
    for i in range(10):
        frame = im.crop((0, i * h, w, (i + 1) * h))
        box = frame.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()
        out.append([box[0], box[2] - box[0]] if box else [0, w])
    return out


def frame_boxes(png: Path, w: int, h: int, cols: int, frames: int) -> list[list[int]]:
    """Boîte [x, y, largeur, hauteur] du dessin dans chaque frame (Level.generate_pos et hitTest)."""
    im = Image.open(png).convert("RGBA")
    out = []
    for i in range(frames):
        x, y = (i % cols) * w, (i // cols) * h
        box = im.crop((x, y, x + w, y + h)).getchannel("A").getbbox()
        out.append([box[0], box[1], box[2] - box[0], box[3] - box[1]] if box else [0, 0, 0, 0])
    return out


def main() -> None:
    sizes = sprite_sizes()
    sprites_dir = OUT / "sprites"
    sprites_dir.mkdir(parents=True, exist_ok=True)

    meta: dict[str, dict] = {}
    for d in sorted((REF / "bin" / "images").iterdir()):
        png = d / "sprite.png"
        if not png.exists() or d.name not in sizes:
            continue
        w, h = sizes[d.name]
        cols = COLUMNS.get(d.name, 1)
        im = Image.open(png)
        frames = (im.height // h) * cols
        shutil.copyfile(png, sprites_dir / f"{d.name}.png")
        meta[d.name] = {"w": w, "h": h, "cols": cols, "frames": frames}
        if d.name in DIGIT_FONTS:
            meta[d.name]["digits"] = digit_metrics(png, w, h)
        if d.name in ("fruit_type", "bonus_type"):
            meta[d.name]["boxes"] = frame_boxes(png, w, h, cols, frames)

    (OUT / "sprites.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(f"{len(meta)} atlas")

    fonts = OUT / "fonts"
    fonts.mkdir(exist_ok=True)
    # Verdana (Microsoft, non redistribuable) n'est pas copiée : le jeu utilise celle du système,
    # avec DejaVu Sans Bold (libre) en secours.
    for f in ["ALBA____.TTF"]:
        shutil.copyfile(REF / "bin" / "fonts" / f, fonts / f)

    sounds = OUT / "sounds"
    sounds.mkdir(exist_ok=True)
    for name, rel in SOUNDS.items():
        dst = sounds / f"{name}.m4a"
        if dst.exists():
            continue
        src = next((REF / "source_as" / "sons").glob(rel))
        subprocess.run(
            ["afconvert", "-f", "m4af", "-d", "aac", "-b", "128000", str(src), str(dst)],
            check=True,
        )
    print(f"{len(SOUNDS)} sons")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Redessine des atlas du jeu en haute définition à partir des vecteurs de snake3.fla.

Chaque atlas reprend exactement les cases de l'atlas d'origine (taille, ordre, placement) ;
seules les images sont plus fines. Étapes, pour chaque atlas :
  1. rendu ×1 du symbole, avec une marge autour des cases pour ne rien couper ;
  2. recalage de chaque image sur l'atlas d'origine (corrélation des masques alpha), et
     mesure de la fidélité (IoU) ;
  3. rendu ×RES, rognage, empaquetage (hd_export.py).
Sortie : public/assets/hd/<nom>.json + pages PNG, et index.json (liste lue par le jeu ; les
autres atlas restent ceux d'origine).

Prérequis : décodeur bas niveau fla-decoder (MIT) cloné dans reference/fla-decoder :
    git clone https://github.com/eddiemoore/fla-decoder reference/fla-decoder

Usage : python3 apps/snake3/scripts/fla/export_hd.py [nom ...]
        python3 apps/snake3/scripts/fla/export_hd.py --event halloween   (variantes recolorées)
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
FLA = ROOT / "reference" / "frutisnake3" / "source_as" / "snake3.fla"
ASSETS = ROOT / "apps" / "snake3" / "public" / "assets"
OUT = ASSETS / "hd"
WORK = ROOT / "reference" / "fla-work"
META = json.loads((ASSETS / "sprites.json").read_text())
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
RES = 4
# Grands décors (cases de plus de 100 000 px) : ×3 suffit et divise presque par deux la
# mémoire graphique (menu, terrain, panneaux).
RES_LARGE = 3

# Atlas du jeu → symbole du .fla (numéro du flux « Symbol N »), origine approximative du
# symbole dans la case (affinée image par image) et images à extraire :
#   times     : images de la timeline (ex. images étiquetées) ;
#   keyframes : une case par image clé non vide (export Eternaltwin de fruit_type) ;
#   hide_layers : calques du symbole à ne pas dessiner.
# Valeurs trouvées avec calibrate.py.
ATLASES = {
    "fruit_type": {"symbol": 6, "origin": (90, 88), "keyframes": True},
    "bonus_type": {"symbol": 17, "origin": (41, 41)},
    # « col » : zone de collision, masquée par Snake.as (col_mc._visible = false).
    "tete": {"symbol": 1, "origin": (13, 15), "hide": ["col"]},
    "playField": {"symbol": 98, "origin": (0, 0)},
    # « Layer 2 » : reflet gris qui apparaît derrière le « 3 » du titre « Frutisnake 3 ».
    "menuBackground": {"symbol": 220, "origin": (10, 0), "hide_layers": ["Layer 2"]},
    "screen_pause": {"symbol": 76, "origin": (1, 0)},
    "screens": {"symbol": 79, "origin": (0, 13), "times": [6, 14, 23, 31, 38]},
    "menu": {"symbol": 128, "origin": (357, 197)},
    "title": {"symbol": 57, "origin": (209, 66)},
    "trou": {"symbol": 237, "origin": (25, 25)},
    "beurk": {"symbol": 236, "origin": (4, 4)},
    "snakeMask": {"symbol": 225, "origin": (169, 200)},
    "barreScore": {"symbol": 221, "origin": (163, -24)},
    "qparticule": {"symbol": 66, "origin": (11, 10)},
    "fleche": {"symbol": 55, "origin": (58, 27)},
    "bout": {"symbol": 100, "origin": (8, 2)},
    "sonnette": {"symbol": 116, "origin": (3, 10)},
    "langue": {"symbol": 64, "origin": (0, 7)},
    "policePointRed": {"symbol": 235, "origin": (4, 5)},
    "policePointYellow": {"symbol": 229, "origin": (4, 5)},
    # Chiffres du score : « police » est un bitmap dans le .fla, « police src » (97) sa source vectorielle.
    "police": {"symbol": 97, "origin": (0, 26), "frames": 10},
    # Frutibarre : onglet seul, le jeu pose b1 / mid / b2 par-dessus.
    "fbarre": {"symbol": 49, "origin": (0, 25), "hide": ["b1", "mid", "b2"]},
    "fbarre_mid": {"symbol": 101, "origin": (0, 3)},
    "bout_droite": {"symbol": 100, "origin": (0, 2), "flip": True},
    # Cases de bonus : timeline réelle (gotoAndStop 1 à 46). L'atlas d'Eternaltwin contient une
    # image parasite en 3e position qui décale la suite : recalage commun, pas image par image.
    "slot": {"symbol": 58, "origin": (28, 23), "frames": 46, "common_offset": True},
}
# Liquide des potions : clip de 15 images (symbole 23 ; 403/404 aux images 1 à 5 du SWF,
# 405/406 de 6 à 10, 407/408 de 11 à 14, 409 à la 15e). bonus_type le montre à sa 1re image ;
# ces variantes ne contiennent que les potions (images 6, 9, 15, 20, 25, 37 de bonus_type),
# aux trois autres états du liquide. Le jeu les alterne (POTION_LIQUID dans entities.ts).
POTIONS = [5, 8, 14, 19, 24, 36]
for _k, _f in ((1, 5), (2, 10), (3, 14)):
    ATLASES[f"bonus_liquid{_k}"] = {"symbol": 17, "origin": (41, 41), "meta": "bonus_type",
                                    "sprite_frames": {23: _f}, "only": POTIONS}
# Seuil de fidélité : les images en dessous sont signalées dans le rapport.
MIN_IOU = 0.8


def run_atlas(cfg, w, h, cols, n, ox, oy, svg, recolor=None):
    env = dict(os.environ, PYTHONPATH=str(ROOT / "reference" / "fla-decoder"), FLA_RECOLOR=json.dumps(recolor or []))
    cmd = [sys.executable, str(HERE / "atlas.py"), str(FLA), str(cfg["symbol"]), str(svg),
           "--w", str(w), "--h", str(h), "--cols", str(cols), "--ox", str(ox), "--oy", str(oy), "--frames", str(n)]
    if cfg.get("flip"):
        cmd += ["--flip"]
    if cfg.get("hide"):
        cmd += ["--hide", ",".join(cfg["hide"])]
    if cfg.get("hide_layers"):
        cmd += ["--hide-layers", ",".join(cfg["hide_layers"])]
    if cfg.get("sprite_frames"):
        cmd += ["--sprite-frames", ",".join(f"{k}:{v}" for k, v in cfg["sprite_frames"].items())]
    if cfg.get("only"):
        cmd += ["--only", ",".join(map(str, cfg["only"]))]
    if cfg.get("times"):
        cmd += ["--times", ",".join(map(str, cfg["times"]))]
    elif cfg.get("keyframes"):
        cmd += ["--keyframes", "--skip-empty"]
    subprocess.run(cmd, env=env, check=True, stdout=subprocess.DEVNULL)


def shot(svg: Path, png: Path, w: int, h: int) -> None:
    html = svg.with_suffix(".html")
    html.write_text(f'<html><body style="margin:0;background:transparent"><img src="{svg.name}" style="display:block"></body></html>')
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
                    f"--screenshot={png}", f"--window-size={w},{h}", "file://" + str(html)],
                   stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL, check=True)


def align(a: np.ndarray, g: np.ndarray, pad: int):
    """Décalage (dx, dy) qui superpose g (case avec marge) à a (case d'origine placée à (pad, pad))."""
    big = np.zeros_like(g)
    big[pad:pad + a.shape[0], pad:pad + a.shape[1]] = a
    cc = np.fft.irfft2(np.fft.rfft2(big.astype(float)) * np.conj(np.fft.rfft2(g.astype(float))), s=g.shape)
    k = np.unravel_index(np.argmax(cc), cc.shape)
    dy = k[0] if k[0] <= g.shape[0] // 2 else k[0] - g.shape[0]
    dx = k[1] if k[1] <= g.shape[1] // 2 else k[1] - g.shape[1]
    sh = np.roll(np.roll(g, dy, 0), dx, 1)
    u = (big | sh).sum()
    return int(dx), int(dy), float((big & sh).sum() / u) if u else 1.0


def export(name: str, cfg: dict, out: Path = OUT, recolor=None) -> dict:
    # « meta » : variante d'un atlas existant (mêmes cases, même atlas d'origine pour le recalage).
    base = cfg.get("meta", name)
    m = META[base]
    w, h, cols = m["w"], m["h"], m["cols"]
    n = cfg.get("frames", m["frames"])
    pad = min(max(w, h) // 2, 200)
    pw, ph = w + 2 * pad, h + 2 * pad
    WORK.mkdir(parents=True, exist_ok=True)
    svg = WORK / f"hd_{name}{'_var' if recolor else ''}.svg"
    run_atlas(cfg, pw, ph, cols, n, cfg["origin"][0] + pad, cfg["origin"][1] + pad, svg, recolor)

    # Recalage image par image sur l'atlas d'origine.
    rows = (n + cols - 1) // cols
    png = svg.with_suffix(".png")
    shot(svg, png, min(n, cols) * pw, rows * ph)
    A = np.array(Image.open(ASSETS / "sprites" / f"{base}.png").convert("RGBA"))[..., 3] > 100
    G = np.array(Image.open(png).convert("RGBA"))[..., 3] > 100
    offsets, scores = [], []
    for i in range(n):
        r, c = divmod(i, cols)
        a = A[r * h:(r + 1) * h, c * w:(c + 1) * w]
        g = G[r * ph:(r + 1) * ph, c * pw:(c + 1) * pw]
        if a.shape != (h, w) or not a.any() or g.shape != (ph, pw) or not g.any():
            offsets.append([0, 0]); scores.append(None)
            continue
        dx, dy, v = align(a, g, pad)
        offsets.append([dx, dy]); scores.append(v)
    # Images sans original (ou atlas d'origine décalé : common_offset) : décalage le plus fréquent.
    known = [tuple(o) for o, s in zip(offsets, scores) if s is not None]
    common = max(set(known), key=known.count) if known else (0, 0)
    offsets = [list(common) if s is None or cfg.get("common_offset") else o for o, s in zip(offsets, scores)]
    off_file = WORK / f"hd_{name}_offsets.json"
    off_file.write_text(json.dumps(offsets))

    subprocess.run([sys.executable, str(HERE / "hd_export.py"), str(svg), str(out / name),
                    "--w", str(pw), "--h", str(ph), "--cols", str(cols), "--frames", str(n), "--res", str(RES_LARGE if w * h > 100_000 else RES),
                    "--orig-w", str(w), "--orig-h", str(h), "--pad", str(pad), "--offsets", str(off_file)], check=True)
    v = [s for s in scores if s is not None]
    weak = [i for i, s in enumerate(scores) if s is not None and s < MIN_IOU]
    return {"atlas": name, "iou_median": round(float(np.median(v)), 3) if v else None, "weak": weak}


def main() -> None:
    args = sys.argv[1:]
    out, recolor = OUT, None
    if args[:1] == ["--event"]:
        # Variante d'événement : atlas recolorés (section « hd » de event.json) dans le dossier
        # de l'événement, chargés par le jeu à la place des atlas normaux sur la scène de jeu.
        event_dir = ASSETS / "events" / args[1]
        spec = json.loads((event_dir / "event.json").read_text())["hd"]
        out, recolor = event_dir / "hd", spec["recolor"]
        args = args[2:] or spec["atlases"]
    out.mkdir(parents=True, exist_ok=True)
    names = args or list(ATLASES)
    report = {}
    for name in names:
        print(f"- {name}")
        report[name] = export(name, ATLASES[name], out, recolor)
        print("  ", report[name])
        if name == "title" and not recolor:
            # « Frutisnake 2 » → « Frutisnake 3 » (retouche de l'image, voir title3.py).
            subprocess.run([sys.executable, str(HERE / "title3.py")], check=True)
    done = sorted(p.stem for p in out.glob("*.json") if p.stem != "index")
    (out / "index.json").write_text(json.dumps(done), encoding="utf-8")
    print("index :", done)


if __name__ == "__main__":
    main()

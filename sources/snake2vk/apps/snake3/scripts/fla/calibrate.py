#!/usr/bin/env python3
"""
Calibre un atlas : rend le symbole du .fla à ×1 (origine au centre des cases), le compare à
l'atlas d'origine et donne le décalage d'origine et la fidélité (IoU des masques alpha),
en mode timeline et en mode images clés.

Usage : python3 calibrate.py <atlas> <symbole> [<atlas> <symbole> ...]
"""
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
FLA = ROOT / "reference" / "frutisnake3" / "source_as" / "snake3.fla"
SPRITES = ROOT / "apps" / "snake3" / "public" / "assets" / "sprites"
WORK = ROOT / "reference" / "fla-work"
META = json.loads((ROOT / "apps" / "snake3" / "public" / "assets" / "sprites.json").read_text())
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def shot(svg: Path, png: Path, w: int, h: int) -> None:
    html = svg.with_suffix(".html")
    html.write_text(f'<html><body style="margin:0;background:transparent"><img src="{svg.name}" style="display:block"></body></html>')
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
                    f"--screenshot={png}", f"--window-size={w},{h}", "file://" + str(html)],
                   stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL, check=True)


def shift(x, y, R=None):
    R = R or max(x.shape)
    px = np.pad(x, R).astype(float); py = np.pad(y, R).astype(float)
    cc = np.fft.irfft2(np.fft.rfft2(px) * np.conj(np.fft.rfft2(py)), s=px.shape)
    k = np.unravel_index(np.argmax(cc), cc.shape)
    dy = k[0] if k[0] <= px.shape[0] // 2 else k[0] - px.shape[0]
    dx = k[1] if k[1] <= px.shape[1] // 2 else k[1] - px.shape[1]
    return int(dx), int(dy)


def iou(x, y, dx, dy):
    R = max(x.shape)
    px = np.pad(x, R); py = np.roll(np.roll(np.pad(y, R), dy, 0), dx, 1)
    u = (px | py).sum()
    return (px & py).sum() / u if u else 1.0


def calibrate(name: str, sid: int) -> dict:
    m = META[name]
    w, h, cols, n = m["w"], m["h"], m["cols"], m["frames"]
    A = np.array(Image.open(SPRITES / f"{name}.png").convert("RGBA"))
    cell = lambda M, i: M[(i // cols) * h:(i // cols) * h + h, (i % cols) * w:(i % cols) * w + w]
    env = dict(os.environ, PYTHONPATH=str(ROOT / "reference" / "fla-decoder"))
    WORK.mkdir(parents=True, exist_ok=True)
    best = None
    # Emprise réelle du symbole (toutes images) : rendu sur un grand canevas, origine au milieu.
    big = WORK / f"cal_{name}_bbox.svg"
    subprocess.run([sys.executable, str(HERE / "atlas.py"), str(FLA), str(sid), str(big), "--w", str(4 * w), "--h", str(4 * h),
                    "--cols", "1", "--ox", str(2 * w), "--oy", str(2 * h), "--frames", str(n)], env=env, capture_output=True)
    shot(big, big.with_suffix(".png"), 4 * w, 4 * h * n)
    B = np.array(Image.open(big.with_suffix(".png")).convert("RGBA"))[..., 3] > 0
    union = np.zeros((4 * h, 4 * w), bool)
    for i in range(n):
        union |= B[i * 4 * h:(i + 1) * 4 * h][:4 * h] if B.shape[0] >= (i + 1) * 4 * h else False
    ys, xs = np.nonzero(union)
    origins = [(w / 2, h / 2), (0, 0)]
    if len(xs):
        origins.append((float(2 * w - xs.min()), float(2 * h - ys.min())))
    # Origine des cases : au centre (convention du jeu), en haut à gauche (grands décors) ou
    # calée sur l'emprise du dessin (export Eternaltwin des petits symboles).
    for mode, (ox, oy) in [(md, o) for md in ("timeline", "keyframes") for o in origins]:
        svg = WORK / f"cal_{name}_{mode}_{int(ox)}.svg"; png = svg.with_suffix(".png")
        cmd = [sys.executable, str(HERE / "atlas.py"), str(FLA), str(sid), str(svg), "--w", str(w), "--h", str(h),
               "--cols", str(cols), "--ox", str(ox), "--oy", str(oy), "--frames", str(n)]
        if mode == "keyframes":
            cmd += ["--keyframes", "--skip-empty"]
        out = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if out.returncode:
            return {"atlas": name, "symbol": sid, "error": out.stderr.strip().splitlines()[-1]}
        rows = (n + cols - 1) // cols
        shot(svg, png, min(n, cols) * w, rows * h)
        G = np.array(Image.open(png).convert("RGBA"))
        shifts, scores = Counter(), []
        pairs = []
        for i in range(n):
            x = cell(A, i)[..., 3] > 100; y = cell(G, i)[..., 3] > 100 if G.shape[0] >= (i // cols + 1) * h else np.zeros_like(x)
            if not x.any() and not y.any():
                continue
            if x.any() and y.any():
                s = shift(x, y); shifts[s] += 1
            pairs.append((x, y))
        d = shifts.most_common(1)[0][0] if shifts else (0, 0)
        scores = [iou(x, y, *d) for x, y in pairs]
        res = {"atlas": name, "symbol": sid, "mode": mode, "origin": [float(ox + d[0]), float(oy + d[1])],
               "iou_median": round(float(np.median(scores)), 3) if scores else 0,
               "iou_min": round(float(np.min(scores)), 3) if scores else 0, "frames": n,
               "weak": [i for i, v in enumerate(scores) if v < 0.85][:12]}
        if best is None or res["iou_median"] > best["iou_median"]:
            best = res
    return best


if __name__ == "__main__":
    args = sys.argv[1:]
    for k in range(0, len(args), 2):
        print(json.dumps(calibrate(args[k], int(args[k + 1])), ensure_ascii=False))

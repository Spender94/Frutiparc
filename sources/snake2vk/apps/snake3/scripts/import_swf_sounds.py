#!/usr/bin/env python3
"""
Bruitages d'origine, relus dans snake3.swf.

`import_assets.py` prenait, pour chaque son, la première prise du dossier `sons/` : on ne savait
pas lesquelles étaient dans le .fla. Le SWF publié les contient (22 DefineSound, MP3) ; ce
script les identifie et les convertit en `public/assets/sounds/<nom>.m4a`.

Identification : le SWF est obfusqué (noms de liaison illisibles), mais la classe `Const`
garde ses affectations statiques dans l'ordre de Const.as. Sa table de constantes aligne donc,
dans cet ordre, des couples (nom obfusqué de la constante, nom de liaison du son). On les
relit et on les associe aux `SOUND_*` de Const.as. `SOUND_FRUIT_APPEAR` (« sound_fapp ») n'a
pas de son exporté : il était commenté dans Level.as.

Les deux boucles de musique restent celles de `import_assets.py` (fichiers .wav sans les blancs
d'encodeur du MP3, qui s'entendraient à chaque tour de boucle).

    python3 apps/snake3/scripts/import_swf_sounds.py [chemin/vers/snake3.swf]

Par défaut : reference/swf/snake3.swf (copie locale de Games/snake3/snake3.swf du site).
"""
from __future__ import annotations

import re
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SWF = ROOT / "reference" / "swf" / "snake3.swf"
CONST_AS = ROOT.parent / "WebGamesArchives-Frutiparc" / "Games" / "snake3" / "Const.as"
OUT = ROOT / "apps" / "snake3" / "public" / "assets" / "sounds"
KEEP = {"sound_menu_loop", "sound_game_loop"}


def swf_body(path: Path) -> bytes:
    raw = path.read_bytes()
    if raw[:3] == b"CWS":
        return zlib.decompress(raw[8:])
    if raw[:3] == b"FWS":
        return raw[8:]
    raise SystemExit(f"{path} : pas un SWF lisible")


def tags(b: bytes, p: int):
    while p < len(b):
        (h,) = struct.unpack_from("<H", b, p)
        p += 2
        code, length = h >> 6, h & 63
        if length == 63:
            (length,) = struct.unpack_from("<I", b, p)
            p += 4
        yield code, p, length
        p += length
        if code == 0:
            return


def read_swf(b: bytes) -> tuple[dict[str, int], dict[int, bytes]]:
    nbits = b[0] >> 3
    p = (5 + 4 * nbits + 7) // 8 + 4
    exports: dict[str, int] = {}
    sounds: dict[int, bytes] = {}
    for code, q, length in tags(b, p):
        if code == 56:  # ExportAssets
            (n,) = struct.unpack_from("<H", b, q)
            r = q + 2
            for _ in range(n):
                (cid,) = struct.unpack_from("<H", b, r)
                e = b.index(0, r + 2)
                exports[b[r + 2 : e].decode("latin1")] = cid
                r = e + 1
        elif code == 14:  # DefineSound
            cid, flags = struct.unpack_from("<HB", b, q)
            if flags >> 4 != 2:
                raise SystemExit(f"son {cid} : format {flags >> 4}, MP3 attendu")
            # id, flags, nombre d'échantillons (4), SeekSamples (2), puis les trames MP3.
            sounds[cid] = b[q + 9 : q + length]
    return exports, sounds


def const_pool(b: bytes) -> list[str]:
    i = b.find(b"__Packages.snake3.Const")
    if i < 0:
        raise SystemExit("classe snake3.Const introuvable")
    while b[i] != 0x88:  # ActionConstantPool du bloc qui suit
        i += 1
    (n,) = struct.unpack_from("<H", b, i + 3)
    p = i + 5
    pool = []
    for _ in range(n):
        e = b.index(0, p)
        pool.append(b[p:e].decode("latin1"))
        p = e + 1
    return pool


def sound_constants() -> list[str]:
    src = CONST_AS.read_text(encoding="latin1")
    return re.findall(r'public static var SOUND_\w+ = "(\w+)"', src)


def mapping(b: bytes) -> dict[str, bytes]:
    exports, sounds = read_swf(b)
    pool = const_pool(b)
    names = sound_constants()
    first = next(i for i, s in enumerate(pool) if exports.get(s) in sounds)
    out: dict[str, bytes] = {}
    for k, name in enumerate(names):
        value = pool[first + 2 * k]
        cid = exports.get(value)
        if cid is None:
            if name != "sound_fapp":
                raise SystemExit(f"{name} : pas de son exporté, l'alignement est faux")
            continue
        out[name] = sounds[cid]
    if len(out) != len(sounds):
        raise SystemExit(f"{len(out)} sons associés pour {len(sounds)} dans le SWF")
    return out


def main() -> None:
    swf = Path(sys.argv[1]) if len(sys.argv) > 1 else SWF
    found = mapping(swf_body(swf))
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, mp3 in sorted(found.items()):
            if name in KEEP:
                continue
            mp3_path = Path(tmp) / f"{name}.mp3"
            mp3_path.write_bytes(mp3)
            # Passage par un .wav à 44,1 kHz : certains sons du SWF sont à 22 kHz, débit que
            # l'encodeur AAC d'afconvert refuse à 128 kb/s.
            wav = Path(tmp) / f"{name}.wav"
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(mp3_path), "-ar", "44100", str(wav)],
                check=True,
            )
            dst = OUT / f"{name}.m4a"
            subprocess.run(
                ["afconvert", "-f", "m4af", "-d", "aac", "-b", "128000", str(wav), str(dst)],
                check=True,
            )
            print(f"{name:20} <- son du SWF ({len(mp3)} octets)")


if __name__ == "__main__":
    main()

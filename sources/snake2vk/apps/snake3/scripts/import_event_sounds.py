#!/usr/bin/env python3
"""
Prépare les sons d'un événement (ajout Frutiback) : découpe, fondus, volume, conversion AAC.

Sources : reference/sounds/<événement>/ (téléchargées depuis OpenGameArt, toutes en CC0).
Sortie : public/assets/events/<événement>/sounds/<nom>.m4a + CREDITS.md. Le jeu remplace les
sons du même nom pendant l'événement (section « sounds » de event.json).

Prérequis : ffmpeg.
Usage : python3 apps/snake3/scripts/import_event_sounds.py halloween
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]

# nom du son du jeu → fichier source, découpe [début, durée] en s, fondu de sortie (s), gain (dB).
EVENTS = {
    "halloween": {
        "sounds": {
            # Musique de partie : boucle complète, nettement sous l'originale (-10,7 LUFS) pour
            # rester une ambiance de fond.
            "sound_game_loop": {"src": "raw/16_bit/Hallow Quest_2.wav", "gain": -3},
            # Manger un fruit : craquement d'os sec (le serpent est un squelette), le même pour les
            # deux variantes ; silence de départ retiré pour tomber pile sur la bouchée.
            "sound_glurps": {"src": "_downloads/bone_crack.mp3", "trim_start": True, "cut": [0, 0.9], "fade": 0.3, "gain": -7},
            "sound_glurps_2": {"src": "_downloads/bone_crack.mp3", "trim_start": True, "cut": [0, 0.9], "fade": 0.3, "gain": -7},
            # Apparition d'un bonus : ricanement de sorcière.
            "sound_oapp": {"src": "_downloads/witch_cackle-1_0.ogg", "gain": 10},
            # Game over : rire démoniaque, ramené au niveau des autres sons.
            "sound_game_over": {"src": "_downloads/rire_demoniaque.mp3", "fade": 1.0, "gain": -10},
            # Frissons du mode Difficile (src/game/scares.ts).
            # Orage : long roulement de tonnerre sous la pluie (enregistrement réel), ou craquement sec.
            "sound_thunder": {"src": "_downloads/rain-thunder.ogg", "cut": [21.0, 12.0], "fade": 5.0, "gain": 2},
            "sound_thunder_2": {"src": "raw/sfx_100_v2/sfx100v2_thunder_01.ogg", "cut": [0.6, 4.0], "fade": 2.0, "gain": 4},
            # Nuée de chauves-souris (≈ 3 s) : cris superposés et décalés + battements d'ailes
            # accélérés (ailes plus petites), pour couvrir tout le passage de la vague.
            "sound_bats": {"src": "raw/bat/ogg/bat_02.ogg",
                           "mix": ["raw/bat/ogg/bat_01.ogg", "raw/bat/ogg/bat_03.ogg", "raw/bat/ogg/bat_01.ogg",
                                   "raw/wings_flap_large/wings_flap_large.ogg", "raw/wings_flap_large/wings_flap_large.ogg"],
                           "graph": "[1]adelay=550|550[b];[2]adelay=1100|1100[c];[3]asetrate=44100*1.15,aresample=44100,adelay=1700|1700[d];"
                                    "[4]asetrate=44100*1.7,aresample=44100,volume=-4dB[w1];"
                                    "[5]asetrate=44100*1.9,aresample=44100,volume=-6dB,adelay=1300|1300[w2];"
                                    "[0][b][c][d][w1][w2]amix=inputs=6:duration=longest:normalize=0",
                           "fade": 0.8, "gain": 4},
            # Fantôme : râle lointain.
            "sound_ghost": {"src": "raw/qubodup-GhostMoans/qubodup-GhostMoans/wav/qubodup-GhostMoan03.wav", "fade": 1.5, "gain": -5},
        },
        "credits": [
            ("Spooky Action Loop « Hallow Quest »", "Zane Little Music", "https://opengameart.org/content/spooky-action-loop-hallow-quest"),
            ("Witch Cackle", "AntumDeluge", "https://opengameart.org/content/witch-cackle"),
            ("Rain + Long Thunder", "WuxiaScrub", "https://opengameart.org/content/rain-long-thunder"),
            ("100 CC0 SFX #2 (tonnerre)", "rubberduck", "https://opengameart.org/content/100-cc0-sfx-2"),
            ("Bat Screeches", "AntumDeluge", "https://opengameart.org/content/bat-screeches"),
            ("Large Wings Flap", "AntumDeluge", "https://opengameart.org/content/large-wings-flap"),
            ("Ghost Monster Voice Moaning & Growling", "qubodup", "https://opengameart.org/content/ghost-monster-voice-moaning-growling"),
        ],
    },
}


def duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout)


def convert(src_dir: Path, dst: Path, cfg: dict) -> None:
    """Chaîne : [mélange] → [silence de départ retiré] → [découpe] → fondus → volume → limiteur."""
    src = src_dir / cfg["src"]
    filters = []
    if "graph" in cfg:
        filters.append(cfg["graph"])
    if cfg.get("trim_start"):
        filters.append("silenceremove=start_periods=1:start_threshold=-40dB")
    if "cut" in cfg:
        filters.append(f"atrim={cfg['cut'][0]}:{cfg['cut'][0] + cfg['cut'][1]},asetpts=PTS-STARTPTS")
    if "fade" in cfg:
        length = cfg["cut"][1] if "cut" in cfg else duration(src)
        filters += ["afade=t=in:d=0.02", f"afade=t=out:st={max(0, length - cfg['fade']):.2f}:d={cfg['fade']}"]
    filters += [f"volume={cfg.get('gain', 0)}dB", "alimiter=limit=0.95"]
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(src)]
    for extra in cfg.get("mix", []):
        cmd += ["-i", str(src_dir / extra)]
    cmd += ["-filter_complex", ",".join(filters), "-vn", "-ar", "44100", "-c:a", "aac", "-b:a", "128k", str(dst)]
    subprocess.run(cmd, check=True)


def main(event: str) -> None:
    spec = EVENTS[event]
    src_dir = ROOT / "reference" / "sounds" / event
    out = ROOT / "apps" / "snake3" / "public" / "assets" / "events" / event / "sounds"
    out.mkdir(parents=True, exist_ok=True)
    for name, cfg in spec["sounds"].items():
        convert(src_dir, out / f"{name}.m4a", cfg)
        print("ok", name)
    lines = ["# Sons de l'événement", "", "Tous sous licence CC0 (domaine public), via OpenGameArt.", ""]
    lines += [f"- {title}, {author}, {url}" for title, author, url in spec["credits"]]
    (out / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "halloween")

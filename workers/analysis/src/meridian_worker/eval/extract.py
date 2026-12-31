"""Turn labelled recordings into cases for ``meridian-eval-liveness``.

Put clips in two folders, ``real/`` (filmed live) and ``screen/`` (filmed off a
screen), then run:

    meridian-extract-features --clips path/to/clips --out cases.jsonl
    meridian-eval-liveness --cases cases.jsonl

A clip may have a sensor log beside it with the same name and ``.json``
(the phone app's format, ``{"motion": [[{"t", "r"}, ...]]}``); with one, the
case also gets the motion series. Only the motion samples are read.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from ..media_features import decode_video, gyro_series, motion_pair, screen_profile

VIDEO_SUFFIXES = (".webm", ".mp4", ".mov", ".mkv")


def case_for(clip: Path, label: str) -> dict[str, object] | None:
    video = decode_video(clip.read_bytes())
    if video is None:
        return None
    case: dict[str, object] = {"id": f"{label}/{clip.name}", "label": label}
    profile = screen_profile(video)
    if profile is not None:
        case["luminanceProfile"] = list(profile)
    log = clip.with_suffix(".json")
    if log.exists():
        gyro = gyro_series(log.read_bytes())
        pair = motion_pair(video, gyro) if gyro is not None else None
        if pair is not None:
            case["motionEnergy"] = list(pair.motion_energy)
            case["gyroMagnitude"] = list(pair.gyro_magnitude)
    return case


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Turn labelled recordings into liveness cases.")
    parser.add_argument("--clips", type=Path, required=True, help="folder with real/ and screen/")
    parser.add_argument("--out", type=Path, required=True, help="JSONL file to write")
    args = parser.parse_args(argv)

    written = 0
    skipped: list[str] = []
    with args.out.open("w", encoding="utf-8", newline="\n") as out:
        for label in ("real", "screen"):
            folder = args.clips / label
            if not folder.is_dir():
                continue
            for clip in sorted(folder.iterdir()):
                if clip.suffix.lower() not in VIDEO_SUFFIXES:
                    continue
                case = case_for(clip, label)
                if case is None:
                    skipped.append(f"{label}/{clip.name}")
                    continue
                out.write(json.dumps(case) + "\n")
                written += 1
    print(f"{written} cases written to {args.out}")
    for name in skipped:
        print(f"skipped (couldn't decode): {name}", file=sys.stderr)
    return 0 if written else 1


if __name__ == "__main__":
    raise SystemExit(main())

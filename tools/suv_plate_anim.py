"""Derive the form translations while preserving the animation template's timing and rotations."""

import json
from pathlib import Path

import suv_plate_dims as plate

TEMPLATE = Path(__file__).resolve().parent / "templates/suv.anim.json"


def animation():
    # Rebuild translations from construction lengths on every run, avoiding cumulative scaling.
    doc = json.loads(TEMPLATE.read_text())
    for name, clip in doc["animations"].items():
        for member, channels in clip.get("bones", {}).items():
            if "position" not in channels:
                continue
            side = 1 if member.endswith("l") else -1
            folded = "wheels_" in name
            offset = ([side * plate.FOLD_OUT, -plate.FOLD_DROP, 0] if folded
                      else [side * plate.SUB_OUT, 0, plate.SUB_AFT])
            position = channels["position"]
            if isinstance(position, list):
                channels["position"] = offset
            else:
                frames = {t: offset if any(v) else [0, 0, 0] for t, v in position.items()}
                if folded and member.startswith("wheel_"):
                    mid = plate.FOLD_MID_TIME
                    time = mid if name.endswith("wheels_deploy") else clip["animation_length"] - mid
                    frames[str(time)] = [side * plate.FOLD_MID_OUT, -plate.FOLD_DROP * mid, 0]
                    frames = dict(sorted(frames.items(), key=lambda item: float(item[0])))
                channels["position"] = frames
    return doc


def sync_animation(out, path):
    out.fixture_json(path, animation())

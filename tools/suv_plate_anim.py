"""Derive the form translations without changing the shared template's timing or rotations."""

import json
from pathlib import Path

import suv_plate_dims as plate

TEMPLATE = Path(__file__).resolve().parent / "templates/suv.anim.json"


def animation(dims=plate, scaled=list):
    # Rebuild translations from construction lengths on every run, avoiding cumulative scaling.
    doc = json.loads(TEMPLATE.read_text())
    for name, clip in doc["animations"].items():
        for member, channels in clip.get("bones", {}).items():
            if "position" not in channels:
                continue
            side = 1 if member.endswith("l") else -1
            folded = "wheels_" in name
            offset = scaled([side * (dims.FOLD_OUT if folded else dims.SUB_OUT),
                             -dims.FOLD_DROP if folded else 0, 0 if folded else dims.SUB_AFT])
            position = channels["position"]
            if isinstance(position, list):
                channels["position"] = offset
            else:
                channels["position"] = {t: offset if any(v) else [0, 0, 0]
                                        for t, v in position.items()}
    return doc


def sync_animation(out, path):
    doc = animation()
    # Test and release packs coexist on the dev server. Bedrock resolves
    # animation identifiers globally, so the probe needs its own namespace.
    doc["animations"] = {name.replace("yasu_ride.suv.", "yasu_ride_test.suv_plate."): clip
                         for name, clip in doc["animations"].items()}
    out.fixture_json(path, doc)

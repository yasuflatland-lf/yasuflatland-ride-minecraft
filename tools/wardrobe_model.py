"""Vanilla player armor bones and shared primitives for wearable geometry."""

from collections.abc import Callable

Face = Callable[[str], dict]

BONES = {
    "waist": (None, [0, 12, 0]),
    "body": ("waist", [0, 24, 0]),
    "head": ("body", [0, 24, 0]),
    "rightArm": ("body", [-5, 22, 0]),
    "leftArm": ("body", [5, 22, 0]),
    "rightLeg": ("body", [-1.9, 12, 0]),
    "leftLeg": ("body", [1.9, 12, 0]),
}

FACE_SHADES = {
    "north": "base", "south": "base", "east": "dark",
    "west": "dark", "up": "light", "down": "dark",
}

# Openings leave the face visible below the fringe, at the temples, and at the chin.
WIG_SHELL_PATTERNS = {
    ("head", 0, "north"): ("bbbbbbbb", "bbbbbbbb", "bb......", *("........",) * 5),
    ("head", 0, "east"): (*("dddddddd",) * 3, *("ddddd...",) * 5),
    ("head", 0, "west"): (*("dddddddd",) * 3, *("...ddddd",) * 5),
    # The underside reads bottom-to-top in box UVs and top-to-bottom in per-face UVs.
    ("head", 0, "down"): (*("dddddddd",) * 3, *("........",) * 5),
    ("head", 0, "south"): ("bbbbbbbb", "blbblbbl", *("blbblbbl",) * 6),
}


def bone(name: str, *cubes: dict) -> dict:
    parent, pivot = BONES[name]
    result = {"name": name, "pivot": pivot.copy()}
    if parent:
        result["parent"] = parent
    if cubes:
        result["cubes"] = list(cubes)
    return result


def cube(face: Face, origin: list, size: list, *, inflate: float = 0) -> dict:
    result = {"origin": origin, "size": size, "uv": {
        side: face(shade) for side, shade in FACE_SHADES.items()
    }}
    if inflate:
        result["inflate"] = inflate
    return result


def wig(face: Face, *extra: dict) -> list[dict]:
    shell = cube(face, [-4, 24, -4], [8, 8, 8], inflate=0.75)
    return [bone("waist"), bone("body"), bone("head", shell, *extra)]


def legs(face: Face, height: int, *, inflate: float) -> list[dict]:
    # Standalone models must declare the full parent chain, even for cubeless bones.
    return [
        bone("waist"),
        bone("body"),
        bone("rightLeg", cube(face, [-3.9, 0, -2], [4, height, 4], inflate=inflate)),
        bone("leftLeg", cube(face, [-0.1, 0, -2], [4, height, 4], inflate=inflate)),
    ]

"""T-shirt geometry and inventory icon."""

from wardrobe_model import Face, bone, cube

INFLATE = 0.35
SHADE_OVERRIDES = {"l": "64AAE7", "d": "2267A5", "o": "2267A5"}

FACE_PATTERNS = {
    ("body", 0, "north"): ("bbddddbb", "bbbddbbb", *("bbbbbbbb",) * 10),
}


def bones(face: Face) -> list[dict]:
    return [
        bone("waist"),
        bone("body", cube(face, [-4, 12, -2], [8, 12, 4], inflate=INFLATE)),
        bone("rightArm", cube(face, [-8, 20, -2], [4, 4, 4], inflate=INFLATE)),
        bone("leftArm", cube(face, [4, 20, -2], [4, 4, 4], inflate=INFLATE)),
    ]


def icon() -> list[str]:
    return [
        "................",
        "................",
        "....ooo..ooo....",
        "...ollooooolo...",
        "..ollbbddbbllo..",
        ".ollbbbbbbbbllo.",
        ".olbbbbbbbbbddo.",
        "..oobbbbbbbdoo..",
        "....obbbbbbo....",
        "....olbbbbdo....",
        "....olbbbbdo....",
        "....olbbbbdo....",
        "....obbbbbdo....",
        "....oddddddo....",
        "....oooooooo....",
        "................",
    ]

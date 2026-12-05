"""Shorts geometry and inventory icon."""

from wardrobe_model import Face, bone, cube

INFLATE = 0.3


def bones(face: Face) -> list[dict]:
    waistband = cube(lambda _: face("dark"), [-4, 12, -2], [8, 1.5, 4], inflate=0.32)
    return [
        bone("root"),
        bone("waist"),
        bone("body", waistband),
        bone("rightLeg", cube(face, [-3.9, 7, -2], [4, 5, 4], inflate=INFLATE)),
        bone("leftLeg", cube(face, [-0.1, 7, -2], [4, 5, 4], inflate=INFLATE)),
    ]


def icon() -> list[str]:
    return [
        "................",
        "................",
        "...oooooooooo...",
        "...oddddddddo...",
        "...olbbbbbbdo...",
        "...obdbbdbbdo...",
        "...olbbdbbbdo...",
        "...olbbodbbdo...",
        "...olbboobddo...",
        "...obbdo.obdo...",
        "...odddo.oddo...",
        "...ooooo.oooo...",
        "................",
        "................",
        "................",
        "................",
    ]

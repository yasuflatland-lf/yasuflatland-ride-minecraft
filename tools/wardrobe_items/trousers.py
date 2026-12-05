"""Trousers geometry and inventory icon."""

from wardrobe_model import FACE_SHADES, Face, bone, cube

LEG_Y = 0
LEG_HEIGHT = 12
LEG_WIDTH = 4
LEG_DEPTH = 4
LEG_X = (-3.9, -0.1)
LEG_Z = -2
LEG_INFLATE = 0.3
WAISTBAND_ORIGIN = [-4, 12, -2]
WAISTBAND_SIZE = [8, 1.5, 4]
WAISTBAND_INFLATE = 0.32


def bones(face: Face) -> list[dict]:
    waistband = cube(face, WAISTBAND_ORIGIN.copy(), WAISTBAND_SIZE.copy(),
                     inflate=WAISTBAND_INFLATE)
    waistband["uv"] = {side: face("dark") for side in FACE_SHADES}
    return [
        bone("root"),
        bone("waist"),
        bone("body", waistband),
        *(bone(name, cube(face, [x, LEG_Y, LEG_Z],
                          [LEG_WIDTH, LEG_HEIGHT, LEG_DEPTH], inflate=LEG_INFLATE))
          for name, x in zip(("rightLeg", "leftLeg"), LEG_X)),
    ]


def icon() -> list[str]:
    return [
        "................",
        "...oooooooooo...",
        "...oddddddddo...",
        "...olbbbbbbdo...",
        "...olbbbdbbdo...",
        "...olbbddbbdo...",
        "...olbbodbbdo...",
        "...olbboobddo...",
        "...olbbo.obdo...",
        "...olbbo.obdo...",
        "...olbbo.obdo...",
        "...obbdo.obdo...",
        "...obbdo.oddo...",
        "...odddo.oddo...",
        "...ooooo.oooo...",
        "................",
    ]

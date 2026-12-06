"""Boots geometry and inventory icon."""

from wardrobe_model import Face, bone, cube


def bones(face: Face) -> list[dict]:
    result = [bone("waist"), bone("body")]
    for name, x in (("rightLeg", -3.9), ("leftLeg", -0.1)):
        upper = cube(face, [x, 1, -2], [4, 5, 4], inflate=0.45)
        # Match the inflated upper's footprint and omit the two faces at the join.
        sole = cube(lambda _: face("dark"), [x - 0.45, -0.45, -2.45], [4.9, 1, 4.9])
        del upper["uv"]["down"]
        del sole["uv"]["up"]
        result.append(bone(name, sole, upper))
    return result


def icon() -> list[str]:
    return [
        "................",
        "..ooooooo.......",
        "..olllbdo.......",
        "..obbbddo.......",
        "..olbbbdo.......",
        "..olbbbdo.......",
        "..olbbbdo.......",
        "..obbbbdo.......",
        "..obbbbboo......",
        "..obbbbbbboo....",
        "..obbbbbbbbboo..",
        "..obbbbbbbbbbbo.",
        "..odddddddddddo.",
        "..ooooooooooooo.",
        "................",
        "................",
    ]

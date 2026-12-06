"""Sneakers geometry and inventory icon."""

from wardrobe_model import Face, bone, cube

FACE_PATTERNS = {
    (leg, 1, side): ("bbbb", "dddd")
    for leg in ("rightLeg", "leftLeg") for side in ("east", "west")
}


def bones(face: Face) -> list[dict]:
    result = [bone("waist"), bone("body")]
    for name, x in (("rightLeg", -3.9), ("leftLeg", -0.1)):
        upper = cube(face, [x, 1, -2], [4, 2, 4], inflate=0.45)
        # Match the inflated upper's footprint and omit the two faces at the join.
        sole = cube(lambda _: face("light"), [x - 0.45, -0.45, -2.45], [4.9, 1, 4.9])
        del upper["uv"]["down"]
        del sole["uv"]["up"]
        result.append(bone(name, sole, upper))
    return result


def icon() -> list[str]:
    return [
        "................",
        "................",
        "................",
        "................",
        "................",
        "......ooo.......",
        "..oo..olbo......",
        "..oboollbbo.....",
        "..olbbbllbbo....",
        "..obdddblbbboo..",
        "..obbbddddbbbbo.",
        "..obbbbbbbbddbo.",
        "..olllllllllllo.",
        "..ooooooooooooo.",
        "................",
        "................",
    ]

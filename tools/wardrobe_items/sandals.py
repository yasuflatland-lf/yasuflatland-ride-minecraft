"""Sandals geometry and inventory icon."""

from wardrobe_model import Face, bone, cube


def bones(face: Face) -> list[dict]:
    bones = [bone("root")]
    for name, x in (("rightLeg", -3.9), ("leftLeg", -0.1)):
        # Inflation adds 0.8 pixels to the sole height and clears the trouser cuff.
        sole = cube(face, [x, 0, -2], [4, 0.2, 4], inflate=0.4)
        straps = []
        for z in (-1.5, 0.5):
            strap = cube(face, [x - 0.4, 0.6, z], [4.8, 1, 1])
            del strap["uv"]["down"]
            straps.append(strap)
        bones.append(bone(name, sole, *straps))
    return bones


def icon() -> list[str]:
    return [
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "....ooo...oo....",
        "....olbo..olbo..",
        "....obbo..obbo..",
        "....odbo..odbo..",
        ".ooolbbloolbbloo",
        ".olbbbbbbbbbbblo",
        ".oddddddddddddo.",
        "..oooooooooooo..",
        "................",
        "................",
    ]

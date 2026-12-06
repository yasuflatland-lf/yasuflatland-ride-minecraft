"""Twin-tail wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, cube, wig

FACE_PATTERNS = WIG_SHELL_PATTERNS


def bones(face: Face) -> list[dict]:
    parts = []
    for side in (-1, 1):
        root = [side * 5.25, 28.5, 3.75]
        tie = cube(lambda _shade: face("dark"), [n - 0.75 for n in root], [1.5, 1.5, 1.5])
        tail = cube(face, [root[0] + side * 1.25 - 1.5, root[1] - 10, root[2] - 1.5], [3, 10, 3])
        tail.update(pivot=root, rotation=[0, 0, -side * 12])
        parts.extend((tie, tail))
    return wig(face, *parts)


def icon() -> list[str]:
    return [
        "................",
        "......oooo......",
        "....oolllboo....",
        "...olllbbdbbo...",
        "..odobbbblbodo..",
        ".odobloooolbodo.",
        ".olboob..dooblo.",
        ".olbo.o..o.oblo.",
        "olbdo......odblo",
        "olbdo......odblo",
        "olbdo......odblo",
        "obdo........odbo",
        "obdo........odbo",
        "obo..........obo",
        "oo............oo",
        "................",
    ]

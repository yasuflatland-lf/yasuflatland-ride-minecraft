"""Twin-tail wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, cube, wig

FACE_PATTERNS = WIG_SHELL_PATTERNS


def bones(face: Face) -> list[dict]:
    parts = []
    for side in (-1, 1):
        root_x = side * 5.25
        tie = cube(lambda _shade: face("dark"), [root_x - 0.75, 27.75, 3], [1.5, 1.5, 1.5])
        tail = cube(face, [side * 6.5 - 1.5, 18.5, 2.25], [3, 10, 3])
        tail.update(pivot=[root_x, 28.5, 3.75], rotation=[0, 0, -side * 12])
        parts.extend((tie, tail))
    return wig(face, *parts)


def icon() -> list[str]:
    return [
        "................",
        "......oooo......",
        "....oolllboo....",
        "...olllbbdbbo...",
        "..odobbbbblbodo.",
        ".odoblooddbbodo.",
        ".olboob..dbooblo",
        ".olbo.o..oo.oblo",
        "olbdo......odbbo",
        "olbdo......odblo",
        "olbdo......odblo",
        "obdo........odbo",
        "obdo........odbo",
        "obo..........obo",
        "oo............oo",
        "................",
    ]

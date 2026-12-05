"""Ponytail wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, cube, wig

FACE_PATTERNS = WIG_SHELL_PATTERNS


def bones(face: Face) -> list[dict]:
    root = [0, 29.25, 5.875]
    tie = cube(lambda _shade: face("dark"), [n - 1 for n in root], [2, 2, 2])
    tail = cube(face, [-1.5, root[1] - 9, 5], [3, 9, 3])
    tail.update(pivot=root, rotation=[20, 0, 0])
    return wig(face, tie, tail)


def icon() -> list[str]:
    return [
        "................",
        "....oooooo......",
        "...ollllbbo.....",
        "..ollbbblbbo....",
        "..olbbbbbdbodo..",
        "..oblooodbbodbo.",
        "..obo...obbooblo",
        "...oo....oo.olbo",
        "............olbo",
        "............obbo",
        "...........olbdo",
        "...........obdo.",
        "..........obdo..",
        ".........obdo...",
        ".........ooo....",
        "................",
    ]

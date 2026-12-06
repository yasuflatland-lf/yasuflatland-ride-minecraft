"""Long-hair wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, cube, wig

SHADE_OVERRIDES = {"l": "6F4930", "d": "331E13", "o": "331E13"}

FACE_PATTERNS = {
    **WIG_SHELL_PATTERNS,
    ("head", 1, "west"): ("dd", *("dl",) * 11, *("dd",) * 3),
    ("head", 1, "south"): (
        "bbbbbbbb", *("bblbblbb",) * 12, *("bblbbbbb",) * 2,
    ),
}


def bones(face: Face) -> list[dict]:
    return wig(face, cube(face, [-4, 17, 4.8], [8, 15, 2]))


def icon() -> list[str]:
    return [
        "................",
        ".....oooooo.....",
        "....ollllbbo....",
        "...ollbllbbbo...",
        "...olbooooblo...",
        "..olbo....oblo..",
        "..olbo....olbo..",
        "..oblo....olbo..",
        "..oblo....oblo..",
        "..oblo....oblo..",
        "..oblo....oblo..",
        "..oblo....oblo..",
        "..olboo..ooblo..",
        "...oobo..oboo...",
        ".....oo..oo.....",
        "................",
    ]

"""Twin-tail wig geometry and inventory icon."""

from wardrobe_model import Face, WIG_SHELL_PATTERNS, wig

FACE_PATTERNS = WIG_SHELL_PATTERNS


def bones(face: Face) -> list[dict]:
    return wig(face)


def icon() -> list[str]:
    return [
        "................",
        ".....oooooo.....",
        "....ollllboo....",
        "...ollbbbbbbo...",
        "..oolboooobloo..",
        ".oloob....boolo.",
        ".olbo......oblo.",
        ".olbo......obbo.",
        ".olbo......obdo.",
        ".obdo......obdo.",
        ".obdo......oddo.",
        "..odo......odo..",
        "..odo......odo..",
        "...oo......oo...",
        "................",
        "................",
    ]

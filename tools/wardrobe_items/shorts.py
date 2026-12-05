"""Shorts geometry and inventory icon."""

from wardrobe_model import Face, legs


def bones(face: Face) -> list[dict]:
    return legs(face, 12, inflate=0.35)


def icon() -> list[str]:
    return [
        "................",
        "................",
        "...oooooooooo...",
        "...olllllbbdo...",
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

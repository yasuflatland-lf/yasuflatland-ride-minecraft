"""Shared document and UV conventions for entity geometry generators."""
from collections.abc import Sequence


def rounded(value, decimals: int = 3):
    """Drop floating-point noise and normalize negative zero before writing."""
    if isinstance(value, float):
        value = round(value, decimals) + 0.0
        return int(value) if value.is_integer() else value
    if isinstance(value, list):
        return [rounded(v, decimals) for v in value]
    if isinstance(value, dict):
        return {k: rounded(v, decimals) for k, v in value.items()}
    return value


def geometry_doc(identifier: str, *, texture_width: int, texture_height: int, bones: list[dict],
                 visible_bounds_width: float = 2, visible_bounds_height: float = 2,
                 visible_bounds_offset: tuple[float, float, float] = (0, 0.5, 0)) -> dict:
    """A format 1.12.0 minecraft:geometry document, passed through rounded()."""
    return rounded({
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": identifier,
                "texture_width": texture_width,
                "texture_height": texture_height,
                "visible_bounds_width": visible_bounds_width,
                "visible_bounds_height": visible_bounds_height,
                "visible_bounds_offset": list(visible_bounds_offset),
            },
            "bones": bones,
        }],
    })


def swatch_face(slots: Sequence[str], swatch: int, color: str) -> dict:
    """UV of color's swatch in a grid of swatch-sized squares, swatch columns wide."""
    i = slots.index(color)
    return {"uv": [swatch * (i % swatch), swatch * (i // swatch)], "uv_size": [swatch, swatch]}

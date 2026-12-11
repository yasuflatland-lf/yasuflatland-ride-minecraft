"""Metalness, emissivity and roughness values for texture maps."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Mer:
    metalness: int
    emissive: int
    roughness: int

    def __post_init__(self):
        if any(not isinstance(value, int) or not 0 <= value <= 255
               for value in (self.metalness, self.emissive, self.roughness)):
            raise ValueError("MER channels must be integers between 0 and 255")

    def rgba(self):
        return (self.metalness, self.emissive, self.roughness, 255)


MER_OFF = Mer(0, 0, 255)
MER_LIT = Mer(0, 255, 255)
DIELECTRIC_PAINT = Mer(0, 0, 90)


def mer_painter(lookup, default=MER_OFF):
    def pixel(x, y):
        value = lookup(x, y)
        return (default if value is None else value).rgba()
    return pixel


def layout_mask(layout, region_name, local_mask):
    """Translate a bounded region-local mask into atlas coordinates."""
    region = next(r for r in layout.regions if r.name == region_name)
    ox, oy = layout.origin(region_name)

    def mask(x, y):
        u, v = x - ox, y - oy
        return 0 <= u < region.width and 0 <= v < region.height and local_mask(u, v)

    return mask

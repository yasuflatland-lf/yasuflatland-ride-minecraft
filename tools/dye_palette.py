"""Blue measured on iPad at about 3C44AA times the texel; the other 15 are vanilla values."""

from typing import NamedTuple


class Dye(NamedTuple):
    name: str
    index: int
    rgb: tuple[int, int, int]


DYES: tuple[Dye, ...] = (
    Dye("white", 0, (0xF9, 0xFF, 0xFE)),
    Dye("orange", 1, (0xF9, 0x80, 0x1D)),
    Dye("magenta", 2, (0xC7, 0x4E, 0xBD)),
    Dye("light_blue", 3, (0x3A, 0xB3, 0xDA)),
    Dye("yellow", 4, (0xFE, 0xD8, 0x3D)),
    Dye("lime", 5, (0x80, 0xC7, 0x1F)),
    Dye("pink", 6, (0xF3, 0x8B, 0xAA)),
    Dye("gray", 7, (0x47, 0x4F, 0x52)),
    Dye("light_gray", 8, (0x9D, 0x9D, 0x97)),
    Dye("cyan", 9, (0x16, 0x9C, 0x9C)),
    Dye("purple", 10, (0x89, 0x32, 0xB8)),
    Dye("blue", 11, (0x3C, 0x44, 0xAA)),
    Dye("brown", 12, (0x83, 0x54, 0x32)),
    Dye("green", 13, (0x5E, 0x7C, 0x16)),
    Dye("red", 14, (0xB0, 0x2E, 0x26)),
    Dye("black", 15, (0x1D, 0x1D, 0x21)),
)

_BY_NAME = {entry.name: entry for entry in DYES}


def dye(name: str) -> Dye:
    return _BY_NAME[name]


def multiply(a: tuple[int, int, int], b: tuple[int, int, int]) -> tuple[int, int, int]:
    return tuple(round(c * d / 255) for c, d in zip(a, b))


def tint(rgb: tuple[int, int, int], dye: Dye) -> tuple[int, int, int]:
    return multiply(rgb, dye.rgb)

"""Blue measured on iPad at about 3C44AA times the texel; the other 15 are vanilla values."""

from typing import NamedTuple

from rgb import Rgb, rgb


class Dye(NamedTuple):
    name: str
    index: int
    rgb: Rgb


DYES: tuple[Dye, ...] = (
    Dye("white", 0, rgb(0xF9, 0xFF, 0xFE)),
    Dye("orange", 1, rgb(0xF9, 0x80, 0x1D)),
    Dye("magenta", 2, rgb(0xC7, 0x4E, 0xBD)),
    Dye("light_blue", 3, rgb(0x3A, 0xB3, 0xDA)),
    Dye("yellow", 4, rgb(0xFE, 0xD8, 0x3D)),
    Dye("lime", 5, rgb(0x80, 0xC7, 0x1F)),
    Dye("pink", 6, rgb(0xF3, 0x8B, 0xAA)),
    Dye("gray", 7, rgb(0x47, 0x4F, 0x52)),
    Dye("light_gray", 8, rgb(0x9D, 0x9D, 0x97)),
    Dye("cyan", 9, rgb(0x16, 0x9C, 0x9C)),
    Dye("purple", 10, rgb(0x89, 0x32, 0xB8)),
    Dye("blue", 11, rgb(0x3C, 0x44, 0xAA)),
    Dye("brown", 12, rgb(0x83, 0x54, 0x32)),
    Dye("green", 13, rgb(0x5E, 0x7C, 0x16)),
    Dye("red", 14, rgb(0xB0, 0x2E, 0x26)),
    Dye("black", 15, rgb(0x1D, 0x1D, 0x21)),
)

_BY_NAME = {entry.name: entry for entry in DYES}


def dye(name: str) -> Dye:
    return _BY_NAME[name]


def multiply(a: tuple[int, int, int], b: tuple[int, int, int]) -> Rgb:
    return rgb(*(round(c * d / 255) for c, d in zip(a, b)))


def tint(rgb: tuple[int, int, int], dye: Dye) -> Rgb:
    return multiply(rgb, dye.rgb)

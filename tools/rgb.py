"""Tuple-compatible colours with checked channel constructors."""

from typing import NamedTuple


class Rgb(NamedTuple):
    r: int
    g: int
    b: int


class Rgba(NamedTuple):
    r: int
    g: int
    b: int
    a: int


def _validate(*channels: int) -> None:
    if any(not isinstance(c, int) or isinstance(c, bool) or not 0 <= c <= 255 for c in channels):
        raise ValueError("Colour channels must be integers between 0 and 255")


def rgb(r: int, g: int, b: int) -> Rgb:
    _validate(r, g, b)
    return Rgb(r, g, b)


def rgba(r: int, g: int, b: int, a: int = 255) -> Rgba:
    _validate(r, g, b, a)
    return Rgba(r, g, b, a)

"""MaxRects placement in texels, without rotation."""

from enum import IntEnum
from typing import NamedTuple


class Size(NamedTuple):
    """Texel dimensions including the trailing gutter."""

    w: int
    h: int


class Rect(NamedTuple):
    x: int
    y: int
    w: int
    h: int

    def overlaps(self, other: "Rect") -> bool:
        x, y, w, h = self
        xx, yy, ww, hh = other
        return x < xx + ww and xx < x + w and y < yy + hh and yy < y + h

    def contains(self, other: "Rect") -> bool:
        x, y, w, h = self
        xx, yy, ww, hh = other
        return x <= xx and y <= yy and xx + ww <= x + w and yy + hh <= y + h


class ScoreMode(IntEnum):
    BEST_SHORT_SIDE = 0
    BOTTOM_LEFT = 1


class FreeSpace:
    def __init__(self, width: int, height: int):
        self._rects = [Rect(0, 0, width, height)]

    def best_fit(self, size: Size, mode: ScoreMode) -> Rect | None:
        w, h = size
        best = None
        short_side = mode == ScoreMode.BEST_SHORT_SIDE
        for x, y, fw, fh in self._rects:
            if w <= fw and h <= fh:
                score = ((min(fw - w, fh - h), max(fw - w, fh - h), y, x)
                         if short_side else (y + h, x, fw * fh - w * h))
                candidate = (score, x, y)
                if best is None or candidate < best:
                    best = candidate
        if best is None:
            return None
        _, x, y = best
        return Rect(x, y, w, h)

    def place(self, rect: Rect) -> None:
        x, y, w, h = rect
        right, bottom = x + w, y + h
        survivors = []
        pieces = []
        for free in self._rects:
            a, b, c, d = free
            # Inlined Rect.overlaps: this loop dominates the build time.
            if not (a < right and x < a + c and b < bottom and y < b + d):
                survivors.append(free)
                continue
            if a < x:
                pieces.append(Rect(a, b, x - a, d))
            if right < a + c:
                pieces.append(Rect(right, b, a + c - right, d))
            if b < y:
                pieces.append(Rect(a, b, c, y - b))
            if bottom < b + d:
                pieces.append(Rect(a, bottom, c, b + d - bottom))
        # The old list is maximal, so no survivor contains another. Each new piece
        # is a subset of an old rectangle that overlapped the placement, whereas
        # survivors are disjoint from it. If a piece contained a survivor, its
        # distinct parent would have contained that survivor in the old list,
        # contradicting maximality. Only new pieces need containment checks
        # against the survivors and the other new pieces.
        candidates = survivors + pieces
        for piece in pieces:
            a, b, c, d = piece
            end_x, end_y = a + c, b + d
            for other in candidates:
                x, y, w, h = other
                if x <= a and y <= b and end_x <= x + w and end_y <= y + h and other != piece:
                    break
            else:
                survivors.append(piece)
        self._rects = sorted(set(survivors))

    def rects(self) -> list[Rect]:
        return list(self._rects)


def attempt(sizes, width, height, order, mode: ScoreMode) -> dict[int, Rect] | None:
    free = FreeSpace(width, height)
    placed = {}
    for i in order:
        rect = free.best_fit(sizes[i], mode)
        if rect is None:
            return None
        placed[i] = rect
        free.place(rect)
    return placed

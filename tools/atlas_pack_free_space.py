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
        left_pieces, right_pieces, top_pieces, bottom_pieces = [], [], [], []
        left_neighbors, right_neighbors, top_neighbors, bottom_neighbors = [], [], [], []
        for free in self._rects:
            a, b, c, d = free
            end_x, end_y = a + c, b + d
            # Inlined Rect.overlaps: this loop dominates the build time.
            if not (a < right and x < end_x and b < bottom and y < end_y):
                survivors.append(free)
                if end_x == x:
                    left_neighbors.append(free)
                if a == right:
                    right_neighbors.append(free)
                if end_y == y:
                    top_neighbors.append(free)
                if b == bottom:
                    bottom_neighbors.append(free)
                continue
            # place appends plain (x, y, w, h) tuples to the free list. Building
            # a Rect for every piece in this loop cost much of the speedup (35 s
            # versus 26 s across all requests).
            if a < x:
                left_pieces.append((a, b, x - a, d))
            if right < end_x:
                right_pieces.append((right, b, end_x - right, d))
            if b < y:
                top_pieces.append((a, b, c, y - b))
            if bottom < end_y:
                bottom_pieces.append((a, bottom, c, end_y - bottom))

        # A piece ends at a placement edge and overlaps the placement on the
        # other axis, so any free rectangle containing it ends at the same edge.
        # A piece cannot contain a survivor because its parent would already
        # have contained that survivor in the old maximal list.
        for pieces, neighbors in (
            (left_pieces, left_neighbors),
            (right_pieces, right_neighbors),
            (top_pieces, top_neighbors),
            (bottom_pieces, bottom_neighbors),
        ):
            if not pieces:
                continue
            unique = dict.fromkeys(pieces)
            neighbors.extend(unique)
            for piece in unique:
                a, b, c, d = piece
                end_x, end_y = a + c, b + d
                for other in neighbors:
                    x, y, w, h = other
                    if x <= a and y <= b and end_x <= x + w and end_y <= y + h and other != piece:
                        break
                else:
                    survivors.append(piece)
        # #1997 kept sorted(set(...)) to preserve iteration order. Order no
        # longer matters because the best_fit score key ends in the position,
        # which fully determines the returned rectangle for a given size.
        self._rects = survivors

    def rects(self) -> list[Rect]:
        return sorted(Rect(*r) for r in self._rects)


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

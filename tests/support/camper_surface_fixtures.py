"""Camper surface fixtures retained across Python worker requests."""

from collections import Counter
from copy import deepcopy
from functools import cache

from tool_loader import load_tool

k = load_tool("camper_kit")
s = load_tool("camper_surfaces")
# Preparing the layout adds materials from every camper area.
_native_regions = tuple(k.REGISTRY.regions())
_packed = k.prepare_layout()
_regions = k.REGISTRY._regions.copy()
_build_counts = Counter()


@cache
def _build(shipped):
    _build_counts[shipped] += 1
    k.REGISTRY._layout = deepcopy(_packed)
    cubes = None if shipped else s.build_surfaces(k.REGISTRY)
    return cubes, k.REGISTRY._layout


def surfaces(shipped):
    # Even independent builds record base UVs through the kit's registry.
    # Copy the layout and cubes together to preserve live face bindings.
    k.REGISTRY._regions = _regions.copy()
    cubes, layout = _build(shipped)
    native, result, k.REGISTRY._layout = deepcopy((_native_regions, cubes, layout))
    return native, result, _build_counts[shipped]

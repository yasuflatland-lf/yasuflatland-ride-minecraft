"""Collect area cubes by bone and track named assembly members."""

from collections.abc import Mapping


class AreaCubes(dict):
    assemblies: dict[str, list]

    def __init__(self, bones: Mapping[str, list] | None = None, /, **named: list):
        super().__init__({} if bones is None else bones, **named)
        self.assemblies = {}

    def add(self, bone: str, cube: dict, assembly: str | None = None) -> None:
        self.setdefault(bone, []).append(cube)
        if assembly is not None:
            self.assemblies.setdefault(assembly, []).append(cube)

    def merge(self, other: "AreaCubes") -> "AreaCubes":
        for bone, cubes in other.items():
            self.setdefault(bone, []).extend(cubes)
        for name, cubes in other.assemblies.items():
            self.assemblies.setdefault(name, []).extend(cubes)
        return self

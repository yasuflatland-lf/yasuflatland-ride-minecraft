"""Validate source cube budgets and assembly declarations for model area builders."""

from collections.abc import Mapping, Sequence
from types import ModuleType
from typing import Protocol, cast

from tool_loader import load_tool


class AreaModule(Protocol):
    """Each area declares its source cube limit and exact counts for registered assemblies."""

    ALLOCATION: int
    ASSEMBLIES: dict[str, int]


class AreaOverBudget(ValueError):
    """An area built more source cubes than its allocation allows."""


def load_areas(prefix: str, order: Sequence[str]) -> dict[str, ModuleType]:
    """Load area modules in the generator's build order."""
    return {name: load_tool(f"{prefix}{name}") for name in order}


def collect_assemblies(areas: Mapping[str, ModuleType], owner: str) -> dict[str, int]:
    """Collect exact assembly counts under names prefixed by their area and an underscore."""
    assemblies = {}
    for name, module in areas.items():
        for declaration in ("ALLOCATION", "ASSEMBLIES"):
            if not hasattr(module, declaration):
                raise ValueError(f"{owner} area {name} must declare {declaration}")
        area = cast(AreaModule, module)
        prefix = f"{name}_"
        for assembly, cubes in area.ASSEMBLIES.items():
            if assembly in assemblies:
                raise ValueError(f"Duplicate {owner} assembly {assembly!r} in area {name}")
            if not assembly.startswith(prefix):
                raise ValueError(f"{owner} assembly {assembly!r} in area {name} must start with {prefix!r}")
            assemblies[assembly] = cubes
    return assemblies


def check_allocation(
    counts: Mapping[str, int], areas: Mapping[str, ModuleType], owner: str
) -> None:
    """Check source cube counts before culling or splitting geometry into render passes."""
    for name, count in counts.items():
        area = cast(AreaModule, areas[name])
        allocation = area.ALLOCATION
        if count > allocation:
            raise AreaOverBudget(
                f"{owner} area {name} built {count} cubes, exceeding its allocation of {allocation}"
            )

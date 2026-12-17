"""Painted SUV fixtures shared by requests in one Python worker."""

from copy import deepcopy
from functools import cache
from importlib import import_module
from typing import NamedTuple

import suv_plate_export
import suv_plate_model
from plate_kit import Cube
from suv_plate_model import SuvKit, Tag


class Model(NamedTuple):
    cubes: tuple[Cube, ...]
    tags: tuple[Tag, ...]


def _model(cubes, tags) -> Model:
    if len(cubes) != len(tags):
        raise ValueError("Every cube needs exactly one tag")
    return Model(tuple(cubes), tuple(tags))


@cache
def painted_car() -> Model:
    return _model(*suv_plate_model.build_car())


def painted_component(name: str) -> Model:
    # functools.cache keys painted_component("dash") and painted_component(name="dash")
    # apart, so the cached helper always receives the name positionally.
    return _component(name)


@cache
def _component(name: str) -> Model:
    kit = SuvKit().area("interior")
    import_module(f"suv_plate_{name}").build(kit)
    return _model(kit.cubes, kit.tags)


@cache
def _export(complete: bool) -> suv_plate_export.SuvPlateBuild:
    return suv_plate_export.build(*painted_car(), "geometry.yasu_ride.suv_plate", complete=complete)


def exported_car(*, complete: bool = False) -> suv_plate_export.SuvPlateBuild:
    return deepcopy(_export(complete))

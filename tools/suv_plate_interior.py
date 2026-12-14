"""Build the SUV cabin in atlas order."""

import suv_plate_cage as cage
import suv_plate_cards as cards
import suv_plate_center as center
import suv_plate_cluster as cluster
import suv_plate_console as console
import suv_plate_dash as dash
import suv_plate_seats as seats
import suv_plate_steering as steering

ALLOCATION = 250
ASSEMBLIES = {
    **seats.ASSEMBLIES,
    **cage.ASSEMBLIES,
    **cards.ASSEMBLIES,
    **dash.ASSEMBLIES,
    **cluster.ASSEMBLIES,
    **center.ASSEMBLIES,
    **steering.ASSEMBLIES,
    **console.ASSEMBLIES,
}


def build(kit) -> None:
    for view, side in [(kit, "l"), (kit.mirrored(), "r")]:
        seats.build_side(view)
        cage.build_side(view)
        cards.build_side(view, side)
    cage.build_crossbars_and_mirror(kit)
    dash.build(kit)
    cluster.build(kit)
    center.build(kit)
    steering.build(kit)
    console.build(kit)

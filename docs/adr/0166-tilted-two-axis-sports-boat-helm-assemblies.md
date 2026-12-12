# 0166. Tilted two-axis assemblies on the sports boat helm

- Status: Proposed
- Acceptance condition: owner confirms helm clearance and display readability from the driver seat
- Superseded in part by: [0167](0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md): the one-assembly limit
- Extended by: [0171](0171-sports-boat-equipment-and-icebreaker-mode.md): helm display
- Date: 2026-10-26
- Extends: [0009](0009-vehicle-model-conventions.md): one rotation axis per cube
- Extends: [0051](0051-sports-boat.md): x rotation sign

## Context

The helm combines a tilted steering wheel, a driver-facing display and controls on sloping consoles. A single rotation axis cannot describe every part of those assemblies.

## Decision

Build the consoles, wheel, throttle, switch panel, dial and gauges in `tools/sportsboat_helm.py`. Cast the traced helm details from the drawing's fixed reference camera so changes to the rideable seat do not shift the controls. The plate exporter converts their local axes to the game frame and checks compound rotations against named assemblies (0167). The exporter uses the shared rotation decomposition, with game-frame rotation composed as `Rz(-rz) * Ry(ry) * Rx(-rx)`. The general rigid-assembly tilt and its device rotation-order check remain documented in 0167. The former wheel-only tilt, fixed tile registry and hand-positioned console strips no longer define the boat ([0264](0264-sports-boat-plate-model.md)).

Retain the 16:9 display and derive the monitor from its glass face. The fixed display measures 4.8 by 2.7 px. Its front faces the driver in seat 0. The equipment overlay follows the same position and attitude (0171).

## Consequences

The exporter and shipped-geometry tests can check orientation and assembly membership. Whether the seated driver can see the display past the wheel, identify the controls, and read the equipment overlay needs a device check.

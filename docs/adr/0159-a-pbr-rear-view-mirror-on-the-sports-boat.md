# 0159. A PBR rear-view mirror on the sports boat

- Status: Proposed
- Acceptance condition: owner decision pending on the retained PBR mirror mechanism
- Extended by: [0163](0163-a-glossy-clear-coat-sports-boat-hull.md)
- Extended by: [0234](0234-plated-camper-mirrors-and-a-simpler-camper-exterior.md): a baked gradient and PBR finish for the camper's mirrors
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md)
- Extends: [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md)

## Context

The original sports boat mirror used a baked gradient on clients without PBR. Vibrant Visuals can also reflect the environment on polished metal. The stable API provides no camera texture for a live rear view.

## Decision

For a vehicle with mirrors, isolate the mirror surfaces in a bone drawn by a dedicated, always-on pass. Hide that bone in the base pass. Bind a fixed color atlas with a sky-to-horizon gradient and a matching MER texture that confines high metalness and low roughness to the reflective area. This keeps the mirror independent of paint and lamp state.

The camper draws its plated mirrors with the baked gradient and MER from its base atlas ([0234](0234-plated-camper-mirrors-and-a-simpler-camper-exterior.md)). The sports boat no longer has a rear-view mirror, mirror bone, textures, or render controller ([0264](0264-sports-boat-plate-model.md)).

## Consequences

PBR clients can show environment reflections, while other clients show the baked gradient. Only vehicles that ship a mirror need device checks for this effect.

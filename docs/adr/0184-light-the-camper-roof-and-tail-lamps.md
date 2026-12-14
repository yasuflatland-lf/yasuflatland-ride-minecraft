# 0184. Light the camper's roof and tail lamps with the headlights

- Status: Accepted
- Extended by: [0197](0197-emit-camper-hover-particles-below-the-discs.md)
- Date: 2026-10-29
- Extends: [0020](0020-headlights.md)
- Extends: [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md)

## Context

The owner wants the camper's amber roof clearance lamps on the front roof lip (the clearance domes near each corner and the three identification lamps at the centre in the "Roof-lip lamps" block of `tools/gen_camper.py`), the four red rear roof lamps, and the two round red tail lamps on the rear hatch to glow with `yasu_ride:headlights` (#889). ADR 0147 left tail and brake lights outside its scope; this decision narrows that sentence for these camper lamps without rewriting it. These cubes currently share the `amber` and `red` palette swatches with lamps that must stay unlit, so lighting the shared swatches would light those too.

## Decision

Give these lamps their own palette swatches in `tools/camper_kit.py`, with the same RGB as `amber` and `red`. Append them at the end of the palette so no existing swatch index moves and the unlit paint atlases look the same. Add the new swatches to the camper's `LIT_SLOTS` alongside `lens` and `dome`, and put their cubes in the existing `headlights` bone so the existing `.lit` render controller and `yasu_ride:headlights` switch cover them.

The `.lit` and `.glow` controllers share `geometry.yasu_ride.camper_lit`. Copy the culled lamp and hover disc faces into this geometry while preserving the entire skeleton and visible bounds. Pack six 8 x 8 swatch cells into an 8 x 58 colour and MER pair. The five emissive swatches use alpha 0 and MER emissivity 255. The chrome ceiling rim stays opaque and non-emissive. Pack changes require a Resource Pack version bump and a server restart (0015).

The side marker lamps, rear amber turn signals (0145), oval red side marker, and dashboard lamps stay unlit and keep sharing `amber` and `red`.

## Consequences

The base geometry keeps all 10,801 cubes and the original swatch indices. Each overlay uses the shared 149-cube, 888-face geometry. Culling against the base colour map alone removes four more buried headlight faces because `entity_emissive` uses alpha 0 for glow and still draws the covering surfaces opaque. Tail lamps glow with the headlights, not with braking; there is no brake light. There is no new switch, property, script, light block, or light-reach change. Revisit this decision if a brake light or a separate marker switch is wanted.

Rendering is client side, so verification is manual: row L10 in [the manual checklist](../manual-test.md).

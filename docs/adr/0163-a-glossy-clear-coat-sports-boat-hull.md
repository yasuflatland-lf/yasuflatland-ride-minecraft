# 0163. A glossy clear-coat sports boat hull

- Status: Proposed
- Acceptance condition: owner confirms the clear coat and diffuse fallback on black, white and red
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md)
- Extends: [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md)
- Extends: [0159](0159-a-pbr-rear-view-mirror-on-the-sports-boat.md)

## Context

A glossy near-black hull should reflect its surroundings. A metallic finish takes its reflection color from the dark paint and can appear dull. A smooth dielectric finish keeps the reflection visible over dark and light paints.

## Decision

Use a dielectric clear coat on every dyeable hull region. The 16 paint choices share two color atlases, one baked black and one shaded for dye tinting. All paints in the separate paint pass ([0264](0264-sports-boat-plate-model.md)) use uniform MER `(0, 0, 16)` for zero metalness, zero emission and low roughness. The texture sets store this constant directly (0252). The old hull swatch and shared paint MER image are gone. The fixed pass has its own gloss mask, and the lit pass controls the lamps independently.

## Consequences

Without PBR the paint keeps its diffuse colors. With Vibrant Visuals the environment supplies the changing reflection as the boat pitches or turns. Inspect the clear coat on black, white and red hulls, compare it with a metallic finish on a device, and check the fixed interior materials with Vibrant Visuals on and off.

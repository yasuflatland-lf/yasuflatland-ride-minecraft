# 0150. Run the sports boat on lava

- Status: Proposed
- Acceptance condition: the owner confirms rider protection, docking, and speed by playing (#607)
- Extended by: [0171](0171-sports-boat-equipment-and-icebreaker-mode.md): water and lava buoyancy
- Date: 2026-10-26
- Supersedes in part: [0051](0051-sports-boat.md): water-only buoyancy and placement
- Supersedes in part: [0080](0080-beached-sports-boat-can-reverse.md): water-only afloat sensing
- Extends: [0063](0063-walk-on-a-stopped-sports-boat.md): docking on a liquid surface

## Context

The sports boat floats and can be placed on water, but the Nether's lava seas stop both placement and movement. Its damage sensor already prevents hull damage, while riders can still take lava and fire damage.

## Decision

- Add lava and flowing lava to the sports boat's buoyant liquids. Sense either water or lava for its afloat drive and dock hold height, using the existing water motion settings.
- Let only the sports boat place on the top lava cell from a block interaction or liquid view ray. Keep the same clearance and shore placement rules as water.
- Make the hull and its dock seats fire immune. Declare `"fire"` in the sports boat's `riderProtections`. Each tick, use `occupantsOf` to find seated boat and dock-seat players and refresh the declared protection once per player. Extinguish fire and give them 12 seconds of Fire Resistance I without particles. Refresh only a shorter, finite effect of the same level so the boat's effect stays above the HUD badge's 10-second blink window. Leave longer, infinite, or stronger effects alone. Dismounting stops refreshes and lets the effect expire naturally.

## Consequences

The boat can be launched and driven across a lava sea with protected seated riders. The dock floor still covers only air above the liquid. After leaving a seat, the boat's fire resistance can last up to 12 seconds. The `boat_lava` test passed on the dev BDS with the hull afloat and moving forward; confirm rider protection, docking, and speed by playing before accepting this decision.

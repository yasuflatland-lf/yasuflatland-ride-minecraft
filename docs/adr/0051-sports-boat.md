# 0051. Sports boat

- Status: Accepted
- Superseded in part by: [0066](0066-limit-vehicles-per-player-and-kind.md): counting boats under the world limit of 10
- Superseded in part by: [0080](0080-beached-sports-boat-can-reverse.md): a beached boat coasting to a stop, and the boat never leaving the water by itself
- Superseded in part by: [0150](0150-run-the-sports-boat-on-lava.md): water-only buoyancy and placement
- Superseded in part by: [0175](0175-keep-the-icebreaker-cut-above-the-hull-floor.md): the rule that the script never pushes the hull vertically
- Extended by: [0058](0058-refine-the-sports-boat-interior.md)
- Extended by: [0063](0063-walk-on-a-stopped-sports-boat.md)
- Extended by: [0089](0089-per-kind-control-mapping.md)
- Extended by: [0120](0120-choose-a-sports-boat-seat-by-aiming-at-it.md)
- Extended by: [0158](0158-a-slanted-pane-sports-boat-windshield.md): windshield construction
- Extended by: [0159](0159-a-pbr-rear-view-mirror-on-the-sports-boat.md)
- Extended by: [0161](0161-smooth-sports-boat-hull-planking.md): hull construction
- Extended by: [0162](0162-smooth-the-sports-boat-bows-inner-outline.md): open-bow interior
- Extended by: [0163](0163-a-glossy-clear-coat-sports-boat-hull.md)
- Extended by: [0164](0164-long-sports-boat-bimini-panels.md): bimini construction
- Extended by: [0165](0165-cylindrical-sports-boat-tower-speakers.md): tower speakers
- Extended by: [0166](0166-tilted-two-axis-sports-boat-helm-assemblies.md): x rotation sign
- Extended by: [0176](0176-move-the-sports-boat-front-seats-back.md)
- Date: 2026-10-12

## Context

The [sports boat spike](../spikes/sportsboat.md) tried a separate driven entity modelled on a 25-foot wake boat (0046, 0050). Approach A held the draft in script; approach B used `minecraft:buoyant`. A settled without bobbing and followed its target speed. B kept bobbing by about 0.17 blocks, capped near 1.02 blocks/tick even at targets of 1.12 and 1.4, and lost two thirds of its speed in a full turn. The driver chose B after trying both; its bob was not noticed.

## Decision

- Float the boat `yasu_ride:sportsboat` with approach B, as the driver chose, although B measured less steady than the script float (A): `minecraft:buoyant`, base buoyancy 1.0, gravity on, no waves, and still or flowing water and lava as liquids (0150)
- Use a 2.4-wide, 1.2-high collision box and four interaction hit boxes, each 2.4 wide and 1.4 high, centered 0.7 blocks up at z -2.55, -0.85, 0.85 and 2.55.
- Give the boat four seats at a rideable height of 0.95 blocks, with seat 0 at the helm. Store their positions in the kind profile (0176). Keep the open cockpit, 16 dye colors with black as the default, and the headlights property.
- Drive horizontally while afloat in water or lava (0150), with engine buoyancy and gravity. Allow the surfacing impulse for excessive depth (0175). On the beach the boat can coast or reverse (0080).
- Give the boat its own motion parameters: top speed 1.12 blocks/tick, acceleration 0.0225 blocks/tick per tick, reverse speed 0.2 blocks/tick, and turn rate 6 degrees/tick. Never reuse SUV constants
- Set ram reach to 3.8 blocks ahead and 1.17 to each side. Mobs take ram damage; the boat and riders do not (0006)
- Put headlights 4 to 60 blocks ahead, every 4 blocks, in two beams 3 blocks either side of the center line
- Add `yasu_ride:sportsboat_item` with a boat icon. Place it on water or lava from the clicked block or view ray, climbing to the top liquid cell when the clicked block is the bed. Allow placement on land too
- Breaking the boat drops its item. The fleet profile permits one sports boat per player (0066).
- Use the 7.56-block plate model in [0264](0264-sports-boat-plate-model.md) with an open bow, cockpit, tower and canopy, stern platform, twin jets, and two lamps fitted to the bow flanks.
- Use bones `root`, `body`, `headlights`, and `windshield`, with the front at -z and no logo or model name (0009)
- Convert build-frame rotations into Bedrock coordinates before export and check compound rotations by assembly (0167).
- In game, cube x and z rotations turn the opposite way from `rotate()` in `tools/render_preview.py`, as measured on the earlier model's tower struts, helm display and wheel parts (0058). The renderer negates both rotations in `game_turn`.

## Consequences

- A moving boat with its lights on places up to 30 light blocks per tick, against the SUV's 5
- The spike measured a speed cap near 1.02 blocks/tick before the water-drag estimate in 0053. The owner reported no problems after the fixes on iPad (#2633); handling was not reported individually, and PC and phone were not checked (0264).
- The boat cannot leave the water by itself: a flush beach and a one-block bank both stop it, so no separate beaching rule is needed
- The square collision box lets the bow overlap a shore. The four interaction boxes and rider clearance on the new hull still need in-game confirmation.

[0053](0053-estimate-buoyant-boat-water-drag.md) measures the water drag and estimates it every tick.

[0058](0058-refine-the-sports-boat-interior.md) refines the interior, helm, wheel, speakers, and top of the spike's model.

[0080](0080-beached-sports-boat-can-reverse.md) lets a beached boat reverse back into the water.

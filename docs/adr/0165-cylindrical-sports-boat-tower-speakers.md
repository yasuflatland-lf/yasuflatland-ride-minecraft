# 0165. Sports boat tower speakers

- Status: Proposed
- Acceptance condition: owner decision pending (see #1193)
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md): tower speakers
- Extends: [0164](0164-long-sports-boat-bimini-panels.md): tower and canopy layout

## Context

Round sections built from crossed squares made the earlier tower speakers look star-shaped. A segmented cylindrical housing solved that for the old pods.

## Decision

The plate model ([0264](0264-sports-boat-plate-model.md)) retains one speaker on each side of the tower below the canopy, aft of the front riders' heads. Each uses a compact gloss box. The former cylindrical tower pods, segmented rings and grilles no longer exist on the tower. The bow and cockpit side speakers belong to the seating assembly in `tools/sportsboat_seats.py`.

## Consequences

The tower speakers and side speakers can change independently. Inspect their mounting and clearance under the canopy and beside the cushions on a client.

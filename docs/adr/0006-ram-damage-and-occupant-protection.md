# 0006. Ram damage detection, and always protecting occupants

- Status: Accepted
- Superseded in part by: [0268](0268-give-seated-riders-resistance.md): reliance on the engine alone for SUV, camper and bulldozer rider damage immunity
- Extended by: [0170](0170-measure-suv-side-view-proportions.md): body probes
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): ram box
- Date: 2026-10-10

## Context

There are two requirements. Whatever the vehicle hits takes damage that scales with speed and is pushed aside. People riding in a vehicle take no damage from collisions or falls. The two conflict when the target is someone riding in another vehicle.

In the spike, every tick the script searched an area in front of the vehicle and damaged whatever it found. With a narrow area the vehicle passed through targets; with an area extended too far forward, targets were hit before contact. That riders take no damage was confirmed in game by crashing into a wall and by a 10-block fall. The code does not guarantee it, though: the vehicle's `minecraft:damage_sensor` protects only the vehicle.

## Decision

- The detection box extends from the vehicle's center in the direction of travel. Its reach is the kind profile's `body.front` when moving forward and `body.rear` when reversing, plus `SPEC.targetHalfWidth` (0.45) in either direction. The camper's rear reach starts from its ladder, 3.9 blocks from the center. Other kinds use their front body distance in both directions. The lateral limit is the effective ram half-width plus 0.45, and target heights must fall within `SPEC.ramMinDy..SPEC.ramMaxDy`. The bulldozer can report the blade's half-width per tick up to the profile's cap
- Sample the box once per tick without sweeping it between positions. The owner accepted on 2026-11-30 that targets can fall between samples at boosted speeds
- Hit only while moving forward faster than 0.15 blocks/tick (`SPEC.ramMinSpeed`), or reversing faster than the kind's `ramMinReverseSpeed`. The forward threshold is shared so that creeping (0.12, ADR 0018) and the step bump (`MOTION.stepMinSpeed`, 0.15) never ram. Reversing has neither, so each kind sets its reverse threshold at three quarters of its full reverse speed: 0.15 for the SUV, scooter and sports boat, 0.1125 for the camper and 0.075 for the bulldozer. A single 0.15 kept the camper (full reverse 0.15) and the bulldozer (0.1) from ever ramming in reverse
- On a hit, deal `round(20 × speed)` damage and knock the target in the direction of travel (horizontal `0.5 + 2.5 × speed`, upward 0.35). Do not hit the same target again within 10 ticks
- Always protect riders. Never hit the occupants of your own vehicle or of another vehicle
- Make the vehicle immune to all damage with `minecraft:damage_sensor`
- Leave rider damage immunity to the engine's behavior and catch regressions with in-game tests. If a test shows it broken, design an additional mechanism that cancels occupant damage only while riding

## Consequences

- When two vehicles collide, neither vehicle's occupants take damage
- Positions are computed on the server, so a hit can land up to one tick before it appears to on the client
- The camper can ram targets as far as 4.35 blocks behind its center, including contact with the rear ladder
- A boosted scooter can move up to 2.7 blocks in a tick with a forward ram reach of 1.64 blocks. It can pass a target that lies outside the box at both sampled positions

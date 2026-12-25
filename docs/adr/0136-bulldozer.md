# 0136. Add the bulldozer kind

- Status: Proposed
- Acceptance condition: the manual Bulldozer checks in manual-test.md pass on PC and mobile (#533, #542)
- Superseded in part by: [0138](0138-raise-and-lower-the-bulldozer-blade.md): its `stepUp: false` rule: a raised blade climbs steps
- Superseded in part by: [0155](0155-cut-under-water-and-dig-a-shaft-when-rising.md): its rule that the submarine form does not cut
- Superseded in part by: [0195](0195-cut-the-body-height-ahead-of-a-grounded-blade.md): a ground cut stops at the first air gap
- Superseded in part by: [0271](0271-hand-out-rides-and-tools-from-a-toolbox.md): Giving the Bulldozer as a second starter
- Extended by: [0138](0138-raise-and-lower-the-bulldozer-blade.md): the bulldozer kind and its bone contract
- Extended by: [0140](0140-bulldozer-sounds.md)
- Extended by: [0141](0141-put-a-bulldozer-driver-out-beside-the-left-door.md)
- Extended by: [0142](0142-place-the-bulldozer-in-the-suvs-space.md)
- Extended by: [0146](0146-wire-mesh-bulldozer-steps-and-a-camper-vent-cover.md)
- Extended by: [0147](0147-light-the-lamps-with-a-pbr-emissive-layer.md)
- Extended by: [0148](0148-smooth-bulldozer-side-bevel.md)
- Extended by: [0151](0151-enclose-the-bulldozer-blade-supports.md)
- Extended by: [0178](0178-bulldozer-build-tools-in-a-separate-namespace.md): the bulldozer kind
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): bulldozer
- Extended by: [0181](0181-a-road-paver-on-the-bulldozer.md): row rounding, shared with `bladeColumns` through `feetRow`
- Date: 2026-10-24
- Extends: [0009](0009-vehicle-model-conventions.md)
- Extends: [0020](0020-headlights.md)
- Extends: [0023](0023-starter-vehicle-on-first-join.md)
- Extends: [0025](0025-jump-on-touch-and-a-sticky-driver.md)
- Extends: [0027](0027-readme-previews-in-three-poses.md)
- Extends: [0031](0031-repaint-with-all-sixteen-dyes.md)
- Extends: [0035](0035-jump-one-block-steps-in-the-script.md)
- Extends: [0045](0045-submarine-preview.md)
- Extends: [0050](0050-vehicle-kinds-and-per-kind-profiles.md)
- Extends: [0055](0055-kind-neutral-vehicle-core.md)
- Extends: [0066](0066-limit-vehicles-per-player-and-kind.md)
- Extends: [0076](0076-per-kind-default-paint.md)
- Extends: [0089](0089-per-kind-control-mapping.md)
- Extends: [0127](0127-resend-every-synced-entity-value-after-a-failed-send.md)

## Context

The owner approved the [bulldozer spike](../spikes/bulldozer.md). The eight preparatory changes supply per-kind controls and horizontal motion, safe zero bank, seat-taken hooks, per-beam levels, integer properties, per-kind starters, [column cuts](0137-clear-block-columns-with-the-blade.md), and the model pipeline. This fourth kind consumes them without changing the SUV, sports boat, or camper. Manual PC and mobile checks remain pending in the Bulldozer section of [the checklist](../manual-test.md); accept this ADR only after they pass.

## Decision

- Implement `BulldozerDrive` on `TransformingDrive`, with its own control mapping and horizontal step supplied through `TransformingOptions` (0089). Keep every tuning value in `BULLDOZER_SPEC` or `BULLDOZER_TRANSFORMING`; the flight and water values repeat the SUV's at the owner's request and are not shared constants (0050, 0055).
- Drive at half the SUV's top speed and acceleration: 0.45 and 0.01125 blocks/tick. In water and flight, `stepMediumMotion` caps speed at 0.45. Keep the water medium's nominal 0.5 cap to match the SUV.
- A sideways stick with `|moveX| > 0.35` pivots at 3 degrees/tick, braking by 0.02 each tick toward zero without reversing. It works in every form except takeoff. Forward and back never steer. There is no creep or handbrake.
- A Jump tap on the ground hops at 0.45. It has air control on that tick and 9 more ticks, matching `stepMotion`'s counting of a step. A second tap within 8 ticks still takes off. Set `stepUp: false`: neither automatic script step-up nor the submarine rising probe applies (0035).
- **Bank.** BDS 1.26.52.3 rejects a zero-width float range with "range max is less than range min". A kind with `maxBank` 0 declares `[0, 1]` and always sends 0; `bankSink` returns 0. Kinds with positive `maxBank` keep `[-maxBank, maxBank]` unchanged.
- One driver sits at `[0, 1.4, -1.35]`. The left door opens for 40 ticks, moving by 0.1 per tick. Both seat-taken and seat-vacated hooks start or restart its timer. Five separate `SyncedValue`s send the door and each track phase/spin only when changed and resend them after a failed send. A rebuilt bulldozer (server restart, `/reload`, chunk reload) resyncs every value on construction, so its first step also resends gravity and form even though 0127 primes the restored form. The owner's contract asks a restored hovering bulldozer to reassert `gravity_off` and its form; 0127 makes those commands idempotent, so the cost is one tick of redundant writes. The SUV and camper keep 0127's priming: no restart has been shown to lose gravity, so this is not a shared-core fix. If one is, move the reassert into `TransformingDrive` for every kind under a new decision.
- Tracks run in car form only. Right travel advances by `speed - degToRad(yawDelta) * halfGauge`, left by `speed + degToRad(yawDelta) * halfGauge`. `halfGauge` is 14.3/16 blocks. Phase is positive modulo 3 of `floor(travel / (1.5/16/3))`; spin is rounded whole degrees of `travel / (6.7/16)`, positive modulo 360.
- Extend the model bone contract (0009) with `blade`, `beacon`, `track_r_0..2`, `track_l_0..2`, `idler_front_r`, `idler_rear_r`, `sprocket_r`, `idler_front_l`, `idler_rear_l`, `sprocket_l`, `propeller`, `door_l`, `glass`, and `door_glass`. Use `minecraft:body_rotation_always_follows_head`. The blade reaches 2.4 blocks forward and 2.32 sideways; the ram box includes it. The placement footprint is 3.35.
- Yellow is the default paint at variant 0 (0031, 0076). All sixteen dyes recolor only the `yellow`, `yellow_dark`, `louver`, and `yellow_light` swatches. Brown restores variant 0; brown or yellow on an already yellow vehicle consumes no dye.
- Show four README previews (0027, 0045): front-left, side and rear on the ground, and the front-left view in flight with the headlights on at dusk, in its own frame. Nothing folds in flight, and the body hides the rear thruster glow from the front. Draw lens swatches opaque, one grouser phase, and no propeller. Only the headlights are lit: the beacon faces backward on the cab roof, so the cab hides it in the front-left dusk view.
- Use headlight reach 6, 10, 15, 21, 27 with levels 8, 12, 15, 15, 15 (0020). The cab stays dark. Blend only glass and door glass; headlights and beacon use emissive material while on. Reuse `hover_glow` at the thruster locator in takeoff, hover, and landing; show the spinning propeller only under water. Add no particle.
- Halve the engine and hover sound bands: engine edges 0.5/2.25/4/5.75/7.5 and hover edges 1/3/5/7 blocks/s. Hover sound has no rider guard (0073); submarine sonar requires a rider.
- Limit the bulldozer to one per player (0066). The Ride Toolbox now supplies it on request (0271). Craft it shapeless from an SUV item, an iron block, and an iron shovel.
- Cut the blade rectangle from 1.0 to 2.9 blocks ahead and 2.32 blocks sideways, selecting every unit square that touches it with a closed separating-axis test; the far edge moves out when this tick's move would carry the collision box past 2.9 blocks. The blade cut and convex rain-ceiling footprints share the touching tolerance in `src/domain/shared/tolerance.ts` to keep rounding in yaw and projection from excluding touching columns. Cut only with input, without a pivot, and at speed above 0.02 or with forward throttle while not reversing. Car form cuts on the ground, including the tick a hop starts; takeoff, hover, and landing cut a tunnel; submarine and airborne car form do not cut. Use [0137](0137-clear-block-columns-with-the-blade.md)'s keep list and adapter unchanged: liquids, containers with contents, and laid add-on blocks survive; bedrock and the listed protected technical blocks are cut by the owner's decision. On the ground the cells start at `ceil(y - 0.01)`: feet on a block lower than a full cube (dirt path, farmland, mud, a bottom slab) stand inside that block's row, so the cut starts one row up and keeps the floor. In flight the cells run from `floor(y + 0.01)` through `ceil(y + 2.9) - 1`, fitting a hovering body at fractional height. Cuts work in every game mode, Adventure included.
- In the same step, cut every cell the axis-aligned collision box (half side `hitboxFront`) overlaps along the straight move from the pre-move location at the blade columns' bottom and height, including side-wall cells beside and behind the rectangle's near edge so the body can start without snagging (owner decision, 2026-12-25).

## Consequences

The bulldozer can clear terrain and technical blocks irreversibly. The blade never removes the floor below its feet; a ground cut stops at the first air gap, leaving overhangs above a gap. The wider ram box includes the blade while the engine collision box remains 2.4 by 2.9 blocks. Existing kinds keep their controls, packs, saved values, lights, and behavior. Revisit these owner-selected values only through a new decision. ADR 0136 stays Proposed until manual PC and mobile checks pass; then update this status, the index row, and every extended ADR's Proposed marker together.

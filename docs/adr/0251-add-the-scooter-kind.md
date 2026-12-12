# 0251. Add the scooter kind

- Status: Proposed
- Acceptance condition: the manual Scooter checks in manual-test.md pass on PC and mobile (#1766)
- Extended by: [0252](0252-budget-client-entity-texture-memory.md): appearance-preserving scooter texture allocation
- Extended by: [0266](0266-tint-the-scooter-paint-with-the-engine-dye-colour.md): scooter paint rendering
- Date: 2026-11-16
- Extends: [0009](0009-vehicle-model-conventions.md): the front direction and bone names
- Extends: [0040](0040-submarine.md): the surface water policy
- Extends: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): per-kind profiles and tuning
- Extends: [0055](0055-kind-neutral-vehicle-core.md): a fifth kind on the kind-neutral core
- Extends: [0167](0167-compound-rotation-assemblies-as-a-vehicle-neutral-rule.md): named assemblies for curved panels
- Extends: [0250](0250-scooter-rider-grip-pose-and-stepped-lean.md): the riders' pose and lean wiring

## Context

The owner wanted a classic 1960s-style two-seat scooter to ride with a friend. Its shape was agreed in a throwaway spike judged against reference photos over fifteen review rounds. The spike has 8,338 boxes, far more than the SUV (2,109) or the bulldozer (3,746), so the production model is a rebuild with per-area allocations and a 6,000-cube source ceiling.

Nothing in the four existing kinds covers what the scooter needs: a narrow body that leans and steers, a stand that holds it upright when it is empty, wheels that lie flat to fly, and running on the water surface without ever diving. The SUV and camper submerge as soon as the water reaches their height, and their step-up probe lanes are wider than the scooter.

## Decision

Add the kind `scooter`: entity `yasu_ride:scooter`, item `yasu_ride:scooter_item`, one driver in seat 0 and one passenger in seat 1 behind the driver, fleet limit 10 per player, default paint white, all 16 dyes.

**Model.** Generate it with `tools/gen_scooter.py` and the area modules `scooter_body`, `scooter_shield`, `scooter_head`, `scooter_running`, `scooter_stand`, `scooter_struts`, `scooter_engine`, `scooter_rear` and `scooter_glow`, on one dimension module (`scooter_dims.py`), kit and atlas. The scale is 1.25 times real size (wheelbase 23.6 px, tyre radius 4.3 px). The bone layout is `root > body (wheel_rear, stand, tail_lights, seat_0, seat_1)` and `root > steer (wheel_front, headlights)`, with a fold bone and a glow bone per wheel. Empty strut bones parent directly to `steer` and `body` at the front and rear axle pivots. They follow only the fold position keys in deploy, folded and retract clips; the generator rejects any fold ancestor so the struts remain vertical during the wheel roll. Each area module declares its own `ALLOCATION` and exact `ASSEMBLIES` counts. The generator checks those declarations and the 6,000-cube source ceiling in `tools/scooter_dims.py`. Curved panels with two rotation axes are registered assemblies (0167). The body and running board share a 520-cube allocation. Their plates follow the measured cowl, saddle and tunnel profiles. The arched cowl seam and lower lip follow the shell as narrow raised beads. A single right-hand plate carries seven fixed vent slots with complementary holes in the tinted paint. Shared corner normals shade adjoining panels. The tunnel flanks meet a shallowly crowned deck and taper into the column, whose back shares the outer edges of the arch. The inner cowl returns sweep behind the front lip as it meets the body wall. Four rubber-topped strips sit on each exposed footboard, with a grey rail along its rolled edge. The rear lamp follows the spike's scaled horizontal superellipse housing, with a separate red dome and chrome cage above the main lens. The 3.0 by 3.3 plate reads `MDR` / `39`; no logo, maker name or real plate text appears.

**Wheels.** Each wheel uses 24 black tread plates with bevelled shoulders and two flat, alpha-cut side discs. The front rolling radius is 4.3 px and all rear radial dimensions are scaled by 0.96. The radial dimensions below are for the front wheel. Both tyres have a 1.05 px half-width. The exposed dish is blue-grey chrome out to 2.2 px, bordered by a beige screw rim and a polished chrome bead. The suspension face has a tan dish around a plain chrome hub and a muted bead. The exposed negative-x face carries four bevelled hex nuts over dark washers on a 0.82 px bolt circle, spaced 90 degrees apart with a 45-degree phase. Six slotted screws run around the beige rim at a radius of 2.43 px. A short tapered axle boss preserves the hover disc position. The painted fork leg and its fixed rivets share complementary masks. The leading link and seven-turn spring stay on the steering bone, and the brake pedal stays on the body. The running gear uses 410 cubes of its 420-cube allocation.

**Previews.** Five README previews show the white scooter: front-left, flying with headlights, side, rear, and the running board from above front-left. The running board close-up has its own frame; a model-space box selects a region inside a bone without changing the model or the existing preview frames. It uses the road pose with lamps off and no hover discs.

**Per-kind values.** `SCOOTER_SPEC` holds every number. The ground speeds are copies of the SUV's, not imports (0050). The collision box is 0.8125 blocks wide and 1.5625 high, with a 1.3-block footprint.

**Lean and steer.** The drive eases a lean angle toward the steering input scaled by speed, up to 20 degrees at 2 degrees per tick, and writes `yasu_ride:lean`. It writes `yasu_ride:steer` (up to 30 degrees) from the stick. The client turns the steer bone about the measured 20.9-degree inclined axis and rolls the root by lean minus bank. Hover and landing use the same lean sign, levels and speed scaling as car form. Releasing steering, take-off and a missing driver ease the lean back to upright. The riders' lean is stepped (0250): the drive reports a signed level of -5 to 5, taken from the total body roll `lean - bank`.

**Stand.** `yasu_ride:stand` is true when nobody is aboard and no driver is awaited, the speed is under 0.01 blocks per tick and the scooter is not on water. The client lowers the stand then and raises it otherwise; the raised stand lies horizontal under the floor, pointing at the front tyre (62 degrees forward of its resting lean).

**Flat-wheel flight.** The scooter reuses the transforming drive (takeoff, hover, landing) without a submarine form. On take-off each wheel and hub drops 3.5 px and turns 90 degrees until its plane is horizontal, with a glow disc and hover particles underneath; landing reverses it before touch-down. The fender, fork and suspension stay in place, and a chrome strut rod on its own bone follows the drop (not the roll) so each hub stays joined to the body. Two parallel hinged links were rejected because they move the wheel about 2 px inward. The shared drive gains no scooter branch: the kind passes its own `TransformingSpec`.

**Water.** The kind declares `waterPolicy: "surface"`. It never enters the submarine form, runs on the surface at its ground speed, floats level and still with no driver, is pushed back up when it is submerged, and can take off from the surface.

**Step probe.** The step-up probe lane offset is a per-kind value (`stepLaneOffset`, 0.25 blocks for the scooter), so a narrow body does not step up on blocks beside it.

**Paint.** Each group sets the saved variant and an engine dye index. The paint material tints one shaded ivory atlas, with white as the default and brown dye restoring white (0266).

**Everything else is shared.** Paint, the headlight switch (headlight, tail light and amber lamp on one `yasu_ride:headlights` property), ramming, fleet limits, placement, and the engine and hover sounds use the existing mechanisms. The scooter engine plays its own recorded Vespa clips (`yasu_ride.scooter_engine_0..5`), idle at band 0 and revving slices ordered from low to high above it, with animation cycle lengths, Ogg lengths, overlap and volumes owned by `tools/scooter_sound.py`. Rev animations repeat every 1.0 s and their raw clips last 1.05 s, without edge fades, to test the unverified sound restart-gap hypothesis. Consecutive instances overlap for 50 ms; reduced clip gain reserves headroom, but the relative overlap loudness bump remains a listening risk. Idle is unchanged. Hover sounds remain shared.

**Exhaust smoke.** Resource Pack animations `exhaust_0..5` emit `yasu_ride:exhaust_smoke` at the body-mounted `exhaust` locator. Each loops for 1.0 s with evenly spaced puffs; `EXHAUST_PUFFS_PER_SECOND` in `tools/scooter_dims.py` owns the increasing per-band rates of 4, 6, 9, 12, 16 and 20 puffs per second. Their gates equal `band_condition(SPEED_BANDS[i])` from `tools/scooter_sound.py`, exactly matching `engine_sound_i`: a rider, road form and the same ground speed range, including idle. Each light-grey puff starts at size 0.3, grows by 0.05 per second and fades from opacity 0.6 over 1.6 s. Direction `[variable.particle_random_1 - 0.5, -0.25, 1]` launches it rearward (emitter +z) and slightly down at speed 0.2; drag 0.3 and upward acceleration 0.15 blocks/s squared produce a slow rising trail. Locator-attached particles emit relative to the emitter, then simulate independently in world space without `emitter_local_space`. This uses no Script API calls or server tick work. The larger, denser smoke should be clearly visible at idle from the iPad third-person camera, thicken at speed and leave the rider and model visible; appearance and the trail following the vehicle heading need owner confirmation on PC and mobile.

## Consequences

The kind adds three entity properties (`lean`, `steer`, `stand`) to the four it shares with the other transforming kinds (`form`, `bank`, `gear_down`, `headlights`), seven in all and within the 32-property limit. The Resource Pack version is bumped (0015). The rotation order of compound cubes (0167) and the riders' poses (0250) still need device confirmation, which is why this ADR stays Proposed; the manual checks list them. The scooter is the first kind with `waterPolicy: "surface"`, so a later wheeled kind that must float can reuse it.

Rider lean uses seven stepped poses because a player animation cannot read the vehicle's lean property, so large angles can look offset from the body. If the owner rejects that look on a device, the fallback is a vehicle-only lean, which needs the owner's agreement.

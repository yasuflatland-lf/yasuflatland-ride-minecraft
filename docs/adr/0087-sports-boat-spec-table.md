# 0087. Keep the sports boat tuning in one spec table

- Status: Accepted
- Superseded in part by: [0089](0089-per-kind-control-mapping.md): the boat's handbrakeGrip
- Date: 2026-10-20
- Supersedes in part: [0055](0055-kind-neutral-vehicle-core.md): the boat keeping its tuning in its profile and drive

## Context

0002 asks that each tuning value lives in one place. 0055 put the SUV's tuning in `SUV_SPEC` (`kinds/suv/spec.ts`) but let the sports boat (0051) keep its profile and motion limits in `kinds/sportsboat/profile.ts` and its water drag and height in `drive.ts`. After that, 0059 added the trim and roll values in `attitude.ts`, 0061 raised the roll values there, 0085 halved the trim values there, and 0063 added the deck draft and margin in `deck.ts`, so the boat's tuning sits in four files. The camper (0067) followed the SUV with `CAMPER_SPEC`, which leaves the boat as the only kind without a spec table. Three of the boat's tables (`SPORTSBOAT_DRAG`, `SPORTSBOAT_WATER`, `SPORTSBOAT_ATTITUDE`) were not frozen.

## Decision

- `SPORTSBOAT_SPEC` in `src/domain/vehicle/kinds/sportsboat/spec.ts` holds every sports boat tuning value: driving limits (`maxSpeed`, `maxReverse`, `ramMinReverseSpeed`, `accel`, `reverseAccel`, `brake`, `drag`, `turnRate`, `steerFullSpeed`, `grip`, `creepSpeed`), the frozen `hull` group (`collisionWidth`, `collisionHeight`, `ramFront`, `ramHalfWidth`, `footprint`, `sternReach`), icebreaker probes, cut and surfacing tuning, seat height (`seatHeight`), water drag estimate (`waterDragInitial`, `waterDragMin`, `waterDragMax`, `waterDragSmoothing`, `waterDragMinGiven`), the frozen `attitude` group (`maxTrim`, `trimRiseRate`, `trimSettleRate`, `maxRoll`, `rollRate`) and deck (`deckDraft`, `deckMargin`). It is frozen and imports nothing
- The shared `motionLimitsOf` picker builds `SPORTSBOAT_MOTION`. `SPORTSBOAT_ATTITUDE` and the entity contract share `SPORTSBOAT_SPEC.attitude`, and deck height reads `SPORTSBOAT_SPEC.deckDraft` directly. The profile body and footprint and the icebreaker probes and cut read their dimensions from `SPORTSBOAT_SPEC.hull`. A pack test checks the server entity collision box and hit boxes against that group. Chosen boarding uses `SPORTSBOAT_SPEC.seatHeight` for its aim height and derives its aim radius from the seat positions with `halfSmallestSeatGap`. Docked deck seats use the same seat height through `deckSeatRise`. `SPORTSBOAT_DRAG`, `SPORTSBOAT_WATER` and `DECK.margin` also read their values from the spec
- The water medium `SPORTSBOAT_WATER` stays in `drive.ts`, next to the drag estimator that overrides its drag every tick. The SUV and camper keep their media in their spec files; the boat's spec stays free of imports instead, so it needs no `Medium` type
- Not tuning, so it stays where it is: the seat positions, headlight beams and placement rule in `SPORTSBOAT_PROFILE` (they mirror the Behavior Pack and are checked against it), and the three walkable rectangles in `deck.ts` whose model-pixel dimensions are derived and rounded from the deck geometry in `tools/sportsboat_deck.py` ([0264](0264-sports-boat-plate-model.md))
- The values do not change

## Consequences

- Every kind now has `kinds/<kind>/spec.ts`, so AGENTS.md lists `SUV_SPEC`, `CAMPER_SPEC` and `SPORTSBOAT_SPEC` without an exception
- Tuning the boat means editing one table
- The derived names (`SPORTSBOAT_MOTION`, `SPORTSBOAT_DRAG`, and so on) stay so that the drive, the tests and the test pack keep their imports; a later kind should start from a spec table instead of growing a profile
- Revisit if a value needs to differ per boat instance rather than per kind

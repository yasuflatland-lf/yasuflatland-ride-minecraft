# 0238. Lounge pose by overriding the player client entity

- Status: Accepted
- Decided in: #1443
- Extended by: [0250](0250-scooter-rider-grip-pose-and-stepped-lean.md): the player client override and `Entity.playAnimation` method
- Date: 2026-11-09
- Related: [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md): separate roof tent pose decision

## Context

Issue #1443 (4/10 of the beach chair work) tests a lounge pose before implementing the chair. Stable Script API has no direct player posture setter. The owner chose a Resource Pack override of the vanilla player client definition, adding an animation played through stable `Entity.playAnimation`.

The unchanged fixture at `tests/packs/fixtures/vanilla-player.ce.json` comes from [Mojang bedrock-samples player.entity.json](https://raw.githubusercontent.com/Mojang/bedrock-samples/v1.26.70.26-preview/resource_pack/entity/player.entity.json), tag `v1.26.70.26-preview`. The first fixture came from release tag `v1.26.60.5`, whose `scripts` never set `variable.melee_spear_equipped`. Clients that the dev BDS `1.26.66.1` accepted on 2026-11-24 read that variable in the vanilla `controller.animation.player.root`, so the older copy logged `[Molang][error] ... unknown variable 'variable.melee_spear_equipped'` and players could not change their persona appearance. The override also adds `v.melee_spear_equipped = 0.0;` to `scripts.initialize`, because persona and inventory preview rendering still logged the error when the variable was set only in `pre_animation`. The preview definition sets the variable in `scripts.pre_animation`; it differs from `v1.26.60.5` only in `scripts.initialize` and `scripts.pre_animation`. The downloaded SHA-256 was `9e870d4fe668f83e58d91d1866311c710dfb55c89b6339170ab5c941feeafeea`; repository formatting may change whitespace.

## Decision

Copy the fixture to `packs/yasu_ride_rp/entity/yasu_ride/player.ce.json`. Preserve the full vanilla definition and add `lounge: animation.yasu_ride.player.lounge` plus the initial seven scooter spike entries: `scooter_grip`, `scooter_lean_l1` through `scooter_lean_l3`, and `scooter_lean_r1` through `scooter_lean_r3` (ADR 0250 later extends this to twenty-two entries), each mapped to `animation.yasu_ride.player.<entry>`. Do not add them to `scripts.animate`. Set `min_engine_version` to `1.8.0` right after the identifier: with an override that lacks it, the client draws every persona and Character Creator skin as Steve and the in-world dressing room preview never changes ([MCPE-74493](https://bugs.mojang.com/browse/MCPE-74493)); the owner saw this on an iPad on 2026-11-24, while a world without the add-on changed the preview. Exempt only this file's `minecraft:player` client entity from the pack namespace and local reference checks; a dedicated test compares its complete definition with the fixture.

Define `animation.yasu_ride.player.lounge` in `animations/yasu_ride/player.anim.json` with `loop: true`. Both `leftleg` and `rightleg` use rotation `["-90.0 - this", "-this", "-this"]` to cancel the vanilla riding rotations and point straight forward. Rotate `waist` by `[-55.0, 0.0, 0.0]`: its hip-height pivot in `geometry.humanoid.custom` and parent relationship to body, head, and arms lean the torso backward. Negative x swings an upward torso backward and a downward leg forward. The initial backrest angle is 55 degrees, subject to owner adjustment.

The self-contained test-pack probe subscribes to `scriptevent yasu_ride_test:lounge`. For a source player who is not riding, select the nearest rideable entity within four blocks and call its `addRider`. Report no nearby rideable or a failed mount in chat. Already riding players keep their seat. Play the animation with `stopExpression: "!query.is_riding"` and `controller: "yasu_ride.lounge"`. An existing Low Chair is sufficient for the spike; no chair interaction is wired to this animation yet.

The scooter pose spike used the same override and playback method. Its original looping grip pose canceled vanilla riding rotation with arm rotation `["-70.0 - this", "-this", "-this"]` and leg rotation `["-this", "-this", "-this"]`. Six lean poses preserved those bones and added waist z roll of 8, 16, or 24 degrees, positive for left and negative for right. ADR 0250 defines the current poses, including additive `root` roll in five steps per side and vanilla first-person arm placement for the driver.

`src/test-pack/scooterPoseProbe.ts` handles `yasu_ride_test:scooter_pose` with `grip`, `l1`–`l5`, or `r1`–`r5`; numeric aliases are 0 for grip, -1 through -5 for left, and 1 through 5 for right. Invalid arguments report usage without mounting. It mounts the nearest rideable within four blocks when needed, keeps an existing seat, and plays on controller `yasu_ride.scooter_pose` with `stopExpression: "!query.is_riding"` and `blendOutTime: 0`. This remains a manual probe with no automatic steering integration.

If checks 1–3 fail, stop the chair pose work and report to the owner for a decision. Do not switch approaches automatically or open a PR claiming the spike passed.

## Consequences

This override conflicts with other add-ons that override `player.entity.json`. The copy must follow vanilla updates: on every BDS update, compare the fixture against bedrock-samples and update the fixture and override together. For a first-person scooter rider with both hands empty, the override swaps in a render controller that draws both arms and sleeves (0250). The contract test checks the full player definition against vanilla with `min_engine_version`, the rider animations, and this controller switch applied; it cannot prove runtime visual compatibility.

This is a separate judgment from the roof tent's statement that overriding is fragile in [Camping gear](../specs/camping-gear.md). The roof tent keeps its current rideable seat, invisibility, and sleeping bag representation (0206). This spike does not change that approach.

## Spike results

1. PC: the player lounges in first person and third person, and other players see the pose. **Checked by the owner on the dev BDS on 2026-11-09: OK**.
2. Mobile: the same pose and visibility checks. **Checked by the owner on the dev BDS on 2026-11-09: OK**.
3. Dismounting restores the normal pose. **Checked by the owner on the dev BDS on 2026-11-09: OK**.
4. A player joining while the animation is playing sees the pose. **Checked by the owner on the dev BDS on 2026-11-09: OK**. 9/10 (#1448) resends the animation on an interval in any case, so a late joiner sees the pose either way.
5. Walking, swimming, sleeping, arm swings, and other ordinary animations remain intact. **Checked by the owner on the dev BDS on 2026-11-09: OK**.

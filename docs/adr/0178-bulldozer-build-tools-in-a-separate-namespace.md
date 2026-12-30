# 0178. Bulldozer build tools in a separate namespace

- Status: Proposed
- Acceptance condition: owner decision pending (see #1193)
- Superseded in part by: [0198](0198-one-build-wand-without-a-bulldozer.md): the bulldozer requirement in Decisions 3 and 4, the two items in Decisions 3, 8, and 13, the third-person build camera in Decision 5, the bulldozer-relative paste offset and moving preview in Decision 7, the hit and use mapping in Decision 8, and the Build Tool form in Decision 11
- Superseded in part by: [0232](0232-undo-skips-conflicting-cells.md): unconditional restoration of recorded before states in build undo behavior
- Superseded in part by: [0243](0243-copy-the-build-wand-box-as-an-engine-structure.md): Decisions 6 and 7, kept-block exclusions for copy, paste and cut, and optional skip-air paste
- Extended by: [0180](0180-a-wide-bulldozer-blade.md): the Building Tools group
- Extended by: [0181](0181-a-road-paver-on-the-bulldozer.md): the shared placement-kept list
- Extended by: [0183](0183-mark-a-lone-selection-corner.md): the bulldozer build tools and their selection
- Extended by: [0230](0230-cut-a-selection-with-the-build-wand.md): protected edit jobs and in-memory undo history
- Extended by: [0249](0249-shared-warp-points-with-a-block-and-a-tool.md): the `yasu_build:` namespace and the Building Tools group
- Date: 2026-10-29
- Supersedes in part: [0138](0138-raise-and-lower-the-bulldozer-blade.md): the separate Bulldozer Switches creative group
- Supersedes in part: [0139](0139-show-the-held-tool-on-the-cab-monitor.md): the monitor tools equal the whole creative group
- Supersedes in part: [0144](0144-split-camping-gear-into-inside-and-outside-groups.md): the separate Bulldozer Switches creative group
- Supersedes in part: [0171](0171-sports-boat-equipment-and-icebreaker-mode.md): the Sports Boat Equipment group sits directly after the Bulldozer Switches group
- Supersedes in part: [0174](0174-show-only-the-icebreaker-switch-in-the-equipment-group.md): the Sports Boat Equipment group sits directly after the Bulldozer Switches group
- Extends: [0028](0028-third-person-camera-in-flight.md): the rider's third-person camera
- Extends: [0039](0039-vehicle-forms.md): vehicle forms
- Extends: [0047](0047-rename-to-yasuflatland-ride.md): the `yasu_ride` namespace
- Extends: [0052](0052-retry-camera-switches-and-break-seat-ties-low.md): camera switching
- Extends: [0136](0136-bulldozer.md): the bulldozer kind
- Extends: [0137](0137-clear-block-columns-with-the-blade.md): the kept block list

## Context

The owner wants WorldEdit-style selection and editing from the bulldozer's cab: mark a box of blocks, then fill, replace, copy, paste, and undo. WorldEdit-BE is GPL-3.0 and uses beta APIs, so this repository reimplements the behavior and ports no code. The README says this add-on holds only rides, but the feature is meant to move into its own add-on later, so several decisions below exist only to keep that split cheap.

## Decision

1. Add a feature `build` that holds the selection and edit tools, inside this add-on until it is split into its own add-on.
2. Every ID the feature defines uses `yasu_build:`: items, lang keys `item.yasu_build:<id>.name`, messages `yasu_build.message.<name>`, and the creative group `yasu_build:building_tools`. This is an exception to the `yasu_ride:` rule of 0047 and AGENTS.md, so a later split changes no ID. Pack files go under `<type>/yasu_build/` inside `yasu_ride_bp` and `yasu_ride_rp`.
3. Holding the Build Wand for `BUILD_SPEC.modeEnterTicks` activates build mode on foot or while riding. The same item timing applies after dismounting (ADR 0198). Setting point 1, fixing the base or selection, or entering a stair step activates the mode immediately so the leave delay applies even before the enter delay expires. The start marker can draw from the first tap, following its normal blink phase. Build mode ends when the player holds no build item that keeps the current flow active for `BUILD_SPEC.modeLeaveTicks` consecutive ticks (6 ticks, 0.3 s). Returning to an applicable build item resets the streak.
4. Build reads "is the player riding a bulldozer" from the engine (`minecraft:riding`), with its own copy of the bulldozer's type id, not from the vehicle feature. This keeps working after the split.
5. The vehicle feature owns the rider's camera (0028, 0039, 0052). When the vehicle form requires third person, riders use the preset from the vehicle profile. Build mode leaves the view unchanged (0198).
6. Edits never touch cells that `isVehicleSpace` or `isCampSpace` claims (passed in through bootstrap) or blocks tagged `yasu_ride:laid`. Remove above clears every other block in its removal range, including containers and their contents. For other cell jobs and Spawn Glass (Decision 17), `decideWrite` also preserves the item holders in `PLACE_KEPT_BLOCKS` and the data holders in `BUILD_KEPT_BLOCKS`, including signs, hanging signs, spawners, vaults, command blocks, structure blocks and jigsaws. After the split only the tag and the kept lists remain; the space checks are the one protection the split weakens.
7. Paste puts the clipboard at the same offset from the bulldozer's feet cell as at copy time, with no rotation. Air in the clipboard overwrites blocks unless the player picks "Skip air". A preview outline shows where a paste would land and moves with the bulldozer. A paste that overlaps a protected cell is refused as a whole.
8. pos1 is set on the first hit of a block (`entityHitBlock`) and the break is cancelled, so it is instant in Survival. pos2 is set by using the wand on a block.
9. Fill and paste take no blocks from the inventory, and undo gives none back, in every game mode. Copy and paste can therefore duplicate blocks outside the kept lists; the owner accepts this for a home LAN server.
10. Selections, clipboards, and undo history live in memory per player and are lost on reload or when the player leaves.
11. The Build Tool opens a form from `@minecraft/server-ui`, a stable module added as a manifest dependency at `2.0.0`.
12. The README's "this add-on holds only rides" is relaxed for this feature until the split.
13. The Items tab shows one Building Tools group, `yasu_build:building_tools`, with the Selection Wand as its icon. The group lists `yasu_build:selection_wand`, `yasu_build:paste_rotate`, `yasu_build:paste_place`, `yasu_build:structure_placer`, `yasu_build:build_undo`, `yasu_build:spawn_glass`, `yasu_ride:blade_switch`, `yasu_ride:wide_blade_switch`, `yasu_ride:road_paver_switch`, `yasu_build:warp_tool`, and `yasu_build:warp_block` in that order. The Blade Up/Down switch keeps its `yasu_ride:` namespace and ID (0047 allows no ID changes), so a group may list an item from another namespace by its full ID. No group sits beside or inside another group.
14. The `yasu_ride:bulldozer_switches` creative group, which held only the blade switch (0138, 0144), is removed, together with its `yasu_ride:bulldozer_switches` lang key. The blade switch is a build helper used from the driver's seat, so it belongs with the other build tools, and a one-item group beside a three-item group split one tool set in two.
15. The group order is Camping Gear (Inside), Camping Gear (Outside), Resort Gear, Sports Boat Equipment, and Building Tools. Sports Boat Equipment (0171, 0174) replaced Bulldozer Switches after Camping Gear (Outside). Resort Gear now sits between Camping Gear (Outside) and Sports Boat Equipment.
16. `EquipmentRule.switches` lists Blade Up/Down, Wide Blade and Road Paver with their switch states (0139). The stable Script API cannot read creative groups at runtime. Tests use the fully qualified group ID in `tests/support/packContract.ts` to check that the catalog group contains each equipment switch. The group also contains the Selection Wand, Warp Tool and Warp Block.
17. Using `yasu_build:spawn_glass` sets the block cell that holds the player's feet to `minecraft:glass`, replacing what is there. A press on a block is cancelled and places the same way. A held press counts once per `BUILD_SPEC.pasteRepeatTicks` gap. Cells that rule 6 protects, and cells outside the world height, are left as they are and the action bar reports the refusal. The placement takes no blocks from the inventory, is not recorded in the undo history, and neither creates a build session nor enters build mode.

## Consequences

Blocks can be duplicated in Survival. The vehicle feature gains one more bootstrap dependency. Protection is weaker after the split, because the vehicle and camp space checks no longer apply. The manifests gain a new dependency on `@minecraft/server-ui`. The blade switch moves from its one-item group into Building Tools, the last of five groups in the Items tab. Existing items and worlds are unaffected because the blade switch keeps its ID. The group in rule 13 references an item in the `yasu_ride` namespace, so the catalog generator must accept fully qualified item IDs, and the split into a separate add-on has to decide where the blade switch goes: keep it in the ride add-on and drop it from the group, or move it and change its ID. Removing the lang key changes the Resource Pack, so its manifest version must be higher than on `main`. Revisit this decision when the feature moves to its own add-on, and replace the bootstrap function in rule 5 with the player tag.

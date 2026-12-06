# Wardrobe

- Scope: Wearable wardrobe pieces, armor properties, appearance, and creative catalog placement.
- Verified at: ae7e43e7
- Source: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md)
- Source: [0047](../adr/0047-rename-to-yasuflatland-ride.md)

## Rules

### Pieces and slots

- Applies to: Planned wearable wardrobe items.
- Rule: Long-hair, twin-tail, and ponytail wigs use the head slot; the T-shirt uses chest; trousers and shorts use legs; boots, sandals, and sneakers use feet. Only one piece fits each slot. IDs use `yasu_ride:<id>` and geometry uses `geometry.yasu_ride.<id>`. Attachables sit flat under `attachables/yasu_ride/` with the `.attachable.json` suffix. Vanilla armor offset animations fit Persona proportions, with a player branch selected by `query.owner_identifier == 'minecraft:player'`. Inflate places the wig above the 0.5 hat layer, the T-shirt above the 0.25 jacket and sleeves, and trousers and shorts above the 0.25 pants layer but below footwear.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Use wearable items with attachables in these armor slots"; [0047](../adr/0047-rename-to-yasuflatland-ride.md) Decision, "Keep content files flat under `<type>/yasu_ride/<file>` in both packs"
- Implementation: `packs/yasu_ride_rp` (planned `packs/yasu_ride_rp/attachables/yasu_ride/<id>.attachable.json` and `packs/yasu_ride_rp/models/entity/yasu_ride/<id>.geo.json`); planned wardrobe generator in `tools/` (#2598).
- Verification: Planned `tests/packs/` coverage for definitions and layout. The owner checked fit and rendering for the spike wig and T-shirt in #2593. The full wardrobe check is pending in #2602.

### Attachable bone hierarchy

- Applies to: Every wardrobe piece's standalone geometry.
- Rule: Mirror `geometry.player.armor.*`. The top-level `waist` bone has no parent, and the geometry has no `root` bone. Parent `body` to `waist`, and parent `head`, `rightArm`, `leftArm`, `rightLeg`, and `leftLeg` directly to `body`. Declare each used bone's full parent chain. Wigs and footwear use cubeless `waist` and `body` bones. Trousers and shorts use a cubeless `waist`, and their `body` bone carries the waistband cube. Keep the pivots listed in 0263 and the existing cube coordinates to preserve the rest pose.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Mirror the vanilla `geometry.player.armor.*` hierarchy"
- Implementation: Planned wardrobe geometry generator in `tools/` (#2598).
- Verification: In Step 0 of #2593, the owner confirmed on a device that vanilla netherite armor follows the lounge `waist` rotation and the scooter `root` roll at both `l5` and `r5`. The owner's final check of the wardrobe pieces is pending in #2602.

### Armor values

- Applies to: Planned wardrobe items in armor slots.
- Rule: Head has 3 protection and 407 durability with `armor_head`; chest 8 and 592 with `armor_torso`; legs 6 and 555 with `armor_legs`; feet 3 and 481 with `armor_feet`. Each has enchantability 15, repair with `minecraft:netherite_ingot`, fire resistance when dropped, stack size 1, and an enchanted material glint.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "All pieces have enchantability 15"
- Implementation: `packs/yasu_ride_bp/items/yasu_ride` (planned `packs/yasu_ride_bp/items/yasu_ride/<id>.item.json`); planned wardrobe generator in `tools/` (#2598).
- Verification: The owner checked durability, enchanting, glint, anvil repair, and lava survival for the spike pieces in #2593. Item coverage for the full wardrobe is planned in `tests/packs/`.

### Invisible wearers

- Applies to: Planned wardrobe attachables.
- Rule: Set `v.hide = c.owning_entity->q.is_invisible` in `pre_animation` and draw nothing when it is set, including during roof tent concealment and invisibility potions.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Invisible wearers hide their pieces."
- Implementation: `packs/yasu_ride_rp` (planned `packs/yasu_ride_rp/attachables/yasu_ride/<id>.attachable.json`).
- Verification: In #2593 the spike pieces disappeared for the wearer and a second player. Pack coverage for the full wardrobe is planned in `tests/packs/`.

### Hair under a wig

- Applies to: Planned wig attachables.
- Rule: Set `variable.helmet_layer_visible = 0.0` in `scripts.parent_setup` to hide the hair layer.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Each wig sets `variable.helmet_layer_visible = 0.0` in `scripts.parent_setup` to hide the wearer's hair layer."
- Implementation: `packs/yasu_ride_rp` (planned `packs/yasu_ride_rp/attachables/yasu_ride/<id>.attachable.json` and `packs/yasu_ride_rp/models/entity/yasu_ride/<id>.geo.json`).
- Verification: The owner confirmed in #2593 that the spike wig hides Persona hair and the classic hat layer. Pack coverage for all wigs is planned in `tests/packs/`.

### Creative catalog group

- Applies to: Planned wardrobe item acquisition.
- Rule: Put every piece in one custom group, `wardrobe`, in the `items` category, with `yasu_ride:long_hair_wig` as its icon. Provide no recipes or survival acquisition.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Put the pieces in the creative catalog group `wardrobe`"
- Implementation: `tools/gen_item_catalog.py` and planned wardrobe generator in `tools/` (#2598).
- Verification: Planned `tests/packs/` catalog coverage; catalog presentation on devices is not verified.

### Creative catalog order

- Applies to: Every piece in the `wardrobe` group, including new additions.
- Rule: List wigs, tops, bottoms, then footwear. Insert each new piece at the end of its own kind. The current order is `long_hair_wig`, `twin_tail_wig`, `ponytail_wig`, `t_shirt`, `trousers`, `shorts`, `boots`, `sandals`, `sneakers`.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "List wigs, tops, bottoms, then footwear"
- Implementation: `tools/gen_item_catalog.py` preserves the array order from its planned wardrobe input (`tools/wardrobe.json` in #2598).
- Verification: Planned `tests/packs/` catalog coverage checks that the slots of the generated items are non-decreasing in head, chest, legs, feet order. A separate assertion checks that the generated item IDs appear in exactly the same sequence as in the wardrobe input.

### No script and no player override

- Applies to: Planned wardrobe implementation.
- Rule: Add no Script API code or `src/` feature folder, and do not override the player client entity, render controller, animation, or Behavior Pack `minecraft:player`.
- Agreement: Proposed
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Use no Script API code or `src/` feature folder."
- Implementation: `tools/` (planned wardrobe generator in #2598); existing player files remain unchanged.
- Verification: Planned `tests/packs/` coverage and review of changed paths.

## Open issues

- How easy is it to scroll through an expanded wardrobe group of 30 to 100 pieces on an iPad? See [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md#decision) for when to check and split by slot.
- Does the wardrobe group expand and collapse on a device with `yasu_ride:long_hair_wig` as its icon? The owner marked all eight spike checks OK in #2593. The spike used `/give` and had no wardrobe catalog group, so those checks did not cover the icon.
- T-shirt sleeves are expected to overhang slim arms by about one pixel; device appearance remains to be checked.
- A device check must confirm whether the roof tent's invisibility effect hides a wearer's custom attachables without `v.hide`. [0206](../adr/0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md) says invisibility hides armor. The approved wardrobe design assumes vanilla keeps worn armor visible on an invisible player.

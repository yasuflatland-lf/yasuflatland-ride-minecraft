# Wardrobe

- Scope: Wearable wardrobe pieces, armor properties, appearance, and creative catalog placement.
- Verified at: e8912cbcd
- Source: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md)
- Source: [0047](../adr/0047-rename-to-yasuflatland-ride.md)

## Rules

### Pieces and slots

- Applies to: All wearable wardrobe items.
- Rule: Long-hair, twin-tail, and ponytail wigs use the head slot; the T-shirt uses chest; trousers and shorts use legs; boots, sandals, and sneakers use feet. Only one piece fits each slot. IDs use `yasu_ride:<id>` and geometry uses `geometry.yasu_ride.<id>`. Attachables sit flat under `attachables/yasu_ride/` with the `.attachable.json` suffix. Vanilla armor offset animations fit Persona proportions, with a player branch selected by `query.owner_identifier == 'minecraft:player'`. Inflate places the wig above the 0.5 hat layer, the T-shirt above the 0.25 jacket and sleeves, and trousers and shorts above the 0.25 pants layer but below footwear.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Use wearable items with attachables in these armor slots"; [0047](../adr/0047-rename-to-yasuflatland-ride.md) Decision, "Keep content files flat under `<type>/yasu_ride/<file>` in both packs"
- Implementation: Each entry in `tools/wardrobe.json` has a shape in `tools/wardrobe_items/`. `tools/gen_wardrobe.py` generates each pair of assets, such as `packs/yasu_ride_rp/attachables/yasu_ride/t_shirt.attachable.json` and `packs/yasu_ride_rp/models/entity/yasu_ride/t_shirt.geo.json`.
- Verification: `tests/packs/wardrobe.test.ts` checks slots, identifiers, offsets, and layer order. The owner wore outfits covering all nine pieces on a device against the dev server.

### Attachable bone hierarchy

- Applies to: Every wardrobe piece's standalone geometry.
- Rule: Mirror `geometry.player.armor.*`. The top-level `waist` bone has no parent, and the geometry has no `root` bone. Parent `body` to `waist`, and parent `head`, `rightArm`, `leftArm`, `rightLeg`, and `leftLeg` directly to `body`. Declare each used bone's full parent chain. Wigs and footwear use cubeless `waist` and `body` bones. Trousers and shorts use a cubeless `waist`, and their `body` bone carries the waistband cube. Keep the pivots listed in 0263 and the existing cube coordinates to preserve the rest pose.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Mirror the vanilla `geometry.player.armor.*` hierarchy"
- Implementation: `tools/wardrobe_model.py` defines the bone parents and pivots used by the shapes in `tools/wardrobe_items/`.
- Verification: `tests/packs/wardrobe.test.ts` checks the parent chain for each piece. The owner checked the hand-written long-hair wig and T-shirt with this hierarchy in #2593.

### Armor values

- Applies to: Wardrobe items in armor slots.
- Rule: Head has 3 protection and 407 durability with `armor_head`; chest 8 and 592 with `armor_torso`; legs 6 and 555 with `armor_legs`; feet 3 and 481 with `armor_feet`. Each has enchantability 15, repair with `minecraft:netherite_ingot`, fire resistance when dropped, stack size 1, and an enchanted material glint.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "All pieces have enchantability 15"
- Implementation: `tools/wardrobe_spec.py` supplies slot values to `tools/gen_wardrobe.py`, which generates one item definition per piece under `packs/yasu_ride_bp/items/yasu_ride/`.
- Verification: `tests/packs/wardrobe.test.ts` compares each generated item with its expected armor components.

### Invisible wearers

- Applies to: Wardrobe attachables.
- Rule: Set `v.hide = c.owning_entity->q.is_invisible` in `pre_animation` and draw nothing when it is set, including during roof tent concealment and invisibility potions. Wigs also set `v.hide` in first person.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Invisible wearers hide their pieces."
- Implementation: `tools/gen_wardrobe.py` writes each attachable's visibility expression and the shared `packs/yasu_ride_rp/render_controllers/yasu_ride/wardrobe.rc.json`.
- Verification: `tests/packs/wardrobe.test.ts` checks the attachable scripts. `tests/packs/wardrobeDye.test.ts` checks the controller's part visibility.

### Hair under a wig

- Applies to: All wig attachables.
- Rule: Set `variable.helmet_layer_visible = 0.0` in `scripts.parent_setup` to hide the hair layer.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Each wig sets `variable.helmet_layer_visible = 0.0` in `scripts.parent_setup` to hide the wearer's hair layer."
- Implementation: `tools/gen_wardrobe.py` writes the head slot's layer variable into each wig attachable.
- Verification: `tests/packs/wardrobe.test.ts` checks the generated `parent_setup` expression for each wig.

### Creative catalog group

- Applies to: Wardrobe item acquisition.
- Rule: Put every piece in one custom group, `wardrobe`, in the `items` category, with the hidden icon item `yasu_ride:wardrobe_icon` (a hand mirror and a lipstick, no `menu_category`, not one of the pieces) as its icon. Provide no recipes or survival acquisition.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Put the pieces in the creative catalog group `wardrobe`"
- Implementation: `tools/gen_item_catalog.py` writes the group into `packs/yasu_ride_bp/item_catalog/crafting_item_catalog.json`. `tools/gen_wardrobe.py` writes the icon item and texture.
- Verification: `tests/packs/creativeCatalog.test.ts` checks the group, its hidden icon item, and its texture. The owner confirmed the mirror and lipstick icon on a device.

### Dyeing

- Applies to: Every wardrobe piece.
- Rule: Use item format 1.21.120 and give each item `minecraft:dyeable` without `default_color`. The attachable uses format 1.21.30 with a `dyed` material (`entity_alphatest_change_color`), a `dyed_enchanted` material (`entity_alphatest_change_color_glint`) for an enchanted dyed piece, and a `dyed` texture, and the shared render controller selects them when `variable.is_dyed` is true. `variable.is_dyed` compares `query.armor_color_slot(<own slot>, 0..2)` with 1.0, with slot indices 0 for head, 1 for chest, 2 for legs, and 3 for feet. The dyed texture is one shared grayscale TGA with the colour atlas layout, normalised to a brightest texel of 255, and the dyed icon is a grayscale PNG.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Make every piece dyeable"
- Implementation: `tools/gen_wardrobe.py` writes the item and attachable definitions, shared render controller, and `packs/yasu_ride_rp/textures/entity/yasu_ride/wardrobe_dyed.tga`.
- Verification: `tests/packs/wardrobeDye.test.ts` checks dye materials and textures. The owner checked cauldron dyeing of wig, chest, legs, and feet pieces and colour reset by the shared dyed material.

### Fabric shading

- Applies to: Every wardrobe texture region.
- Rule: Fill each swatch region with three or four close tones in small patches, in a direction suited to the piece, with darker edges at seams and soles. The pattern is deterministic from the piece ID and its mean colour stays within a few percent of the piece colour in `tools/wardrobe.json`.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Shade the textures instead of filling them flat"
- Implementation: `tools/wardrobe_fabric.py` lays out and shades the faces. `tools/gen_wardrobe.py` writes the shared 128x128 colour atlas to `packs/yasu_ride_rp/textures/entity/yasu_ride/wardrobe.png`.
- Verification: `tests/packs/wardrobeFabric.test.ts` checks the fabric patterns and determinism. The owner checked the multi-tone shading and shared 128x128 atlas on a device.

### Creative catalog order

- Applies to: Every piece in the `wardrobe` group, including new additions.
- Rule: List wigs, tops, bottoms, then footwear. Insert each new piece at the end of its own kind. The current order is `long_hair_wig`, `twin_tail_wig`, `ponytail_wig`, `t_shirt`, `trousers`, `shorts`, `boots`, `sandals`, `sneakers`.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "List wigs, tops, bottoms, then footwear"
- Implementation: `tools/gen_item_catalog.py` preserves the piece order in `tools/wardrobe.json`.
- Verification: `tests/packs/creativeCatalog.test.ts` compares the generated catalog order with the order in the wardrobe input.

### No script and no player override

- Applies to: Wardrobe implementation.
- Rule: Add no Script API code or `src/` feature folder, and do not override the player client entity, render controller, animation, or Behavior Pack `minecraft:player`.
- Agreement: Accepted
- Basis: [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md) Decision, "Use no Script API code or `src/` feature folder."
- Implementation: `tools/gen_wardrobe.py` generates the wearable items and their rendering assets.
- Verification: `tests/packs/wardrobe.test.ts` checks each item and its attachable. `tests/packs/playerOverride.test.ts` checks the existing player client entity against the vanilla fixture and the expected rider changes.

## Open issues

- How easy is it to scroll through an expanded wardrobe group of 30 to 100 pieces on an iPad? See [0263](../adr/0263-player-wardrobe-as-wearable-attachables.md#decision) for when to check and split by slot.
- Check glint on enchanted dyed pieces, dyeing in the crafting grid, and whether washing in a cauldron resets the dye.
- Check the first-person view, how the pieces appear to other players, and their appearance on mobile.
- Compare Persona and classic skins, including hair under wigs. Compare slim and wide arms for T-shirt sleeve fit. The expected overhang on slim arms is about one pixel.
- Check the pieces while walking, reclining in a beach chair, and riding a scooter. Check concealment in the roof tent and under an invisibility potion, including whether vanilla invisibility alone hides the pieces without `v.hide` (see [0206](../adr/0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md)).
- Check enchanting, anvil repair, and whether dropped pieces survive lava.

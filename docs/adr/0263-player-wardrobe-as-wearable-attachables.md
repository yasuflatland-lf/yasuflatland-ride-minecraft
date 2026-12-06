# 0263. Player wardrobe as wearable items with attachables

- Status: Proposed
- Acceptance condition: The device checks in the spike #2593 pass and the owner accepts the final check in #2602.
- Date: 2026-12-05
- Extends: [0047](0047-rename-to-yasuflatland-ride.md): attachables folder and suffix
- Related: [0001](0001-bedrock-addon-with-stable-script-api.md): stable APIs
- Related: [0093](0093-decorate-the-parked-camper.md): creative item catalog
- Related: [0031](0031-repaint-with-all-sixteen-dyes.md): vehicle repainting with dyes
- Related: [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md): occupant concealment
- Related: [0238](0238-lounge-pose-by-overriding-the-player-client-entity.md): player override and lounge pose
- Related: [0252](0252-budget-client-entity-texture-memory.md): texture memory budget
- Related: [0250](0250-scooter-rider-grip-pose-and-stepped-lean.md): scooter rider pose and lean

## Context

Bedrock has no stable API to read or change a player's skin or Persona. `PlayerSkinData` is available only in `@minecraft/server-gametest`, which 0001 forbids. Skin packs must be installed on each device, cannot be served by the BDS, and replace the Persona. Wearable items can draw attachables over the player's existing look. Extra render layers in a player client entity override are another option, but 0238 records an override that rendered Personas as Steve.

In Step 0 of #2593, the owner confirmed on a device that vanilla netherite armor follows both the lounge pose's `waist` rotation and the scooter lean's `root` roll at `l5` and `r5`. This result supports using the vanilla armor geometry as the template for wardrobe pieces.

In the creative inventory's `items` category, resort gear and building tools each have one group (`resort_gear` and `building_tools`), while camping gear has two, `camping_gear_inside` and `camping_gear_outside` ([0144](0144-split-camping-gear-into-inside-and-outside-groups.md)).

## Decision

Use wearable items with attachables in these armor slots:

| Slot  | Pieces                                     | Protection | Durability | Enchantment slot |
| ----- | ------------------------------------------ | ---------- | ---------- | ---------------- |
| Head  | Long-hair wig, twin-tail wig, ponytail wig | 3          | 407        | `armor_head`     |
| Chest | T-shirt                                    | 8          | 592        | `armor_torso`    |
| Legs  | Trousers, shorts                           | 6          | 555        | `armor_legs`     |
| Feet  | Boots, sandals, sneakers                   | 3          | 481        | `armor_feet`     |

The item IDs are `yasu_ride:long_hair_wig`, `yasu_ride:twin_tail_wig`, `yasu_ride:ponytail_wig`, `yasu_ride:t_shirt`, `yasu_ride:trousers`, `yasu_ride:shorts`, `yasu_ride:boots`, `yasu_ride:sandals`, and `yasu_ride:sneakers`. Each geometry is named `geometry.yasu_ride.<id>` using the ID without its namespace; each attachable is `attachables/yasu_ride/<id>.attachable.json`. Only one head piece can be worn at a time.

All pieces have enchantability 15, are repairable with `minecraft:netherite_ingot`, are fire resistant when dropped, and stack to one. The render controller uses the enchanted material for the enchantment glint.

Invisible wearers hide their pieces. Each attachable sets `v.hide = c.owning_entity->q.is_invisible` in `pre_animation`, and its render controller draws nothing when the variable is set. The pieces must honor the invisibility effect that the roof tent uses to conceal its occupant ([0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md)).

Each wig sets `variable.helmet_layer_visible = 0.0` in `scripts.parent_setup` to hide the wearer's hair layer. The inflate order is: skin hat layer 0.5 < wig; skin jacket and sleeve layers 0.25 < T-shirt; skin pants layer 0.25 < trousers and shorts < boots, sandals, and sneakers.

Mirror the vanilla `geometry.player.armor.*` hierarchy in Mojang's `bedrock-samples/models/entity/player_armor.json`. The top-level bone is `waist`, with no `root` bone. The following pivots are in model coordinates.

| Bone       | Parent  | Pivot         |
| ---------- | ------- | ------------- |
| `waist`    | None    | `[0,12,0]`    |
| `body`     | `waist` | `[0,24,0]`    |
| `head`     | `body`  | `[0,24,0]`    |
| `rightArm` | `body`  | `[-5,22,0]`   |
| `leftArm`  | `body`  | `[5,22,0]`    |
| `rightLeg` | `body`  | `[-1.9,12,0]` |
| `leftLeg`  | `body`  | `[1.9,12,0]`  |

Each standalone geometry declares the ancestors of every bone it uses. Wigs and footwear use cubeless `waist` and `body` bones. Trousers and shorts use a cubeless `waist`, and their `body` bone carries the waistband cube. Keeping the pivots and cube coordinates preserves the rest pose.

Reuse the vanilla `animation.armor.*.offset` animations, which read `armor_offset` locators, to fit Persona proportions (MCPE-176054). Select the player branch with `query.owner_identifier == 'minecraft:player'`.

Put the pieces in the creative catalog group `wardrobe` in the `items` category. Use an icon-only item of the add-on's own, `yasu_ride:wardrobe_icon`, as the group icon: a hand mirror with a lipstick in front of it. It has no `menu_category`, so it is hidden from the creative inventory and is not one of the nine pieces. MCPE-189368 (open when checked) reports that a custom group with a vanilla item as its icon failed to expand or collapse on Preview 1.21.60.24. Using an item of the add-on as the icon may avoid that problem. This is an inference the ticket does not test, and whether a hidden item can be a group icon is also unverified on a device. Provide no recipes or survival acquisition.

List wigs, tops, bottoms, then footwear, in the item ID order given above. Insert each new piece at the end of its own kind in the planned generator input `tools/wardrobe.json`. The creative catalog built by `tools/gen_item_catalog.py` (0093) preserves array order. When the group reaches about 30 pieces in total or any one kind reaches about 15, open the group on an iPad and scroll through it to find a piece in each slot. Split the group by slot if it is hard to scroll. These thresholds are a judgment call. The review found no documented limit on items per group or on the number of groups.

Make every piece dyeable with the item component `minecraft:dyeable` (item format 1.21.30 or later), without `default_color`, which would make the worn render ignore the dye (MCPE-237529). Players dye a piece in a cauldron of dyed water. The attachable uses format 1.21.30, a `dyed` material `entity_alphatest_change_color`, a `dyed_enchanted` material `entity_alphatest_change_color_glint` for the enchantment glint on a dyed piece, and a `dyed` texture, and the shared render controller picks them while the item's own armor slot reports a colour other than white: `variable.is_dyed` compares `query.armor_color_slot(<slot index>, 0..2)` with 1.0, where the slot index is 0 for head, 1 for chest, 2 for legs, and 3 for feet. Testing only the piece's own slot keeps a dyed piece in another slot from tinting it. The dyed texture is one shared grayscale 32-bit TGA with the same UV layout as the colour atlas, normalised so its brightest texel is 255, because the tint multiplies the texel. The dyed inventory icon is a grayscale PNG. In the spike for #2593 the owner dyed a wig in a cauldron on a device and the worn wig changed colour once the attachable used format 1.21.30 and the dyed icon was a PNG; the attachable then tested all four slot indices together, so the head index 0 and the indices 1 to 3 for the other slots are inferences from the documented chest example.

Shade the textures instead of filling them flat. Each swatch region uses three or four tones within about 12 percent luminance of its shade colour, in small patches, with a direction that suits the piece (vertical strands for hair, a faint weave for shirts and shorts, a diagonal twill for trousers, fine speckle for footwear) and a darker one-texel edge at seams and soles. The pattern is deterministic, seeded from the piece ID, and the mean colour of each region stays within a few percent of the piece colour in `tools/wardrobe.json`. The shading survives dyeing because the grayscale texture keeps the tone differences.

Use no Script API code or `src/` feature folder. Do not override `player.ce.json`, `player.rc.json`, `player.anim.json`, or the Behavior Pack `minecraft:player`.

## Alternatives considered

- Extra render layers in an overridden player client entity driven by entity properties would require a second vanilla override and a dressing menu, and would modify the file whose override caused the Persona-as-Steve bug. Reject it for that complexity and risk.
- A skin pack requires installation on each device, is not served by the BDS, replaces the Persona, and cannot provide 3D pieces. Reject it because it cannot preserve the player's look.
- Storing head pieces in other slots would not draw them on the correct body part and would break armor slot semantics. Reject it.
- Using the vanilla `equipment` groups would put the pieces at the ends of the helmet, chestplate, leggings, and boots groups. Players would have to browse four groups to assemble an outfit. Reject it.
- Shipping each colour as a separate item would multiply the pieces toward the split threshold above and still not let players choose a colour. Reject it in favour of dyeing.
- Splitting the wardrobe by slot is unnecessary for nine pieces. The inside camping gear group already holds 21 items, including the gear box, and the comparison found no add-on that splits clothing by slot. Reject it for now.
- Listing each piece both in a vanilla equipment group through its item `menu_category` and in the wardrobe catalog group would depend on Bedrock displaying both entries. Dual listing has not been verified on the dev BDS. Reject it for now.

## Consequences

- The pieces have no armor toughness or knockback resistance because no item component provides them; this limitation is accepted.
- Wigs hide Persona face pieces like other helmets (MCPE-182762). T-shirt sleeves fit wide arms and overhang slim arms by about one pixel.
- Only one head piece can be worn at a time, and a wardrobe piece occupies the slot that vanilla armor would use. An invisibility potion also hides the pieces.
- [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md) (Consequences) and the [camping gear spec](../specs/camping-gear.md) say invisibility hides armor and the held item. This design relies on the pieces hiding themselves through `v.hide`. The [wardrobe spec's Open issues](../specs/wardrobe.md#open-issues) records the unresolved conflict.
- The owner confirmed in #2593 that the spike pieces lose durability without script and disappear for a second player when the wearer is invisible. The owner's final check of the full wardrobe is pending in #2602.
- A fully white dye cannot be told apart from no dye, because `variable.is_dyed` compares each channel with 1.0.
- The dyed texture is grayscale, so painted details such as the T-shirt collar and the sneaker stripe are tinted with the rest of the piece. Keeping a detail uncoloured through a TGA alpha mask (255 tinted, 1 fixed) rests on one community source and is not used.
- The dyed entity texture is a TGA, which the pack tests index separately from PNG; the colour atlas and the dyed texture are each 128x128 so that the shaded faces of all pieces fit, which adds 96 KiB to the budget in [0252](0252-budget-client-entity-texture-memory.md). The shared atlas, the dyed texture, and every geometry use the same size.
- Resource Pack changes require a version bump and a server restart under 0015.

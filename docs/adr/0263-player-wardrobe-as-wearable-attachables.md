# 0263. Player wardrobe as wearable items with attachables

- Status: Proposed
- Acceptance condition: The device checks in the spike #2593 pass and the owner accepts the final check in #2602.
- Date: 2026-12-05
- Extends: [0047](0047-rename-to-yasuflatland-ride.md): attachables folder and suffix
- Related: [0001](0001-bedrock-addon-with-stable-script-api.md): stable APIs
- Related: [0093](0093-decorate-the-parked-camper.md): creative item catalog
- Related: [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md): occupant concealment
- Related: [0238](0238-lounge-pose-by-overriding-the-player-client-entity.md): player override and lounge pose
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

Put the pieces in the creative catalog group `wardrobe` in the `items` category. Use the add-on's own `yasu_ride:long_hair_wig` as the icon. MCPE-189368 (open when checked) reports that a custom group with a vanilla item as its icon failed to expand or collapse on Preview 1.21.60.24. Using a wardrobe item as the icon may avoid that problem. This is an inference the ticket does not test. Provide no recipes or survival acquisition.

List wigs, tops, bottoms, then footwear, in the item ID order given above. Insert each new piece at the end of its own kind in the planned generator input `tools/wardrobe.json`. The creative catalog built by `tools/gen_item_catalog.py` (0093) preserves array order. When the group reaches about 30 pieces in total or any one kind reaches about 15, open the group on an iPad and scroll through it to find a piece in each slot. Split the group by slot if it is hard to scroll. These thresholds are a judgment call. The review found no documented limit on items per group or on the number of groups.

Use no Script API code or `src/` feature folder. Do not override `player.ce.json`, `player.rc.json`, `player.anim.json`, or the Behavior Pack `minecraft:player`.

## Alternatives considered

- Extra render layers in an overridden player client entity driven by entity properties would require a second vanilla override and a dressing menu, and would modify the file whose override caused the Persona-as-Steve bug. Reject it for that complexity and risk.
- A skin pack requires installation on each device, is not served by the BDS, replaces the Persona, and cannot provide 3D pieces. Reject it because it cannot preserve the player's look.
- Storing head pieces in other slots would not draw them on the correct body part and would break armor slot semantics. Reject it.
- Using the vanilla `equipment` groups would put the pieces at the ends of the helmet, chestplate, leggings, and boots groups. Players would have to browse four groups to assemble an outfit. Reject it.
- Splitting the wardrobe by slot is unnecessary for nine pieces. The inside camping gear group already holds 21 items, including the gear box, and the comparison found no add-on that splits clothing by slot. Reject it for now.
- Listing each piece both in a vanilla equipment group through its item `menu_category` and in the wardrobe catalog group would depend on Bedrock displaying both entries. Dual listing has not been verified on the dev BDS. Reject it for now.

## Consequences

- The pieces have no armor toughness or knockback resistance because no item component provides them; this limitation is accepted.
- Wigs hide Persona face pieces like other helmets (MCPE-182762). T-shirt sleeves fit wide arms and overhang slim arms by about one pixel.
- Only one head piece can be worn at a time, and a wardrobe piece occupies the slot that vanilla armor would use. An invisibility potion also hides the pieces.
- [0206](0206-seat-the-roof-tent-occupant-on-a-rideable-seat.md) (Consequences) and the [camping gear spec](../specs/camping-gear.md) say invisibility hides armor and the held item. This design relies on the pieces hiding themselves through `v.hide`. The [wardrobe spec's Open issues](../specs/wardrobe.md#open-issues) records the unresolved conflict.
- The owner confirmed in #2593 that the spike pieces lose durability without script and disappear for a second player when the wearer is invisible. The owner's final check of the full wardrobe is pending in #2602.
- Resource Pack changes require a version bump and a server restart under 0015.

# 0152. A two-seat folding camp table

- Status: Proposed
- Acceptance condition: owner decision pending (see #1193)
- Superseded in part by: [0168](0168-a-dutch-oven-and-a-grill-for-the-fire-pit.md): the top holds a Dutch oven
- Superseded in part by: [0185](0185-put-things-on-the-camp-table-instead-of-sitting-at-it.md): the two seats, the Sit interaction, and "does not accept placed items"
- Extended by: [0169](0169-a-lantern-for-the-oil-lamp-and-a-noga-chair.md)
- Extended by: [0185](0185-put-things-on-the-camp-table-instead-of-sitting-at-it.md): the camp table
- Date: 2026-10-26
- Extends: [0122](0122-a-low-chair-to-sit-on-outside-the-vehicles.md): outside camping gear
- Extends: [0144](0144-split-camping-gear-into-inside-and-outside-groups.md): inside and outside catalog groups

## Context

The camp needs a table matching the supplied photographs: a long bamboo-colored wooden top and black folding X legs. The owner wants two people to sit beside each other without changing the photographed table's appearance. Low Chairs remain separate items. The table does not accept placed items or blocks on its top.

## Decision

- Add `yasu_ride:camp_table_item` to the Camping Gear (Outside) group and craft it from bamboo planks, a stick, and iron ingots. It places `yasu_ride:camp_table` on the top of a block outside vehicle space.
- The table uses a Script API entity so it can provide two `minecraft:rideable` seats, with the same Sit interaction as the Low Chair. Both seat positions have equal height and depth and differ only along the long axis. No seat or bench geometry is added to the table model.
- Its 30 px long tabletop accommodates two 12 px wide Low Chairs side by side with a gap. The seat centers are 14.4 px apart along that length.
- Snap its yaw to quarter turns. Center the entity at the boundary of two adjacent ground cells so two Low Chairs placed in front of those cells line up under the ends of the tabletop. Use the two offsets in `TABLE_SPEC` and the shared grid footprint helpers for centering and clearance. Extend from the pressed column toward positive x at yaw 0 or 180 degrees, and toward positive z at the other quarter turns. Check each ground cell for add-on room blocks before checking its two clearance cells for air and vehicle space. Finish the pressed column before checking its neighbor. Refuse a second nearby table. Take the item only after the placement checks pass in Survival. A failed spawn refunds any item taken and removes any partially configured entity.
- Three quick hits recover the item while neither seat is occupied. Hits while occupied do not advance the counter. Its model and wood-grain texture are generated and previewed with `pnpm model`.
- Keep the table in `camp`; no `vehicle` feature imports are needed. Resource Pack version 0.1.135 and the Behavior Pack dependency advance together.

## Consequences

Two players can choose the same table and sit side by side, while Low Chairs can also be placed separately. The seat positions may need visual tuning against the players and chairs on a PC and a touch client. The table's entity does not provide a block placement surface; this matches the requested behavior. Its collision box is square even though the tabletop is long, as with other Bedrock entities (0009).

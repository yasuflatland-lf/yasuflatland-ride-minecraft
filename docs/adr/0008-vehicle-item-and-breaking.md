# 0008. Placing and picking up vehicles

- Status: Accepted
- Superseded in part by: [0036](0036-paint-by-hitting-with-a-dye.md): hits made while holding a dye
- Extended by: [0122](0122-a-low-chair-to-sit-on-outside-the-vehicles.md): placing from an item and taking back with three hits
- Date: 2026-10-10

## Context

In survival, players should be able to obtain a vehicle and put it away. The vehicle is invulnerable (0006), so ordinary attacks cannot break it. For picking it up we compared "sneak + use with an empty hand", "sneak + punch", and "breaks after a few punches", and chose punching to pick it up, the same as minecarts and boats.

The requirements did not say what happens when the vehicle is broken with occupants inside, or when an occupant punches their own vehicle.

## Decision

- The vehicle item is crafted. Using it on the ground consumes one item and places one vehicle
- Count punches on each vehicle separately for each player. On the same player's third punch, remove the vehicle and drop one vehicle item. The count is a tuning value
- The shared `TakeBackByHits` component now keeps the count for each player on each vehicle, and the vehicle aggregate only checks occupancy.
- Detect punches with `world.afterEvents.entityHitEntity`. Keep the vehicle's `damage_sensor` cancelling all damage
- While the vehicle has occupants, punches are not counted (it does not break). So an occupant punching their own vehicle does not break it
- If more than 100 ticks pass between a player's counted punches on that vehicle, their next punch starts a new count

## Consequences

- A vehicle can still be broken by accident during combat. A vehicle with occupants does not break, so it never breaks while being driven
- The crafting ingredients are decided in the implementation plan. Sub-project 3 replaces this recipe with a Workstation recipe
- Whether `entityHitEntity` fires for attacks on a vehicle whose damage is cancelled is to be confirmed at the start of implementation

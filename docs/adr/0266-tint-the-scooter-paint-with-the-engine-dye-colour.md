# 0266. Tint the scooter paint with the engine dye colour

- Status: Accepted
- Date: 2026-12-12
- Supersedes in part: [0076](0076-per-kind-default-paint.md): verifying the scooter's default paint by dye index
- Supersedes in part: [0252](0252-budget-client-entity-texture-memory.md): scooter paint storage and preview colour
- Extends: [0251](0251-add-the-scooter-kind.md): scooter paint rendering

## Context

The scooter's fifteen 1302 x 1204 paint atlases repeated the same shading and cutouts. One more atlas would cost 6,270,432 decoded bytes, more than the 5,326,336 bytes left in the pack budget (0252).

On 2026-12-12 the owner compared three methods on an iPad with Vibrant Visuals on. The render controller's `color` field with `entity_alphatest_change_color` left the custom entity untinted, consistent with MCPE-183985. The `minecraft:color` component with that material applied the vanilla dye colour, preserved face shading and responded to day and night. The controller's `overlay_color` with `entity_alphatest` accepted arbitrary RGB and followed the light, but flattened the shading across faces.

## Decision

For the scooter, ship one shaded ivory paint atlas with binary alpha and uniform MER [0, 0, 90]. Use `entity_alphatest_change_color` for the paint pass. Each paint group sets the saved `minecraft:variant` and the corresponding Bedrock `minecraft:color` dye index. The base entity, khaki (variant 0) and white all use white dye index 0. The preview multiplies the ivory texels by the white dye RGB. Fixed surfaces and lamps retain their own textures and materials.

The sports boat multiplies a shaded neutral atlas by the engine dye colour for fourteen variants. Use greys 207, 234 and 114 for the base, highlight and groove. The base minimizes mean CIELAB difference among neutral greys. A per-channel fit gave white a blue cast. The groove keeps the 0.55 dark ratio. The owner accepted the shift toward vanilla dye colours on 2026-12-15.

Keep the default and explicit black slots on the same baked atlas (0076). Black dye would darken the (48, 48, 50) highlight to about (27, 27, 30). Both atlases use uniform MER [0, 0, 16]. Removing thirteen stored atlases saves 6.5 MiB. Device checks for the boat tint and previously painted boats remain pending.

## Consequences

Scooter paint is the vanilla dye colour multiplied by ivory. The SUV also multiplies a shaded atlas by dye for variants 1 through 15. Its variant 0 selects a baked khaki atlas and plain alpha testing, preserving the custom default RGB (142, 128, 88). Both SUV paint textures use uniform MER [0, 0, 16]. Removing fourteen of the original scooter atlases saved 87,786,048 decoded bytes. The plate model now stores the ivory shading for every dye in one 1022 x 176 atlas (719,488 decoded bytes). Microsoft's [component documentation](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/entityreference/examples/entitycomponents/minecraftcomponent_color) describes vanilla entity use only. An engine update could break tint on custom entities.

The owner accepted the design on 2026-12-13 after checking the final build on an iPad and reporting no problem, without reporting individual checks. Tint was verified on the iPad in the earlier comparison. On the spike, previously painted red, blue and black scooters retained their colours on an uncleared world. On this build, checks on PC, with Vibrant Visuals off, and on an uncleared world with previously painted scooters remain unverified. PC is out of scope by owner decision.

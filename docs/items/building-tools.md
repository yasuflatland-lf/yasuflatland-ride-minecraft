# Building tools

The Building Tools group holds the Selection Wand with a crane icon, the Paste Rotate, Paste Place, Structure Placer, Build Undo, and Spawn Glass controls, the Blade Up/Down, Wide Blade, and Road Paver switches, the Warp Tool, and the Warp Block. In the creative Items tab, look after Sports Boat Equipment. Back to the [item groups](README.md).

| Icon                                                                     | Item             | Recipe                                                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Selection Wand](../images/items/building-tools/selection_wand.png)     | Selection Wand   | Shapeless, a stick and a copper ingot                  | Tap or right-click to select and build on foot or while riding. At idle, press the air for the utility menu.                                                                                                                                                                                                                                                                                                                       |
| ![Paste Rotate](../images/items/building-tools/paste_rotate.png)         | Paste Rotate     | Shapeless, a stick and flint                           | With a box selected, use Paste Rotate to turn the blocks clockwise by 90 degrees. The rotated box stays selected, and Build Undo restores one turn at a time. While aiming a paste, the same item turns the clipboard preview.                                                                                                                                                                                                     |
| ![Paste Place](../images/items/building-tools/paste_place.png)           | Paste Place      | Shapeless, a stick and a clay ball                     | Use it to place a copy or structure at the preview position, just like a sneak air press with the wand. It does not turn on build mode.                                                                                                                                                                                                                                                                                            |
| ![Structure Placer](../images/items/building-tools/structure_placer.png) | Structure Placer | Shapeless, a paper and a copper ingot                  | Choose a structure to preview it in front of you. Use Place here to build it. Available in the Ride Toolbox and creative Building Tools group.                                                                                                                                                                                                                                                                                     |
| ![Build Undo](../images/items/building-tools/build_undo.png)             | Build Undo       | Shapeless, a stick and a slime ball                    | Use it to undo the last edit without opening a menu. Paste aiming and the clipboard stay after the undo; with nothing to undo it says so on the action bar.                                                                                                                                                                                                                                                                        |
| ![Spawn Glass](../images/items/building-tools/spawn_glass.png)           | Spawn Glass      | Shapeless, a stick and glass                           | Use it while flying to set the block at your feet to glass so you can tap it with the wand to set a height. Placement is refused in protected cells. It cannot be undone and consumes nothing from your inventory.                                                                                                                                                                                                                 |
| ![Blade Up/Down](../images/items/building-tools/blade_switch.png)        | Blade Up/Down    | Shapeless, a lever and an iron ingot                   | Hold it while driving the bulldozer and use it (right-click on PC, long press on mobile) to raise or lower the blade; a held press switches once ([ADR 0138](../adr/0138-raise-and-lower-the-bulldozer-blade.md)). While you hold it, the cab monitor shows UP or DOWN for the blade ([ADR 0139](../adr/0139-show-the-held-tool-on-the-cab-monitor.md)). It keeps its `yasu_ride:blade_switch` ID. It does not turn on build mode. |
| ![Wide Blade](../images/items/building-tools/wide_blade_switch.png)      | Wide Blade       | Shapeless, a lever and two iron ingots                 | Hold it while driving the bulldozer and use it to switch between the normal and the wide blade. The monitor shows NORM or WIDE; it cuts and rams twice as wide ([ADR 0180](../adr/0180-a-wide-bulldozer-blade.md)).                                                                                                                                                                                                                |
| ![Road Paver](../images/items/building-tools/road_paver_switch.png)      | Road Paver       | Shapeless, a lever, an iron ingot, and a cobblestone   | Hold it while driving the bulldozer and use it to turn the paver on or off. The monitor shows OFF or ON; while on, the bulldozer lays the block in your selected slot behind it, and the block is not consumed ([ADR 0181](../adr/0181-a-road-paver-on-the-bulldozer.md)).                                                                                                                                                         |
| ![Warp Tool](../images/items/building-tools/warp_tool.png)               | Warp Tool        | Shapeless, a compass and a copper ingot                | Use it to open the list of warp points and teleport to one. The Warp Block, placed from the same group, registers a point and opens the same list when right-clicked ([ADR 0249](../adr/0249-shared-warp-points-with-a-block-and-a-tool.md)).                                                                                                                                                                                      |
| ![Warp Block](../images/items/building-tools/warp_block.png)             | Warp Block       | Shapeless, an ender pearl, an iron ingot, and redstone | Place it, name the point in the form that opens, and it registers a warp point. Tap or right-click for the list. Hit to rename (left-click, long press, or Creative break attempt). Get it back and remove the point with 3 or more taps in a row, at least 2 by one player ([ADR 0249](../adr/0249-shared-warp-points-with-a-block-and-a-tool.md)). Its top is a radar-style scope and its sides are a dark panel with one ring.  |

The wand flow is recorded in [ADR 0198](../adr/0198-one-build-wand-without-a-bulldozer.md) and the Build Wand design.

## Build mode

Holding the wand enters build mode after a short grace delay; putting it away leaves after a short delay, so flicking through the hotbar does not toggle it. No bulldozer is required. Outlines and previews appear without changing the camera.

## Selecting and building

Tap or right-click a block to set point 1 and choose that block's material. A blinking marker surrounds it and the action bar names the material. Aim at a block or at air to preview the end point. In air the end point follows a vertical plane through point 1. Press the wand to fix the base. For a rectangle or box, aim to set the height and press again to fix it. A line is selected as soon as you fix the end point. With a fixed selection, press the wand to open the menu. Edit height again reopens live height aiming for rectangles and boxes.

- Fill is available directly for every selection, including lines.
- Under Build shape, a vertical rectangle offers Fill and Frame.
- A horizontal rectangle offers Fill and Frame, and a box offers Fill, Faces only, and Walls only. Both also offer Gable roof, Hip roof, Cylinder, Sideways cylinder, Sphere, and Cube.

On iPad, a short tap on air sends nothing to the add-on. Air actions need a long press of about one second. A tap on a block works as usual.

Copy and Cut act immediately on the selected layers and enter paste aiming. A one-layer horizontal rectangle copies or cuts one layer. Cut empties the box and removes its animals and other entities without dropping items. [ADR 0203](../adr/0203-build-wand-paste-aiming.md)

For a roof, aim to choose its height from the lowest selected layer, press to confirm, then choose Fill or Hollow. Cylinder, Sideways cylinder, Sphere, and Cube open their contents menus at the selected height. Fill places every block in the shape. Hollow places a one-block shell. Cylinder, Sideways cylinder, and Cube also offer Tube, which leaves both ends open. Cancel from the contents menu returns to end-point selection. [ADR 0201](../adr/0201-build-wand-cylinder-and-cube.md)

After a build, its bounds stay selected and available for Copy. Build Undo restores the pre-build bounds while the build result is still selected. Paste Rotate turns a fixed selection in place, and Build Undo restores the previous blocks and box after each turn. [ADR 0245](../adr/0245-rotate-build-wand-boxes-with-the-engine-structure.md)

## Shaping terrain

With two points selected, open the wand menu and choose **Remove above** or **Fill below**. Both use the selected width and depth with no side limit. Read the height range before confirming. Neither edit has Undo.

- **Remove above** keeps the lower point's layer as the floor and clears all blocks above it up to the world ceiling except protected blocks and spaces. Chests and other containers disappear with their contents. Unsupported blocks can fall.
- **Fill below** uses the first block's material. It fills air and liquids connected to the higher point's layer, including pockets under overhangs. Sealed cavities stay empty. The wand refuses a fill over 134,217,728 cells. Multiply width × depth × layers, counting every layer from the dimension floor through the higher point, inclusive.

Unloaded parts wait until any player comes close enough to load them. The first wait sends a chat message. In build mode, the action bar shows how many blocks have changed and how many chunks are waiting to load. Progress is hidden while you aim to set a height or position a paste. If the job waits for 5 minutes without changing a block, it stops and reports the partial count in chat.

Choose **Stop terrain edit** at the top of the selection or utility menu to stop at once. You keep the selection and the changes so far. Leaving the server or changing dimension also ends the job. A restart or `/reload` clears it. To finish the remaining area, start a new edit.

## Utility menu and paste

From idle, press the wand on air to open the utility menu for applicable Copy, Undo, and Clear selection actions. After Copy or Cut, tap a block with the wand to set the target. The outline snaps to the ground under the clipboard footprint. The yellow mark shows the block you tapped. The white cube marks the snapped corner of the box.

The action bar shows the size, block count and rotation. When the outline is hidden, the hint says "Tap a block (press the air for the menu)". If the tool finds no ground under the footprint, tap another block to show the outline. When the outline is visible, the hint says "Tap the yellow mark again to paste (press the air for the menu)".

To paste, press the air with the wand and choose **Paste here**. You can also tap the yellow mark again after a short pause, sneak and use the wand in air, or use Paste Place. Repeat at another target as needed. [ADR 0203](../adr/0203-build-wand-paste-aiming.md)

The paste menu offers **Paste here** first when the outline is visible, followed by **New copy**, **End pasting**, and **Cancel**. Use Build Undo to undo an edit from this mode. Ending paste, switching to an unrelated item, dying, or changing dimensions discards the clipboard. A protected overlap refuses the paste. Undo after a paste or cut restores the whole box, including chest contents and animals.

Copy takes everything in the box: blocks and air, chest and other container contents, sign text, item frames, paintings, and animals and other entities, but not players or this add-on's vehicles. A paste replaces the whole destination box, including chests already there, and removes the animals and other entities in it first. Copying a chest with items and pasting it duplicates those items ([ADR 0243](../adr/0243-copy-the-build-wand-box-as-an-engine-structure.md), Proposed).

## Placing a structure

1. Hold Structure Placer and right-click a block or the air on PC, or tap a block or long press in air on iPad. The picker lists up to 40 packs (`Pack: <name>`), then up to 40 world-saved and remembered structures outside those packs, then **Type a name**. Choose a pack to see up to 100 of its structures. Choose **Back** to return.

   If a structure is missing, use **Type a name** to load it by its identifier. A hand-made pack may announce more than 100 structures, or another add-on may skip announcements. The picker remembers the name while it can still find the structure. Names in listed packs stay off the first screen.

2. Choose a structure. If someone has turned it before, the outline appears at once with the remembered front facing you. You can place it right away.

   Otherwise the action bar shows "Reading..." and the preview stays hidden while the placer looks for doors. The side with the closest door faces you. Ties favor more door blocks, then the lowest door, then south, west, north and east in that order. Without a door, the original south side faces you.

   You can tap to move the spot while reading. If the placer is still looking for doors, wait for the preview before placing, turning, raising or lowering the structure. The largest structures can take more than a minute to read.

3. Walk around to inspect the preview. The near edge starts two blocks ahead, leaving one empty block. The bottom starts at your feet plus the remembered height offset. A yellow line on the ground marks the front.

   Once the placer finishes reading, a translucent building shows the approximate shapes and colors of the blocks. The outline stays while blocks appear or if any are missing. If the preview needs more than 1,700 shown blocks, or would exceed that allowance shared by all players, you get only the outline.

   The preview stays put as you walk. To move it, stand where you want to aim, face the site and tap any block with Structure Placer or Selection Wand. Even tapping the same block again only moves the preview in front of you. Tapping never places the structure.

4. Press the air with either tool to open the placer menu. Choose **Rotate 90°** or use Paste Rotate to turn clockwise and remember the new front. **Raise** and **Lower** move the preview one block at a time. These adjustments keep your original aiming spot. The menu reopens after each adjustment.

5. Choose **Place here** while the preview is visible. You can also pause briefly and use Paste Place or press the air while sneaking. Build Undo restores the whole box, including chest contents and animals.

The action bar shows the structure name and size. While the preview is visible, it says "Press the air and choose Place here" and "Tap a block to move it in front of you". After placement or Undo of a placement, the preview disappears and the structure stays chosen. The hint changes to "Tap a block to show it in front of you" and "Press the air for the menu". To finish or switch structures, press the air and choose **End pasting** or **Choose another structure**.

A placement that overlaps a vehicle or its space, a tent or its space, or a block laid by the add-on is refused as a whole. Otherwise, it replaces the whole destination box, including chests already there, and removes the animals and other entities in it first.

The structure stays saved when you end pasting. Only turning saves a front. Saved fronts and height offsets are shared for each structure across players in the world. Structures can be as large as the engine allows (64 x 384 x 64); a very large placement or Undo stops the server for several seconds. See [ADR 0272](../adr/0272-place-loaded-structures-centered-in-front-of-the-player.md).

## What is never edited

Vehicles and their space, tents and their space, and blocks laid by the add-on are kept by every edit. A paste or cut that overlaps them is refused as a whole. Shapes, roofs, solids, Stairs, Terrace, Fill below, and Spawn Glass also keep containers, signs, hanging signs, spawners, vaults, command blocks, structure blocks, and jigsaws. Undoing a build keeps these blocks too. Remove above clears these blocks unless they are in a protected space or laid by the add-on. Paste and Cut replace or empty the whole box. Undoing either restores the whole box.

## Limits

- A shape edit covers at most 100,000 blocks. Borrowed structure placement has no volume limit beyond the engine limit.
- A copy or cut covers at most 32,768 blocks, and at most 64 blocks along X and Z.
- Each player keeps one history of up to 10 edits for Undo, shared across builds, pastes, cuts, and rotations.
- Roof height is capped at 300 percent of the long side and the world height. The edit limit is checked when you confirm the contents.

## Survival and reload

Building and pasting take no inventory blocks in any game mode, and undo gives none back. Selections, copied blocks, and undo history are kept only in memory, so they are lost on reload and when you leave the world.

# 0262. Tap to place the Build Wand paste box and stair goal

- Status: Proposed
- Acceptance condition: Implement tap targeting and verify it on PC and iPad.
- Extended by: [0272](0272-place-loaded-structures-centered-in-front-of-the-player.md): tap placement of a clipboard
- Date: 2026-11-27
- Supersedes in part: [0203](0203-build-wand-paste-aiming.md): Decisions 2, 3, 5 and 10 on paste targeting, placement and orientation
- Supersedes in part: [0254](0254-build-wand-stairs-and-terrace.md): Decision 3's gaze goal

## Context

On iPad, dragging turns the camera, so its center ray can jump between near and far blocks. Paste aiming follows that ray, and its face-dependent corner (0203 Decision 10) makes the resulting box difficult to predict. Stair and Terrace goals also follow the ray. A block tap already reports the block under the finger through `playerInteractWithBlock` (0203 input spike table), and selection points are already chosen by tapping.

After a player tapped to aim a copied clipboard, the action bar kept asking for a tap. Nothing marked the block to tap again.

## Decision

1. **Target.** A Build Wand block tap sets the target for a copied clipboard in paste aiming and the stair or terrace goal in stair aiming. A PC right click on a block is the same tap. Neither flow follows the camera ray. For a borrowed structure, a tap takes a new spot in front of the player (0272 Decision 4).
2. **Confirm.** For a copied clipboard or a stair or terrace goal, tapping a different block moves the target. Tapping the same block, in the same dimension and cell with the face ignored, confirms it: paste writes the world, and Stairs or Terrace opens its contents form. A press confirms only after more than `BUILD_SPEC.tapConfirmQuietTicks` (8) ticks with no wand press event or, for paste, Paste Place press event, so one held press cannot both set and confirm. Paste Place, a sneak air press in paste aiming, and a plain air press in stair aiming with a goal set also confirm the current target. With no target, these actions show a "tap where to place" message. For a copied clipboard, a plain air press opens the paste menu. It offers Paste here when a target is shown. Paste here commits the same paste as a retap, including a fresh ground probe and all checks. Opening the form already separates the presses, so Paste here needs no quiet-tick gap. For a borrowed structure, use Place here, Paste Place or a sneak air press (0272 Decision 1). A retap never places it.
3. **Anchor.** The paste anchor is the X/Z corner of the copied box that held point 1, the first selection tap, turned with the box. It is on the box's bottom layer, in the cell next to the tapped face. Ground snapping then applies, and a white cube marks the snapped anchor corner. A copy with no taps uses the near-left corner as seen from the copy-time facing. This replaces the face-based growth of 0203 Decision 10; a side-face tap may give a box that covers the tapped wall.
4. **Facing.** For a copied clipboard, read paste facing once at the first tap of each fresh target after entering paste aiming, placing, or undoing a paste, and keep it across retaps. After that, only Paste Rotate turns the box; Paste Rotate turns made before the paste are kept. A borrowed structure takes its facing from the spot (0272 Decision 4).
5. **After paste.** A successful paste stays in paste aiming with no target and does not select the pasted box. Build Undo restores the destination and clears any newly set target and locked facing while paste aiming. For a borrowed structure, placement and Undo clear the spot (0272 Decision 4).
6. **PC routing.** The block route wins over `itemUse` from the same click. A sneak right click on a block is a plain tap.
7. **Action bar and tap mark.** Base the hint on whether a target is shown. With a copied clipboard and no target shown, prompt the player to tap a block. When the target is shown, mark the tapped block in yellow and tell the player to tap the yellow mark again to paste. Keep the white cube on the snapped anchor corner. Both hints mention the air press for the menu. For a borrowed structure, prompt the player to tap a block to show it in front of them, or, when shown, to press the air and choose Place here or tap a block to move it. While reading, report that status instead. The yellow line marks the front of the structure (0272 Decision 5).

## Alternatives considered

- For a copied clipboard, a box in front of the feet would require walking to align it and does not fit the stair goal.
- Place-then-nudge items allow precise adjustment but are slow and occupy hotbar slots.
- A touch crosshair is a player setting the add-on cannot force and still aims at the screen center.
- Short air taps send no event on iPad.
- Facing that keeps following the camera after a tap would turn a target while the player looks around.
- Selecting the pasted box after a paste would interrupt continuous paste aiming.

## Consequences

Targets remain fixed while the player looks around, and copied clipboard and stair aiming share a tap-and-confirm interaction. Block taps require interaction reach; iPad reach still needs measurement. Ground snapping can move the anchor vertically, and a side-face placement can cover the tapped wall, so the preview must show the resulting box and anchor before confirmation. Editing a pasted box requires selecting it again. Device checks must verify event routing, held presses, and the interaction on PC and iPad before acceptance.

# 0253. Persistent build selection and tool swapping

- Status: Proposed
- Acceptance condition: the Build Wand persistent selection series is finished and its device check passes
- Date: 2026-11-19
- Supersedes in part: [0229](0229-open-build-utilities-with-a-plain-air-press.md): the plain air press in idle opening the utility menu, replaced by a wand press opening the menu while a selection exists
- Supersedes in part: [0245](0245-rotate-build-wand-boxes-with-the-engine-structure.md): rotate mode and the Rotate box menu entry
- Extends: [0198](0198-one-build-wand-without-a-bulldozer.md)
- Related: [0230](0230-cut-a-selection-with-the-build-wand.md): Cut stays a menu entry

## Context

The original wand opened the shape menu when the player fixed the second point. To rotate a box, the player chose a menu entry and entered a mode that had to be finished before switching tools. The selection should instead remain available while the player switches between build tools, on both PC and touch devices.

The approved persistent selection design describes the intended interaction and the delivery series. The current implementation and build tools specification remain authoritative until the corresponding behavior changes are delivered.

## Decision

1. A selection is per-player session state independent of the held tool. Two taps at the same height start live height aiming for a horizontal rectangle. A line, a single cell (both taps on the same cell), or a span between taps at different heights is selected as soon as the second point is fixed. The selected span starts at the lower tap, and the selection height limit caps its upper layer. Both original taps remain available. The same rule applies when the second tap fixes a virtual endpoint. The gaze leaves the selected span fixed. Edit height again lets the player set its height by gaze. Confirming live height selects the box and opens the root shape menu. Each time live height aiming starts, the action bar tells the player to look up or down and tap to confirm. The live outline keeps the footprint and lower layer fixed. Aim height counts layers inclusively from the lower layer and measures the gaze rise or fall from the original top layer. Level gaze keeps the original span within the caps, and nearly vertical gaze retains the stored `liveHeight`. The top layer stays within the world height. Height is also capped by the copy volume for the footprint, with at least one layer. The wand confirms live height on an air or block press at either sneak state, and the block interaction is canceled. With a selection, a wand press in air or on any block opens the menu; dismissing the menu keeps the selection. A block press does not start a new selection, and sneaking does not change this gesture.
2. The selection ends when the player chooses Cancel, or holds an item other than the wand, Paste Rotate, Paste Place or Build Undo for the existing leave grace period. Switching among those four items keeps it. Entering paste aiming through Copy or Cut drops the selection; Paste Rotate retains its existing role in paste aiming.
3. With a selection, each Paste Rotate press rotates the real blocks one clockwise horizontal quarter turn about the box center and selects the rotated box. Each successful turn records one undo entry; Undo restores the previous box. A refused turn keeps the selection. The center rule, size limits, union-box protection and snapshot rules of 0245 still apply. Rotate mode and the Rotate box menu entry are removed.
4. The first root menu after a selection or height confirmation starts with Fill. On later opens for rectangles and boxes, Edit height again appears first and returns to live height with the current box height clamped to the selection height limit and a one-layer base at the box bottom. A press confirms the new height. Dismissing the menu retains the old height. Copy and Cut use the selected box; Cut remains a menu entry and enters paste aiming. Remove above keeps the lower tapped layer and clears above it. Fill below fills through the higher tapped layer. Both use the horizontal extent of the taps.
5. Cube, Cylinder, Sphere and Sideways cylinder fill the selected box without another height step. Gable and hip roofs retain their own height step, growing upward from the base layer and ignoring the selection's height. After building a shape, its built bounding box stays selected.

## Consequences

- Players can rotate a selection repeatedly and undo each turn without entering or finishing a separate mode. The session and press routing must retain the selection across tool switches, and Undo must restore the appropriate selection after rotation or shape building.
- Rotation still overwrites cells in the union of the old and new boxes under the safeguards in 0245. Other players' edits do not invalidate a player's selection.
- A rotation preview followed by a confirmation press was rejected because it doubles the presses; Undo covers an unwanted turn. The second tap leaves the menu closed so players can continue live height aiming on level ground or inspect the selected span before opening the menu.
- Check live height aiming, the fixed span from uneven taps, selected-block presses on touch, and rotation of a built cylinder on devices. Revisit the interaction if these checks show that the gestures or outline are unreliable or difficult to use.

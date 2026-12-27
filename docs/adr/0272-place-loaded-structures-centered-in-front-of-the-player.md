# 0272. Place loaded structures centered in front of the player

- Status: Proposed
- Acceptance condition: Implement the Structure Placer decisions and verify placement on PC and iPad.
- Date: 2026-12-22
- Extends: [0243](0243-copy-the-build-wand-box-as-an-engine-structure.md): the Undo snapshot size bound
- Extends: [0262](0262-tap-to-place-the-build-wand-paste-box-and-stair-goal.md): tap placement of a clipboard
- Related: [0245](0245-rotate-build-wand-boxes-with-the-engine-structure.md)

## Context

Structure packs from other authors place a building with `structure load <name> ~~~`. The engine puts the minimum corner (lowest X, Y and Z) of the rotated box at the given position, so the building extends east and south of the player. The pack's menu offers no way to turn it.

The Selection Wand's paste flow already provides tap placement, Paste Rotate, Paste Place, snapshot Undo and protection checks (0243, 0245, 0262). It anchors a corner, snaps to the ground, and owns its clipboard structure, deleting it on release. A player placing a loaded structure needs to see it in front of them with the entrance facing them as soon as its front is known.

### Findings on BDS 1.26.71.1

- `structureManager.place` and `/structure load` put the minimum corner of the rotated box at the given position. Contents turn clockwise seen from above, and X and Z sizes swap at 90 and 270 degrees.
- `getWorldStructureIds()` returns structures saved to the world or to memory, including `/structure save` results. `getPackStructureIds()` returned only the calling pack's own structures. Structures from another pack were absent from its results.
- `structureManager.get(name)` resolves a structure that neither list returns. A name without a namespace equals `mystructure:<name>`, and `Structure.id` is the full identifier.
- A structure is at most 64 x 384 x 64.

The measurements below are for one snapshot capture and one placement of a solid box, with no player connected.

| Size (X x Y x Z) | Blocks    | Capture time | Placement time |
| ---------------- | --------- | ------------ | -------------- |
| 64 x 64 x 64     | 262,144   | about 0.02 s | 0.6 to 0.7 s   |
| 64 x 192 x 64    | 786,432   | about 0.06 s | 1.7 to 3.4 s   |
| 64 x 384 x 64    | 1,572,864 | about 0.1 s  | 4.7 to 8.9 s   |

The server neither crashed nor logged a watchdog warning.

The [structure survey measurements](../specs/build-tools.md#structure-survey) from 2026-12-26 put server-side reading time at about 77 seconds for a 64 x 384 x 64 structure. The `yasu_build:test_survey` hook ran on the dev BDS in Docker on a Mac with no player connected, at 1,024 cells per tick. In play, simultaneous readers share that budget. On 2026-12-27, the owner found the wait acceptable on iPad and did not time "Reading..." on the device ([BT71](../manual-test.md#building-tools-adr-0198)).

## Decision

1. A new build tool `yasu_build:structure_placer` places structures. It is a separate item that reuses the paste flow (`pasteAim`), Paste Rotate, Paste Place and Build Undo. A plain air press opens the placer menu. When a target is shown, Place here confirms it with the same checks as a paste retap. Opening the form already separates the presses, so there is no quiet-tick gap. Paste Place and a sneak air press also confirm after more than eight quiet ticks (0262 Decision 2). A block tap always takes a new spot, even on the same block. It never confirms a structure.
2. The add-on bundles no structures. The picker lists structures saved to the world or to memory and this pack's own, excluding identifiers in the `yasu_build` and `yasu_ride` namespaces. The first form lists up to 40 distinct pack namespaces from announcements (ADR 0274) in name order without resolving names. Engine rows outside those packs follow in name order, then remembered typed names that still resolve, most recent first. These rows share a limit of 40 and skip duplicates. Choosing a pack shows up to 100 distinct structures from its engine rows and resolved announcements in name order, followed by Back. A listed pack's structures appear only inside it. Players can type an unlisted name. A name longer than 128 characters is treated as not found.
3. A chosen structure is borrowed. The session never deletes or modifies it. Only structures the session captured itself are deleted on release.
4. **Placement in front of the player.** Choosing a structure sets the spot to the player's feet cell and cardinal facing. The spot stays fixed as the player moves or looks around. Tapping any block takes a new spot from the player's current feet cell and facing, even while the structure is being read. Turning, raising and lowering keep the spot. The near edge of the rotated building is two cells ahead, leaving one empty cell between the player and the building. Center the width on the player's column. For an even width, put the spare column on the player's right. The bottom sits at the feet cell's Y plus the height offset. There is no ground snapping. After placement or Undo of a placement, the structure stays chosen and the spot clears.
5. **Front.** Read every chosen structure in slices for the ghost preview (0275). A front the player set by turning takes priority. Show the outline at once with that front facing the player and allow placement while reading. Otherwise use the read to find the entrance. This reverses the earlier choice not to detect the front. Until the read finishes, show no preview, show "Reading..." in the action bar and refuse placement, turns and height changes. Use the spot set at selection or by the latest tap.

   Count blocks whose type ID ends in `_door`, excluding trapdoors. Each door counts for its nearest outer side in the unrotated structure. Break equal distances in the order south, west, north, east. Among sides with doors, choose the side with the smallest door distance, then the most doors, then the lowest door, then the same order south, west, north, east. With no door, use south (+Z). Orient the building so that the chosen side faces the player at the spot. A yellow line on the ground marks the front side at any height offset.

   Paste Rotate and the placer menu's Rotate 90° turn the building one quarter clockwise and remember the resulting front, even with no spot. Only a turn sets a remembered front.
6. **Height offset.** Raise and Lower in the placer menu change the height offset by one block at a time within -64..64. The default is zero. Keep the spot fixed and remember the offset without setting a front. Refuse both actions while reading a structure with no remembered front.
7. **Memory.** Front, height offset and typed names live in one world dynamic property, `yasu_build:placer_memory`, shared by all players and keyed by the engine's full structure identifier. It keeps at most 64 structures and drops the least recently used. Unreadable content counts as empty. Only a player turn sets the stored front. A detected front stays out of memory. Store an unset front separately from south. A stored `south` from before this change counts as unset because the old format could not distinguish a default from a player choice.
8. Behavior in `pasteAim` follows the clipboard regardless of the held item. A borrowed clipboard is placed in front of the player and offers the placer menu with either the Structure Placer or the Selection Wand. A copied clipboard keeps today's corner anchor, ground snapping and paste menu. Holding the Structure Placer without a borrowed clipboard opens the picker on any press. Choosing a structure clears an unfinished selection and the confirmed box and replaces a copied clipboard (which is deleted as today). The choice is refused with `busy` while an edit runs. The Structure Placer counts as held only in `pasteAim` and never enters build mode by itself.
9. No volume limit applies to a borrowed structure. Anything the engine can hold (64 x 384 x 64) may be placed. `BUILD_SPEC.maxCopyVolume` keeps applying to Copy and Cut only.
10. After a borrowed structure is placed, every Warp Block inside the placed box becomes air, because a pasted Warp Block has no warp registration. The protection check before placement refuses a box that already holds a Warp Block, so any Warp Block found afterwards came from the structure.
11. Placement uses the existing snapshot Undo, protection checks and one-edit-at-a-time rule unchanged.
12. The item is handed out through the Ride Toolbox's Building Tools group and the creative Building Tools group, directly after Paste Place, and has an always-unlocked shapeless recipe of one paper and one copper ingot. It works in Survival.

## Consequences

- Undo snapshots can contain up to 1,572,864 blocks, with up to ten snapshots per player. This replaces the snapshot size bound stated in 0243.
- The largest placement or Undo stops the whole server for about 5 to 9 seconds. These timings were measured with no player connected and cover the structure placement only. Paste and snapshot Undo also check protection for every cell of the box in the same tick before placement; the cost of that check at 64 x 384 x 64 has not been measured.
- A structure from another add-on needs its name typed once if the add-on does not announce it.
- Remembered front and height are shared by all players of a world. A turn by one player overrides door detection for the next player who chooses that structure. With no remembered front, the player waits for the read before seeing the building or placing it.
- If a structure is deleted while held, the next placement reports `pasteFailed`.

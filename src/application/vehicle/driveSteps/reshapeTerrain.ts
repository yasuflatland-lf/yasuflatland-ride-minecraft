import type { DriveStep } from "./context";

/**
 * 5. `clear`, when not empty, before the dock's cells are laid (ADR 0068).
 * 6. `cut`, when not empty, right after `clear` and before the move, so the
 *    body moves into the cleared strip on the same tick (ADR 0137).
 * 7. `pave`, when it has cells, right after `cut` and before the move, so the
 *    body moves onto a road laid on the same tick (ADR 0181).
 *    Then sync `shelter` every tick so moving clears the roof before motion (ADR 0270).
 */
export const reshapeTerrain: DriveStep = ({
  world,
  owed,
  snap,
  out,
  orders,
}) => {
  if (orders.clear.length > 0) world.clearBlocks(snap.id, orders.clear);
  owed.settle(snap.id, "clear");
  if (out.cut.length > 0) world.cutColumns(snap.id, out.cut);
  if (out.pave !== undefined && out.pave.cells.length > 0)
    world.pave(snap.id, out.pave);
  world.keepShelter(snap.id, out.shelter);
};

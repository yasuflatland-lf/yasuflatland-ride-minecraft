import { type Cell, cellCenter, cellOf } from "../../shared/cells";
import { searchExitCell } from "../../shared/exitSearch";
import type { Departure } from "./dock";

export function overflowExitCell(
  departure: Departure,
  isSafe: (feet: Cell) => boolean,
): Cell | undefined {
  const { boxes, exit } = departure;
  if (!exit) return undefined;
  // The room is still laid during boarding, so exclude its entire footprint.
  const excluded = (feet: Cell) => {
    const { x, z } = cellCenter(feet);
    return boxes.some(
      ({ min, max }) => x >= min.x && x < max.x && z >= min.z && z < max.z,
    );
  };
  return searchExitCell(cellOf(exit.origin), excluded, exit.search, isSafe);
}

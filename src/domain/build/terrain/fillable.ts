import { isOpenBlock } from "../../shared/keptBlocks";

export type CellRead = "unreadable" | "open" | "barrier";

export function readForFill(
  typeId: string | undefined,
  mayEdit: () => boolean,
): CellRead {
  if (typeId === undefined) return "unreadable";
  return isOpenBlock(typeId) && mayEdit() ? "open" : "barrier";
}

import {
  type BlockState,
  sameBlockState,
  sameBlockStateIgnoringDerived,
} from "../blockState";
import type { AppliedChange, EditKind, PlannedChange } from "./change";
import { isKeptState } from "./guard";

type WriteDecision = "unreadable" | "skip" | "conflict" | "unchanged" | "write";
type WriteOutcome = Exclude<WriteDecision, "write"> | "written";

export function decideWrite(
  before: BlockState | undefined,
  change: PlannedChange,
  mayEdit: () => boolean,
): WriteDecision {
  if (!before) return "unreadable";
  if (
    change.expected &&
    !sameBlockStateIgnoringDerived(before, change.expected)
  )
    return sameBlockState(before, change.after) ? "unchanged" : "conflict";
  if (sameBlockState(before, change.after)) return "unchanged";
  if ((change.mode !== "erase" && isKeptState(before)) || !mayEdit())
    return "skip";
  return "write";
}

export interface EditTally {
  changed: number;
  skipped: number;
  unreadable: number;
  readonly applied: AppliedChange[];
}

export function keepsUndoEntry(
  tally: Pick<EditTally, "changed" | "unreadable">,
): boolean {
  return tally.changed === 0 && tally.unreadable > 0;
}

export function tallyWrite(
  kind: EditKind,
  outcome: WriteOutcome,
  change: PlannedChange,
  before: BlockState | undefined,
): Omit<EditTally, "applied"> & { applied?: AppliedChange } {
  if (outcome === "written") {
    return {
      changed: 1,
      skipped: 0,
      unreadable: 0,
      applied:
        kind === "undoable" && before
          ? { cell: change.cell, before, after: change.after }
          : undefined,
    };
  }
  return {
    changed: 0,
    unreadable: outcome === "unreadable" ? 1 : 0,
    skipped:
      outcome === "conflict" ||
      (kind === "undo" && (outcome === "skip" || outcome === "unreadable"))
        ? 1
        : 0,
  };
}

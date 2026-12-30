// One block change as planned, as applied, and as recorded for undo.
import type { Cell } from "../../shared/cells";
import type { DimensionId } from "../../shared/ids";
import { AIR, type BlockState } from "../blockState";
import type { SelectionChange } from "../history/selectionChange";

export type EditKind = "undoable" | "undo" | "irreversible";

export interface PlannedChange {
  readonly cell: Cell;
  readonly after: BlockState;
  readonly mode?: "erase";
  /** Required current state before writing; absent means unconditional. */
  readonly expected?: BlockState;
}

export function eraseChange(cell: Cell): PlannedChange {
  return { cell, after: AIR, mode: "erase" };
}

export const SCAN_STEP = Symbol("scan");
export const WAIT_STEP = Symbol("wait");
export type PlanStep = PlannedChange | typeof SCAN_STEP | typeof WAIT_STEP;
export type StepReply = "unreadable" | undefined;
export type EditPlan = Iterable<PlanStep, void, StepReply>;

export interface AppliedChange {
  readonly cell: Cell;
  readonly before: BlockState;
  readonly after: BlockState;
}

export interface EditRecord {
  readonly keepEmpty?: true;
  readonly selection?: SelectionChange;
  readonly dimensionId: DimensionId;
  readonly changes: readonly AppliedChange[];
}

/** Requires the recorded `after` before restoring `before`, last change first. */
export function undoPlan(record: EditRecord): PlannedChange[] {
  return record.changes
    .map((c) => ({ cell: c.cell, after: c.before, expected: c.after }))
    .reverse();
}

export function unrestoredRest(
  record: EditRecord,
  restoredSteps: number,
): EditRecord {
  const finished = Math.min(record.changes.length, Math.max(0, restoredSteps));
  return {
    ...record,
    changes: record.changes.slice(0, record.changes.length - finished),
  };
}

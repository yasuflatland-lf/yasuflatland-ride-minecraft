// Applies queued edit plans in chunks, one shared budget per tick (ADR 0178).

import {
  type EditKind,
  type EditRecord,
  type PlannedChange,
  type PlanStep,
  SCAN_STEP,
  unrestoredRest,
} from "../../domain/build/edit/change";
import {
  decideWrite,
  type EditTally,
  keepsUndoEntry,
  tallyWrite,
} from "../../domain/build/edit/decideWrite";
import type { UndoEntry } from "../../domain/build/history/history";
import type { BuildSession } from "../../domain/build/session";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { BUILD_SPEC } from "../../domain/build/spec";
import { cellKey, cellOf } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { attempt } from "../shared/isolated";
import type { Logger } from "../shared/ports/logger";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback } from "./ports/feedback";
import type { BuildPlayers } from "./ports/players";
import { reportEditCompletion } from "./snapshotEdit";
import { unstuck } from "./unstuck";

type CellUndoEntry = Extract<UndoEntry, { kind: "cells" }>;
type EditSelection = Pick<EditRecord, "selection" | "keepEmpty">;

interface TickBudget {
  remaining: number;
}

interface Job {
  readonly playerId: PlayerId;
  readonly dimensionId: DimensionId;
  readonly selection: EditSelection;
  readonly plan: Iterator<PlanStep>;
  readonly kind: EditKind;
  readonly undoEntry?: CellUndoEntry;
  readonly tally: EditTally;
  finishedSteps: number;
  buriedOwner: boolean;
}

function recordOf(job: Job): EditRecord {
  return {
    dimensionId: job.dimensionId,
    changes: job.tally.applied,
    ...job.selection,
  };
}

export class EditJobs {
  private jobs: Job[] = [];

  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly world: BuildBlockWorld,
    private readonly feedback: BuildFeedback,
    private readonly log: Logger,
    private readonly players: BuildPlayers,
  ) {}

  /** Queues a plan for the player's running edit (BuildSession.beginEdit already succeeded). */
  start(
    playerId: PlayerId,
    dimensionId: DimensionId,
    plan: Iterable<PlanStep>,
    kind: EditKind,
    selection: EditSelection = {},
    undoEntry?: CellUndoEntry,
  ): void {
    this.jobs.push({
      playerId,
      dimensionId,
      plan: plan[Symbol.iterator](),
      kind,
      selection,
      undoEntry,
      tally: { changed: 0, skipped: 0, unreadable: 0, applied: [] },
      finishedSteps: 0,
      buriedOwner: false,
    });
  }

  /** Applies at most BUILD_SPEC.blocksPerTick plan steps (scans or writes) across all jobs, round robin, oldest job first. */
  step(): void {
    const budget: TickBudget = { remaining: BUILD_SPEC.blocksPerTick };
    while (budget.remaining > 0 && this.jobs.length > 0) {
      const share = Math.max(1, Math.ceil(budget.remaining / this.jobs.length));
      for (const job of [...this.jobs]) {
        if (budget.remaining <= 0) break;
        const session = this.repo.get(job.playerId);
        if (!session) {
          this.drop(job);
          continue;
        }
        this.repo.update(session, () => {
          const succeeded = attempt(
            () => this.run(job, session, budget, share),
            this.log,
            () => `build edit job for ${job.playerId} failed`,
          );
          if (!succeeded && this.jobs.includes(job)) {
            this.failJob(job, session);
          }
        });
      }
    }
  }

  private run(
    job: Job,
    session: BuildSession,
    budget: TickBudget,
    share: number,
  ): void {
    const occupant = this.players.occupantOf(job.playerId);
    const feet =
      occupant?.dimensionId === job.dimensionId ? occupant.feet : undefined;
    const occupiedCells = feet
      ? [cellKey(feet), cellKey(cellOf({ ...feet, y: feet.y + 1 }))]
      : [];
    const limit = Math.min(share, budget.remaining);
    for (let used = 0; used < limit; used++) {
      const next = job.plan.next();
      if (next.done) {
        this.finishJob(job, session);
        return;
      }
      budget.remaining--;
      if (next.value === SCAN_STEP) continue;
      this.apply(job, next.value, occupiedCells);
      job.finishedSteps++;
    }
  }

  private failJob(job: Job, session: BuildSession): void {
    this.drop(job);
    const entry = job.kind === "undo" ? job.undoEntry : undefined;
    const committed = attempt(
      () => {
        session.finishEdit(recordOf(job), job.kind);
        if (entry)
          session.putBackUndo({
            ...entry,
            record: unrestoredRest(entry.record, job.finishedSteps),
          });
      },
      this.log,
      () => `build edit history for ${job.playerId} failed`,
    );
    if (committed && entry) {
      attempt(
        () =>
          this.feedback.showMessage(job.playerId, { message: "undoFailed" }),
        this.log,
        () => `build edit feedback for ${job.playerId} failed`,
      );
    }
  }

  private finishJob(job: Job, session: BuildSession): void {
    this.drop(job);
    session.finishEdit(recordOf(job), job.kind);
    const retry =
      job.kind === "undo" && job.undoEntry && keepsUndoEntry(job.tally);
    if (retry) session.putBackUndo(job.undoEntry);
    attempt(
      () => {
        if (job.buriedOwner)
          unstuck(this.world, this.players, job.playerId, job.dimensionId);
      },
      this.log,
      () => `build edit unstuck for ${job.playerId} failed`,
    );
    attempt(
      () => {
        if (retry) {
          this.feedback.showMessage(job.playerId, { message: "undoFailed" });
          return;
        }
        reportEditCompletion(
          session,
          this.feedback,
          job.playerId,
          job.kind,
          job.tally.changed,
          job.tally.skipped,
        );
      },
      this.log,
      () => `build edit feedback for ${job.playerId} failed`,
    );
  }

  private apply(
    job: Job,
    change: PlannedChange,
    occupiedCells: readonly string[],
  ): void {
    const { dimensionId, kind, tally } = job;
    const { cell, after } = change;
    const before = this.world.stateAt(dimensionId, cell);
    const decision = decideWrite(before, change, kind, () =>
      this.world.mayEdit(dimensionId, cell),
    );
    const outcome =
      decision !== "write"
        ? decision
        : this.world.setState(dimensionId, cell, after)
          ? "written"
          : "skip";
    const { changed, skipped, unreadable, applied } = tallyWrite(
      kind,
      outcome,
      change,
      before,
    );
    tally.changed += changed;
    tally.skipped += skipped;
    tally.unreadable += unreadable;
    if (changed && occupiedCells.includes(cellKey(cell)))
      job.buriedOwner = true;
    if (applied) tally.applied.push(applied);
  }

  private drop(job: Job): void {
    this.jobs = this.jobs.filter((j) => j !== job);
  }
}

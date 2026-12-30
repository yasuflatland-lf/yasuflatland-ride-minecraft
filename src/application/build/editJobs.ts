// Applies queued edit plans in chunks, one shared budget per tick (ADR 0178).

import {
  type EditKind,
  type EditPlan,
  type EditRecord,
  type PlannedChange,
  type PlanStep,
  SCAN_STEP,
  type StepReply,
  unrestoredRest,
  WAIT_STEP,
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
import { showsTerrainProgress } from "../../domain/build/terrain/progress";
import { cellKey, cellOf } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { attempt } from "../shared/isolated";
import type { Logger } from "../shared/ports/logger";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback, BuildNotice } from "./ports/feedback";
import type { BuildPlayers } from "./ports/players";
import { reportEditCompletion } from "./snapshotEdit";
import { unstuck } from "./unstuck";

type CellUndoEntry = Extract<UndoEntry, { kind: "cells" }>;
type EditSelection = Pick<EditRecord, "selection" | "keepEmpty">;

export interface JobWatch {
  pendingChunks(): number;
}

interface TickBudget {
  readonly tick: number;
  remaining: number;
}

interface Job {
  readonly playerId: PlayerId;
  readonly dimensionId: DimensionId;
  readonly selection: EditSelection;
  readonly plan: Iterator<PlanStep, void, StepReply>;
  readonly watch?: JobWatch;
  reply: StepReply;
  lastChange?: number;
  wakeTick?: number;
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
    plan: EditPlan,
    kind: EditKind,
    selection: EditSelection = {},
    undoEntry?: CellUndoEntry,
    watch?: JobWatch,
  ): void {
    this.jobs.push({
      watch,
      reply: undefined,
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
  step(tick: number): void {
    this.jobs = this.jobs.filter((job) => this.repo.get(job.playerId));
    for (const job of this.jobs) job.lastChange ??= tick;
    const budget: TickBudget = { tick, remaining: BUILD_SPEC.blocksPerTick };
    while (budget.remaining > 0) {
      const ready = this.jobs.filter(
        (job) => job.wakeTick === undefined || tick >= job.wakeTick,
      );
      if (!ready.length) break;
      const share = Math.ceil(budget.remaining / ready.length);
      for (const job of ready) {
        if (budget.remaining <= 0) break;
        const session = this.repo.get(job.playerId);
        if (!session) {
          this.drop(job);
          continue;
        }
        this.updateJob(job, session, () =>
          this.run(job, session, budget, share),
        );
      }
    }
    if (tick % BUILD_SPEC.terrainProgressTicks === 0) this.reportProgress();
  }

  private reportProgress(): void {
    for (const job of this.jobs) {
      const { watch, playerId, tally } = job;
      if (!watch) continue;
      const session = this.repo.get(playerId);
      if (!session || !showsTerrainProgress(session)) continue;
      attempt(
        () =>
          this.feedback.showMessage(playerId, {
            message: "terrainProgress",
            count: tally.changed,
            pendingChunks: watch.pendingChunks(),
          }),
        this.log,
        () => `build edit progress for ${playerId} failed`,
      );
    }
  }

  stopTerrain(playerId: PlayerId): number | undefined {
    const session = this.repo.get(playerId);
    if (session?.runningEdit !== "terrain") return undefined;
    const job = this.jobs.find((job) => job.playerId === playerId);
    if (!job) return undefined;
    this.updateJob(job, session, () => this.finishJob(job, session, "stopped"));
    return job.tally.changed;
  }

  private updateJob(job: Job, session: BuildSession, change: () => void): void {
    this.repo.update(session, () => {
      const succeeded = attempt(
        change,
        this.log,
        () => `build edit job for ${job.playerId} failed`,
      );
      if (!succeeded && this.jobs.includes(job)) this.failJob(job, session);
    });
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
      const next = job.plan.next(job.reply);
      job.reply = undefined;
      if (next.done) {
        this.finishJob(job, session);
        return;
      }
      if (next.value === WAIT_STEP) {
        this.wait(job, session, budget.tick);
        return;
      }
      budget.remaining--;
      if (next.value === SCAN_STEP) continue;
      this.apply(job, next.value, occupiedCells, budget.tick);
      job.finishedSteps++;
    }
  }

  private notice(job: Job, notice: BuildNotice): void {
    attempt(
      () => this.feedback.showNotice(job.playerId, notice),
      this.log,
      () => `build edit notice for ${job.playerId} failed`,
    );
  }

  private wait(job: Job, session: BuildSession, tick: number): void {
    if (job.wakeTick === undefined) {
      let chunks = 0;
      attempt(
        () => {
          chunks = job.watch?.pendingChunks() ?? 0;
        },
        this.log,
        () => `build edit watch for ${job.playerId} failed`,
      );
      this.notice(job, { notice: "terrainWaiting", chunks });
    }
    if (tick - (job.lastChange ?? tick) >= BUILD_SPEC.terrainIdleTicks) {
      this.finishJob(job, session, "idle");
      return;
    }
    job.wakeTick = tick + BUILD_SPEC.terrainRetryTicks;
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

  private finishJob(
    job: Job,
    session: BuildSession,
    reason: "done" | "idle" | "stopped" = "done",
  ): void {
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
    if (reason === "stopped") return;
    if (reason === "idle") {
      this.notice(job, { notice: "terrainIdleEnd", count: job.tally.changed });
      return;
    }
    if (job.wakeTick !== undefined)
      this.notice(job, { notice: "terrainDone", count: job.tally.changed });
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
    tick: number,
  ): void {
    const { dimensionId, kind, tally } = job;
    const { cell } = change;
    const before = this.world.stateAt(dimensionId, cell);
    const decision = decideWrite(before, change, () =>
      this.world.mayEdit(dimensionId, cell),
    );
    const outcome =
      decision !== "write"
        ? decision
        : this.write(dimensionId, change)
          ? "written"
          : "skip";
    const { changed, skipped, unreadable, applied } = tallyWrite(
      kind,
      outcome,
      change,
      before,
    );
    if (decision === "unreadable") job.reply = "unreadable";
    if (changed) job.lastChange = tick;
    tally.changed += changed;
    tally.skipped += skipped;
    tally.unreadable += unreadable;
    if (changed && occupiedCells.includes(cellKey(cell)))
      job.buriedOwner = true;
    if (applied) tally.applied.push(applied);
  }

  private write(dimensionId: DimensionId, change: PlannedChange): boolean {
    const { cell, after } = change;
    return change.mode === "erase"
      ? this.world.erase(dimensionId, cell)
      : this.world.setState(dimensionId, cell, after);
  }

  private drop(job: Job): void {
    this.jobs = this.jobs.filter((j) => j !== job);
  }
}

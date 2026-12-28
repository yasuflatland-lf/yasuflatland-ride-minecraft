import { busyMessageOf } from "../../domain/build/session";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { terrainArea, terrainEditBox } from "../../domain/build/terrain/area";
import { readForFill } from "../../domain/build/terrain/fillable";
import { terrainPlan } from "../../domain/build/terrain/plan";
import type { TerrainRequest } from "../../domain/build/terrain/request";
import type { PlayerId } from "../../domain/shared/ids";
import type { EditJobs } from "./editJobs";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback } from "./ports/feedback";

export class ConfirmTerrain {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly feedback: BuildFeedback,
    private readonly jobs: EditJobs,
    private readonly world: BuildBlockWorld,
  ) {}

  execute({ playerId }: { playerId: PlayerId }): void {
    const session = this.repo.getOrCreate(playerId);
    const flow = session.flow;
    if (flow.kind !== "terrainConfirm") {
      this.feedback.showMessage(playerId, { message: "noSelection" });
      return;
    }
    if (session.isEditing) {
      // The form has closed and taps do nothing in terrainConfirm, so do not stay there.
      session.backToAiming();
      this.feedback.showMessage(playerId, {
        message: busyMessageOf(session.runningEdit),
      });
      return;
    }
    const { selection, taps } = flow;
    const { dimensionId, material } = selection;
    const area = terrainArea(selection.box, taps);
    const range = this.world.heightRange(dimensionId);
    const box = terrainEditBox(flow.op, area, range);
    if (flow.op === "removeAbove" && !box) {
      session.confirmBox(selection, taps);
      this.feedback.showMessage(playerId, {
        message: "editDoneCount",
        count: 0,
      });
      return;
    }
    session.confirmBox(selection, taps);
    this.feedback.showMessage(
      playerId,
      flow.op === "fillBelow"
        ? { message: "building", material }
        : { message: "removing" },
    );
    const request: TerrainRequest = {
      op: flow.op,
      area,
      range,
      material,
      columnTop: (x, z) => this.world.columnTop(dimensionId, x, z),
      readCell: (cell) =>
        readForFill(this.world.stateAt(dimensionId, cell)?.typeId, () =>
          this.world.mayEdit(dimensionId, cell),
        ),
    };
    const plan = terrainPlan(request);
    // Terrain operations bypass the maxVolume check in beginCheckedEdit (ADR 0276).
    session.beginEdit("terrain");
    this.jobs.start(
      playerId,
      dimensionId,
      plan.steps,
      "irreversible",
      {},
      undefined,
      plan,
    );
  }
}

import { AIR } from "../../domain/build/blockState";
import { uniformPattern } from "../../domain/build/edit/pattern";
import { planFillBelow, planShape } from "../../domain/build/edit/plan";
import { busyMessageOf } from "../../domain/build/session";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { shapeOf } from "../../domain/build/shape/shape";
import { terrainArea, terrainEditBox } from "../../domain/build/terrain/area";
import { isFillable } from "../../domain/build/terrain/fillable";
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
    const plan =
      flow.op === "fillBelow"
        ? planFillBelow(
            area,
            material,
            (cell) =>
              isFillable(this.world.stateAt(dimensionId, cell)?.typeId, () =>
                this.world.mayEdit(dimensionId, cell),
              ),
            range.minY,
          )
        : box
          ? planShape(shapeOf(box.min, box.max), "fill", uniformPattern(AIR))
          : [];
    // beginCheckedEdit applies maxVolume, which terrain operations replace with a side limit (ADR 0233).
    session.beginEdit("terrain");
    this.jobs.start(playerId, dimensionId, plan, "irreversible");
  }
}

import type { BeachChairId } from "../../domain/resort/ids";
import { BEACH_CHAIR_SPEC } from "../../domain/resort/spec";
import type { PlayerId } from "../../domain/shared/ids";
import type { Logger } from "../shared/ports/logger";
import { RiderWatch } from "../shared/riderWatch";
import type { BeachChairRiderWorld } from "./ports/beachChairRider";

const scansPerPose =
  BEACH_CHAIR_SPEC.poseRefreshTicks / BEACH_CHAIR_SPEC.dismountScanTicks;

export class LieOnBeachChair {
  private scan = 0;
  private readonly watch: RiderWatch<BeachChairId>;

  constructor(
    private readonly world: BeachChairRiderWorld,
    log: Logger,
  ) {
    this.watch = new RiderWatch(
      { riderOf: (id) => this.world.riderOf(id) },
      {
        onSeated: (_id, player) => {
          if (this.scan === 0) this.world.playLounge(player);
        },
        onGone: (id, player) => this.world.placeBeside(id, player),
      },
      log,
    );
  }

  execute(cmd: { id: BeachChairId; player: PlayerId }): boolean {
    const state = this.world.state(cmd.id);
    if (!state) return false;
    if (state.form !== "chair") {
      this.world.showRefused(cmd.player, "wrongForm");
      return false;
    }
    const rider = this.world.riderOf(cmd.id);
    if (rider !== undefined && rider !== cmd.player) {
      this.world.showRefused(cmd.player, "occupied");
      return false;
    }
    if (rider === undefined && !this.world.seat(cmd.id, cmd.player))
      return false;
    this.world.playLounge(cmd.player);
    this.watch.note(cmd.id, cmd.player);
    return true;
  }

  refresh(loaded: readonly BeachChairId[]): void {
    this.watch.refresh(loaded);
    this.scan = (this.scan + 1) % scansPerPose;
  }
}

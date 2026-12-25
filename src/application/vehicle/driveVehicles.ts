import type { VehicleId } from "../../domain/shared/ids";
// Use case: every tick, move all loaded vehicles.
import { rebuildVehicle } from "../../domain/vehicle/kinds/index";
import type { VehicleRepository } from "../../domain/vehicle/vehicleRepository";
import { attempt, forEachIsolated } from "../shared/isolated";
import type { Logger } from "../shared/ports/logger";
import type { DriveStepContext, RiderTally } from "./driveSteps/context";
import { DRIVE_STEPS } from "./driveSteps/order";
import { sendStepCommands } from "./driveSteps/sendStepCommands";
import { OwedOrders } from "./owedOrders";
import type {
  DriveWorld,
  LoadedVehicleReads,
  VehicleSnapshot,
} from "./ports/drive";
import { RiderEffects } from "./riderEffects";

export class DriveVehicles {
  private readonly owed = new OwedOrders();
  private readonly warnedRead = new Set<VehicleId>();
  private readonly pendingRelease = new Set<VehicleId>();
  private readonly warnedRelease = new Set<VehicleId>();

  constructor(
    private readonly world: DriveWorld,
    private readonly repo: VehicleRepository,
    private readonly log: Logger,
    private readonly riders = new RiderEffects(world, log),
  ) {}

  execute(tick: number): void {
    let reads: LoadedVehicleReads;
    try {
      reads = this.world.loadedVehicles();
    } catch (error) {
      this.log.warn(`read loaded vehicles: ${error}`);
      return;
    }

    const seen = new Set<VehicleId>();
    for (const { id, error } of reads.unreadable) {
      seen.add(id);
      if (this.warnedRead.has(id)) continue;
      this.warnedRead.add(id);
      this.log.warn(`read vehicle ${id}: ${error}`);
    }
    const tally: RiderTally = {
      thirdPersonRiders: new Map(),
      underwater: new Set(),
      protections: new Map(),
    };
    // A failure in one vehicle must not stop the others.
    forEachIsolated(
      reads.snapshots,
      (snap) => {
        seen.add(snap.id);
        this.warnedRead.delete(snap.id);
        this.tickVehicle(snap, tick, tally);
      },
      this.log,
      (snap) => snap.id,
    );
    attempt(() => this.world.sweepGone(seen), this.log, "sweep gone vehicles");
    this.releaseGone(seen);
    this.riders.syncCameras(tally.thirdPersonRiders);
    this.riders.refreshWaterBreathing(tally.underwater, tick);
    this.riders.protect(tally.protections);
  }

  /**
   * A throw skips the remaining calls for this vehicle (ADR 0055). Hold, deck seats,
   * stand-in, dock cells and headlights are reconciled every tick so they can release
   * what the vehicle kept on an earlier tick.
   * The files in `driveSteps/` document the numbered stages. `sendStepCommands`
   * runs first, followed by `DRIVE_STEPS` in `driveSteps/order.ts`.
   * Stages 5 (`reshapeTerrain`) and 11–12 (`seatRiders`) may deliver orders
   * owed from an earlier tick (ADR 0127).
   */
  private tickVehicle(
    snap: VehicleSnapshot,
    tick: number,
    tally: RiderTally,
  ): void {
    let vehicle = this.repo.get(snap.id);
    if (!vehicle) {
      // The aggregate is lost after a reload: rebuild it with zero speed,
      // the entity's heading, the riders already seated (so the current
      // driver is not treated as newly mounted), and its restored properties
      // stored on the entity (ADR 0021, 0039).
      vehicle = rebuildVehicle(
        snap.kind,
        snap.id,
        snap.yaw,
        snap.riders,
        snap.restored(),
      );
      this.repo.save(vehicle);
    }
    let ctx: DriveStepContext;
    try {
      const out = vehicle.tick({
        tick,
        riders: snap.riders,
        headlights: snap.headlights,
        reboardDeckRiders: this.owed.owes(snap.id, tick, "boardDeckRiders"),
        deckSeatInputs: snap.deckSeatInputs,
        deckSeatRiders: snap.deckSeatRiders,
        testInput: snap.testInput,
        testHeld: snap.testHeld,
        location: snap.location,
        velocity: snap.velocity,
        onGround: snap.onGround,
        flowStepAt: (offset) => this.world.flowStepAt(snap.id, offset),
        waterAt: (offset) => this.world.waterAt(snap.id, offset),
        lavaAt: (offset) => this.world.lavaAt(snap.id, offset),
        solidAt: (offset) => this.world.solidAt(snap.id, offset),
        blockTypes: (cells) => this.world.blockTypes(snap.id, cells),
        ownsLaidBlock: (cell, typeId) =>
          this.world.ownsLaidBlock(snap.id, cell, typeId),
        nearby: () => this.world.nearbyEntities(snap.id),
      });
      const orders = this.owed.owe(snap.id, tick, {
        clear: out.clear,
        boardDeckRiders: out.boardDeckRiders,
        depart: out.depart,
      });
      ctx = {
        world: this.world,
        owed: this.owed,
        snap,
        vehicle,
        out,
        orders,
        tally,
      };
      sendStepCommands(ctx);
    } catch (error) {
      vehicle.resync();
      throw error;
    }
    for (const step of DRIVE_STEPS) step(ctx);
  }

  private releaseGone(seen: ReadonlySet<VehicleId>): void {
    const gone = this.repo.ids().filter((id) => !seen.has(id));
    for (const id of gone) {
      this.owed.forget(id);
      this.repo.remove(id);
      this.pendingRelease.add(id);
    }
    for (const id of seen) {
      this.pendingRelease.delete(id);
      this.warnedRelease.delete(id);
    }
    // One failed release must not skip the other vehicles.
    forEachIsolated(
      this.pendingRelease,
      (id) => {
        try {
          this.world.releaseVehicle(id);
        } catch (error) {
          // Rethrowing lets forEachIsolated log it; every retry after that stays silent.
          if (this.warnedRelease.has(id)) return;
          this.warnedRelease.add(id);
          throw error;
        }
        this.pendingRelease.delete(id);
        this.warnedRelease.delete(id);
      },
      this.log,
      (id) => id,
    );
  }
}

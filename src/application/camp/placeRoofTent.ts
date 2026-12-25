import { hostVerdict } from "../../domain/camp/roofTent/hostRule";
import {
  groundRoofTentCells,
  planRoofTent,
  type RoofTentRefusal,
  type RoofTentTarget,
  supportsGroundRoofTent,
} from "../../domain/camp/roofTent/placement";
import { ROOF_TENT_SPEC } from "../../domain/camp/spec";
import { type Cell, cellCenter } from "../../domain/shared/cells";
import { LocalFrame } from "../../domain/shared/frame";
import type { DimensionId, PlayerId, VehicleId } from "../../domain/shared/ids";
import type { RoofTentMount } from "../../domain/shared/roofTent";
import { add3, type Vec3 } from "../../domain/shared/vec";
import { groundPlanStatus } from "../shared/groundPlacement";
import { placePaid } from "../shared/paidPlacement";
import type { VehicleHostLookup } from "../shared/ports/vehicleHost";
import type { RoofTentWorld } from "./ports/roofTent";

interface PlaceRoofTentCommand {
  playerId?: PlayerId;
  dimensionId: DimensionId;
  target: { entityId: VehicleId } | { clicked: Cell };
  yaw: number;
  slot: number;
}

function roofLocation(location: Vec3, yaw: number, mount: RoofTentMount): Vec3 {
  const offset = new LocalFrame(location, yaw).toWorldOffset({
    ahead: mount.anchor.z,
    left: mount.anchor.x,
    up: mount.roofHeight,
  });
  return add3(location, offset);
}

export class PlaceRoofTent {
  constructor(
    private readonly world: RoofTentWorld,
    private readonly vehicleHost: VehicleHostLookup,
  ) {}

  refusalFor(entityId: VehicleId): RoofTentRefusal | undefined {
    const vehicle = this.vehicleTarget(entityId);
    if (!vehicle) return undefined;
    const plan = planRoofTent({
      target: vehicle.target,
      yaw: vehicle.host.yaw,
    });
    return typeof plan === "string" ? plan : undefined;
  }

  private vehicleTarget(id: VehicleId) {
    const host = this.vehicleHost(id);
    if (host.status !== "present") return undefined;
    const target: RoofTentTarget = {
      type: "vehicle",
      id,
      mount: host.mount,
      hostInUse:
        hostVerdict({ presence: host.status, moving: host.moving }) ===
        "remove",
      roofTaken: this.world.loaded().some((tentId) => {
        const other = this.world.hostOf(tentId);
        return other.kind === "vehicle" && other.id === id;
      }),
    };
    return { host, target };
  }

  private groundStatus(
    dimension: DimensionId,
    clicked: Cell,
    origin: Vec3,
  ): "free" | "blocked" | "occupied" {
    const { support, clear } = groundRoofTentCells(clicked);
    try {
      const world = this.world;
      return groundPlanStatus(
        {
          dimension,
          occupancy: world.occupancy,
          cells: {
            isSolidTop: (d, c) => supportsGroundRoofTent(world.blockAt(d, c)),
            isAir: (d, c) => world.blockAt(d, c)?.isAir === true,
            isVehicleSpace: (d, c) => world.isVehicleSpace(d, c),
            isCampSpace: (d, c) => world.isCampSpace(d, c),
          },
        },
        {
          occupies: clear.filter((cell) => cell.y === clicked.y + 1),
          support,
          clear,
          refuses: ["vehicle", "camp"],
          spacing: () => !world.hasRoofTentNear(dimension, origin),
        },
      );
    } catch {
      // A chunk can unload during a block or space check.
      return "blocked";
    }
  }

  execute(cmd: PlaceRoofTentCommand): boolean {
    let target: RoofTentTarget;
    let at: { dimensionId: DimensionId; location: Vec3; yaw: number };
    if ("entityId" in cmd.target) {
      const vehicle = this.vehicleTarget(cmd.target.entityId);
      if (!vehicle) return false;
      const { host } = vehicle;
      target = vehicle.target;
      at = {
        dimensionId: host.dimensionId,
        location: host.mount
          ? roofLocation(host.location, host.yaw, host.mount)
          : host.location,
        yaw: host.yaw,
      };
    } else {
      const { clicked } = cmd.target;
      const origin = cellCenter(clicked, 1);
      const status = this.groundStatus(cmd.dimensionId, clicked, origin);
      if (status === "occupied") return false;
      target = { type: "ground", clear: status === "free" };
      at = {
        dimensionId: cmd.dimensionId,
        location: origin,
        yaw: cmd.yaw,
      };
    }
    const plan = planRoofTent({ target, yaw: at.yaw });
    if (typeof plan === "string") {
      if (cmd.playerId !== undefined)
        this.world.showRefusal(cmd.playerId, plan);
      return false;
    }
    if (target.type === "ground") at.yaw = plan.facing;
    const result = placePaid(
      this.world,
      { player: cmd.playerId, slot: cmd.slot },
      () =>
        this.world.spawn(plan, at, cmd.playerId, ROOF_TENT_SPEC.defaultPaint),
    );
    return result.placed;
  }
}

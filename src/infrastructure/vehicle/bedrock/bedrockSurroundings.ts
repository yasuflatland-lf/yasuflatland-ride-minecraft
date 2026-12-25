// Reads the blocks and entities surrounding a vehicle (ADR 0012).

import type { Entity } from "@minecraft/server";
import type { SurroundingsWorld } from "../../../application/vehicle/ports/drive";
import type { Cell } from "../../../domain/shared/cells";
import { asDimensionId, type VehicleId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { add3, sub3 } from "../../../domain/shared/vec";
import type { NearbyEntity } from "../../../domain/vehicle/contact";
import { CONTACT_QUERY_RADIUS } from "../../../domain/vehicle/kinds/index";
import { mountOf } from "../../shared/engine/mount";
import { AIR_BLOCK } from "../../shared/identifiers";
import { isLightBlock } from "../../shared/laid/lightBlocks";
import type { DockLayer } from "./dockLayer";
import type { EntityIndex } from "./entityIndex";
import { ramMountOf } from "./identifiers";
import { flowStepOf, isLavaAt, isWaterAt } from "./water";

/** Members of the `monster` family that start neutral, so they are never repelled (ADR 0269). */
const NEUTRAL_MONSTERS: ReadonlySet<string> = new Set([
  "minecraft:enderman",
  "minecraft:zombie_pigman",
]);

function isHostile(entity: Entity): boolean {
  return (
    !NEUTRAL_MONSTERS.has(entity.typeId) &&
    entity.getComponent("minecraft:type_family")?.hasTypeFamily("monster") ===
      true
  );
}

export class BedrockSurroundings implements SurroundingsWorld {
  constructor(
    private readonly index: EntityIndex,
    private readonly docks: DockLayer,
  ) {}

  ownsLaidBlock(vehicleId: VehicleId, cell: Cell, typeId: string): boolean {
    const vehicle = this.index.entity(vehicleId);
    return (
      vehicle !== undefined &&
      this.docks.laidBlockOwner(
        asDimensionId(vehicle.dimension.id),
        cell,
        typeId,
      ) === vehicleId
    );
  }

  waterAt(vehicleId: VehicleId, offset: Vec3): boolean {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return false;
    return isWaterAt(vehicle.dimension, add3(vehicle.location, offset));
  }

  flowStepAt(vehicleId: VehicleId, offset: Vec3): number | undefined {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return undefined;
    return flowStepOf(vehicle.dimension, add3(vehicle.location, offset));
  }

  lavaAt(vehicleId: VehicleId, offset: Vec3): boolean {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return false;
    return isLavaAt(vehicle.dimension, add3(vehicle.location, offset));
  }

  solidAt(vehicleId: VehicleId, offset: Vec3): boolean {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return false;
    try {
      const at = add3(vehicle.location, offset);
      const b = vehicle.dimension.getBlock(at);
      if (!b || b.isAir || b.isLiquid || isLightBlock(b)) return false;
      // A ray that starts inside a block finds nothing, so a cell under
      // another block counts as solid without one.
      const above = b.above();
      if (above && !above.isAir && !above.isLiquid) return true;
      // Flowers, grass, carpets and torches have no collision box: a ray cast
      // down from just above the cell passes through them (ADR 0035).
      const hit = vehicle.dimension.getBlockFromRay(
        { x: at.x, y: b.location.y + 1.001, z: at.z },
        { x: 0, y: -1, z: 0 },
        {
          includePassableBlocks: false,
          includeLiquidBlocks: false,
          maxDistance: 1,
        },
      );
      return hit?.block.location.y === b.location.y;
    } catch {
      return false; // Unloaded chunk or outside the world
    }
  }

  blockTypes(
    vehicleId: VehicleId,
    cells: readonly Cell[],
  ): (string | undefined)[] {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return cells.map(() => undefined);
    return cells.map((c) => {
      try {
        const b = vehicle.dimension.getBlock(c);
        if (!b) return undefined;
        return b.isAir || isLightBlock(b) ? AIR_BLOCK : b.typeId;
      } catch {
        return undefined; // Unloaded chunk or outside the world
      }
    });
  }

  nearbyEntities(vehicleId: VehicleId): NearbyEntity[] {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return [];
    return vehicle.dimension
      .getEntities({
        location: vehicle.location,
        maxDistance: CONTACT_QUERY_RADIUS,
        excludeFamilies: ["inanimate"],
        excludeTypes: ["minecraft:item", "minecraft:xp_orb"],
      })
      .filter((e) => e.id !== vehicle.id)
      .map((e) => ({
        id: e.id,
        offset: sub3(e.location, vehicle.location),
        hostile: isHostile(e),
        mount: ramMountOf(mountOf(e)?.typeId),
      }));
  }
}

import { type Entity, world } from "@minecraft/server";
import { decodeCampHost } from "../../../application/camp/hostedKind";
import type { RoofTentWorld } from "../../../application/camp/ports/roofTent";
import {
  campGearCells,
  type GroundGearKind,
} from "../../../domain/camp/gearCells";
import { asRoofTentId } from "../../../domain/camp/ids";
import type { GearCellSource } from "../../shared/gear/gearOccupancy";
import {
  CAMP_TABLE_TYPE,
  CHAIR_KIND_BY_TYPE,
  DUTCH_OVEN_HOST_PROPERTY,
  DUTCH_OVEN_TYPE,
  FIRE_PIT_TYPE,
  GAS_LANTERN_HOST_PROPERTY,
  GAS_LANTERN_TYPE,
  ROOF_TENT_TYPE,
} from "../identifiers";

const FULL_BLOCK_TOLERANCE = 1e-4;

export function campGearSource(
  tents: Pick<RoofTentWorld, "hostOf">,
): GearCellSource {
  function groundKind(entity: Entity): GroundGearKind | undefined {
    const type = entity.typeId;
    if (CHAIR_KIND_BY_TYPE.has(type)) return "chair";
    if (type === CAMP_TABLE_TYPE) return "table";
    if (type === FIRE_PIT_TYPE) return "fire_pit";
    if (type === ROOF_TENT_TYPE)
      return tents.hostOf(asRoofTentId(entity.id)).kind === "ground"
        ? "roof_tent"
        : undefined;
    if (type !== DUTCH_OVEN_TYPE && type !== GAS_LANTERN_TYPE) return undefined;
    const oven = type === DUTCH_OVEN_TYPE;
    const marker = entity.getDynamicProperty(
      oven ? DUTCH_OVEN_HOST_PROPERTY : GAS_LANTERN_HOST_PROPERTY,
    );
    if (
      decodeCampHost(typeof marker === "string" ? marker : "").kind !== "ground"
    )
      return undefined;
    return oven ? "dutch_oven" : "gas_lantern";
  }

  return (dimension, near, radius) =>
    world
      .getDimension(dimension)
      .getEntities({ location: near, maxDistance: radius })
      .flatMap((entity) => {
        const kind = entity.isValid ? groundKind(entity) : undefined;
        if (!kind) return [];
        const location = entity.location;
        const yaw = entity.getRotation().y;
        if (kind === "roof_tent") return campGearCells({ kind, location, yaw });

        const cellsAt = (y: number) =>
          campGearCells({ kind, location: { ...location, y }, yaw });
        const nearest = Math.round(location.y);
        if (Math.abs(location.y - nearest) <= FULL_BLOCK_TOLERANCE)
          return cellsAt(nearest);

        // On carpet or a bottom slab, gear settles one cell below its spawn cell.
        return [...cellsAt(location.y), ...cellsAt(Math.ceil(location.y))];
      });
}

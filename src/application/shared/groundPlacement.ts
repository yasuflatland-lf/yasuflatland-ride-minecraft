import { type BlockFace, isTopFace } from "../../domain/shared/blockFace";
import {
  type Cell,
  cellCenter,
  cellOf,
  type ProtectedSpace,
  VEHICLE_SPACE_ONLY,
} from "../../domain/shared/cells";
import { snapYaw } from "../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import type { Vec3 } from "../../domain/shared/vec";
import { type Payer, placePaid } from "./paidPlacement";
import type { GearOccupancy } from "./ports/gearOccupancy";
import type { GroundCellsWorld } from "./ports/groundCells";
import type { ItemPayment } from "./ports/itemPayment";

type PlacementCells = Pick<
  GroundCellsWorld,
  "isAir" | "isVehicleSpace" | "isCampSpace"
> & {
  isOwnBlock?: GroundCellsWorld["isOwnBlock"];
  isSolidTop?(dimension: DimensionId, cell: Cell): boolean;
};

type CellPlacement<Id> =
  { readonly placed: true; readonly id: Id } | { readonly placed: false };

interface GroundPlan {
  readonly occupies: readonly Cell[];
  readonly support: readonly Cell[];
  readonly notOwn?: readonly Cell[];
  readonly clear: readonly Cell[];
  readonly guarded?: readonly Cell[];
  readonly refuses: readonly ProtectedSpace[];
  readonly spacing?: () => boolean;
}

interface GroundSite {
  readonly occupancy: GearOccupancy;
  readonly dimension: DimensionId;
  readonly cells: PlacementCells;
}

export function groundPlanFree(site: GroundSite, plan: GroundPlan): boolean {
  return groundPlanStatus(site, plan) === "free";
}

export function groundPlanStatus(
  site: GroundSite,
  plan: GroundPlan,
): "free" | "blocked" | "occupied" {
  const { dimension, cells } = site;
  const { support, notOwn = [], clear, guarded, refuses } = plan;
  if (notOwn.length && !cells.isOwnBlock)
    throw new Error("Ground plans with notOwn cells require isOwnBlock");
  if (!support.every((cell) => cells.isSolidTop?.(dimension, cell)))
    return "blocked";

  if (guarded === undefined) {
    if (!columnsFree(cells, dimension, notOwn, clear, refuses))
      return "blocked";
  } else {
    if (notOwn.some((cell) => cells.isOwnBlock?.(dimension, cell)))
      return "blocked";
    if (guarded.some((cell) => isSpaceRefused(cells, dimension, cell, refuses)))
      return "blocked";
    if (!clear.every((cell) => cells.isAir(dimension, cell))) return "blocked";
  }
  if (plan.spacing?.() === false) return "blocked";
  return site.occupancy.isOccupied(dimension, plan.occupies)
    ? "occupied"
    : "free";
}

function columnsFree(
  cells: PlacementCells,
  dimension: DimensionId,
  notOwn: readonly Cell[],
  clear: readonly Cell[],
  refuses: readonly ProtectedSpace[],
): boolean {
  const columnIndex = (cell: Cell) =>
    notOwn.findIndex((block) => block.x === cell.x && block.z === cell.z);

  // Callers' tests expect each column to finish before the next ground block is read.
  for (const [index, block] of notOwn.entries()) {
    if (cells.isOwnBlock?.(dimension, block)) return false;
    const column = clear.filter((cell) => columnIndex(cell) === index);
    if (!areClear(cells, dimension, column, refuses)) return false;
  }
  const unmatched = clear.filter((cell) => columnIndex(cell) === -1);
  return areClear(cells, dimension, unmatched, refuses);
}

export function placeOnBlockTop<Id>(
  world: GroundSite & {
    payment: ItemPayment;
    isOwnBlock: GroundCellsWorld["isOwnBlock"];
  },
  press: { block: Cell; face: BlockFace },
  plan: () => GroundPlan,
  payer: Payer,
  spawn: () => Id | undefined,
  after?: (id: Id) => void,
): CellPlacement<Id> {
  if (!canUseBlockTop(world, world.dimension, press.block, press.face))
    return { placed: false };
  return placeOnCells(world, plan(), payer, spawn, after);
}

export function placeOnCells<Id>(
  world: GroundSite & { payment: ItemPayment },
  plan: GroundPlan,
  payer: Payer,
  spawn: () => Id | undefined,
  after?: (id: Id) => void,
): CellPlacement<Id> {
  if (!groundPlanFree(world, plan)) return { placed: false };
  const result = placePaid(world.payment, payer, spawn);
  if (!result.placed) return { placed: false };
  after?.(result.id);
  return result;
}

/** Accept only block tops outside the add-on's laid blocks. */
export function canUseBlockTop(
  world: Pick<GroundCellsWorld, "isOwnBlock">,
  dimension: DimensionId,
  block: Cell,
  face: BlockFace,
): boolean {
  return isTopFace(face) && !world.isOwnBlock(dimension, block);
}

export function clearanceCells(base: Cell, clearance: number): Cell[] {
  const cells: Cell[] = [];
  for (let dy = 0; dy < clearance; dy++)
    cells.push(cellOf({ ...base, y: base.y + dy }));
  return cells;
}

function areClear(
  world: PlacementCells,
  dimension: DimensionId,
  cells: readonly Cell[],
  refuses: readonly ProtectedSpace[],
): boolean {
  return cells.every(
    (cell) =>
      world.isAir(dimension, cell) &&
      !isSpaceRefused(world, dimension, cell, refuses),
  );
}

export function isSpaceRefused(
  world: Pick<GroundCellsWorld, "isVehicleSpace" | "isCampSpace">,
  dimension: DimensionId,
  cell: Cell,
  refuses: readonly ProtectedSpace[],
): boolean {
  return (
    (refuses.includes("vehicle") && world.isVehicleSpace(dimension, cell)) ||
    (refuses.includes("camp") && world.isCampSpace?.(dimension, cell) !== false)
  );
}

/** Ovens and lanterns on a host use the camp family's vehicle-only clearance rule. */
export function hasClearance(
  world: GroundCellsWorld,
  dimension: DimensionId,
  base: Cell,
  clearance: number,
  refuses: readonly ProtectedSpace[] = VEHICLE_SPACE_ONLY,
): boolean {
  return areClear(world, dimension, clearanceCells(base, clearance), refuses);
}

/** Check clearance and spacing before payment, then spawn with the item's yaw snap. */
export function placeOnGround(
  world: GroundCellsWorld & ItemPayment & { occupancy: GearOccupancy },
  spec: {
    clearance: number;
    yawStep: number;
    refuses: readonly ProtectedSpace[];
  },
  cmd: {
    player?: PlayerId;
    dimension: DimensionId;
    block: Cell;
    yaw: number;
    slot: number;
  },
  item: {
    isNear(dimension: DimensionId, at: Vec3): boolean;
    spawn(dimension: DimensionId, at: Vec3, yaw: number): string | undefined;
  },
): boolean {
  const { player, dimension, block, yaw, slot } = cmd;
  const at = cellCenter(block, 1);
  const base = cellOf(at);
  return placeOnCells(
    { dimension, cells: world, payment: world, occupancy: world.occupancy },
    {
      support: [],
      occupies: [base],
      clear: clearanceCells(base, spec.clearance),
      refuses: spec.refuses,
      spacing: () => !item.isNear(dimension, at),
    },
    { player, slot },
    () => item.spawn(dimension, at, snapYaw(yaw, spec.yawStep)),
  ).placed;
}

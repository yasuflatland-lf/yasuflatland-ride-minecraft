import { type Cell, cellOf } from "../../../shared/cells";
import { KEPT_BLOCKS } from "../../../shared/keptBlocks";
import { distanceXZ, normalizeYaw, type Vec3 } from "../../../shared/vec";
import { rectCells } from "../../cutArea";
import type { Form } from "../../motion/forms";
import type { Pave } from "../../pave";
import { feetRow } from "./blade";
import { BULLDOZER_SPEC, type PaverRule } from "./spec";

export type CellClass = "solid" | "liquid" | "open";
interface RoadPick {
  readonly cell: Cell;
  readonly over: "land" | "liquid";
}

/** The row the tracks stand on: a slab or dirt path is that row, as in bladeColumns (ADR 0181). */
export function referenceRow(feetY: number): number {
  return feetRow(feetY, true) - 1;
}

export function sameRoadHeight(
  takeoffFeetY: number,
  landingFeetY: number,
): boolean {
  return referenceRow(takeoffFeetY) === referenceRow(landingFeetY);
}

export type PaveStepKind = "paved" | "airborne" | "skipped";

export class PaveTrail {
  private feet: Vec3 | undefined;
  private hopped = false;

  sweepTo(location: Vec3): number {
    if (!this.feet || (this.hopped && !sameRoadHeight(this.feet.y, location.y)))
      return 0;
    return distanceXZ(this.feet, location);
  }

  record(kind: PaveStepKind, location: Vec3): void {
    if (kind === "airborne") {
      if (this.feet) this.hopped = true;
      return;
    }
    this.feet = kind === "paved" ? location : undefined;
    this.hopped = false;
  }
}

/** The row just below the body in flight. */
export function flightRow(feetY: number): number {
  return feetRow(feetY, false) - 1;
}

/** The road cell of one column on land, or undefined (ADR 0181 rule 6). */
export function roadPick(
  column: { x: number; z: number },
  ref: number,
  classAt: (row: number) => CellClass,
  rule: PaverRule,
): RoadPick | undefined {
  const at = (y: number, over: RoadPick["over"]): RoadPick => ({
    cell: cellOf({ x: column.x, y, z: column.z }),
    over,
  });
  const above = classAt(ref + 1);
  if (above === "solid")
    return classAt(ref + 2) === "solid" ? undefined : at(ref + 1, "land");
  const here = classAt(ref);
  if (here === "solid") return at(ref, "land");
  if (here === "liquid") return at(ref, "liquid");
  if (classAt(ref - 1) === "solid") return at(ref, "land");
  for (let depth = 1; depth <= rule.liquidSearchDepth; depth++) {
    const found = classAt(ref - depth);
    if (found === "open") continue;
    return found === "liquid" ? at(ref, "liquid") : undefined;
  }
  return undefined;
}

/** Blocks that fall, span several cells, need support, or cannot be placed as a cell. */
export const ROAD_REJECTED_BLOCKS: readonly string[] = [
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:gravel",
  "minecraft:anvil",
  "minecraft:chipped_anvil",
  "minecraft:damaged_anvil",
  "minecraft:dragon_egg",
  "minecraft:pointed_dripstone",
  "minecraft:scaffolding",
  "minecraft:bed",
  "minecraft:tall_grass",
  "minecraft:large_fern",
  "minecraft:sunflower",
  "minecraft:lilac",
  "minecraft:rose_bush",
  "minecraft:peony",
  "minecraft:pitcher_plant",
  "minecraft:big_dripleaf",
  "minecraft:small_dripleaf_block",
  "minecraft:wheat",
  "minecraft:beetroot",
  "minecraft:nether_wart",
  "minecraft:kelp",
  "minecraft:bamboo",
  "minecraft:cactus",
  "minecraft:chorus_plant",
  "minecraft:chorus_flower",
  "minecraft:fire",
  "minecraft:soul_fire",
  "minecraft:portal",
  "minecraft:end_portal",
  "minecraft:bubble_column",
  "minecraft:piston_arm_collision",
  "minecraft:sticky_piston_arm_collision",
  "minecraft:structure_void",
  ...Array.from({ length: 16 }, (_, i) => `minecraft:light_block_${i}`),
];

const REJECTED_SUFFIXES = [
  "_door",
  "_bed",
  "_sign",
  "_hanging_sign",
  "_banner",
  "_concrete_powder",
];
const REJECTED_PREFIXES = ["yasu_ride:", "yasu_build:"];

/** Whether a held block may be laid as road (ADR 0181 rule 4). The id is the namespaced item type id (`minecraft:stone`), as the engine reports it. */
export function isRoadBlock(blockId: string): boolean {
  return !(
    KEPT_BLOCKS.includes(blockId) ||
    ROAD_REJECTED_BLOCKS.includes(blockId) ||
    REJECTED_PREFIXES.some((p) => blockId.startsWith(p)) ||
    REJECTED_SUFFIXES.some((s) => blockId.endsWith(s))
  );
}

interface PaveInput {
  /** Feet, before the move. */
  readonly location: Vec3;
  /** Horizontal blocks from the feet of the last paving step to `location`. 0 when a step in between was skipped, or when a hop in between landed on another row. */
  readonly travelled: number;
  /** After the step, as the cut uses it. */
  readonly yaw: number;
  /** Signed. */
  readonly speed: number;
  readonly form: Form;
  readonly onGround: boolean;
  /** The current blade rule's. */
  readonly halfWidth: number;
  readonly block: string | undefined;
}

/** Return empty strips so the next sweep can measure travel even when terrain blocks placement (ADR 0181). */
export function paveStep(
  input: PaveInput,
  classAt: (cell: Cell) => CellClass,
): Pave | undefined {
  const rule = BULLDOZER_SPEC.paver;
  const { location, speed, halfWidth, block } = input;
  if (block === undefined || !isRoadBlock(block)) return undefined;
  if (Math.abs(speed) <= rule.minSpeed) return undefined;
  const flying = input.form === "hover";
  if (!flying && !(input.form === "car" && input.onGround)) return undefined;
  const travelYaw = speed > 0 ? input.yaw : normalizeYaw(input.yaw + 180);
  // Warps and teleports must not pave the distance they skipped.
  const depth =
    input.travelled > rule.maxSweep
      ? rule.trail
      : Math.max(rule.trail, input.travelled);
  const cells = flying
    ? flightCells(location, travelYaw, halfWidth, depth, classAt, rule)
    : groundCells(location, travelYaw, halfWidth, depth, classAt, rule);
  return { block, cells };
}

/** A strip behind the body, one row below it, in every cell that is not solid. */
function flightCells(
  location: Vec3,
  travelYaw: number,
  halfWidth: number,
  depth: number,
  classAt: (cell: Cell) => CellClass,
  rule: PaverRule,
): Cell[] {
  const y = flightRow(location.y);
  return rectCells(location, travelYaw, {
    near: -(rule.bodyHalf + rule.flightGap + depth),
    far: -(rule.bodyHalf + rule.flightGap),
    halfWidth,
  })
    .map(({ x, z }) => cellOf({ x, y, z }))
    .filter((cell) => classAt(cell) !== "solid");
}

/** The trailing strip, plus support over liquid under and ahead of the body; one cell per column. */
function groundCells(
  location: Vec3,
  travelYaw: number,
  halfWidth: number,
  depth: number,
  classAt: (cell: Cell) => CellClass,
  rule: PaverRule,
): Cell[] {
  const ref = referenceRow(location.y);
  const picksIn = (near: number, far: number): RoadPick[] =>
    rectCells(location, travelYaw, { near, far, halfWidth }).flatMap(
      (column) => {
        const pick = roadPick(
          column,
          ref,
          (row) => classAt(cellOf({ x: column.x, y: row, z: column.z })),
          rule,
        );
        return pick === undefined ? [] : [pick];
      },
    );
  const trail = picksIn(-(rule.bodyHalf + depth), -rule.bodyHalf);
  const support = picksIn(
    -rule.bodyHalf,
    rule.bodyHalf + rule.lookAhead,
  ).filter((pick) => pick.over === "liquid");
  const byColumn = new Map<string, Cell>();
  for (const { cell } of [...trail, ...support]) {
    const key = `${cell.x},${cell.z}`;
    if (!byColumn.has(key)) byColumn.set(key, cell);
  }
  return [...byColumn.values()];
}

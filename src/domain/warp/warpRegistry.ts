import { type Cell, sameCell } from "../shared/cells";
import type { DimensionId } from "../shared/ids";
import type { WarpPointId } from "./ids";
import { WARP_SPEC } from "./spec";
import { type WarpName, warpNameKey } from "./warpName";
import type { WarpPoint } from "./warpPoint";

export type WarpRegistry = Readonly<{ points: readonly WarpPoint[] }>;

export function emptyRegistry(): WarpRegistry {
  return { points: [] };
}

function occupied(reg: WarpRegistry, point: WarpPoint): boolean {
  return !!(
    findPoint(reg, point.id) || pointAt(reg, point.dimension, point.cell)
  );
}

function nameTaken(
  reg: WarpRegistry,
  key: string,
  except?: WarpPointId,
): boolean {
  return reg.points.some((p) => p.id !== except && warpNameKey(p.name) === key);
}

export function addPoint(
  reg: WarpRegistry,
  point: WarpPoint,
):
  | { ok: true; registry: WarpRegistry }
  | { ok: false; reason: "occupied" | "nameTaken" | "full" } {
  if (occupied(reg, point)) return { ok: false, reason: "occupied" };
  if (nameTaken(reg, warpNameKey(point.name)))
    return { ok: false, reason: "nameTaken" };
  return appendPoint(reg, point);
}

export function restorePoint(
  reg: WarpRegistry,
  point: WarpPoint,
):
  | { ok: true; registry: WarpRegistry }
  | { ok: false; reason: "full" | "occupied" } {
  if (occupied(reg, point)) {
    return { ok: false, reason: "occupied" };
  }
  return appendPoint(reg, point);
}

function appendPoint(
  reg: WarpRegistry,
  point: WarpPoint,
): { ok: true; registry: WarpRegistry } | { ok: false; reason: "full" } {
  if (reg.points.length >= WARP_SPEC.maxPoints)
    return { ok: false, reason: "full" };
  return { ok: true, registry: { points: [...reg.points, point] } };
}

export function removePoint(reg: WarpRegistry, id: WarpPointId): WarpRegistry {
  return { points: reg.points.filter((p) => p.id !== id) };
}

export function removeAt(
  reg: WarpRegistry,
  dimension: DimensionId,
  cell: Cell,
): WarpRegistry {
  const point = pointAt(reg, dimension, cell);
  return point ? removePoint(reg, point.id) : reg;
}

export function setOwner(
  reg: WarpRegistry,
  id: WarpPointId,
  owner: string,
): WarpRegistry {
  if (!findPoint(reg, id)) return reg;
  return {
    points: reg.points.map((p) => (p.id === id ? { ...p, owner } : p)),
  };
}

export function renamePoint(
  reg: WarpRegistry,
  id: WarpPointId,
  name: WarpName,
):
  | { ok: true; registry: WarpRegistry }
  | { ok: false; reason: "gone" | "nameTaken" } {
  const point = findPoint(reg, id);
  if (!point) return { ok: false, reason: "gone" };
  const key = warpNameKey(name);
  if (key !== warpNameKey(point.name) && nameTaken(reg, key, id)) {
    return { ok: false, reason: "nameTaken" };
  }
  return {
    ok: true,
    registry: {
      points: reg.points.map((p) => (p.id === id ? { ...p, name } : p)),
    },
  };
}

export function findPoint(
  reg: WarpRegistry,
  id: WarpPointId,
): WarpPoint | undefined {
  return reg.points.find((p) => p.id === id);
}

export function pointAt(
  reg: WarpRegistry,
  dimension: DimensionId,
  cell: Cell,
): WarpPoint | undefined {
  return reg.points.find(
    (p) => p.dimension === dimension && sameCell(p.cell, cell),
  );
}

export function pointsOf(reg: WarpRegistry): readonly WarpPoint[] {
  return reg.points;
}

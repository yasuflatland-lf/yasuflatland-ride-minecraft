// The world's pitched tents, saved as one JSON list (ADR 0131).

import { parseCell } from "../shared/cells";
import { quarterDegrees, type SnappedYaw, snapYaw } from "../shared/facing";
import type { DimensionId } from "../shared/ids";
import type { Vec3 } from "../shared/vec";
import { TENT_LAYOUT_VERSION } from "./spec";
import { type TentId, type TentPose, tentPoseAt } from "./tent";

export interface TentEntry {
  readonly id: TentId;
  readonly dimensionId: DimensionId;
  readonly pose: TentPose;
  readonly layout: number;
}

// Saved worlds use -90, rather than 270, for the fourth direction.
const YAWS: readonly SnappedYaw[] = ([0, 1, 2, 3] as const).map((q) =>
  snapYaw(quarterDegrees(q)),
);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

function parsePose(v: unknown): TentPose | undefined {
  if (!isRecord(v)) return undefined;
  const cell = parseCell(v);
  const yaw = YAWS.find((saved) => saved === v.yaw);
  if (!cell || yaw === undefined) return undefined;
  return { ...cell, yaw };
}

function parseEntry(v: unknown): TentEntry | undefined {
  if (!isRecord(v)) return undefined;
  const { id, dimensionId } = v;
  if (typeof id !== "string" || id === "" || typeof dimensionId !== "string")
    return undefined;
  const pose = parsePose(v.pose);
  if (pose === undefined) return undefined;
  // Saves predating layout versions all used layout 1, regardless of the current version.
  const layout = v.layout === undefined ? 1 : v.layout;
  if (typeof layout !== "number" || !Number.isSafeInteger(layout) || layout < 0)
    return undefined;
  return {
    id: id as TentId,
    dimensionId: dimensionId as DimensionId,
    pose,
    layout,
  };
}

export type TentRegistryRead =
  | { readonly kind: "ok"; readonly entries: readonly TentEntry[] }
  | { readonly kind: "damaged"; readonly entries: readonly TentEntry[] };

export function readTents(saved: unknown): TentRegistryRead {
  if (saved === undefined) return { kind: "ok", entries: [] };
  if (typeof saved !== "string") return { kind: "damaged", entries: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return { kind: "damaged", entries: [] };
  }
  if (!Array.isArray(parsed)) return { kind: "damaged", entries: [] };
  const entries = parsed.map(parseEntry).filter((e) => e !== undefined);
  return { kind: entries.length === parsed.length ? "ok" : "damaged", entries };
}

export function unknownTentAction(rebuilding: boolean): "adopt" | "remove" {
  return rebuilding ? "adopt" : "remove";
}

export function rebuiltEntry(
  id: TentId,
  dimensionId: DimensionId,
  location: Vec3,
  yaw: number,
): TentEntry {
  return {
    id,
    dimensionId,
    pose: tentPoseAt(location, yaw),
    layout: TENT_LAYOUT_VERSION,
  };
}

export function serializeTents(list: readonly TentEntry[]): string {
  return JSON.stringify(
    list.map(({ id, dimensionId, pose, layout }) => ({
      id,
      dimensionId,
      pose: { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw },
      layout,
    })),
  );
}

export function legacyTents(list: readonly TentEntry[]): TentEntry[] {
  return list.filter((entry) => entry.layout < TENT_LAYOUT_VERSION);
}

/** Adds `entry`, replacing an entry with the same id. */
export function withTent(
  list: readonly TentEntry[],
  entry: TentEntry,
): TentEntry[] {
  return [...withoutTent(list, entry.id), entry];
}

export function withoutTent(
  list: readonly TentEntry[],
  id: TentId,
): TentEntry[] {
  return list.filter((e) => e.id !== id);
}

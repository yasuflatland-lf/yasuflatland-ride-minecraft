// Placing camping gear on the parked camper's furniture (ADR 0093, 0097, 0105, 0110, 0114).

import { parseCell, sameCell } from "../../../shared/cells";
import { PIXELS_PER_BLOCK } from "../../../shared/units";
import { distanceSq, type Vec3 } from "../../../shared/vec";
import type { HoldPose } from "../../dock/floor";
import { HANGING_GEAR_IDS } from "./campingGear";
import { cellTaken, DECOR_SLOTS } from "./decor";
import { decorSlotCell, decorSpotOffset } from "./decorCells";
import type { DecorItemId, DecorPlacement } from "./decorData";
import { usableBehindDoor } from "./dooredStorage";
import { type DecorSlot, STORAGE_DOORS, type StorageDoorId } from "./furniture";
import type { DecorFallback, DecorPress } from "./room";
import { NO_DOORS } from "./roomGeometry";
import { storagePressTarget } from "./storagePlates";

/**
 * The slots that accept `item`, in slot order. A standing
 * item fits standing slots subject to their clearance allowlist, and a hanging item only a hanging slot (ADR 0097, 0102).
 * A slot behind a storage door counts only while that door is in `open` (ADR 0114, 0121).
 */
export function slotsFor(
  item: DecorItemId,
  open: ReadonlySet<StorageDoorId> = NO_DOORS,
): DecorSlot[] {
  const hanging = HANGING_GEAR_IDS.has(item);
  return DECOR_SLOTS.filter(
    (slot) =>
      (slot.hanging === true) === hanging &&
      (slot.items === undefined || slot.items.includes(item)) &&
      usableBehindDoor(slot, open),
  );
}

/** The point on a slot's surface where its decor stands: its spot on the cell (ADR 0107). */
export function slotPoint(pose: HoldPose, slot: DecorSlot): Vec3 {
  const c = decorSlotCell(pose, slot);
  const offset = decorSpotOffset(pose.yaw, slot.spot ?? 0);
  return {
    x: c.x + 0.5 + offset.x,
    y: c.y + slot.height / PIXELS_PER_BLOCK,
    z: c.z + 0.5 + offset.z,
  };
}

/**
 * Where the line of sight from `eye` through `point` crosses the horizontal plane at
 * height `y`. A ray that hits a furniture block's side face below its top crosses the
 * top's plane over the spot the player looked at, not at the side (ADR 0110). Without
 * an eye, or when the ray does not descend to the plane, the pressed point itself.
 */
function sightAt(eye: Vec3 | undefined, point: Vec3, y: number): Vec3 {
  if (eye === undefined) return point;
  const dy = point.y - eye.y;
  if (dy >= 0 || y >= eye.y) return point;
  const t = (y - eye.y) / dy;
  return {
    x: eye.x + (point.x - eye.x) * t,
    y,
    z: eye.z + (point.z - eye.z) * t,
  };
}

/**
 * The slot among `slots` whose point is nearest where the line of sight from `eye`
 * through `pressed` crosses that slot's surface (ADR 0110); on a tie, the one listed first.
 */
export function nearest(
  pose: HoldPose,
  slots: readonly DecorSlot[],
  pressed: Vec3,
  eye: Vec3 | undefined,
): DecorSlot | undefined {
  let best: DecorSlot | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const slot of slots) {
    const p = slotPoint(pose, slot);
    const point = sightAt(eye, pressed, p.y);
    const distance = distanceSq(p, point);
    if (distance < bestDistance) {
      best = slot;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The free slot accepting `item` whose point is nearest `point`, or with `eye`, nearest
 * where the line of sight through `point` crosses its surface (ADR 0110); on a tie, the
 * slot listed first. A slot is free while no slot of its cell holds decor (ADR 0107), or on
 * the table or a storage compartment, while its own end holds none (ADR 0108). Slots behind
 * a storage door not in `open` are left out (ADR 0114, 0121). Undefined when
 * every accepting slot is taken.
 */
export function nearestFreeSlot(
  pose: HoldPose,
  item: DecorItemId,
  decor: readonly DecorPlacement[],
  point: Vec3,
  eye?: Vec3,
  open: ReadonlySet<StorageDoorId> = NO_DOORS,
): DecorSlot | undefined {
  return nearest(
    pose,
    slotsFor(item, open).filter((slot) => !cellTaken(slot, decor)),
    point,
    eye,
  );
}

/** The slots whose world cell is `cell` at `pose`, in DECOR_SLOTS order. */
export function slotsAt(pose: HoldPose, cell: Vec3): DecorSlot[] {
  const pressed = parseCell(cell);
  if (!pressed) return [];
  return DECOR_SLOTS.filter((slot) => {
    const c = decorSlotCell(pose, slot);
    return sameCell(c, pressed);
  });
}

/**
 * The free slot of the pressed `cell` nearest `point` when the cell has free slots
 * accepting `item`, such as the free end of the table or an open compartment (ADR 0108);
 * otherwise the free accepting slot nearest `point` (ADR 0093, 0097, 0105), or none when
 * the fallback is `"none"`: a press on a dinette seat names one slot, and filling
 * another one left the player unable to tell where the item went (ADR 0104). With the
 * player's `eye`, nearness is measured where the line of sight crosses each slot's
 * surface (ADR 0110). Only the cabinet compartments whose doors are in `open` take items,
 * so a press on a shut one sends the item elsewhere (ADR 0114).
 */
export function slotForPress(
  pose: HoldPose,
  item: DecorItemId,
  decor: readonly DecorPlacement[],
  { cell, point, eye }: DecorPress,
  fallback: DecorFallback,
  open: ReadonlySet<StorageDoorId> = NO_DOORS,
  drawerDoor?: StorageDoorId,
): DecorSlot | undefined {
  const resolvedDoor = STORAGE_DOORS.find((d) => d.id === drawerDoor);
  const target = resolvedDoor
    ? { door: resolvedDoor, onCompartment: true }
    : storagePressTarget(pose, cell, STORAGE_DOORS, point);
  if (target?.door.acceptsPress !== undefined) {
    return nearest(
      pose,
      slotsFor(item, open).filter(
        (slot) => slot.door === target.door.id && !cellTaken(slot, decor),
      ),
      point,
      eye,
    );
  }
  // Surface presses sharing a cell with height-routed openings must not enter them
  // through the ordinary nearest-free fallback.
  const surfaceDoors = new Set(
    slotsAt(pose, cell).flatMap((slot) =>
      STORAGE_DOORS.some(
        (d) => d.id === slot.door && d.acceptsPress !== undefined,
      ) && slot.door !== undefined
        ? [slot.door]
        : [],
    ),
  );
  const surfaceOpen =
    surfaceDoors.size === 0
      ? open
      : new Set([...open].filter((id) => !surfaceDoors.has(id)));
  const accepting = new Set(slotsFor(item, surfaceOpen));
  const pressed = slotsAt(pose, cell).filter(
    (slot) => accepting.has(slot) && !cellTaken(slot, decor),
  );
  if (pressed.length > 0) return nearest(pose, pressed, point, eye);
  if (fallback === "none") return undefined;
  return nearestFreeSlot(pose, item, decor, point, eye, surfaceOpen);
}

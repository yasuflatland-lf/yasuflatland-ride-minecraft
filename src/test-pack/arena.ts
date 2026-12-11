// The in-game test arena and the fixtures that spawn vehicles in it (ADR 0010).
import {
  type Dimension,
  type Entity,
  system,
  type Vector3,
} from "@minecraft/server";
import type { Vec2 } from "../domain/shared/vec";
import { SPORTSBOAT_SPEC } from "../domain/vehicle/kinds/sportsboat/spec";
import { SUV_SPEC } from "../domain/vehicle/kinds/suv/spec";
import {
  CHAIR_KINDS,
  DUTCH_OVEN_TYPE,
  TENT_TYPE,
} from "../infrastructure/camp/identifiers";
import {
  ENTITY_TYPE,
  TEST_INPUT_EVENT as INPUT_EVENT,
  SEAT_FILLER_TYPE,
} from "../infrastructure/vehicle/bedrock/identifiers";
import { TEST_DECOR_EVENT as DECOR_EVENT } from "../infrastructure/vehicle/kinds/camper/identifiers";

import {
  addAreaCommand,
  BOOST_RUNWAY_BOUNDS,
  BOOST_RUNWAYS,
  inside,
  type Lane,
  LOCAL_ARENA,
  SERIES_AREAS,
  toLocal,
  toWorld,
  worldBounds,
} from "./lane";

// Mirrors the SUV's minecraft:rideable but seats cows, because only players
// can ride the SUV and a test has no players (ADR 0010).
export const SEAT_PROBE = "yasu_ride_test:seat_probe";
export const SCOOTER_SEAT_PROBE = "yasu_ride_test:scooter_seat_probe";
export const BOAT_SEAT_PROBE = "yasu_ride_test:boat_seat_probe";

export interface Arena {
  readonly dim: Dimension;
  readonly gy: number;
  readonly lane: Lane;
  readonly boostRunways: readonly Arena[];
  at(x: number, y: number, z: number): Vector3;
  xyz(x: number, y: number, z: number): string;
  box(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): string;
  local(v: Vector3): Vector3;
}

function arenaOf(
  dim: Dimension,
  gy: number,
  lane: Lane,
  boostRunways: readonly Arena[] = [],
): Arena {
  const at = (x: number, y: number, z: number): Vector3 =>
    toWorld(lane, { x, y, z });
  const xyz = (x: number, y: number, z: number): string => {
    const p = at(x, y, z);
    return `${p.x} ${p.y} ${p.z}`;
  };
  return {
    dim,
    gy,
    lane,
    boostRunways,
    at,
    xyz,
    box: (x1, y1, z1, x2, y2, z2) => `${xyz(x1, y1, z1)} ${xyz(x2, y2, z2)}`,
    local: (v) => toLocal(lane, v),
  };
}

// getBlock may return undefined or throw for an unloaded chunk.
export function blockLoaded(dimension: Dimension, location: Vector3): boolean {
  try {
    return dimension.getBlock(location) !== undefined;
  } catch {
    return false;
  }
}

export async function waitUntil(
  ticks: number,
  done: () => boolean,
): Promise<boolean> {
  for (let tick = 0; tick < ticks; tick++) {
    if (done()) return true;
    await wait(1);
  }
  return done();
}

/** Waits for a response whose first comma-separated field is the request's entity ID. */
export async function requestProbe(
  requestId: string,
  resultId: string,
  entityId: string,
  payload: string,
  timeout: number,
): Promise<string | undefined> {
  let result: string | undefined;
  const listener = system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id === resultId && event.message.split(",")[0] === entityId)
      result = event.message;
  });
  try {
    system.sendScriptEvent(requestId, `${entityId},${payload}`);
    await waitUntil(timeout, () => result !== undefined);
    return result;
  } finally {
    system.afterEvents.scriptEventReceive.unsubscribe(listener);
  }
}

export function wait(ticks: number): Promise<void> {
  return new Promise((resolve) => system.runTimeout(resolve, ticks));
}

/**
 * Whether a body that extends `halfWidth` to each side of `p` stays on the
 * arena floor.
 */
export function insideArena(p: Vec2, halfWidth: number): boolean {
  return inside(LOCAL_ARENA, p, halfWidth);
}

export function drive(car: Entity, x: number, y: number, jump = false): void {
  system.sendScriptEvent(INPUT_EVENT, `${car.id},${x},${y},${jump ? 1 : 0}`);
}

export function clearInput(car: Entity): void {
  system.sendScriptEvent(INPUT_EVENT, `${car.id},clear`);
}

export function setDecor(
  car: Entity,
  slot: string,
  item: string | undefined,
): void {
  system.sendScriptEvent(DECOR_EVENT, `${car.id},${slot},${item ?? "clear"}`);
}

export function spawnCar(
  a: Arena,
  x: number,
  z: number,
  yaw: number,
  type = ENTITY_TYPE.suv,
): Entity {
  a.dim.runCommand(`summon ${type} ${a.xyz(x, a.gy, z)}`);
  const car = a.dim.getEntities({
    type,
    location: a.at(x, a.gy, z),
    maxDistance: 1.5,
  })[0];
  if (!car) throw new Error(`car not spawned at ${x},${z}`);
  car.setRotation({ x: 0, y: yaw });
  return car;
}

export async function withCar<T>(
  a: Arena,
  x: number,
  z: number,
  yaw: number,
  run: (car: Entity) => Promise<T>,
  type = ENTITY_TYPE.suv,
): Promise<T> {
  const car = spawnCar(a, x, z, yaw, type);
  try {
    return await run(car);
  } finally {
    clearInput(car);
    if (car.isValid) car.remove();
  }
}

export function withCamper<T>(
  a: Arena,
  x: number,
  z: number,
  yaw: number,
  run: (car: Entity) => Promise<T>,
): Promise<T> {
  return withCar(a, x, z, yaw, run, ENTITY_TYPE.camper);
}

const GROUND_PROBE = { x: 5, z: 20 } as const;

export const SUV_WEST_START_X =
  LOCAL_ARENA.minX + Math.ceil(SUV_SPEC.bodyRear) + 1.5;
export const SUV_FLIGHT_START = {
  x: SUV_WEST_START_X,
  z: LOCAL_ARENA.minZ + Math.ceil(SUV_SPEC.footprint) + 0.5,
};
export const SUV_FLIGHT_COURSE = {
  minZ: Math.floor(SUV_FLIGHT_START.z - SUV_SPEC.footprint),
  maxZ: Math.ceil(SUV_FLIGHT_START.z + SUV_SPEC.footprint) + 3,
  maxX: 60,
  height: 20,
};

function arenaLoaded(dim: Dimension, lane: Lane, y: number): boolean {
  const b = worldBounds(lane, LOCAL_ARENA);
  return [b.minX, b.maxX].every((x) =>
    [b.minZ, b.maxZ].every((z) => blockLoaded(dim, { x, y, z })),
  );
}

const VEHICLE_TYPES = [
  ENTITY_TYPE.suv,
  ENTITY_TYPE.sportsboat,
  ENTITY_TYPE.camper,
  ENTITY_TYPE.bulldozer,
  ENTITY_TYPE.scooter,
] as const;

function removeSeriesAreas(dim: Dimension): void {
  for (const name of SERIES_AREAS) {
    try {
      dim.runCommand(`tickingarea remove ${name}`);
    } catch {
      // Missing series areas are normal on the first run.
    }
  }
}

export async function prepareNoArena(dim: Dimension): Promise<void> {
  removeSeriesAreas(dim);
}

export async function prepareRun(
  dim: Dimension,
  lanes: readonly Lane[],
  boostRunwayCount: number,
): Promise<Arena[]> {
  const [first] = lanes;
  if (!first) throw new Error("no lane to prepare");
  removeSeriesAreas(dim);
  await wait(2);
  for (const lane of lanes) {
    try {
      const result = dim.runCommand(addAreaCommand(lane));
      if (result.successCount <= 0) throw new Error("area not added");
    } catch (e) {
      throw new Error(
        `ticking area limit reached; check tickingarea list (${lane.tickingArea}: ${e})`,
      );
    }
  }
  for (const lane of lanes) {
    if (!(await waitUntil(200, () => arenaLoaded(dim, lane, 0))))
      throw new Error(`lane ${lane.index} not loaded (corners)`);
  }
  const top = dim.getTopmostBlock(toWorld(first, GROUND_PROBE));
  if (!top) throw new Error(`lane ${first.index} not loaded`);
  const gy = top.location.y + 1;
  for (const lane of lanes) {
    const laneTop = dim.getTopmostBlock(toWorld(lane, GROUND_PROBE));
    if (!laneTop) throw new Error(`lane ${lane.index} not loaded (corners)`);
    if (laneTop.location.y + 1 !== gy)
      throw new Error(
        `lane ${lane.index} ground height differs from lane ${first.index}`,
      );
  }
  for (const type of VEHICLE_TYPES) dim.runCommand(`kill @e[type=${type}]`);
  for (const { typeId } of Object.values(CHAIR_KINDS))
    dim.runCommand(`kill @e[type=${typeId}]`);
  dim.runCommand(`kill @e[type=${TENT_TYPE}]`);
  dim.runCommand(`kill @e[type=${DUTCH_OVEN_TYPE}]`);
  dim.runCommand("kill @e[type=cow]");
  dim.runCommand(`kill @e[type=${SEAT_PROBE}]`);
  dim.runCommand(`kill @e[type=${BOAT_SEAT_PROBE}]`);
  dim.runCommand(`kill @e[type=${SCOOTER_SEAT_PROBE}]`);
  dim.runCommand(`kill @e[type=${SEAT_FILLER_TYPE}]`);
  // The pool's water replaces the stone under passable_no_hop's carpets and
  // torches, which then drop as items.
  dim.runCommand("kill @e[type=item]");
  await wait(5);
  const boostRunways: Arena[] = [];
  const arenas = lanes.map((lane) => arenaOf(dim, gy, lane, boostRunways));
  const { minX, maxX, minZ, maxZ } = LOCAL_ARENA;
  const midX = (minX + maxX) / 2;
  const midZ = Math.floor((minZ + maxZ) / 2);
  for (const [index, a] of arenas.entries()) {
    if (index > 0) await wait(1);
    // successCount is 0 both for an unloaded chunk and for a fill that changes
    // nothing (air over air on a rerun), so loading is checked on the corners.
    if (!arenaLoaded(dim, a.lane, gy))
      throw new Error(`lane ${a.lane.index} not loaded (fill)`);
    // fill is capped at 32,768 blocks per call, so split the clear in four.
    for (const [x0, x1] of [
      [minX, midX],
      [midX + 1, maxX],
    ] as const)
      for (const [z0, z1] of [
        [minZ, midZ],
        [midZ + 1, maxZ],
      ] as const)
        dim.runCommand(`fill ${a.box(x0, gy, z0, x1, gy + 6, z1)} air`);
    dim.runCommand(
      `fill ${a.box(minX, gy - 1, minZ, maxX, gy - 1, maxZ)} stone`,
    );
    const {
      minZ: flightMinZ,
      maxZ: flightMaxZ,
      maxX: flightMaxX,
      height,
    } = SUV_FLIGHT_COURSE;
    dim.runCommand(
      `fill ${a.box(minX, gy + 7, flightMinZ, flightMaxX, gy + height, flightMaxZ)} air`,
    );
  }
  await wait(5);
  if (boostRunwayCount > 0) {
    const { minX, maxX, minZ, maxZ } = BOOST_RUNWAY_BOUNDS;
    try {
      for (const lane of BOOST_RUNWAYS.slice(0, boostRunwayCount)) {
        const runway = arenaOf(dim, gy, lane);
        const added = dim.runCommand(
          `tickingarea add ${runway.box(minX, -64, minZ, maxX, 0, maxZ)} ${lane.tickingArea} true`,
        );
        if (added.successCount <= 0) {
          if (boostRunways.length > 0) break;
          throw new Error(`No ticking area available for ${lane.tickingArea}`);
        }
        boostRunways.push(runway);
      }
      for (const runway of boostRunways) {
        const loaded = await waitUntil(200, () => {
          for (let z = minZ; z <= maxZ; z += 16)
            for (const x of [minX, maxX])
              if (!blockLoaded(dim, runway.at(x, gy, z))) return false;
          return true;
        });
        if (!loaded)
          throw new Error(`Chunks not loaded for ${runway.lane.tickingArea}`);
      }
      for (const type of VEHICLE_TYPES) dim.runCommand(`kill @e[type=${type}]`);
      await wait(5);
    } catch (error) {
      for (const runway of boostRunways)
        dim.runCommand(`tickingarea remove ${runway.lane.tickingArea}`);
      throw error;
    }
  }
  return arenas;
}

// A runaway vehicle from a lane would otherwise hold an unowned slot that
// vehicle_limit and fleet_forget count.
export async function removeVehicles(dim: Dimension): Promise<void> {
  for (const type of VEHICLE_TYPES) {
    for (const entity of dim.getEntities({ type })) entity.remove();
  }
  await wait(5);
}

// 80 blocks across z, so a submarine has room to turn (submarine_bank); the
// lane runs along the low-z edge and right turns head into the open water.
export const POOL = { minX: 15, maxX: 85, minZ: 2, maxZ: 81, z: 7.5 } as const;

// The stern clears the pool wall and the straight lane avoids wall_diagonal at x = 45.
export const BOAT_SOUTH_START = {
  x: POOL.minX + 5.5,
  z: POOL.minZ + Math.ceil(SPORTSBOAT_SPEC.hull.sternReach) + 0.5,
  yaw: 0,
};

export async function withPool<T>(
  a: Arena,
  depth: number,
  run: () => Promise<T>,
  liquid: "water" | "lava" = "water",
): Promise<T> {
  const { minX, maxX, minZ, maxZ } = POOL;
  const bottom = a.gy - depth;
  const worldMin = a.dim.heightRange.min;
  if (bottom - 1 < worldMin)
    throw new Error(
      `Pool of depth ${depth} needs a floor at y=${bottom - 1}, below the world's minimum y=${worldMin}`,
    );
  const fillPool = (block: string) =>
    a.dim.runCommand(
      `fill ${a.box(minX, bottom, minZ, maxX, a.gy - 1, maxZ)} ${block}`,
    );
  a.dim.runCommand(
    `fill ${a.box(minX, bottom - 1, minZ, maxX, bottom - 1, maxZ)} stone`,
  );
  // Contain the water even when the arena's original terrain has caves.
  for (const x of [minX - 1, maxX + 1])
    a.dim.runCommand(
      `fill ${a.box(x, bottom, minZ - 1, x, a.gy - 1, maxZ + 1)} stone`,
    );
  for (const z of [minZ - 1, maxZ + 1])
    a.dim.runCommand(`fill ${a.box(minX, bottom, z, maxX, a.gy - 1, z)} stone`);
  // runCommand reports a fill into unloaded chunks as successCount 0 instead
  // of throwing. Seen in game with an arena ticking area kept from a smaller
  // arena under the same name: every submarine test then failed with
  // enteredAt=-1.
  const bounds = worldBounds(a.lane, LOCAL_ARENA);
  if (fillPool(liquid).successCount === 0)
    throw new Error(
      `the pool was not filled: check that "tickingarea list" shows ${a.lane.tickingArea} covering x ${bounds.minX}-${bounds.maxX}, z ${bounds.minZ}-${bounds.maxZ}`,
    );
  try {
    await wait(5);
    return await run();
  } finally {
    fillPool("air");
    a.dim.runCommand(
      `fill ${a.box(minX, a.gy - 1, minZ, maxX, a.gy - 1, maxZ)} stone`,
    );
  }
}

export async function withBoat<T>(
  a: Arena,
  run: (boat: Entity) => Promise<T>,
  start: Vec2 & { yaw: number } = {
    x: POOL.minX + 5.5,
    z: POOL.z,
    yaw: -90,
  },
  settleTicks = 40,
): Promise<T> {
  const { x, z } = start;
  a.dim.runCommand(`summon ${ENTITY_TYPE.sportsboat} ${a.xyz(x, a.gy, z)}`);
  const boat = a.dim.getEntities({
    type: ENTITY_TYPE.sportsboat,
    location: a.at(x, a.gy, z),
    maxDistance: 1.5,
  })[0];
  if (!boat) throw new Error("boat not spawned at the pool surface");
  boat.setRotation({ x: 0, y: start.yaw });
  try {
    if (settleTicks > 0) await wait(settleTicks); // Let the boat settle on the water
    return await run(boat);
  } finally {
    clearInput(boat);
    if (boat.isValid) boat.remove();
  }
}

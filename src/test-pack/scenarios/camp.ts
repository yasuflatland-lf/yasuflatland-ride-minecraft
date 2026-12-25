// In-game checks of the camp feature's low chair (ADR 0122).
import { type Entity, system, type Vector3 } from "@minecraft/server";
import type { ChairKindId } from "../../domain/camp/chair";
import {
  DUTCH_OVEN_SPEC,
  FIRE_PIT_TOP_PX,
  TABLE_SPOTS,
  TABLE_TOP_PX,
} from "../../domain/camp/spec";
import { LIGHT_SWITCH_COOLDOWN_TICKS } from "../../domain/shared/debounce";
import { hostLocalPx, hostSpotPoint } from "../../domain/shared/tableTop";
import {
  CAMP_TABLE_ITEM,
  CAMP_TABLE_TYPE,
  CHAIR_KINDS,
  type ChairProfile,
  DUTCH_OVEN_ITEM,
  DUTCH_OVEN_SIMMERING_PROPERTY,
  DUTCH_OVEN_TYPE,
  FIRE_PIT_COVERED_PROPERTY,
  FIRE_PIT_ITEM,
  FIRE_PIT_LIT_PROPERTY,
  FIRE_PIT_TYPE,
  GAS_LANTERN_ITEM,
  GAS_LANTERN_LIT_PROPERTY,
  GAS_LANTERN_TYPE,
} from "../../infrastructure/camp/identifiers";
import {
  TEST_DUTCH_OVEN_HIT_EVENT,
  TEST_DUTCH_OVEN_HOST_EVENT,
  TEST_DUTCH_OVEN_ON_PIT_EVENT,
  TEST_DUTCH_OVEN_ON_TABLE_EVENT,
  TEST_DUTCH_OVEN_SIMMER_EVENT,
  TEST_FIRE_PIT_EVENT,
  TEST_FIRE_PIT_HIT_EVENT,
  TEST_GAS_LANTERN_EVENT,
  TEST_GAS_LANTERN_HIT_EVENT,
  TEST_GAS_LANTERN_ON_TABLE_EVENT,
  TEST_LOW_CHAIR_HIT_EVENT,
  TEST_NOGA_CHAIR_HIT_EVENT,
  TEST_TABLE_HIT_EVENT,
} from "../../infrastructure/camp/testHooks/identifiers";
import { type Arena, wait } from "../arena";
import { type Outcome, runCourse, type StepSink } from "../outcome";

// On the arena's east edge, past the camping gear row (z 1-19) and clear of the
// camper park spot (x 103-114, z 73-84) and the camper tank (z 61-69).
const CELL = { x: 119, z: 40 } as const;

const droppedItems = (a: Arena, at: Vector3, itemType: string) =>
  a.dim
    .getEntities({ type: "minecraft:item", location: at, maxDistance: 2 })
    .filter(
      (e) => e.getComponent("minecraft:item")?.itemStack.typeId === itemType,
    );

const totalAmount = (items: Entity[]) =>
  items.reduce(
    (n, e) => n + (e.getComponent("minecraft:item")?.itemStack.amount ?? 0),
    0,
  );

const firePitAt = (a: Arena) => a.at(CELL.x + 0.5, a.gy, CELL.z + 11.5);

const summonFirePit = (a: Arena, at: Vector3): Entity | undefined => {
  a.dim.runCommand(`summon ${FIRE_PIT_TYPE} ${at.x} ${at.y} ${at.z}`);
  return a.dim.getEntities({
    type: FIRE_PIT_TYPE,
    location: at,
    maxDistance: 1.5,
  })[0];
};

const ovensNear = (a: Arena, at: Vector3) =>
  a.dim.getEntities({ type: DUTCH_OVEN_TYPE, location: at, maxDistance: 2 });

const lanternsNear = (a: Arena, at: Vector3) =>
  a.dim.getEntities({ type: GAS_LANTERN_TYPE, location: at, maxDistance: 2 });

const CHAIR_HIT_EVENTS: Readonly<Record<ChairKindId, string>> = {
  low_chair: TEST_LOW_CHAIR_HIT_EVENT,
  noga_chair: TEST_NOGA_CHAIR_HIT_EVENT,
};

/** Runs a scenario once per chair kind, passing only when every kind passes. */
async function forEveryChairKind(
  scenario: (profile: ChairProfile, kind: ChairKindId) => Promise<Outcome>,
  onStep: StepSink,
): Promise<Outcome> {
  return runCourse(
    (Object.keys(CHAIR_KINDS) as ChairKindId[]).map((name) => ({
      name,
      run: () => scenario(CHAIR_KINDS[name], name),
    })),
    { stopOnFail: false, onStep },
  );
}

/** Summons a chair, checks its one seat, and folds it back with three hits into one dropped item. */
export async function lowChairSeatAndTakeBack(
  a: Arena,
  onStep: StepSink,
): Promise<Outcome> {
  return forEveryChairKind(
    (profile, kind) =>
      lowChairSeatAndTakeBackForKind(a, profile, CHAIR_HIT_EVENTS[kind]),
    onStep,
  );
}

async function lowChairSeatAndTakeBackForKind(
  a: Arena,
  profile: ChairProfile,
  hitEvent: string,
): Promise<Outcome> {
  const at = a.at(CELL.x + 0.5, a.gy, CELL.z + 0.5);
  a.dim.runCommand(`summon ${profile.typeId} ${at.x} ${at.y} ${at.z}`);
  const chair = a.dim.getEntities({
    type: profile.typeId,
    location: at,
    maxDistance: 1.5,
  })[0];
  if (!chair) return { pass: false, detail: "chair not spawned" };
  const chairItems = () => droppedItems(a, at, profile.itemId);
  const hit = () => system.sendScriptEvent(hitEvent, chair.id);
  try {
    const seats = chair.getComponent("minecraft:rideable")?.seatCount;
    const family = chair.matches({ families: [profile.family] });
    hit();
    await wait(2);
    const afterOne = chair.isValid;
    hit();
    await wait(2);
    hit();
    await wait(2);
    const afterThree = chair.isValid;
    const amount = totalAmount(chairItems());
    return {
      pass: seats === 1 && family && afterOne && !afterThree && amount === 1,
      detail: `${profile.typeId}: seats=${seats} family=${family} afterOne=${afterOne} afterThree=${afterThree} items=${amount}`,
    };
  } finally {
    if (chair.isValid) chair.remove();
    for (const item of chairItems()) item.remove();
  }
}

// Beside the first chair's cell, on the same edge.
const GRASS_CELL = { x: CELL.x, z: CELL.z + 3 } as const;

/**
 * Summons a chair where a click on short grass places it, a block above the grass, and
 * checks that it settles through the grass onto the ground under it (ADR 0122).
 */
export async function lowChairSettlesThroughGrass(
  a: Arena,
  onStep: StepSink,
): Promise<Outcome> {
  return forEveryChairKind(
    (profile) => lowChairSettlesThroughGrassForKind(a, profile),
    onStep,
  );
}

async function lowChairSettlesThroughGrassForKind(
  a: Arena,
  profile: ChairProfile,
): Promise<Outcome> {
  const ground = a.at(GRASS_CELL.x, a.gy - 1, GRASS_CELL.z);
  const plant = { ...ground, y: a.gy };
  a.dim.runCommand(`setblock ${ground.x} ${ground.y} ${ground.z} grass_block`);
  a.dim.runCommand(`setblock ${plant.x} ${plant.y} ${plant.z} short_grass`);
  const at = a.at(GRASS_CELL.x + 0.5, a.gy + 1, GRASS_CELL.z + 0.5);
  a.dim.runCommand(`summon ${profile.typeId} ${at.x} ${at.y} ${at.z}`);
  const chair = a.dim.getEntities({
    type: profile.typeId,
    location: at,
    maxDistance: 1.5,
  })[0];
  try {
    if (!chair) return { pass: false, detail: "chair not spawned" };
    await wait(20);
    const y = chair.location.y;
    const grass = a.dim.getBlock(plant)?.typeId;
    return {
      pass: Math.abs(y - a.gy) < 0.05 && grass === "minecraft:short_grass",
      detail: `y=${y.toFixed(3)} ground=${a.gy} plant=${grass}`,
    };
  } finally {
    if (chair?.isValid) chair.remove();
    a.dim.runCommand(`setblock ${plant.x} ${plant.y} ${plant.z} air`);
    a.dim.runCommand(`setblock ${ground.x} ${ground.y} ${ground.z} stone`);
  }
}

/**
 * Confirms that the outside table loads in its family with no seats. The stable
 * Script API cannot read `minecraft:persistent`, so tests/packs/campTable.test.ts
 * checks persistence instead.
 */
export function campTableNoSeats(a: Arena): Promise<Outcome> {
  const at = a.at(CELL.x + 0.5, a.gy, CELL.z + 8.5);
  a.dim.runCommand(`summon ${CAMP_TABLE_TYPE} ${at.x} ${at.y} ${at.z}`);
  const table = a.dim.getEntities({
    type: CAMP_TABLE_TYPE,
    location: at,
    maxDistance: 1.5,
  })[0];
  try {
    const rideable = table?.getComponent("minecraft:rideable");
    const family = table?.matches({ families: ["yasu_ride_camp_table"] });
    return Promise.resolve({
      pass:
        table?.isValid === true && rideable === undefined && family === true,
      detail: `rideable=${rideable !== undefined} family=${family}`,
    });
  } finally {
    if (table?.isValid) table.remove();
  }
}

const TABLE_AT = (a: Arena) => a.at(CELL.x, a.gy, CELL.z + 8.5);

const summonTable = (a: Arena, at: Vector3): Entity | undefined => {
  a.dim.runCommand(`summon ${CAMP_TABLE_TYPE} ${at.x} ${at.y} ${at.z}`);
  return a.dim.getEntities({
    type: CAMP_TABLE_TYPE,
    location: at,
    maxDistance: 1.5,
  })[0];
};

const cleanTable = (a: Arena, table: Entity | undefined, at: Vector3) => {
  for (const item of [...ovensNear(a, at), ...lanternsNear(a, at)])
    item.remove();
  if (table?.isValid) table.remove();
  for (const type of [DUTCH_OVEN_ITEM, GAS_LANTERN_ITEM, CAMP_TABLE_ITEM])
    for (const item of droppedItems(a, at, type)) item.remove();
};

/** Checks both tabletop spots and the fold guard through production actions. */
export async function dutchOvenOnTable(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  const hitThree = async (event: string, id: string) => {
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(event, id);
      await wait(2);
    }
  };
  try {
    for (const spot of [0, 1, 0]) {
      system.sendScriptEvent(
        TEST_DUTCH_OVEN_ON_TABLE_EVENT,
        `${table.id} ${spot}`,
      );
      await wait(2);
    }
    const ovens = ovensNear(a, at);
    await wait(22);
    const standing =
      ovens.length === 2 &&
      ovens.every(
        (oven) =>
          oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === false &&
          Math.abs(oven.location.y - (table.location.y + TABLE_TOP_PX / 16)) <
            0.05,
      );
    await hitThree(TEST_TABLE_HIT_EVENT, table.id);
    if (!table.isValid)
      return { pass: false, detail: "table folded with ovens on top" };
    const guarded = totalAmount(droppedItems(a, at, CAMP_TABLE_ITEM)) === 0;
    for (const oven of ovens)
      await hitThree(TEST_DUTCH_OVEN_HIT_EVENT, oven.id);
    const returned =
      totalAmount(droppedItems(a, at, DUTCH_OVEN_ITEM)) === 2 &&
      ovensNear(a, at).length === 0;
    for (let i = 0; i < 2; i++) {
      system.sendScriptEvent(TEST_TABLE_HIT_EVENT, table.id);
      await wait(2);
    }
    const afterTwo = table.isValid;
    system.sendScriptEvent(TEST_TABLE_HIT_EVENT, table.id);
    await wait(2);
    const folded =
      !table.isValid && totalAmount(droppedItems(a, at, CAMP_TABLE_ITEM)) === 1;
    return {
      pass: standing && guarded && returned && afterTwo && folded,
      detail: `ovens=${ovens.length} standing=${standing} guarded=${guarded} returned=${returned} afterTwo=${afterTwo} folded=${folded}`,
    };
  } finally {
    cleanTable(a, table, at);
  }
}

/**
 * Summons an oven and has the Behavior Pack write its host marker, as a saved
 * world would hold it; the test pack cannot read or write that pack's dynamic
 * properties.
 */
const summonMarkedOven = async (a: Arena, at: Vector3, marker: string) => {
  const before = new Set(ovensNear(a, at).map((oven) => oven.id));
  a.dim.runCommand(`summon ${DUTCH_OVEN_TYPE} ${at.x} ${at.y} ${at.z}`);
  const oven = ovensNear(a, at).find((e) => !before.has(e.id));
  if (oven)
    system.sendScriptEvent(TEST_DUTCH_OVEN_HOST_EVENT, `${oven.id} ${marker}`);
  await wait(2);
  return oven;
};

const placeOnTableAt = async (
  table: Entity,
  x: number,
  z: number,
  event = TEST_DUTCH_OVEN_ON_TABLE_EVENT,
) => {
  system.sendScriptEvent(event, `${table.id} ${x} ${z}`);
  await wait(2);
};

/**
 * Ovens stand at chosen points of the top, an overlapping one is refused, and
 * a fifth item is refused at a free point. Only two ovens fit side by side on
 * the 30 px top, so ovens with hand-written markers fill the limit (ADR 0185).
 */
export async function campTableFreeOven(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  try {
    const host = { at: table.location, yaw: table.getRotation().y };
    const onTop = (oven: Entity) =>
      Math.abs(oven.location.y - (table.location.y + TABLE_TOP_PX / 16)) < 0.05;
    await placeOnTableAt(table, -9, 0);
    await placeOnTableAt(table, 3, 0.5);
    await placeOnTableAt(table, -4, 0);
    const placed = ovensNear(a, at);
    const points = placed
      .map((oven) => hostLocalPx(host, oven.location))
      .sort((p, q) => p.x - q.x);
    const atPoints =
      placed.length === 2 &&
      placed.every(onTop) &&
      [
        { x: -9, z: 0 },
        { x: 3, z: 0.5 },
      ].every(
        (want, i) =>
          Math.abs((points[i]?.x ?? Infinity) - want.x) < 0.1 &&
          Math.abs((points[i]?.z ?? Infinity) - want.z) < 0.1,
      );

    for (const oven of placed)
      if (hostLocalPx(host, oven.location).x > 0) oven.remove();
    const fillers: (Entity | undefined)[] = [];
    for (let i = 0; i < 3; i++)
      fillers.push(
        await summonMarkedOven(a, at, `camp_table:${table.id}:@-9,0`),
      );
    await placeOnTableAt(table, 6, 0);
    const full = ovensNear(a, at).length;
    fillers[0]?.remove();
    await placeOnTableAt(table, 6, 0);
    const freed = ovensNear(a, at).filter(onTop).length;
    return {
      pass: atPoints && full === 4 && freed === 2,
      detail: `placed=${placed.length} points=${JSON.stringify(points)} full=${full} freed=${freed}`,
    };
  } finally {
    cleanTable(a, table, at);
  }
}

/** An oven saved with an old spot marker still counts on the top and still blocks folding. */
export async function campTableLegacyOven(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  try {
    const [left] = TABLE_SPOTS;
    const top = hostSpotPoint(
      { at: table.location, yaw: table.getRotation().y },
      left,
      TABLE_TOP_PX,
    );
    const legacy = await summonMarkedOven(a, top, `camp_table:${table.id}:0`);
    await wait(22);
    const kept = legacy?.isValid === true;
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(TEST_TABLE_HIT_EVENT, table.id);
      await wait(2);
    }
    const guarded = table.isValid;
    await placeOnTableAt(table, left.x, left.z);
    const blocked = ovensNear(a, at).length === 1;
    await placeOnTableAt(table, -left.x, left.z);
    const beside = ovensNear(a, at).length === 2;
    return {
      pass: kept && guarded && blocked && beside,
      detail: `kept=${kept} guarded=${guarded} blocked=${blocked} beside=${beside}`,
    };
  } finally {
    cleanTable(a, table, at);
  }
}

/**
 * A lantern and an oven share one top: the lantern stands on it and lights the
 * cell above, both block folding, a fifth item is refused at a free point, and
 * taking both back clears the light and lets the table fold (ADR 0185).
 */
export async function campTableLantern(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  const hitThree = async (event: string, id: string) => {
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(event, id);
      await wait(2);
    }
  };
  const placeLantern = (x: number, z: number) =>
    placeOnTableAt(table, x, z, TEST_GAS_LANTERN_ON_TABLE_EVENT);
  try {
    const host = { at: table.location, yaw: table.getRotation().y };
    const onTop = (entity: Entity) =>
      Math.abs(entity.location.y - (table.location.y + TABLE_TOP_PX / 16)) <
      0.05;
    await placeOnTableAt(table, -9, 0);
    await placeLantern(15, 0);
    const [oven] = ovensNear(a, at);
    const [lantern] = lanternsNear(a, at);
    if (!oven || !lantern)
      return { pass: false, detail: `oven=${!!oven} lantern=${!!lantern}` };
    await wait(22);
    const standing =
      onTop(oven) &&
      onTop(lantern) &&
      Math.abs(hostLocalPx(host, lantern.location).x - 11.25) < 0.1;

    system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, lantern.id);
    await wait(2);
    const lightCell = {
      x: Math.floor(lantern.location.x),
      y: Math.floor(table.location.y) + 1,
      z: Math.floor(lantern.location.z),
    };
    const lit =
      a.dim.getBlock(lightCell)?.typeId === "minecraft:light_block_15";

    await hitThree(TEST_TABLE_HIT_EVENT, table.id);
    const guarded =
      table.isValid && totalAmount(droppedItems(a, at, CAMP_TABLE_ITEM)) === 0;

    const fillers: (Entity | undefined)[] = [];
    for (let i = 0; i < 2; i++)
      fillers.push(
        await summonMarkedOven(a, at, `camp_table:${table.id}:@-9,0`),
      );
    await placeLantern(2, 0);
    const refused = lanternsNear(a, at).length === 1;
    fillers[0]?.remove();
    await placeLantern(2, 0);
    const extra = lanternsNear(a, at).filter((e) => e.id !== lantern.id);
    const freed = extra.length === 1 && extra.every(onTop);
    for (const entity of [...extra, fillers[1]]) entity?.remove();

    await hitThree(TEST_DUTCH_OVEN_HIT_EVENT, oven.id);
    await hitThree(TEST_GAS_LANTERN_HIT_EVENT, lantern.id);
    const returned =
      totalAmount(droppedItems(a, at, DUTCH_OVEN_ITEM)) === 1 &&
      totalAmount(droppedItems(a, at, GAS_LANTERN_ITEM)) === 1 &&
      ovensNear(a, at).length === 0 &&
      lanternsNear(a, at).length === 0;
    const dark = a.dim.getBlock(lightCell)?.isAir === true;
    await hitThree(TEST_TABLE_HIT_EVENT, table.id);
    const folded =
      !table.isValid && totalAmount(droppedItems(a, at, CAMP_TABLE_ITEM)) === 1;
    return {
      pass:
        standing &&
        lit &&
        guarded &&
        refused &&
        freed &&
        returned &&
        dark &&
        folded,
      detail: `standing=${standing} lit=${lit} guarded=${guarded} refused=${refused} freed=${freed} returned=${returned} dark=${dark} folded=${folded}`,
    };
  } finally {
    cleanTable(a, table, at);
  }
}

/** Checks the fire pit's initial state and both directions of the ignition toggle. */
export async function firePitIgnition(a: Arena): Promise<Outcome> {
  const at = firePitAt(a);
  const pit = summonFirePit(a, at);
  if (!pit) return { pass: false, detail: "fire pit not spawned" };
  try {
    const initial = pit.getProperty(FIRE_PIT_LIT_PROPERTY);
    system.sendScriptEvent(TEST_FIRE_PIT_EVENT, pit.id);
    await wait(2);
    const burning = pit.getProperty(FIRE_PIT_LIT_PROPERTY);
    system.sendScriptEvent(TEST_FIRE_PIT_EVENT, pit.id);
    await wait(2);
    const extinguished = pit.getProperty(FIRE_PIT_LIT_PROPERTY);
    const family = pit.matches({ families: ["yasu_ride_fire_pit"] });
    return {
      pass:
        initial === false &&
        burning === true &&
        extinguished === false &&
        family,
      detail: `initial=${initial} burning=${burning} extinguished=${extinguished} family=${family}`,
    };
  } finally {
    if (pit.isValid) pit.remove();
  }
}

/** Checks the ground oven's initial state, visual toggle, and three-hit take-back. */
export async function dutchOvenSimmerAndTakeBack(a: Arena): Promise<Outcome> {
  const at = a.at(CELL.x + 0.5, a.gy, CELL.z + 14.5);
  a.dim.runCommand(`summon ${DUTCH_OVEN_TYPE} ${at.x} ${at.y} ${at.z}`);
  const oven = a.dim.getEntities({
    type: DUTCH_OVEN_TYPE,
    location: at,
    maxDistance: 1.5,
  })[0];
  if (!oven) return { pass: false, detail: "Dutch oven not spawned" };
  const items = () => droppedItems(a, at, DUTCH_OVEN_ITEM);
  try {
    const initial = oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY);
    system.sendScriptEvent(TEST_DUTCH_OVEN_SIMMER_EVENT, oven.id);
    await wait(2);
    const simmering = oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY);
    system.sendScriptEvent(TEST_DUTCH_OVEN_HIT_EVENT, oven.id);
    await wait(2);
    const afterOne = oven.isValid;
    for (let i = 0; i < 2; i++) {
      system.sendScriptEvent(TEST_DUTCH_OVEN_HIT_EVENT, oven.id);
      await wait(2);
    }
    const amount = totalAmount(items());
    return {
      pass:
        initial === false &&
        simmering === true &&
        afterOne &&
        !oven.isValid &&
        amount === 1,
      detail: `initial=${initial} simmering=${simmering} afterOne=${afterOne} afterThree=${oven.isValid} items=${amount}`,
    };
  } finally {
    if (oven.isValid) oven.remove();
    for (const item of items()) item.remove();
  }
}

/** Covered hits leave the pit intact and do not count toward folding it. */
export async function firePitCoveredTakeBack(a: Arena): Promise<Outcome> {
  const at = firePitAt(a);
  const pit = summonFirePit(a, at);
  if (!pit) return { pass: false, detail: "fire pit not spawned" };
  const items = () => droppedItems(a, at, FIRE_PIT_ITEM);
  try {
    const initial = pit.getProperty(FIRE_PIT_COVERED_PROPERTY);
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    await wait(2);
    const covered = pit.getProperty(FIRE_PIT_COVERED_PROPERTY);
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(TEST_FIRE_PIT_HIT_EVENT, pit.id);
      await wait(2);
    }
    if (!pit.isValid) return { pass: false, detail: "covered pit folded" };
    const coveredDrops = items().length;
    const oven = ovensNear(a, at)[0];
    if (!oven) return { pass: false, detail: "hosted oven missing" };
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(TEST_DUTCH_OVEN_HIT_EVENT, oven.id);
      await wait(2);
    }
    const uncovered = pit.getProperty(FIRE_PIT_COVERED_PROPERTY);
    for (let i = 0; i < 2; i++) {
      system.sendScriptEvent(TEST_FIRE_PIT_HIT_EVENT, pit.id);
      await wait(2);
    }
    const afterTwo = pit.isValid;
    system.sendScriptEvent(TEST_FIRE_PIT_HIT_EVENT, pit.id);
    await wait(2);
    const amount = totalAmount(items());
    return {
      pass:
        initial === false &&
        covered === true &&
        coveredDrops === 0 &&
        uncovered === false &&
        afterTwo &&
        !pit.isValid &&
        amount === 1,
      detail: `initial=${initial} covered=${covered} coveredDrops=${coveredDrops} uncovered=${uncovered} afterTwo=${afterTwo} folded=${!pit.isValid} items=${amount}`,
    };
  } finally {
    if (pit.isValid) pit.remove();
    for (const item of items()) item.remove();
    for (const oven of ovensNear(a, at)) oven.remove();
    for (const item of droppedItems(a, at, DUTCH_OVEN_ITEM)) item.remove();
  }
}

/** Places an oven on the grill through the production use case without a player. */
export async function dutchOvenOnPit(a: Arena): Promise<Outcome> {
  const at = firePitAt(a);
  const pit = summonFirePit(a, at);
  if (!pit) return { pass: false, detail: "fire pit not spawned" };
  try {
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    await wait(4);
    const oven = ovensNear(a, at)[0];
    if (!oven) return { pass: false, detail: "oven not placed" };
    const covered = pit.getProperty(FIRE_PIT_COVERED_PROPERTY) === true;
    const simmering = oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === true;
    await wait(22);
    const standing =
      Math.abs(oven.location.y - (pit.location.y + FIRE_PIT_TOP_PX / 16)) <
      0.05;
    return {
      pass: covered && simmering && standing,
      detail: `covered=${covered} simmering=${simmering} standing=${standing}`,
    };
  } finally {
    for (const oven of ovensNear(a, at)) oven.remove();
    if (pit.isValid) pit.remove();
  }
}

export async function dutchOvenOnePerPit(a: Arena): Promise<Outcome> {
  const at = firePitAt(a);
  const pit = summonFirePit(a, at);
  if (!pit) return { pass: false, detail: "fire pit not spawned" };
  try {
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    await wait(4);
    const count = ovensNear(a, at).length;
    const covered = pit.getProperty(FIRE_PIT_COVERED_PROPERTY) === true;
    return {
      pass: count === 1 && covered,
      detail: `ovens=${count} covered=${covered}`,
    };
  } finally {
    for (const oven of ovensNear(a, at)) oven.remove();
    if (pit.isValid) pit.remove();
  }
}

/**
 * Removes a host and waits for the host check to remove every item standing
 * on it, with no dropped oven or lantern item (ADR 0185).
 */
async function removeHostAndWait(
  a: Arena,
  at: Vector3,
  host: Entity,
  items: readonly Entity[],
) {
  await wait(2);
  const kept = items.every((item) => item.isValid);
  host.remove();
  // The host check runs every hostCheckTicks and a busy server stretches it.
  for (let i = 0; i < 120 && items.some((item) => item.isValid); i++)
    await wait(1);
  const removed = items.every((item) => !item.isValid);
  const drops = totalAmount([
    ...droppedItems(a, at, DUTCH_OVEN_ITEM),
    ...droppedItems(a, at, GAS_LANTERN_ITEM),
  ]);
  return { kept, removed, drops };
}

async function hostRemovalTakesOven(
  a: Arena,
  at: Vector3,
  host: Entity,
): Promise<Outcome> {
  const oven = ovensNear(a, at)[0];
  if (!oven) return { pass: false, detail: "oven not placed" };
  const { kept, removed, drops } = await removeHostAndWait(a, at, host, [oven]);
  const none = ovensNear(a, at).length === 0;
  return {
    pass: kept && removed && none && drops === 0,
    detail: `kept=${kept} removed=${removed} none=${none} drops=${drops}`,
  };
}

interface TableLantern {
  readonly lantern: Entity;
  readonly lightCell: Vector3;
  readonly lit: boolean;
}

/** Places a lantern on the table, switches it on, and returns it with its light cell. */
async function litTableLantern(
  a: Arena,
  table: Entity,
  x: number,
): Promise<TableLantern | undefined> {
  const at = table.location;
  const before = new Set(lanternsNear(a, at).map((e) => e.id));
  await placeOnTableAt(table, x, 0, TEST_GAS_LANTERN_ON_TABLE_EVENT);
  const lantern = lanternsNear(a, at).find((e) => !before.has(e.id));
  if (!lantern) return undefined;
  system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, lantern.id);
  await wait(2);
  const lightCell = {
    x: Math.floor(lantern.location.x),
    y: Math.floor(table.location.y) + 1,
    z: Math.floor(lantern.location.z),
  };
  const lit = a.dim.getBlock(lightCell)?.typeId === "minecraft:light_block_15";
  return { lantern, lightCell, lit };
}

/**
 * Removes the table and checks that its lit lantern and every other item on it
 * go, leaving no light block and no dropped item (ADR 0185).
 */
async function tableRemovalTakesLantern(
  a: Arena,
  at: Vector3,
  table: Entity,
  { lantern, lightCell, lit }: TableLantern,
  others: readonly Entity[] = [],
): Promise<Outcome> {
  const { kept, removed, drops } = await removeHostAndWait(a, at, table, [
    ...others,
    lantern,
  ]);
  const dark = a.dim.getBlock(lightCell)?.isAir === true;
  return {
    pass: lit && kept && removed && dark && drops === 0,
    detail: `lit=${lit} kept=${kept} removed=${removed} dark=${dark} drops=${drops}`,
  };
}

export async function campTableRemoveOven(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  try {
    await placeOnTableAt(table, -5, 0);
    return await hostRemovalTakesOven(a, at, table);
  } finally {
    cleanTable(a, table, at);
  }
}

export async function campPitRemoveOven(a: Arena): Promise<Outcome> {
  const at = firePitAt(a);
  const pit = summonFirePit(a, at);
  if (!pit) return { pass: false, detail: "fire pit not spawned" };
  try {
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    await wait(2);
    return await hostRemovalTakesOven(a, at, pit);
  } finally {
    for (const oven of ovensNear(a, at)) oven.remove();
    if (pit.isValid) pit.remove();
    for (const item of droppedItems(a, at, DUTCH_OVEN_ITEM)) item.remove();
  }
}

/** A lit lantern goes with its table, leaving no light block and no item (ADR 0185). */
export async function campTableRemoveLantern(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  try {
    const placed = await litTableLantern(a, table, 5);
    if (!placed) return { pass: false, detail: "lantern not placed" };
    return await tableRemovalTakesLantern(a, at, table, placed);
  } finally {
    cleanTable(a, table, at);
  }
}

/**
 * A ground lantern beside a removed table stays: the host check skips a
 * lantern with no marker. The table's own lantern going shows the check ran.
 */
export async function campGroundLanternKept(a: Arena): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  // Clear of the table's top in either orientation, but within cleanTable's reach.
  const beside = { x: at.x, y: a.gy, z: at.z - 1.5 };
  try {
    const placed = await litTableLantern(a, table, 0);
    if (!placed) return { pass: false, detail: "lantern not placed" };
    a.dim.runCommand(
      `summon ${GAS_LANTERN_TYPE} ${beside.x} ${beside.y} ${beside.z}`,
    );
    const ground = lanternsNear(a, beside).find(
      (e) => e.id !== placed.lantern.id,
    );
    if (!ground) return { pass: false, detail: "ground lantern not spawned" };
    const { removed, drops } = await removeHostAndWait(a, at, table, [
      placed.lantern,
    ]);
    // Two more host checks pass after the one that took the table's lantern.
    await wait(DUTCH_OVEN_SPEC.hostCheckTicks * 2);
    const kept = ground.isValid;
    return {
      pass: removed && kept && drops === 0,
      detail: `hostedRemoved=${removed} groundKept=${kept} drops=${drops}`,
    };
  } finally {
    for (const lantern of lanternsNear(a, beside)) lantern.remove();
    cleanTable(a, table, at);
  }
}

/** An oven and a lit lantern on one table both go with it, with no drop. */
export async function campTableRemoveOvenAndLantern(
  a: Arena,
): Promise<Outcome> {
  const at = TABLE_AT(a);
  const table = summonTable(a, at);
  if (!table) return { pass: false, detail: "table not spawned" };
  try {
    await placeOnTableAt(table, -9, 0);
    const oven = ovensNear(a, at)[0];
    const placed = await litTableLantern(a, table, 15);
    if (!oven || !placed)
      return { pass: false, detail: `oven=${!!oven} lantern=${!!placed}` };
    return await tableRemovalTakesLantern(a, at, table, placed, [oven]);
  } finally {
    cleanTable(a, table, at);
  }
}

export async function gasLanternTakeBack(a: Arena): Promise<Outcome> {
  const at = a.at(CELL.x + 0.5, a.gy, CELL.z + 17.5);
  const items = () => droppedItems(a, at, GAS_LANTERN_ITEM);
  let lantern: Entity | undefined;
  try {
    a.dim.runCommand(`summon ${GAS_LANTERN_TYPE} ${at.x} ${at.y} ${at.z}`);
    lantern = a.dim.getEntities({
      type: GAS_LANTERN_TYPE,
      location: at,
      maxDistance: 1.5,
    })[0];
    if (!lantern) return { pass: false, detail: "Gas Lantern not spawned" };
    const initial = lantern.getProperty(GAS_LANTERN_LIT_PROPERTY);
    const family = lantern.getComponent("minecraft:type_family");
    const matchesFamily =
      family?.hasTypeFamily("yasu_ride_gas_lantern") === true &&
      family.hasTypeFamily("inanimate");
    let survived = true;
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(TEST_GAS_LANTERN_HIT_EVENT, lantern.id);
      await wait(2);
      if (i < 2) survived &&= lantern.isValid;
    }
    const amount = totalAmount(items());
    return {
      pass:
        initial === false &&
        matchesFamily &&
        survived &&
        !lantern.isValid &&
        amount === 1,
      detail: `initial=${initial} family=${matchesFamily} survived=${survived} afterThree=${lantern.isValid} items=${amount}`,
    };
  } finally {
    if (lantern?.isValid) lantern.remove();
    for (const item of items()) item.remove();
  }
}

export async function gasLanternSwitch(a: Arena): Promise<Outcome> {
  const at = a.at(CELL.x + 0.5, a.gy, CELL.z + 17.5);
  const cell = { x: Math.floor(at.x), y: at.y, z: Math.floor(at.z) };
  const support = { ...cell, y: cell.y - 1 };
  const previousSupport = a.dim.getBlock(support)?.permutation;
  const lanterns = () =>
    a.dim.getEntities({ type: GAS_LANTERN_TYPE, location: at, maxDistance: 2 });
  const summon = () => {
    a.dim.runCommand(`summon ${GAS_LANTERN_TYPE} ${at.x} ${at.y} ${at.z}`);
    return lanterns()[0];
  };
  const air = () => a.dim.getBlock(cell)?.isAir === true;
  const lit = (entity: Entity) =>
    entity.getProperty(GAS_LANTERN_LIT_PROPERTY) === true &&
    a.dim.getBlock(cell)?.typeId === "minecraft:light_block_15";
  const unlit = (entity: Entity) =>
    entity.getProperty(GAS_LANTERN_LIT_PROPERTY) === false && air();
  try {
    a.dim.getBlock(support)?.setType("minecraft:stone");
    a.dim.getBlock(cell)?.setType("minecraft:air");
    const first = summon();
    if (!first) return { pass: false, detail: "Gas Lantern not spawned" };
    const initial = unlit(first);
    system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, first.id);
    await wait(2);
    const on = lit(first);
    await wait(12);
    system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, first.id);
    await wait(2);
    const off = unlit(first);
    await wait(12);
    system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, first.id);
    await wait(2);
    const onAgain = lit(first);
    a.dim.runCommand(
      `kill @e[type=${GAS_LANTERN_TYPE},x=${at.x},y=${at.y},z=${at.z},r=2]`,
    );
    await wait(25);
    const killed = !first.isValid && air();
    const second = summon();
    if (!second)
      return { pass: false, detail: "second Gas Lantern not spawned" };
    system.sendScriptEvent(TEST_GAS_LANTERN_EVENT, second.id);
    await wait(2);
    const secondOn = lit(second);
    for (let i = 0; i < 3; i++) {
      system.sendScriptEvent(TEST_GAS_LANTERN_HIT_EVENT, second.id);
      await wait(2);
    }
    const takenBack = !second.isValid && air();
    return {
      pass: initial && on && off && onAgain && killed && secondOn && takenBack,
      detail: `initial=${initial} on=${on} off=${off} onAgain=${onAgain} killed=${killed} secondOn=${secondOn} takenBack=${takenBack}`,
    };
  } finally {
    for (const entity of lanterns()) entity.remove();
    for (const item of droppedItems(a, at, GAS_LANTERN_ITEM)) item.remove();
    a.dim.getBlock(cell)?.setType("minecraft:air");
    if (previousSupport)
      a.dim.getBlock(support)?.setPermutation(previousSupport);
  }
}

/** A table oven starts with the lid on and a pit oven simmering; each toggle after the cooldown flips the lid (ADR 0191). */
export async function dutchOvenLidToggle(a: Arena): Promise<Outcome> {
  const tableAt = TABLE_AT(a);
  const pitAt = firePitAt(a);
  let table: Entity | undefined;
  let pit: Entity | undefined;
  try {
    table = summonTable(a, tableAt);
    pit = summonFirePit(a, pitAt);
    if (!table || !pit) return { pass: false, detail: "hosts not spawned" };
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_TABLE_EVENT, `${table.id} 0 0`);
    system.sendScriptEvent(TEST_DUTCH_OVEN_ON_PIT_EVENT, pit.id);
    await wait(4);
    const tableOven = ovensNear(a, tableAt)[0];
    const pitOven = ovensNear(a, pitAt)[0];
    if (!tableOven || !pitOven)
      return { pass: false, detail: "ovens not placed" };
    const initial =
      tableOven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === false &&
      pitOven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === true;
    system.sendScriptEvent(TEST_DUTCH_OVEN_SIMMER_EVENT, tableOven.id);
    system.sendScriptEvent(TEST_DUTCH_OVEN_SIMMER_EVENT, pitOven.id);
    await wait(2);
    const flipped =
      tableOven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === true &&
      pitOven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === false;
    await wait(LIGHT_SWITCH_COOLDOWN_TICKS);
    system.sendScriptEvent(TEST_DUTCH_OVEN_SIMMER_EVENT, tableOven.id);
    await wait(2);
    const closed =
      tableOven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === false;
    const covered = pit.getProperty(FIRE_PIT_COVERED_PROPERTY) === true;
    return {
      pass: initial && flipped && closed && covered,
      detail: `initial=${initial} flipped=${flipped} closed=${closed} covered=${covered}`,
    };
  } finally {
    for (const at of [tableAt, pitAt])
      for (const oven of ovensNear(a, at)) oven.remove();
    if (table?.isValid) table.remove();
    if (pit?.isValid) pit.remove();
  }
}

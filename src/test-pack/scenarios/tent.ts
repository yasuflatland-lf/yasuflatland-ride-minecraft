// In-game checks of the tent entity contract (ADR 0130), of pitching and
// taking down the tent (ADR 0131), of its flaps (ADR 0132), of its
// mattresses (ADR 0133), of switching its lantern (ADR 0134), and of its
// paint events (ADR 0135).

import { type Entity, ItemStack, system } from "@minecraft/server";
import { FLAP_IDS } from "../../domain/camp/flaps";
import { legacyTentClearCells } from "../../domain/camp/legacyTent";
import { TENT_SPEC } from "../../domain/camp/spec";
import {
  type FlapId,
  PITCHED_STATE,
  TENT_FLAPS,
  type TentPose,
  tentCellAt,
  tentCells,
  tentClearCells,
  tentEntityLocation,
  tentGroundCells,
  tentPose,
} from "../../domain/camp/tent";
import { TRAPEZOID_LAYOUT } from "../../domain/camp/tentLayout";
import { type Cell, cellOf } from "../../domain/shared/cells";
import { LIGHT_SWITCH_COOLDOWN_TICKS } from "../../domain/shared/debounce";
import { PAINTS } from "../../domain/shared/paint";
import {
  TENT_CEILING_BLOCK,
  TENT_FLAP_BLOCK,
  TENT_FLAP_PROPERTY,
  TENT_ITEM,
  TENT_LANTERN_BLOCK,
  TENT_LANTERN_PROPERTY,
  TENT_LIT_STATE,
  TENT_MATTRESS_BLOCK,
  TENT_OPEN_STATE,
  TENT_TYPE,
  TENT_WALL_BLOCK,
} from "../../infrastructure/camp/identifiers";
import {
  TEST_TENT_FLAP_EVENT,
  TEST_TENT_FOLD_LEGACY_EVENT,
  TEST_TENT_HIT_EVENT,
  TEST_TENT_LANTERN_EVENT,
  TEST_TENT_PITCH_EVENT,
  TEST_TENT_REGISTRY_DAMAGE_EVENT,
} from "../../infrastructure/camp/testHooks/identifiers";
import { paintEvent } from "../../infrastructure/shared/dyes";
import { type Arena, spawnCar, wait } from "../arena";
import { inside, worldBounds } from "../lane";
import type { Outcome } from "../outcome";
import { PAINT_VARIANT } from "./support/paintContract";
import { lanternCell, TENT_FAMILY } from "./support/tentContract";

export async function tentEntityContract(a: Arena): Promise<Outcome> {
  const at = a.at(119.5, a.gy + 2, 46.5);
  a.dim.runCommand(`summon ${TENT_TYPE} ${at.x} ${at.y} ${at.z}`);
  const tent = a.dim.getEntities({
    type: TENT_TYPE,
    location: at,
    maxDistance: 1.5,
  })[0];
  if (!tent) return { pass: false, detail: "tent not spawned" };
  try {
    await wait(10);
    const y = tent.location.y;
    const family = tent.matches({ families: [TENT_FAMILY] });
    const inanimate = tent.matches({ families: ["inanimate"] });
    const flaps = Object.values(TENT_FLAP_PROPERTY).map((p) =>
      tent.getProperty(p),
    );
    const lantern = tent.getProperty(TENT_LANTERN_PROPERTY);
    const variant = tent.getComponent("minecraft:variant")?.value;
    tent.applyDamage(5);
    const health = tent.getComponent("minecraft:health")?.currentValue;
    const item = new ItemStack(TENT_ITEM, 1);
    return {
      pass:
        Math.abs(y - at.y) < 0.01 &&
        family &&
        inanimate &&
        flaps.every((v) => v === 0) &&
        lantern === false &&
        variant === 0 &&
        health === 20 &&
        item.typeId === TENT_ITEM,
      detail: `y=${y} family=${family} inanimate=${inanimate} flaps=${flaps} lantern=${lantern} variant=${variant} health=${health} item=${item.typeId}`,
    };
  } finally {
    if (tent.isValid) tent.remove();
  }
}

// The tent strip x 106..114, z 45..58: clear of the chair cells (x 119, z 40..43),
// the camper tank (z 61..69), and the park spot (z 73..84). The pitch message's
// tent faces north (yaw 180); layout helpers locate its footprint and entity.
const STRIP = { minX: 106, maxX: 114, minZ: 45, maxZ: 58 } as const;
const PITCH_WAIT_TICKS = 20;

// The pitch message clicks the ground at (110, gy - 1, 46) with the player
// facing south (yaw 0), so the tent faces north.
const pitchClick = (a: Arena) => a.at(110, a.gy - 1, 46);
const PITCH_YAW = 0;
const pitchMessage = (a: Arena) => {
  const c = pitchClick(a);
  return `${c.x} ${c.y} ${c.z} ${PITCH_YAW}`;
};
const pitchedPose = (a: Arena): TentPose =>
  tentPose(cellOf(pitchClick(a)), PITCH_YAW);
const tentEntityAt = (a: Arena) => tentEntityLocation(pitchedPose(a));
const laidCells = (a: Arena) => tentCells(pitchedPose(a), PITCHED_STATE);
const wallCell = (a: Arena) => {
  const wall = laidCells(a).find(({ block }) => block.type === "wall");
  if (!wall) throw new Error("test tent has no wall cell");
  return wall;
};

function tentsInStrip(a: Arena): Entity[] {
  const bounds = worldBounds(a.lane, STRIP);
  return a.dim
    .getEntities({ type: TENT_TYPE })
    .filter((e) => inside(bounds, e.location, 0));
}

const TENT_BLOCKS = [
  TENT_WALL_BLOCK,
  TENT_CEILING_BLOCK,
  TENT_FLAP_BLOCK,
  TENT_MATTRESS_BLOCK,
  TENT_LANTERN_BLOCK,
];

/** How many of the footprint's cells hold each tent block, by type id. */
function tentBlockCounts(
  a: Arena,
  cells: readonly Cell[] = tentClearCells(pitchedPose(a)),
): Map<string, number> {
  const counts = new Map<string, number>(TENT_BLOCKS.map((t) => [t, 0]));
  for (const cell of cells) {
    const type = a.dim.getBlock(cell)?.typeId;
    if (type === undefined) continue;
    const count = counts.get(type);
    if (count !== undefined) counts.set(type, count + 1);
  }
  return counts;
}

function tentBlocksInFootprint(a: Arena): number {
  return [...tentBlockCounts(a).values()].reduce((n, c) => n + c, 0);
}

/**
 * Pitches the test tent and returns its entity; throws when it is not there
 * within 20 ticks. A tent the previous test removed leaves the registry on a
 * later tick (tentLifecycle), and until then its camp space refuses the
 * pitch, so the message is sent again each tick until the tent stands.
 */
async function pitchTestTent(
  a: Arena,
  message = pitchMessage(a),
): Promise<Entity> {
  const at = tentEntityAt(a);
  for (let t = 0; t < PITCH_WAIT_TICKS; t++) {
    system.sendScriptEvent(TEST_TENT_PITCH_EVENT, message);
    await wait(1);
    const tent = a.dim.getEntities({
      type: TENT_TYPE,
      location: at,
      maxDistance: 0.5,
    })[0];
    const front = TENT_FLAPS.front.every(
      (cell) =>
        a.dim.getBlock(tentCellAt(pitchedPose(a), cell))?.typeId ===
        TENT_FLAP_BLOCK,
    );
    if (tent && front) return tent;
  }
  throw new Error("tent not pitched");
}

/**
 * Removes tents in the strip, the tent items a take-down dropped, and empties
 * the strip above the ground. A dropped item left behind would be counted by
 * the next scenario in the same shard that takes a tent down.
 */
function clearTentStrip(a: Arena): void {
  for (const item of tentItemsNear(a)) item.remove();
  for (const tent of tentsInStrip(a)) if (tent.isValid) tent.remove();
  a.dim.runCommand(
    `fill ${a.box(STRIP.minX, a.gy, STRIP.minZ, STRIP.maxX, a.gy + 3, STRIP.maxZ)} air`,
  );
}

/** Sends the TENT_SPEC.recovery.hits test hits that take the tent down, two ticks apart. */
async function takeDownTestTent(tentId: string): Promise<void> {
  for (let i = 0; i < TENT_SPEC.recovery.hits; i++) {
    system.sendScriptEvent(TEST_TENT_HIT_EVENT, tentId);
    await wait(2);
  }
}

function tentItemsNear(a: Arena): Entity[] {
  return a.dim
    .getEntities({
      type: "minecraft:item",
      location: tentEntityAt(a),
      maxDistance: 3,
    })
    .filter(
      (e) => e.getComponent("minecraft:item")?.itemStack.typeId === TENT_ITEM,
    );
}

export async function tentRegistryRebuild(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const id = tent.id;
    const wall = wallCell(a);
    system.sendScriptEvent(TEST_TENT_REGISTRY_DAMAGE_EVENT, "damage");
    await wait(40);
    const standing = tentsInStrip(a).some((entity) => entity.id === id);
    const sheltered = a.dim.getBlock(wall)?.typeId === TENT_WALL_BLOCK;
    const before = tentItemsNear(a).length;
    await takeDownTestTent(id);
    const left = tentsInStrip(a).length;
    const items = tentItemsNear(a);
    const amount = items[0]?.getComponent("minecraft:item")?.itemStack.amount;
    return {
      pass:
        standing &&
        sheltered &&
        before === 0 &&
        left === 0 &&
        items.length === 1 &&
        amount === 1,
      detail: `standing=${standing} wall=${sheltered} before=${before} left=${left} items=${items.length} amount=${amount}`,
    };
  } finally {
    system.sendScriptEvent(TEST_TENT_REGISTRY_DAMAGE_EVENT, "reset");
    await wait(2);
    clearTentStrip(a);
  }
}

export async function tentFoldLegacy(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const legacyCells = legacyTentClearCells(pitchedPose(a));
    const tail = legacyCells.at(-1);
    if (!tail) throw new Error("legacy clear box is empty");
    // Plant an old tent block beyond the current footprint to prove cleanup retains the full legacy reach.
    a.dim.runCommand(
      `setblock ${tail.x} ${tail.y} ${tail.z} ${TENT_WALL_BLOCK}`,
    );
    const count = () =>
      [...tentBlockCounts(a, legacyCells).values()].reduce(
        (sum, n) => sum + n,
        0,
      );
    const before = count();
    const id = tent.id;
    system.sendScriptEvent(TEST_TENT_FOLD_LEGACY_EVENT, id);
    await wait(2);
    // Sending it again also checks that a removed registry entry cannot refund twice.
    system.sendScriptEvent(TEST_TENT_FOLD_LEGACY_EVENT, id);
    await wait(2);
    const blocks = count();
    const entities = tentsInStrip(a).length;
    const items = tentItemsNear(a);
    const amount = items[0]?.getComponent("minecraft:item")?.itemStack.amount;
    return {
      pass:
        before > 0 &&
        blocks === 0 &&
        entities === 0 &&
        items.length === 1 &&
        amount === 1,
      detail: `before=${before} blocks=${blocks} tents=${entities} items=${items.length} amount=${amount}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

export async function tentPitchAndTakeDown(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const tents = tentsInStrip(a).length;
    const yaw = Math.abs(tent.getRotation().y);
    const counts = tentBlockCounts(a);
    const shelter =
      (counts.get(TENT_WALL_BLOCK) ?? 0) +
      (counts.get(TENT_CEILING_BLOCK) ?? 0);
    const flaps = counts.get(TENT_FLAP_BLOCK) ?? 0;
    const mattresses = counts.get(TENT_MATTRESS_BLOCK) ?? 0;
    const lanterns = counts.get(TENT_LANTERN_BLOCK) ?? 0;
    const stone = wallCell(a);
    a.dim.runCommand(`setblock ${stone.x} ${stone.y} ${stone.z} cobblestone`);
    await takeDownTestTent(tent.id);
    const left = tentsInStrip(a).length;
    const after = tentBlocksInFootprint(a);
    const kept = a.dim.getBlock(stone)?.typeId;
    const items = tentItemsNear(a).reduce(
      (n, e) => n + (e.getComponent("minecraft:item")?.itemStack.amount ?? 0),
      0,
    );
    return {
      pass:
        tents === 1 &&
        yaw === 180 &&
        shelter ===
          laidCells(a).filter(
            ({ block }) => block.type === "wall" || block.type === "ceiling",
          ).length &&
        flaps === Object.values(TENT_FLAPS).flat().length &&
        mattresses === TRAPEZOID_LAYOUT.mattresses.flat().length &&
        lanterns === 1 &&
        left === 0 &&
        after === 0 &&
        kept === "minecraft:cobblestone" &&
        items === 1,
      detail: `tents=${tents} yaw=${yaw} shelter=${shelter} flaps=${flaps} mattresses=${mattresses} lanterns=${lanterns} left=${left} after=${after} kept=${kept} items=${items}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

/** Sends the pitch message and reports what stands in the strip a few ticks later. */
async function refusedPitch(
  a: Arena,
): Promise<{ tents: number; laid: number }> {
  system.sendScriptEvent(TEST_TENT_PITCH_EVENT, pitchMessage(a));
  await wait(5);
  return { tents: tentsInStrip(a).length, laid: tentBlocksInFootprint(a) };
}

export async function tentRefuseStep(a: Arena): Promise<Outcome> {
  try {
    const blocked = wallCell(a);
    a.dim.runCommand(`setblock ${blocked.x} ${blocked.y} ${blocked.z} stone`);
    const { tents, laid } = await refusedPitch(a);
    return {
      pass: tents === 0 && laid === 0,
      detail: `tents=${tents} laid=${laid}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

export async function tentRefuseVehicleSpace(a: Arena): Promise<Outcome> {
  const localPose = tentPose(cellOf({ x: 110, y: a.gy - 1, z: 46 }), PITCH_YAW);
  const at = lanternCell(localPose);
  const car = spawnCar(a, at.x + 0.5, at.z + 0.5, 0);
  try {
    await wait(2);
    const { tents } = await refusedPitch(a);
    return { pass: tents === 0, detail: `tents=${tents}` };
  } finally {
    if (car.isValid) car.remove();
    clearTentStrip(a);
  }
}

export async function tentRelayLostCell(a: Arena): Promise<Outcome> {
  try {
    await pitchTestTent(a);
    const wall = wallCell(a);
    const before = a.dim.getBlock(wall)?.typeId;
    a.dim.runCommand(`setblock ${wall.x} ${wall.y} ${wall.z} air`);
    const lost = a.dim.getBlock(wall)?.typeId;
    await wait(TENT_SPEC.cellRecheckTicks + 2);
    const after = a.dim.getBlock(wall)?.typeId;
    return {
      pass:
        before === TENT_WALL_BLOCK &&
        lost === "minecraft:air" &&
        after === TENT_WALL_BLOCK,
      detail: `before=${before} lost=${lost} after=${after}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

export async function tentPitchOnSnow(a: Arena): Promise<Outcome> {
  try {
    for (const ground of tentGroundCells(pitchedPose(a)))
      a.dim.runCommand(
        `setblock ${ground.x} ${ground.y + 1} ${ground.z} snow_layer`,
      );
    // The click lands on the snow layer itself, one cell above the ground.
    const click = pitchClick(a);
    await pitchTestTent(a, `${click.x} ${click.y + 1} ${click.z} ${PITCH_YAW}`);
    const laid = tentBlocksInFootprint(a);
    const tarp = a.dim.getBlock(pitchedPose(a))?.typeId;
    return {
      pass: laid === laidCells(a).length && tarp === "minecraft:air",
      detail: `laid=${laid} tarp=${tarp}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

/** Each flap's laid open state, "missing" when a cell does not hold a tent_flap. */
function flapStates(a: Arena): Map<FlapId, (boolean | "missing")[]> {
  const pose = pitchedPose(a);
  return new Map(
    FLAP_IDS.map((id) => [
      id,
      TENT_FLAPS[id].map((local) => {
        const block = a.dim.getBlock(tentCellAt(pose, local));
        if (block?.typeId !== TENT_FLAP_BLOCK) return "missing";
        return block.permutation.getAllStates()[TENT_OPEN_STATE] === true;
      }),
    ]),
  );
}

const flapsOpen = (
  states: Map<FlapId, (boolean | "missing")[]>,
  open: readonly FlapId[],
): boolean =>
  FLAP_IDS.every((id) =>
    (states.get(id) ?? []).every((s) => s === open.includes(id)),
  );

const describeFlaps = (states: Map<FlapId, (boolean | "missing")[]>) =>
  FLAP_IDS.map((id) => `${id}:${states.get(id)}`).join(",");

export async function tentFlapOpensAlone(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const pitched = flapStates(a);
    const tap = `${tent.id} front`;
    system.sendScriptEvent(TEST_TENT_FLAP_EVENT, tap);
    await wait(2);
    const opened = flapStates(a);
    // The echo of a tap lands within the window and must not close the flap.
    system.sendScriptEvent(TEST_TENT_FLAP_EVENT, tap);
    await wait(2);
    const echoed = flapStates(a);
    await wait(TENT_SPEC.flapSwingTicks);
    const swung = FLAP_IDS.map((id) =>
      tent.getProperty(TENT_FLAP_PROPERTY[id]),
    );
    system.sendScriptEvent(TEST_TENT_FLAP_EVENT, tap);
    await wait(2);
    const closed = flapStates(a);
    return {
      pass:
        flapsOpen(pitched, []) &&
        flapsOpen(opened, ["front"]) &&
        flapsOpen(echoed, ["front"]) &&
        swung.join() === "1,0,0,0" &&
        flapsOpen(closed, []),
      detail: `pitched=${describeFlaps(pitched)} opened=${describeFlaps(opened)} echoed=${describeFlaps(echoed)} swung=${swung} closed=${describeFlaps(closed)}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

export async function tentMattresses(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const cells = TRAPEZOID_LAYOUT.mattresses
      .flat()
      .map((cell) => tentCellAt(pitchedPose(a), cell));
    const typeAt = (c: { x: number; y: number; z: number }) =>
      a.dim.getBlock(c)?.typeId;
    const laid = cells.map(typeAt);
    const above = cells.map((c) => typeAt(cellOf({ ...c, y: c.y + 1 })));
    const mattress = cells[0];
    if (!mattress) throw new Error("test tent has no mattress cells");
    const stone = cellOf({ ...mattress, y: mattress.y + 1 });
    a.dim.runCommand(`setblock ${stone.x} ${stone.y} ${stone.z} stone`);
    await takeDownTestTent(tent.id);
    const after = cells.map(typeAt);
    const kept = typeAt(stone);
    return {
      pass:
        laid.every((t) => t === TENT_MATTRESS_BLOCK) &&
        above.every((t) => t === "minecraft:air") &&
        after.every((t) => t === "minecraft:air") &&
        kept === "minecraft:stone",
      detail: `laid=${laid.join(",")} above=${above.join(",")} after=${after.join(",")} kept=${kept}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

export async function tentLantern(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const at = lanternCell(pitchedPose(a));
    const read = () => {
      const block = a.dim.getBlock(at);
      return {
        type: block?.typeId,
        lit: block?.permutation.getAllStates()[TENT_LIT_STATE],
        on: tent.getProperty(TENT_LANTERN_PROPERTY),
      };
    };
    const show = (r: ReturnType<typeof read>) => `${r.type}/${r.lit}/${r.on}`;
    const isLantern = (r: ReturnType<typeof read>, on: boolean) =>
      r.type === TENT_LANTERN_BLOCK && r.lit === on && r.on === on;
    const press = async () => {
      system.sendScriptEvent(TEST_TENT_LANTERN_EVENT, tent.id);
      await wait(2);
      return read();
    };
    const pitched = read();
    const on = await press();
    // At once again: the cooldown keeps it on.
    const held = await press();
    await wait(LIGHT_SWITCH_COOLDOWN_TICKS);
    const off = await press();
    await wait(LIGHT_SWITCH_COOLDOWN_TICKS);
    const again = await press();
    await takeDownTestTent(tent.id);
    const gone = a.dim.getBlock(at)?.typeId;
    return {
      pass:
        isLantern(pitched, false) &&
        isLantern(on, true) &&
        isLantern(held, true) &&
        isLantern(off, false) &&
        isLantern(again, true) &&
        gone === "minecraft:air",
      detail: `pitched=${show(pitched)} on=${show(on)} held=${show(held)} off=${show(off)} again=${show(again)} gone=${gone}`,
    };
  } finally {
    clearTentStrip(a);
  }
}

/** Every paint event sets its variant, and the tent then takes down into one plain item (ADR 0135). */
export async function tentPaintEvents(a: Arena): Promise<Outcome> {
  try {
    const tent = await pitchTestTent(a);
    const variant = () => tent.getComponent("minecraft:variant")?.value;
    const wrong: string[] = [];
    for (const paint of [...PAINTS.slice(1), PAINTS[0]]) {
      tent.triggerEvent(paintEvent(paint));
      await wait(1);
      if (variant() !== PAINT_VARIANT[paint])
        wrong.push(`${paint}=${variant()}`);
    }
    const id = tent.id;
    for (let i = 0; i < TENT_SPEC.recovery.hits; i++) {
      system.sendScriptEvent(TEST_TENT_HIT_EVENT, id);
      await wait(2);
    }
    const drops = a.dim
      .getEntities({
        type: "minecraft:item",
        location: tentEntityAt(a),
        maxDistance: 3,
      })
      .map((e) => e.getComponent("minecraft:item")?.itemStack);
    const types = drops.map((s) => `${s?.typeId}x${s?.amount}`).join(",");
    return {
      pass:
        wrong.length === 0 &&
        tentsInStrip(a).length === 0 &&
        drops.length === 1 &&
        drops[0]?.typeId === TENT_ITEM &&
        drops[0]?.amount === 1,
      detail: `wrong=[${wrong.join(",")}] drops=[${types}]`,
    };
  } finally {
    clearTentStrip(a);
  }
}

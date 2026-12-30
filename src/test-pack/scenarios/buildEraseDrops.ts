import {
  type Block,
  type Entity,
  EntityInitializationCause,
  type EntitySpawnAfterEvent,
  ItemStack,
  system,
  type Vector3,
  world,
} from "@minecraft/server";
import { AIR } from "../../domain/build/blockState";
import { cellOf } from "../../domain/shared/cells";
import { asDimensionId } from "../../domain/shared/ids";
import { BedrockBlockWorld } from "../../infrastructure/build/bedrock/bedrockBlockWorld";
import { type Arena, wait } from "../arena";
import type { Outcome } from "../outcome";

const populated = [
  "chest",
  "double_chest",
  "barrel",
  "undyed_shulker_box",
  "furnace",
  "hopper",
  "dispenser",
  "crafter",
  "brewing_stand",
  "chiseled_bookshelf",
  "decorated_pot",
  "copper_chest",
  "oak_shelf",
  "jukebox",
];
const empty = [
  "lectern",
  "campfire",
  "flower_pot",
  "frame",
  "standing_sign",
  "bee_nest",
  "mob_spawner",
  "crafting_table",
];
const dependent = [
  "torch",
  "white_carpet",
  "wall_sign",
  "wooden_door",
  "bed_foot",
  "bed_head",
];
const radius = 8;
const windowTicks = 5;

function reason(error: unknown): string {
  return String(error).replace(/\s+/g, "_");
}

function stack(item: ItemStack): string {
  return `${item.typeId}*${item.amount}`;
}

function fillByCommand(
  block: Block,
  item: string,
  componentError: string,
): string {
  let failure = "successCount_0";
  try {
    const result = block.dimension.runCommand(
      `replaceitem block ${xyz(block.location)} slot.container 0 ${item} 1`,
    );
    if (result.successCount > 0)
      return `filled=1 via=command item=${item} contents=unverified`;
  } catch (error) {
    failure = reason(error);
  }
  return `filled=0 via=none contents=- reason=${componentError} commandError=${failure}`;
}

function contents(block: Block, secondHalf = false): string {
  const item =
    block.typeId === "minecraft:chiseled_bookshelf"
      ? "minecraft:book"
      : block.typeId === "minecraft:brewing_stand"
        ? "minecraft:nether_wart"
        : block.typeId === "minecraft:jukebox"
          ? "minecraft:music_disc_13"
          : "minecraft:diamond";
  let size = 1;
  const read: string[] = [];
  let retained = "";
  try {
    const player = block.getComponent("minecraft:record_player");
    if (player) {
      player.setRecord(item, false);
      const record = player.getRecord();
      if (record) read.push(stack(record));
    } else {
      const inventory = block.getComponent("minecraft:inventory")?.container;
      if (!inventory) return fillByCommand(block, item, "no_inventory");
      size = inventory.size;
      const keepContents = secondHalf && inventory.emptySlotsCount < size;
      if (secondHalf) retained = `retained=${Number(keepContents)} `;
      if (!keepContents) {
        inventory.setItem(0, new ItemStack(item));
        if (size === 54)
          inventory.setItem(27, new ItemStack("minecraft:emerald"));
      }
      for (let i = 0; i < size; i++) {
        const item = inventory.getItem(i);
        if (item) read.push(`${i}:${stack(item)}`);
      }
    }
  } catch (error) {
    return retained + fillByCommand(block, item, reason(error));
  }
  if (!read.length)
    return retained + fillByCommand(block, item, "empty_readback");
  return `${retained}filled=1 via=component size=${size} contents=${read.join(",")}`;
}

function requireBlock(a: Arena, at: Vector3, type: string): Block {
  const block = a.dim.getBlock(at);
  if (!block || block.typeId !== `minecraft:${type}`)
    throw new Error(`expected_${type}_found_${block?.typeId ?? "unloaded"}`);
  return block;
}

function xyz(p: Vector3): string {
  return `${p.x} ${p.y} ${p.z}`;
}

function place(a: Arena, name: string, base: Vector3) {
  const set = (at: Vector3, spec: string) =>
    a.dim.runCommand(`setblock ${xyz(at)} ${spec}`);
  const east = { ...base, x: base.x + 1 };
  const above = { ...base, y: base.y + 1 };
  switch (name) {
    case "double_chest": {
      const chest = 'chest ["minecraft:cardinal_direction"="north"]';
      set(base, chest);
      set(east, chest);
      return { cell: base, type: "chest", other: east };
    }
    case "torch":
    case "wall_sign":
      set(base, "stone");
      set(
        east,
        name === "torch"
          ? 'torch ["torch_facing_direction"="west"]'
          : 'wall_sign ["facing_direction"=5]',
      );
      return { cell: base, type: "stone", other: east };
    case "white_carpet":
      set(base, "stone");
      set(above, name);
      return { cell: base, type: "stone", other: above };
    case "wooden_door":
      set(base, 'wooden_door ["direction"=0,"upper_block_bit"=false]');
      set(above, 'wooden_door ["direction"=0,"upper_block_bit"=true]');
      return { cell: above, type: name, other: base };
    case "bed_foot":
    case "bed_head": {
      // On BDS 1.26.71.1, one direction-0 setblock places the head at
      // the command's z and the foot at z - 1.
      const head = { ...base, z: base.z + 1 };
      set(head, 'bed ["direction"=0]');
      return name === "bed_foot"
        ? { cell: base, type: "bed", other: head }
        : { cell: head, type: "bed", other: base };
    }
    case "frame":
      set(base, "stone");
      set(east, 'frame ["facing_direction"=5]');
      return { cell: east, type: name };
    default:
      set(base, name);
      return { cell: base, type: name };
  }
}

function distance(cell: Vector3, p: Vector3): number {
  return Math.max(
    0,
    cell.x - p.x,
    p.x - cell.x - 1,
    cell.y - p.y,
    p.y - cell.y - 1,
    cell.z - p.z,
    p.z - cell.z - 1,
  );
}

function describe(entity: Entity): string {
  const item = entity.getComponent("minecraft:item")?.itemStack;
  return item ? `${entity.typeId}/${stack(item)}` : entity.typeId;
}

export async function buildEraseDrops(a: Arena): Promise<Outcome> {
  const { dim } = a;
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const dimension = asDimensionId(dim.id);
  const lines: string[] = [];
  const keep = new Set(
    dim.getEntities({ type: "minecraft:item" }).map((e) => e.id),
  );
  const sites: { base: Vector3; line: number }[] = [];
  let failures = 0;
  let drops = 0;
  let leftovers = 0;
  let record: ((entity: Entity) => void) | undefined;
  const listener = ({ entity, cause }: EntitySpawnAfterEvent) => {
    if (!entity.isValid || entity.dimension.id !== dim.id) return;
    if (cause === EntityInitializationCause.Loaded) keep.add(entity.id);
    else if (!keep.has(entity.id)) record?.(entity);
  };
  function sweep(base: Vector3, line: number) {
    const missed: string[] = [];
    for (const entity of dim.getEntities({
      type: "minecraft:item",
      location: base,
      maxDistance: Math.sqrt(3) * (radius + 2),
    })) {
      const p = entity.location;
      if (
        keep.has(entity.id) ||
        (distance(base, p) > radius &&
          distance({ ...base, x: base.x + 1 }, p) > radius &&
          distance({ ...base, y: base.y + 1 }, p) > radius)
      )
        continue;
      missed.push(describe(entity));
      entity.remove();
    }
    if (missed.length) {
      leftovers += missed.length;
      lines[line] += ` unrecorded=${missed.join(",")}`;
    }
  }

  type Method = "setPermutation" | "fill";
  async function measure(cell: Vector3, method: Method) {
    const spawns: string[] = [];
    let maxDt = 0;
    let maxD = 0;
    const start = system.currentTick;
    record = (entity) => {
      const dt = system.currentTick - start;
      const d = distance(cell, entity.location);
      if (dt > windowTicks || d > radius) return;
      maxDt = Math.max(dt, maxDt);
      maxD = Math.max(d, maxD);
      spawns.push(`${describe(entity)}@dt${dt}/d${d.toFixed(4)}`);
      if (entity.typeId === "minecraft:item") {
        drops++;
        entity.remove();
      }
    };
    try {
      if (method === "fill")
        dim.runCommand(`fill ${xyz(cell)} ${xyz(cell)} air`);
      else if (!blocks.setState(dimension, cellOf(cell), AIR))
        throw new Error("setState_failed");
      // Include events later in tick 5, even if the timeout fires before them.
      await wait(windowTicks + 1);
    } finally {
      record = undefined;
    }
    return `count=${spawns.length} maxDt=${maxDt} maxD=${maxD.toFixed(4)} items=${spawns.join(",") || "-"}`;
  }

  async function run(name: string, method: Method) {
    const i = sites.length;
    const base = a.at(5 + (i % 7) * 18, a.gy, 2 + Math.floor(i / 7) * 17);
    const site = { base, line: lines.length };
    sites.push(site);
    const pair = name === "double_chest";
    let fixture: ReturnType<typeof place> | undefined;
    for (let half = 0; half < (pair ? 2 : 1); half++) {
      let line = `case=${name}${pair ? `_${half + 1}` : ""} method=${method}`;
      site.line = lines.length;
      try {
        if (!fixture) {
          if (half) throw new Error("pair_setup_failed");
          fixture = place(a, name, base);
          if (fixture.other) await wait(1);
        }
        const { cell, type, other } = fixture;
        const block = requireBlock(a, cell, type);
        if (other) {
          const neighbor = requireBlock(
            a,
            other,
            type === "stone" ? name : type,
          );
          if (
            pair &&
            block.getComponent("minecraft:inventory")?.container?.size !== 54
          )
            throw new Error("not_paired");
          if (type === "wooden_door" || type === "bed") {
            const bit = type === "bed" ? "head_piece_bit" : "upper_block_bit";
            const expected = name !== "bed_foot";
            if (
              block.permutation.getState(bit) !== expected ||
              neighbor.permutation.getState(bit) !== !expected
            )
              throw new Error("wrong_halves");
          }
        }
        if (populated.includes(name)) line += ` ${contents(block, half === 1)}`;
        line += ` ${await measure(cell, method)}`;
        if (other && !pair) {
          const dependentAir = dim.getBlock(other)?.isAir === true;
          line += ` dependentAir=${dependentAir}`;
          if (!dependentAir) throw new Error("dependent_not_air");
        }
        requireBlock(a, cell, "air");
        line += " air=1";
      } catch (error) {
        failures++;
        line += ` error=${reason(error)}`;
      }
      lines.push(line);
      sweep(base, site.line);
      if (fixture?.other && pair)
        fixture = { cell: fixture.other, type: "chest" };
    }
  }

  world.afterEvents.entitySpawn.subscribe(listener);
  try {
    for (const name of [...populated, ...empty, ...dependent])
      await run(name, "setPermutation");
    for (const name of populated) await run(name, "fill");
  } finally {
    try {
      for (const { base, line } of sites) {
        sweep(base, line);
        dim.runCommand(
          `fill ${xyz(base)} ${base.x + 1} ${base.y + 1} ${base.z + 1} air`,
        );
      }
      await wait(2);
      for (const { base, line } of sites) sweep(base, line);
    } finally {
      world.afterEvents.entitySpawn.unsubscribe(listener);
    }
  }
  return {
    pass: failures === 0,
    detail: `observed=${lines.length - failures}/${lines.length} drops=${drops} unrecorded=${leftovers}`,
    lines,
  };
}

import {
  type Block,
  EntityInitializationCause,
  type EntitySpawnAfterEvent,
  ItemStack,
  type Vector3,
  world,
} from "@minecraft/server";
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
  "copper_chest",
  "oak_shelf",
  "jukebox",
];
const empty = [
  "decorated_pot", // Neither inventory nor replaceitem can fill it (ADR 0276).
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

function populate(block: Block, secondHalf: boolean): string {
  const item =
    block.typeId === "minecraft:chiseled_bookshelf"
      ? "minecraft:book"
      : block.typeId === "minecraft:brewing_stand"
        ? "minecraft:nether_wart"
        : block.typeId === "minecraft:jukebox"
          ? "minecraft:music_disc_13"
          : "minecraft:diamond";
  const player = block.getComponent("minecraft:record_player");
  if (player) {
    player.setRecord(item, false);
    const record = player.getRecord();
    if (record?.typeId !== item) throw new Error("missing_record");
    return stack(record);
  }
  const inventory = block.getComponent("minecraft:inventory")?.container;
  if (!inventory) {
    // These three expose no inventory for readback on BDS 1.26.71.1 (ADR 0276).
    if (
      ![
        "minecraft:crafter",
        "minecraft:chiseled_bookshelf",
        "minecraft:oak_shelf",
      ].includes(block.typeId)
    )
      throw new Error("no_inventory");
    const result = block.dimension.runCommand(
      `replaceitem block ${xyz(block.location)} slot.container 0 ${item} 1`,
    );
    if (result.successCount < 1) throw new Error("replaceitem_failed");
    return `command(${item})`;
  }
  if (!secondHalf) {
    inventory.setItem(0, new ItemStack(item));
    if (inventory.size === 54)
      inventory.setItem(27, new ItemStack("minecraft:emerald"));
  }
  const read: string[] = [];
  for (let i = 0; i < inventory.size; i++) {
    const content = inventory.getItem(i);
    if (content) read.push(stack(content));
  }
  if (
    !read.includes(`${secondHalf ? "minecraft:emerald" : item}*1`) ||
    (inventory.size === 54 && !read.includes("minecraft:emerald*1"))
  )
    throw new Error(`wrong_contents_${read.join(",")}`);
  return read.join(",");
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

export async function buildEraseDrops(a: Arena): Promise<Outcome> {
  const { dim } = a;
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const dimension = asDimensionId(dim.id);
  const lines: string[] = [];
  const keep = new Set(
    dim.getEntities({ type: "minecraft:item" }).map((e) => e.id),
  );
  const sites: Vector3[] = [];
  let failures = 0;
  let leftovers = 0;
  const listener = ({ entity, cause }: EntitySpawnAfterEvent) => {
    if (cause === EntityInitializationCause.Loaded) {
      if (entity.isValid && entity.typeId === "minecraft:item")
        keep.add(entity.id);
      return;
    }
    blocks.sweepDrop(entity);
  };
  function items(base: Vector3) {
    return dim.getEntities({
      type: "minecraft:item",
      location: base,
      maxDistance: radius,
    });
  }

  async function check(cell: Vector3, prepare: () => void) {
    // The diagonal cell stays inside the margin but clear of supports, fire and the hopper.
    const earlier = dim.spawnItem(new ItemStack("minecraft:amethyst_shard"), {
      x: cell.x - 0.5,
      y: a.gy + 0.2,
      z: cell.z - 0.5,
    });
    try {
      earlier.clearVelocity();
      await wait(windowTicks);
      prepare();
      if (!blocks.erase(dimension, cellOf(cell)))
        throw new Error("erase_failed");
      await wait(windowTicks);
      const nearby = items(cell);
      if (!earlier.isValid || !nearby.some((e) => e.id === earlier.id))
        throw new Error("earlier_item_missing");
      const missed = nearby.filter(
        (e) => e.id !== earlier.id && !keep.has(e.id),
      );
      if (missed.length) throw new Error(`leftovers_${missed.length}`);
    } finally {
      if (earlier.isValid) earlier.remove();
    }
  }

  async function run(name: string) {
    const i = sites.length;
    const base = a.at(5 + (i % 7) * 18, a.gy, 2 + Math.floor(i / 7) * 17);
    sites.push(base);
    const pair = name === "double_chest";
    let fixture: ReturnType<typeof place> | undefined;
    for (let half = 0; half < (pair ? 2 : 1); half++) {
      let line = `case=${name}${pair ? `_${half + 1}` : ""}`;
      try {
        if (!fixture) {
          if (half) throw new Error("pair_setup_failed");
          fixture = place(a, name, base);
        }
        const { cell, type, other } = fixture;
        await check(cell, () => {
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
          if (populated.includes(name))
            line += ` contents=${populate(block, half === 1)}`;
        });
        line += " newItems=0 earlier=1";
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
      if (fixture?.other && pair)
        fixture = { cell: fixture.other, type: "chest" };
    }
  }

  world.afterEvents.entitySpawn.subscribe(listener);
  try {
    for (const name of [...populated, ...empty, ...dependent]) await run(name);
  } finally {
    world.afterEvents.entitySpawn.unsubscribe(listener);
    for (const base of sites) {
      dim.runCommand(
        `fill ${xyz(base)} ${base.x + 1} ${base.y + 1} ${base.z + 1} air`,
      );
    }
    await wait(2);
    for (const base of sites) {
      for (const entity of items(base)) {
        if (keep.has(entity.id)) continue;
        leftovers++;
        entity.remove();
      }
    }
  }
  return {
    pass: failures === 0 && leftovers === 0,
    detail: `passed=${lines.length - failures}/${lines.length} leftovers=${leftovers}`,
    lines,
  };
}

import { system, world } from "@minecraft/server";
import { cellBox } from "../../domain/build/box";
import { BUILD_SPEC } from "../../domain/build/spec";
import { cellOf } from "../../domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../domain/shared/ids";
import { BedrockStructureCatalog } from "../../infrastructure/build/bedrock/bedrockStructureCatalog";
import { BedrockStructureStore } from "../../infrastructure/build/bedrock/bedrockStructureStore";
import {
  BUILD_UNDO_TYPE,
  GHOST_BLOCK_TYPE,
  PASTE_ROTATE_TYPE,
  STRUCTURE_PLACER_TYPE,
} from "../../infrastructure/build/identifiers";
import type { Arena } from "../arena";
import type { Outcome } from "../outcome";
import { check, frontRegion, waitForStructure, withBuilder } from "./buildFlow";
import { saveNorthDoorRoom } from "./buildSurvey";

export function buildPlacerLoad(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const name = `mystructure:placer_${a.lane.index}_${system.currentTick}`;
    const source = f.region(3, 1, 2);
    const marker = [
      "diamond_block",
      "gold_block",
      "iron_block",
      "stone",
      "emerald_block",
      "lapis_block",
    ].map((id) => `minecraft:${id}`);
    for (const [index, cell] of source.entries()) {
      const type = marker[index];
      check(type !== undefined, "Marker size mismatch");
      f.block(cell).setType(type);
    }
    const start = f.cell(),
      end = f.cell(2, 0, 1);
    await f.lookSettled(180);
    const target = frontRegion(f, "north", { x: 3, y: 1, z: 2 });
    for (const cell of target) f.block(cell).setType("minecraft:stone_bricks");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      check(
        (await f.edit(`placer ${name}`)).flow.kind === "pasteAim",
        "Borrowing failed",
      );
      await waitForStructure(f);
      const pasted = await f.menu("placer", "placeHere");
      check(pasted.message === "editDoneCount", "Place here failed");
      check(
        target.every((cell, index) => f.block(cell).typeId === marker[index]),
        "Unexpected marker in front of the player",
      );
      check(
        (await f.edit("undoitem")).message === "undoDone",
        "Build Undo failed",
      );
      check(
        target.every(
          (cell) => f.block(cell).typeId === "minecraft:stone_bricks",
        ),
        "Undo did not restore the target",
      );
      await f.edit("releaseStructures");
      check(
        world.structureManager.get(name) !== undefined,
        "Release deleted the borrowed structure",
      );
    } finally {
      world.structureManager.delete(name);
    }
  });
}

export async function buildPlacerCatalog(a: Arena): Promise<Outcome> {
  const name = `mystructure:catalog_${a.lane.index}_${system.currentTick}`;
  const store = new BedrockStructureStore(() => false);
  const box = cellBox(cellOf(a.at(20, a.gy, 20)), cellOf(a.at(22, a.gy, 21)));
  if (world.structureManager.get(name))
    return { pass: false, detail: "Marker already exists" };
  try {
    a.dim.runCommand(
      `structure save ${name} ${a.box(20, a.gy, 20, 22, a.gy, 21)} false memory true`,
    );
    const copy = store.capture(
      asDimensionId(a.dim.id),
      box,
      asPlayerId(`catalog_${a.lane.index}`),
      "copy",
    );
    if (copy === "tooLarge" || copy === "unreadable")
      return { pass: false, detail: copy };
    try {
      check(
        world.structureManager.getWorldStructureIds().includes(copy),
        "Engine did not list the captured clipboard",
      );
      const entries = new BedrockStructureCatalog().list();
      const size = entries.find((entry) => entry.name === name)?.size;
      check(
        size?.x === 3 && size.y === 1 && size.z === 2,
        "Missing or incorrectly sized marker",
      );
      check(
        !entries.some((entry) => entry.name.startsWith("yasu_build:")),
        "Catalog exposed a clipboard",
      );
      return { pass: true, detail: "Marker listed and clipboard hidden" };
    } finally {
      store.discard(copy);
    }
  } catch (error) {
    return { pass: false, detail: String(error) };
  } finally {
    world.structureManager.delete(name);
  }
}

export function buildPlacerMemory(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const name = `mystructure:memory_${a.lane.index}_${system.currentTick}`;
    const start = f.cell(),
      end = f.cell(1, 0, 0);
    f.block(start).setType("minecraft:diamond_block");
    f.block(end).setType("minecraft:gold_block");
    await f.lookSettled(180);
    const [first, second] = frontRegion(f, "north", { x: 1, y: 1, z: 2 }, 1);
    check(first !== undefined && second !== undefined, "Missing raised cells");
    for (const c of [first, second]) f.block(c).setType("minecraft:air");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      check(
        (await f.edit(`placer ${name}`)).flow.kind === "pasteAim",
        "Borrowing failed",
      );
      await waitForStructure(f);
      f.holdControl(PASTE_ROTATE_TYPE);
      await f.press("itemUse");
      f.hold(true);
      await f.edit("lift 1");
      const changed = await f.state();
      check(
        changed.front === "east" && changed.lift === 1,
        "Turn or lift failed",
      );
      check(
        (await f.menu("placer", "endPaste")).flow.kind === "idle",
        "End pasting failed",
      );
      await f.edit(`placer ${name}`);
      const loaded = await f.state();
      check(
        loaded.front === changed.front && loaded.lift === changed.lift,
        "Lost remembered placement",
      );
      const pasted = await f.menu("placer", "placeHere");
      check(pasted.message === "editDoneCount", "Place here failed");
      check(
        f.block(first).typeId === "minecraft:diamond_block" &&
          f.block(second).typeId === "minecraft:gold_block",
        "Expected the raised row to run south",
      );
    } finally {
      world.structureManager.delete(name);
    }
  });
}

export function buildPlacerMenuPlace(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const name = `mystructure:menu_${a.lane.index}_${system.currentTick}`;
    const start = f.cell();
    const end = f.cell(1);
    await f.lookSettled(180);
    const [first, second] = frontRegion(f, "north", { x: 1, y: 1, z: 2 });
    check(first !== undefined && second !== undefined, "Missing rotated cells");
    f.block(start).setType("minecraft:diamond_block");
    f.block(end).setType("minecraft:gold_block");
    for (const cell of [first, second]) f.block(cell).setType("minecraft:air");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      check(
        (await f.menu("structure", name)).offered === true,
        "Borrowing failed",
      );
      await waitForStructure(f);

      check(
        (await f.menu("placer", "rotate")).offered === true,
        "Rotate failed",
      );
      check((await f.state()).front === "east", "Expected an east front");
      check(
        f.count([first, second], "minecraft:air") === 2,
        "Selection or turn wrote blocks",
      );
      const placed = await f.menu("placer", "placeHere");
      check(
        placed.offered === true && placed.message === "editDoneCount",
        "Place here failed",
      );
      check(
        f.block(first).typeId === "minecraft:diamond_block" &&
          f.block(second).typeId === "minecraft:gold_block",
        "Expected the rotated row to run south",
      );
      await f.edit("undo");
      check(f.count([first, second], "minecraft:air") === 2, "Undo failed");
    } finally {
      try {
        await f.menu("placer", "endPaste");
      } finally {
        world.structureManager.delete(name);
      }
    }
  });
}

export function buildPlacerFlow(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    await f.edit("reset");
    const name = `mystructure:flow_${a.lane.index}_${system.currentTick}`;
    const start = f.cell();
    const end = f.cell(2, 0, 1);
    const center = f.cell(12, 0, 12);
    const source = f.region(3, 1, 2);
    const marker = [
      "diamond_block",
      "gold_block",
      "iron_block",
      "stone",
      "emerald_block",
      "lapis_block",
    ].map((id) => `minecraft:${id}`);
    for (const [index, cell] of source.entries()) {
      const type = marker[index];
      check(type !== undefined, "Marker size mismatch");
      f.block(cell).setType(type);
    }
    await f.lookSettled(180);
    const size = { x: 2, y: 1, z: 3 };
    const target = frontRegion(f, "north", size, 1);
    const rotated = [
      "gold_block",
      "stone",
      "lapis_block",
      "diamond_block",
      "iron_block",
      "emerald_block",
    ].map((id) => `minecraft:${id}`);
    for (const cell of target) f.block(cell).setType("minecraft:stone_bricks");
    const below = frontRegion(f, "north", size);
    for (const cell of below) f.block(cell).setType("minecraft:air");
    f.block(center).setType("minecraft:stone");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      const chosen = await f.menu("structure", name);
      check(
        chosen.offered === true && chosen.flow.kind === "pasteAim",
        "Structure choice failed",
      );
      const initial = await waitForStructure(f);
      check(
        initial.front === "south" && initial.lift === 0,
        "Unexpected defaults",
      );
      const tapped = await f.pressBlock(center, "up", 0);
      check(tapped.flow.spot?.cell !== undefined, "Target tap failed");
      f.holdControl(PASTE_ROTATE_TYPE);
      await f.press("itemUse");
      f.holdControl(STRUCTURE_PLACER_TYPE);
      const raised = await f.menu("placer", "raise");
      check(raised.offered === true, "Raise choice failed");
      const changed = await f.state();
      check(
        changed.front === "east" && changed.lift === 1,
        "Turn or lift failed",
      );
      const pasted = await f.menu("placer", "placeHere");
      check(pasted.message === "editDoneCount", "Place here failed");
      check(
        target.every(
          (cell, index) => f.block(cell).typeId === rotated[index],
        ) && below.every((cell) => f.block(cell).typeId === "minecraft:air"),
        "Unexpected turned or raised marker",
      );
      f.holdControl(BUILD_UNDO_TYPE);
      check(
        (await f.press("itemUse")).message === "undoDone",
        "Build Undo failed",
      );
      check(
        target.every(
          (cell) => f.block(cell).typeId === "minecraft:stone_bricks",
        ) &&
          below.every((cell) => f.block(cell).typeId === "minecraft:air") &&
          f.block(center).typeId === "minecraft:stone",
        "Undo did not restore the original blocks",
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      const ended = await f.menu("placer", "endPaste");
      check(
        ended.offered === true && ended.flow.kind === "idle",
        "End pasting failed",
      );
      check(
        world.structureManager.get(name) !== undefined,
        "End deleted the borrowed structure",
      );
      check(
        (await f.menu("structure", name)).offered === true,
        "Reload choice failed",
      );
      const loaded = await f.state();
      check(
        loaded.clipboardHeld && loaded.front === "east" && loaded.lift === 1,
        "Lost remembered placement",
      );
      await f.menu("placer", "endPaste");
    } finally {
      world.structureManager.delete(name);
    }
  });
}

export function buildPlacerRetap(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const name = `mystructure:retap_${a.lane.index}_${system.currentTick}`;
    const start = f.cell();
    f.block(start).setType("minecraft:diamond_block");
    await f.lookSettled(180);
    const target = frontRegion(f, "north", { x: 1, y: 1, z: 1 });
    for (const cell of target) f.block(cell).setType("minecraft:air");
    const tap = f.cell(2);
    f.block(tap).setType("minecraft:stone");
    const aboveTap = f.region(1, 1, 1, f.cell(2, 1));
    for (const cell of aboveTap) f.block(cell).setType("minecraft:air");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      const pos = `${start.x} ${start.y} ${start.z}`;
      a.dim.runCommand(
        `structure save ${name} ${pos} ${pos} false memory true`,
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      check(
        (await f.menu("structure", name)).offered === true,
        "Borrowing failed",
      );
      await waitForStructure(f);
      for (const gap of [0, BUILD_SPEC.tapConfirmQuietTicks + 1]) {
        const result = await f.pressBlock(tap, "up", gap);
        check(
          result.flow.spot?.cell !== undefined &&
            result.message !== "editDoneCount" &&
            f.count(target, "minecraft:air") === 1 &&
            f.count(aboveTap, "minecraft:air") === 1,
          "Tap placed a structure",
        );
      }
      await f.menu("placer", "endPaste");
    } finally {
      world.structureManager.delete(name);
    }
  });
}

export function buildPlacerEntrance(a: Arena): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const name = `mystructure:entrance_${a.lane.index}_${system.currentTick}`;
    await f.lookSettled(180);
    const target = frontRegion(f, "north", { x: 5, y: 3, z: 5 });
    for (const cell of target) f.block(cell).setType("minecraft:air");
    const min = target[0];
    check(min !== undefined, "Empty destination");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      saveNorthDoorRoom(a, name);
      f.holdControl(STRUCTURE_PLACER_TYPE);
      check(
        (await f.menu("structure", name)).offered === true,
        "Borrowing failed",
      );
      check(
        (await waitForStructure(f)).front === "north",
        "Expected a north entrance",
      );
      const placed = await f.menu("placer", "placeHere");
      check(placed.message === "editDoneCount", "Place here failed");
      for (const height of [1, 2]) {
        const near = cellOf({ x: min.x + 2, y: min.y + height, z: min.z + 4 });
        check(
          f.block(near).typeId === "minecraft:wooden_door",
          "Door did not face the player",
        );
      }
      await f.edit("undo");
    } finally {
      try {
        await f.menu("placer", "endPaste");
      } finally {
        world.structureManager.delete(name);
        a.dim.runCommand(`fill ${a.box(20, a.gy, 20, 24, a.gy + 2, 24)} air`);
      }
    }
  });
}

export function buildPlacerGhosts(a: Arena): Promise<Outcome> {
  return previewStoneCube(a, "place");
}

export function buildPlacerGhostsLeave(a: Arena): Promise<Outcome> {
  return previewStoneCube(a, "leave");
}

function previewStoneCube(
  a: Arena,
  action: "place" | "leave",
): Promise<Outcome> {
  return withBuilder(a, async (f) => {
    const expectGhosts = async (expected: number) => {
      let reported = 0;
      let nearby = 0;
      for (let attempt = 0; attempt < 20; attempt++) {
        reported = (await f.state()).ghosts;
        nearby = a.dim.getEntities({
          type: GHOST_BLOCK_TYPE,
          location: f.player.location,
          maxDistance: 16,
        }).length;
        if (reported === expected && nearby === expected) return;
      }
      throw new Error(
        `Expected ${expected} ghosts, state reported ${reported}, found ${nearby} nearby`,
      );
    };
    const name = `mystructure:ghosts_${a.lane.index}_${system.currentTick}`;
    const start = f.cell();
    const end = f.cell(2, 2, 2);
    for (const cell of f.region(3, 3, 3))
      f.block(cell).setType("minecraft:stone");
    await f.lookSettled(180);
    const target = frontRegion(f, "north", { x: 3, y: 3, z: 3 });
    for (const cell of target) f.block(cell).setType("minecraft:stone_bricks");
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      check(
        (await f.menu("structure", name)).offered === true,
        "Borrowing failed",
      );
      await waitForStructure(f);
      await expectGhosts(26);
      if (action === "leave") {
        await f.switchItem();
        check((await f.mode()).mode === false, "Still in build mode");
        await expectGhosts(0);
        return;
      }
      check(
        (await f.menu("placer", "placeHere")).message === "editDoneCount",
        "Place here failed",
      );
      await expectGhosts(0);
      check(f.count(target) === 27, "Incomplete stone cube");
      f.holdControl(BUILD_UNDO_TYPE);
      check(
        (await f.press("itemUse")).message === "undoDone",
        "Build Undo failed",
      );
      await expectGhosts(0);
      check(
        f.count(target, "minecraft:stone_bricks") === 27,
        "Undo did not restore the target",
      );
      f.holdControl(STRUCTURE_PLACER_TYPE);
      await f.pressBlock(start, "up", 0);
      await expectGhosts(26);
      check(
        (await f.menu("placer", "endPaste")).flow.kind === "idle",
        "End pasting failed",
      );
      await expectGhosts(0);
    } finally {
      world.structureManager.delete(name);
    }
  });
}

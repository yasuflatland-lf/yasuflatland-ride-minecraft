import { system, world } from "@minecraft/server";
import { cellBox } from "../../domain/build/box";
import { cellOf } from "../../domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../domain/shared/ids";
import { BedrockStructureCatalog } from "../../infrastructure/build/bedrock/bedrockStructureCatalog";
import { BedrockStructureStore } from "../../infrastructure/build/bedrock/bedrockStructureStore";
import { PASTE_ROTATE_TYPE } from "../../infrastructure/build/identifiers";
import type { Arena } from "../arena";
import type { Outcome } from "../outcome";
import { check, pasteStep, withBuilder } from "./buildFlow";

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
    const center = f.cell(12, 0, 12);
    f.block(center).setType("minecraft:stone");
    const target = f.region(3, 1, 2, f.cell(11, 1, 11));
    for (const cell of target) f.block(cell).setType("minecraft:stone_bricks");
    await f.lookSettled(180);
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      check(
        (await f.edit(`placer ${name}`)).flow.kind === "pasteAim",
        "Borrowing failed",
      );
      const pasted = await pasteStep(f, center.x, center.y, center.z, "up");
      check(pasted.message === "editDoneCount", "Retap failed");
      check(
        target.every((cell, index) => f.block(cell).typeId === marker[index]),
        "Unexpected centered marker",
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
      end = f.cell(1, 0, 0),
      center = f.cell(12, 0, 12);
    f.block(start).setType("minecraft:diamond_block");
    f.block(end).setType("minecraft:gold_block");
    f.block(center).setType("minecraft:stone");
    const first = f.cell(12, 2, 11),
      second = f.cell(12, 2, 12);
    for (const c of [first, second]) f.block(c).setType("minecraft:air");
    await f.lookSettled(180);
    check(!world.structureManager.get(name), "Test structure already exists");
    try {
      a.dim.runCommand(
        `structure save ${name} ${start.x} ${start.y} ${start.z} ${end.x} ${end.y} ${end.z} false memory true`,
      );
      check(
        (await f.edit(`placer ${name}`)).flow.kind === "pasteAim",
        "Borrowing failed",
      );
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
      const pasted = await pasteStep(f, center.x, center.y, center.z, "up");
      check(pasted.message === "editDoneCount", "Retap failed");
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

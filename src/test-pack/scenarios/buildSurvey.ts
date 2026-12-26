import { StructureSaveMode, system, world } from "@minecraft/server";
import {
  TEST_SURVEY_EVENT,
  TEST_SURVEY_RESULT_EVENT,
} from "../../infrastructure/build/testHooks/identifiers";
import { type Arena, waitUntil } from "../arena";
import type { Outcome } from "../outcome";
import { check } from "./buildFlow";

export function saveNorthDoorRoom(a: Arena, name: string) {
  const y = a.gy;
  const room = a.box(20, y, 20, 24, y + 2, 24);
  a.dim.runCommand(`fill ${room} stone`);
  a.dim.runCommand(`fill ${a.box(21, y + 1, 21, 23, y + 2, 23)} air`);
  for (const upper of [false, true]) {
    const height = y + (upper ? 2 : 1);
    a.dim.runCommand(
      `setblock ${a.xyz(22, height, 20)} wooden_door ["direction"=0,"upper_block_bit"=${upper},"door_hinge_bit"=true]`,
    );
  }
  for (const upper of [false, true]) {
    const block = a.dim.getBlock(a.at(22, y + (upper ? 2 : 1), 20));
    check(
      block?.typeId === "minecraft:wooden_door" &&
        block.permutation.getState("upper_block_bit") === upper,
      "Incomplete north door",
    );
  }
  return world.structureManager.createFromWorld(
    name,
    a.dim,
    a.at(20, y, 20),
    a.at(24, y + 2, 24),
    {
      saveMode: StructureSaveMode.Memory,
      includeBlocks: true,
      includeEntities: false,
    },
  );
}

export async function buildStructureSurvey(a: Arena): Promise<Outcome> {
  const token = `${a.lane.index}_${system.currentTick}`;
  const name = `yasu_ride_test:survey_${token}`;
  const y = a.gy;
  const room = a.box(20, y, 20, 24, y + 2, 24);
  const events = system.afterEvents.scriptEventReceive;
  let reply:
    | {
        front: string | null;
        cells: number;
        ticks: number;
        ghosts: number | "tooMany";
      }
    | undefined;
  const listener = events.subscribe((event) => {
    if (event.id !== TEST_SURVEY_RESULT_EVENT) return;
    const result = JSON.parse(event.message);
    if (result.token === token) reply = result;
  });
  try {
    const structure = saveNorthDoorRoom(a, name);
    try {
      system.sendScriptEvent(
        TEST_SURVEY_EVENT,
        JSON.stringify({ token, name }),
      );
      await waitUntil(40, () => reply !== undefined);
      check(reply !== undefined, `No survey reply for ${token}`);
      check(
        reply.front === "north" &&
          reply.cells === 75 &&
          reply.ticks === 1 &&
          reply.ghosts === 57,
        `Unexpected survey: ${JSON.stringify(reply)}`,
      );
      return { pass: true, detail: "Survey found the north door" };
    } finally {
      world.structureManager.delete(structure);
    }
  } catch (error) {
    return { pass: false, detail: String(error) };
  } finally {
    events.unsubscribe(listener);
    a.dim.runCommand(`fill ${room} air`);
  }
}

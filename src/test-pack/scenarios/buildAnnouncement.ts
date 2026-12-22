import { system, world } from "@minecraft/server";
import {
  STRUCTURES_EVENT,
  TEST_STRUCTURES_EVENT,
  TEST_STRUCTURES_RESULT_EVENT,
} from "../../infrastructure/build/identifiers";
import { type Arena, wait, waitUntil } from "../arena";
import type { Outcome } from "../outcome";
import { ANNOUNCED_MARKER, listRequestCount } from "../structureAnnouncer";
import { check } from "./buildFlow";

export async function buildStructureAnnouncement(a: Arena): Promise<Outcome> {
  async function listed(names: string[]): Promise<string[]> {
    const token = `${a.lane.index}_${system.currentTick}`;
    let result: string[] | undefined;
    const events = system.afterEvents.scriptEventReceive;
    const listener = events.subscribe((event) => {
      if (event.id !== TEST_STRUCTURES_RESULT_EVENT) return;
      try {
        const reply = JSON.parse(event.message);
        if (reply?.token === token && Array.isArray(reply.listed))
          result = reply.listed;
      } catch {
        return;
      }
    });
    try {
      system.sendScriptEvent(
        TEST_STRUCTURES_EVENT,
        JSON.stringify({ token, names }),
      );
      await waitUntil(40, () => result !== undefined);
      check(result !== undefined, `No picker reply for ${token}`);
      return result;
    } finally {
      events.unsubscribe(listener);
    }
  }

  try {
    const size = world.structureManager.get(ANNOUNCED_MARKER)?.size;
    check(
      size?.x === 1 && size.y === 1 && size.z === 1,
      "Expected a 1 x 1 x 1 marker",
    );
    check(listRequestCount() >= 1, "No list request after world load");
    const initial = await listed([ANNOUNCED_MARKER]);
    check(
      initial.length === 1 && initial[0] === ANNOUNCED_MARKER,
      "Announced marker missing from picker",
    );
    const missing = `yasu_ride_test:missing_${a.lane.index}_${system.currentTick}`;
    system.sendScriptEvent(
      STRUCTURES_EVENT,
      JSON.stringify({ v: 1, ids: [missing] }),
    );
    await wait(2);
    const rows = await listed([ANNOUNCED_MARKER, missing]);
    check(
      rows.length === 1 && rows[0] === ANNOUNCED_MARKER,
      `Unexpected picker rows: ${rows}`,
    );
    return { pass: true, detail: "Picker listed only the resolved marker" };
  } catch (error) {
    return { pass: false, detail: String(error) };
  }
}

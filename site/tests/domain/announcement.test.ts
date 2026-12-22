import * as fc from "fast-check";
import { assert, expect, test, vi } from "vitest";
import {
  ANNOUNCE,
  announceMessages,
  announceScript,
} from "../../lib/domain/announcement";
import { LIMITS } from "../../lib/domain/limits";
import { type StructureId, structureId } from "../../lib/domain/packLayout";
import { parsePackName } from "../../lib/domain/packName";
import { parseStructureName } from "../../lib/domain/structureName";

function makeId(rawPack: string, rawName: string): StructureId {
  const pack = parsePackName(rawPack);
  const name = parseStructureName(rawName);
  assert(pack.ok && name.ok);
  return structureId(pack.value, name.value);
}

const longPack = "a".repeat(LIMITS.packNameMaxLength);
const longIds = Array.from({ length: LIMITS.maxStructures }, (_, index) =>
  makeId(longPack, String(index).padStart(LIMITS.structureNameMaxLength, "b")),
);

const validIds = fc.array(
  fc
    .tuple(
      fc.stringMatching(/^[a-z][a-z0-9_]{0,31}$/, { size: "max" }),
      fc.stringMatching(/^[a-z0-9_-]{1,64}$/, { size: "max" }),
    )
    .filter(([pack]) => parsePackName(pack).ok)
    .map(([pack, name]) => makeId(pack, name)),
  { maxLength: LIMITS.maxStructures, size: "max" },
);

test("uses the announcement contract from ADR 0274", () => {
  expect(ANNOUNCE).toEqual({
    structuresEventId: "yasu_build:structures",
    listRequestEventId: "yasu_build:list_structures",
    version: 1,
  });
});

test("announces no messages for an empty list", () => {
  expect(announceMessages([])).toEqual([]);
});

test("serializes identifiers in one JSON message", () => {
  expect(
    announceMessages([makeId("house_pack", "a"), makeId("house_pack", "b")]),
  ).toEqual(['{"v":1,"ids":["house_pack:a","house_pack:b"]}']);
});

test("splits maximum-length identifiers across messages", () => {
  expect(announceMessages(longIds).length).toBeGreaterThan(1);
});

test("announces a full pack of the longest ids in order within the message limit", () => {
  expect(longIds).toHaveLength(100);
  const chunks = announceMessages(longIds).map((message) => {
    expect(message.length).toBeLessThanOrEqual(LIMITS.announceMessageMaxLength);
    const parsed: { v: number; ids: string[] } = JSON.parse(message);
    return parsed.ids;
  });
  expect(chunks.flat()).toEqual(longIds);
});

test("fills a message exactly to the limit before splitting", () => {
  const first = longIds.slice(0, 17);
  const fitting = makeId(longPack, "c".repeat(49));
  const overflowing = makeId(longPack, "c".repeat(50));
  const messages = announceMessages([...first, fitting]);
  expect(messages).toEqual([
    JSON.stringify({ v: ANNOUNCE.version, ids: [...first, fitting] }),
  ]);
  expect(messages[0]?.length).toBe(LIMITS.announceMessageMaxLength);
  expect(announceMessages([...first, overflowing])).toEqual([
    JSON.stringify({ v: ANNOUNCE.version, ids: first }),
    JSON.stringify({ v: ANNOUNCE.version, ids: [overflowing] }),
  ]);
});

test("messages obey the length limit and preserve every identifier in order", async () => {
  await fc.assert(
    fc.property(validIds, (ids) => {
      const messages = announceMessages(ids);
      const chunks = messages.map((message) => {
        expect(message.length).toBeLessThanOrEqual(
          LIMITS.announceMessageMaxLength,
        );
        const parsed: { v: number; ids: string[] } = JSON.parse(message);
        expect(parsed.v).toBe(ANNOUNCE.version);
        expect(parsed.ids.length).toBeGreaterThan(0);
        return parsed.ids;
      });
      expect(chunks.flat()).toEqual(ids);
      for (const [index, chunk] of chunks.entries()) {
        const next = chunks[index + 1];
        if (next) {
          expect(
            JSON.stringify({ v: ANNOUNCE.version, ids: [...chunk, next[0]] })
              .length,
          ).toBeGreaterThan(LIMITS.announceMessageMaxLength);
        }
      }
    }),
    { examples: [[longIds], [[]]] },
  );
});

function loadScript(ids: readonly StructureId[]) {
  const source = announceScript(ids);
  const [firstLine, ...rest] = source.split("\n");
  expect(firstLine).toBe('import { system, world } from "@minecraft/server";');
  expect(source.endsWith("\n")).toBe(true);
  expect(source.endsWith("\n\n")).toBe(false);
  expect(rest[1]).toBe(
    `const MESSAGES = ${JSON.stringify(announceMessages(ids))};`,
  );

  const sendScriptEvent = vi.fn<(id: string, message: string) => void>();
  const worldLoad = vi.fn<(callback: () => void) => void>();
  const scriptEventReceive =
    vi.fn<(callback: (event: { id: string }) => void) => void>();
  const system = {
    sendScriptEvent,
    afterEvents: { scriptEventReceive: { subscribe: scriptEventReceive } },
  };
  const world = { afterEvents: { worldLoad: { subscribe: worldLoad } } };
  new Function("system", "world", rest.join("\n"))(system, world);

  expect(worldLoad).toHaveBeenCalledTimes(1);
  expect(scriptEventReceive).toHaveBeenCalledTimes(1);
  const worldLoadCall = worldLoad.mock.calls[0];
  const scriptEventCall = scriptEventReceive.mock.calls[0];
  assert(worldLoadCall && scriptEventCall);
  return {
    sendScriptEvent,
    onWorldLoad: worldLoadCall[0],
    onScriptEvent: scriptEventCall[0],
  };
}

test("announces on world load and every list request", () => {
  const { sendScriptEvent, onWorldLoad, onScriptEvent } = loadScript(longIds);
  const calls = announceMessages(longIds).map((message) => [
    ANNOUNCE.structuresEventId,
    message,
  ]);
  expect(sendScriptEvent.mock.calls).toEqual([]);
  onWorldLoad();
  expect(sendScriptEvent.mock.calls).toEqual(calls);
  onScriptEvent({ id: ANNOUNCE.listRequestEventId });
  expect(sendScriptEvent.mock.calls).toEqual([...calls, ...calls]);
  onScriptEvent({ id: "yasu_build:other" });
  expect(sendScriptEvent.mock.calls).toEqual([...calls, ...calls]);
  onScriptEvent({ id: ANNOUNCE.listRequestEventId });
  expect(sendScriptEvent.mock.calls).toEqual([...calls, ...calls, ...calls]);
});

test("the script sends exactly the generated messages for any valid list", async () => {
  await fc.assert(
    fc.property(validIds, (ids) => {
      const { sendScriptEvent, onWorldLoad, onScriptEvent } = loadScript(ids);
      const calls = announceMessages(ids).map((message) => [
        ANNOUNCE.structuresEventId,
        message,
      ]);
      expect(sendScriptEvent.mock.calls).toEqual([]);
      onWorldLoad();
      expect(sendScriptEvent.mock.calls).toEqual(calls);
      onScriptEvent({ id: ANNOUNCE.listRequestEventId });
      expect(sendScriptEvent.mock.calls).toEqual([...calls, ...calls]);
    }),
    { examples: [[longIds], [[]]] },
  );
});

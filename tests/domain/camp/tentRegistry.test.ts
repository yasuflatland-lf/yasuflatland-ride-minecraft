import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TENT_LAYOUT_VERSION } from "../../../src/domain/camp/spec";
import { asTentId, type TentYaw } from "../../../src/domain/camp/tent";
import {
  legacyTents,
  readTents,
  serializeTents,
  type TentEntry,
  unknownTentAction,
  withoutTent,
  withTent,
} from "../../../src/domain/camp/tentRegistry";
import { cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import { asDimensionId } from "../../../src/domain/shared/ids";

const arbEntry: fc.Arbitrary<TentEntry> = fc.record({
  layout: fc.nat({ max: TENT_LAYOUT_VERSION + 1 }),
  id: fc.string({ minLength: 1 }).map(asTentId),
  dimensionId: fc.string().map(asDimensionId),
  pose: fc
    .record({
      x: fc.integer(),
      y: fc.integer({ min: -64, max: 320 }),
      z: fc.integer(),
      yaw: fc.constantFrom<TentYaw>(
        ...[0, 90, 180, -90].map((yaw) => snapYaw(yaw)),
      ),
    })
    .map(({ yaw, ...position }) => ({ ...cellOf(position), yaw })),
});

const SAVED =
  '[{"id":"-4294967295","dimensionId":"minecraft:overworld","pose":{"x":110,"y":-60,"z":46,"yaw":180}}]';

describe("tent registry (ADR 0131)", () => {
  it("round-trips any list", async () => {
    await fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 6 }), (list) => {
        expect(readTents(serializeTents(list))).toEqual({
          kind: "ok",
          entries: list,
        });
      }),
    );
  });

  it("accepts exactly the four saved yaws", async () => {
    const accepted = [0, 90, 180, -90];
    const entry = JSON.parse(SAVED)[0];
    await fc.assert(
      fc.property(fc.integer({ min: -360, max: 360 }), (candidate) => {
        for (const yaw of [candidate, ...accepted, 270, -180, -360, 360]) {
          const saved = JSON.stringify([
            { ...entry, pose: { ...entry.pose, yaw } },
          ]);
          const result = readTents(saved);
          expect(result.kind).toBe(accepted.includes(yaw) ? "ok" : "damaged");
          expect(result.entries.map((e) => e.pose.yaw)).toEqual(
            accepted.includes(yaw) ? [yaw] : [],
          );
        }
      }),
    );
  });

  it("reads and writes the fixed saved shape", () => {
    const list = readTents(SAVED).entries;
    expect(list).toEqual([
      {
        layout: 1,
        id: "-4294967295",
        dimensionId: "minecraft:overworld",
        pose: { x: 110, y: -60, z: 46, yaw: 180 },
      },
    ]);
    expect(serializeTents(list)).toBe(`${SAVED.slice(0, -2)},"layout":1}]`);
  });

  it("reads all unversioned entries as layout 1", async () => {
    await fc.assert(
      fc.property(fc.array(arbEntry), (list) => {
        const saved = JSON.stringify(
          list.map(({ layout: _layout, ...entry }) => entry),
        );
        expect(readTents(saved).entries).toEqual(
          list.map((entry) => ({ ...entry, layout: 1 })),
        );
      }),
    );
  });

  it("selects exactly the entries older than the current layout", async () => {
    await fc.assert(
      fc.property(fc.array(arbEntry), (list) => {
        expect(legacyTents(list)).toEqual(
          list.filter((entry) => entry.layout < TENT_LAYOUT_VERSION),
        );
      }),
    );
  });

  it("distinguishes a missing registry from an unreadable one", () => {
    expect(readTents(undefined)).toEqual({ kind: "ok", entries: [] });
    for (const raw of [3, "{not json", "{}"])
      expect(readTents(raw)).toEqual({ kind: "damaged", entries: [] });
  });

  it("keeps surviving entries in order when any entry is damaged", async () => {
    const nonEntry = fc
      .jsonValue()
      .filter((v) => typeof v !== "object" || v === null || !("id" in v));
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(arbEntry, fc.boolean(), nonEntry), { minLength: 1 }),
        fc.nat(),
        (rows, index) => {
          const replace = index % rows.length;
          const saved = rows.map(([entry, bad, value], i) =>
            bad || i === replace ? value : entry,
          );
          const entries = rows
            .filter(([, bad], i) => !bad && i !== replace)
            .map(([entry]) => entry);
          expect(readTents(JSON.stringify(saved))).toEqual({
            kind: "damaged",
            entries,
          });
        },
      ),
    );
  });

  it("adopts unknown tents only while rebuilding", () => {
    expect(unknownTentAction(true)).toBe("adopt");
    expect(unknownTentAction(false)).toBe("remove");
  });

  it("marks each invalid field as damage even beside a valid entry", () => {
    const good = JSON.parse(SAVED)[0];
    const bad = [
      { ...good, pose: { ...good.pose, yaw: 45 } },
      { ...good, pose: { ...good.pose, x: 1.5 } },
      { ...good, pose: { ...good.pose, y: Number.MAX_SAFE_INTEGER + 1 } },
      { ...good, pose: { ...good.pose, z: "3" } },
      { dimensionId: good.dimensionId, pose: good.pose },
      { ...good, id: "" },
      { ...good, pose: undefined },
      ...[-1, 1.5, "1", null, 9007199254740992].map((layout) => ({
        ...good,
        layout,
      })),
      null,
    ];
    for (const invalid of bad)
      expect(readTents(JSON.stringify([invalid, good]))).toEqual({
        kind: "damaged",
        entries: readTents(SAVED).entries,
      });
  });

  it("replaces an entry with the same id, and removes one by id", async () => {
    await fc.assert(
      fc.property(
        fc.uniqueArray(arbEntry, { selector: (e) => e.id, maxLength: 6 }),
        arbEntry,
        (list, entry) => {
          const added = withTent(list, entry);
          expect(added.filter((e) => e.id === entry.id)).toEqual([entry]);
          expect(added).toHaveLength(
            list.length + (list.some((e) => e.id === entry.id) ? 0 : 1),
          );
          const removed = withoutTent(added, entry.id);
          expect(removed.some((e) => e.id === entry.id)).toBe(false);
          expect(removed).toHaveLength(added.length - 1);
        },
      ),
    );
  });
});

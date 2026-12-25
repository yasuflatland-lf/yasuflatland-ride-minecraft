import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { asWarpPointId } from "../../../src/domain/warp/ids";
import {
  type BlockPresence,
  pruneGone,
} from "../../../src/domain/warp/presence";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import {
  defaultWarpName,
  type WarpName,
  warpNameKey,
} from "../../../src/domain/warp/warpName";
import {
  addPoint,
  emptyRegistry,
  findPoint,
  pointAt,
  pointsOf,
  removeAt,
  removePoint,
  renamePoint,
  restorePoint,
  setOwner,
  type WarpRegistry,
} from "../../../src/domain/warp/warpRegistry";
import { point, registry } from "./arbitraries";

it("preserves the registry when adding and then removing a fresh point", async () => {
  await fc.assert(
    fc.property(registry, point, (reg, p) => {
      const before = structuredClone(reg);
      const result = addPoint(reg, p);
      if (result.ok) {
        expect(removePoint(result.registry, p.id)).toEqual(reg);
        expect(findPoint(result.registry, p.id)).toEqual(p);
        expect(pointAt(result.registry, p.dimension, p.cell)).toEqual(p);
        expect(removeAt(result.registry, p.dimension, p.cell)).toEqual(reg);
      }
      expect(reg).toEqual(before);
      const missing = asWarpPointId("missing");
      expect(removePoint(reg, missing)).toEqual(reg);
      expect(renamePoint(reg, missing, p.name)).toEqual({
        ok: false,
        reason: "gone",
      });
      expect(removeAt(reg, asDimensionId("missing"), p.cell)).toEqual(reg);
    }),
  );
});

it("allows the same cell in different dimensions", async () => {
  await fc.assert(
    fc.property(point, (p) => {
      const added = addPoint(emptyRegistry(), p);
      if (!added.ok) throw Error("point rejected");
      const other = {
        ...p,
        id: asWarpPointId(`${p.id}-other`),
        dimension: asDimensionId("other"),
        name: defaultWarpName([p.name]),
      };
      const result = addPoint(added.registry, other);
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error("point rejected");
      expect(pointAt(result.registry, p.dimension, p.cell)).toEqual(p);
      expect(pointAt(result.registry, other.dimension, p.cell)).toEqual(other);
      expect(pointsOf(removeAt(result.registry, p.dimension, p.cell))).toEqual([
        other,
      ]);
    }),
  );
});

it("caps capacity, rejects occupied cells and ids, and never mutates earlier values", async () => {
  await fc.assert(
    fc.property(point, (p) => {
      let reg: WarpRegistry = emptyRegistry();
      for (let i = 0; i <= WARP_SPEC.maxPoints; i++) {
        const before = structuredClone(reg);
        const next = {
          ...p,
          id: asWarpPointId(`point-${i}`),
          name: defaultWarpName(reg.points.map((p) => p.name)),
          cell: { ...p.cell, x: i },
        };
        const result = addPoint(reg, next);
        expect(reg).toEqual(before);
        expect(result.ok).toBe(i < WARP_SPEC.maxPoints);
        if (result.ok) {
          reg = result.registry;
          expect(
            addPoint(reg, { ...next, id: asWarpPointId("other") }),
          ).toEqual({ ok: false, reason: "occupied" });
          expect(
            addPoint(reg, { ...next, cell: { ...next.cell, x: -1 } }),
          ).toEqual({ ok: false, reason: "occupied" });
        } else {
          expect(result.reason).toBe("full");
          expect(restorePoint(reg, next)).toEqual(result);
          expect(addPoint(reg, { ...next, name: defaultWarpName([]) })).toEqual(
            { ok: false, reason: "nameTaken" },
          );
        }
        expect(pointsOf(reg).length).toBeLessThanOrEqual(WARP_SPEC.maxPoints);
      }
    }),
  );
});

it("renames only the requested point without changing its position", async () => {
  await fc.assert(
    fc.property(registry, point, fc.nat(), (reg, candidate, index) => {
      const before = structuredClone(reg);
      const otherName =
        reg.points[index % reg.points.length]?.name ?? candidate.name;
      for (const id of [candidate.id, ...reg.points.map((p) => p.id)]) {
        const target = reg.points.find((p) => p.id === id);
        for (const name of [
          candidate.name,
          otherName,
          otherName.toLowerCase() as WarpName,
          target?.name ?? candidate.name,
        ]) {
          const renamed = renamePoint(reg, id, name);
          if (!target) {
            expect(renamed).toEqual({ ok: false, reason: "gone" });
          } else if (
            warpNameKey(target.name) !== warpNameKey(name) &&
            reg.points.some(
              (p) => p.id !== id && warpNameKey(p.name) === warpNameKey(name),
            )
          ) {
            expect(renamed).toEqual({ ok: false, reason: "nameTaken" });
          } else {
            expect(renamed).toEqual({
              ok: true,
              registry: {
                points: reg.points.map((p) =>
                  p.id === id ? { ...p, name } : p,
                ),
              },
            });
          }
          expect(reg).toEqual(before);
        }
      }
    }),
  );
});

it("keeps comparison keys distinct through registration and rename sequences", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          add: fc.boolean(),
          point,
          index: fc.nat(),
          useTaken: fc.boolean(),
        }),
      ),
      (steps) => {
        let reg = emptyRegistry();
        for (const [i, step] of steps.entries()) {
          const target = reg.points[step.index % reg.points.length];
          const other = reg.points[(step.index + 1) % reg.points.length];
          const name = step.useTaken && other ? other.name : step.point.name;
          const result = step.add
            ? addPoint(reg, {
                ...step.point,
                id: asWarpPointId(String(i)),
                cell: { ...step.point.cell, x: i },
                name,
              })
            : renamePoint(reg, target?.id ?? step.point.id, name);
          const taken = reg.points.some(
            (p) =>
              (step.add || p.id !== target?.id) &&
              warpNameKey(p.name) === warpNameKey(name),
          );
          if (taken) expect(result).toEqual({ ok: false, reason: "nameTaken" });
          else if (step.add)
            expect(result.ok).toBe(reg.points.length < WARP_SPEC.maxPoints);
          if (result.ok) reg = result.registry;
          expect(new Set(reg.points.map((p) => warpNameKey(p.name))).size).toBe(
            reg.points.length,
          );
        }
      },
    ),
  );
});

it("restores colliding keys but still rejects a used id or cell", async () => {
  await fc.assert(
    fc.property(point, (p) => {
      const reg = { points: [p] };
      const second = {
        ...p,
        id: asWarpPointId("other"),
        cell: { ...p.cell, x: 2000 },
      };
      expect(restorePoint(reg, second)).toEqual({
        ok: true,
        registry: { points: [p, second] },
      });
      for (const conflict of [
        { ...second, id: p.id },
        { ...second, cell: p.cell },
      ]) {
        expect(restorePoint(reg, conflict)).toEqual({
          ok: false,
          reason: "occupied",
        });
      }
    }),
  );
});

it("prunes only gone blocks and reports unloaded ids in insertion order", async () => {
  await fc.assert(
    fc.property(
      registry,
      fc.func(fc.constantFrom<BlockPresence>("present", "gone", "unloaded")),
      (reg, probe) => {
        const before = structuredClone(reg);
        const result = pruneGone(reg, probe);
        expect(pointsOf(result.registry)).toEqual(
          pointsOf(reg).filter((p) => probe(p) !== "gone"),
        );
        expect(result.removed).toEqual(
          pointsOf(reg).filter((p) => probe(p) === "gone"),
        );
        expect(result.unverified).toEqual(
          new Set(
            pointsOf(reg)
              .filter((p) => probe(p) === "unloaded")
              .map((p) => p.id),
          ),
        );
        expect(reg).toEqual(before);
      },
    ),
  );
});

it("changes only the matching owner and preserves unknown registries by identity", async () => {
  await fc.assert(
    fc.property(
      registry,
      fc.nat(),
      fc.string(),
      fc.string(),
      (reg, n, owner, suffix) => {
        const before = structuredClone(reg);
        expect(setOwner(reg, asWarpPointId(`missing-${suffix}`), owner)).toBe(
          reg,
        );
        if (reg.points.length) {
          const index = n % reg.points.length;
          const target = reg.points[index];
          if (!target) throw Error("missing fixture point");
          const expected = [...before.points];
          expected[index] = { ...target, owner };
          expect(setOwner(reg, target.id, owner).points).toEqual(expected);
        }
        expect(reg).toEqual(before);
      },
    ),
  );
});

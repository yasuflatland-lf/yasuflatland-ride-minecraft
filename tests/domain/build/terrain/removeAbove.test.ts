import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR } from "../../../../src/domain/build/blockState";
import { cellBox } from "../../../../src/domain/build/box";
import {
  eraseChange,
  SCAN_STEP,
  WAIT_STEP,
} from "../../../../src/domain/build/edit/change";
import { planRemoveAbove } from "../../../../src/domain/build/terrain/removeAbove";
import type { TerrainRequest } from "../../../../src/domain/build/terrain/request";
import { cellOf } from "../../../../src/domain/shared/cells";

const floor = cellOf({ x: -19, y: -1, z: -2 });
const end = cellOf({ x: -14, y: 1, z: 1 });
const area = cellBox(floor, end);
const request = {
  op: "removeAbove",
  area,
  range: { minY: -64, maxY: 5 },
  material: AIR,
  readCell: () => "barrier" as const,
} as const;

const column = fc.record({
  loadsAt: fc.integer({ min: 0, max: 4 }),
  solid: fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
});
const columns = fc.array(column, { minLength: 24, maxLength: 24 });

it("clears exactly the solid cells top down as columns become readable", () => {
  fc.assert(
    fc.property(columns, fc.boolean(), (world, loaded) => {
      let pass = 0;
      let scan = false;
      const changed = new Set<string>();
      const expected = new Set<string>();
      const nextY = world.map(({ solid }, index) => {
        solid.forEach((block, y) => {
          if (block) expected.add(`${index},${y}`);
        });
        return solid.lastIndexOf(true);
      });
      const indexOf = (x: number, z: number) => {
        if (x < floor.x || x > end.x || z < floor.z || z > end.z)
          throw new Error("outside selection");
        return (x - floor.x) * 4 + z - floor.z;
      };
      const readable = (index: number) =>
        loaded || (world[index]?.loadsAt ?? Infinity) <= pass;
      const reads: number[] = [];
      const plan = planRemoveAbove({
        ...request,
        columnTop(x, z) {
          expect(scan).toBe(true);
          scan = false;
          const index = indexOf(x, z);
          reads.push(index);
          if (!readable(index)) return { kind: "unreadable" };
          const y = nextY[index] as number;
          return y < 0 ? { kind: "empty" } : { kind: "top", y };
        },
      });
      for (const step of plan.steps) {
        expect(scan).toBe(false);
        if (step === SCAN_STEP) {
          scan = true;
        } else if (step === WAIT_STEP) {
          expect(loaded).toBe(false);
          expect(plan.pendingChunks()).toBeGreaterThan(0);
          expect(++pass).toBeLessThanOrEqual(4);
        } else {
          const { x, y, z } = step.cell;
          const index = indexOf(x, z);
          expect(readable(index)).toBe(true);
          expect(step).toEqual(eraseChange(step.cell));
          expect(step.after).toEqual(AIR);
          expect(y).toBeGreaterThan(floor.y);
          expect(y).toBe(nextY[index]);
          nextY[index] = y - 1;
          if (world[index]?.solid[y]) changed.add(`${index},${y}`);
        }
      }
      expect(scan).toBe(false);
      expect(reads.slice(0, world.length)).toEqual(world.map((_, i) => i));
      expect(pass).toBe(loaded ? 0 : Math.max(...world.map((c) => c.loadsAt)));
      expect(changed).toEqual(expected);
      expect(plan.pendingChunks()).toBe(0);
    }),
  );
});

it("probes each still unloaded chunk once per retry pass, including before the first wait", () => {
  const schedule = fc
    .array(fc.integer({ min: 1, max: 6 }), { minLength: 4, maxLength: 4 })
    .filter((passes) => new Set(passes).size > 1);
  fc.assert(
    fc.property(schedule, (loadsAt) => {
      const loadPass = (x: number, z: number) =>
        loadsAt[(x < -16 ? 0 : 2) + (z < 0 ? 0 : 1)] as number;
      let pass = 0;
      let scan = false;
      const reads: string[] = [];
      const plan = planRemoveAbove({
        ...request,
        columnTop(x, z) {
          expect(scan).toBe(true);
          scan = false;
          reads.push(`${x},${z}`);
          return loadPass(x, z) <= pass
            ? { kind: "top", y: 0 }
            : { kind: "unreadable" };
        },
      });
      const steps = plan.steps[Symbol.iterator]();
      for (; pass <= Math.max(...loadsAt); pass++) {
        reads.length = 0;
        const cleared: string[] = [];
        let result = steps.next();
        while (!result.done && result.value !== WAIT_STEP) {
          expect(scan).toBe(false);
          if (result.value === SCAN_STEP) scan = true;
          else cleared.push(`${result.value.cell.x},${result.value.cell.z}`);
          result = steps.next();
        }
        expect(scan).toBe(false);
        const probes = ["-19,-2", "-19,0", "-16,-2", "-16,0"].filter(
          (_, i) => (loadsAt[i] as number) >= pass,
        );
        const columns: string[] = [];
        for (let x = floor.x; x <= end.x; x++)
          for (let z = floor.z; z <= end.z; z++)
            if (pass === 0 || loadPass(x, z) === pass)
              columns.push(`${x},${z}`);
        expect(reads.sort()).toEqual([...probes, ...columns].sort());
        expect(cleared.sort()).toEqual(pass === 0 ? [] : columns.sort());
        const pending = loadsAt.filter((load) => load > pass).length;
        expect(plan.pendingChunks()).toBe(pending);
        expect(result.done).toBe(pending === 0);
      }
    }),
  );
});

it("counts each unfinished chunk once after every step, even when a retry write fails", () => {
  return fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 4, maxLength: 4 }),
      (loadsAt) => {
        const chunk = (x: number, z: number) =>
          (x < -16 ? 0 : 2) + (z < 0 ? 0 : 1);
        const unfinished = new Map<string, number>();
        let pass = 0;
        let failFirstWrite = true;
        const plan = planRemoveAbove({
          ...request,
          columnTop(x, z) {
            const id = chunk(x, z);
            if (pass >= (loadsAt[id] as number)) return { kind: "top", y: 0 };
            unfinished.set(`${x},${z}`, id);
            return { kind: "unreadable" };
          },
        });
        const steps = plan.steps[Symbol.iterator]();
        let result = steps.next();
        while (!result.done) {
          expect(plan.pendingChunks()).toBe(new Set(unfinished.values()).size);
          const step = result.value;
          if (step === WAIT_STEP) expect(++pass).toBeLessThanOrEqual(5);
          else if (step !== SCAN_STEP) {
            if (failFirstWrite) {
              failFirstWrite = false;
              result = steps.next("unreadable");
              continue;
            }
            unfinished.delete(`${step.cell.x},${step.cell.z}`);
          }
          result = steps.next();
        }
        expect(unfinished.size).toBe(0);
        expect(plan.pendingChunks()).toBe(0);
      },
    ),
  );
});

it("resumes at the unreadable y even if a retry loses the column after a successful probe", () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 5 }), (stop) => {
      let reads = 0;
      const columnTop: TerrainRequest["columnTop"] = () =>
        ++reads === 3 ? { kind: "unreadable" } : { kind: "top", y: 10 };
      const plan = planRemoveAbove({
        ...request,
        area: cellBox(floor, floor),
        columnTop,
      });
      const steps = plan.steps[Symbol.iterator]();
      const change = (y: number) => eraseChange(cellOf({ ...floor, y }));
      expect(steps.next().value).toBe(SCAN_STEP);
      expect(reads).toBe(0);
      for (let y = 5; y >= stop; y--)
        expect(steps.next().value).toEqual(change(y));
      expect(steps.next("unreadable").value).toBe(SCAN_STEP);
      expect(steps.next().value).toBe(SCAN_STEP);
      expect(steps.next().value).toBe(WAIT_STEP);
      expect(plan.pendingChunks()).toBe(1);
      expect(steps.next().value).toBe(SCAN_STEP);
      expect(steps.next().value).toBe(SCAN_STEP);
      for (let y = stop; y >= 0; y--)
        expect(steps.next().value).toEqual(change(y));
      expect(steps.next().done).toBe(true);
    }),
  );
});

it.each([5, 6])(
  "does no work for a floor at y=%i at or above the ceiling",
  (y) => {
    const point = cellOf({ ...floor, y });
    const plan = planRemoveAbove({
      ...request,
      area: cellBox(point, point),
      columnTop: () => {
        throw new Error("unexpected read");
      },
    });
    expect([...plan.steps]).toEqual([]);
  },
);

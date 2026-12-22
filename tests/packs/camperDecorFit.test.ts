import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { DECOR_SLOTS } from "../../src/domain/vehicle/kinds/camper/decor";
import { slotsFor } from "../../src/domain/vehicle/kinds/camper/decorPlacing";
import {
  DASHBOARD_SLOT_ITEMS,
  DECOR_SPOTS,
} from "../../src/domain/vehicle/kinds/camper/furniture";
import { decorItemId } from "../support/decorIds";
import { defined } from "../support/defined";

const DASHBOARD_RECTANGLES = {
  dashboard_center: { width: 7, depth: 4.73 },
  dashboard_left: { width: 7, depth: 3.5 },
} as const;

type FitRow = {
  id: string;
  width: number;
  depth: number;
  dashboard_center: boolean;
  dashboard_left: boolean;
};
const table = () =>
  execFileSync("python3", ["-I", "tools/camper_decor_fit.py", "--json"], {
    encoding: "utf8",
  });

let output: string;
// Setup has a 15.993 s file upper bound on main (three runs); 4x rounds up to 90 s.
beforeAll(() => {
  output = table();
}, 90_000);

it("uses the domain dashboard spots and rectangles in the fit checker", () => {
  const raw = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `
import json, sys
sys.path.insert(0, "tools")
import camper_decor_fit
print(json.dumps(camper_decor_fit.SLOTS))
`,
    ],
    { encoding: "utf8" },
  );
  const slots: Record<string, number[]> = JSON.parse(raw);
  for (const id of ["dashboard_center", "dashboard_left"] as const) {
    const slot = defined(
      DECOR_SLOTS.find((s) => s.id === id),
      id,
    );
    const spot = defined(DECOR_SPOTS[defined(slot.spot, id)], id);
    const values = defined(slots[id], id);
    expect(values[0]).toBeCloseTo(16 * slot.cell.x + spot.left);
    expect(values[1]).toBe(16 * slot.cell.layer + slot.height);
    expect(values[2]).toBeCloseTo(-(16 * slot.cell.z + spot.forward));
    expect(values.slice(3)).toEqual([
      DASHBOARD_RECTANGLES[id].width,
      DASHBOARD_RECTANGLES[id].depth,
    ]);
  }
});

// Three main runs peaked at 9.556 s, giving a 39 s timeout at 4x.
it("derives dashboard acceptance from deterministic clearance checks of the generated models", {
  timeout: 39_000,
}, async () => {
  expect(table()).toBe(output);
  const rows: FitRow[] = JSON.parse(output);
  expect(rows.map((r) => r.id)).toEqual(
    JSON.parse(readFileSync("tools/camping_gear.json", "utf8")).map(
      (r: { id: string }) => r.id,
    ),
  );
  for (const slot of ["dashboard_center", "dashboard_left"] as const) {
    expect(DASHBOARD_SLOT_ITEMS[slot]).toEqual(
      rows.filter((r) => r[slot]).map((r) => r.id),
    );
    await fc.assert(
      fc.property(fc.constantFrom(...rows), (row) => {
        const accepted = slotsFor(decorItemId(row.id)).some(
          (s) => s.id === slot,
        );
        expect(accepted).toBe(row[slot]);
        if (accepted) {
          expect(row.width).toBeLessThanOrEqual(
            DASHBOARD_RECTANGLES[slot].width,
          );
          expect(row.depth).toBeLessThanOrEqual(
            DASHBOARD_RECTANGLES[slot].depth,
          );
        }
      }),
    );
  }
  expect(rows.filter((r) => r.dashboard_center)).toHaveLength(15);
  expect(rows.filter((r) => r.dashboard_left)).toHaveLength(8);
  expect(rows.find((r) => r.id === "percolator")).toMatchObject({
    dashboard_left: true,
  });
  for (const id of [
    "macrame_planter",
    "fruit_bowl",
    "toaster",
    "cushion",
    "binoculars",
  ]) {
    expect(rows.find((r) => r.id === id)).toMatchObject({
      dashboard_center: false,
      dashboard_left: false,
    });
  }
});

it("detects box penetration across faces and rotated cubes while permitting contact and rejecting gaps in shelf support", () => {
  execFileSync("python3", [
    "-I",
    "-c",
    `
import sys
sys.path.insert(0, "tools")
import camper_decor_fit as f
box = f.cube_tilt.corners
base = box({"origin": [0, 0, 0], "size": [2, 2, 2]})
assert f.intersects(base, box({"origin": [.5, -1, .5], "size": [1, 4, 1]}))
assert not f.intersects(base, box({"origin": [2, 0, 0], "size": [1, 1, 1]}))
assert f.intersects(base, box({"origin": [1, 0, 0], "size": [2, 1, 1], "pivot": [1, 0, 0], "rotation": [0, 45, 0]}))
assert f.supported([0, 35, 0], [2, 36, 2], [([0, 34, 0], [1, 35, 2]), ([1, 34, 0], [2, 35, 2])])
assert not f.supported([0, 35, 0], [2, 36, 2], [([0, 34, 0], [.9, 35, 2]), ([1, 34, 0], [2, 35, 2])])
`,
  ]);
});

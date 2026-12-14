import { describe, expect, it } from "vitest";
import { CAMPER_FURNITURE } from "../../../src/domain/vehicle/kinds/camper/furniture";
import { turnedCorners } from "../../support/geometry";
import {
  modelFaces,
  overlapArea,
  PLANE_TOLERANCE,
} from "../../support/modelFaces";
import { MIN_OVERLAP_AREA } from "../coplanarFaces.config";
import {
  areaCubes,
  bone,
  bones,
  end,
  readPng,
  slotXZ,
  standingItems,
  swatchUv,
  turn,
} from "./helpers";

const fridge = areaCubes("fridge");
const fridgeCubes = (name: string) =>
  fridge.filter(({ owner }) => owner.name === name).map(({ cube }) => cube);
const doors = ["fridge_bottom_door", "fridge_top_door"];

describe("fridge plates", () => {
  it("preserves the shipped envelope of each bone within a quarter pixel", () => {
    for (const [name, expected] of Object.entries({
      body: [-22.4, -8.4, 16, 49, -23.5, -8.5],
      fridge_top_door: [-10.1, -7.6, 35.8, 48.8, -23.3, -8.6],
      fridge_bottom_door: [-10.1, -7.6, 16.5, 35.2, -23.3, -8.6],
    })) {
      const cubes = fridgeCubes(name);
      if (doors.includes(name)) expect(cubes).toEqual(bone(name).cubes);
      const points = cubes.flatMap((c) => turnedCorners(bone(name), c));
      const actual = [0, 1, 2].flatMap((axis) => {
        const values = points.map((p) => p[axis] ?? 0);
        return [Math.min(...values), Math.max(...values)];
      });
      for (const [i, value] of expected.entries())
        expect(Math.abs((actual[i] ?? NaN) - value), name).toBeLessThanOrEqual(
          0.25,
        );
    }
    for (const { cube } of fridge)
      expect((cube.rotation ?? []).filter(Boolean).length).toBeLessThanOrEqual(
        1,
      );
  });

  it("keeps the white back liner and both decor floors at their slot heights", () => {
    const panels = fridgeCubes("body").map((c) =>
      turnedCorners(bone("body"), c),
    );
    expect(
      panels.some(
        (points) =>
          Math.abs(Math.max(...points.map((p) => p[0])) + 21.9) < 1e-6 &&
          Math.min(...points.map((p) => p[1])) === 19 &&
          Math.max(...points.map((p) => p[1])) === 48,
      ),
    ).toBe(true);
    const slots = CAMPER_FURNITURE.flatMap((f) => f.slots).filter((s) =>
      s.id.startsWith("fridge_"),
    );
    expect(slots).toHaveLength(4);
    for (const slot of slots) {
      const { x, z } = slotXZ(slot);
      const top = 16 * slot.cell.layer + slot.height;
      expect(top).toBe(slot.id.startsWith("fridge_top") ? 36 : 19);
      expect(
        panels.some(
          (points) =>
            Math.abs(Math.max(...points.map((p) => p[1])) - top) < 1e-6 &&
            Math.min(...points.map((p) => p[0])) < x &&
            Math.max(...points.map((p) => p[0])) > x &&
            Math.min(...points.map((p) => p[2])) < z &&
            Math.max(...points.map((p) => p[2])) > z,
        ),
        slot.id,
      ).toBe(true);
    }
  });

  it("has no same-direction coplanar overlapping faces, including between fridge bones", () => {
    const faces = modelFaces({
      bones: bones.map((owner) => ({
        ...owner,
        cubes: fridgeCubes(owner.name),
      })),
    });
    const byOffset = [...faces.entries()].sort(
      ([, a], [, b]) => a.offset - b.offset,
    );
    const conflicts: string[] = [];
    for (const [index, [faceIndex, face]] of byOffset.entries()) {
      for (let previous = index - 1; previous >= 0; previous--) {
        const neighbor = byOffset[previous];
        if (!neighbor || face.offset - neighbor[1].offset > PLANE_TOLERANCE)
          break;
        // Keep the original clipping and diagnostic order within each pair.
        const [a, b] =
          faceIndex > neighbor[0] ? [face, neighbor[1]] : [neighbor[1], face];
        if (
          (a.bone !== b.bone || a.cubeIndex !== b.cubeIndex) &&
          overlapArea(a, b) > MIN_OVERLAP_AREA
        ) {
          conflicts.push(
            `${a.bone}/${a.cubeIndex}/${a.side} and ${b.bone}/${b.cubeIndex}/${b.side}`,
          );
        }
      }
    }
    expect(conflicts).toEqual([]);
  });
});

// A frame surrounds both openings. Only its opaque texels can block a bin.
function frameObstacles() {
  const atlas = readPng("textures/entity/yasu_ride/camper");
  return fridgeCubes("body_cutout").flatMap((c) => {
    const face = c.uv.north;
    if (!face) throw new Error("Missing aisle frame");
    const {
      uv: [u, v],
      uv_size: [w, h],
    } = face;
    const [x, y, z] = c.origin;
    const [width, height, depth] = c.size;
    const strips = [];
    for (let j = 0; j < h; j++) {
      let start = 0;
      for (let i = 0; i <= w; i++) {
        if (i < w && atlas.pixels[4 * ((v + j) * atlas.width + u + i) + 3])
          continue;
        if (i > start)
          strips.push({
            name: "frame",
            points: turnedCorners(bone("body_cutout"), {
              ...c,
              origin: [
                x + (width * start) / w,
                y + (height * (h - j - 1)) / h,
                z,
              ],
              size: [(width * (i - start)) / w, height / h, depth],
            }),
          });
        start = i + 1;
      }
    }
    return strips;
  });
}

// Separating axes of both horizontal rectangles, plus their vertical intervals.
const overlaps = (a: number[][], b: number[][]) => {
  const separated = (axis: number[]) => {
    const project = (points: number[][]) =>
      points.map((p) =>
        axis.reduce((sum, value, i) => sum + value * (p[i] ?? 0), 0),
      );
    const one = project(a);
    const two = project(b);
    return (
      Math.max(...one) <= Math.min(...two) + 0.001 ||
      Math.max(...two) <= Math.min(...one) + 0.001
    );
  };
  if (separated([0, 1, 0])) return false;
  for (const points of [a, b]) {
    const p = points[0] ?? [];
    for (const index of [1, 2, 4]) {
      const q = points[index] ?? [];
      const dx = (q[0] ?? 0) - (p[0] ?? 0);
      const dz = (q[2] ?? 0) - (p[2] ?? 0);
      const length = Math.hypot(dx, dz);
      if (length > 1e-8 && separated([-dz / length, 0, dx / length]))
        return false;
    }
  }
  return true;
};

describe("camper furniture model (ADR 0093)", () => {
  it("hinges both fridge doors at the fridge's front end on its aisle face, the shorter top door over the taller bottom one, and swings each open into the aisle cell beside the fridge (ADR 0123)", () => {
    const heights: number[] = [];
    for (const name of doors) {
      const door = bone(name);
      expect(door.pivot).toEqual([-8.3, 0, -23.3]);
      expect(door.parent).toBe("body");
      expect(door.rotation).toBeUndefined();
      expect(door.cubes?.length).toBeGreaterThan(0);
      const ys: number[] = [];
      for (const cube of door.cubes ?? [])
        for (const corner of turnedCorners(door, cube)) {
          const [cx = 0, cy = 0, cz = 0] = corner;
          ys.push(cy);
          // Shut, the door covers the fridge's aisle face, in the fridge's cell row (z = 1).
          // The door's shallow bins reach into the compartment behind the slab.
          expect(cx, name).toBeGreaterThanOrEqual(-10.1 - 1e-6);
          expect(cx, name).toBeLessThanOrEqual(-7.5);
          expect(cz, name).toBeGreaterThanOrEqual(-24);
          expect(cz, name).toBeLessThanOrEqual(-8);
          expect(cy, name).toBeGreaterThanOrEqual(16);
          expect(cy, name).toBeLessThanOrEqual(49);
          // Open, it stands in the aisle cell, local x 0, beside the fridge.
          const [ox = 0, , oz = 0] = turn(corner, door.pivot, [0, 90, 0]);
          expect(ox, name).toBeGreaterThanOrEqual(-9 - 1e-6);
          expect(ox, name).toBeLessThanOrEqual(8);
          expect(oz, name).toBeGreaterThanOrEqual(-24);
          expect(oz, name).toBeLessThanOrEqual(-8);
        }
      heights.push(Math.max(...ys) - Math.min(...ys));
    }
    const [bottom = 0, top = 0] = heights;
    expect(top).toBeLessThan(bottom);
  });
  it("sweeps each door clear of the carcass, kitchen, cab seat and standing decor at every degree", () => {
    const items = standingItems();
    const slots = CAMPER_FURNITURE.flatMap((f) => f.slots).filter(
      (s) => !s.hanging,
    );
    const obstacles = [
      ...frameObstacles(),
      ...["fridge", "counter", "range", "burner", "kitchen_fronts"].flatMap(
        (area) =>
          areaCubes(area)
            .filter(({ owner }) => area !== "fridge" || owner.name === "body")
            .map(({ owner, cube, index }) => ({
              name: `${area} ${index}`,
              points: turnedCorners(owner, cube),
            })),
      ),

      ...(bone("seat_0").cubes ?? []).map((cube) => ({
        name: "cab seat_0",
        points: turnedCorners(bone("seat_0"), cube),
      })),
      ...slots.flatMap((slot) =>
        items.map((item) => {
          const { x, z } = slotXZ(slot);
          return {
            name: `${slot.id} ${item.id}`,
            points: turnedCorners(
              { name: slot.id },
              {
                origin: [
                  x - item.halfX,
                  16 * slot.cell.layer + slot.height,
                  z - item.halfZ,
                ],
                size: [2 * item.halfX, item.height, 2 * item.halfZ],
              },
            ),
          };
        }),
      ),
    ];
    const nearby = obstacles.filter(
      ({ points }) =>
        Math.max(...points.map((p) => p[0] ?? 0)) > -10.1 &&
        Math.min(...points.map((p) => p[0] ?? 0)) < 8 &&
        Math.max(...points.map((p) => p[2] ?? 0)) > -24 &&
        Math.min(...points.map((p) => p[2] ?? 0)) < -8,
    );
    for (const name of doors) {
      const door = bone(name);
      for (let angle = 0; angle <= 90; angle++) {
        for (const cube of door.cubes ?? []) {
          const points = turnedCorners(door, cube).map((p) =>
            turn(p, door.pivot, [0, angle, 0]),
          );
          const outside = points.filter(
            ([x = 0, , z = 0]) =>
              x < -10.1 - 0.001 ||
              x > 8 + 0.001 ||
              z < -24 - 0.001 ||
              z > -8 + 0.001,
          );
          expect(outside, `${name} at ${angle}: ${cube.origin}`).toEqual([]);
          const hits = nearby.filter((other) => overlaps(points, other.points));
          expect(
            hits.map((other) => other.name),
            `${name} at ${angle}: ${cube.origin}`,
          ).toEqual([]);
        }
      }
    }
  });

  it("rounds the photo-shaped door tops and puts horizontal chrome levers by the free edge toward the entry", () => {
    for (const name of doors) {
      const cubes = bone(name).cubes ?? [];
      const levers = cubes.filter(
        (c) =>
          c.uv.north?.uv.every(
            (v, i) => v === (swatchUv("chrome")[i] ?? 0) + 0.5,
          ) && (c.size[2] ?? 0) > 3,
      );
      expect(levers.length, name).toBeGreaterThan(0);
      for (const lever of levers) {
        expect(lever.size[2]).toBeGreaterThan(lever.size[1] ?? 0);
        expect(lever.origin[2]).toBeGreaterThan(-16);
        expect(end(lever, 0)).toBeGreaterThan(-8.3);
      }
      const atlas = readPng("textures/entity/yasu_ride/camper");
      const front = cubes.find(
        (c) => c.pivot && Math.abs(c.pivot[0] + 8.31) < 0.01,
      )?.uv.north;
      if (!front) throw new Error(name);
      const {
        uv: [u, v],
        uv_size: [w, h],
      } = front;
      const alpha = (x: number, y: number) =>
        atlas.pixels[4 * ((v + y) * atlas.width + u + x) + 3];
      for (const x of [0, w - 1])
        for (const y of [0, h - 1]) expect(alpha(x, y)).toBe(0);
      expect(alpha(Math.floor(w / 2), 0)).toBe(255);
    }
  });
});

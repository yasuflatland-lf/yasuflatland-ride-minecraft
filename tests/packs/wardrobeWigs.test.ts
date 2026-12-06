import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { defined } from "../support/defined";
import { type Bone, type Cube, turnedCorners } from "../support/geometry";
import { readRgbaPng } from "../support/png";

import { expectFabricColor } from "../support/wardrobe";

function wigHead(id: string) {
  const path = `packs/yasu_ride_rp/models/entity/yasu_ride/${id}.geo.json`;
  const bones: Bone[] = JSON.parse(readFileSync(path, "utf8"))[
    "minecraft:geometry"
  ][0].bones;
  const head = defined(
    bones.find((bone) => bone.name === "head"),
    "head",
  );
  const [shell, ...parts] = head.cubes ?? [];
  return { head, shell: defined(shell, "shell"), parts };
}

function expectDarkTie(tie: Cube, tail: Cube, width: number, rgb: number[]) {
  expect(tie.size, "tie size").toEqual([width, width, width]);
  expect(
    tie.origin.map((n) => n + width / 2),
    "tie center",
  ).toEqual(tail.pivot);
  const atlas = readRgbaPng(
    "packs/yasu_ride_rp/textures/entity/yasu_ride/wardrobe.png",
  );
  if (!tie.uv || Array.isArray(tie.uv))
    throw new Error("Missing per-face tie UVs");
  for (const side of ["north", "south", "east", "west", "up", "down"]) {
    const {
      uv: [x, y],
      uv_size: [w, h],
    } = defined(tie.uv[side], side);
    expect([w, h], side).toEqual([2, 2]);
    for (let v = y; v < y + h; v++) {
      for (let u = x; u < x + w; u++) {
        const offset = (v * atlas.width + u) * 4;
        expectFabricColor(atlas.pixels.subarray(offset, offset + 4), rgb, side);
      }
    }
  }
}

it("ties mirrored twin tails outside the inflated shell and tilts them outward", () => {
  const { head, shell, parts } = wigHead("twin_tail_wig");
  const shellEdge = Math.max(...turnedCorners(head, shell).map(([x]) => x));
  expect(parts).toHaveLength(4);
  const profiles = [-1, 1].map((side) => {
    const pair = parts.filter((part) => Math.sign(part.origin[0]) === side);
    const tail = defined(
      pair.find((part) => part.pivot),
      "tail",
    );
    const tie = defined(
      pair.find((part) => part !== tail),
      "tie",
    );
    const [x, y, z] = tail.origin;
    const [w, h, d] = tail.size;
    const [rx, ry, rz] = defined(tail.rotation, "tail rotation");
    const [px, py, pz] = defined(tail.pivot, "tail pivot");
    const outwardTilt = -side * rz;
    expectDarkTie(tie, tail, 1.5, [22, 18, 16]);
    return {
      mirrored: [side * (x + w / 2), y, z, side * px, py, pz, outwardTilt],
      size: tail.size,
      tiltedOutward:
        rx === 0 && ry === 0 && outwardTilt > 0 && outwardTilt <= 15,
      rootAtEarHeight: py >= 28 && py <= 29,
      // Rotation fixes the pivot, so a tie center on the upper face stays on it after rotation.
      tieCenterOnUpperFace:
        py === y + h && px >= x && px <= x + w && pz >= z && pz <= z + d,
      outsideShell: turnedCorners(head, tail).every(
        ([cx]) => side * cx > shellEdge,
      ),
    };
  });
  expect(profiles).toEqual(
    Array(2).fill({
      mirrored: profiles[0]?.mirrored,
      size: [3, 10, 3],
      tiltedOutward: true,
      rootAtEarHeight: true,
      tieCenterOnUpperFace: true,
      outsideShell: true,
    }),
  );
});

it("ties the ponytail two thirds up the back of the head and tilts it away from the neck", () => {
  const { head, shell, parts } = wigHead("ponytail_wig");
  const back = Math.max(...turnedCorners(head, shell).map(([, , z]) => z));
  const tieHeight = shell.origin[1] + (shell.size[1] * 2) / 3;
  expect(parts).toHaveLength(2);
  const tail = defined(
    parts.find((part) => part.pivot),
    "tail",
  );
  const tie = defined(
    parts.find((part) => part !== tail),
    "tie",
  );
  const [rx, ry, rz] = defined(tail.rotation, "tail rotation");
  const [px, py, pz] = defined(tail.pivot, "tail pivot");
  expectDarkTie(tie, tail, 2, [97, 63, 30]);
  expect(tail.size).toEqual([3, 9, 3]);
  expect(rx, "backward tilt").toBeGreaterThanOrEqual(15);
  expect(rx, "backward tilt").toBeLessThanOrEqual(25);
  expect([ry, rz], "other rotation axes").toEqual([0, 0]);
  expect(
    Math.min(...turnedCorners(head, tail).map(([, , z]) => z)),
    "tail clearance",
  ).toBeGreaterThan(back);
  expect(px, "tie on centerline").toBe(0);
  expect(Math.abs(py - tieHeight), "tie height tolerance").toBeLessThan(0.5);
  expect(py, "tie at top of tail").toBe(tail.origin[1] + tail.size[1]);
  expect(pz - 1, "tie clearance").toBeGreaterThan(back);
});

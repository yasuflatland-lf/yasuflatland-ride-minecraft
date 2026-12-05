import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { defined } from "../support/defined";
import { type Bone, type Cube, turnedCorners } from "../support/geometry";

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

function hasDarkTie(tail: Cube, parts: Cube[], width: number) {
  const dark = tail.uv && !Array.isArray(tail.uv) && tail.uv.east;
  return parts.some(
    (tie) =>
      tie.size.every((n) => n === width) &&
      tie.origin.every((n, axis) => n + width / 2 === tail.pivot?.[axis]) &&
      Object.values(tie.uv ?? {}).length === 6 &&
      Object.values(tie.uv ?? {}).every(
        (face) => JSON.stringify(face) === JSON.stringify(dark),
      ),
  );
}

it("ties mirrored twin tails outside the inflated shell and tilts them outward", () => {
  const { head, shell, parts } = wigHead("twin_tail_wig");
  const shellEdge = Math.max(...turnedCorners(head, shell).map(([x]) => x));
  const tails = parts
    .filter((part) => part.size[1] === 10)
    .sort((a, b) => a.origin[0] - b.origin[0]);
  const profiles = tails.map((tail, index) => {
    const [x, y, z] = tail.origin;
    const side = index === 0 ? -1 : 1;
    const [rx, ry, rz] = tail.rotation ?? [0, 0, 0];
    const outwardTilt = -side * rz;
    const [px, py, pz] = defined(tail.pivot, "tail pivot");
    return {
      mirrored: [
        side * (x + tail.size[0] / 2),
        y,
        z,
        side * px,
        py,
        pz,
        outwardTilt,
      ],
      valid:
        tail.size[0] === 3 &&
        tail.size[2] === 3 &&
        rx === 0 &&
        ry === 0 &&
        outwardTilt > 0 &&
        outwardTilt <= 15 &&
        py >= 28 &&
        py <= 29 &&
        py === y + tail.size[1] &&
        turnedCorners(head, tail).every(([cx]) => side * cx > shellEdge) &&
        hasDarkTie(tail, parts, 1.5),
    };
  });
  expect({ count: parts.length, profiles }).toEqual({
    count: 4,
    profiles: Array(2).fill({ mirrored: profiles[0]?.mirrored, valid: true }),
  });
});

it("ties the ponytail two thirds up the back of the head and tilts it away from the neck", () => {
  const { head, shell, parts } = wigHead("ponytail_wig");
  const back = Math.max(...turnedCorners(head, shell).map(([, , z]) => z));
  const tails = parts.filter((part) => part.size[1] === 9);
  expect({
    count: parts.length,
    tails: tails.map((tail) => {
      const [rx, ry, rz] = tail.rotation ?? [0, 0, 0];
      const [px, py, pz] = defined(tail.pivot, "tail pivot");
      const tieHeight = shell.origin[1] + (shell.size[1] * 2) / 3;
      return {
        size: tail.size,
        tiltedBack: rx >= 15 && rx <= 25 && ry === 0 && rz === 0,
        behindHead: turnedCorners(head, tail).every(([, , z]) => z > back),
        tiedAtRoot:
          px === 0 &&
          Math.abs(py - tieHeight) < 0.5 &&
          py === tail.origin[1] + tail.size[1] &&
          pz - 1 > back &&
          hasDarkTie(tail, parts, 2),
      };
    }),
  }).toEqual({
    count: 2,
    tails: [
      { size: [3, 9, 3], tiltedBack: true, behindHead: true, tiedAtRoot: true },
    ],
  });
});

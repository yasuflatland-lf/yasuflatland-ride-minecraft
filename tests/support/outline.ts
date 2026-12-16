import { expect } from "vitest";
import { type Bone, type Cube, type Triple, turn } from "./geometry";

function unturn(
  point: Triple,
  { pivot, rotation }: Pick<Cube, "pivot" | "rotation">,
): Triple {
  if (!pivot || !rotation) return point;
  // Undo Bedrock's x, y, z turns in reverse order.
  const [x, y, z] = rotation;
  if (z) point = turn(point, pivot, [0, 0, -z]);
  if (y) point = turn(point, pivot, [0, -y, 0]);
  if (x) point = turn(point, pivot, [-x, 0, 0]);
  return point;
}

export function covers(
  bone: Bone,
  cubes: readonly Cube[],
  point: Triple,
): boolean {
  const local = unturn(point, bone);
  return cubes.some((cube) => {
    const p = unturn(local, cube);
    const margin = (cube.inflate ?? 0) + 1e-9;
    return ([0, 1, 2] as const).every((axis) => {
      const d = p[axis] - cube.origin[axis];
      return d >= -margin && d <= cube.size[axis] + margin;
    });
  });
}

// As in outline_plates, a counterclockwise outline has its interior on the left.
export function expectSmoothOutline(
  bone: Bone,
  cubes: readonly Cube[],
  outline: readonly (readonly [number, number])[],
  plane: "zy" | "xy",
  depth: number,
) {
  const step = 0.1;
  const offset = 0.06;
  // The panel builder trims the ends of plates at acute corners.
  const corner = 0.5;
  let probed = 0;
  for (const [i, [u, y]] of outline.entries()) {
    const next = outline[(i + 1) % outline.length];
    if (!next) throw Error("missing vertex");
    const du = next[0] - u;
    const dy = next[1] - y;
    if (!du || !dy) continue;
    probed++;
    const length = Math.hypot(du, dy);
    for (
      let d = Math.min(corner, length / 2);
      d <= Math.max(length - corner, length / 2);
      d += step
    ) {
      for (const inset of [offset, -offset]) {
        const a = u + (du * d - dy * inset) / length;
        const b = y + (dy * d + du * inset) / length;
        const point: Triple = plane === "zy" ? [depth, b, a] : [a, b, depth];
        expect(covers(bone, cubes, point), `edge ${i} at [${point}]`).toBe(
          inset > 0,
        );
      }
    }
  }
  expect(probed).toBeGreaterThan(0);
}

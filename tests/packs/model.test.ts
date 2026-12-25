import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { doorCommands } from "../../src/domain/vehicle/kinds/suv/entity";
import { SUV_PROFILE } from "../../src/domain/vehicle/kinds/suv/profile";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { seatIndex } from "../../src/domain/vehicle/seats";
import { turnedCorners } from "../support/geometry";

const doors = SUV_PROFILE.seats.positions.map((_, seat) => {
  const animation = doorCommands(seatIndex(seat)).find(
    (command) => command.type === "playAnimation",
  );
  if (!animation) throw new Error(`No door animation for seat ${seat}`);
  return animation.name;
});
type Vec3 = [number, number, number];

interface Cube {
  uv?: Record<string, { uv: [number, number] }>;
  origin: Vec3;
  size: Vec3;
  pivot?: Vec3;
  rotation?: Vec3;
}

interface Bone {
  name: string;
  parent?: string;
  pivot?: Vec3;
  cubes?: Cube[];
  locators?: Record<string, Vec3>;
}

const geo = JSON.parse(
  readFileSync(
    "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
    "utf8",
  ),
);
const geometry = geo["minecraft:geometry"][0];
const bones = new Map<string, Bone>(
  geometry.bones.map((b: Bone) => [b.name, b]),
);
const anims = JSON.parse(
  readFileSync("packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json", "utf8"),
).animations;

// How far the hover animation moves each folded wheel out (ADR 0218). The
// translations are generated from suv_plate_dims.py by suv_plate_anim.py, so the glow
// and arms must follow the generated animation.
const FOLD_OUT = Math.abs(
  anims["animation.yasu_ride.suv.wheels_folded"].bones.wheel_fl.position[0],
);

function pivot(name: string): Vec3 {
  const p = bones.get(name)?.pivot;
  if (!p) throw new Error(`${name} has no pivot`);
  return p;
}

describe("SUV model (ADR 0009)", () => {
  it("has the geometry identifier", () => {
    expect(geometry.description.identifier).toBe("geometry.yasu_ride.suv");
  });

  it("has all the conventional bones", () => {
    for (const name of [
      "root",
      "body",
      "wheel_fl",
      "wheel_fr",
      "wheel_rl",
      "wheel_rr",
      ...doors,
      "seat_0",
      "seat_1",
      "seat_2",
      "seat_3",
      "rear_glass",
      "windows_sealed",
      "prop_rl",
      "prop_rr",
    ]) {
      expect(bones.has(name), name).toBe(true);
    }
  });

  // The body is nearly symmetric front to back, so its extent cannot tell the
  // front from the rear; the named bones can.
  it("faces -z: front wheels, front doors and front seats sit at lower z than the rear ones", () => {
    for (const side of ["l", "r"]) {
      expect(pivot(`wheel_f${side}`)[2]).toBeLessThan(
        pivot(`wheel_r${side}`)[2],
      );
      expect(pivot(`door_f${side}`)[2]).toBeLessThan(pivot(`door_r${side}`)[2]);
    }
    expect(pivot("seat_0")[2]).toBeLessThan(pivot("seat_2")[2]);
    expect(pivot("seat_1")[2]).toBeLessThan(pivot("seat_3")[2]);
  });

  // SUV_PROFILE.seats.positions uses x = left, and so does the model once it faces -z.
  it("puts each seat, its door and the same-side wheels on the side SUV_PROFILE.seats.positions names", () => {
    for (const [i, seat] of SUV_PROFILE.seats.positions.entries()) {
      const side = Math.sign(seat.x);
      const door = doors[i] ?? "";
      const letter = door.at(-1);
      expect(Math.sign(pivot(`seat_${i}`)[0]), `seat_${i}`).toBe(side);
      expect(Math.sign(pivot(door)[0]), door).toBe(side);
      for (const w of [`wheel_f${letter}`, `wheel_r${letter}`])
        expect(Math.sign(pivot(w)[0]), w).toBe(side);
    }
  });

  it("has the exhaust locator on body", () => {
    expect(bones.get("body")?.locators?.exhaust).toHaveLength(3);
  });

  it("has an open/close animation for each door", () => {
    for (const d of doors)
      expect(anims[`animation.yasu_ride.suv.${d}`].bones[d]).toBeDefined();
  });

  // A positive y rotation turns +z toward +x, as seen in game: +70 on the right
  // doors (geometry x < 0, panel toward +z) swung them into the cabin.
  it("swings each door outward from the body", () => {
    for (const d of doors) {
      const keys = Object.values<Vec3>(
        anims[`animation.yasu_ride.suv.${d}`].bones[d].rotation,
      );
      const openY = keys.reduce(
        (a, k) => (Math.abs(k[1]) > Math.abs(a) ? k[1] : a),
        0,
      );
      const [hingeX, , hingeZ] = pivot(d);
      const cube = bones.get(d)?.cubes?.[0];
      if (!cube) throw new Error(`${d} has no cube`);
      const panelZ = cube.origin[2] + cube.size[2] / 2 - hingeZ;
      const swungX = panelZ * Math.sin((openY * Math.PI) / 180);
      expect(Math.sign(swungX), d).toBe(Math.sign(hingeX));
    }
  });

  // The folded wheels hang FOLD_OUT px out from their axles, and the glow
  // stays under them.
  it("has a glow bone with a hover locator under each folded wheel (ADR 0022)", () => {
    for (const w of ["fl", "fr", "rl", "rr"]) {
      const wheel = pivot(`wheel_${w}`);
      const glow = pivot(`glow_${w}`);
      expect(glow[0], `glow_${w} x`).toBe(
        wheel[0] + FOLD_OUT * Math.sign(wheel[0]),
      );
      expect(glow[2], `glow_${w} z`).toBe(wheel[2]);
      expect(bones.get(`glow_${w}`)?.locators).toEqual({
        [`hover_${w}`]: [glow[0], -0.38, glow[2]],
      });
    }
  });

  it("shares every animated pivot, parent and locator across the four passes", () => {
    const skeleton = (parts: Bone[]) =>
      parts.map(({ name, parent, pivot, locators }) => ({
        name,
        parent,
        pivot,
        locators,
      }));
    for (const pass of ["paint", "glass", "lit"]) {
      const layer = JSON.parse(
        readFileSync(
          `packs/yasu_ride_rp/models/entity/yasu_ride/suv_${pass}.geo.json`,
          "utf8",
        ),
      )["minecraft:geometry"][0];
      expect(skeleton(layer.bones)).toEqual(skeleton(geometry.bones));
    }
    for (const corner of ["fl", "fr", "rl", "rr"]) {
      for (const stem of ["arm", "glow", "wheel"])
        expect(bones.get(`${stem}_${corner}`)?.parent).toBe("root");
      if (corner.startsWith("r")) {
        expect(pivot(`prop_${corner}`)).toEqual(pivot(`wheel_${corner}`));
        for (const stem of ["prop", "sub_arm"])
          expect(bones.get(`${stem}_${corner}`)?.parent).toBe("root");
      }
    }
    for (const name of [
      "rear_glass",
      "windows_sealed",
      "headlights",
      "tail_lights",
      ...doors,
    ])
      expect(bones.get(name)?.parent).toBe("body");
  });

  it("encloses every exported corner in the bind-pose footprint", () => {
    for (const suffix of ["", "_paint", "_glass", "_lit"]) {
      const parts: Bone[] = JSON.parse(
        readFileSync(
          `packs/yasu_ride_rp/models/entity/yasu_ride/suv${suffix}.geo.json`,
          "utf8",
        ),
      )["minecraft:geometry"][0].bones;
      for (const part of parts)
        for (const cube of part.cubes ?? [])
          for (const [x, , z] of turnedCorners(part, cube))
            expect(Math.hypot(x, z) / 16, part.name).toBeLessThanOrEqual(
              SUV_SPEC.footprint,
            );
    }
  });
});

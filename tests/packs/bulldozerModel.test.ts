import { readdirSync, readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { BULLDOZER_SPEC } from "../../src/domain/vehicle/kinds/bulldozer/spec";
import { type Bone, turnedCorners } from "../support/geometry";
import { covers, expectSmoothOutline } from "../support/outline";
import { readRgbaPng } from "../support/png";
import { findCoplanarFaces } from "./coplanarFaces.support";
import { assertOneAxis } from "./oneAxis";

const RP = "packs/yasu_ride_rp";
type ModelCube = NonNullable<Bone["cubes"]>[number] & {
  uv: Record<string, { uv: [number, number]; uv_size: [number, number] }>;
};
type ModelBone = Omit<Bone, "cubes"> & {
  cubes?: ModelCube[];
  locators?: Record<string, number[]>;
};
const geometryText = () =>
  readFileSync(`${RP}/models/entity/yasu_ride/bulldozer.geo.json`, "utf8");
const geometry = () => JSON.parse(geometryText())["minecraft:geometry"][0];
const bones = (): ModelBone[] => geometry().bones;
const bone = (name: string): ModelBone => {
  const found = bones().find((b) => b.name === name);
  expect(found, name).toBeDefined();
  return found as ModelBone;
};
const hasSwatch = (cube: ModelCube, slot: number) =>
  Object.values(cube.uv).some((face) => face.uv[0] === slot);
const points = (b: Bone) => (b.cubes ?? []).flatMap((c) => turnedCorners(b, c));
const textureDir = `${RP}/textures/entity/yasu_ride`;
const clientTextures: Record<string, string> = JSON.parse(
  readFileSync(`${RP}/entity/yasu_ride/bulldozer.ce.json`, "utf8"),
)["minecraft:client_entity"].description.textures;
const texturePath = (paint: string) =>
  `${RP}/${clientTextures[paint === "khaki" ? "default" : paint]}.png`;
const texture = (paint = "khaki") => readRgbaPng(texturePath(paint));
const swatch = (paint: string, slot: number) => [
  ...texture(paint).pixels.subarray(slot * 4, slot * 4 + 4),
];

function expectedParent(name: string): string | undefined {
  switch (name) {
    case "root":
      return undefined;
    case "body":
      return "root";
    case "blade":
    case "blade_wide":
      return "blade_rig";
    case "lift_rod_r":
      return "lift_cylinder_r";
    case "lift_rod_l":
      return "lift_cylinder_l";
    case "door_glass":
      return "door_l";
    default:
      return "body";
  }
}

const GLASS_SLOT = 31;
const LENS_SLOTS = [14, 16];

function expectedAlpha(slot: number): number {
  if (slot === GLASS_SLOT) return 96;
  if (LENS_SLOTS.includes(slot)) return 0;
  return 255;
}

describe("bulldozer model (ADR 0009, 0136)", () => {
  it("has no yellow fender slice below CAB_SILL overlapping the dark band", () => {
    const body = bone("body");
    const fender = body.cubes?.filter(({ origin: [x, , z], size: [width] }) => {
      const innerEdge = Math.min(Math.abs(x), Math.abs(x + width));
      return Math.abs(innerEdge - 9.8) <= 0.05 && z >= 7.4;
    });
    expect(fender?.length).toBeGreaterThan(0);
    for (const sign of [-1, 1]) {
      const side = fender?.filter((cube) => Math.sign(cube.origin[0]) === sign);
      expect(
        side?.some(
          (cube) => Math.abs(cube.size[0] - 2.76) < 1e-6 && hasSwatch(cube, 0),
        ),
      ).toBe(true);
      expect(
        side?.some(
          (cube) => Math.abs(cube.size[0] - 6.8) < 1e-6 && hasSwatch(cube, 1),
        ),
      ).toBe(true);
    }
    const findings = findCoplanarFaces(
      { ...geometry(), bones: [bone("root"), { ...body, cubes: fender }] },
      texture(),
    );
    const conflicts = findings.filter(
      ({ a, b }) =>
        a.side === b.side && (a.side === "north" || a.side === "south"),
    );
    expect(conflicts.map(({ a, b }) => [a.cubeIndex, b.cubeIndex])).toEqual([]);
  });

  describe("smooth side covers (ADR 0148)", () => {
    // The cover clears the straight track runs and rounds into the 5 px tail radius.
    const sprocket = Array.from({ length: 14 }, (_, i) => {
      const angle = ((i * 5 - 15) * Math.PI) / 180;
      return [
        21.5 + 6.7 * Math.sin(angle),
        17.4 + 6.7 * Math.cos(angle),
      ] as const;
    });
    const tail = Array.from({ length: 19 }, (_, i) => {
      const angle = (i * Math.PI) / 36;
      return [32.1 + 5 * Math.sin(angle), 23.5 - 5 * Math.cos(angle)] as const;
    });
    const runs = [
      [
        [8, 20.063],
        [18, 23.308],
      ],
      sprocket,
      [
        [27, 21.229],
        [28.9, 18.656],
      ],
      tail,
    ] as const;

    const platesAtEdge = (body: ModelBone, edge: number, slot: number) =>
      (body.cubes ?? []).filter(
        (c) =>
          c.size[0] >= 5 &&
          Math.abs(
            Math.max(Math.abs(c.origin[0]), Math.abs(c.origin[0] + c.size[0])) -
              edge,
          ) < 1e-6 &&
          hasSwatch(c, slot),
      );

    const ribbons = [
      { layer: "lip", edge: 15.6, rise: 0, slot: 1 },
      { layer: "band", edge: 16.6, rise: 1, slot: 1 },
    ];

    it.each([
      ...ribbons,
      { layer: "outer skin", edge: 17.6, rise: 2, slot: 0 },
    ])("smooths the $layer on both sides", ({ edge, rise, slot }) => {
      const body = bone("body");
      const plates = platesAtEdge(body, edge, slot);
      for (const sign of [-1, 1]) {
        const x = sign * (edge - 0.1);
        for (const run of runs) {
          for (const [i, [z1, y1]] of run.entries()) {
            if (i === 0) continue;
            const previous = run[i - 1];
            if (!previous) throw Error("missing cover sample");
            const [z0, y0] = previous;
            expectSmoothOutline(
              body,
              plates,
              [
                [z0, y0 + rise],
                [z1, y1 + rise],
                [y1 > y0 ? z0 : z1, Math.max(y0, y1) + rise],
              ],
              "zy",
              x,
            );
          }
        }
      }
    });

    it.each(ribbons)(
      "closes the $layer at the curved rear and flush at the front on both sides",
      ({ edge, rise, slot }) => {
        const body = bone("body");
        const plates = platesAtEdge(body, edge, slot);
        for (const sign of [-1, 1]) {
          const x = sign * (edge - 0.1);
          for (const [z, y] of tail) {
            for (const height of [0.25, 0.5, 0.75]) {
              // Only probes on the vertical rear segment follow its recessed face.
              const probeZ = z > 37.06 && y + height >= 23.5 ? z - 0.04 : z;
              const point: [number, number, number] = [
                x,
                y + rise + height,
                probeZ,
              ];
              expect(covers(body, plates, point), `tail at [${point}]`).toBe(
                true,
              );
            }
          }
          for (const z of [7.4, 7.55, 7.7, 7.85]) {
            expect(covers(body, plates, [x, 20.37 + rise, z])).toBe(true);
          }
          expect(
            Math.min(...points({ ...body, cubes: plates }).map((p) => p[2])),
          ).toBeCloseTo(7.4, 3);
        }
      },
    );

    it("overlaps the dark recess with the lip on both sides", () => {
      const body = bone("body");
      const lip = (body.cubes ?? []).filter(
        (c) => Math.abs(c.size[0] - 5.8) < 1e-6 && hasSwatch(c, 1),
      );
      const recess = (body.cubes ?? []).filter(
        (c) => Math.abs(c.size[0] - 1.24) < 1e-6 && hasSwatch(c, 6),
      );
      expect(recess.some((c) => c.origin[0] > 0)).toBe(true);
      expect(recess.some((c) => c.origin[0] < 0)).toBe(true);
      for (const {
        origin: [x, y, z],
        size: [width, height, depth],
      } of recess) {
        for (const end of [0.02, depth - 0.02]) {
          const point: [number, number, number] = [
            x + width / 2,
            y + height - 0.03,
            z + end,
          ];
          expect(covers(body, lip, point), `recess at [${point}]`).toBe(true);
        }
      }
    });
  });

  it("checks the cab monitor's compound rotations (ADR 0167)", () => {
    const monitor = JSON.parse(
      readFileSync(
        `${RP}/models/entity/yasu_ride/bulldozer_monitor.geo.json`,
        "utf8",
      ),
    )["minecraft:geometry"][0];
    const assemblies = {};
    expect(() =>
      assertOneAxis(
        (monitor.bones as ModelBone[]).flatMap((bone) => bone.cubes ?? []),
        assemblies,
      ),
    ).not.toThrow();
  });

  it("uses a 32-by-1 geometry atlas", () => {
    expect(geometry().description.texture_width).toBe(32);
    expect(geometry().description.texture_height).toBe(1);
  });
  it("has exactly the bone contract, each bone parented to body except root, body, blade, blade_wide, the lift rods, and door_glass", () => {
    expect(
      bones()
        .map((b) => b.name)
        .sort(),
    ).toEqual(
      [
        "root",
        "body",
        "blade_rig",
        "blade",
        "blade_wide",
        "lift_cylinder_r",
        "lift_cylinder_l",
        "lift_rod_r",
        "lift_rod_l",
        "headlights",
        "beacon",
        "seat_0",
        "track_r_0",
        "track_r_1",
        "track_r_2",
        "track_l_0",
        "track_l_1",
        "track_l_2",
        "idler_front_r",
        "idler_rear_r",
        "sprocket_r",
        "idler_front_l",
        "idler_rear_l",
        "sprocket_l",
        "propeller",
        "door_l",
        "glass",
        "door_glass",
      ].sort(),
    );
    for (const b of bones()) {
      expect(b.parent).toBe(expectedParent(b.name));
      expect(b.rotation?.some((v) => v !== 0) ?? false).toBe(false);
    }
  });
  it("keeps the front at -z", () => {
    for (const side of ["r", "l"]) {
      expect(bone(`idler_front_${side}`).pivot?.[2]).toBeLessThan(
        bone(`sprocket_${side}`).pivot?.[2] as number,
      );
      expect(bone(`sprocket_${side}`).pivot?.[2]).toBeLessThan(
        bone(`idler_rear_${side}`).pivot?.[2] as number,
      );
    }
    expect(bone("blade").pivot?.[2]).toBeLessThan(0);
  });
  it("mirrors the left track phases and wheels from the right ones", () => {
    const normalized = (cubes: ModelCube[], mirror: boolean) =>
      cubes
        .map((c) => {
          const rounded = (values: number[] | undefined) =>
            values?.map((n) => Number(n.toFixed(3)) || 0);
          return JSON.stringify({
            origin: rounded(
              mirror
                ? [-(c.origin[0] + c.size[0]), c.origin[1], c.origin[2]]
                : c.origin,
            ),
            size: rounded(c.size),
            pivot: rounded(
              mirror && c.pivot
                ? [-c.pivot[0], c.pivot[1], c.pivot[2]]
                : c.pivot,
            ),
            rotation: rounded(
              mirror && c.rotation
                ? [c.rotation[0], -c.rotation[1], -c.rotation[2]]
                : c.rotation,
            ),
          });
        })
        .sort();
    for (const k of [0, 1, 2]) {
      const left = bone(`track_l_${k}`).cubes ?? [];
      const right = bone(`track_r_${k}`).cubes ?? [];
      expect(left).toHaveLength(87);
      expect(right).toHaveLength(87);
      expect(normalized(left, false)).toEqual(normalized(right, true));
    }
    for (const wheel of ["idler_front", "idler_rear", "sprocket"]) {
      const pivot = bone(`${wheel}_r`).pivot;
      if (!pivot) throw new Error(`Missing ${wheel}_r pivot`);
      expect(pivot[0]).toBeLessThan(0);
      expect(bone(`${wheel}_l`).pivot).toEqual([-pivot[0], pivot[1], pivot[2]]);
    }
  });
  it("hinges door_glass with door_l and puts the glass bones last", () => {
    expect(bone("door_glass").pivot).toEqual(bone("door_l").pivot);
    expect(
      bones()
        .slice(-2)
        .map((b) => b.name),
    ).toEqual(["glass", "door_glass"]);
    for (const b of bones())
      for (const c of b.cubes ?? []) {
        const slots = Object.values(c.uv).map((face) => face.uv[0]);
        if (slots.includes(GLASS_SLOT))
          expect(["glass", "door_glass"]).toContain(b.name);
        if (["glass", "door_glass"].includes(b.name))
          expect(slots.every((slot) => slot === GLASS_SLOT)).toBe(true);
      }
  });
  it("has a thruster locator on body", () => {
    expect(bone("body").locators?.thruster).toEqual([
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    ]);
  });
  it("seats the driver and lights from bones on body", () => {
    expect(bone("seat_0").pivot).toEqual([0, 28.6, 22.0]);
    expect(bone("headlights").parent).toBe("body");
    expect(bone("beacon").parent).toBe("body");
    expect(bone("headlights").cubes).toHaveLength(9);
    expect(bone("beacon").cubes).toHaveLength(1);
  });
  it("pins the blade front and the model reach that the profile is built from", () => {
    const front = Math.min(...points(bone("blade")).map((p) => p[2]));
    expect(front).toBeCloseTo(-38.4, 3);
    expect(
      Math.min(...points(bone("blade_wide")).map((p) => p[2])),
    ).toBeCloseTo(-38.4, 3);
    for (const b of bones().filter(
      (b) => b.name !== "blade" && b.name !== "blade_wide",
    ))
      for (const p of points(b)) expect(p[2]).toBeGreaterThanOrEqual(front);
    expect(
      Math.min(...points(bone("headlights")).map((p) => p[2])),
    ).toBeCloseTo(-14.8, 3);
    // blade_wide is model only: the footprint keeps the normal blade's reach (ADR 0180).
    const reach = Math.max(
      ...bones()
        .filter((b) => b.name !== "blade_wide")
        .flatMap(points)
        .map(([x, , z]) => Math.hypot(x, z) / 16),
    );
    expect(reach).toBeCloseTo(3.335, 3);
    expect(reach).toBeLessThanOrEqual(3.35);
  });
});

describe("bulldozer paints (ADR 0031, 0076)", () => {
  it("binds equally sized textures for every paint and stores yellow only once", () => {
    expect(
      readdirSync(textureDir)
        .filter(
          (f) =>
            /^bulldozer(?:_\w+)?\.png$/.test(f) &&
            f !== "bulldozer_monitor.png" &&
            !f.startsWith("bulldozer_lit"),
        )
        .sort(),
    ).toEqual(
      [
        "bulldozer.png",
        ...PAINTS.slice(1)
          .filter((p) => p !== "yellow")
          .map((p) => `bulldozer_${p}.png`),
      ].sort(),
    );
    for (const paint of PAINTS) {
      expect(texture(paint).width).toBe(32);
      expect(texture(paint).height).toBe(1);
    }
  });
  it("shows the approved yellow at variant 0 and in the yellow paint only", () => {
    expect([0, 1, 2, 3].map((slot) => swatch("khaki", slot))).toEqual([
      [236, 178, 22, 255],
      [204, 150, 14, 255],
      [168, 120, 10, 255],
      [246, 204, 70, 255],
    ]);
    expect(texture("yellow").pixels).toEqual(texture().pixels);
    expect(readFileSync(texturePath("yellow"))).toEqual(
      readFileSync(texturePath("khaki")),
    );
    for (const paint of PAINTS.slice(1).filter((p) => p !== "yellow"))
      expect(texture(paint).pixels).not.toEqual(texture().pixels);
  });
  it("changes only the yellow, yellow_dark, louver, and yellow_light swatches", () => {
    for (const paint of PAINTS)
      expect(texture(paint).pixels.subarray(16)).toEqual(
        texture().pixels.subarray(16),
      );
  });
  it("derives the dark, louver, and light shades from the paint's base", () => {
    expect([0, 1, 2, 3].map((slot) => swatch("red", slot))).toEqual([
      [128, 22, 26, 255],
      [110, 19, 22, 255],
      [91, 16, 18, 255],
      [160, 80, 83, 255],
    ]);
  });
  it("keeps glass see-through, lens and amber at alpha 0, and every other swatch opaque in every paint", () => {
    for (const paint of PAINTS)
      for (let slot = 0; slot < 32; slot++)
        expect(swatch(paint, slot)[3]).toBe(expectedAlpha(slot));
  });
});

describe("bulldozer item icon", () => {
  it("generates a 16 by 16 RGBA item icon on transparency, in the default yellow", () => {
    const { width, height, pixels } = readRgbaPng(
      `${RP}/textures/items/yasu_ride/bulldozer_item.png`,
    );
    expect([width, height]).toEqual([16, 16]);
    expect(pixels.subarray(0, 64)).toEqual(Buffer.alloc(64));
    const colors = Array.from({ length: 256 }, (_, i) => [
      ...pixels.subarray(i * 4, i * 4 + 4),
    ]);
    expect(colors).toContainEqual([236, 178, 22, 255]);
    for (const color of colors)
      if ((color[3] ?? 0) > 0) expect(color[3]).toBe(255);
  });
});

describe("bulldozer blade rig (ADR 0138)", () => {
  type Point = [number, number, number];
  const lowest = (ps: Point[], axis: number) =>
    Math.min(...ps.map((p) => p[axis] ?? Number.NaN));
  const highest = (ps: Point[], axis: number) =>
    Math.max(...ps.map((p) => p[axis] ?? Number.NaN));
  const capture = (pattern: RegExp, text: string, what: string) => {
    const match = pattern.exec(text);
    if (!match) throw new Error(`Invalid ${what}: ${text}`);
    return match.slice(1).map(Number);
  };
  const drive = JSON.parse(
    readFileSync(`${RP}/animations/yasu_ride/bulldozer.anim.json`, "utf8"),
  ).animations["animation.yasu_ride.bulldozer.drive"].bones;
  const position = /^query\.property\('yasu_ride:blade'\) \* (\d+(?:\.\d+)?)$/;
  const swing = /^-query\.property\('yasu_ride:blade'\) \* (\d+(?:\.\d+)?)$/;
  const rodScale =
    /^1 - query\.property\('yasu_ride:blade'\) \* (\d+(?:\.\d+)?) \/ (\d+(?:\.\d+)?)$/;
  const [ky = Number.NaN] = capture(position, drive.blade_rig.position[1], "y");
  const [kz = Number.NaN] = capture(position, drive.blade_rig.position[2], "z");
  const raised = (rest: Point[], blade: number): Point[] =>
    rest.map(([x, y, z]) => [x, y + ky * blade, z + kz * blade]);
  // The rod's front end on its axis at rest, and where the drive animation puts it: the rod
  // scales along z about its pivot, then the cylinder turns about its rear pin, as the game
  // composes a child bone inside its parent. The geometry is read once per side, because the
  // property test below calls rodEnd.at hundreds of times.
  const rodEnd = (side: string) => {
    const [turn = Number.NaN] = capture(
      swing,
      drive[`lift_cylinder_${side}`].rotation[0],
      `lift_cylinder_${side} rotation`,
    );
    const [shorten = Number.NaN, length = Number.NaN] = capture(
      rodScale,
      drive[`lift_rod_${side}`].scale[2],
      `lift_rod_${side} scale`,
    );
    const rodBone = bone(`lift_rod_${side}`);
    const rod = points(rodBone);
    const mid = (axis: number) => (lowest(rod, axis) + highest(rod, axis)) / 2;
    const rest: Point = [mid(0), mid(1), lowest(rod, 2)];
    const pz = rodBone.pivot?.[2] ?? Number.NaN;
    const pin = bone(`lift_cylinder_${side}`).pivot;
    const at = (blade: number): Point => {
      const [x, y, z] = rest;
      const scaled: Point = [
        x,
        y,
        pz + (z - pz) * (1 - (blade * shorten) / length),
      ];
      const [end] = turnedCorners(
        { name: "end", pivot: pin, rotation: [-turn * blade, 0, 0] },
        { origin: scaled, size: [0, 0, 0] },
      );
      return end as Point;
    };
    return { rest, at };
  };
  it("drives blade_rig 3 px up and 3 px rearward at blade = 1, as the generator says", () => {
    expect(drive.blade_rig.position[0]).toBe(0);
    expect([ky, kz]).toEqual([3, 3]);
    const generator = readFileSync("tools/bulldozer_push_frame.py", "utf8");
    const constant = (name: string) =>
      capture(
        new RegExp(`^${name} = (\\d+(?:\\.\\d+)?)$`, "m"),
        generator,
        name,
      );
    expect(constant("BLADE_RAISE")).toEqual([ky]);
    expect(constant("ROD_RETRACT")).toEqual([kz]);
    for (const side of ["r", "l"]) {
      expect(drive[`lift_cylinder_${side}`].rotation.slice(1)).toEqual([0, 0]);
      const scale = drive[`lift_rod_${side}`].scale;
      expect(scale.slice(0, 2)).toEqual([1, 1]);
      const [, length] = capture(rodScale, scale[2], "rod scale");
      const rest = points(bone(`lift_rod_${side}`));
      expect(highest(rest, 2) - lowest(rest, 2)).toBeCloseTo(length ?? 0, 6);
    }
  });
  it("raises the cutting edge 3 px and pulls the blade 3 px rearward at blade = 1", () => {
    const lifted = raised(
      [...points(bone("blade_rig")), ...points(bone("blade"))],
      1,
    );
    const bottom = lowest(lifted, 1);
    expect(bottom).toBeCloseTo(3, 3);
    const trackBottom = lowest(points(bone("track_r_0")), 1);
    expect(trackBottom).toBeCloseTo(-0.425, 3);
    expect(bottom - trackBottom).toBeCloseTo(3.425, 3);
    expect(lowest(points(bone("blade")), 2)).toBeCloseTo(-38.4, 3);
    expect(lowest(raised(points(bone("blade")), 1), 2)).toBeCloseTo(-35.4, 3);
    expect(lowest(raised(points(bone("blade_wide")), 1), 2)).toBeCloseTo(
      -35.4,
      3,
    );
  });
  it("keeps each rod's end on its gusset top while the blade moves", () => {
    const ends = ["r", "l"].map(rodEnd);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (blade) => {
        for (const { rest, at } of ends) {
          const [target] = raised([rest], blade);
          const end = at(blade);
          // Swing and shortening are linear in the property, so between the end poses the end
          // drifts off the arc by a fraction of a pixel.
          for (const axis of [0, 1, 2])
            expect(
              Math.abs((end[axis] ?? 0) - (target?.[axis] ?? 0)),
            ).toBeLessThan(0.3);
        }
      }),
    );
    for (const { rest, at } of ends) {
      const [target] = raised([rest], 1);
      const end = at(1);
      for (const axis of [0, 1, 2])
        expect(end[axis]).toBeCloseTo(target?.[axis] ?? Number.NaN, 1);
    }
  });
  describe("seats each lift support on its push arm (ADR 0151)", () => {
    // tools/bulldozer_push_frame.py's arm_top_y(): the arm runs between these (z, y) centerline
    // points, 4.2 px thick across its slope.
    const [frontZ, frontY, rearZ, rearY] = [-22.9, 8, 2, 12];
    const slope = Math.atan2(rearY - frontY, rearZ - frontZ);
    const armTop = (z: number) =>
      frontY +
      ((rearY - frontY) * (z - frontZ)) / (rearZ - frontZ) +
      2.1 / Math.cos(slope);
    const [spanFront, spanRear] = [-18.133, -10.952];
    const rig = bone("blade_rig");
    const arms = (rig.cubes ?? []).filter((c) => c.size[1] === 4.2);
    const yellow = arms[0]?.uv.north?.uv[0];
    const yellowWithoutArms = (rig.cubes ?? []).filter(
      (c) =>
        c.size[1] !== 4.2 &&
        Object.values(c.uv).some((face) => face.uv[0] === yellow),
    );
    const supportCubes = yellowWithoutArms.filter((c) => {
      const ps = turnedCorners(rig, c);
      const ax = ps.map((p) => Math.abs(p[0]));
      return (
        lowest(ps, 2) > spanFront - 0.01 &&
        highest(ps, 2) < spanRear + 0.01 &&
        Math.min(...ax) > 7 &&
        Math.max(...ax) < 10
      );
    });
    const supports = supportCubes.map((c) => turnedCorners(rig, c));
    it.each([-9.7, -7.3, 7.3, 9.7])(
      "has straight lift support slopes at x = %s",
      (x) => {
        expectSmoothOutline(
          rig,
          yellowWithoutArms,
          [
            [spanFront, 12.64],
            [spanRear, 12.64],
            [-13.9, 22.2],
          ],
          "zy",
          x,
        );
      },
    );
    it.each([-9.7, -7.3, 7.3, 9.7])(
      "fills the support triangle at x = %s",
      (x) => {
        for (const [z, y] of [
          [-14, 15],
          [-16, 13.5],
          [-12.5, 13.5],
          [-14, 19],
        ] as const)
          expect(covers(rig, supportCubes, [x, y, z]), `y=${y}, z=${z}`).toBe(
            true,
          );
      },
    );
    it.each([-1, 1])(
      "joins the foot to both clipped corners on side %s",
      (side) => {
        for (const x of [7.15, 7.55, 8.5, 9.45, 9.85]) {
          for (const z of [-18.1, -18, -11.05, -10.99]) {
            const top = Math.min(
              12.9,
              12.64 + ((22.2 - 12.64) * (z - spanFront)) / (-13.9 - spanFront),
              12.64 + ((22.2 - 12.64) * (spanRear - z)) / (spanRear + 13.9),
            );
            const bottom = x >= 7.5 && x <= 9.5 ? 12.6 : 12.64;
            for (let y = bottom; y < top - 0.005; y += 0.01)
              expect(
                covers(rig, supportCubes, [side * x, y, z]),
                `x=${x}, y=${y}, z=${z}`,
              ).toBe(true);
          }
        }
      },
    );
    it.each([-1, 1])(
      "joins adjacent support and foot strips on side %s",
      (side) => {
        for (const [width, axis] of [
          [2.8, 1],
          [2, 2],
        ] as const) {
          const strips = supportCubes
            .filter(
              (c) =>
                !c.rotation &&
                Math.sign(c.origin[0]) === side &&
                c.size[0] === width,
            )
            .sort((a, b) => a.origin[axis] - b.origin[axis]);
          expect(strips.length).toBeGreaterThan(1);
          for (const [i, strip] of strips.entries()) {
            const next = strips[i + 1];
            if (next)
              expect(strip.origin[axis] + strip.size[axis]).toBeCloseTo(
                next.origin[axis],
                9,
              );
          }
        }
      },
    );
    it("finds both arms and their supports", () => {
      expect(arms).toHaveLength(2);
      expect(supports.length).toBeGreaterThan(0);
    });
    it("keeps every support cube above the arm's top", () => {
      for (const ps of supports)
        for (const [, y, z] of ps)
          expect(y).toBeGreaterThanOrEqual(armTop(z) - 0.001);
    });
    it("leaves at most 0.1 px open above each push arm", () => {
      const check = (z: number) => {
        for (const x of [-9.45, -8.5, -7.55, 7.55, 8.5, 9.45])
          expect(
            covers(rig, supportCubes, [x, armTop(z) + 0.1, z]),
            `x=${x}, z=${z}`,
          ).toBe(true);
      };
      check(spanFront);
      check(spanRear);
      fc.assert(
        fc.property(
          fc.double({ min: spanFront, max: spanRear, noNaN: true }),
          check,
        ),
      );
    });
  });
  const near = (actual: number[], expected: number[]) =>
    actual.every(
      (v, axis) => Math.abs(v - (expected[axis] ?? Number.NaN)) < 0.0001,
    );
  const expectCube = (
    b: ModelBone,
    slot: number,
    min: number[],
    max: number[],
  ) => {
    const matches = (b.cubes ?? []).filter(
      (c) =>
        Object.values(c.uv).every((face) => face.uv[0] === slot) &&
        near(c.origin, min) &&
        near(
          c.origin.map((v, axis) => v + (c.size[axis] ?? 0)),
          max,
        ),
    );
    expect(matches).toHaveLength(1);
  };
  it("keeps the lowered rest pose: pivots, rods, and cube counts", () => {
    expect(bone("blade_rig").pivot).toEqual([0, 12, 2]);
    expect(bone("blade").pivot).toEqual([0, 0, -37.8]);
    expect(bone("blade_wide").pivot).toEqual(bone("blade").pivot);
    for (const [side, x] of [
      ["r", -8.5],
      ["l", 8.5],
    ] as const) {
      expect(bone(`lift_cylinder_${side}`).pivot).toEqual([x, 21.4, 6.8]);
      const rod = bone(`lift_rod_${side}`);
      expect(rod.pivot).toEqual([x, 21.4, -6]);
      expect(rod.cubes).toHaveLength(1);
      expectCube(rod, 12, [x - 0.5, 20.8, -13], [x + 0.5, 22, -6]);
    }
    expect(bone("blade_rig").cubes?.length).toBeLessThanOrEqual(180);
    expect(bone("blade").cubes?.length).toBeLessThanOrEqual(134);
    expect(bone("blade_wide").cubes?.length).toBeLessThanOrEqual(181);
    expect(bones().flatMap((b) => b.cubes ?? []).length).toBeLessThanOrEqual(
      3670,
    );
    expect(Math.min(...points(bone("blade")).map((p) => p[1]))).toBeCloseTo(
      0,
      3,
    );
  });
  it("pins each lift-cylinder barrel to a mount on body at the cab front", () => {
    for (const [side, x] of [
      ["r", -8.5],
      ["l", 8.5],
    ] as const) {
      expectCube(
        bone(`lift_cylinder_${side}`),
        4,
        [x - 1.2, 19.9, -6],
        [x + 1.2, 22.9, 7.4],
      );
      expectCube(bone("body"), 4, [x - 1.1, 22.9, 5.8], [x + 1.1, 24.5, 7.4]);
    }
  });
});

describe("bulldozer wide blade (ADR 0180)", () => {
  const cubesOf = (name: string) => bone(name).cubes ?? [];
  const xs = (name: string) => points(bone(name)).map((p) => p[0] as number);
  const isBolt = (c: ModelCube) =>
    Math.abs(c.size[0] - 0.5) < 1e-6 &&
    Math.abs(c.size[1] - 0.5) < 1e-6 &&
    Math.abs(c.size[2] - 0.1) < 1e-6;
  const gaps = (name: string) => {
    const centres = cubesOf(name)
      .filter(isBolt)
      .map((c) => c.origin[0] + c.size[0] / 2)
      .sort((a, b) => a - b);
    return centres.slice(1).map((x, i) => x - (centres[i] as number));
  };
  const key = (c: ModelCube) =>
    JSON.stringify([c.origin, c.size].map((v) => v.map((n) => +n.toFixed(4))));
  const narrowSizes = (name: string) =>
    new Set(
      cubesOf(name)
        .filter((c) => c.size[0] < 1)
        .map((c) => c.size.map((n) => +n.toFixed(4)).join(",")),
    );
  it("spans twice the normal blade on x", () => {
    const span = (name: string) =>
      Math.max(...xs(name)) - Math.min(...xs(name));
    expect(Math.abs(span("blade_wide") - 2 * span("blade"))).toBeLessThan(0.01);
  });
  it("keeps the fittings at their size", () => {
    expect(narrowSizes("blade_wide")).toEqual(narrowSizes("blade"));
  });
  it("keeps the bolts at about the same pitch", () => {
    expect(cubesOf("blade_wide").filter(isBolt).length).toBeGreaterThan(
      cubesOf("blade").filter(isBolt).length,
    );
    const normal = gaps("blade");
    for (const gap of gaps("blade_wide")) {
      expect(gap).toBeGreaterThanOrEqual(Math.min(...normal) - 1e-6);
      expect(gap).toBeLessThanOrEqual(Math.max(...normal) + 1e-6);
    }
  });
  it("keeps the centre bracket and the spill guard as they are", () => {
    const bracket = (name: string) =>
      cubesOf(name)
        .filter(
          (c) =>
            Math.abs(c.size[0] - 6) < 1e-6 &&
            Math.abs(c.size[1] - 9) < 1e-6 &&
            Math.abs(c.size[2] - 2.4) < 1e-6,
        )
        .map(key);
    expect(bracket("blade")).toHaveLength(1);
    expect(bracket("blade_wide")).toEqual(bracket("blade"));
    const guard = (name: string) =>
      cubesOf(name)
        .filter((c) => c.origin[1] + c.size[1] > 19.3 + 1e-6)
        .map(key)
        .sort();
    expect(guard("blade")).toHaveLength(4);
    expect(guard("blade_wide")).toEqual(guard("blade"));
  });
});

it("keeps the exit beside the positive-x left door in the Bedrock frame", () => {
  const door = bone("door_l");
  const exit = BULLDOZER_SPEC.doorExit;
  expect(door.pivot?.[0]).toBeGreaterThan(0);
  expect(Math.sign(exit.x)).toBe(Math.sign(door.pivot?.[0] ?? 0));
  const cubes = door.cubes ?? [];
  expect(cubes.length).toBeGreaterThan(0);
  for (const cube of cubes) expect(cube.origin[0]).toBeGreaterThan(0);
  const zs = cubes.flatMap((cube) => [
    cube.origin[2],
    cube.origin[2] + cube.size[2],
  ]);
  expect(exit.z).toBeGreaterThanOrEqual(-Math.max(...zs) / 16);
  expect(exit.z).toBeLessThanOrEqual(-Math.min(...zs) / 16);
});

describe("bulldozer step mesh (ADR 0146)", () => {
  // The PALETTE order in tools/bulldozer_kit.py puts yellow in slot 0 and hole in slot 18.
  const YELLOW_SLOT = 0;
  const HOLE_SLOT = 18;
  const mesh = () =>
    (bone("body").cubes ?? []).filter((c) => {
      const centerX = Math.abs(c.origin[0] + c.size[0] / 2);
      return (
        centerX >= 12.8 &&
        centerX <= 17.3 &&
        c.origin[1] >= 24.5 &&
        c.origin[2] >= 7.4 &&
        c.origin[2] + c.size[2] <= 13.0001
      );
    });
  it("keeps both dark-backed yellow steps inside the deck and below the door", () => {
    const cubes = mesh();
    expect(cubes.length).toBeGreaterThan(10);
    for (const c of cubes) {
      for (const face of Object.values(c.uv))
        expect([YELLOW_SLOT, HOLE_SLOT]).toContain(face.uv[0]);
      expect(c.origin[1] + c.size[1]).toBeLessThanOrEqual(24.7501);
      for (const x of [c.origin[0], c.origin[0] + c.size[0]]) {
        expect(Math.abs(x)).toBeGreaterThanOrEqual(12.7999);
        expect(Math.abs(x)).toBeLessThanOrEqual(17.3001);
        expect(Math.abs(x)).toBeLessThan(17.6);
      }
    }
    const right = cubes.filter((c) => c.origin[0] < 0);
    const left = cubes.filter((c) => c.origin[0] > 0);
    expect(left).toHaveLength(right.length);
    for (const [axis, low, high] of [
      [0, 12.8, 17.3],
      [1, 24.5, 24.75],
      [2, 7.4, 13],
    ] as const) {
      expect(Math.min(...left.map((c) => c.origin[axis]))).toBeCloseTo(low, 4);
      expect(
        Math.max(...left.map((c) => c.origin[axis] + c.size[axis])),
      ).toBeCloseTo(high, 4);
    }
    for (const c of right) {
      expect(
        left.some(
          (other) =>
            Math.abs(other.origin[0] + c.origin[0] + c.size[0]) < 0.0001 &&
            other.origin[1] === c.origin[1] &&
            other.origin[2] === c.origin[2] &&
            JSON.stringify(other.size) === JSON.stringify(c.size) &&
            JSON.stringify(other.uv) === JSON.stringify(c.uv),
        ),
      ).toBe(true);
    }
    expect(right.filter((c) => c.uv.up?.uv[0] === HOLE_SLOT)).toHaveLength(1);
  });
  it("centers the bars so the edge cells match", () => {
    for (const [y, axis, lo, hi] of [
      [24.55, 0, 13.3, 16.8],
      [24.65, 2, 7.9, 12.5],
    ] as const) {
      const bars = mesh()
        .filter((c) => c.origin[0] > 0 && Math.abs(c.origin[1] - y) < 0.0001)
        .sort((a, b) => a.origin[axis] - b.origin[axis]);
      const first = (bars[0]?.origin[axis] ?? 0) - lo;
      const last = hi - ((bars.at(-1)?.origin[axis] ?? 0) + 0.4);
      expect(Math.abs(first - last)).toBeLessThan(0.05);
    }
  });
  it("leaves open cells between several bars in each crossed layer", () => {
    for (const [y, axis] of [
      [24.55, 0],
      [24.65, 2],
    ] as const) {
      const bars = mesh()
        .filter((c) => c.origin[0] > 0 && Math.abs(c.origin[1] - y) < 0.0001)
        .sort((a, b) => a.origin[axis] - b.origin[axis]);
      expect(bars.length).toBeGreaterThanOrEqual(3);
      for (const [i, c] of bars.entries()) {
        expect(c.size[axis]).toBeCloseTo(0.4, 4);
        expect(c.size[1]).toBeCloseTo(0.1, 4);
        expect(c.uv.up?.uv[0]).toBe(YELLOW_SLOT);
        const next = bars[i + 1];
        if (next)
          expect(
            next.origin[axis] - c.origin[axis] - c.size[axis],
          ).toBeGreaterThanOrEqual(0.3999);
      }
    }
  });
});

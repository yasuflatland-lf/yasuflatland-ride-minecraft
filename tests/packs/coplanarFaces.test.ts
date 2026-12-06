import { existsSync, globSync, readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { geometryLabel, readAttachables } from "../support/attachables";
import { type ModelFace, modelFaces, overlapArea } from "../support/modelFaces";
import { readRgbaPng } from "../support/png";
import {
  EQUIPPED_GEOMETRY_PAIRS,
  GEOMETRY_TEXTURES,
  MIN_OVERLAP_AREA,
} from "./coplanarFaces.config";
import { findCoplanarFaces, type Geometry } from "./coplanarFaces.support";

interface Baseline {
  pairs: number;
  cleanBones?: string[];
}

const packs = ["packs/yasu_ride_rp", "packs/yasu_ride_test_rp"];
const models = packs.flatMap((pack) => {
  const attachables = readAttachables(pack);
  return globSync(`${pack}/**/*.geo.json`)
    .sort()
    .flatMap((file) => {
      const data = JSON.parse(readFileSync(file, "utf8")) as {
        "minecraft:geometry": Geometry[];
      };
      return data["minecraft:geometry"].map((geometry) => ({
        pack,
        geometry,
        label: geometryLabel(attachables, geometry.description.identifier),
      }));
    });
});

beforeAll(() => {
  const missing = models
    .filter(
      ({ geometry }) =>
        !GEOMETRY_TEXTURES[geometry.description.identifier] &&
        modelFaces(geometry).length > 0,
    )
    .map(({ label }) => label);
  expect(
    missing,
    "Geometries with faces need a GEOMETRY_TEXTURES entry",
  ).toEqual([]);
});

const textures = new Map<string, ReturnType<typeof readRgbaPng>>();
function textureFor(pack: string, path: string) {
  const file = `${pack}/${path}.png`;
  const cached = textures.get(file);
  if (cached) return cached;
  const texture = readRgbaPng(file);
  textures.set(file, texture);
  return texture;
}

const faceLabel = ({ bone, cubeIndex, side }: ModelFace) =>
  `${bone}[${cubeIndex}].${side}`;

it.each(EQUIPPED_GEOMETRY_PAIRS)(
  "%s and %s have no coplanar outfit faces",
  (first, second) => {
    const equippedFaces = (id: string) => {
      const model = models.find(
        ({ geometry }) => geometry.description.identifier === id,
      );
      if (!model) throw new Error(`Missing equipped geometry ${id}`);
      return modelFaces(model.geometry);
    };
    const otherFaces = equippedFaces(second);
    const conflicts = equippedFaces(first).flatMap((a) =>
      otherFaces
        .filter((b) => overlapArea(a, b) > MIN_OVERLAP_AREA)
        .map((b) => `${faceLabel(a)} / ${faceLabel(b)}`),
    );
    expect(conflicts).toEqual([]);
  },
);

for (const { pack, geometry, label } of models) {
  const { identifier } = geometry.description;
  it(`${identifier} matches its visible coplanar face baseline`, () => {
    const name = identifier.replace(/^geometry\./, "");
    const file = `tests/packs/fixtures/coplanar/${name}.json`;
    const baseline: Baseline = existsSync(file)
      ? JSON.parse(readFileSync(file, "utf8"))
      : { pairs: 0 };
    if (name === "yasu_ride.bulldozer") {
      expect(baseline.cleanBones).toEqual(
        expect.arrayContaining(["blade", "blade_wide"]),
      );
    }
    const texture = GEOMETRY_TEXTURES[identifier];
    const findings = texture
      ? findCoplanarFaces(geometry, textureFor(pack, texture))
      : [];
    const largest = findings
      .sort((a, b) => b.area - a.area)
      .slice(0, 5)
      .map(
        ({ a, b, area }) =>
          `  ${faceLabel(a)} / ${faceLabel(b)} (area ${area.toFixed(6)})`,
      );
    expect(
      findings.length,
      [
        `${label}: baseline ${name}.json = ${JSON.stringify({ pairs: findings.length })}`,
        ...largest,
      ].join("\n"),
    ).toBe(baseline.pairs);

    const cleanBones = new Set(baseline.cleanBones);
    const conflicts = findings
      .filter(({ a, b }) => cleanBones.has(a.bone) || cleanBones.has(b.bone))
      .map(
        ({ a, b, area }) =>
          `${faceLabel(a)} / ${faceLabel(b)} (area ${area.toFixed(6)})`,
      );
    expect(conflicts, "These findings involve bones declared clean").toEqual(
      [],
    );
  });
}

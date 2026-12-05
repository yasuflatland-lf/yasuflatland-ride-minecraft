import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readAttachables } from "./attachables";

it("reads only attachables, normalizes optional bindings and extracts conditional controller names", ({
  onTestFinished,
}) => {
  const pack = mkdtempSync(join(tmpdir(), "attachables-"));
  onTestFinished(() => rmSync(pack, { recursive: true, force: true }));
  expect(readAttachables(pack)).toEqual([]);
  const dir = join(pack, "attachables", "sample");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "ignored.json"), "{}");
  const write = (name: string, description: object) =>
    writeFileSync(
      join(dir, `${name}.attachable.json`),
      JSON.stringify({ "minecraft:attachable": { description } }),
    );
  write("a", { identifier: "sample:a" });
  const bindings = {
    geometry: { default: "geometry.sample.b" },
    textures: { default: "textures/entity/sample/b" },
    materials: { default: "armor" },
    animations: { offset: "animation.armor.helmet.offset" },
  };
  write("b", {
    ...bindings,
    identifier: "sample:b",
    item: { "sample:b": "1" },
    render_controllers: [
      "controller.render.default",
      { "controller.render.armor": "q.is_enchanted" },
    ],
  });
  const empty = {
    items: {},
    geometry: {},
    textures: {},
    materials: {},
    animations: {},
    renderControllers: [],
  };
  expect(readAttachables(pack)).toEqual([
    {
      ...empty,
      path: "attachables/sample/a.attachable.json",
      identifier: "sample:a",
    },
    {
      ...bindings,
      path: "attachables/sample/b.attachable.json",
      identifier: "sample:b",
      items: { "sample:b": "1" },
      renderControllers: [
        "controller.render.default",
        "controller.render.armor",
      ],
    },
  ]);
});

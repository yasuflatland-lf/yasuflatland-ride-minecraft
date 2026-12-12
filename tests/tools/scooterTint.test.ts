import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("maps every saved scooter paint to its Bedrock dye index", async () => {
  const dyes: [string, string, number][] = JSON.parse(
    await python.run(`import json, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
dye = load_tool("dye_palette").dye
paints = load_tool("scooter_textures").PAINT_DYES
print(json.dumps([(paint, name, dye(name).index) for paint, name in paints.items()]))`),
  );
  const groups = JSON.parse(
    readFileSync(
      "packs/yasu_ride_bp/entities/yasu_ride/scooter.se.json",
      "utf8",
    ),
  )["minecraft:entity"].component_groups;
  expect(dyes.map(([paint]) => paint)).toEqual(PAINTS);
  for (const [paint, name, index] of dyes) {
    expect(name).toBe(paint === "khaki" ? "white" : paint);
    expect(groups[`yasu_ride:paint_${paint}`]["minecraft:color"]).toEqual({
      value: index,
    });
  }
});

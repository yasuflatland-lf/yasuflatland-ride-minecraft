import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it.each([
  "gen_suv_plate",
  "gen_sportsboat",
  "gen_camper",
  "gen_bulldozer",
  "gen_toolbox_icon",
  "gen_scooter",
])("imports %s without arguments or outputs", async (name) => {
  const stdout = await python.run(
    `import sys
from unittest.mock import patch
from tool_loader import load_tool
with patch.object(sys, "argv", ["x"]), patch.object(
    load_tool("texture_io").Outputs, "__init__", side_effect=AssertionError("created Outputs")
):
    generator = load_tool(sys.stdin.read())
    assert callable(generator.main)`,
    name,
  );
  expect(stdout).toBe("");
});

import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("rejects a misspelled bulldozer bone even when other areas supply the correct bone", async () => {
  await expect(
    python.run(`from unittest.mock import patch
from tool_loader import load_tool

hood = load_tool("bulldozer_hood")
cubes = hood.build()
cubes["bodyy"] = cubes.pop("body")
with patch.object(hood, "build", return_value=cubes):
    load_tool("gen_bulldozer").build()
`),
  ).rejects.toThrow("ValueError: Unknown bulldozer bone: bodyy");
});

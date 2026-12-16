import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it("rejects a misspelled bulldozer bone even when other areas supply the correct bone", () => {
  const script = `
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool

hood = load_tool("bulldozer_hood")
cubes = hood.build()
cubes["bodyy"] = cubes.pop("body")
hood.build = lambda: cubes
load_tool("gen_bulldozer")
`;
  const result = spawnSync(
    "python3",
    ["-I", "-c", script, "packs/yasu_ride_rp", "--check"],
    { encoding: "utf8" },
  );
  expect(result.stderr).toContain("ValueError: Unknown bulldozer bone: bodyy");
  expect(result.status).toBe(1);
});

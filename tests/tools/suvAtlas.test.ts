import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

// The loader caches modules per process; clear it so each script sees fresh modules, as it did in its own process.
const run = (script: string) =>
  python.run(
    [
      "import sys, json",
      "sys.path.insert(0, 'tools')",
      "from tool_loader import load_tool",
      "load_tool.cache_clear()",
      script,
    ].join("\n"),
  );

it("preserves the SUV swatch slots and UVs", async () => {
  await run(`a = load_tool('suv_atlas')
p = load_tool('suv_palette')
assert (a.ATLAS.width, a.ATLAS.height) == (512, 256)
assert a.ATLAS.width <= 512 and a.ATLAS.height <= 512
original = ['body', 'trim', 'grille', 'tire', 'rim', 'seat', 'seat_pleat', 'light', 'tail', 'glass', 'gauge', 'amber', 'leather', 'spoke', 'glow', 'rear_glass', 'prop', 'prop_hub', 'arm', 'hardtop', 'hardtop_rib']
assert p.NAMES == original + ['resin', 'chrome', 'vent']
assert p.PALETTE['resin'] == (24, 24, 24) and p.PALETTE['chrome'] == (200, 202, 205)
assert p.LIT_SLOTS == (7,)
for i, name in enumerate(original):
    assert a.ATLAS.face(name) == {'uv': [i * 4 + 1, 1], 'uv_size': [2, 2]}
for paint in p.BODY_PAINTS:
    assert load_tool('suv_texture').paint_pixel(paint)(511, 255) == (0, 0, 0, 255)`);
});

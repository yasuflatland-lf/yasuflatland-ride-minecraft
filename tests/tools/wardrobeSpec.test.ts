import { readFileSync } from "node:fs";
import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("defines the four netherite armor slots and their player layers", async () => {
  const slots = await python.run(`
import json, sys
from dataclasses import asdict
sys.path.insert(0, 'tools')
from wardrobe_spec import SLOTS
print(json.dumps([asdict(slot) for slot in SLOTS.values()]))
`);
  expect(JSON.parse(slots)).toEqual([
    {
      name: "head",
      color_slot_index: 0,
      wearable_slot: "slot.armor.head",
      protection: 3,
      max_durability: 407,
      enchant_slot: "armor_head",
      layer_variable: "helmet_layer_visible",
    },
    {
      name: "chest",
      color_slot_index: 1,
      wearable_slot: "slot.armor.chest",
      protection: 8,
      max_durability: 592,
      enchant_slot: "armor_torso",
      layer_variable: "chest_layer_visible",
    },
    {
      name: "legs",
      color_slot_index: 2,
      wearable_slot: "slot.armor.legs",
      protection: 6,
      max_durability: 555,
      enchant_slot: "armor_legs",
      layer_variable: "leg_layer_visible",
    },
    {
      name: "feet",
      color_slot_index: 3,
      wearable_slot: "slot.armor.feet",
      protection: 3,
      max_durability: 481,
      enchant_slot: "armor_feet",
      layer_variable: "boot_layer_visible",
    },
  ]);
});

it("rejects duplicate IDs and invalid colors in the spec", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.nat(),
      fc.string().filter((color) => !/^#[0-9a-f]{6}$/i.test(color)),
      async (index, color) => {
        await python.run(
          `
import json, sys, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, 'tools')
from wardrobe_spec import load_pieces
index, color = json.load(sys.stdin)
pieces = json.loads(Path('tools/wardrobe.json').read_text())
piece = pieces[index % len(pieces)]
with patch('wardrobe_spec.SPEC') as spec:
    spec.read_text.return_value = json.dumps([*pieces, piece])
    with unittest.TestCase().assertRaisesRegex(ValueError, 'Duplicate wardrobe ID'):
        load_pieces()
    piece['color'] = color
    spec.read_text.return_value = json.dumps(pieces)
    with unittest.TestCase().assertRaisesRegex(ValueError, 'Invalid wardrobe color'):
        load_pieces()
`,
          JSON.stringify([index, color]),
        );
      },
    ),
  );
});

it("keeps the wardrobe spec ASCII", () => {
  const bytes = readFileSync("tools/wardrobe.json");
  expect(bytes.every((byte) => byte < 128)).toBe(true);
});

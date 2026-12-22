import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

async function itemDocument(args: Record<string, unknown>) {
  return JSON.parse(
    await python.run(
      `
import json, sys
sys.path.insert(0, 'tools')
from item_doc import item_document
print(json.dumps(item_document(**json.load(sys.stdin))))
`,
      JSON.stringify(args),
    ),
  );
}

it("builds an item with its localized name and menu category", async () => {
  await fc.assert(
    fc.property(
      fc.string(),
      fc.string(),
      fc.integer(),
      fc.string(),
      async (identifier, icon, stack, category) => {
        const doc = await itemDocument({
          identifier,
          icon,
          max_stack_size: stack,
          category,
        });
        expect(doc).toEqual({
          format_version: "1.21.80",
          "minecraft:item": {
            description: {
              identifier,
              menu_category: { category },
            },
            components: {
              "minecraft:icon": icon,
              "minecraft:max_stack_size": stack,
              "minecraft:display_name": { value: `item.${identifier}.name` },
            },
          },
        });
      },
    ),
  );
});

it("builds the original alarm clock gear item", async () => {
  const doc = await itemDocument({
    identifier: "yasu_ride:alarm_clock",
    icon: "yasu_ride_alarm_clock",
    max_stack_size: 64,
  });
  expect(doc).toEqual({
    format_version: "1.21.80",
    "minecraft:item": {
      description: {
        identifier: "yasu_ride:alarm_clock",
        menu_category: { category: "items" },
      },
      components: {
        "minecraft:icon": "yasu_ride_alarm_clock",
        "minecraft:max_stack_size": 64,
        "minecraft:display_name": { value: "item.yasu_ride:alarm_clock.name" },
      },
    },
  });
});

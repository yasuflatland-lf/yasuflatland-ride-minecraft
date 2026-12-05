import fc from "fast-check";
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
doc = item_document(**json.load(sys.stdin))
print(json.dumps([doc, list(doc["minecraft:item"]["components"])]))
`,
      JSON.stringify(args),
    ),
  );
}

it("preserves extra components in order after the icon, stack size, and localized name", async () => {
  const fixed = [
    "minecraft:icon",
    "minecraft:max_stack_size",
    "minecraft:display_name",
  ];
  await fc.assert(
    fc.asyncProperty(
      fc.string(),
      fc.string(),
      fc.integer(),
      fc.dictionary(
        fc.string().filter((key) => !fixed.includes(key)),
        fc.json().map((json) => JSON.parse(json)),
      ),
      fc.record(
        { category: fc.string(), format_version: fc.string() },
        { requiredKeys: [] },
      ),
      async (identifier, icon, stack, components, overrides) => {
        const [doc, keys] = await itemDocument({
          identifier,
          icon,
          max_stack_size: stack,
          components,
          ...overrides,
        });
        expect(keys).toEqual([...fixed, ...Object.keys(components)]);
        expect(doc).toEqual({
          format_version: overrides.format_version ?? "1.21.80",
          "minecraft:item": {
            description: {
              identifier,
              menu_category: { category: overrides.category ?? "items" },
            },
            components: {
              "minecraft:icon": icon,
              "minecraft:max_stack_size": stack,
              "minecraft:display_name": { value: `item.${identifier}.name` },
              ...components,
            },
          },
        });
      },
    ),
  );
});

it("builds the original alarm clock gear item", async () => {
  const [doc] = await itemDocument({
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

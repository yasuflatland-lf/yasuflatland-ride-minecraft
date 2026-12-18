import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { GENERATED_ITEM_SOURCE, ITEMS } from "../support/itemContract";
import { readRgbaPng } from "../support/png";

const BP = "packs/yasu_ride_bp";
const RP = "packs/yasu_ride_rp";
const { texture_data } = JSON.parse(
  readFileSync(`${RP}/textures/item_texture.json`, "utf8"),
);
const en = readFileSync(`${RP}/texts/en_US.lang`, "utf8").split(/\r?\n/);
const ja = readFileSync(`${RP}/texts/ja_JP.lang`, "utf8").split(/\r?\n/);

it("lists every Behavior Pack item once, in the table or the generated gear", () => {
  const gear = JSON.parse(readFileSync(GENERATED_ITEM_SOURCE, "utf8")) as {
    id: string;
  }[];
  const ids = [
    ...ITEMS.map(({ id }) => id),
    ...gear.map(({ id }) => `yasu_ride:${id}`),
  ];
  const shipped = readdirSync(`${BP}/items`, {
    encoding: "utf8",
    recursive: true,
  })
    .filter((path) => path.endsWith(".item.json"))
    .map(
      (path) =>
        JSON.parse(readFileSync(`${BP}/items/${path}`, "utf8"))[
          "minecraft:item"
        ].description.identifier,
    );
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.sort()).toEqual(shipped.sort());
});

it.each(ITEMS)(
  "$id matches its item file",
  ({ id, category, icon, stack, use }) => {
    const [namespace, name] = id.split(":");
    const item = JSON.parse(
      readFileSync(`${BP}/items/${namespace}/${name}.item.json`, "utf8"),
    )["minecraft:item"];
    expect(item).toMatchObject({
      description: { identifier: id, menu_category: { category } },
      components: {
        "minecraft:icon": icon,
        "minecraft:max_stack_size": stack,
        "minecraft:display_name": { value: `item.${id}.name` },
      },
    });
    if (use) {
      expect(item.components["minecraft:use_modifiers"]).toEqual({
        use_duration: 0.1,
        movement_modifier: 1,
      });
    } else {
      expect(item.components).not.toHaveProperty(["minecraft:use_modifiers"]);
    }
  },
);

it.each(ITEMS)("$id registers its icon", ({ icon, texture, iconSize }) => {
  expect(texture_data[icon]).toEqual({ textures: texture });
  const { width, height } = readRgbaPng(`${RP}/${texture}.png`);
  expect([width, height]).toEqual([iconSize, iconSize]);
});

it.each(ITEMS)("$id has its recipe kind", ({ id, recipe }) => {
  const [namespace, name] = id.split(":");
  const path = `${BP}/recipes/${namespace}/${name}.recipe.json`;
  if (recipe === "none") {
    expect(existsSync(path)).toBe(false);
  } else {
    const json = JSON.parse(readFileSync(path, "utf8"));
    expect(
      Object.keys(json).filter((key) => key.startsWith("minecraft:recipe_")),
    ).toEqual([`minecraft:recipe_${recipe}`]);
  }
});

it.each(ITEMS)("$id names itself in both locales", ({ id, names }) => {
  expect(en).toContain(`item.${id}.name=${names.en_US}`);
  expect(ja).toContain(`item.${id}.name=${names.ja_JP}`);
});

it.each(ITEMS.flatMap(({ id, preview }) => (preview ? [{ id, preview }] : [])))(
  "$id has its preview",
  ({ preview: { path, size } }) => {
    const { width, height, pixels } = readRgbaPng(path);
    expect([width, height]).toEqual([size, size]);
    expect(pixels[3]).toBe(0);
    expect(
      pixels.some((channel, index) => index % 4 === 3 && channel === 255),
    ).toBe(true);
  },
);

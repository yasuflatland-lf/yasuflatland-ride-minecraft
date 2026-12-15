import { assert, expect, it } from "vitest";
import { loadDyeIndex } from "../support/dyeIndex";
import { paintRenderOf } from "../support/paintRender";

it("resolves SUV paint textures", () => {
  const render = paintRenderOf("suv");
  assert(render.kind === "tintedVariants");
  expect(render.textureOf("khaki")).toBe("textures/entity/yasu_ride/suv_khaki");
  expect(render.textureOf("red")).toBe("textures/entity/yasu_ride/suv_paint");
});

it("resolves the SUV's baked khaki and tinted red materials and dye indices", async () => {
  const dyeIndex = await loadDyeIndex();
  const render = paintRenderOf("suv");
  assert(render.kind === "tintedVariants");
  expect(render.materialOf("khaki")).toBe("entity_alphatest");
  expect(render.colorIndexOf("khaki")).toBe(0);
  expect(render.materialOf("red")).toBe("entity_alphatest_change_color");
  expect(dyeIndex.red).toBeTypeOf("number");
  expect(render.colorIndexOf("red")).toBe(dyeIndex.red);
});

it("resolves both black sports boat slots and the shared tinted finish", () => {
  const render = paintRenderOf("sportsboat");
  assert(render.kind === "tintedVariants");
  expect(render.colorIndexOf("khaki")).toBe(0);
  expect(render.colorIndexOf("black")).toBe(15);
  expect(render.textureOf("black")).toBe(render.textureOf("khaki"));
  expect(render.textureOf("red")).toBe(
    "textures/entity/yasu_ride/sportsboat_paint",
  );
});

it("resolves tent paint textures", () => {
  const render = paintRenderOf("tent");
  assert(render.kind === "perPaint");
  expect(render.textureOf("pink")).toBe("textures/entity/yasu_ride/tent_pink");
});

it("rejects entities without a paint binding", () => {
  expect(() => paintRenderOf("beach_chair")).toThrow(
    "beach_chair has no paint binding",
  );
});

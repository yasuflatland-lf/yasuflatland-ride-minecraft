import { expect, it } from "vitest";
import { paintRenderOf } from "../support/paintRender";

it("resolves SUV paint textures", () => {
  const render = paintRenderOf("suv");
  expect(render.kind).toBe("perPaint");
  expect(render.textureOf("khaki")).toBe("textures/entity/yasu_ride/suv");
  expect(render.textureOf("red")).toBe("textures/entity/yasu_ride/suv_red");
});

it("resolves tent paint textures", () => {
  expect(paintRenderOf("tent").textureOf("pink")).toBe(
    "textures/entity/yasu_ride/tent_pink",
  );
});

it("rejects entities without a paint array", () => {
  expect(() => paintRenderOf("beach_chair")).toThrow(
    "beach_chair has no Array.paints",
  );
});

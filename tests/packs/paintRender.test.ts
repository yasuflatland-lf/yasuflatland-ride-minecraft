import { assert, expect, it } from "vitest";
import { paintRenderOf } from "../support/paintRender";

it("resolves SUV paint textures", () => {
  const render = paintRenderOf("suv");
  assert(render.kind === "perPaint");
  expect(render.textureOf("khaki")).toBe("textures/entity/yasu_ride/suv");
  expect(render.textureOf("red")).toBe("textures/entity/yasu_ride/suv_red");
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

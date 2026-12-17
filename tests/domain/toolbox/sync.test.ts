import { expect, it } from "vitest";
import { toolboxChange } from "../../../src/domain/toolbox/sync";

it.each([
  ["survival", false, "give"],
  ["survival", true, "keep"],
  ["adventure", false, "give"],
  ["adventure", true, "keep"],
  ["creative", false, "keep"],
  ["creative", true, "remove"],
  ["spectator", false, "keep"],
  ["spectator", true, "keep"],
] as const)("toolboxChange(%s, %s) is %s", (mode, carried, expected) => {
  expect(toolboxChange(mode, carried)).toBe(expected);
});

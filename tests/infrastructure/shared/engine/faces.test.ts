import { Direction } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { blockFaceOf } from "../../../../src/infrastructure/shared/engine/faces";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

beforeEach(() => resetFakeBedrock());
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);

it.each(Object.values(Direction))(
  "maps the Bedrock direction %s to its block face",
  (direction) => {
    expect(blockFaceOf(direction)).toBe(direction.toLowerCase());
  },
);

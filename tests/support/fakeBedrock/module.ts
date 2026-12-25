import { vi } from "vitest";
import { withDynamicProperties } from "./dynamicProperties";
import { FakeEvents } from "./events";
import { BlockPermutation, ItemStack, ScriptEventSource } from "./values";

const events = new FakeEvents();
function signals(
  prefix: `${"world" | "system"}.${"beforeEvents" | "afterEvents"}`,
) {
  return new Proxy({} as Record<string, ReturnType<FakeEvents["signal"]>>, {
    get: (_, key) => events.signal(`${prefix}.${String(key)}`),
  });
}
const world = withDynamicProperties({
  beforeEvents: signals("world.beforeEvents"),
  afterEvents: signals("world.afterEvents"),
  getDimension: vi.fn(),
  getEntity: vi.fn(),
  getPlayers: vi.fn(),
  getAllPlayers: vi.fn(),
  sendMessage: vi.fn(),
});
const system = {
  beforeEvents: signals("system.beforeEvents"),
  afterEvents: signals("system.afterEvents"),
  get currentTick(): number {
    return fakeBedrock.tick;
  },
  run: vi.fn(),
  runInterval: vi.fn(),
  runTimeout: vi.fn(),
  runJob: vi.fn(),
  clearRun: vi.fn(),
  sendScriptEvent: vi.fn(),
};
export const fakeBedrock = {
  world,
  system,
  events,
  worldProperties: world.properties,
  tick: 0,
};
export function fakeBedrockModule(
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    world,
    system,
    BlockPermutation,
    ItemStack,
    ScriptEventSource,
    Player: class {},
    Direction: {
      Up: "Up",
      Down: "Down",
      North: "North",
      South: "South",
      East: "East",
      West: "West",
    },
    GameMode: { Creative: "Creative" },
    ...extra,
  };
}
export function resetFakeBedrock() {
  events.clear();
  world.properties.clear();
  fakeBedrock.tick = 0;
  for (const stub of [
    ...Object.values(world),
    ...Object.values(system),
    BlockPermutation.resolve,
  ])
    if (vi.isMockFunction(stub)) stub.mockReset();
}

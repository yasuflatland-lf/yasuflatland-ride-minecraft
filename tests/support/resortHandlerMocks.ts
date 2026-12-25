import { fakeBedrock, fakeBedrockModule } from "./fakeBedrock";

class Player {
  id = "p";
  isValid = true;
  selectedSlotIndex = 2;
  getGameMode() {
    return "Creative";
  }
  getRotation() {
    return { y: 90 };
  }
}

const game = {
  Player,
  dye: false,
  get tick() {
    return fakeBedrock.tick;
  },
  set tick(value: number) {
    fakeBedrock.tick = value;
  },
  run: fakeBedrock.system.run,
  runInterval: fakeBedrock.system.runInterval,
  getDimension: fakeBedrock.world.getDimension,
  getEntity: fakeBedrock.world.getEntity,
  handlers: {
    clear: () => fakeBedrock.events.clear(),
    get(name: string) {
      for (const prefix of [
        "world.beforeEvents",
        "world.afterEvents",
        "system.beforeEvents",
        "system.afterEvents",
      ] as const) {
        const handler = fakeBedrock.events.handlers(`${prefix}.${name}`).at(-1);
        if (handler) return handler;
      }
    },
    has(name: string) {
      return this.get(name) !== undefined;
    },
  },
};
export const bedrockResortHandlers = () =>
  fakeBedrockModule({ Direction: { Up: "Up", North: "North" }, Player });
export function resortHandlerGame() {
  return game;
}

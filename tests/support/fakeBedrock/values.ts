import { vi } from "vitest";
import { withDynamicProperties } from "./dynamicProperties";

type States = Record<string, unknown>;
export const BlockPermutation = {
  resolve: vi.fn((typeId: string, initial?: States | null) => {
    const states = initial ?? {};
    return {
      typeId,
      states,
      getState: (name: string) => states[name],
      getAllStates: () => ({ ...states }),
      matches: (id: string, expected: States = {}) =>
        id === typeId &&
        Object.entries(expected).every(([key, value]) => states[key] === value),
    };
  }),
};
export const ScriptEventSource = {
  Server: "Server",
  Entity: "Entity",
  Block: "Block",
  NPCDialogue: "NPCDialogue",
} as const;
export class ItemStack {
  readonly #dynamic = withDynamicProperties({});
  get properties() {
    return this.#dynamic.properties;
  }
  get getDynamicProperty() {
    return this.#dynamic.getDynamicProperty;
  }
  get setDynamicProperty() {
    return this.#dynamic.setDynamicProperty;
  }
  get getDynamicPropertyIds() {
    return this.#dynamic.getDynamicPropertyIds;
  }
  get clearDynamicProperties() {
    return this.#dynamic.clearDynamicProperties;
  }
  declare nameTag?: string;
  declare lore?: string[];
  constructor(
    public typeId: string,
    public amount = 1,
  ) {}
  setLore(lore: readonly string[]) {
    this.lore = [...lore];
  }
  getLore() {
    return this.lore?.slice() ?? [];
  }
}

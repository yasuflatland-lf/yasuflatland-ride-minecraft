import { vi } from "vitest";

export const DYNAMIC_PROPERTY_STRING_LIMIT = 32_767;
export class FakeDynamicProperties {
  private values = new Map<string, unknown>();
  private history: { id: string; value: unknown }[] = [];
  private remaining = 0;
  private error = new Error("write failed");
  get writes(): readonly { id: string; value: unknown }[] {
    return this.history;
  }
  get(id: string) {
    return this.values.get(id);
  }
  set(id: string, value: unknown) {
    if (this.remaining > 0) {
      this.remaining--;
      throw this.error;
    }
    if (typeof value === "string") {
      if (Buffer.byteLength(value, "utf8") > DYNAMIC_PROPERTY_STRING_LIMIT)
        throw new Error(
          `Dynamic property ${id} exceeds ${DYNAMIC_PROPERTY_STRING_LIMIT} bytes`,
        );
      if (/[\ud800-\udfff]/u.test(value))
        throw new Error(`Dynamic property ${id} contains malformed UTF-16`);
    }
    if (value === undefined) this.values.delete(id);
    else this.values.set(id, value);
    this.history.push({ id, value });
  }
  ids() {
    return [...this.values.keys()];
  }
  totalByteCount() {
    let bytes = 0;
    for (const [key, value] of this.values)
      bytes +=
        Buffer.byteLength(key) +
        Buffer.byteLength(
          typeof value === "string" ? value : JSON.stringify(value),
        );
    return bytes;
  }
  clear() {
    this.values.clear();
    this.history.length = 0;
    this.remaining = 0;
  }
  failNextSets(count: number, error = new Error("write failed")) {
    this.remaining = count;
    this.error = error;
  }
}
export function withDynamicProperties<T extends object>(
  target: T,
  store = new FakeDynamicProperties(),
) {
  return Object.assign(target, {
    properties: store,
    getDynamicProperty: vi.fn((id: string) => store.get(id)),
    setDynamicProperty: vi.fn((id: string, value?: unknown) =>
      store.set(id, value),
    ),
    getDynamicPropertyIds: vi.fn(() => store.ids()),
    clearDynamicProperties: vi.fn(() => store.clear()),
  } as const);
}

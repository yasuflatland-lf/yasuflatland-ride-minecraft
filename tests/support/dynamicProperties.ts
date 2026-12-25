import { vi } from "vitest";

export const DYNAMIC_PROPERTY_STRING_MAX_BYTES = 32_767;

export function fakeDynamicProperties() {
  const values = new Map<string, unknown>();
  return {
    values,
    getDynamicProperty: vi.fn((id: string) => values.get(id)),
    setDynamicProperty: vi.fn((id: string, value?: unknown) => {
      if (
        typeof value === "string" &&
        Buffer.byteLength(value, "utf8") > DYNAMIC_PROPERTY_STRING_MAX_BYTES
      ) {
        throw new Error(
          `Dynamic property ${id} exceeds ${DYNAMIC_PROPERTY_STRING_MAX_BYTES} bytes`,
        );
      }
      if (value === undefined) values.delete(id);
      else values.set(id, value);
    }),
    getDynamicPropertyIds: vi.fn(() => [...values.keys()]),
  };
}

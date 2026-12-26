import type { Dimension, Entity } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { DIMENSION_IDS } from "../../../../src/infrastructure/shared/engine/dimensions";
import * as entities from "../../../../src/infrastructure/shared/engine/entities";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const at = { x: 1, y: 64, z: 2 };

it("lists loaded ids of one type across every dimension in order", async () => {
  const lists = fc.tuple(
    ...DIMENSION_IDS.map(() => fc.array(fc.record({ id: fc.string() }))),
  );
  await fc.assert(
    fc.property(fc.string(), lists, (type, groups) => {
      const dimensions = groups.map((group) => ({
        getEntities: vi.fn(() => group),
      }));
      world.getDimension.mockImplementation(
        (id) => dimensions[DIMENSION_IDS.indexOf(id)],
      );

      expect(entities.loadedEntityIds(type)).toEqual(
        groups.flat().map((entity) => entity.id),
      );
      for (const dimension of dimensions)
        expect(dimension.getEntities).toHaveBeenCalledExactlyOnceWith({ type });
    }),
  );
});

it("continues removing unowned entities when one unloads after the query", () => {
  fc.assert(
    fc.property(fc.uniqueArray(fc.string(), { minLength: 2 }), (ids) => {
      const targets = ids.map((id, index) => ({
        id,
        isValid: true,
        remove: vi.fn(() => {
          if (index === 0) throw new Error("unloaded chunk");
        }),
      }));
      world.getDimension.mockImplementation((id) => ({
        getEntities: () => (id === "overworld" ? targets : []),
      }));

      entities.removeUnowned("test:entity", () => false);

      for (const target of targets)
        expect(target.remove).toHaveBeenCalledOnce();
    }),
  );
});

function fixture() {
  const entity = { setRotation: vi.fn(), remove: vi.fn() };
  const spawnEntity = vi.fn(() => entity);
  const dimension = { spawnEntity } as unknown as Dimension;
  return { dimension, entity, spawnEntity };
}

it("returns undefined when the engine refuses to spawn", () => {
  const { dimension, spawnEntity } = fixture();
  spawnEntity.mockImplementation(() => {
    throw new Error("unloaded chunk");
  });
  expect(
    entities.spawnWithRollback(dimension, "test:entity", at, 90),
  ).toBeUndefined();
});

it.each(["rotation", "setup"])("removes the entity when %s throws", (stage) => {
  const { dimension, entity } = fixture();
  const throwUnloaded = () => {
    throw new Error("unloaded chunk");
  };
  const setup = vi.fn<(entity: Entity) => void>();
  if (stage === "rotation")
    entity.setRotation.mockImplementation(throwUnloaded);
  else setup.mockImplementation(throwUnloaded);

  expect(
    entities.spawnWithRollback(dimension, "test:entity", at, 90, setup),
  ).toBeUndefined();
  expect(entity.setRotation).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 90 });
  expect(setup).toHaveBeenCalledTimes(stage === "setup" ? 1 : 0);
  expect(entity.remove).toHaveBeenCalledOnce();
});

it("still returns undefined when removing the failed entity throws", () => {
  const { dimension, entity } = fixture();
  entity.remove.mockImplementation(() => {
    throw new Error("unloaded chunk");
  });
  const result = entities.spawnWithRollback(
    dimension,
    "test:entity",
    at,
    90,
    () => {
      throw new Error("failed setup");
    },
  );
  expect(result).toBeUndefined();
  expect(entity.remove).toHaveBeenCalledOnce();
});

it("filters nearby entities by dimension, type, center and radius", () => {
  const dimension = asDimensionId("nether");
  const getEntities = vi.fn().mockReturnValueOnce([]).mockReturnValueOnce([{}]);
  world.getDimension.mockReturnValue({ getEntities });
  expect(entities.hasEntityNear(dimension, "test:gear", at, 1.75)).toBe(false);
  expect(entities.hasEntityNear(dimension, "test:gear", at, 1.75)).toBe(true);
  expect(world.getDimension).toHaveBeenCalledWith(dimension);
  expect(getEntities).toHaveBeenCalledWith({
    type: "test:gear",
    location: at,
    maxDistance: 1.75,
  });
});

it.each(["dimension", "query"])(
  "reports unknown proximity when the %s lookup throws",
  (stage) => {
    const unavailable = () => {
      throw new Error("unavailable");
    };
    world.getDimension.mockImplementation(
      stage === "dimension"
        ? unavailable
        : () => ({ getEntities: unavailable }),
    );
    expect(
      entities.hasEntityNear(asDimensionId("nether"), "test:gear", at, 1),
    ).toBeUndefined();
  },
);

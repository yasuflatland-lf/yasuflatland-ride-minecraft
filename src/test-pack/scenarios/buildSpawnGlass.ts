import { SpawnGlass } from "../../application/build/spawnGlass";
import { blockStateOf } from "../../domain/build/blockState";
import { type Cell, cellOf, sameCell } from "../../domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../domain/shared/ids";
import { BedrockBlockWorld } from "../../infrastructure/build/bedrock/bedrockBlockWorld";
import type { Arena } from "../arena";
import type { Outcome } from "../outcome";

export async function buildSpawnGlass(a: Arena): Promise<Outcome> {
  const dimensionId = asDimensionId(a.dim.id);
  const playerId = asPlayerId(`spawn_glass_${a.lane.index}`);
  const at = (x: number) => cellOf(a.at(x, a.gy + 8, 20));
  const air = at(20);
  const chest = at(21);
  const protectedCell = at(22);
  const blocks = new BedrockBlockWorld({
    isProtected: (_, cell) => sameCell(cell, protectedCell),
  });
  const spawnGlass = new SpawnGlass(blocks, { showMessage: () => {} });
  const place = (cell: Cell) =>
    spawnGlass.execute({ playerId, dimensionId, cell });
  const read = (cell: Cell) => blocks.stateAt(dimensionId, cell);
  const setup = [
    [air, "minecraft:air"],
    [chest, "minecraft:chest"],
    [protectedCell, "minecraft:stone"],
  ] as const;
  const originals = setup.map(([cell]) => ({
    cell,
    state: read(cell),
  }));
  if (originals.some(({ state }) => !state))
    return { pass: false, detail: "Unreadable test cell" };
  const failures: string[] = [];
  const expectPlace = (
    name: string,
    cell: Cell,
    result: ReturnType<SpawnGlass["execute"]>,
    typeId: string,
  ) => {
    if (place(cell) !== result || read(cell)?.typeId !== typeId)
      failures.push(name);
  };
  try {
    if (
      !setup.every(([cell, typeId]) =>
        blocks.setState(dimensionId, cell, blockStateOf(typeId)),
      )
    ) {
      failures.push("setup");
    } else {
      expectPlace("air", air, "placed", "minecraft:glass");
      expectPlace("already glass", air, "unchanged", "minecraft:glass");
      expectPlace("chest", chest, "refused", "minecraft:chest");
      expectPlace("protected", protectedCell, "refused", "minecraft:stone");
    }
  } finally {
    for (const { cell, state } of originals) {
      if (state && !blocks.setState(dimensionId, cell, state))
        failures.push(`restore ${cell.x}`);
    }
  }
  return {
    pass: failures.length === 0,
    detail: failures.join(", ") || "All placements and refusals passed",
  };
}

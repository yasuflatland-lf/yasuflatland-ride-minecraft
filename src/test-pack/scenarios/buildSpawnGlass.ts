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
  const originals = [air, chest, protectedCell].map((cell) => ({
    cell,
    state: read(cell),
  }));
  if (originals.some(({ state }) => !state))
    return { pass: false, detail: "Unreadable test cell" };
  const failures: string[] = [];
  try {
    if (
      !blocks.setState(dimensionId, air, blockStateOf("minecraft:air")) ||
      !blocks.setState(dimensionId, chest, blockStateOf("minecraft:chest")) ||
      !blocks.setState(
        dimensionId,
        protectedCell,
        blockStateOf("minecraft:stone"),
      )
    ) {
      failures.push("setup");
    } else {
      if (place(air) !== "placed" || read(air)?.typeId !== "minecraft:glass")
        failures.push("air");
      if (place(air) !== "unchanged") failures.push("already glass");
      if (
        place(chest) !== "refused" ||
        read(chest)?.typeId !== "minecraft:chest"
      )
        failures.push("chest");
      if (
        place(protectedCell) !== "refused" ||
        read(protectedCell)?.typeId !== "minecraft:stone"
      )
        failures.push("protected");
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

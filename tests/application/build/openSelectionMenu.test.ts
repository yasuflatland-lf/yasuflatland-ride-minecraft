import { expect, it } from "vitest";
import { OpenSelectionMenu } from "../../../src/application/build/openSelectionMenu";
import { AIR } from "../../../src/domain/build/blockState";
import { shapeMenu } from "../../../src/domain/build/flow/menu";
import { cellOf } from "../../../src/domain/shared/cells";
import { selectBetween } from "../../support/buildSession";
import { playerId } from "../../support/buildValues";
import { FakeSessions, overworld } from "./fakes";

it("clears a line's undo target when its root menu first opens", () => {
  const repo = new FakeSessions();
  const session = repo.getOrCreate(playerId);
  const from = cellOf({ x: 0, y: 60, z: 0 });
  const line = selectBetween(session, {
    dimensionId: overworld,
    from,
    to: cellOf({ ...from, x: 2 }),
    material: AIR,
  });
  expect(line).toHaveProperty("freshEnd", true);

  const menu = new OpenSelectionMenu(repo);
  expect(menu.execute({ playerId })).toEqual(shapeMenu(line, undefined));
  const opened = session.flow;
  expect(opened).not.toHaveProperty("freshEnd");
  expect(opened).toHaveProperty("rootShown", true);
  expect(menu.execute({ playerId })).toEqual(shapeMenu(line, undefined));
  expect(session.flow).toEqual(opened);
});

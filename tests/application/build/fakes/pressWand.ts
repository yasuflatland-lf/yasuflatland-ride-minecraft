import { vi } from "vitest";
import { PasteAt } from "../../../../src/application/build/pasteAt";
import type { StandReader } from "../../../../src/application/build/ports/stand";
import { PressPasteAim } from "../../../../src/application/build/pressPasteAim";
import { PressWand } from "../../../../src/application/build/pressWand";
import { ResolvePasteTarget } from "../../../../src/application/build/resolvePasteTarget";
import { SetPoint } from "../../../../src/application/build/setPoint";
import { TapAir } from "../../../../src/application/build/tapAir";
import { TapStairGoal } from "../../../../src/application/build/tapStairGoal";
import type { PlayerId } from "../../../../src/domain/shared/ids";
import {
  FakeAimReader,
  FakeBuildPlayers,
  FakeFeedback,
  FakeGroundProbe,
  FakeSessions,
  FakeWorld,
} from "../fakes";
import { FakeStructureStore } from "./structureStore";

export function wandFixture(afterPaste?: (id: PlayerId, tick: number) => void) {
  const world = new FakeWorld();
  const aim = new FakeAimReader();
  const feedback = new FakeFeedback();
  const structures = new FakeStructureStore(world);
  const repo = new FakeSessions(structures);
  const onPasted = vi.fn(afterPaste);
  const standOf = vi.fn<StandReader["standOf"]>();
  const press = new PressWand(
    repo,
    {
      setPoint: new SetPoint(repo, world, feedback),
      tapAir: new TapAir(repo, feedback, world),
      tapStairGoal: new TapStairGoal(repo, feedback),
      pressPasteAim: new PressPasteAim(
        repo,
        new PasteAt(repo, world, feedback, structures, new FakeBuildPlayers(), {
          hide: () => {},
        }),
        feedback,
        new ResolvePasteTarget(repo, new FakeGroundProbe()),
        { facingOf: () => "east" },
        { standOf },
      ),
      onPasted,
    },
    world,
  );
  return { repo, standOf, press, world, aim, feedback, structures, onPasted };
}

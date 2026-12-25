import { type Mock, vi } from "vitest";
import { EditJobs } from "../../src/application/build/editJobs";
import type { BuildSession } from "../../src/domain/build/session";
import type { PlayerId } from "../../src/domain/shared/ids";
import {
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
} from "../application/build/fakes";
import { FakeStructureStore } from "../application/build/fakes/structureStore";
import { playerId } from "./buildValues";

interface BuildFixture {
  world: FakeWorld;
  structures: FakeStructureStore;
  repo: FakeSessions;
  feedback: FakeFeedback;
  players: FakeBuildPlayers;
  log: { warn: Mock<(message: string) => void> };
  jobs: EditJobs;
  session: BuildSession;
}

export function buildFixture(options?: { player?: PlayerId }): BuildFixture {
  const world = new FakeWorld();
  const structures = new FakeStructureStore(world);
  const repo = new FakeSessions(structures);
  const feedback = new FakeFeedback();
  const players = new FakeBuildPlayers();
  const log = { warn: vi.fn<(message: string) => void>() };
  const jobs = new EditJobs(repo, world, feedback, log, players);
  const session = repo.getOrCreate(options?.player ?? playerId);
  return { world, structures, repo, feedback, players, log, jobs, session };
}

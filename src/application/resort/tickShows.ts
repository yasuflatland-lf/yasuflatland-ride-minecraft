import type { FurnitureId } from "../../domain/resort/ids";
import { toiletRestored, toiletTick } from "../../domain/resort/toiletShow";
import {
  type WashstandEffect,
  washstandRestored,
  washstandTick,
} from "../../domain/resort/washstandShow";
import type { ToiletWorld } from "./ports/toiletWorld";
import type { WashstandWorld } from "./ports/washstandWorld";
import type { ShowStates } from "./showStates";

export class TickShows {
  constructor(
    private readonly toilets: ToiletWorld,
    private readonly washstands: WashstandWorld,
    private readonly states: ShowStates,
  ) {}

  tick(now: number): void {
    const toilets = this.toilets.loadedToilets();
    this.states.retainToilets(toilets);
    for (const id of toilets) {
      let state = this.states.toilets.get(id);
      if (state === undefined) {
        const restored = toiletRestored(this.toilets.riderOf(id));
        state = restored.state;
        this.toilets.setFlushing(id, false);
        this.toilets.setLid(id, restored.effect === "resume_seated");
      }
      const result = toiletTick(state, now);
      this.states.toilets.set(id, result.state);
      if (result.effect === "end_flush") {
        this.toilets.setFlushing(id, false);
        this.toilets.setLid(id, false);
      }
    }
    const washstands = this.washstands.loadedWashstands();
    this.states.retainWashstands(washstands);
    for (const id of washstands) {
      let state = this.states.washstands.get(id);
      if (state === undefined) {
        const restored = washstandRestored();
        state = restored.state;
        this.applyWashstandEffect(id, restored.effect);
      }
      const result = washstandTick(state, now);
      this.states.washstands.set(id, result.state);
      this.applyWashstandEffect(id, result.effect);
    }
  }

  private applyWashstandEffect(id: FurnitureId, effect: WashstandEffect): void {
    if (effect === "end_run") this.washstands.setRunning(id, false);
  }
}

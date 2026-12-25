# 0010. Testing strategy

- Status: Accepted
- Extended by: [0139](0139-show-the-held-tool-on-the-cab-monitor.md)
- Extended by: [0186](0186-stream-in-game-results-and-bound-runs-by-progress.md)
- Extended by: [0188](0188-fuse-in-game-scenarios-and-keep-only-engine-facts-in-game.md)
- Extended by: [0205](0205-structured-adr-metadata-and-current-specs.md): docs checks in CI
- Extended by: [0255](0255-forbid-visible-coplanar-faces-with-a-ratcheted-model-test.md): generated model regression checks
- Date: 2026-10-10

## Context

The spike built automated measurements for acceleration, steps, walls, and collisions, but they only logged values without judging pass or fail, and BDS had to be run by hand. Bugs such as running away along walls or exceeding the max speed were found only by driving in game.

## Decision

- Put pure computation (input conversion, driving computation, step detection, collision detection, choosing the driver) in modules that do not depend on the game API
- Keep example-based tests for these to a minimum and use property-based tests (fast-check, vitest). For the driving computation, stand in for the engine with a simple model ("on the ground, multiply velocity by a friction factor"; "a wall zeroes velocity on the axis it hits") and run random input sequences for hundreds of ticks
- Verify integration with the game through in-game tests written in a test-only Behavior Pack. Tests are started with `scriptevent`; they build a test track in the world, drive vehicles on it, and log each test's result and a final summary. A Node script sends commands to the BDS in Docker, reads the log, and reports pass or fail through its exit code
- Include in-game test hooks only in dev and test builds. Guard the build-tool, vehicle, camp, and resort hook installers with the compile-time flag `__TEST_HOOKS__` so esbuild can omit their handlers from the release bundle. Camp hooks accept only Server script events. No test hook ships in the release pack. The driving-input receiver (`yasu_ride:test_input`) is compiled out with the others (owner decision, 2026-12-25). The release pack ships a production receiver for structure pack announcements (`yasu_build:structures`, [ADR 0274](0274-structure-packs-announce-their-structures-by-script-event.md)). Packaging checks that the staged release script has exactly one guarded `scriptEventReceive` subscription per permitted id in `RELEASE_RECEIVER_IDS` (`scripts/release-subscriptions.mjs`) and none for any other id. If the check fails, packaging stops and reports receiver details.
- Pass test input from the test pack to the dev build of the main pack through the script event `yasu_ride:test_input`. The message is `<vehicleId>,<moveX>,<moveY>,<jump>` (`jump` is `0` or `1`), or `<vehicleId>,clear` to remove the input. The main pack accepts the event only when its `sourceType` is `Server`, rejects values that are not finite, and clamps `moveX` and `moveY` to [-1, 1]. It keeps the latest input per vehicle in memory and drops entries for vehicles that are no longer loaded
- Do not use the GameTest framework (`@minecraft/server-gametest`). It exists only in beta (against 0001) and needs separate structure files (`.mcstructure`) for tests
- Verify that occupants take no damage (0006) manually, because only players can sit in seats and a test cannot provide occupants
- Verify feel (smoothness of the driver camera, visuals) manually on real PC and mobile devices. Rate camera smoothness on a five-point scale; 3 or above passes

## Consequences

- One property stands in for many examples, so fewer example tests are needed. When a property fails, it is shrunk to a minimal counterexample, which makes the cause easier to trace
- The engine model is a simplification of the real engine, so bugs can still appear in game even when property-based tests pass. In-game tests catch that gap
- Mobs spawned with `dimension.spawnEntity` are removed within one tick when they are far from players (confirmed in the spike). In-game tests spawn them with the `summon` command instead. `fill` is limited to 32,768 blocks per call, so clearing the test track is split into several calls
- Dynamic properties are stored per pack, so the main pack cannot read a value that the test pack writes (confirmed on BDS in both directions). This is why test input travels as a script event
- Entity tags and entity properties were also rejected. Tags persist in the world, so a test that fails halfway leaves an empty vehicle driving even after a restart, and the main pack cannot tell who added a tag. Entity properties would add test-only fields to the production entity definition, and a written value becomes visible only on the next tick
- Operators can exercise the build-tool, held-item, tool-state, decor, camp, and resort test events on a dev server. The released `.mcaddon` has no handlers for those events. Packaging rebuilds the main script in staging so a subsequent in-game test run can use the dev pack directly.
- Operators can drive an empty vehicle with `yasu_ride:test_input` on a dev server. The packaged add-on has no receiver for that event or stores for test input and held items.

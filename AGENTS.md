# AGENTS.md

Guidance for coding agents (Codex, Claude Code, and others) working in this repository. Human contributors follow the same rules. [README.md](README.md) covers what the project is; this file covers how to work on it.

## Project

A vehicle add-on for Minecraft Bedrock Edition: a Behavior Pack and a Resource Pack driven by the stable Script API (`@minecraft/server` 2.x), written in TypeScript and bundled with esbuild. It targets a Bedrock Dedicated Server (BDS) on a home LAN, played from PC (keyboard) and mobile (touch).

The source lives in `src/` (domain, application, infrastructure, and the in-game test pack in `src/test-pack/`), with unit tests in `tests/`. `pnpm build` bundles it into `packs/yasu_ride_bp` and `packs/yasu_ride_test_bp`. The in-game tests (`pnpm test:game`) run against the dev BDS in Docker, so they need `pnpm server:up` first.

The private `site/` workspace builds Structure Pack Maker as a static Next.js page.

## Commands

Node and pnpm are pinned in `mise.toml`; run `mise install` first.

```sh
pnpm install --frozen-lockfile
pnpm lint          # Biome format + lint check (CI runs `biome ci`)
pnpm lint:fix      # apply Biome fixes
pnpm run docs      # regenerate the ADR index
pnpm lint:docs     # check ADR metadata, the generated index, and doc links
pnpm lint:lang     # fail on Japanese/CJK text in tracked and unignored files
pnpm lint:python-tests # check painted builds and direct Python launches under tests/
pnpm lint:unused   # knip: fail on unused files, exports, and dependencies, and on src code only tests or test hooks use
pnpm lint:deps     # dependency-cruiser: fail on imports that break the layer, feature, or kind rules
pnpm typecheck     # check the root and site separately
pnpm site:dev      # start the Structure Pack Maker dev server
pnpm site:build    # export the static page to site/out/
pnpm test          # vitest + fast-check
pnpm test:coverage # same, with a coverage report in coverage/ (CI uploads it to Codecov)
pnpm test:mutation # Stryker mutation testing, report in reports/mutation (not in CI)
pnpm build         # esbuild bundle into the Behavior Pack and the test pack
pnpm package       # package dist/yasuflatland-ride-<version>.mcaddon with build-tool test hooks disabled (after build)
pnpm generate      # ensure generated pack files are current, skipping previews and icons
pnpm model         # regenerate compact pack JSON, textures, README and item previews, pack icons, and the formatted camper fixture (Python 3)
pnpm model:check   # check every generator's output, previews and icons, and the output manifest
pnpm sounds        # regenerate the Resource Pack sounds (Python 3)
pnpm server:up     # register the packs and start the dev BDS (Docker)
pnpm server:down   # stop the dev BDS
pnpm server:restart # stop the dev BDS and start it again under a new dev pack version
pnpm test:game     # run impacted scenarios on the running dev BDS in 4 lanes locally by default
# GAME_TEST_ALL=1 runs everything.
# GAME_TEST_MANUAL=1 also runs scenarios that require manual player input or observation (skipped by default).
# GAME_TEST_LANES=<1..8> sets the lane count; 1 runs serially.
# GAME_TEST_SHARD=2/4 runs one CI slice; CI runs every scenario that needs no player in 4 shards plus one 4-lane job.
# The 107 of 312 scenarios that need a connected player are skipped in CI; run them locally with a player and GAME_TEST_ALL=1. The six manual setup scenarios also require GAME_TEST_MANUAL=1.
# GAME_TEST_BASE=<ref> overrides the merge base.
# GAME_TEST_FEATURES=<tags> runs those comma-separated feature tags.
# GAME_TEST_AT=<0..7> runs inside one lane, for converting scenarios (defaults to serial).
```

Build and Vitest run `pnpm generate` automatically through its Python command. The dev server and in-game test driver build first when bundles or generated files are missing or stale. `pnpm package` requires a successful build and reports missing generated files. It rebuilds the main script in a staging directory under `dist/` so the Behavior Pack in `packs/` keeps its in-game test hooks. `pnpm model` still forces all generators and renders previews and icons; `pnpm model:check` ensures fresh packs, checks every generator's output, including the committed previews, rendered item icons, and pack icons, and verifies the output manifest. Generated build outputs declared by `tools/run_generators.py --list-outputs --untracked` are never committed; `pnpm generate` produces them locally, in CI, and for releases. Keep the renderer outputs marked `tracked: true` committed so GitHub and pack lists can display them. The generation stamp lives in the ignored `.cache/generated/` directory.

Before you say a change is done, run `pnpm lint`, `pnpm lint:lang`, `pnpm lint:python-tests`, `pnpm lint:docs`, `pnpm lint:unused`, `pnpm lint:deps`, `pnpm typecheck`, and `pnpm test`. When you change `site/**`, also run `pnpm site:build`. When you change `tools/**` or `package.json`, also run `pnpm model:check`. When you change `src/infrastructure`, `src/test-pack`, or the packs, also run `pnpm build`, restart the dev BDS, and run `pnpm test:game` if Docker is available. CI runs the lint, unused code, test, build, and package checks on every pull request ([unit-test.yml](.github/workflows/unit-test.yml), which also uploads coverage to Codecov) and runs the in-game tests against a BDS container ([integration-test.yml](.github/workflows/integration-test.yml)). No player joins that container, so the scenarios marked `needsPlayer` in `src/test-pack/catalog.ts` are skipped there, and a run that skipped every selected scenario still exits successfully. The Structure Pack Maker page is published through [site-pages.yml](.github/workflows/site-pages.yml).

Adding an in-game scenario requires a `CATALOG` entry in `src/test-pack/catalog.ts` (name, file, declared ticks, tags, isolation, vehicles) and an entry in `src/test-pack/scenarios/index.ts`.

## Language and comments

- Write everything committed to the repository in English: code, identifiers, comments, test names, commit messages, and docs. Pull request titles and descriptions must be in English too; issues are not covered. `pnpm lint:lang` enforces this for files in CI, and [pr-language.yml](.github/workflows/pr-language.yml) checks the title and description of every pull request. Resource Pack translations for other locales (`texts/<locale>.lang`) are the only exception.
- Talking to the user in their own language is fine. Only what lands in the repository has to be English.
- A comment must add something the code cannot say: why it is done this way, a constraint the engine imposes, a measured value, or a link to the ADR behind it. Do not write comments that repeat what the code already says. Prefer a clearer name over a comment.

```ts
// Bad: restates the code
// Multiply the velocity by the friction factor
velocity = velocity.scale(friction);

// Good: explains a constraint the code cannot show
// The engine already zeroes velocity on an axis that hits a wall, so a sharp
// drop on one axis means a collision, not stronger friction (ADR 0003).
```

## Architecture rules

Design decisions live in [docs/adr](docs/adr/README.md). Read the spec for the area in [docs/specs](docs/specs/README.md) first, then the ADRs it lists; the implementation takes precedence over specs and ADRs. Follow a spec rule marked `Agreement: Proposed` like an Accepted one: every rule states what the implementation does, and Proposed only means the owner has not accepted the design yet. A Proposed ADR's Decision that no spec rule states is not implemented; check the spec's Open issues before relying on it. An ADR's `Superseded by`, `Superseded in part by`, and `Extended by` lines name the newer ADRs that replace or add to it; read those before applying the older text. Keep the affected spec and ADR text aligned with the current implementation; record unresolved differences in the spec's Open issues. A pull request that changes behavior updates that spec in the same pull request. The rules that are easiest to break:

- **Structure Pack Maker (0273).** Keep `site/` and the add-on independent. Neither imports the other. Use relative imports within the page and keep Next.js and React in `site/app/`.
- **Stable APIs only (0001).** Do not use beta Script APIs, experimental toggles, or `@minecraft/server-gametest`.
- **Three layers with one-way dependencies (0012):** `src/infrastructure` → `src/application` → `src/domain`. Inside the three layers, only `src/infrastructure` may import `@minecraft/server`; `src/test-pack/` sits outside the layers and imports it too. `src/main.ts` only calls `bootstrap()`. `pnpm lint:deps` (`.dependency-cruiser.cjs`) includes `src/test-pack/` in the import graph (0065) and checks imports in both directions between `src/` and the two site directories `site/lib/` and `site/app/` (0273). The layers do not import `src/test-pack/`, and nothing imports `src/main.ts`.
- **Feature boundaries ([0046](docs/adr/0046-organize-each-layer-by-feature.md)).** Every layer file lives in a feature folder or `shared/`, except `infrastructure/bootstrap.ts`. Inside `src/infrastructure/shared/`, a file goes in `engine/`, `gear/`, `laid/`, `forms/` or `switches/` by its job; a file with none of these jobs stays flat. Features cannot import other features, and shared code cannot import features. All driven entities, including boats, belong to `vehicle`. Wire each feature through its infrastructure install function.
- **Vehicle kinds ([0055](docs/adr/0055-kind-neutral-vehicle-core.md)).** Keep the shared core in `src/domain/vehicle/`, movement building blocks in `motion/`, and each kind in `src/domain/vehicle/kinds/<kind>/`. Inside the core, a fleet, lighting, paint, placement, dock, or monitor file goes in its subfolder (`fleet/`, `lighting/`, `paint/`, `placement/`, `dock/`, `monitor/`), and a driving file stays flat (0090). Kinds talk to the engine only through engine commands and declare an entity contract. Kinds cannot import other kinds. The core and motion cannot import kinds, and the core cannot import motion. Application and infrastructure import kinds only through `kinds/index.ts` and cannot import `motion/`; `kinds/index.ts` may re-export a motion value they need (0072). `kind.ts` imports nothing. `pnpm lint:deps` enforces these rules in the three layers (0065). The layer, feature and kind rules do not constrain `src/test-pack/`.
  Infrastructure kind code lives in `src/infrastructure/vehicle/kinds/<kind>/`; only its root `install.ts` wires kinds into the core (0221).
- **Movement is script-driven (0002).** The script sets velocity every tick. Each tuning value lives in one place: `SPEC` for the core, `MOTION` in `motion/constants.ts` for shared motion, and `kinds/<kind>/spec.ts` for kind tuning (`SUV_SPEC`, `CAMPER_SPEC`, `SPORTSBOAT_SPEC`). Do not scatter magic numbers.
- **Per-vehicle parameters ([0050](docs/adr/0050-vehicle-kinds-and-per-kind-profiles.md)).** When a new kind of vehicle, such as the boat, needs a value that differs from the SUV (speed, acceleration, body size, ram reach, seats, lights, placement, paint), first refactor so that the value is set per vehicle type with the SUV's behavior unchanged, in its own commit or pull request, and only then implement the new vehicle on top. Do not reuse an SUV constant for another vehicle, and do not branch on the vehicle type inside shared logic to work around a missing parameter.
- **Testing (0010).** Pure logic gets property-based tests (fast-check + vitest) with only a few example tests. Integration with the game is covered by in-game tests started with `scriptevent`, not by GameTest. Use `textures=False` when a model test reads no texel. For texel checks, use the shared fixture (`painted_car()` for the SUV). Run Python snippets through `startPythonWorker()` instead of starting a new process for each snippet.
- **Model conventions (0009).** The front of an entity is the model's -z side. Bone names (`root`, `body`, `headlights`, `wheel_*`, `door_*`, `seat_0`–`seat_3`) are a fixed contract between the model and the scripts. Give the grille eight slots (a seven-slot grille is a Jeep trademark), with no logo or vehicle name.
- **Plates and textures ([0265](docs/adr/0265-build-vehicle-models-from-plates-and-textures.md)).** When you add or rework geometry or textures of the SUV, camper, sports boat, scooter, or a vehicle kind added later, first read the [vehicle modeling guide](docs/vehicle-modeling.md), including [Rebuilding a shipped model](docs/vehicle-modeling.md#rebuilding-a-shipped-model) when you replace one. Follow the [vehicle model guidelines](docs/specs/model-and-previews.md#vehicle-model-geometry-guidelines) by building surfaces from a few large plates, drawing small detail in the texture, keeping paint and lit texels in their own passes, keeping alpha-tested atlases binary, setting the budgets before building, and comparing counts and preview images before and after.

## Changing a decision

- Update an existing ADR, including an Accepted ADR's Decision, when its subject changes. Keep its applicable rules, rationale, and consequences consistent with the current specification; Git preserves the revision history. Update affected spec references and remove resolved Open issues in the same change.
- Do not create an ADR solely for tuning values, dimensions, thresholds, typo fixes, or implementation details that preserve the design approach. Update the existing ADR and spec where they describe those details.
- Add a new ADR when a distinct design decision needs its own context, alternatives, and tradeoffs, such as a new architectural boundary, platform constraint, or design approach. Reversing an Accepted decision does not by itself require a new ADR. Use supersession or extension relations only when a separate ADR is warranted. Follow "Writing a new ADR" in [docs/adr/README.md](docs/adr/README.md) and run `pnpm run docs` when an ADR's title, status, or relations change; it rewrites the index and the older ADRs' generated inverse lines.

## Bedrock gotchas

- Bump the Resource Pack manifest version whenever tracked Resource Pack files or generator inputs change. Otherwise devices keep using their cached copy (0015).
- Script-only changes reload with `/reload`. Entity definition and Resource Pack changes need a server restart (0015).
- The dev BDS serves the Resource Pack, and the Behavior Pack's dependency on it, under a fresh dev-only version on every `pnpm server:up` and `pnpm server:restart`: the committed major and minor with patch 10000 plus a counter kept in `server/data/dev-pack-version.json` that never goes below the whole hours since 2026-01-01 UTC. The committed manifests stay unchanged; the served ones are generated into `server/data/dev-manifests/`. Restart through `pnpm server:restart`, not `docker restart` or `docker compose restart`, so the version goes up and devices drop their cached copy (0062).
- Start the dev BDS with `pnpm server:up`, not `docker compose up`. It uses NetherNet: TCP 19132 for signaling, and UDP 19140-19155 advertised on the Mac's LAN IP (`BDS_LAN_IP`, detected when unset). Without that advertisement, clients behind Docker's bridge network cannot reach their UDP port. `BDS_TRANSPORT=raknet` falls back to raknet on UDP 19132; ignore its "NetherNet is the only supported transport type" banner (0015). The dev world defaults to flat terrain. `BDS_LEVEL_TYPE=DEFAULT pnpm server:up` generates natural terrain when creating a new world. Use a flat dev world for arena-based in-game tests.
- Mobs spawned with `dimension.spawnEntity` far from players disappear within a tick, so tests use `summon`. `fill` is capped at 32,768 blocks per call (0010).

## Git and pull requests

- Branch names use a type prefix: `feat/`, `fix/`, `refactor/`, `docs/`, `chore/`, `ci/`, `spike/`.
- Commit messages are a single imperative line with no body or trailers, for example `Add Biome for formatting and linting, and run it in CI`. Do not add AI attribution (`Co-Authored-By`, "Generated with ...") to commits or PR descriptions.
- To merge a stacked pull request series once the owner approves, retarget every pull request to `main` and merge only the top one with a merge commit; GitHub marks the others merged. Merging them one by one conflicts on pack versions and shared spec and test numbers, and `main` requires each branch to be up to date.
- Pin exact dependency versions. pnpm's default minimum release age rejects versions published too recently; pick an older release instead of loosening the setting.
- Never commit world data (`server/data/`, `spike/server/data/`), `node_modules/`, or `dist/`.

## Naming and adding a new kind of content

Ship all rides in Yasuflatland Ride: `yasuflatland-ride-minecraft`, with `yasu_ride_bp` and `yasu_ride_rp`; `yasu_ride_test_bp` and `yasu_ride_test_rp` are for development only. The dev container is `yasuflatland-ride-bds` and its world is `yasuflatland-ride-dev`.

House-building parts ship as a separate add-on with their own namespace. Do not change the `yasu_ride` namespace after the first Yasuflatland Ride release (0047).

Use `yasu_ride:<snake_case>` for IDs, properties, groups, and events; the test entity namespace is `yasu_ride_test:`. Geometry names use `geometry.yasu_ride.<name>`, animations use `animation.yasu_ride.<entity>.<name>`, controllers use `controller.<kind>.yasu_ride.<entity>[.<name>]`, and sounds use `yasu_ride.<name>`. Lang keys follow IDs. Item texture shortnames use `yasu_ride_<name>` and the atlas resource pack name is `yasu_ride`. Keep engine-fixed manifest, lang, atlas, and sound definition files at their required paths (0047).

When adding a new kind of content, place its code by the feature boundaries rule above (0046), and:

- Build identifiers with `id()` from `src/infrastructure/shared/identifiers.ts`.
- Put pack files under `<type>/yasu_ride/`, flat below the namespace folder; test entities go under `entities/yasu_ride_test/`. Use the short type suffixes from 0047 (`suv.se.json`, `suv.ce.json`, `suv.ac.json`, ...), and keep every path within 80 characters counting the pack folder (a console limit). `tests/packs/layout.test.ts` enforces this layout and the path length.
- The bulldozer build tools use `yasu_build:` for every ID and `<type>/yasu_build/` for pack files, as an exception to the rule above, until they move to their own add-on (ADR 0178).

# 0248. Treat generated pack files as build outputs

- Status: Proposed
- Acceptance condition: issue #1701 implementation and clean-clone checks pass
- Date: 2026-11-15
- Extends: [0193](0193-shared-texture-tooling.md): generated asset ownership and command integration
- Related: [0015](0015-dev-server-docker-nethernet.md): Resource Pack version checks

## Context

Generated geometry, textures, animations, and block definitions can be recreated from source in `tools/`. Committing them makes design changes grow repository history and obscures the source changes in review. Compact JSON reduces checkout size but still records every regenerated model. Earlier series work supplies a manifest, source templates, and automatic generation before builds and tests.

Alternatives are to keep committing compact files, commit only geometry, or use Git LFS. Compact files still grow history, geometry-only tracking retains the largest generated documents, and LFS adds storage and checkout requirements for reproducible outputs.

## Decision

- Treat every output listed by `tools/run_generators.py --list-outputs --untracked` as an ignored build output. Remove these files from Git's index, retaining local copies. The generated section of `.gitignore` equals this list in order, enforced by `tests/tools/generatedOutputs.test.ts`. Full runner write and `--check` runs collect touched outputs, verify ownership against `tools/generators.json`, and fail on a mismatch before writing a stamp; `--ensure` does not verify ownership.
- Keep renderer outputs marked `tracked: true` committed: `docs/images/` previews, rendered item icons, and the three `pack_icon.png` files. GitHub and pack manifests display these directly. Keep hand-written pack files committed. Remove obsolete generated Linguist attributes and Biome exclusions.
- For generators with both retained and ignored outputs, list the retained patterns from `outputs` in `trackedOutputs`. The camper and bulldozer generators use this for their face-cull policy records ([0256](0256-cull-buried-faces-at-generation.md)).
- `pnpm generate` creates build outputs locally, in CI, and for releases. The local composite action `.github/actions/generated-files` is the single place that lists and restores untracked outputs, `.cache/generated`, and `.cache/atlas-pack` together through `actions/cache@v6`, then ensures generation. The integration workflow runs `generate` first and the `in-game` matrix needs it, so a cold key is generated once per workflow. It owns the key `${{ runner.os }}-generated-${{ steps.paths.outputs.layouts }}-${{ hashFiles('tools/**', 'mise.toml') }}` and takes no inputs. The shell selects `nopack` when `YASU_ATLAS_PACK_CACHE=0` and `pack` otherwise, preventing cache-disabled jobs that write no layouts from saving an immutable entry that cache-enabled jobs can hit. Unit jobs `quick`, `test`, `tools`, `coverage`, `model-others`, and `model-scene`, integration `generate` and `in-game`, and release `build` call it after checkout and toolchain setup, preserving their guards. The cache-path listing uses Python `-I -B` so it cannot add bytecode under `tools/**` before hashing the key. External input changes invalidate the runner fingerprint even on a cache hit. The action exposes `cache-hit` as `'true'` or `'false'` and appends `generated files: cache hit|miss, <N>s` to the job summary, measuring the `pnpm generate` command in seconds. When a previous release tag exists, the release version check creates Python bytecode under `tools/**`, changing the cache key and causing a miss of the main cache.
- Generate once per integration workflow run and share the outputs through the cache; keep generation per job in the unit workflow because a shared job was not cheaper: cold billed seconds did not drop and warm wall-clock results were borderline. See [Generation cost in CI](../specs/testing-and-ci.md#generation-cost-in-ci) for measurements and status. Re-measure when the number of jobs needing generated files changes by more than two, or cold `pnpm generate` exceeds 60 s. A unit test fails if an integration job using the action does not need `generate` directly or transitively.
- Preserve the model job's input filter (0057), excluding generated build paths. `pnpm model:check` ensures freshly generated packs before checking committed previews and icons with the renderer. `pnpm model` forces all generators and refreshes renderings.
- Version checks treat tracked Resource Pack changes or generator-input changes as requiring a version bump (0015), both against the previous release tag and against the pull request base. Build-output removals from older tags do not count as source changes. Untracking build outputs changes no served content by itself, but the migration lands with generator-input changes, so it bumps the Resource Pack version like any other generator change.

## Consequences

Design changes record generator sources and refreshed committed renderings, without multi-megabyte generated pack diffs. Clean clones must generate before reading build outputs; build and Vitest already ensure this. Packaging requires a successful build. A cache saves generation time but is optional for correctness. Tooling-only generator-input changes conservatively require a Resource Pack version bump. Restore retained images from Git or run `pnpm model` if they are missing.

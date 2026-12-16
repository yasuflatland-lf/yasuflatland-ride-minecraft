# 0048. Mutation testing with Stryker, and unused code checks with knip

- Status: Accepted
- Extended by: [0088](0088-keep-the-in-game-test-fixtures-out-of-mutation.md): the files Stryker does not mutate
- Date: 2026-10-12

## Context

Line coverage (0010) shows which code the unit tests run, not whether they would notice that code changing. Property-based tests assert broad properties, so a wrong constant or a flipped comparison can still pass them. Unused files, exports, and dependencies also pile up as forms and features are added (0039), and nothing flags them.

StrykerJS mutates the source and reruns the tests to see which changes survive. Its TypeScript checker drops mutants that do not type-check, so they are not counted as survivors. Both the checker and Stryker's core (which rewrites `tsconfig.json` in its sandbox) load the TypeScript compiler API, but TypeScript 7 is the native compiler and its npm package has no JavaScript API. Stryker tracks TypeScript 7 support in [stryker-js#6110](https://github.com/stryker-mutator/stryker-js/issues/6110), with no plan yet.

The vitest runner 10.0.0 was built against Vitest 4. Under Vitest 5 its per-test filter matches no test, so every covered mutant survives and the run still exits 0 ([stryker-js#6210](https://github.com/stryker-mutator/stryker-js/issues/6210); fixes proposed in [#6214](https://github.com/stryker-mutator/stryker-js/pull/6214) and [#6220](https://github.com/stryker-mutator/stryker-js/pull/6220), not released).

## Decision

- Run StrykerJS with the vitest runner and the TypeScript checker through `pnpm test:mutation`, configured in `stryker.config.mjs`. Mutate everything in `src/` except `src/main.ts` and `src/test-pack/runner.ts`, which only wire up `@minecraft/server`. The HTML report goes to `reports/mutation/`
- List the Stryker plugins explicitly in `plugins`, because pnpm keeps them out of core's own `node_modules`, where the default glob looks
- Give `@stryker-mutator/core` and `@stryker-mutator/typescript-checker` TypeScript 6.0.3 as a dependency through `packageExtensions` in `pnpm-workspace.yaml`, and drop the checker's `typescript` peer through an `overrides` entry there. The `typescript@7` selector of that entry matches the peer range and not the added 6.0.3 dependency, so only the peer goes. Do not use a `.pnpmfile.cjs` hook: Renovate regenerates the lockfile with `--ignore-pnpmfile`, which reverts the hook's changes and fails the frozen install on every npm update. The project itself stays on TypeScript 7
- Patch `@stryker-mutator/vitest-runner` 10.0.0 (`patches/`) to join suite and test names with `>`, trimming each part, as #6214 does. Stryker runs each mutant only against the tests that cover it, selected through Vitest's `testNamePattern`, and Vitest 5 matches that pattern against the names joined with `>`. Unpatched, the runner joins them with spaces, no test matches, and every mutant survives
- Do not run mutation testing in CI. Run it by hand when changing tests or domain logic
- Fail the run below a 60% score (`thresholds.break`). The first run scored 69%, so a far lower score more likely means the runner patch stopped working than that the tests got worse
- Keep Renovate from merging `@stryker-mutator/*` updates automatically, so a person moves or drops the patch and the TypeScript 6 pin with each update
- Run knip through `pnpm lint:unused`, configured in `knip.json`. The full run includes unit tests and the four script declaration entries and ignores the indirect dependency `@swc/core`. The first production run checks files, exports, and types in `src/**/*.ts!`. The `!` suffix marks production project files and entries. Both esbuild bundles count as consumers through `src/main.ts!` and `src/test-pack/runner.ts!`. Knip discovers the host-side test driver from `package.json` in the full run. `knip.production.mjs` adds the driver as an entry for the first production run. Leave dependency checks to the full run because the game supplies `@minecraft/server`, installed here as a devDependency.
- Use `knip.release.mjs` for a second production run that excludes the test pack from the entries and project and omits the host-side test driver. This catches release source used only by the test pack while the other runs still check the test pack itself.
- Set `ignoreExportsUsedInFile` to `true` so unit tests can directly import pure functions and tuning tables used within their defining file. CI runs all three checks after formatting, language, and documentation checks and before type checking and dependency-cruiser.

## Consequences

- Stryker 10.1.1 includes the Vitest 5 test-name separator fix, so the local vitest runner patch was removed when upgrading to that release. The TypeScript 6 settings remain necessary

- The checker type-checks mutants with TypeScript 6, so it can disagree with `pnpm typecheck` on TypeScript 7 behavior. Renovate does not update the 6.0.3 pin in `pnpm-workspace.yaml`; bump it by hand
- Drop both settings once #6110 is resolved and Stryker can use TypeScript 7
- A Renovate update of the vitest runner fails `pnpm install` until the patch is moved to the new version or dropped. Drop it once a fix for #6210 is released. A score below the break threshold with "0.00 tests per mutant" means the patch no longer matches Vitest's naming
- knip fails CI on a new unused file, export, or dependency, including release code used only by tests. Move helpers or expected values shared with in-game scenarios to `src/test-pack/`. Put unit-test-only helpers in their consuming test or `tests/support/`.
- The first run (2026-10-12) took about 1.5 minutes for 1,830 mutants. The checker dropped 598 of them, 248 had no unit test coverage (mostly `src/infrastructure/bedrock`), and the score was 69% overall and 86% of the covered mutants (domain 87%, application 92%)
- Per-test coverage is not fully deterministic: two runs of the same commit differed by two survivors, so compare scores loosely
- Raise the break threshold as the surviving mutants are fixed. Revisit running mutation testing in CI once the runner fixes are released and the workarounds are gone

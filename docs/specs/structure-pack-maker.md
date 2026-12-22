# Structure Pack Maker

- Scope: The static page, its workspace checks, its boundary with the add-on, the pack domain value objects and limits, and pack identity and manifest.
- Verified at: 27819a8a2
- Source: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md), [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md)

## Rules

### Workspace and checks

- Applies to: The private `structure-pack-maker` package in `site/`.
- Rule: `pnpm site:dev` starts Next.js. `pnpm site:build` exports the English page to `site/out/` with trailing slashes, unoptimized images and an optional `SITE_BASE_PATH`. The page shows the Structure Pack Maker heading and a sentence describing the tool. The root type and test commands run each package separately. Full Knip checks both packages. Production Knip checks only the add-on. CI requires the site tests and static build.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, workspace and checks.
- Implementation: `pnpm-workspace.yaml`, `package.json`, `site/package.json`, `site/next.config.ts`, `site/app/`, `site/tsconfig.json`, `site/vitest.config.ts`, `knip.json`, `.github/workflows/unit-test.yml`.
- Verification: Run `pnpm typecheck` before the first build, then `pnpm test`, `pnpm lint:unused` and `pnpm site:build`. Check the title in `site/out/index.html`.

### Boundary between the page and the add-on

- Applies to: Imports and package dependencies.
- Rule: The add-on and page cannot import one another. Domain modules import only domain modules. Application modules can import their own layer, the domain and zod. Library modules cannot import the app, React, React DOM or Next.js. The page pins exact versions and keeps its libraries out of the root manifest.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, independent implementations and page layers.
- Implementation: `.dependency-cruiser.cjs`, `package.json`, `site/package.json`.
- Verification: `pnpm lint:deps` checks imports from `src/`, `site/lib/` and `site/app/` only. It skips `site/tests/` and site configuration files. `site/tests/boundary.test.ts` checks the manifests and rejects `.tsx` and `.jsx` files anywhere under `site/lib/` because JSX can import the React runtime implicitly. `tests/architecture.test.ts` checks all five rules with allowed and forbidden imports, including both directions of the test pack boundary and a type-only React import.

### Names, identifiers and limits

- Applies to: Pure pack domain rules in `site/lib/domain/`.
- Rule: `parsePackName` accepts 1 to 32 characters (`LIMITS.packNameMaxLength`) matching `/^[a-z][a-z0-9_]*$/` and rejects reserved names, checking errors in order: `empty`, `tooLong`, `invalidCharacters`, `reserved`. `RESERVED_PACK_NAMES` contains `minecraft`, `mystructure`, `yasu_build`, `yasu_ride` and `yasu_ride_test`. `parseStructureName` accepts 1 to 64 characters (`LIMITS.structureNameMaxLength`) matching `/^[a-z0-9_-]+$/`, checking `empty`, `tooLong`, `invalidCharacters` in that order. Both parsers preserve valid input exactly. Fallible domain functions report bad input only through `Result<T, E>` (`{ ok: true, value }` or `{ ok: false, error }`), constructed by `ok` and `err`. `suggestStructureName` removes one trailing `.mcstructure` case-insensitively, lowercases the remainder, replaces each run outside `[a-z0-9_-]` with `_` and truncates to 64 characters. It returns a plain string that may be empty. `StructureSize` is a readonly `{ x, y, z }` of numbers. `exceedsEngineLimit` returns true when any axis exceeds `LIMITS.engineMaxSize` (64 x 384 x 64). `packLayout.ts` alone defines the namespace folder layout. `structureId` returns `<pack>:<name>` (at most 97 characters, within the Structure Placer's 128-character limit), and `structurePath` returns `structures/<pack>/<name>.mcstructure`. The branded strings `PackName`, `StructureName` and `StructureId` are created by their respective parsers or identifier constructor. Readonly `PackContents` holds a pack name and a readonly list of readonly `PackStructure` records, each holding a structure name, size and `Uint8Array` bytes. `structureIds` returns one identifier per structure in order. `duplicateIndexes` returns the ascending indexes of every occurrence of each repeated string. `LIMITS` also records `maxStructures: 40`, `maxFileBytes: 33_554_432`, `maxTotalBytes: 134_217_728` and `announceMessageMaxLength: 1800` (characters). No code enforces these four limits yet.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, domain layer and Result. [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) Decision, items 3 and 5 (message length and namespace folder layout).
- Implementation: `site/lib/domain/result.ts`, `site/lib/domain/limits.ts`, `site/lib/domain/packName.ts`, `site/lib/domain/structureName.ts`, `site/lib/domain/structureSize.ts`, `site/lib/domain/packLayout.ts`, `site/lib/domain/packContents.ts`.
- Verification: Run `pnpm --dir site test` (also run by `pnpm test`). The property and example tests are `site/tests/domain/packName.test.ts`, `site/tests/domain/structureName.test.ts`, `site/tests/domain/structureSize.test.ts`, `site/tests/domain/packLayout.test.ts` and `site/tests/domain/packContents.test.ts`.

### Pack identity and manifest

- Applies to: The domain derivations for generated pack identity, version, download name and manifest.
- Rule: Derive stable version-5 UUIDs for the header, data and script modules from the validated pack name using the fixed namespace `1f20d78d-3835-473e-8b42-32be172ea9fd` and the respective `/header`, `/data` and `/script` suffixes, with SHA-1 supplied through a port. Derive the version from UTC as `[year, month * 100 + day, floor(seconds since midnight / 2)]`, where month starts at 1. Versions increase lexicographically for dates at least two seconds apart and can be equal within a two-second interval. Format the download name as `<pack>-<version>.mcpack` with dot-separated, unpadded version components. Build a format-2 manifest with the pack name, a singular or plural structure count description, the derived UUIDs and the same version for the header and both modules. Declare the data module and the JavaScript script module at `scripts/announce.js`, minimum engine version `[1, 21, 100]` and `@minecraft/server` version `2.2.0`.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, domain rules; [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) M2 finding and Decision 6.
- Implementation: `site/lib/domain/packIdentity.ts`, `site/lib/domain/packVersion.ts`, `site/lib/domain/manifest.ts`.
- Verification: `site/tests/domain/packIdentity.test.ts` checks known UUIDs, uniqueness, format and stability; `site/tests/domain/packVersion.test.ts` checks UTC examples, ordering, component bounds and file naming; `site/tests/domain/manifest.test.ts` checks the manifest shape, singular description and engine values against the add-on manifest.

## Open issues

- Publication and generated pack checks on iPad and a Realm remain pending.
- The page does not yet use the domain value objects or validate pack contents.
- ADR 0274 says generated packs announce their structure identifiers by script event after world load and on request, and the add-on receives the announcement; the implementation has neither the pack generator (`site/lib/`) nor the announcement receiver (`src/infrastructure/build/`) yet; the ADR needs an edit or a superseding ADR if that remains the case.

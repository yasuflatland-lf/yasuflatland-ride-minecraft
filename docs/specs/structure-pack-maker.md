# Structure Pack Maker

- Scope: The static page, its workspace checks and its boundary with the add-on.
- Verified at: 52a5480c4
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

### Reading a structure file

- Applies to: The bytes of a selected `.mcstructure` file.
- Rule: Read uncompressed little-endian NBT locally. Skip the root compound's name and walk its entries in order until the end tag or both `format_version` and `size` have been read. Do not read bytes after both entries. A file cut off or damaged after them still gives the size. Skip unrelated payloads without copying them. The root is level 0 and each nested list or compound adds one level. Report the first applicable error in this order: `notNbt`, `truncated`, `wrongFormatVersion`, `missingSize`, `invalidSize`. An empty file or a file whose first byte is not the compound tag (10) gives `notNbt`. An unknown tag, negative length or count, nonempty list of end tags or nesting beyond level 64 gives `notNbt`. Running out of bytes after the compound tag gives `truncated`. A missing version or anything other than an int of value 1 gives `wrongFormatVersion`. An absent size gives `missingSize`. A size other than a list of three positive ints gives `invalidSize`. Return the dimensions in x, y, z order even when they exceed the engine limit.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, local file processing and pure domain rules.
- Implementation: `site/lib/domain/structureFile.ts`.
- Verification: `site/tests/domain/structureFile.test.ts` checks header order, early stopping, skipped payloads, depth, malformed inputs and error priority. It checks arbitrary bytes, every proper prefix of generated files and dimension round trips with fast-check.

## Open issues

- Publication and generated pack checks on iPad and a Realm remain pending.
- ADR 0274 says generated packs announce their structure identifiers by script event after world load and on request. The page (`site/`) does not yet generate packs, and the add-on (`src/infrastructure/build/`) does not yet receive the announcement.

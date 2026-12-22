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

### Pack identity and manifest

- Applies to: The domain derivations for generated pack identity, version, download name and manifest.
- Rule: Derive stable version-5 UUIDs for the header, data and script modules from the validated pack name using the fixed namespace `1f20d78d-3835-473e-8b42-32be172ea9fd` and the respective `/header`, `/data` and `/script` suffixes, with SHA-1 supplied through a port. Derive the version from UTC as `[year, month * 100 + day, floor(seconds since midnight / 2)]`, where month starts at 1. Versions increase lexicographically for dates at least two seconds apart and can be equal within a two-second interval. Format the download name as `<pack>-<version>.mcpack` with dot-separated, unpadded version components. Build a format-2 manifest with the pack name, a singular or plural structure count description, the derived UUIDs and the same version for the header and both modules. Declare the data module and the JavaScript script module at `scripts/announce.js`, minimum engine version `[1, 21, 100]` and `@minecraft/server` version `2.2.0`.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, domain rules; [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) M2 finding and Decision 6.
- Implementation: `site/lib/domain/packIdentity.ts`, `site/lib/domain/packVersion.ts`, `site/lib/domain/manifest.ts`.
- Verification: `site/tests/domain/packIdentity.test.ts` checks known UUIDs, uniqueness, format and stability; `site/tests/domain/packVersion.test.ts` checks UTC examples, ordering, component bounds and file naming; `site/tests/domain/manifest.test.ts` checks the manifest shape, singular description and engine values against the add-on manifest.

### Announcement

- Applies to: The announcement message and script generators in the page domain.
- Rule: The domain serializes structure identifiers in order into JSON messages of the form `{"v":1,"ids":[...]}`. Each message holds as many identifiers as fit within 1,800 characters, and an empty list produces no messages. The generated `scripts/announce.js` source embeds the messages as data and subscribes to world load and `yasu_build:list_structures` requests to send them through `yasu_build:structures`.
- Agreement: Proposed
- Basis: [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) Decision, announcement messages and script template.
- Implementation: `site/lib/domain/announcement.ts`.
- Verification: `site/tests/domain/announcement.test.ts` checks the message format, order, greedy splitting and exact length boundary, and evaluates the script with fake event subscriptions and sends.

### Generated pack

- Applies to: Building a `.mcpack` archive from validated pack contents in the page application layer.
- Rule: Write the UTF-8 `manifest.json` with two-space indentation and a trailing newline, then the UTF-8 `scripts/announce.js`, then `structures/<pack>/<name>.mcstructure` for each structure in input order with its bytes unchanged. Use relative archive paths with forward slashes. Compress the ZIP at level 6 with each entry's modification time set to the supplied build time. The same contents, build time and time zone produce byte-identical archives. Return the derived pack file name, archive bytes and structure identifiers. Supply SHA-1 and archive writing through ports.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, page layers; [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) Decision, namespace layout, version and announcement script.
- Implementation: `site/lib/application/buildPack.ts`, `site/lib/infrastructure/zipArchive.ts`, `site/lib/infrastructure/webCryptoSha1.ts`.
- Verification: `site/tests/application/buildPack.test.ts` checks the file name, archive contents, order and deterministic bytes; `site/tests/infrastructure/zipArchive.test.ts` checks entry order, compression level, modification times and empty files; `site/tests/infrastructure/webCryptoSha1.test.ts` checks digests against Node SHA-1.

## Open issues

- Publication and generated pack checks on iPad and a Realm remain pending.
- ADR 0274 says generated packs announce their structure identifiers by script event after world load and on request. The page application layer can build pack bytes, but the page does not yet offer a download, and the add-on (`src/infrastructure/build/`) does not yet receive the announcement.

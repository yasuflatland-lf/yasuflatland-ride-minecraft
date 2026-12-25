# Structure Pack Maker

- Scope: The static page's visual design, layout and behavior, workspace checks, the boundary with the add-on, pack domain value objects and limits, reading structure files, input validation, pack identity and manifest, structure announcements, and pack generation and download.
- Verified at: 8b68db980
- Source: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md), [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md)

## Rules

### Workspace and checks

- Applies to: The private `structure-pack-maker` package in `site/`.
- Rule: `pnpm site:dev` starts Next.js. `pnpm site:build` exports the English page to `site/out/` with trailing slashes, unoptimized images and an optional `SITE_BASE_PATH`. The root type and test commands run each package separately. Full Knip checks both packages. Production Knip checks only the add-on. CI requires the site tests and static build.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, workspace and checks.
- Implementation: `pnpm-workspace.yaml`, `package.json`, `site/package.json`, `site/next.config.ts`, `site/app/`, `site/tsconfig.json`, `site/vitest.config.ts`, `knip.json`, `.github/workflows/unit-test.yml`.
- Verification: Run `pnpm typecheck` before the first build, then `pnpm test`, `pnpm lint:unused` and `pnpm site:build`. Check the title in `site/out/index.html`.

### Boundary between the page and the add-on

- Applies to: Imports and package dependencies.
- Rule: The add-on and page cannot import one another. A test under the root `tests/` folder may import both sides to check their contract. Domain modules import only domain modules. Application modules can import their own layer, the domain and zod. Library modules cannot import the app, React, React DOM or Next.js. The page pins exact versions and keeps its libraries out of the root manifest.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, independent implementations and page layers.
- Implementation: `.dependency-cruiser.cjs`, `package.json`, `site/package.json`.
- Verification: `pnpm lint:deps` checks imports from `src/`, `site/lib/` and `site/app/` only. It skips `site/tests/` and site configuration files. `site/tests/boundary.test.ts` checks the manifests and rejects `.tsx` and `.jsx` files anywhere under `site/lib/` because JSX can import the React runtime implicitly. `tests/architecture.test.ts` checks all five rules with allowed and forbidden imports, including both directions of the test pack boundary and a type-only React import.

### Names, identifiers and limits

- Applies to: Pure pack domain rules in `site/lib/domain/`.
- Rule: `parsePackName` accepts 1 to 32 characters (`LIMITS.packNameMaxLength`) matching `/^[a-z][a-z0-9_]*$/` and rejects reserved names, checking errors in order: `empty`, `tooLong`, `invalidCharacters`, `reserved`. `RESERVED_PACK_NAMES` contains `minecraft`, `mystructure`, `yasu_build`, `yasu_ride` and `yasu_ride_test`. `parseStructureName` accepts 1 to 64 characters (`LIMITS.structureNameMaxLength`) matching `/^[a-z0-9_-]+$/`, checking `empty`, `tooLong`, `invalidCharacters` in that order. Both parsers preserve valid input exactly. Fallible domain functions report bad input only through `Result<T, E>` (`{ ok: true, value }` or `{ ok: false, error }`), constructed by `ok` and `err`. `suggestStructureName` removes one trailing `.mcstructure` case-insensitively, lowercases the remainder, replaces each run outside `[a-z0-9_-]` with `_` and truncates to 64 characters. When the result has no letter or digit it returns `structure_<n>` with the smallest `n` from 1 that no row in the table uses. It returns a plain string that `parseStructureName` accepts. `StructureSize` is a readonly `{ x, y, z }` of numbers. `exceedsEngineLimit` returns true when any axis exceeds `LIMITS.engineMaxSize` (64 x 384 x 64). `packLayout.ts` alone defines the namespace folder layout. `structureId` returns `<pack>:<name>` (at most 97 characters, within the Structure Placer's 128-character limit), and `structurePath` returns `structures/<pack>/<name>.mcstructure`. The branded strings `PackName`, `StructureName` and `StructureId` are created by their respective parsers or identifier constructor. Readonly `PackContents` holds a pack name and a readonly list of readonly `PackStructure` records, each holding a structure name, size and `Uint8Array` bytes. `structureIds` returns one identifier per structure in order. `duplicateIndexes` returns the ascending indexes of every occurrence of each repeated string. `LIMITS` also records `maxStructures: 100`, `maxFileBytes: 33_554_432`, `maxTotalBytes: 134_217_728` and `announceMessageMaxLength: 1800` (characters). The announcement generator enforces the message length limit. The page admits files against the structure count and total byte length limits before reading them (`admitFiles`), and the application input schema checks all three limits again as described under Input validation.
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

### Announcement

- Applies to: The announcement message and script generators in the page domain.
- Rule: The domain serializes structure identifiers in order into JSON messages of the form `{"v":1,"ids":[...]}`. Each message holds as many identifiers as fit within 1,800 characters, and an empty list produces no messages. The generated `scripts/announce.js` source embeds the messages as data and subscribes to world load and `yasu_build:list_structures` requests to send them through `yasu_build:structures`.
- Agreement: Proposed
- Basis: [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) Decision, announcement messages and script template.
- Implementation: `site/lib/domain/announcement.ts`.
- Verification: `site/tests/domain/announcement.test.ts` checks the message format, order, greedy splitting and exact length boundary, and evaluates the script with fake event subscriptions and sends. `tests/contract/structureAnnouncement.test.ts` builds messages with the page code and reads them with the add-on parser, and pins the event ids, the version and the name and count limits of both sides.

### Generated pack

- Applies to: Building a `.mcpack` archive from validated pack contents in the page application layer.
- Rule: Write the UTF-8 `manifest.json` with two-space indentation and a trailing newline, then the UTF-8 `scripts/announce.js`, then `structures/<pack>/<name>.mcstructure` for each structure in input order with its bytes unchanged. Use relative archive paths with forward slashes. Compress the ZIP at level 6 with each entry's modification time set to the supplied build time. The same contents, build time and time zone produce byte-identical archives. Return the derived pack file name, archive bytes and structure identifiers. Supply SHA-1 and archive writing through ports.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, page layers; [0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) Decision, namespace layout, version and announcement script.
- Implementation: `site/lib/application/buildPack.ts`, `site/lib/infrastructure/zipArchive.ts`, `site/lib/infrastructure/webCryptoSha1.ts`.
- Verification: `site/tests/application/buildPack.test.ts` checks the file name, archive contents, order and deterministic bytes; `site/tests/infrastructure/zipArchive.test.ts` checks entry order, compression level, modification times and empty files; `site/tests/infrastructure/webCryptoSha1.test.ts` checks digests against Node SHA-1.

### Reading a structure file

- Applies to: The bytes of a selected `.mcstructure` file.
- Rule: Read uncompressed little-endian NBT locally. Skip the root compound's name and walk its entries in order until the end tag or both `format_version` and `size` have been read. Do not read bytes after both entries. A file cut off or damaged after them still gives the size. Skip unrelated payloads without copying them. The root is level 0 and each nested list or compound adds one level. Report the first applicable error in this order: `notNbt`, `truncated`, `wrongFormatVersion`, `missingSize`, `invalidSize`. An empty file or a file whose first byte is not the compound tag (10) gives `notNbt`. An unknown tag, negative length or count, nonempty list of end tags or nesting beyond level 64 gives `notNbt`. Running out of bytes after the compound tag gives `truncated`. A missing version or anything other than an int of value 1 gives `wrongFormatVersion`. An absent size gives `missingSize`. A size other than a list of three positive ints gives `invalidSize`. Return the dimensions in x, y, z order even when they exceed the engine limit.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, local file processing and pure domain rules.
- Implementation: `site/lib/domain/structureFile.ts`.
- Verification: `site/tests/domain/structureFile.test.ts` checks header order, early stopping, skipped payloads, depth, malformed inputs and error priority. It checks arbitrary bytes, every proper prefix of generated files and dimension round trips with fast-check.

### Input validation

- Applies to: The form model in `site/lib/application/` used by the page.
- Rule: A single parse reports all applicable issues and returns `PackContents` only on success.
  - `admitFiles` admits the longest incoming prefix that fits alongside existing rows, counting all on-disk bytes including unread files, returns one read flag per admitted file (true only for a case-insensitive `.mcstructure` suffix and at most `LIMITS.maxFileBytes` bytes), and sets `notAdded` to null or the remaining count and first violated limit (`tooMany` above `LIMITS.maxStructures` takes precedence over `totalTooLarge` above `LIMITS.maxTotalBytes`).
  - At `["packName"]`, report `packName.empty` for an empty name, `packName.tooLong` above `LIMITS.packNameMaxLength`, `packName.invalidCharacters` for a name outside the pack name pattern or `packName.reserved` for a reserved name. Use the first error from `parsePackName`.
  - At `["structures"]`, report `structures.empty` for no rows, `structures.tooMany` above `LIMITS.maxStructures` rows and `structures.totalTooLarge` when the sum of all on-disk byte lengths exceeds `LIMITS.maxTotalBytes`.
  - At `["structures", i, "name"]`, use the first error from `parseStructureName`. Report `structure.name.empty` for an empty name, `structure.name.tooLong` above `LIMITS.structureNameMaxLength` or `structure.name.invalidCharacters` for a name outside the structure name pattern. Report `structure.name.duplicate` on every row sharing a valid name.
  - At `["structures", i, "file"]`, report only the first applicable code in this order. Use `structure.file.wrongExtension` unless the file name ends in `.mcstructure` ignoring case, then `structure.file.tooLarge` if its on-disk byte length exceeds `LIMITS.maxFileBytes`. Only after both checks pass, read the size and report `structure.file.unreadable` for any read error.
  - Name and file checks are independent. A size above the engine limit sets `oversize` without producing an issue. The row view holds its identifier whenever both name parsers succeed, including for duplicate names.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, application form model and local file processing.
- Implementation: `site/lib/application/fileAdmission.ts`, `site/lib/application/packInput.ts`, `site/lib/application/packMakerState.ts`, `site/lib/application/packMakerView.ts`.
- Verification: `site/tests/application/fileAdmission.test.ts` checks admission limits and read flags against the schema. `site/tests/application/packInput.test.ts` checks codes, paths, limits and parsed contents. `site/tests/application/packMakerState.test.ts` checks edits and key allocation. `site/tests/application/packMakerView.test.ts` checks identifiers, sizes and error placement.

### Page behavior

- Applies to: File selection, editing and download in Structure Pack Maker.
- Rule: Keep all file bytes, file names and pack names in the browser.
  - Accept multiple files by drop or through Choose files. Allow the same file to be selected again. Append batches in selection order. Preserve file order within each batch and on-disk lengths. Before reading, admit the files of a batch in order while the table stays within `LIMITS.maxStructures` rows and `LIMITS.maxTotalBytes` bytes; leave the rest out and show a note with their count. Among admitted files, skip reading those above `LIMITS.maxFileBytes` or without the `.mcstructure` extension, and use empty bytes for skipped or failed reads.
  - Show a removable row per file with its editable suggested name, identifier when available, dimensions or `-`, and file size in KB or MB. Include the file name in the name input's accessible label. Hide the table when empty.
  - Validate on every change. Show field errors next to their inputs and list errors above Download pack. Leave an empty pack name and empty list silent. Show a note for dimensions above the engine limit.
  - Enable Download pack only for valid contents. Keep it disabled while reading files or building the pack. Build the versioned `.mcpack` locally, show Building... only while building and report success or failure. Advise users to remove an older pack before importing an update.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, local file processing and page layers.
- Implementation: `site/app/page.tsx`, `site/app/components/packMaker/`, `site/app/components/ui/`.
- Verification: `site/tests/app/readFiles.test.ts` checks skipped, failed and omitted reads. `site/tests/app/messages.test.ts` checks issue messages, limits and formatting. In a browser, add three structures, create and fix a duplicate name, add and remove a text file, enter `house_pack` and inspect the downloaded archive. See the [device checks](../manual-test.md#structure-pack-maker).

### Look

- Applies to: The static page and its shared UI parts.
- Rule: The page follows the [design source](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/spacex/DESIGN.md) with a black canvas, white text, uppercase display type, outlined pill buttons and no accent color, shadow, blur, glow or gradient. The page deviates from the design source by having no photography or video. The D-DIN regular (family `D-DIN`, weight 400) and bold (family `D-DIN-Bold`, weight 700) cuts are bundled under the SIL Open Font License 1.1, with the license text at `site/public/fonts/LICENSE.txt`. Both fonts are self-hosted from the page's own origin, with no request to a font service or CDN. The dark color scheme is fixed. The tokens are:
  - Colors: `--color-canvas` (#000000), `--color-surface` (#0a0a0a), `--color-hairline` (#3a3a3f), `--color-text` (#ffffff), `--color-text-mute` (#f0f0fa), `--color-field` (#ffffff), `--color-field-text` (#000000), `--color-field-hairline` (#e0e0e8), and `--color-hover` (#f0f0fa).
  - Fonts: `--font-display` ("D-DIN-Bold", "Arial Narrow", Arial, Verdana, sans-serif) and `--font-body` ("D-DIN", Arial, Verdana, sans-serif).
  - Spacing: `--space-xxs` (4px), `--space-xs` (8px), `--space-sm` (12px), `--space-md` (16px), `--space-lg` (18px), `--space-xl` (24px), `--space-xxl` (32px), and `--space-huge` (48px).
  - Radii: `--radius-field` (4px), `--radius-panel` (8px), and `--radius-pill` (32px).
  - Type sizes: Display (48px, 40px below 600px), Body (16px), Button (13.008px), Eyebrow (12px), and Caption (13.008px).
  - Field messages begin with `ERROR` or `NOTE` in Eyebrow style. Both use the same text color. `TextLink` is an underlined text button without a border or background. The drop band border turns `--color-text` while files are dragged over it.
  - The centered column is at most 720px wide with 20px side padding and 48px between bands. It contains the Structure Pack Maker heading and a two-sentence introduction, outlined drop band with Choose files, structure table when files are present, pack name panel with an input and hint, download band with a Download pack button and an update notice, and footer with the privacy statement and underlined source link. The introduction describes the tool and explains that the Structure Placer lists the pack under its pack name. The heading, introduction and footer are centered. The controls have visible keyboard focus styles. Below 600px, each structure row stacks its cells.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, static page.
- Implementation: `site/app/styles/tokens.css`, `site/app/styles/fonts.css`, `site/public/fonts/`, `site/app/globals.css`, `site/app/components/ui/`, `site/app/components/packMaker/`, `site/app/page.tsx`, `site/app/layout.tsx`.
- Verification: `site/tests/fonts.test.ts` checks the bundled WOFF2 signatures and license file. Run `pnpm site:build` with and without `SITE_BASE_PATH=/yasuflatland-ride-minecraft` and check that each exported font URL resolves to a byte-identical font file in `site/out/`. Check the static text in `site/out/index.html`. Inspect the layout at desktop and phone widths, including 320px for horizontal overflow.

### Publishing

- Applies to: The GitHub Pages deployment of Structure Pack Maker.
- Rule: Publish Structure Pack Maker at [https://yasuflatland-lf.github.io/yasuflatland-ride-minecraft/](https://yasuflatland-lf.github.io/yasuflatland-ride-minecraft/). The Pages workflow runs on pushes to `main` that change `site/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `mise.toml` or `.github/workflows/site-pages.yml`, and on manual dispatch. It never runs on pull requests. Publish the static export in `site/out/` built with `SITE_BASE_PATH=/yasuflatland-ride-minecraft`. The build fails if `site/out/index.html` is missing, and the published export includes an empty `site/out/.nojekyll`. See [Structure Pack Maker Pages workflow](testing-and-ci.md#structure-pack-maker-pages-workflow) for the workflow mechanics.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, static export for GitHub Pages.
- Implementation: `.github/workflows/site-pages.yml`, `site/next.config.ts`.
- Verification: Build with `SITE_BASE_PATH=/yasuflatland-ride-minecraft` and check the local asset URLs in the exported HTML and CSS. Not verified: the page at the published URL.

## Open issues

- Publication and generated pack checks on iPad and a Realm remain pending.

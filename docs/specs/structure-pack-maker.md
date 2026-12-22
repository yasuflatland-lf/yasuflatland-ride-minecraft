# Structure Pack Maker

- Scope: The static page, its workspace checks and its boundary with the add-on.
- Verified at: 52a5480c4
- Source: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md)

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
- Rule: The add-on and page cannot import one another. Domain modules import only domain modules. Application modules can import their own layer, the domain and zod. Library modules cannot import the app, React, React DOM or Next.js. The page pins exact versions and keeps its libraries out of the root manifest.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, independent implementations and page layers.
- Implementation: `.dependency-cruiser.cjs`, `package.json`, `site/package.json`.
- Verification: `pnpm lint:deps` checks imports from `src/`, `site/lib/` and `site/app/` only. It skips `site/tests/` and site configuration files. `site/tests/boundary.test.ts` checks the manifests and rejects `.tsx` and `.jsx` files anywhere under `site/lib/` because JSX can import the React runtime implicitly. `tests/architecture.test.ts` checks all five rules with allowed and forbidden imports, including both directions of the test pack boundary and a type-only React import.

### Look

- Applies to: The static page and its shared UI parts.
- Rule: The page follows the [design source](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/spacex/DESIGN.md) with a black canvas, white text, uppercase display type, outlined pill buttons and no accent color, shadow, blur, glow or gradient. The page deviates from the design source by having no photography or video. The D-DIN regular (family `D-DIN`, weight 400) and bold (family `D-DIN-Bold`, weight 700) cuts are bundled under the SIL Open Font License 1.1, with the license text at `site/public/fonts/LICENSE.txt`. Both fonts are self-hosted from the page's own origin, with no request to a font service or CDN. The dark color scheme is fixed. The tokens are:
  - Colors: `--color-canvas` (#000000), `--color-surface` (#0a0a0a), `--color-hairline` (#3a3a3f), `--color-text` (#ffffff), `--color-text-mute` (#f0f0fa), `--color-field` (#ffffff), `--color-field-text` (#000000), `--color-field-hairline` (#e0e0e8), and `--color-hover` (#f0f0fa).
  - Fonts: `--font-display` ("D-DIN-Bold", "Arial Narrow", Arial, Verdana, sans-serif) and `--font-body` ("D-DIN", Arial, Verdana, sans-serif).
  - Spacing: `--space-xxs` (4px), `--space-xs` (8px), `--space-sm` (12px), `--space-md` (16px), `--space-lg` (18px), `--space-xl` (24px), `--space-xxl` (32px), and `--space-huge` (48px).
  - Radii: `--radius-field` (4px), `--radius-panel` (8px), and `--radius-pill` (32px).
  - Type sizes: Display (48px, 40px below 600px), Body (16px), Button (13.008px), Eyebrow (12px), and Caption (13.008px).
  - The centered column is at most 720px wide with 20px side padding and 48px between bands. It contains the heading and introduction, outlined drop band with Choose files, pack name panel with a disabled input and hint, disabled Download pack button, and footer with the privacy statement and underlined source link. The controls have visible keyboard focus styles and the page has no file selection or download behavior.
- Agreement: Proposed
- Basis: [0273](../adr/0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md) Decision, static page.
- Implementation: `site/app/styles/tokens.css`, `site/app/styles/fonts.css`, `site/public/fonts/`, `site/app/globals.css`, `site/app/components/ui/`, `site/app/page.tsx`, `site/app/layout.tsx`.
- Verification: `site/tests/fonts.test.ts` checks the bundled WOFF2 signatures and license file. Run `pnpm site:build` with and without `SITE_BASE_PATH=/yasuflatland-ride-minecraft` and check that each exported font URL resolves to a byte-identical font file in `site/out/`. Check the static text in `site/out/index.html`. Inspect the layout at desktop and phone widths, including 320px for horizontal overflow.

## Open issues

- Publication and generated pack checks on iPad and a Realm remain pending.

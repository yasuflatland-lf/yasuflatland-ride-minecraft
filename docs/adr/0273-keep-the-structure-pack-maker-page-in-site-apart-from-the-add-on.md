# 0273. Keep the Structure Pack Maker page in site/ apart from the add-on

- Status: Proposed
- Acceptance condition: Publish the page and verify a generated pack on iPad and a Realm.
- Date: 2026-12-22
- Related: [0272](0272-place-loaded-structures-centered-in-front-of-the-player.md)

## Context

The owner plays on Realms and in local iPad worlds. The engine can place a known structure but cannot list another pack's structures (0272). Preparing a pack outside the game lets it announce the identifiers it contains. A web page works on the iPad without installing a tool.

## Decision

Keep Structure Pack Maker in this repository as the private pnpm workspace `site/`. Export the Next.js App Router page as static files in `site/out/` for GitHub Pages. Process selected files entirely in the browser. Never transmit their names or bytes.

The add-on ships no page code. Neither side imports the other. They share only the announcement contract of ADR 0274, and each defines the constants independently. Use relative imports within the page and mirror the library layout in `site/tests/`.

- `site/lib/domain/` holds value objects and pure rules. Import only domain modules. Use JavaScript built-ins and return a Result for fallible operations. Never throw for bad input or use browser APIs, crypto or libraries here.
- `site/lib/application/` holds use cases, the form model and ports. It may import the domain and zod.
- `site/lib/infrastructure/` implements ports using the domain, application, fflate and, where needed, crypto.subtle.
- `site/app/` holds pages and React components. It may import any library layer. Keep browser APIs here apart from the cryptography exception above.

Run the two packages' type checks and tests separately from the root commands. Check imports together with dependency-cruiser and include the page in the full Knip run. Keep production Knip checks specific to the add-on. Require the site test and static build job in CI.

## Consequences

Every CI job that installs workspace dependencies also installs the page's dependencies. Once publishing is enabled, Renovate automerges of minor and patch updates redeploy the page. The required `site` job guards those updates. Independent constants can drift, so check both implementations when the announcement contract changes.

Next.js 16.5.3 built the static export with TypeScript 7.1.2, the same version as the root. The page type-checks before Next.js generates `next-env.d.ts`.

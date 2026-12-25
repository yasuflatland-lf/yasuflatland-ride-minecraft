// Architecture rules (ADR 0012, 0046, 0055, 0065, 0072, 0090, 0221, 0273), checked by `pnpm lint:deps`.
const LAYER = "(?:domain|application|infrastructure)";
// The test pack sits outside the add-on layers but must respect the site boundary.
const TEST_PACK = "^src/test-pack/";
const KINDS = "^src/domain/vehicle/kinds/";

// Match both unresolved package names and pnpm paths ending in node_modules/<name>.
const packagePath = (name) =>
  `(?:^|/node_modules/|^node_modules/)(?:${name})(?:/|$)`;

module.exports = {
  forbidden: [
    {
      name: "addon-imports-site",
      comment: "The add-on and test pack cannot import the page (ADR 0273).",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^site/" },
    },
    {
      name: "site-imports-addon",
      comment: "The page cannot import add-on code or tooling (ADR 0273).",
      severity: "error",
      from: { path: "^site/" },
      to: { path: "^(?:src|packs|tools|scripts)/" },
    },
    {
      name: "site-domain-imports-outside",
      comment: "Page domain modules import only their own layer (ADR 0273).",
      severity: "error",
      from: { path: "^site/lib/domain/" },
      to: { pathNot: "^site/lib/domain/" },
    },
    {
      name: "site-application-imports-outside",
      comment:
        "Page application modules import only their layer, the domain and zod (ADR 0273).",
      severity: "error",
      from: { path: "^site/lib/application/" },
      to: {
        pathNot: ["^site/lib/(?:domain|application)/", packagePath("zod")],
      },
    },
    {
      name: "site-lib-imports-app",
      comment: "Keep React, React DOM and Next.js in site/app/ (ADR 0273).",
      severity: "error",
      from: { path: "^site/lib/" },
      to: { path: ["^site/app/", packagePath("react|react-dom|next")] },
    },
    {
      name: "domain-imports-outer-layer",
      comment:
        "The domain imports neither application, infrastructure, nor @minecraft/ (ADR 0012).",
      severity: "error",
      from: { path: "^src/domain/" },
      to: {
        path: ["^src/(?:application|infrastructure)/", "(?:^|/)@minecraft/"],
      },
    },
    {
      name: "application-imports-infrastructure",
      comment:
        "The application imports neither infrastructure nor @minecraft/ (ADR 0012).",
      severity: "error",
      from: { path: "^src/application/" },
      to: { path: ["^src/infrastructure/", "(?:^|/)@minecraft/"] },
    },
    {
      name: "unstable-minecraft-module",
      severity: "error",
      from: { path: "^src/" },
      to: {
        path: packagePath("@minecraft/[^/]+"),
        pathNot: packagePath("@minecraft/(?:server|server-ui|vanilla-data)"),
      },
    },
    {
      name: "layer-imports-test-pack",
      comment:
        "The layers never import the in-game test pack; the test pack imports the layers (ADR 0065).",
      severity: "error",
      from: { path: `^src/${LAYER}/` },
      to: { path: TEST_PACK },
    },
    {
      name: "nothing-imports-main",
      severity: "error",
      from: {},
      to: { path: "^src/main\\.ts$" },
    },
    {
      name: "only-main-imports-bootstrap",
      severity: "error",
      from: { pathNot: "^src/main\\.ts$" },
      to: { path: "^src/infrastructure/bootstrap\\.ts$" },
    },
    {
      name: "main-imports-only-bootstrap",
      comment: "src/main.ts only calls bootstrap() (ADR 0012).",
      severity: "error",
      from: { path: "^src/main\\.ts$" },
      to: { pathNot: "^src/infrastructure/bootstrap\\.ts$" },
    },
    {
      name: "feature-imports-other-feature",
      comment:
        "A feature imports only itself and shared/; shared/ imports no feature (ADR 0046).",
      severity: "error",
      from: { path: `^src/${LAYER}/([^/]+)/` },
      to: {
        path: `^src/${LAYER}/[^/]+/`,
        pathNot: `^src/${LAYER}/(?:$1|shared)/`,
      },
    },
    {
      name: "shared-engine-is-a-leaf",
      severity: "error",
      from: { path: "^src/infrastructure/shared/engine/" },
      to: {
        path: "^src/infrastructure/shared/",
        pathNot: "^src/infrastructure/shared/(?:engine/|identifiers\\.ts$)",
      },
    },
    {
      name: "shared-gear-is-top",
      severity: "error",
      from: {
        path: "^src/infrastructure/shared/(?:engine|laid|forms|switches)/",
      },
      to: { path: "^src/infrastructure/shared/gear/" },
    },
    {
      name: "kind-imports-other-kind",
      comment:
        "One kind never imports another; kinds/index.ts wires them all (ADR 0055).",
      severity: "error",
      from: { path: `${KINDS}([^/]+)/` },
      to: { path: KINDS, pathNot: `${KINDS}$1/` },
    },
    {
      name: "core-imports-kind",
      comment: "The core and motion/ never import kinds/ (ADR 0055).",
      severity: "error",
      from: { path: "^src/domain/vehicle/", pathNot: KINDS },
      to: { path: KINDS },
    },
    {
      name: "bootstrap-imports-kind",
      comment:
        "Bootstrap wires features and the vehicle installer wires kinds (ADR 0221).",
      severity: "error",
      from: { path: "^src/infrastructure/bootstrap\\.ts$" },
      to: { path: "^src/infrastructure/vehicle/kinds/" },
    },
    {
      name: "infrastructure-core-imports-kind",
      comment: "Only install.ts wires infrastructure kinds (ADR 0221).",
      severity: "error",
      from: {
        path: "^src/infrastructure/vehicle/",
        pathNot: "^src/infrastructure/vehicle/(?:kinds/|install\\.ts$)",
      },
      to: { path: "^src/infrastructure/vehicle/kinds/" },
    },
    {
      name: "infrastructure-kind-imports-install",
      severity: "error",
      from: { path: "^src/infrastructure/vehicle/kinds/" },
      to: { path: "^src/infrastructure/vehicle/install\\.ts$" },
    },
    {
      name: "infrastructure-kind-imports-other-kind",
      comment: "Infrastructure kinds never import each other (ADR 0221).",
      severity: "error",
      from: { path: "^src/infrastructure/vehicle/kinds/([^/]+)/" },
      to: {
        path: "^src/infrastructure/vehicle/kinds/",
        pathNot: "^src/infrastructure/vehicle/kinds/$1/",
      },
    },
    {
      name: "core-imports-motion",
      comment:
        "The core, including its subfolders, never imports motion/ (ADR 0055, 0090).",
      severity: "error",
      from: {
        path: "^src/domain/vehicle/",
        pathNot: "^src/domain/vehicle/(?:kinds|motion)/",
      },
      to: { path: "^src/domain/vehicle/motion/" },
    },
    {
      name: "outer-layer-imports-kind",
      comment:
        "Application and infrastructure reach kinds/ only through kinds/index.ts (ADR 0055).",
      severity: "error",
      // A kind's test hooks may read that kind's domain files; they are compiled out of the release.
      from: {
        path: "^src/(?:application|infrastructure)/",
        pathNot: "/testHooks/",
      },
      to: { path: KINDS, pathNot: `${KINDS}index\\.ts$` },
    },
    {
      name: "outer-layer-imports-motion",
      comment:
        "Application and infrastructure reach motion/ only through a kind (ADR 0072).",
      severity: "error",
      from: { path: "^src/(?:application|infrastructure)/" },
      to: { path: "^src/domain/vehicle/motion/" },
    },
    {
      name: "kind-names-import-nothing",
      comment: "kind.ts imports nothing, not even a package (ADR 0055).",
      severity: "error",
      from: { path: "^src/domain/vehicle/kind\\.ts$" },
      to: {},
    },
    {
      name: "no-circular",
      severity: "error",
      from: { path: "^src/domain/build/" },
      to: {
        path: "^src/domain/build/",
        circular: true,
        viaOnly: { pathNot: TEST_PACK },
      },
    },
    {
      name: "not-resolvable",
      comment:
        "An import that does not resolve would slip past every rule above.",
      severity: "error",
      from: { pathNot: TEST_PACK },
      to: { couldNotResolve: true },
    },
  ],
  options: {
    // typescript 7 has no JS API, so dependency-cruiser parses .ts with swc (ADR 0065).
    parser: "swc",
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
  },
};

// Layer dependencies (ADR 0012): infrastructure -> application -> domain only.
// Feature boundaries within each layer (ADR 0046), checked with dependency-cruiser (ADR 0065).
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cruise } from "dependency-cruiser";
import { describe, expect, it } from "vitest";

// Resolved from this file rather than cwd so a different vitest --root cannot
// make the layer directories disappear and the checks pass vacuously.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsFiles(p);
    return p.endsWith(".ts") ? [p] : [];
  });
}

const LAYERS = ["domain", "application", "infrastructure"];
const FEATURES = new Set(
  LAYERS.flatMap((layer) =>
    readdirSync(join(SRC, layer), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== "shared")
      .map((entry) => entry.name),
  ),
);

describe("Feature boundaries (ADR 0046)", () => {
  it("finds the vehicle feature folder", () => {
    expect([...FEATURES]).toContain("vehicle");
  });

  for (const layer of LAYERS) {
    const dir = join(SRC, layer);
    it(`${layer} keeps files in shared or feature folders`, () => {
      const directFiles = tsFiles(dir).filter((file) => dirname(file) === dir);
      expect(directFiles).toEqual(
        layer === "infrastructure" ? [join(dir, "bootstrap.ts")] : [],
      );
    });
  }
});

const config = createRequire(import.meta.url)("../.dependency-cruiser.cjs");

async function violations(files: Record<string, string>): Promise<string[]> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "depcruise-")));
  try {
    writeFileSync(join(root, "tsconfig.json"), "{}");
    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), source);
    }
    const roots = ["src", "site/lib", "site/app"].filter((dir) =>
      existsSync(join(root, dir)),
    );
    const result = await cruise(roots, {
      ...config.options,
      tsConfig: undefined,
      baseDir: root,
      validate: true,
      ruleSet: { forbidden: config.forbidden },
    });
    if (typeof result.output === "string") throw new Error(result.output);
    return result.output.summary.violations.map((v) => v.rule.name);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const EXPORTS_X = "export const x = 1;";

function importX(specifier: string): string {
  return `import { x } from "${specifier}";`;
}

describe("dependency-cruiser rules (ADR 0065)", () => {
  it.each<[string, Record<string, string>, string[]]>([
    [
      "infrastructure core importing kind",
      {
        "src/infrastructure/vehicle/bedrock/world.ts": importX(
          "../kinds/camper/dockBlocks",
        ),
        "src/infrastructure/vehicle/kinds/camper/dockBlocks.ts": EXPORTS_X,
      },
      ["infrastructure-core-imports-kind"],
    ],
    [
      "infrastructure nested core importing kind",
      {
        "src/infrastructure/vehicle/bedrock/handlers/drive.ts": importX(
          "../../kinds/camper/identifiers",
        ),
        "src/infrastructure/vehicle/kinds/camper/identifiers.ts": EXPORTS_X,
      },
      ["infrastructure-core-imports-kind"],
    ],
    [
      "infrastructure install wiring kind",
      {
        "src/infrastructure/vehicle/install.ts": importX(
          "./kinds/camper/install",
        ),
        "src/infrastructure/vehicle/kinds/camper/install.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "bootstrap importing a kind",
      {
        "src/infrastructure/bootstrap.ts": importX(
          "./vehicle/kinds/camper/install",
        ),
        "src/infrastructure/vehicle/kinds/camper/install.ts": EXPORTS_X,
      },
      ["bootstrap-imports-kind"],
    ],
    [
      "infrastructure kind importing the vehicle install",
      {
        "src/infrastructure/vehicle/kinds/camper/install.ts":
          importX("../../install"),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      ["infrastructure-kind-imports-install"],
    ],
    [
      "infrastructure nested install importing kind",
      {
        "src/infrastructure/vehicle/bedrock/install.ts": importX(
          "../kinds/camper/install",
        ),
        "src/infrastructure/vehicle/kinds/camper/install.ts": EXPORTS_X,
      },
      ["infrastructure-core-imports-kind"],
    ],
    [
      "infrastructure same kind",
      {
        "src/infrastructure/vehicle/kinds/camper/handlers/blockPress.ts":
          importX("../identifiers"),
        "src/infrastructure/vehicle/kinds/camper/identifiers.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "infrastructure other kind",
      {
        "src/infrastructure/vehicle/kinds/camper/handlers/blockPress.ts":
          importX("../../sportsboat/identifiers"),
        "src/infrastructure/vehicle/kinds/sportsboat/identifiers.ts": EXPORTS_X,
      },
      ["infrastructure-kind-imports-other-kind"],
    ],
    [
      "infrastructure kind importing core",
      {
        "src/infrastructure/vehicle/kinds/camper/dockBlocks.ts": importX(
          "../../bedrock/dockLayer",
        ),
        "src/infrastructure/vehicle/bedrock/dockLayer.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "same kind",
      {
        "src/domain/vehicle/kinds/suv/drive.ts": importX("./spec"),
        "src/domain/vehicle/kinds/suv/spec.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "other kind",
      {
        "src/domain/vehicle/kinds/suv/drive.ts": importX("../sportsboat/drive"),
        "src/domain/vehicle/kinds/sportsboat/drive.ts": EXPORTS_X,
      },
      ["kind-imports-other-kind"],
    ],
    [
      "kind importing the registry",
      {
        "src/domain/vehicle/kinds/suv/drive.ts": importX("../index"),
        "src/domain/vehicle/kinds/index.ts": EXPORTS_X,
      },
      ["kind-imports-other-kind"],
    ],
    [
      "registry wiring",
      {
        "src/domain/vehicle/kinds/index.ts": importX("./suv/drive"),
        "src/domain/vehicle/kinds/suv/drive.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "core contract",
      {
        "src/domain/vehicle/vehicle.ts": importX("./drive"),
        "src/domain/vehicle/drive.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "core importing kind",
      {
        "src/domain/vehicle/vehicle.ts": importX("./kinds/suv/spec"),
        "src/domain/vehicle/kinds/suv/spec.ts": EXPORTS_X,
      },
      ["core-imports-kind"],
    ],
    [
      "core importing registry",
      {
        "src/domain/vehicle/vehicle.ts": importX("./kinds/index"),
        "src/domain/vehicle/kinds/index.ts": EXPORTS_X,
      },
      ["core-imports-kind"],
    ],
    [
      "motion importing kind",
      {
        "src/domain/vehicle/motion/motion.ts": importX("../kinds/suv/spec"),
        "src/domain/vehicle/kinds/suv/spec.ts": EXPORTS_X,
      },
      ["core-imports-kind"],
    ],
    [
      "motion contract",
      {
        "src/domain/vehicle/motion/motion.ts": importX("../profile"),
        "src/domain/vehicle/profile.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "core tuning",
      {
        "src/domain/vehicle/vehicle.ts": importX("./spec"),
        "src/domain/vehicle/spec.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "core importing motion",
      {
        "src/domain/vehicle/vehicle.ts": importX("./motion/motion"),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      ["core-imports-motion"],
    ],
    [
      "core subfolder importing motion",
      {
        "src/domain/vehicle/fleet/fleet.ts": importX("../motion/motion"),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      ["core-imports-motion"],
    ],
    [
      "core subfolder importing kind",
      {
        "src/domain/vehicle/fleet/fleet.ts": importX("../kinds/suv/spec"),
        "src/domain/vehicle/kinds/suv/spec.ts": EXPORTS_X,
      },
      ["core-imports-kind"],
    ],
    [
      "dock importing camper room blocks",
      {
        "src/domain/vehicle/dock/floor.ts": importX(
          "../kinds/camper/roomBlocks",
        ),
        "src/domain/vehicle/kinds/camper/roomBlocks.ts": EXPORTS_X,
      },
      ["core-imports-kind"],
    ],
    [
      "core subfolder importing another subfolder",
      {
        "src/domain/vehicle/dock/floor.ts": importX("../lighting/headlights"),
        "src/domain/vehicle/lighting/headlights.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "core subfolder importing the flat core",
      {
        "src/domain/vehicle/fleet/fleet.ts": importX("../spec"),
        "src/domain/vehicle/spec.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "motion importing motion",
      {
        "src/domain/vehicle/motion/forms.ts": importX("./motion"),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "application entry",
      {
        "src/application/vehicle/place.ts": importX(
          "../../domain/vehicle/kinds/index",
        ),
        "src/domain/vehicle/kinds/index.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "application folder entry",
      {
        "src/application/vehicle/place.ts": importX(
          "../../domain/vehicle/kinds",
        ),
        "src/domain/vehicle/kinds/index.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "application kind",
      {
        "src/application/vehicle/place.ts": importX(
          "../../domain/vehicle/kinds/suv/drive",
        ),
        "src/domain/vehicle/kinds/suv/drive.ts": EXPORTS_X,
      },
      ["outer-layer-imports-kind"],
    ],
    [
      "infrastructure entry",
      {
        "src/infrastructure/vehicle/world.ts": importX(
          "../../domain/vehicle/kinds/index.ts",
        ),
        "src/domain/vehicle/kinds/index.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "kind test hook importing its domain kind",
      {
        "src/infrastructure/vehicle/kinds/camper/testHooks/testDecorMessage.ts":
          importX("../../../../../domain/vehicle/kinds/camper/decorData"),
        "src/domain/vehicle/kinds/camper/decorData.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "infrastructure kind",
      {
        "src/infrastructure/vehicle/world.ts": importX(
          "../../domain/vehicle/kinds/sportsboat/profile",
        ),
        "src/domain/vehicle/kinds/sportsboat/profile.ts": EXPORTS_X,
      },
      ["outer-layer-imports-kind"],
    ],
    [
      "application motion",
      {
        "src/application/vehicle/x.ts": importX(
          "../../domain/vehicle/motion/motion",
        ),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      ["outer-layer-imports-motion"],
    ],
    [
      "infrastructure motion",
      {
        "src/infrastructure/vehicle/x.ts": importX(
          "../../domain/vehicle/motion/motion",
        ),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      ["outer-layer-imports-motion"],
    ],
    [
      "kind importing motion",
      {
        "src/domain/vehicle/kinds/suv/drive.ts": importX("../../motion/motion"),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "kinds index importing motion",
      {
        "src/domain/vehicle/kinds/index.ts": importX("../motion/motion"),
        "src/domain/vehicle/motion/motion.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "kind names without imports",
      {
        "src/domain/vehicle/kind.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "kind names importing a type",
      {
        "src/domain/vehicle/kind.ts": 'import type { x } from "./profile";',
        "src/domain/vehicle/profile.ts": EXPORTS_X,
      },
      ["kind-names-import-nothing"],
    ],
    [
      "kind names importing a built-in package",
      {
        "src/domain/vehicle/kind.ts": importX("node:fs"),
      },
      ["kind-names-import-nothing"],
    ],
    [
      "kind names importing the test pack",
      {
        "src/domain/vehicle/kind.ts": importX("../../test-pack/catalog"),
        "src/test-pack/catalog.ts": EXPORTS_X,
      },
      ["kind-names-import-nothing", "layer-imports-test-pack"],
    ],
    [
      "normalized other kind",
      {
        "src/domain/vehicle/kinds/suv/drive.ts": importX(
          "./nested/../../sportsboat/drive",
        ),
        "src/domain/vehicle/kinds/sportsboat/drive.ts": EXPORTS_X,
      },
      ["kind-imports-other-kind"],
    ],
    [
      "application importing domain",
      {
        "src/application/vehicle/place.ts": importX(
          "../../domain/vehicle/vehicle",
        ),
        "src/domain/vehicle/vehicle.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "same feature",
      {
        "src/domain/vehicle/motion.ts": importX("./vehicle"),
        "src/domain/vehicle/vehicle.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "other feature",
      {
        "src/domain/vehicle/motion.ts": importX("../building/wall"),
        "src/domain/building/wall.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "other feature folder",
      {
        "src/domain/vehicle/motion.ts": importX("../building"),
        "src/domain/building/index.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "other feature across layers",
      {
        "src/infrastructure/vehicle/bedrock/world.ts": importX(
          "../../../domain/building/wall",
        ),
        "src/domain/building/wall.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "shared into a feature",
      {
        "src/domain/shared/vec.ts": importX("../vehicle/motion"),
        "src/domain/vehicle/motion.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "shared into a feature across layers",
      {
        "src/infrastructure/shared/helper.ts": importX(
          "../../application/vehicle/ports",
        ),
        "src/application/vehicle/ports.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "feature into shared",
      {
        "src/domain/vehicle/motion.ts": importX("../shared/vec"),
        "src/domain/shared/vec.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "shared into shared",
      {
        "src/domain/shared/vec.ts": importX("./math"),
        "src/domain/shared/math.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "shared engine importing the gear framework",
      {
        "src/infrastructure/shared/engine/blocks.ts":
          importX("../gear/gearEntity"),
        "src/infrastructure/shared/gear/gearEntity.ts": EXPORTS_X,
      },
      ["shared-engine-is-a-leaf", "shared-gear-is-top"],
    ],
    [
      "laid blocks importing the gear framework",
      {
        "src/infrastructure/shared/laid/laidCells.ts":
          importX("../gear/gearEntity"),
        "src/infrastructure/shared/gear/gearEntity.ts": EXPORTS_X,
      },
      ["shared-gear-is-top"],
    ],
    [
      "gear framework importing engine access",
      {
        "src/infrastructure/shared/gear/gearEntity.ts":
          importX("../engine/blocks"),
        "src/infrastructure/shared/engine/blocks.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "bootstrap wires features",
      {
        "src/infrastructure/bootstrap.ts": importX("./vehicle/install"),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "bootstrap wires two features",
      {
        "src/infrastructure/bootstrap.ts": `${importX("./vehicle/install")}\n${importX("./camp/install").replace("{ x }", "{ x as y }")}`,
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
        "src/infrastructure/camp/install.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "one feature's install importing another",
      {
        "src/infrastructure/camp/install.ts": importX("../vehicle/install"),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "the vehicles' install importing the camp's",
      {
        "src/infrastructure/vehicle/install.ts": importX("../camp/install"),
        "src/infrastructure/camp/install.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "normalized other feature",
      {
        "src/domain/vehicle/motion.ts": importX("./nested/../../building/wall"),
        "src/domain/building/wall.ts": EXPORTS_X,
      },
      ["feature-imports-other-feature"],
    ],
    [
      "outside source layers",
      {
        "src/domain/vehicle/motion.ts": importX(
          "../../../tests/domain/building/wall",
        ),
        "tests/domain/building/wall.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "domain importing application",
      {
        "src/domain/vehicle/x.ts": importX("../../application/vehicle/ports"),
        "src/application/vehicle/ports.ts": EXPORTS_X,
      },
      ["domain-imports-outer-layer"],
    ],
    [
      "domain importing infrastructure",
      {
        "src/domain/vehicle/x.ts": importX(
          "../../infrastructure/vehicle/install",
        ),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      ["domain-imports-outer-layer"],
    ],
    [
      "application importing infrastructure",
      {
        "src/application/vehicle/x.ts": importX(
          "../../infrastructure/vehicle/install",
        ),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      ["application-imports-infrastructure"],
    ],
    [
      "layer importing the test pack",
      {
        "src/domain/camp/tent.ts": importX("../../test-pack/catalog"),
        "src/application/camp/useCase.ts": importX("../../test-pack/catalog"),
        "src/infrastructure/camp/adapter.ts": importX(
          "../../test-pack/catalog",
        ),
        "src/test-pack/catalog.ts": EXPORTS_X,
      },
      [
        "layer-imports-test-pack",
        "layer-imports-test-pack",
        "layer-imports-test-pack",
      ],
    ],
    [
      "main importing the test pack",
      {
        "src/main.ts": importX("./test-pack/catalog"),
        "src/test-pack/catalog.ts": EXPORTS_X,
      },
      ["main-imports-only-bootstrap"],
    ],
    [
      "file importing main",
      {
        "src/infrastructure/camp/adapter.ts": importX("../../main"),
        "src/test-pack/runner.ts": importX("../main"),
        "src/main.ts": EXPORTS_X,
      },
      ["nothing-imports-main", "nothing-imports-main"],
    ],
    [
      "feature importing bootstrap",
      {
        "src/infrastructure/camp/adapter.ts": importX("../bootstrap"),
        "src/infrastructure/bootstrap.ts": EXPORTS_X,
      },
      ["only-main-imports-bootstrap"],
    ],
    [
      "unlisted minecraft module",
      {
        "src/infrastructure/camp/adapter.ts":
          'import "@minecraft/server-gametest"; import "@minecraft/server-admin"; import "@minecraft/server-net";',
        "node_modules/@minecraft/server-gametest/index.js": EXPORTS_X,
        "node_modules/@minecraft/server-admin/index.js": EXPORTS_X,
        "node_modules/@minecraft/server-net/index.js": EXPORTS_X,
      },
      [
        "unstable-minecraft-module",
        "unstable-minecraft-module",
        "unstable-minecraft-module",
      ],
    ],
    [
      "listed minecraft modules",
      {
        "src/infrastructure/camp/adapter.ts":
          'import "@minecraft/server"; import "@minecraft/server-ui"; import "@minecraft/vanilla-data";',
        "node_modules/@minecraft/server/index.js": EXPORTS_X,
        "node_modules/@minecraft/server-ui/index.js": EXPORTS_X,
        "node_modules/@minecraft/vanilla-data/index.js": EXPORTS_X,
      },
      [],
    ],
    [
      "main importing bootstrap",
      {
        "src/main.ts": importX("./infrastructure/bootstrap"),
        "src/infrastructure/bootstrap.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "main importing past bootstrap",
      {
        "src/main.ts": importX("./infrastructure/vehicle/install"),
        "src/infrastructure/vehicle/install.ts": EXPORTS_X,
      },
      ["main-imports-only-bootstrap"],
    ],
    [
      "build domain importing types in a cycle",
      {
        "src/domain/build/a.ts":
          'import type { B } from "./b"; export type A = { b: B };',
        "src/domain/build/b.ts":
          'import type { A } from "./a"; export type B = { a: A };',
      },
      ["no-circular"],
    ],
    [
      "another domain feature importing types in a cycle",
      {
        "src/domain/vehicle/a.ts":
          'import type { B } from "./b"; export type A = { b: B };',
        "src/domain/vehicle/b.ts":
          'import type { A } from "./a"; export type B = { a: A };',
      },
      [],
    ],
    [
      "unresolvable import",
      {
        "src/domain/vehicle/x.ts": importX("./missing"),
      },
      ["not-resolvable"],
    ],
    [
      "test pack importing the site",
      {
        "src/test-pack/runner.ts": importX("../../site/lib/domain/x"),
        "site/lib/domain/x.ts": EXPORTS_X,
      },
      ["addon-imports-site"],
    ],
    [
      "site importing the test pack",
      {
        "site/app/page.ts": importX("../../src/test-pack/runner"),
        "src/test-pack/runner.ts": EXPORTS_X,
      },
      ["site-imports-addon"],
    ],
    [
      "site domain importing application",
      {
        "site/lib/domain/x.ts": importX("../application/y"),
        "site/lib/application/y.ts": EXPORTS_X,
      },
      ["site-domain-imports-outside"],
    ],
    [
      "site application importing infrastructure",
      {
        "site/lib/application/x.ts": importX("../infrastructure/y"),
        "site/lib/infrastructure/y.ts": EXPORTS_X,
      },
      ["site-application-imports-outside"],
    ],
    [
      "site library importing the app",
      {
        "site/lib/infrastructure/x.ts": importX("../../app/page"),
        "site/app/page.ts": EXPORTS_X,
      },
      ["site-lib-imports-app"],
    ],
    [
      "site library importing React types",
      {
        "site/lib/infrastructure/x.ts":
          'import type { ReactNode } from "react"; export type View = ReactNode;',
        "site/node_modules/react/index.js": "export {};",
      },
      ["site-lib-imports-app"],
    ],
    [
      "site app importing the library and React",
      {
        "site/app/page.ts": 'import "react"; import "../lib/application/x";',
        "site/node_modules/react/index.js": "export {};",
        "site/lib/application/x.ts": EXPORTS_X,
      },
      [],
    ],
    [
      "site application importing its own layer, domain and zod",
      {
        "site/lib/application/x.ts":
          'import "./y"; import "../domain/a"; import "zod";',
        "site/lib/application/y.ts": EXPORTS_X,
        "site/lib/domain/a.ts": importX("./b"),
        "site/lib/domain/b.ts": EXPORTS_X,
        "site/node_modules/zod/index.js": EXPORTS_X,
      },
      [],
    ],
    [
      "build domain cycle through the test pack",
      {
        "src/domain/build/a.ts": importX("./b"),
        "src/domain/build/b.ts": importX("../../test-pack/runner"),
        "src/test-pack/runner.ts": importX("../domain/build/a"),
      },
      ["layer-imports-test-pack"],
    ],
    [
      "test pack importing an unresolved module",
      {
        "src/test-pack/runner.ts": importX("./missing"),
      },
      [],
    ],
    [
      "test pack importing a vehicle kind",
      {
        "src/test-pack/runner.ts": importX("../domain/vehicle/kinds/suv/spec"),
        "src/domain/vehicle/kinds/suv/spec.ts": EXPORTS_X,
      },
      [],
    ],
  ])("%s", async (_name, files, expectedRuleNames) => {
    expect(await violations(files)).toEqual(expectedRuleNames);
  });
});

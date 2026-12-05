import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { packFiles } from "./packFiles";

type Bindings = Readonly<Record<string, string>>;

export interface Attachable {
  readonly path: string;
  readonly identifier: string;
  readonly items: Bindings;
  readonly geometry: Bindings;
  readonly textures: Bindings;
  readonly materials: Bindings;
  readonly renderControllers: readonly string[];
  readonly animations: Bindings;
}

export const VANILLA_ATTACHABLE_TEXTURES = new Set([
  "textures/misc/enchanted_actor_glint",
  "textures/misc/enchanted_item_glint",
]);

export function readAttachables(resourcePack: string): Attachable[] {
  const dir = join(resourcePack, "attachables");
  if (!existsSync(dir)) return [];
  return packFiles(dir)
    .filter((path) => path.endsWith(".attachable.json"))
    .map((path) => {
      const file = JSON.parse(readFileSync(join(dir, path), "utf8")) as {
        "minecraft:attachable": {
          description: {
            identifier: string;
            geometry?: Bindings;
            textures?: Bindings;
            materials?: Bindings;
            animations?: Bindings;
            item?: Bindings;
            render_controllers?: (string | Bindings)[];
          };
        };
      };
      const d = file["minecraft:attachable"].description;
      return {
        path: `attachables/${path}`,
        identifier: d.identifier,
        items: d.item ?? {},
        geometry: d.geometry ?? {},
        textures: d.textures ?? {},
        materials: d.materials ?? {},
        renderControllers: (d.render_controllers ?? []).flatMap((entry) =>
          typeof entry === "string" ? [entry] : Object.keys(entry),
        ),
        animations: d.animations ?? {},
      };
    });
}

export function geometryLabel(
  attachables: readonly Attachable[],
  identifier: string,
): string {
  const paths = attachables
    .filter(({ geometry }) => Object.values(geometry).includes(identifier))
    .map(({ path }) => path);
  return paths.length
    ? `${identifier} (used by attachable ${paths.join(", ")})`
    : identifier;
}

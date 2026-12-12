# 0147. Light the lamps with a PBR emissive layer

- Status: Accepted
- Superseded in part by: [0192](0192-suv-detailed-body.md): lamp geometry, bones, extraction, the SUV table row and the tail/brake exclusion
- Superseded in part by: [0193](0193-shared-texture-tooling.md): the rationale for copying texture tooling into each generator
- Extended by: [0153](0153-a-polished-folding-fire-pit.md)
- Extended by: [0159](0159-a-pbr-rear-view-mirror-on-the-sports-boat.md)
- Extended by: [0163](0163-a-glossy-clear-coat-sports-boat-hull.md)
- Extended by: [0184](0184-light-the-camper-roof-and-tail-lamps.md)
- Extended by: [0197](0197-emit-camper-hover-particles-below-the-discs.md)
- Date: 2026-10-25
- Extends: [0020](0020-headlights.md)
- Extends: [0115](0115-camper-ceiling-lights.md)
- Extends: [0136](0136-bulldozer.md)

## Context

The owner wants every vehicle's switched lamps to glow at maximum PBR emissivity (#598). The existing render controllers switch lamp bones between `entity` and `entity_emissive`, which only supplies the legacy alpha-mask glow. Each kind has a palette atlas whose lamp colors stay the same across all sixteen paints. A texture set on a paint atlas would emit even with the lights off because texture sets are static.

[Microsoft's Vibrant Visuals resource pack documentation](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/vvresourcepacks?view=minecraft-bedrock-stable) supports entity texture sets under `textures/entity` and requires the `pbr` capability and engine version 1.21.120 or newer. These are stable Resource Pack features, requiring neither experimental toggles nor beta APIs (0001). The owner approved both manifest changes. BDS 1.26.52.3 already exceeds that minimum (0136).

## Decision

Generate one default-paint lit atlas, one MER atlas, and one texture set per kind, shared by all paints. The lit atlas keeps every non-lamp texel unchanged and sets the lamp swatches' alpha to 0 for the legacy full-bright material. Lamp texels keep their RGB, except the SUV round headlight lens: its painter's `lit_color` gives the texels inside the chrome bezel lamp colours, because its unlit glass and trim are dark and only brighten to grey under the full-bright and emissive materials. MER uses RGB `(0, 255, 255)` for lit swatches and `(0, 0, 255)` elsewhere, with alpha 255 throughout: metalness 0, emissivity at its maximum 255 only on lamps, and roughness 255. Generators use the shared `lit_textures` and `mer` helpers through `tool_loader` (0193). The camper supplies its `Layout` and a base-local swatch mask; the helper bounds and translates that mask through the registered `base` origin. Lens, amber and red markers, dome, and hover glow are the only emissive camper texels. Its separate `camper_mer` has G = 0 and alpha 255 everywhere, including the unlit lamp swatches; attaching it to `camper.texture_set.json` does not alter the switched overlays.

| Kind        | Lit swatches                                 | Overlay bones                           | Switch                                                            |
| ----------- | -------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| SUV         | `light`                                      | `headlights` (headlights and fog lamps) | `yasu_ride:headlights`                                            |
| Sports boat | Occupied headlamp region on the lit atlas    | `headlights`                            | `yasu_ride:headlights`                                            |
| Camper      | `lens`, `dome`, `marker_amber`, `marker_red` | `headlights`, `ceiling_lights`          | `yasu_ride:headlights`, `yasu_ride:ceiling_lights`, independently |
| Bulldozer   | `lens`, `amber`                              | `headlights`, `beacon`                  | `yasu_ride:headlights` for both                                   |

Append a conditional `.lit` render controller using the lamp geometry, `Texture.lit`, and `Material.lamp_lit` (`entity_emissive`). Hide every bone by default, then show only the table's bones while their properties are on. The sports boat uses its dedicated 4 x 4 atlas and two-cube lit geometry (0264). The camper overlay runs when either light property is on. The base pass keeps `Material.lamp` (`entity`) for those bones and hides each exactly while its corresponding property is on, avoiding double drawing. Existing visibility rules and the bulldozer monitor pass stay intact. The camper ceiling rim keeps MER_OFF and its existing color alpha. Bone animations apply in both passes, including flight, bank, doors, and tracks.

Each texture set has format `1.16.100`, a `color` of `<kind>_lit`, and `metalness_emissive_roughness` of `<kind>_lit_mer`. Add `capabilities: ["pbr"]`, raise the Resource Pack's `min_engine_version` to `[1, 21, 120]`, and bump its header, module, and Behavior Pack dependency from 0.1.127 to 0.1.128 (0015). Pack changes require a server restart, not `/reload`.

### Device verification

The owner confirmed the lamp glow on a Vibrant Visuals device on 2026-10-26 (#598), using the checks L1-L8 in [the manual checklist](../manual-test.md). The planned overlay was kept, and no fallback was applied. The device model, game build, and the result of each row are not recorded here.

The fallback stays defined for a device that behaves differently. If MER fails with `entity_emissive`, or alpha-0 lenses disappear, switch the overlay to `Material.lamp` and make the lit swatches alpha 255, which loses the legacy full-bright lamps. Automated in-game tests cannot cover this because rendering is client side.

## Consequences

The PBR effect requires Vibrant Visuals or a compatible ray tracing renderer; some mobile devices will show no PBR change. Legacy devices are intended to keep the alpha-mask glow. The previously opaque camper and sports boat headlights now become full-bright when switched on there too. With lights off, the paint atlases and lens appearance stay unchanged. The owner's device check above confirmed the Vibrant Visuals result on the earlier models. The owner reported no problems after the fixes on iPad, including a night check of the new boat headlamps (#2633); PC and phone were not checked (0264).

Clients older than Minecraft 1.21.120 will refuse the Resource Pack. The Behavior Pack's current `min_engine_version` is `[1, 21, 100]` (0249); a world that includes both packs requires 1.21.120 because of the Resource Pack. The compatibility change was stated in the pull request. The scripts, properties, light blocks, light reach, and levels do not change. Tail/brake lights, turn signals, hover glow discs, and the monitor remain outside this decision. The tent lantern is left for a later decision. Previews and icons retain the existing renderer's lamp colors.

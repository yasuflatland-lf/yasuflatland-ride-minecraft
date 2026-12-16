# 0151. Enclose the bulldozer blade supports

- Status: Proposed
- Acceptance condition: the owner checks the new shape on iPad with the blade lowered and raised (#608, #2855)
- Date: 2026-10-26
- Extends: [0136](0136-bulldozer.md)
- Extends: [0138](0138-raise-and-lower-the-bulldozer-blade.md)
- Extends: [0148](0148-smooth-bulldozer-side-bevel.md)

## Context

The owner wants enclosed triangular supports below the lift rods. The narrow side strips extended past the sloped front plate in visible steps, especially when viewed beside the hood on iPad.

Clipping the slopes level with the angle cylinder's underside keeps the support base from hanging below the cylinder over the track. The push arm slopes down toward the front under that level base. The foot fills the resulting gap, which reaches 1.747 px at the front (base y 12.64, arm top y 10.893).

## Decision

Build two yellow panels per arm with `outline_plates` in the (z, y) plane. Use 0.4 px thick plates along the sloping edges so the interior strips stop behind a straight face.

- For the support, draw lines from the apex (-13.9, 22.2) toward (-19.5, 9.5) and (-10.0, 9.5). Clip both at the angle cylinder's underside, y 12.6. Keep the resulting z coordinates and raise both lower corners to y 12.64 so the yellow underside clears the black cylinder's bottom face. The triangle spans x 7.1 to 9.9 with fill strips running along z. Where the builder trims the lower ends of the sloping plates, fill the corners from the base up in 0.06 px layers. Stop each layer at the slope at its upper edge and recess its sides by 0.02 px to avoid coplanar faces.
- For the foot, follow the arm's top with 0.02 px clearance up to the flat base of the triangle across x 7.5 to 9.5. Run fill strips along y. Add a 0.4 px deep cap below the first strip to close the gap at the trimmed front corner. Inset the cap 0.02 px on each side to avoid coplanar faces with the sloping plate.
- Make the steel rod flange 0.5 px deep. Its outer face stands 0.1 px proud of the support to prevent flicker at the joint.

Mirror both panels and the flange with `both()`. Keep every panel in `blade_rig` so it follows the blade lift.

## Consequences

The slopes are straight across the full width. The builder blunts the apex at the rod flange. The foot stays above the arm and leaves at most 0.1 px of clearance. Blade reach, collision and controls stay unchanged. Keep this decision Proposed until the owner checks the joint and both slopes on iPad (B76).

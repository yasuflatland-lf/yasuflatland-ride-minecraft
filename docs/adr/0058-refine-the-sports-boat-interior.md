# 0058. Refine the sports boat interior from reference photos

- Status: Accepted
- Extended by: [0176](0176-move-the-sports-boat-front-seats-back.md)
- Date: 2026-10-12
- Extends: [0051](0051-sports-boat.md)

## Context

The original open-bow interior placed the helm, cockpit seating, and bow lounge around a central walk-through. Their arrangement determines where a player can sit, walk, and see the instruments.

## Decision

Keep the helm and passenger buckets, cockpit seating, bow and stern loungers, and a clear passage between the consoles. The four rideable positions follow the layout in [0264](0264-sports-boat-plate-model.md). The model uses shaped upholstery pads with painted quilting and piping. The older honeycomb tile, filler cushions closing the bow aisle, and mirror over the helm are absent.

Place the wheel, display, phone holder, switch panel, dial and throttle at the helm. On the earlier model, the wheel parts confirmed in game that cube z rotations turn the opposite way from the preview renderer's `rotate()`. Fit speakers under the canopy and in the seating area (0165). Fixed fittings and upholstery retain their colors when the hull is dyed.

## Consequences

The drive and boarding profile supplies the four rider positions. The visible loungers add no rideable seats. Sight lines, rider clearance and the appearance of the upholstery still need a device check.

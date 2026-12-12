# 0161. Sports boat hull shell

- Status: Proposed
- Acceptance condition: owner confirms the hull outline and seams on PC and mobile
- Superseded in part by: [0172](0172-smooth-sports-boat-headlight-lenses.md): the original plank-mounted lens construction
- Extended by: [0162](0162-smooth-the-sports-boat-bows-inner-outline.md): plan chains and seams
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md): hull construction
- Extends: [0158](0158-a-slanted-pane-sports-boat-windshield.md): one-axis flat panels

## Context

Transverse slices left steps along the keel and exposed seams along the sides. The outer shell needs continuous lines at the chine and rail as the hull narrows toward the stem.

## Decision

Build the outer shell between successive measured hull stations. Span the keel, chine, rail and deck edges with alpha-cut surface plates. Trace the rails and side details along those same stations and close the stem and stern. The old one-axis plank chains, end overlaps, and plank-based lamp fit no longer apply to this hull ([0264](0264-sports-boat-plate-model.md)).

## Consequences

The source mesh defines both the hull silhouette and the surface used to fit the bow lamps. The paint pass can follow that silhouette without redrawing the fixed trim. Inspect the keel, seams and bow outline from both sides on a device.

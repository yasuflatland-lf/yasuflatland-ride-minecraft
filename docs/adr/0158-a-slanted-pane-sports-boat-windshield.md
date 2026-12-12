# 0158. A slanted-pane sports boat windshield

- Status: Proposed
- Acceptance condition: owner decision pending (see #1193)
- Extended by: [0161](0161-smooth-sports-boat-hull-planking.md): one-axis flat panels
- Date: 2026-10-26
- Extends: [0051](0051-sports-boat.md): windshield construction

## Context

Stepped front glass made the rake visible as horizontal bands. The windshield needs a continuous outline around the cockpit and a clear passage to the bow.

## Decision

Use mirrored runs of slanted translucent panes between the measured sill and top-frame stations in `tools/sportsboat_top.py`. Each run ends beside the open walk-through. Opaque sills, rails and posts follow the glass edges. The former seven-pane arrangement and closed center pane no longer exist on the boat. [0264](0264-sports-boat-plate-model.md) assigns only translucent glass to the `windshield` bone and its alpha-blend material.

## Consequences

The fixed pass draws the frame as opaque or alpha-cut geometry. Device inspection from the helm and outside the boat must confirm glass sorting, post alignment and the opening.

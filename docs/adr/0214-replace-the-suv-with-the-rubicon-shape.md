# 0214. Replace the SUV with the Rubicon shape

- Status: Accepted
- Date: 2026-11-04
- Supersedes in part: [0170](0170-measure-suv-side-view-proportions.md): the body outline, the road wheel as size anchor in the generator, and the thirteen side-view targets
- Supersedes in part: [0192](0192-suv-detailed-body.md): the painted steel body regions and the lamp pieces other than the headlight lens and bezel and the tail lamp faces
- Supersedes in part: [0194](0194-enlarge-the-suv-for-seated-head-clearance.md): the construction dimensions of the body and the wheels
- Extends: [0009](0009-vehicle-model-conventions.md): the bone contract stays and the doors, windows and spare are rebuilt
- Related: [0015](0015-dev-server-docker-nethernet.md): the Resource Pack version is bumped
- Related: [0050](0050-vehicle-kinds-and-per-kind-profiles.md): per-kind values stay in the SUV's own files

## Context

The second frozen SUV exterior provides the body, doors, lamps, four road wheels and spare. Its coordinates already use model pixels. The pack keeps the established animations, seats, paint variants and lamp controls while the interior replacement landed in part 13 ([0215](0215-fit-the-suv-interior-to-the-rubicon-cabin.md)).

## Decision

- Load the committed snapshot, run the stage 1 reductions on the exterior and, since part 13 ([0215](0215-fit-the-suv-interior-to-the-rubicon-cabin.md)), on the interior group. Bind the resulting faces to the game bones and pack the fixed, paint and lit passes. Append the mode-specific arms, propellers and hover glow. Keep the root pivot at the established banking height.
- Use final model pixels throughout the exterior. The nominal tyre diameter is 18.34 px and the wheel centres sit at x = ±16.9, y = 9.17 and z = ±31.55 px. Lift the fitted spare 0.55 px above the bumper lip and shorten the carrier arm to meet the brake-light stalk at z = 48.3 px. The front hardtop sits at 38.4 px and the rear reaches 39.5 px. Keep the 0.30-block roof allowance from [0170](0170-measure-suv-side-view-proportions.md).
- Keep eight grille slots and a blank plate. The body and its regions carry no markings. Door windows seal with the submarine form and follow their door pivots. Rear glass is visible in flight and submarine.
- Apply the frozen material tint to each bitmap before packing. The fixed pass has one colour texture with MER and height companions. Paint uses sixteen colour textures with khaki as the default and uniform dielectric MER. The lit pass switches the headlamp and tail-lamp regions through the existing headlight property. The fixed atlas samples detailed regions at 1.25 texels per model pixel and the paint atlas at 0.5, with a 3-texel-per-pixel lamp sampling minimum, to fit the previous 735,744-byte allocation.
- Record the thirteen side-view measurements from the exported model. Linear measurements use the tyre diameter as their reporting unit. The windshield rake is 30.96 degrees. The read-only snapshot supplies the exterior; the pack generator is the sole build path.

## Consequences

[0217](0217-derive-the-suv-spec-from-the-rubicon-body.md) records the measured gameplay envelope and tent mount. The Resource Pack header, module and Behavior Pack dependency are at 0.1.530. The README previews and pack icons use the exported passes. Measured before the detail moves, the three shipped passes total 4,698 cubes (3,653 fixed, 1,034 paint and 11 lit), 18,688 faces and 555,648 decoded texture bytes. The proposed ceilings are 2,600 cubes and 14,000 faces, with no increase in decoded SUV texture bytes and no increase to the 152 MiB entity texture budget; the owner sets the final cube ceiling. The previous model totalled 2,195 cubes, 11,767 faces and 735,744 decoded bytes. The swap exceeds the proposed ceilings by 2,098 cubes and 4,688 faces. The interior reuses the snapshot cabin (199 cubes) and is included in these totals; the later detail-reduction issue continues from this model.

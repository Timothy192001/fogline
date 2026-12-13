# Step 53 — Cloth motion

`cloth.jpg` (bench `?mode=blight&bench=<figure>&kit=auto&sim=<s>[&anim=<clip>&run=<m/s>&wind=<m/s>]`):
Medium jog (coarse sheet), Ultra jog, High standing in a 7 m/s wind (from behind), High walk, the captain walking,
a spearman's tabard skirt on the jog, an archer on Medium, the woman knight by moonlight in a 4 m/s wind.

What moves: the knight's and captain's wool cloak (pinned across the back of the shoulders) and, on Medium and up,
the skirt of every surcoat / tabard (the kit's piece stops at the hip and a tube of cloth hangs from the pelvis).
Solver (`src/blight/cloth.ts`): Verlet particles, stretch / shear / bend constraints, tethers to the pins (no sag),
air drag per triangle against the weather's wind minus the cloth's own motion (so running makes it trail), and
capsules for the legs, the torso and (for the cloak) the hips and skirt. Fixed 60 Hz steps, at most 3 a frame;
a teleport puts the cloth back at rest. At most 3 pieces near the camera move.

Cost per frame, cloak + skirt on one figure, measured in the bench (software GPU machine, so the CPU is slow):
| tier | grids (cloak / skirt) | ms |
|---|---|---|
| Medium (coarse, drawn upsampled) | 5×6 / 10×3 | 0.21 |
| High | 9×14 / 20×6 | 0.52 jog, 0.78 in a gale |
| Ultra | 13×20 / 28×8 | 1.07 |
Node test (solver only): High 0.28 ms, Ultra 0.76 ms.

Draw calls at the square (one frame, all passes): Medium 282k tris / 207 calls; High 1.01M / 558
(`&kit=none` 0.96M / 499); Ultra 1.78M / 1009 (`&kit=none` already 956: over the 900 target before this step — Step 127).
Fixed on the way: the kit's meshes were never culled (every one was drawn into each fire's six shadow faces) — now
culled on a padded posed sphere; the cloth keeps a sphere round its points. The hero's hair hid under the helmet only
on the bench (hair went on after the kit in play) — now hidden after the hair too.

Plan deviation: Medium's "spring bones" are a coarse Verlet sheet of a few nodes per column (the same thing: a short
chain of springs per column), drawn as a smooth upsampled surface — cheaper than the plan's bone chains and it
collides. Hoods stay kit pieces (they do not hang far enough to swing); banners will use `ClothSim` in Step 55.
Cloth does not collide with cloth: the cloak's hip capsules are padded for the skirt's flare. Arms are not colliders
(a swinging arm can pass through the cloak's edge).
NEEDS PHONE TEST: Medium's 0.2 ms on a real phone CPU.

## After merging main (Realism stages 13-14: main's kit.ts and the Watch company)
- Main brought its own `kit.ts` (play's kit for the knight and the five Watch members). Mine moved to `kitfit.ts`
  (bench only). The cloth now measures any figure itself (`measureFit`); in play the knight wears main's kit minus its
  split skirt on cloth tiers, plus the free madder skirt and the dark cloak.
- The Watch put phone Medium at the square over budget (299 draws). Fixed: each figure's rigid steel (helmet,
  pauldrons, couters, poleyns) is one skinned mesh (`mergeRigidSteel` in kit.ts), the Watch's placeholder sword one
  mesh, every stand-in weapon one mesh per material. Medium now 266k tris / 268 calls at the square (`&watch=0`: 201).
  Tight: Step 127 should take more.
- High at the square: 1.17M tris / ~900 calls (`&watch=0`: 553; before the merge 558). The Watch draw into the AO
  normal pass and the shadow cascades. Over the plan's ~600 desktop target: left to Step 127 (performance pass)
  with Ultra (already over before this step).
- Memory: phone Medium's estimate inside Thornwick was 479 MB with the Watch (the base set's 1k plain maps, 5.6 MB
  each). The Watch's and the dead's big plain textures are halved to 512 at load on Low / Medium (`shrinkTextures`,
  castload.ts): 236 MB. `&watch=0`: 292 MB before the halving.

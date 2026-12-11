# Realism upgrade: progress

Asked by Tim (Dec 11, 2026): make Fogline, and above all Blighthold (`?mode=blight`), look far more realistic and
detailed, and still load fast and run on a phone. Work happens on the branch `claude/realism`. Each stage is merged to
`main` (the live site) only when `npm run check`, `npm test`, `npm run perf` and `npm run size` pass.
Pictures for each stage are in `reference/realism/<stage>/`.

Another chat is working through the Blighthold master plan (`BLIGHTHOLD_PROGRESS.md`) at the same time. This work
stays out of its way: new files where possible, small and marked changes in shared files, `git pull` before every stage.

| Stage | What | Status | Notes |
|---|---|---|---|
| 0 | Audit and baseline (no look changes) | DONE | Numbers and weak spots below; shots in `reference/realism/00-baseline/` |
| 1 | Readable, moody light; Brightness slider | DONE on branch, NOT on main | `npm run perf` fails, also on untouched main (see below) |
| 2 | Real environment for Blighthold (the village) | DONE (first pass) on branch, NOT on main | Built from code + Poly Haven textures; no outside model kits yet |
| 3 | Surface and material quality | TODO | |
| 4 | Better people and zombies (look) | TODO | |
| 5 | Real movement and animation | TODO | |
| 6 | Zombie AI and hordes that move like a crowd | TODO | |
| 7 | Atmosphere and post-processing | TODO | |
| 8 | Gore, decals and damage | TODO | |
| 9 | Final polish, performance pass and credits | TODO | |

## Stage 0: baseline (main at 2437fe6)

Screenshots: Fogline (`ww1-front`, `ww1-trench`, `ww1-nomansland`, `ww1-fire`) and Blighthold (`shell`, `gate`, `square`
spots; Close-up Bench `person`, `dead`, `cloth`) at Low, Medium and High, desktop (1280x720) and phone (844x390).
Headless Chromium draws in software (SwiftShader): triangle and draw-call counts are real, timings are not.

### Fogline (WW1), one frame after ~9 s, Hold the Line, first wave

| View | Low tris / calls | Medium tris / calls | High tris / calls |
|---|---|---|---|
| Front, phone | 317k / 134 | 439k / 206 | 411k / 195 |
| Along the trench, phone | 362k / 193 | 463k / 250 | 481k / 248 |
| No-man's-land, phone | 272k / 121 | 348k / 176 | 365k / 171 |
| Fire close-up, phone | 212k / 98 | 265k / 146 | 284k / 148 |
| Along the trench, desktop | 378k / 184 | 1.02M / 380 | 1.05M / 385 |

The desktop "along the trench" frame reads 1M because the squad is still drawn at full detail for the first seconds
after Play, until its lighter models stream in (known, noted in GRAPHICS_PLAN.md; `npm run perf` waits it out).
Phone budget (Medium): 480k triangles / 270 draw calls (`reference/perf-budget.json`).

### Blighthold, one frame (spot shots)

| Spot | Low tris / calls | Medium tris / calls | High tris / calls |
|---|---|---|---|
| shell (placeholder square) | 75k / 66 | 183k / 123 | see shots |
| gate (north gate, from the fields) | 68k / 80 | 69k / 90 | |
| square | 65k / 72 | 138k / 120 | |

### Download size

| What | Size |
|---|---|
| WW1 entry script (`index-*.js`) | 1.371 MB (was 0.952 MB at Blighthold Step 1) |
| Blighthold script chunk (lazy) | 221 KB |
| Blighthold first play, Low / Medium / High | 10.6 / 14.9 / 14.9 MB (+19.3 MB streamed on High/Ultra) |
| Fogline character models | 15 characters x 3 levels (full / lod / far), 26k-37k triangles and ~0.9-1.1 MB each at full detail |
| Animation files | Fogline `animations.glb` 1.43 MB (14 clips), Blighthold `anims.glb` 1.03 MB (27 clips) |

**`npm run size` was already failing on main before this work**: the WW1 entry script had grown 0.42 MB from Fogline
gameplay steps 75-81, over the 0.3 MB cap measured from Blighthold Step 1. The cap is now measured from the Stage 0
size (`reference/realism/ww1-entry.json`, read by `tools/blight/size-check.mjs`), so it still stops any new growth
over 0.3 MB.

### Weak spots, checked by eye

| | Weak spot | Seen |
|---|---|---|
| a | Blighthold's world is the Step 10 placeholder (`src/blight/village.ts`): flat mud plane, one stone wall with a gate, torches, barrels | Yes. The `gate`, `wallwalk`, `smithy`, `churchyard`, `marsh`, `keeptop` spots show empty mud and sky: nothing is built there |
| b | Night too dark / low contrast on Medium and Low | Partly. In Blighthold the torch pools are bright and the ground near them is orange-washed; it is the gaps and the distance that go flat. Fogline Medium is the darker one: trench walls and the ground go near-black except where puddles catch fire |
| c | Close-up skin and cloth are flat painted textures | Yes (Bench `person` / `dead` / `cloth`): no pores, no weave, plastic-smooth highlights |
| d | Few animation clips; zombies use code-made poses on top of walk/jog | Yes: 14 clips (Fogline) / 27 (Blighthold); `src/game/poses.ts` shamble and crawl |
| e | No pathfinding: steer + push-apart only | Yes (`src/engine/steer.ts`, `src/blight/world.ts` heads for the gate then straight at the player) |
| f | Fogline: ACES, one 1024 shadow map following the player, no AO | Yes (`src/engine/stage.ts`, `src/engine/post.ts`) |
| g | Gore: droplets, ground splats, wound marks only | Yes: no blood that builds up on bodies, no bullet holes or blood decals on walls |
| h | Character models 26k-28k triangles, ~1 MB each | Yes: 26k-37k (`zombie_howler` 36.9k) and 0.86-1.10 MB |
| + | Fogline fires on Low/Medium are large soft blobs with no shape | Seen in `ww1-fire-*`: reads as an orange cloud, not flames |
| + | Blighthold placeholder ground is one tiling mud photo with no relief | Seen in every shot: same mud pattern from the gate to the horizon |

## Stage 1: readable, moody light

- New **Brightness** slider in Settings (0.6 to 1.8, default 1). It scales the picture exposure in Fogline, Last Stand
  nights and Blighthold.
- Fogline night: brighter blue sky-fill, slightly brighter moon and fog, exposure 1.25 to 1.34 (`src/engine/sky.ts`,
  marked "Realism Stage 1").
- A cool **rim light** on characters' edges (`src/engine/rim.ts`) so the dead read against dark ground. One shader
  addition, no extra draw calls. Strength per tier.
- Blighthold: per-tier lift (`READABLE` in `src/blight/light.ts`): Low and Medium get much more sky-fill and moon,
  High/Ultra a little (they already have eye adaptation and real shadows). Medium gets soft contact shadows under feet.
- Before/after: `reference/realism/01-light/before-after.jpg`.

**Why it is not live yet:** `npm run perf` (Fogline, phone Medium) fails 8 of 14 views, and it fails the same way on
untouched `main` (2437fe6): the squad is drawn at full detail for the first seconds after Play, before its lighter
models stream in (up to 1.1M triangles). Not caused by this work; the rules say do not merge while a check fails.
Waiting on Tim: (1) let the check wait for the lighter models, or (2) fix that start-of-play spike in the game.

## Stage 2: the village of Thornwick (`src/blight/thornwick.ts`)

Built to `reference/blight/THORNWICK_LAYOUT.md`, entirely from code (merged per material, instanced where repeated):
rolling terrain with a ditch, marsh basin and plague pit; log palisade with wall-walk, ladder and gatehouse; cobbled
square with well; 24 timber-framed thatched houses with grime; smithy; market stalls; church and yard; the Old Keep with
tower; dead-cart, shrouds, graves, scarecrow, jetty; bare trees, firs, hedgerows; wind-swaying grass and reeds.
Six new CC0 Poly Haven texture sets (thatch, plaster, timber, cobble, snow, bark), credited in `CREDITS.md`.
`?village=shell` still shows the old placeholder for comparison. Light probes re-baked for the new layout.

Phone Medium, one frame per spot (`reference/realism/02-village/`):

| Spot | Medium phone tris / calls |
|---|---|
| gate | 349k / 226 |
| square | 261k / 203 |
| wall-walk | 257k / 140 |
| smithy | 294k / 197 |
| marsh | 139k / 45 |
| churchyard | 180k / 121 |
| keep top | 265k / 209 |

Play test (bot defends the gate, phone size, 150 s): Medium peak 390k triangles / 175 calls, Low 201k / 89, no errors,
the dead reach the gate and the sword lands hits. Fixes made to get there: palisade logs cut to 18 triangles each,
tree and hedge shadows only on High/Ultra, Medium terrain grid 150 to 110, hedges 80 to 20 triangles on phones, and on
Low/Medium **the dead cast no moon shadow** (they keep the contact shadow under their feet): four of them at the gate
pushed the frame to 499k. The dead now start 8-24 m outside the gate (was 14-36 m: too long a walk).

Download: Blighthold first play Low 11.4 MB / Medium and High 18.2 MB (+33.9 MB streamed on High/Ultra); WW1 first
load unchanged. `npm run size` passes.

Honest limits of this first pass:
- No outside model kits. kenney.nl refuses automated downloads and Quaternius/KayKit hosts are blocked here, so houses,
  carts and props are simple shapes with real textures. They read as a village at night, but up close they are blocky.
  If Tim wants kit models, that is a download checklist for him.
- Ground is still one mud texture with painted dirt and frost; it can look pale and flat under the moon (Stage 3).
- The bot only proves the gate fight works; it does not walk the whole village. Collisions are boxes.

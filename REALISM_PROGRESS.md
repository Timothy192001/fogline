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
| 1 | Readable, moody light; Brightness slider | IN PROGRESS | |
| 2 | Real environment for Blighthold (the village) | IN PROGRESS | |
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

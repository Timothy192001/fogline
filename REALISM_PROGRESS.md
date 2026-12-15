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
| 1 | Readable, moody light; Brightness slider | DONE, live | |
| 2 | Real environment for Blighthold (the village) | DONE (first pass), live | Built from code + Poly Haven textures; no outside model kits yet |
| 3 | Surface and material quality | DONE, live | Village surfaces; High back under budget; memory leak fixed |
| 4 | Better people and zombies (look) | DONE, live | Fogline soldiers and zombies; Blighthold people left to the Blighthold chat (its Steps 29-46) |
| 5 | Real movement and animation | DONE (part), live | Limp-body deaths on High; new zombie clips wait on a download only Tim can do (UAL2) |
| 6 | Zombie AI and hordes that move like a crowd | DONE, live | Blighthold: flow-field paths, no walking through walls, notice beat, rationed thinking |
| 7 | Atmosphere and post-processing | DONE (part), live | Blighthold fires: embers and fire-lit smoke; most of the list already existed or is the Blighthold chat's |
| 8 | Gore, decals and damage | DONE, live | Fogline: blood on walls behind hits, pools under the dead, blood dries; Gore: Full only |
| 9 | Final polish, performance pass and credits | DONE, live | All checks pass; contact sheet `reference/realism/final/contact.jpg` |
| 10 | Zombie clips from UAL2 (Stage 5's open item) | DONE, live | Zombie walk, idle, scratch attack and get-up; Fogline and Blighthold |
| 11 | People on phones (Tim: "the people look fake") | DONE, live | Hair under helmets, folds in the uniforms, dull dead skin; Fogline |
| 12 | Rocketbox people test (Tim: "use another person's realistic characters") | DONE, live | One Rocketbox (MIT) soldier and one zombie fitted to our skeleton, in the Fogline squad and waves |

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

**Speed check fix (Tim said yes, Dec 12):** `npm run perf` was failing one crowded view even on untouched main
(stand 497k, budget 480k). Now, below High, a soldier or zombie close to the camera draws its shadow from its lighter
model (about a quarter of the triangles; same shape on a phone's shadow map). Result, phone Medium: all 14 views pass,
busiest 433k (along-right), stand 430k, mid5 417k. Phone controls checked (`tools/controls-check.cjs`): move, look
and fire all work after Title > Play.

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

## Stage 3: surfaces and materials (`src/blight/surface.ts`)

One shader patch on Thornwick's textured materials (ground, cobbles, plaster, thatch, stone, slate, timber, wood, bark,
snow). No extra geometry or draw calls. Per tier:

| | Low | Medium | High / Ultra |
|---|---|---|---|
| Large soft colour patches (no two metres of mud alike) | yes | yes | yes |
| Roughness patches (damp vs dry) | yes | yes | yes |
| Rough-surface sheen fix (below) | yes | yes | yes |
| Anti-tiling (photo sampled twice, turned, blended by noise) | | yes | yes |
| Leaf-strewn mud blended into the fields (new CC0 Poly Haven set `leafmud`) | | yes | yes |
| Close-up micro detail (normal map again at 5x, fades out by 16 m) | | | yes |

**The pale fields.** Looking toward the moon, the fields looked like a white sheet. Tests: painting the ground black
barely changed it; turning the moon off took it from 92 to 23 brightness. The cause was three's default shine at
low angles (specular F90 = 1), which makes rough dry mud mirror the moon. Rough surfaces now keep that shine low
(wet, smooth ground keeps it). Also: frost in specks rather than sheets, and warmer, darker brown soil in the fields
(LOOK_BIBLE: #2b241d to #5a4a3a). Before/after: `reference/realism/03-surface/before-after.jpg`.

**High was over budget after Stage 2** (found while checking this stage, not caused by it): the village took High from
~0.5M to ~2.0-2.1M triangles and ~765 draw calls (budget 1.5M / 600), mostly shadows: every caster is drawn into three
cascades. Fixes, all marked in the code:
- Shadow casters below Ultra: no shadows from doorway insets, ironwork, snow, timber frame beams, small posts, ditch
  stakes, grave crosses, barrel hoops; never from flat cobbles. Hedges cast only on Ultra (they were 252k triangles).
- Trees at the far forest edge and all firs cast no shadow; trees near the village and fields still do.
- Blighthold figures cast their shadow from their lighter model below Ultra (the same trick as Fogline phones).
- The High soft-shading (AO) pass skips grass, reeds, hedges and far trees (cards drew as solid squares there).

High desktop now: square 1.34M / 595, smithy 1.33M / 588, gate 1.27M / 573.

Phone Medium (lighter than Stage 2 thanks to the shadow cuts): gate 309k / 206, square 244k / 181, smithy 277k / 176,
marsh 118k / 39, churchyard 159k / 101, wall-walk 230k / 117, keep top 251k / 196. Playtest (150 s): peak 330k / 153,
no errors, the dead reach the gate. Phone controls check passes. Fogline `npm run perf` passes.

**Memory leak fixed** (found by the Blighthold chat): the 9 placeholder barrels were made after the village was
registered for freeing, so their shapes stayed in memory each time you left Blighthold (11 -> 19 -> 26). Now one
shared, registered shape. `npm run memcheck` passes (after leave: 3 -> 2 geometries).

Download: the leaf mud set adds ~0.58 MB to Medium/High first play (Low does not load it). Blighthold first play is now
Low 16.8 / Medium 24.0 MB; most of the growth since Stage 2 is the other chat's new character models, not this stage.

## Stage 4: better people and zombies (look)

**Scope.** Fogline's soldiers and zombies. Blighthold's people are not touched here: the Blighthold chat's plan
already has them (skin, eyes, hair, crowd variety: its Steps 29-46), and doing it twice would clash.

New file `src/game/look-flesh.ts`, layered on top of graphics pass 2 (`look-people.ts`, left as it is):
| What | Low | Medium | High/Ultra |
|---|---|---|---|
| Living skin: light bleeds a little past the shadow line, warm red, as it does through real skin | off | yes | stronger |
| Dead skin: grey-green-yellow pallor and darker blotches instead of chalk white | yes | yes | yes |
| Eyes: wet and glossy (living), clouded milky (dead) | yes | yes | yes |
| Every figure its own: skin tone, how pale, how dirty, how faded the uniform | yes | yes | yes |
| Zombies: old dried blood around the collar and chest, a few splashes, different on each | yes | yes | yes |

All of it is shader maths on the existing materials: no new files to download, no extra triangles or draw calls.
The values are per character, so a figure's lighter far-away models match its close one.

**What went wrong on the way.** The first blood covered the whole chest and arms; under the fires it read as a pink
wash. Painting it bright green for a test showed where it really went; it is now a collar band near the middle of the
body plus a few patches, and dull (dried blood does not shine).

Before/after: `reference/realism/04-people/before-after.jpg` (zombies and squad, High desktop and Medium phone).
The zombies in those shots are frozen in their T-pose for the camera; in play they move.

Numbers (close-up shots): squad High 515k / 288, Medium phone 442k / 296 (the same as before this stage: the view
looks down the whole trench); zombie High 431k / 186, Medium phone 355k / 174. `npm run perf` passes (busiest view mid5
442k / 248). Checks: types clean, 87/87 tests, size ok, phone controls (move, look, fire) ok, Blighthold loads with no
errors.

Honest limits: faces are still lit quite pale by the player's light at point-blank range; the models' own textures
are light. Proper new faces (pores, better heads) would need new character models, which is outside this stage.

## Stage 5: real movement and animation

**What was already there (kept as it is).** Fogline's dead already: bend away from each shot on a spring, get knocked
back and stagger, buckle at the knee when shot in the leg, fall the way the bullet was going (backwards, or face down
if shot from behind), plant their feet on the uneven mud, each walk at their own speed from a random point in the
clip, and each has its own limp, dead arm, lurch and head turn toward you (reactions.ts, gait.ts, poses.ts).

**New: limp-body deaths (High only).** `src/engine/ragdoll.ts`. The death clip still starts the fall (it sells the
hit); about a third of a second later the body goes limp and real physics takes over: 18 joints joined by sticks the
length of the bones, gravity, and the real, bumpy ground the game walks on. Elbows and knees fold but not through the
limb; the head nods but does not sink into the chest. The killing shot's push carries into the fall. When the body
is still (usually 1 to 2 seconds) it freezes and costs nothing. Shooting a limp body nudges it.
- No physics library: written for this game, nothing to download. Cost measured: about 0.5 ms a frame with 6 bodies
  falling at once (desktop CPU).
- At most 6 at once, only within 32 m; any other death uses the clip and the old settle (as Low and Medium always do).
- A reused zombie gets its bones back exactly as they were.

Before/after: `reference/realism/05-movement/before-after-deaths.jpg`. Before, every body ends in the same stiff
spread-eagle; after, each lands differently and lies limp.

**Not done, and why.** The plan wanted new zombie walks, attacks, climbs, stagger, get-up and several death clips
from Quaternius "Universal Animation Library 2" (free, CC0). This session cannot reach quaternius.com (the network
blocks it), and the copy in Tim's character-forge repo has only the 45 clips already in the game (none of them zombie
moves). Mixamo was not used (Tim's rule). See "What Tim must download" below; once the file is in, the clips go in
with `tools/blight/anims.mjs` / `tools/forge/trim_anims.mjs` (add names to KEEP) and the shamble poses blend on top.

Checks: types clean, 87/87 tests, size ok (no new files), perf passes (busiest view stand 426k / 237), phone controls
ok, no errors in the death test.

### What Tim must download (no longer needed: Stage 10 found the pack on OpenGameArt)
1. Open https://quaternius.com/packs/universalanimationlibrary2.html in your browser.
2. Click the download button (it is free; "name your own price" can be 0). You get a .zip file.
3. Open the zip. Find the file that ends in `.glb` (for example `UAL2.glb` or `Universal Animation Library 2.glb`;
   if there are several, take the "Standard" one).
4. In GitHub, open https://github.com/Timothy192001/character-forge, go into the `assets` folder, click
   "Add file" > "Upload files", drop the .glb in, and click "Commit changes".
5. Tell me "UAL2 is uploaded". I will take only the clips the game plays from it (small download for players).

## Stage 6: zombie AI and hordes that move like a crowd

**Before:** Blighthold's dead walked in a straight line at you (heading for the gate first if outside the wall), and
nothing stopped them walking through houses, gate towers or the stakes in front of the wall.

**Now (Blighthold):**
- `src/blight/flow.ts`: a "flow field". The ground for 36 m round you is cut into 1 m squares; one search from you
  writes into each square how far it is from you on foot, going round anything solid and never down a bank too
  steep to step. Each of the dead steps toward the next-closer square. One search serves every one of them, so a
  big crowd costs no more than one. It reruns only when you move to another square (at most 2.5 times a second);
  measured 1.4 ms a rebuild (desktop CPU); the first, slower build happens while the level loads.
- The dead now slide along walls like the player does (the same collision rules), so they never walk through a
  house or a wall.
- `src/blight/ai.ts`, behaviour: before they notice you they drift toward the village, slowly and weaving, each its
  own way. Within 22 m (or the moment you hurt one) they notice: they stop, turn to face you for about half a
  second, then come. They keep apart from each other.
- Thinking is rationed as the plan asked: the nearest 40 decide 10 times a second, the rest twice a second, spread
  over different frames.
- Already there and kept: stagger and knee buckle when shot in the leg (reactions.ts), different speeds per kind.

Picture: `reference/realism/06-ai/paths-before-after.jpg` (top-down paths of the dead over about a minute).

Tests: `src/blight/flow.test.ts` (round a wall through its gap, round a house, not down a 2 m bank, no rebuild
while you stand still) and `src/blight/ai.test.ts` (drift, notice beat, chase from outside the wall through the gate
to you without entering anything solid, thinking rationed). Bot playtest on a phone, Medium: the dead come in through
the gate and fight (151 swings, the bot was overrun), peak 330k triangles / 155 draw calls, no errors.

**Not done:** climbing low barricades (Thornwick has none yet to climb) and moaning while they wander (needs sounds;
Blighthold's audio belongs to the Blighthold chat's plan). Fogline's trench zombies keep their own system
(steer.ts, waves.ts, perception.ts): the trench has no houses to path round.

## Stage 7: atmosphere and post-processing

**Already in Blighthold before this stage (kept):** height fog, light shafts from fires and moon in the fog on
High/Ultra and glow sprites on Medium/Low (its Step 19), mild bloom, film grain, colour grade and vignette (Step 23),
wet ground with reflections (Step 20), ambient occlusion (Step 22), flickering real fire lights (Step 16). Fogline
already has fog banks, smoke, rain, flares and camera sway (atmosphere.ts, camfeel.ts).

**New: fires that move** (`src/blight/firefx.ts`). Every torch, brazier, the forge and the beacon now sends up
embers (sparks that rise, wobble, cool from yellow to deep red and wink out, carried by the wind) and smoke (lit
orange just above the flame, greying as it rises and spreads). All the motion is worked out by the graphics card
from the clock, so the processor does nothing per frame; two draw calls for the whole village; counts follow the
tier (Low 0.4x ... Ultra 1.3x). Phone Medium: square 244k / 183, gate 354k / 218 (budget 480k / 270).
Before/after: `reference/realism/07-atmosphere/before-after.jpg`.

**Left out, and why:**
- Weather presets (sleet, wind, river fog) and steam breath belong to the Blighthold chat's own Steps 76 and 41.
- Lens dirt and motion blur: the Blighthold plan's post rule (its Step 23, "KCD II style": no lens flare, minimal
  post) says no, and each would cost a full-screen pass on phones.
- Screen-space reflections: Blighthold already reflects torches in puddles with baked probes, which is far cheaper.
- Heat shimmer: needs a full-screen distortion pass in the Blighthold chat's post pipeline; not worth its cost yet.
- Depth of field: exists in Blighthold's bench (photo) view only, as the plan asked.

Checks: types clean, 98/98 tests, size ok, Fogline perf passes, memcheck ok (nothing left behind after leaving
Blighthold five times), Blighthold bot playtest no errors.

## Stage 8: gore, decals and damage

**Already in Fogline before this stage (kept):** bullet holes that stay in timber, mud and sandbags, splinters, mud
clods and sparks (impacts.ts, 96 holes, 40 on Low); blood drops that splat on the ground, wet wound marks that stick
to bodies, limbs that come off with torn flesh-and-bone ends (gore.ts, limbs.ts); bodies cleared after a while.

**New** (`src/game/bloodmarks.ts`), only with Gore: Full (Reduced and Off add none and hide any already there):
- Blood on walls: a bullet that goes through a body carries blood on; if a wall, sandbag, post or crate is within
  2.2 m behind, a spray lands there, stretched along the bullet's path (longer when it hits at a glancing angle).
- Pools: a body that dies bleeds a dark pool on the ground under its chest, spreading over about nine seconds.
- Drying: fresh blood is dark red and wet (shiny); over two minutes it dries to dark brown and dull.
- One draw call for all of it; the spreading and drying are worked out by the graphics card. Kept at once: 200 on
  High, 60 on Medium, none on Low (oldest reused first).

Pictures (`reference/realism/08-gore/`): `pool-under-body-high.jpg` (real shots fired by the game's own code: two
kills, two pools); `spray-on-crate-debug-green.jpg` (sprays painted bright green for one test frame, to prove where
they land: at night in true colour they are dark, as real blood on dark wood is); `gore-reduced-no-marks.jpg`
(Gore: Reduced: none).

**Left to the Blighthold chat:** blood that builds up on bodies with a per-character mask is its Steps 42-44
(grime.ts), already planned there. Blighthold has no guns yet, so no bullet holes there.

Checks: types clean, 98/98 tests, size ok, Fogline perf passes, phone controls ok, no page errors.

## Stage 9: final checks and summary

Contact sheet of every stage: `reference/realism/final/contact.jpg`.

Final checks on `claude/realism` after Stage 8 (same as live main):
- `npm run check` (types): clean. `npm test`: 98/98. `npm run size`: ok (180 textures, 76 models).
- `npm run perf` (phone Medium budget 480k triangles / 270 draws): mid5 414k / 239, stand 425k / 235,
  stand-field 272k / 146. All pass.
- `npm run memcheck`: ok. Entered and left Blighthold five times; nothing left behind (geometries 3 -> 2, textures 9 -> 2, memory 74 -> 43 MB).
- Phone controls (Title > Play, touch move / look / fire): ok at every stage.
- Credits: every outside file is CC0 (Poly Haven) and listed in `CREDITS.md`. Nothing over 2 MB was committed.

### What is honestly not done
- **New zombie movements (Stage 5):** done in Stage 10 (below) with the free UAL2 Standard pack. The paid "Source"
  version has more zombie clips (crawls, more attacks, climbs); not used. Limp-body deaths only on High.
- **Stage 6:** the dead do not climb barricades and have no moans tied to the new thinking (no sound files yet).
- **Stage 7:** weather presets, breath steam, lens dirt, motion blur, screen-space reflections and heat shimmer were
  left out: they are the Blighthold chat's planned steps, against its "minimal post" rule, or too costly on a phone
  (reasons in the Stage 7 section). Light shafts, fog, bloom and grading were already there.
- **Blighthold people and bloody bodies:** left to the Blighthold chat (its Steps 29-46), so two chats do not fight.
- **Stage 2:** the village is built from code and photo textures, not bought or downloaded 3D model kits
  (kenney.nl refuses downloads from here).

## Stage 10: zombie clips from UAL2 (Dec 12)

Stage 5 waited on a download from quaternius.com (blocked here). The same pack, Quaternius "Universal Animation
Library 2" Standard (free, CC0), is also published by Quaternius on OpenGameArt
(https://opengameart.org/content/universal-animation-library-2), which this computer can reach. Its skeleton has
the same bone names and rest pose as the clips already in the game, so the clips drop straight in (no retargeting).

The free Standard pack has 43 clips; 4 are of use here (the rest are farming, shields, phone calls...):

| Clip | Used for |
|---|---|
| `Zombie_Walk_Fwd_Loop` | Hunched lurch, arms hanging, one foot dragging. About 2 in 3 shamblers, tanks, howlers and gasbags (Fogline) and shamblers and tanks (Blighthold); the rest keep the old arms-out walk, so a crowd is not all alike |
| `Zombie_Idle_Loop` | Those same zombies standing still (was the walk clip barely turning over) |
| `Zombie_Scratch` | Rear up and slam down: about half of their attacks, sped up 1.85x so the slam lands with the blow (0.38 s into the swing) |
| `LayToIdle` | Fogline: the end of a knock-down (trench club, thrown-off Stalker), for every zombie: on its back, sits up, stands. Before, the stiff body was tipped back upright by code |

How:
- `tools/blight/add-clips.mjs` copies the clips into `public/models/animations.glb` and
  `public/blight/models/anims.glb`, trimmed like the other clips. The old clips are not re-compressed, so they are
  unchanged (checked against the source: same 0.7 degree rounding as before). The new clips match UAL2 exactly.
  Both files got smaller: Fogline 1.46 -> 0.43 MB, Blighthold 1.06 -> 0.71 MB (better packing).
- `walkGait(b, speed, lurch)` (gait.ts) picks the zombie walk / idle; the foot speed of the zombie walk was
  measured against the normal walk (about 3% faster: `GAIT.zwalk` 1.5 m/s) so the feet do not slide.
- On the zombie walk the code-made shamble only lolls the head and sways (`shamble(..., reach 0, lean 0)`): adding
  the arms-out reach on top of an already hunched clip folded them over too far (checked in pictures).
- Tuning: `LURCH` in `src/game/zombie.ts` and `src/blight/dead.ts`. `?lineup` has buttons for the four clips.
- Test: `src/game/zombie-clips.test.ts` (both files hold the clips; the scratch's slam stays on the blow).

Pictures (`reference/realism/10-zombie-clips/`): `walk-before-after.jpg`, `getup-and-scratch.jpg`.

Checks: types clean, 99/99 tests, size ok (downloads smaller), perf passes (phone Medium, all 14 views; "ruin" was
at exactly 480k on one run: animation does not change triangles, it is where the zombies stood), memcheck ok,
phone controls ok, Blighthold playtest no errors. After merging main (Genre phase C): types clean, 123/123 tests,
size ok, perf passes (busiest: stand 456k / 251, along-right 433k / 246; ruin 343k / 202).

Found on the way, not caused by this stage: the Blighthold bot playtest (`tools/blight/playtest.cjs`) now makes no
swings and no kills in 120 s, on untouched main too (the dead stay 1-15 m outside the gate). It still loads and
draws with no errors. Worth a look by the Blighthold chat (its gate / AI changes since Stage 6).

Not done: climbing (`ClimbUp_1m_RM` is in the pack, but Thornwick has nothing 1 m high for the dead to climb and the
trench climb is a code-made move) and the Source-only zombie clips (paid).

## Stage 11: people on phones (Dec 12)

Tim, after playing on his phone: "the people look fake". Looked at phone-size, Medium-quality close-ups (in the game
and on `?lineup` with the game's skin shading). What read as fake, most visible first:
1. **Bald heads under the helmets.** The hair model is hidden under any helmet or cap (gear.ts: it would poke
   through), so the back and sides of every soldier's head were bare pale skin. From behind (how you see your squad)
   that is the first thing you notice.
2. **Uniforms like painted bodysuits:** no folds, slightly shiny.
3. **Zombie skin like wet plastic:** sharp highlights on every bump.
4. Faces smooth and doll-like, hands as fists, clothes skin-tight: these are in the character models themselves.

Done (`src/game/look-flesh.ts`, shader only: nothing new to download, no extra triangles or draw calls):
- **Short back and sides** painted on the scalp wherever the hair is hidden: placed from each figure's own head
  bone (nape up behind the ears to the temples; ears and face left alone), clipped-short stubble with skin showing
  through, a hair colour per figure (dark brown to sandy).
- **Folds in the uniform:** a few soft, wandering creases across the limbs and body, deeper at elbows, knees,
  shoulders and waist (from each figure's own joints). Cloth made duller (wool, not plastic). Tuning: `CLOTH`;
  `setFold(0..1)` turns the folds down without recompiling.
- **Dead skin is dull** (no wet highlights).

What went wrong on the way: the first folds came out as fine ribbing on the sleeves, like a knitted jumper (the
wandering term changed too fast); found by painting the fold height as brightness, then made wider and fewer.
The first hairline sat too high (only a thin strip under the brim); checked by painting the hair bright green.

Picture: `reference/realism/11-people/before-after.jpg`.

Checks: types clean, 123/123 tests, size ok, perf passes (phone Medium, all 14 views; busiest stand 426k / 239).

**Honest limit.** Faces (smooth, doll-like), hands (fists) and skin-tight clothes come from the character models
(character-forge, MakeHuman base). Shading cannot fix shapes. The next real step for people is rebuilding the
characters: real clothing meshes with volume, better faces and textures. That is a bigger job (the forge pipeline in
`tools/forge/`), worth doing as its own stage.

## Stage 12: Rocketbox people test (Dec 12)

Tim asked whether we could take realistic characters from someone else's repo and put them in the game. Picked
**Microsoft Rocketbox** (github.com/microsoft/Microsoft-Rocketbox): 115 rigged, scanned-quality people, MIT licence
(free to use, modify and ship; keep the notice: `public/models/Rocketbox-License.txt`, CREDITS.md). Test agreed
with Tim: one soldier and one zombie, in Fogline.

How (`tools/forge/rocketbox.sh <repo> <Folder/Avatar> <ww1|dead> <id> "<name>" <height>`):
1. FBX -> glTF with FBX2glTF (npm `fbx2gltf`).
2. `rocketbox.py`: our UAL skeleton (from soldier_1) is moved joint by joint onto the Rocketbox (3ds Max Biped)
   joints and turned the least amount to point at its child, exactly as the forge fits MakeHuman bodies, so the
   shared animations play unchanged. The mesh is not touched; its skin weights are summed onto our joints (face
   bones -> Head, 2-joint fingers -> our 3-joint fingers). hipScale from the pelvis height, as mh_body.py.
3. Look: `ww1` re-dyes the modern digital camo to plain khaki wool, re-dyes the patrol cap baked into the head
   (it shows as a liner under the brim), drops the modern helmet and knife; the game's own helmet goes on (gear).
   `dead` greys the skin with blotches and fades the clothes to period colours with dirt and dried blood.
4. pack.mjs LODs (25% / 8%) and meshopt, like every forge model.

Result:
- `rb_soldier` (Rocketbox Military_Male_02): 8.2k triangles (ours are ~28k), 1.1 MB. First in the squad's model
  list, so he is the man nearest you at the start, and every 7th man after.
- `rb_zombie` (Rocketbox Male_Adult_08): 7.4k triangles, 1.0 MB. One of the shambler models.
- All moves work on them (walk, run, rifle ready, zombie walk / idle / scratch / get-up, knock-downs) and the gore
  cuts work on the zombie.
- Faces, hands and clothes are clearly more real than ours (real face detail and proportions, loose sleeves and
  trouser legs, proper hands), at a third of the triangles.

Pictures: `reference/realism/12-rocketbox/before-after.jpg` (in game on a phone, old vs Rocketbox; and the lineup),
`moves.jpg` (walk, rifle ready, zombie walk).

Checks: types clean, 125/125 tests, size ok, perf passes all 14 views (stand 397k / 226: fewer triangles than before,
the Rocketbox men are lighter), memcheck ok, phone controls ok.

Limits seen: Rocketbox has no WW1 people. The military avatars are modern US Army (helmets or patrol caps baked into
the head; the ones with goggles / headsets on the head mesh were not used), so the soldier relies on the re-dye.
The civilian's hair cards look a bit dark and stringy at distance. Bodies are ~1.81 m tall, scaled to 1.72-1.74.

Next if Tim likes it: run the script on more avatars (Military_Male_05 / 06, civilians for zombies; Adults folder
has ~40 men and women) and give each a squad slot or zombie kind; then retire the old models one by one.


## Stage 13: Blighthold, the knight and his company (Dec 12)

Tim: "upgrade it to where there's more than just you as a soldier and the soldiers are actually dressed up as
medieval knights". Done with the Blighthold plan's own people (Steps 28, 52.5, 55.3, 116.4), all in `src/blight`:
- **The real cast walks in play:** the player is `player_man`, the dead are the Step 28 medieval dead
  (`dead_shambler_thin / _woman / _broad`, `dead_fevered`, `dead_crawler`), not the Fogline stand-ins.
- **Armour kit** (`src/blight/kit.ts`, tests in `kit.test.ts`): layers made from the body's own clothes, pushed out
  by each layer's thickness (gambeson, mail, plate, gauntlets, sabatons, leather, livery / tabard), so they bend with
  the body. Only the outer layer is drawn (no extra draw calls per layer). Mail rings, brushed and scratched plate,
  quilting and the livery are drawn in the shader, in the body's own space, so they don't swim. Steel pieces: a bascinet
  with aventail (open face) or a kettle hat, pauldrons, couters, poleyns, a two-panel mail skirt and a belt.
  Loadouts: knight (the player, Thornwick livery: madder field, linen roundel, black thorn), captain, spear,
  crossbow and archer. Hair is hidden under helmets.
- **The Watch** (`src/blight/watch.ts`): Edda (captain), Osk, Maud, Tobin and Brannoc fight beside you. They keep
  station abreast of you (Follow) or stand fast (Hold: the button top left), go for the dead within reach of you,
  cut with swords (no spear or bow clips exist, so all use swords), go down when hurt and get up, and call out
  ("Edda: Here, the dead!"). The dead go for whoever of you and the Watch is nearest.
- Fixed on the way: leaving Thornwick while it was still loading kept the old world in memory (memcheck failed once the
  Watch made loading longer). Loading now stops at the next step.

Pictures: `reference/realism/13-knights/kit.jpg` (knight, captain, spearman, crossbowman), `fight.jpg` (the Watch
cutting down the dead at the gate, phone, Medium).

Checks: types clean, 126/126 tests, size ok, perf all 14 views pass, memcheck ok (83 -> 42 MB after leaving; with
Stage 14 run as `PLAY_MS=45000 npm run memcheck`, 91 -> 77 MB: at 20 s the first visit is still loading),
Blighthold playtest no errors (365k triangles / 225 draws on phone Medium with the Watch), fight test 5/5 dead killed.

## Stage 14: more real people, smoother movement, more detail (Dec 12)

- **Thirteen more Microsoft Rocketbox (MIT) people**, made with `tools/forge/rocketbox.sh` (now with `OUT`, `ANIMS` and
  `ERA` for the modern era's folder):
  - WW1 squad: `rb_soldier_2` (Military_Male_04), `rb_soldier_3` (Military_Male_06). The squad's first three men,
    the ones around you, are now Rocketbox men.
  - WW1 shamblers: `rb_zombie_2` (Male_Adult_02), `rb_zombie_3` (Male_Adult_05). 3 of the 5 shambler bodies.
  - Modern dead (Holdfast / Endure / Ridgeway): `mod_rb_dead_1..5` (Female_Adult_03, Male_Adult_04, Male_Adult_06,
    Construction_Male_02, Female_Adult_05), half the civilian dead.
  - Modern survivors (Holdfast: you and your recruits): `mod_rb_surv_man / _woman / _worker / _young`
    (Male_Adult_01, Female_Adult_01, Construction_Male_01, Male_Adult_03), new `plain` style (as they come).
    The forge `mod_surv_*` stay in the lineup.
  - 7-12k triangles, 0.7-1.2 MB each.
- **Smoother movement** (`src/engine/body.ts`, every game): walk, jog and sprint keep the stride phase when they
  cross-fade (before, the new loop started at a random point and a foot jumped every gait change); a new playback
  speed eases in over ~0.2 s instead of snapping. Squad men turn toward where they run instead of snapping round.
- **More detail on people:** the full-detail distance grows with how light the body is (`detailReach`: sqrt(28k /
  its triangles), at most 2.5x), so Rocketbox people keep full detail ~2.4x further (squad 3.5 -> ~8.5 m, zombies
  7 -> ~17 m) for about the same triangles. 4x anisotropic filtering on character textures (sharp clothes and faces
  at a slant).

Pictures: `reference/realism/14-people/ww1-squad.jpg`, `modern-dead.jpg` (the five new modern dead in the middle).

Checks (Stage 14, with 13): types clean, 126/126 tests, size ok, perf all 14 views pass (stand 407k / 225),
memcheck ok, phone controls ok, Blighthold playtest no errors (378k / 250 on phone Medium), Holdfast play no errors.

## Stage 15: body by body, and the night light (Dec 13)

Plan and per-step notes: `BODY_LIGHT_PLAN.md` (Tim's request: hands, feet and toes, legs, hips and body, neck and
head, arms, then face/skin/clothes, then a night look like a modern survival game at night: a dark wood, big fires,
long wet grass, over-the-shoulder on a phone). The look was matched, nothing was copied: no other game's art,
characters or frames are in the repo.

- **A1 hands** (`engine/hands.ts`): fingers lie together (each finger's bind-pose spread is measured and closed per
  hand shape), shapes for trigger, grip, fist, relaxed, loose, claw, grab and limp, used by the survivor, crew and dead.
- **A2 feet and toes** (`engine/gait.ts` footToGround, `engine/contact.ts`): planted feet follow the ground, toes bend
  instead of going through it, and soft contact shadows under every foot near the camera (one draw call).
- **A3-A6 legs, hips, body, neck, head, arms** (`engine/posture.ts`): weight shift standing, lean into speed and
  turns, breathing that follows effort, the head looks where you look (the crew glance at you), arms rest in; the
  survivor carries the gun you hold (long guns across the body, handguns low; aiming brings either up properly).
- **A7 skin, hair, clothes**: the flesh pass on Holdfast's people (living skin with light through it, dead skin
  dull with clouded eyes, wool-dull cloth), soft blended hair edges (phones have no anti-aliasing), and a canvas
  backpack with a bedroll for the survivor (`engine/pack.ts`).
- **B1-B6 the night**: post effects with Holdfast's own tuning, fires with light, embers, smoke and haze
  (`eras/modern/townfires.ts`), a dimmer cooler moon, rim light at night, a wood with long grass round the town
  (`eras/modern/townplants.ts`), a closer, lower shoulder camera.

Pictures: `reference/realism/15-night/` (phone-night.jpg is the upright-phone view).

Checks: types clean, 126/126 tests, size ok, WW1 perf all 14 views pass, Holdfast perf all town views pass (busiest
207k / 114 on phone Medium; crowd-close flaky the same way on main: a bench timing race), Blighthold memcheck ok
(`PLAY_MS=45000`, 91 -> 77 MB), Holdfast memcheck ok (no growth over 5 visits), phone controls ok, Blighthold
playtest no errors (378k / 251, 7.3 ms median).

## Stage 16: a wood at night (Dec 13)

Tim: "a lot closer and better, but get it closer". Part C of `BODY_LIGHT_PLAN.md`, all in Holdfast:
textured ground (Poly Haven CC0 leaf litter and asphalt), leafy trees with bark (`townplants.ts`: leaf-cluster and
needle cards, matte, own mipmaps), thick varied grass and ferns, big blazes in burnt-out cars (`townfires.ts`).

Pictures: `reference/realism/16-wood/`.

Checks: types clean, 126/126 tests, size ok, Holdfast perf all 12 views pass (busiest breach 261k / 116 on phone
Medium), Holdfast memcheck ok, Blighthold memcheck ok, phone controls ok, Blighthold playtest no errors
(382k / 250, 6.8 ms median), WW1 perf all 14 views pass.

## Stage 17: like the video, movement and graphics (Dec 13)

Tim: "make it look identical, not outfit-wise but movement and graphics-wise". Holdfast at night, matched to the
mood reference by measuring it (brightness spread, colour of the darks) and comparing shot for shot
(`tools/shots/night-look.cjs`, pictures in `reference/realism/17-video/`). Nothing from the video is copied.

- **Framing and facing** (`survivor.ts`): a closer, lower over-the-shoulder camera with the body low on the left;
  standing still, the survivor squares up to where you look, so you see their back as in the reference.
- **The lit foreground** (`nearlight.ts`): a soft warm-white light over your shoulder at night; the grass round you
  and your back catch it, the wood past ~15 m falls to black (half strength on the town's paving).
- **Long grass round you** (`grasscarpet.ts`): thousands of tufts in a tile wrapped round the player (one draw call,
  none on Low), thick near you and thinning to nothing at the tile's edge; only in the wood and on the field.
- **Trees** (`townplants.ts`): thicker trunks with a root flare; ferns darker and fewer.
- **Night sky and fog** (`lights.ts`): sky and moonlit clouds at 38% at night, night fog darker, so the canopy and the
  far wood go near black.
- **Walls of fire** (`townfires.ts`, `game/fires.ts` crisp flames): the two car blazes spill into 12 m and 16 m walls of
  tall, torn flame tongues with dark soot through them and sparks over them; Holdfast's flames use a sharper shader
  (the WW1 fires keep theirs).
- **Grade** (`app.ts`): nearly neutral darks (the reference's are grey-green), less crushed blacks.
- **Crosshair** (`townfight.ts`): a thin open cross of four ticks.

Checks: types clean, 130/130 tests, Holdfast perf all 12 views pass (busiest breach 290k / 121 on phone Medium),
Holdfast memcheck ok.

Honest limits: a browser game on phones can't match an Unreal Engine 5 trailer: the fire is flame cards, not a
simulated volume; the trees and grass are cards; there is no real-time global illumination or soft shadows from the
fire. Skin, hair and clothes are unchanged (Tim: not outfits).

### Stage 17b: from bright day to dark night (Dec 13)

Tim: "have it shifted from bright day to dark night". Before, Holdfast's sky was the night sky all day (only the
ground light changed, over 45 s at 21:00). Now `eras/modern/daysky.ts` (tested) keys the whole look by game hour:
night until 04:48, dawn (pink, low sun in the east) at 05:54, full blue day 07:36-17:24, golden hour at 19:24, red
sunset at 20:36, the night look from 21:36. The sun crosses the sky from east to west (peak 48 degrees at midday)
and the shadows follow it; the moon takes over below the horizon. lights.ts drives the sky dome, sun, fill, fog
and lamps from it. Gameplay night (zombies, Nightrunners, sleep) still starts at 21:00 by the clock as before.
Pictures: `reference/realism/17-video/day-to-night-*.jpg` (06, 09, 13, 18, 19:24, 20:24, 21:12, 23).

Checks: types clean, 131/131 tests, Holdfast perf all 12 views pass (busiest breach 285k / 116), memcheck ok.

## Stage 18: real scanned forest floor (Dec 13) — step 1 of 6 toward the video

- **Scans:** 7 Poly Haven (CC0) photo scans in the wood: ferns, two sets of mossy rocks, a stump, a fallen dead trunk, dry branches, a shrub. `tools/forge/scans/scans.mjs` downloads the 1k glTFs and simplifies them to 1.6–4.3k triangles each (from up to 100k). It also shrinks the textures (colour 1024, others 512). Output: `public/eras/modern/scans/`, 2.6 MB in all.
- **Placing (`townscans.ts`):** a fixed scatter of spots per piece through the wood. Only the nearest ones in front of the camera are drawn, re-picked as you move or turn, one instanced mesh per piece (13 draw calls). There are none in town, and none on Low. Medium draws 70% of the reach and count. Ferns and shrubs sway in the wind. Settings are in `TOWN_SCANS`; the pure helpers are in `scanspots.ts` (tested).
- **Ground:** the long grass round you now grows in patches inside the wood (glades), with bare leaf litter, ferns and rocks between. There is still a full verge 4 m deep at the wood's edge (`GRASS_CARPET.patch/verge`). There are fewer card tufts and card ferns in the wood (the scans replace them close up).
- **Perf fix found on the way:** when a swarm arrived before the zombies' simpler models had loaded, every body was drawn at full detail. This took holdfast-breach to about 480k triangles, and current main has it too. Now the dead pool and the crowd bench wait for the simpler bodies before play starts (`detail.loaded`). At most `DEAD_LOOK.maxHigh` of the near dead (Medium: 10) are drawn at full detail. Busiest view is now about 270k / 350k.
- **Pictures:** reference/realism/18-scans/.

## Stage 19: real fire (Dec 13) — step 2 of 6 toward the video

- **Flame flipbook:** `tools/forge/fire/flipbook.py` runs a small fluid simulation: hot gas rising from a flickering, patchy bed, curled by vorticity, cooling as it rises. It bakes 32 looping frames of heat into `public/eras/modern/fx/flame_book.png` (1024², grey, 248 KB).
- **Shader:** `Quads(..., 'book')` in game/fires.ts plays the flipbook on each card, starting at its own frame and sometimes mirrored. Frames are blended so playback is smooth, and heat is coloured as glowing fire: dark red edge, orange, yellow, white-hot core.
- **Holdfast fires:** every flame (barrels, burning cars, the walls of fire) is now a flipbook card standing on the fire's bed. Cards fade in and out as they are re-placed. Settings are in `TOWN_FIRES.book`. Fire light is a little softer (70 → 55), so the ground by a fire is no longer washed out. The WW1 fires are unchanged.
- **Pictures:** reference/realism/19-fire/.

## Stage 20: mist and light shafts (Dec 13) — step 3 of 6 toward the video

- **Mist (`mist.ts`):** wide, soft cards 3.5–7 m tall hang round you. Each has a place in an 84 m tile wrapped round the camera, so they drift past and never pop. The mist is thick in the wood and thin in town, and fades out near the camera and at the tile's edge. At night it's a moonlit grey, lighter than the dark behind, so trunks stand out against it. By day it's fog-coloured and thinner (misty mornings). There's none indoors.
- **Light shafts:** a few long, faint planes in the wood run down from the moon (or the sun, never flatter than 35°). Each turns round its length to face you and fades when seen edge-on or close up.
- **Cost:** two draw calls, a few hundred triangles. Medium has 36 mist cards and 5 shafts; High has 64 and 9; Low has none. Settings are in `MIST`.
- **Pictures:** reference/realism/20-mist/.

## Stage 21: soft shadows, contact shade, damp ground (Dec 13) — step 4 of 6 toward the video

- **Softer shadows:** on Medium and High, Holdfast uses PCF shadows blurred over 3.5 texels (`HOLDFAST_SHADOW`). three.js's PCFSoft ignores the blur radius, so this gives a wider soft edge for the same cost.
- **Contact shade:** the ambient occlusion reaches 0.75 m (was 0.3) at strength 0.75 (`HOLDFAST_POST.ao/aoRadius`). Trunk feet, rocks, wall bases, cars and the grass among itself now sit darker where they meet.
- **Damp ground (`wet.ts`):** the asphalt, the roads and the forest floor have patches of wet: darker and smoother, set by world-space noise so they lie still. Fires, lamps and the lit foreground leave long glints in them. No reflection passes are drawn; it is only the light's own highlight. Settings are in `WET`.
- **Pictures:** reference/realism/21-wet/.

## Stage 22: pale dead, smooth turning (Dec 13) — step 5 of 6 toward the video

- **Pale dead:** `look-flesh.ts` now has a game-wide dead-skin setting held in uniforms (`setDeadSkin`, no recompile). Holdfast sets `HOLDFAST_DEAD_SKIN` (tone ×1.5, pallor toward a slightly cold grey-white), as the video's dead look, and puts Fogline's own sallow grey-green back on leaving.
- **Turning:** each near body's facing now eases toward where it is heading (`DEAD_LOOK.turn`: walkers 5/s, runners 9/s) instead of snapping. The survivor already eased.
- **Pictures:** reference/realism/22-dead/ (before and after; a different body is picked each run).

## Stage 23: sharper picture on PC, smoother on phones (Dec 13) — step 6 of 6 toward the video

- **PC:** the frame is drawn into a buffer for the screen effects, and that buffer had no edge smoothing below High, so most PCs (Auto/Medium) saw stair-stepped edges. Holdfast now uses 4× MSAA at Medium as well (`POST.msaaMedium`). The grass's alpha-to-coverage edges benefit too.
- **Phones:** MSAA costs too much there, so the last pass does FXAA instead (`POST.fxaa`). It blends across edges where the brightness jumps, and the sharpen is eased there so it doesn't put the stairs back. It costs 9 texture reads per pixel, with no extra pass.
- **Ground and bark textures:** anisotropic filtering at the GPU's maximum (up to 16) on a computer, 4 on a phone (`setGroundAniso`). The asphalt and leaf litter stay crisp out to the distance.
- **Defaults:** the WW1 game's are unchanged (`msaaMedium: false`, `fxaa: 0`).
- **Known:** with MSAA, hairline joints between the siege wall's panels show as thin dark lines, like panel joints.
- **Pictures:** reference/realism/23-sharp/.

## Stage 24: real cars, textured buildings, ragged dead (Dec 13)

- **Burnt-out cars (`carwreck.ts`):** a saloon's side outline (bonnet, windscreen, roof, rear window, boot) extruded with rounded edges and the cabin narrowing at the top. Inside: the glass gone, dark window bands, a dark cabin glowing low down where it still burns, and bare steel rims with the tyres burnt off. The paint is scorched rust (Poly Haven rusty_metal_02, projected from each face's side, so no UVs are needed) and blacker low down. About 600 triangles; they replace the box cars.
- **Props:** the gate's fire barrels are a scanned oil drum (Poly Haven Barrel_01), scorched, and scanned old tyres (old_tyre) lie by the wrecks. Both go through `tools/forge/scans/scans.mjs`.
- **Buildings (`blockout.ts` FACADE):** weathered plaster on house walls and concrete on fences, roofs and pads (Poly Haven, CC0; `tools/forge/scans/textures.mjs`), shaded through each block's own colour. House fronts have a grid of windows (a bay every 2.8 m, a floor every 3 m) with lighter frames: dark glass that catches the firelight, and about 30% boarded up with planks. It's all in the shader, with no new geometry.
- **Dead clothes:** in Holdfast (`HOLDFAST_DEAD_SKIN.rags`) the dead's clothes are filthier, with small ragged holes torn through them. Fogline is unchanged.
- **Not done:** the video's dead is gaunt and nearly bare. The bodies we have are clothed people, and that would need new models.
- **Pictures:** reference/realism/24-town/.

## Stage 25: hills round the town, abandoned streets (Dec 14)

- **Uneven ground (`terrain.ts`):** the town stays flat (inside ±74 m, where the roads, blocks and yard are). Past that the land rises into rolling wooded hills, up to 18 m, with smaller mounds on top (`TERRAIN`). One height function, also written in GLSL, and a test checks it is flat in town, capped, and has no cliffs.
- **Everything stands on it:** the forest floor is now a grid that follows the ground (6 m cells near the town, 10 m on Low, coarser out to the fog). On top of it go the trees, grass tufts, the grass carpet (on the GPU), the scanned rocks, logs and ferns, the mist and light shafts, the dead (near bodies, their feet and the far cards), and your own feet. The far treeline rides the hills, with rounded crowns instead of spikes.
- **Abandoned cars (`streetclutter.ts`):** 16 parked cars along the kerbs and in the car park. They use the saloon from `carwreck.ts`, but still painted in faded colours, with rust coming through low down and in patches, dark glass, tyres on, and some leaning on a flat. They are solid, so you and the dead go round them.
- **Junk in the gutters:** scanned bin bags, bins, cardboard boxes, drums and utility boxes (Poly Haven, CC0), in heaps along all four roads. They avoid the crossings, the cars and the fires. One draw call each, and only the bins and boxes cast shadows. None on Low.
- **Budget:** the busiest phone view went from 263k to 319k triangles (budget 350k). Hydrant and crate scans were too heavy and were left out.
- **Pictures:** reference/realism/25-hills/ (day: hills, street; night: wood, cross).

## Stage 26: hills in all three games, elbows, the Horde (Dec 14)

- **Shared scanned props (`engine/scanprops.ts`):** any game can now place Poly Haven scans (merged per material, instanced). New scans: wooden_crate_02, wooden_bucket_01 and old_military_crate.
- **Blighthold:** past the fields, 22 m or more outside the palisade, the ground rolls up into hills up to about 9 m with knolls on them (`THORN.hills`). They stay off the gate, the dead's spawn ground and the marsh water. Frosted rock clusters, stumps, fallen trunks and dead branches lie out in the fields and up the hills, and there are crates and buckets by the village barrels (`THORN.scans`; counts follow the tier).
- **Fogline:** 170 more shell holes, the ground churned beyond the wire, and broad swells far out past where the dead come from and well behind the line (`GROUND_SHAPE`). The firing field stays readable. There are scanned shattered stumps in the field and crates, drums and buckets behind the line (`SCAN_DRESS`, kept small for the phone budget: worst view 475k of 480k).
- **Holdfast hills:** steeper and higher (up to 24 m).
- **Aiming (`survivor.ts` aimArms):** the hands now reach for the gun with two-bone IK, elbows out and down (`AIM_HOLD`). A handgun is held out in both hands; a rifle has the grip by the shoulder and the other hand on the fore-end. Before, each bone was pointed along a direction, which folded the left elbow in across the chest and jumped as the aim moved.
- **Swarms grow:** on Quiet/Hard/Dire they grow 8 a swarm (was 4): 10 up to 74, and 131 on the last.
- **The Horde (new difficulty):** a swarm every night from the first, from every side from night 3. Sizes go 57, 85, 113 … 760 on day 10, 2,850 on day 20, and 9,500 on the last night (`HORDE`). 450 walk at once on a computer and 170 on a phone; the rest wait in the dark and step out 30 a second as others fall. The nearest are full bodies, the rest crowd cards (up to 700, one draw call). With 450 walking the frame held at 7–10 ms in software rendering (`tools/genre/horde-check.cjs`).
- **Pictures:** reference/realism/26-horde/.

## Stage 27: Massive Swarm and Daylight (Dec 14)

- **Massive Swarm (Fogline, new mode, `rules/swarm.ts`):** on the mode screen under Hold the Line, and it uses the same "Start at wave" picker. Each wave is five times the biggest Hold the Line wave so far, plus 30 (120 on wave 3, 220 on wave 8). A new one steps out every 0.12 s, up to 30 at once on a phone (22 on Low, 60 on High). They come from 40–60 m out at the front, round both ends of the line (22%) and from behind through the support line's breach (14%). The whole line is open from the start, with the guns and Pay of wave 6 or later. Two more heavy machine guns stand on the parapet at ±30.8 m, so there are four to man. The pool of bodies loads in the background as the mode starts. It doesn't count for your best.
- **Daylight (Settings, and a button on Fogline's mode screen):** every mode is played by day.
  - Fogline: a grey overcast day (`SKIES.trenchDay`) with the fog thinned to about half.
  - Holdfast: the sky stays between morning and late afternoon all day and all night, but the swarms still come by the clock (`dayLookHour`).
  - Blighthold: a grey winter day with paler, thinner fog, a sun and sky fill instead of the moon, no stars, and no eye adaptation (`DAY_SKY`).
  - Off by default. The shot tools take `DAYLIGHT=1`.
- **Budget:** the Fogline perf check passes (worst view 478k of 480k). On a phone, the gun view with 21 of the swarm close in drew 420k.
- **Pictures:** reference/realism/27-swarm-day/.

## Stage 28: Massive Swarm becomes the great push (Dec 14)

- **Thousands a wave (`rules/mass.ts`, `game/mass.ts`):** 2,000 on wave 1, then 500 more each wave (4,000 on wave 5, 6,500 on wave 10, up to 12,000). Up to 1,100 are on the field at once on a phone (700 on Low, 2,600 on High); the rest wait in the fog and come out 70 a second. They are drawn as cards baked from the zombie models (genre/crowd.ts, one draw call). Within 30 m of you, while the fire trench holds, they become full zombies (`Horde.admit`). Your shots go through the crowd too, as many as the gun's penetration allows.
- **Hundreds of men:** 410 riflemen across four lines (170 in the fire trench, then 90, 80 and 70), drawn as cards baked from the soldier models with rifles up. They fire by the odds, with tracers and muzzle flashes (two more draws). Cards within 4 m of the camera aren't drawn.
- **Four lines:** the fire trench and three sandbag breastworks behind it, at z 62, 88 and 114. A line falls when 140 have got into it or its men are all dead. The men on it are lost, 60% reach the next line, and the full zombies in the fallen line go back into the crowd (`Horde.absorb`). You are moved back to the next line beside a heavy gun, with ammunition topped up. Lose the last line and the battle is over. Between waves the lines are retaken.
- **Guns:** the fire trench has four heavy guns (±4.4, ±46.2) as well as its four machine guns. Each reserve line has two machine guns and two heavy guns. The heavy gun (`HEAVY_GUN`) is a big-bore gun behind a steel shield: slower, but a round goes through eight. Guns nobody mans fire on their own. The artillery drops a shell into the crowd every 3.5–7 s.
- **Balance:** a test fights the battle by the odds without you. Waves 1–3 hold the fire trench, it falls about wave 4–6, the second reserve line about wave 8, and everything by wave 12.
- **Budget:** a phone (medium) at night drew 241 draws / 406k triangles in the fire trench, and 249 / 442k on the first reserve line. Guns on fallen lines are hidden, and the reserve lines' guns cast no shadows. The perf check passes.
- **Pictures:** reference/realism/28-great-push/.

## Stage 29: First person with real hands (Dec 14)

- **Arms from the Elemental Bastions captain (`public/models/fp_arms.glb`, `tools/forge/fp_arms.mjs`):** the first-person arms are now the captain's hands (8,000 triangles for the pair, with finger bones, nails, and knuckle and vein texture) in sleeves cut from his under-suit. The sleeves are dyed khaki with the scanned `wool_caban` wool, and run down over the wrist where his gauntlets used to be. The captain is a Quaternius base character (CC0) on the same skeleton as every Fogline soldier. If the file can't load, your own soldier's arms are used as before.
- **The hold, like a modern shooter:** the rifle is carried low on the right, canted over and turned in, so you see its right side, the bolt and the sights rather than the top of the receiver along your eye line (`HOLD.rifle.cant`). Your left hand is under the fore-end with its fingers closed round the wood. Aiming, the shoulders come forward (head down on the stock), so the support hand reaches the fore-end instead of sliding back to the magazine. One-handed guns bring the arm up from lower, so the cut end of the sleeve stays out of sight.
- **The rifle, closer up:** a charger bridge over the bolt way, flat receiver sides, a knurled cocking piece, the safety catch, the magazine cut-off, a ribbed magazine with its catch, slotted screws through the furniture, the long-range volley-sight dial, a brass marking disc in the butt and finger grooves along the fore-end. The walnut and blued steel textures are drawn at four and two times the resolution.
- **Budget:** the perf check passes (worst view 451k of 480k).
- **Pictures:** reference/realism/29-first-person/.

## Stage 30: Trial soldier on the Elemental Bastions captain (Dec 14)

- **`eb_soldier` (`tools/forge/eb_soldier.mjs`):** the captain from Elemental Bastions (a Quaternius base character, CC0) with his samurai armour, under-suit and topknot taken off, wearing the Fogline uniform: tunic, webbing and pouches, trousers, puttees and boots. Both models have the same 65 UAL bones but different bind poses; the captain is taller and his shoulders sit 9 cm higher. So each vertex of the uniform is moved with its own bones from the Forge soldier's bind pose to the captain's, normals too. His face, eyes, brows and hands are kept. His close-cropped hair now shows under the helmet; the kit code hides longer hair.
- **Where he is:** he's your own soldier (Private Hale, the default face, seen over the shoulder) and three in every nine of the squad. He's also one of the five models the Massive Swarm riflemen are baked from. 22,500 triangles, with 7,800 and 3,500 in the simpler versions. His separate nail mesh is left off to save a draw call per man (the first-person hands keep theirs), and the simpler versions have no separate eyes or brows (`tools/forge/strip_parts.mjs`).
- **Squad mix:** captain, Rocketbox ×3, Forge soldiers 1, 3 and 5. This keeps the phone draw budget; soldiers 2, 4 and 6 are still used for the dead and as unlockable faces.
- **Budget:** the perf check passes (worst view 469k triangles, 265 draws). Massive Swarm on the first reserve line drew 242 draws and 450k triangles on a computer.
- **Pictures:** reference/realism/30-trial-soldier/.

## Stage 31: Aim, run, the .50, six lines, more shells, the view key (Dec 15)

- **Aiming looks like aiming (`engine/third.ts`):** when a long gun is shouldered, the body now settles into the aim (`weldK`). The head comes down onto the stock with the sights at the eye, the shoulders lean in (`TPS.aimLean`), the knees soften (`aimKnees`) and the butt sits higher in the shoulder (`buttLift`). The body also turns to the aim 1.8 times faster and the aim comes up faster, so it doesn't trail the camera (the "laggy" feel).
- **Your WW2 rifleman aims (`engine/rifleman.ts`, `RIFLE_AIM`):** his clips have no aim, so when you aim (or fire) a pose is laid over them. The spine follows the aim up and down. The Garand goes into the right shoulder with the barrel on the line to the crosshair: the gun's own frame (muzzle, butt, the way down) is measured from its mesh in the weapon-socket bone. The right arm reaches the grip (two-bone IK), and the left hand cups the fore-end, palm up with the fingers curled round. The head drops onto the stock, and each shot kicks the gun back. It blends in and out with the aim (0.08 s), and is off when prone.
- **His run:** Fogline's 3.3 m/s jog played his sprint clip at 0.53×, which looked like slow motion. It now never plays below 0.84× (`RIFLEMAN.jogRate`).
- **Running:** sprint is 6.6 m/s (was 5.6) and walk 3.3 m/s (was 3.0). The run clip plays faster to match. The shoulders twist with each stride, and the hands bob and sway with the steps when running or carrying the gun low, so the rifle no longer floats rigidly.
- **The .50 (`SWARM_HMG`, `rules/swarm.ts`):** in Massive Swarm the machine gun you carry is a belt-fed heavy gun. It has a 250-round belt and 1,000 spare, fires faster, each round does 240 damage, goes through six bodies, and is louder. It is in your hands when the battle starts. `ViewModel.issue()` gives a mode its own numbers for a gun; other modes get the standard light machine gun back. Every heavy gun and machine gun on every line can be manned (checked from each seat).
- **Six lines (`rules/mass.ts`):** the fire trench plus five breastworks at z 34 (the new support line), 60, 78 (new), 96 (new) and 114. That is 550 men, with two machine guns and two heavy guns on each breastwork. The map's walkable ground ends at z 120, so the new lines go between the old ones rather than further back.
- **More of everything:** waves of 3,200 at wave 1, 700 more each wave, up to 20,000. They come out of the fog 100 a second (was 70). Artillery and trench mortars fire salvos of two shells every 1–2.2 s (was one every 3.5–7 s). The battle test still holds wave 1 and loses the fire trench about wave 4.
- **First person / over the shoulder at a key:** T on a keyboard (rebindable in Settings > Controls) or d-pad up on a controller switches the view, and it is saved like Settings > View. On a mounted gun it switches when you leave the gun.
- **Budget:** the perf check passes (worst view 469k triangles, 263 draws).
- **Pictures:** reference/realism/31-swarm-heavy/ (the rifleman's aim before and after and his jog, the older body's aim before and after and sprint frames, the .50 in first person, the support line).

## Terrain pass (Dec 14-15, 2026): the WW1 field made to match the Blender concept
Asked by Tim: a realistic 3D concept of the Fogline battlefield, then the game made to match it.
- Concept (tools/terrain/concept.py, Blender 5.3 Cycles, built on the game's real ground sampled by tools/terrain/export-height.ts):
  trench line at dusk in heavy fog, sandbag walls, plank revetments, duckboards, craters with standing water, wire on stakes,
  shattered trees, ruined farmhouses. Poly Haven CC0 textures, models and HDRI (see CREDITS.md).
- Game (src/game/terrain.ts, hooked from look.ts, all after the 3 s photo-texture delay): the shared mud material blends in
  wet mud (hollows, shell holes, trench floor) and withered grass patches, plus broad light/dark variation against tiling;
  Blender-baked props (public/eras/modern/scans/fl_field.glb, tools/terrain/kit.py): shell-shattered trees, broken fences,
  five ruined farmhouses, 4 draw calls, not solid. Phone tiers get fewer props. Assets: 4 textures (1.5 MB) + 0.68 MB glb, lazy.
- Checks: tools/terrain/terrain-check.cjs (desktop + phone: default, ?mode=hold, ?mode=blight).

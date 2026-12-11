# Fogline graphics and controls pass (Dec 11, 2026)

Asked by Tim: "I can't even move and shoot, and the graphics aren't as good as State of Decay and Call of Duty."
Worked in its own chat next to the Fogline plan chat, which keeps going with its steps. To stay out of its way,
the look work lives in **`src/game/look.ts`** (plus small, marked changes in `engine/stage.ts`, `engine/post.ts`,
`engine/sky.ts`) and is switched on by one line in `game.ts`.

## Goal (done when all are true)
1. On a phone and on a desktop, through the real Title > Play > Hold the Line flow, you can move, look and shoot.
2. Side-by-side shots (front, along the trench, no-man's-land, a fire close up) are clearly more realistic than
   before: lit sky, fog you can see, wet ground that catches the fires, detailed surfaces, warm fire light against
   cold moonlight, a filmic grade.
3. `npm run perf` still passes the phone budget (480k triangles / 270 draw calls on Medium).
4. `npm run check` and `npm test` pass; the work is on `claude/fogline-plan` and on the live site.

## Steps
| # | Step | What |
|---|---|---|
| C1 | Controls | `#ui > *` outranked `.hurt { pointer-events: none }`: the invisible damage flash covered the screen and ate every touch and click. Fixed with `:where(#ui) > *`. Checked through the real flow on phone and desktop. |
| G1 | Night sky | Moon with halo, moonlit cloud edges, faint stars through gaps, far artillery flashes lighting the cloud base on the horizon. |
| G2 | Light | Colder, stronger moon key light and fill so the field reads against the warm fires (the Call of Duty night look). |
| G3 | Fog you can see | Two thin ground-mist sheets drifting over no-man's-land, following the ground and fading softly into it. |
| G4 | Wet world | Rain-wet mud and boards: darker, glossier, puddles in the trench floor and craters that catch fire light; sky reflection from the new sky. |
| G5 | Surfaces | Higher-detail Poly Haven (CC0) textures with normal, roughness and AO maps for planks, timber, mud and sandbags; round, smooth-shaded sandbags; turbulent flames (fires, flamethrower, petrol trap). |
| G6 | Post | Sharper image (unsharp mask) and a gentle filmic contrast curve on top of the existing grade and bloom. |
| G7 | Check | Before/after shots, perf, check, tests, phone flow. |
| G8 | Contact shadow (pass 2) | Ambient occlusion from the depth buffer (`engine/post.ts`): creases between sandbags, under boots, where walls meet the floor. Half size, depth-aware blur; high 12 samples, medium 6, low off. Fire and lamp pixels are left alone; fades out with distance into the fog. The gun is drawn after it. |
| G9 | People (pass 2) | `game/look-people.ts`, through an optional hook in `engine/character.ts` (other modes don't set it): matte wool and webbing, mud on boots and puttees up to the knee, dirt, colder skin, a fine twill weave, a faint moonlit edge. |
| G10 | Light in wet air (pass 2) | `game/look-glow.ts`: a soft warm haze around every fire and lantern, flickering with the fire's light; one instanced draw. |

## Status (Dec 11)
All steps done. C1 on `main` (live) and `claude/fogline-plan`; G1-G6 on `claude/fogline-plan`.
- Checked through the real flow on phone and desktop: stick/WASD move, drag/mouse look, FIRE/click shoots.
- `npm run perf` with a 15 s settle: every view passes (worst along-right 447k / 246, mid5 430k / 252); the look
  adds about 4k triangles and 2-4 draw calls (mist sheets). With the default 6 s settle a view can read ~1M:
  for the first seconds after Play the squad is drawn at full detail until its lighter models stream in
  (`engine/character.ts`, pre-existing; the unmodified build showed it too). The photo textures now start 3 s
  in so they don't compete with those models.
- What was done for the GPU: the sky is drawn after the world (it was drawn first, under everything), fewer
  noise octaves, the mist uses a coarser grid on phones, low tier keeps the old textures.
- Not done (bigger jobs, worth a plan of their own): volumetric light shafts, higher-detail character faces,
  destructible/decal mud.

## Pass 2 status (Dec 11)
G8-G10 done and checked: tsc, tests, phone and desktop move/look/shoot, Blighthold still opens, before/after shots.
Perf: AO adds no triangles or draw calls (3 screen passes, left out of the counts); the haze adds 1 draw. The
`mid5` view swings 435k-485k between runs on plain main too (random zombies), so it can read just over 480k.

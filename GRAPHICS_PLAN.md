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
| G2 | Light | Cold blue-grey moon key light with longer shadows, colder ambient, fire pools warmer and stronger so the two contrast (the Call of Duty night look). |
| G3 | Fog you can see | Low ground-fog layer drifting over no-man's-land (soft depth-faded sheets), height fog, glow halos round fires and lamps. |
| G4 | Wet world | Rain-wet mud and boards: darker, glossier, puddles in the trench floor and craters that catch fire light; sky reflection from the new sky. |
| G5 | Surfaces | Higher-detail Poly Haven (CC0) textures with roughness maps for planks, mud and sandbags. |
| G6 | Post | Filmic grade (teal shadows, warm highlights), stronger bloom on fires, sharper image, ambient occlusion feel. |
| G7 | Check | Before/after shots, perf, check, tests, phone flow. |

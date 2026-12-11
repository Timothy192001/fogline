# Step 26: light phase check

`contact.jpg`: every camera spot at every tier (Low/Medium at phone size 844×390, High/Ultra at 960×540; 1280×720
High takes over 2 minutes to load in the software renderer). Single shots `<spot>-<tier>-<size>.jpg`; bench views
`card-full-medium-moon.jpg`, `hero-full-medium-torch.jpg`. Most spots look at bare ground because Thornwick itself is
built in Phases D–E; the light, fog, sky and fire look the same at every tier.

## Budgets (one frame, `tools/blight/frame-profile.cjs` and `spot-shots.cjs`)
| tier | busiest view | budget |
|---|---|---|
| Low | 53k triangles / 77 calls | — |
| Medium (phone) | 130k / 132 | 480k / 270 |
| High | settled 775k / 479; while LOD fades run 917k / 502 | 1.5M / 600 |
| Ultra | settled 2.15M / 759 (smithy); while fades run 2.50M / 813 | 3M / 900 |

`stats-<tier>.txt` (spot-shots) read High/Ultra while every zombie was still fading (in the software renderer a
0.4 s fade lasts many seconds), so they are higher than the real steady state; `frame-profile.txt` has both.

## Fixed over budget
- High was 1.9M triangles / 922 calls per frame (Ultra 3.0M / 1378): the AO normal pass is a full scene render and
  every scene render redrew all shadow maps (3 cascades + the fire's cube shadow), so shadows were drawn twice.
  The AO pass now draws them and the main render reuses them (`post.ts`). Shadows look identical.
- The outgoing LOD level no longer casts a shadow during a fade (the incoming .lod casts the same shape).

Memcheck: 5 visits, after-leave counts flat.

NEEDS PHONE TEST: Enter Blighthold on your phone and walk from the gate to the square. Does the night look dark
but readable, and do the torches flicker nicely?

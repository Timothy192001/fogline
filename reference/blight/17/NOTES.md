# Step 17: light probes

`compare.jpg`: top row flat sky fill (`?probes=0`), bottom row light probes, at High. Left to right: open ground, under
the lean-to, beside a brazier. Single shots are `<place>-flat.jpg` / `<place>-probes.jpg`.

Measured probe light, linear (up-facing, R/G/B):
- old flat sky fill: 0.04 / 0.07 / 0.14 everywhere
- open ground by the gate: 0.15 / 0.10 / 0.14 (warmer: it sees the torch-lit walls and flames)
- under the shelter: 0.05 / 0.04 / 0.07, about 3x darker than the open ground nearby
- facing a brazier: 0.28 / 0.10 / 0.08, warm bounce

The difference in the pictures is subtle, because the moon and the real fire lights dominate a night scene and the
probes replace only the soft fill. The hero under the roof does read darker, and the side facing the brazier warmer.

Cost: 4 texture reads per character pixel. A full-screen close-up of the hero measured 184 ms (off) vs 186 ms (on)
per frame on the software renderer, about 1% (noise is about the same size). That is roughly 0.1 ms on a 10 ms phone frame. NEEDS PHONE TEST.

Bake: 16x14 probes (4 m apart), 16 px cubes. 3–13 s on the software renderer, so it ships pre-baked in
`public/blight/light/probes.json` (19 KB, `tools/blight/bake-probes.cjs`). A browser bake is cached per tier in localStorage.

17.3 (baked AO in static building textures) is not done. The placeholder square has only boxes (24 vertices each)
to bake into. It moves to the building kit (Phase E, Steps 61+), where buildings get real geometry.

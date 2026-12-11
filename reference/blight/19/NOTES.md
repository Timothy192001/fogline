# Step 19: fog

`compare.jpg`: left Medium, right High. Top row is the placeholder gate, bottom row the square.

- Height fog on every tier: the fog is 3.2x thicker at the ground and thins with height (it halves about every 1.3 m).
  It is 1.6x thicker again in the fields north of the wall and 2.6x in the marsh. From the wall-walk (5 m up) you
  see further than from the ground. The model is tested in `fog.test.ts` (ground vs wall-walk, fields vs village).
- High/Ultra: fire light in the fog. The 4 real fire lights glow in the fog along every view ray. The glow uses the exact
  inverse-square integral, scaled by the fog density, so it is cheap and needs no extra pass. The sky gets the same
  glow. Toward the moon the fog glows with forward scattering.
  - These are glow halos, not shadowed shafts. Shadowed god-rays need a ray-marched pass that samples the shadow
    maps. That waits for the post pipeline (Step 23) and is not built now.
- Low/Medium: a soft glow sprite around each fire instead (no per-pixel cost).
- The fog thickens wave by wave (`fogForWave`: +0.0025 per wave up to 0.05), easing in slowly. The shell has one
  wave, so this goes live with the rounds in Phase F.
- Cost: phone Medium 66k triangles / 81 draw calls at the gate (the glow sprites add a few draws). On High, every
  fogged pixel does 4 short light loops.

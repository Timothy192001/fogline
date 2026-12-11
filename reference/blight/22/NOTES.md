# Step 22: ambient occlusion

`compare.jpg`: columns are AO off, AO on, and the AO buffer itself (`?aoview`). Rows are the Bench hero's hand and the
square (High).

- High/Ultra: GTAO (three's GTAOPass) runs before the world pass, with its own depth/normal pass and a denoise.
  It writes nothing to the frame. Instead every built-in material reads it by screen position (patched `aomap_fragment`)
  and multiplies **only the ambient light** (indirect diffuse, and the env reflections with specular occlusion). Direct
  moon and fire light are never darkened, as 22.2 asks.
- Tuned small for contact: 0.25 m radius, scale 3. The AO buffer shows the darkening where the pommel meets the
  thigh, where the fingers wrap the grip, under the barrels and at the foot of the posts. In the lit picture the effect is
  subtle, because ambient light is a small part of a night scene. That is intended.
- Sprites, glow decals, puddles and the sky are left out of the AO depth pass. Before that fix they printed black boxes.
- The fabric view is a flat test plane with nothing to occlude. The real check comes with the fabric library (Step 47).
- Off on Low/Medium (phones): those tiers have no AO pass, so the phone budget is unchanged (Medium 67k / 97).
- Cost on High: the AO depth pass draws the scene again, so draw calls about double (square: 286 → 587, 580k → 1.16M
  triangles). That is a desktop tier, but Step 26 should check whether High wants AO at half resolution.

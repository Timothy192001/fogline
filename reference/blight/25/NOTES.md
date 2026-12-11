# Step 25: model pipeline (meshopt, LOD, impostors, merging)

Made by `node tools/blight/lod-shots.cjs` (pop test, barrels/square/fields, draw calls → `report.json`) and
`node tools/blight/impostor-shot.cjs`. Headless SwiftShader: frame times mean nothing here; High runs at a few
frames a second, so a 0.4 s fade lasts many real seconds (the tools wait for fades to finish before counting).

- **Test model**: `prop_barrel` (original, built in code by `tools/blight/pack-glb.mjs --barrel`): 1296 / 328 / 116
  triangles (100 / 25 / 9%), 11.6 / 5.8 / 4.2 KB, all `EXT_meshopt_compression` + quantized, loaded with
  `MeshoptDecoder` (`src/blight/props.ts`). Its wood and iron are the village's shared materials (wood wears the
  Step 24 texture set). `barrels-high-merged.jpg`. `npm run size` checks budget, meshopt and the three levels.
- **LOD distances per tier** (`TIERS.lod` = to .lod / to .far / to impostor): low 10/28/45, medium 14/40/60,
  high 20/60/90, ultra 30/80/120, with an 8% hysteresis band. The dead used fixed 7/24 m before.
- **Pop test** (`pop-<tier>-to-<level>-before|mid|after.png`): camera and pose held still, the level switched by
  moving the distances, frames grabbed through the change. High (dither cross-fade, 0.4 s): the switch to .lod is
  spread over several frames (largest single frame 29% of the whole change; `mid` shows the blend). Low (no fade)
  switches at once, as planned. The whole .lod change is small (mean 2.3 grey levels over the figure crop).
  **Found and fixed**: the figure's shadow vanished at the first switch (only the full model cast shadows), a pop
  on the ground no fade could hide; now the .lod level casts too (the .far level, past 40–80 m in fog, doesn't).
  That costs about 230 draw calls on High desktop (3 cascades); Medium stays at 110 calls / 183k triangles
  (budget 270 / 480k).
- **Impostors** (`impostors-high.jpg`): cards in 8 views next to two real dead at 22–36 m (closer than they will
  ever be used, to judge them). Each card shows the view that matches its angle. 40–160 figures are one draw call.
  Tint matched by eye at night (`IMPOSTOR.tint`). In the real fog at 60–110 m they are dim shapes
  (`fields-high-merged.jpg`), which is the point.
- **Merging** (`mergeStatic`): village 32 meshes → 20 (18 merged). Draw calls High: barrels view 885 → 810,
  square 871 → 788; Medium 124 → 110.
- Memcheck: 5 visits, after-leave counts flat.
- NEEDS EYE CHECK on a real desktop GPU at full frame rate: walk away from one of the dead on High and watch for
  the switch at 20 m and 60 m.

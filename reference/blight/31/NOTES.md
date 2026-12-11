# Step 31 — pores and micro detail

- Map: `public/blight/textures/medium/skin_detail_h.png` (512 px, tiling, procedural from `tools/blight/micro.py`;
  R pores, G cross-hatch lines, B creases; heights, 0.5 = flat). Loaded by Medium, High and Ultra; freed on leave.
- Shader (`skin.ts`, `BF_SKIN_DETAIL`): triplanar on the bind pose (~2.5 cm per tile, so real-world scale on every
  UV layout), bumped onto the normal from screen-space slopes, faded out from 0.35 m to 1.2 m.
  Per vertex `skinDetail`: pore scale (1.4 nose/cheeks, 0.75 forehead), hand lines (hand bones), knuckle creases.
- `ultra-close-and-2m.jpg`: top: Ultra eye view (~10 cm) shows pores on the brow and lid skin, hand at ~15 cm shows
  fine lines and knuckle creases; bottom: 2 m with and without detail — the same (mean pixel difference 0.9/255).
- `weaker-first-try-vs-off.jpg`: first, half-depth try (left) vs `&nodetail` (right).
- `medium-eye.jpg`: Medium at half strength. Low has none. Phone look: NEEDS PHONE TEST.
- Bench: `&nodetail` switches it off to compare.

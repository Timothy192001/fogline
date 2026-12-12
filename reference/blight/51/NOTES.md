# Step 51 — Plate and steel

- `tools/blight/plate.py` (original, made by code; tileable): set `plate` (faint round-faced hammer marks, uneven
  polish in roughness, rust field in ORM blue) and set `rust` (orange bloom to dark scale, pits, lifted flakes).
- `src/blight/plate.ts` `steelMaterial(t, sets, tier, rust, 'piece'|'bind', [w, h])`: hammer marks and polish; file
  marks (striations, bare bright steel, less rust) in a 7 mm band along piece edges; rust from one amount in three
  stages (bloom in the dents first, pitting from 0.3, flaking from 0.6). Presets `PLATE.rust`: watch 0.16 (light),
  worn 0.4, dead_knight 0.85 (heavy). `rivetGeometry()` domed heads, `breastplateGeometry()` a test shell; straps
  use leather.ts.
- Bench `?mode=blight&bench=breastplate` (Watch plate left, Dead Knight right; `&rust=0..1`, `&plate=dead`).

Pictures: `ultra-edge-worn.jpg` (rust 0.45: hammer marks, pitted rust patches, rivets, file-bright edge),
`ultra-edge-worn-torch.jpg` (the same reflecting the torch), `ultra-deadknight-10cm.jpg` (heavy rust, pits,
flakes), `ultra-full.jpg`, `medium-full.jpg`. Done-when met.
Fixed on the way: the first noise wasn't tileable (seams every 30 cm) and the hammer marks were far too strong.

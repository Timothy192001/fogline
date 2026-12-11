# Blighthold models
GLB files made by the forge (`recipes/blight/*.json`) and by `tools/blight/`. Loaded only when Blighthold is chosen.
Every file is listed in `src/blight/manifest.json` with its tiers and size.
- Three detail levels per person: `<name>.glb` (full), `<name>.lod.glb` (25%), `<name>.far.glb` (8%).
- Triangle budgets: `tools/blight/budget.json` (checked by `npm run size`).
- Compress with meshopt (Step 25).

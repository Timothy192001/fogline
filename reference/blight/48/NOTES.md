# Step 48 — Cloth shading

`src/blight/clothshade.ts` (tuning `CLOTH` and `CLOTH_OF` at the top):
- The forge's outfit material (`mh_outfit`) becomes a `MeshPhysicalMaterial` with sheen: amount from the fabric
  (`FABRICS[..].sheen`: wool 0.6, felt 0.8, linen 0.1–0.15), sheen colour = the fabric tint lifted toward white,
  sheen roughness per family (wool broad 0.6, linen narrow 0.35). Shared per source material (copies share it).
- A weave bump from the Step 47 fabric colour map, triplanar on the bind pose at real scale (27 cm tile), on top of
  the baked fold normal; full to 0.6 m, gone by 3 m; boots (below 0.42 m) left out. Medium 0.6 strength, High/Ultra 1.
- Low keeps the forge material. Each figure wears one fabric for now (`CLOTH_OF`: watch / player wool, survivors
  and most dead linen, the broad dead felted wool); the layered kit (Step 52) gives each garment its own.
- Bench: `&cloth=<fabric>` re-dresses a cast member, `&nocloth` shows the forge material, `&noweave` turns the bump
  off, and the new `&dir=x,y,z` looks from any side.

Pictures (same figure, same moonlight, looking from the moon's side):
- `ultra-moon-side-linen-vs-wool.jpg`: linen keeps its colour; wool gets a pale fuzzy rim on the shoulder (Done-when met).
- `ultra-bust-moon.jpg` (before / linen / wool from the front, moon behind), `ultra-full-moon.jpg`, `medium-bust-moon.jpg`.

Cost: no extra triangles or draws; three small weave maps (one per fabric in use) per tier.
Phone note: sheen adds shader work on Medium; covered by the phase-end phone check.

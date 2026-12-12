# Step 49 — Leather

`src/blight/leather.ts` (tuning `LEATHERS`, `LEATHER` at the top). One CC0 scan (Poly Haven brown_leather, made
neutral grey by `tools/blight/fabrics.py`, which also writes a fine crack network into the ORM blue channel) dyed
three ways: vegetable-tanned, rawhide, worn black. On top, in the shader, at real scale (a `bfPiece` attribute in m):
- stitching: a creased groove 6 mm in from every edge with ~4 mm thread dashes raised in it (thread colour per leather)
- edges: burnished (veg-tan darker and glossier; black worn through to brown; rawhide pale and thin-looking)
- worn shine: rubbed patches and edges lower roughness
- cracks: only along a bend line (the bench swatches bend 4 cm up from the bottom)

Bench (`?mode=blight&bench=fabrics&view=fabric&fab=veg_tan|black_worn|rawhide|belt`): `ultra-leather.jpg` shows
stitching and worn shine at 10 cm (Done-when met); `ultra-overview.jpg` all 13 swatches and the belt.

49.2: the forge outfits' boots (below 0.42 m) now get the leather grain, a polished roughness and no cloth sheen
(`clothshade.ts`; `ultra-boots-farmer.jpg`). Belts, gloves, straps, scabbards, quivers and pouches do not exist as
meshes yet: they use `leatherMaterial()` + `leatherPiece()` when the layered kit makes them (Step 52).

Also fixed: `tools/blight/serve.cjs` started vite from the caller's folder (failing from the scratchpad) and gave
up after 15 s; it now runs in the repo, retries another port, and waits up to 60 s.

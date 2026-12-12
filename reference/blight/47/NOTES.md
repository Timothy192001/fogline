# Step 47 — Fabric library

Ten fabrics in `src/blight/fabric.ts` (`FABRICS` table at the top): undyed and bleached linen,
wool broadcloth, felted wool, diamond and vertical quilted gambeson, hessian, and wool dyed
madder, woad and walnut (dyes are tints on the same neutral-grey wool scan: no extra files).

Sources: four Poly Haven CC0 scans (rough_linen, poly_wool_herringbone, caban, hessian_230),
fetched by `tools/blight/fetch-textures.mjs`; `tools/blight/fabrics.py` neutralises their colour
and builds the gambeson quilts (pillow-shaped diamonds/channels, stitch dashes, AO in the seams).
Encoded at 256 / 512 / 1024 px (low / medium / high+ultra) by `tools/blight/textures.mjs`.

Bench: `?mode=blight&bench=fabrics` (overview of 10 swatches), `&view=fabric&fab=<name>` for the 10 cm view.
- `ultra-10cm.jpg`: every weave readable at 10 cm (Done-when met).
- `medium-10cm.jpg`, `*-overview.jpg`: the same on Medium.

Cost: ~1.8 MB of medium textures (ktx2) for when the people wear them (Step 52); high 8.3 MB.
Nothing is worn yet, so first-play memory is unchanged in this step.

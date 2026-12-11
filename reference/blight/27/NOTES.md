# Step 27: forge setup for Blighthold

`compare.jpg`: Fogline's WW1 soldier stand-in (left) and the test Blighthold recipe `recipes/blight/test_villager.json`
built by the forge with the medieval painters (madder-dyed wool tunic, walnut hose with leg wraps, tan shoes, belt,
no WW1 kit), full view and bust, Bench studio light, Medium.

- `tools/forge/blight.py` (new): Blighthold settings (`"blight": {...}`: kind villager/watch/dead, natural-dye cloth,
  hose, shoes, soot, weather...), mapped onto trench.py's painters; the living get no tears/wounds.
- Opt-in: `"style": "blight"` in a recipe. `mh_body.py` then imports blight in place of trench (one line);
  `forge.py` routes to `build_blight` (output in `public/blight/models/`: `<id>.glb`, `<id>_2k.glb` when the
  recipe lists "2k" in `texture_tiers` and something was painted above 1024 px, `.lod.glb`, `.far.glb`, `<id>.json`
  with a per-tier `tiers` map and `animations: anims.glb`). The WW1 `index.json` is not rewritten for Blighthold-only builds.
- The .far level asks the simplifier for 4.5% (small parts like eyes cannot shrink), which lands under the 8% + 10% budget.
- WW1 unchanged: `zombie_runner` rebuilt before and after the change, SHA-256 of `.glb`, `.lod.glb`, `.far.glb`
  identical (and identical to the committed files).
- Only modern MakeHuman garments exist in the Character Forge assets; the painters re-dye them. `male_worksuit01`
  shows its open front as holes; `male_casualsuit02` reads as a plain tunic and hose. Real medieval garments are
  Phase D (Step 52). Painting above 1024 px (the `_2k` set) is Step 29.

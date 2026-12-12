# Step 37 — Eyelashes, brows and fine hair

- `before-forge-lashes.jpg` vs `lashes-ultra-high-medium.jpg` (Ultra / High / Medium at bench `eye`): lashes thinned toward
  the tips and anti-aliased (alpha to coverage on High/Ultra, alpha test on Medium); brows soft-edged. The cards' faint
  haze is cut (`HAIR.alphaFloor`) and lash/brow cards cast no shadow (a coverage card would shadow as a whole quad).
- `fuzz-off-on-and-eye.jpg`: back-lit bust without / with peach fuzz (a faint warm rim at grazing angles, faces only), then the final eye.
- `arm-hair-high-vs-ultra.jpg`: Ultra adds ~1,200 tiny skinned hair cards on the forearms and backs of the hands (FP arms and grip bench; ~2.4k triangles).
- Pan test (bench eye, High, 10 frames dragged slowly; `panA-0/9.png`): mean second-difference "crawl" 1.78 with the new lashes vs 1.89 with the forge's.

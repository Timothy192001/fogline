# Step 44 — Dirt, blood, wet and soot layers

- `grid44b.jpg`: bench `&grime=fight` — full (blood on chest and right arm, muddy knees), back (mud on shirt back after the fall), wet bust (shiny skin), arm (fresh blood at the cut, soot on the left arm).
- `grid44a.jpg`: earlier pass and the `&wash` view (clean, scars and bandages kept).
- In play (Medium): six hits → blood 0.000 → 0.004 (mean over every vertex, so small numbers are whole patches), kneel → mud 0.014, `wash(1)` → both 0. 0 errors.

**Change from the plan:** layers are a per-vertex `vec4` (mud, blood, soot, dryness) with noise-cut edges in the shader, not a 256 px atlas per character: no texture memory, no UV seams, and the cost is one attribute. Blood darkens from fresh red to brown over `GRIME.bloodDry` seconds.
Phase H (washing at the well) calls `world.grime.wash()`.

Budgets unchanged: Medium 250,227 tris / 186 calls, High 956,868 / 499. Memcheck ok.
NEEDS PHONE TEST: how strong the wet darkening reads on a small screen.

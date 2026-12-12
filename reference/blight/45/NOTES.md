# Step 45 — The crowd and far people

**Done when:** 60 dead on screen stays inside the phone budget.

`&dead=N` asks for N dead. Up to the tier's `maxDead` are full characters (Medium 26), the rest are far impostors
walking in from the fields (one instanced draw for all of them). Only the tier's `fullDead` nearest (Low 2, Medium 4,
High 10, Ultra 20) may be at full detail; the others stay on the .lod model or below.

Phone Medium, `&dead=60` (26 characters + 34 impostors), measured after 20 s of play (the dead settle on their levels):

| spot | triangles | draw calls |
|---|---|---|
| wallwalk (looking out at the fields) | 406,600 | 231 |
| square | 268,597 | 265 |

Budget: ~480k triangles, 270 draws. Before the full-detail cap the wall view was 509,718 (9 dead at full detail,
~30–33k triangles each against ~7k on .lod).

**No pop near the player:** `LOD_FADE.near = 8` m: nobody within 8 m ever changes level (tested), and every tier's
first switch lies past it. The player's own body never uses LOD (`lod: false`).

**Fixed on the way:** the far crowd crashed while baking its impostor once the dead had jaws (Step 38): character
copies share geometry, and the jaw rig re-weights it to a bone the crowd copy lacked. The crowd copy now gets the
same jaw first.

Note: `frame-profile.cjs` measures the first frames after load, before the dead pick their levels; for crowd checks
measure after a few seconds of play.

**Leaving frees it:** with `&dead=60` on Medium, leaving mid-load used to keep 9 geometries, 26 textures and ~100 MB
of JS heap (the far crowd baked its impostor after the world was gone). The world now stops loading and frees what
arrived once it is left. Memory cycle with `&dead=60&tier=medium`: after leave 3 geometries / 9 textures both cycles
(memcheck ok). Estimated GPU memory while inside peaked at 175 MB (budget 350).

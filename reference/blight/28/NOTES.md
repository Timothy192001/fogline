# Step 28: the cast list (recipes)

24 Blighthold people, forged from `recipes/blight/*.json` (list by role in `src/blight/cast.ts`):

- **Player** (2 looks): `player_man`, `player_woman`.
- **The Watch** (8): archers Aldric and Nell, crossbowmen Brannoc and Hesk, spearmen Osk, Maud and Tobin, captain Edda.
- **Survivors** (6): smith Garrow, healer Wenna, elder Hob, farmer Joan, carpenter Piet, tanner Ysolt.
- **The dead** (8): Shambler (thin, broad, woman), Fevered, Crawler, Shrieker, Bloater, Leaper.

Each recipe sets age, build (muscle, weight, height), skin and ancestry, face shape, hair and colour, brows, eye colour,
stubble, natural-dye clothes, `scars` (healed lines painted on the face: `SCAR_PLACES` in `tools/forge/blight.py`)
and `teeth` (missing teeth and yellowing, recorded for the mouth step, 38). `cast.test.ts` checks the roles, recipe
fields, that no two people share a look, and that every model is built.

Pictures (Bench, studio light, Medium):
- `lineup.jpg`: everyone full length.
- `<role>-full.jpg`, `<role>-bust.jpg`: per role.

Budgets: every level is fitted at build time (`tools/blight/fit-budget.mjs`):
- full: player 45k, Watch / survivor / dead 30k triangles
- .lod: 27.5% of that
- .far: 8.8% of that

Before fitting, 15 models were over budget (up to 38.5k, mostly long hair and heavy garments). The full level
thins only the body and clothes, at most to ~72%. `npm run size` passes.

The cast models are fetched when a character first appears, so the manifest lists them as streamed. First play stays at
15.8 MB (Low) and 20.2 MB (Medium). Streamed totals: 27.6 MB (Low/Medium), 46.8 MB (High/Ultra).

Known limits (later steps):
- The clothes are re-dyed modern MakeHuman garments: no medieval cut until Phase D (Step 52, Layered Kit). The
  player and the Watch get armour there (52.5: Knight and Watch loadouts, added at Tim's request).
- Scars are subtle at bust distance (a pale line with a darker rim); they read in close-ups.
- Brows on some faces break up at close range (eyebrow textures); hair hairlines are hard-edged. Phase B (hair, Step 36).

WW1 check: `zombie_runner` rebuilt after the forge change; its .glb, .lod.glb and .far.glb are byte-identical.

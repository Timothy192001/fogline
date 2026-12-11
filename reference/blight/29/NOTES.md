# Step 29: skin texture density and the hero set

Pictures (Close-up Bench, studio light):
- `hero-high-vs-ultra.jpg`: the player (man), bust and hand. Left: High (`player_man_2k.glb`, 2048 skin). Right:
  Ultra (`player_man_4k.glb`, the hero set: 2048x4096 face, 4096x2048 hands). There is no seam at the neck or the
  wrist where the face and hands meet the body map.
- `smith-medium-vs-high.jpg`: a cast member. Left: Medium (1k). Right: High (2048 skin, KTX2).

Texel density (texels per cm, `tools/blight/texel-density.mjs`, all 24 cast members; per model in `texel-density.json`):

| Region  | Low/Medium  | High (and Ultra for the rest of the cast) | Ultra player |
|---------|-------------|-------------------------------------------|--------------|
| Face    | 8.7 to 10.5 | 17.4 to 21                                | 51 to 55     |
| Hands   | 4.9 to 7.3  | 9.9 to 14.7                               | 57 to 71     |
| Forearm | 3.2 to 6.0  | 6.4 to 11.9                               | 7.7 to 9.5   |

The Ultra target is 40+ on the player's face and hands: **met**. These numbers are also in `LOOK_BIBLE.md`.

How it works:
- **2048 skin for everyone.** Trench's 1024 painting is carried onto the 2048 MakeHuman source as a colour change,
  so the source's real detail survives (`blight.py` `transfer`). Scars are painted at 2048 and are now relative to
  the skin tone: lighter and pinker by a similar step on any skin, no longer near-white on dark skin.
- **KTX2 inside the High/Ultra GLBs** (`glb-ktx2.mjs`):
  - Colour textures: ETC1S.
  - Normal maps: ETC1S for most of the cast; UASTC for the player (2k set) and the hero maps.
  - Example: a 2048 skin map takes about 2.8 MB of GPU memory instead of about 22 MB.
- **The player's hero set** (`hero-skin.mjs`):
  - The skin is split by bone weights and UV islands into body, face and hands materials.
  - The face and hand regions are upscaled with added pores and creases.
  - The KTX2 encoder takes at most ~12 Mpix per image, so a hero map is 4096 on its long side and up to 2048 on
    the short one. A full 4096x4096 is not possible with this encoder.
- **Runtime** (`castload.ts`): High loads `<id>.high.json`; Ultra loads `<id>.ultra.json` for the player and the
  High set for everyone else. Low and Medium load the base model. If KTX2 fails, the next set down is used.

Downloads (streamed when a character first appears; first play is unchanged):

| Tier       | Cast downloads |
|------------|----------------|
| Low/Medium | 32.9 MB        |
| High       | 114 MB         |
| Ultra      | 150 MB         |

Per file:
- Most High sets: about 2 MB each.
- Player High set: 5.4 MB.
- Player Ultra set: about 18 MB (UASTC normals for the hero maps).

WW1:
- The WW1 entry chunk is re-baselined to plain `main` at 3b51510. The Fogline plan's own work grew it from 0.95 to
  1.40 MB. Blighthold adds +0.0 KB.
- `mh_body.py` reads the skin size from the style module (1024 for WW1, so WW1 output is unchanged).
- `character.ts` gains `setCharacterKtx2()`, which WW1 never calls.

Checks: `npm run check`, 83/83 test files, `npm run size` ok, `npm run memcheck` ok.

Honest limits:
- The extra pixels in the hero set are upscaled from the 2048 source, plus generated pores. In the picture, Ultra's
  hand looks cleaner rather than much more detailed. Real micro detail comes in Steps 31 to 33.
- Medium hands are 5 to 7 texels/cm, under the bible's 8.

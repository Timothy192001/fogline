# Step 21: anti-aliasing and the frame pipeline

- New `src/blight/post.ts` (`BlightPost`):
  - Low draws straight to the screen.
  - Medium draws into a half-float buffer, then tone mapping (OutputPass), then FXAA.
  - High uses 4x MSAA. Ultra uses 8x MSAA (the software renderer caps it at 4).
  - The Bench goes through the same path. Steps 22–23 add their passes here.
- Alpha-cut detail (`cutout()`): on MSAA tiers the raw alpha becomes coverage (alpha-to-coverage with no alpha test).
  three's own alpha-to-coverage path sharpens alpha around the test value and brought the crawl back. Elsewhere it is a plain
  alpha test.
- Crawl test (`tools/blight/aa-pan.cjs`): a 10-frame slow pan across the Bench "cards" item (mail rings and
  sub-pixel hair strands). Each frame is compared with an ideal 3x-supersampled picture. "Crawl" is how much that error
  changes from frame to frame. "Error" is how far the picture is from ideal:

  | tier | crawl | error |
  |---|---|---|
  | Low (none) | 1.61 | 3.67 |
  | Medium (FXAA) | 1.75 | 5.69 |
  | High (MSAA 4x + A2C) | 1.86 | 3.97 |
  | Ultra (MSAA 8x→4x + A2C) | 1.86 | 3.97 |

  High and Ultra keep the strands (error close to ideal). Low drops most strands at a distance, which is why its crawl
  looks low. The difference in crawl is small, and the cards are a worst case (strands thinner than a pixel). This check
  is **not conclusive on the software renderer**. Re-check with the real hair cards and mail (Steps 39–40, 50) on a GPU.
- Ultra's sharpen pass is built but off (`POSTFX.sharpen = 0`): it raised crawl from 1.86 to 2.98 in the same test.
- **TAA is not used.** three.js has no motion vectors for skinned meshes, so TAA would ghost on every moving person.
  Ultra uses 8x MSAA instead.
- Side effect: drawing through buffers adds the fog glow in linear light before tone mapping. Step 19's glow was retuned for
  that (`FOG.scatter` 0.0022, moon 0.1, Medium halo sprites 0.07). `compare-tiers.jpg` shows Low / Medium / High now matching.
- Cost: phone Medium 67k triangles / 97 draw calls at the shell spot (the passes add 3 draws).

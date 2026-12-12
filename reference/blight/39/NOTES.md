# Step 39: head hair cards

Bench: `?mode=blight&bench=<cast id>&view=bust|head|back&tier=..`. Options:
- `&forgehead` keeps the forge's MakeHuman hair (also works in the world).
- `&style=cropped|tied|braided|shaved|balding|coif|windblown|veiled` puts another style on this head.

## Pictures
- `player_man-high-bust-studio-forgehead` vs `player_man-high-bust-studio`: the forge's helmet with its jagged hairline vs card hair with a feathered hairline. `-medium-`: the phone version (2 layers, wider cards). `-ultra-head-`: close up.
- `player_man-ultra-head-backlit`: the strand highlights (two shifted Kajiya-Kay lobes) catching a light from behind.
- `player_woman-ultra-back` (braided), `watch_captain-high-back` (tied, grey), `survivor_elder-high-back` (balding horseshoe, white), `survivor_smith-high-bust` (shaved: a stubble shadow), `watch_archer_1-high-bust` (linen coif), `survivor_farmer-high-bust/back` (linen cap and veil), `dead_shambler_woman-ultra-bust` (wind-blown long, dulled).

## How it's built (src/blight/hair.ts)
- Scalp mask: a hairline table by angle round the head (forehead, temples, sideburns, over the ears, nape), scaled by eye span. Balding cuts a horseshoe.
- Cap: scalp triangles lifted 0.9 mm, alpha from the mask broken up by the strand texture (a ragged hairline, not a line along triangle edges).
- 3 layers of cards rooted on the scalp (area-weighted scatter), grown along a flow:
  - crown whorl (cropped, balding);
  - combed back to a gather point (tied, braided);
  - centre part (wind-blown).
- Strands are kept 3.5 / 8.5 / 13.5 mm off a point cloud of head, neck, shoulders and clothes. Hair lying on the head stops where the mask ends. Loose hair falls once off the scalp and widens toward the tips.
- Tails (6 crossed cards) and braids (3 plaited strands × 2 cards) hang from the gather point.
- Coif / veil are cloth: skin triangles lifted 3 mm with a soft coverage edge, cut at 0.5. The veil is a sheet of columns from an arc over the crown that follow the head and fall behind the shoulders.
- One draw for the hair (alpha cut / coverage per tier) and one for cloth. Below the neck, weights blend from Head to spine_03. Only the hero's hair casts shadows.

## Budgets
- Card triangles (hair.test.ts): Medium ≤ 2k, High ≤ 6k, Ultra ≤ 12k per head.
- In play (High): hero 2.3k; dead 0.7–6k.
- Frame-profile Medium: 250.1k tris / 171 draws main (was 246.4k / 168). High: 970k / 506 total. Ultra: about 1.77M / 942–955.

NOTE: Ultra was already at 907 draw calls before this step (guideline about 900). Hair adds about 2 draws a character (main and normal pass). Left for Step 127, the performance pass.

## Known limits (part 1)
- Close up, cropped hair is flatter than the forge helmet.
- Loose long hair is still a little see-through from behind.
- Some fringe card tips show as dark dashes at Ultra close-up.
- Matting, wet and patchy dead hair: Step 40.
- NEEDS PHONE TEST: Medium hair at play distance.

# Step 52 — The Layered Kit

Pictures (high tier, studio light, bench `?mode=blight&bench=<figure>&kit=auto[&anim=..&at=..]`):
- `cast-1.jpg`, `cast-2.jpg`: all 10 Step 28 cast figures with their loadouts; rows = T-pose, Walk_Loop at 0.5 s, Sword_Attack at 0.45 s.
  player_man / player_woman / watch_captain wear the knight (or captain) kit; spears, crossbows and archers their Watch kit.
- `skirt-fix.jpg`: the poses that showed holes before the skirt rule (surcoat/tabard hide nothing below 0.52 H), plus the Ultra knight.

How the kit works (`src/blight/kit.ts`, now `src/blight/kitfit.ts`: bench only since the stage 13 merge; play wears main's kit.ts): each piece is cut from the figure's own skinned mesh by bone and height region
(hems clipped to a straight line), pushed out along the welded normals by its offset (gambeson 8 mm, mail 14, plate 22,
surcoat 30), skinned to the same skeleton, and merged into one mesh per material. Base triangles under a solid piece are
dropped. Helmets are rigid shells on the Head bone sized from the skull above the brow.

Clearance (share of the piece's offset kept, worst vertex, in the bind pose; "under" = vertices inside the layer below):
| figure | pieces | +tris | hidden | worst | under |
|---|---|---|---|---|---|
| player_man (knight) | 9 | 25.3k | 12.2k | 0.43 | 0 |
| player_woman (knight) | 9 | 26.3k | 13.0k | 0.17 | 2 of 14196 |
| watch_captain | 8 | 25.4k | 10.1k | 0.10 | 4 of 14011 |
| watch_spear_1 | 7 | 20.1k | 10.1k | 0.21 | 2 |
| watch_spear_2 | 6 | 17.4k | 11.2k | -0.07 | 6 of 8518 |
| watch_crossbow_1 | 5 | 16.4k | 10.0k | 0.48 | 0 |
| watch_archer_1 | 3 | 8.4k | 3.8k | 0.10 | 2 |
The few "under" vertices are at armpit folds and do not show in the shots.

Budget (phone Medium, square, one frame incl. shadows): with the hero knight kit 285.8k tris / 205 calls,
without (`&kit=none`) 250.2k / 186. Limits 480k / 270.

Known, accepted for now:
- The surcoat/tabard skirt follows the thighs (a split skirt); in a stride a slit opens and the mail beneath shows. Step 53 (cloth motion) owns the hanging skirt.
- The bascinet visor is a simple raised lip (reads as a brow ledge); the face opening is an oval.
- First-person arms are not kitted yet (the hero body kit only); Step 55.3 / 60.3 bring the knight look to the player's view and the company.
- NEEDS PHONE TEST: real phone frame time with a kitted hero.

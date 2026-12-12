# Step 41: faces that move

- `blink-head-high.jpg`: player_woman lids shut / open (`&blink=1` / `0`); survivor_smith and player_man close-ups.
- `lids-close-up-high.jpg`: survivor_smith and player_man at `view=eye`, shut, open and part-way. The lid turns
  about the fitted eyeball centre so it slides over the ball; each column turns only as far as its own opening
  needs (no tear at the corners); upper lashes ride on the lid.
- `expressions-fear-pain-effort.jpg`: smith shut close-up; player_man `&expr=fear` (wide, brows up, mouth parts),
  `pain` (squint, brows in, mouth open), `effort` (squint, brows down and in).
- `steam-bench-moon.jpg`: `&steam&winded` under the bench moon. `steam-in-play-high.jpg`: the hero in the square on
  High, breath stepped for a few seconds (the software renderer runs about one frame a second).
- In play: blinks every 2-6 s (some double), a flinch blink when hit; effort while swinging, pain after a hit, fear
  with the dead within 4 m (the Barrow Lord will add to fear when it exists); breathing lifts the chest, faster and
  through the mouth when winded; steam on every breath out (High / Ultra, one draw call for everyone).
- Fix that came with it: copies of a skeleton share one boneInverses array; bones added to one copy (the jaw, now
  lids and brows) landed at another copy's indices (lashes and brows streaked off the face). Each copy now gets its
  own array first (face.ts joinBone, mouth.ts).
- Known: very close up the smith's shut lid shows a soft fold where the lid skin compresses; nostrils don't flare
  (no geometry for it yet). The dead don't blink or breathe. NEEDS PHONE TEST: blink speed at 30 fps.

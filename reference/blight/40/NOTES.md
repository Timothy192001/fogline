# Step 40: beards, stubble, wet hair, dead hair

- `beards-high-bust.jpg`: survivor_elder (white full), survivor_smith (dark full), watch_crossbow_1 (short),
  dead_bloater (full, dulled). Bench `?mode=blight&bench=<id>&view=bust&tier=high`.
  The beard is two parts: the skin under it takes the beard's colour (skin.ts `BF_SKIN_BEARD`, a hashed
  root pattern, every tier and LOD) and thin cards over it add the tips (beard.ts, skinned to the jaw).
- `dead-long-hair-and-tied-back.jpg`: the dead's long hair (matted, dirty, thinning patches) now reads as solid
  locks (`HEAD_HAIR.looseBoost`); player_woman tied hair from the back; card chart.
- `hair-dry-vs-wet-ultra.jpg`: player_woman dry vs `&hairwet=1` (darker, glossier, clumped). In play, rain
  soaks hair over 25 s and it dries over 150 s.
- Hair and beard shadows cut in the shader (`hairShadows`): coverage materials have alphaTest 0, so three's own
  depth materials drew full card rectangles as dark blocks on the face.
- Known: the full beard's loose tips catch a pale highlight on dark hair; balding elder has a pale temple streak.
  NEEDS PHONE TEST: Medium beards (fewer, wider cards) at play distance.

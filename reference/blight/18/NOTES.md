# Step 18: shadows

- `shell-<tier>-desktop.jpg`, `square-*`: the moon and fire shadows per tier.
  - Low: no shadow maps, a soft blob under each character.
  - Medium: one moon shadow map (52 m box following the player).
  - High: 3 cascades (CSM, to 90 m).
  - Ultra: 4 cascades (to 140 m) and a wider PCF filter.
  - No acne on the walls or the tower faces at any tier. The hero's feet sit on their shadows.
- Fingers on the grip (`hero-hand-ultra-on/off/diff.jpg`): the Bench "hero" item holds the sword in the idle guard.
  For close views the Bench fits the key light's shadow box to about ±0.27 m (4096 px on Ultra). The diff picture
  (shadows on minus off) shows the fist's shadow falling on the grip below the guard, on the guard and on the pommel.
  The placeholder hand is low-poly, so the effect is small. Phase C (Steps 32–35) brings real hands.
- 18.3 (screen-space contact shadows) is replaced by the tight close-up shadow box in the Bench. In play, the hero's hands
  are too small on screen for a separate pass to pay off. Step 22's GTAO adds the contact darkening on High/Ultra.
- Cost: phone Medium unchanged (67k triangles / 89 draw calls at the shell spot). High desktop 581k / 290, Ultra 979k / 439:
  each cascade draws the shadow casters again, plus the fire cube shadows. These are desktop tiers.
  Revisit when the real village lands (Step 26 / Phase E).
- Fix: three r170's CSM shader chunk calls `getPointShadow` without the newer `shadowIntensity` argument, and
  every material failed to compile once a point light cast shadows. `shadows.ts` patches that call.

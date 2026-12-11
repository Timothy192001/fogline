# Step 14: tone mapper pick

Pictures: `compare-*.jpg` are side by side, left to right ACES Filmic, AgX, Neutral. Each one is at its own base
exposure (EYE.exposure in `src/blight/light.ts`), so mid grey lands about the same. The single shots are in `aces/`, `agx/`
and `neutral/`.

**Picked: AgX.**
- Card under one torch (`compare-card-full-medium-torch.jpg`). ACES turns the white, skin and fire chips into the
  same flat orange-yellow, and the grey ball goes orange. Neutral keeps more colour but pushes the skin chip
  to salmon pink. AgX keeps white looking like white paper in firelight, skin like skin, and the fire chip still reads
  hotter than both. That is the "fire highlights do not go flat orange" test.
- Gate at night (`compare-shell-*`, `compare-gate-*`). AgX keeps the stone readable and the sky a deep blue-black
  instead of pure black, and the torch cores roll off softly. ACES crushes the far field. Neutral adds a red cast to
  the mud.
- Moonlit face (`compare-person-bust-medium-moon.jpg`). All three are very dark because the Bench "moon"
  preset is a rim light only. AgX shows a little more of the face shape. Step 15 brings the moonlight level up.

Eye adaptation is on High/Ultra only. Exposure eases over 1.5 s (time constant) toward
(5 lux / light where you stand)^0.4, limited to 0.6x–1.8x. On Low/Medium the exposure is fixed.

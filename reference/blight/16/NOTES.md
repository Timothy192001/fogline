# Step 16: fire light

- Six fires in the placeholder square: four wall torches (150 lm) and two braziers (600 lm). Only the nearest few
  (Low 2, Medium 3, High/Ultra 4) are real lights. Every fire also lays a warm glow decal on the ground, so the far
  fires still pool light. The real lights follow the camera, fading out and in over 0.35 s when they move.
- Flicker: slow sway, fast flutter and a rare gust dip (layered value noise), plus a 3.5 cm wobble of the light,
  so the shadows move.
- High: one fire light casts shadows (cube shadow, 512 px). Ultra: two. `shell-high-desktop.jpg` shows the torch-post
  shadows on the wall and the hero's shadow thrown by the torches.
- Cost: phone Medium 67k triangles / 91 draw calls (in budget). High desktop 465k / 201, because the point-light
  cube shadow draws the scene six more times. That is a desktop tier, but Step 18 should re-check it.

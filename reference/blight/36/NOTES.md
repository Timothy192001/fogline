# Step 36 — Eyes

- `before-forge-eyes.jpg`: the forge eyes (left living, right dead) at bench `eye` (6 cm), Ultra.
- `<id>-ultra-eye-studio.jpg`: the layered eyes at bench `eye`: sclera with warm edge and fine veins, red inner corner,
  the iris under the cornea (parallax), dark limbal ring, the cornea's sharp highlight, the upper lid's shadow, a wet line on the lower lid.
- `-lux500` / `-lux005`: the pupil in firelight vs. darkness (`&lux=` on the bench; in play the hero's pupil follows `luxAt` at the head, 1.2 s to adapt).
- `dead_crawler-*`: milky clouded iris, grey pupil, burst vessels, dull cornea, darker lid shadow, no pupil response. `dead_crawler-high-bust` = how they read at a distance.
- `player_man-medium-eye-studio.jpg`: Medium (fewer rings). Low keeps the forge eyes.
- Frame (square, 640x360): Medium 244.6k triangles / 179 draws; High 607.7k / 356 — inside the budgets.
- Not done: sunken lids as shape (the forge's dead skin paint already darkens the sockets); the true lid geometry isn't known,
  so the tear line sits where the lower lashes' roots say (fallbacks in `EYE`).

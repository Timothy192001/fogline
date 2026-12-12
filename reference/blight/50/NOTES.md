# Step 50 — Mail

- `tools/blight/mail.py` (original, made by code): riveted European 4-in-1, 9 mm rings, 1.3 mm wire, rivet domes,
  tilt alternating by row; colour with rust in the crevices, ring normals, ORM with ring coverage in blue.
  Tile 5.26 x 5.47 cm (8 x 16 rings); encoded 256 / 512 / 1024 px.
- `src/blight/mail.ts` `mailMaterial(t, sets, tier, 'piece'|'bind')`: alpha from coverage sharpened by its own
  screen width (crisp up close; MSAA turns it into coverage via `post.ts cutout`); real scale by piece metres
  (`bfPiece`) or, for skinned kit, projected on the bind pose from the facing side (no blend: blended masks ghost);
  polished ring tops, rough non-metal rust; fades to solid steel between `MAIL.fade[tier]` (Ultra 3–8 m, Medium 1.5–5 m).
- Bench: `?mode=blight&bench=fabrics&view=fabric&fab=mail` (mail over gambeson), `&dist=<m>` (new) sets the distance.

Pictures: `ultra-mail-10cm.jpg` (rings, rivets, cloth through the gaps), `ultra-mail-1m.jpg` (individual rings at
1 m), `ultra-mail-3m.jpg`, `ultra-mail-10m.jpg` (solid steel, no shimmer: frames at 10 m and 10.04 m differ by a mean
of 1.95 grey levels in the mail, JPEG noise level), `medium-mail-1m.jpg`. Done-when met.

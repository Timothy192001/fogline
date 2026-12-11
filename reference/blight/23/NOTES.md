# Step 23: post-processing discipline

`compare.jpg`: left with no bloom or grade (`?grade=0&bloom=0`), right with them. Rows: square (High), placeholder gate
(High), square (phone Medium).

- Bloom: computed on the linear frame before tone mapping. It starts at 2.2 (only flame cores and the beacon get there)
  at strength 0.12, with a soft glow made on small copies of the frame. The walls, people and the dead against the
  braziers stay crisp dark shapes, so bloom never hides a silhouette.
- Grade per moment (`GRADES`), in screen colours after tone mapping. Night defence has a cool blue lift in the shadows,
  warm fire highlights and slightly muted colour. Dawn and inside-the-Keep are ready for later. Changes blend over 3 s
  (`post.setMoment`). `grade.test.ts` checks every grade keeps mid grey within 6% and black and white near the ends.
- Light vignette (0.22 at night) on every buffered tier. Fine grain (mostly in the darks) on High/Ultra only.
- No lens flare, no chromatic aberration.
- Depth of field only on the Close-up Bench (focus = orbit distance, small aperture). It is never on in play.
  `dof/hero-hand-medium-studio.jpg` shows the soft thigh behind the fist. The effect is small against the plain backdrop.
- Low draws straight to the screen with no post at all.
- Note: Bench close-ups at 1280×720 on High (MSAA + AO + depth of field + skinned hero) are too slow for the software renderer
  to shoot in time. They work at 640×360 and on Medium.

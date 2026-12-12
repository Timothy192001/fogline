# Step 32 — hands and fingernails, part 1

- `nails.jpg`: player Ultra and smith High (raised, curved plate; lengthwise ridges; cuticle; half-moon; chipped
  white free edge over the fingertip), a dead (this nail torn off: raw painted bed), an archer's hand (calluses,
  knuckle marks).
- The MakeHuman fingertip is smooth (no nail shape), so `tools/blight/nails.mjs` adds a 60-triangle plate per finger.
- `first-try-broken.jpg`: written before `optimize.py`, which can't read gltf-transform's file layout (the mesh shattered).
  Fixed by adding nails after the budget fit.
- `second-try-sticker.jpg`: opaque, too wide, square. Fixed with a rounded outline in alpha and a clear plate.
- Found along the way: the 2k / 4k sets (Step 29) carried uncompressed geometry; `split-views.mjs` fixes it
  (2k files ~0.3 MB smaller each).
- This commit also carries the start of Step 33: wet hands (`wet.ts WetHands`, bench `&wethands`).

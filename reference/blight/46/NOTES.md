# Step 46 — People phase check

Bench shots of all 24 people (8 dead, 2 player, 6 survivors, 8 watch) in six views
(full, bust, hand, nails, eye, mouth), on Medium and Ultra: 288 shots, 0 load errors.
Contact sheets: `<tier>-<view>.jpg` (24 tiles each, labelled).

## Checks
- `npm test`, `npm run size`, `npm run memcheck`: see ship log (all pass).
- `node tools/forge/tricount.mjs`: one model over budget — `soldier_6.lod.glb` 8,990 / 8,988.
  This is a WW1 model, byte-identical to origin/main (`git diff origin/main -- public/models` is empty),
  so the overage predates Blighthold. Not edited (WW1 must stay unchanged).
- WW1 model files unchanged versus main: confirmed.

## Seen in the sheets (follow-ups, not blockers)
- Dead knuckle wounds have a bright pale rim that reads a little stark on Ultra hands; worth softening
  when wounds are revisited.
- Living skin, nails and eyes hold up at the hand/nails distance on both tiers.
- Everyone still wears placeholder cloth; real fabrics arrive in Steps 47–52.

## NEEDS PHONE TEST
Open `?mode=blight&bench` on your phone, step to the hand and nails views.
Do the nails look real? Does the phone stay cool after 2 minutes?

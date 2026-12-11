# Step 12: Phase A check
- check / test (6 files) / build / size / memcheck: all pass.
- WW1 after Phase A vs Step 1 baseline (headless 844x390, Medium, ?test, 20 s in): 489k vs 537k triangles, 262 vs 271
  draw calls (the soldiers' poses differ run to run), 10.5 vs 10.5 ms, 27.76 vs 27.76 MB fetched, no errors.
  Pictures: ww1-baseline.jpg / ww1-after-phase-a.jpg (same view, same look).
- No `npm run perf` exists (the Fogline plan's Step 8 isn't in this repo).

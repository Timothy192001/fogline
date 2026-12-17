# Swarm overhaul

Working from cef8e35 on astra-cod-overhaul. The sandbox mounts .git read-only. Git failed to create index.lock and the approval request failed. Ordered unified patches in astra_steps preserve the changes for local commits. No push or deployment.

1. Plan recorded in astra_plan.md.
2. Mode selection now gates body loads. Swarm reuses soldier_1 and WW meshes, defers recorded music to the next wave and skips the overlay rifleman. Measurement pending.
3. First-person Swarm entry and local T toggle, new side feed, iron sights, leather and wool surfaces, rim light and H inspect. Retains recoil, IK, reload, melee and swap state machine. Browser verification pending.
4. Added Swarm acceleration, braking, strafe lean, bob and sprint interruption. Walking now reaches 3.8 m/s, so the slide threshold is 4 m/s. Added touch dead zone, flick response and optional ADS auto-fire. Type check and tests passed, including 30/60 Hz movement. Existing aim assist preference retained.
5. Added four near attackers from the existing wave, tier-sized card buffers, socket highlights, wet blood, head impulse and lower particle counts. Deferred decorative scans for the other modes. The offline smoke test passed for the 14,268-triangle viewmodel, WW variants and opening count. Synthetic touch events passed at 667×375 and 844×390. Canvas and image decoding are mocked.

# Swarm overhaul

Working from cef8e35 on astra-cod-overhaul. The sandbox mounts .git read-only. Git failed to create index.lock and the approval request failed. Ordered unified patches in astra_steps preserve the changes for local commits. No push or deployment.

1. Plan recorded in astra_plan.md.
2. Mode selection now gates body loads. Swarm reuses soldier_1 and WW meshes, defers recorded music to the next wave and skips the overlay rifleman. Measurement pending.
3. First-person Swarm entry and local T toggle, new side feed, iron sights, leather and wool surfaces, rim light and H inspect. Retains recoil, IK, reload, melee and swap state machine. Browser verification pending.
4. Added Swarm acceleration, braking, strafe lean, bob and sprint interruption. Walking now reaches 3.8 m/s, so the slide threshold is 4 m/s. Added touch dead zone, flick response and optional ADS auto-fire. Type check and tests passed, including 30/60 Hz movement. Existing aim assist preference retained.
5. Added four near attackers from the existing wave, tier-sized card buffers, socket highlights, wet blood, head impulse and lower particle counts. Deferred decorative scans for the other modes. The offline smoke test passed for the 14,268-triangle viewmodel, WW variants and opening count. Synthetic touch events passed at 667×375 and 844×390. Canvas and image decoding are mocked.
6. The dedicated build uses the compact audio bank, two shared field kits and a single mode button. The normal menu retains the full effects bank. Updated weapon geometry and cuff after inspecting a CPU projection of the skinned meshes. Final visible weapon and arm geometry totals 14,476 triangles. First-person choice is session-local. Dusk uses cooler fog at 0.021/m before gloom modifiers.

## Verification

- npm run check and npm run build passed. Vite reports the large index chunk warning. npm test passed 138/138 files.
- npm run build:swarm produced 134 files totalling 14,735,231 bytes (14.74 decimal MB, 14.05 MiB). Subtracting the 452,925-byte delayed score leaves 14,282,306 bytes. These are measured file sizes for both devices. The full multi-game dist still has 742 files and 213,095,858 bytes. The supplied 40.3 MB baseline is a browser session. No live transfer comparison has been established.
- npm run test:swarm -- --packed passed on Node 24 with real meshopt meshes, rig, clips, gun simulation, opening wave accounting, landscape input events and view preference checks. The touch check simulates a held fire flag and a pair of touches. It does not validate DOM layout.
- Browser verification blocked. The sandbox denied listen on Vite preview with EPERM and denied Chrome internal socket operations (setsockopt and shutdown), including when serving local files via Playwright interception. Approval requests failed for loopback preview and offline Chrome. No browser screenshots, measured network transfer or FPS. The CPU projection only checked silhouettes. Run tools/swarm-browser.cjs on a Chrome-capable host and profile a physical midrange phone and desktop before sign-off. Targets remain 30 and 60 FPS.
- Remaining art review covers final exposure, eye placement, grip through reload and slide, close zombie readability, special silhouettes and touch layout. The first-person feed differs from the shoulder LMG. The three WW bodies share rig conventions and reuse their own embedded clips. Legacy fallback files and optional alternate rosters are excluded from the standalone build. The full build retains them. No new downloaded art. Phase 2 compound and KTX2 conversion remain planned.
- No commits created. The repository metadata remained read-only. Local files and ordered patches contain the work. Apply patches only to a clean cef8e35 tree, in filename order.

# Fogline | The broken line

Keep the six-line defence, ammunition economy and original art. Move the eye into the trench. The reference frame reads in three planes — worn metal and gloves in the lower right, a recognisable dead infantryman left of centre, and progressively cooler silhouettes behind warm practical lights. Evaluate at playable exposure with the banner expired. Use a UI-hidden capture for art review only.

## Cold session budget

Decimal MB of response bodies from navigation through first combat, including late requests, no warm cache. Target 15, ceiling 20 on either device. The supplied 40.3 MB session and 203 MB static tree measure different things.

|Group|Target MB|Implementation|
|---|---:|---|
|HTML, JS, CSS, workers|1.6|Vite chunks, gzip on host|
|Hands and guns|0.8|fp_arms, procedural receivers and surface maps|
|Dead|3.4|three meshopt WW variants with reduced levels|
|Living and clips|1.6|one compatible soldier plus animations|
|Ground and architecture|4.9|existing JPG until material conversion|
|Prop kit|1.2|field kit first, omit decorative scans where safe|
|Audio|1.5|effects first, defer score|
|Total|15.0|trade between rows within ceiling|

Keep meshopt and embedded WebP. No second geometry decoder. Split Blight and modern by route in src/main.ts. Count shared field scans even under eras. For standalone packaging emit only URLs in the measured Swarm manifest plus fallbacks and decoder files. Never delete the other games from the shared deployment. Gate character requests on mode choice in game.ts. Later guns use local geometry, build on equip if profiling warrants it. Stream further sectors one defence line ahead.

## Phase 1 | In order

1. Establish an early Swarm flag before loading ThirdPerson, Squad, Horde or MassBattle. In src/engine/third.ts bypass the 5.9 MB overlay. In character.ts share cached source geometry, clone bones and mixers independently. In src/game/wwroster.ts resolve special AI slots to the same Mixamo family before loading. Retain clip aliases, per-file root speeds and fallback. Check both menu and ?test&swarm with empty cache, no rifleman or legacy dead requests, other modes retain their rosters.
2. In src/game/game.ts start first person without rewriting global preferences. Keep T, mounted view restoration and controller. In viewmodel.ts keep the separate depth pass, two-hand IK and existing state machine. Reuse fp_arms.glb, shade as leather and wool, add shared procedural grain and raking light in guns.ts or the overlay. Target 30k visible triangles for arms, 15k weapon, one 512² wear tile, no external textures. Raise the hip rig until support wrist and receiver read at 16:9 and 19.5:9. Preserve authored sight anchors. Idle 2 mm at 1.6 rad/s, lateral gait 12 mm, vertical 10 mm, lower 55 mm sprinting, exponential ADS rate 12/s (95% in 250 ms), .50 kick 0.02 rad before modifiers, 5.2 s belt change. Inspect rolls the gun for 1.4 s, interrupt on aim/fire/reload. Check sight through centre, cycling, melee, swapping and reload under fire without detached hands.
3. In src/engine/fps.ts keep floor sweep, ladders, 5.2 m/s jump and move.ts coyote/buffer 100/120 ms. Set Swarm walk/run 3.8/6.8 m/s before load, crouch/prone 1.8/0.9, ADS 55%, acceleration/braking 36/50 m/s², air 16. Slide above 3.6, cap 7.4, drag 5.5, cancel by jump. Keep 72° base, cap first-person vertical bob at 18 mm, reduce to 25% aimed, roll under 1°, spring landing and recoil back to neutral. camfeel.ts belongs to shoulder mode. Check equal travel at 30/60 Hz, no creep, no aim drift or wall skips.
4. In input.ts retain floating left 40%, 55 CSS px throw, radial 8% dead zone, sprint near edge. Right drag and FIRE drag share 0.0055 rad/px times sensitivity, bounded flick boost and ADS multiplier. Preserve mirror and scale. At 844×390 target FIRE 84 px bottom right, AIM and reload 58 px above, jump/crouch below, swap and melee ≥44 px inward. Optional assistance off by default. For opt-in auto-fire require a live unobstructed target in the sight, release on occlusion, reload or pause. Check simultaneous move/look/fire, touchcancel and safe areas on 667×375 and 844×390.
5. In src/game/look-flesh.ts and zombie.ts layer mottling, dark wet wounds, torn cuffs, low amber eye catchlights and irregular cloth roughness over the helmet, exposed chest and missing sleeve meshes. One joint convention, independent poses. Keep eight embedded clips, spring reactions.ts for directional impact, head snap on lethal hits, limbs.ts stump and crawl on leg loss. Reuse gore.ts pools, cap phone bursts and skip distant blood. Test each clip and hit zone at 3/8/18 m. In mass.ts keep genre/crowd.ts batched cards for hundreds, promote to individually skinned actors near contact, caps 22/30/60. Avoid a draw per distant skeleton. Verify card brightness, no duplicate hit targets or popping and accurate penetration.
6. Run npm run check, npm test and npm run build. Capture production Chrome traces, response bodies by category, screenshots and errors. On hardware sample 60 seconds after warmup with 300+ cards and sustained fire, repeat after ten minutes. Require p95 ≤33.3 ms midrange phone and ≤16.7 ms desktop. Track calls, triangles and texture memory separately. Software Chrome validates rendering only.

## Phase 2 | Compound

1. In src/game/map.ts, barricades.ts and mass.ts lay out a 24×32 m yard north of the fire step. Keep x=±24 wire exits. Offset the bunker right at (8,-14), 3 m central approach, 2.4 m side routes, two 1.6 m boarded breaches, rear communication trench loop. Store each opening as {x,z,width,hp,lane}, remove collider and boards together. Preserve fallback lines, seats, ladder access and sight to artillery. Route 64/22/14 percent front/flank/rear when open, redistribute closed rear to front. Walk every route with player radius 0.3 and test AI after each breach.
2. In ground.ts and engine/tiles.ts replace JPG by tile sets. Mud and spalled concrete each 1024² base, normal and packed AO/roughness/wetness at 1.25 MB/set. Timber and sackcloth 512² at 0.55 each, 1024² trim atlas 0.9. ETC1S colour and masks, UASTC normals with mipmaps. Configure KTX2Loader.detectSupport once, move shared Basis runtime out of blight, choose WebP fallback on failure only. Instance broken lintels, wire stakes, planks, drums and rubble per material per sector. Puddle mask blends roughness 0.84 to 0.14 with flattened normal and sky Fresnel. No planar reflection pass.
3. In atmosphere.ts, fires.ts and engine/stage.ts start with blue-grey hemisphere 0.65, moon key 1.1, 2200 K drum on right and 2900 K door lamp, 7 m range, ±8% filtered flicker. Bake occlusion and amber pools into vertex colours. FogExp2 #455464 density 0.042/m in yard, blend to 0.019 outside to retain gun range. Wind-scroll low sheets with soft ground fade. Fake shafts with crossed tapered alpha planes. Check near face contrast and readable rear attackers.
4. In engine/perf.ts and post.ts target low/phone/desktop scales 0.65/0.8/1 of CSS resolution at DPR 1, shadows contact only/512/1024 single sun, fog sheets 0/2/4 plus depth fog, post grade only/grade and vignette/half-resolution bloom too. Drop scale 0.05 after 2 s over budget, recover after 5 s below 80%. Check thermal throttling, overdraw near barrels, texture fallback and banding.

## Release checks and risks

- Compare matched 1280×720 and landscape captures to the supplied target for grip, worn edges, silhouette separation, puddle highlights and warm/cool balance. Phase 1 retains the open battlefield.
- Verify normal Hold, campaign resume, death/restart, settings, audio unlock and touch after mode deferral. Avoid stale global view changes and missing clips on remapped specials.
- Check cold and repeat requests through wave transition. Inspect compressed and decoded memory separately. Fallback assets and extra skins can erase savings. Keep a hardware sign-off pending if only emulation is available.

## Implementation handoff

- Run `npm run build:swarm` for the dedicated static site in `dist-swarm/`. The standard build keeps the other routes. The compact package contains only two shared field GLBs under eras. Keep this path layout for relative URLs.
- Use `npm run test:swarm -- --packed` with Node 24 to exercise compressed GLBs and clip playback offscreen. Use `node tools/swarm-browser.cjs` with Playwright and CHROME pointing at the Chrome executable for cold response counts, hip captures and a 10 s firing sample. Inspect shots/swarm-{desktop,phone}.json. Follow with hardware profiling above.
- Swarm controls use H to inspect and T to switch view. The slide gate is 4 m/s to prevent a 3.8 m/s walk becoming a slide. Existing aim assist follows settings. Touch auto-fire requires ADS, a live hit on the combat trace, ammunition and a ready weapon.
- Use engine/character.ts loadMeta for cached clip-speed metadata. The renderer uses 256² generated leather bump plus existing procedural gun finishes. For Phase 2 add src/engine/surfaces.ts for compressed material loading. Leave tiles.ts responsible for spatial culling.

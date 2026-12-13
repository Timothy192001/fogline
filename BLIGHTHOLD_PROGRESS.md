# Blighthold progress
Plan: BLIGHTHOLD_MASTER_PLAN.md

| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork and baseline | DONE | a20029a | Fogline plan not in repo (no mode screen/save/test runner/debug/perf yet). WW1 baseline headless Medium: 537k tris / 271 draws / entry chunk 952 KB / ~27.8 MB fetched by ?test |
| 2 | Test runner (reuse or add) | DONE | 259ba01 | tools/run-tests.mjs runs every src/**/*.test.ts; npm test = 2/2 files |
| 3 | The mode card | DONE | ee120b9 | Blighthold card under Credits on the title (phone portrait/landscape/desktop shots in reference/blight/03); ?mode=blight shows Coming soon + Back; WW1 Play unchanged |
| 4 | The lazy-loaded Blighthold chunk | DONE | bfac93b | src/blight/mode.ts (enterBlight/leaveBlight) builds to its own mode-*.js chunk; entry 951.8 -> 952.9 KB; loading panel with Back; npm test runs no-static-import check |
| 5 | Split loading so each mode only downloads its own things | DONE | fe0518a | ?mode=blight never builds the WW1 Game: network = entry JS + CSS + mode chunk only (no models/audio). WW1 path untouched so time-to-Play unchanged. src/blight/assets.ts loader (progress, 2 retries, cancel) + manifest.ts + tests; public/blight/{models,textures,audio} READMEs |
| 6 | Size check (`npm run size`) | DONE | 9a693cb | tools/blight/size-check.mjs: WW1 entry vs baseline (+1.1 KB), Blighthold first-play/streamed MB per tier from the manifest, texture pixel caps (PNG/JPEG/WebP/KTX2 headers), GLB triangle budgets (tools/blight/budget.json) |
| 7 | Memory accounting and the dispose path | DONE | 123e85a | src/blight/memory.ts Tracker + GPU estimate (+tests); app/world lifecycle; npm run memcheck 5x20s: after-leave geometries 2->2, textures 2->2, heap 5.5->5.8 MB. Back to Fogline = page load on every device (0b) |
| 8 | Quality tiers for Blighthold | DONE | a56caba | src/blight/tiers.ts TIERS + pickTier (phones <= Medium, Ultra opt-in) + SlowWatch (40 ms/5 s); ?tier= forces; forced context loss -> restored at Medium, drawing again (tools/blight/context-loss.cjs) |
| 9 | The Close-up Bench | DONE | 8356423 | src/blight/bench.ts (?mode=blight&bench=item&view=&light=): grey studio, 3-point/moon/torch rigs, orbit+pinch to 3 cm; person/dead (Fogline stand-ins), sword/shield/cloth placeholders; views from the skeleton. tools/blight/bench-shot.cjs; pictures in reference/blight/09 (JPEG) |
| 10 | First playable shell | DONE | b909ac3 | Placeholder square (wall, open gate, 2 torches, blight sky), villager + placeholder sword (Sword_Attack, swept blade test, every swing lands 0.9-1.5 m), 5 dead through the gate. Bot 120 s phone: 4 kills then overrun, 0 errors, max 323k tris/133 draws. Back -> Fogline works. memcheck 5x20 s: 2 geo/2 tex after every leave |
| 11 | Look bible and reference spots | DONE | 89c96ec | reference/blight/LOOK_BIBLE.md (palette, materials, texel-density targets, out-of-scope), THORNWICK_LAYOUT.md (fixed coordinates), src/blight/spots.ts (8 spots, ?spot=), tools/blight/spot-shots.cjs; all spots shot (reference/blight/11; places not built yet show the placeholder) |
| 12 | Phase A check | NEEDS PHONE TEST | 4af06d0 | On your phone: open the mode screen, enter Blighthold, play 1 minute, go back, start Fogline, play 1 minute, then enter Blighthold again. It should never reload by itself or crash. (Automated: all checks + memcheck pass; WW1 matches baseline, reference/blight/12) |
| 13 | Physically based light units and colour pipeline | DONE | 120fcbe | light.ts: lumens/Kelvin fires, moon in lux; data maps linear; Bench grey card; pics in reference/blight/13 |
| 14 | Tone mapping and exposure (PICK) | DONE | 4a23c94 | AgX picked (pictures in reference/blight/14); eye adaptation on High/Ultra, fixed on Low/Medium |
| 15 | Moonlight, sky and stars | DONE | e84354f | NightSky: stars fading in fog/cloud, moon disc+halo behind the village, cloud veil dims the moon; pics in reference/blight/15 |
| 16 | Fire light that feels real | DONE | 6247d85 | FireLights pool: nearest 2-4 real lights with fade, layered-noise flicker + wobble, glow decals for the rest, shadow slots on High/Ultra |
| 17 | Baked "GI look" with light probes (KCD II idea) | DONE (PARTIAL) | c2bfb38 | SH probe grid baked (shipped JSON + browser bake cached); characters darker under roof (~3x) and warmer by fires; ~1% cost. 17.3 building AO moved to Phase E: placeholder has no building geometry |
| 18 | Shadows | DONE | 7cf20f8 | CSM 3/4 cascades on High/Ultra, single map Medium, blobs Low; bias tuned (no acne); bench fits shadow box for close-ups, finger/fist shadow on grip shown; fixed r170 CSM point-shadow call |
| 19 | Fog you can feel | DONE | 4878283 | Height fog with thick fields/marsh (all tiers); High/Ultra analytic fire in-scatter + moon forward glow; Medium/Low glow sprites; fogForWave. Shadowed god-rays deferred to post pipeline (noted) |
| 20 | Reflections and wet surfaces | DONE | faa0604 | Baked local reflection probe for the square; glassy puddles catch torches; rain wetness (30 s soak, 180 s dry) darkens/smooths; blade shows warm streak. SSR on Ultra deferred to post pipeline |
| 21 | Anti-aliasing and sharpness | DONE (PARTIAL) | d84457f | Post pipeline (Low direct, Medium FXAA, High MSAA4, Ultra MSAA8) + alpha-to-coverage cutouts; crawl test built but inconclusive on software renderer (recheck with real hair/mail); TAA replaced by MSAA8 (no skinned motion vectors); sharpen off (raised crawl) |
| 22 | Ambient occlusion and contact detail | DONE | 44ecc7b | GTAO on High/Ultra feeding ambient-only AO via patched aomap chunk (direct light untouched); contact darkening shown in AO buffer; phones unchanged; High draws double (note) |
| 23 | Post-processing discipline | DONE | 2a8d333 | Mild linear bloom (fires only), per-moment grade (night/dawn/keep) with vignette, grain on High/Ultra, no flare/CA; DOF only in Bench |
| 24 | Texture pipeline: compression and streaming | DONE | e1e8e63 | KTX2 (ETC1S colour/ORM, UASTC normals) + WebP fallback via ktx2-encoder (no basisu/toktx CLI); mud/stone/wood CC0 sets; high/ultra start on medium and upgrade after play; medium GPU textures 5x lower measured (6x estimate); fixed a reflection-probe texture leak found by memcheck |
| 25 | Model pipeline: meshopt and LOD | DONE | c445485 | pack-glb.mjs (gltf-transform+meshopt, 3 levels); test prop barrel loads meshopt; tier LOD distances; dither cross-fade on High/Ultra (pop test: switch spread over frames; fixed vanishing shadow at first switch); 8-view impostor crowd (1 draw); static merge 32->20 meshes; Medium 110 calls/183k tris |
| 26 | Light phase check | NEEDS PHONE TEST | d66e71e | Enter Blighthold on your phone and walk from the gate to the square. Does the night look dark but readable, and do the torches flicker nicely? (All spots x tiers shot, contact sheet; High/Ultra were over budget from shadows drawn twice per frame: fixed, now High 917k/502, Ultra 2.5M/813 worst) |
| 27 | Forge setup for Blighthold | DONE | c13a284 | tools/forge/blight.py medieval painters via opt-in style flag; test recipe builds into public/blight/models (full/lod/far + per-tier map, within budget); WW1 zombie_runner GLBs byte-identical before/after |
| 28 | The cast list (recipes) | DONE | 692d41d | 24 recipes (2 player looks, 8 Watch, 6 survivors, 8 dead) with scars and teeth; budgets fitted at build time; lineup in reference/blight/28 |
| 29 | Skin texture density and the hero set | DONE | 0ac262e | 2048 skin + KTX2 High set for all 24; player Ultra hero set (face 51-55, hands 57-71 texels/cm); numbers in LOOK_BIBLE; size ok |
| 30 | Skin shader | DONE | 5419ff0 | Ears, nostrils and finger edges glow red against a light behind; studio face reads as skin; Medium uses a cheap wrap-only version (NEEDS PHONE TEST) |
| 31 | Pores and micro detail | DONE | 9be6e0a | Tiling procedural pore/line/crease map, triplanar bump on skin, gone by 1.2 m; Medium half strength, Low off (NEEDS PHONE TEST) |
| 32 | Hands and fingernails, part 1: geometry and texture | DONE | 40b1395 | Raised curved nail plates (60 tris each) on full models; per-role calluses, rope burns, nicks, hangnails, dirt, a blackened nail; also fixed uncompressed geometry in the 2k/4k sets. Models already carry Step 33's nail material; wet-hands code rides along |
| 33 | Hands and fingernails, part 2: material | DONE | 0ea751e | Nail roughness map (soft shine, matte dirt), clear plate over the pink bed with an opaque free edge; dead nails longer, cracked, with blood and soil; hands and nails go shiny for 30 s after rain or blood. Memcheck fails on main too (Realism village, reported) |
| 34 | First-person arms (the most-seen close-up) | DONE | 5d5301a | Knight's arms in first person (?fp) hold every loadout: placeholder weapons with grip frames, fingers closed to contact, shoulders follow far grips; reach miss 0 on all seven. Memcheck still fails only from the village barrels (other session). Sleeves Phase D, forearm hair Step 38. |
| 35 | Hands that live | DONE | 875eb5d | First-person hands breathe, squeeze their grip, shift the thumb and shake when winded or badly hurt (stand-in stamina until Phase F); blood, mud and soot build up on the hands from knuckles and fingertips outward and stay until washed. Merged Realism stage 3; memcheck passes again. |
| 36 | Eyes | DONE | 5ffbd0c | Layered eyes on Medium and up: sclera with veins and warm edge, iris with depth under a clear cornea (sharp highlight), limbal ring, pupils that shrink in firelight; lid shadow and a wet lower-lid line. The dead: milky, burst vessels, fixed pupils. Medium 245k tris/179 draws, High 608k/356. |
| 37 | Eyelashes, brows and fine hair | DONE | 2759e31 | Lashes finer and anti-aliased, brows soft, no card shadows; peach fuzz rim on faces; Ultra fine hair cards on forearms and backs of hands. Pan crawl 1.78 vs 1.89 before. |
| 38 | Teeth, tongue and mouth | DONE | 8684b01 | Jaw bone + reweighted chin, one-draw mouth (teeth, gums, tongue, dark inside); slit found by a mesh slice on all 11 faces; Medium 246k/181, memcheck ok. NEEDS PHONE TEST at distance. |
| 39 | Hair, part 1: head hair cards | DONE | 9bd81fc | 8 styles from cards (cap + 3 layers, tails, braids, coif, veil), Kajiya-Kay highlights, one draw; Medium 250k/171, cards <=2k/head on phones; memcheck ok. Ultra calls ~950 vs ~900 (907 before this step) -> Step 127. NEEDS PHONE TEST. |
| 40 | Hair, part 2: beards and stubble | DONE | b236a27 | Beards (short/full/moustache) as skin root tint plus jaw-skinned cards, stubble bump, wet hair in rain, dead hair loss/matting; shadow cut in shader. Medium 250k/186, High 957k/499. |
| 41 | Faces that move | DONE | 370feb9 | Lid and brow bones per living face (blink 2-6 s, flinch, squint/wide), effort/pain/fear expressions, breathing chest and winded mouth, breath steam on High/Ultra. Fixed shared boneInverses across skeleton copies. Medium 250k/186, High 957k/499. |
| 42 | Scars, wounds and bruises (living) | DONE | 5f02685 | Shader marks in bind space on skin and cloth: recipe scars, cuts (sleeve tears with soaking blood), scrapes, bruises darkening over minutes, bandages with seep; hero wounded where struck. Medium 250k/186, High 957k/499. |
| 43 | Skin tone, age and weather realism | DONE | efb291c | Face shader from eyes and mouth: age lines (forehead, crow's feet, folds, neck) and pallor from recipe age; chapped cheeks/nose and cracked lips from weather; sweat sheen and beads when winded. Medium 250k/186, High 957k/499. |
| 44 | Dirt, blood, wet and soot layers (KCD II idea) | DONE | efd3b57 | Per-vertex layers (no atlas): blood at wounds, mud at knees/back, soot, wet, wash clears |
| 45 | The crowd and far people | DONE | 769cffe | 60 dead on Medium: 406,600 tris / 231 draws (wall), 268,597 / 265 (square); full-detail cap; no LOD change within 8 m; leave mid-load frees memory |
| 46 | People phase check | DONE | 2217238 | 288 bench shots, 0 errors; sheets in reference/blight/46; soldier_6.lod overage predates Blighthold; NEEDS PHONE TEST hand/nails |
| 47 | Fabric library | DONE | ed1e3b2 | 10 fabrics from 4 CC0 Poly Haven scans + generated gambeson; weave readable at 10 cm on Ultra; credited |
| 48 | Cloth shading | DONE | 7ac651d | sheen MeshPhysicalMaterial per fabric + distance-faded triplanar weave bump; wool vs linen differ in moonlight |
| 49 | Leather | DONE | a164d5c | veg-tan, rawhide, worn black from a CC0 scan; stitching, burnished edges, worn shine, bend cracks; boots get leather; kit items adopt it in Step 52 |
| 50 | Mail (chainmail) | DONE | a74acdd | textured riveted 4-in-1 mail, 9 mm rings, cut gaps, rust and polish; rings read at 1 m on Ultra, solid with no shimmer at 10 m |
| 51 | Plate and steel | DONE | e9d5101 | hammer marks, polish, file-marked edges, rivets, straps; rust bloom/pitting/flaking stages (Watch light, Dead Knight heavy); reflects the torch |
| 52 | The Layered Kit (KCD II idea) | DONE | f13a573 | kit pieces cut from the skinned body, knight and Watch loadouts on the cast; medium square 286k tris / 205 calls |
| 53 | Cloth motion | DONE |  | cloak and surcoat skirts move (Verlet, wind, leg/body capsules); High 0.5-0.8 ms; kit culling fix |
| 54 | Wear, tear and damage on kit | TODO |  |  |
| 55 | Heraldry and dyes (original only) | TODO |  |  |
| 56 | Sword and blade materials | TODO |  |  |
| 57 | Axes, maces and polearms | TODO |  |  |
| 58 | Bows, crossbows and arrows | TODO |  |  |
| 59 | Shields, torches and tools | TODO |  |  |
| 60 | Materials phase check | TODO |  |  |
| 61 | Layout and blockout | TODO |  |  |
| 62 | Terrain and ground | TODO |  |  |
| 63 | Mud, puddles, footprints and ruts | TODO |  |  |
| 64 | The palisade, ditch and stakes | TODO |  |  |
| 65 | The gate and gatehouse | TODO |  |  |
| 66 | Stone: curtain wall and Old Keep | TODO |  |  |
| 67 | Houses: timber frame and wattle | TODO |  |  |
| 68 | Roofs: thatch, shingle and slate | TODO |  |  |
| 69 | Interiors you can see into | TODO |  |  |
| 70 | The smithy (an important place) | TODO |  |  |
| 71 | Church yard, graves and the plague pit | TODO |  |  |
| 72 | Fields, hedges and the forest edge | TODO |  |  |
| 73 | The marsh and river | TODO |  |  |
| 74 | Props and lived-in dressing | TODO |  |  |
| 75 | Plants and frost | TODO |  |  |
| 76 | Weather presets | TODO |  |  |
| 77 | Light sources in the world | TODO |  |  |
| 78 | World phase check | TODO |  |  |
| 79 | Stamina | TODO |  |  |
| 80 | Directional strikes (Chivalry 2 + KCD II idea) | TODO |  |  |
| 81 | Weight and momentum | TODO |  |  |
| 82 | Melee hit detection | TODO |  |  |
| 83 | Damage types and armour | TODO |  |  |
| 84 | Wounds by damage type (looks) | TODO |  |  |
| 85 | Blocking and shields | TODO |  |  |
| 86 | Kick, shove and throw | TODO |  |  |
| 87 | Blades that get stuck | TODO |  |  |
| 88 | Grabs and struggles | TODO |  |  |
| 89 | Dodge and footwork | TODO |  |  |
| 90 | Bows | TODO |  |  |
| 91 | Crossbows | TODO |  |  |
| 92 | Spears, polearms and reach | TODO |  |  |
| 93 | Fire-pots, pitch and torches as weapons | TODO |  |  |
| 94 | Controls and fighting phase check | TODO |  |  |
| 95 | Medieval dead bodies and decay stages | TODO |  |  |
| 96 | Movement and poses of the dead | TODO |  |  |
| 97 | The Dead Knight | TODO |  |  |
| 98 | Specials, part 1: Shrieker and Bloater | TODO |  |  |
| 99 | Specials, part 2: Fevered and Leaper | TODO |  |  |
| 100 | The Barrow Lord (boss) | TODO |  |  |
| 101 | Hordes that pour (A Plague Tale idea) | TODO |  |  |
| 102 | Light and noise (A Plague Tale idea) | TODO |  |  |
| 103 | Climbing walls and corpse ramps (Bannerlord siege idea) | TODO |  |  |
| 104 | Breaching gates and walls | TODO |  |  |
| 105 | Dead-side realism details | TODO |  |  |
| 106 | Dead phase check | TODO |  |  |
| 107 | Hold the Gate: rounds | TODO |  |  |
| 108 | Silver | TODO |  |  |
| 109 | Repairable defences | TODO |  |  |
| 110 | Weapon racks and buying the village open | TODO |  |  |
| 111 | The Pedlar's Cart and the Master Forge | TODO |  |  |
| 112 | The Grindstone, wear and Blade Oils | TODO |  |  |
| 113 | The Beacon | TODO |  |  |
| 114 | Hedge Brews and Boons | TODO |  |  |
| 115 | Traps | TODO |  |  |
| 116 | The Watch (your militia) | TODO |  |  |
| 117 | Downed, revive and the Grey Rot | TODO |  |  |
| 118 | The Long Night (campaign), part 1 | TODO |  |  |
| 119 | The Long Night, part 2: scavenging and story | TODO |  |  |
| 120 | Modes phase check | TODO |  |  |
| 121 | The medieval soundscape | TODO |  |  |
| 122 | Weapons and armour sounds | TODO |  |  |
| 123 | Voices of the dead and the Watch | TODO |  |  |
| 124 | Blighthold screens | TODO |  |  |
| 125 | HUD | TODO |  |  |
| 126 | Photo mode and the Close-up Bench in game | TODO |  |  |
| 127 | Performance and memory pass | TODO |  |  |
| 128 | Balance and bug bash | TODO |  |  |
| 129 | Tests and docs | TODO |  |  |
| 130 | Release candidate (no deploy) | TODO |  |  |

Done: 53/130

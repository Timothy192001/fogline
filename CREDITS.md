# Credits — Fogline

Everything in Fogline is original or from free CC0 (public domain) sources.

| What | Source | Licence |
|---|---|---|
| Human bodies, faces, skins, hair, eyes, clothing bases (repainted as uniforms) | MakeHuman system assets + MPFB 2 (makehumancommunity.org), via Tim's Character Forge | CC0 |
| Skeleton and animation clips | Quaternius Universal Animation Library (quaternius.com) | CC0 (`public/models/UAL-License.txt`) |
| Zombie walk, zombie idle, zombie scratch and get-up clips (`Zombie_Walk_Fwd_Loop`, `Zombie_Idle_Loop`, `Zombie_Scratch`, `LayToIdle`) | Quaternius Universal Animation Library 2, Standard (https://opengameart.org/content/universal-animation-library-2) | CC0 |
| Rocketbox soldier and zombie (`rb_soldier`: Military_Male_02, uniform re-dyed khaki; `rb_zombie`: Male_Adult_08, dead skin and dirt added), fitted to the UAL skeleton by `tools/forge/rocketbox.py` | Microsoft Rocketbox avatar library (https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft | MIT (`public/models/Rocketbox-License.txt`) |
| More Rocketbox people (Realism stage 14): `rb_soldier_2` (Military_Male_04), `rb_soldier_3` (Military_Male_06), `rb_zombie_2` (Male_Adult_02), `rb_zombie_3` (Male_Adult_05); modern dead `mod_rb_dead_1..5` (Female_Adult_03, Male_Adult_04, Male_Adult_06, Construction_Male_02, Female_Adult_05); modern survivors `mod_rb_surv_man / _woman / _worker / _young` (Male_Adult_01, Female_Adult_01, Construction_Male_01, Male_Adult_03), re-dyed / made dead and fitted by `tools/forge/rocketbox.sh` | Microsoft Rocketbox avatar library, Copyright (c) 2020 Microsoft | MIT (`public/models/Rocketbox-License.txt`, `public/eras/modern/models/Rocketbox-License.txt`) |
| Helmet, cap, scarf, stumps, uniforms' wool / mud / puttee painting, zombie skin | Made in code for Fogline | original |
| Burlap and plain wood textures (`tools/textures.py`) | Made in code for Fogline | original |
| Rifle, revolver, machine gun, self-loading pistol, submachine gun (generic period designs), arms, trench, wire, trees, fog, rain, flares, blood | Made in code for Fogline | original |
| Rocks (rock_07 / rock_09) | Poly Haven via Elemental Bastions | CC0 |
| First-person hands, nails and sleeves (`public/models/fp_arms.glb`, cut from the Elemental Bastions captain by `tools/forge/fp_arms.mjs`, sleeves dyed khaki with the `wool_caban` scan) | Quaternius Universal Base Characters (quaternius.com), via Elemental Bastions | CC0 |
| Trial soldier `eb_soldier` (your own soldier, Private Hale, and some of the squad): the Elemental Bastions captain's face, eyes, brows, cropped hair and hands, wearing the Forge uniform moved onto his skeleton by `tools/forge/eb_soldier.mjs` | Quaternius Universal Base Characters (quaternius.com), via Elemental Bastions | CC0 |
| Mesh compression | meshoptimizer (Arseny Kapoulkine) | MIT (build tool only) |

## Sound
Fogline's sounds start as code-made stand-ins (`src/engine/sfx.ts`); the self-loading pistol, the submachine gun and their magazine and slide sounds are code-made only. Real CC0 recordings in `public/audio/`
(listed below) replace them after the first tap; if a file can't load, the code-made sound plays instead.
Still made by code: the hit-marker ticks (the code-made music drone is now only a fallback).

## Textures & map (main chat)
| File | Source | Author | Licence |
|---|---|---|---|
| `public/textures/ph_mud_*` | https://polyhaven.com/a/brown_mud_02 | Poly Haven | CC0 |
| `public/textures/ph_planks_*` | https://polyhaven.com/a/weathered_planks | Poly Haven | CC0 |
| `public/textures/ph_bark_*` | https://polyhaven.com/a/bark_brown_02 | Poly Haven | CC0 |
| `public/textures/ph_leaves_*` (Holdfast forest floor) | https://polyhaven.com/a/forest_leaves_02 | Poly Haven (Rob Tuytel) | CC0 |
| `public/eras/modern/scans/fern_02.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/fern_02 | Poly Haven | CC0 |
| `public/eras/modern/scans/rock_moss_set_01.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/rock_moss_set_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/rock_moss_set_02.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/rock_moss_set_02 | Poly Haven | CC0 |
| `public/eras/modern/scans/tree_stump_01.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/tree_stump_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/dead_tree_trunk.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/dead_tree_trunk | Poly Haven | CC0 |
| `public/eras/modern/scans/dry_branches_medium_01.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/dry_branches_medium_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/shrub_04.glb` (Holdfast wood, slimmed) | https://polyhaven.com/a/shrub_04 | Poly Haven | CC0 |
| `public/eras/modern/scans/Barrel_01.glb` (Holdfast fire barrels) | https://polyhaven.com/a/Barrel_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/old_tyre.glb` (by the burnt-out cars) | https://polyhaven.com/a/old_tyre | Poly Haven | CC0 |
| `public/eras/modern/scans/trashbag.glb` (street clutter) | https://polyhaven.com/a/trashbag | Poly Haven | CC0 |
| `public/eras/modern/scans/metal_trash_can.glb` (street clutter) | https://polyhaven.com/a/metal_trash_can | Poly Haven | CC0 |
| `public/eras/modern/scans/cardboard_box_01.glb` (street clutter) | https://polyhaven.com/a/cardboard_box_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/utility_box_02.glb` (street clutter) | https://polyhaven.com/a/utility_box_02 | Poly Haven | CC0 |
| `public/eras/modern/scans/Barrel_02.glb` (street clutter) | https://polyhaven.com/a/Barrel_02 | Poly Haven | CC0 |
| `public/eras/modern/scans/wooden_crate_02.glb` (Blighthold village, Fogline line) | https://polyhaven.com/a/wooden_crate_02 | Poly Haven | CC0 |
| `public/eras/modern/scans/wooden_bucket_01.glb` (Blighthold village, Fogline line) | https://polyhaven.com/a/wooden_bucket_01 | Poly Haven | CC0 |
| `public/eras/modern/scans/old_military_crate.glb` (Fogline line) | https://polyhaven.com/a/old_military_crate | Poly Haven | CC0 |
| `public/textures/ph_rust_col.jpg` (burnt-out cars) | https://polyhaven.com/a/rusty_metal_02 | Poly Haven | CC0 |
| `public/textures/ph_conc_col.jpg` (town walls) | https://polyhaven.com/a/concrete_wall_008 | Poly Haven | CC0 |
| `public/textures/ph_plaster_col.jpg` (house fronts) | https://polyhaven.com/a/worn_plaster_wall | Poly Haven | CC0 |
| `public/textures/ph_asphalt_*` (Holdfast paving) | https://polyhaven.com/a/asphalt_02 | Poly Haven | CC0 |
| `public/textures/hd_rev_*` (graphics pass) | https://polyhaven.com/a/dark_wooden_planks | Poly Haven | CC0 |
| `public/textures/hd_sack_*` (graphics pass) | https://polyhaven.com/a/hessian_230 | Poly Haven | CC0 |
| `public/textures/hd_fmud_*` (graphics pass) | https://polyhaven.com/a/brown_mud_03 | Poly Haven | CC0 |
| `public/textures/tr_wet_*` (terrain pass: wet mud in the hollows) | https://polyhaven.com/a/mud_forest | Poly Haven | CC0 |
| `public/textures/tr_grass_*` (terrain pass: withered grass patches) | https://polyhaven.com/a/withered_grass | Poly Haven | CC0 |
| `public/eras/modern/scans/fl_field.glb` (terrain pass: shattered trees, broken fences, ruined farmhouses; modelled in Blender by tools/terrain/kit.py) | textures from https://polyhaven.com/a/bark_brown_02, https://polyhaven.com/a/broken_brick_wall, https://polyhaven.com/a/weathered_planks | Poly Haven (textures); geometry made for Fogline | CC0 |
| Concept renders only (tools/terrain/concept.py, not shipped): brown_mud_03, mud_forest, brown_mud_rocks_01, withered_grass, hessian_230, dark_wooden_planks, weathered_planks, bark_brown_02, broken_brick_wall, rusty_metal_02 textures; dead_tree_trunk, dead_tree_trunk_02, bark_debris_01 models; kloofendal_overcast_puresky HDRI | https://polyhaven.com | Poly Haven | CC0 |
(Resized and toned down for phones.)

## Real sound recordings (Sound chat)
All CC0 (public domain). Each file was cut, made mono, levelled and saved as MP3 for Fogline; the times say
where in the original recording it was cut from.

| File(s) in `public/audio/` | Cut from | Source URL | Author | Licence |
|---|---|---|---|---|
| `rifle_1`..`rifle_5` (close shot + distant echo layered), `rifle_far_1`..`5`, `mg_1`..`4` | `Prepared SFX Library`: 1917/B_24P.wav (1.30 s, 6.73 s), 1917/B_16P.wav (0.60 s, 5.97 s), Mosin Nagant/M_21P.wav (1.03, 5.02, 9.15, 14.13 s), Mosin Nagant/M_26P.wav (1.13, 6.10, 10.74 s), Arisaka/E_25P.wav (0.52, 4.03 s), Arisaka/E_18P.wav (0.38, 4.48 s) | https://opengameart.org/content/the-free-firearm-sound-library | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney (The Free Firearm Sound Library; posted by bart) | CC0 |
| `mg_far_1`..`4` (short, muffled) | same library: 1917/B_16P.wav (0.60, 5.97 s), Mosin Nagant/M_26P.wav (1.13 s), Arisaka/E_18P.wav (4.48 s) | https://opengameart.org/content/the-free-firearm-sound-library | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 |
| `pistol_1`..`pistol_3` | same library: Smith & Wesson 642/V_27P.wav (0.80, 6.21 s), V_22P.wav (0.67, 5.50 s) | https://opengameart.org/content/the-free-firearm-sound-library | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 |
| `bolt_up_1/2`, `bolt_back_1/2`, `bolt_fwd_1/2`, `bolt_down_1/2`, `hammer_1/2`, `dry_1`, `clip_1/2`, `revolver_open_1`, `revolver_close_1` | equipment_clicks3.wav (a real bolt-action rifle being worked) at 0.21, 22.02, 7.23, 20.85, 22.54, 3.28, 1.49, 9.66, 4.34, 7.99, 6.43, 2.18, 3.73, 18.08, 19.11 s | https://opengameart.org/content/equipment-clicks-iii | LFA (www.lfa.com) | CC0 |
| `shotgun_1`..`shotgun_3` (pump shotgun, 12 gauge) | `Prepared SFX Library`: Model 12/K_22P.wav (Winchester Model 12, near; 0.84 s, 7.44 s), Model 12/K_17P.wav (mid distance; 0.90 s) | https://opengameart.org/content/the-free-firearm-sound-library | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney (The Free Firearm Sound Library; posted by bart) | CC0 |
| `pump_back_1/2`, `pump_fwd_1/2`, `shell_in_1`..`3` | ShotgunSounds/4 Shell Reload.mp3 (pump 4.49 / 4.67 s; shells pushed in 1.34, 2.40, 3.45 s), ShotgunSounds/Rack.mp3 (0.61 / 0.81 s) | https://opengameart.org/content/shotgun-reload-sound-effects | zer0_sol | CC0 |
| `groan_1`..`4` (zombie-16, -17, -18, -21.wav), `screech_5` (zombie-10.wav), `gurgle_6` (zombie-15.wav), `zpain_1`..`6` (zombie-2, -3, -5, -7, -14, -22.wav), `zdie_4`, `zdie_5` (zombie-20, -12.wav) | Zombies Sound Pack, zombies.zip | https://opengameart.org/content/zombies-sound-pack | artisticdude (made for Summoning Wars) | CC0 |
| `groan_5`, `groan_6` | undead-moans.zip: undead-1.ogg, undead-3.ogg | https://opengameart.org/content/undead-moans | AntumDeluge | CC0 |
| `groan_7`, `groan_8` | darsycho__zombie-moans.ogg (0.19 s, 3.62 s) | https://opengameart.org/content/zombie-moans | Darsycho | CC0 |
| `groan_9`, `screech_3`, `screech_4` | zombiemoans_-_wav.zip: ZombieMoan3, ZombieMoan1, ZombieMoan2 | https://opengameart.org/content/zombie-moans-01-by-emopreben | EmoPreben | CC0 |
| `screech_1`, `screech_2` | zombienoises.zip: zombienoise1.ogg, zombienoise2.ogg | https://opengameart.org/content/zombie-noises-and-moans | ianzazz | CC0 |
| `screech_6` (zombieDeath2), `zattack_1`..`6` (zombieYell1, 2, 3, 4, 8, 9), `zdie_1`..`3` (zombieDeath1, 3, 4) | Voice Effects Zombie-Skeleton-Monster Human Male.zip | https://opengameart.org/content/zombie-skeleton-monster-voice-effects | ArcadeParty | CC0 |
| `screech_7`, `gurgle_1`..`5` | hungry-ghoul.ogg (18.33, 5.35, 21.77, 23.28, 24.89, 26.46 s) | https://opengameart.org/content/hungry-ghoul | Darsycho | CC0 |
| `roar_1`..`4` (pitched down 20%) | monsters-snarls-3.ogg (12.05 s), monster-snarl-attack.ogg (4.92 s, 9.69 s), monster-snarls.ogg (0.13 s) | https://opengameart.org/content/monster-snarls | Darsycho | CC0 |
| `wind_1` (24 s loop, softened above 1.8 kHz) | storm_arwen_2022.flac (from 2 s) | https://opengameart.org/content/storm-arwen-2022 | Tsorthan Grove | CC0 |
| `rain_1` (20 s loop) | Rain MP3.zip: 4.mp3 (from 3 s) | https://opengameart.org/content/rain-loopable | Ylmir | CC0 |
| `boom_1` | NenadSimic - Muffled Distant Explosion.wav | https://opengameart.org/content/muffled-distant-explosion | NenadSimic | CC0 |
| `boom_2` | explosion_somewhere_far.mp3 | https://opengameart.org/content/explosion-somewhere-far | pauliuw | CC0 |
| `boom_3`, `boom_4` (muffled) | cannon_fire_1.ogg, cannon_hit_wall_1.ogg | https://opengameart.org/content/battle-at-sea | Thimras | CC0 |
| `boom_5` (thunder roll, muffled, used as far artillery) | rain-thunder.ogg (from 21.3 s) | https://opengameart.org/content/rain-long-thunder | WuxiaScrub | CC0 |
| `flesh_1`..`5` (trimmed to the hit) | impactsplat01, 03, 06, 02, 07 | https://opengameart.org/content/8-wet-squish-slurp-impacts | Johannes Pinter's Independent.nu ljudbank (posted by qubodup) | CC0 |
| `thud_wood_3`..`5` (trimmed) | wood_impact: crack03, impactwood13, impactwood12 | https://opengameart.org/content/35-wooden-crackshitsdestructions | Independent.nu ljudbank (posted by qubodup) | CC0 |
| `thud_wood_1`, `thud_wood_2` | bfh1_wood_hit_01.ogg, bfh1_wood_hit_03.ogg | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | rubberduck | CC0 |
| `thud_wood_6` | wood01.ogg | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | TinyWorlds | CC0 |
| `thud_1`..`6` (bullet into mud, sandbags, trench floor) | mud_05, 06, 08, 12, 22, 24.ogg | https://opengameart.org/content/25-cc0-mud-sfx | rubberduck | CC0 |
| `step_1`..`7` (footsteps in mud) | mud_02, 03, 04, 09, 13, 15, 19.ogg | https://opengameart.org/content/25-cc0-mud-sfx | rubberduck | CC0 |
| `step_8` | mud02.ogg | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | TinyWorlds | CC0 |
| `drag_1`..`3` (a foot dragged through mud: slowed 10 %, softened) | mud_17, mud_16, mud_04.ogg | https://opengameart.org/content/25-cc0-mud-sfx | rubberduck | CC0 |
| `scrape_1`..`3` (a boot scraped on duckboards: 0.55 s cut, softened) | scrape-1.wav (0.25 s), scrape-2.wav (0.37 s), scrape-7.wav (0.37 s) | https://opengameart.org/content/scrapes | AntumDeluge | CC0 |
| `step_wood_1`..`6` (boots on duckboards: a wood step with a quiet mud squelch layered under it) | wood01/02/03.ogg + mud_02, 03, 04, 13, 15, 19.ogg | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud and https://opengameart.org/content/25-cc0-mud-sfx | TinyWorlds; rubberduck | CC0 |
| `wire_1`..`3` (barbed wire rattle, pitched down) | chain_01, 02, 03.ogg | https://opengameart.org/content/80-cc0-rpg-sfx | rubberduck | CC0 |
| `wire_4`, `wire_5` (pitched down) | keys_02, keys_03.ogg | https://opengameart.org/content/100-cc0-metal-and-wood-sfx | rubberduck | CC0 |
| `shell_1`..`3` (brass cases landing) | item_coins_01, 02, 03.ogg | https://opengameart.org/content/80-cc0-rpg-sfx | rubberduck | CC0 |
| `music_1` (music: first 90 s made into a loop, mono) | lost.ogg ("Lost in a bad place", horror ambience loop) | https://opengameart.org/content/lost-in-a-bad-place-horror-ambience-loop | congusbongus | CC0 |
| `shout_1`..`10` (squad call-outs), `shurt_1`..`4` (soldier hit) | yelling sounds.zip: 1yell4, 1yell10, 2yell2, 2yell10, 2yell3, 3yell5, 3yell11, 3yell8, yell6, yell3; 3grunt1, 2, 3, 5 | https://opengameart.org/content/male-gruntyelling-sounds | HaelDB (dual-licensed; used under CC0) | CC0 |
| `sdie_1`..`4` (soldier falls), `shurt_5`, `shurt_6` | death pain grunts.wav (27.55, 31.48, 33.52, 44.91 s; 6.91, 29.83 s) | https://opengameart.org/content/grunts-male-death-and-pain | thebardofblasphemy | CC0 |
| `sdie_5`, `sdie_6` | humanDeath1.wav, humanDeath2.wav | https://opengameart.org/content/zombie-skeleton-monster-voice-effects | ArcadeParty | CC0 |
| `fire_1` (burning shell holes, loop) | fire.wav, 6.0–14.5 s | https://opengameart.org/content/fireplace-sound-loop | PagDev | CC0 |
| `flare_up_1`, `flare_up_2` (flare launch) | 25-CC0-bang-sfx.zip: fw_01.ogg, fw_06.ogg | https://opengameart.org/content/25-cc0-bang-firework-sfx | rubberduck | CC0 |
| `flare_burn_1` (flare fizz, loop) | woven from short snippets of fw_02.ogg, fw_03.ogg (rubberduck, above) and ignition.flac | https://opengameart.org/content/flare-ignition | qubodup (ignition.flac) | CC0 |
| `land_1`..`3` (player landing; layered with mud and kit rattle, below) | Jump 1.wav, Jump 2.wav, Jump 3.wav | https://opengameart.org/content/jump-landing | Macro (sfx by Dan Knoflicek) | CC0 |
| `land_4` | jumpland.wav | https://opengameart.org/content/jump-landing-sound | qubodup | CC0 |
| kit rattle in `land_1`..`4` | equipmentclicks.wav (0.0, 1.0, 1.92, 3.68 s) | https://opengameart.org/content/equipment-clicks-ii | LFA | CC0 |
| `bodyfall_1`..`4` (bodies hitting the mud; pitched down, layered with mud_05/06/09/10 from rubberduck's 25 CC0 mud SFX) | thwack-04, 06, 08, 01 | https://opengameart.org/content/thwack-sounds | AntumDeluge | CC0 |

## Characters (Characters chat)
Photo-scanned surface detail baked into the uniform, webbing and boot textures at build time (build inputs in
`tools/forge/cc0/`, resized to 1024 px; not shipped as separate files).

| File | Source | Author | Licence |
|---|---|---|---|
| `wool_caban_diff.jpg`, `wool_caban_nor_gl.jpg` (tunic / trousers wool) | https://polyhaven.com/a/caban | colormass (photography), Rico Cilliers (processing) | CC0 |
| `webbing_rough_linen_diff.jpg`, `webbing_rough_linen_nor_gl.jpg` (cotton webbing) | https://polyhaven.com/a/rough_linen | colormass (photography), Rico Cilliers (processing) | CC0 |
| `leather_brown_diff.jpg`, `leather_brown_nor_gl.jpg` (boots, leather kit) | https://polyhaven.com/a/brown_leather | Rob Tuytel | CC0 |

Tunic details, webbing, pouches, haversack, rank chevrons, puttees, zombie skin, wounds and lividity are painted
by code (`tools/forge/kit.py`, `tools/forge/trench.py`): original.

## Blighthold textures (Step 24)
Built by `tools/blight/textures.mjs` from 2k sources (resized, ORM-packed, KTX2 + WebP); list in `tools/blight/texture-sources.json`.

| Files | Source | Author | Licence |
|---|---|---|---|
| `public/blight/textures/*/mud_*` | https://polyhaven.com/a/brown_mud_02 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/stone_*` | https://polyhaven.com/a/castle_wall_varriation | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/wood_*` | https://polyhaven.com/a/brown_planks_04 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/thatch_*` (Thornwick roofs, Realism stage 2) | https://polyhaven.com/a/thatch_roof_angled | Rob Tuytel, Dimitrios Savva / Poly Haven | CC0 |
| `public/blight/textures/*/plaster_*` (Thornwick house walls, Realism stage 2) | https://polyhaven.com/a/white_plaster_rough_02 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/timber_*` (Thornwick timber frames, posts, Realism stage 2) | https://polyhaven.com/a/rough_wood | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/cobble_*` (Thornwick village square, Realism stage 2) | https://polyhaven.com/a/cobblestone_floor_05 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/snow_*` (Thornwick snow patches, Realism stage 2) | https://polyhaven.com/a/snow_03 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/bark_*` (Thornwick palisade logs, trees, Realism stage 2) | https://polyhaven.com/a/bark_brown_02 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/textures/*/leafmud_*` (Thornwick fields: leaf-strewn mud blended into the ground, Realism stage 3) | https://polyhaven.com/a/brown_mud_leaves_01 | Rob Tuytel / Poly Haven | CC0 |
| `public/blight/basis/basis_transcoder.*` | three.js (examples/jsm/libs/basis), Binomial Basis Universal | Binomial LLC | Apache-2.0 |

## Genre plan (claude/genre)
Holdfast (`?mode=holdfast`) adds no downloaded art or sound files:

| What | Source | Licence |
|---|---|---|
| `public/eras/modern/models/*` (the 15 modern people and dead: bodies, faces, hair, everyday clothes and shoes) | Built with Fogline's Character Forge (`tools/forge/`, recipes in `recipes/genre/modern/`) from MakeHuman's body, targets, skins, hair and clothes (the MakeHuman project and the MPFB add-on, via the character-forge repo's `assets/makehuman`) | CC0 |
| Their animations (`public/models/animations.glb`, shared with Fogline) | Quaternius Universal Animation Library | CC0 |
| Modern clothes colours, police vests, grime and the dead's wounds | painted by code (`tools/genre/forge_shim/sitecustomize.py`, `tools/forge/trench.py`) | original |
| Holdfast's sounds and music layers | Fogline's code-made sounds (`src/engine/sfx.ts`); no recordings are downloaded in Holdfast | original |
| Ridgeway's buildings, walls, crowd cards and effects | made by code (`src/eras/modern/`) | original |

## WW2 rifleman (the player's body, Dec 14)

| What | Source | Licence |
|---|---|---|
| `public/models/ww2_rifleman.glb` (the player's third-person body: body, face and 8 expressions, M1941 jacket, webbing, M1 helmet, M1 Garand, 14 clips, LOD1/LOD2) | Made in GameCharacterStudio (`04_Exports/ww2_rifleman/ww2_rifleman.web.glb`): base human, skeleton, skin, eyes, brows, lashes, teeth and hair from MPFB2 / MakeHuman system assets; uniform, gear, rifle, textures and hand-keyed clips made for the project | MPFB2/MakeHuman assets CC0 1.0 (the GPL add-on code is not shipped) |
| Its locomotion and jump clips (Idle, Walk, Run_Sprint, Jump, Crouch) | Quaternius Universal Animation Library (UAL1), retargeted | CC0 1.0 |

## WW2 zombies (the shamblers in the WW1 modes, Dec 14)

| What | Source | Licence |
|---|---|---|
| `public/models/zombie_ww_a / _b / _c` (`.glb`, `.lod.glb`, `.far.glb`, `.json`: three dead infantrymen, 8 clips) | Made in GameCharacterStudio (`04_Exports/zombie_soldier/web`) on the WW2 rifleman's base: body, skin and hair from MPFB2 / MakeHuman system assets; uniform, helmet, boots, textures and hand-keyed clips made for the project. Merged, simplified and re-packed for Fogline by `tools/ww-zombies/import.mjs` | MPFB2/MakeHuman assets CC0 1.0 (the GPL add-on code is not shipped) |
| Their idle, shamble, run, attack, hit and death clips | Quaternius Universal Animation Library 1 and 2, retargeted (some edited) | CC0 1.0 |

## Map pass 2 (Dec 15)
`public/eras/modern/scans/fl_pass2.glb` (tools/terrain/kit2.py): barbed-wire coils, screw pickets, stakes, sandbag slumps and trench braces modelled in Blender. Textures are downscaled (256 px) copies of existing Poly Haven CC0 sets (hessian_230, dark_wooden_planks, bark_brown_02). No new downloads.

## Massive Swarm squad orders

The six original squad orders in `public/audio/order_*.mp3` use synthetic speech generated offline with Piper (en_US-ryan-medium) with pitch and timing shaped in Praat via Parselmouth, then processed with FFmpeg. Only the rendered audio is bundled.

# Fogline v1 — Handoff

Phone-first WW1 trench zombie defence (Vite + TypeScript + Three.js 0.170), built from the Elemental
Bastions engine and the Character Forge kit. **Elemental Bastions is never modified** — Fogline only copies from it.

## How to run
```bash
npm install
npm run dev        # http://localhost:47330 (phone on same Wi-Fi: http://<computer-ip>:47330)
npm run check      # type-check
npm test           # node tests
npm run build      # static site in dist/ (upload dist/ to any host)
npm run package    # builds and zips dist/ into fogline-web.zip for itch.io / CrazyGames
```
Screenshots for checking: `npm run build && npx vite preview --port 47330` then `node tools/shots/shot.cjs <name> [phone] [js]`.

## Status
- **Stage 0 — DONE.** `reference/STYLE_GUIDE.md`.
- **Stage 1 — DONE.** Engine extracted to `src/engine/` (see `src/engine/README.md`). Test field: walk, sprint, crouch, jump, step onto a 0.5 m ledge, blocked by a 1.4 m wall, phone stick + buttons, pause/settings menu.

- **Stage 2 — DONE.** 6 soldiers + 5 zombies (`recipes/*.json` -> `python3 tools/forge/forge.py recipes/*.json`
  -> `public/models/`). Test screen: open the game with `?lineup` (drag to turn; buttons: Walk/shamble, Run,
  Rifle ready, Detail high/low/far, Gore test).

- **Stage 3 — DONE.** The trench line (`src/game/map.ts`) and the weather (`src/game/atmosphere.ts`). You start on
  the fire step at the middle of a 120 m trench, looking over the sandbags into no-man's-land.

- **Stage 4 — DONE.** Guns and shooting. Rifle (10 rounds, work the bolt after each shot, reloads with 5-round
  clips), revolver (6 rounds, breaks open to reload), light machine gun built and ready (unlocked by waves in
  Stage 6). Aim down the sights, recoil, muzzle flash + light + smoke, ejected cases, hit markers (white hit,
  red kill, big red headshot) with sounds. Six test zombies shamble in from the fog to shoot at.

- **Stage 5 — DONE.** Gore. Each arm and leg has its own health; shoot it enough and it comes off (flies,
  tumbles, lands; blood pumps from the stump). Lost arm: reaches with the other one. Lost leg (or both): falls
  and crawls on its arms. Rifle head shot pops the head. Blood mist on every hit, blood splats on the ground,
  a pool under each body. Bodies lie 12 s then sink into the mud. Settings → Gore: Full / Reduced (less blood,
  no flying limbs) / Off (no blood, nothing comes off).

- **Stage 6 — DONE.** Waves (`src/game/waves.ts`). Zombies come out of the fog spread along the line, weave and
  keep apart, get slowed and tangled at the 3 wire belts (crawlers slip under), climb over the sandbags onto the
  fire step, then go for the nearest defender and swing at them. Wave n = 5 + 3n zombies; crawlers from wave 2,
  runners from wave 3, every 5th wave is a big push with tanks (wave 5 also hands you the machine gun). 14 s
  break between waves, ammo topped up, the fog gets thicker. Player health 100, comes back slowly after 5 s
  out of reach; red screen edge when hurt; "Overrun" game-over panel with your stats.

- **Stage 7 — DONE.** 24 soldiers along the fire step (`src/game/squad.ts`), the 6 Stage 2 soldiers repeated
  with names. Each picks a zombie within ~38 m in front of them (ones in the trench and tanks first), swings
  their aim onto it (each man a different skill), fires every 5–10 s with a miss chance that grows with distance,
  reloads after 10 rounds, and can be killed by zombies that get in. Call-outs at the bottom-left ("Okafor:
  They're on the wire!", "Man down!", "Big one coming!"). Two dead men are replaced after each wave.
- Cheaper far away: soldiers over 30 m think every 0.4 s instead of 0.15 s and animate every 3rd frame.

- **Stage 8 — DONE.** Sound (`src/engine/sfx.ts` + `src/game/soundscape.ts`). All made by code (sound sites were
  blocked from this machine): guns, bolts, hits, 3D zombie voices (groan, runner screech, tank roar, crawler
  gurgle), wind + rain beds, far shelling (near ones shake the view), footsteps, a dark music drone that swells in
  waves. Settings has Master / Effects / Voices / Music / Ambience sliders. Sounds are generated a few per frame
  after the first tap so phones don't stutter.

- **Stage 9 — DONE. Fogline v1.** Title screen over a slow camera pan (Play / How to play / Settings / Credits,
  best score). On top during play: ammo + gun name, health bar, wave number + zombies left, break countdown,
  hit markers, red edge when hurt, wave banners, call-outs. Game over shows waves held, time, men standing,
  kills, headshots and accuracy, and saves your best. Phones: Play goes full screen and asks for landscape; a
  "turn your phone" note shows in portrait. Switching away from the tab pauses the game and the sound.
  Speed pass: the 24 soldiers' rifles are drawn in one go, faraway people use simpler models (no faces/hair,
  no shadows), sandbags no longer cast shadows. Phone view went from ~800k to ~300–450k triangles and
  ~130–240 draw calls.

### Publishing (Jarvis)
- Netlify: build command `npm run build`, publish folder `dist`.
- itch.io: `npm run package`, upload `fogline-web.zip` as an HTML game, tick "mobile friendly", landscape,
  viewport 1280x720 (or "click to launch in fullscreen").
- CrazyGames: same zip. Paths are relative (`base: './'`), so it works in a sub-folder or iframe.
- Checked on a test page (the game in a sub-folder inside another page's frame, as itch.io and CrazyGames show
  it): it loads with no missing files and no errors, and Play is ready in about 5 s on a fast line. It still runs
  when the browser blocks saving inside the frame (Safari can do this); it then just forgets your best score and
  settings. If mouse capture is refused, there is no error.
- Zip: about 17 MB, 227 files (itch.io allows 1000 files and 500 MB; CrazyGames is well within its limits).
  First load before Play is about 12 MB of models and textures, plus 2 MB of sound.
- itch.io frame: tick "Fullscreen button" and "Mobile friendly". 960x540 also works.
- CrazyGames wants its own SDK for ads, loading events and "game is playing" signals before full release. It is
  not added yet: that is a business choice for Tim (ads on or off). The game runs on their site without it.

- **Wave report (main chat):** in each break, after the "Wave N held" banner, a small card shows your kills (and
  head shots) that wave, how many the whole line put down, men lost, and how many come next, with a warning when
  something new arrives (crawlers on wave 2, runners on wave 3, tanks every 5th). It fades after 9 s and goes when
  the next wave starts. Code: `waveReport()` in `game.ts`, `hud.report()` in `hud.ts`, `.report` in `style.css`.

- **Mounted machine guns (main chat, checklist 4.2.3):** two heavy water-cooled guns on tripods sit on the parapet
  either side of where you start (x = -8.8 and 8.8, between the riflemen). Walk up to one: "E  man the machine gun"
  shows (phones: an MG button appears; controllers: LB). Manning it puts the view behind the sights; it swings 50°
  each way, 9° up, 14° down. It never reloads but heats up: about 9 s of non-stop fire overheats it, the barrel
  steams, and it won't fire until it cools to a third. E / LEAVE / jump steps off. Code: `src/game/emplacement.ts`
  (model, heat, camera), `mount()` / `dismount()` / `mgPrompt()` in `game.ts`, `fireMounted()` in `combat.ts`, a
  `use` control in `input.ts`, the heat bar in `hud.ts`. The Characters chat's `third.setMounted()` hides your
  soldier while you're behind the gun. Sound (Sound chat): `sound.hmg()` per round, `hmgHeat()` steam hiss, `hmgJam()` when it seizes.
- Game over now also shows limbs shot off.
- Phone speed check (checklist 9.4) after today's additions (new gore, faces, helmets, mounted guns): phone
  landscape view, medium quality: 418–445k triangles and 235–264 draw calls looking out or along the trench,
  the same as before them. Game code per frame stays ~8–13 ms on the slow test machine, including a headshot
  volley and firing a mounted gun non-stop. No errors. A real phone is still the final judge (Settings > Low if it
  stutters).
  After the barbed wire, pick-ups and merging (same check): 451–478k triangles, 235–264 draw calls.
  After the new guns, impacts and the idle-pool fix, with the squad carrying a light rifle model (`buildGun('rifle',
  { lite: true })`, 248 triangles instead of ~1,850): 423–455k triangles, 230–259 draw calls.

### Things Tim can change easily
- Wave size and break: `src/game/waves.ts` (`6 + 4 * n`, 14 s break; zombies appear 70–85 m out).
- Mounted guns: `MG_TUNE` at the top of `src/game/emplacement.ts` (where they stand, arc, how fast they heat and
  cool); damage and rate in `HMG` just below it.
- Squad size and aim: `src/game/squad.ts` (`load(24)`, range 38 m) and the `SQUAD` table at its top (fire every
  6–11 s, hit chance, head-shot share, body damage). Balance check (Dec 10, simulated games): a player who never
  fires is overrun at wave 4–5; a steady shot (60% hits, a third of them heads) holds 10+ waves.
- Gun ammo / damage / reload: the `GUNS` table at the top of `src/game/guns.ts`.
- Fog thickness: `src/game/game.ts` (`0.013 + gloom * 0.01`).

### Known limits / next ideas
- All sounds and most textures are made by code because polyhaven.com, kenney.nl, opengameart.org and
  freesound.org were blocked from the build machine. If those sites are allowed later, real CC0 recordings and
  mud/wood photos would lift the realism (add each one to CREDITS.md).
- Headless test machine runs ~20 fps, so real phone fps still needs checking on a real phone (the Settings
  graphics option Low turns off shadows and lowers the screen resolution if an older phone struggles).

### Waves (Stage 6)
- Pooled zombies (13 made at the start, more added quietly as needed, never more than ~34); at most 14/18/24
  alive at once on Low/Medium/High. Far zombies (>45 m) animate every 3rd frame; only zombies within 25 m cast
  shadows; detail levels switch at 14 m and 40 m.
- Damage per swing: shambler 12, runner 9 (faster), crawler 8, tank 30.

### Gore (Stage 5)
- `src/game/gore.ts`: pooled flying limb pieces (5 kinds x 6, oldest reused), ground splats (80, oldest
  replaced), stump gushes. `src/game/zombie.ts`: limb health (arm 60, leg 65; tanks much more), damage rules
  (limb hits cost the body only 45%), crawling (the model tips forward inside its upright root).
- Death is the shared Death01 clip (no physics ragdoll: cheaper on phones and looks steady); crawlers just stop.

### Guns (Stage 4)
- `src/game/guns.ts` numbers + models (made in code, generic period designs). `src/game/viewmodel.ts` the arms,
  the gun's moves (bolt, reloads, swap, sprint, sway, bob) and its own little scene drawn over the world so the
  gun never pokes into walls. `src/game/combat.ts` turns a shot into a bullet: an instant ray from the screen
  centre tested against each zombie's 11 body-part capsules, the walls/sandbags, and the ground.
- Head = instant kill. Rifle body shot 110 / limb 70 vs 150 health (gore and per-limb health come in Stage 5).
- Aim assist (Settings, on by default, phones + controllers only): look slows a little over a zombie; pressing
  AIM pulls the sights most of the way onto a zombie within ~8°.
- Sounds are made by code for now (`src/engine/sfx.ts`): shots with echo, bolt clicks, clip, cases, hit ticks.
  Real CC0 recordings can replace them later (put files in `public/sounds/`).
- Phone: FIRE (hold; drag on it to look), AIM toggle, R reload, ⇄ swap. Desktop: left click fire, right click
  aim, R reload, Q swap.

### The map (Stage 3)
- Trench ~1.75 m deep along x (-60..60): plank walls with uprights, fire step (stand on it to see over the
  sandbags; crouch to hide), duckboards over standing water, 4 ladders (walk into them to climb out the back),
  3 dugout doors, ammo crates, lanterns every 9 m, sandbag parapet (front) and parados (back).
- Behind: supply area with crate stacks, ridge tents, sandbag piles. In front: churned mud, ~150 shell craters
  (some with water), 34 dead trees, 3 lines of barbed wire with gaps, fading into fog by ~90 m.
- Weather: dusk sky matched to the fog, drifting fog banks in no-man's-land, rain (Settings → Rain), lantern
  glow, flares going up every 18–43 s and lighting the field.
- Speed: walls/props merged into a few meshes; sandbags drawn in 20 m instanced chunks so off-screen ones are
  skipped. ~150–215k triangles in view, ~30 draw calls. Graphics Low/Medium/High also thins fog sprites and rain.
- Textures (planks, burlap, mud, bark) are generated by `tools/textures.py` (Poly Haven was blocked from this
  machine). Allowing `polyhaven.com` later would let us swap in photo-scanned CC0 textures.

### How characters are made (Stage 2)
- `tools/forge/` is a trimmed copy of Character Forge's builder (MakeHuman path only). It reads the big
  MakeHuman asset folder from Character Forge (not copied: ~800 MB) — set `FORGE_ASSETS=/path/to/character-forge/assets`
  or keep `character-forge` next to `fogline`.
- `tools/forge/trench.py` is new: repaints the clothes as wool uniform (folds from the garment's AO map, prints
  removed), puttees, mud, grime, stubble; zombies get grey-green dead skin, sunken eyes, milky eyes, wounds, blood,
  torn holes (skin shows only through the holes).
- Each character has 3 detail levels: full (~1 MB), `.lod.glb` (25% triangles, ~0.3 MB), `.far.glb` (8%, ~0.15 MB).
- Helmet / cap / scarf are made in code (`src/game/gear.ts`) and fixed to the head / neck bones.
- Gore groundwork (`src/game/limbs.ts`): 11 body parts on the one skeleton (head, torso, pelvis, upper arm,
  forearm, thigh, shin each side) with hit capsules; a limb comes off by shrinking its bone into the joint and
  showing a hidden stump cap (torn flesh + bone end). Chosen over separate meshes: no extra draw calls until a
  limb is actually lost, and it works on all three detail levels.
- Zombie poses are made in code on top of the shared clips (`src/game/poses.ts`): shamble (reaching arms, hunch,
  lolling head), crawl, and the soldier's rifle-ready stance.
- Known: the shared idle clip is a fighting stance (wide legs, fists); the soldiers will use the rifle pose in play.
  Instanced drawing for far zombies is planned in Stage 6 (the far LOD is already ~8% of the triangles).

## Stage 1 system inventory (Elemental Bastions)
| System | EB file(s) | Reusable? | In Fogline |
|---|---|---|---|
| Renderer setup, tone mapping, shadows, pixel ratio | game.ts, perf.ts | partly | `stage.ts` (new), `perf.ts` (copied) |
| Lighting, sky, fog | sky.ts, atmosphere.ts, backdrop.ts | partly | `sky.ts` (+trench preset), sky dome in `stage.ts` |
| Terrain / map building | terrain.ts, nature.ts, map-defs.ts, world.ts | partly (samurai maps) | new trench map in Stage 3 |
| Character loading (GLB, skeleton, mixer, LOD) | captain.ts, forge runtime character.ts | yes | `character.ts` |
| Movement | move.ts | yes | `move.ts` unchanged + `fps.ts` |
| Input (keys/mouse/touch/pad) | input.ts, gamepad.ts, touch-gesture.ts | partly | `input.ts` (rebuilt), `gamepad.ts` |
| Camera | camera.ts, feel.ts | partly (third-person) | `fps.ts` first-person camera |
| Audio | audio.ts, mix.ts, mixer.ts | partly | `mix.ts`/`mixer.ts` copied, `audio.ts` new |
| Settings / pause / quality presets | settings.ts, flow.ts, perf.ts | partly | `settings.ts`, `menu.ts`, `perf.ts` |
| Bot AI basics | brain.ts, sim.ts, squad.ts, bot-skill.ts | ideas only (samurai rules) | `steer.ts` |
| Elements, bending, combos, cores, bases, Conquest, towers, classes, storm, legion | many | no | not copied |

## Three chats working at once (after v1)
Each chat owns its own files and only writes there. Shared files (`CREDITS.md`, `HANDOFF.md`) are edited only in
that chat's own section below. Small commits; before every push: `git pull --rebase origin main`, then
`npm run check && npm test && npm run build`, then `git push origin main`.

| Chat | Owns (may edit) | Must not edit |
|---|---|---|
| Main | `src/game/map.ts`, `atmosphere.ts`, `game.ts`, `waves.ts`, `hud.ts`, `combat.ts`, `gear.ts`, `src/engine/sky.ts`, `stage.ts`, `perf.ts` and the rest of `src/engine/` not listed below, `public/textures/` | sound + character files |
| Sound | `src/engine/sfx.ts`, `src/engine/audio.ts`, `src/game/soundscape.ts`, `public/audio/`, `src/game/gore.ts`, `src/game/limbs.ts`, new `src/game/pickups.ts`, the barbed-wire section of `map.ts` | everything else |
| Characters | `recipes/`, `tools/forge/`, `public/models/`, `src/engine/character.ts`, `src/engine/fps.ts`, `src/game/viewmodel.ts`, `src/game/guns.ts` (gun models and numbers, from today), `src/game/poses.ts`, and new third-person / animator / camera files | everything else |

Direction change (Tim, via the Characters chat): third-person over-the-shoulder view, with characters and movement
taken from Elemental Bastions (copied, never edited). The Main chat matches the map and lighting to the reference
video: night, dark green-black, violent warm firelight, pale zombies in the gloom.

If a chat needs a change in a file it doesn't own (for example a new sound trigger in `game.ts`), it keeps that
change to a line or two, says so in its commit message, and notes it in its section below.

### Main chat notes
- Trench walls, mud and dead trees now use real Poly Haven photo textures (`public/textures/ph_*`, about 0.8 MB
  total). Sandbags keep the code-made burlap (Poly Haven has no sacking).
- Sandbags: rounder, flat-bottomed, one tied end, darker damp undersides. Bags more than ~24 m away swap to
  plain 12-triangle boxes automatically (`THREE.LOD` per 20 m chunk), so the view got lighter, not heavier.
- Night (reference-video lighting): the `fogline` sky preset in `src/engine/sky.ts` is now a moonlit night; the moon
  sits behind the trench so whatever walks out of the dark has a pale lit face. Dark green-grey fog (density
  0.013, thickening each wave). `src/game/fires.ts`: 7 burning shell holes in no-man's-land (flames, embers,
  smoke; the 3 big ones throw flickering orange light), plus real light from the 2 lanterns nearest you. Low
  quality turns the fire lights off. To make the night brighter or darker: `sunIntensity` / `hemiIntensity` /
  `exposure` in the `fogline` preset.
- Flares: one goes up as each wave starts, then every 8–15 s while the wave lasts (22–42 s in breaks), so the
  field is lit now and then and you can pick out targets in the dark (`busy` in `atmosphere.ts`).
- Keep for the Sound chat: `Fires.spots`, `Atmosphere.onFlare` and `flareLight` drive the fire crackle and flare
  pop/fizz (the fizz is scaled for `FLARE_POWER` around 420).
- Loading: the title screen's Play button reads "Getting the line ready… N%" and only works once your soldier, the
  zombies and the squad have loaded (`loads` in `game.ts`). Progress is megabytes downloaded against the last full
  load on that device (first visit: ~19 MB). On a phone-speed connection (8 Mbit/s) that is about 24 s; the models
  (18 MB) are most of it.
- Game over: the banner and call-outs clear first; shows your kills and the whole line's kills, and a "New best" or
  "Your best" line.

- Skin anatomy (`tools/forge/anatomy.py`, Tim 11 Dec: "every body part, from the fingers to the back of the neck").
  It paints fine detail into each character's baked skin texture, plus a height map that goes into the skin
  normal map, so creases are cut in and veins and tendons stand up. Every part is found from the skeleton's skin
  weights, so it lands right on any body. Steps: 1 fingers: nail plate, half-moon, cuticle, side folds, white
  free edge, dirt packed under the nails, joint creases on both sides. 2 hands: tendons and veins on the back,
  chapped red knuckles with cracks and scabs, palm lines, calluses, grime in every crease. 3 wrists: bracelet
  creases, inner-wrist veins, forearm hair. 4 neck: Adam's apple, the neck muscles, neck rings and nape folds,
  clipped nape hair, dirt behind the ears, razor rash under the jaw, a dirt tide line and chafe at the collar.
  Zombies get the graphic version: nails torn off to the raw bed or black and split, split fingertips down to
  bone, knuckles flayed open, black-violet veins, slipping skin, a torn inner wrist, a swollen jugular, and a
  bite torn out of the side of the neck (bruised halo, tooth marks, fat, muscle fibres, windpipe rings, a black
  hole, blood run down to the collar). Hooks: one flagged call at the end of `trench.skin()`, and 2 flagged
  lines in `mh_body.skin_detail_normal` (reads `im.info['anat_relief']`). Rebuild: `python3 tools/forge/forge.py
  recipes/*.json` (about 4 minutes for all 11). The models stay the same size, triangle count and bones.
- Settings > View: Over the shoulder / First person (`settings.view`, saved). Switches live; on a mounted gun the
  switch waits until you leave it. `?fp` in the address still starts in first person.
- Over the top: two ladders up the front wall (`T.over` = x -21 and 24 in `map.ts`), through a gap in the parapet,
  lined up with the Sound chat's wire lanes and duckboard tracks. Walk into one from the fire step and push forward;
  walk back toward the trench to drop back in. Zombies within 35 m of a defender who is out in no-man's-land go
  straight for them and attack in the open (`waves.ts`). One flagged line in `fps.ts`: step off a ladder at
  top - 0.06 (ladderAt let go at top - 0.05, so at 60 fps you could hang at the top).
- Bigger map (Tim, 11 Dec): the trench is 200 m long (`T.x0/x1` = -100 / 100) with 6 back ladders, 5 dugouts and
  4 over-the-top ladders (`T.over` = -62, -21, 24, 66). No-man's-land runs to the German line at `T.german` = -150: a
  zig-zag sandbag parapet with shelled gaps, a picket line in front and 6 dim lamps (seen in flare light; you can
  walk out to it, the bags block). Craters (90 more), dead trees, fog banks and the supply area are spread over the
  wider field. Fog density 0.011 (was 0.013), still thickening each wave. Spawns stay 70–85 m out, so the pace is
  the same. Cost kept flat: the ground is two meshes (1 m grid near, 3 m past 90 m, tucked 4 cm under at the seam),
  and the duckboard slats are 25 m LOD chunks that drop out past 32 m. Phone check: front view 490k triangles
  (same as before), looking along the trench +11k.

### Sound chat notes
- **How recordings work:** `src/engine/sfx.ts` `RECORDED` lists each recorded sound and how many variants it has
  (`public/audio/<name>_<n>.mp3`, mono MP3). `audio.ts` starts all downloads after the first tap and decodes one
  sound at a time; each recording replaces the code-made sound of the same name as it arrives. A sound with a
  recording on the way waits up to 4 s before its code-made stand-in is made; a file that fails keeps the
  code-made one. `<name>_far` is used automatically for 3D sounds more than 12 m away (squad rifles). `gain` in
  `RECORDED` trims a recording's volume. Sliders unchanged (same mixer groups).
- freesound.org refuses this build machine (403 on search and sound pages), so everything so far is from
  opengameart.org (CC0 filter, licence checked on each page).
- **Step 1 done:** real rifle (Springfield 1917, Mosin-Nagant, Arisaka), revolver (.38) and machine-gun shots,
  distant squad rifles, bolt / clip / hammer / revolver clicks. ~0.37 MB.
- **Step 2 done:** real zombie voices: groans (shamblers, 9), screeches (runners, 7), roars (tanks, 4, pitched
  down), gurgles (crawlers, 6). New, all from `soundscape.ts` with no changes elsewhere: a death cry (`zdie`) when
  a zombie dies, an attack snarl (`zattack`, tanks roar) when one starts a swing, a pain grunt (`zpain`, 60% of
  hits, at most every 0.2 s) when one is shot. ~0.35 MB.
- **Step 3 done:** recorded wind (Storm Arwen) and rain loops, 5 distant shell blasts. Fixed in `soundscape.ts`:
  about half the far shelling was placed past the 160 m cut-off and never played (now 70-145 m away); the
  wind bed could stay silent for the whole game if it wasn't ready at the first frame (beds now start when
  ready and cross-fade to the recording when it arrives); beds stay quiet after game over. ~0.37 MB.
- **Step 4 done:** bullet hits: wet splats on zombies (`flesh`), mud thuds (`thud`: ground, trench floor,
  sandbags, tents), wood knocks/cracks (`thud_wood`, new: plank walls, posts, crates, dugout frames, trees).
  **One line changed in `src/game/combat.ts`** (Main chat's file): the world-hit sound picks `thud` or `thud_wood`
  from the surface name.
- **Step 5 done:** footsteps are squelches recorded in real mud (8 variants, a little quieter than before).
- **Total audio: ~1.3 MB** (107 files, all mono MP3), under the 3 MB budget. Still code-made: hit-marker ticks,
  brass cases, music drone.
- **Round 2, step 1:** footsteps follow the surface: wooden `step_wood` on the fire step and duckboards, mud
  `step` on the trench-floor water strip and outside. `soundscape.ts` reads `T` / `inTrench` from `map.ts`
  (import only, map.ts unchanged).
- **Round 2, step 2:** the rest of the front: every 5-15 s (faster in a wave) a few far rifle shots or a 5-12
  round machine-gun burst 110-150 m away to the front/sides (`soundscape.ts`, Ambience slider). Uses
  `rifle_far` and new `mg_far` (picked automatically by distance).
- **Round 2, step 3:** barbed wire rattles when a zombie snags on it (`wire`: zombies still advancing with
  `slow` between 0 and 1; each rattles every 0.5-1.1 s, at most 4 a second overall); recorded brass cases
  (`shell`).
- **Round 3, step 1 (music):** recorded dark string-pad loop ("Lost in a bad place", congusbongus, CC0), 90 s,
  0.44 MB, downloads last; the heavy code-made drone waits up to 15 s for it (`wait` in `RECORDED`) and is only
  made if the file fails or is slow; 3 s cross-fade if the drone was already playing. Same Music slider and
  wave swell. Still code-made: hit-marker ticks. Total audio now ~1.8 MB (126 files).
- **Round 3, step 2 (boxed-in shots):** `audio.enclosed` (0..1, set by `soundscape.ts`: in the trench with
  the head below the parapet, e.g. crouched on the fire step or down on the duckboards) gives the player's
  own shots (flat sounds with a reverb send) a tight slap off the trench walls (a short code-made
  reflection pattern in `audio.ts`) and less of the open-air tail. Standing up to look over: open again.
- **Round 3, step 3 (level audit):** every recording re-cut so its loudest 100 ms matches the old code-made
  level (soft limiter on the very peaks, <1.4% of samples touched); variants of one sound now within ~1 dB
  (wood hits were 11 dB apart, screeches 8); gunshots +3 to +6 dB (were quieter than the code-made ones);
  silence trimmed off the start of zombie voices so cries/snarls land on time. Footsteps lost their 0.8 trim.
  Deliberately quieter: machine gun (fires 9/s) and brass cases. Total audio ~1.8 MB (126 files).
- **Round 4, step 1 (phone safety):** `audio.ts` keeps a list of playing sounds: at most 24 at once
  (`MAX_VOICES`) and a per-sound limit (`PER_SOUND`, e.g. 6 groans, 4 rifles; the oldest copy is replaced).
  When full, the quietest (distance, volume, how far through it is) is faded out in 40 ms, or the new one is
  skipped if it would be quietest. The player's own (flat) sounds always win; loops are never cut. 3D sounds
  too quiet to hear are not started; those over 25 m use cheap equal-power panning instead of HRTF.
  `audio.voiceCount` shows how many are playing.
- **Round 4, step 2 (distance and cover):** 3D sounds lose treble with distance (low-pass 20 kHz x e^(-d/60),
  not below 900 Hz; no filter node when it would be above 15 kHz). `audio.occlusion` (set by `soundscape.ts`:
  sounds outside the trench while the player is boxed in) lowers that cut-off by up to 75% and the volume by
  up to 30%: zombies and shells in no-man's-land sound dull from down in the trench, squad mates don't.
- **Round 4, step 3 (squad voices):** each call-out comes with a shout (`shout`, 10 yells from 4 men) from the
  soldier who says it; a soldier grunts when hit (`shurt`, 70%, at most every 0.4 s) and cries out when he
  falls (`sdie`). Recordings only, no code-made stand-in (it would sound like a zombie). **Two lines changed in
  `src/game/game.ts`** (Main chat's file): `onCallout` also calls `this.sound.shout(c.who)`, and
  `this.sound.men = this.squad.men` (the soundscape watches their `alive` / `hp`). Total audio ~1.9 MB (148 files).
- **Upright or sideways (done by the Sound chat at Tim's request, outside sound):** no more "Turn your phone
  sideways" screen or landscape lock. Upright, `src/engine/orient.ts` `fitFov(fov, aspect)` widens the camera
  (game.ts wraps the FOV passed to `applyCamera`). **Third-person camera: pass your FOV through `fitFov` too.**
  Upright touch: lower-left quarter moves, rest looks (`input.ts`); upright layout in the portrait block at the
  end of `style.css`. The `.rotate` div in game.ts is now never shown and can be deleted by Main.
- **Screen effects (Sound chat, at Tim's request):** `src/engine/post.ts`. The world is drawn into a buffer
  exactly as it would be drawn to the screen, then: glow on fires / lanterns / muzzle flash, cold green-grey shadows
  (firelit areas keep their orange), slightly dark screen edges, light film grain. Tier low = off, medium = glow at
  quarter size, high = half size (+ MSAA on desktop). Numbers in `POST` (also `fogline.post.tune` in the console).
  `game.ts` wraps the two draw lines in `post.render(() => ...)`: **new things drawn each frame go inside that
  callback.**
- **Fires and flares have sound:** the 3 big burning shell holes crackle (3D loops, `fire`), a flare going up
  pops and whooshes (`flare_up`), and fizzes while it burns (`flare_burn`, volume follows the flare light). Hooks
  in Main's files: `fires.ts` `get spots()`, `atmosphere.ts` `onFlare` callback (called in `launchFlare`), and one
  line in `game.ts` connecting them. +90 KB.
- **Movement plan 2.4 + 2.8 (Sound chat, split agreed with the Characters chat):** `src/engine/landing.ts`
  (`JumpFeel`: take-off / airborne / soft dip or hard landing with stagger) and `src/engine/camfeel.ts`
  (`CamFeel`: camera trail, stride bob, landing dip, positional shake; `easeAim`). Pure functions, no scene;
  the Characters chat adds the calls in `third.ts`. Tuning in `JUMP` and `CAMFEEL`.
- **Hit reactions and death falls (Sound chat, agreed with Main + Characters):** `src/game/reactions.ts`
  (`HitReact`): spring bend away from the shot, knock-back, walk stall (`react.slow`), arm spin, leg buckle;
  deaths fall along the bullet (Death01 / Hit_Knockback backwards, turned up to 70 deg; face-down topple from
  behind). Squad men jolt when hit (`Soldier.hurt(dmg, from)`). Called last each frame, after gait/poses.
  Also fixed: pooled zombies kept their death clip mixed into the walk (`place()` now stops old clips).
- **Movement sounds:** landing thump + kit rattle when the player lands after 0.18 s+ in the air (louder and
  lower the longer the drop; planks add a wood knock), a scuff on take-off; bodies thud into the mud when a
  zombie or soldier falls, timed to the fall clip (`bodyfall`, 3D). All in `soundscape.ts`, no hooks. +27 KB.
- **Shotgun sounds (for the Characters chat's shotgun):** `shotgun` (real Winchester Model 12 pump gun, 3 takes),
  `pump_back` / `pump_fwd` (racking the slide), `shell_in` (one shell pushed into the tube), all recorded CC0.
  `shotshell` (empty paper hull), `cyl_click` (revolver cylinder) and `pan_click` (Lewis pan) are `ALIAS` entries
  in `audio.ts` (lower / quieter copies of `shell`, `hammer`, `clip`). Code-made stand-ins in `sfx.ts`. +100 KB.
- **Pick-ups are merged for phones:** each pick-up is at most 3 meshes (Lewis gun: box, drums, gun; ammo box:
  box, contents), and only the box casts a shadow. `bake()` in `pickups.ts` merges a group into one mesh; colour,
  roughness and metalness ride along as vertex data under one shared material. Lewis pick-up 26 -> 4 draw calls.
- **Bullet impacts on the world (`src/game/impacts.ts`, Sound chat):** holes that stay (pale splintered holes in
  timber, dark little craters in earth, the mud floor and sandbags; 96 kept, 40 on low, oldest reused), debris thrown out of the hole
  (wood splinters, clods, sand) that lands on the floor and lies 25 s, and sparks off iron (pickets, iron sheet)
  with a code-made `ping` and, about half the time, a `ricochet` whine. What a surface is made of comes from
  the map mesh name (`material()`, same soft list as combat.ts). Debris is rationed at 30 pieces/s (mounted guns, shotgun pellets); low tier 0.4x. 3 instanced meshes = 3 draw calls; update ~0.03 ms. Hook: 5 lines in
  `combat.ts` (import, field, constructor, `impacts.hit` in the world-hit branch, `impacts.update`). Tuning in `IMPACTS`.
- **Idle pools draw nothing:** gore drops/chunks/splats, impacts holes/debris/sparks and the smoke puffs set
  `mesh.count` to the highest instance in use each update (persistent marks: the highest slot used so far), so
  with nothing flying they cost 0 triangles (was ~23k).
- **Shotgun pick-up:** the trench shotgun lies along an open box of red cartridges by the right dugout
  (`T.dugouts[2] + 1.7`); TAKE racks the pump (`pump_back`/`pump_fwd`) and unlocks it, then the box gives ammo
  (`PICKUPS.box.shotgun` 12 shells, plus the others). `hint()` names the Lewis gun first, then the shotgun.
  Merged pick-ups now take a textured material's average colour (blued steel stays dark), 3 meshes.
- **Case clinks (third person):** `FX.land` in `gunfx.ts` (Characters' file, 2-line hook) is set by `soundscape.ts`:
  a case's first strike on the floor plays `shell` (brass) or `shotshell` (paper hull) where it lands.
- **Zombie foot drag / trip sounds (ready for the Characters chat's gait hooks):** `soundscape.zombieScuff(at, k)`
  (wet `drag` in mud, `scrape` on duckboards, recorded CC0) and `soundscape.zombieTrip(at, k)` (heavy step, drag,
  a body thud if hard, sometimes a grunt). Wired in the soundscape constructor to `GAITFX.onScuff` (once per 0.45 s per
  body) and `GAITFX.onTrip` (gait.ts, called from poses.ts zombieLife within 18 m). +25 KB.
- **No-man's-land detail (`src/game/field.ts`, Sound chat):** fallen men (some hung on the wire), rifles (some
  stuck in the mud as markers), helmets, shell cases and duds, grave crosses, splintered stumps, a ruined farm
  wall with rubble, a smashed limber, a burnt-out rhomboid tank in a shell hole, and two duckboard tracks out to
  the wire lanes. Merged per material: 7 meshes, ~43k triangles; tank, wall and limber block walking. Hook: one
  line in `map.ts` after the wire. Tuning and positions in `FIELD`.
- **Wire lanes and snagging (`wire.ts`):** each line has lanes cut at `WIRE.lanes` (x -21 and 24, zig-zagging
  1.2 m), where the duckboard tracks run. Anywhere else in a belt `WireSnag` slows you (to 22 % at the heart),
  rattles, and cuts you (3 hp about every second of pushing). Hooks: `fps.ts` `slow` multiplier (Characters'
  file, 2 lines) and 3 lines in `game.ts` (field, constructor, update after player.update).
- **Weathering (`field.ts` `weathered()`):** a world-space shader on the field props (no UVs needed): rust
  blooms and rain streaks, soot on things that burned, and wet caked mud up to a ragged line (each vertex carries
  `hag`, its height above the ground). Per material in `Weather` {mud m, rust, soot, grime}. The tank has rivets,
  slits, louvres, unditching rails and beam; the fallen men have greatcoats, webbing, pouches and grime. ~52k tris.
- **Shell flashes (`src/game/barrage.ts`, Sound chat):** the far shells in the soundscape flash in the fog first
  (core, orange bloom, cloud lit from below, red dying glow) and their boom and shake arrive distance / 343 s
  later. Drumfire flickers along the horizon (260-430 m) in bursts with quiet spells, now and then a faint rumble.
  One additive instanced mesh, 28 quads at most. Hook: `new Soundscape(audio, scene)` in game.ts.
  `sound.barrage.level` is 0..1+ while a close shell is lit (free for sky/fog). Tuning: `BARRAGE`.
- **Lit smoke (`effects.ts` Puffs):** puffs take the scene's lights (ambient, hemisphere, moon, every point
  light) per puff in the vertex shader and are tone-mapped like surfaces: orange by fires and lanterns, bright in
  the muzzle flash, dark in the dark. Point lights count from at least 1.2 m so a flash can't burn a puff white.
- **Field clutter (`field.ts`):** bent corrugated iron, slumped sandbag walls, planks, ammo boxes, stretchers
  (counts in `FIELD`). ~61k tris, still 7 meshes.
- **Shell geysers (`barrage.ts`):** shells nearer than `BARRAGE.geyser` (120 m; the soundscape now lands some at
  45 m) throw up a dark fountain of earth and leave an 11 s smoke column (own 90-puff `Puffs` pool, lit smoke).
- **Bigger map, phone cost (`field.ts`, `wire.ts`):** field props over x ±96, z -6..-140; tracks and wire lanes at
  all four front ladders (-62, -21, 24, 66, hardcoded in `FIELD.tracks` / `WIRE.lanes`). Wire built over x ±104 in
  42 m chunks (`built.chunks`, map.ts adds one mesh each). Field small props in 40 m tiles inside LODs (gone past
  `FIELD.far` 75 m), big pieces single with no shadow; map.ts calls `placeField(f, scene, add)`.
- **The fallen (`field.ts` + Characters' `corpses.ts`):** 16 lying + 4 hung on the wire, real models baked by
  `bakeCorpses()`; capsule stand-ins until it resolves (`FIELD.realDead`). Texture colours sampled into vertex
  colours so all share one weathered material: 1 draw call per 40 m tile, dropped past 90 m, ~70k tris.

### Characters chat notes
- **How to rebuild characters:** `FORGE_ASSETS=/path/to/character-forge/assets python3 tools/forge/forge.py recipes/*.json`
  (only numpy + Pillow needed). Check triangles with `node tools/forge/tricount.mjs` (fails if any model has
  more triangles than in v1: budget in `tools/forge/tri-budget.json`). Screenshots: run `npx vite --port 47331`,
  then `PORT=47331 ONLY=0 node tools/forge/lineup-shot.cjs <folder> <label>` (ONLY = which person for the close-ups).
- **Step 1 — WW1 British-style soldiers (done).** New `tools/forge/kit.py` paints the kit into the uniform texture
  (no extra triangles): tunic buttons, placket, breast pockets with pointed flaps, tunic skirt hem; 1908-style
  webbing (belt + brass buckle, 3+2 ammo pouches each side, braces crossing on the back, haversack on the back,
  entrenching tool carrier, water bottle on the right hip, bayonet on the left); rank chevrons (recipe
  `"rank": 1..3`); `"webbing": "web" | "leather" | "none"`. It also makes a relief map that is added to the
  garment's normal map so the kit looks raised. Puttees are now a spiral wrap; mud lower; stubble is fine
  whisker dots instead of blotches; all body-position painting is now smooth (no triangle-shaped patches).
- Soldiers now use the lighter collared shirt (`male_casualsuit03`) or plain sweater (`02`) as the tunic base,
  so every soldier has the same or fewer triangles than v1 (soldier 1 and 3: 40k -> 28k).
- Helmets / caps are still the ones made in `src/game/gear.ts` (main chat's file, not changed).
- **Step 2 — zombie variety (done).** All five are now dead British soldiers in the same painted WW1 kit, torn
  and with parts missing (recipe `"kit_loss"`), and each has its own look: shambler (thin) waxy grey-blue, starved;
  helmeted shambler grey-green, full kit with a lance-corporal stripe; runner fresh yellow-grey in his shirt sleeves
  (recipe `"shirt"` colour) with lots of fresh blood; crawler bald, rotted green-brown, most kit gone; tank (heavy)
  bloated purple-grey with heavy lividity in a greatcoat-like jacket. New zombie skin painter (`trench.zombie_skin`):
  lividity pooled low and on the back (`"livor"`), vein marbling, rot patches, slipped skin, bruised sunken eyes,
  dark dried lips with crusted blood streaks (no more red ring), ragged wounds and bullet holes placed in 3-D, filthy
  scalp. Zombie hair is thinned and patchy (`"hair_loss"`). Zombie skin is waxier (lower roughness, cold sheen).
  All five are under their v1 triangle counts (crawler and thin: ~40k / 38k -> ~30k / 26k).
- `src/engine/character.ts`: clothes' inside faces (seen through tears, collars, sleeves) are now shaded dark
  in the shader (one shared variant, no extra cost); before, they reflected the sky and showed as grey-white patches.
- **Step 3 — real cloth / leather detail (done).** `kit.detail()` tiles Poly Haven CC0 photo-scans at their real
  size into the baked textures: wool (caban) on the uniform, linen weave on the webbing, leather grain on boots and
  leather kit, both as colour detail and as bump (added to the normal map). Boots are now glossier leather
  (roughness 0.62) under the mud. Brace / belt shading fixed; braces run smoothly over the shoulders. No change to
  triangles; low / far files are a little smaller than v1, full-detail files +1.5% in total.
- **Fix — skin seen through zombie tears.** The skin kept under a tear is now marked (`under` in `mh_body.py`)
  and painted as a dark, bloodied cavity in the cloth's shadow (`trench.zombie_skin`). Before, it was lit like
  open skin and showed as a bright white patch (worst on the tank's chest and the runner's leg). Bare arms,
  hands and faces are not affected. No triangle change.
- Note from the main chat: `gear.ts` now pulls recipe scarf colours 55% toward khaki-olive wool, so a scarf comes
  out greener / lighter than its hex in the recipe. The helmet now has a chin strap (also in `gear.ts`).
- **Third-person view (Tim, 10 Dec: "third person ... like the elemental game").** On by default; add `?fp` to
  the address for the old first-person view. `src/engine/third.ts` (new): the player's own soldier
  (`soldier_1`) with an over-the-shoulder camera like Elemental's (2.15 m back, 0.58 m right, closer and narrower
  when aiming), which lifts over the parapet in narrow trench spots instead of pushing into the player's head.
  The body faces where you move, turns to the aim when aiming / firing / standing still, plays the walk / jog /
  sprint clips at the real speed (walk played backwards when backing up), leans into speed and turns, sinks when
  crouched. Arms hold the rifle by two-bone IK (shouldered when aiming, port arms when sprinting, low ready
  otherwise); the gun sits in the right hand pointing to the left. Shots come from the gun's muzzle
  (`combat.muzzleAt`). Hooks in the main chat's files: `game.ts` (create / update `third`, skip the first-person
  gun when on) and `combat.ts` (`muzzleAt`, 2 lines).
- Test note: the player spawns on the narrow fire step, wedged against the front wall, so a test that holds W
  along the trench does not move; put the player on the floor first (`pos.z = 0.2`, `pos.y = -1.66`).
- **Paler zombies for the night look** (main chat's request). Zombie skin colours in the recipes raised ~12-25%
  (seen skin now ~125-140 of 255 instead of ~100-127), uniforms mid-tone (`#71-7b`), mud 0.7 / grime 0.5, and
  the body-mud darkening in `trench.zombie_skin` softened (×0.74 instead of ×0.55). No triangle change.
- **Movement feel (Elemental's locomotion steps 2.1–2.3, in `third.ts`).** Walk / jog / sprint switches keep the
  stride phase (`playLoco`), so the feet don't skip. Standing turns step in place (slow walk clip while the body
  is more than `TPS.stepTurn` from its target) instead of spinning on the spot. Stops: a spring (`settle*`) tips
  the upper body on with the speed you had a moment before, then back. Speeding up leans forward; slowing no
  longer leans back. Standing still (`idle()`): chest breathing on `spine_03`, a slow side-to-side weight shift,
  and after 3 s the head glances about. All tuning is in `TPS`.
- **Shared movement feel (`src/engine/gait.ts`, new).** `playStride` (keeps the stride phase across walk / jog /
  sprint), `strideFor(speed)` (clip + speed matched to the ground speed), `breathe`, `standGait` (squad: idle,
  steps round while turning faster than 0.6 rad/s, breathing) and `walkGait` (zombies: the walk / jog stride
  follows the real speed incl. wire and crowd slowing; runners use the jog clip at their pace instead of an
  over-fast sprint, which slid their feet). Hooks: 2 lines in `squad.ts` (import + `standGait` after
  `body.update`) and 2 in `zombie.ts` (import + `walkGait` before `body.update`). `third.ts` uses `playStride`.
- **Feet on the ground (`gait.ts` `plantFeet`, `twoBone`).** Each foot is put on the ground under it (fire-step
  edge, duckboards, mud) keeping the clip's lift; the hips drop (up to `FEET.maxDrop` 0.32 m) when the lower foot
  can't reach; a bigger drop or rise counts as a ledge / wall and that foot stays level. Crouch now bends the knees
  with the feet on the floor (before, the whole body sank 0.32 m and the feet went into the boards). Off in the
  air and on ladders. Player only for now (`third.ts`); squad / zombies can use it the same way.
- **Hooked the Sound chat's 2.4 / 2.8 into `third.ts`:** `CamFeel` (camera trails behind a run, stride bob,
  landing dip, shake; added to the pivot before the wall test) and `JumpFeel` (Jump_Start / Jump_Loop / Jump_Land
  own the body while they play; landing sink goes into `plantFeet`'s base height, tip into the lean). Aim blend uses
  `easeAim`. `fps.ts`: `trauma` and `landDip` are now public (read by the camera).
- **Smaller download (Main chat's Stage 9 note).** `animations.glb` 3.0 MB -> 1.46 MB: `tools/forge/trim_anims.mjs`
  keeps only the 14 clips the game plays (`KEEP`; add a clip there before using it) and drops the tracks
  `fitClips` throws away anyway (bone positions other than pelvis / root, scale tracks stuck at 1). Poses match
  the old file to 0.0003 (checked on six clips). And `loadCharacter` now returns as soon as the full-detail model
  is in; the `.lod` / `.far` models load after (setDetail falls back to full detail until they arrive), so Play
  waits for about 12 MB instead of 18 MB. Textures stay 1024 (the player's own back fills the screen).
- **Player hit reactions (`third.ts` `onHit`).** `fps.ts` `hit(dmg, from)` counts blows (`hits`, `hitDmg`,
  `hitFrom`); `game.ts` passes the zombie's position (1 line in `this.me.hurt`). Every blow springs the spine and
  head away from where it came from (`TPS.flinch*`); a tank's blow (>= `staggerDmg` 25) also plays `Hit_Chest`
  for `staggerTime` while on the ground.
- **Ladder climb (`third.ts` `climb`).** On a ladder the body faces it, stands off the rungs, hands grip rungs
  near shoulder height and feet stand on rungs, each moving up two rungs when it falls too low (left and right
  take turns); the rifle is hidden. Rung spacing is copied from `map.ts` (`LADDER` in third.ts: 7 rungs, 2.2 m
  rise, 0.62 m lean): **if the main chat changes the ladders, change `LADDER` too.**
- **Hand grip (`gait.ts` `grip`).** Fingers curl round the rifle (right index finger rests on the trigger, a
  little straighter); on a ladder both hands close round the rungs. Squad men can use `grip(body, 'l'|'r')` too.
- **Shouldered rifle fix (the grey slab over the pack).** When aiming, the gun is now posed butt-first in the
  shoulder pocket and the hands go to its own grip points (`gripR`/`gripL`); before, the hands sat 20 cm from
  the shoulder while the rifle grip is 37 cm from the butt, so the stock poked out through the back. The aiming
  stance turn was also the wrong way round (right shoulder forward); now left shoulder forward (`TPS.stance -0.6`),
  so the left hand reaches the fore-end.
- **Faces.** Each soldier recipe now sets its own `race` blend (was the even 1/3 mix that made every face the
  same soft average) and a `face` list of MakeHuman shape targets (jaw, chin, brow, nose, cheeks), applied in
  `mh_body.py`. Trench paint has a new `weather` setting (default 0.6): shadowed, tired eyes and wind-reddened
  cheeks and nose. Triangle counts unchanged (shape targets only move vertices).
- **Closed collars.** The skin under a tunic is deleted, so an open V-neck showed a black hole into the body.
  `mh_body.close_collar` (soldiers; recipe `trench.collar` = `closed` by default) pulls the V's two edges together
  so the fronts overlap, eases the collar in to sit on the neck and lifts it over the skin's ragged cut edge. The
  chest skin under the collar is painted as a grey-khaki flannel shirt (`trench.shirt_under`), so any gap reads as
  shirt. Moves existing points only: triangle counts unchanged.
- **Zombie tears.** Torso skin on a zombie in a tunic is now always painted as seen through a tear (deep shadow,
  bruised, old blood). Some patches weren't flagged as under-clothes, so the heavy's chest tear showed a pale
  blue-white block. Bare arms where a sleeve is gone are darkened only gently (the crawler had a black-looking
  arm). Runner's shirt is a muddier khaki (`#6a6450`, was reading white).
- **Mounted guns hook.** `third.setMounted(true|false)` hides the player body and held gun and makes
  `third.update` do nothing (no camera, no posing), so emplacement.ts can own the gunner's view. Posing the
  player on the gun in third person would be a later Characters job (third.ts).
- **Corpses over a drop (`gait.ts` `settleCorpse`).** The death clips lay a body flat at the height it died at,
  so a soldier shot on the fire step lay stretched out in mid-air over the trench, and a zombie shot on the
  parapet lip did the same. Each frame for the dead, the skeleton is turned about the feet until head and chest
  rest on the ground below, eased so it slides. Works on the hip bone and restores it itself (the mixer stops
  writing it once a clamped death clip ends), so reused bodies carry nothing over. Hooked from squad.ts and
  zombie.ts (one call each, plus the imports).
- **Hands (`src/engine/hands.ts`).** Every clip in the set clenches both fists, even walking. Like Elemental's
  hand-pose.ts, each finger joint now takes a shape, eased between shapes: `relaxed` (soldiers at rest, outer
  fingers curled more), `grip` (fore-end, ladder rung), `trigger` (firing hand round the stock, index finger out
  on the trigger), `loose`, `fist`, `claw` (zombies: knuckles straight, end joints hooked, fingers twitching on
  their own), `grab` (zombie swing: spread and hooked), `limp` (dead). Bend axes come from each model's bind
  pose, so it fits every body; each person gets small per-joint differences. Past 15 m (`HANDS.range`) the
  fingers are left alone. Player: third.ts (replaces gait.ts `grip`, still exported but unused). Squad and
  zombies: one `poseHands(...)` line each in squad.ts (alive and dead) and zombie.ts, plus the import.
- **Guns (Tim: "add the shotgun and pistol, LMG, rifle ... graphics of the gun, the recoil, the smoothness of
  shooting").** guns.ts is now Characters' (agreed with Main). Models rebuilt from turned (lathe), lofted and bent
  parts: tapered crowned barrels with a dark bore, bands and swivels, leather slings, ladder rear sight, walnut
  grain with pores and wear, blued steel with polish lines, edge wear and rust freckles. New **trench shotgun**
  (`GunId 'shotgun'`, 6 shells, 9 pellets, `GunDef.pellets` optional): perforated heat shield, grooved pump,
  exposed hammer, red paper shells. Rifle ~2.3k tris (squad: ~1.8k visible each), shotgun 2.1k, LMG 1.9k,
  revolver 1.3k.
  - viewmodel.ts: recoil is two springs (push back, muzzle rise) with a little overshoot, plus random roll/yaw
    (`KICK`, `SPRING`); flash = star + a flame along the barrel; shotgun pumps after each shot (hull flies out)
    and loads a shell at a time (a shot interrupts once one is in; racks the pump if it was empty); revolver
    cylinder turns a sixth and the hammer falls; LMG pan turns a step a round. It also publishes `shots`,
    `ejects`/`ejectKind`, and `gunHandR/L` (hand places in gun space) for the body.
  - third.ts + new gunfx.ts: the body's gun copies the view model's moving parts (bolt, pump, cylinder, pan,
    clip, shell), the hands follow its hand places (bolt knob, pump, clips, shells), the reload pose is gun-first,
    recoil shoves the gun back and lifts the muzzle about the butt and rocks the shoulders, hands are turned to
    hold (right palm round the wrist of the stock, left palm up under the fore-end; `turnHand`), the revolver is
    held out in both hands. World flash (star + flame) and brass/hulls that bounce and lie for 30 s (48 max).
  - combat.ts (Main agreed): pellets loop in `shoot()` (stats.shots per trigger pull, one hit/marker per shot,
    gore and dirt capped per shot); muzzle smoke is a fast jet plus a slow hanging cloud, by gun.
  - game.ts: one line, `this.third.gunState = this.combat.vm`.
  - `buildGun('rifle', { lite: true })`: a 248-triangle rifle for the squad (same size, grips, muzzle; empty hidden
    `parts.clip`). Full rifle stays for the player and view model.
  - Getting the shotgun: `combat.vm.unlock('shotgun')` + `addAmmo('shotgun', n)` from the Sound chat's pick-ups.
    `?guns` in the address gives all four guns from the start (testing). Sounds asked of the Sound chat:
    'shotgun', 'pump_back', 'pump_fwd', 'shell_in', 'shotshell', optional 'cyl_click', 'pan_click'.
- **Zombie life (`poses.ts` `zombieLife`, called from zombie.ts after shamble/crawl).** Each zombie gets its own
  way of moving, picked from its body: a limp (hip drops onto the bad leg, that foot drags toes-down and turned
  in), sometimes a dead arm that hangs and swings with a limp hand, a hunch and head tilt of its own, eyes that
  find you within 14 m (neck and head turn in quick jerks), short twitches of the head, a shoulder or the
  trunk, and now and then a lurch forward; the odd lurch is a trip that flings the arms. Within 35 m only.
  Tuning in `UNDEAD`. Fixed on the way: shamble leaned zombies BACK (+0.22 about R; now forward) and the
  crawler stared into the mud.
  - `GAITFX.onTrip / onScuff(body, worldPos, k 0..1)` in gait.ts fire for trips and foot drags within 18 m, for
    the Sound chat to hang noises on.
  - `hands.ts`: `handsOf(body).override.l/.r` forces one hand's shape (the dead arm uses 'limp').
  - Note: spine_01 never moves in any of our clips, and the mixer only rewrites a bone whose clip value changed,
    so a `twist`/`aim` on spine_01 piles up frame after frame and folds the body over. Bend spine_02 instead
    (zombieLife does). Reactions' hit bend on spine_01 has the same leak; a fix for body.ts was offered to Main.
- **First person / over the shoulder, live (`third.setOn(bool)`).** `third.on` is now a getter (starts false with
  ?fp). The body always loads (hidden in first person); setOn hides/shows the body and gun, puts out the world
  flash, and gives case sounds back to the view model. `third.muzzle()` returns null in first person, and
  combat.ts then uses the camera muzzle. game.ts already checks `third.on` every frame for the camera and the
  view model, so a Settings toggle only needs to call `game.third.setOn(...)`.
- **First-person arms are the soldier's own (`viewmodel.ts` FpArms).** third.ts loads a second copy of the player's
  soldier and gives it to `vm.useArms()`. Only the arms are kept (skin from the forearm down, the sleeves up to
  the shoulder; split left/right) and stood behind the camera, reaching to the view model's hand places with
  `reach`/`turnHand` (now in hands.ts) and the palm centred on the grip, with fingers from hands.ts (trigger,
  'cradle' for a support hand under the wood). Real hands work the bolt, the pump, the clips and the pan.
  Aiming puts the right arm away (the firing hand is a hand's breadth from the eye). Tuning in `FPARMS`
  (shoulder place hip/ads, palmIn, tone, scale 1.1: the view model's guns sit further out than real arms reach).
  The old ball-and-ring hands are kept as a fallback until the copy loads.
  - Fixes: the view model's env light now follows the world's (`setEnv(..., envI)`, game.ts passes
    `scene.environmentIntensity`, flagged); it was full strength at night and made skin glow white.
    `third.load()` hides the body when starting in first person (it stood in the world, seen up close).
  - Left-hand note: turnHand's 'palm' (index - pinky x fingers) is the back of a LEFT hand; pass -palm.
- **Battlefield dead (`src/engine/corpses.ts`, new, mine).** `bakeCorpses({ models?, perModel?, poses? })` loads the
  real models' simplest level, poses each ('back', 'face', 'curled', 'reach', 'hung' over wire) and bakes the
  skinned vertices into static geometry: `Corpse { id, pose, parts: {geo, mat}[], tris }`, lying along z with
  the head toward -z, lowest point y = 0, centred. 2.4k-3.6k triangles each (eyes/lashes/brows dropped);
  materials are shared per model and helmets share one, so many merge into a few draw calls. No mixer, no
  skeleton. Baking 15 took ~2 s in the slow test browser; do it after the game has started, not before Play.

- Zombie foot planting: zombie.ts calls gait.ts `plantFeet` right after `react.update` (within 25 m, not crawlers; IK off when dead or climbing). The height from hit reactions goes in as `baseY` via `HitReact.baseY` (reactions.ts).
- Ladder and parapet sounds: soundscape.update takes `climbing` (game.ts passes player.climbing): a wooden knock per rung (every 0.314 m), a step off at the top. Zombies changing state to 'climb' (sandbag scrape) and then 'trench' (thud dropping in) are heard from zombie.state.
- Player hurt sounds: soundscape.update takes `hp` (game.ts passes this.hp). A grunt (shurt voices) when health drops; heavy breathing below 55 hp, a heartbeat below 40 hp, faster and louder toward 8 hp. heartbeat/breath are code-made in sfx.ts (no files).
- Audio on the title screen (Stage 9): game.ts init pushes `audio.prefetch(['music'])` into `loads`, so all recordings download before Play (the music can finish after); decoding still waits for the first tap. The loading bar counts /audio/ bytes; LOAD_BYTES is 21.1e6. Size audit: 160 files, 2.1 MB, every file is used and already 40-80 kbps mono, so no trimming worth the quality loss (re-encoding the music saved only 90 KB and moved its loop seam).
- Wave whistles: when inWave turns on, an officer's pea whistle blows ~6 m along the trench, then three more further down the line (25–90 m, alternating sides). When a wave is held, one short blast comes from far down the line. Code-made (sfx.ts `whistle`, `whistle_short`; no CC0 whistle recording was found). No hooks: driven by the inWave flag soundscape already gets.
- Wave report card: game.waveReport calls `sound.paper(3)` (1 line), so a paper rustle (code-made sfx `paper`) plays as hud.report shows the card 3 s later. If hud.report's wait changes, change that 3 with it.
- Game over sound: Soundscape.stop() (called by gameOver) now fades the beds, music and fires over 3 s instead of cutting them, and plays the player's bodyfall, an ear ring (code-made `ring`) and three slowing heartbeats. A second stop() does nothing.
- Zombie footsteps: zombies within 14 m (not climbing) step in the mud or on the planks every 0.45–0.9 m walked, depending on kind (tanks heavy, crawlers a quiet scrape). The per-sound cap for step/step_wood is now 4 (audio.ts).
- Gore (gore.ts, limbs.ts; handed over by the Main chat). Blood flies as instanced droplets (pool 360) that splash where they land (ground splats, pool 140). There's a thin dark mist (Puffs).
  - Wound marks (pool 64; 32 on medium, 16 on low) stick to the nearest bone, show a hole with blood running down, and are hidden again by restoreLimbs.
  - Lost limbs fly off as the zombie's own mesh: limbs.ts `cutPiece` cuts each part out of the skinned meshes once per model in the bind pose and stores it on the stump cap (`cap.userData.piece/bone`). The flying piece is posed like the bone at the cut and keeps the zombie's own material.
  - Rifle/MG headshots: 70% burst the head (skull shards + flesh, instanced pools of 48 each, plus a heavy spray), otherwise the head flies off whole. The neck pumps in beats for 2.8 s.
  - Tuning is in `GORE`; counts scale with the perf tier (FEET.tier).
  - Hooks: combat.ts and squad.ts pass the body to gore.hit (`z.c`; squad only for near torso hits).
- Heavy MG sound hooks for emplacement.ts (Main chat):
  - Wired in game.ts by the Main chat (HMG.sound is '', so the shot comes from hmg()).
  - `sound.hmg(at)`: per round, the shot ('hmg', which audio.ts ALIAS plays as 'mg' at rate 0.84) plus brass/links every 3rd round.
  - `sound.hmgHeat(k 0..1)`: call each frame. Steam hiss and boiling (code-made `steam` loop) fade in from k 0.45 and reach full at 0.95.
  - `sound.hmgJam()`: a dead click, then the crank back and forward. hmgHeat(k, overheated) plays it once when the gun seizes.
- Reduced gore no longer severs limbs (zombie.ts hurtLimb: sever only on Full; the leg still gives way).
- Barbed wire (wire.ts; map.ts's wire section now calls buildWire):
  - Concertina coils whose loops lean opposite ways, some crushed or torn open; 4 sagging strands per bay, some snapped and hanging.
  - Barbs only on the nearest line. Iron screw pickets plus wooden posts.
  - The wire is flat ribbons facing the trench in one mesh, about 29k triangles plus pickets/posts. It is not solid.
  - T.wire and the gaps (MapBuild.wire) are unchanged. Tree positions shifted because map rnd() draws differ.
  - Tuning in `WIRE`.
- Pick-ups (pickups.ts):
  - A Lewis gun lies on a box of drums by the left dugout. Taking it unlocks 'mg'; the wave-5 issue is gone, and waves 2 and 5 show a hint banner while it's still there.
  - Four ammunition boxes along the trench give +20 rifle, +12 revolver, +47 LMG each, and refill after 120 s.
  - Use key / TAKE button; the mounted guns win when both are in reach.
  - game.ts hooks: field + new Pickups(scene, audio), the take on c.use, the prompt in mgPrompt, pickups.update, and the wave hint.
  - Tuning in `PICKUPS`.

## Blighthold (medieval zombie mode)
Plan: `BLIGHTHOLD_MASTER_PLAN.md` (130 steps; section 0b has the Dec 11 review changes). Tracker: `BLIGHTHOLD_PROGRESS.md`.
Update the tracker with `node tools/blight/progress.mjs <step> <STATUS> "<note>"` (fills commit hashes and the Done line).

**Lanes (Blighthold's own files):** `src/blight/**`, `public/blight/**`, `tools/blight/**`, `recipes/blight/**`,
`reference/blight/**`, `BLIGHTHOLD_*.md`. Shared Fogline files (`main.ts`, `game.ts`, `menu.ts`, `src/engine/*`,
`tools/forge/*`) are changed only by a line or two, keep WW1 behaviour identical, are flagged in the commit message and
listed below.

**How the mode loads:** `?mode=blight` is read in `main.ts` before the WW1 `Game` is created; when set, the WW1 game is
never built and `src/blight/mode.ts` is loaded with a dynamic `import()` (its own chunk). Leaving Blighthold goes back
to `?` (a page load), so the WW1 game always starts clean.

**Baseline (Step 1, Dec 11, commit 52be4d3):** `reference/blight/baseline.json`. WW1 entry chunk 951,774 bytes. Headless
phone-landscape Medium, first wave: up to ~537k triangles / 271 draw calls (software GPU; real phone numbers in the
Stage 9 notes above are lower because the headless view counts the rain and the fog banks at full).
Tool: `node tools/blight/ww1-stats.cjs [out.json] [shot.png]` with `npx vite preview` running.

### Blighthold: shared-file changes
- `package.json`: `npm test` runs `tools/run-tests.mjs` (every `src/**/*.test.ts`).
- `src/engine/menu.ts`: `makeMainMenu` takes an optional `onMode(id)`; when given, a Blighthold card shows under Credits
  and calls it. `game.ts` passes `onMode: (id) => location.assign('?mode=' + id)` (one line).
- `src/style.css`: the `.mode-card` styles at the end (and a 3-column title grid on short landscape screens when the card
  is there).
- `src/main.ts`: reads `?mode=blight` before creating `Game`.
- `package.json`: `npm run size` (Step 6) and `npm run memcheck` (Step 7) scripts.
- `src/engine/sky.ts`: a `blight` preset (winter moon behind Thornwick, blue-black fog); `TimeOfDay` gains `'blight'`.
- `tools/forge/forge.py`, `tools/forge/mh_body.py`: Blighthold opt-in (`"style": "blight"`), WW1 output unchanged (Step 27).
- `.gitignore`: `tools/blight/src-textures/` (Step 24 texture sources). `CREDITS.md`: a Blighthold textures section.

### Blighthold systems
- **App** (`src/blight/app.ts`): its own renderer and loop, the Blighthold title card ("Enter Thornwick" / "Back to
  Fogline"), and the world's lifecycle. `window.blight` is the app (test hook). `?mode=blight&play` enters at once.
- **World** (`src/blight/world.ts`): one visit to Thornwick. Everything it makes goes through its `Tracker`.
- **Memory** (`src/blight/memory.ts`): `Tracker.track(obj)` (geometry, material + its textures, texture, render target,
  whole object trees, audio buffers, DOM nodes), `listen()`, `timeout()`, `interval()`, `estimate()` (GPU bytes),
  `dispose()`. `npm run memcheck` (`tools/blight/memory-cycle.cjs`, env `CYCLES`, `PLAY_MS`) enters/leaves 5 times and
  fails on >10% growth; results in `reference/blight/memory.json`.
- **Assets** (`src/blight/assets.ts` + `manifest.ts`): every file by tier; `AssetLoader` (progress, 2 retries, cancel);
  colour space by suffix (`_col` sRGB; `_nrm _rgh _ao _h _orm _msk _thk` linear).
- **Size** (`npm run size`, `tools/blight/size-check.mjs`): WW1 entry chunk vs baseline, per-tier download, texture pixel
  caps, model triangle budgets (`tools/blight/budget.json`).
- **Tiers** (`src/blight/tiers.ts`): `TIERS` (Low/Medium phones, High laptops, Ultra opt-in desktop). Start tier from
  Settings > Graphics + a GPU check (`pickTier`, tested); `?tier=low|medium|high|ultra` forces one (and turns off the
  automatic lowering). Safety net: frames over 40 ms for 5 s, or a WebGL context loss, drop one tier with a note.
  Check: `node tools/blight/context-loss.cjs`.
- **First playable shell (Step 10)**: `village.ts` (placeholder square: wall, open gate, two torches), `hero.ts`
  (villager seen over the shoulder, placeholder arming sword seated from the hand bones like Character Forge's
  `attachKatana`, one swing = the UAL `Sword_Attack` clip; blade swept between frames against the dead's body capsules),
  `dead.ts` (a copy of Fogline's `zombie.ts` on Thornwick's ground; `zombie.ts` unchanged), `world.ts` (5 dead from the
  fields, through the gate, health, pause menu: Main menu = back to the Blighthold card). Stand-in characters:
  `public/blight/models/stand_*.json` point at Fogline's models with Blighthold's own animation file
  `public/blight/models/anims.glb` (27 clips incl. sword, block, kick, throw; `tools/blight/anims.mjs`).
  Bots: `node tools/blight/playtest.cjs [secs] [phone|desktop] [tier] [outDir]`, `node tools/blight/swing-test.cjs [dist]`.
- **Screenshots**: `node tools/blight/shot.cjs "<query>" out.png [desktop|phone|phoneP|small|smallP|big|bigP] [waitMs] [js]`.

### Blighthold: light and colour (Step 13)
- Every Blighthold light comes from `src/blight/light.ts`: `fireLight(kind)` returns a PointLight in candela
  (lm / 4π × nightGain) with its colour from Kelvin; `applyMoon(sun, hemi)` sets the moon in lux plus the sky fill.
  Flicker scales `userData.baseIntensity`, so it never drifts.
- Textures: `src/blight/textures.ts` `loadTex()` sets sRGB for colour maps and linear for data maps by file
  suffix (`_nrm _rgh _ao _h _orm _msk _thk`). Painted placeholder textures follow the same rule.
- The Bench has a grey card (18% grey, white, black, skin, wool, steel, fire chips, plus a chrome and a grey ball)
  for checking light and colour. Pictures are in `reference/blight/13/`.

### Blighthold: tone mapping (Step 14)
- AgX is the tone mapper (chosen from side-by-side pictures in `reference/blight/14/`). `?tm=aces|agx|neutral` in
  the address switches it for comparisons. Set in `applyTone()` (app.ts, at stage creation).
- Eye adaptation: the World estimates how much light falls where the player stands (moon + torches, inverse
  square) and eases the exposure over 1.5 s on High/Ultra (`TIERS.*.post.eyeAdapt`). On Low/Medium it is fixed.

### Blighthold: night sky (Step 15)
- `src/blight/sky.ts` `NightSky` swaps the stage's sky dome material while Thornwick is open (and puts it back on
  leave). It draws the gradient, stars (fade with fog and cloud), the moon disc and halo, and drifting cloud. `moonVeil(t)` slowly
  covers the moon and dims the moon light (`moonDim`). The moon direction comes from `SKIES.blight` in `src/engine/sky.ts`.

### Blighthold: fire light (Step 16)
- `src/blight/fire.ts` `FireLights`: register every fire with `add(kind, pos, groundY)`. A small pool of real PointLights
  (`TIERS.fireLights`) moves to the nearest fires (re-picked every 0.25 s, with a fade). The first `fireShadows`
  slots cast cube shadows. Lights are never hidden and their shadows never toggled, because that would recompile every material.
  Every fire gets an additive ground glow decal. `flicker(t, seed)` is the shared flame curve (sprites use `src.f`).

### Blighthold: light probes (Step 17)
- `src/blight/probes.ts`: a 16x14 grid of probes (L0+L1 spherical harmonics) over the village. Characters
  (`ProbeGrid.apply(root)`) read it per pixel by world position, replacing the hemisphere sky fill (it fades back to
  that fill outside the grid). Load order: `public/blight/light/probes.json` (if `PROBES.version` matches), then the
  localStorage cache, then a bake in the browser. **After changing the village, run `node tools/blight/bake-probes.cjs`**
  (and bump `PROBES.version`). `?probes=0` turns them off, `?probes=bake` forces a bake.
- Not done: baked AO on buildings (17.3). Do it with the building kit (Phase E).

### Blighthold: shadows (Step 18)
- `src/blight/shadows.ts` `Shadows`: CSM (three addon) on High/Ultra, the stage's single map on Medium, blob shadows on
  Low. With CSM every lit material must go through `shadows.setup(root)` (done for the village, hero and dead).
  Any new world object needs it too, or the cascade lights would each light it once. The moon's strength and colour
  (cloud dimming from sky.ts) are copied to the cascades every frame.
- three r170's CSM chunk has a stale `getPointShadow` call, which `shadows.ts` patches. Re-check it after a three.js upgrade.
- A tier drop during play (SlowWatch) does not rebuild the shadows. The new mode applies at the next entry.
- The Bench fits the key light's shadow box to the view (tight for hand/nails/eye/mouth). The Bench "hero" item
  shows the sword in the hand.

### Blighthold: fog (Step 19)
- `src/blight/fog.ts` patches three's fog shader chunks once, when Blighthold starts (`installFog()` in app.ts). It
  adds height fog with thicker areas (fields, marsh) and, on High/Ultra, the real fire lights' glow in the fog plus
  the moon's forward glow. Its uniforms are shared arrays added to every built-in material
  (`FOG_UNIFORMS`), set once a frame by `setFogLights()`. The night sky shader uses the same GLSL (`fogGlsl()`).
- Because the patch is global, any built-in material in Blighthold gets it. ShaderMaterials with `fog: true` must add
  `FOG_UNIFORMS` to their uniforms.

### Blighthold: reflections and wet (Step 20)
- `src/blight/reflect.ts` `ReflectionProbes`: cube maps baked at load at `REFLECT.places` (only the square so far).
  The probe around the player becomes `scene.environment`. Add the smithy and the Old Keep there in Phase E.
- `src/blight/wet.ts`: `Wetness` (rain soaks in 30 s, dries in 180 s) and `applyWet` (darker and smoother).
  `village.wetMats` lists the materials it touches. `?rain` / `?wet=1` for testing. Puddles are in village.ts.

### Blighthold: frame pipeline (Step 21)
- `src/blight/post.ts` `BlightPost` (made in `app.applyTier`): Low direct, Medium FXAA, High MSAA 4x, Ultra MSAA 8x,
  with OutputPass doing tone mapping (it follows the renderer's exposure, so eye adaptation still works). `?aa=none|fxaa|msaa`.
- Use `cutout(material, liveAa)` for any alpha-cut material (hair cards, mail, grass, leaves).
- Anything that adds light in a shader after tone mapping must go through `bfToOutput()` (fog.ts), because the frame is linear on
  Medium and up and tone mapped on Low.

### Blighthold: ambient occlusion (Step 22)
- High/Ultra: `GTAOPass` in `post.ts` runs before the world pass (output off). `installAo()` (app.ts) patches
  `aomap_fragment` so every built-in material multiplies only its ambient light by the AO buffer. `?ao=0` turns it off and
  `?aoview` shows the buffer. Transparent, additive and sprite objects are kept out of the AO depth pass.

### Blighthold: bloom, grade, depth of field (Step 23)
- `src/blight/grade.ts`: `BlightBloomPass` (linear, before tone mapping), `GradeShader` (after tone mapping: lift,
  gamma, gain, saturation, vignette, grain) and `GRADES` per moment (night, dawn, keep). Call `app.post.setMoment('dawn')`
  when the moment changes. `?grade=0` / `?bloom=0` for comparisons. Depth of field is a BokehPass enabled only while the
  Bench draws (`post.draw(scene, cam, { focus })`).

### Blighthold: textures (Step 24)
- Sources: CC0 Poly Haven 2k maps listed in `tools/blight/texture-sources.json`; `node tools/blight/fetch-textures.mjs`
  downloads them to `tools/blight/src-textures/` (gitignored, never shipped).
- Build: `npm --prefix tools/blight install` (its own `package.json`: `ktx2-encoder` + `sharp`, not in the game's
  dependencies), then `node tools/blight/textures.mjs [name]` (about 3–4 minutes a set). Writes
  `public/blight/textures/<low|medium|high>/<name>_<col|nrm|orm>.ktx2` and a `.webp` fallback beside each.
  **No `basisu`/`toktx` CLI is installed here**, so KTX2 is made with `ktx2-encoder` (the same Basis Universal
  encoder compiled to WASM). Colour and ORM are ETC1S; normals UASTC + zstd on medium/high (ETC1S on low).
  Then run `node tools/blight/manifest.mjs` (WebPs are marked `fallback`, not counted in download totals).
- Runtime: `TextureSets` in `src/blight/textures.ts` loads KTX2 with three's `KTX2Loader` (transcoder copied into
  `public/blight/basis/`), and falls back to WebP for good if KTX2 fails or with `?ktx=0`. `?tex=0` keeps the
  painted stand-ins. Low starts on `low/`, Medium on `medium/`; High/Ultra start on `medium/` and swap to `high/`
  once play has begun, freeing the medium set (`Tracker.release`). `world.texInfo` says which folder and format.
- Add a set: add it to `texture-sources.json` and `TEXTURE_SETS`, run fetch + textures + manifest, then give a
  village material slot (`texSlots` in village.ts) that set name. Rebake probes afterwards
  (`node tools/blight/bake-probes.cjs`, bump `PROBES.version`).

### Blighthold: models, LOD, impostors, merging (Step 25)
- Pack a model: `node tools/blight/pack-glb.mjs <in.glb> <name>` (needs `npm --prefix tools/blight install`; uses
  gltf-transform + meshoptimizer) writes `public/blight/models/<name>.glb`, `.lod.glb` (25%) and `.far.glb` (8%),
  all meshopt-compressed. `--barrel` makes the test prop `prop_barrel` (an original coopered barrel built in code).
  `npm run size` now fails on a Blighthold GLB without meshopt or without its `.lod`/`.far` levels.
- Props: `src/blight/props.ts` loads the three levels (GLTFLoader + MeshoptDecoder) and swaps materials by name
  (`prop_wood`, `prop_iron`) for the village's shared ones. The barrels in the village are the packed model.
- LOD: distances in `TIERS[tier].lod` = [to .lod, to .far, to impostor]; `lodFade` turns on the dither cross-fade
  (High/Ultra). `src/blight/lod.ts`: `CharacterLod` (the dead), `PropLod` (props), `LOD_FADE` (fade time,
  hysteresis band). Late-loading `.lod`/`.far` meshes now also get the light-probe and shadow patches.
  Fading props need their own material per level per copy (the dither is a per-material uniform), so on High/Ultra
  barrels clone the shared material; on Low/Medium they share it.
- Impostors: `src/blight/impostor.ts` bakes a character into an 8-view atlas and draws far figures as one instanced
  card mesh (`ImpostorCrowd`). `?crowd=N` shows N walking in the fields. The horde (Phase F) should hand figures
  between characters and cards at `lod[2]`. `IMPOSTOR` table: views, cell size, tint, bob.
- Merging: `src/blight/merge.ts` `mergeStatic(group)` merges static opaque meshes that share a material (village
  walls and towers, posts, boards, iron). Mark a mesh `userData.dynamic = true` to keep it separate. `?merge=0` off.

### Blighthold: light phase check (Step 26)
- `node tools/blight/frame-profile.cjs <tier> <spot> [query]` lists one frame's renders (pass, triangles, calls).
  Use it for budgets: it waits until LOD fades end (`NOWAIT=1` to measure mid-fade).
- `post.ts`: the GTAO pass draws the shadow maps and the main render of the same frame reuses them
  (`shadowMap.autoUpdate` held off for the rest of the frame, restored after). If a pass is added that needs fresh
  shadows after GTAO, release it there.
- Spot shots: `tools/blight/spot-shots.cjs <out> <tier> phone|small|desktop`; stats are one frame.

### Blighthold: forge (Step 27)
- Blighthold recipes live in `recipes/blight/*.json` with `"style": "blight"` and a `"blight"` block (see `DEFAULT` and
  `DYES` in `tools/forge/blight.py`). Build: `python3 tools/forge/forge.py recipes/blight/<id>.json` (needs the Character
  Forge assets next to fogline, or `FORGE_ASSETS`), then `node tools/blight/manifest.mjs`.
- Shared forge files touched: `mh_body.py` (one line: import blight as trench for Blighthold recipes), `forge.py`
  (`build_blight`, and the WW1 index is skipped for Blighthold-only runs). WW1 builds are byte-identical (checked).
- Bench item `forgetest` shows the test recipe.

### Blighthold: Things Tim can change easily
- Quality tiers: `TIERS` at the top of `src/blight/tiers.ts` (shadows, lights, post, LOD distances, dead alive at once).
- Shell fight: `SHELL` in `src/blight/world.ts` (how many dead, where they start, their damage and reach, health) and
  `HERO` in `src/blight/hero.ts` (camera, swing clip, hit window, damage).
- Night sky: `NIGHT_SKY` at the top of `src/blight/sky.ts` (sky colours, cloud cover, star count and brightness,
  moon size, how often and how much cloud veils the moon).
- Fire flicker and glow: `FIRE` at the top of `src/blight/fire.ts` (sway, flutter, gusts, wobble, glow size).
- Light probes: `PROBES` at the top of `src/blight/probes.ts` (grid area, spacing, `gain` for how strong the bounce is).
- Shadows: `SHADOWS` at the top of `src/blight/shadows.ts` (cascade reach, bias, Medium box size, blob size).
- Fog: `FOG` at the top of `src/blight/fog.ts` (thickness, how much each wave adds, ground fog height, thick areas,
  how much the fires and the moon glow in it). Fire glow sprites (Low/Medium): `FIRE.halo` in fire.ts.
- Wet look and puddles: `WET` in `src/blight/wet.ts`. Reflection probe places and strength: `REFLECT` in `src/blight/reflect.ts`.
- Bloom and colour grades: `BLOOM` and `GRADES` at the top of `src/blight/grade.ts`.
- Ambient occlusion: `AO` in `src/blight/post.ts` (radius, scale, strength).
- Level of detail: `lod` / `lodFade` in `TIERS`, `LOD_FADE` in `src/blight/lod.ts`, `IMPOSTOR` in `src/blight/impostor.ts`,
  `LOD_RATIOS` in `tools/blight/pack-glb.mjs`.
- Textures: `TEX_TIERS`, `ETC1S_QUALITY`, `RDO_UASTC` at the top of `tools/blight/textures.mjs` (size and quality per
  folder; rerun it); `TEXTURE_SETS` in `src/blight/textures.ts` (normal strength); `TEX_REPEAT` in village.ts (tiling).
- Anti-aliasing: `POSTFX` at the top of `src/blight/post.ts` (MSAA samples, Ultra sharpen, off by default).
- Light levels: `LIGHTS` at the top of `src/blight/light.ts`. Fires are given in lumens and colour temperature
  (torch 150 lm at 1900 K, brazier, beacon, candle, forge), the moon in lux. `nightGain` brightens every fire at
  once, `moonGain` brightens the moon. `EYE` in the same file sets the tone mapper, the exposure for each tone mapper,
  and how strongly and how fast the eye adapts.

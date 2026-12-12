# Fogline: release candidate (Step 100)

Fogline is a phone-first First World War trench defence game against the walking dead, in the browser.
This is a release candidate: built, tested and packaged, **not deployed**. Tim decides about publishing.

## What Fogline has now

- **Two modes.** Hold the Line (one endless night of rounds) and Last Stand (a 14-night campaign with days between).
- **Fighting.** Rifles, revolver, semi-automatics, shotgun, SMG, scoped rifle, machine guns you can man on the
  parapet, grenades, melee, a flamethrower. Aim down the sights, recoil, mods (muzzle cap and others).
  Shoulder view or first person (`?fp`).
- **The dead.** Shamblers, runners, crawlers, and the specials: the Howler, the Gasbag, the Stalker, the armoured
  Brute and the Mudborn boss. Limbs come off and the dead crawl on; gore can be reduced or turned off.
- **The line.** 24 men of your section on the fire step who aim, reload, call out and die; wire belts, gates to more
  of the trench, the ruined farm, the dugout, the armourer's bench, the supply crate, racks, tonics, traps and mines,
  the Storm Coil, gas rounds with masks, a field telephone and a radio to rebuild.
- **Last Stand.** By day: feed and arm the men, build defences, go on raids, answer HQ's orders. Men who fall stay
  dead; Trench Rot spreads; nests in no-man's-land can be blown with charges. Night 14 ends in the Big Push.
- **Milestone 4 polish.** Medals that unlock looks (helmet covers, gun finishes, faces, title scenes), three
  difficulties (Quiet, Hot, Salient), shareable end cards, the Daily Challenge and Start at round 10, top-ten runs,
  a cleaner HUD, menus that work with touch, keys and a controller, accessibility settings (subtitles, text size,
  colour-blind shapes, aim assist strength, shake, reduce flashing), a phone layout pass, new sounds, music that
  follows the fight, a fog wall, searchlight and flare light, a performance pass, a balance pass.

## How to play

**Phone (sideways or upright).** Left thumb: move (push to the edge to run). Right thumb: drag to look. FIRE (hold;
drag on it to aim), AIM, R reload, ⇄ swap gun, ▾ crouch, MG to man a machine gun. **Computer:** WASD, mouse, Shift
run, C crouch, Space jump, left click fire, right click aim, R reload, Q swap, E use, Esc pause.

**Hold the Line.** Hold as many rounds as you can. Kills earn Pay; spend it on guns from the racks, the supply crate,
mods, tonics and opening gates. Every 5th round is a big push. The Daily Challenge gives everyone the same night for
that date; Start at round 10 opens once you have reached round 20.

**Last Stand.** Fourteen nights. Each night, hold until dawn. Each day, spend supplies on the men, defences and
raids, and take HQ's orders from the telephone. Win by holding through night 14's Big Push, or by blowing up every
nest and holding one more night.

Difficulty is picked on the mode screen. Medals and looks are under Records and medals on the title screen.

## Numbers (this build)

- `npm run check`, `npm test` (102 test files), `npm run build`: all pass.
- `npm run perf` (Medium, phone budget 480k triangles / 270 draws): every view passes; busiest burn20 443k / 255,
  boss 429k / 218, stand-def 431k / 246, round20 419k / 233. `--quality low` passes too.
- `npm run package` -> `fogline-web.zip`: 552 files, 131.6 MB packed, 140.2 MB unpacked (itch.io: 1000 files, 500 MB).
- `npm run release:iframe`: loads from a sub-folder inside an iframe with 0 missing files, 0 page errors, 0 console
  errors; title ready after 16 s headless; first load 242 requests, 22.7 MB (18.9 MB gzipped).
- Screenshots: `reference/release/` (`npm run release:shots -- --port P` with a preview running).

## Known limits

- Last Stand on Hot Sector is hard for a typical phone player in the simulator (0 of 20 campaigns won; target about
  1 in 3). Tim's real nights will tell whether the game or the simulator is off (see reference/balance.md).
- The Big Push is capped by the zombie pool: the finale's "60" arrive as 10-20 at a time.
- Nights 5 and 10 of Last Stand carry tanks and Brutes all night.
- On short phones held sideways, the oldest of several wrapped subtitles can be clipped.
- Old Last Stand saves list only the dead still in their places.
- The Daily Challenge seeds the crate, drops, rounds and fog, but not where zombies come out of the fog.
- Performance margin is thin in the busiest views (the fog wall and the Mudborn reach close to 480k triangles at
  Medium); Auto lowers the tier if a phone struggles.
- The zip is 132 MB, 114 MB of it the Blighthold mode's files (dist/blight); Fogline's own files are about 30 MB.
  A first visit loads about 23 MB before the title is ready.

## What to test on a real phone

Each line comes from a NEEDS PHONE TEST step in PROGRESS.md.

- **Medals (Step 86):** Title > Records and medals: scroll, tap a look; check the medal call-out reads in a fight.
- **End screens (Step 88):** lose a Hold the Line run and tap Share: the share sheet should offer a picture of the card
  that looks right in Photos / Messages.
- **HUD (Step 90):** sideways and upright, play to round 2 with HUD size Normal and then Large: tally marks and small
  text readable, nothing over the crosshair or the buttons.
- **Menus (Step 91):** open Settings from the title, swipe right from the left edge, then press the phone's own Back
  on any sub-screen: both go back one screen without leaving the game.
- **Accessibility (Step 92):** Subtitles on, Text size Largest, Colour-blind Shapes + colours, two waves sideways:
  subtitles clear of the crosshair and buttons, markers easy to tell apart.
- **Phone layout (Step 93):** sideways in both hands, play a round: can your right thumb reach FIRE, AIM, R, jump,
  crouch, MELEE, grenade and MG / TAKE without shifting grip? Then Largest text + Large HUD + Subtitles: the
  crosshair stays clear when the Mudborn rises.
- **Music (Step 95):** a wave with Music at about 70%: drums come in when many zombies are close, nothing cuts in or
  out suddenly, the Music slider changes all of it.
- **Fog and light (Step 96):** the fog wall at the start of a round reads as fog, not a flat sheet, without the frame
  rate dropping; start the generator and look at the searchlight beam.
- **Performance (Step 97):** Graphics Medium, reach round 15-20 (or Last Stand with all defences): the ?debug fps
  stays about 30+; on Low it is clearly smoother.
- **Balance (Step 98):** Last Stand on Hot Sector: count men lost each night (3+ a night: too hard; 0-1: the
  simulator is too harsh). Hold the Line on Hot Sector should last about 12-18 rounds without upgrades.
- **Overall:** play once sideways and once upright from a fresh load on the phone's mobile data: note how long the
  title takes to be ready.

## Not done on purpose

No deploy, no uploads to itch.io or CrazyGames, no ads, no analytics.

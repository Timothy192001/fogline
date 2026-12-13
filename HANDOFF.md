# Fogline v1 — Handoff

Phone-first WW1 trench zombie defence (Vite + TypeScript + Three.js 0.170), built from the Elemental
Bastions engine and the Character Forge kit. **Elemental Bastions is never modified** — Fogline only copies from it.

## How to run
```bash
npm install
npm run dev        # http://localhost:47330 (phone on same Wi-Fi: http://<computer-ip>:47330)
npm run check      # type-check
npm test           # node tests
npm run sim        # Hold the Line with no graphics: how far each simulated player gets (tools/sim.ts)
npm run build      # static site in dist/ (upload dist/ to any host)
npm run package    # builds and zips dist/ into fogline-web.zip for itch.io / CrazyGames
```
Screenshots for checking: `npm run build && npx vite preview --port 47330` then `node tools/shots/shot.cjs <name> [desktop|phone|portrait] [js]`
(options at the top of the file; it also prints the frame's triangles and draw calls). Baseline shots: `reference/baseline/`.

**Tests:** `npm test` runs every `*.test.ts` under `src/` (`tools/run-tests.mjs`, Node 22.6+ type stripping). Game
rules with no picture (waves, Pay, loot, saves...) live in plain files that don't import `three` or touch the page
(`src/game/rules/` and similar), each with a `*.test.ts` next to it. No TS `enum`s or constructor parameter
properties in those files, and imports end in `.ts`.

**Game state (`src/game/state.ts`):** one `StateMachine` (`game.state`) for title / modeSelect / playing / break /
paused / gameOver (and campaignDay / campaignNight later). `game.started` and `game.over` read it. Title > Play opens
the mode screen (Hold the Line; Last Stand, Steps 56-85). `?mode=hold` (or `?test`) skips the menus; `?mode=stand`
continues the saved Last Stand campaign (or starts one) once everything has loaded.

**Save file (`src/game/save.ts`):** `gameSave()` is one versioned JSON under `fogline.save.v1` (best, tutorial tips
done, records). Old `fogline.best` is read in. Blocked storage (iframes, Safari) falls back to memory with no
errors (`SafeStore`). Add fields to `SaveData` + `migrate()` and a test in `save.test.ts`. Settings stay under
`fogline.settings.v1` (engine/settings.ts), already safe the same way.

**Events (`src/game/events.ts`):** `bus.on('zombieKilled', fn)` etc. Events: `shotFired` (combat), `zombieHit` /
`zombieKilled` (combat for the player, squad.ts for the squad; `by`, `weapon`, `part`), `waveStart` / `waveEnd` (waves.ts),
`playerHurt` (game.ts), `noise` (every gunshot, flares, near shell bursts). `NOISE` table at the top: how far each sound
carries. `?debug` logs every event to the console. `game.events` is the bus (test hook).

**Debug (`?debug`, `src/game/debug.ts`):** overlay with fps, game ms, triangles, draw calls, zombies alive / pooled,
squad, state, wave, position and the last 5 events. Keys (or the panel's buttons on phones): N next wave, K kill all,
Y all guns, F fog off. Later steps add keys with `debugKey()`. Nothing is created without `?debug`.

**Perf check (`npm run perf`, `tools/perf-check.cjs`):** builds, opens 5 phone views at Medium (front, along the
trench both ways, over the top, mid-wave 5), writes `reference/perf.json`, fails if a view is over
`reference/perf-budget.json`. Judges triangles and draw calls only (headless frame times mean nothing). `--no-build`,
`--only front,mid5`.

**Headless play checks (tip):** open the page with a phone context (`hasTouch: true, isMobile: true`). A desktop
context has no pointer lock, so the game isn't "live": the squad, needs and nerve don't update. Drive the game
through `window.fogline` (e.g. `giveOrder('hold')`, `debugDawn()`, `useItem('manual')`) and wait on `g.time` (the
headless clock runs at roughly a quarter of real time). Buttons are clicked with `$eval(sel, e => e.click())`.

**Phone budget (plan Step 9, Dec 11):** 480k triangles / 270 draw calls on phone Medium in every `npm run perf` view
(`reference/perf-budget.json`). Two fixes got it there with room to spare (worst view 498k / 282 -> 443k / 223):
- Skinned bodies used `frustumCulled = false`, so all 24 soldiers and every zombie were drawn every frame, behind
  you too, and again into the moon's shadow map. `roomySphere()` in `engine/character.ts` gives each body a bind-pose
  sphere x2.2 (`ROOMY`), big enough for running, crawling or lying dead, and turns culling on.
- Helmets, caps and scarves (`userData.gear`, gear.ts) now cast a shadow only when their body does (high detail,
  within 3.5 m for the squad); before, every soldier's helmet in the 60 m shadow box cast one on its own (~33 draws).
- **Areas** (`src/game/areas.ts`, rules in `rules/areas.ts`, tested): new parts of the map register with
  `game.areas.add({ id, box, enclosed, seenFrom, door }, group)` and are hidden when they can't be seen (rooms unless
  you're in them or at the door; open areas past `AREAS.farCull` = 170 m). Nothing is registered yet: the current
  map didn't need it once the two fixes were in.

**Stamina (`src/game/stamina.ts`, Step 10):** `game.stamina`. Sprint drains it (~7 s), climbing a little; swings and vaults
call `spend()`. Empty: no sprint until 30, aim drifts with each breath (look offset in game.ts), the view-model gun heaves
(`vm.winded`), heavy breathing (soundscape `winded`). Hairline bar under health (`hud.setStamina`), hidden when full.

**Melee (`src/game/melee.ts`, rules in `rules/melee.ts`, Step 11):** rifle-butt strike on V / middle mouse, phone MELEE
(`.tb.melee`), controller right stick click (crouch is B only now). Lands `windup` s after the press on the nearest live
zombie within `reach` and `cone` of where you face; the crosshair on its head = head blow (kills shamblers, runners,
crawlers; never tanks). Shoves it back, `swing` sound (code-made, sfx.ts), view-model jab (`vm.bash`) and a torso twist in
third person (`third.bash`). Emits zombieHit / zombieKilled with weapon 'melee'. `horde.debugSpawn(kind, x, z)` puts a
zombie anywhere (tests, debug).

**Movement noise (`src/game/footnoise.ts`, Step 12):** a `noise` event every 0.45 s while moving (sprint / walk / crouch /
ladder) and on landing. `?debug` shows a fading ring of the radius under you and the last noise in the panel. Crouch-walk
is 1.8 m/s (was 1.5, `FPS.crouch`).

**Vaulting (`rules/vault.ts`, Step 13):** jump while facing something 0.45-1.25 m high within ~1 m: `findVault()` plans
over it (if it drops again within 1.6 m) or up onto it (the parapet from the fire step). `FpsPlayer.startVault()` (engine,
small addition) moves you along `vaultArc` in 0.55 s, tucked (crouched) in the middle; costs stamina, makes a landing
noise and a scrape. Back from the parapet into the trench is just walking off the edge.

**Camera and aim (Step 14):** shoulder swap on X / phone ◧ (top right) / d-pad left-right, saved as `settings.leftShoulder`;
third.ts eases `sideK` across, and its existing wall test keeps the camera out of the trench walls. Aiming over the shoulder
zooms per gun (`HeldState.aimFov` = the gun's `adsFov` + 4, max 56). Settings: Look speed aiming (x0.7 default; replaces
the old fixed x0.5 for touch aiming), Touch look speed, Controller look speed, Camera on left shoulder.

**Downed and revive (Step 15):** at 0 health in Hold the Line you go down (`game.goDown`): crouched crawl at 35% speed,
switched to the revolver (`vm.switchTo`), no sprint / jump / melee / use, red-grey edges and a bleed-out count
(`hud.setDowned`), sound muffled (`audio.muffle`, a master low-pass in mixer.ts), heart pounding. `squad.sendMedic()` sends
the nearest free man within 70 m: he runs over (`Soldier.errand`), kneels 4 s, you get up with 40 hp, he runs back. Nobody
can come, or you bleed out: game over ("Times downed" on the card). Hits while down cost bleed time. Events:
`playerDowned`, `playerRevived`. `game.selfRevive` = Second Wind (Step 29).

**Interaction (Step 16):** everything usable registers with `game.interact.add({id, at, radius|inReach, enabled, label,
button, cost, hold, use})` (src/game/interact.ts). Of what is in reach, the one you face wins (rules/interact.ts, tested).
Hold-to-use shows a ring (`hud.setHold`). Mounted guns and pick-ups use it now (`registerUsables` in game.ts); doors,
buys and the wall chalk (Steps 19-25) should too. Keys: E or F, phone context button, controller LB (X stays reload).

**Controls and haptics (Step 17):** desktop keys live in src/engine/keymap.ts (`DEFAULT_KEYS`, plus fixed extras: arrows,
Ctrl, F, 1 / 2, Esc). Settings > Keys rebinds one (a key already in use swaps over). `input.device` says what was used
last (kb / touch / pad) and `input.buttonName('use')` gives the right name for prompts (E, LB...). Controller layout and
names: gamepad.ts `PAD_MAP` / `PAD_NAMES` (grenade = RB, ready for Step 51). Phone: Settings > Move stick on the right
mirrors the whole layout (`.touch.mirror` in style.css; button labels sit in a <span> so they flip back), Button size
small / normal / large (`scale`, anchored to each button's corner). `npm run touch-layout` (needs the preview server on
47330) checks 360x640 and 430x932 both ways round for overlaps; `--shots` saves pictures to reference/touch/.
Vibration: engine/haptics.ts, at most 8 a second, on heavy guns / hits / going down / your kills; Settings > Vibration.

**First-time tips (Step 18):** src/game/tutorial.ts shows the five tips in rules/tips.ts (move, fire, reload, use, melee)
when each is useful, one at a time, each until you do the thing or 9 s pass. Seen tips are saved in `tipsDone`
(save.ts); How to play > "Show the tips again next game" clears them. Off with ?test. Texts follow the device and the
player's own keys. A new tip later: add it to `TIPS` and `tipText`, and mark it done where the action happens.

**Pay (Step 19):** src/game/economy.ts. `game.wallet` (`Wallet`: pay, earned, spent; `earn`, `spend`, `canAfford`).
Every purchase must go through `wallet.spend(cost, why)`, which returns false and takes nothing if you can't afford it.
`wirePay` pays your own hits (once per trigger pull) and kills from the bus in Hold the Line; each change is a `pay`
event. ?debug: M gives +5000 Pay (P is pause, so not P as the plan said).

**Pay on the HUD (Step 20):** `hud.showPay / setPay / payFloat` (hud.ts), `.pay` in style.css: above the ammo on desktop,
top right on sideways phones, under the health bar upright (under the ammo when the stick is on the right). Awards
close together add into one floating number; spends float red. Wave report and game-over card show Pay earned.
The tutorial's tip box is `.coach` (`.tip` is the HUD's own "Reloading…" line).

**Barricades (Step 21):** rules in src/game/rules/barricade.ts (`BARRICADE`: where, layers, tear times by kind, repair
time, share of zombies that go for one, climb speeds, Pay cap per wave; `Barricades` state, tested). Looks and falling
bags: src/game/barricades.ts (`game.barricades`; 2 draw calls: instanced bags, merged frames). The horde gets
`horde.barricades` hooks in Hold the Line: zombies pick one at spawn (`goals`), shuffle to it, `tear` state pulls a
layer every few seconds (or swipes at someone right behind it), then climb through fast; others climb the parapet
anywhere at about half speed. Rebuild: hold use on the fire step within 1.5 m (interact usable `barricade<i>`).
Squad shoots tearing zombies before advancing ones. ?debug shows the layers; `horde.debugSpawn(kind, x, z, goBarricade)`.
Sandbags everywhere now use 4 lengthwise segments (80 triangles), to pay for this.

**Gates (Step 22):** rules in src/game/rules/gates.ts (`GATES`: which spans start open, the gates, their cost and what
they open; `GateState`, tested). src/game/gates.ts builds each gate (plank barrier, a collision box pushed into
`map.walk.boxes`, removed on opening), registers a BUY usable (Pay through `wallet.spend`), and topples it when bought.
`horde.limits = gates.state` in Hold the Line: zombies spawn only in front of open spans and stay inside the open stretch
in the trench. The test gate shuts off the west end of the line at x = -52 (750 Pay). Open gates last one game.

**Trenches behind (Step 23):** shape and routes in src/game/rules/trenchnet.ts (`NET`: comm-trench centre line,
support trench, breach, floor, `slots` kept for the rack / ammo / tonic / generator, share of zombies from behind;
`netRects`, `netWalls`, `netGraph`, `route`, `clampToNet`, tested). map.ts cuts them into the ground (the back ground
grid gets the trench edges as grid lines, cells inside are left out), splits the fire trench's back wall at the way in,
builds walls / posts / floor / duckboards / lanterns / the breach slope, and `groundAt` / `inTrench` know them.
Gate `comm` (1000 Pay, rules/gates.ts, `facing: 'z'`) at the way in opens area `support`; then ~30% of zombies come
from behind (`horde.behind`): to the breach, down the slope (`climb` with `down`), then `path` state along the route
graph to the fire trench (or to you, if you're back there). Squad soldiers don't shoot at anything behind the back wall.
?debug: `horde.debugSpawnBehind(kind, x, z)`. `npm run perf` has two new views (support, comm).
Sandbag chunks are now 10 m, plain boxes past 18 m (busy-wave headroom).

**HQ dugout (Step 24):** shape in src/game/rules/dugout.ts (`DUGOUT`: stairs, doorway, room, `slots` for the
Armourer's Bench and a Field Tonic; `dugoutFloor`, `underRoof`, tested). map.ts: `groundAt` / `inTrench` know it, the
stair cut is a hole in the back ground, the support trench's back wall is open there, and the ceiling lantern is one of
the lanterns fires.ts lights. src/game/dugout.ts builds the open cut, steps, doorway and blanket (gathers aside when
bought), and the room (walls, frames, bunks, map table, telephone, gramophone, candles) as a handful of merged meshes,
drawn only from inside or within 5 m of the door (`areas.add`, enclosed). Gate `hq` (1250 Pay) is a door at the
doorway. Under the roof the sound is fully boxed in (soundscape.ts) and there's no rain (`atmo.indoors`).
Note: the dugout is under the open ground at x -16..-8, z 44..51; nothing walks on the surface there now (zombies from
behind come to x 12..36), but `groundAt` there is the room floor.

**Ruined farm (Step 25):** shape in src/game/rules/ruin.ts (`RUIN`: a walled compound x -42..-20, z -66..-55, two
farmhouse rooms and a barn split by inside walls with doorways, one door at x -24 facing the x -21 wire lane, five
`breaches`, `slots` for the Quartermaster's Crate, a rack, a tonic post, the cellar hatch and the fire; `dropBias` for
Step 31; tested, including a walk round the inside walls). It replaces the lone farm wall: field.ts builds it into
the field's existing stone / posts / hulk meshes (bricks have a world-space brick texture), so it adds no draw calls.
The ground inside is levelled (`outsideHeight` blends to a flat floor). Collision: every wall stretch is a box 2.4 m
high, so nothing in it can be vaulted. src/game/ruin.ts (`RuinDoor`): a concertina coil across the door with a box
behind it; gate `ruin` (1500 Pay, `kind: 'wire'` in rules/gates.ts) is bought with the use key from either side, the
coil springs apart and the box goes. Inside it's very dark: fog thickens and sky / moon / environment light drop
(`RUIN.dark`) as you go in; the fire inside is one of the lanterns fires.ts lights. Zombies (waves.ts): while you're
inside (`horde.ruinHot`), 60% of new ones come out of the fog all round the ruin; any going for you climb in over the
nearest breach (`hops`, 1.5 s) or walk in at the cut door, keep inside the walls and go round by the inside doorways
(`ruinWaypoint`); others walk round the ruin, not through it (`skirtRuin`). `npm run perf` has views ruin and ruin-out.

**Weapon racks (Step 26):** rules in src/game/rules/racks.ts (`RACKS`: prices, ammo at half price, carry 2 guns,
ammo box 50 Pay in Hold the Line, and the four spots: rifle at x -9 and shotgun at x 21 on the fire trench's back
wall, revolver in the support line, Lewis gun in the ruin; `rackOffer`, `afterBuy`, tested). src/game/racks.ts builds
each rack (plank board, the gun on two pegs, its outline chalked round it, traced from the gun's own triangles) as one
baked mesh (pickups.ts `bake`), and registers a BUY usable that works only once its area is open. Buying a gun when
you carry two swaps out the one in your hands (`vm.takeGun`); at a rack for a gun you carry, you buy a full load. In
Hold the Line the free Lewis gun and shotgun are gone (`pickups.setFreeGuns`); their boxes stay as ammunition.
Note: the free top-up of spare ammo between waves (`vm.resupply`) is unchanged for now; balance is Step 98.

**Quartermaster's Crate (Step 27):** rules in src/game/rules/crate.ts (`CRATE`: 950 Pay, 3 s roll, 10 s to take,
moves after 4-9 uses, the weighted `table`, three `spots`; `pickGun` never gives a gun you carry; `CrateState` is the
whole idle / rolling / offer / sinking / rising cycle, tested with a seeded roll, including the odds over 100 000 rolls).
src/game/crate.ts: the crate (baked box, a stencilled lid that swings open), one baked mesh per gun shown above it
while it rolls and on offer, a red flare sprite beside it, and the sounds (lid creak, ticks, slam + a whistle down the
line, a gurgle as it sinks). Taking the gun works like a rack (swaps out what you hold if you carry two). It only moves
to spots in open areas; the HUD says when it has moved. Rare guns join the table when Steps 38-41 make them.

**Field generator (Step 28):** rules in src/game/rules/power.ts (`POWER`: hold 3 s, cough time, how fast the lamps
come on, where the lamps hang; `PowerState` with `on`, `lampOn`, `objective`; tested). src/game/generator.ts: the
generator at `NET.slots.generator` in the support line (baked body, a spinning flywheel, a collision box), the hold-use
START prompt, two coughs (`engine_cough`) then the running loop (`engine`; both made in code in sfx.ts), and 17
electric lamps along the fire trench and support line (2 instanced meshes + 1 cable line, so 3 draw calls) that come on
outward from it; each joins fires.ts's lantern list (`addLamp`) so the 2 nearest light up for real. Steps 29, 30 and
32 check `game.generator.power.on`. HUD: `hud.setObjective` shows "Start the generator" (top left; on phones under the
pause button) in Hold the Line until it runs; tools/touch-layout.cjs checks it too.

**Field Tonics (Step 29):** rules in src/game/rules/tonics.ts (`TONICS`: the six tonics with price, blurb, badge
letters and colour; `numbers` behind them; four `posts`, one per area; `rollPosts` puts four different tonics on
them each game; `TonicSet` buys (power first, then Pay), loses them all, and gives the `effects`; tested). src/game/
tonics.ts: each post (baked post + bottle crate, a painted name board that glows with power, a bulb), the DRINK prompt
("no power" before the generator runs), cork / gulp / breath (made in code in sfx.ts) and `vm.drink` (gun down, a bottle
up, tipped, tossed). game.ts `applyTonics`: reload speed (`vm.reloadMul`), sway and kick (`vm.swayMul`, `vm.kickMul`,
combat's camera kick), stamina (`drainMul`, `refillMul`), Iron Ration in `hurt`, Second Wind as `selfRevive`, Pack
Mule as `game.carry` (racks and crate use it; `vm.dropTo` drops the third gun when it's lost). Downed: all lost.
Badges sit above the health bar (beside it on phones).
Draw calls: each post is 3 (body, board, bulb); mid5 is at ~251 of 270, so later steps should merge where they can.

**Armourer's Bench (Step 30):** rules in src/game/rules/armourer.ts (`ARMOURER`: 5000 Pay, 4 s work, 15 s to take
it back or it's gone, and one upgrade `lines` entry per gun: name, damage scale, magazine, spare, report pitch;
`upgrade(def)` makes a new GunDef with `upgraded` and `pitch`; `BenchState`; tested). src/game/bench.ts: the bench
against the dugout's west wall (baked; a spinning grinding wheel, sparks as Points, a lamp lit with power), drawn only
with the dugout room (`areas`, as is the dugout's tonic post). Hand over the gun in your hands (not your only one):
`vm.handOver`; take it back: `vm.receive` swaps in the upgraded def (combat reads damage, name, magazine from it; the
report plays at `pitch`), darkens the gun's materials and adds a glowing front sight. A gun that leaves your hands for
good (rack, crate, Pack Mule lost) goes back to plain (`vm.forget`).

**Drops (Step 31):** rules in src/game/rules/drops.ts (`DROPS`: 4% of your kills, at most 4 a round, 12 s apart,
twice as likely in the ruined farm; they lie 30 s, flash from 20 s; six kinds with weights and what the officer says;
`DropRules`, `Buffs`, `dropShow`; tested). src/game/drops.ts: a pool of 6 sprites, each a painted medallion over a
glow, bobbing; walk into one to take it (`Game.takeDrop`). Resupply fills every gun; Double Pay sets `wallet.bonus`
(drop pay itself is never doubled); Sharp Steel sets `combat.sharp` (every hit kills, bayonet too); Rapid Fire sets
`vm.rapid` (rifle and shotgun skip the bolt/pump, 0.2 s between shots); Barrage walks 10 shells (`sound.strike`)
along no-man's-land and kills everything out past the front wall (not in the ruin) for 400; Sapper's Work rebuilds
every barricade for 200. Timed ones show as emptying rings top centre (`hud.setBuffs`). ?debug O drops one in front
of you. Perf: mid5 measured 471k / 258 this time (it was 423k / 247 at Step 30: it moves with how many zombies are
up), so it is near the budget; later steps should merge draws.

**Traps (Step 32):** rules in src/game/rules/traps.ts (`TRAPS`: prices, run and cool-down times, where each is,
damage; `TrapTimer`, `buyTrap`, `trapLabel`, `inLiveWire`, `inPetrol`, `Ticker`, `MineField`, `mineHurt`; tested).
src/game/traps.ts (`TrapsScene`): the electric wire's switch box on the fire trench back wall (x 12; red lamp while
live) makes the nearest wire belt between x -16 and 16 live for 25 s (1000, needs power, 60 s cool-down): arcs
(one LineSegments) and sparks (one Points), a crackling hum (`zap`), and every zombie in the belt dies. The petrol
trench: a valve inside the ruined farm by its door (1000, 20 s, 60 s cool-down) floods a channel across the farm
in front of the back breaches; after 1.2 s it burns (flame quads, `Quads` from fires.ts; `whoosh`, `blaze`) and
burns everything standing in it. Spring mines: a box on the back wall (x -7; 750 for 4, then 60 s till the next
box); out past the front wall a use prompt puts one down 0.8 m ahead (not in the ruin, 2 m apart, 8 at most); a
zombie near one sets it off (`spring`), it jumps and bursts (soundscape `strike`): dead inside 2.5 m, hurt to 5 m.
All of them hurt the player and the squad too (`Game.updateTraps`). Trap kills are `by: 'trap'` and pay nothing.

**Rules core and simulator (Step 33):** the game's numbers now live in plain files under src/game/rules/ that the
game reads and the simulator shares: `guns.ts` (GUNS, GunDef; src/game/guns.ts re-exports them and builds the
models), `zombies.ts` (ZOMBIES: health, limb health, pace, crawl pace, blow damage and rate, wire slow),
`squad.ts` (SQUAD: men, range, rate, aim, magazine, reload, head share, damage; REVIVE; `squadHitChance`,
`squadHitPart`, `squadDamage`), `pay.ts` (PAY, killPay), `player.ts` (PLAYER health and regen, DOWN), `waves.ts`
(WAVES gained break lengths, spawn gaps, spawn distance and `maxAlive` per perf tier), plus the barricade, drops,
tonics, racks and gates rules from earlier steps. Nothing in the game changed. `npm run sim` (tools/sim.ts) plays
Hold the Line with no graphics: `npm run sim -- steady 500 7` = one model, 500 games, seed 7. Models are in
`PLAYER_MODELS` at its top (idle, steady, good). It is one-dimensional (x along the line, metres out front), with
the real wave makeup, wire, barricades, climb, the squad's shooting, blows, going down and being revived, Pay,
buying (racks, the farm, tonics), repairs in the breaks and drops; it doesn't model walking about, gates other
than the farm, the crate, traps or mounted guns. Check against Dec 10 (200 games each, seed 1): idle is overrun
at wave 6 (10%: 5, 90%: 9) where Dec 10 said 4-5, so the sim is about a wave kinder to an idle player; steady
holds 37-40 waves (Dec 10: 10+), good survives the 40-wave cap every time. Results file: reference/balance.md
(Step 34).

**Round scaling (Step 34):** src/game/rules/rounds.ts (in rules/ with the rest of the rules core, so the simulator
reads it too; the plan named src/game/rounds.ts): `ROUNDS` and `roundSize`, `tanksIn`, `runnerShare`, `healthMul`,
`maxAliveFor`, `specialsFor`, `roundMakeup` (tested for rounds 1-1000). rules/waves.ts now holds only the timing
(WAVES) and re-exports the round functions under their old names (`waveSize`, `waveMakeup`). The horde gives each
zombie `healthMul(round)` of its health when it comes out of the fog (limbs unchanged) and keeps at most
`maxAliveFor(round, phone cap)` up. Health: +0.5% a round to round 10, +1.2% after; counts: +4 a round to round
10, +1.5 after. The specials have their slots (Howler 8, Gasbag 6, Stalker 12, Brute 10; share 0 till their
steps). `npm run sim -- report 50` writes the tables in reference/balance.md: steady median round 45, the same as
Step 33's uncapped baseline; idle 6. Steeper health was a cliff (see balance.md).

**The Signal Quest (Step 35):** rules in src/game/rules/signal.ts (`SIGNAL`: the four parts, the four places with
their possible spots, the telephone, glint and pick-up distances, hint lines, the ending's timings; `placeParts`
shuffles the parts over the places and picks a spot in each, every game; `SignalState`: hunting, calling,
answered; `dawnLift`; tested). src/game/signal.ts (`SignalScene`): the parts as small baked objects (the cellar's
stays out of sight: hold use at the farm's hatch to search), a dead officer across the wire (baked, drawn only
within 45 m), the field telephone on the fire trench back wall (x 26.6), and a twinkling glint over a part still
lying about when you're within 7 m. Nothing on the HUD points at the parts: in the breaks a man says a hint every
40 s (`Game.updateSignal`). Hand all four over at the telephone (hold use) and the objective line says to hold out;
when the next round ends the operator calls, 36 shells walk across no-man's-land over 6 s killing everything out
past the front wall (not in the farm), then "Signal sent": the fog thins and goes a dawn grey for 10 s
(`Game.dawn`) and the game goes on. The game-over card gets a medal row, "Signal sent / Mentioned in despatches".
?debug I puts the next part in front of you (P is pause). Event: `signalSent`.

**Weapon data (Step 36):** everything about a gun lives in `GUNS` (src/game/rules/guns.ts): magazine, rate, damage
by part, falloff (`start`/`end`/`min`; min 1 = none, as now), spread and the extra spread when moving, reload, range,
penetration (`pen`, used from Step 37), mobility, noise (radius, loudness), ammunition family (`AMMO`: rifle,
pistol, shell, drum, fuel, cell), rack price, Crate weight, and the shot's feel (`fx`: volume, shake, flash, smoke,
gore range). `RACKS.price`, `CRATE.table` and `NOISE.gun` are built from it; combat.ts reads only the table
(`gunDamage`); the simulator uses the same `gunDamage`. The mounted gun's numbers are `HMG` in emplacement.ts.
Tested in guns.test.ts (every field, the right ammo, old prices and odds unchanged).

**Bullets go through (Step 37):** after a body hit the round carries on if the gun's `pen` allows (rifle 2, LMG 2,
mounted HMG 3, revolver 1, shotgun pellets 0), doing 35% less each body (`PEN.loss`, `passDamage` in rules/guns.ts;
combat.ts re-traces skipping the bodies already hit). Pay: one trigger pull pays a hit once per zombie and at most
`PAY.maxHitsPerShot` (3) hit awards (`ShotPay` in rules/pay.ts; `zombieHit` events carry the zombie's `uid` as
`target`). Kills always pay.

**Two new guns (Step 38):** a self-loading pistol (`semi`: 7 rounds, quick reload, quieter, one-handed; its slide
runs back each shot and stays back when empty) and a trench submachine gun (`smg`: 32 rounds, fast, falls off past
15 m, a magazine out to the left, a cocking knob on the right). Numbers in `GUNS`; models `buildSemi`/`buildSmg`
in guns.ts (772 and 1,600 triangles); `HOLD` in viewmodel.ts holds every gun's hip and sight places; `feed: 'box'`
guns share one magazine reload (out, fetch, in, rack the slide if it ran dry; `mag_out`, `mag_in`, `slide_back`,
`slide_fwd` code-made sounds); `hold: 'one'` guns are held like the revolver in both views. Racks: the pistol on
the fire trench back wall (x -27, 750), the submachine gun on the support line front wall (x -16, 1400); both in
the Crate (weights 16, 22). Upgrades: "Sergeant Major", "The Street Sweeper".

**Scoped rifle (Step 39):** `scoped` in `GUNS` (5 rounds, clip-loaded like the rifle, 170 body damage, passes 3
bodies), from the Crate only (weight 6, the rarest). Model: the rifle with a side-mounted telescope (`buildScoped`).
Aiming: past `SCOPE.showAt` of the aim the gun is hidden and the HUD draws the scope (`.scope`: a round lens, black
beyond, a post and side bars; the crosshair hides); the view zooms to 15°. It sways with breathing (`scopeSway`,
added to the camera through `FpsPlayer.aimOffset`, so shots follow it); for 2.5 s after settling in it holds nearly
still, costing 9 stamina a second (`ScopeSteady`), then the sway returns, bigger when winded. First person only (over
the shoulder it zooms to 19° without the lens). Phone: the aim button. Rules and tuning: `SCOPE` in
src/game/rules/scope.ts (tested). Upgrade name: "Long Silence".

**Grenades (Step 40):** rules in src/game/rules/grenades.ts (`GRENADES`: hand grenade 4 s fuse, stick grenade 4.5 s,
bigger blast, shorter throw; start 2, +2 each round from wave 2, max 4; `blastDamage` (certain death inside
`kill`, falling to 0 at `radius`), `selfDamage`, `GrenadeBag`, `throwVelocity`, and the flight `stepGrenade` / `arc`
on the map's height field, so it bounces off the trench floor and walls; tested). Hold the grenade button (G,
controller RB, phone ✸ with the count on it): the pin comes out (the fuse is burning: cook it), the arc and a ring
where it lands show; let go to throw. Held past the fuse it goes off in your hand. The blast (`Combat.blast`) hurts
by distance, tears off limbs close in (gore setting respected), pays as an explosive kill, shakes the camera, makes
a big `noise`, and a small flash, mud spray and smoke (`Barrage.grenade`). Models made in code (src/game/grenades.ts,
`GrenadeScene`). A box of stick grenades on the fire trench back wall (x -3.4) swaps which kind you carry. The HUD
shows ●●○○ under the gun name. Note: the plan named controller LB, but LB is already "use"; grenades stay on RB.

**Flamethrower (Step 41):** `flamer` in `GUNS` (100 fuel, refilled only from the Crate, weight 5; `feed: 'fuel'`).
Rules in src/game/rules/flame.ts (`FLAME`: 7 m reach, a 13° cone that widens close in, 70 damage a second in the
stream, then 4 s of burning at 32 a second; burning zombies can light others they touch (`spreadChance`), but a
zombie that has just burned can't catch again for `immune` s; `inCone`, `Burns`; tested). Burning zombies run in a
panic and lurch side to side (zombie.ts `burn`). Effects in src/game/flame.ts (`FlameScene`: the stream as
billboards, flames on bodies, one shared fire light, and at night the fog turns orange near a fire). Armourer
upgrade: Dragon's Breath (double damage). perf-check has a `burn` view (a crowd all alight, stream firing).

**Melee weapons (Step 42):** rules in src/game/rules/melee.ts (`MELEE`: the rifle butt plus `bayonet`, `club`, `spade`,
each with reach, swing cone, timing, damage, stamina, `hits` (the club takes two), `stun` (the club knocks a zombie flat
for 1.6 s: zombie.ts `knockDown`), `dig` (the entrenching tool rebuilds barricades in half the time), sounds and price;
`pickTargets`, `meleeFor` (the bayonet only works on a gun in `BAYONET_GUNS`, otherwise you strike with the butt),
`meleeOffer`; tested). You carry one; take another and yours goes back on its rack. Racks (`MELEE_RACKS`, drawn by
racks.ts): bayonet 500 Pay (fire trench back wall, x 3), trench club 900 (x 16), entrenching tool free (support line
front wall, x -11). Models in src/game/meleemodels.ts. First person: the bayonet shows fixed under the rifle's muzzle
and the melee becomes a straight thrust; with the club or spade the gun drops away low left and the right hand swings
the tool (viewmodel.ts `poseTool`). New code-made sounds: `stab`, `chop`. Not done: third person still shows the
rifle-butt jab for every melee weapon. In Last Stand the entrenching tool is to be found by looting (Step 59).

**Storm Coil (Step 43):** `coil` in `GUNS` (12 cells, 36 spare, from the Crate only, weight 2: the rarest). Rules in
src/game/rules/coil.ts (`COIL`: the arc goes to the zombie best lined up with your aim within 32 m, then jumps to the
nearest one it hasn't touched within 7 m, up to 5 bodies, keeping 82% of the damage each jump; `chain`, `bolt`;
tested). What it kills crumbles: a puff of ash and it sinks into the mud. Armourer: Thunderhead (`COIL.upgraded`: 8
bodies, 10 m jumps, more damage). Model: `buildCoil` in guns.ts (brass frame, glass tube with a glowing core, copper
windings, a forked emitter, a cable to the backpack, a glass battery cell as the magazine). Arcs: src/game/coil.ts
(`CoilScene`: one line-segments draw for the cores and one points draw for the glow, re-jagged as they flicker). It
borrows the flamethrower's single light (turned blue-white) so there is no extra light. perf-check has a `coil` view.
Not done: the Signal Quest reward option (the plan says "or"); the backpack battery isn't drawn in third person.

**Weapon mods (Step 44):** rules in src/game/rules/mods.ts (`MODS`: bayonet lug 400 (shotgun, SMG: lets the bayonet
fix on), short scope 1200 (rifle, SMG: aim zoom ×0.7, aimed spread halved), larger magazine 1000 (semi-auto pistol, SMG,
LMG, Storm Coil: ×1.5 rounds, more spare), sling 500 (most guns but the slung rifles: swaps in 55% of the time), muzzle
cap 800 (most guns: 30% of the flash, 60% of the noise radius, quieter); `applyMods` stacks them in a fixed order, each
once, on top of the bench's upgrade; tested). Bought at the mod shelf on the HQ dugout's back wall right of the
bench (src/game/mods.ts `ModShelf`, one item per mod, use it with the gun you want them on in your hands). Each shows on
the gun (`buildModPart`: a lug and bayonet, a side-mounted scope, a slung strap, a cap over the muzzle; the larger
magazine makes the magazine / pan / cell bigger). Mods stay until the gun leaves your hands for good. The shelf needs no
power (the bench does).

**Loadout and the weapon wheel (Step 45):** you carry 2 guns (3 with Pack Mule), one melee weapon (Step 42) and your
grenades (Step 40). Tap swap (Q, controller Y, phone ⇄) for the next gun as before; hold it past `WHEEL.hold` (0.3 s)
and a small wheel of your guns opens in the middle of the screen (rounds under each name): push the mouse / right
stick toward one, or on a phone drag your finger from the ⇄ button toward it, and let go to take it (the view doesn't
turn while the wheel is open). Rules in src/game/rules/wheel.ts (`wheelPick`, `SwapHold`; tested); the HUD's
`setWheel`; game.ts `updateWheel`. A gun that leaves your hands (bought over at a rack or the crate, Pack Mule's third
gun) is now dropped at your feet as it was (rounds, upgrade, mods) and can be picked up again (src/game/ground.ts
`GroundGuns`, up to `GROUND.max` 4 lying about; the oldest goes). NEEDS PHONE TEST: the wheel's drag on the ⇄ button.

**Zombie sight (Step 46):** rules in src/game/rules/perception.ts (`SIGHT`: a 100° cone; range from the fog, about 30 m
in thick night fog, 60 m under a flare; crouched ×0.35 (about 10 m in the dark); firing ×1.6 for 1.2 s; a fire nearby
adds up to 20 m; crouched or down in the trench below the parapet ×0.3; standing up on the fire step ×1.15;
`sightRange`, `canSee`; tested). src/game/perception.ts works out the player's visibility each frame
(`playerVisibility`); waves.ts checks each advancing zombie's cone. A zombie that sees you remembers for 6 s
(`zombie.aware`, `seenX/Z`): only then will it come for you out in no-man's-land or steer toward you. Zombies that see
or hear no one (you, or the men standing on the fire step within their range) shuffle at 80% pace toward the trench,
so waves still arrive. ?debug: the 5 nearest zombies' sight cones on the ground (red: has seen you), and the debug panel
shows "seen from N m". Checked headless: crouched 16 m in front of a zombie, unseen; standing, seen; crouched under a
flare, seen; crouched behind the sandbags 6 m from it, unseen. The simulator doesn't model sight (median unchanged).

**Zombie hearing (Step 47):** every `noise` event (gunshots 80–150 m by gun, grenades, the flamethrower and the coil,
footsteps) goes to `Horde.hear`. Each advancing zombie in reach works out how loud it was where it stands (loudness
falling to nothing at the radius) and turns toward it if that beats what it heard before, faded over 8 s
(`heardStrength`, `fadedStrength`, `louder`, `heardRadius` in rules/perception.ts, `HEARING`; tested). A sound out in
the open: they walk to it, and listen again when they get there (within 3 m). A sound in the trench: they make for the
barricade nearest it. Made below the parapet, a sound's radius is cut 30%; a muzzle cap cuts it 40%. Flares and shell
bursts are ignored (`HEARING.ignore`: the barrage never stops, and they'd wander off). Checked headless: one rifle shot
from a hidden spot out in the open turned every advancing zombie from 49–95 m away toward it.

**Hordes (Step 48):** zombies from the fog now come in packs of 4–15 (rules/packs.ts `PACKS`, `packSize`, `packSlot` /
`slotAt` (rows of 3, 1.7 m apart, behind the leader), `followPace`; tested). waves.ts: a new pack starts with a leader
spawned as before; the next zombies spawn in their places behind it until it's full. Followers steer for their place
and keep to the leader's pace (hurrying when out of place), take the leader's barricade, and break ranks 9 m from the
trench or when they see you. A leader that hears something loud (0.3+ where it stands) pulls the packs whose leaders
are within 40 m to the same sound. Steering stays constant-time per zombie (followers reuse their leader's heading).
Measured headless (slow software CPU): the whole horde's update 0.7 ms median / 1.5 ms p95 with 15 zombies (the test
couldn't load more than 15 bodies in time; separation grows with the square, so about 3 ms with 34). Not done: packs
drifting between rounds is for Last Stand (Step 56+), which doesn't exist yet. The simulator doesn't model packs.

**Master plan (Dec 11):** `FOGLINE_MASTER_PLAN.md` (100 steps in 4 milestones) and `PROGRESS.md` (where it's up to, and the Next up line).

**Paths (Step 49):** one route graph now covers the fire trench, the communication trench, the support line and the HQ
dugout (down the stairs, through the doorway, into the room): rules/nav.ts `buildNav`, `navRoute` (only through open
areas), `nextPoint`, `clampToNav`, tested. Zombies behind the line (waves.ts `followNet`) keep their route and work it out
again every `NAV.repath.near` s when close, `far` s when far, instead of every frame. A zombie in the fire trench whose
target has gone over the top walks to the front wall below them and climbs out slowly, already aware of them.
Checked headless: a zombie in the support line walked down into the dugout to the player; one in the fire trench climbed
out after the player 10 m into no-man's-land. Sim median still 45.

**The Howler (Step 50):** a tall, gaunt special in a long torn coat with a dropped, ruined jaw (recipes/zombie_howler.json,
built with the forge: `FORGE_ASSETS=<character-forge>/assets python3 tools/forge/forge.py recipes/zombie_howler.json`;
36k / 10k / 4k triangles). From round 8 (`ROUNDS.specials.howler`: 2.5% of a round, at least 1, at most 2). It walks
alone out of the fog and hangs back `HOWLER.keep` m from the player, side-stepping, never into the trench; when it can
see the player it stands, throws its head back and screams (code-made `howl` sound): a `noise` that every pack in
160 m turns to, a `howl` event that stuns the player within 8 m (blurred view, aim drags, up to 2.5 s), and 3-6 more
called out of the fog behind it (they come already heading for the player). After 3 screams it comes in like the rest.
70 health; a head hit always takes its head off, and the head always bursts. `?debug` key H spawns one 35 m out.
Sim: the steady player shoots Howlers first; median still 45.

**The Gasbag (Step 51):** a short, bloated special (recipes/zombie_gasbag.json, 30k / 8k / 4k triangles) with lumpy gas
sacks bulging from its chest and belly (gas.ts `addSacks`: five spheres merged into one mesh on its spine bone, one draw
call). Slow (0.55-0.7 m/s), 160 health. From round 6 (`ROUNDS.specials.gasbag`: 3% of a round, at least 1, at most 3).
It bursts when it dies or gets within `GAS.reach` m of someone (that kills it): a yellow-green cloud (rules/gas.ts
`GAS.cloud`: 4.2 m, 10 s, thinning over the last 2.5 s) drawn from its own pool of 72 soft puffs (one draw call, none
when the air is clear). Breathing it hurts (`GAS.dps` 7 a second at the thick of it, quietly, a bit at a time), you
cough (code-made `cough` sound) and the aim shakes, and the view takes a sickly tint (`.gas-tint`). Zombies are immune.
Shoot it out front; knifing it bursts it in your face. `?debug` key B spawns one 20 m out. Sim: a burst beside you costs
a few seconds of gas; median still 45.

**Gas rounds (Step 52):** the first between rounds 6 and 8, then every 6-8 (rules/gas.ts `GAS_ROUND`, `nextGasRound`;
the horde keeps `nextGas`). A siren and a struck shell-case gong (both code-made), "Gas! Gas! Gas!", and only Gasbags
(35%) and runners come, 0.6 x a normal round (`gasMakeup`). The gas rolls in with the fog over 8 s (`roundGas`): the
fog turns yellow-green, big low banks of gas drift past (from the same 72-puff pool, so no extra draw calls), the view
takes a tint, and without a mask you cough, the aim shakes and you lose `GAS_ROUND.dps` (1.6) health a second. When the
round is won the gas clears over 6 s and a Resupply crate drops in front of you. Gas mask: hangs on the dugout's back
wall (750 Pay; gas.ts `buildMask`, four draw calls), or take one off a fallen squad man. Carried, it goes on by itself
in gas: no damage, no cough, and you see through two round eyepieces (`.mask-view`). `?debug` key U: the next round is a
gas round. Sim: the steady and good players buy a mask after the shotgun; median still 45.

**The Stalker (Step 53):** a fast, low, skinny special (recipes/zombie_stalker.json, 32k / 9k / 3.5k triangles) that
runs tipped forward and hunched (`STALKER.lean`, the sprint clip). From round 12 (`ROUNDS.specials.stalker`: 2%, at most
2). It walks alone out of the fog, circles the player 16-26 m out for 3-7 s, then rushes in; at 11 m it growls (the
warning, code-made `growl`), at 5.5 m it leaps (an arc that clears the parapet) onto the player. Aimed at (the player
aiming or firing within 6 degrees of it) it jinks sideways, then can't again for 1.4 s. Landing on the player pins them
(game.ts `updatePin`): no moving, the view dragged down onto it, 9 health a second; 6 presses of fire or melee throw it
off (it lands on its back beside you, stunned 2 s), squad men shoot a pinning Stalker first, and 4.5 s pinned puts you
down. Legs shot off, it crawls like any other. `?debug` key L spawns one (J stays for "jump to dawn", Step 56). Sim: a
pounce costs a few seconds of bites and half the shots at one out front miss; median still 45. NEEDS PHONE TEST: tapping
FIRE / MELEE fast enough to get free on a phone.

**The Brute (Step 54):** from round 10 half the tanks come armoured (`ROUNDS.specials.brute`: its share is the share of
tanks; rules/brute.ts `BRUTE`): a trench helmet (80), a steel chest plate (170) and two shoulder plates (60 each), made
in code (brute.ts `buildArmour`) and fixed to the tank's bones. A bullet or a blow on a covered part strikes the steel
instead (`Zombie.armourHit`: sparks and a ping, the round stops there; fire, grenades and shells go round it); a piece
shot through comes off and falls to the mud with a clang (`ArmourFalls`), and goes back on when the zombie is reused.
The charge: in the open it charges its barricade (breaks it in one hit); in the trench, whoever it's after along the
line (3.5-14 m, in the clear). It rears up and roars for 1 s, then runs straight at 7.5 m/s for up to 16 m; a hit does
28 and knocks the player flat for 1.3 s (no moving or shooting); run into a wall, the end of the open line or the
parapet and it stands dazed 2 s. 7 s between charges. `?debug` key T spawns one. Sim: armour soaks shots, the charge
breaks barricades and hits in the trench (sidestepped 40% of the time); median still 45 (tanks now 33% of deaths).

**The Mudborn (Step 55), the boss:** rises out of the mud 24 m out on round 15 and every 10 rounds after
(`ROUNDS.boss`; everything else in rules/mudborn.ts `MUDBORN`), 6 s into the wave. Its round's ordinary wave is cut
to half (boss rounds fall on big pushes; `bossMakeup`), and the round isn't over till it has sunk back (`Horde.bossUp`).
Made in code (mudborn.ts: lumpy mud, barbed wire, a helmet and a rifle sunk in it; no skeleton, each limb a group
the code swings): about 32k triangles near, 6k past 32 m (the light set swaps in), ~10 draw calls while it's up.
It walks in to stand 15 m off the parapet (9 m once under half health), following you along the line, and fights:
- **Mud bombs** lobbed at where you are (every 6 s, 3.8 s when hurt): up to 24 in the middle of a 2.6 m splash, and you
  move at half pace for 2 s; men near it are hurt too.
- **The wire lash** (every 15 s, within 24 m): it raises its left arm and the wire rattles for 1.3 s; then it cracks.
  Standing on the fire step or out in the open, it snares you: 10 damage and held still 2.5 s (you can still shoot).
  Crouched or down in the trench, it misses.
- **The call** (every 22 s): it turns its back for 3.5 s, arms up, and 3 crawlers drag themselves out of the mud
  (`Horde.callUp`, part of the wave).
Two glowing wounds are its weak spots: the chest, and between the shoulder blades (open when it turns to call). A hit
there does x2.5; the mud takes x0.25 (`MUDBORN.weak` / `body`). Grenades and shells hurt it as mud; fire and the
Storm Coil don't. Sharp Steel does x3 to it (it doesn't kill it outright). The men on the fire step fire at it too
(`MUDBORN.squad`). Health 5000 x the round's health multiplier; a health bar at the top of the screen. Killed: it
sinks back into the crater, and a Resupply crate and Sharp Steel come down beside you, with 2000 Pay. `?debug` key Z
raises it now. Sim: shot at whenever nothing's close, bombs and lashes (ducked 65% of the time), crawlers; median 46.

**Last Stand, bare bones (Step 56):** rules in src/game/rules/campaign.ts (`CAMPAIGN`: night length 720 s, 14 nights,
flow gaps quiet/busy, when the night peaks, toughness per night, calm start, dawn; `newCampaign`, `nightDone`,
`nightWave`, `flowGap`, `flowBatch`, `nightDark`, `clock`, `migrateCampaign`, `CampaignStore`; tested). The campaign
is saved under its own key `fogline.campaign.v1` (version 1) at the start of each day (and when a new one starts):
`{ night (next to fight), dead (squad places lost for good), kills }`. Game over in Last Stand wipes it.
- Mode screen: Last Stand (early) starts a new campaign at dusk on night 1. Title: **Continue · Last Stand, night N**
  when a save exists (opens that day's screen). The pause menu's Main menu just reloads; the day's save is kept.
- Nights: `horde.startFlow(wave, { gap, batch })` replaces numbered waves with a steady flow (no wave events, no
  gas rounds, no boss); `nightWave(night)` sets toughness (health, makeup, specials) as a Hold the Line wave number.
  `horde.clearField()` empties the field at dawn. `game.nightT` counts only while playing (paused / unlocked mouse
  stops it). The HUD's wave line shows "Night 2 · 7:41 to dawn" (`hud.setNight`). Simple light change:
  `game.nightLight()` (fog thinner and dawn-coloured, light up near dusk and dawn; Step 57 replaces it).
- Dawn (`endNight`): squad dead counted into the campaign, `squad.dawn()` carries them off (`squad.lose`) and
  patches up the living, the player stands up if down, save, day screen. Events `nightStart`, `dawn`.
- Day screen: src/game/dayscreen.ts (`DayScreen`), placeholder tabs Supplies / Squad (who's left, who's lost) /
  Base / Raids / Orders, **Stand to · Night N of 14**, Main menu (saved). State `campaignDay`: no pause menu there.
- Losing: in Last Stand you go down and can be revived like Hold the Line; bleeding out ends the campaign (Step 77
  will hand over to the next man instead). Pay is hidden and not earned in Last Stand; guns lie free (pickups).
- ?debug J: jump to dawn (`game.debugDawn()`).

**Night, dawn and weather (Step 57):** rules in src/game/rules/night.ts (`NIGHT`: where the phases start, blend
lengths, how dark the small hours get, dawn retreat pace; `WEATHER`: per weather its odds, rain loudness, fog,
zombie sight, footstep reach, mud wear (for Step 73), lightning gaps, banner line; `phaseAt`, `rollWeather` (night 1
always clear), `mixLook`, `lookAt`; new presets `STAND_DUSK`, `STAND_DAWN`, night = the `fogline` preset; tested,
including "no jumps" second by second). `game.nightLight(dt)` applies `lookAt(nightT)` each frame in Last Stand:
fog colour and density, hemi / sun / env strength as a ratio of the stage's night look (so the ruin's darkness
still works), sun and hemi colours, exposure and the sky dome's uniforms. Weather is rolled at Stand to:
`applyRain()` (rain only if Settings > Rain is on; `sound.rainLevel` sets the rain bed's loudness), `feet.mul`
(footsteps), sight x `WEATHER.sight`, fog billboards x `WEATHER.fog`; storms flash (`bolt`) with thunder ('boom'
pitched down) 0.4-3 s later. Phase banners for the small hours and dawn; in the dawn phase `horde.retreat` sends
zombies in no-man's-land back into the fog (they vanish past the spawn line, not counted as kills). The HUD line
reads "Night 2 · Rain · 7:41 to dawn".

**Inventory with weight (Step 58):** src/game/inventory.ts (`ITEMS`: every item's name, type, kg, stack size and note;
`INVENTORY`: carry limit 18 kg, packs +6 / +12, slow-down per kg over and the floor, gun weights, round weights, group
order; `Inventory` add / remove / count / wear / grouped / toJSON / load; `gunsKg`, `speedFor`; tested). Screen:
src/game/invscreen.ts (`InvScreen`, `itemActs`), big rows, tap a row for its note. Opens with I or Tab (new key action
`inventory`, rebindable; Tab fixed), or Pause > Inventory (phones); Esc / I / ✕ / tapping outside closes it. Last
Stand: the fight goes on (input off, mouse freed); Hold the Line: state `paused`. Weapons are the guns you carry
(Equip, Drop via `vm.dropGun`, never the last); loose rounds Load into a carried gun (`vm.addSpare`); bandage +20 hp,
medicine +45 (until Step 68's wounds), food and rum are used up with a line (Steps 70-71 give them effects); packs
Wear / Take off. Drop puts a sack at your feet (src/game/sacks.ts, `Sacks`; TAKE gives it back). `game.updateCarry`
weighs items + guns + their rounds every 0.25 s; over the limit `player.slow` drops (banner "Overloaded" once).
Last Stand starts with `STARTING_KIT` (top of game.ts, with `USE`) and saves the inventory in the campaign (`inv`).

**Searching (Step 59):** rules in src/game/rules/search.ts (`SEARCH`: careful / quick times (4 s / 2 s) and noise, reach,
the 18 spots: 5 crates on the fire trench's back wall, 2 in the support line, 2 shelf cupboards in the HQ dugout, 6
packs on the dead in no-man's-land, 3 cupboards in the farm; `searchWay(crouched)`, `Searched`; tested). src/game/searchspots.ts (`SearchSpots`): all instanced (boxes, lids / doors /
flaps, the bodies: 3 draw calls), hidden outside Last Stand; searched = open + darker; `reset()` at every dusk.
Usables `search-<id>` (button SEARCH, hold): crouched = careful (quiet), standing = quick (a `noise` event that
carries 10 m). Event `searched`. Last Stand opens every Pay gate and the farm's wire for free (`gates.openAll`,
`ruin.openFree`). Perf check: new views `stand` (the small hours, flow busy) and `stand-field` (out by the packs).

**Loot tables (Step 60):** src/game/loot.ts (`LOOT`: rarity odds on night 1 and the last night (straight line in
between), finds per search by table, the late-night guard, and the tables `trenchCrate`, `officerDugout`,
`deadSoldier`, `farmCupboard`, plus `crashedPlane` and `artillery` for Step 81's raids; entries are items or
`gun:<id>`; `tableFor(place)`, `oddsFor`, `rollLoot`, `guardFor`, `isReal`; tested over 10,000 rolls per table on
nights 1 and 14). `game.searchSpot` rolls the place's table for tonight; a gun found is laid on the ground beside the
spot (`ground.drop`, full magazine, half its spare). From night 5, searching out in the field or the farm may bring
a guard (Stalker, Howler or Gasbag) out of the fog behind you (12% + 2% a night, at most 35%), with a call-out.

**Five supplies (Step 61):** rules in src/game/rules/supplies.ts (`SUPPLIES`: names, starting stock (food 60,
medicine 12, ammunition 1500, materials 20, fuel 14), what a night costs (1 food a man, 12 rounds a man + 2 a kill,
1 medicine a wounded man, 2 fuel), what running out does (ammo out: squad fires at 0.4 speed; food out: everyone
starts the night at 70% health), and `worth` (what each found item hands in as); `startStock`, `nightCost`,
`spendNight`, `nightsLeft`, `worthOf`, `addStock`, `loadStock`, tested). At dawn `game.endNight` spends the night
(men alive + you, kills, wounded) and saves `supplies` and `short` in the campaign. The day screen shows the five
as a bar on every tab; the Supplies tab gives nights left, a red warning for what ran out, and **Hand in your
finds** (`game.handIn`: every carried item listed in `worth` turns into stock, rations, bandages and loose rounds
included; guns, tools and packs stay with you).

**Crafting (Step 62):** src/game/crafting.ts (`RECIPES`: 12 recipes, each with what it makes, what it uses and the
facility and level it needs, or none; `CRAFTING.names`; `lacks`, `canMake`, `timesCanMake`, `craft`, `craftList`,
tested: every recipe can be made from exactly its items, one short changes nothing, facilities and levels gate them,
the list puts makeable ones first). Made anywhere: bandage (2 cloth), rags, petrol bomb, sandbag (a sack, filled from
the trench floor, so no earth item), wire coil, cleaning kit. Workshop: demolition charge, repair kit, rifle rounds
(10 casings + powder + lead). Aid Post: splint; serum at level 2. Field Kitchen: boiled water. `game.facilities()`
returns `{}` until Step 64's base fills it, so facility recipes show "Needs a Workshop" for now. The list
(`craftview.ts`, `.craft-*` in style.css) is the **Make** tab of the Kit screen (any mode) and of the day screen
(saves the campaign after each make). Event `crafted`.

**Base storage and packs (Step 63):** the supply dump (src/game/rules/dump.ts: `DUMP` place, reach and `keep`,
the kit you never drop off; `dropOff(carried, worn)`, tested; model in src/game/dump.ts: crates, sacks, a tin box
under a tarp on poles, one merged mesh, 1 draw call, Last Stand only) stands in the support trench at x = -12. At
night, stand by it and press E / DUMP: food, medicine, rounds, materials and fuel go into the section's supplies,
other things (cloth, explosive, spare packs, quest items...) into the dump's store (`game.dumpStore`, saved as
`store` in the campaign), and your own kit (bandages, splints, serum, petrol bombs, charges, kits, manuals) and worn
pack stay on you. The day screen's Supplies tab now does the same ("Put your finds in the dump") and lists the store
with Take buttons; day-screen crafting uses the store and what you carry together (`pooled` in crafting.ts, the store
first). Packs (haversack +6 kg, large pack +12 kg) were already in the loot tables, including the raid tables
`crashedPlane` and `artillery` for Step 81. Event `droppedOff`.

**Facility slots (Step 64):** src/game/base.ts (`BASE`: 6 small and 3 large slot places along the support trench's
back wall, men per work party, and the five facilities with 3 levels each: build cost, daily upkeep and what the level
does; beds per level for bunks and shelters. `order`, `whyNot`, `nextCost`, `jobs`, `finishWork`, `upkeep`,
`levels`, `beds`, `loadBase`, tested: costs, sizes, upgrades to 3, upkeep and beds of finished levels only, save
round trip). Saved as `base` in the campaign. The day screen's **Base** tab lists the slots: build on an empty one
(only the facilities that fit its size), or order the next level; paid at once. In the next night a work party of
2 men a job leaves the fire step (`squad.sendWorkers`, errand phase `work`: kneeling and hammering at the slot, back
at dawn; `recallMedics` leaves them), a timber frame stands there and you hear the hammering when near. At dawn the
work is finished (event `built`) and its upkeep is added to each night's cost from then on. Models: src/game/
facilities.ts, every slot merged into one mesh (1 draw call; stretchers, bench, stove, bunks, a tin lean-to, more
with each level), Last Stand only. `game.facilities()` now returns the finished levels, so Workshop / Aid Post /
Kitchen recipes unlock. Facilities so far: Aid Post, Workshop (large), Field Kitchen, Trench shelter (small), Dugout
bunks (large); their effects come in Steps 65-67 (beds are counted on the Base tab but do nothing yet).

**Aid Post (Step 65):** rules in src/game/rules/aidpost.ts (`AID`: share of a man's missing health healed each day
with no Aid Post / levels 1-3 (30 / 60 / 80 / 100%), when a man counts as wounded, the level that treats bites;
`healDay`, `isWounded`, `treatsBites` (for Steps 68 and 78), `loadHealth`; tested). Wounded squad men no longer
come back full at dawn: `squad.dawn(heal)` heals each by `healDay` (an Aid Post finished that night counts; out of
medicine it can't work), and each man's health is saved as `health` in the campaign and put back on Continue. The
Squad tab lists the wounded with their health and says how fast wounds heal. Splints (level 1) and serum (level 2,
from a tissue sample + medicine) are crafting recipes. The model (facilities.ts) has two stretchers on trestles, a
plain strapped chest (no emblems) and two lantern posts; lamp glass and stove fires are a second, unlit mesh
(`FacilityModels.glow`, 1 more draw call) so they read as light without real lights.

**Workshop (Step 66):** rules in src/game/rules/workshop.ts (`WORKSHOP`: wear per shot by gun, per blow by blade (the
rifle butt never wears), repair cost in materials per 10% by Workshop level (1 / 0.75 / 0.5), what a repair kit puts
back (40%), the level mods are made from (2) and each mod's cost in materials + scrap/cloth; `wearShot`, `wearBlow`,
`repairCost`, `kitRepair`, `condWord`, `Wear` (the record of every weapon's condition), tested). In Last Stand each
shot (not from the mounted guns) and each blade blow that lands wears the weapon (`game.wear`, from the `shotFired`
and `zombieHit` events); the Kit screen shows a gun's condition. The day screen's **Make** tab has a Workshop part:
a row per carried gun and blade with its condition, a Repair button (to 100%, paid in materials) and, from level 2,
a button per mod that fits (materials from the section, scrap or cloth from you or the dump; `vm.fitMod(mod, id)`).
A repair kit (Kit screen > Use) mends the gun in your hands by 40% anywhere. Ammunition and demolition charges are
Workshop recipes (crafting.ts). New: the campaign saves what you carry as `gear` (guns with their mods, the blade,
the wear); Continue puts it back (`vm.restoreKit`), so found guns and mods are no longer lost. What a worn weapon
does (jams, a blade that breaks) is Step 73. Event `repaired`.

**Field Kitchen, stores and bunks (Step 67):** rules in src/game/rules/kitchen.ts (`KITCHEN`: food used a night x
1 / 0.7 / 0.65 / 0.6 by kitchen level, the food a ration tin takes, the level-2 rum store (a tot a day into the dump
for half a food), and `startBeds` (10: the line's own dugouts); `foodMul`, `bedShort`, `rumToday`, tested;
`nightCost` takes the kitchen's multiplier). At dawn the night's food is cut by the kitchen that was working that
night; the rum store fills at dawn. The day screen's Make tab has a Field Kitchen part (what it saves; **Pack a ration
tin** for raids, from the section's food). Beds: 10 in the line's dugouts plus finished Dugout bunks (8/10/12 by
level, large slot) and Trench shelters (3/4/5, small slot); men without one show as a problem line at the top of the
day screen on every tab (`problems()` in game.ts) and on the Base tab. Being tired and shaken without a bed, and the
hot meals' and rum's nerve, come with Steps 70-71. Models (Step 64's facilities.ts): stove with a chimney and a lit
fire door, dixies and a crate of tins (a rum jar from level 2); two-tier bunks, more of them each level; a tin
lean-to over a bench. They are built from boxes in the HQ dugout's style rather than reusing its meshes, which are
made in place.

**Wounds and bandages (Step 68):** src/game/wounds.ts (`WOUNDS`: cut and bite chances (bites +0.4% a round up to 12%,
x4 from a Stalker's pin), wire cuts, where blows land, bleed per second by kind and the cap, clotting and healing
times, bandaging time (3 s), Hold the Line's drop chance and the tin's price (250); `woundKind`, `woundPart`, class
`Wounds` (add, bleed, worst, bandage, update, dawn, save), tested over 10,000 rolls). Every zombie blow on you
(`me.hurt` in game.ts), each bite of a Stalker's pin and barbed wire (at most every 3 s) rolls a wound on a body part
(`game.wound()`, event `wounded`); a cut or bite says so in a banner. Open wounds drain health (and stop it coming
back); a lone cut clots after 75 s. Bandage from the Kit screen (Use): 3 s with no shooting or melee, then the worst
open wound is bandaged and you get `USE.bandage` health. The HUD shows BLEEDING (brighter when fast) or BANDAGING
under the health bar (`hud.setBleed`, `.bleed` in style.css; Step 72's icons will take over). The Kit screen's
heading has a small body outline, each part tinted by its worst wound (`bodyHtml` in invscreen.ts). Hold the Line:
3% of zombies you kill leave a bandage in a sack, and a tin on the HQ dugout wall (beside the gas mask) sells one for
250 Pay. Last Stand: bandages from loot and crafting; at dawn you're patched up (only bites stay), saved as `wounds`
in the campaign. Bites start Trench Rot in Step 69.

**Trench Rot (Step 69):** rules in src/game/rules/rot.ts (`ROT`: 2 nights of play in Last Stand / 6 rounds in Hold
the Line from bite to turning, when each sign starts (green edge 10%, coughing 30%, less stamina 45%, less health
65%), how low stamina and health go (50%), cough gaps, the Aid Post's treatment (level 2+, under 50% along, 2
medicine), the tissue-sample chance (60%) and Hold the Line's serum price (1500); class `Rot` with `bite`, `cure`,
`night`, `round`, `signs`, `aidTreats`, save; tested). A bite (Step 68) starts it unless Settings > "Trench Rot in Hold
the Line" is off (always on in Last Stand); the banner says how long you have. `game.updateRot()` grows it with night
time in Last Stand (Hold the Line: each new round, in the `waveStart` handler) and applies the signs: a green edge
(`.rot-edge`), coughs, `stamina.cap`, `game.maxHp` (every heal and regen now stops there). When it runs its course you
turn: game over titled "Turned" (`hud.gameOver` takes a title now); Step 77 will hand over to another man in Last
Stand instead. Cures: serum from the Kit screen (the bite goes too); at dawn an Aid Post at level 2+ treats a bite
that's not far gone (shown at the top of the day screen, where an untreated Rot is also shown). Serum is made at the
Aid Post (level 2) from a tissue sample and medicine; Howlers and Gasbags you kill in Last Stand drop a sample in a
sack. Hold the Line: a serum vial on the HQ dugout shelf beside the bandage tin. Saved as `rot` in the campaign.
Events `rotStart`, `rotCured`, `turned`.

**Hunger, thirst and tiredness (Step 70, Last Stand only):** src/game/needs.ts (`NEEDS`: how fast each rises a minute
of night (4.5 / 6 / 3.5), where they start after a good day, what an unfed day or no bed leaves you at, what a
ration, a water can and rum take off, when effects start (60), how much stamina and steady aim they cost at 100, and
the health drain above 95; `rise`, `consume`, `restDay`, `needEffects`, `needWord`, `loadNeeds`, tested: they rise
as written over a test night and never cost health inside 10 minutes from a fresh start). `game.updateNeeds()`
raises them through the night, scales `stamina.cap`, adds a slow aim drift (`aimShake`, beside the gas's sway) and,
near 100, drains health (which also stops health coming back). Eating and drinking from the Kit screen bring them
down. At dawn: fed from the section's food (unless it ran short) and water; tiredness by the share of men without a
bed (everyone sleeps in turns). Saved as `needs` in the campaign. The Kit screen shows them in words ("Very thirsty")
until Step 72's icons. Hold the Line has none of this.

**Nerve (Step 71):** src/game/rules/nerve.ts (`NERVE`: where it settles with nothing around (78), the pulls of fog,
the dark, a Howler within 22 m and lost health, the lift of up to 3 squad men within 9 m and a lantern within 7 m, how
fast it drifts, the jumps (a squad man dying within 25 m -20, a hit -3, a kill +1.2, rum +25), dawn (72, +8 for hot
meals, up to -15 for a bed shortage), and what low nerve does: below 40 a slow aim wander, reloads up to 1.3x slower,
sound up to 30% muffled and a heartbeat; below 15 a fast hand tremor. Hold the Line's bad pulls are 0.6 as strong).
`game.updateNerve()` runs every frame in both modes; the reload slow-down multiplies the tonics' (`tonicReload`); the
muffle steps aside while you're down. Saved as `nerve` in the campaign. The Kit screen shows "Uneasy / Shaken /
Panicking" until Step 72's icons. Squad men's own nerve comes with Step 74.

**Status icons (Step 72):** src/game/rules/status.ts (`STATUS`: where each icon's pale / amber / red levels start;
`STATUS_TIP`: what each means; `statusIcons()`, tested). hud.ts `setStatus()` draws them (the `ICON` table of small
SVG line pictograms, original) and shows the tip on tap or hover (a finger lifting doesn't hide it; it fades after
2.6 s). game.ts feeds it every frame from wounds, Trench Rot, needs (Last Stand), nerve, gas (unmasked) and the
stamina's `winded`. Placement in style.css: desktop a column on the right edge at 30% height; phones upright a column
under the ◧ button, sideways a row along the top between pause and Pay. tools/touch-layout.cjs now shows all 8 and
checks `.status` too. The BLEEDING / Bandaging text by the health bar stays (it counts the bandaging down).

**Durability and jams (Step 73, Last Stand only):** rules/workshop.ts gains `mudWear`, `jamBelow` / `jamMax`,
`clearSec`, `breakBelow` / `breakMax` and `wearMul`, `jamChance`, `breakChance` (tested). `game.wearNow()`: the
night's weather wear (night.ts `WEATHER.wear`: rain 1.5, storm 1.8, fog 1.2) times the mud past the parapet. Each
shot can jam the held gun (`vm.jam()`; `vm.jams` is per gun); a jammed gun's trigger only clicks and the reload
button starts the 'clear' state (a roll-and-yank animation, bolt sounds, `clearTime` x the reload slow-downs). A kit
or Workshop repair frees the jam. `game.bladeBlow()` wears the blade on each landed blow and may snap it (back to the
rifle butt, its wear reset). Events `jammed`, `broke`.

**The squad as a community (Step 74, Last Stand):** src/game/rules/people.ts (`TRAITS` with what each does,
`PEOPLE`: the numbers, the name pool, how often a new man comes (`newEvery` 4); `rollPerson`, `rollSquad`,
`manEffects`, `sectionEffects`, `nerveHit`, `newManDue`, `loadPeople`, tested). squad.ts `Soldier` gains `person`,
`fx` and `nerve`; `squad.setPeople(list | null)` (null: Hold the Line's plain riflemen with the old names). Each man's
nerve is updated every half second from `squad.mood` (fog, dark: set by game.updateNerve) and the lanterns
(nerve.ts `settle` with the new `badMul`); a death shakes the men near it (`mourn`). At dawn: the section's traits
scale food, upkeep and healing (`game.sectionNow()`), the men's nerve resets to yours plus a Drinker's bonus, and on
every 4th night a new man takes the first dead man's place (`arrived`, shown on the Squad tab). The Squad tab
(`peopleView`) lists everyone, "Traits at work" and bunks (the 10 dugout beds plus built ones, one is yours). Saved
as `people` in the campaign.

**Skills by doing (Step 75, Last Stand):** src/game/rules/skills.ts (`SKILLS`: name, the boost per level, what it
says; `SKILL`: the level thresholds, experience per deed, First Aid's healing per level, the manual's x2 for 2 nights;
`levelOf`, `toNext`, `learn`, `boost`, `cut`, `weakest`, `best`, `loadSkills`, tested). Every `Person` has `skills`;
yours are `game.skills`, saved as `me` (with the manual's `study` and nights left). `game.learnMe()` (nothing in
Hold the Line) is fed by the bus (hits, kills, blows, searches, crafting: kitchen → Cooking, else Building; repairs),
sprinting, bandaging and facilities finished at dawn; squad men learn Marksmanship from hits (squad.ts `fire`) and
Building from a night's work. Effects: `updateNerve` sets the sway (tonics x Marksmanship), `melee.dmgMul`, stamina
drain (tonics x Fitness) each frame; bandaging and search times are cut; `sectionNow()` folds in the best Building,
Cooking and First Aid in the section; a man's Marksmanship raises his hit chance. A level-up shows a banner and
emits `skillUp`. Training manuals now have a Read button.

**Squad orders (Step 76, Last Stand nights):** src/game/rules/orders.ts (`ORDERS`: hold time 0.45 s, reach 16 m, how
far ahead Hold here is, the follower's gap / side / catch-up, a gunner's fire rate, the labels; `nearest`, `ahead`,
`followSpot`, `followPace`, `orderLabels`, tested). `game.updateOrders()` (after the weapon wheel) opens the order
wheel when use is held with nothing to use; it reuses hud `setWheel(..., orders = true)` (`.wheel.orders` is wider,
one line each) and wheel.ts `wheelPick`; phones drag the use button (input `useDrag`; the button shows ORDERS when
there's nothing to use). `game.giveOrder(id)` picks the nearest free man; squad.ts `Soldier.post` {at, order, pace}:
he jogs there (`walkTo`), then aims and fires from it; a follower's spot follows `squad.leader`; Back to line sets
the post to his home, cleared on arrival; `squad.ceased` stops all fire; a man on a gun fires `gunRate` x faster
with the machine gun's sound. Posts clear at dawn and in Hold the Line. Event `ordered`.

**Play as someone else (Step 77, Last Stand):** `game.you` is a `Person` (the old `game.me` is still the player as
a zombie target, a Defender: don't mix them up); `game.skills` is `you.skills`. Saved as `me` = {person, study,
nights, model}; old Step 75 saves roll you a person and keep the skills. `playAs(i)` (day screen, `play-i`): people.ts
`swapWith`, health swapped, your wounds / Trench Rot left behind. `gameOver()` first tries `takeOver()` in a Last
Stand night: people.ts `nextMan` (nearest living man not on an errand), he leaves the line (`squad.lose`), you stand
up in his place with his health; `fallen` lists the men you were. third.ts `setModel(url)` swaps the shoulder-view
body (squad.ts `modelOf(i)`); the first-person arms stay. Your traits work on you (`manEffects(you)`: hurt, nerve
pulls, dusk nerve; Sharpshooter `MY_SHARP_SWAY`) and you count in `sectionNow()`. Events `playAs`, `tookOver`.

**Turned squad men (Step 78):** src/game/rules/turning.ts (`TURNING`: bite chance per blow, how long to turn, the
Aid Post's medicine per man; `turnStep`, `treatBitten`, tested). squad.ts `Soldier.bitten` (-1 none; also
`person.bitten`, saved with `people`), `biteOdds` set from `squad.turning` (game sets it: Last Stand on, Hold the Line
with `settings.turnedMen`); `Squad.bite()` runs it on and turns the man (hidden, counted dead, a call-out, then
`onTurn` → waves.ts `rise('shambler', x, z)` in the trench). Dawn: `treatBitten` before the healing; `menTreated`
and the bitten are listed in `problems()`. Event `manTurned`.

**Lookout post and searchlight (Step 79):** src/game/rules/searchlight.ts (`SEARCHLIGHT`: tower spot, beam angle and
range, the idle sweep, how long a zombie stays marked, fuel per night, crank reach; `inBeam`, `sweepAt`, `dirTo`,
tested). src/game/searchlight.ts builds the tower (right end of the line, behind the trench), the drum, a SpotLight
(always in the scene, intensity 0 when off, so no shader recompiles), an additive soft cone and point rings (not fogged)
over marked zombies. The crank is an interact (button LIGHT) on the back wall below the tower: while you hold it the
beam follows your view and you can't fire; walk 1.8 m away and it lets go, otherwise it sweeps. Power: Hold the Line
uses the generator; Last Stand only at night with fuel > 0, and dawn takes 1 fuel if it was lit. A stalker caught in
the beam (not pinning or leaping) is scared back to circling (waves.ts `scare`, event `lightScared`).

**Defences you place (Step 80):** src/game/rules/defences.ts (`DEFENCES`: the kinds, their prices in supplies, how
fast they wear, the sockets; `place`, `repair`, `repairCost`, `wear`, `steer`, `pushOut`, `minesAt`, `inPit`,
`loadDefences`, tested). Six field sockets between the wire lines take a wire belt, a sandbag wall, a minefield or a
petrol pit; one on the fire step (x -17.6) takes a third mounted gun (game.ts `defGun`, pushed onto `mgs.guns`,
hidden until placed: `Emplacements.near` and the Man the gun order skip hidden guns; its crate is now a child of the
gun). Day screen Base tab, "Defences" (`onDefence`: `p-socket-kind` / `r-socket`). src/game/defences.ts draws them
(one LineSegments for the coils, one mesh of pickets, one instanced mesh of the line's sandbags, one of pits, one
of mines, shared flame quads); `refresh` redraws when health moves a tenth. At night (game.ts `updateDefences`):
wire slows zombies (waves.ts `defences` hook in the crossing) and wears by the zombie-second; zombies coming at a
wall's ends steer round it, those at the middle are held at it (`pushOut`) and claw it down; mines are the traps'
spring mines (`mineBurst`, shared with the trap mines); a pit lights when one walks in, burns 12 s and loses half
its health; the gun wears per round and when clawed at, and is wrecked (hidden, you're put off it) at 0. Health is
saved in the campaign's `defences` at dawn. Hold the Line has none. Events `defencePlaced`, `defenceBroke`.

**Raids over the top (Step 81):** src/game/rules/raids.ts (`RAIDS`: the targets (where, radius, what they hold, their
search spots, the supplies they bring home), targets a night, nerve, a companion's help, the warning, the Big Push's
size, where "home" starts; `toggleRaid`, `siteAt`, `siteOf`, `looted`, `pushSize`, `home`, `loadRaids`, tested).
Targets: a crashed observation plane (36, -71), an abandoned artillery position (-72, -77), an enemy listening post
(62, -98) and the ruined farm. src/game/raidsites.ts builds the first three as one merged vertex-coloured mesh each
(3 draws, Last Stand only), each piece set on the ground under its middle; their solid parts are pushed onto
`map.walk.boxes` in Last Stand and taken off for Hold the Line. Their search spots are in rules/search.ts (area
'raid'; places 'plane', 'artillery', 'post' → loot tables crashedPlane, artillery, officerDugout) and can only be
searched on a night they're chosen. Day screen Raids tab (`onRaid`) picks up to 2 (campaign `raids`, kept night to
night). game.ts: `raidSearched` (a target is done when all its spots are searched; a companion within 8 m (Orders:
Follow me) makes searches 0.65x as long and carries a find of his own, `haul`, into the dump at dawn if he's alive),
`updateRaids` (home in the trench: the target's supplies and +8 nerve, event `raidHome`; a lookout's warning at 45% of
the night if you're out; at the small hours (55%) the Big Push, every night: 6 + night zombies (at most 22) out of
the fog, event `bigPush`). Campaign `raidsDone` counts them. Church and nests aren't targets yet (Step 83's nests can
join the list in `RAIDS.sites`).

**Field map and compass (Step 82):** src/game/rules/compass.ts (`COMPASS`: the strip's span and ticks, when the line
marker shows, the map's world box and size; `heading`, `bearing`, `relative`, `stripAt`, `stripMarks`, `toMap`,
`distLabel`, tested). North is toward the enemy (−z); the view faces (−sin yaw, −cos yaw). hud.ts `setCompass` draws
the strip (top middle; on phones under the pause button, with the objective and buffs moved down below it); markers
off the strip are pinned to its edge with an arrow. game.ts `updateCompass`: Line (once you're 3 m out), tonight's
raid targets not yet home (Last Stand), the Crate (Hold the Line). src/game/fieldmap.ts draws the map as SVG (a
seeded wobble so the sketch is the same each time): trench with traverses, wire, comm trench, support line, HQ, farm,
shell holes, north arrow, 50 m scale; places from `mapPlaces()` (raid targets red / ticked when home / pencil when
not chosen, the dump; the Crate in Hold); you as a red arrow turned to your heading. Opened with M (new key action
'map' in keymap.ts, rebindable; input.ts `map` edge) or Pause > Field map (menu.ts `onMap`); pauses Hold the Line
like the Kit screen. The day screen's Raids tab shows the same map. touch-layout now checks `.compass`.

**Nests (Step 83):** src/game/rules/nests.ts (`NESTS`: five spots, how many have grown by which night, seconds between
two zombies from a nest and while a charge burns, planting time, reach, fuse, the blast; `nestsOn`, `extraPerNight`,
`nestKind`, `blastHurt`, `Fuse`, `loadNests`, tested). src/game/nests.ts draws them: a lumpy mound each (one shared
material whose glow and swell beat, faster on the one with a charge), the dead and wire round them (one mesh and one
LineSegments for all), the charge with a blinking lamp. game.ts: interact `nest-<id>` (PLANT, hold 2.5 s, needs a
demolition charge: crafted at the Workshop, found in the artillery loot), `plantCharge`, `updateNests` (each nest
sends a shambler (later a runner too) every 40 s from beside it, every 2.2 s while its fuse burns; the blast: a big
`combat.blast`, the shell sound, `blastHurt` on you and the men within 12 m; the nest is gone for good: campaign
`nests`). Day screen Raids tab: how many grow, the extra a night they send, charges you have; the map marks them.
Events `chargePlanted`, `nestDestroyed`. Step 85 uses "all nests gone" as a win.

**Orders from HQ (Step 84):** src/game/rules/hq.ts (`HQ`: how many orders a day, their words, the rewards, the
nerve lost, the lost patrol's spots and reach, the guns HQ sends; `offerOrders`, `judge`, `stateNow`, `objectiveLine`,
`loadOrders`, tested). src/game/hqscene.ts draws the lost patrol (three huddled men round a lamp; `goHome` walks them
to the line) and the dispatch case in the plane (`DISPATCH_AT`). game.ts: `orders`, `hq` (what's done tonight),
interacts `hq-patrol` (GO) and `hq-dispatch` (TAKE; the case counts once you're back in the trench), `hqRecord`,
`hqObjective` (the objective line in Last Stand), `hqMarks` (compass and map), `offer` (new orders each dawn, after
judging), `judgeOrders` (rewards and the knock to nerve; a man comes the way new men do; a gun is saved in campaign
`hqGun` and laid by the dump at the next dusk), `takeOrder` (day screen). Campaign `orders`, `medals`, `hqNote`,
`hqGun`. Events `orderTaken`, `orderJudged`.

**Last Stand campaign loop (Step 85):** rules/campaign.ts: `CAMPAIGN.nights` 14, `CAMPAIGN.finale` (the last night's
Big Push size, when its Mudborn rises), `won(held, clearedOn)`, `isFinale(night)`, save `version` 2 (`migrateCampaign`
moves version 1 saves on; campaign `clearedOn`: the night the last nest went). game.ts: the night-14 banner, the
finale Big Push and `raiseBoss` in `updateRaids` (boss health from `nightWave`), `clearedOn` set when the fifth nest
blows, `endNight` checks `won` and calls `campaignWon` (the Relieved screen, save wiped; event `campaignWon`); losing
is still `gameOver` when nobody is left to take over (Step 77). Debug: `debugNight(n)`, `debugLose()`, ?debug keys G
and X, and `?mode=stand&debug&night=N` (a new campaign starts on night N). hud.ts `gameOver` takes the button's label. The mode screen's Last Stand button lost its '(early)'.

**Medals and unlocks (Step 86):** rules/medals.ts (+test): `MEDALS` (9 feats: the plan's five plus First Night,
Twenty Rounds, A Thousand Dead, Sapper), each unlocking looks only from `COSMETICS` (6 soldier faces = the six
soldier models, 4 helmet covers, 4 gun finishes, 3 title scenes; `DEFAULT_KIT` is what everybody starts with);
`newMedals(have, facts)`, `cleanKit` (locked or broken picks fall back), `equip`, `addRecords` (lifetime records:
games, kills, heads, bestNights, wins, nests in the save's `records`; best round stays in `best`). Save file: new
`medals` and `kit` fields (same version 1, older saves load with none). game/medals.ts `MedalKeeper` (game.medalKeeper):
listens on the bus (waveStart/End, playerDowned, zombieKilled by the player, bossHit by melee, signalSent, dawn,
campaignWon, nestDestroyed), a 'Medal' call-out when one is earned, records flushed at wave end, dawn, game over and
page hide; `apply()` puts the finish (guns.ts `setGunFinish`, tints the shared gun materials) and helmet cover
(gear.ts `coverHelmet`, the player's body only: third.ts `onDressed` hook) on; the face is the body `start()` wears;
title scenes in the title branch of the update loop (flares every 7 s / looking along the line). Title menu: "Records
and medals" page (engine/menu.ts `onRecords`) with records, medals (how to earn the missing ones) and the kit
buttons. Melee can now hit the Mudborn (melee.ts `strikeBoss`, crosshair on it within reach + `MELEE_ON_BOSS.reachPlus`).
Game-over cards list medals earned that game. Test without playing: set `fogline.save.v1` in localStorage (medals ids).

**perf spikes (seen Steps 82-83):** the other session traced them: squad soldiers are drawn at full detail until their
_lod/_far models stream in (engine/character.ts `setDetail` falls back to the full mesh), so a cold full run can
sample too early (one full run put support at 759k / 321 and front at 721k / 296; reruns gave 299k / 195 and 387k /
193). Since Step 84, tools/perf-check.cjs waits until the count of `_lod`/`_far` meshes in the scene has stopped
growing (3 s the same, 40 s at most) before it measures.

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
  fire step, then go for the nearest defender and swing at them. Wave n = 6 + 4n zombies (+n more on every 5th wave); crawlers from wave 2,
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
  kills, headshots and accuracy, and saves your best. Phones: Play goes full screen and asks for landscape; portrait
  works too (the old "turn your phone" note was removed). Switching away from the tab pauses the game and the sound.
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
- Medals: what each takes and unlocks: `MEDALS` and `MEDAL_RULES` (src/game/rules/medals.ts); the looks: `COSMETICS`; helmet cover colours `HELMET_COVERS` (gear.ts); gun finish tints `FINISHES` (guns.ts); melee on the Mudborn `MELEE_ON_BOSS` (rules/melee.ts).
- Turned squad men: the bite chance, how long until a man turns, what treating costs: `TURNING` (src/game/rules/turning.ts); Settings has an on/off for Hold the Line.
- Searchlight: beam width and range, sweep speed, how long zombies stay marked, fuel a night: `SEARCHLIGHT` (src/game/rules/searchlight.ts).
- Defences: prices, how fast each wears, how slow wire makes them, the pit's burn, where the sockets are: `DEFENCES` (src/game/rules/defences.ts).
- Raids: where the targets are, what they bring home, the warning time, the Big Push's size, how much a companion helps: `RAIDS` (src/game/rules/raids.ts). What they hold: `LOOT.tables` crashedPlane / artillery / officerDugout (src/game/loot.ts).
- Compass and map: how wide the strip is, tick spacing, when the Line marker appears, what part of the field the map shows: `COMPASS` (src/game/rules/compass.ts). Map colours and label sizes: the `<style>` in src/game/fieldmap.ts.
- The last night: how many come in its Big Push, when the Mudborn rises: `CAMPAIGN.finale` (src/game/rules/campaign.ts).
- Orders from HQ: how many a day, what they say, the rewards, the nerve lost for failing, where the lost patrol waits: `HQ` (src/game/rules/hq.ts).
- Nests: where they grow, how many by which night, how often they send one, the fuse and the blast: `NESTS` (src/game/rules/nests.ts).
- Squad orders: how long to hold for the wheel, who can hear you, where a follower walks, a gunner's rate, the wheel's words: `ORDERS` (src/game/rules/orders.ts).
- Skills: how much each level gives, how fast they're learned, the level steps, the manual: `SKILLS`, `SKILL` (src/game/rules/skills.ts).
- Squad traits: what they do, the name pool, how often a new man comes: `TRAITS`, `PEOPLE` (src/game/rules/people.ts).
- Jams and snapped blades: when they start, how likely, how long clearing takes, the mud's extra wear: `WORKSHOP` (src/game/rules/workshop.ts); the weather's extra wear: `WEATHER.*.wear` (src/game/rules/night.ts).
- Status icons: when each turns pale, amber, red, and the words a tap shows: `STATUS`, `STATUS_TIP` (src/game/rules/status.ts); where they sit: `.status` in src/style.css.
- Nerve: what pulls it down and lifts it, how fast, the jumps, dawn, when its effects start and how strong: `NERVE` (src/game/rules/nerve.ts).
- Hunger, thirst, tiredness: how fast they rise, what eating and sleep do, when they start to cost: `NEEDS` (src/game/needs.ts).
- Trench Rot: how long it takes, when each sign starts, how bad they get, the Aid Post's treatment, samples, the Hold the Line serum price: `ROT` (src/game/rules/rot.ts). Settings has an on/off for Hold the Line.
- Wounds: chances, bleeding, clotting and healing, bandaging time, Hold the Line's bandage drops and price: `WOUNDS` (src/game/wounds.ts).
- Field Kitchen and beds: food saved by level, ration tin cost, the rum store, the line's own beds: `KITCHEN` (src/game/rules/kitchen.ts).
- Workshop: how fast guns and blades wear, repair costs by level, the repair kit, each mod's cost: `WORKSHOP` (src/game/rules/workshop.ts).
- Aid Post: how fast wounds heal with and without it, when a man counts as wounded: `AID` (src/game/rules/aidpost.ts).
- Base: slot places, men per work party, each facility's cost, upkeep and beds per level: `BASE` (src/game/base.ts).
- The supply dump: where it stands, how close you must be, and what you always keep: `DUMP` (src/game/rules/dump.ts).
- Crafting: every recipe (what it makes, what it uses, which facility and level): `RECIPES` (src/game/crafting.ts).
- Loot: rarity odds, finds per search, guards and every table in `LOOT` (src/game/loot.ts).
- Searching: times, noise, reach and every spot in `SEARCH` (src/game/rules/search.ts).
- Supplies: starting stock, nightly costs, shortage effects and what finds hand in as: `SUPPLIES` (src/game/rules/supplies.ts).
- Items and carrying: `ITEMS`, `INVENTORY` (src/game/inventory.ts); Last Stand's starting kit and what a bandage heals: `STARTING_KIT`, `USE` (top of src/game/game.ts).
- Last Stand phases and weather: `NIGHT` and `WEATHER` (src/game/rules/night.ts).
- Last Stand nights: length, number of nights, how fast they come, toughness per night in `CAMPAIGN` (src/game/rules/campaign.ts).
- Upgrades: names, damage, magazines, price and timings in `ARMOURER` (src/game/rules/armourer.ts).
- The Signal Quest: places, spots, hint lines and the ending's timings in `SIGNAL` (src/game/rules/signal.ts).
- Simulated players: `PLAYER_MODELS` in tools/sim.ts (hit share, head share, aim time, what they buy). Run `npm run sim`.
- Zombie health, pace and blows: `ZOMBIES` (src/game/rules/zombies.ts). Squad: `SQUAD` (src/game/rules/squad.ts).
- Traps: prices, timings, the live wire's stretch, the petrol channel, mine damage in `TRAPS` (src/game/rules/traps.ts).
- Drops: how often, how long they last, and what each does in `DROPS` (src/game/rules/drops.ts).
- Field Tonics: prices, effects and post places in `TONICS` (src/game/rules/tonics.ts).
- The generator and lamps: `POWER` in src/game/rules/power.ts (how long to crank, lamp spacing).
- The Quartermaster's Crate: price, timings, odds and spots in `CRATE` (src/game/rules/crate.ts).
- Grenades: fuses, blast sizes, damage, how many you carry, throw speed, the stick box: `GRENADES` in src/game/rules/grenades.ts.
- The flamethrower: reach, cone, damage, burn time, spreading: `FLAME` in src/game/rules/flame.ts.
- The Storm Coil: reach, jumps, damage, the upgrade: `COIL` in src/game/rules/coil.ts.
- Weapon mods: prices, which guns each fits, what each changes: `MODS` in src/game/rules/mods.ts; the shelf's place: `SHELF`.
- Weapon wheel: how long a hold opens it and how far to push: `WHEEL` in src/game/rules/wheel.ts; dropped guns lying about: `GROUND` in src/game/ground.ts.
- How far zombies see, and what gives you away: `SIGHT` in src/game/rules/perception.ts.
- The Howler: range it keeps, how often it screams, the stun, how many it calls: `HOWLER` in src/game/rules/zombies.ts; how many per round: `ROUNDS.specials.howler` in src/game/rules/rounds.ts.
- Gas: cloud size and life, damage, coughing, how close a Gasbag gets before it bursts: `GAS` in src/game/rules/gas.ts; Gasbags per round: `ROUNDS.specials.gasbag`.
- Gas rounds: how often, the mix, how fast the gas comes and goes, its damage, the mask's price: `GAS_ROUND` in src/game/rules/gas.ts.
- The Stalker: circling, growl and pounce distances, dodging, the pin (bites, presses to escape, time till down): `STALKER` in src/game/rules/stalker.ts.
- The Mudborn (boss): its rounds `ROUNDS.boss` (src/game/rules/rounds.ts); health, weak-spot and mud multipliers, stand-off, bombs, lash, call, Pay: `MUDBORN` in src/game/rules/mudborn.ts.
- The Brute: armour health per piece, the charge (range, wind-up, speed, damage, knock-down, daze): `BRUTE` in src/game/rules/brute.ts; share of armoured tanks: `ROUNDS.specials.brute.share`.
- Zombie routes: how often they're worked out again (near / far): `NAV.repath` in src/game/rules/nav.ts.
- Packs: sizes, spacing, when they break ranks, how far a loud noise pulls other packs: `PACKS` in src/game/rules/packs.ts.
- Hearing (memory, walls, sounds ignored): `HEARING` in the same file; how far each sound carries: `NOISE` (events.ts) and `noise` in `GUNS`.
- The scope: zoom, sway, the steady spell and its stamina cost: `SCOPE` in src/game/rules/scope.ts.
- Gun numbers (damage, falloff, rate, reload, noise, rack price, Crate odds, ammo family, feel): `GUNS` in src/game/rules/guns.ts.
- Rack prices, where racks hang, guns carried and the ammo box price: `RACKS` in src/game/rules/racks.ts.
- The ruined farm (`RUIN` in src/game/rules/ruin.ts): its price (`cost`), how dark it is inside (`dark`), how many
  zombies come round it while you're in (`aroundShare`, `aroundR`), the breaches and how long a climb in takes.
- The trenches behind (shape, breach, how many zombies come from behind): `NET` in `src/game/rules/trenchnet.ts`.
- Gates, their prices and the parts of the line they open: `GATES` in `src/game/rules/gates.ts`.
- Barricades: `BARRICADE` in `src/game/rules/barricade.ts` (where they are, how fast zombies tear them, Pay cap).
- What everything pays and the 500 starting Pay: `PAY` in `src/game/economy.ts`.
- Tip wording and when each appears: `TIPS` and `tipText` in `src/game/rules/tips.ts`; how long they stay: `TIP`.
- Default keys: `DEFAULT_KEYS` in `src/engine/keymap.ts`. Vibration lengths and the 8-a-second cap: `HAPTICS` in
  `src/engine/haptics.ts`. Phone button places: the `.tb.*` rules in `src/style.css` (run `npm run touch-layout` after).
- Wave size, health and makeup: `ROUNDS` in `src/game/rules/rounds.ts` (6 + 4n to round 10, then +1.5 a round; big push
  every 5th; health curve; when crawlers and runners start). Break length, spawn gaps and spawn distance: `WAVES` in
  `src/game/rules/waves.ts` (14 s break; zombies appear 70–85 m out). Run `npm run sim` after changing any of these.
- Mounted guns: `MG_TUNE` at the top of `src/game/emplacement.ts` (where they stand, arc, how fast they heat and
  cool); damage and rate in `HMG` just below it.
- Squad size and aim: `src/game/squad.ts` (`load(24)`, range 38 m) and the `SQUAD` table in `src/game/rules/squad.ts` (fire every
  6–11 s, hit chance, head-shot share, body damage). Balance check (Dec 10, simulated games): a player who never
  fires is overrun at wave 4–5; a steady shot (60% hits, a third of them heads) holds 10+ waves.
- Gun ammo / damage / reload: the `GUNS` table in `src/game/rules/guns.ts`.
- How far sounds carry (for zombie hearing, Step 47): `NOISE` in `src/game/events.ts` (guns, flares, shells, and
  `NOISE.move`: sprint 14 m, walk 6, crouch 2, landing 8, ladder 5).
- Stamina (sprint length, rest, costs of swings and vaults): `STAMINA` in `src/game/stamina.ts`.
- Melee weapons (reach, swing speed, damage, shove, knock-down, digging, prices) and where their racks hang: `MELEE` and
  `MELEE_RACKS` in `src/game/rules/melee.ts`.
- Vaulting (how high, how far, how long): `VAULT` in `src/game/rules/vault.ts`.
- Going down and revives: `DOWN` in `src/game/game.ts` (bleed-out 25 s, crawl speed, health after) and `REVIVE` in
  `src/game/squad.ts` (how far a man will come, run speed, 4 s to revive).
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
    (zombieLife does). Fixed (checked Dec 11, plan Step 2): reactions.ts bends spine_02, and `Body.update()` puts every
    bent bone back before the mixer runs, so nothing piles up.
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
**Branch:** Blighthold work lives on the `blighthold` branch (from Step 29). Pushes to `main` deploy the live site
(`.github/workflows/pages.yml`), so Blighthold is never pushed to `main`; `tools/blight/ship.sh` merges `origin/main` in
and pushes `blighthold`. Steps 1–28 are already on `main` (merged by the Fogline plan session).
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
  Step 29: `mh_body.py` reads the skin texture size from the style module (`SKIN_SIZE`, default 1024: WW1 unchanged).
- `src/engine/character.ts`: `setCharacterKtx2()` (Step 29), used only by Blighthold.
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
- **Cast (Step 28):** 24 recipes (`src/blight/cast.ts` lists them by role: 2 player looks, 8 Watch, 6 survivors,
  8 dead). Each sets age, build, skin, hair, stubble, `scars` (healed lines on the face; places in `SCAR_PLACES`,
  `tools/forge/blight.py`) and `teeth` (`missing`, `yellow`: recorded for the mouth step, 38). Every cast member is a
  Bench item (`&bench=<id>`). Lineup: `node tools/blight/cast-shots.cjs reference/blight/28` (`ONLY=id,id`,
  `SKIP_SHOTS=1` to only remake the sheets). Rebuild all: `ls recipes/blight/*.json | xargs -P3 -n1 python3 tools/forge/forge.py`
  (~25 s each).
- **Budgets are enforced at build time:** `build_blight` runs `tools/blight/fit-budget.mjs` on every level (full, .lod
  27.5%, .far 8.8% of the id-prefix budget). The full level keeps hair, brows, lashes and eyes whole and thins body and
  clothes; .far merges hair cards with meshopt's sloppy simplifier (`meshopt-simplify` = meshoptimizer 1.3, aliased in
  `tools/blight/package.json`; Fogline's own meshoptimizer 0.18 and pack.mjs are untouched).
- MakeHuman `shoes02`, `shoes05`, `shoes06` fail in the forge (their .mhclo puts `vertexboneweights_file` between
  `verts 0` and the vertex list; the shared parser reads no vertices). Blighthold recipes use shoes01/03/04 (the
  painters re-dye them anyway) rather than change the shared parser.
- `female_casualsuit02` is shorts and `male_casualsuit05` a pocketed jacket: not used for Blighthold.
- **Knight and company (Tim, Dec 11):** the player is a knight in armour and the Watch are the knight's company in
  matching livery. Plan sub-steps 52.5 (Knight / Watch loadouts), 55.3 (the knight's own arms), 60.3 (company lineup),
  116.4 (the Watch escort the knight). The Step 28 cast are the bodies and faces under that kit.

### Blighthold: skin texture sets (Step 29)
- Each cast member has three sets, picked by `src/blight/castload.ts` (`loadCast(id, tier)`, `castFiles` in `cast.ts`):
  `<id>.json` (1k textures, Low / Medium), `<id>.high.json` -> `<id>_2k.glb` (2048 skin, every texture KTX2, High and
  Ultra), and for the player `<id>.ultra.json` -> `<id>_4k.glb` (the hero set, Ultra). If a set fails (no KTX2,
  `?ktx=0`) the next one down is used.
- Skin is painted at 2048 (`SKIN_SIZE` in `tools/forge/blight.py`): trench's 1024 painting is carried onto the 2048
  MakeHuman source as a colour change (`transfer`), so the source's own detail survives.
- `tools/blight/glb-ktx2.mjs`: KTX2 inside the GLB (ETC1S colour; normals ETC1S, or UASTC for the player).
  `tools/blight/hero-skin.mjs`: splits the player's skin into `mh_skin` (body, 2048), `mh_skin_face` (2048x4096) and
  `mh_skin_hands` (4096x2048, a hand per half), cut by skin weights and UV islands, upscaled with added pores and
  creases. The KTX2 encoder takes at most ~12 Mpix per image, so the hero maps are 4096 on the long side only.
- KTX2 for characters: `setCharacterKtx2()` in `src/engine/character.ts` (shared, one function; WW1 never calls it).
- Texel density: `node tools/blight/texel-density.mjs <glb>...` (face, hands, forearm; numbers in the look bible).
- Build time: ~1 min per cast member, ~11 min per player (UASTC with RDO on the 4096 maps).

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

## Skin shader (Step 30)
- `src/blight/skin.ts` patches MakeHuman skin (`mh_skin*`) via `onBeforeCompile`: per-channel wrap diffuse and a soft red shadow edge, back-light translucency weighted by a baked per-vertex `skinData` attribute (thinness × not-lids/lips/face-front, smoothed over 6 mm; oil on T-zone, lips, knuckles), and an oily second specular lobe. Tuning table `SKIN` at the top.
- Low/Medium use the simple version (`BF_SKIN_SIMPLE`: wrap only). The Dead get a dull grey-brown glow and less oil (`applySkin(root, tier, {dead:true})`).
- Works with both three's lights chunk and the CSM one (shadow lines regex-patched; test checks both).
- Bench: `&light=backlit` (warm point light behind the target) and `&skindebug` (red = glow mask, green = oil mask).

## Skin micro detail (Step 31)
- One tiling height map `public/blight/textures/medium/skin_detail_h.png`, rebuilt by `python3 tools/blight/micro.py` (procedural, ~20 s). Sampled triplanar on the bind pose in `skin.ts` (`SKIN.detail` tuning), faded out by 1.2 m. Medium half strength, Low off. `disposeSkinDetail()` in `world.dispose`. Bench `&nodetail` to compare.

## Nails and hand marks (Step 32)
- `tools/blight/nails.mjs` adds a raised, curved nail plate per finger (material `mh_nails`, 60 triangles each, own 256 px texture with ridges, half-moon, chipped free edge; alpha = clear keratin over the painted nail bed) to the full models after the budget fit (`NAIL_TRIS` = 600 kept free in `forge.py`). `.lod` / `.far` have none. The dead lose ~40% of their nails (the painted raw bed shows) and the rest are dull and split. A blackened nail: `"nails": {"black": ["index_l"]}` in the recipe's blight block (smith, watch_crossbow_2).
- `blight.py hands_extra`: per role grip calluses, bowstring pads (archers' right hand), rope burns, healed nicks, hangnails (Watch), heavier dirt under the nails (trades). Table `HAND_WORK`.
- Found and fixed: files written by gltf-transform (KTX2, hero skin, nails) kept all attributes in one buffer view, which `pack.mjs compress` skips, so the Step 29 2k / 4k sets shipped raw geometry. `tools/blight/split-views.mjs` now runs before every compress of those (`packed()` in `forge.py`); `src/blight/nails.test.ts` checks every full model is fully compressed.

## Nail material and wet hands (Step 33)
- `nails.mjs` writes a metallic-roughness map with the nail texture: clear plate 0.28 (a soft keratin shine), free edge 0.5, cuticle line 0.62, dirt 0.9 (matte). The plate is clear (alpha) over the painted pink bed; the free edge is opaque. The dead: longer nails (`deadOverhang`, the beds shrink back), cracked and split, dried blood in the base fold and soil packed in, roughness 0.72.
- Wet hands: `wet.ts WetHands` (30 s wet, 8 s drying; rain 0.7, water 1, blood 0.85). `world.ts` wets the hero's hands in rain and on every landed cut; `applyWetHands` sets `bfSkin.w` (skin shader lowers roughness where `skinData.z`, the hand weight, is high) and the nails' roughness. Bench `&wethands`.

## Realism upgrade (claude/realism, Stages 0-15 done and merged)

Progress, numbers and pictures: `REALISM_PROGRESS.md`, `reference/realism/`. Changes in shared files, all marked "Realism":
- `src/engine/settings.ts` / `menu.ts`: **Brightness** slider (`brightness`, `brightnessGain()`), applied to exposure in
  `stage.ts`, Last Stand nights (`game.ts`) and Blighthold (`world.ts`).
- `src/engine/rim.ts` (new): cool rim light on characters (`applyRim`, `setRim`); Fogline zombies get it in `zombie.ts`.
- `src/engine/sky.ts`: Fogline night preset brighter fill/moon/fog, exposure 1.34.
- `src/engine/character.ts`: **cheap character shadows** (`setCheapShadows`): below High a figure at full detail casts
  its shadow from its `.lod` meshes, shown only while the shadow map draws. `game.ts` turns it on for Low/Medium.
  This is what brings `npm run perf` under budget in the crowded views (stand, mid5).
- Blighthold: `src/blight/thornwick.ts` (the village; `?village=shell` = old placeholder), `light.ts` `READABLE`,
  `village.ts` gate/start/deadSpawn, `lod.ts` `casts` (dead cast no moon shadow on Low/Medium), probes re-baked.
- `tools/controls-check.cjs`: phone Title > Play, then touch move / look / FIRE; exits 1 if any fails.
- Stage 3: `src/blight/surface.ts` (surface variation, anti-tiling, leaf-mud blend via the terrain's `surfB` attribute,
  micro detail, rough-surface sheen); `textures.ts` `leafmud` set + TexSlot `second`; `lod.ts` respects shadow stand-ins
  (`isShadowProxy`); `world.ts` calls `setCheapShadows` below Ultra. thornwick.ts `Kit.lean` = materials that cast no
  shadow below Ultra. Barrel stand-ins share one tracked geometry (memcheck leak).
- Stage 4: `src/game/look-flesh.ts` (new): per-figure skin tone / pallor / dirt / faded cloth / dried blood, wet or
  clouded eyes, subsurface on living skin (`FLESH`, `setFleshTier` from `game.ts` onTier). `applyFlesh(c, kind)` in
  `squad.ts` (re-applied when .lod/.far meshes arrive) and `zombie.ts` (constructor and spawn). Fogline only.
- Stage 5: `src/engine/ragdoll.ts` (new): Verlet limp-body deaths for the MakeHuman rig (`Ragdoll`, `RAGDOLL`: on,
  max 6, delay, range). `zombie.ts`: after `RAGDOLL.delay` s dead it goes limp (skips mixer/poses/react while limp;
  `reset()` on spawn restores the bones). `game.ts` turns `RAGDOLL.on` on for the High tier only.
- Stage 6 (Blighthold): `src/blight/flow.ts` (FlowField over `village.walk`, `FLOW`), `src/blight/ai.ts` (DeadAI: drift /
  notice / chase, `AI` tuning). `world.ts` updateDead: `this.ai.update(...)` sets steering, `ai.reset(d)` in spawn,
  and each dead's move is passed through `collide.ts slide()` (skipped if it starts inside a box).
- Stage 7 (Blighthold): `src/blight/firefx.ts` (FireFx: embers as Points, smoke as an InstancedMesh, animated in the
  shader from `uFxTime`; tuning in `FIREFX`). `world.ts` builds it from `village.torches` and calls `fireFx.update(time)`.
- Stage 8 (Fogline): `src/game/bloodmarks.ts` (BloodMarks, `BLOODMARKS`): `combat.ts` traces 2.2 m on behind a body hit
  for a wall spray, queues a pool on a kill, and calls `blood.update(dt)`. Gore: Full only.
- Stage 9: final checks and contact sheet (`reference/realism/final/contact.jpg`). Open items (UAL2 zombie clips,
  barricade climbing, moans) are listed at the end of `REALISM_PROGRESS.md`. A new chat continues with:
  "Read REALISM_PROGRESS.md and the HANDOFF Realism upgrade section and continue."
- Stage 10: UAL2 zombie clips (CC0, from OpenGameArt) added to both animation files with `tools/blight/add-clips.mjs`
  (also in the KEEP lists of trim_anims.mjs / anims.mjs). `gait.ts walkGait(b, speed, lurch)`; `zombie.ts` / blight
  `dead.ts`: `LURCH` (share on the zombie walk, scratch attack), `lurch` per zombie; Fogline knock-downs end with
  `LayToIdle` (`gettingUp`); `poses.ts shamble(..., lean)`; `?lineup` buttons for the clips (and `lineup.camera`).
- Stage 11 (Fogline people): `look-flesh.ts` paints short hair on the scalp where gear.ts hid the hair (`uHairOn`, from
  the Head bone), soft cloth folds (bump from the rest pose, `CLOTH`, `setFold`), dull dead skin. `?lineup` has
  `lineup.setHeight(cam, aim)` for close-ups.
- Stage 12 (Rocketbox test): two Microsoft Rocketbox (MIT) people fitted to our UAL skeleton with
  `tools/forge/rocketbox.sh` (FBX2glTF -> `rocketbox.py`: mh_body-style joint fit, weights summed onto our joints, face
  bones -> Head; `ww1` re-dyes the uniform khaki and drops helmet/knife, `dead` greys the skin and dirties the clothes
  -> pack.mjs LODs). `rb_soldier` is first in squad.ts MODELS, `rb_zombie` is a shambler (waves.ts). Licence:
  `public/models/Rocketbox-License.txt`. More people = run the script on more avatars (README in its header).
- Stage 13 (Blighthold knights): the real cast in play; `src/blight/kit.ts` armour kit (layers from the body's own
  clothes, shader patterns, steel pieces; loadouts knight / captain / spear / crossbow / archer); `src/blight/watch.ts`
  the Watch (five of the knight's company: Follow / Hold button, fight, go down, get up, call out; the dead pick the
  nearest of knight and Watch). World load stops if Thornwick is left mid-load.
- Stage 15 (body by body and the night light, mostly Holdfast; plan in BODY_LIGHT_PLAN.md): hands, feet and toes with
  contact shadows, posture (weight, lean, breath, head look, arms), gun carry, flesh and hair on Holdfast's people,
  a backpack; post effects, fires, moon and haze, rim light, a wood with grass round Ridgeway, closer camera.
- Stage 14 (people and motion, all games): thirteen more Rocketbox people (WW1 squad x2, WW1 shamblers x2, modern dead
  x5, modern survivors x4); `engine/body.ts` keeps the stride phase across walk/jog/sprint cross-fades and eases speed changes; squad men
  turn smoothly; `engine/character.ts` `detailReach` keeps light bodies at full detail further out, 4x anisotropic
  character textures. Details: REALISM_PROGRESS.md Stages 13-14.

## Genre plan (claude/genre)

Plan: `GENRE_MASTER_PLAN.md`. Progress and "Next up": `GENRE_PROGRESS.md`. A new chat continues with:
"Read GENRE_MASTER_PLAN.md, HANDOFF.md and GENRE_PROGRESS.md and continue."

Adds the Director (pacing + Omens), Holdfast (modern colony, `?mode=holdfast`), Endure (survival on the WW1 map,
`?mode=endure`) and the Chronicle (time-travel campaign, `?mode=chronicle`) plus Era Rounds. Unfinished modes stay
hidden behind `GENRE.showUnfinished = false` (src/genre/modes.ts); `?genre=all` shows them marked "early".

File lanes (plan rule R4):
- Genre chat owns (creates freely): `src/genre/` (shared rules and parts), `src/director/`, `src/survive/` (Endure),
  `src/chronicle/`, `src/eras/ww2/`, `src/eras/modern/` (Holdfast), `public/eras/`, `tools/genre/`,
  `reference/genre/`, `recipes/genre/`, `GENRE_*.md`.
- Small flagged edits only (commit message says "lane:"; listed below as they happen): `src/main.ts` (routes),
  `src/game/state.ts` (Mode type), the mode screen file, `src/game/waves.ts` and `src/game/game.ts` (Director hooks,
  Endure switch), `src/game/rules/*.ts` (new optional parameters with defaults that keep today's behaviour),
  `tools/sim.ts`, `tools/perf-check.cjs`, `package.json` (new scripts), this section of HANDOFF.md, and a
  "Genre plan" section of CREDITS.md.
- Never edited by the genre chat: `src/blight/`, `public/blight/`, `tools/blight/`, `BLIGHTHOLD_*.md` (except the one
  Step E9 hook, once Blighthold Step 120 is done). Fogline plan Steps 82-100 files while that chat runs.
- Start gates: Phases D, E and F change the Fogline game itself and wait until PROGRESS.md shows Fogline Steps 82-89
  done (or Tim says the Fogline chat is stopped).

Lane edits so far:
- A1: `src/main.ts` route for `?mode=holdfast|chronicle|endure` (lazy imports, loading panel, Back);
  `src/game/state.ts` Mode adds `'endure'` (modeFromQuery unchanged); `src/engine/menu.ts` (mode screen) takes
  optional `genreCards` and sends `mode-genre` taps to `onMode`; `src/game/game.ts` passes
  `visibleModes(genreFlags(location.search))` and skips `medalKeeper.newGame` for 'endure'; `package.json` test runs
  `tools/genre/no-static-import.mjs`.
- A6: `package.json` scripts `genre:perf` and `genre:phone`.
- B4: `tools/sim.ts` `--director` flag and `director-report N seed cap model` command (the Director paces spawns; output without the flag unchanged).
- B5: `src/game/game.ts` field `dirWatch`, a lazy `import('../director/debug.ts')` only with `?debug&director`, and one `dirWatch.update(dt)` line in `frame()` for Hold the Line (watch only: nothing in the game changes).
- C1: `package.json` script `genre:memcheck`.
- src/genre/track.ts (genre-owned): `Tracker.disposed`, so loads that finish after leaving stop.
- C14: src/genre/eras.ts modern pack now reads its guns from src/eras/modern/arms.ts (genre-owned file; no lane file touched). tools/genre/forge_modern.py + forge_shim/ run tools/forge/ unchanged (the shim swaps trench.outfit at import time inside the forge's own subprocesses, for recipes with a "modern" section only).
- C14 (lane: package.json): "genre:models" script (tools/genre/model-budget.mjs, the modern models' triangle and size budget).
- G4 (lane: package.json): "genre:sim" script (tools/genre/holdfast-sim.ts, 100 Holdfast campaigns per difficulty).

Holdfast: how to try it, test hooks and debug keys (G5):
- Play: the mode screen's Holdfast card, or `?mode=holdfast` (title card: Continue / New on Quiet, Hard, Dire / How to play). `?mode=holdfast&play` skips the card (a new Hard campaign). Save: localStorage `fogline.holdfast.v1` (saved each dawn, cleared when a campaign ends).
- URL flags: `&debug` (keys below), `&hour=22` (start at that hour), `&tier=low|medium|high`, `&bench=crowd` (the crowd bench), `&lineup` (the modern models in a row).
- Debug keys (with `&debug`): N skip to the next dawn (swarms on the way count as held), K break the Command Desk (a loss), J jump to just before the next swarm, 1-9 put one of each kind of dead 12 m in front of you.
- Hooks: `window.holdfast` (the app: `enter()`, `leave()`, `slot`, `sound`), `window.genre` (`ready`, `stats()`, `view(x, y, z, lx, ly, lz)`, `app`); `genre.app.world` has `save`, `fight`, `swarm` (`benchFinal(n)`, `next()`), `night`, `plan`, `roster`, `research`, `day`, `skipDay()`.
- Checks: `npm run genre:perf` (views in reference/genre/perf-views.json, incl. the last swarm and the breach), `npm run genre:memcheck`, `npm run genre:phone`, `npm run genre:models`, `npm run genre:sim` (balance; reference/genre/balance.md).

Things Tim can change easily (genre):
- Which genre modes show on the mode screen: `GENRE` in `src/genre/modes.ts` (`ready` per mode, `showUnfinished`). `?genre=all` shows every card.
- Genre save keys: `GENRE_SAVE_KEYS` in `src/genre/save.ts` (`fogline.holdfast.v1`, `fogline.endure.v1`,
  `fogline.chronicle.v1`). Each mode saves `{ version, data }` through `GenreSlot`; raise `version` and add a `steps` entry to change a shape.
- Era packs (weapons, wall buys, box odds, perks, upgrade, dead) for ww2/modern/medieval: `WW2`, `MODERN`, `MEDIEVAL` in
  `src/genre/eras.ts`. The ww1 pack is read from Fogline's own tables: change those, not WW1. Pay for new eras: `ERA_PAY`.
- World clock for Endure/Holdfast: `CLOCK` in `src/genre/clock.ts` (60 real s per game hour, day 06:00, night 21:00, 45 s dusk/dawn).
- Crowd near/far: `CROWD` in `src/genre/crowdrules.ts` (near radius 25 m Medium / 18 m Low, 2 m band, 0.25 s fade, 24 / 14 full zombies); look and near-zombie detail distances: `CROWD_LOOK` in `src/genre/crowd.ts`; the bench: `CROWD_BENCH` and `CROWD_BODIES` in `src/genre/crowdbench.ts`.
- Genre phone budgets: `reference/genre/perf-budget.json` (Medium 350k / 220, Low 180k / 140); the views `reference/genre/perf-views.json`; phone routes in `ROUTES` at the top of `tools/genre/phone.cjs`.
- Director intensity: `INTENSITY` in `src/director/intensity.ts` (what raises it, decay 6/s after 3 s disengaged).
- Director pacing: `DIRECTOR` in `src/director/director.ts` (peak 70, sustain 3-5 s, relax 30-45 s, mobs every 90-180 s of 10-18, specials timers, boss deck, spawnMul per state).
- Omens: `OMEN_CARDS` and `OMENS` in `src/director/omens.ts` (16 cards: name, card line, weight, first night, effect).
- Director debug overlay: `DIRECTOR_DEBUG` in `src/director/debug.ts` (seconds of history, state letters). Open it with `?mode=hold&debug&director`.



## Weapons, grips and first-person arms (Step 34)
- `src/blight/weapons.ts`: placeholder weapons (sword, axe, spear, bow, crossbow, shield, torch), each with grip frames (`at`, `axis`, `palm`, radius, style) and `LOADOUTS` (`?weapon=` picks one). Real weapon models come later; keep the grip frames when they're swapped.
- `src/blight/grip.ts`: `HandRig` puts a hand on a grip (reach + exact wrist turn) and closes each finger until it touches (bisection). The palm direction is measured live, so left and right work the same.
- `src/blight/hold.ts`: `Holding` = weapon + hands. Third person rides the clip's hand; two-handed weapons use `HOLD.third` poses. `gaps()` reports finger gaps and reach misses (mm in the bench note).
- `src/blight/fparms.ts`: `FpArms` (`?fp`) cuts `player_man` to its arms, places the shoulders every frame (`FP.shoulders`, pulled toward far grips by `FP.reach`) and drives holds/swing from `FP` (top of file).
- The hero's old box sword is gone; `hero.holding` carries the weapon. Bench items `grip_<loadout>`.

## Hands that live (Step 35)
- `src/blight/alive.ts` (`ALIVE` at the top): `HandLife` gives breath / tremble offsets for the FP hold and per-finger extra curl; `Wind` is the stand-in stamina until Phase F. FpArms applies it (`HandRig.nudge` bends a finger after the grip closes).
- `src/blight/handgrime.ts` (`HAND_GRIME`): blood (hits landed / wounds), mud (crouch-moving on wet ground), soot (holding a torch). `applyHandGrime` sets the skin uniform `bfGrime` (define `BF_SKIN_GRIME`, only on the hero and FP arms: `applySkin(..., { grime: true })`) and tints `mh_nails`. `&grime=b,m,s[,dry]` starts with grimy hands.
- skin.ts: new attribute `skinGrime` (knuckle seams widened + distal finger segments) and `SKIN.grime` colours. Step 44 should fold the hand layer into its whole-body masks.

## Layered eyes (Step 36)
- `src/blight/eyes.ts` (`EYE` at the top): `applyEyes(root, tier, tracker, {dead})` replaces each `fire_eyes` mesh (full models only, Medium and up) with a ring-mesh eyeball skinned like the forge eye (nearest vertex), plus two child layers bound to the same skeleton: an additive cornea dome (highlight only) and the tear line. The iris colour comes from the forge texture through a per-eye affine uv fit; our own pupil, limbal ring and fibres are drawn over it. Lids are found from the lash roots (`lidLines`).
- The hero's pupil follows the light at the head (`Pupil`, `world.ts`); the dead have fixed pupils (`BF_EYE_DEAD`). Bench `&lux=` and `&forgeeyes`.
- Generated geometries are cached per forge geometry and tier and tracked (freed on leave). Material names contain `eyes` so the LOD shadow rule skips them.

## Lashes, brows, fine hair (Step 37)
- `src/blight/finehair.ts` (`HAIR` at the top): `applyLashesBrows(root)` (cutout per tier AA, alpha floor + thinning, no shadow casting); `addArmHair(skinMesh, tier, tracker)` (Ultra; scattered skinned cards with a generated strand texture; `disposeFineHair()` on leave).
- skin.ts: peach fuzz rim (`SKIN.fuzz`, uniform `bfFuzz`, `&nofuzz`). Bench `&forgehair` keeps the forge lashes/brows.

## Teeth, tongue and mouth (Step 38)
- `src/blight/mouth.ts` (`MOUTH` at the top). `applyMouth(root, tier, tracker, {dead, seed})` (Medium and up) does three things:
  - adds a `bf_jaw` bone under the head, including on skins that carry their own skeleton copy;
  - moves the chin and lower lip onto the jaw (hard step between the lip corners, cheek ramp past them), cutting the lip lining that joins top and bottom;
  - builds one skinned mesh `bf_mouth`: gums, period teeth, tongue and a dark inside, with roughness and depth darkening per vertex.
- It returns `MouthRig.open(0..1)`.
- The slit comes from `findMouth` (point profile), then `slitFromSlice` (mesh slice near the usual height under the eyes). Tested in `mouth.test.ts`.
- dead.ts: within 25 m the jaw rests slightly open, groans now and then, gapes at 0.95 on a lunge, and hangs at 0.35 when dead. The hero also gets a mouth.
- Bench: `&jaw=0..1`, `&nomouth`. Pictures and notes are in `reference/blight/38/`. Tuning knobs: `MOUTH.missing*`, `enamel`, `jawOpen`, `cornerHalf`, `occ*`.

## Head hair cards (Step 39)
- `src/blight/hair.ts` (`HEAD_HAIR` at the top: styles, who wears what, hairline table, layers, per-tier counts, highlight lobes).
- `applyHeadHair(root, id, tier, tracker, {dead, seed})` (Medium and up) builds a feathered cap, 3 card layers, tails and braids, or a coif or cap-and-veil. The forge hair on the full-detail level gets `setDrawRange(0, 0)`; the .lod / .far levels keep theirs.
- `disposeHeadHair()` runs in world dispose. The world gives the hero and the dead hair; `&forgehead` turns it off. The stand-in models have their own entries in `HEAD_HAIR.cast`.
- hair.test.ts checks:
  - every cast member's colour equals its recipe's `hair_color`;
  - all 8 styles are worn;
  - the per-tier triangle caps.
- To change someone's style, edit `HEAD_HAIR.cast`. Bench: `&style=`, views `head` / `back`. Pictures: `reference/blight/39/`.

## Beards, stubble, wet and dead hair (Step 40)

- `src/blight/beard.ts` (new): `BEARD` table at the top (who wears what, stubble from the recipes' `blight.stubble`,
  area, styles short/full/moustache, per-tier cards). `applyBeard(root, id, tier, tracker, {dead, seed})` adds
  three things: a `skinStubble` weight (short-hair bump, `BF_SKIN_STUBBLE`), a `skinBeard` colour+amount
  (packed roots tinting the skin, `BF_SKIN_BEARD`, kept on every LOD), and a `_beard` card mesh skinned to each
  root's bones (so it follows the jaw). `bfBeardInfo` on the face mesh.
- `hair.ts`: wet hair (`setHairWet(0..1)`, one shared uniform; world.ts soaks it in rain), dead hair loss
  patches, matting and dirt, `looseBoost` for long locks, and `hairShadows()` (the alpha cut in the shadow
  shader; three overwrites alphaTest on custom depth materials). The scalp cap now encodes hairA 4..5 (was 2..3).
- Shared files touched: none outside src/blight.

## Faces that move (Step 41)

- `src/blight/face.ts` (new): `FACE` table at the top. `applyFace(root, tier, {seed, mouth, steam})` (Medium and up,
  living people only; call after applyEyes and applyMouth) adds `bf_lid_r/l` (at the fitted eyeball centres) and
  `bf_brow_r/l` bones under the head, reweights upper-lid skin, upper lashes and brows onto them, and returns a
  `FaceRig`: `update(dt, {effort, pain, fear, winded}, cold)`, `flinch()`, `hold(lids, state)`.
  Breathing adds a small turn to `spine_03` on top of the animation. `BreathSteam`: one Points pool for all breath.
- world.ts: hero face + steam (High/Ultra); fear from the nearest dead; flinch in `hurt()`.
- bench: `&blink=0..1`, `&expr=effort|pain|fear`, `&winded`, `&steam` on any living cast member.
- Shared-array bug fixed in mouth.ts too (skeleton copies shared `boneInverses`).
- Shared files touched: none outside src/blight.

## Scars, wounds and bruises (Step 42)

- `src/blight/marks.ts` (new): `MARKS` table at the top (scar places on the face, who has which scar — copied from
  the recipes and checked by marks.test.ts — wound sizes, hit parts, kinds). `new Marks(root, seed)` patches the
  figure's skin and outfit materials (`markMaterial`, chained onBeforeCompile, own varyings) and keeps up to 12
  marks per material: `scars(names)`, `wound(part, kind, dirTowardAttacker)`, `bandage(wound)`, `update(dt)`.
- world.ts: hero wounds in `hurt()`; bench: scars on every cast member, `&wound=part:kind,...`, `&woundage`,
  `&bandage`, new view `arm` (left forearm).
- Shared files touched: none outside src/blight.
- Holdfast camera: `SURVIVOR` in `src/eras/modern/survivor.ts` (over-the-shoulder distance and offset, the portrait-phone distance and offset, field of view, which body you wear).
- Ridgeway's plan and placeholder look: `TOWN`, `HOLDFAST` (yard, shop, forecourt, car wash, gate) and `BLOCKOUT` (colours, room size, door width) in `src/eras/modern/ridgeway.ts`; drawn in `reference/genre/RIDGEWAY_LAYOUT.md`. Day and night light: `TOWN_LIGHT` in `src/eras/modern/lights.ts`.
- Holdfast survivors: `MODERN_TRAITS`, `MODERN_NUMBERS`, `STANDING` (xp per kill, rucksack, mission; Resident 100, Pillar 300), `PILLAR_PERKS`, `MODERN_NAMES` in `src/eras/modern/people.ts`.
- Holdfast jobs and upkeep: `JOBS` and `UPKEEP` (food each, medicine per injured, fuel per generator, starving, untreated wounds, infection a day, scavenging risks) in `src/eras/modern/colony.ts`.
- Holdfast morale: `MORALE` in `src/eras/modern/morale.ts` (lasting and timed modifiers, fight and leaving thresholds, good-times bonuses).
- Holdfast Plan mode: `PLAN` in `src/eras/modern/plan.ts` (camera height 28 m, 60 degrees, zoom 0.6-1.6, pan speed, portrait ortho size). Buildings and the grid: `BUILDINGS` and `BUILD` in `src/eras/modern/buildings.ts` (costs, build points, footprints, 2 m grid, 24 at most, hammering 10 BP a second).
- What buildings do each day: `BUILDING_DAY` in `src/eras/modern/buildings.ts` (Infirmary healing with Medicine I, Workshop repair points, Workshop II, Field Clinic).
- Holdfast walls and traps: `WALLS` (Fence 2M 200 hp, Sandbags 4M 600, Barrier 6M + Workshop 1200, Concrete 10M + Fortification 2500, Gate, Spikes, Wire, Floodlight) and `WALL_DAMAGE` (walker 6/s, runner 4, Brute 30, Bloater burst 300 in 4 m, pick radius 20 m) in `src/eras/modern/walls.ts`.
- Holdfast recruits and crew: `RECRUIT` in `src/eras/modern/recruits.ts` (radio 40%, hiding 25%, start with 1, the bodies survivors wear) and `CREW` in `src/eras/modern/crew.ts` (6 shown at most, where each job stands).
- Scavenging: `SCAVENGE` in `src/eras/modern/scavenge.ts` (containers per building, search seconds, quick-search noise, rucksack slow-down) and `MODERN_LOOT` (what each building kind holds).
- Noise memory: `HEAT` in `src/genre/heat.ts` (how much each noise adds, how fast it cools per hour, how many extra dead hot cells draw).
- Indoor light: `TOWN_LIGHT.indoorHemi` in `src/eras/modern/lights.ts` (fill light inside searchable rooms).
- Ridgeway's dead: `TOWN_DEAD` in `src/eras/modern/deadsim.ts` (how many per block and round a nest, sight by day/night, how long they hunt, reach, damage and speed per kind, corpse time) and `PLAYER_HP` (your health, regeneration, the injury for going down).
- Holdfast fighting: `FIGHT` in `src/eras/modern/fight.ts` (rounds per unit of ammo, range, starting gun and melee weapon); the guns and melee themselves are `MODERN_GUNS` / `MODERN_MELEE` in `src/eras/modern/arms.ts`.
- Outposts and Blight Nests: `OUTPOST` and `NESTS` in `src/eras/modern/outposts.ts`; the flag, locker size and nest gas damage are `TERRITORY` in `src/eras/modern/townfight.ts`; how a nest looks is `NEST_LOOK` and which bodies the dead wear is `DEAD_LOOK` in `src/eras/modern/deadui.ts`.
- Swarms in play: `SWARMS`, `HOLDFAST_DIFFICULTY`, `PILE`, `BUNK_INFECT` and `HOLD` in `src/eras/modern/swarms.ts` (calendar, warnings, sizes, prowlers, the climbers' pile, the Bunkhouse door, the Command Desk's 2000 hp); `SWARM_RUN` and `WALL_LOOK` in `src/eras/modern/swarmui.ts` (how fast a swarm steps in, how many walk at once, runner share, wall colours); `SIEGE` in `src/eras/modern/siege.ts` (wall heights, claw reach, how hard they hit the desk).
- Holdfast nights: `NIGHT` in `src/eras/modern/night.ts` (walkers +15%, Nightrunner speed 7, 400 hp, sight cone 50 m / 70 degrees, call 30 m, flee 3 s, Pursuit levels, out-at-night rewards) and `NIGHT_RUN` in `src/eras/modern/nightui.ts` (how many Nightrunners roam, where they appear, floodlight and UV torch cones).
- src/eras/modern/specials.ts: KIND_MIX (which kinds turn up in the blocks and in each swarm, by day) and SPECIAL (Screecher scream range/stun/call, Bloater wall damage 300 within 4 m and its gas, the Bulwark's size and hit points, knives you start with).
- src/eras/modern/kit.ts: CRAFT (what the Workshop makes and for how much: pipe bomb, molotov, lure, knife, nail bat, machete, fire axe, nail gun), LOOT_GUNS (what a scavenged rifle or shotgun becomes), MAX_THROWN.
- src/eras/modern/deadui.ts DEAD_LOOK: which modern bodies each group of the dead wears (civ / riot / bloater / crawler) and how many of the near-body pool each special group keeps. recipes/genre/modern/*.json: the 15 modern people (their "modern" section: tint, top, legs, vest, shoes colours, grime); rebuild with tools/genre/forge_modern.py (FAR there = the far level's triangle share).
- src/eras/modern/recruits.ts RECRUIT.models: which modern survivor bodies the colony wears.
- src/eras/modern/townfight.ts THROW_PICK_SEC: how long to hold the throw button to switch between pipe bomb, molotov and lure (a tap throws).
- src/eras/modern/research.ts RESEARCH_FX: Gardening's extra food per farmer, how fresh a bite the Antiviral still cures (and its medicine), Fortification's gate multiplier. (RESEARCH / RESEARCH_COST there: the nodes and their costs.)
- src/eras/modern/turrets.ts TURRET (auto-turret range, rate, damage, health, rounds per ammo) and townfight.ts TURRET_LOOK (gun height, how far its shots are heard); buildings.ts turret (its cost: 5 materials stands in for the plan's 3 materials + 2 parts).
- src/eras/modern/market.ts MARKET: the Market Stall's rate (3 for 1), the visiting trader's rate (2 for 1) and how often the trader comes (every 3 days).
- src/eras/modern/buildings.ts BUILDING_DAY.fieldClinicCureBelow: how old a bite (infection share, about 2 days) the Marshal's Field Clinic still cures. kit.ts CRAFT.ammo: what the Warden's Armoury charges for a unit of ammo. research.ts DEMOTE: the morale a demoted leader loses and for how many days.
- src/eras/modern/campaign.ts HOLDFAST_OMEN_IDS: which of the Director's omen cards Holdfast deals at dawn for the night ahead (only add a card whose effect Holdfast reads: swarm size, the dead's speed, gun jams, loot). app.ts HOLDFAST_START.difficulty: the difficulty picked on the Holdfast card at first. swarms.ts HOLDFAST_DIFFICULTY: Quiet / Hard / Dire (swarm size, upkeep, prowlers from which day, radio warnings).

## Skin tone, age and weather (Step 43)

- `src/blight/winter.ts` (new): `WINTER` table at the top (each cast member's age and weather, copied from the
  recipes and checked by winter.test.ts; line depths; chapping; sweat). `applyWinter(root, id, tier, {dead})`
  patches the face skin material (after applyMouth, which places the slit) and returns its uniforms
  (`bfWSweat` 0..1). `sweatStep(sweat, winded, dt)` for the world.
- world.ts: hero (stand_villager fallback traits) sweats when winded; the dead get age lines. bench: every cast
  member, `&sweat=0..1`.
- Shared files touched: none outside src/blight.

## Dirt, blood, wet and soot layers (Step 44)
- `src/blight/grime.ts`: per-vertex `bfLayers` (mud, blood, soot, dryness) on every hero mesh; `Grime.splash/region/kneel/weather/wash/update`. Tuning in `GRIME` at the top.
- `world.ts`: hits splash blood at the wound mark; landed blows spatter the right arm and chest; crouching muds the knees; the torch soots the left hand and face; falling muds the back; rain wets.
- Bench: `&grime=fight`, `&wet=1`, `&wash`. Tests: `grime.test.ts`. Pictures: `reference/blight/44/`.

## The crowd and far people (Step 45)
- `&dead=N`: up to `TIERS[t].maxDead` full characters, the rest far impostors (`crowdSplit` in impostor.ts).
- `TIERS[t].fullDead` (2/4/10/20): only that many of the nearest dead may be at full detail (`fullSet` in lod.ts, `Dead.minLevel`).
- `LOD_FADE.near = 8`: nobody within 8 m changes level.
- The crowd copy gets the jaw rig before its impostor bake (shared geometry was re-weighted by Step 38).
- `World.stop()`: leaving while loading frees late arrivals and stops.
- Medium, 60 dead, after 20 s: wall 406,600 tris / 231 draws, square 268,597 / 265. `frame-profile.cjs` reads the first frames, before the dead settle their levels.
- Tests: `crowd.test.ts`. Notes: `reference/blight/45/`.
- src/eras/modern/sounds.ts HOLDFAST_SOUND: which code-made sound (any name in src/engine/sfx.ts SFX) each Holdfast gun and event plays (siren for a swarm, howl for a Nightrunner's shriek), how often the nearest dead groan and how often bites sound. HOLDFAST_MUSIC: the calm and fight music layers, their loudest level, how fast they fade, how many dead near you make it a fight.
- src/eras/modern/plan.ts PLAN.zoomStep: how much one tap of Plan mode's + / - buttons zooms.
- src/eras/modern/balance.ts STEADY: how the balance sim's steady player plays (kill rates, skill spread, what they bring home, recruits, build order, research); npm run genre:sim prints the win rates, reference/genre/balance.md has the results. swarms.ts GUARDS: guards' kills a second and rounds a kill during a swarm; HOLD.deskMendPerDay / deskPerRepairPt: how much of the Command Desk is patched each dawn; SWARMS.size / finalMul (tuned in G4); SWARM_RUN moved here from swarmui.ts. fight.ts FIGHT.roundsPerAmmo: rounds in a unit of ammo (15). siege.ts SIEGE.deskMul: the desk's share of wall damage (0.3).
- src/eras/modern/app.ts HOW_TO_PLAY: the lines on the Holdfast card's How to play page.

## People phase check (Step 46)
- All 24 people shot in full/bust/hand/nails/eye/mouth views on Medium and Ultra: contact sheets in `reference/blight/46/`.
- Tricount: `soldier_6.lod.glb` is 2 tris over its budget, but it is a WW1 file identical to main — left alone.
- Follow-up: dead knuckle wound rims read a bit bright on Ultra. NEEDS PHONE TEST: bench hand/nails views on a phone.

## Fabric library (Step 47)
- `src/blight/fabric.ts`: 10 fabrics (`fabricMaterial(t, sets, name, tier, size)`), texture sets `fab_*` in `textures.ts`.
- Sources fetched by `tools/blight/fetch-textures.mjs`, prepared by `tools/blight/fabrics.py`, encoded by `textures.mjs` (`FABRIC_TIERS` caps size per tier).
- Bench `?mode=blight&bench=fabrics&view=fabric&fab=<name>`; pictures in `reference/blight/47/`. Not worn by anyone yet (Step 52).

## Cloth shading (Step 48)
- `src/blight/clothshade.ts`: `applyCloth(root, id, tier, weaves)` swaps `mh_outfit` for a sheen `MeshPhysicalMaterial` plus a fading triplanar weave bump. Call it right after `applySkin` (before grime / probes / shadows chain onto the material). `loadWeaves(sets, ids, tier)` loads the weave maps.
- Wired in `world.ts` (hero, dead, late LOD meshes) and the bench (`&cloth=`, `&nocloth`, `&noweave`, `&dir=x,y,z`). Fabric swatches get sheen too.

## Leather (Step 49)
- `src/blight/leather.ts`: `leatherMaterial(t, sets, 'veg_tan'|'rawhide'|'black_worn', tier, w, h, bendV)` on a geometry given `leatherPiece(geo, w, h)` (piece coords in m): stitching, burnished edges, rubbed shine, cracks at the bend. Set `fab_leather` (ORM blue = cracks).
- Boots on forge outfits get leather grain + polish, no sheen (`clothshade.ts`). Kit items (belts, scabbards, quivers...) adopt it in Step 52.
- `tools/blight/serve.cjs` now starts vite in the repo folder and waits/retries (shot scripts were flaky).

## Mail (Step 50)
- `src/blight/mail.ts` `mailMaterial(t, sets, tier, mode)`: textured riveted mail (set `mail` from `tools/blight/mail.py`, ORM blue = ring coverage). 'piece' mode needs a `bfPiece` attribute (`leatherPiece`), 'bind' mode is for skinned kit (Step 52). Fades to solid per tier (`MAIL.fade`).
- Bench `&dist=<m>` sets the camera distance for any view.

## Plate and steel (Step 51)
- `src/blight/plate.ts` `steelMaterial(...)` (sets `plate` + `rust` from `tools/blight/plate.py`): hammer marks, polish, file-marked edges, rust stages by amount (`PLATE.rust` presets: watch light, dead_knight heavy). Rivets `rivetGeometry()`. Bench `breastplate`.

## The Layered Kit (Step 52)
- Since the stage 13 merge, play dresses the knight and the Watch with main's `src/blight/kit.ts` (`wearKit`, outermost layer per region, rigid pieces, LOD catch-up). My fitted kit moved to `src/blight/kitfit.ts` and dresses bench figures only (`<cast id>&kit=auto`); its clearance numbers are in `reference/blight/52/NOTES.md`. Bench `kit_<id>` shows play's kit.
- `src/blight/kitfit.ts`: `PIECES` (gambeson, mail shirt, breastplate, coat of plates, surcoat, tabard, coif, hood, bascinet, kettle hat, gloves, gauntlets, chausses, sabatons), `LOADOUTS` (knight, watch_captain, watch_spear[_bascinet], watch_crossbow, watch_archer), `loadoutFor(id)`, `protection`, `burden`, `applyKit(root, loadout, tier, tracker, sets)` and `kitClearance`.
- Pieces are cut from the figure's own skinned mesh and offset along its normals, so they deform with any clip. Skirts (`hideMin`) do not hide below the hip.
- Wired: bench `castPerson` (`&kit=auto|<loadout>|a,b,`, `&anim=&at=`). Play: `hero.load(kit)` with main's knight loadout (`&kit=none` = the forge clothes).
- Pictures and numbers: `reference/blight/52/NOTES.md`.

## Cloth motion (Step 53)
- `src/blight/cloth.ts`: `ClothSim` (Verlet, tethers, drag, capsules; no three.js), `ClothRig` (a sheet pinned to a bone, world-space mesh), `hangCloth(root, kit, kinds, tier, t, sets)` (cloak and the free skirt), `ClothSet` (nearest 3 move; `.ms` cost), `windAt(t)` (the weather's breeze), `CLOTH_WEAR` (who wears a cloak).
- `measureFit(root)` measures any dressed figure; `skirtSpan(fit)` = pelvis to just above the knees. kitfit's `applyKit(..., { clothSkirt })` stops its surcoat / tabard at the hip and returns `skirt` and `fit`.
- Play: the knight's cloak and a free madder skirt move (main's split `skirt` piece is left off on cloth tiers; `&nohang` keeps it). The Watch keep their split skirts (only the knight's cloth moves for now). Bench: `&sim=<s>&run=<m/s>&wind=<m/s>`, `&cloak` for anyone, `&nohang`.
- kitfit meshes are frustum-culled (big shadow-pass saving). World hides card hair after it is added when the kit hid the hair (`userData.hideHair`).
- Shared Blighthold edits in main's files (flagged): `kit.ts` `mergeRigidSteel` (one draw for a figure's rigid steel), `hero.ts` `armWithSword` makes one mesh, `hero.load(kit)` takes the loadout, `watch.ts` `load(..., count)` (`&watch=N`). High/Ultra draw calls over target since the Watch: Step 127.

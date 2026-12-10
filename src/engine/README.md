# Fogline engine — what each piece does (plain English)

These files were copied from **Elemental Bastions** and **Character Forge** (copied, never moved — both
original projects are untouched), with the samurai parts taken out, plus a few new small files to glue
them into a first-person game.

| File | What it does | Came from |
|---|---|---|
| `stage.ts` | Sets up the 3D drawing: realistic colour handling (ACES tone mapping), soft shadows, the sky dome with moving clouds, fog, and the sun + sky light. Caps the screen sharpness on phones so they stay fast. | New, using EB's renderer settings |
| `sky.ts` | The colours and light for each time of day. Fogline adds a "Trench dusk" look (grey-green overcast). | EB, unchanged except the new preset |
| `perf.ts` | The "quality governor": watches the frame rate and drops to Medium/Low if the game gets slow, and applies the graphics preset you choose (Auto / Low / Medium / High). Also the FPS counter. | EB, unchanged |
| `settings.ts` | Your saved settings (graphics, gore level, look speed, aim assist, volumes). Kept on the device. | New (same idea as EB) |
| `menu.ts` | The pause menu and settings screen. | New (same idea as EB) |
| `input.ts` | Controls: keyboard + mouse, phone thumb-stick + drag-to-look + buttons (Fire, Aim, Reload, Jump, Crouch, Swap, Pause), and game controllers. | Rebuilt from EB's input for a shooter |
| `gamepad.ts` | Controller rules (dead zones, look curve, which button does what). | EB, button map changed for shooting |
| `move.ts` | Walking/running/jumping physics: speeding up and slowing down like a person, landing weight. | EB, **unchanged** (its own tests still pass) |
| `fps.ts` | The first-person player: uses move.ts, adds crouching, ladders, and the camera feel (head bob, landing dip, recoil kick, screen shake). | New |
| `collide.ts` | Keeps you from walking through walls; lets you step up small ledges (like a fire step) but not climb a 2 m trench wall. | New |
| `audio.ts` | Sound: EB's mixer (volume groups, ducking, limiter so loud guns never crackle) plus 3D sounds that come from a place in the world. | EB mixer + new 3D layer |
| `mix.ts`, `mixer.ts` | The mixer's rules and wiring. | EB, unchanged |
| `character.ts` | Loads a Character Forge person (body, clothes, skeleton, animations; a lighter far-away version too). | Character Forge runtime, katana/samurai animator removed |
| `steer.ts` | Bot basics: walk toward a goal, don't bump into friends, pick the best target, turn smoothly. | New (same ideas as EB's brain/sim) |
| `lod.ts` | Makes simpler versions of a mesh for far away. | EB, unchanged |

Not copied (samurai-only): elements, bending, sword combos, cores, bases, Conquest tickets, towers, classes.

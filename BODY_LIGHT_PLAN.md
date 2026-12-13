# Body-by-body realism and night lighting plan (Realism stages 15+)

Tim (Dec 12): "make me a plan step-by-step, very specific with each body part to make it more realistic. Step one
the hands, step two the feet and the toes, etc., all the way to the body, the neck, the arms, and work out very
detailed lighting graphics to match this image ... work on each thing one little bit at a time and do not finish
until the goal is complete."

Reference: a phone recording of State of Decay 3 gameplay Tim sent (not kept in the repo: it is someone else's game). What to match:
the night look and how real the people are. Rules: we match the *kind* of picture (light, mood, detail), never that
game's characters, art, logos or names. Free assets only (CC0 / MIT), credited.

What the reference shows, and so what "done" means:
- **People:** real proportions, hands that hold things, feet planted on the ground (no sliding, no sinking), the
  body leans and twists as it moves, the head looks where it is going, clothes with folds and sheen, a backpack.
- **Light:** a dark blue-green night; a fire is the brightest thing, glowing (bloom), flickering, throwing warm light
  on everything near it, with embers and smoke; moonlit haze between trees; black, crushed shadows; rim light that
  picks the person out of the dark; wet, dense grass and tall trees.
- **Camera:** over the shoulder, the person low in the frame on one side.

Where: the body work is in the shared engine (`src/engine/`), so every Fogline game gets it (WW1, Holdfast, Endure,
Blighthold where it uses the same helpers). The lighting work is for **Holdfast's night** (`src/eras/modern/`), the
game that is the same kind of game as the reference (third person, modern, survivors, open ground at night).

Each step: build it, look at it close up on a phone-size screen (before / after picture in
`reference/realism/15-*`), check tests and the phone budget (480k triangles / 270 draws on Medium), then the next.

## Part A: the body, one part at a time

### A1. Hands
1. Holdfast's survivor, recruits and crew get the hand rig (`engine/hands.ts`); now their hands are the clips' fists.
   - standing: `relaxed`; walking: `relaxed`; running: `loose`; holding a gun: `trigger` right, `cradle` left;
     swinging a melee weapon: `fist`.
2. Modern dead get `claw` reaching, `grab` when swinging, `limp` when dead (the WW1 dead already do).
3. Each person's fingers differ a little (`variety`), and the fingers settle slowly, not instantly.
4. Skin of the hand: knuckle creases and darker skin in the finger folds (shader, from the hand bones), so a hand
   reads as a hand at a distance and not a mitten.

### A2. Feet and toes
1. Foot planting: each foot is placed on the real ground height under it (two-bone leg IK: thigh, calf, foot), so
   on slopes, kerbs and rubble feet don't float or sink.
2. The ankle tilts to the slope of the ground under it.
3. Toes: the ball joint bends as the heel lifts (push-off) and when crouching, instead of the shoe staying flat
   like a plank.
4. No foot sliding: the stride speed follows how fast the person really moves (already), and turning in place
   steps instead of skating round.

### A3. Legs and knees
1. The knee follows from the foot planting (the hip drops on the lower foot's side).
2. Standing still: weight shifts slowly from one leg to the other.
3. Crouching: knees bend over the toes (with A2.3).

### A4. Hips and body
1. Lean into speed (forward when starting to run, back when stopping) and bank into turns.
2. Breath follows effort: fast and deep after a sprint, slow when standing.
3. Hip sway when walking; the spine counter-twists so the shoulders stay square.

### A5. Neck and head
1. The head looks where you are about to go (turning), and at the nearest danger (a zombie close by).
2. The head stays steady while running (the neck takes out the bounce, as people do).

### A6. Arms
1. When aiming, both arms bring the gun to the line of sight (right arm to the crosshair, left hand on the fore-end).
2. Arms swing with the stride a little more when unarmed, and relax down to the sides when standing.

### A7. Face, skin, hair, clothes
1. Skin: soft light through thin skin (ears, nose, fingers glow warm against a fire), a faint sheen.
2. Eyes: a wet highlight.
3. Hair: softer edges (no hard cards), darker roots.
4. Clothes: folds and dull cloth sheen on the modern people too (Stage 11's look on WW1 only now).
5. A backpack for the survivor.

## Part B: the night light (Holdfast)

1. **Post effects at night:** Holdfast gets the WW1 game's bloom, colour grade, vignette and contrast
   (`engine/post.ts`), tuned to the reference: shadows to blue-green, black blacks, warm highlights.
2. **Fires:** burning wrecks and barrels round the town: flame cards that glow, a flickering warm light, embers rising,
   smoke lit from below.
3. **Moonlight and haze:** a cool moon with soft shadows, and haze that glows round lights.
4. **Rim light:** a cool edge light on people so they stand out from the dark (the WW1 game has `engine/rim.ts`).
5. **Ground and trees:** dense dark grass round the town edge, trees with tall bare trunks at the edges.
6. **Camera:** over the shoulder, closer and lower, the person low and to one side of the frame.
7. **Check against the reference:** side-by-side pictures, phone Medium within budget.

## Progress

| Step | State | Notes |
|---|---|---|
| A1 Hands | done | Holdfast survivor / crew / dead have the hand rig (relaxed, loose running, fist swinging, trigger + loose aiming; dead: claw, grab, limp). Fingers drawn together per shape (`TOGETHER`): the Rocketbox hands are modelled spread, which read as claws. A1.4 skin creases skipped: the Rocketbox hand textures already have them, and a hand is ~20 px on a phone. |
| A2 Feet and toes | done | `engine/contact.ts`: soft contact shadow under every foot (one instanced draw for everyone; fades and grows as a foot lifts). `gait.ts` `footToGround`: a planted foot tilts to the ground's slope, the toes bend at the ball instead of going through the floor (every game: called from `plantFeet`, and for Holdfast's survivor and near dead). Foot IK on uneven ground was already there (`plantFeet`). |
| A3 Legs | done | `engine/posture.ts`: standing, the hips drop to one side and back every ~9 s with the feet kept planted (leg IK); knees follow the planted feet (A2). |
| A4 Hips and body | done | Chest leans into speeding up / back when stopping, banks into turns; breath gets faster and deeper after a sprint and recovers slowly. |
| A5 Neck and head | done | The survivor's head turns where the camera looks (neck 40%, head 60%, limits, eased); the crew glance at you within 7 m. Head steadying while running left out (the clips already keep the head fairly level). |
| A6 Arms | done | Hanging arms rest in against the body. The survivor now carries the gun you hold (the Fogline gun model it is built on): long guns low across the body in both hands, a handgun at low ready; aiming brings a long gun to the shoulder and a handgun out in two hands along the aim. |
| A7 Face, skin, hair, clothes | done | Holdfast people now get the shared flesh pass (look-flesh.ts): living skin with light through it for you and the crew, dull dead skin and clouded eyes for the dead, wool-dull clothes; it is re-applied when a body's detail meshes arrive, and it follows the quality tier. Hair and lashes use alpha-to-coverage (soft strand edges where the screen is anti-aliased). The survivor wears a canvas pack with a bedroll, side bottle and shoulder straps (engine/pack.ts), set on the back each frame from the spine and shoulder bones. |
| B1 Post effects | done | Holdfast draws through engine/post.ts with its own tuning (HOLDFAST_POST in app.ts): glow sooner round fires and lamps, blue-green shadows, black blacks, edge darkening. A Post can now carry its own tuning; the WW1 game is unchanged. |
| B2 Fires | done | townfires.ts: burning barrels at the gate and on the cross roads, bonfires in the car park and on the playing field. Turbulent flame cards, smoke lit from below, rising embers; two real flickering lights go to the fires nearest the camera (fixed count, none on Low). |
| B3 Moon and haze | done | Dimmer, cooler moon and fill at night, darker night fog, darker paving; a soft glow in the air round each fire. The stage's own values come back on leaving. |
| B4 Rim light | done | engine/rim.ts on everyone in Holdfast; its strength follows the dark (none by day). |
| B5 Grass and trees | done | townplants.ts: a dark forest floor, ~420 pines and broadleaves round the town (Medium), long swaying grass on the field, verges and in the wood (lit like the ground, so no black cut-outs), and a ragged far treeline inside the camera's reach. One draw call per kind. |
| B6 Camera | done | Closer and lower over the shoulder (2.4 m; upright phone 2.7 m, was 3.6), the survivor off to the left. |
| B7 Check | done | Pictures in reference/realism/15-night/. Holdfast perf on phone Medium: busiest view 207k triangles / 114 draws (budget 350k / 220). The crowd bench (crowd-close) sometimes reads all 60 bodies at full detail: a timing race in the bench, the same on main before this stage. |

## Part C: closer still (Stage 16, after Tim: "a lot closer and better, but get it closer")

| Step | State | Notes |
|---|---|---|
| C1 Ground | done | Poly Haven (CC0) textures: leaf litter on the forest floor (forest_leaves_02), worn asphalt on the town paving (asphalt_02). |
| C2 Trees | done | Bark-textured trunks; broadleaf crowns of leaf-cluster cards and pines of drooping needle cards, shaded as one rounded crown; matte (a shiny model put a white moon sheen on leaves seen against the sky). The leaf textures build their own smaller copies: the GPU's mipmaps of an sRGB data texture failed on software GL. |
| C3 Grass | done | Twice the blades per tuft, ~7,300 tufts on Medium (field, verges, wood), each slightly different in colour; fern clumps in the wood and round the field. Single-row cards to keep the triangle count down. |
| C4 Big fire | done | The car park and playing-field fires are now big blazes in burnt-out cars: more flames, smoke and sparks for a big fire, thinner tongues so they read apart. |

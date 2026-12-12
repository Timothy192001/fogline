# Step 38: teeth, tongue and mouth

Bench views (`?mode=blight&bench=<id>&view=mouth|bust&tier=..&light=studio`, `&jaw=0..1` opens it, `&nomouth` shows the forge face).

- `player_man-ultra-mouth-studio-jaw08`, `-high-`: the hero's mouth open. You can see two rows of period teeth (yellowed, a plaque line, one or two gaps), gums, a tongue and a dark mouth inside. The lips part cleanly and the cheeks stretch past the corners.
- `player_man-ultra-bust-studio-jaw06`: the same at talking distance.
- `dead_crawler-ultra-mouth-studio` (closed) and `-jaw09`: dead teeth have more gaps, receded gums and a black-red mouth. `-nomouth` is the forge face before this step.
- `dead_shambler_woman`, `survivor_elder` (closed), `dead_fevered-jaw07`: a sample of the cast.

## How the slit is found
1. A midline point profile gives a first guess. It can land on the chin fold.
2. The face mesh is then sliced down the middle and 4 mm to each side, near the usual height (0.068 × head scale under the eyes).
3. The deepest narrow notch nearest that height is the slit. Lips meet in a line too thin for any point profile to see, but a slice catches it.

Checked against a ray from the camera through the rendered lip line on the crawler (1.553 vs 1.552) and the shambler woman (1.434 vs 1.434). All 11 faces probed find a slit.

## Fixes along the way
- Cavity and tongue winding were reversed.
- The hero's body skin has its own skeleton copy: the jaw is added to it too. Before, its jaw index ran past the bones and threw two dark streaks down the neck.
- Past the lip corners the cheek stretches over a ramp, not a hard step. The hard step made curtains.
- Teeth and gum rows sit at least 2.5 mm behind the skin in front of them. Before, the gums showed through the elder's chin.
- The tongue and the inside are darkened by depth (`occ*`). Room reflections are cut to 0.35.

## Budgets (frame-profile, square)
- Medium: 246.4k tris / 181 draws (was 244.6k / 179).
- High main pass: 608.3k / 354.
- Memcheck ok.

NEEDS PHONE TEST: whether the mouth reads at phone distance on Medium.

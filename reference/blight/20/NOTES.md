# Step 20: reflections and wet surfaces

`compare.jpg`:
- Top left: High, dry. Top right: High, soaked (`?wet=1`).
- Bottom left: the blade beside a brazier (High). Bottom right: Medium, soaked.

- A local reflection probe (a 128 px cube, prefiltered) is baked at load in the square, with the real fire lights placed
  around it. Inside its 22 m radius it replaces the sky environment, so steel and wet surfaces reflect the walls and
  fires. The blade beside the brazier shows a bright warm streak along its edge.
- Puddles: seven glassy dark pools (roughness 0.05) with soft edges. They catch sharp highlights from the torches
  and braziers, and their reflection comes from the probe. They are not mirror images: screen-space reflection on Ultra
  waits for the post pipeline (Step 23). Box-projected probes come with the real buildings.
- Rain: `Wetness` soaks everything in 30 s and dries it over 3 minutes. Wet stone, timber and mud are 35% darker and
  60% smoother, so the torchlight streaks across the ground (top right). `?rain` starts rain and `?wet=0..1` sets the
  wetness directly. The rain itself (drops, sound) comes with weather later.
- Braziers no longer cast a shadow from their bowl, which put a hard dark ring on the ground. Light probes rebaked (v5).

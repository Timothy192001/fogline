# Step 42: scars, wounds and bruises (living)

- `scars-and-bandage-full.jpg`: survivor_smith (forehead, cheek_r) and watch_captain (cheek_l, brow_r) scars from
  their recipes; player_man with wounds and wrist bandages at full view.
- `hand-scrape-cut.jpg`, `hand-bruise-fresh-old-bandage.jpg`: back of the right hand: scrape, cut; a bruise at
  20 s and 10 min (red-purple to purple-blue); a bandaged cut with blood seeping through.
- `left-arm-sleeve-tear.jpg`: a cut on the left forearm through the sleeve (fresh, after 400 s: the blood soaked
  out and darkened), a scrape scuffing the sleeve, and the left arm cuts at full view (third person).
  Bench: `?mode=blight&bench=player_man&view=arm&wound=forearm_l:cut&woundage=400` (`&bandage` wraps it).
- In play the hero takes a wound where the dead strike: the side facing the attacker (arms, hands, chest, head),
  cut / scrape / bruise; 8 kept, the oldest go first. Phase H's bandaging calls `Marks.bandage(wound)`.
- How: shader marks (marks.ts), not decals: capsules in bind space so they follow the skin; on cloth a cut is a tear
  with blood soaking out. The body skin under clothes is often cut away by the forge, so wounds land on whichever
  surface is there.
- Known: no blood drips; a bandage is drawn on the surface (no thickness); the Watch and survivors take wounds once
  they fight (they share the same `Marks`). NEEDS PHONE TEST: shader cost on Medium with marks on.

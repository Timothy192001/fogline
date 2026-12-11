// The Field Kitchen and the bunks (plan Step 67). The kitchen turns the section's food into hot meals, so less is
// used each night; it packs ration tins for raids, and from level 2 keeps a rum store (a tot a day into the dump;
// nerve comes in Step 71). Every man needs a bed: the line's own dugouts sleep a few, bunks and shelters the rest;
// a man without one is tired and shaken (Steps 70-71 make that bite). Plain code: no three, no page, so it can be tested.

/** Tim: change these. */
export const KITCHEN = {
  /** Food used each night x this, by kitchen level [none, 1, 2, 3]. */
  foodMul: [1, 0.7, 0.65, 0.6],
  /** A ration tin for a raid: food it takes from the section's supplies (kitchen level 1 or more). */
  rationFood: 1.5,
  /** Level 2 rum store: tots of rum put in the dump each day, and the food that costs. */
  rumFrom: 2,
  rumPerDay: 1,
  rumFood: 0.5,
  /** Beds the line has without building any (the fire trench's dugouts and the HQ dugout). */
  startBeds: 10,
}

/** Food one night costs the section: men x food each x the kitchen's saving. */
export function foodMul(level: number): number {
  return KITCHEN.foodMul[Math.max(0, Math.min(KITCHEN.foodMul.length - 1, Math.floor(level)))]
}

/** Men without a bed (never below 0). `built`: beds in finished bunks and shelters. */
export function bedShort(men: number, built: number): number { return Math.max(0, men - KITCHEN.startBeds - built) }

/** Tots of rum the store makes today (none below level 2, or with too little food). */
export function rumToday(level: number, food: number): number {
  return level >= KITCHEN.rumFrom && food >= KITCHEN.rumFood * KITCHEN.rumPerDay ? KITCHEN.rumPerDay : 0
}

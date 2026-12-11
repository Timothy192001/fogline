// The player's health numbers (plan Step 33: the rules core). Plain data shared by the game and the simulator.

/** Tim: health and getting it back. */
export const PLAYER = {
  hp: 100,
  /** Health comes back at `regen` a second once `regenAfter` s have passed since the last hurt. */
  regen: 4, regenAfter: 5,
}

/** Going down (Step 15). Tim: change these. */
export const DOWN = {
  /** Seconds before you bleed out. */
  bleed: 25,
  /** Each point of damage taken while down costs this many seconds. */
  hitCost: 0.25,
  /** Crawl speed share. */
  crawl: 0.35,
  /** Health after being revived. */
  reviveHp: 40,
  /** Second Wind: seconds before you get up on your own. */
  selfRevive: 4,
}

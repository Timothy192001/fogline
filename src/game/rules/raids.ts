// Raids over the top (plan Step 81): plain rules, tested. In Last Stand you choose up to two raid targets on the day
// screen. That night you go over the top by the ladders, search the places there, and get back into the line before
// the small hours, when the Big Push comes out of the fog. A target counts once everything there is searched and you
// are back in the trench: the section gets a little extra and the men's spirits lift. A man following you (Orders:
// Follow me) searches with you (quicker) and carries a find of his own home, if he lives.

export type RaidId = 'farm' | 'plane' | 'guns' | 'post'
export const RAID_IDS: RaidId[] = ['plane', 'guns', 'post', 'farm']

export interface RaidSite {
  name: string
  /** Its name on the compass. */
  short: string
  /** Centre (x, z) and the radius that counts as being there (m). */
  x: number; z: number; r: number
  /** What the day screen says is there. */
  says: string
  /** The search spots that belong to it (rules/search.ts ids). */
  spots: string[]
  /** What the section gets when you bring it home. */
  bonus: Partial<Record<'food' | 'medicine' | 'ammo' | 'materials' | 'fuel', number>>
}

/** Tim: where the targets are, what they give, and the night's timings. */
export const RAIDS = {
  /** Targets a night. */
  max: 2,
  sites: {
    plane: {
      name: 'Crashed observation plane', short: 'Plane', x: 36, z: -71, r: 11,
      says: 'Came down two nights ago, past the second crater field. Scrap, petrol, maybe its gun and the observer\'s papers.',
      spots: ['plane-1', 'plane-2'], bonus: { materials: 4, fuel: 2 },
    },
    guns: {
      name: 'Abandoned artillery position', short: 'Guns', x: -72, z: -77, r: 12,
      says: 'A field gun left in its pit when the battery pulled back. Shells, powder, timber and sandbags.',
      spots: ['guns-1', 'guns-2', 'guns-3'], bonus: { ammo: 120, materials: 3 },
    },
    post: {
      name: 'Enemy listening post', short: 'Post', x: 62, z: -98, r: 9,
      says: 'A sap and a sandbagged hole far out, right at the edge of the fog where they come from. Maps, orders, medicine.',
      spots: ['post-1', 'post-2'], bonus: { medicine: 3, food: 4 },
    },
    farm: {
      name: 'The ruined farm', short: 'Farm', x: -31, z: -60.5, r: 12,
      says: 'The farmhouse beyond the left of the line. Its cupboards still have bottles, cloth and petrol in them.',
      spots: ['cupboard-1', 'cupboard-2', 'cupboard-3'], bonus: { food: 3, materials: 2 },
    },
  } as Record<RaidId, RaidSite>,
  /** Nerve for each raid brought home. */
  nerve: 8,
  /** Searching with a companion takes this much as long. */
  helpTime: 0.65,
  /** How near he must be to help (m). */
  helpReach: 8,
  /** Share of the night at which the warning to come in is given (the Big Push is the small hours, rules/night.ts). */
  warnAt: 0.45,
  /** The Big Push: extra zombies out of the fog when the small hours start: `base + perNight × night`, at most `max`. */
  push: { base: 6, perNight: 1, max: 22 },
  /** In the line again: anywhere behind this z (m; the trench's front wall is at -1). */
  homeZ: -1.3,
}

/** Choose or drop a target (at most `RAIDS.max`). */
export function toggleRaid(chosen: RaidId[], id: RaidId): RaidId[] {
  if (chosen.includes(id)) return chosen.filter((r) => r !== id)
  if (chosen.length >= RAIDS.max) return chosen
  return [...chosen, id]
}

/** The target you're standing at, if any. */
export function siteAt(x: number, z: number): RaidId | null {
  for (const id of RAID_IDS) { const s = RAIDS.sites[id]; if (Math.hypot(x - s.x, z - s.z) < s.r) return id }
  return null
}

/** Which target a search spot belongs to. */
export function siteOf(spot: string): RaidId | null {
  return RAID_IDS.find((id) => RAIDS.sites[id].spots.includes(spot)) ?? null
}

/** Is everything at a target searched? */
export function looted(id: RaidId, searched: (spot: string) => boolean): boolean {
  return RAIDS.sites[id].spots.every(searched)
}

/** How many come in the Big Push on night n. */
export function pushSize(night: number): number {
  return Math.min(RAIDS.push.max, RAIDS.push.base + RAIDS.push.perNight * night)
}

/** Back in the line? */
export const home = (z: number): boolean => z > RAIDS.homeZ

export function loadRaids(raw: unknown): RaidId[] {
  if (!Array.isArray(raw)) return []
  const out: RaidId[] = []
  for (const r of raw) if (RAID_IDS.includes(r as RaidId) && !out.includes(r as RaidId) && out.length < RAIDS.max) out.push(r as RaidId)
  return out
}

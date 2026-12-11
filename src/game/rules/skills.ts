// Skills by doing (Step 75, Last Stand): every man, you included, gets better at what he does. Each skill has
// experience points; levels 0..5 come at the totals in `SKILL.levels`. A training manual (loot) doubles the learning
// of your weakest skill for two nights. Plain code: no three, no page.

export type SkillId = 'marks' | 'close' | 'fitness' | 'building' | 'firstAid' | 'scrounging' | 'cooking'
export const SKILL_IDS: SkillId[] = ['marks', 'close', 'fitness', 'building', 'firstAid', 'scrounging', 'cooking']

/** Tim: change these. `per`: the boost each level gives (0.06 = 6%); `does`: what it says. */
export const SKILLS: Record<SkillId, { name: string; per: number; does: string }> = {
  marks: { name: 'Marksmanship', per: 0.06, does: 'steadier aim (less sway); a squad man hits more' },
  close: { name: 'Close Combat', per: 0.08, does: 'harder blows' },
  fitness: { name: 'Fitness', per: 0.06, does: 'sprinting tires you less' },
  building: { name: 'Building', per: 0.05, does: 'facilities use fewer materials a day' },
  firstAid: { name: 'First Aid', per: 0.1, does: 'quicker bandaging; the wounded heal more' },
  scrounging: { name: 'Scrounging', per: 0.08, does: 'quicker searching' },
  cooking: { name: 'Cooking', per: 0.03, does: 'the section eats less' },
}

/** Tim: change these. Experience for each level (1..5), what each deed gives, and a manual's learning boost. */
export const SKILL = {
  levels: [30, 90, 200, 380, 650],
  max: 5,
  xp: {
    hit: 1, kill: 2, head: 1, // marksmanship (guns)
    blow: 2, // close combat (a blow that lands)
    sprintSec: 0.25, // fitness, a second of sprinting
    build: 12, craft: 3, repair: 4, // building (a facility ordered / made at a bench / mended)
    bandage: 6, revive: 10, // first aid
    find: 2, // scrounging (each thing found)
    cook: 4, // cooking (made at the kitchen)
    work: 15, // a squad man who spent the night building
    squadHit: 0.5, // a squad man's hit
  },
  /** The best First Aid in the section: the wounded heal this much more a day per level. */
  healPer: 0.03,
  manual: 2,
  manualNights: 2,
}

export type Skills = Record<SkillId, number>

export function newSkills(): Skills { return Object.fromEntries(SKILL_IDS.map((k) => [k, 0])) as Skills }

export function levelOf(xp: number): number {
  let l = 0
  for (const t of SKILL.levels) if (xp >= t) l++
  return Math.min(SKILL.max, l)
}

/** How far to the next level (0..1; 1 at the top). */
export function toNext(xp: number): number {
  const l = levelOf(xp)
  if (l >= SKILL.max) return 1
  const from = l ? SKILL.levels[l - 1]! : 0, to = SKILL.levels[l]!
  return (xp - from) / (to - from)
}

/** Learn: `n` experience in `id` (x `mul`, a manual's boost). Returns the new level if it went up, else 0. */
export function learn(s: Skills, id: SkillId, n: number, mul = 1): number {
  const before = levelOf(s[id])
  s[id] = Math.min(SKILL.levels[SKILL.max - 1]!, s[id] + n * mul)
  const after = levelOf(s[id])
  return after > before ? after : 0
}

/** The boost at a level: 1 + per x level (e.g. 1.3), or the cut: 1 - per x level (e.g. 0.7). */
export function boost(id: SkillId, level: number): number { return 1 + SKILLS[id].per * level }
export function cut(id: SkillId, level: number): number { return Math.max(0.2, 1 - SKILLS[id].per * level) }

/** A manual teaches the weakest skill (the first of equals). */
export function weakest(s: Skills): SkillId {
  return SKILL_IDS.reduce((a, b) => (s[b] < s[a] ? b : a))
}

/** The best level of `id` among these men. */
export function best(list: Skills[], id: SkillId): number { return list.reduce((m, s) => Math.max(m, levelOf(s[id])), 0) }

export function loadSkills(raw: unknown): Skills {
  const s = newSkills()
  if (raw && typeof raw === 'object') for (const k of SKILL_IDS) { const v = (raw as Record<string, unknown>)[k]; if (typeof v === 'number' && isFinite(v)) s[k] = Math.max(0, Math.min(SKILL.levels[SKILL.max - 1]!, v)) }
  return s
}

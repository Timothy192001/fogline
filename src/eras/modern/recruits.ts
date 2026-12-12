// Genre C9 (pure): who joins the Holdfast. The radio (a Radio Mast with power: once a day, 40% someone answers),
// someone hiding in a search building (25% on its first search) and a rescue on a Prowler raid. You start with
// one other. And which body each survivor wears (the modern survivor models, C14).
import { rollSurvivor, type Survivor } from './people.ts'

/** Tim: recruiting chances, who you start with, and the bodies survivors wear. */
export const RECRUIT = { radioChance: 0.4, hidingChance: 0.25, startWith: 1, models: ['eras/modern/models/mod_rb_surv_man', 'eras/modern/models/mod_rb_surv_woman', 'eras/modern/models/mod_rb_surv_worker', 'eras/modern/models/mod_rb_surv_young'] /* Realism stage 14: Rocketbox (MIT) people; the forge mod_surv_* stay for the lineup */ }
/** Where a model's json is: a bare id is one of Fogline's (public/models/), a path is relative to the site. */
export const modelUrl = (m: string): string => (m.includes('/') ? `./${m}.json` : `./models/${m}.json`)

export type RecruitWay = 'radio' | 'hiding' | 'rescue' | 'start'

/** Once a day with a Radio Mast and power: does someone answer? */
export function radioAnswer(rnd: () => number, o: { mast: boolean; power: boolean; calledToday: boolean }): boolean {
  return o.mast && o.power && !o.calledToday && rnd() < RECRUIT.radioChance
}
/** First search of a building: is someone hiding inside? */
export function hidingInside(rnd: () => number, firstSearch: boolean): boolean { return firstSearch && rnd() < RECRUIT.hidingChance }

/** A new survivor joins: rolled, with a name nobody in the colony has, and a line for the report. */
export function recruit(people: Survivor[], rnd: () => number, way: RecruitWay, where = ''): { s: Survivor; line: string } {
  const s = rollSurvivor(rnd, people.map((p) => p.name))
  people.push(s)
  const line = way === 'radio' ? `${s.name} answered the radio${where ? ` and waits at the ${where}` : ''}`
    : way === 'hiding' ? `${s.name} was hiding in the ${where || 'building'} and joins you`
      : way === 'rescue' ? `${s.name} was rescued from the Prowlers` : `${s.name} is with you`
  return { s, line }
}

/** The starting colony: you and RECRUIT.startWith others. */
export function startingPeople(rnd: () => number): Survivor[] {
  const you = rollSurvivor(rnd); you.name = 'You'
  const people = [you]
  for (let i = 0; i < RECRUIT.startWith; i++) recruit(people, rnd, 'start')
  return people
}

/** The body a survivor wears: always the same one for the same name. */
export function modelFor(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return RECRUIT.models[h % RECRUIT.models.length]
}

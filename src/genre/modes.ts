// Genre plan Step A1: which new modes exist and which the mode screen shows.
// Plain code: no three, no page, no storage (plan rule R6).

export type GenreModeId = 'holdfast' | 'endure' | 'chronicle'

export interface GenreMode { title: string; blurb: string; ready: boolean }

/** Tim: set a mode's `ready` to true to show its card to everyone; showUnfinished shows every card (marked "early"). */
export const GENRE: { showUnfinished: boolean; modes: Record<GenreModeId, GenreMode> } = {
  showUnfinished: false,
  modes: {
    holdfast: { title: 'Holdfast', blurb: 'Build a town. Survive the swarms.', ready: false },
    endure: { title: 'Endure', blurb: 'Alone on the line. How many days?', ready: false },
    chronicle: { title: 'The Chronicle', blurb: 'Follow the fog through time.', ready: false },
  },
}

export interface ModeCard { id: GenreModeId; title: string; blurb: string; early: boolean }

/** `search` is location.search (e.g. '?genre=all'). */
export function genreFlags(search: string, table = GENRE): { showAll: boolean } {
  return { showAll: table.showUnfinished || new URLSearchParams(search).get('genre') === 'all' }
}

/** The genre cards the mode screen shows: ready ones, or every one (unfinished marked early) with showAll. */
export function visibleModes(flags: { showAll: boolean }, table = GENRE): ModeCard[] {
  const out: ModeCard[] = []
  for (const id of Object.keys(table.modes) as GenreModeId[]) {
    const m = table.modes[id]
    if (m.ready || flags.showAll) out.push({ id, title: m.title, blurb: m.blurb, early: !m.ready })
  }
  return out
}

/** `?mode=holdfast` etc. in the address, or null. */
export function genreModeFromQuery(search: string): GenreModeId | null {
  const m = new URLSearchParams(search).get('mode')
  return m === 'holdfast' || m === 'endure' || m === 'chronicle' ? m : null
}

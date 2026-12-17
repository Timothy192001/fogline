// Which WW2 zombie variants are on hand (rules/wwzombies.ts), read once from public/models/zombie_ww_roster.json, and
// loading one with a fallback: a variant that is missing or fails to load becomes its slot's old Rocketbox body, with a
// single console.info (no error). Only the WW1 game (Horde, MassBattle) calls this.
import { loadMeta, loadCharacter, type Character } from '../engine/character.ts'
import { WW_ZOMBIES, clipAliases, fallbackFor, isWw, parseRoster } from './rules/wwzombies.ts'

let roster: Promise<string[]> | null = null
const failed = new Set<string>()
let told = false

/** The variants listed as available (none with ?oldzombies, the switch off, or no roster file). */
export function wwAvailable(): Promise<string[]> {
  if (!roster) {
    const off = !WW_ZOMBIES.on || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('oldzombies'))
    roster = off ? Promise.resolve([]) : fetch(WW_ZOMBIES.roster, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then(parseRoster).catch(() => [])
    void roster.then((ids) => { if (!ids.length) note('no WW2 zombie variants listed: using the Rocketbox dead') })
  }
  return roster
}

function note(msg: string): void {
  if (told) return
  told = true
  console.info(`[fogline] ${msg}`)
}

/** Load a zombie body: a WW2 variant (clip aliases, Mixamo bone names) or, if that fails, its slot's old model. */
export async function loadZombieBody(id: string): Promise<Character> {
  const old = (x: string) => loadCharacter(`./models/${x}.json`, { lod: true })
  if (!isWw(id)) return old(id)
  if (failed.has(id)) return old(fallbackFor(id))
  try {
    const url = `./models/${id}.json`
    const { rootSpeeds } = await loadMeta(url)
    return await loadCharacter(url, { lod: true, alias: clipAliases(rootSpeeds) })
  } catch (e) {
    failed.add(id)
    note(`WW2 zombie ${id} unavailable (${(e as Error).message}): using ${fallbackFor(id)}`)
    return old(fallbackFor(id))
  }
}

// Step 91: the Hold the Line loadout between the save file, the mode screen and the start of a game. The rules
// (what unlocks what, the standard kit) are in rules/loadout.ts.
import { gameSave } from './save.ts'
import { GUNS, type GunId } from './rules/guns.ts'
import { LOADOUT, LOAD_SLOTS, SLOT_LABEL, anyUnlocked, cleanLoadout, lockedWhy, startGuns } from './rules/loadout.ts'
import type { Loadout } from '../engine/menu.ts'

/** The mode screen's loadout block. */
export function loadoutMenu(): Loadout {
  const d = gameSave().data, chosen = cleanLoadout(d.loadout, d.best, d.medals)
  const first = Math.min(...LOAD_SLOTS.flatMap((s) => LOADOUT[s].map((c) => c.best ?? Infinity)))
  return {
    locked: anyUnlocked(d.best, d.medals) ? undefined : `Start with the service rifle and the revolver. Hold ${first} rounds, or earn medals, to choose other guns.`,
    slots: LOAD_SLOTS.map((s) => ({ id: s, label: SLOT_LABEL[s], options: LOADOUT[s].map((c) => ({ id: c.id, name: GUNS[c.id].name, why: lockedWhy(s, c.id, d.best, d.medals) })) })),
    chosen,
    note: 'Hold the Line and Start at round 10. The Daily Challenge gives everyone the standard kit.',
    onChoose: (slot, id) => {
      const sv = gameSave(), l = { ...cleanLoadout(sv.data.loadout, sv.data.best, sv.data.medals), [slot]: id }
      sv.update({ loadout: cleanLoadout(l, sv.data.best, sv.data.medals) })
    },
  }
}

/** The guns a Hold the Line game starts with (in hand first), or null for the standard kit. */
export function chosenStartGuns(daily: boolean): GunId[] | null {
  const d = gameSave().data
  return startGuns(cleanLoadout(d.loadout, d.best, d.medals), daily)
}

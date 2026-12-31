// The war round the trench (battle.ts): steps the director every frame and
// broadcasts each shell, machine-gun sweep, whistle, shout and flare on window
// as a BATTLE_EVENT. The sound, flare, smoke and shell-fall modules listen, so
// any of them can be skipped without the others noticing. The assault going
// over the top (assault.ts) heats the whole front up while it lasts.
//
// &battle=flare,shell,burst in the address makes those happen a moment after
// the start, for checks and side-by-side renders.
import type { TrenchAPI } from '../registry.ts'
import { BATTLE_EVENT, createBattle, type Battle, type BattleEvent, type Tempo } from '../battle.ts'

type Kind = Parameters<Battle['force']>[0]
const KINDS: readonly Kind[] = ['shell', 'burst', 'whistle', 'shout', 'flare']

declare global {
  interface Window {
    /** Read-only diagnostics, and a way to call something in for checks. */
    bodycamTrenchBattle?: { tempo(): Tempo; intensity(): number; force(kind: Kind): void; log(): string[] }
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let battle: Battle | undefined
  let asked: Kind[] = []
  let wait = 1.2
  const log: string[] = []
  api.register({
    order: -150,
    onInit() {
      battle = createBattle(1916 + Math.floor(Math.random() * 1000))
      asked = new URLSearchParams(location.search).getAll('battle')
        .flatMap(s => s.split(',')).map(s => s.trim()).filter((s): s is Kind => (KINDS as readonly string[]).includes(s))
      window.bodycamTrenchBattle = {
        tempo: () => battle?.tempo ?? 'lull',
        intensity: () => battle?.intensity ?? 0,
        force: kind => battle?.force(kind),
        log: () => log.slice(),
      }
    },
    onUpdate(dt, state) {
      if (!battle) return
      if (asked.length && (wait -= dt) <= 0) {
        for (const kind of asked) battle.force(kind)
        asked = []
      }
      const { x, z } = state.player.position
      // Going over the top draws the whole front's fire while the men are out in the open.
      const a = state.assault
      const heat = a.phase !== 'advance' ? 0 : a.exposed ? 0.9 : 0.65
      for (const event of battle.step(dt, { x, z, heat })) {
        log.push(`${state.time.toFixed(1)} ${event.kind}`)
        if (log.length > 40) log.shift()
        dispatchEvent(new CustomEvent<BattleEvent>(BATTLE_EVENT, { detail: event }))
      }
    },
    dispose() {
      battle = undefined
      delete window.bodycamTrenchBattle
    },
  })
}

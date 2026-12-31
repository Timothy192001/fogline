// The Ward generator (modules/wardGenerator.ts) is a pressed-steel tank on a
// tube cage, but the shot listeners decide what a round has struck from the
// mesh name alone: impacts.ts kindOf() for the scar, dust and debris, and
// surfaceFoley.ts surfaceStrike() for the sound. Neither knows the name
// 'Ward generator', so both fall back to plaster and a hit on the tank
// throws a pale plaster crater and a crumbling thud.
//
// Rather than teach either sibling a new name (and edit files this step does
// not own), the housing borrows the asylum's iron name for exactly as long as
// each listener runs, then gets its own back. No three import, so node can test it.

/** The hall the ward generator is mounted in, and the names involved. */
export const HALL = 'Asylum corridor'
export const HOUSING = 'Ward generator'
/** Both classifiers read this as iron: kindOf() by pattern, surfaceStrike() exactly. */
export const IRON = 'Asylum iron'
/** Child of the housing. Never renamed: the lens keeps its own material. */
export const PILOT = 'Generator pilot'

/**
 * Shot listeners that classify a struck mesh by name, by their registered
 * order. They must stay in step with modules/impacts.ts and modules/foley.ts,
 * which the test reads back from source.
 */
export const LISTENERS = { impacts: 5, foley: 30 } as const
export type Listener = keyof typeof LISTENERS

/**
 * How far either side of a listener's order the alias opens and closes. Every
 * other module uses whole-number orders, so a window this narrow only shares
 * time with modules at the same order (spatter.ts and wounds.ts beside impacts,
 * which test zombie capsules and never read a mesh name).
 */
export const MARGIN = 1 / 64

export interface Window { listener: Listener; open: number; close: number }

/** Open and close orders, earliest first. */
export function windows(listeners: Readonly<Record<Listener, number>> = LISTENERS): Window[] {
  return (Object.keys(listeners) as Listener[])
    .map(listener => ({ listener, open: listeners[listener] - MARGIN, close: listeners[listener] + MARGIN }))
    .sort((a, b) => a.open - b.open)
}

/** Structural subset of THREE.Object3D, so this runs without three. */
export interface Named {
  name: string
  readonly children: readonly Named[]
}

/** Housings mounted directly in an asylum hall, as wardGenerator.ts adds them.
 * The pilot lens is the housing's child, so it is never among these. */
export function housings(roots: readonly Named[]): Named[] {
  const found: Named[] = []
  for (const hall of roots) {
    if (hall.name !== HALL) continue
    for (const part of hall.children) if (part.name === HOUSING) found.push(part)
  }
  return found
}

export interface IronAlias {
  /** Lend the iron name to every mounted housing. Returns how many now wear it. */
  open(): number
  /** Give each housing back the name it had. Returns how many were restored. */
  close(): number
  /** Close for good. Later opens do nothing, so a half-stopped pair can never
   * leave the housing wearing iron between shots. */
  retire(): void
  readonly worn: number
  readonly retired: boolean
}

export function ironAlias(roots: () => readonly Named[]): IronAlias {
  let worn: { part: Named; name: string }[] = []
  let retired = false

  function close() {
    let restored = 0
    for (const { part, name } of worn) {
      // Someone else renamed it in the meantime: theirs stands.
      if (part.name !== IRON) continue
      part.name = name
      restored++
    }
    worn = []
    return restored
  }

  return {
    open() {
      close() // never stack aliases, even if a close was somehow missed
      if (retired) return 0
      worn = housings(roots()).map(part => ({ part, name: part.name }))
      for (const { part } of worn) part.name = IRON
      return worn.length
    },
    close,
    retire() {
      retired = true
      close()
    },
    get worn() { return worn.length },
    get retired() { return retired },
  }
}

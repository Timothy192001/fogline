// Genre C10: searching Ridgeway's buildings. Each search building's containers are rolled once per save (seeded,
// scavenge.ts) and stand along its walls (ridgeway.ts containerSpots). Hold USE beside one (SEARCH): crouched is
// careful (4 s, quiet), standing is quick (2 s, loud; heat). Finds are carried; 5+ of one supply is a rucksack
// (20% slower). Walk into the yard to put it all in the store. First search of a building: someone may be hiding.
import * as THREE from 'three'
import { seeded } from '../../director/director.ts'
import { BLOCKS, containerSpots, blockAt, HOLDFAST, type Block } from './ridgeway.ts'
import { rollBlock, searchContainer, rucksackOf, MODERN_LOOT, SCAVENGE, type Container } from './scavenge.ts'
import { SEARCH, searchWay } from '../../game/rules/search.ts'
import { hidingInside, recruit } from './recruits.ts'
import { gainStanding, STANDING, type Survivor } from './people.ts'
import type { Colony, Supply } from './colony.ts'
import type { HeatMap } from '../../genre/heat.ts'
import type { Tracker } from '../../genre/track.ts'

export interface Spot { c: Container; x: number; z: number; yaw: number; block: Block }

export interface ScavHost {
  root: THREE.Object3D
  colony: Colony
  heat: HeatMap
  seed: number
  /** Who you play (their standing grows). */
  me(): Survivor | undefined
  say(line: string): void
  /** Searched container ids from a save. */
  searched?: readonly string[]
  /** C14: a rifle or shotgun brought home becomes a gun you own; returns its name (or null if nothing new). */
  gotGun?(what: 'rifle' | 'shotgun'): string | null
  /** C15 Vehicles: the pickup carries the rucksacks (they no longer slow you). */
  pickup?(): boolean
}

export class Scavenging {
  readonly spots: Spot[] = []
  carried: Partial<Record<Supply, number>> = {}
  carriedItems: string[] = []
  progress = 0
  target: Spot | null = null
  private readonly h: ScavHost
  private readonly mesh: THREE.InstancedMesh
  private readonly firstDone = new Set<string>()

  constructor(h: ScavHost, t: Tracker) {
    this.h = h
    BLOCKS.forEach((b, i) => {
      if (!b.search) return
      const cs = rollBlock(b.id as Container['block'], seeded(h.seed * 131 + i))
      const at = containerSpots(b, cs.length)
      cs.forEach((c, k) => { if (at[k]) this.spots.push({ c, ...at[k], block: b }) })
    })
    const done = new Set(h.searched ?? [])
    for (const s of this.spots) if (done.has(s.c.id)) { s.c.searched = true; this.firstDone.add(s.block.id) }
    const g = t.track(new THREE.BoxGeometry(0.9, 0.8, 0.6))
    g.translate(0, 0.4, 0)
    const m = t.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }))
    this.mesh = new THREE.InstancedMesh(g, m, this.spots.length)
    this.mesh.name = 'containers'
    this.mesh.castShadow = true
    const o = new THREE.Object3D()
    this.spots.forEach((s, i) => { o.position.set(s.x, 0, s.z); o.rotation.y = s.yaw; o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix) })
    this.paint()
    h.root.add(this.mesh)
  }

  private paint(): void {
    const c = new THREE.Color()
    this.spots.forEach((s, i) => this.mesh.setColorAt(i, c.set(s.c.searched ? 0x3a3530 : 0x8a6a40)))
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  /** The unsearched container within reach. */
  near(x: number, z: number): Spot | null {
    let best: Spot | null = null, bd = SEARCH.reach + 0.5
    for (const s of this.spots) {
      if (s.c.searched) continue
      const d = Math.hypot(s.x - x, s.z - z)
      if (d < bd) { bd = d; best = s }
    }
    return best
  }

  get rucksack(): Supply | null { return rucksackOf(this.carried) }
  /** Movement share while carrying (a rucksack is heavy). */
  get slow(): number { return this.rucksack && !this.h.pickup?.() ? 1 - SCAVENGE.rucksackSlow : 1 }

  /** Hold USE (`held`) beside `s` for `dt`. Returns the line to show when a search finishes. */
  search(s: Spot, held: boolean, crouched: boolean, dt: number, lootMul = 1): string | null {
    if (this.target !== s) { this.target = s; this.progress = 0 }
    if (!held) { this.progress = 0; return null }
    const way = searchWay(crouched)
    this.progress += dt / SEARCH.time[way]
    if (this.progress < 1) return null
    this.progress = 0; this.target = null
    const r = searchContainer(s.c, way, lootMul)
    if (way === 'quick') this.h.heat.event('hammer', s.x, s.z)
    for (const [k, v] of Object.entries(r.stock) as [Supply, number][]) this.carried[k] = Math.round(((this.carried[k] ?? 0) + v) * 100) / 100
    this.carriedItems.push(...r.items)
    this.paint()
    const first = !this.firstDone.has(s.block.id)
    this.firstDone.add(s.block.id)
    let line = r.items.length ? `Found ${r.items.map((i) => MODERN_LOOT[i].name).join(', ')}` : 'Nothing here'
    if (this.rucksack) line += ` · a full rucksack of ${this.rucksack} (heavy)`
    if (hidingInside(Math.random, first)) line += ` · ${recruit(this.h.colony.people, Math.random, 'hiding', s.block.name).line}`
    return line
  }

  /** Inside the yard with something carried: it goes in the store. Returns the line, or null. */
  /** At the yard (or an outpost's locker, `extra`), what you carry goes into the stock. */
  dropOff(x: number, z: number, extra: readonly { x0: number; x1: number; z0: number; z1: number }[] = []): string | null {
    const inside = (y: { x0: number; x1: number; z0: number; z1: number }) => x >= y.x0 && x <= y.x1 && z >= y.z0 && z <= y.z1
    if (!inside(HOLDFAST.yard) && !extra.some(inside)) return null
    const got = Object.entries(this.carried).filter(([, v]) => (v ?? 0) > 0) as [Supply, number][]
    const guns = this.carriedItems.filter((i): i is 'rifle' | 'shotgun' => i === 'rifle' || i === 'shotgun').map((i) => this.h.gotGun?.(i)).filter(Boolean)
    if (!got.length && !guns.length) return null
    const sack = this.rucksack
    for (const [k, v] of got) this.h.colony.stock[k] = Math.round((this.h.colony.stock[k] + v) * 100) / 100
    const me = this.h.me()
    if (me && sack) gainStanding(me, STANDING.xp.rucksack)
    this.carried = {}; this.carriedItems = []
    return `Brought home ${[...got.map(([k, v]) => `${v} ${k}`), ...guns].join(', ')}${sack ? ' (a rucksack: +10 standing)' : ''}`
  }

  /** You went down: everything you carried is lost. Returns true if there was anything. */
  lose(): boolean {
    const had = Object.values(this.carried).some((v) => (v ?? 0) > 0)
    this.carried = {}; this.carriedItems = []
    return had
  }

  /** Which block you are in (for the HUD). */
  where(x: number, z: number): string { return blockAt(x, z)?.name ?? 'the street' }

  searchedIds(): string[] { return this.spots.filter((s) => s.c.searched).map((s) => s.c.id) }
}

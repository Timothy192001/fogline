// The period additions in a running trench game. Installed once with the game's own pieces (its
// audio, the gun view model, the dropped-gun pickups, the use prompts and its scene); it drives itself
// with requestAnimationFrame and touches nothing else:
//  - sounds: the period bank (sounds.ts) defined with the audio manager a few at a time, new names only.
//  - finds: the carbine and the officer's pistol laid on the duckboards through ground.ts (the
//    existing pickup flow: TAKE prompt, swap for what you carry). Taking one while you already carry
//    its base gun leaves that gun lying in its place.
//  - the look (look.ts) on the view model's gun while a variant is in your hands, and on finds and
//    dropped variants lying about.
//  - the shoulder stock: a peg in the HQ dugout, a use prompt to clip it on or off (no new buttons:
//    the existing use key / context button; the gun goes down and comes back up, as a swap).
//  - echoes: after each shot of a period report, the open-trench or dugout echo (echo.ts).
// dispose() puts the view model's guns back and takes its prompt and peg away.
import * as THREE from 'three'
import { GUNS, type GunDef, type GunId, type GunModel } from '../../guns.ts'
import type { GunSnap } from '../../viewmodel.ts'
import type { Usable } from '../../interact.ts'
import { underRoof } from '../../rules/dugout.ts'
import { inTrench } from '../../map.ts'
import { settings } from '../../../engine/settings.ts'
import { variantDef, variantOf, VARIANTS, type VariantKey } from './variants.ts'
import { CACHES, STOCK_PEG, leaveBehind, stockAction, stockDone, stockLabel, stockSwap, type Cache } from './caches.ts'
import { echoPlan, whereAt } from './echo.ts'
import { MAKE_ORDER, makerFor } from './sounds.ts'
import { createPeriodLooks } from './look.ts'

/** The view model's carried-gun record (viewmodel.ts Held): only what is read or reset here. */
export interface HeldGun { def: GunDef; base: GunDef; plain: GunDef; model: GunModel }

export interface PeriodHost {
  audio: {
    define(name: string, make: (ctx: BaseAudioContext) => AudioBuffer[]): void
    play(name: string, o?: { volume?: number; rate?: number; group?: 'effects'; reverb?: number }): unknown
    enclosed: number
  }
  vm: {
    readonly held: HeldGun
    readonly shots: number
    readonly owned: readonly GunId[]
    snapshot(id: GunId): GunSnap
    pickUp(id: GunId, snap: GunSnap, order: GunId[]): void
  }
  /** Leave out where the trench network and the HQ dugout aren't the map (no finds, no peg). */
  ground?: { drop(id: GunId, snap: GunSnap, at: THREE.Vector3, yaw: number): void }
  interact?: { add(u: Usable): Usable; remove(id: string): void }
  scene: THREE.Scene
  camera: THREE.Camera
}

export interface PeriodAdditions {
  /** Lay the finds out again (a new round: ground.ts was cleared). */
  reset(): void
  readonly live: boolean
  dispose(): void
}

const SNAP_EVERY = 0.25 // s between looks at what you carry (for the exchange at a find)
const PEG_ID = 'period-stock-peg'

interface Lying { cache: Cache; def: GunDef; obj: THREE.Object3D | null }

export function installPeriodAdditions(host: PeriodHost): PeriodAdditions {
  const { audio, vm, scene, camera } = host
  const low = settings.quality === 'low'
  const looks = createPeriodLooks()
  let live = true

  // ---------------------------------------------------------------- the sounds, a few at a time
  const timers: ReturnType<typeof setTimeout>[] = []
  MAKE_ORDER.forEach((name, i) => timers.push(setTimeout(() => { if (live) audio.define(name, makerFor(name, low)) }, 40 * i)))

  // ---------------------------------------------------------------- the finds
  const lying: Lying[] = []
  const seenGround = new WeakSet<THREE.Object3D>()
  /** A variant that just left your hands: the next ground copy of its base gun is it. */
  const leaving = new Map<GunId, { key: VariantKey; until: number }>()
  let time = 0

  const groundObj = (id: GunId) => scene.getObjectByName(`ground-${id}`) ?? null

  function place(cache: Cache): void {
    if (!host.ground) return
    const def = variantDef(cache.variant)
    const id = def.id
    const [x, y, z] = cache.at
    host.ground.drop(id, { ammo: def.mag, spare: Math.round(def.spare * cache.spareShare), plain: def, mods: [] }, new THREE.Vector3(x, y, z), cache.yaw)
    const obj = groundObj(id)
    if (obj) { seenGround.add(obj); looks.dressLying(obj, cache.variant); track(obj, id, new THREE.Vector3(x, y, z), cache.yaw) }
    lying.push({ cache, def, obj })
  }

  function reset(): void {
    lying.length = 0
    for (const c of CACHES) place(c)
  }

  // what you carried, sampled: the exchange needs the gun as it was before the find replaced it
  const before = new Map<GunId, GunSnap>()
  let snapT = 0
  function sample(): void {
    before.clear()
    for (const id of vm.owned) before.set(id, vm.snapshot(id))
  }

  /** The Held record of each base gun seen carrying a variant (to put it back when it leaves). */
  const records = new Map<GunId, HeldGun>()

  // Guns of the variants' base ids lying about (finds, drops), with where they lay. ground.ts keeps
  // one per id and, picked up while you carry that id, swaps the def in place: the gun you had would be
  // lost, so it is laid where the one you took lay (an exchange).
  const tracked = new Map<THREE.Object3D, { id: GunId; at: THREE.Vector3; yaw: number }>()
  const BASES = new Set<GunId>(Object.values(VARIANTS).map((v) => v.base))
  function track(obj: THREE.Object3D, id: GunId, at: THREE.Vector3, yaw: number): void {
    tracked.set(obj, { id, at: at.clone(), yaw })
  }
  const box = new THREE.Box3()
  function scanGround(): void {
    for (const id of BASES) {
      const obj = groundObj(id)
      // where it lay: the floor under its box (ground.ts sat it there), the way it pointed
      if (obj && !tracked.has(obj)) track(obj, id, new THREE.Vector3(obj.position.x, box.setFromObject(obj).min.y - 0.01, obj.position.z), obj.rotation.y - Math.PI / 2)
    }
  }

  function watchGround(): void {
    for (const [obj, t] of tracked) {
      if (obj.parent) continue
      tracked.delete(obj)
      const i = lying.findIndex((l) => l.obj === obj)
      if (i >= 0) lying.splice(i, 1)
      const id = t.id, was = before.get(id)
      // taken (not crowded out or cleared): carried both before and after, and its def changed
      if (!host.ground || !was || !vm.owned.includes(id)) continue
      const now = vm.snapshot(id).plain
      if (!leaveBehind(true, was.plain, now)) continue
      const at = t.at
      host.ground.drop(id, was, at, t.yaw)
      const left = groundObj(id)
      if (left) {
        seenGround.add(left)
        track(left, id, at, t.yaw)
        const key = variantOf(was.plain)
        if (key) looks.dressLying(left, key)
      }
      before.set(id, vm.snapshot(id))
    }
  }
  function watchCarried(): void {
    for (const [id, h] of records) {
      if (vm.owned.includes(id)) continue
      // The view model only forgets an upgraded or modded gun: a plain variant would stay on the
      // record and come back from the next rack of its base gun. Its drop (game.ts) already has it.
      const key = variantOf(h.plain)
      records.delete(id)
      if (!key) continue
      leaving.set(id, { key, until: time + 1 })
      h.def = h.plain = h.base
      looks.apply(h.model, null)
    }
    // dropped variants: dress the ground copy that appears for them
    for (const [id, w] of leaving) {
      if (time > w.until) { leaving.delete(id); continue }
      const obj = groundObj(id)
      if (obj && !seenGround.has(obj)) { seenGround.add(obj); looks.dressLying(obj, w.key); leaving.delete(id) }
    }
  }

  // ---------------------------------------------------------------- the shoulder stock's peg
  let peg: THREE.Group | null = null
  let pegStock: THREE.Group | null = null
  let dowel: THREE.Mesh | null = null
  const semiPlain = (): GunDef | null => {
    if (!vm.owned.includes('semi')) return null
    return vm.held.def.id === 'semi' ? vm.held.plain : vm.snapshot('semi').plain
  }
  if (host.ground && host.interact) {
    const [x, y, z] = STOCK_PEG.at
    peg = new THREE.Group()
    peg.name = 'Period addition: stock peg'
    const dowelGeo = new THREE.CylinderGeometry(0.009, 0.011, 0.07, 8).rotateX(Math.PI / 2)
    dowel = new THREE.Mesh(dowelGeo, new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.9 }))
    dowel.position.set(0, 0, -0.035)
    pegStock = looks.pegStock()
    peg.add(dowel, pegStock)
    peg.position.set(x, y, z)
    peg.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
    scene.add(peg)
    host.interact.add({
      id: PEG_ID, at: new THREE.Vector3(x, y - 0.6, z - 0.4), radius: STOCK_PEG.radius, button: 'USE',
      enabled: () => live && stockAction(vm.owned, semiPlain()) !== null,
      label: () => { const a = stockAction(vm.owned, semiPlain()); return a ? stockLabel(a) : '' },
      use: () => {
        const plain = semiPlain(), a = stockAction(vm.owned, plain)
        if (!a || !plain) return
        const snap = vm.snapshot('semi')
        vm.pickUp('semi', { ...snap, plain: stockSwap(a, plain) }, [...vm.owned])
        audio.play('period_stock_clip', { volume: 0.85, group: 'effects' })
        return stockDone(a)
      },
    })
  }

  // ---------------------------------------------------------------- each frame
  let shots = vm.shots
  const eye = new THREE.Vector3()
  function frame(dt: number): void {
    time += dt
    const h = vm.held
    const key = variantOf(h.plain)
    looks.apply(h.model, key)
    if (key) records.set(h.def.id, h)
    if (pegStock) pegStock.visible = variantOf(semiPlain()) !== 'officerStocked'
    watchGround()
    watchCarried()
    if ((snapT -= dt) <= 0) { snapT = SNAP_EVERY; sample(); scanGround() }
    // echoes after the period reports (the other trench guns carry their own tails)
    if (vm.shots !== shots) {
      const n = Math.max(0, Math.min(3, vm.shots - shots))
      shots = vm.shots
      if (n && key) {
        camera.getWorldPosition(eye)
        const where = whereAt(underRoof(eye.x, eye.z), inTrench(eye.x, eye.z), audio.enclosed)
        const d = h.def
        for (const e of echoPlan(where, d.fx.volume * (d.noiseMul ?? 1))) audio.play(e.name, { volume: e.volume, rate: e.rate, group: 'effects' })
      }
    }
  }

  let raf = 0, last = 0
  const tick = (now: number) => {
    if (!live) return
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0
    last = now
    try { frame(dt) } catch (e) {
      console.warn('Period additions failed; the trench guns are back as standard', e)
      dispose()
      return
    }
    raf = requestAnimationFrame(tick)
  }

  function dispose(): void {
    if (!live) return
    live = false
    cancelAnimationFrame(raf)
    for (const t of timers) clearTimeout(t)
    removeEventListener('pagehide', onHide)
    host.interact?.remove(PEG_ID)
    peg?.removeFromParent()
    // the dowel is this file's own; the stock's geometry is the looks' (disposed with them), its
    // materials are the trench guns' shared ones (left alone)
    if (dowel) { dowel.geometry.dispose(); (dowel.material as THREE.Material).dispose() }
    looks.dispose()
  }
  const onHide = (e: PageTransitionEvent) => { if (!e.persisted) dispose() }
  addEventListener('pagehide', onHide)

  reset()
  sample()
  raf = requestAnimationFrame(tick)
  return { reset: () => { if (live) reset() }, get live() { return live }, dispose }
}

/** The finds, as the README lists them. */
export const FINDS = CACHES.map((c) => ({ variant: c.variant, base: VARIANTS[c.variant].base, name: variantDef(c.variant).name, at: c.at, standard: GUNS[VARIANTS[c.variant].base].name }))

// The game's own pieces must fit the host as they are (checked by tsc, no cost at runtime).
type Fits<A, B> = [A] extends [B] ? true : false
export const HOST_FITS: [
  Fits<import('../../viewmodel.ts').ViewModel, PeriodHost['vm']>,
  Fits<import('../../ground.ts').GroundGuns, NonNullable<PeriodHost['ground']>>,
  Fits<import('../../interact.ts').Interact, NonNullable<PeriodHost['interact']>>,
  Fits<import('../../../engine/audio.ts').Audio, PeriodHost['audio']>,
] = [true, true, true, true]

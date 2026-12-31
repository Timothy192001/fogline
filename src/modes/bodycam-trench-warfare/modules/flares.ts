// Very lights over the line by day. A flare goes up with a fizzing grey trail
// of smoke, bursts into a small hard star, red, green or white, and hangs
// swinging under its parachute while it sinks, leaving a thin wisp, then
// gutters and dies. Against the bright overcast it is a signal to the guns,
// not a lamp: it never lights the trench, so the day stays as bright as the
// trench module makes it. Its star still blooms a little through the lens.
//
// The glow cards are made once and kept (dark and out of sight when unused),
// so their shaders are built at the start rather than mid-fight.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { BATTLE_EVENT, type BattleEvent, type Flare } from '../battle.ts'
import { flareAt, flareColour } from '../atmosphere.ts'
import { SMOKE_EVENT, type PuffSpec } from './smoke.ts'
import { glowCard } from '../fieldLights.ts'

/** Flares that can hang at once. */
const SLOTS = 3
/** Star brightness against the overcast (linear, before the lens grade).
 * Brighter than the cloud, so it clips to a hard point and spills a little. */
const STAR = 9
/** The thin glare round the star in the wet air. Kept faint: by day the
 * cloud is nearly as bright as the glare would be. */
const GLARE = 0.09

interface Slot {
  core: THREE.Mesh
  halo: THREE.Mesh
  flare: Flare | null
  age: number
  puffEvery: number
}

const uniforms = (m: THREE.Mesh) => (m.material as THREE.ShaderMaterial).uniforms

function createFlares(ctx: TrenchContext) {
  const { scene } = ctx
  const root = new THREE.Group()
  root.name = 'Flares'
  const slots: Slot[] = []
  for (let i = 0; i < SLOTS; i++) {
    const core = glowCard(0.45, 0.0035, 2.5)
    const halo = glowCard(9, 0, 3.4)
    core.name = 'Flare star'
    halo.name = 'Flare glare'
    root.add(core, halo)
    slots.push({ core, halo, flare: null, age: 0, puffEvery: 0 })
  }
  scene.add(root)

  const left = (s: Slot) => s.flare ? s.flare.climb + s.flare.burn - s.age : 0
  const onBattle = (e: Event) => {
    const b = (e as CustomEvent<BattleEvent>).detail
    if (b.kind !== 'flare') return
    // A free slot, or the one nearest burning out.
    const slot = slots.find(s => !s.flare) ?? slots.reduce((a, s) => (left(s) < left(a) ? s : a))
    slot.flare = b.flare
    slot.age = 0
    slot.puffEvery = 0
  }
  addEventListener(BATTLE_EVENT, onBattle)

  const puff = (p: PuffSpec) => dispatchEvent(new CustomEvent<PuffSpec>(SMOKE_EVENT, { detail: p }))
  const hide = (slot: Slot) => {
    for (const m of [slot.core, slot.halo]) {
      const u = uniforms(m)
      u.uPower.value = 0
      u.uAt.value.set(0, -60, 0)
    }
  }
  slots.forEach(hide)
  return {
    update(dt: number, s: TrenchState) {
      for (const slot of slots) {
        const f = slot.flare
        if (!f) { hide(slot); continue }
        slot.age += dt
        const at = flareAt(f, slot.age)
        if (at.phase === 'out') {
          slot.flare = null
          hide(slot)
          continue
        }
        const [r, g, b] = flareColour(f.tint)
        for (const m of [slot.core, slot.halo]) {
          const u = uniforms(m)
          u.uAt.value.set(at.x, at.y, at.z)
          u.uColour.value.setRGB(r, g, b)
          m.visible = !s.dark
        }
        // Climbing it is a dull spark at the head of its trail; lit, a hard star.
        uniforms(slot.core).uPower.value = at.phase === 'climb' ? 1.2 + 2 * at.light : STAR * at.light
        uniforms(slot.halo).uPower.value = GLARE * at.light
        // The trail: thick smoke while it climbs, a thin wisp off it as it burns.
        slot.puffEvery -= dt
        if (slot.puffEvery <= 0) {
          if (at.phase === 'climb') {
            slot.puffEvery = 0.07
            puff({ x: at.x, y: at.y, z: at.z, size: 1.1, life: 8, alpha: 0.3, vy: -0.2, fog: 0.3 })
          } else {
            slot.puffEvery = 0.4
            puff({ x: at.x, y: at.y + 0.6, z: at.z, size: 1.6, life: 7, alpha: 0.16 * at.light, vy: 0.6, fog: 0.3 })
          }
        }
      }
    },
    dispose() {
      removeEventListener(BATTLE_EVENT, onBattle)
      scene.remove(root)
      for (const slot of slots) {
        for (const m of [slot.core, slot.halo]) {
          m.geometry.dispose()
          ;(m.material as THREE.Material).dispose()
        }
      }
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let flares: ReturnType<typeof createFlares> | undefined
  api.register({
    // Before the smoke (46), so the trail puffs it asks for are drawn this frame.
    order: 20,
    onInit(ctx) { flares = createFlares(ctx) },
    onUpdate(dt, state) { flares?.update(dt, state) },
    dispose() {
      flares?.dispose()
      flares = undefined
    },
  })
}

// Very lights over the line at dusk. A flare goes up with a fizzing trail of
// smoke, bursts into a hard magnesium-white star and hangs, swinging under its
// parachute, so every post, picket and sandbag throws a shadow that slides
// across the trench as it sinks. Its glare blooms through the rain and haze,
// the chest camera's exposure blows out under it, and it gutters and dies.
//
// The lights are made once and kept (dark when unused): adding or removing a
// light would make three rebuild every material mid-fight.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { BATTLE_EVENT, type BattleEvent, type Flare } from '../battle.ts'
import { BUDGET, flareAt, flareColour, tier } from '../atmosphere.ts'
import { SMOKE_EVENT, type PuffSpec } from './smoke.ts'
import { glowCard } from '../fieldLights.ts'

/** Candela at full burn. A few hundred thousand candlepower in life; this is
 * tuned to the trench's dim lamps and the bodycam's grade, not the real thing. */
const CANDELA = 36000
/** Flares that can burn at once (one on phones: every light costs every lit pixel). */
const SLOTS = { low: 1, medium: 2, high: 2 } as const

interface Slot {
  light: THREE.SpotLight
  core: THREE.Mesh
  halo: THREE.Mesh
  flare: Flare | null
  age: number
  puffEvery: number
}

function createFlares(ctx: TrenchContext) {
  const { scene, settings, state } = ctx
  const budget = BUDGET[tier(settings.quality)]
  const root = new THREE.Group()
  root.name = 'Flares'
  const slots: Slot[] = []
  for (let i = 0; i < SLOTS[tier(settings.quality)]; i++) {
    const light = new THREE.SpotLight(0xffffff, 0, 0, Math.PI / 2.3, 0.7, 2)
    light.name = 'Flare light'
    // Only the first flare casts shadows, and only where the card can afford it.
    light.castShadow = budget.flareShadow && i === 0
    if (light.castShadow) {
      light.shadow.mapSize.set(1024, 1024)
      light.shadow.camera.near = 8
      light.shadow.camera.far = 260
      light.shadow.bias = -0.0004
      light.shadow.normalBias = 0.03
    }
    const core = glowCard(0.5, 0.006, 2.5)
    const halo = glowCard(30, 0, 3.2)
    core.name = 'Flare star'
    halo.name = 'Flare glare'
    root.add(light, light.target, core, halo)
    state.lights.push(light)
    slots.push({ light, core, halo, flare: null, age: 0, puffEvery: 0 })
  }
  scene.add(root)

  const onBattle = (e: Event) => {
    const b = (e as CustomEvent<BattleEvent>).detail
    if (b.kind !== 'flare') return
    // A free slot, or the one nearest burning out.
    let slot = slots.find(s => !s.flare)
    if (!slot) slot = slots.reduce((a, s) => (s.age - s.flare!.climb - s.flare!.burn > a.age - a.flare!.climb - a.flare!.burn ? s : a))
    slot.flare = b.flare
    slot.age = 0
    slot.puffEvery = 0
  }
  addEventListener(BATTLE_EVENT, onBattle)

  const puff = (p: PuffSpec) => dispatchEvent(new CustomEvent<PuffSpec>(SMOKE_EVENT, { detail: p }))
  return {
    update(dt: number, s: TrenchState) {
      const me = s.player.position
      for (const slot of slots) {
        const { light, core, halo } = slot
        const f = slot.flare
        if (!f) {
          light.intensity = 0
          // A dark flare keeps its light (no recompiles) but stops redrawing its shadow map.
          if (light.castShadow) light.shadow.autoUpdate = false
          // Kept in the scene (so its shader is built once, at the start), dark and out of sight.
          for (const m of [core, halo]) {
            const u = (m.material as THREE.ShaderMaterial).uniforms
            u.uPower.value = 0
            u.uAt.value.set(0, -60, 0)
          }
          continue
        }
        slot.age += dt
        const at = flareAt(f, slot.age)
        if (at.phase === 'out') {
          slot.flare = null
          continue
        }
        const [r, g, b] = flareColour(f.tint)
        light.color.setRGB(r, g, b)
        light.position.set(at.x, at.y, at.z)
        // Aimed down at the trench round the wearer, so the beam's edge never shows.
        light.target.position.set(me.x, 0, me.z)
        light.target.updateMatrixWorld()
        light.intensity = s.dark ? 0 : CANDELA * at.light
        if (light.castShadow) light.shadow.autoUpdate = light.intensity > 0
        for (const m of [core, halo]) {
          const u = (m.material as THREE.ShaderMaterial).uniforms
          u.uAt.value.set(at.x, at.y, at.z)
          u.uColour.value.setRGB(r, g, b)
          m.visible = !s.dark
        }
        const cu = (core.material as THREE.ShaderMaterial).uniforms, hu = (halo.material as THREE.ShaderMaterial).uniforms
        cu.uPower.value = at.phase === 'climb' ? 2 + 10 * at.light : 26 * at.light
        hu.uPower.value = 0.35 * at.light
        // The trail: thick smoke while it climbs, a thin wisp off it as it burns.
        slot.puffEvery -= dt
        if (slot.puffEvery <= 0) {
          if (at.phase === 'climb') {
            slot.puffEvery = 0.07
            puff({ x: at.x, y: at.y, z: at.z, size: 1.2, life: 7, alpha: 0.32, vy: -0.2, fog: 0.25 })
          } else {
            slot.puffEvery = 0.35
            puff({ x: at.x, y: at.y + 0.6, z: at.z, size: 1.8, life: 6, alpha: 0.22 * at.light, vy: 0.6, fog: 0.25 })
          }
        }
      }
    },
    dispose() {
      removeEventListener(BATTLE_EVENT, onBattle)
      scene.remove(root)
      for (const slot of slots) {
        const i = state.lights.indexOf(slot.light)
        if (i >= 0) state.lights.splice(i, 1)
        slot.light.dispose()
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
    // Before the rain and smoke (45, 46), so they see the flares where they are this frame.
    order: 20,
    onInit(ctx) { flares = createFlares(ctx) },
    onUpdate(dt, state) { flares?.update(dt, state) },
    dispose() {
      flares?.dispose()
      flares = undefined
    },
  })
}

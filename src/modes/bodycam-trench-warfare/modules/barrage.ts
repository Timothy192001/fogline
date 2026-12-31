// Shells bursting, theirs on our line and ours on theirs, staged from the
// script's 'shell' cues: the scream coming in, then a white-hot flash that
// lights the trench walls and blows out the bodycam for a frame, a fountain of
// earth, smoke drifting off, clods raining into the bay, and the jolt through
// the chest harness. The glows and the earth are the WW1 trench game's own
// (src/game/barrage.ts, src/game/effects.ts). Bullet strikes in the mud from
// the troops module come through here too ('spurt' events).
import * as THREE from 'three'
import { Barrage } from '../../../game/barrage.ts'
import { Puffs } from '../../../game/effects.ts'
import { SOUND_EVENT, WOUND_EVENT, type SoundRequest, type Wound } from '../mission.ts'
import { FIELD, fieldHeight } from '../field.ts'
import { TRENCH, inTrench } from '../layout.ts'
import type { TrenchAPI } from '../registry.ts'

/** Dirt kicked up where a round strikes the ground: x, y, z and how big (0..1). */
export const SPURT_EVENT = 'bodycam-trench:spurt'
export interface Spurt { x: number; y: number; z: number; size: number }

export const BLAST = {
  /** Within this (m) the shock jolts the camera; within `kill` it wounds. */
  felt: 22,
  wound: 4.5,
  /** Flash light: peak candela and how fast it dies (1/s). */
  light: 520,
  decay: 13,
} as const

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

/** Ground height where a shell lands (the field, or the top of our earthworks). */
function groundAt(x: number, z: number) {
  return inTrench(x, z) ? TRENCH.floor : x < FIELD.seam ? fieldHeight(x, z) : TRENCH.ground
}

/** How hard a burst at `distance` metres shakes the wearer (0 .. 1). */
export function shock(distance: number, size: number): number {
  return Math.max(0, Math.min(1, size * (1 - distance / BLAST.felt) ** 2 * 1.4))
}

interface Pending { x: number; z: number; size: number; ours: boolean; at: number }

export function registerTrenchModule(api: TrenchAPI) {
  const { scene, camera, state, settings } = api
  const lite = settings.quality === 'low'
  let barrage: Barrage | null = null
  let puffs: Puffs | null = null
  let owned: THREE.Object3D[] = []
  const pending: Pending[] = []
  // Two flash lights, always in the scene (a change in the number of lights
  // would recompile every material), dark until a shell lands.
  const flashes = [0, 1].map(i => {
    const l = new THREE.PointLight(0xffc690, 0, 60, 1.6)
    l.name = `Shell flash ${i}`
    return l
  })
  let nextFlash = 0
  const p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), eye = new THREE.Vector3()

  function land(s: Pending) {
    const y = groundAt(s.x, s.z)
    p.set(s.x, y, s.z)
    barrage?.shell(p, s.size)
    barrage?.geyser(p, s.size)
    const light = flashes[nextFlash++ % flashes.length]
    light.position.set(s.x, y + 1.6, s.z)
    light.intensity = BLAST.light * (0.5 + s.size)
    camera.getWorldPosition(eye)
    const d = Math.hypot(eye.x - s.x, eye.z - s.z)
    // Near enough, clods and dust come down on the wearer.
    if (d < 11 && puffs) {
      p.set(eye.x + (Math.random() - 0.5) * 2, eye.y + 1.6, eye.z + (Math.random() - 0.5) * 2)
      puffs.burst(p, up, { count: lite ? 5 : 10, speed: 0.6, spread: 1, size: [0.05, 0.22], life: 1.4, alpha: 0.9, color: 0x1a1410, drag: 0.4, grav: -9 })
      puffs.burst(p, up, { count: lite ? 3 : 6, speed: 0.4, spread: 1, size: [0.8, 2.4], life: 3.5, alpha: 0.28, color: 0x2a2520, drag: 0.8, grav: -0.4 })
    }
    sound({ name: 'boom', at: [s.x, y + 1, s.z], volume: Math.min(1.4, 0.5 + s.size * 0.8), rate: 0.8 + Math.random() * 0.25, ref: 9 })
    const k = shock(d, s.size)
    if (k > 0.02) {
      window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: s.x, z: s.z, across: Math.random() < 0.5 ? 1 : -1 } }))
      if (k > 0.35) sound({ name: 'thud', volume: k, rate: 0.6 })
    }
    if (d < BLAST.wound && state.player.zone !== 'trench') {
      const wound: Wound = { amount: 0.7 * (1 - d / BLAST.wound) + 0.2, x: s.x, z: s.z, kind: 'blast' }
      window.dispatchEvent(new CustomEvent(WOUND_EVENT, { detail: wound }))
    }
  }

  function spurt(e: Event) {
    const d = (e as CustomEvent<Spurt>).detail
    if (!puffs || !d) return
    p.set(d.x, d.y + 0.03, d.z)
    puffs.burst(p, up, { count: 3, speed: 2.6 * d.size + 1, spread: 0.35, size: [0.06, 0.24], life: 0.8, alpha: 0.85, color: 0x18120d, drag: 0.6, grav: -9 })
    puffs.burst(p, up, { count: 2, speed: 0.6, spread: 0.6, size: [0.25, 0.7], life: 1.6, alpha: 0.35, color: 0x2b2621, drag: 1, grav: 0.2 })
  }

  api.register({
    order: 40,
    onInit() {
      const before = new Set(scene.children)
      barrage = new Barrage(scene)
      puffs = new Puffs(scene, lite ? 90 : 180)
      owned = scene.children.filter(o => !before.has(o))
      for (const l of flashes) { scene.add(l); state.lights.push(l) }
      window.addEventListener(SPURT_EVENT, spurt)
    },
    onUpdate(dt, s) {
      for (const cue of s.mission.cues) {
        if (cue.kind !== 'shell') continue
        pending.push({ x: cue.x, z: cue.z, size: cue.size, ours: cue.ours, at: s.time + cue.fall })
        // The shriek of it coming in, from where it will land.
        sound({ name: 'whoosh', at: [cue.x, 14, cue.z], volume: 0.5 + cue.size * 0.4, rate: 0.42 + Math.random() * 0.12, ref: 30,
          delay: Math.max(0, cue.fall - 0.85) })
      }
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].at > s.time) continue
        land(pending[i])
        pending.splice(i, 1)
      }
      for (const l of flashes) l.intensity *= Math.exp(-BLAST.decay * dt)
      barrage?.update(dt, camera)
      puffs?.update(dt, scene.fog as THREE.FogExp2 | null)
    },
    dispose() {
      window.removeEventListener(SPURT_EVENT, spurt)
      for (const l of flashes) {
        l.removeFromParent()
        const i = state.lights.indexOf(l)
        if (i >= 0) state.lights.splice(i, 1)
        l.dispose()
      }
      // The trench game's effects have no dispose of their own: free what they added.
      for (const o of owned) {
        o.removeFromParent()
        o.traverse(n => {
          const m = n as THREE.Mesh
          if (!m.isMesh) return
          m.geometry.dispose()
          for (const mat of ([] as THREE.Material[]).concat(m.material)) {
            const sm = mat as THREE.ShaderMaterial
            for (const u of Object.values(sm.uniforms ?? {})) {
              const value = u.value as THREE.Texture | null
              if (value?.isTexture) value.dispose()
            }
            mat.dispose()
          }
          if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose()
        })
      }
      owned = []
      barrage = puffs = null
      pending.length = 0
    },
  })
}

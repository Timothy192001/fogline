// Shells bursting from the day's script ('shell' cues, ../mission.ts): theirs
// all round our line before their assault, ours on their trench and wire
// before the whistle. Each one screams in, then a short hot flash lights the
// ground round it, a fountain of black earth goes up and falls back, and a
// column of grey smoke leans off downwind under the overcast. Near enough,
// clods and grit patter down into the bay. The earth and smoke are the trench
// game's own lit puffs (src/game/effects.ts), as modules/advance.ts uses for
// the shells of the crossing; the picture is never darkened or shaken here
// (the chest camera's harness keeps its own response to the far guns).
import * as THREE from 'three'
import { Puffs } from '../../../game/effects.ts'
import { SOUND_EVENT, type SoundRequest } from '../mission.ts'
import type { TrenchAPI } from '../registry.ts'

export const BLAST = {
  /** Flash light: peak intensity, reach (m) and how fast it dies (1/s). */
  light: 160,
  reach: 26,
  decay: 14,
  /** Within this (m) of the wearer the burst throws earth down on him. */
  rain: 11,
} as const

/** How loud a burst `distance` metres off sounds (0..1.4): big and near is deafening. */
export function loudness(distance: number, size: number): number {
  return Math.min(1.4, (0.5 + size * 0.8) * (0.35 + 0.65 * Math.exp(-distance / 30)))
}

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

interface Pending { x: number; z: number; size: number; at: number }

export function registerTrenchModule(api: TrenchAPI) {
  const { scene, camera, state, settings } = api
  const lite = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)
  let puffs: Puffs | null = null
  const pending: Pending[] = []
  // One flash light, always in the scene (a change in the number of lights
  // would recompile every material), dark until a shell lands.
  const flash = new THREE.PointLight(0xffc38a, 0, BLAST.reach, 1.6)
  flash.name = 'Shell flash'
  const p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), eye = new THREE.Vector3()
  const drift = new THREE.Vector3(0.35, 1, 0.5).normalize()

  function land(s: Pending) {
    if (!puffs) return
    const y = state.assault.ground(s.x, s.z)
    camera.getWorldPosition(eye)
    const d = Math.hypot(eye.x - s.x, eye.z - s.z)
    const k = 0.8 + s.size * 0.5
    flash.position.set(s.x, y + 1.4, s.z)
    flash.intensity = (api.reducedMotion ? 0.3 : 1) * BLAST.light * (0.5 + s.size)
    // The fountain of earth, thrown high and falling back.
    p.set(s.x, y + 0.4, s.z)
    puffs.burst(p, up, { count: lite ? 6 : 11, speed: 13 * k, spread: 0.3, size: [0.9 * k, 3.4 * k], life: 2.3, alpha: 0.9, color: 0x16110c, drag: 0.7, grav: -10 })
    puffs.burst(p, up, { count: lite ? 3 : 6, speed: 6 * k, spread: 0.9, size: [1.2, 4 * k], life: 1.9, alpha: 0.7, color: 0x241b13, drag: 1.3, grav: -6 })
    // Then the smoke, leaning off downwind.
    p.y += 1.6
    puffs.burst(p, drift, { count: lite ? 4 : 7, speed: 1.9, spread: 0.55, size: [2.4 * k, 8.5 * k], life: 10, alpha: 0.38, color: 0x4a4540, drag: 0.35, grav: 0.3 })
    if (d < BLAST.rain) {
      // Clods and grit come down on the wearer.
      p.set(eye.x + (Math.random() - 0.5) * 2, eye.y + 1.6, eye.z + (Math.random() - 0.5) * 2)
      puffs.burst(p, up, { count: lite ? 4 : 9, speed: 0.6, spread: 1, size: [0.04, 0.18], life: 1.3, alpha: 0.9, color: 0x1a1410, drag: 0.4, grav: -9 })
      puffs.burst(p, up, { count: lite ? 2 : 4, speed: 0.4, spread: 1, size: [0.7, 2], life: 3.2, alpha: 0.22, color: 0x4a443c, drag: 0.8, grav: -0.4 })
      sound({ name: 'thud', volume: 0.5 * (1 - d / BLAST.rain) + 0.2, rate: 0.6 })
    }
    sound({ name: 'boom', at: [s.x, y + 1, s.z], volume: loudness(d, s.size), rate: 0.8 + Math.random() * 0.25, ref: 9 })
  }

  api.register({
    order: 40,
    onInit() {
      puffs = new Puffs(scene, lite ? 90 : 180)
      puffs.mesh.name = 'Shell smoke'
      scene.add(flash)
    },
    onUpdate(dt, s) {
      for (const cue of s.mission.cues) {
        if (cue.kind !== 'shell') continue
        pending.push({ x: cue.x, z: cue.z, size: cue.size, at: s.time + cue.fall })
        // The scream of it coming in, from where it will land.
        sound({ name: 'whoosh', at: [cue.x, 14, cue.z], volume: 0.45 + cue.size * 0.4, rate: 0.42 + Math.random() * 0.12, ref: 30,
          delay: Math.max(0, cue.fall - 0.85) })
      }
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].at > s.time) continue
        land(pending[i])
        pending.splice(i, 1)
      }
      flash.intensity *= Math.exp(-BLAST.decay * dt)
      if (flash.intensity < 0.05) flash.intensity = 0
      // Hidden with the rest of the picture while the recording has cut out.
      if (puffs) {
        puffs.mesh.visible = !s.dark
        puffs.update(dt, scene.fog instanceof THREE.FogExp2 ? scene.fog : null)
      }
    },
    dispose() {
      flash.removeFromParent()
      flash.dispose()
      if (puffs) {
        scene.remove(puffs.mesh)
        puffs.mesh.dispose()
        puffs.mesh.geometry.dispose()
        const m = puffs.mesh.material as THREE.ShaderMaterial
        m.uniforms.map.value.dispose()
        m.dispose()
      }
      puffs = null
      pending.length = 0
    },
  })
}

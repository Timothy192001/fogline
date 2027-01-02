import * as THREE from 'three'
import type { Body } from '../../../engine/body.ts'
import type { BodycamAPI } from '../registry.ts'
import { StumbleRig } from '../stumbleRig.ts'
import { EnemyDirector, lampLight, type Senses } from '../enemyAiBrain.ts'
import { isZombieMind, patchPost } from '../enemyAiHook.ts'

// Hearing, searching, flanking and taking turns, for the zombies the zombies
// module already runs. That module keeps its gaits, claws, flinches and falls.
// This one decides where each is going: it runs just before the zombies step,
// and re-steers each one from inside its step, before the trip rig and the
// model read its position. See enemyAiBrain.ts.
//
// ?enemyai=off turns the layer off to compare with the plain chase, as does
// &skip=enemyAi. ?enemyai=debug exposes window.bodycamEnemyAi.snapshot().

declare global {
  interface Window { bodycamEnemyAi?: EnemyDirector }
}

interface Lamp { x: number; z: number; range: number }

/** Seconds between looks at which lamps are lit. They rarely change. */
const RELAMP = 1

export function registerBodycamModule(api: BodycamAPI): void {
  const query = new URLSearchParams(location.search).get('enemyai')
  if (query === 'off') return
  const { camera, state } = api
  const director = new EnemyDirector(23, api.settings.quality === 'low' ? 4 : 6)
  const senses: Senses = { x: 0, z: 0, fx: 0, fz: -1, vx: 0, vz: 0, speed: 0, lamp: 0 }
  const lamps: Lamp[] = []
  let lit = 0, relamp = 0, broken = false, unpatch: (() => void) | undefined
  const listeners = new AbortController()
  const ahead = new THREE.Vector3(), at = new THREE.Vector3(), lens = new THREE.Vector3()

  function look() {
    const { position, velocity } = state.player
    camera.getWorldDirection(ahead)
    const flat = Math.hypot(ahead.x, ahead.z)
    if (flat > 1e-4) {
      senses.fx = ahead.x / flat
      senses.fz = ahead.z / flat
    }
    senses.x = position.x
    senses.z = position.z
    senses.vx = velocity.x
    senses.vz = velocity.z
    senses.speed = state.player.down ? 0 : state.player.speed
    senses.lamp = lampLight(position.x, position.z, lamps, lit)
  }

  /** The wall lamps, not the lights the player carries. Reuses the pool. */
  function survey() {
    camera.getWorldPosition(lens)
    lit = 0
    for (const light of state.lights) {
      const point = light as THREE.PointLight
      if (!point.isPointLight || !point.visible || point.intensity < 0.3 || !(point.distance > 0)) continue
      point.getWorldPosition(at)
      if (at.distanceTo(lens) < 1.2) continue // muzzle flash, bounce, the chest rig
      const lamp = lamps[lit] ??= { x: 0, z: 0, range: 0 }
      lamp.x = at.x
      lamp.z = at.z
      lamp.range = point.distance
      lit++
    }
  }

  // Called by each zombie's trip rig once zombieBrain has stepped it.
  function after(body: Body, walker: unknown, dt: number) {
    if (!isZombieMind(walker)) return
    const known = director.minds.has(walker)
    if (!known && !director.adopt(walker)) return
    if (!director.after(walker, senses, dt)) return
    // The model was stood on the old spot just before this. Move it along.
    const { root } = body.c
    root.position.x = walker.x
    root.position.z = walker.z
    root.rotation.y = walker.heading
  }

  api.register({
    order: 9, // after the camera, just before the zombies step
    onInit() {
      unpatch = patchPost(StumbleRig.prototype, after, error => {
        // Leave the zombies to their own chase rather than half steered.
        broken = true
        console.warn('Bodycam Trial enemy AI stopped', error)
      })
      if (query === 'debug') window.bodycamEnemyAi = director
      const { signal } = listeners
      window.addEventListener('bodycam:struck', () => {
        director.struck(state.player.position.x, state.player.position.z)
      }, { signal })
      window.addEventListener('bodycam:partner-step', event => {
        const step = (event as CustomEvent<{ at?: { x: number; z: number }; speed?: number }>).detail
        if (step?.at) director.noise('partner', step.at.x, step.at.z, 0.7 + 0.3 * Math.min(2, step.speed ?? 1))
      }, { signal })
    },
    onUpdate(dt) {
      if (broken) return
      relamp -= dt
      if (relamp <= 0) {
        relamp = RELAMP
        survey()
      }
      look()
      director.update(senses, dt)
    },
    onShot() {
      director.noise('shot', state.player.position.x, state.player.position.z)
    },
    onReload() {
      director.noise('reload', state.player.position.x, state.player.position.z)
    },
    dispose() {
      unpatch?.()
      unpatch = undefined
      listeners.abort()
      if (window.bodycamEnemyAi === director) delete window.bodycamEnemyAi
    },
  })
}

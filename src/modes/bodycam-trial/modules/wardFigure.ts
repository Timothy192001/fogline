// Bodycam Trial, pillar 6: a shape crossing the ward beyond the far doors.
// It keeps out of `state.zombies`, so the green tracker, the radio and the
// partner never pick it up at that range.
import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { hallSolids, settle } from '../hallSolids.ts'
import type { BodycamAPI } from '../registry.ts'
import {
  WARD_FIGURE, clearsDoorway, drop, makeFigure, startle, stepFigure, type Watcher,
} from '../wardFigure.ts'
import { firstHit, type Capsule, type Vec } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

const MODEL = 'models/rb_zombie_3.json'
const GRIME = new THREE.Color(0.5, 0.48, 0.44) // as the zombies in the hall
const UP = new THREE.Vector3(0, 1, 0)
/** Anything alive this close is the better thing to look at. */
const CROWDED = 4.5

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3(), side = new THREE.Vector3()

function release(c: Character) {
  c.root.removeFromParent()
  // Geometry and textures belong to the loader's cache.
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    ;(mesh.material as THREE.Material).dispose()
    mesh.skeleton.dispose()
  }
}

/** The same grime and metering as the hall's zombies, so it shares their
 * shader and its first step does not stop to compile one. */
function dress(c: Character) {
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    const material = mesh.material as THREE.MeshStandardMaterial
    if (!material.isMeshStandardMaterial) continue
    material.color.multiply(GRIME)
    const before = material.onBeforeCompile, key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer)
      shader.fragmentShader = meterBeam(shader.fragmentShader)
    }
    material.customProgramCacheKey = () => key + '|bodycam-metered'
  }
}

function capsules({ root, bones }: Character): Capsule[] {
  root.updateWorldMatrix(true, true)
  return BODY.flatMap(([from, to, radius, part]) => {
    const a = bones.get(from), b = bones.get(to)
    if (!a || !b) return []
    a.getWorldPosition(v)
    b.getWorldPosition(w)
    if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
    return [{ a: v.toArray(), b: w.toArray(), radius, part }]
  })
}

function haunt({ scene, camera, state }: BodycamAPI, c: Character) {
  const mind = makeFigure(generator(2)) // one that stops to look on its first crossing
  const body = new Body(c)
  const ragdoll = new Ragdoll(c, () => state.player.position.y)
  const solids = hallSolids()
  let turned = 0, rise = 0.5
  c.root.name = 'Ward figure'
  c.root.visible = false
  scene.add(c.root)

  function watcher(): Watcher {
    camera.getWorldDirection(v)
    const flat = Math.hypot(v.x, v.z) || 1
    return { x: state.player.position.x, z: state.player.position.z, fx: v.x / flat, fz: v.z / flat }
  }

  function fall(dt: number) {
    // One step at a time, so a slow frame cannot carry it through a wall.
    for (let left = dt; left > 0 && ragdoll.running; left -= 1 / 60) {
      ragdoll.update(Math.min(left, 1 / 60))
      settle(ragdoll['p'], ragdoll['o'], solids)
    }
  }

  function pose(dt: number, from: Watcher) {
    const { mode, x, way, speed } = mind
    if (mode === 'bolt') body.play('Sprint_Loop', 0.16, 0.35 + speed * 0.19)
    else if (mode === 'cross') body.play('Zombie_Walk_Fwd_Loop', 0.25, Math.max(0.25, speed * 1.05))
    else body.play('Zombie_Idle_Loop', 0.3, 0.6)
    const heading = way * Math.PI / 2
    c.root.position.set(x, state.player.position.y, WARD_FIGURE.lane)
    c.root.rotation.y = heading
    c.root.updateMatrixWorld(true)
    body.update(dt)
    // Stooped over its bad leg.
    axis.set(way, 0, 0)
    body.twist('spine_02', axis, 0.12 + 0.09 * Math.sin(mind.limp))
    // The walk is bent nearly double, which would hide its head behind the bed.
    // It comes up to its full height to look at the light.
    rise += ((mode === 'look' ? 1 : 0.5) - rise) * (1 - Math.exp(-4 * dt))
    if (mode !== 'bolt') {
      side.set(0, 0, way)
      for (const bone of ['spine_01', 'spine_03', 'neck_01']) body.twist(bone, side, 0.4 * rise)
    }
    // The head comes round with it, and the shoulders some of the way.
    const toward = Math.atan2(from.x - x, from.z - WARD_FIGURE.lane) - heading
    const want = mode === 'look' ? THREE.MathUtils.clamp(Math.atan2(Math.sin(toward), Math.cos(toward)), -1.35, 1.35) : 0
    turned += (want - turned) * (1 - Math.exp(-(mode === 'look' ? 5 : 9) * dt))
    if (Math.abs(turned) > 0.001) {
      body.twist('spine_02', UP, 0.4 * turned)
      body.twist('neck_01', UP, 0.6 * turned)
    }
    ragdoll.track(dt)
  }

  return {
    update(dt: number) {
      // The scaffold's far doors are shut, with nothing behind them.
      const ward = scene.children.some(o => o.visible && o.name === 'Asylum corridor')
      if (!ward) {
        if (mind.mode !== 'away') Object.assign(mind, { mode: 'away', timer: WARD_FIGURE.first })
        c.root.visible = false
        return
      }
      const from = watcher(), before = mind.mode
      const quiet = !state.player.down && !state.dark && !state.zombies.some(z => z.alive &&
        z.root.position.distanceTo(state.player.position) < CROWDED)
      stepFigure(mind, from, quiet, dt)
      c.root.visible = mind.mode !== 'away'
      if (!c.root.visible) return
      if (mind.mode === 'down') return fall(dt)
      if (before === 'away') {
        ragdoll.reset()
        turned = 0
        rise = 0.5
      }
      pose(dt, from)
    },
    shot() {
      if (mind.mode === 'away' || mind.mode === 'down') return
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      // A body in the hall stops the round first.
      const shield = state.zombies.filter(z => z.alive).map(({ root: { position: { x, y, z } } }): Capsule =>
        ({ a: [x, y + 0.2, z], b: [x, y + 1.6, z], radius: 0.25, part: 'torso' }))
      const hit = clearsDoorway(from, way) && !firstHit(from, way, shield) ? firstHit(from, way, capsules(c)) : null
      const force = hit?.part === 'head' ? 1.1 : 1.9
      // It runs from a miss, or if too many bodies are falling to add one more.
      if (hit && ragdoll.start(v.set(way[0] * force, 0.25, way[2] * force))) drop(mind)
      else startle(mind)
    },
    dispose() {
      ragdoll.stop()
      body.mixer.stopAllAction()
      release(c)
    },
  }
}

export function registerBodycamModule(api: BodycamAPI): void {
  let gone = false
  const wasLimp = RAGDOLL.on
  let figure: ReturnType<typeof haunt> | undefined
  async function load() {
    const low = api.settings.quality === 'low'
    const c = await loadCharacter(import.meta.env.BASE_URL + MODEL, { lod: low })
    if (low) await c.detail.loaded
    if (gone) return release(c)
    dress(c)
    if (low) setDetail(c, 'low')
    figure = haunt(api, c)
  }
  api.register({
    order: 12, // after the zombies have moved
    onInit() {
      RAGDOLL.on = true
      void load().catch(error => { if (!gone) console.warn('Ward figure unavailable', error) })
    },
    onUpdate(dt) { figure?.update(dt) },
    onShot() { figure?.shot() },
    dispose() {
      gone = true
      RAGDOLL.on = wasLimp
      figure?.dispose()
      figure = undefined
    },
  })
}

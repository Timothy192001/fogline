// Shells landing out in the open round the trench (battle.ts): the burst's
// brief orange flash on the parapet and the low cloud, the ground's shove
// kicking the chest camera, and earth and stones raining down into the bay a
// moment later. The assault's own close shells (advance.ts) bring the earth
// down too; their kick comes from the shared 'bodycam:struck' blow, and the
// far guns' tremor from the trench module's shell report (modules/camera.ts).
// (The sound is in modules/audio.ts and the smoke column in modules/smoke.ts.)
//
// By day a burst 20 m off is a quick flash against bright overcast, not a
// blaze: it warms the near walls for a few frames and never blanks the frame.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { BATTLE_EVENT, type BattleEvent } from '../battle.ts'
import { BUDGET, concussion, jolt, tier } from '../atmosphere.ts'
import { localX, type Action } from '../assault.ts'
import { floorAt, inTrench } from '../layout.ts'
import { SMOKE_EVENT, type PuffSpec } from './smoke.ts'
import { glowCard } from '../fieldLights.ts'

const SPEED_OF_SOUND = 343
/** Peak candela of a burst's flash, before its strength. Tuned against the
 * overcast fill (hemisphere 5.2): at 25 m it briefly matches the daylight. */
const FLASH = 2600
/** The assault's own shells closer than this bring earth down on the wearer (m). */
const CLOSE = 12

interface Kick { age: number; amount: number; seed: number }
interface Clod { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: THREE.Euler; size: number; rest: number; live: boolean }

function createShellfall(ctx: TrenchContext) {
  const { scene, settings, state, camera } = ctx
  const budget = BUDGET[tier(settings.quality, matchMedia('(pointer: coarse)').matches)]
  const motion = ctx.reducedMotion ? 0.3 : 1

  const flash = new THREE.PointLight(0xffb46a, 0, 0, 2)
  flash.name = 'Shell flash'
  // The burst seen from the bottom of a trench is mostly the sky lighting up
  // over the parapet: a wide hot glow in the wet air above it, unfogged.
  const glare = glowCard(46, 0, 1.9)
  glare.name = 'Shell burst'
  scene.add(flash, glare)
  state.lights.push(flash)
  const flashes: { x: number; z: number; strength: number; age: number }[] = []

  // ---- clods of earth
  const geometry = new THREE.IcosahedronGeometry(1, 0)
  const p = geometry.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + 0.4 * Math.random()), p.getY(i) * (0.6 + 0.3 * Math.random()), p.getZ(i))
  geometry.computeVertexNormals()
  // Wet trench earth, a shade darker than the dried bank it came from.
  const material = new THREE.MeshStandardMaterial({ color: 0x54473a, roughness: 0.82, metalness: 0 })
  const clods = new THREE.InstancedMesh(geometry, material, budget.clods)
  clods.count = 0
  clods.castShadow = false
  clods.receiveShadow = true
  clods.frustumCulled = false
  clods.name = 'Falling earth'
  scene.add(clods)
  const pieces: Clod[] = []
  const o = new THREE.Object3D()

  const kicks: Kick[] = []
  let alive = true
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (seconds: number, run: () => void) => {
    const t = setTimeout(() => { timers.delete(t); if (alive) run() }, Math.max(0, seconds) * 1000)
    timers.add(t)
  }
  const puff = (d: PuffSpec) => dispatchEvent(new CustomEvent<PuffSpec>(SMOKE_EVENT, { detail: d }))

  function rain(count: number) {
    const me = state.player.position
    for (let i = 0; i < Math.min(count, budget.clods); i++) {
      // Reuse the oldest settled clod once all are out.
      const piece = pieces.length < budget.clods ? ({} as Clod) : pieces.shift()!
      const a = Math.random() * Math.PI * 2, r = Math.random() * 3.2
      Object.assign(piece, {
        x: me.x + Math.cos(a) * r, y: 3.2 + Math.random() * 3, z: me.z + Math.sin(a) * r - 0.8,
        vx: (Math.random() - 0.3) * 1.5, vy: -1 - Math.random() * 2, vz: (Math.random() - 0.5) * 1.2,
        spin: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        size: 0.012 + 0.045 * Math.random() ** 2.5, rest: 0, live: true,
      })
      pieces.push(piece)
    }
  }

  const onBattle = (e: Event) => {
    const b = (e as CustomEvent<BattleEvent>).detail
    if (b.kind !== 'blast') return
    flashes.push({ x: b.x, z: b.z, strength: b.strength, age: 0 })
    if (flashes.length > 3) flashes.shift()
    const c = concussion(b.distance, b.strength)
    // The ground carries the shove a little ahead of the air's.
    later(b.distance / 1400, () => kicks.push({ age: 0, amount: c.shake * 0.4 * motion, seed: Math.random() * 9 }))
    later(b.distance / SPEED_OF_SOUND, () => {
      kicks.push({ age: 0, amount: c.shake * motion, seed: Math.random() * 9 })
      if (c.earth > 0) later(0.5 + Math.random() * 0.4, () => rain(c.earth))
    })
  }
  // The assault's shells burst right among the crossing men: earth on the helmet when close.
  const onAction = (e: Event) => {
    const { kind, at } = (e as CustomEvent<Action>).detail
    if (kind !== 'shell') return
    const d = Math.hypot(at.x - state.player.position.x, at.z - state.player.position.z)
    if (d < CLOSE) later(0.35 + Math.random() * 0.25, () => rain(Math.round(budget.clods * (1 - d / CLOSE) * 0.7)))
  }
  addEventListener(BATTLE_EVENT, onBattle)
  addEventListener('trench:action', onAction)

  return {
    /** After the chest camera has its pose: the kick rides on top. */
    shake(dt: number) {
      let pitch = 0, yaw = 0, roll = 0
      for (let i = kicks.length - 1; i >= 0; i--) {
        const k = kicks[i]
        k.age += dt
        if (k.age > 2.5) { kicks.splice(i, 1); continue }
        const [a, b, c] = jolt(k.age, k.amount, k.seed)
        pitch += a
        yaw += b
        roll += c
      }
      if (!pitch && !yaw && !roll) return
      camera.rotateX(pitch)
      camera.rotateY(yaw)
      camera.rotateZ(roll)
      camera.position.y += pitch * 0.25
      camera.updateMatrixWorld()
    },
    update(dt: number, s: TrenchState) {
      // The flash: a white-hot instant, then the brief red of the burst.
      let best = 0
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]
        f.age += dt
        const k = f.strength * (Math.exp(-f.age * 22) + 0.06 * Math.exp(-f.age * 1.6))
        if (f.age > 4) { flashes.splice(i, 1); continue }
        if (k > best) {
          best = k
          flash.position.set(f.x, 8, f.z)
        }
      }
      flash.intensity = s.dark ? 0 : FLASH * best
      const g = (glare.material as THREE.ShaderMaterial).uniforms
      g.uAt.value.set(flash.position.x, 9, flash.position.z)
      g.uPower.value = 0.22 * best
      g.uColour.value.setRGB(1, 0.55 + 0.3 * Math.min(1, best * 3), 0.3)
      // Kept in the scene when idle (its shader built at the start), just dark and out of sight.
      if (best <= 0.004 || s.dark) {
        g.uPower.value = 0
        g.uAt.value.set(0, -60, 0)
      }
      flash.color.setRGB(1, 0.62 + 0.2 * Math.min(1, best * 4), 0.38 + 0.25 * Math.min(1, best * 4))

      let n = 0
      for (const c of pieces) {
        if (!c.live) continue
        const lx = localX(c.x)
        const floor = inTrench(lx, c.z) ? floorAt(lx, c.z) : state.assault.field.height(c.x, c.z)
        if (c.rest === 0) {
          c.vy -= 9.8 * dt
          c.x += c.vx * dt
          c.y += c.vy * dt
          c.z += c.vz * dt
          c.spin.x += dt * 9
          c.spin.z += dt * 7
          if (c.y <= floor + c.size * 0.5) {
            c.y = floor + c.size * 0.4
            c.rest = 1e-3
            if (c.size > 0.04 && Math.random() < 0.5) puff({ x: c.x, y: c.y + 0.05, z: c.z, size: 0.25, life: 1.6, alpha: 0.45, earth: 1, vy: 0.3 })
          }
        } else {
          // Settled: it sinks into the mud and is gone.
          c.rest += dt
          if (c.rest > 5) { c.live = false; continue }
          c.y = floor + c.size * (0.4 - 0.9 * Math.max(0, c.rest - 3) / 2)
        }
        o.position.set(c.x, c.y, c.z)
        o.rotation.copy(c.spin)
        o.scale.setScalar(c.size)
        o.updateMatrix()
        clods.setMatrixAt(n++, o.matrix)
      }
      clods.count = n
      clods.instanceMatrix.needsUpdate = true
      clods.visible = !s.dark
    },
    dispose() {
      alive = false
      removeEventListener(BATTLE_EVENT, onBattle)
      removeEventListener('trench:action', onAction)
      for (const t of timers) clearTimeout(t)
      timers.clear()
      scene.remove(flash, clods, glare)
      glare.geometry.dispose()
      ;(glare.material as THREE.Material).dispose()
      const i = state.lights.indexOf(flash)
      if (i >= 0) state.lights.splice(i, 1)
      flash.dispose()
      clods.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let fall: ReturnType<typeof createShellfall> | undefined
  // Two hooks: the kick right after the chest camera (-100), before anything
  // follows the camera; the flash and the earth with the other effects.
  api.register({
    order: -95,
    onInit(ctx) { fall = createShellfall(ctx) },
    onUpdate(dt) { fall?.shake(dt) },
    dispose() {
      fall?.dispose()
      fall = undefined
    },
  })
  api.register({
    order: 25,
    onUpdate(dt, state) { fall?.update(dt, state) },
  })
}

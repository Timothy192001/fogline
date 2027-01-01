// Advancing trench riflemen using the exact Bodycam Trial character model and
// locomotion (Body + strideFor + playStride + standGait), armed with rifles.
import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { playStride, standGait, strideFor } from '../../../engine/gait.ts'
import { poseHands, reach, turnHand } from '../../../engine/hands.ts'
import { dress as equip } from '../../../game/gear.ts'
import { buildGun } from '../../../game/guns.ts'
import { flashTextures } from '../../../shared/arsenal/sprites.ts'
import { PARTNER_MODEL } from '../partnerUniform.ts'
import { SQUAD_SLOTS, createSquad, stepSquad, type SquadSoldier } from '../squad.ts'
import type { BodycamAPI } from '../registry.ts'

function releaseCharacter(c: Character) {
  c.root.removeFromParent()
  const skeletons = new Set<THREE.Skeleton>()
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    skeletons.add(mesh.skeleton)
    ;(mesh.material as THREE.Material).dispose()
  }
  for (const skeleton of skeletons) skeleton.dispose()
}

interface SharedKit {
  gun: ReturnType<typeof buildGun>
  flashes: THREE.Texture[]
}

const up = new THREE.Vector3(0, 1, 0)
const right = new THREE.Vector3()
const pole = new THREE.Vector3()
const grip = new THREE.Vector3()
const sides = ['l', 'r'] as const

interface RiflemanActor {
  readonly character: Character
  readonly body: Body
  readonly helmet: THREE.Mesh | undefined
  readonly rifle: THREE.Group
  readonly flash: THREE.Sprite
  readonly soldier: SquadSoldier
  elapsed: number
  shotAge: number
  raise: number
}

export function registerBodycamModule(api: BodycamAPI) {
  if (!api.field) return
  const field = api.field
  const { scene, state, settings } = api
  const phone = settings.quality === 'low' ||
    (settings.quality === 'auto' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
  const count = phone ? 4 : SQUAD_SLOTS.length

  let gone = false
  let kit: SharedKit | undefined
  const actors: RiflemanActor[] = []
  const squad = createSquad(count, state.player.position, field)
  const threats: { x: number; z: number; alive: boolean }[] = []

  function ensureKit(): SharedKit {
    if (kit) return kit
    const gun = buildGun('rifle', { lite: true })
    gun.root.traverse(o => { o.frustumCulled = true })
    kit = { gun, flashes: flashTextures() }
    return kit
  }

  async function spawn(soldier: SquadSoldier) {
    const c = await loadCharacter(import.meta.env.BASE_URL + PARTNER_MODEL, { lod: true })
    await c.detail.loaded
    if (gone || !c.bones.has('hand_r') || !c.bones.has('upperarm_r')) return releaseCharacter(c)

    // Olive wool trench uniform matching the daylight partner.
    const shade = 0.94 + (soldier.index % 3) * 0.05
    for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
      const m = mesh.material as THREE.MeshStandardMaterial
      if (m.name === 'mh_outfit') m.color.setRGB(0.74 * shade, 1.02 * shade, 0.91 * shade)
    }
    const helmet = equip(c, { helmet: true })[0] as THREE.Mesh | undefined
    helmet?.scale.multiply(new THREE.Vector3(0.91, 1.15, 0.91))

    const shared = ensureKit()
    const rifle = shared.gun.root.clone()
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: shared.flashes[soldier.index % shared.flashes.length],
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    flash.position.copy(shared.gun.muzzle)
    flash.visible = false
    rifle.add(flash)
    c.root.add(rifle)
    c.root.name = 'Trench rifleman ' + (soldier.index + 1)

    const body = new Body(c)
    body.play('Idle_Loop', 0)
    if (phone) setDetail(c, 'low')
    scene.add(c.root)

    actors.push({
      character: c,
      body,
      helmet,
      rifle,
      flash,
      soldier,
      elapsed: 0,
      shotAge: Infinity,
      raise: 0,
    })
  }

  api.register({
    order: 15, // after zombies (10) so targets are fresh
    onInit() {
      for (const soldier of squad) {
        void spawn(soldier).catch(err => console.warn('Trench rifleman did not load', err))
      }
    },
    onUpdate(dt) {
      // Sync zombie positions into a reusable threat array (zero per-tick allocations).
      threats.length = state.zombies.length
      for (let i = 0; i < state.zombies.length; i++) {
        const z = state.zombies[i]
        const slot = threats[i]
        if (slot) {
          slot.x = z.root.position.x
          slot.z = z.root.position.z
          slot.alive = z.alive
        } else {
          threats[i] = { x: z.root.position.x, z: z.root.position.z, alive: z.alive }
        }
      }

      const shots = stepSquad(squad, state.player.position, threats, field, dt)
      for (const s of shots) {
        const actor = actors.find(a => a.soldier.index === s.soldierIndex)
        if (!actor) continue
        actor.shotAge = 0
        actor.flash.material.rotation = state.time * 7 + s.soldierIndex
        const target = state.zombies[s.targetIndex]
        // Riflemen land ~55% of shots so they visibly drop zombies while leaving plenty for the player.
        if (target?.alive && Math.random() < 0.55) {
          const from = actor.character.root.position.clone().add(new THREE.Vector3(0, 1.42, 0))
          const part = Math.random() < 0.28 ? 'head' : 'torso'
          window.dispatchEvent(new CustomEvent('bodycam:squad-hit', {
            detail: { root: target.root, from, part },
          }))
        }
      }

      const shared = kit
      const camPos = api.camera.position
      for (const actor of actors) {
        const { character: c, body, rifle, flash, soldier: m } = actor
        c.root.position.set(m.x, state.player.position.y, m.z)
        c.root.rotation.y = m.heading

        const age = actor.shotAge
        actor.shotAge += dt
        flash.visible = age < 0.075
        if (flash.visible) {
          const heat = Math.exp(-34 * age)
          flash.material.color.setHex(0xffda98).multiplyScalar(6 * heat)
          flash.scale.setScalar(0.22 + 0.38 * heat)
        }

        const dist = camPos.distanceTo(c.root.position)
        const far = dist > (phone ? 10 : 16)
        setDetail(c, dist < (phone ? 4 : 8) ? 'high' : far ? 'far' : 'low')
        for (const strap of actor.helmet?.children ?? []) strap.visible = !far

        actor.elapsed += dt
        if (far && body.current && actor.elapsed < 0.06 && !flash.visible) continue
        const step = actor.elapsed
        actor.elapsed = 0

        c.root.updateMatrixWorld(true)

        // Exact Bodycam Trial character locomotion (same clips & rates as Partner).
        const stride = strideFor(m.speed)
        if (stride) playStride(body, stride.clip, 0.17, m.backpedal ? -stride.ts : stride.ts)
        body.update(step)
        if (!stride) standGait(body, m.heading, step)

        // Upper-body aim + rifle carry (borrowed from trench squadRig).
        const twist = Math.atan2(Math.sin(m.aim - m.heading), Math.cos(m.aim - m.heading))
        body.twist('spine_02', up, 0.42 * twist)
        body.twist('neck_01', up, 0.43 * twist)

        const shoulder = body.bone('upperarm_r')
        if (!shoulder || !shared) continue
        const kick = Math.max(0, 1 - age / 0.24) ** 3
        actor.raise = age < 0.24 ? 1 : THREE.MathUtils.damp(actor.raise, m.aiming ? 1 : 0, 12, step)
        const carry = 1 - actor.raise
        const drop = carry * (m.speed > 2.4 ? 0.42 : 0.3)
        const angle = -0.04 + kick * 0.15 - drop
        right.set(-Math.cos(m.heading), 0, Math.sin(m.heading))
        c.root.worldToLocal(shoulder.getWorldPosition(rifle.position))
        rifle.position.x += 0.095
        rifle.position.y += Math.sin(angle) * 0.51 - drop * 0.08
        rifle.position.z += Math.cos(angle) * (0.51 - kick * 0.045)
        rifle.rotation.set(angle, Math.PI, 0.08 + carry * 0.24, 'YXZ')
        rifle.updateMatrixWorld()

        for (const side of sides) {
          if (side === 'l') grip.set(-0.022, -0.06, -0.12 + 0.05 * carry)
          else grip.copy(shared.gun.gripR)
          grip.applyMatrix4(rifle.matrixWorld)
          pole.copy(right).multiplyScalar(side === 'r' ? 0.8 : -0.42).sub(up)
          reach(body, side, grip, pole)
        }
        if (dist < 7) {
          turnHand(body, 'r', grip.set(0, -0.85, -0.45).transformDirection(rifle.matrixWorld),
            pole.set(-1, 0, 0).transformDirection(rifle.matrixWorld))
          turnHand(body, 'l', grip.set(0.85, 0.55, -0.45).transformDirection(rifle.matrixWorld),
            pole.set(-0.35, 1, 0).transformDirection(rifle.matrixWorld))
          poseHands(body, step, dist, 'cradle', 'trigger')
        }
      }
    },
    dispose() {
      gone = true
      for (const actor of actors) {
        actor.body.mixer.stopAllAction()
        actor.flash.material.dispose()
        for (const strap of actor.helmet?.children ?? []) {
          if (strap instanceof THREE.Mesh) { strap.geometry.dispose(); strap.material.dispose() }
        }
        releaseCharacter(actor.character)
      }
      actors.length = 0
      if (kit) {
        kit.gun.root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
        kit.flashes.forEach(t => t.dispose())
        kit = undefined
      }
    },
  })
}

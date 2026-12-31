import * as THREE from 'three'
import { grenadeModel } from '../../game/grenades.ts'
import { GRENADES, blastDamage, stepGrenade, throwVelocity, type Flying } from '../../game/rules/grenades.ts'
import { smokeTexture, haloTexture } from '../../shared/arsenal/sprites.ts'
import { floorAt, inTrench, TRENCH } from './layout.ts'
import { chest } from './infantry.ts'
import { localX } from './assault.ts'
import { THROW } from './loadout.ts'
import type { TrenchContext } from './registry.ts'

export const BLAST_EVENT = 'bodycam-trench:blast'
export const HIT_EVENT = 'bodycam-trench:hit'

/** Where a bomb comes to rest. Every section of the repeating line shares
 * one local frame: the trench floor, the sandbags along the front, and out
 * on the field whatever ground the assault has laid there. */
export function grenadeGround(x: number, z: number, field: (x: number, z: number) => number = () => TRENCH.ground) {
  const lx = localX(x)
  if (inTrench(lx, z)) return floorAt(lx, z)
  if (lx < -0.95 && lx > -1.55) return TRENCH.parapet
  return field(x, z)
}

export function ordnance({ scene, camera, state, reducedMotion, settings }: TrenchContext) {
  const frag = GRENADES.kinds.frag
  const live: { body: Flying; model: THREE.Group; fuse: number }[] = []
  const light = new THREE.PointLight(0xffad5d, 0, 11)
  const smoke = smokeTexture(), halo = haloTexture()
  const blaze = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false }))
  blaze.scale.setScalar(4)
  blaze.visible = false
  scene.add(light, blaze)
  const cloud = Array.from({ length: settings.quality === 'low' || settings.quality === 'auto' ? 5 : 10 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: 0x78716a, depthWrite: false, rotation: i * 2.4 }))
    sprite.visible = false
    scene.add(sprite)
    return sprite
  })
  let age = Infinity
  const field = (x: number, z: number) => state.assault.ground(x, z)
  const ground = (x: number, z: number) => grenadeGround(x, z, field)
  function launch() {
    const p = camera.position.clone()
    p.y -= 0.15
    const v = throwVelocity(frag, camera.getWorldDirection(new THREE.Vector3()), state.player.velocity)
    const model = grenadeModel('frag')
    model.position.copy(p)
    scene.add(model)
    live.push({ body: { p, v, resting: false }, model, fuse: frag.fuse - (THROW.release - 0.24) })
  }
  function explode(at: THREE.Vector3) {
    age = 0
    light.position.copy(at)
    light.position.y += 0.23
    blaze.position.copy(light.position)
    dispatchEvent(new CustomEvent(BLAST_EVENT, { detail: { ...at, radius: frag.radius } }))
    if (camera.position.distanceTo(at) < frag.radius) {
      dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: at.x, z: at.z, across: Math.sign(at.x - camera.position.x) } }))
    }
    for (const target of state.zombies) {
      if (!target.alive) continue
      const damage = blastDamage(frag, target.root.getWorldPosition(new THREE.Vector3()).distanceTo(at))
      if (damage > 0) dispatchEvent(new CustomEvent(HIT_EVENT, { detail: { target, damage, weapon: 'grenade', point: at.clone() } }))
    }
    // Fragments do not pick sides: a short throw wounds the squad as readily as the enemy.
    const section = state.infantry
    if (section) {
      for (const man of section.men) {
        const c = chest(man)
        // The parapet takes what bursts on the far side of it from a man below its crest.
        if (inTrench(localX(at.x), at.z) !== inTrench(localX(c.x), c.z) && Math.min(at.y, c.y) < TRENCH.parapet) continue
        const damage = blastDamage(frag, Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z))
        if (damage > 0) section.hurt(man, damage)
      }
    }
  }
  return {
    step(dt: number) {
      for (let i = live.length - 1; i >= 0; i--) {
        const g = live[i]
        stepGrenade(g.body, frag, dt, ground)
        g.model.position.copy(g.body.p)
        if (!g.body.resting) {
          g.model.rotation.x += dt * 13
          g.model.rotation.z += dt * 7
        }
        g.fuse -= dt
        if (g.fuse > 0) continue
        explode(g.model.position)
        g.model.removeFromParent()
        live.splice(i, 1)
      }
      if (state.loadout.beats.includes('throw')) launch()
      if (!Number.isFinite(age)) return
      const gain = Math.exp(-age * 18) * (reducedMotion ? 0.28 : 1)
      light.intensity = gain * 195
      blaze.visible = gain > 0.01
      blaze.material.opacity = gain
      for (let i = 0; i < cloud.length; i++) {
        const puff = cloud[i]
        const r = (1 - Math.exp(-3 * age)) * (0.45 + 0.16 * (i % 4))
        puff.position.copy(light.position)
        puff.position.x += Math.cos(i * 2.4) * r + age * 0.08
        puff.position.z += Math.sin(i * 2.4) * r
        puff.position.y += r * (i % 3) * 0.65 + 0.24 * age
        puff.scale.setScalar(0.48 + 1.65 * r + age * 0.35)
        puff.material.opacity = Math.max(0, 0.76 - age * 0.22)
        puff.visible = age < 3.5
      }
      age = age < 3.5 ? age + dt : Infinity
    },
    dispose() {
      for (const g of live) g.model.removeFromParent()
      for (const sprite of [...cloud, blaze]) {
        sprite.removeFromParent()
        sprite.material.dispose()
      }
      light.removeFromParent()
      light.dispose()
      smoke.dispose()
      halo.dispose()
    },
  }
}

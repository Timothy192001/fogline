import * as THREE from 'three'
import { loadCharacter, setDetail, type Character } from '../../../engine/character.ts'
import { join, release } from './partner.ts'
import { flashTextures } from '../../../shared/arsenal/sprites.ts'
import { PARTNER_MODEL } from '../partnerUniform.ts'
import { SQUAD_SLOTS, createSquad, stepSquad, type SquadSoldier } from '../squad.ts'
import type { BodycamAPI } from '../registry.ts'

interface SquadActor {
  character: Character
  partner: ReturnType<typeof join>
  flash: THREE.Sprite
  soldier: SquadSoldier
  elapsed: number
  shotAge: number
}

export function registerBodycamModule(api: BodycamAPI) {
  if (!api.field) return
  const field = api.field
  const { state, settings } = api
  const phone = settings.quality === 'low' ||
    (settings.quality === 'auto' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
  const count = phone ? 4 : SQUAD_SLOTS.length

  let gone = false
  let flashes: THREE.Texture[] | undefined
  const actors: SquadActor[] = []
  const squad = createSquad(count, state.player.position, field)
  const threats: { x: number; z: number; alive: boolean }[] = []
  const onReset = () => {
    const fresh = createSquad(count, state.player.position, field)
    for (let i = 0; i < squad.length && i < fresh.length; i++) Object.assign(squad[i], fresh[i])
  }

  async function spawn(soldier: SquadSoldier) {
    const c = await loadCharacter(import.meta.env.BASE_URL + PARTNER_MODEL, { lod: true })
    await c.detail.loaded
    if (gone || !c.bones.has('hand_r') || !c.bones.has('upperarm_r')) return release(c)

    const partner = join(api, c, soldier)
    partner.torch.visible = false
    flashes ??= flashTextures()
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flashes[soldier.index % flashes.length],
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    flash.position.z = 0.11
    flash.visible = false
    partner.torch.add(flash)
    if (phone) setDetail(c, 'low')
    actors.push({ character: c, partner, flash, soldier, elapsed: 0, shotAge: Infinity })
  }

  api.register({
    order: 15, // after zombies (10) so targets are fresh
    onInit() {
      window.addEventListener('bodycam:trench-reset', onReset)
      for (const soldier of squad) {
        void spawn(soldier).catch(err => console.warn('Squad partner did not load', err))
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
        // Allies land ~55% of shots so they visibly drop zombies while leaving plenty for the player.
        if (target?.alive && Math.random() < 0.55) {
          const from = actor.character.root.position.clone().add(new THREE.Vector3(0, 1.42, 0))
          const part = Math.random() < 0.28 ? 'head' : 'torso'
          window.dispatchEvent(new CustomEvent('bodycam:squad-hit', {
            detail: { root: target.root, from, part },
          }))
        }
      }

      const camPos = api.camera.position
      for (const actor of actors) {
        const { character: c, partner, flash, soldier: m } = actor
        c.root.position.set(m.x, field.groundY(m.x, m.z), m.z)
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
        const far = dist > (phone ? 24 : 36)
        setDetail(c, dist < (phone ? 6 : 12) ? 'high' : far ? 'far' : 'low')

        actor.elapsed += dt
        if (far && actor.elapsed < 0.028 && !flash.visible && partner.torch.visible) continue
        partner.torch.visible = true
        partner.update(actor.elapsed)
        actor.elapsed = 0
      }
    },
    dispose() {
      gone = true
      window.removeEventListener('bodycam:trench-reset', onReset)
      for (const actor of actors) {
        actor.flash.material.dispose()
        actor.partner.dispose()
      }
      actors.length = 0
      flashes?.forEach(t => t.dispose())
    },
  })
}

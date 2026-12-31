import * as THREE from 'three'
import { setCharacterStyle } from '../../../engine/character.ts'
import { buildGun } from '../../../game/guns.ts'
import { stylePeople } from '../../../game/look-people.ts'
import { haloTexture, smokeTexture } from '../../../shared/arsenal/sprites.ts'
import { type Point } from '../battlefield.ts'
import { Engagement, chest, type Man, type Action } from '../infantry.ts'
import { TRENCH } from '../layout.ts'
import { PHASES, WOUND_EVENT, type Wound } from '../mission.ts'
import type { TrenchAPI, TrenchContext } from '../registry.ts'
import { recruit, release, rigSoldier } from '../soldier.ts'
import { IMPACT_EVENT } from './rifle.ts'

function sound(sound: 'shout' | 'step' | 'rifle', p: Point) {
  const at = new THREE.Vector3(p.x, p.y, p.z)
  dispatchEvent(new CustomEvent('bodycam-trench:infantry', { detail: { sound, at } }))
}

// One transient, depth-tested piece of speech follows the speaker. It is
// occluded by earth and characters just like other objects in the scene.
function voice(root: THREE.Group) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 96
  const ink = canvas.getContext('2d')!
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
  const sprite = new THREE.Sprite(mat)
  sprite.visible = false
  root.add(sprite)
  let speaker: Man | undefined, time = 0
  return {
    call(man: Man, words: string) {
      speaker = man
      time = 2.65
      ink.clearRect(0, 0, 768, 96)
      ink.font = '500 42px system-ui'
      ink.textAlign = 'center'
      ink.shadowColor = '#000'
      ink.shadowBlur = 9
      ink.fillStyle = '#ebe8d9'
      ink.fillText(words, 384, 62, 748)
      sound('shout', chest(man))
      map.needsUpdate = true
    },
    update(dt: number, eye: THREE.Vector3) {
      time -= dt
      if (!speaker || speaker.stage === 'fallen' || time <= 0) { sprite.visible = false; return }
      sprite.visible = true
      sprite.position.set(speaker.x, speaker.y + 1.97 - speaker.duck * 0.47, speaker.z)
      const width = Math.min(3.2, 0.56 * eye.distanceTo(sprite.position))
      sprite.scale.set(width, width / 8, 1)
      mat.opacity = Math.min(0.92, time * 3, (2.65 - time) * 7)
    },
    dispose() { map.dispose(); mat.dispose() },
  }
}

function reports(root: THREE.Group, lite: boolean, reduced: boolean) {
  const halo = haloTexture(), smoke = smokeTexture()
  const light = new THREE.PointLight(0xffb56b, 0, 5, 2)
  root.add(light)
  const pool = Array.from({ length: lite ? 4 : 8 }, () => {
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffd6a1,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: 0x969590, depthWrite: false }))
    flare.visible = puff.visible = false
    root.add(flare, puff)
    return { flare, puff, age: Infinity, dir: 0 }
  })
  let cursor = 0
  return {
    fire(at: Point, m: Man) {
      const s = pool[cursor++ % pool.length]
      s.age = 0
      s.dir = Math.sin(m.yaw)
      s.flare.position.set(at.x, at.y, at.z)
      s.puff.position.copy(s.flare.position)
      s.puff.material.rotation = m.age
      sound('rifle', at)
    },
    update(dt: number, eye: THREE.Vector3) {
      light.intensity = 0
      let closest = Infinity
      for (const s of pool) {
        const t = s.age
        if (t === Infinity) continue
        const k = Math.exp(-38 * t) * (reduced ? 0.4 : 1)
        s.flare.visible = k > 0.04
        s.flare.scale.setScalar(0.83 * k)
        s.flare.material.color.setHex(0xffce8e).multiplyScalar(6 * k)
        const dist = eye.distanceTo(s.flare.position)
        if (s.flare.visible && dist < closest) {
          closest = dist
          light.position.copy(s.flare.position)
          light.intensity = 34 * k
        }
        s.puff.visible = t < 1.35
        s.puff.position.x += dt * (0.18 + s.dir * Math.exp(-t * 5))
        s.puff.position.y += dt * 0.27
        s.puff.position.z += dt * 0.32
        s.puff.scale.setScalar(0.16 + Math.sqrt(t) * 0.85)
        s.puff.material.opacity = 0.38 * Math.exp(-t * 2.6)
        s.age = s.puff.visible ? t + dt : Infinity
      }
    },
    dispose() {
      for (const s of pool) { s.flare.material.dispose(); s.puff.material.dispose() }
      halo.dispose()
      smoke.dispose()
      light.dispose()
    },
  }
}

function deploy(ctx: TrenchContext) {
  const { state, canvas, settings } = ctx
  const lite = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)
  const root = new THREE.Group()
  root.name = 'Firing line'
  ctx.scene.add(root)
  const listeners = new AbortController()
  const { signal } = listeners
  const gun = buildGun('rifle', { lite: true })
  const actors: ReturnType<typeof rigSoldier>[] = []
  const speech = voice(root)
  const shots = reports(root, lite, ctx.reducedMotion)
  const pending: Extract<Action, { type: 'shot' }>[] = []
  const combat = new Engagement(lite, Math.random, event => {
    const { man } = event
    switch (event.type) {
      case 'call': speech.call(man, event.words); break
      case 'shot': pending.push(event); break
      case 'struck': {
        dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: man.x, z: man.z, across: Math.sign(Math.sin(man.yaw)) } }))
        // A round from their line is a wound like any other (modules/wearer.ts keeps the count).
        const wound: Wound = { amount: STRUCK_WOUND, x: man.x, z: man.z, kind: 'round' }
        dispatchEvent(new CustomEvent(WOUND_EVENT, { detail: wound }))
      }
    }
  })
  // Already past the whistle (&phase=push and on): the squad is out in front.
  const start = PHASES.indexOf(state.mission.phase)
  if (start >= PHASES.indexOf('whistle') && start <= PHASES.indexOf('storm')) combat.command('advance', state.player.position)
  // The game loads one mode per page. Remove its character hook on exit.
  stylePeople()
  void Promise.allSettled(combat.men.map(m => recruit(m, lite))).then(results => {
    const failure = results.find(r => r.status === 'rejected')
    if (signal.aborted || failure) {
      for (const r of results) if (r.status === 'fulfilled') release(r.value)
      if (failure && !signal.aborted) console.warn('Infantry unavailable', failure.reason)
      return
    }
    results.forEach((r, i) => {
      if (r.status !== 'fulfilled') return
      const actor = rigSoldier(r.value, combat.men[i], gun, lite, settings.quality === 'high')
      actors.push(actor)
      root.add(actor.group)
    })
    state.infantry = combat
  })
  const player = state.player
  window.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'KeyH' || e.code === 'KeyG') combat.command(e.code === 'KeyH' ? 'hold' : 'advance', player.position)
  }, { signal })
  // Double-tap on the movement side only. Never turn a look-side shot or a
  // sustained stick drag into an order.
  let tap: PointerEvent | undefined, last: PointerEvent | undefined
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && (e.clientX < canvas.clientWidth / 2) !== settings.stickRight) tap = e
  }, { signal })
  canvas.addEventListener('pointermove', e => {
    if (tap?.pointerId === e.pointerId && Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) >= 14) {
      tap = last = undefined
    }
  }, { signal })
  canvas.addEventListener('pointercancel', () => { tap = last = undefined }, { signal })
  canvas.addEventListener('pointerup', e => {
    if (e.pointerId !== tap?.pointerId) return
    const travel = (a: PointerEvent) => Math.hypot(a.clientX - e.clientX, a.clientY - e.clientY)
    const quick = e.timeStamp - tap.timeStamp < 220 && travel(tap) < 14
    tap = undefined
    if (!quick) { last = undefined; return }
    if (last && e.timeStamp - last.timeStamp < 370 && travel(last) < 46) {
      combat.command(combat.order === 'hold' ? 'advance' : 'hold', player.position)
      last = undefined
    } else last = e
  }, { signal })

  const eye = new THREE.Vector3()
  return {
    update(dt: number) {
      // The day's script: their assault goes when it says, and our whistle sends the squad over.
      const { mission } = state
      combat.assaulting = !mission.running || mission.phase === 'assault'
      for (const cue of mission.cues) if (cue.kind === 'over') combat.command('advance', player.position)
      if (!state.infantry) return
      const { x, y, z } = player.position
      const out = player.zone !== 'trench' && player.zone !== 'step'
      // The host's height is the chest over the feet plus any scramble; the line adds its rise to it.
      player.height += combat.step(dt, { x, y, z, speed: player.speed, yaw: player.yaw, out }) - TRENCH.chest
      // Knocked flat for a moment by the line's fire, or down for good (modules/wearer.ts).
      player.down = combat.down > 0 || player.hurt >= 1
      eye.set(x, y + player.height, z)
      root.visible = !state.dark
      for (const [i, actor] of actors.entries()) {
        if (actor.update(dt, eye)) sound('step', combat.men[i])
      }
      for (const event of pending) {
        const { man, end } = event
        const actor = actors[man.id]
        shots.fire(actor.group.visible ? actor.muzzle : chest(man), man)
        if (!event.hit && eye.distanceToSquared(end) < 16) {
          dispatchEvent(new CustomEvent(IMPACT_EVENT, { detail: { ...end, kind: 'earth' } }))
        }
      }
      pending.length = 0
      speech.update(dt, eye)
      shots.update(dt, eye)
    },
    dispose() {
      listeners.abort()
      setCharacterStyle(null)
      for (const actor of actors) actor.dispose()
      gun.root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      shots.dispose()
      speech.dispose()
      root.removeFromParent()
      delete state.infantry
      player.height = TRENCH.chest
      player.down = false
    },
  }
}

/** How much one of the line's rounds takes out of the wearer (0 .. 1 of all he
 * can take). Two inside a few seconds knock him flat (infantry.ts); it takes
 * several, unmended, to put him down for good. */
const STRUCK_WOUND = 0.2

export function registerTrenchModule(api: TrenchAPI) {
  let section: ReturnType<typeof deploy> | undefined
  api.register({
    order: -120, // before the chest harness reads player.height
    onInit(ctx) { section = deploy(ctx) },
    onUpdate(dt) { section?.update(dt) },
    dispose() { section?.dispose(); section = undefined },
  })
}

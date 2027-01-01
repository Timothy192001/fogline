// Cross the crater field, then retake the seven connected fire bays.
import * as THREE from 'three'
import { RAGDOLL } from '../../engine/ragdoll.ts'
import { Puffs } from '../../game/effects.ts'
import { selfDamage } from '../../game/rules/grenades.ts'
import { registerBodycamModule as deadSkin } from '../bodycam-trial/modules/deadSkin.ts'
import { registerBodycamModule as tracking } from '../bodycam-trial/modules/hud.ts'
import { firstHit, makeZombie, place, type Part, type Zombie } from '../bodycam-trial/zombieBrain.ts'
import { clamp } from './assault.ts'
import { FIELD_END, FIELD_MAX, FIELD_START, FIELD_TOTAL, FILES, LEFT, LIP, MUSTER, POSTS, RIGHT, bearing, reinforcement, rush, vault } from './front.ts'
import { createContacts } from './contacts.ts'
import { fireteam } from './fireteam.ts'
import { createRallyFlags } from './rallyFlags.ts'
import { loadSquadRig } from './squadRig.ts'
import { createInfectedField } from './infectedField.ts'
import { clearShot, moveInfected } from './infectedMovement.ts'
import { loadInfected, type InfectedRig } from './infectedRig.ts'
import { BAYS } from './line.ts'
import { standingHeight, TRENCH } from './layout.ts'
import { SMOKE_EVENT, type PuffSpec } from './modules/smoke.ts'
import { BLAST_EVENT, HIT_EVENT } from './ordnance.ts'
import { deployment, LAST_WAVE, Reclamation, TOTAL, wound } from './reclamation.ts'
import type { TrenchAPI, TrenchState } from './registry.ts'

export const createMission = () => new Reclamation(new URLSearchParams(location.search).get('start') !== 'trench')
type Target = TrenchState['zombies'][number]
interface Actor {
  rig: InfectedRig
  target: Target
  mind: Zombie
  voice: number
  delay: number
  stride: number
  pitch: number
}

// Stop a sprint carrying the lens through a body. Backing off is always legal.
export function stopAtContact(to: { x: number; z: number }, x: number, z: number, state: TrenchState) {
  for (const { root, alive } of state.zombies) {
    if (!alive) continue
    const p = root.position
    const d = Math.hypot(to.x - p.x, to.z - p.z)
    if (d < 0.63 && d < Math.hypot(x - p.x, z - p.z)) {
      to.x = x
      to.z = z
      return
    }
  }
}

/** Use the same field height and wire as the rendered strip. The ladder
 * only opens when the last flag is secure. */
export function walkFront(state: TrenchState, x: number, z: number, dt: number) {
  const run = state.reclaim!, { position: p, velocity: v } = state.player
  const field = state.assault.field
  const k = field.slow(x, z)
  p.z = clamp(z + (p.z - z) * k, FIELD_START, run.crossing ? FIELD_END : POSTS[run.post].z + 6)
  // Ease the playable edge out to the ladder. A lateral step past its
  // opening must not snap the player two metres back into the field.
  const offset = Math.abs(p.z - LIP.z)
  const edge = run.crossing ? Math.max(RIGHT, LIP.x - Math.max(0, offset - 1.4) * 0.6) : RIGHT
  p.x = clamp(x + (p.x - x) * k, LEFT, edge)
  stopAtContact(p, x, z, state)
  p.y += (field.height(p.x, p.z) - p.y) * (1 - Math.exp(-15 * dt))
  if (p.x === x) v.x = 0
  if (p.z === z) v.z = 0
  if (run.crossing && offset <= 1.4 && p.x >= LIP.x - 0.08 && !run.vaultTime) {
    run.takeoffZ = p.z
    run.vaultTime = 0.001
  }
  return dt > 0 ? Math.hypot(p.x - x, p.z - z) / dt : 0
}

function sound(sound: string, at: THREE.Vector3, rate = 1) {
  window.dispatchEvent(new CustomEvent('bodycam-trench:infected', { detail: { sound, at, rate } }))
}

function radio(text: string) {
  window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, duration: 3.5, live: true } }))
}

export function registerTrenchModule(api: TrenchAPI) {
  const { scene, camera, state, ui, settings } = api
  const { player, loadout } = state
  const run = state.reclaim!
  const lite = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)
  const campaign = run.outside
  const ground = (x: number, z: number) => x < -3.45 ? state.assault.field.height(x, z) : standingHeight(x, z)
  let squad: ReturnType<typeof fireteam> | undefined
  let contacts: ReturnType<typeof createContacts> | undefined
  let flags: ReturnType<typeof createRallyFlags> | undefined
  const pool: Actor[] = [], minds: Zombie[] = []
  const eye = new THREE.Vector3(), way = new THREE.Vector3()
  const abort = new AbortController()
  const oldPhysics = RAGDOLL.on
  let field: ReturnType<typeof createInfectedField>
  const hits = new Puffs(scene, lite ? 36 : 72)
  const orders = document.createElement('div')
  orders.style.cssText = 'position:absolute;pointer-events:none;top:max(5%,env(safe-area-inset-top));right:5%;color:#fff;letter-spacing:.09em;text-align:right;font:600 clamp(11px,1.8vh,15px)/1.5 monospace;text-shadow:0 1px 3px #000,0 0 6px #000'
  const injury = document.createElement('div')
  injury.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse,transparent 18%,#520b03db);opacity:0'
  let awake = false, pain = 0, failed = false, advanceDelay = 0

  function lineOfFire(from: THREE.Vector3, to: THREE.Vector3) {
    return clearShot(from, to) && !(run.outside && squad?.blocks(from, to))
  }

  // Use the camera and the trial's actual skinned head, trunk and limb
  // volumes. The weapon module has already applied spread and traced cover.
  function attach(rig: InfectedRig, i: number) {
    const root = rig.root
    root.visible = false
    scene.add(root)
    const mind = makeZombie(101 + 37 * i)
    const target: Target = {
      root, alive: false,
      trace(ray) {
        const hit = firstHit(ray.origin.toArray(), ray.direction.toArray(), rig.capsules())
        return hit && lineOfFire(ray.origin, ray.at(hit.distance, way)) ? hit : null
      },
    }
    state.zombies.push(target)
    minds.push(mind)
    pool.push({ rig, mind, target, voice: 0, delay: 0, stride: 0, pitch: 0.83 + i % 5 * 0.055 })
  }

  function garrison(retry: boolean) {
    advanceDelay = 0
    // Keep the last two casualties on the boards as the player advances.
    const available = [...pool].sort((a, b) =>
      Number(a.target.root.visible) - Number(b.target.root.visible) || b.mind.timer - a.mind.timer)
    for (const [i, actor] of available.entries()) {
      const { rig, mind, target } = actor
      if (i >= run.remaining && !retry && mind.mode === 'dead') continue
      rig.reset()
      target.alive = rig.root.visible = i < run.remaining
      if (!target.alive) {
        mind.mode = 'waiting'
        continue
      }
      const { x, z, heading } = run.outside ? reinforcement(run.post, i) : deployment(run.secured, i)
      place(mind, x, z, heading, 'lurk')
      // Wake in ranks as the sound travels down the line. Closing on a
      // sleeper or hitting it wakes it immediately.
      actor.delay = run.outside ? 0.2 * i : i < 2 ? 0 : 1.65 * Math.floor(i / 2) + 0.6 * mind.random()
      actor.voice = 0.35 + 0.53 * i
      actor.stride = 0
      rig.pose(mind, 0, camera.position, ground(x, z))
    }
    awake = false
  }

  function hurt(damage: number, x: number, z: number, across: number) {
    if (!run.hurt(damage)) return
    pain = 1
    sound('flesh', player.position)
    if (across) window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x, z, across } }))
    if (run.phase === 'down') {
      player.down = state.dark = true
      player.velocity.setScalar(0)
      radio('Man down. Fall back to the last post!')
    }
  }

  function hit(event: Event) {
    const { target, damage, point, part = 'torso', way: shot } = (event as CustomEvent<{
      target: Target; damage: number; point: THREE.Vector3; part?: Part; way?: THREE.Vector3
    }>).detail
    damageActor(target, damage, point, part, shot)
  }

  function cover(target: Target, from: THREE.Vector3) {
    const point = target.root.position.clone()
    point.y += 1.15
    damageActor(target, 65, point, 'torso', point.clone().sub(from).normalize())
  }

  function damageActor(target: Target, damage: number, point: THREE.Vector3, part: Part, shot?: THREE.Vector3) {
    const actor = pool.find(a => a.target === target)
    if (!actor || !target.alive || run.phase !== 'fighting') return
    const { mind, rig } = actor
    if (!shot && !clearShot(point, mind)) return
    awake = true
    const at = shot ? point : rig.root.position.clone().addScaledVector(camera.up, 0.9)
    const dir = shot ?? at.clone().sub(point).normalize()
    const flat = Math.hypot(dir.x, dir.z) || 1
    const fatal = wound(mind, part, damage, dir.x / flat, dir.z / flat)
    rig.hit(part, at, dir, fatal)
    const bloody = settings.gore !== 'off'
    hits.burst(at, way.copy(dir).negate(), {
      count: settings.gore === 'full' ? 7 : 3, size: [0.035, 0.17], spread: 0.85,
      speed: 1.5, life: 0.32, alpha: 0.8, grav: -4, color: bloody ? 0x731609 : 0x786345,
    })
    if (fatal) {
      target.alive = false
      run.kill()
      sound('zdie', at, actor.pitch)
      if (!run.remaining) {
        if (run.outside) radio('Clear. Rally at the yellow flag.')
        else if (run.pastBay(player.position.z)) radio('Clear. Regroup at the bay sign behind you.')
        else if (player.position.z > run.objective) radio('Clear. Push up to the bay sign.')
      }
    } else if (actor.voice > 0.3) {
      sound('zpain', at, actor.pitch)
      actor.voice = 0.3
    }
  }

  function blast(event: Event) {
    run.engage()
    const at = (event as CustomEvent<THREE.Vector3>).detail
    if (clearShot(at, player.position)) hurt(selfDamage(camera.position.distanceTo(at)), at.x, at.z, 0)
  }

  function update(dt: number) {
    if (failed) return
    camera.getWorldPosition(eye)
    camera.getWorldDirection(way)
    const p = player.position
    const viewer = { x: p.x, z: p.z, fx: way.x, fz: way.z }
    if (run.vaultTime) {
      run.vaultTime = Math.min(1, run.vaultTime + dt / 1.15)
      const pos = vault(run.vaultTime, run.takeoffZ)
      p.set(pos.x, pos.y, pos.z)
      if (run.vaultTime === 1) {
        run.land()
        sound('thud_wood', p)
        garrison(true)
        radio('Squad covering the flank. Turn down the trench and clear bay 1.')
      }
    }
    if (advanceDelay > 0 && run.phase === 'fighting') {
      advanceDelay -= dt
      if (advanceDelay <= 0) garrison(false)
    }
    if (player.speed > 0.1) run.engage()
    if (run.entered(p.x, p.z)) awake = true
    if (run.phase === 'down' && !loadout.reloadRemaining) loadout.reload()
    squad?.update(dt)
    for (const a of pool) {
      const { rig, mind, target } = a
      if (!rig.root.visible) continue
      if (!target.alive) {
        if (mind.timer < 0.45 && mind.timer + dt >= 0.45) sound(run.outside ? 'thud' : 'thud_wood', rig.root.position)
        mind.timer += dt
        rig.fall(dt)
        continue
      }
      if (awake && mind.mode === 'lurk' && run.phase === 'fighting') {
        a.delay -= dt
        if (a.delay <= 0 || eye.distanceTo(rig.root.position) < 3.2) {
          mind.mode = run.outside && mind.random() < 0.48 ? 'sprint' : 'shamble'
          if (mind.mode === 'sprint') sound('screech', rig.root.position, a.pitch)
        }
      }
      const ally = run.outside ? squad?.intercept(mind.x, mind.z) : undefined
      if (mind.mode !== 'lurk' && run.phase === 'fighting') {
        const mode = mind.mode
        const landed = run.outside ? rush(mind, ally ?? viewer, minds, state.assault.field, dt, viewer)
          : moveInfected(mind, viewer, minds, dt)
        if (landed && ally) {
          ally.stagger = 2
          ally.rig.struck()
          sound('flesh', ally.rig.root.position)
        } else if (landed) hurt(16, mind.x, mind.z, mind.arm)
        a.voice -= dt
        if (mode !== mind.mode && (mind.mode === 'claw' || mind.mode === 'sprint')) {
          sound(mind.mode === 'claw' ? 'zattack' : 'screech', rig.root.position, a.pitch)
          a.voice = 3
        } else if (a.voice <= 0) {
          sound('groan', rig.root.position, a.pitch)
          a.voice = 4 + 4 * Math.random()
        }
        a.stride += dt * mind.speed
        if (a.stride > 0.86) {
          a.stride %= 0.86
          if (eye.distanceTo(rig.root.position) < 8) sound(run.outside ? 'step' : 'step_wood', rig.root.position, a.pitch)
        }
      }
      if (ally && mind.mode === 'claw') way.set(ally.x, ally.rig.root.position.y + TRENCH.chest, ally.z)
      rig.pose(mind, dt, ally && mind.mode === 'claw' ? way : eye, ground(mind.x, mind.z), state.zombies)
    }
    hits.update(dt, scene.fog instanceof THREE.FogExp2 ? scene.fog : null)
    const change = run.update(dt, p.z, p.x)
    if (change === 'retry') {
      const at = run.checkpoint
      p.set(at.x, ground(at.x, at.z), at.z)
      player.yaw = run.outside ? MUSTER.yaw : 0
      if (run.outside) squad?.reset()
      player.pitch = -0.04
      player.down = state.dark = false
      garrison(true)
      radio(run.outside ? 'Regroup. Move or fire to advance.' : 'Back in the line. Take bay ' + (run.secured + 1) + '.')
    } else if (change === 'post') {
      sound('whistle_short', p)
      if (run.crossing) radio('Field secure. Follow the flag to the ladder!')
      else {
        // The next ranks arrive behind windblown dust as the whistle blows.
        // Use the existing smoke budget, including the low-quality cap.
        advanceDelay = 0.62
        for (let i = 0; i < 8; i++) {
          const x = LEFT + 2.8 * i - 1, z = POSTS[run.post].z - 1.5 + Math.random()
          window.dispatchEvent(new CustomEvent<PuffSpec>(SMOKE_EVENT, { detail: {
            x, y: 2.7, z, size: 15 + Math.random() * 4, life: 2.5 + Math.random(),
            alpha: 1, earth: 0.55, vy: 0.7, vx: -1,
          } }))
        }
        if (run.post % 2 === 0) loadout.grenades.newRound()
        radio('Post ' + run.post + ' secure. Cover the advance!')
      }
    } else if (change) {
      field.update(run.secured)
      sound('whistle_short', p)
      if (change === 'won') {
        radio('The whole line is ours. Stand down.')
      } else {
        garrison(false)
        if (run.secured % 2 === 0) loadout.grenades.newRound()
        radio('Bay ' + run.secured + ' secure. Follow the arrows to bay ' + (run.secured + 1) + '.')
      }
    }
    flags?.update(run.post, state.time, api.reducedMotion)
    if (contacts && squad) {
      contacts.begin()
      for (const m of squad.men) contacts.add(m.x, m.z)
      if (run.outside) for (const a of pool) if (a.target.alive) contacts.add(a.mind.x, a.mind.z)
      contacts.end()
    }
    pain = Math.max(0, pain - dt * 1.5)
    const down = run.phase === 'down'
    player.height += ((down ? 0.27 : TRENCH.chest) - player.height) * (1 - Math.exp(-9 * dt))
    injury.style.opacity = String(down ? 1 : Math.min(1, pain * 0.8 + (1 - run.health / 100) * 0.6))
    const mark = run.crossing ? LIP : POSTS[run.post]
    const guide = mark && !run.remaining
      ? bearing(viewer, mark) + ' ' + Math.ceil(Math.hypot(p.x - mark.x, p.z - mark.z)) + ' m' : ''
    const task = run.phase === 'won' ? 'LINE RETAKEN  /  ' + (TOTAL + (campaign ? FIELD_TOTAL : 0)) + ' DOWN'
      : down ? 'OVERRUN  /  REGROUPING'
      : run.phase === 'loading' ? 'ENTERING THE LINE'
      : run.crossing ? (run.vaultTime ? 'OVER THE PARAPET' : 'LADDER  ·  ' + guide)
      : run.outside ? 'POST ' + (run.post + 1) + '/' + POSTS.length + '  ·  ' +
        (run.remaining ? run.remaining + ' INFECTED' : 'RALLY  ' + guide)
      : 'BAY 0' + (run.secured + 1) + ' / 0' + BAYS.length + '   ·   ' +
        (run.remaining ? run.remaining + ' INFECTED' : run.pastBay(p.z) ? 'RETURN TO SIGN' : 'ADVANCE')
    const text = task + (!down && !loadout.ammo ? '   ·   RELOAD' : '')
    if (orders.textContent !== text) orders.textContent = text
  }

  // Reuse the asylum's actual skin, jaw animation and lens-aware tracker.
  if (settings.gore !== 'off') deadSkin({ ...api, register({ order, onUpdate, dispose }) { api.register({ order, onUpdate, dispose }) } })
  tracking({ ...api, canTrack: (from, to) => lineOfFire(from, to) && state.assault.visible(from, to) })
  api.register({
    order: 10,
    onInit() {
      RAGDOLL.on = true
      ui.append(injury, orders)
      field = createInfectedField(scene, lite, settings.gore)
      player.down = true
      if (campaign) {
        player.position.set(MUSTER.x, ground(MUSTER.x, MUSTER.z), MUSTER.z)
        player.yaw = MUSTER.yaw
        flags = createRallyFlags(scene, POSTS, (x, z) => state.assault.field.height(x, z), lite)
        flags.update(0, 0, api.reducedMotion)
      }
      const { signal } = abort
      window.addEventListener(HIT_EVENT, hit, { signal })
      window.addEventListener(BLAST_EVENT, blast, { signal })
      const size = campaign ? FIELD_MAX : LAST_WAVE
      const jobs = Array.from({ length: size + 2 }, (_, i) => loadInfected(i, lite, ground))
      const recruits = campaign ? FILES.map((_, i) => loadSquadRig(i, lite)) : []
      void Promise.all([Promise.allSettled(jobs), Promise.allSettled(recruits)]).then(([results, soldiers]) => {
        const allies = soldiers.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
        const ready = results.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
        if (signal.aborted || ready.length < size || (campaign && !allies.length)) {
          allies.forEach(rig => rig.dispose())
          ready.forEach(rig => rig.dispose())
          if (!signal.aborted) {
            failed = true
            console.error('Trench zombie loading failed', [...results, ...soldiers].find(r => r.status === 'rejected'))
            orders.textContent = 'LOAD FAILED  /  RELOAD THE PAGE'
          }
          return
        }
        if (campaign) {
          for (const ally of allies) scene.add(ally.root)
          squad = fireteam(state, allies, cover)
          contacts = createContacts(scene, allies.length + size)
          squad.update(0)
        }
        ready.forEach(attach)
        garrison(true)
        player.down = false
        run.phase = 'ready'
        radio(campaign ? 'Follow the yellow flags. Move or fire to advance.' : 'Take back all seven bays. Move or fire when ready.')
      })
    },
    onUpdate: update,
    onShot() { run.engage() },
    dispose() {
      abort.abort()
      RAGDOLL.on = oldPhysics
      for (const a of pool) a.rig.dispose()
      state.zombies.length = 0
      squad?.dispose()
      contacts?.dispose()
      flags?.dispose()
      field?.dispose()
      hits.mesh.removeFromParent()
      hits.mesh.dispose()
      hits.mesh.geometry.dispose()
      const material = hits.mesh.material as THREE.ShaderMaterial
      material.uniforms.map.value.dispose()
      material.dispose()
      orders.remove()
      injury.remove()
    },
  })
}

// Bodycam Trench Warfare (?mode=bodycam-trench-warfare): the WW1 trench game's
// setting and kit seen through the Bodycam Trial's chest camera. Loaded with
// import() from src/main.ts, so neither the trench game nor the trial pay for
// it. This host owns the renderer, the frame loop, movement inside the trench,
// and the rifle's trigger, bolt and magazine (rifleAction.ts). Everything you
// see and hear is a module in ./modules/, found by registry.ts:
//
//   trench.ts      the trench segment, lamps, night sky, distant shellfire
//   camera.ts      the trial's chest camera: lens, bob, lean, recoil snap
//   flashlight.ts  the trial's body lamp with its dusty beam and muzzle light
//   rifle.ts       the period rifle in knitted gloves: hold, bolt, chargers
//   postfx.ts      the trial's recording grade: vignette, fringes, grain
//   audio.ts       the trench game's mixer and sounds
//   mission.ts     the night's script: stand to, barrage, assault, over the top
//   field.ts       no-man's-land, the wire, shell holes, their trench, star shells
//   troops.ts      the men on both sides, their rifles, their gun, their dead
//   barrage.ts     shells bursting: flash, earth thrown up, smoke, the jolt
//   wearer.ts      wounds, the fall when hit for good, the scramble's lean
//   hud.ts         the trial's radio captions, the only words on the picture
//
// &skip=postfx,camera in the address leaves modules out for comparisons, and
// &phase=push (any phase of mission.ts) starts the night part-way through.
import * as THREE from 'three'
import { bindControls } from '../bodycam-trial/controls.ts'
import type { TrenchContext, TrenchCtx, TrenchState } from './registry.ts'
import { createRegistry } from './lifecycle.ts'
import { blockout } from './blockout.ts'
import { bindAim } from './aim.ts'
import { RifleAction, type Pull } from './rifleAction.ts'
import { START, TRENCH } from './layout.ts'
import { makeFeet, stepFeet } from './ground.ts'
import { ENEMY, fieldHeight } from './field.ts'
import { RESTART_EVENT, startPhase } from './mission.ts'

export type { TrenchCtx } from './registry.ts'

/** Pointed, the wearer walks slowly and deliberately (m/s). */
const AIMED_WALK = 1.25

interface BodycamTrenchWarfare extends TrenchContext {
  shot(): Pull | 'down'
  reload(): boolean
  aim(on: boolean): void
  modules(): string[]
  dispose(): void
}

declare global {
  interface Window { bodycamTrenchWarfare?: BodycamTrenchWarfare }
}

export async function enterBodycamTrenchWarfare(host: TrenchCtx): Promise<void> {
  host.progress?.(0.1)
  const registry = await import('./registry.ts').catch(error => {
    console.warn('Bodycam Trench Warfare could not load its modules', error)
    return null
  })
  window.bodycamTrenchWarfare?.dispose()
  host.progress?.(0.5)
  const { canvas, settings } = host
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = settings.brightness
  const scene = new THREE.Scene()
  scene.name = 'Bodycam Trench Warfare'
  const camera = new THREE.PerspectiveCamera(68, 1, 0.035, 100)
  scene.add(camera)

  const rifle = new RifleAction()
  const phase = startPhase(location.search)
  const feet = makeFeet(START.x, START.z)
  // Starting part-way through: put the feet where that part of the night finds them.
  if (phase === 'push') Object.assign(feet, { zone: 'field', x: -2.6, z: -1.6, y: fieldHeight(-2.6, -1.6) })
  if (phase === 'storm' || phase === 'won') Object.assign(feet, { zone: 'enemy', x: ENEMY.landX, z: -3, y: TRENCH.floor })
  const player = {
    position: new THREE.Vector3(feet.x, feet.y, feet.z), velocity: new THREE.Vector3(),
    yaw: phase === 'push' || phase === 'storm' ? Math.PI / 2 : START.yaw, pitch: -0.04, speed: 0, stride: 0,
    height: TRENCH.chest as number, down: false, aiming: false, sprinting: false, zone: feet.zone, lean: 0, hurt: 0, snagged: false,
  }
  const weapon = { ammo: rifle.ammo, capacity: rifle.capacity, shots: 0, cooldown: 0, reloadTime: 0, reloadRemaining: 0 }
  const state: TrenchState = {
    time: 0, player, camera, weapon,
    rifle: { phase: rifle.phase, chambered: rifle.chambered, sinceShot: rifle.sinceShot, frame: rifle.frame(), events: [] },
    mission: {
      phase, clock: 0, out: false, cues: [],
      enemy: { attackers: 0, pending: 0, raiders: 0, defenders: 0 },
    },
    zombies: [], lights: [], dark: false,
  }
  const ctx: TrenchContext = {
    ...host, renderer, scene, camera, state,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    quit() {
      if (disposed) return
      dispose()
      host.quit()
    },
  }

  let disposed = false, frame = 0, previous = 0
  const fallback = blockout(scene, state)
  const modules = registry?.registerModules(ctx, location.search) ?? createRegistry(ctx, {}, '')
  const controls = bindControls(ctx, () => { shot() }, () => { reload() })
  const aim = bindAim(canvas, settings, on => { player.aiming = on })

  /** Mirror the rifle into the trial-compatible weapon view. */
  function mirror() {
    weapon.ammo = rifle.ammo
    weapon.shots = rifle.shots
    weapon.cooldown = rifle.phase === 'ready' ? 0 : Math.min(9, rifle.busy)
    weapon.reloadTime = rifle.phase === 'reload' ? rifle.reloadLength : 0
    weapon.reloadRemaining = rifle.reloadRemaining
    state.rifle.phase = rifle.phase
    state.rifle.chambered = rifle.chambered
    state.rifle.sinceShot = rifle.sinceShot
    state.rifle.frame = rifle.frame()
  }

  function reload(): boolean {
    if (disposed || player.down || !rifle.reload()) return false
    mirror()
    modules.reload()
    return true
  }
  function shot(): Pull | 'down' {
    if (disposed || player.down) return 'down'
    const result = rifle.pull()
    if (result === 'empty') reload()
    if (result !== 'fired') return result
    mirror()
    modules.shot()
    return result
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const ratio = Math.min(devicePixelRatio, settings.quality === 'low' ? 1 : 1.5)
    renderer.setDrawingBufferSize(w, h, ratio)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    modules.resize(w, h, ratio)
  }
  function poseCamera() {
    camera.position.copy(player.position)
    camera.position.y += player.height
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
  }
  function walk(dt: number) {
    const p = player.position
    if (player.down) { player.velocity.set(0, 0, 0); return }
    const fromX = p.x, fromZ = p.z
    controls.move(dt)
    // Pointed, the feet slow to a careful walk.
    const pace = Math.hypot(player.velocity.x, player.velocity.z)
    if (player.aiming && pace > AIMED_WALK) {
      const k = AIMED_WALK / pace
      player.velocity.x *= k
      player.velocity.z *= k
      p.x = fromX + (p.x - fromX) * k
      p.z = fromZ + (p.z - fromZ) * k
    }
    // Trench walls, the fire step, the parapet, the wire: ground.ts says where the feet go.
    const to = stepFeet(feet, p.x, p.z, dt, state.mission.out)
    p.set(feet.x, feet.y, feet.z)
    player.zone = feet.zone
    player.height = TRENCH.chest + feet.lift
    player.lean = feet.lean
    player.snagged = !!feet.snag
    if (feet.zone === 'climb' || feet.zone === 'drop') {
      // Scripted: the body is carried, and the chest camera's harness feels it.
      if (dt > 0) player.velocity.set((p.x - fromX) / dt, 0, (p.z - fromZ) / dt)
      player.aiming = false
    } else {
      if (to.blockedX) player.velocity.x = 0
      if (to.blockedZ) player.velocity.z = 0
    }
    if (to.landed === 'dropped' || to.landed === 'climbed') {
      // Feet hit the ground hard: the harness jolts with it.
      window.dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: p.x - 0.4, z: p.z, across: 0.4 } }))
    }
  }
  function tick(now: number) {
    if (disposed) return
    const dt = previous ? Math.max(0, Math.min((now - previous) / 1000, 0.075)) : 0
    previous = now
    state.time += dt
    state.rifle.events = rifle.step(dt)
    if (rifle.phase === 'open' && !player.down) reload()
    mirror()
    walk(dt)
    player.speed = Math.hypot(player.velocity.x, player.velocity.z)
    player.sprinting = player.speed > 2.6
    player.stride += player.speed * dt
    poseCamera()
    modules.update(dt)
    fallback.sync(!modules.replaces('trench'), !modules.replaces('flashlight'))
    modules.render(() => {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    })
    if (!disposed) frame = requestAnimationFrame(tick)
  }

  function restart() {
    if (disposed) return
    dispose()
    void enterBodycamTrenchWarfare(host).catch(error => {
      console.warn('Bodycam Trench Warfare could not start again', error)
      host.quit()
    })
  }

  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    window.removeEventListener(RESTART_EVENT, restart)
    aim.dispose()
    controls.dispose()
    modules.dispose()
    fallback.dispose()
    renderer.dispose()
    delete window.bodycamTrenchWarfare
  }

  try {
    poseCamera()
    modules.init()
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener(RESTART_EVENT, restart)
    tick(performance.now())
    window.bodycamTrenchWarfare = {
      ...ctx, shot, reload, dispose,
      aim(on: boolean) { player.aiming = on },
      modules: () => modules.active(),
    }
    host.progress?.(1)
  } catch (error) {
    dispose()
    throw error
  }
}

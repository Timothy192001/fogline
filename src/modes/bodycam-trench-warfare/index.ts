// Bodycam Trench Warfare (?mode=bodycam-trench-warfare): the WW1 trench game's
// setting and kit seen through the Bodycam Trial's chest camera. Loaded with
// import() from src/main.ts, so neither the trench game nor the trial pay for
// it. This host owns the renderer, the frame loop, movement inside the trench,
// and the loadout's timing (loadout.ts and rifleAction.ts). Everything you
// see and hear is a module in ./modules/, found by registry.ts:
//
//   trench.ts      the trench segment, lamps, night sky, distant shellfire
//   camera.ts      the trial's chest camera: lens, bob, lean, recoil snap
//   flashlight.ts  the trial's body lamp with its dusty beam and muzzle light
//   rifle.ts       period arms, hands, the MG post, grenades and impacts
//   postfx.ts      the trial's recording grade: vignette, fringes, grain
//   audio.ts       the trench game's mixer and sounds
//
// &skip=postfx,camera in the address leaves modules out for comparisons.
import * as THREE from 'three'
import { bindControls } from '../bodycam-trial/controls.ts'
import type { TrenchContext, TrenchCtx, TrenchState } from './registry.ts'
import { createRegistry } from './lifecycle.ts'
import { blockout } from './blockout.ts'
import { bindAim } from './aim.ts'
import { Loadout, MOUNT } from './loadout.ts'
import { bindArsenal } from './arsenalInput.ts'
import { type Pull } from './rifleAction.ts'
import { START, TRENCH, move } from './layout.ts'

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

  const loadout = new Loadout()
  const { rifle } = loadout
  const player: TrenchState['player'] = {
    position: new THREE.Vector3(START.x, TRENCH.floor, START.z), velocity: new THREE.Vector3(),
    yaw: START.yaw, pitch: -0.04, speed: 0, stride: 0, height: TRENCH.chest, down: false,
    aiming: false, sprinting: false,
  }
  const weapon = { ammo: rifle.ammo, capacity: rifle.capacity, shots: 0, cooldown: 0, reloadTime: 0, reloadRemaining: 0 }
  const state: TrenchState = {
    time: 0, player, camera, weapon, loadout,
    rifle: { phase: rifle.phase, chambered: rifle.chambered, sinceShot: rifle.sinceShot, frame: rifle.frame(), events: [] },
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
  const menu = document.createElement('div')
  menu.hidden = true
  host.ui.append(menu)
  const input = bindArsenal(ctx, menu, reload)
  const controls = bindControls({ ...ctx, ui: menu }, () => { shot() }, reload)
  const aim = bindAim(canvas, settings, on => { player.aiming = on })

  /** Mirror the active gun into the trial-compatible weapon view. */
  function mirror() {
    weapon.ammo = loadout.ammo
    weapon.capacity = loadout.capacity
    weapon.shots = loadout.shots
    weapon.cooldown = loadout.cooldown
    weapon.reloadTime = loadout.reloadTime
    weapon.reloadRemaining = loadout.reloadRemaining
    state.rifle.phase = rifle.phase
    state.rifle.chambered = rifle.chambered
    state.rifle.sinceShot = rifle.sinceShot
    state.rifle.frame = rifle.frame()
  }

  function reload(): boolean {
    if (disposed || player.down || !loadout.reload()) return false
    mirror()
    modules.reload()
    return true
  }
  function shot(): Pull | 'down' {
    if (disposed || player.down) return 'down'
    const result = loadout.pull()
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
  // The chest travels around the pintle as the wearer traverses the MG.
  let atPost = false, oldYaw = 0, oldPitch = 0
  let postYaw = MOUNT.yaw, postPitch = -0.07
  const returnTo = new THREE.Vector3()
  function walk(dt: number) {
    const climb = loadout.climb
    if (climb && !atPost) {
      atPost = true
      returnTo.copy(player.position)
      postYaw = MOUNT.yaw
      postPitch = -0.07
      const delta = player.yaw - MOUNT.yaw
      oldYaw = MOUNT.yaw + Math.atan2(Math.sin(delta), Math.cos(delta))
      oldPitch = player.pitch
    }
    if (atPost) {
      player.velocity.set(0, 0, 0)
      if (climb === 0) {
        player.position.copy(returnTo)
        player.yaw = oldYaw
        player.pitch = oldPitch
        atPost = false
        return
      }
      if (loadout.swapping) {
        player.yaw = THREE.MathUtils.lerp(oldYaw, postYaw, climb)
        player.pitch = THREE.MathUtils.lerp(oldPitch, postPitch, climb)
      } else {
        postYaw = player.yaw = THREE.MathUtils.clamp(player.yaw, MOUNT.yaw - 0.83, MOUNT.yaw + 0.83)
        postPitch = player.pitch = THREE.MathUtils.clamp(player.pitch, -0.24, 0.39)
      }
      player.position.set(MOUNT.x + Math.sin(player.yaw) * 0.69, MOUNT.y + 0.24 - player.height,
        MOUNT.z + Math.cos(player.yaw) * 0.69).lerp(returnTo, 1 - climb)
      return
    }
    if (player.down) { player.velocity.set(0, 0, 0); return }
    const p = player.position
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
    // The trench walls and fire steps: slide along, never through.
    const to = move(fromX, fromZ, p.x, p.z)
    p.set(to.x, TRENCH.floor, to.z)
    if (to.blockedX) player.velocity.x = 0
    if (to.blockedZ) player.velocity.z = 0
  }
  function tick(now: number) {
    if (disposed) return
    const dt = previous ? Math.max(0, Math.min((now - previous) / 1000, 0.075)) : 0
    previous = now
    state.time += dt
    const fired = loadout.step(dt, input.held())
    state.rifle.events = loadout.beats
    mirror()
    if (fired) modules.shot()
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

  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    input.dispose()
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

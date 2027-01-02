import * as THREE from 'three'
import type { BodycamContext, BodycamCtx, BodycamState } from './registry.ts'
import { bindControls } from './controls.ts'
import { Daybreak } from './daybreak.ts'
import { blockout } from './corridor.ts'
import { createRegistry } from './lifecycle.ts'

export type { BodycamCtx } from './registry.ts'

interface BodycamTrial extends BodycamContext {
  shot(): void
  reload(): void
  dispose(): void
}

declare global {
  interface Window { bodycamTrial?: BodycamTrial }
}

export async function enterBodycamTrial(host: BodycamCtx): Promise<void> {
  host.progress?.(0.1)
  const registry = await import('./registry.ts').catch(error => {
    console.warn('Bodycam Trial could not load optional modules', error)
    return null
  })
  window.bodycamTrial?.dispose()
  host.progress?.(0.5)
  const { canvas, settings } = host
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = settings.brightness
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(68, 1, 0.035, 100)
  scene.add(camera)
  const weapon = { ammo: 12, capacity: 12, shots: 0, cooldown: 0, reloadTime: 1.25, reloadRemaining: 0 }
  const player = {
    position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0,
    speed: 0, stride: 0, height: 1.46, down: false,
    // Controls accumulate every drag. Rescue can replace yaw with an absolute heading.
    get continuousYaw() { return !this.down },
  }
  const state: BodycamState = { time: 0, player, camera, weapon, zombies: [], lights: [], dark: false }
  const ctx: BodycamContext = {
    ...host, field: host.daybreak ? new Daybreak(settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)) : undefined, renderer, scene, camera, state,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    quit() {
      if (disposed) return
      dispose()
      host.quit()
    },
  }

  let disposed = false, frame = 0, previous = 0, smoothDt = 1 / 60
  const fallback = blockout(scene, state)
  const modules = registry?.registerModules(ctx, location.search) ?? createRegistry(ctx, {}, '')
  const controls = bindControls(ctx, shot, reload)

  function reload() {
    if (disposed || player.down || weapon.reloadRemaining > 0 || weapon.ammo === weapon.capacity) return
    weapon.reloadRemaining = weapon.reloadTime
    modules.reload()
  }
  function shot() {
    if (disposed || player.down || weapon.cooldown > 0 || weapon.reloadRemaining > 0) return
    if (!weapon.ammo) return reload()
    weapon.ammo--
    weapon.shots++
    weapon.cooldown = 0.15
    modules.shot()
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
  }
  function tick(now: number) {
    if (disposed) return
    const rawDt = previous ? Math.max(0, Math.min((now - previous) / 1000, ctx.field ? 0.05 : 0.075)) : 0
    previous = now
    const dt = ctx.field && rawDt > 0 ? (smoothDt = smoothDt + (rawDt - smoothDt) * 0.35) : rawDt
    state.time += dt
    weapon.cooldown = Math.max(0, weapon.cooldown - dt)
    if (weapon.reloadRemaining > 0) {
      weapon.reloadRemaining = Math.max(0, weapon.reloadRemaining - dt)
      if (!weapon.reloadRemaining) weapon.ammo = weapon.capacity
    }
    if (player.down || ctx.field?.waves.phase === 'vaulting') player.velocity.set(0, 0, 0)
    else controls.move(dt)
    const corridor = !modules.replaces('corridor')
    if (corridor) {
      const p = player.position
      if (Math.abs(p.x) > 1.68) player.velocity.x = 0
      if (p.z < -7.2 || p.z > 4.2) player.velocity.z = 0
      p.x = THREE.MathUtils.clamp(p.x, -1.68, 1.68)
      p.z = THREE.MathUtils.clamp(p.z, -7.2, 4.2)
    }
    if (ctx.field) {
      const p = player.position, x = p.x, z = p.z
      ctx.field.constrainPlayer(p, 0.54)
      if (x !== p.x) player.velocity.x *= 0.25
      if (z !== p.z) player.velocity.z *= 0.25
      const vaulting = ctx.field.waves.phase === 'vaulting'
      p.y = ctx.field.actions.step(dt, ctx.field.groundY(p.x, p.z), p.y, vaulting)
      player.height = ctx.field.actions.eyeHeight()
      ctx.field.update(p)
    }
    player.speed = Math.hypot(player.velocity.x, player.velocity.z)
    player.stride += player.speed * dt
    poseCamera()
    modules.update(dt)
    fallback.sync(corridor, !modules.replaces('flashlight'))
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
    controls.dispose()
    modules.dispose()
    fallback.dispose()
    renderer.dispose()
    delete window.bodycamTrial
  }

  try {
    poseCamera()
    modules.init()
    resize()
    window.addEventListener('resize', resize)
    tick(performance.now())
    window.bodycamTrial = { ...ctx, shot, reload, dispose }
    host.progress?.(1)
  } catch (error) {
    dispose()
    throw error
  }
}

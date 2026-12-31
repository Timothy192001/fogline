import * as THREE from 'three'
import { Puffs } from '../../../game/effects.ts'
import { READY_YAW, type Action, type Man } from '../assault.ts'
import { recruit, serviceRifle } from '../troops.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  const { scene, camera, state, ui } = api
  const { assault, player } = state
  const group = new Map<Man, NonNullable<Awaited<ReturnType<typeof recruit>>>>()
  const gun = serviceRifle()
  const puffs = new Puffs(scene, 128)
  const light = new THREE.PointLight(0xffb15a, 0, 8)
  const tracer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1),
    new THREE.MeshBasicMaterial({ color: 0xffcc87, transparent: true, depthWrite: false }))
  const caption = document.createElement('div')
  caption.style.cssText = 'position:absolute;bottom:8%;left:5%;color:#fff;font:500 clamp(14px,2.6vh,20px) system-ui;text-shadow:0 1px 4px black;pointer-events:none'
  const injury = document.createElement('div')
  injury.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse,transparent 27%,#550800ba)'
  const up = new THREE.Vector3(0, 1, 0), source = new THREE.Vector3(), dest = new THREE.Vector3()
  let disposed = false, ready = false, until = 0, pain = 0, turn = false
  let lastYaw = player.yaw, previous = assault.section, lastStage = assault.stage
  function say(text: string, time = 2.7) {
    caption.textContent = '>> ' + text
    until = state.time + time
  }
  function action(signal: Action) {
    const { kind, at, shooter } = signal
    dispatchEvent(new CustomEvent('trench:action', { detail: signal }))
    dest.copy(at)
    if (kind === 'whistle') {
      say('Over the top! Take the next trench.')
      turn = Math.abs(player.yaw - READY_YAW) < 0.01
    } else if (kind === 'shot' && shooter) {
      group.get(shooter)?.fire()
      source.copy(shooter).y += 1.4
      dest.y += 1.28
      if (!signal.hit) { dest.z += Math.random() * 2 - 1; dest.y += Math.random() - 0.5 }
      source.lerp(dest, Math.min(0.42, 0.82 / Math.max(0.01, source.distanceTo(dest))))
      light.position.copy(source)
      light.intensity = 7
      tracer.position.lerpVectors(source, dest, 0.47)
      tracer.scale.z = source.distanceTo(dest) * 0.72
      tracer.lookAt(dest)
      tracer.material.opacity = 0.78
      tracer.visible = true
      puffs.burst(source, up, { count: 3, alpha: 0.32, life: 0.48, color: 0xbab4aa, size: [0.09, 0.52] })
    } else if (kind === 'shell') {
      light.position.copy(dest)
      light.intensity = api.reducedMotion ? 10 : 95
      puffs.burst(dest, up, { count: 19, spread: 1.25, color: 0x413a34, alpha: 0.9, speed: 8, drag: 1.7, grav: -1.7, life: 2.7, size: [0.6, 3.2] })
      if (dest.distanceTo(player.position) < 9) {
        dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: at.x, z: at.z, across: Math.sign(at.z - player.position.z) } }))
      }
    } else if (kind === 'hurt') {
      pain = 1
      if (!assault.health) say('Man down! Fall back!')
    } else if (kind === 'kill') {
      dest.y += 1.28
      puffs.burst(dest, up, { count: 5, speed: 1.8, grav: -3, life: 0.35, size: [0.08, 0.4], color: 0x60554a })
    } else if (kind === 'land' && assault.remaining) {
      say(at.z < -7 ? 'Through the passage! Clear the right bay.' : 'Sweep the bay! Watch for field caps.')
    } else if (kind === 'capture') say('Section ' + assault.section + ' clear. Form up!')
    else if (kind === 'restart') {
      player.yaw = READY_YAW
      player.pitch = -0.04
      pain = 0
    }
  }
  api.register({
    order: -220,
    onInit() {
      ui.append(injury, caption)
      scene.add(light, tracer)
      tracer.visible = false
      assault.emit = action
      void Promise.all(assault.men.map(async m => {
        const soldier = await recruit(m, gun, scene, () => disposed)
        if (soldier) group.set(m, soldier)
      })).then(() => {
        if (disposed) return
        ready = true
        say('On the whistle, go over the left wall.', 3.4)
      }).catch(error => {
        if (disposed) return
        console.warn('Trench infantry unavailable', error)
        say('Infantry could not load. Return to the menu to retry.', Infinity)
      })
    },
    onUpdate(dt) {
      light.intensity *= Math.exp(-26 * dt)
      tracer.material.opacity *= Math.exp(-30 * dt)
      if (tracer.material.opacity < 0.03) tracer.visible = false
      if (ready) assault.tick(dt, player.position)
      if (previous !== assault.section) {
        previous = assault.section
        say('To the ladders. Wait for the whistle.', 2.2)
      }
      player.down = assault.phase === 'down'
      if (turn && player.yaw === lastYaw && assault.age < 1.4 && assault.phase === 'advance') {
        const t = Math.min(1, assault.age / 1.3)
        player.yaw = READY_YAW + (Math.PI / 2 - READY_YAW) * t * t * (3 - 2 * t)
      } else turn = false
      lastYaw = player.yaw
      if (lastStage !== assault.stage && assault.stage === 'climb') say('Keep moving! Through the gaps!', 2)
      lastStage = assault.stage
      if (state.time > until && caption.textContent) caption.textContent = ''

      pain = Math.max(0, pain - dt)
      injury.style.opacity = String(player.down ? 1 : pain * 0.85 + (1 - assault.health / 100) * 0.33)
      player.height += ((player.down ? 0.32 : 1.46) - player.height) * (1 - Math.exp(-6 * dt))
      for (const soldier of group.values()) soldier.step(dt, camera)
      puffs.update(dt, scene.fog instanceof THREE.FogExp2 ? scene.fog : null)
    },
    dispose() {
      disposed = true
      assault.emit = () => {}
      for (const soldier of group.values()) soldier.dispose()
      group.clear()
      gun.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      scene.remove(light, tracer, puffs.mesh)
      light.dispose()
      tracer.material.dispose()
      tracer.geometry.dispose()
      puffs.mesh.dispose()
      puffs.mesh.geometry.dispose()
      const m = puffs.mesh.material as THREE.ShaderMaterial
      m.uniforms.map.value.dispose()
      m.dispose()
      caption.remove()
      injury.remove()
    },
  })
}

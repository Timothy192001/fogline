import * as THREE from 'three'
import { Puffs } from '../../../game/effects.ts'
import { READY_YAW, type Action } from '../assault.ts'
import { TRENCH } from '../layout.ts'
import { RADIO_EVENT, type RadioLine } from '../mission.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  const { scene, state, ui } = api
  const { assault, player } = state
  const puffs = new Puffs(scene, 128)
  const light = new THREE.PointLight(0xffb15a, 0, 8)
  const tracer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1),
    new THREE.MeshBasicMaterial({ color: 0xffcc87, transparent: true, depthWrite: false }))
  const caption = document.createElement('div')
  caption.style.cssText = 'position:absolute;bottom:8%;left:5%;color:#fff;font:500 clamp(14px,2.6vh,20px) system-ui;text-shadow:0 1px 4px black;pointer-events:none'
  const injury = document.createElement('div')
  injury.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse,transparent 27%,#550800ba)'
  const up = new THREE.Vector3(0, 1, 0), source = new THREE.Vector3(), dest = new THREE.Vector3()
  let ready = false, until = 0, pain = 0, turn = false
  let lastYaw = player.yaw, previous = assault.section, lastStage = assault.stage
  function say(text: string, time = 2.7) {
    caption.textContent = '>> ' + text
    until = state.time + time
  }
  // The day's script (modules/mission.ts) speaks on the same radio.
  function heard(e: Event) {
    const line = (e as CustomEvent<RadioLine>).detail
    if (line?.text) say(line.text, line.time)
  }
  function action(signal: Action) {
    const { kind, at, shooter } = signal
    dispatchEvent(new CustomEvent('trench:action', { detail: signal }))
    dest.copy(at)
    if (kind === 'whistle') {
      say('Over the top! Take the next trench.')
      turn = !api.reducedMotion && Math.abs(player.yaw - READY_YAW) < 0.01
    } else if (kind === 'shot' && shooter) {
      source.copy(shooter).y += 1.33 - shooter.duck * 0.51
      tracer.position.lerpVectors(source, dest, 0.47)
      tracer.scale.z = source.distanceTo(dest) * 0.72
      tracer.lookAt(dest)
      tracer.material.opacity = 0.78
      tracer.visible = true
    } else if (kind === 'shell') {
      light.position.copy(dest)
      light.intensity = api.reducedMotion ? 10 : 95
      puffs.burst(dest, up, { count: 19, spread: 1.25, color: 0x413a34, alpha: 0.9, speed: 8, drag: 1.7, grav: -1.7, life: 2.7, size: [0.6, 3.2] })
      if (dest.distanceTo(player.position) < 9) {
        dispatchEvent(new CustomEvent('bodycam:struck', { detail: { x: at.x, z: at.z, across: Math.sign(at.z - player.position.z) } }))
      }
    } else if (kind === 'hurt') {
      pain = 1
      if (!assault.health && assault.lost === 'killed') say('Man down! Fall back!')
    } else if (kind === 'kill') {
      dest.y += 1.28
      puffs.burst(dest, up, { count: 5, speed: 1.8, grav: -3, life: 0.35, size: [0.08, 0.4], color: 0x60554a })
    } else if (kind === 'land' && assault.remaining) {
      say(at.z < -7 ? 'Through the passage! Clear the right bay.' : 'Sweep the bay! Watch for grey coats.')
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
      addEventListener(RADIO_EVENT, heard)
    },
    onUpdate(dt) {
      if (!state.infantry) return
      if (!ready) {
        ready = true
        say('On the whistle, go over the left wall.', 3.4)
      }
      light.intensity *= Math.exp(-26 * dt)
      tracer.material.opacity *= Math.exp(-30 * dt)
      if (tracer.material.opacity < 0.03) tracer.visible = false
      assault.tick(dt, player.position, player.yaw, player.speed)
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
      const height = TRENCH.chest + state.infantry.lift * TRENCH.stepHeight
      player.height += ((player.down ? 0.32 : height) - player.height) * (1 - Math.exp(-12 * dt))
      puffs.update(dt, scene.fog instanceof THREE.FogExp2 ? scene.fog : null)
    },
    dispose() {
      removeEventListener(RADIO_EVENT, heard)
      assault.emit = () => {}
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

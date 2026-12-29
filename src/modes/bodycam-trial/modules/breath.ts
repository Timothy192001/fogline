import * as THREE from 'three'
import { breathe, breathPose, knockWindOut, startBreath, startle } from '../breath.ts'

// Structural subset of the trial registry, so this file builds without it.
interface BreathState { player: { speed: number } }

interface BreathHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  register(hooks: {
    order: number
    onInit(ctx: { state: { player: { down: boolean } } }): void
    onShot(): void
    onUpdate(dt: number, state: BreathState): void
    dispose(): void
  }): void
}

export function registerBodycamModule({ camera, reducedMotion, register }: BreathHost): void {
  const breath = startBreath()
  const right = new THREE.Vector3(), forward = new THREE.Vector3()
  const pistol = () => camera.getObjectByName('Bodycam pistol')

  const off = new AbortController()
  register({
    order: -90, // on top of the chest camera's pose, before everything that follows the lens
    onInit({ state }) {
      window.addEventListener('bodycam:struck', () => {
        if (state.player.down) return
        const gasp = knockWindOut(breath)
        if (gasp) window.dispatchEvent(new CustomEvent('bodycam:breath', { detail: gasp }))
      }, { signal: off.signal })
    },
    onShot: () => startle(breath),
    onUpdate(dt, { player }) {
      const gasp = breathe(breath, player.speed, dt)
      // The camera is posed afresh every frame, so none of this adds up.
      const pose = breathPose(breath, reducedMotion)
      const yaw = camera.rotation.y
      right.set(Math.cos(yaw), 0, -Math.sin(yaw))
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw))
      camera.position.addScaledVector(right, pose.side).addScaledVector(forward, pose.forward)
      camera.position.y += pose.up
      camera.rotation.set(THREE.MathUtils.clamp(camera.rotation.x + pose.pitch, -1.55, 1.55),
        yaw + pose.yaw, camera.rotation.z + pose.roll, 'YXZ')
      camera.updateMatrixWorld()
      const gun = pistol()
      if (gun) gun.position.y = pose.pistol
      if (gasp) window.dispatchEvent(new CustomEvent('bodycam:breath', { detail: gasp }))
    },
    dispose() {
      const gun = pistol()
      if (gun) gun.position.y = 0
      off.abort()
    },
  })
}

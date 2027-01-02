import * as THREE from 'three'
import { breathe, breathPose, startBreath, startle } from '../breath.ts'

// Structural subset of the trial registry, so this file builds without it.
interface BreathState { player: { speed: number }; armBreath?: number }

interface BreathHost {
  state: BreathState
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  register(hooks: {
    order: number
    onShot(): void
    onUpdate(dt: number): void
    dispose(): void
  }): void
}

export function registerBodycamModule({ state, camera, reducedMotion, register }: BreathHost): void {
  const breath = startBreath()
  const right = new THREE.Vector3(), forward = new THREE.Vector3()
  const pistol = () => camera.getObjectByName('Bodycam pistol')

  register({
    order: -90, // on top of the chest camera's pose, before everything that follows the lens
    onShot: () => startle(breath),
    onUpdate(dt) {
      const gasp = breathe(breath, state.player.speed, dt)
      // The camera is posed afresh every frame, so none of this adds up.
      const pose = breathPose(breath, reducedMotion)
      state.armBreath = pose.armBreath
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
      delete state.armBreath
      const gun = pistol()
      if (gun) gun.position.y = 0
    },
  })
}

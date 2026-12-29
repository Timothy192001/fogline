import * as THREE from 'three'
import { breathe, breathPose, facingCharge, startBreath, startle } from '../breath.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule({ camera, reducedMotion, register }: BodycamAPI): void {
  const breath = startBreath()
  const right = new THREE.Vector3(), forward = new THREE.Vector3()
  const pistol = () => camera.getObjectByName('Bodycam pistol')

  register({
    order: -90, // on top of the chest camera's pose, before everything that follows the lens
    onShot: () => startle(breath),
    onUpdate(dt, { player, zombies, dark }) {
      // React to the last pose the wearer saw, before the zombies advance.
      const rush = !player.down && !dark && facingCharge(camera.position, camera.getWorldDirection(forward), zombies)
      const gasp = breathe(breath, player.speed, dt, rush)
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
    },
  })
}

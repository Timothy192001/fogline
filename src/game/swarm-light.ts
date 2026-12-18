import * as THREE from 'three'
import type { Stage } from '../engine/stage.ts'

// Low cross-light through a break in the clouds, with warm bounce on
// the side facing the firing step. Use the existing two directionals.
export const MOON = new THREE.Vector3(-.77,.365,-1).normalize()

export function stormLight(stage:Stage,fog:THREE.Color) {
  const {hemi,sun,sky,scene}=stage
  const material=sky.material as THREE.ShaderMaterial
  const u=material.uniforms
  u.uSun.value.copy(MOON)
  u.uHorizon.value.setHex(0x668199)
  u.uMid.value.setHex(0x172d45)
  u.uZenith.value.setHex(0x091325)
  u.uCloudLit.value.setHex(0x52677c)
  u.uCloudShade.value.setHex(0x091427)
  u.uGlow.value.setHex(0x759cca)
  u.uCover.value=.79
  u.uFog.value.copy(fog)
  u.uBurn.value.set(.52,.46,-1)
  // Reuse the sky's drifting density samples. A thin veil softens the
  // moon while a hotter band of distant fires catches the lower clouds.
  material.defines.SWARM_STORM=1
  material.needsUpdate=true
  hemi.color.setHex(0x96b9df)
  hemi.groundColor.setHex(0x56433d)
  sun.color.setHex(0xc1dfff)
  const rim=scene.getObjectByName('burn-rim') as THREE.DirectionalLight | undefined
  if(rim){
    rim.position.set(39,19,24)
    rim.color.setHex(0xffbb81)
    rim.intensity=1.34
  }
  // Concentrate the existing shadow texels on the playable area. Outside
  // this range the smoke and fog already hide fine shadow detail.
  const camera=sun.shadow.camera
  camera.left=camera.bottom=-20
  camera.top=camera.right=20
  camera.updateProjectionMatrix()
  sun.shadow.normalBias=.021
  sun.shadow.bias=-.00023
  return {hemi:2.32,sun:6.1,env:.43}
}

import * as THREE from 'three'
import { EYE_SHINE, advanceLife, eyeShine, type Lamp } from '../eyeShine.ts'
import { FLASHLIGHT } from '../lighting.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Entry = BodycamState['zombies'][number]
interface Head { bone: THREE.Bone; unbind: THREE.Matrix4; life: number }

/** More than the trial ever has up at once. All of them share one draw. */
const CAPACITY = 16

/** The skeleton takes points in the bind pose to wherever the head is now. */
function findHead(root: THREE.Object3D): Head | null {
  let found: Head | null = null
  root.traverse(o => {
    const { skeleton } = o as THREE.SkinnedMesh
    const index = found || !skeleton ? -1 : skeleton.bones.findIndex(b => b.name === 'Head')
    if (index >= 0) found = { bone: skeleton.bones[index], unbind: skeleton.boneInverses[index], life: 0 }
  })
  return found
}

export function registerBodycamModule({ scene, register }: BodycamAPI): void {
  // xyz in the world, then brightness.
  const data = new Float32Array(CAPACITY * 4)
  const buffer = new THREE.InterleavedBuffer(data, 4).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
  geometry.setAttribute('shine', new THREE.InterleavedBufferAttribute(buffer, 1, 3))
  const uniforms = {
    lightMatrix: { value: new THREE.Matrix4() },
    lamp: { value: new THREE.Vector3() },
    depthMap: { value: null as THREE.Texture | null },
    screenHeight: { value: 540 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    defines: { SIZE: EYE_SHINE.size, LEAST: EYE_SHINE.least },
    vertexShader: /* glsl */ `
      #include <packing>
      attribute float shine;
      uniform mat4 lightMatrix;
      uniform vec3 lamp;
      uniform sampler2D depthMap;
      uniform float screenHeight;
      varying float brightness;
      void main() {
        // Ask the flashlight's own shadow map whether anything is in the way.
        // Step out from the face first, or its brow would count.
        vec4 p = lightMatrix * vec4(position + 0.08 * normalize(lamp - position), 1.0);
        p.xyz /= p.w;
        float lit = step(p.z, unpackRGBAToDepth(texture2D(depthMap, p.xy)));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        gl_PointSize = min(64.0, screenHeight * max(LEAST, 0.5 * projectionMatrix[1][1] * SIZE / gl_Position.w));
        brightness = shine * lit;
        if (brightness <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float brightness;
      void main() {
        vec2 p = 2.0 * gl_PointCoord - 1.0;
        float b = max(0.0, 1.0 - dot(p, p));
        gl_FragColor = vec4(vec3(0.86, 1.0, 0.9) * brightness * (pow(b, 12.0) + 0.01 * b * b), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const eyes = new THREE.Points(geometry, material)
  eyes.name = 'Eye shine'
  eyes.userData.bodycamNoCollide = true
  eyes.raycast = () => {}
  eyes.frustumCulled = false // they are placed in the world, not around the origin
  eyes.visible = false

  const heads = new Map<Entry, Head | null>()
  const lens = new THREE.Vector3(), eye = new THREE.Vector3(), forward = new THREE.Vector3()
  const direction = new THREE.Vector3(), pose = new THREE.Matrix4()
  const { x, y, z } = EYE_SHINE.at

  register({
    order: 50, // the flashlight, and its close-range aim, have settled
    onInit() { scene.add(eyes) },
    onResize(_width, height, pixelRatio) { uniforms.screenHeight.value = height * pixelRatio },
    onUpdate(dt, { zombies }) {
      for (const entry of zombies) {
        let head = heads.get(entry)
        if (head === undefined) heads.set(entry, head = findHead(entry.root))
        if (head) head.life = advanceLife(head.life, entry.alive, dt)
      }
    },
    onBeforeRender({ camera, lights, zombies }) {
      eyes.visible = false
      const beam = lights.find(light => light.name === 'Body flashlight')
      if (!(beam instanceof THREE.SpotLight) || !beam.visible || beam.parent !== scene) return
      direction.subVectors(beam.target.position, beam.position).normalize()
      const lamp: Lamp = {
        position: beam.position, direction, angle: beam.angle, level: beam.intensity / FLASHLIGHT.intensity,
      }
      lens.setFromMatrixPosition(camera.matrixWorld)
      let count = 0
      for (const entry of zombies) {
        const head = heads.get(entry)
        if (!head || head.life < 0.01 || !entry.root.visible || entry.root.parent !== scene) continue
        head.bone.updateWorldMatrix(true, false)
        pose.multiplyMatrices(head.bone.matrixWorld, head.unbind)
        forward.set(0, 0, 1).transformDirection(pose)
        for (const side of [-1, 1]) {
          if (count === CAPACITY) break
          eye.set(side * x, y, z).applyMatrix4(pose)
          const shine = head.life * eyeShine(eye, forward, lens, lamp)
          if (shine < 0.004) continue
          data.set([eye.x, eye.y, eye.z, shine], 4 * count++)
        }
      }
      if (!count) return
      uniforms.lightMatrix.value = beam.shadow.matrix
      uniforms.lamp.value.copy(beam.position)
      geometry.setDrawRange(0, count)
      buffer.needsUpdate = true
      eyes.visible = true
      // Allocated in the renderer's shadow pass, so read it once that is done.
      eyes.onBeforeRender = () => { uniforms.depthMap.value = beam.shadow.map?.texture ?? null }
    },
    dispose() {
      eyes.removeFromParent()
      geometry.dispose()
      material.dispose()
      heads.clear()
    },
  })
}

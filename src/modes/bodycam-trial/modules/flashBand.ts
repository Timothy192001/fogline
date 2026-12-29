import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { fitFov } from '../../../engine/orient.ts'
import { CHEST_CAMERA } from '../cameraMotion.ts'
import { BandClock, edgeHeight, missedRows } from '../flashBand.ts'
import type { BodycamAPI } from '../registry.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Lays the last frame before the shot over the rows the flash missed. Recoil
// has already turned the lens, so look each pixel up where the hall was then:
// undo the chest lens, turn the ray, and put the lens back.
const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D before;
  uniform mat3 toBefore;
  uniform vec2 halfView; // tangents of half the view, across and up
  uniform float barrel, missed, edge;

  float radius2(vec2 p) {
    vec2 ray = p * halfView;
    return dot(ray, ray) / dot(halfView, halfView);
  }

  void main() {
    float unlit = 1.0 - clamp((1.0 - vUv.y - missed) / edge + 0.5, 0.0, 1.0);
    if (unlit <= 0.0) discard;
    vec2 p = 2.0 * vUv - 1.0;
    p *= (1.0 - barrel) / (1.0 - barrel * radius2(p));
    vec3 ray = toBefore * vec3(p * halfView, -1.0);
    p = ray.xy / (max(-ray.z, 0.001) * halfView);
    float open = 1.0 - barrel;
    p *= 2.0 / (open + sqrt(open * open + 4.0 * barrel * radius2(p)));
    gl_FragColor = vec4(texture2D(before, 0.5 + 0.5 * p).rgb, unlit);
  }
`

/** Works on finished display values, after the chest lens and ahead of the
 * video encoder, so the edge is compressed like the rest of the picture. */
export function registerBodycamModule({ renderer, camera, settings, reducedMotion, register }: BodycamAPI): void {
  // Keeping a frame back costs a copy each time. Spare the slowest devices.
  if (reducedMotion || settings.quality === 'low') return

  const clock = new BandClock()
  const before = { value: null as THREE.FramebufferTexture | null }
  const uniforms = {
    before, toBefore: { value: new THREE.Matrix3() }, halfView: { value: new THREE.Vector2() },
    barrel: { value: 0 }, missed: { value: 0 }, edge: { value: edgeHeight() },
  }
  const material = new THREE.ShaderMaterial({
    name: 'FlashBand', vertexShader, fragmentShader, uniforms,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  })
  const quad = new FullScreenQuad(material)
  const size = new THREE.Vector2()
  const was = new THREE.Quaternion(), turn = new THREE.Quaternion(), matrix = new THREE.Matrix4()
  let elapsed = 0

  function keep(w: number, h: number) {
    let frame = before.value
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose()
      frame = before.value = new THREE.FramebufferTexture(w, h)
      frame.minFilter = frame.magFilter = THREE.LinearFilter
      // Recoil looks up past the top of the kept frame. Clamping would streak.
      frame.wrapS = frame.wrapT = THREE.MirroredRepeatWrapping
    }
    renderer.copyFramebufferToTexture(frame)
    was.copy(camera.quaternion)
  }

  function lay() {
    const up = Math.tan(camera.fov * Math.PI / 360)
    uniforms.halfView.value.set(up * camera.aspect, up)
    // Without the chest camera module the picture has no barrel to undo.
    const chest = camera.fov === fitFov(CHEST_CAMERA.fov, camera.aspect)
    uniforms.barrel.value = chest ? CHEST_CAMERA.barrel(camera.aspect) : 0
    turn.copy(was).invert().multiply(camera.quaternion)
    uniforms.toBefore.value.setFromMatrix4(matrix.makeRotationFromQuaternion(turn))
    quad.render(renderer)
  }

  register({
    order: 50,
    onShot({ weapon }) {
      clock.fire()
      uniforms.missed.value = missedRows(weapon.shots)
    },
    onUpdate(dt) { elapsed = dt },
    onAfterRender() {
      const { x: w, y: h } = renderer.getDrawingBufferSize(size)
      if (w < 1 || h < 1) return
      const target = renderer.getRenderTarget()
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
      const autoClear = renderer.autoClear
      try {
        if (target) renderer.setRenderTarget(null)
        renderer.autoClear = false
        const frame = before.value
        const banded = clock.advance(elapsed)
        // After a resize there is no matching frame. That shot goes without.
        if (banded && frame?.image.width === w && frame.image.height === h) lay()
        else if (!banded) keep(w, h)
      } finally {
        renderer.autoClear = autoClear
        if (target) renderer.setRenderTarget(target, face, mip)
      }
    },
    dispose() {
      before.value?.dispose()
      before.value = null
      material.dispose()
      quad.dispose()
    },
  })
}

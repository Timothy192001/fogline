import * as THREE from 'three'
import { CRACK, WORST, cover, crackMap } from '../lensCrack.ts'
import type { BodycamAPI } from '../registry.ts'

/** Cracks the camera's cover glass when the wearer hits the floor, and leaves
 * it cracked. Works on the finished picture, so the break stays put on the
 * glass while the hall smears and bends behind it. */
export function registerBodycamModule({ renderer, register }: BodycamAPI): void {
  const size = new THREE.Vector2()
  const frame = { value: null as THREE.FramebufferTexture | null }
  const map = { value: glass(0) }
  const centre = { value: new THREE.Vector2() }, extent = { value: new THREE.Vector2() }
  const unit = { value: new THREE.Vector2() }
  const scene = new THREE.Scene(), camera = new THREE.Camera()
  const geometry = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    name: 'LensCrack',
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { frame, map, centre, extent, unit },
    vertexShader: /* glsl */ `
      varying vec2 vUv, vGlass;
      uniform vec2 centre, extent;
      void main() {
        vec2 p = centre + position.xy * extent;
        vUv = 0.5 + 0.5 * p;
        vGlass = uv;
        gl_Position = vec4(p, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv, vGlass;
      uniform sampler2D frame, map;
      uniform vec2 unit;
      void main() {
        float whole = smoothstep(${CRACK.clear[0].toFixed(3)}, ${CRACK.clear[1].toFixed(3)}, length((vUv - 0.5) / unit));
        vec4 broken = texture2D(map, vGlass);
        vec2 bend = (broken.rg * 255.0 - 128.0) / 127.0 * ${CRACK.shift.toFixed(4)} * unit * whole;
        // Thick glass splits what it bends.
        vec3 c = vec3(texture2D(frame, vUv + 0.8 * bend).r,
                      texture2D(frame, vUv + bend).g,
                      texture2D(frame, vUv + 1.2 * bend).b);
        c *= 1.0 - 0.6 * broken.b * whole;
        // The broken face turns light in from nearer the beam. It has none of
        // its own, so in the dark the crack is dark too.
        vec3 caught = texture2D(frame, mix(vUv, vec2(0.5), 0.45)).rgb;
        c += (0.5 * caught + 0.25 * c) * broken.a * whole;
        gl_FragColor = vec4(min(c, 1.0), 1.0);
      }
    `,
  })
  const quad = new THREE.Mesh(geometry, material)
  quad.frustumCulled = false
  scene.add(quad)
  let falls = 0, warmed = false

  function glass(fall: number) {
    const side = fall ? 512 : 1
    const texture = new THREE.DataTexture(crackMap(fall, side), side, side)
    texture.magFilter = texture.minFilter = THREE.LinearFilter
    texture.needsUpdate = true
    return texture
  }

  function grounded() {
    if (falls >= WORST) return
    map.value.dispose()
    map.value = glass(++falls)
  }

  register({
    order: 90, // over the chest lens's picture, before the recording encodes it at 100
    onInit() { window.addEventListener('bodycam:grounded', grounded) },
    onAfterRender({ dark }) {
      // Whole glass is drawn once, or the fall would wait for the shader.
      if (warmed && (!falls || dark)) return
      const { x: w, y: h } = renderer.getDrawingBufferSize(size)
      if (w < 1 || h < 1) return
      warmed = true
      if (frame.value?.image.width !== w || frame.value.image.height !== h) {
        frame.value?.dispose()
        frame.value = new THREE.FramebufferTexture(w, h)
        frame.value.minFilter = frame.value.magFilter = THREE.LinearFilter
        const c = cover(w, h)
        centre.value.fromArray(c.centre)
        extent.value.fromArray(c.half)
        unit.value.fromArray(c.unit)
      }
      const target = renderer.getRenderTarget()
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
      const { autoClear } = renderer
      try {
        renderer.setRenderTarget(null)
        renderer.copyFramebufferToTexture(frame.value)
        renderer.autoClear = false
        renderer.render(scene, camera)
      } finally {
        renderer.autoClear = autoClear
        renderer.setRenderTarget(target, face, mip)
      }
    },
    dispose() {
      window.removeEventListener('bodycam:grounded', grounded)
      frame.value?.dispose()
      frame.value = null
      map.value.dispose()
      material.dispose()
      geometry.dispose()
    },
  })
}

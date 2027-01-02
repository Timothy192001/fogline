import * as THREE from 'three'
import { MIC_CORD, coilGeometry, makeMicCord, type Lens } from '../micCord.ts'

// Structural subset of the trial registry, so this file builds without it.
interface CordHost {
  camera: THREE.PerspectiveCamera
  settings: { quality: string }
  reducedMotion: boolean
  register(hooks: {
    order: number
    onInit(): void
    onResize(): void
    onUpdate(dt: number): void
    dispose(): void
  }): void
}

const winding = /* glsl */ `
  attribute vec3 winding; // along the cord, around the coil, around the wire
  uniform vec3 nodes[${MIC_CORD.nodes}];
  varying float vOuter;

  // A smooth curve through the nodes, and which way it is heading.
  vec3 cordAt(float s, out vec3 heading) {
    float x = s * ${(MIC_CORD.nodes - 1).toFixed(1)};
    int i = min(int(x), ${MIC_CORD.nodes - 2});
    float t = x - float(i);
    vec3 b = nodes[i], c = nodes[i + 1];
    vec3 a = i > 0 ? nodes[i - 1] : 2.0 * b - c;
    vec3 d = i < ${MIC_CORD.nodes - 2} ? nodes[i + 2] : 2.0 * c - b;
    vec3 p = c - a, q = 2.0 * a - 5.0 * b + 4.0 * c - d, r = 3.0 * (b - c) + d - a;
    heading = p + t * (2.0 * q + 3.0 * t * r);
    return b + 0.5 * t * (p + t * (q + t * r));
  }
`

// The cord mostly runs up the picture, so the lens axis is never along it.
const shape = /* glsl */ `
  vec3 heading;
  vec3 centre = cordAt(winding.x, heading);
  float rise = length(heading) * ${(0.5 * (MIC_CORD.nodes - 1) / (MIC_CORD.coil.turns * 2 * Math.PI)).toFixed(6)};
  heading = normalize(heading);
  vec3 u = normalize(cross(heading, vec3(0.0, 0.0, 1.0))), w = cross(heading, u);
  vec3 away = cos(winding.y) * u + sin(winding.y) * w;
  vec3 wire = normalize(rise * heading + ${MIC_CORD.coil.radius} * (cos(winding.y) * w - sin(winding.y) * u));
  vec3 objectNormal = cos(winding.z) * away + sin(winding.z) * cross(wire, away);
  vOuter = cos(winding.z);
`

function makeCordMesh(fine: boolean) {
  const { winding: vertices, index } = coilGeometry(fine ? 12 : 8, fine ? 6 : 4)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('winding', new THREE.BufferAttribute(vertices, 3))
  // Three counts vertices by this name. The shader never reads it.
  geometry.setAttribute('position', geometry.getAttribute('winding'))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const nodes: { value: Float32Array } = { value: new Float32Array(MIC_CORD.nodes * 3) }
  const material = new THREE.MeshStandardMaterial({ color: 0x6b6d70, roughness: 0.42, metalness: 0 })
  material.onBeforeCompile = shader => {
    shader.uniforms.nodes = nodes
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${winding}`)
      .replace('#include <beginnormal_vertex>', shape)
      .replace('#include <begin_vertex>',
        `vec3 transformed = centre + ${MIC_CORD.coil.radius} * away + ${MIC_CORD.coil.wire} * objectNormal;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOuter;')
      // Little light gets in between the coils. And a muzzle flash goes off at
      // arm's length: hold it to a gleam, or the cord turns into a white bar.
      .replace('#include <opaque_fragment>', /* glsl */ `
        outgoingLight *= 0.25 + 0.75 * smoothstep(-0.5, 0.7, vOuter);
        outgoingLight /= 1.0 + 5.0 * max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        #include <opaque_fragment>
      `)
  }
  material.customProgramCacheKey = () => 'bodycam-mic-cord'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Radio microphone cord'
  mesh.frustumCulled = false // the shader moves it
  mesh.raycast = () => {}
  mesh.userData.bodycamNoCollide = true
  return { mesh, nodes }
}

/** The wearer's radio cord, hanging past the left of the chest camera. */
export function registerBodycamModule({ camera, settings, reducedMotion, register }: CordHost): void {
  const cord = makeMicCord()
  const { mesh, nodes } = makeCordMesh(settings.quality !== 'low' && settings.quality !== 'auto') // Auto includes phones
  nodes.value = cord.local
  const lens = {
    at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3(),
  } satisfies Lens
  const fit = () => cord.fit(camera.fov, camera.aspect)

  register({
    order: 35, // once everything that moves the chest camera has done so
    onInit() {
      fit()
      camera.add(mesh)
    },
    onResize: fit, // the chest camera, at -100, has set its field of view
    onUpdate(dt) {
      lens.at.setFromMatrixPosition(camera.matrixWorld)
      camera.matrixWorld.extractBasis(lens.right, lens.up, lens.back)
      cord.step(lens, dt, reducedMotion)
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
  })
}

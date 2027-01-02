import * as THREE from 'three'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { GLINTS, GlintBatch, findSparks, floorPlane, lowestY, shown, type SparkSource } from '../sparkFloorGlints.ts'

// The generator's sparks write their quads in onBeforeRender at order 5.
// Read them straight after, so the spots match the streaks drawn this frame.
const ORDER = 6

// One instanced quad per spot, laid flat on the boards in world space. A
// point source's irradiance profile, (h²/(r²+h²))^1.5, windowed to zero at
// the quad's edge. Additive, depth tested against the boards, the casing and
// anyone in front, never written to depth, never a light.
const vertexShader = /* glsl */ `
  attribute vec4 spot;
  attribute vec2 glow;
  uniform vec3 axisU, axisV;
  varying vec2 vCorner;
  varying vec2 vGlow;
  void main() {
    vCorner = position.xy;
    vGlow = glow;
    vec3 world = spot.xyz + (axisU * position.x + axisV * position.y) * spot.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float gain, spread;
  uniform vec3 hot, cool;
  varying vec2 vCorner;
  varying vec2 vGlow;
  void main() {
    float r = length(vCorner);
    if (r >= 1.0) discard;
    // Effective height of the ember in units of the spot's half-size.
    float e = 1.0 / spread;
    float q = e * e / (r * r + e * e);
    float light = q * sqrt(q) * (1.0 - smoothstep(0.5, 1.0, r));
    // A cooling spark throws a deeper, redder light than a fresh one.
    vec3 color = mix(cool, hot, smoothstep(0.0, 0.9, vGlow.y));
    gl_FragColor = vec4(color * (gain * vGlow.x * light), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function glintMesh(batch: GlintBatch) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const spot = new THREE.InstancedBufferAttribute(batch.spot, 4).setUsage(THREE.DynamicDrawUsage)
  const glow = new THREE.InstancedBufferAttribute(batch.glow, 2).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('spot', spot)
  geometry.setAttribute('glow', glow)
  geometry.instanceCount = 0
  // Kept to the live spots each frame, so the batch culls like any mesh.
  geometry.boundingSphere = new THREE.Sphere()

  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: {
      axisU: { value: new THREE.Vector3(1, 0, 0) },
      axisV: { value: new THREE.Vector3(0, 0, -1) },
      spread: { value: GLINTS.spread },
      gain: { value: 1.35 },
      // Linear light off dark varnished boards: amber when fresh, ember red when dull.
      hot: { value: new THREE.Vector3(1.0, 0.43, 0.11) },
      cool: { value: new THREE.Vector3(0.62, 0.13, 0.025) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    // The quad lies on the boards: pull it forward so it never z-fights them.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Spark floor glints'
  mesh.matrixAutoUpdate = false
  mesh.castShadow = mesh.receiveShadow = false
  mesh.visible = false
  // Not a surface: keep it out of every sight, impact and foley ray.
  mesh.raycast = () => {}
  return { mesh, geometry, material, spot, glow }
}

interface Floored {
  generator: THREE.Mesh
  geometry: THREE.BufferGeometry
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  version: number
  y: number | undefined
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const batch = new GlintBatch(GLINTS.cap)
  let parts: ReturnType<typeof glintMesh> | undefined
  // Where the casing stands, in its own coordinates. Recomputed only when
  // the generator, its geometry or its baked positions change.
  let floor: Floored | undefined

  function standsOn(generator: THREE.Mesh): number | undefined {
    const geometry = generator.geometry
    const position = geometry?.getAttribute('position')
    if (!position) return undefined
    const version = position instanceof THREE.BufferAttribute ? position.version : -1
    if (!floor || floor.generator !== generator || floor.geometry !== geometry ||
        floor.position !== position || floor.version !== version) {
      let y: number | undefined
      if (position instanceof THREE.BufferAttribute && position.itemSize === 3) {
        y = lowestY(position.array)
      } else {
        // Interleaved or unusual layouts: let three walk it.
        const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
        y = box.isEmpty() ? undefined : box.min.y
      }
      floor = { generator, geometry, position, version, y }
    }
    return floor.y
  }

  function read(sparks: THREE.Mesh): SparkSource | undefined {
    const geometry = sparks.geometry
    const position = geometry?.getAttribute('position')
    const heat = geometry?.getAttribute('heat')
    const index = geometry?.getIndex()
    // The quad layout is only meaningful as the indexed, flat-array pool.
    if (!(position instanceof THREE.BufferAttribute) || position.itemSize !== 3) return undefined
    if (!(heat instanceof THREE.BufferAttribute) || heat.itemSize !== 1) return undefined
    if (!index) return undefined
    return {
      position: position.array,
      heat: heat.array,
      start: geometry.drawRange.start,
      count: geometry.drawRange.count,
      indices: index.count,
    }
  }

  function hide() {
    batch.clear()
    if (!parts) return
    parts.mesh.visible = false
    parts.geometry.instanceCount = 0
  }

  function frame(state: BodycamState) {
    if (!parts) return
    const found = findSparks(scene.children)
    // Absent, hidden, or the picture has cut out: nothing on the boards.
    if (!found || state.dark || !shown(found.sparks)) return hide()
    const { generator, sparks } = found
    if (!(generator instanceof THREE.Mesh) || !(sparks instanceof THREE.Mesh)) return hide()
    const source = read(sparks)
    // Idle between bursts: the pool draws nothing, so neither do we.
    if (!source || !(source.count > 0)) return hide()
    const y = standsOn(generator)
    if (y === undefined) return hide()

    // This runs before the renderer refreshes world matrices for the frame.
    sparks.updateWorldMatrix(true, false)
    const plane = floorPlane(generator.matrixWorld.elements, y)
    if (!plane) return hide()
    const n = batch.gather(source, sparks.matrixWorld.elements, plane)
    if (!n) return hide()

    const { geometry, material, mesh, spot, glow } = parts
    material.uniforms.axisU.value.fromArray(plane.u)
    material.uniforms.axisV.value.fromArray(plane.v)
    spot.addUpdateRange(0, n * 4)
    glow.addUpdateRange(0, n * 2)
    spot.needsUpdate = glow.needsUpdate = true
    geometry.instanceCount = n
    const [x, cy, z, r] = batch.sphere
    geometry.boundingSphere!.set(geometry.boundingSphere!.center.set(x, cy, z), r)
    mesh.visible = true
  }

  register({
    order: ORDER,
    onInit() {
      parts = glintMesh(batch)
      scene.add(parts.mesh)
    },
    onBeforeRender(state) {
      frame(state)
    },
    dispose() {
      if (!parts) return
      parts.mesh.removeFromParent()
      parts.geometry.dispose()
      parts.material.dispose()
      parts = undefined
      floor = undefined
      batch.clear()
    },
  })
}

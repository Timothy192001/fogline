import * as THREE from 'three'
import { CONTACT_STRIDE, FALLEN, FEET, REACH, writeContact } from '../contacts.ts'
import type { BodycamAPI } from '../registry.ts'
import { upright } from '../zombieEntry.ts'

function bind(root: THREE.Object3D) {
  function resolve(profile: typeof FEET | typeof FALLEN) {
    const segments = []
    for (const [from, to, radius] of profile) {
      const a = root.getObjectByName(from), b = root.getObjectByName(to)
      if (a && b) segments.push({ a, b, radius })
    }
    return segments
  }
  const feet = resolve(FEET)
  return { feet, body: [...feet, ...resolve(FALLEN)] }
}

export function registerBodycamModule(api: BodycamAPI) {
  const { scene } = api
  // Three zombies and the partner share a single draw. No additional shadow maps.
  const capacity = 3 * (FEET.length + FALLEN.length) + FEET.length
  const data = new Float32Array(capacity * CONTACT_STRIDE)
  const buffer = new THREE.InstancedInterleavedBuffer(data, CONTACT_STRIDE).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0,  0, 1, 0,  1, 1, 0,  1, 0, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.setAttribute('startRadius', new THREE.InterleavedBufferAttribute(buffer, 4, 0))
  geometry.setAttribute('endPoint', new THREE.InterleavedBufferAttribute(buffer, 3, 4))
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    defines: { REACH },
    vertexShader: /* glsl */ `
      attribute vec4 startRadius;
      attribute vec3 endPoint;
      varying vec3 point, segment;
      void main() {
        vec3 a = startRadius.xyz;
        float radius = startRadius.w;
        vec2 lo = min(a.xz, endPoint.xz) - REACH * radius;
        vec2 hi = max(a.xz, endPoint.xz) + REACH * radius;
        vec2 floorXZ = mix(lo, hi, position.xy);
        point = (vec3(floorXZ.x, 0.0, floorXZ.y) - a) / radius;
        segment = (endPoint - a) / radius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(floorXZ.x, 0.0, floorXZ.y, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 point, segment;
      void main() {
        float t = clamp(dot(point, segment) / max(dot(segment, segment), 0.00001), 0.0, 1.0);
        vec3 d = point - t * segment;
        float r2 = dot(d, d);
        float shade = 0.74 * exp2(-1.15 * r2) * (1.0 - smoothstep(4.0, REACH * REACH, r2));
        gl_FragColor = vec4(0.0, 0.0, 0.0, shade);
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Floor contacts'
  mesh.userData.bodycamNoCollide = true
  mesh.raycast = () => {}
  mesh.frustumCulled = false // vertices are positioned by the shader
  mesh.renderOrder = -1 // beneath transparent flashlight haze
  mesh.visible = false

  const rigs = new WeakMap<THREE.Object3D, ReturnType<typeof bind>>()
  const start = new THREE.Vector3(), end = new THREE.Vector3()
  function add(root: THREE.Object3D, fallen: boolean) {
    if (!root.visible || root.parent !== scene) return
    let rig = rigs.get(root)
    if (!rig) {
      rig = bind(root)
      rigs.set(root, rig)
    }
    for (const { a, b, radius } of fallen ? rig.body : rig.feet) {
      geometry.instanceCount = writeContact(data, geometry.instanceCount,
        a.getWorldPosition(start), b.getWorldPosition(end), radius, mesh.position.y)
    }
  }

  api.register({
    order: 35,
    onInit() { scene.add(mesh) },
    onBeforeRender(state) {
      mesh.position.y = state.player.position.y
      geometry.instanceCount = 0
      const partner = scene.children.find(child => child.name === 'Flashlight partner')
      if (partner) add(partner, false)
      // One still behind a wall on its way in stands on its feet.
      for (const entry of state.zombies) add(entry.root, !upright(entry))
      mesh.visible = geometry.instanceCount > 0
      if (mesh.visible) buffer.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  })
}

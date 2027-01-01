import * as THREE from 'three'

// The playable strip is the untranslated copy. Reuse its exact grid, including
// the low-detail triangulation, so shadows stay flush across a crater rim.
export function createContacts(scene: THREE.Scene, capacity: number) {
  const strip = scene.getObjectsByProperty('name', 'Crater field').find(o => o.parent?.position.x === 0)
  if (!(strip instanceof THREE.Mesh) || !(strip.geometry instanceof THREE.PlaneGeometry)) {
    return { begin() {}, add(_x: number, _z: number) {}, end() {}, dispose() {} }
  }
  const ground = strip.geometry.getAttribute('position')
  const { width, height, widthSegments: cols, heightSegments: rows } = strip.geometry.parameters
  const dx = width / cols, dz = height / rows, radius = 0.55
  const w = Math.min(cols, Math.ceil(2 * radius / dx) + 1)
  const h = Math.min(rows, Math.ceil(2 * radius / dz) + 1)
  const size = (w + 1) * (h + 1)
  const geometry = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(capacity * size * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const offsets = new THREE.BufferAttribute(new Float32Array(capacity * size * 2), 2).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', points)
  geometry.setAttribute('uv', offsets)
  const indices = []
  for (let n = 0; n < capacity; n++) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = n * size + j * (w + 1) + i, b = a + w + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      varying vec2 delta;
      varying float fade;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        delta = uv;
        fade = 1.0 - smoothstep(10.0, 30.0, -eye.z);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 delta;
      varying float fade;
      void main() {
        float r2 = dot(delta, delta);
        float shade = 0.59 * exp2(-2.0 * r2) * (1.0 - smoothstep(0.55, 1.0, r2));
        gl_FragColor = vec4(0.0, 0.0, 0.0, shade * fade);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Field contacts'
  mesh.visible = mesh.frustumCulled = false
  mesh.renderOrder = -1
  mesh.raycast = () => {}
  scene.add(mesh)
  let count = 0
  return {
    begin() { count = 0 },
    add(x: number, z: number) {
      if (count >= capacity) return
      const col = THREE.MathUtils.clamp(Math.floor((x - radius - ground.getX(0)) / dx), 0, cols - w)
      const row = THREE.MathUtils.clamp(Math.floor((z - radius - ground.getZ(0)) / dz), 0, rows - h)
      let k = count++ * size
      for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
        const v = (row + j) * (cols + 1) + col + i
        const px = ground.getX(v), pz = ground.getZ(v)
        points.setXYZ(k, px, ground.getY(v), pz)
        offsets.setXY(k++, (px - x) / radius, (pz - z) / radius)
      }
    },
    end() {
      mesh.visible = count > 0
      geometry.setDrawRange(0, count * w * h * 6)
      if (mesh.visible) points.needsUpdate = offsets.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

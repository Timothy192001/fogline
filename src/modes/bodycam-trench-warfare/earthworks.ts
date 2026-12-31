import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { EXITS, FRONT, LIP, PORTS, SHELTERS, random } from './battlefield.ts'
import { DUCKBOARDS, STEPS, TRENCH, WALKWAY, rampHeight } from './layout.ts'
import type { TrenchMaterials } from './trenchMaterials.ts'

// Static joinery, grouped by material in short sections. Share vertex buffers
// between the two lines. Below the lip there is no view into the next bay.
export function sections(root: THREE.Group, lite: boolean) {
  const parts = new Map<number, Map<THREE.Material, THREE.BufferGeometry[]>>()
  const ranges: { object: THREE.Object3D; x: number; z: number; far: boolean }[] = []
  const geometry = new Set<THREE.BufferGeometry>()
  function place(object: THREE.Object3D, z: number, far = false) {
    for (const x of [0, FRONT]) {
      const group = new THREE.Group()
      group.name = x ? 'Opposing line' : 'Fire trench'
      group.position.x = x
      if (x) group.scale.x = -1
      group.add(x ? object.clone() : object)
      root.add(group)
      ranges.push({ object: group, x, z, far })
    }
  }
  function batch(g: THREE.BufferGeometry, m: THREE.Material, z: number) {
    const centre = -16 * Math.round(-z / 16) - 2
    if (!parts.has(centre)) parts.set(centre, new Map())
    const chunk = parts.get(centre)!
    if (!chunk.has(m)) chunk.set(m, [])
    chunk.get(m)!.push(g)
  }
  function instances(g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], name: string, far = false) {
    geometry.add(g)
    const groups = new Map<number, THREE.Matrix4[]>()
    for (const matrix of list) {
      const z = -16 * Math.round(-matrix.elements[14] / 16) - 2
      if (!groups.has(z)) groups.set(z, [])
      groups.get(z)!.push(matrix)
    }
    const rand = random(454)
    for (const [z, matrices] of groups) {
      const mesh = new THREE.InstancedMesh(g, m, matrices.length)
      const tint = new THREE.Color()
      matrices.forEach((mat, i) => {
        mesh.setMatrixAt(i, mat)
        mesh.setColorAt(i, tint.setScalar(0.65 + rand() * 0.55))
      })
      mesh.name = name
      mesh.castShadow = !far
      mesh.receiveShadow = true
      place(mesh, z, far)
    }
  }
  function finish() {
    for (const [z, chunk] of parts) {
      const group = new THREE.Group()
      for (const [m, list] of chunk) {
        const g = mergeGeometries(list, false)!
        for (const part of list) part.dispose()
        geometry.add(g)
        const mesh = new THREE.Mesh(g, m)
        mesh.name = m.name
        mesh.castShadow = !m.transparent
        mesh.receiveShadow = true
        group.add(mesh)
      }
      place(group, z)
    }
    parts.clear()
  }
  return {
    batch, instances, finish,
    update(p: THREE.Vector3) {
      for (const r of ranges) {
        const d = Math.hypot(r.x - p.x, Math.max(0, Math.abs(r.z - p.z) - 11))
        const near = d < (lite ? 10 : 16)
        r.object.visible = r.far ? !near && d < 58 : near
      }
    },
    dispose() { for (const g of geometry) g.dispose() },
  }
}

export function joinery(section: ReturnType<typeof sections>, M: TrenchMaterials, lite: boolean) {
  const { batch, instances } = section
  const rand = random(719)
  const o = new THREE.Object3D()
  const slats: THREE.Matrix4[] = [], timbers: THREE.Matrix4[] = [], nails: THREE.Matrix4[] = []
  function piece(list: THREE.Matrix4[], x: number, y: number, z: number, w: number, h: number, d: number,
    yaw = 0, pitch = 0, roll = 0) {
    o.position.set(x, y, z)
    o.rotation.set(pitch, yaw, roll, 'YXZ')
    o.scale.set(w, h, d)
    o.updateMatrix()
    list.push(o.matrix.clone())
  }
  for (const r of WALKWAY) {
    if (r.x0 === LIP) continue
    const w = r.x1 - r.x0 + 0.035, d = r.z1 - r.z0 + 0.035
    const z = (r.z0 + r.z1) / 2, x = (r.x0 + r.x1) / 2
    const g = new THREE.PlaneGeometry(w, d, Math.ceil(w * 4), Math.ceil(d * 4)).rotateX(-Math.PI / 2).translate(x, 0, z)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      p.setY(i, TRENCH.mud + 0.023 * Math.sin(p.getX(i) * 8 + p.getZ(i) * 3) + rand() * 0.016)
      uv.setXY(i, p.getX(i) / 1.6, p.getZ(i) / 1.6)
    }
    g.computeVertexNormals()
    batch(g, M.wetMud, z)
    for (let k = 0; k < d / 4; k++) {
      const pz = z + (rand() - 0.5) * (d - 1)
      batch(new THREE.PlaneGeometry(0.8, 1.1 + rand()).rotateX(-Math.PI / 2)
        .translate(x + 0.44, -0.065, pz), M.puddle, z)
    }
  }
  for (const d of DUCKBOARDS) {
    const straight = d.along === 'z', yaw = straight ? 0 : Math.PI / 2
    const length = straight ? d.z1 - d.z0 : d.x1 - d.x0
    const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2
    for (let s = 0.06; s < length - 0.04; s += 0.118) {
      if (rand() < 0.034) continue
      const x = straight ? cx : d.x0 + s, z = straight ? d.z0 + s : cz
      const y = -0.017 - (rand() < 0.08 ? 0.026 : 0)
      piece(slats, x, y, z, 0.58 + rand() * 0.08, 0.032, 0.088 + rand() * 0.019,
        yaw + (rand() - 0.5) * 0.05, rand() * 0.04, (rand() - 0.5) * 0.04)
      if (straight && !lite) for (const dx of [-0.21, 0.21]) piece(nails, x + dx, y + 0.016, z, 0.013, 0.009, 0.013)
    }
    for (const side of [-0.21, 0.21]) {
      piece(timbers, straight ? cx + side : cx, -0.067, straight ? cz : cz + side, 0.072, 0.075, length, yaw)
    }
  }
  for (const r of STEPS) {
    const length = r.z1 - r.z0
    const g = new THREE.BoxGeometry(0.52, 0.5, length).translate(-0.76, 0.16, r.z0 + length / 2)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * length * 0.68)
    batch(g, M.planks, r.z0 + length / 2)
    for (let z = r.z0 + 0.1; z < r.z1; z += 0.195) piece(slats, -0.76, 0.433, z, 0.52, 0.054, 0.186, rand() * 0.018)
  }

  // Timber treads with a narrow toe board and a raised firing position.
  for (const z of PORTS) {
    for (let k = 0; k < 3; k++) {
      const x = -0.4 - k * 0.17, h = 0.34 * (k + 1)
      piece(timbers, x, (h - 0.1) / 2, z, 0.14, h + 0.04, 1.8)
      piece(slats, x, h - 0.016, z, 1.84, 0.052, k === 2 ? 0.44 : 0.18, Math.PI / 2)
    }
    for (const side of [-1, 1]) piece(timbers, -0.66, 0.68, z + side * 0.86, 0.5, 0.67, 0.075)
  }
  for (const z of EXITS) {
    const length = Math.hypot(LIP + 0.95, TRENCH.ground)
    const slope = -Math.atan2(TRENCH.ground, -LIP - 0.95)
    piece(timbers, (LIP - 0.95) / 2, 0.92, z, length + 0.08, 0.12, 2.16, 0, 0, slope)
    for (let k = 0; k < 16; k++) {
      const x = -0.95 + (LIP + 0.95) * (k + 0.5) / 16
      piece(slats, x, rampHeight(x), z, 2.13, 0.059, 0.238, Math.PI / 2, -slope)
      if (k % 2 === 0) piece(timbers, x, rampHeight(x) + 0.045, z, 0.055, 0.055, 1.7, 0, 0, slope)
    }
    piece(slats, LIP - 0.065, 1.978, z, 2.22, 0.05, 0.17, Math.PI / 2)
  }

  // Low splinter-proof roof, paired pit props and diagonal knee braces.
  for (const z of SHELTERS) {
    for (let k = 0; k < 21; k++) piece(slats, 1 + 0.19 * k, 2.035 + rand() * 0.015, z, 2.36, 0.12, 0.193, Math.PI / 2)
    for (const x of [1.02, 2.75, 4.61]) {
      piece(timbers, x, 1.905, z, 0.19, 0.166, 2.15)
      for (const side of [-1, 1]) {
        piece(timbers, x, 0.879, z + side * 0.84, 0.16, 1.92, 0.158)
        piece(timbers, x, 1.64, z + side * 0.62, 0.137, 0.62, 0.12, 0, -side * 0.73)
      }
    }
    // A narrow sleeping shelf along the side with a rolled blanket.
    piece(slats, 3.41, 0.43, z - 0.68, 2.09, 0.1, 0.49)
    for (const x of [2.48, 4.36]) piece(timbers, x, 0.18, z - 0.61, 0.11, 0.51, 0.12)
    batch(new THREE.CylinderGeometry(0.12, 0.118, 0.43, 10).rotateX(Math.PI / 2).translate(4.18, 0.59, z - 0.67), M.blanket, z)
  }
  for (const [x, y, z] of [[-0.73, 0.46, -2.4], [-0.73, 0.7, -2.36], [-0.72, 0.46, -18.2],
    ...SHELTERS.map(z => [4.35, -0.07, z + 0.53])]) {
    batch(new THREE.BoxGeometry(0.41, 0.23, 0.31).translate(x, y + 0.115, z), M.crate, z)
    for (const side of [-1, 1]) piece(nails, x, y + 0.115, z + side * 0.107, 0.42, 0.24, 0.021)
    piece(slats, x, y + 0.218, z, 0.43, 0.036, 0.33)
  }
  piece(nails, 0.92, 1.716, 0.24, 0.29, 0.022, 0.026)
  piece(nails, 0.8, 1.677, 0.24, 0.018, 0.095, 0.019)
  // A wired field telephone line droops between fasteners, climbing above
  // the shelter entrances. The cable and lamp brackets share the steel batch.
  for (const z of PORTS) {
    piece(nails, 0.92, 1.716, z - 4.4, 0.29, 0.022, 0.026)
    piece(nails, 0.8, 1.677, z - 4.4, 0.018, 0.095, 0.019)
    const door = SHELTERS.find(d => d < z + 4 && d > z - 8)
    const point = (t: number) => {
      const pz = z + 2.1 - t
      const lift = door === undefined ? 0 : Math.min(1, Math.max(0, 2.2 - Math.abs(door - pz)))
      return new THREE.Vector3(0.875, 1.61 + lift * 0.41 - 0.115 * Math.abs(Math.sin(t * 2.32)), pz)
    }
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 39 }, (_, j) => point(j * 0.215)))
    batch(new THREE.TubeGeometry(path, 54, 0.009, 4, false), M.tin, z)
    for (let t = 0; t < 8.2; t += 1.355) {
      const p = point(t)
      piece(nails, 0.96, p.y, p.z, 0.214, 0.023, 0.023)
    }
  }
  for (const z of SHELTERS) {
    piece(nails, 2.6, 1.772, z + 0.66, 0.014, 0.204, 0.014)
    const bucket = new THREE.CylinderGeometry(0.134, 0.108, 0.29, 15, 1, true).translate(1.61, 0.08, z + 0.66)
    batch(bucket, M.tin, z)
    batch(new THREE.TorusGeometry(0.134, 0.008, 4, 16).rotateX(Math.PI / 2).translate(1.61, 0.225, z + 0.66), M.tin, z)
    batch(new THREE.TorusGeometry(0.135, 0.005, 4, 14, Math.PI).rotateY(0.55).translate(1.61, 0.218, z + 0.66), M.tin, z)
    // Entrenching tool propped against the jamb.
    const shaft = new THREE.CylinderGeometry(0.016, 0.02, 0.86, 8)
    batch(shaft.rotateZ(-0.18).translate(1.45, 0.606, z - 0.78), M.post, z)
    const blade = new THREE.SphereGeometry(0.134, 10, 7).scale(0.77, 1.17, 0.11)
    batch(blade.rotateY(0.45).translate(1.35, 0.06, z - 0.78), M.tin, z)
    batch(new THREE.TorusGeometry(0.06, 0.013, 5, 12).translate(1.53, 1.073, z - 0.78), M.tin, z)
  }
  // Use a single strip of the plank set per board. An entire tiling set
  // on every tread would miniaturise the grain and repeat the same seams.
  const board = new THREE.BoxGeometry()
  const uv = board.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.29 + uv.getY(i) * 0.085, uv.getX(i) * 0.75)
  instances(board, M.duckboard, slats, 'Duckboards and treads')
  instances(new THREE.BoxGeometry(), M.post, timbers, 'Pit props')
  instances(new THREE.BoxGeometry(), M.tin, nails, 'Straps and hobnails')
}

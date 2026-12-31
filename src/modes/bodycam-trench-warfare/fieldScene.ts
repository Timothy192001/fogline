import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Quads, flameTexture, smokeTexture } from '../../game/fires.ts'
import { groundCells } from './layout.ts'
import { CRATERS, TREES, WIRES, terrain, random, wireGap } from './battlefield.ts'
import type { TrenchMaterials } from './trenchMaterials.ts'

export function buildField(root: THREE.Group, M: TrenchMaterials, lite: boolean, fog: THREE.FogExp2) {
  const rand = random(6741)
  const resources: THREE.BufferGeometry[] = []
  function add(list: THREE.BufferGeometry[], m: THREE.Material, name: string) {
    const g = mergeGeometries(list)!
    for (const part of list) part.dispose()
    resources.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.name = name
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }

  // The cut cells and the tessellated centre share their boundary samples.
  const mud = groundCells(55).map(r => {
    const w = r.x1 - r.x0, d = r.z1 - r.z0
    const step = r.x0 < -4 && r.x1 > -32 ? (lite ? 0.55 : 0.32) : 5
    const stride = d > 40 ? 2.5 : step
    const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / step), Math.ceil(d / stride)).rotateX(-Math.PI / 2)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + r.x0 + w / 2, z = p.getZ(i) + r.z0 + d / 2
      // Smash the distant skyline into low, broken ridges beyond play.
      const edge = Math.max(0, x - 6, -42 - x, z - 7, -107 - z)
      const ridge = Math.min(1, edge / 17) * (2.3 + 1.4 * Math.sin(z * 0.16 + x * 0.31) + Math.sin(x * 0.2 - z * 0.45))
      p.setXYZ(i, x, terrain(x, z) + ridge, z)
      uv.setXY(i, x / 2.4, z / 2.4)
    }
    g.computeVertexNormals()
    return g
  })
  const ground = add(mud, M.mud, 'Churned earth')
  const pools = add(CRATERS.map(h => new THREE.PlaneGeometry(h.r * 1.63, h.r * h.stretch * 1.63)
    .rotateX(-Math.PI / 2).translate(h.x, terrain(h.x, h.z) + 0.29 * h.depth, h.z)), M.puddle, 'Flooded shell holes')

  const up = new THREE.Vector3(0, 1, 0), o = new THREE.Object3D()
  const wood: THREE.Matrix4[] = [], splinters: THREE.Matrix4[] = []
  function limb(a: THREE.Vector3, b: THREE.Vector3, radius: number, detail = false) {
    o.position.lerpVectors(a, b, 0.5)
    o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    o.scale.set(radius, a.distanceTo(b), radius)
    o.updateMatrix()
    ;(detail ? splinters : wood).push(o.matrix.clone())
  }
  // Broken crowns, shards of sapwood and radial roots on the exposed bank.
  for (const tree of TREES) {
    const { x, z, height, radius } = tree
    const base = new THREE.Vector3(x, terrain(x, z) - 0.15, z)
    const mid = base.clone().add(new THREE.Vector3(rand() - 0.5, height * 0.56, rand() - 0.5))
    const tip = mid.clone().add(new THREE.Vector3(rand() - 0.5, height * 0.44, rand() - 0.5))
    limb(base, mid, radius * 1.2)
    limb(mid, tip, radius * 0.72)
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4 + rand()
      const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
      const start = mid.clone().lerp(tip, rand() * 0.95)
      const joint = start.clone().addScaledVector(dir, 0.2 + rand() * height * 0.18)
      joint.y += rand() * 0.85
      limb(start, joint, radius * 0.36)
      if (i % 2) {
        const end = joint.clone().addScaledVector(dir, rand() * 0.6)
        end.y += rand() * 1.2
        limb(joint, end, radius * 0.18)
      }
      if (!lite) {
        limb(base.clone().addScaledVector(up, 0.53), base.clone().addScaledVector(dir, 0.62), radius * 0.53, true)
        limb(tip.clone().addScaledVector(dir, radius * 0.32), tip.clone().addScaledVector(up, rand() * 0.78), radius * 0.11, true)
      }
    }
  }
  const wire: number[] = []
  for (const x of WIRES) {
    // Sample once for all strands so that they actually meet each picket.
    let last: THREE.Vector3 | undefined
    for (let z = -109; z < 10; z += 0.32) {
      if (wireGap(x, z)) { last = undefined; continue }
      const p = new THREE.Vector3(x + Math.sin(z * 2) * 0.08, terrain(x, z), z)
      if (last) {
        for (const y of [0.32, 0.67, 0.94]) {
          const sag = (t: number) => y - 0.12 * Math.abs(Math.sin(t * 1.4)) + 0.042 * Math.sin(t * 4 + y)
          const h = p.y + sag(z)
          wire.push(last.x, last.y + sag(last.z), last.z, p.x, h, z)
          if (!lite || y > 0.9) {
            for (const side of [1, -1]) wire.push(p.x - 0.032, h - 0.055, z - side * 0.045, p.x + 0.032, h + 0.055, z + side * 0.045)
          }
        }
      }
      if (!last || Math.sin(z * 1.4) ** 2 < 0.055 || wireGap(x, z + 0.32)) {
        const end = p.clone().add(new THREE.Vector3(rand() * 0.38 - 0.19, 0.97 + rand() * 0.4, rand() * 0.24))
        limb(p.clone().addScaledVector(up, -0.2), end, 0.065)
      }
      last = p
    }
  }
  const strands = new THREE.BufferGeometry()
  strands.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3))
  resources.push(strands)
  const lines = new THREE.LineSegments(strands, M.wire)
  lines.name = 'Barbed wire'
  lines.raycast = () => {}
  root.add(lines)
  function scatter(list: THREE.Matrix4[], g: THREE.BufferGeometry, m: THREE.Material, name: string) {
    resources.push(g)
    const mesh = new THREE.InstancedMesh(g, m, list.length)
    list.forEach((mat, i) => mesh.setMatrixAt(i, mat))
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  scatter(wood, new THREE.CylinderGeometry(0.55, 1, 1, lite ? 5 : 7), M.post, 'Shattered orchard and wire stakes')
  if (splinters.length) scatter(splinters, new THREE.CylinderGeometry(0.05, 1, 1, 4), M.crate, 'Splintered wood')
  const rubble: THREE.Matrix4[] = []
  for (const h of CRATERS) {
    for (let i = 0; i < (lite ? 13 : 45); i++) {
      const a = rand() * 6.28, r = h.r * (0.83 + rand() * 0.55)
      const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r * h.stretch
      const size = 0.055 + rand() ** 2 * 0.23
      o.position.set(x, terrain(x, z) - 0.033, z)
      o.scale.set(size, size * 0.73, size * 1.4)
      o.rotation.set(rand(), a, rand())
      o.updateMatrix()
      rubble.push(o.matrix.clone())
    }
  }
  const debris = scatter(rubble, new THREE.IcosahedronGeometry(), M.bank, 'Thrown sod')
  debris.castShadow = false

  // Shared WW1 billboard shaders. Smoke shears downwind as it rises and
  // catches the glow of the guns while the cooler ground mist stays low.
  const fires = CRATERS.filter((_, i) => i % 5 === 0)
  const count = lite ? 6 : 12
  const smokeMap = smokeTexture(), fireMap = flameTexture()
  const smoke = new Quads(fires.length * count, smokeMap, false)
  const flames = new Quads(fires.length * 5, fireMap, true)
  flames.mat.uniforms.uTime = { value: 0 }
  for (const q of [smoke, flames]) {
    q.mat.uniforms.fogColor.value.copy(fog.color)
    q.mat.uniforms.fogDensity.value = fog.density
    q.mesh.raycast = () => {}
    resources.push(q.mesh.geometry)
    root.add(q.mesh)
  }
  const matrix = new THREE.Matrix4()
  return {
    update(time: number, flash: number, eye: THREE.Vector3) {
      // The continuous earth lip hides the horizontal field mesh below
      // chest level. Keep the taller wire, trees and smoke on the skyline.
      const above = eye.y > 1.68
      ground.visible = pools.visible = debris.visible = above
      flames.mat.uniforms.uTime.value = time
      let s = 0, f = 0
      for (const h of fires) {
        const x = h.x + h.r, z = h.z, y = terrain(x, z)
        if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > 48 ** 2) continue
        for (let i = 0; i < count; i++) {
          const t = (time / 10 + i / count) % 1
          const size = 1.4 + t * 6
          const heat = 0.18 * (1 - t) ** 8
          const light = 0.012 + 0.05 * t + flash * 0.19
          matrix.makeScale(size, size, 1).setPosition(x + Math.sin(i + time) * t, y + t * 6, z - 6 * t * t)
          smoke.mesh.setMatrixAt(s, matrix)
          smoke.spin.setX(s, i * 4.3 - 0.25 * time)
          smoke.col.setXYZW(s++, light + heat, light + heat * 0.4, light + heat * 0.13, 0.82 * (1 - t))
        }
        for (let i = 0; i < 5; i++) {
          const k = 0.75 + 0.24 * Math.sin(9 * time + z + i * 4) + 0.17 * Math.sin(i + time * 17)
          matrix.makeScale(0.44 * k, k * 1.32, 1).setPosition(x + 0.09 * Math.sin(i * 4), y + 0.3 * k, z + i * 0.14)
          flames.mesh.setMatrixAt(f, matrix)
          flames.spin.setX(f, 0.24 * Math.sin(i + time * 5))
          flames.col.setXYZW(f++, k, 0.32, 0.061, 0.74)
        }
      }
      smoke.mesh.count = s
      flames.mesh.count = f
      for (const q of [smoke, flames]) q.mesh.instanceMatrix.needsUpdate = q.col.needsUpdate = q.spin.needsUpdate = true
    },
    dispose() {
      for (const g of resources) g.dispose()
      smoke.mat.dispose()
      flames.mat.dispose()
      smokeMap.dispose()
      fireMap.dispose()
    },
  }
}

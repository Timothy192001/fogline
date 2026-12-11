// The supply dump's model (plan Step 63): crates, sacks and a tin box under a sagging tarp against the support
// trench's back wall. One merged mesh with vertex colours (1 draw call), shown only in Last Stand.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DUMP } from './rules/dump.ts'
import { NET } from './rules/trenchnet.ts'

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed()
  g.rotateY(ry); g.translate(x, y + h / 2, z)
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const k = 0.85 + ((i * 7919) % 13) / 60; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

export function buildDump(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const wood = 0x6b5638, dark = 0x4a3c27, sack = 0x6d6248, tin = 0x3f4640, tarp = 0x3b3d2c
  // crates (back row on the wall side, +z), two high on the left
  parts.push(box(0.8, 0.55, 0.55, -0.9, 0, 0.12, wood, 0.04))
  parts.push(box(0.75, 0.5, 0.5, -0.88, 0.55, 0.14, dark, -0.06))
  parts.push(box(0.7, 0.6, 0.55, 0, 0, 0.12, wood, -0.03))
  parts.push(box(0.5, 0.3, 0.35, 0.05, 0.6, 0.15, tin, 0.2))
  // sacks: squashed lumps in a heap on the right
  for (const [x, y, z, r] of [[0.75, 0, 0.1, 0.3], [1.15, 0, 0.12, -0.2], [0.95, 0.24, 0.12, 0.1], [0.6, 0, -0.22, 0.5]] as number[][]) {
    const g = new THREE.SphereGeometry(0.22, 7, 4).toNonIndexed(); g.scale(1.25, 0.6, 0.85); g.rotateY(r); g.translate(x, y + 0.13, z)
    const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(sack)
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(g)
  }
  // the tarp: a thin sloped sheet from the wall top over the pile, on two poles
  const t = box(2.7, 0.02, 1.05, 0.1, 0, 0, tarp); t.rotateX(-0.32); t.translate(0, 1.42, 0.02); parts.push(t)
  parts.push(box(0.05, 1.3, 0.05, -1.2, 0, -0.42, dark), box(0.05, 1.3, 0.05, 1.35, 0, -0.42, dark))
  // a board with a painted number (just a pale strip)
  parts.push(box(0.6, 0.16, 0.03, -0.1, 0.92, 0.42, 0x9a8f70))
  const g = mergeGeometries(parts)!
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  mesh.position.set(DUMP.at[0], NET.floor, DUMP.at[1])
  mesh.rotation.y = DUMP.yaw
  mesh.castShadow = false; mesh.receiveShadow = true
  mesh.name = 'supply-dump'
  mesh.visible = false
  return mesh
}

// Genre C2: Ridgeway's placeholder blockout in three.js. One merged, vertex-coloured mesh per block (9 draw calls,
// plus their shadows), and collision boxes for walls, fences and closed buildings. Replaced block by block when
// the CC0 city kits are packed (tools/incoming/, rule R10). Data: ridgeway.ts.
import * as THREE from 'three'
import { makeWet } from './wet.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Box } from '../../engine/collide.ts'
import type { Tracker } from '../../genre/track.ts'
import { BLOCKS, blockParts, type Part } from './ridgeway.ts'

function partGeometry(p: Part): THREE.BufferGeometry {
  const w = p.x1 - p.x0, d = p.z1 - p.z0
  const roof = p.kind === 'roof', h = roof ? 0.25 : p.h
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate((p.x0 + p.x1) / 2, roof ? p.h - h / 2 : h / 2, (p.z0 + p.z1) / 2)
  const c = new THREE.Color(p.color)
  const n = g.attributes.position.count, cols = new Float32Array(n * 3)
  const pos = g.attributes.position
  for (let i = 0; i < n; i++) {
    // a little darker toward the ground, so the blocks read at night
    const k = p.kind === 'pad' ? 1 : 0.75 + 0.25 * Math.min(1, pos.getY(i) / 4)
    cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  return g
}

/** Build the blockout under `root`; returns the collision boxes for the Walkable. */
/** `skip`: parts drawn elsewhere (the yard fence is the wall pieces of siege.ts, drawn by swarmui.ts). */
export function buildBlockout(t: Tracker, root: THREE.Object3D, skip?: (p: Part) => boolean): Box[] {
  const mat = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }))
  const boxes: Box[] = []
  for (const b of BLOCKS) {
    const parts = blockParts(b).filter((p) => !skip?.(p))
    const geos = parts.map(partGeometry)
    const merged = t.track(mergeGeometries(geos)!)
    for (const g of geos) g.dispose()
    const mesh = new THREE.Mesh(merged, mat)
    mesh.name = `block-${b.id}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
    for (const p of parts) if (p.kind === 'solid' || p.kind === 'wall' || p.kind === 'fence') boxes.push({ minX: p.x0, maxX: p.x1, minZ: p.z0, maxZ: p.z1, top: p.h })
  }
  // roads: one dark strip mesh under everything (the ground plane is the pavement colour)
  const road = t.track(new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 1 }))
  makeWet(road, 'town') // step 4: damp patches
  const strips: THREE.BufferGeometry[] = []
  for (const at of [-25, 25]) {
    const a = new THREE.PlaneGeometry(10, 160); a.rotateX(-Math.PI / 2); a.translate(at, 0.01, 0); strips.push(a)
    const c = new THREE.PlaneGeometry(160, 10); c.rotateX(-Math.PI / 2); c.translate(0, 0.012, at); strips.push(c)
  }
  const rg = t.track(mergeGeometries(strips)!)
  for (const g of strips) g.dispose()
  const rm = new THREE.Mesh(rg, road)
  rm.receiveShadow = true
  rm.name = 'roads'
  root.add(rm)
  return boxes
}

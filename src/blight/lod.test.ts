import assert from 'node:assert/strict'
import * as THREE from 'three'
import { pickLevel, PropLod, LOD_FADE } from './lod.ts'
import { mergeStatic } from './merge.ts'

// distances with hysteresis: [lod, far, impostor]
const L = [14, 40, 60]
assert.equal(pickLevel(5, 0, L), 0)
assert.equal(pickLevel(14.5, 0, L), 0) // inside the band: stay
assert.equal(pickLevel(16, 0, L), 1)
assert.equal(pickLevel(13.5, 1, L), 1) // coming back: stay until below 14 * (1 - band)
assert.equal(pickLevel(12.5, 1, L), 0)
assert.equal(pickLevel(70, 0, L), 3)
assert.equal(pickLevel(45, 3, L), 2)

// prop cross-fade: both levels show during the fade, one after; with dither off it switches at once
const mk = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
const levels = [mk(), mk(), mk()]
const p = new PropLod(levels, true)
p.update(0.016, 20, L)
assert.equal(p.level, 1)
assert.ok(levels[0].visible && levels[1].visible, 'both visible while fading')
assert.equal((levels[1].material as THREE.Material).userData.bfDither.value.x, 1)
assert.equal((levels[0].material as THREE.Material).userData.bfDither.value.x, -1)
for (let i = 0; i < 40; i++) p.update(LOD_FADE.seconds / 20, 20, L)
assert.ok(!levels[0].visible && levels[1].visible, 'fade done')
assert.equal((levels[1].material as THREE.Material).userData.bfDither.value.x, 0)
const q = new PropLod([mk(), mk()], false)
q.update(0.016, 50, L)
assert.equal(q.level, 1) // only two levels: never past the last
assert.ok(!q.object.children[0].visible && q.object.children[1].visible)

// merging: 4 boxes with one material and 1 with another -> 2 meshes; a sprite stays
const g = new THREE.Group()
const a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial()
for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(), a); m.position.x = i * 2; g.add(m) }
g.add(new THREE.Mesh(new THREE.BoxGeometry(), b))
g.add(new THREE.Sprite())
const r = mergeStatic(g)
assert.deepEqual([r.before, r.after, r.merged], [5, 2, 4])
assert.equal(g.children.length, 3)
const big = g.children.find((c) => c.name.startsWith('merged')) as THREE.Mesh
big.geometry.computeBoundingBox()
assert.ok(Math.abs(big.geometry.boundingBox!.max.x - 6.5) < 1e-6, 'positions baked in')
console.log('lod tests passed')
// impostor view choice: the view baked with the figure turned by k steps is the one seen when the camera sits
// k steps round from the figure's facing (figure facing +z, camera at +z: view 0; camera at +x: a quarter turn)
import { viewIndex } from './impostor.ts'
assert.equal(viewIndex(0, 0, 1), 0)
assert.equal(viewIndex(0, 0, -1), 4)
assert.equal(viewIndex(Math.PI / 2, 0, 1), 2)
assert.equal(viewIndex(0, 1, 0) % 8, 6) // camera at +x: angle -90 deg -> view 6 of 8
console.log('impostor view tests passed')

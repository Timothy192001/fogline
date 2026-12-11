import assert from 'node:assert/strict'
import * as THREE from 'three'
import { bytesPerPixel, textureBytes, textureSetBytes, targetBytes, Tracker } from './memory.ts'

// RGBA8 1024 with mips: 4 MB x 4/3
assert.equal(textureBytes(1024, 1024, bytesPerPixel(THREE.RGBAFormat)), Math.round(1024 * 1024 * 4 * 4 / 3))
// RG half float
assert.equal(bytesPerPixel(THREE.RGFormat, THREE.HalfFloatType), 4)
// ETC1S-like compressed RGB: 0.5 B/px, BC7-like 1 B/px: 8x / 4x less than RGBA8
assert.equal(bytesPerPixel(THREE.RGB_ETC1_Format, THREE.UnsignedByteType, true), 0.5)
assert.equal(bytesPerPixel(THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, true), 1)
// no mips
assert.equal(textureBytes(256, 256, 4, false), 262144)
// render target with depth
assert.equal(targetBytes(100, 100, 4, true), 80000)

// tracker counts geometry bytes and frees
const t = new Tracker()
const g = new THREE.BoxGeometry(1, 1, 1)
const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial())
const parent = new THREE.Object3D()
t.add(parent, mesh)
const e = t.estimate()
assert.ok(e.geometry > 0)
assert.equal(e.counts.geometries, 1)
assert.equal(e.counts.materials, 1)
let disposed = false
g.addEventListener('dispose', () => { disposed = true })
t.dispose()
assert.ok(disposed)
assert.equal(parent.children.length, 0)
assert.equal(t.estimate().counts.geometries, 0)
// Step 24: phone Medium (3 sets at 1024, UASTC normals) uses at least 3x less GPU memory compressed
const raw = 3 * textureSetBytes(1024, false), packed = 3 * textureSetBytes(1024, true, true)
assert.ok(raw / packed >= 3, `compressed saves ${(raw / packed).toFixed(1)}x`)
console.log(`  medium texture sets: ${(raw / 1e6).toFixed(1)} MB raw vs ${(packed / 1e6).toFixed(1)} MB compressed (${(raw / packed).toFixed(1)}x)`)
// clones share one upload: counted once
const t2 = new Tracker()
const tex = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64)
t2.track(tex); t2.track(tex.clone())
assert.equal(t2.estimate().textures, textureBytes(64, 64, 4, false))
t2.release(tex)
assert.equal(t2.estimate().counts.textures, 1)
console.log('memory tests passed')

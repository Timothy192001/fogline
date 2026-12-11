import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ShAccum, shIrradiance, sampleGrid, gridSize, faceDir, PROBES, type ProbeData } from './probes.ts'
const near = (a: number, b: number, e: number, m: string) => assert.ok(Math.abs(a - b) < e, `${m}: ${a} vs ${b}`)
// uniform white surroundings -> irradiance pi in every direction (three's convention)
const size = 16
const white = new ShAccum()
for (let f = 0; f < 6; f++) white.addFace(f, size, (_i, o) => { o[0] = o[1] = o[2] = 1 })
const w = white.result()
for (const n of [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)]) near(shIrradiance(w, n)[0], Math.PI, 0.02, 'uniform')
// light only from above: up-facing gets more than down-facing, sideways in between
const sky = new ShAccum(), d = new THREE.Vector3()
for (let f = 0; f < 6; f++) sky.addFace(f, size, (i, o) => { faceDir(f, i, size, d); const v = d.normalize().y > 0 ? 1 : 0; o[0] = o[1] = o[2] = v })
const s = sky.result()
const up = shIrradiance(s, new THREE.Vector3(0, 1, 0))[0], down = shIrradiance(s, new THREE.Vector3(0, -1, 0))[0], side = shIrradiance(s, new THREE.Vector3(1, 0, 0))[0]
assert.ok(up > side && side > down, `up ${up} side ${side} down ${down}`)
near(up, Math.PI, 0.5, 'upper hemisphere seen from up') // exact is pi; L1 alone is close
// a warm source on +x tints the +x side
const warm = new ShAccum()
for (let f = 0; f < 6; f++) warm.addFace(f, size, (_i, o) => { o[0] = f === 0 ? 3 : 0.2; o[1] = 0.2; o[2] = 0.2 })
assert.ok(shIrradiance(warm.result(), new THREE.Vector3(1, 0, 0))[0] > shIrradiance(warm.result(), new THREE.Vector3(-1, 0, 0))[0] * 2, 'face 0 is +x')
// grid sampling is bilinear and clamps outside
const [nx, nz] = gridSize()
assert.equal(nx, (PROBES.max[0] - PROBES.min[0]) / PROBES.step + 1)
const g: ProbeData = { version: 1, nx: 2, nz: 2, min: [0, 0], step: 2, sh: [...Array(12).fill(0), ...Array(12).fill(1), ...Array(12).fill(2), ...Array(12).fill(3)] }
near(sampleGrid(g, 1, 1)[0], 1.5, 1e-9, 'centre')
near(sampleGrid(g, 2, 0)[5], 1, 1e-9, 'corner')
near(sampleGrid(g, -5, 9)[0], 2, 1e-9, 'clamped')
void nz
console.log('probe tests passed')

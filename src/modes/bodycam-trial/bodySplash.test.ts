import assert from 'node:assert/strict'
import { DataTexture, Group, Mesh, Scene, Texture, Vector3 } from 'three'
import { decayNoise } from './asylum.ts'
import { asylumMaterials } from './asylumMaterials.ts'
import { bodySplash } from './foley.ts'
import { splashVolume } from './modules/foley.ts'

// Sample the real floor without a mirror pass, as on Low.
const scene = new Scene(), hall = new Group(), map = new Texture()
const noise = new DataTexture(decayNoise(), 256, 256)
const materials = asylumMaterials({ plaster: map, plasterNormal: map, timber: map, timberNormal: map }, noise)
const floor = new Mesh(undefined, materials.floor)
hall.name = 'Asylum corridor'
floor.name = 'Asylum floor'
hall.add(floor)
scene.add(hall)

const root = new Vector3(0, 0, -4), hip = new Vector3(0.5, 0.11, -5), chest = new Vector3(-0.5, 0.13, -5)
assert.equal(splashVolume(scene, root, hip, chest), 0, 'dry hip touches first')
hip.y += 0.1
const wet = splashVolume(scene, root, hip, chest)
assert.ok(wet > 0 && wet < 1, 'wet chest touches first, away from the dry root')
const edge = splashVolume(scene, root, undefined, new Vector3(0, 0.12, -5))
assert.ok(edge > 0 && edge < wet)
assert.equal(splashVolume(scene, root, undefined, chest.clone().setY(0.3)), 0, 'suspended body')
assert.equal(splashVolume(scene, root), 0, 'unrigged timeout')
floor.visible = false
assert.equal(splashVolume(scene, root, hip, chest), 0)
floor.visible = true
hall.removeFromParent()
assert.equal(splashVolume(scene, root, hip, chest), 0)

for (const rate of [44100, 48000, 96000]) {
  for (const seed of [31, 48, 65]) {
    const d = bodySplash(rate, seed)
    const energy = (start: number, end: number) =>
      d.subarray(start * rate, end * rate).reduce((sum, v) => sum + v * v, 0)
    const rush = energy(0, 0.1), drops = energy(0.15, 0.25), tail = energy(0.32, 0.42)
    assert.ok(d[0] === 0)
    assert.ok(rush > drops && drops > tail && tail > 0)
  }
}

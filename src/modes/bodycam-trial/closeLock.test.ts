import assert from 'node:assert/strict'
import { fitFov } from '../../engine/orient.ts'
import { barrelNdc, CHEST_CAMERA } from './cameraMotion.ts'
import { closeness } from './closeLock.ts'
import { recognitionBox, type View } from './hud.ts'
import { ZOMBIE } from './zombieBrain.ts'

// At arm's length the lock closes on the head and shoulders. Through the real
// lens, all four edges and the label stay in shot however it leans or looms.
const chestView = (width: number, height: number): View => {
  const focalY = 1 / Math.tan(fitFov(CHEST_CAMERA.fov, width / height) * Math.PI / 360)
  return { width, height, near: 0.035, far: 100, focalX: focalY * height / width, focalY, warp: barrelNdc }
}
for (const v of [chestView(1280, 720), chestView(844, 390), chestView(390, 844)]) {
  for (const z of [-0.5, -0.6, -ZOMBIE.hold]) for (const lean of [0, 0.1, 0.2]) {
    for (const x of [-0.12, 0, 0.12]) {
      for (const rise of [-0.15, 0, 0.1]) {
        const { box } = recognitionBox(v, { x: x * 1.5, y: 0.2 + rise, z: z + lean },
          { x, y: -0.1 + rise, z }, { x: 0, y: -1.46, z: z - 0.12 }, 1)!
        assert.ok(box.left >= 8 && box.top >= 22 && box.left + box.width <= v.width - 8 &&
          box.top + box.height <= v.height - 8, `${v.width}: ${JSON.stringify(box)}`)
        assert.ok(box.width >= 40 && box.height >= 60, `${v.width}: ${JSON.stringify(box)}`)
      }
    }
  }
  // Out in the hall it is still the whole body, to the pixel.
  assert.equal(closeness(v, 1.5, 1), 0)
  // A zombie holds on from 0.72 m, and is closed on before it gets there.
  assert.equal(closeness(v, ZOMBIE.hold, 1), 1)
  // It closes as one movement. No edge may jump between two nearby depths.
  const at = (z: number) => recognitionBox(v, { x: 0, y: 0.2, z: -z + 0.05 }, { x: 0, y: -0.1, z: -z }, { x: 0, y: -1.46, z: -z }, 1)!.box
  for (let z = 0.45, last = at(z); z < 1.6; z += 0.002) {
    const next = at(z)
    for (const key of ['left', 'top', 'width', 'height'] as const) {
      assert.ok(Math.abs(next[key] - last[key]) < 0.012 * v.height, `${v.width}: ${key} jumps at ${z}`)
    }
    last = next
  }
}
// Half out of the side of the picture, it still closes on what is left.
{
  const { box, seeHead } = recognitionBox({ width: 844, height: 390, near: 0.04, far: 80, focalX: 390 / 844, focalY: 1 }, { x: 1.4, y: 0.1, z: -0.5 },
    { x: 1.07, y: -0.1, z: -0.5 }, { x: 1.2, y: -1.46, z: -0.5 }, 1)!
  assert.ok(!seeHead && box.left > 700 && box.width > 40 && box.left + box.width <= 844 - 8)
}

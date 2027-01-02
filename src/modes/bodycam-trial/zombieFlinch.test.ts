import assert from 'node:assert/strict'
import { flinchYaw } from './zombieFlinch.ts'

// Rotate a pair of shoulders about a leaning spine. The struck shoulder
// should travel farther along the shot than its opposite at every bearing.
for (let i = 0; i < 16; i++) {
  const angle = i * Math.PI / 8
  const way = { x: Math.sin(angle), z: -Math.cos(angle) }
  const pivot = { x: 0.51, z: -6.2 }
  const hit = (across: number, depth: number) => ({
    x: pivot.x - across * way.z + depth * way.x,
    z: pivot.z + across * way.x + depth * way.z,
  })
  const twist = (across: number, depth = -0.12) => flinchYaw(pivot, hit(across, depth), way)
  assert.ok(Math.abs(twist(0)) < 1e-12)
  for (const side of [-1, 1]) {
    const spin = twist(side * 0.08)
    assert.ok(Math.abs(spin + twist(-side * 0.08)) < 1e-12)
    assert.ok(Math.abs(spin - twist(side * 0.08, 0.05)) < 1e-12)
    assert.ok(Math.abs(spin) < 0.65 && Math.abs(twist(side * 0.4)) === 0.65)
    const { x, z } = hit(side * 0.08, 0)
    const steep = flinchYaw(pivot, { x, z }, { x: way.x / 2, z: way.z / 2 })
    assert.ok(Math.abs(steep - spin / 2) < 1e-12)
    // World Y rotation of the vector from the opposite to struck shoulder.
    const c = Math.cos(spin), s = Math.sin(spin)
    const dx = x - pivot.x, dz = z - pivot.z
    assert.ok((c * dx + s * dz) * way.x + (c * dz - s * dx) * way.z > 0)
  }
}

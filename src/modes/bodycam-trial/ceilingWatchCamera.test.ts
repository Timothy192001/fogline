import assert from 'node:assert/strict'
import { HALL, RIBS, buildAsylum, type Sheet, type Vec } from './asylum.ts'
import { CEILING_LAMPS, lampSheet } from './ceilingLamps.ts'
import { MOUNT, enamel, watchSheets } from './ceilingWatchCamera.ts'
import { followWard } from './wardWarningLamp.ts'

const { housing, lens } = watchSheets()
const near = (a: number, b: number) => Math.abs(a - b) < 1e-8
function vertices(sheet: Sheet) {
  const result = []
  for (let i = 0; i < sheet.position.length; i += 3) {
    const [x, y, z] = sheet.position.slice(i, i + 3)
    const [nx, ny, nz] = sheet.normal.slice(i, i + 3)
    result.push({ x, y, z, nx, ny, nz, tint: sheet.color[i] })
  }
  return result
}
const shell = vertices(housing), glass = vertices(lens)
const fixture = [...shell, ...glass]

// Compare the plate to the actual flat underside, excluding the bevels.
{
  assert.equal(MOUNT.z, -2.35)
  assert.ok(RIBS.includes(MOUNT.z))
  const beam = vertices(buildAsylum().get('wood')!).filter(p =>
    p.ny === -1 && p.y > 3.25 && Math.abs(p.z - MOUNT.z) < 0.1 && Math.abs(p.x) > 2.1)
  assert.equal(beam.length, 4)
  const top = Math.max(...fixture.map(p => p.y))
  assert.ok(beam.every(p => near(p.y, top)))
  const plate = shell.filter(p => near(p.y, top))
  assert.equal(plate.length, 4)
  for (const axis of ['x', 'z'] as const) {
    const span = beam.map(p => p[axis])
    for (const point of plate) {
      assert.ok(point[axis] > Math.min(...span) && point[axis] < Math.max(...span))
    }
  }
  const low = Math.min(...fixture.map(p => p.y))
  assert.ok(low > 2.85 && top - low < 0.35)
}

// Recover the optical axis from the rendered glass and trace it back to
// the entrance lane. Measure the reveal along that same tilted normal.
{
  const { nx, ny, nz } = glass.reduce((a, b) => a.nz > b.nz ? a : b)
  assert.ok(ny < -0.3 && ny > -0.5 && nz > 0.85)
  const face = glass.filter(p => near(p.nz, nz))
  assert.equal(face.length, 4)
  const mean = (axis: 'x' | 'y' | 'z') => face.reduce((sum, p) => sum + p[axis], 0) / face.length
  const t = (1.46 - mean('y')) / ny
  assert.ok(Math.abs(mean('x') + nx * t) < 0.1)
  assert.ok(mean('z') + nz * t > 0 && mean('z') + nz * t < HALL.near)
  const project = (p: typeof glass[number]) => nx * p.x + ny * p.y + nz * p.z
  const rim = shell.filter(p => p.tint === 1 && near(p.nz, nz))
  const depth = Math.max(...rim.map(project)) - project(face[0])
  assert.ok(depth > 0.012 && depth < 0.024)
  assert.ok(rim.every(p => near(project(p), project(face[0]) + depth)))
}

// A sphere containing every shade and flex vertex about its hook covers
// every permitted rotation, including simultaneous swing on both axes.
{
  function radius(positions: number[], centre: Vec) {
    let r = 0
    for (let i = 0; i < positions.length; i += 3) {
      r = Math.max(r, Math.hypot(positions[i] - centre[0], positions[i + 1] - centre[1], positions[i + 2] - centre[2]))
    }
    return r
  }
  const reach = radius([...housing.position, ...lens.position], [MOUNT.x, MOUNT.y, MOUNT.z])
  for (const { x, z, drop, lean } of CEILING_LAMPS) {
    const distance = Math.hypot(x - MOUNT.x, HALL.height - MOUNT.y, z - MOUNT.z)
    const swing = radius(lampSheet(drop, lean).position, [0, 0, 0])
    assert.ok(distance - swing - reach > 0.5, `lamp at ${z} could strike the camera`)
  }
}

// Flakes stay put on a hall reload, with most of the enamel still intact.
{
  const tile = enamel(128)
  assert.deepEqual(tile, enamel(128))
  const chips = tile.filter((v, i) => i % 4 === 0 && v < 100).length
  assert.ok(chips > 20 && chips < 128 * 128 * 0.2)
}

// Exercise the same hall binding as the module, including a direct swap
// between two identically named halls, a fallback and a repeated dispose.
{
  const hall = () => ({ name: 'Asylum corridor', cameras: 0 })
  const a = hall(), b = hall(), fallback = { name: 'Trial corridor', cameras: 0 }
  let mounted = 0
  const sync = followWard<ReturnType<typeof hall>>(root => {
    assert.equal(a.cameras + b.cameras + fallback.cameras, 0)
    mounted++
    root.cameras++
    return () => { assert.equal(--root.cameras, 0) }
  })
  sync([fallback])
  sync([fallback, a])
  sync([a])
  assert.equal(a.cameras, 1)
  sync([b])
  assert.equal(a.cameras, 0)
  assert.equal(b.cameras, 1)
  sync([fallback])
  assert.equal(b.cameras, 0)
  sync([a])
  sync([])
  sync([])
  assert.equal(a.cameras + b.cameras + fallback.cameras, 0)
  assert.equal(mounted, 3)
}

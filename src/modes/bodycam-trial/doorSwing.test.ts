import assert from 'node:assert/strict'
import { FOOTPRINT, buildAsylum, type Surface } from './asylum.ts'
import { DoorEar, HINGE, Leaf, OPEN_DOORS, cutLeaf, hingeCreak, leafRun, local, onLeaf, yaw, type DoorNoise } from './doorSwing.ts'
import { WARD } from './wardWarningLamp.ts'

const [right, left, side] = OPEN_DOORS
assert.equal(OPEN_DOORS.length, 3)

// Every open leaf comes cleanly out of the hall the asylum really builds:
// nothing torn, nothing of the leaf left behind, and nothing else taken.
const sheets = buildAsylum()
for (const door of OPEN_DOORS) {
  for (const surface of ['wood', 'iron', 'glass'] as Surface[]) {
    const { position, index } = sheets.get(surface)!
    const found = leafRun(position, door)
    assert.equal(!found, surface === 'glass' && door === side, `${surface} for the door at ${door.x}, ${door.z}`)
    if (!found) continue // that one is solid timber
    const run = found, cut = cutLeaf(index, run)!
    assert.ok(cut.leaf.length)
    assert.equal(cut.leaf.length + cut.hall.length, index.length)
    assert.equal(new Set(cut.leaf).size, run.to - run.from)
    if (surface !== 'wood') continue
    // The timber is the full size of the leaf, so all of it came.
    const low = [Infinity, Infinity], high = [-Infinity, -Infinity]
    for (let i = run.from; i < run.to; i++) {
      const p = local(door, door.rest, position[3 * i], position[3 * i + 1], position[3 * i + 2])
      for (const k of [0, 1]) {
        low[k] = Math.min(low[k], p[k])
        high[k] = Math.max(high[k], p[k])
      }
      assert.ok(Math.abs(p[2]) < 0.023)
    }
    assert.ok(Math.abs(low[0]) < 0.001 && Math.abs(high[0] - door.width) < 0.001)
    assert.ok(Math.abs(high[1] - door.height) < 0.03)
  }

  // Through the whole of its travel it clears the beds, the warning lamp and the hall.
  for (let angle = door.least; angle <= door.most; angle += 0.05) {
    for (const surface of ['iron', 'wall', 'wood'] as Surface[]) {
      const { position } = sheets.get(surface)!
      const own = leafRun(position, door)
      for (let i = 0; i < position.length / 3; i++) {
        if (own && i >= own.from && i < own.to) continue
        const p = local(door, angle, position[3 * i], position[3 * i + 1], position[3 * i + 2])
        // Past the hinge post, and over whatever has fallen on the floor.
        if (p[0] < 0.1 || p[1] < 0.06) continue
        assert.ok(!onLeaf(door, p, 0.024), `${surface} at ${p} in the way of ${door.x} open ${angle}`)
      }
    }
    const lamp = local(door, angle, WARD.lens.x, WARD.lens.y, WARD.lens.z)
    assert.ok(lamp[0] > door.width + WARD.cageRadius || Math.abs(lamp[2]) > 0.1)
    const a = yaw(door, angle), tip = [door.x + Math.cos(a) * door.width, door.z - Math.sin(a) * door.width]
    assert.ok(Math.abs(tip[0]) > FOOTPRINT.x + 0.3 || tip[1] < FOOTPRINT.far - 0.3, 'swings into the player')
  }
}

// A triangle shared between a leaf and the hall means the layout has changed. Leave it alone.
assert.equal(cutLeaf([0, 1, 2, 2, 3, 4], { from: 0, to: 3 }), null)
assert.equal(leafRun([9, 9, 9, 8, 8, 8], right), null)

function run(leaf: Leaf, seconds: number, fps = 60) {
  const ear = new DoorEar(leaf), heard: DoorNoise[] = []
  let most = leaf.angle, least = leaf.angle
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    leaf.advance(1 / fps)
    most = Math.max(most, leaf.angle)
    least = Math.min(least, leaf.angle)
    const noise = ear.hear(1 / fps)
    if (noise) heard.push(noise)
  }
  return { most, least, heard }
}

// Left alone, nothing moves or makes a sound.
for (const door of OPEN_DOORS) {
  const leaf = new Leaf(door), { heard } = run(leaf, 20)
  assert.equal(leaf.angle, door.rest)
  assert.equal(heard.length, 0)
}

// A draught swings each one far enough to see, slowly, creaking, and it comes to a stop.
for (const door of OPEN_DOORS) {
  const leaf = new Leaf(door)
  leaf.draught()
  const { most, least, heard } = run(leaf, 14)
  assert.ok(most - least > 0.2 && most - least < 0.75, `draught moves it ${most - least}`)
  assert.ok(leaf.still, 'still going after 14 seconds')
  assert.ok(heard.length >= 1 && heard.length <= 6 && heard.some(n => n.sound === 'hinge'), `${heard.length} noises`)
}

// A round pushes the ward door the way it was going, and the latch edge gives most.
{
  const away = [0, 0, -1] as const
  const swing = (along: number) => {
    const leaf = new Leaf(right), a = yaw(right, right.rest)
    leaf.shot(right.x + Math.cos(a) * along, right.z - Math.sin(a) * along, away)
    return run(leaf, 3).most - right.rest
  }
  assert.ok(swing(0.8) > 0.25, `a shot opens it ${swing(0.8)}`)
  assert.ok(swing(0.8) > 2 * swing(0.3))
  const back = new Leaf(right)
  back.shot(right.x - 0.5, right.z - 0.6, [0, 0, 1])
  assert.ok(run(back, 3).least < right.rest - 0.1)
}

// The muzzle's own air only stirs it, less the further off it is.
{
  const near = new Leaf(right), far = new Leaf(right)
  near.blast(0, -6.5)
  far.blast(0, 3)
  const a = run(near, 3).most - right.rest, b = run(far, 3).most - right.rest
  assert.ok(a > 0.01 && a < 0.2 && b < a / 2, `${a} and ${b}`)
}

// Emptying the magazine into it slams it against its stop, which knocks, and it never goes past.
for (const door of OPEN_DOORS) {
  const leaf = new Leaf(door), a = yaw(door, door.rest)
  const opening = [-Math.sin(a) * door.turn, 0, -Math.cos(a) * door.turn] as const
  for (let i = 0; i < 12; i++) leaf.shot(door.x + Math.cos(a) * 0.8, door.z - Math.sin(a) * 0.8, opening)
  const { most, least, heard } = run(leaf, 15)
  assert.ok(most <= door.most && most > door.most - 0.05, `${most}`) // it can bounce between frames
  assert.ok(least >= door.least)
  assert.ok(heard.some(n => n.sound === 'knock'))
  assert.ok(heard.every(n => n.force > 0 && n.force <= 1 && n.at.every(Number.isFinite)))
}

// The same swing on a slow phone as on a fast screen.
{
  const [slow, fast] = [15, 144].map(fps => {
    const leaf = new Leaf(left)
    leaf.draught()
    run(leaf, 2, fps)
    return leaf.angle
  })
  assert.ok(Math.abs(slow - fast) < 0.01, `${slow} against ${fast}`)
}

// The hinge is clean, short and never quite the same twice.
{
  const [a, b] = [31, 48].map(seed => hingeCreak(24000, seed))
  for (const d of [a, b]) {
    assert.ok(d.every(Number.isFinite))
    assert.ok(d.length > 24000 * 0.7 && d.length < 24000 * 1.4)
    assert.ok(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0) <= 0.8001)
    assert.ok(Math.abs(d[d.length - 1]) < 1e-6)
    assert.ok(Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length) > 0.03)
  }
  assert.notEqual(a.length, b.length)
}
assert.ok(HINGE.quiet[0] > 14) // the last one has settled before the next begins

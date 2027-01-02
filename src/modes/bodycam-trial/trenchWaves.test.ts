import assert from 'node:assert/strict'
import {
  DESKTOP_WAVES, GROUND_Y, PHONE_WAVES, TRENCH_HALF_LEN, TRENCH_HALF_W, TRENCH_Z,
  TrenchWaves, VAULT_DURATION, VICTORY_LOOP_DELAY, WAVE_BREATHER, WAVES_PER_TRENCH,
} from './trenchWaves.ts'

// 1. Parallel trench dimensions & wave caps
assert.equal(TRENCH_Z.length, 4)
assert.ok(TRENCH_HALF_W * 2 >= 1.8 && TRENCH_HALF_W * 2 <= 2.3, 'realistic WW1 trench width')
for (const row of DESKTOP_WAVES) {
  assert.equal(row.length, WAVES_PER_TRENCH)
  assert.ok(row[0] < row[1] && row[1] < row[2], 'desktop waves grow in size')
  assert.ok(row[2] <= 30, 'desktop wave respects 30-zombie cap')
}
for (const row of PHONE_WAVES) {
  assert.equal(row.length, WAVES_PER_TRENCH)
  assert.ok(row[0] < row[1] && row[1] < row[2], 'phone waves grow in size')
  assert.ok(row[2] <= 18, 'phone wave respects 18-zombie cap')
}

// 2. Full wave defense -> clear -> vault -> advance -> next trench loop
const waves = new TrenchWaves(false)
const player: { x: number; y: number; z: number } = { x: 0, y: 0, z: TRENCH_Z[0] }
assert.equal(waves.phase, 'defending')
assert.equal(waves.trenchIndex, 0)
assert.equal(waves.pendingSpawns(), 0, 'waits during initial breather')

// Trying to vault before clearing is blocked with a caption (rate-limited).
const blocked1 = waves.requestVault(player.x, player.z)
assert.equal(blocked1.started, false)
assert.ok(blocked1.caption?.includes('Clear the wave'))
const blocked2 = waves.requestVault(player.x, player.z)
assert.equal(blocked2.started, false)
assert.equal(blocked2.caption, undefined, 'warning caption is rate-limited')

// Finish initial breather -> Wave 1 begins and spawns ahead across no man's land.
const intro = waves.step(1.0, player)
assert.ok(intro.caption?.includes('Trench 1'))
assert.equal(waves.pendingSpawns(), DESKTOP_WAVES[0][0])

let seq = 0.1
const rand = () => { seq = (seq + 0.37) % 1; return seq }
while (waves.pendingSpawns() > 0) {
  const s = waves.consumeSpawn(rand)
  assert.ok(s)
  if (!s) continue
  assert.ok(Math.abs(s.x) <= TRENCH_HALF_LEN - 2)
  assert.ok(s.z <= TRENCH_Z[0] - 15 && s.z >= TRENCH_Z[0] - 34, "spawns across no man's land")
}
assert.equal(waves.consumeSpawn(rand), null)

// Clear Wave 1 -> breather -> Wave 2 -> Wave 3 -> line clear!
let lastCap: string | null = null
for (let i = 0; i < DESKTOP_WAVES[0][0]; i++) lastCap = waves.onZombieKilled()
assert.ok(lastCap?.includes('Wave 1 cleared'))
assert.equal(waves.waveIndex, 1)
assert.equal(waves.phase, 'defending')

const w2Start = waves.step(WAVE_BREATHER + 0.1, player)
assert.ok(w2Start.caption?.includes('Wave 2'))
for (let i = 0; i < DESKTOP_WAVES[0][1]; i++) lastCap = waves.onZombieKilled()
assert.ok(lastCap?.includes('Wave 2 cleared'))
assert.equal(waves.waveIndex, 2)

const w3Start = waves.step(WAVE_BREATHER + 0.1, player)
assert.ok(w3Start.caption?.includes('Final wave'))
for (let i = 0; i < DESKTOP_WAVES[0][2]; i++) lastCap = waves.onZombieKilled()
assert.equal(waves.phase, 'clear')
assert.ok(lastCap?.includes("Line's clear"))

// 3. Vault over the front parapet onto open ground
assert.equal(waves.canVault(player.z), true)
const vault = waves.requestVault(player.x, player.z)
assert.equal(vault.started, true)
assert.equal(waves.phase, 'vaulting')

let peakY = 0
let advanceCaption: string | undefined
for (let i = 0; i < 20; i++) {
  const res = waves.step(VAULT_DURATION / 15, player)
  if (player.y > peakY) peakY = player.y
  if (res.caption) advanceCaption = res.caption
}
assert.equal(waves.phase, 'advancing')
assert.ok(peakY > GROUND_Y, 'vault arcs cleanly over the sandbag crest')
assert.equal(player.y, GROUND_Y)
assert.ok(player.z < TRENCH_Z[0] - TRENCH_HALF_W - 0.8, 'vault lands past front parapet')
assert.ok(advanceCaption?.includes('Trench 2'))

// 4. Cross no man's land and drop into Trench 2
player.z = TRENCH_Z[1] + TRENCH_HALF_W - 0.3
const entered = waves.step(0.05, player)
assert.equal(waves.phase, 'defending')
assert.equal(waves.trenchIndex, 1)
assert.equal(waves.waveIndex, 0)
assert.ok(entered.caption?.includes('Trench 2'))

// 5. Clear trenches 2, 3, and 4 -> victory -> loop back to Trench 1
for (let t = 1; t < TRENCH_Z.length; t++) {
  waves.step(2.0, player)
  for (let w = 0; w < WAVES_PER_TRENCH; w++) {
    const total = waves.waveTotal
    for (let k = 0; k < total; k++) lastCap = waves.onZombieKilled()
    if (w < WAVES_PER_TRENCH - 1) waves.step(WAVE_BREATHER + 0.1, player)
  }
  if (t < TRENCH_Z.length - 1) {
    assert.equal(waves.phase, 'clear')
    player.z = TRENCH_Z[t]
    waves.requestVault(player.x, player.z)
    waves.step(VAULT_DURATION + 0.1, player)
    assert.equal(waves.phase, 'advancing')
    player.z = TRENCH_Z[t + 1]
    waves.step(0.05, player)
  }
}
assert.equal(waves.phase, 'victory')
assert.equal(waves.loopCount, 1)
assert.ok(lastCap?.includes('Sector clear'))

const looped = waves.step(VICTORY_LOOP_DELAY + 0.1, player)
assert.equal(looped.restarted, true)
assert.equal(waves.phase, 'defending')
assert.equal(waves.trenchIndex, 0)
assert.equal(waves.waveIndex, 0)

// Phone preset uses smaller wave sizes
const phoneWaves = new TrenchWaves(true)
assert.equal(phoneWaves.waveTotal, PHONE_WAVES[0][0])
console.log('trench waves state machine tests passed')

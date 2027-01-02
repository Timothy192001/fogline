import assert from 'node:assert/strict'
import { reloadCues } from '../../foley.ts'
import {
  CARBINE_RELOAD, EVENT_CUES, GunCuePlanner, MAG_FALL, PISTOL_RELOAD, REVOLVER_RELOAD, SHOTGUN_PUMP, SWITCH_CUES,
  normalizeEvent, parseWeaponEvent, type Scheduled,
} from './events.ts'
import { GATE, ReportGate, printOf, type BufferLike, type SourceLike, type StartLike } from './gate.ts'
import { GUNS, GUN_IDS, gunFamily, shotVariation, variantCount, type CasingKind } from './profiles.ts'
import { PROBE, PROBE_AXES, RoomTracker, classifyRoom, isArchitecture, surfaceOf, type RoomProbe } from './rooms.ts'
import {
  CASINGS, HANDLING_KINDS, ROOMS, ROOM_KINDS, SURFACES, attackTime, casingSound, decayTime, envelope, gunReport,
  handlingSound, lowShare, magazineDrop, reportLayers, roomImpulse,
} from './synth.ts'
import { PRIORITY, VOICE_LIMIT, VoicePool, voiceLimit } from './voices.ts'

const SR = 24000 // half rate keeps the suite quick; every maker takes the rate
const peak = (d: Float32Array) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
const energy = (d: Float32Array, from = 0, to = d.length) => {
  let e = 0
  for (let i = Math.max(0, from); i < Math.min(d.length, to); i++) e += d[i] * d[i]
  return e
}
function sane(d: Float32Array, most: number, what: string) {
  assert.ok(d.every(Number.isFinite), `${what} finite`)
  assert.ok(peak(d) > 0.05 && peak(d) <= most + 1e-6, `${what} peak ${peak(d)}`)
  assert.ok(Math.abs(d[d.length - 1]) < 1e-3, `${what} ends silent`)
}
const same = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((x, i) => x === b[i])

// ---- Reports: envelope ------------------------------------------------------

for (const id of GUN_IDS) {
  const gun = GUNS[id]
  const d = gunReport(SR, gun.report, 7)
  sane(d, gun.report.peak, `${id} report`)
  // Below full scale: the engine's gains and the limiter decide the loudness.
  assert.ok(peak(d) < 1, `${id} report never clips its own buffer`)
  // A hard transient: at least half the peak inside the first half
  // millisecond, the peak itself (crack or thump) within 2.5 ms.
  assert.ok(peak(d.subarray(0, Math.ceil(0.0005 * SR))) >= 0.5 * peak(d), `${id} starts on the crack`)
  assert.ok(attackTime(d, SR) < 0.0025, `${id} attack ${attackTime(d, SR)}`)
  // Most of the energy is in the first tenth of a second; the rest decays.
  const early = energy(d, 0, Math.floor(0.1 * SR)), late = energy(d, Math.floor(0.3 * SR))
  assert.ok(early > (id === 'shotgun' ? 0.7 : 0.85) * energy(d), `${id} front-loaded`)
  assert.ok(late < early * 0.05, `${id} decays: late ${late} early ${early}`)
  const env = envelope(d, SR, 0.01)
  assert.ok(env[env.length - 1] < env[0] * 0.05, `${id} ends far below its start`)
  // Every layer is there and does what it is for.
  const layers = reportLayers(SR, gun.report, 7)
  assert.ok(energy(layers.transient, 0, Math.floor(0.006 * SR)) > 0.9 * energy(layers.transient), `${id} transient is short`)
  assert.ok(lowShare(layers.body, SR, 250) > lowShare(layers.transient, SR, 250), `${id} body is lower than the crack`)
  if (gun.report.action.length) {
    const first = Math.min(...gun.report.action.map(a => a.at))
    assert.ok(energy(layers.action, 0, Math.floor((first - 0.004) * SR)) < 1e-6, `${id} action waits for the cycle`)
    assert.ok(energy(layers.action) > 0, `${id} action sounds`)
  }
}

// Each gun is its own sound.
{
  const decay = (id: keyof typeof GUNS) => decayTime(gunReport(SR, GUNS[id].report, 3), SR, 30)
  const low = (id: keyof typeof GUNS) => lowShare(gunReport(SR, GUNS[id].report, 3), SR, 200)
  assert.ok(decay('shotgun') > decay('pistol'), 'the pump gun booms longer than the pistol')
  assert.ok(decay('revolver') > decay('pistol'), 'the revolver rings longer than the pistol')
  assert.ok(low('shotgun') > low('pistol') && low('shotgun') > low('carbine'), 'the pump gun is the deepest')
  assert.ok(GUNS.carbine.report.wave.width < GUNS.pistol.report.wave.width, 'the carbine crack is the sharpest')
  assert.equal(GUNS.revolver.report.action.some(a => a.scrape), false, 'no slide on a revolver')
  assert.equal(GUNS.revolver.casing, null, 'the revolver keeps its cases on firing')
  assert.equal(GUNS.shotgun.casing, null, 'the pump gun throws its hull on the pump')
  assert.ok(GUNS.shotgun.level > GUNS.pistol.level, 'the pump gun is louder')
}

// ---- Reports: variation -----------------------------------------------------

for (const id of GUN_IDS) {
  const p = GUNS[id].report
  assert.ok(same(gunReport(SR, p, 5), gunReport(SR, p, 5)), `${id} variants repeat by seed`)
  assert.ok(!same(gunReport(SR, p, 5), gunReport(SR, p, 6)), `${id} variants differ by seed`)
  const gun = GUNS[id]
  for (const [a, b] of [[0, 0], [1, 1], [0.5, 0.5], [NaN, NaN], [-3, 9]]) {
    const v = shotVariation(gun, a, b)
    assert.ok(Math.abs(v.rate - 1) <= gun.vary.pitch + 1e-9, `${id} pitch within ±${gun.vary.pitch}`)
    assert.ok(v.gain <= gun.level + 1e-9 && v.gain >= gun.level * Math.pow(10, -gun.vary.db / 20) - 1e-9, `${id} level within ${gun.vary.db} dB, never above`)
  }
  assert.notEqual(shotVariation(gun, 0, 0).rate, shotVariation(gun, 1, 0).rate, `${id} pitch varies`)
  assert.ok(variantCount(gun, true) <= 3 && variantCount(gun, true) >= 2, `${id} phone keeps few buffers`)
  assert.ok(variantCount(gun, false) >= variantCount(gun, true))
}

// ---- Handling, cases, rooms ---------------------------------------------------

for (const kind of HANDLING_KINDS) {
  const d = handlingSound(SR, kind, 11)
  sane(d, 0.95, `handling ${kind}`)
  assert.ok(d.length / SR <= 0.45, `${kind} is short`)
  assert.ok(!same(d, handlingSound(SR, kind, 12)), `${kind} varies`)
}
// The heavy parts are heavier: a pump stroke outweighs a dry click.
assert.ok(energy(handlingSound(SR, 'pumpForward', 1)) > energy(handlingSound(SR, 'dryFire', 1)))

for (const kind of Object.keys(CASINGS) as CasingKind[]) {
  for (const surface of SURFACES) sane(casingSound(SR, kind, surface, 4), 0.6, `${kind} on ${surface}`)
  // Tile keeps ringing; boards deaden; dirt swallows it.
  const tail = (s: typeof SURFACES[number]) => {
    const d = casingSound(SR, kind, s, 4)
    return energy(d, Math.floor(0.08 * SR)) / energy(d)
  }
  assert.ok(tail('tile') > tail('soft'), `${kind}: tile rings on longer than dirt`)
  const bright = (s: typeof SURFACES[number]) => 1 - lowShare(casingSound(SR, kind, s, 4), SR, 1500)
  assert.ok(bright('tile') > bright('wood'), `${kind}: tile is brighter than wood`)
}
for (const surface of SURFACES) for (const rifle of [false, true]) sane(magazineDrop(SR, rifle, surface, 2), 0.75, `magazine on ${surface}`)

for (const kind of ROOM_KINDS) {
  const [left, right] = roomImpulse(SR, 3, ROOMS[kind])
  for (const side of [left, right]) {
    assert.ok(side.every(Number.isFinite), `${kind} finite`)
    assert.ok(Math.abs(energy(side) - 1) < 1e-3, `${kind} unit energy`)
  }
  assert.ok(!same(left, right), `${kind} is stereo`)
  assert.ok(roomImpulse(SR, 3, ROOMS[kind], 0.7)[0].length < left.length, `${kind} shortens on phones`)
}
{
  const late = (kind: typeof ROOM_KINDS[number]) => {
    const [d] = roomImpulse(SR, 3, ROOMS[kind])
    return energy(d, Math.floor(0.4 * SR))
  }
  assert.ok(late('stairwell') > late('corridor') && late('corridor') > late('tiled') && late('corridor') > late('outdoor'),
    'stairwells ring longest, a small room and open air shortest')
  // Open air is mostly slapback: hardly any diffuse tail between the echoes.
  assert.ok(ROOMS.outdoor.diffuse < ROOMS.tiled.diffuse / 3)
}

// ---- Room choice ----------------------------------------------------------------

const probe = (p: Partial<RoomProbe>): RoomProbe => ({ left: 2.2, right: 2.2, up: 2, down: 1.46, ahead: 12, behind: 6, ...p })
assert.equal(classifyRoom(probe({})), 'corridor', 'the asylum corridor')
assert.equal(classifyRoom(probe({ ahead: 2, behind: 2.5, left: 1.8, right: 2 })), 'tiled', 'a small tiled room')
assert.equal(classifyRoom(probe({ up: 8 })), 'stairwell', 'a tall shaft')
assert.equal(classifyRoom(probe({ up: Infinity, left: 20, right: Infinity, ahead: 25 })), 'outdoor', 'open sky')
assert.equal(classifyRoom(probe({ up: Infinity, left: 1.4, right: 1.4, ahead: 3, behind: 2 })), 'stairwell', 'a stair void inside walls')
assert.equal(classifyRoom(probe({ left: 8, right: 7, ahead: 1.5, behind: 2 })), 'corridor', 'a corridor side on')
{
  const tracker = new RoomTracker('corridor')
  const sweep = (p: RoomProbe) => {
    let changed = false
    for (const axis of PROBE_AXES) changed = tracker.record(axis, p[axis]) || changed
    return changed
  }
  assert.equal(tracker.axis(), PROBE_AXES[0])
  const small = probe({ ahead: 2, behind: 2.5 })
  assert.equal(sweep(small), false, 'one sweep is not enough')
  assert.equal(tracker.room, 'corridor')
  assert.equal(sweep(small), true, 'two in a row move the room')
  assert.equal(tracker.room, 'tiled')
  sweep(probe({}))
  assert.equal(sweep(small), false, 'a flicker resets the count')
  assert.equal(tracker.room, 'tiled')
  const empty = { left: Infinity, right: Infinity, up: Infinity, down: Infinity, ahead: Infinity, behind: Infinity }
  sweep(empty)
  sweep(empty)
  assert.equal(tracker.room, 'tiled', 'nothing loaded keeps the room')
  assert.ok(PROBE.interval * PROBE_AXES.length < 1, 'a full sweep in under a second')
}
assert.equal(surfaceOf('Asylum floor'), 'tile')
assert.equal(surfaceOf('Asylum wood'), 'wood')
assert.equal(surfaceOf(undefined, 'Ward floorboards'), 'wood')
assert.equal(surfaceOf('gravel', 'Courtyard'), 'soft')
assert.equal(surfaceOf(), 'tile')
assert.ok(isArchitecture('Asylum corridor') && isArchitecture('Trial corridor') && isArchitecture('Basement boiler room'))
assert.ok(!isArchitecture('Bodycam viewmodel') && !isArchitecture('Spent cases') && !isArchitecture('Gun smoke'))

// ---- Event mapping ----------------------------------------------------------------

assert.equal(gunFamily('shotgun'), 'shotgun')
assert.equal(gunFamily('trench-shotgun'), 'shotgun')
assert.equal(gunFamily('Revolver'), 'revolver')
assert.equal(gunFamily('carbine'), 'carbine')
assert.equal(gunFamily('bolt-rifle'), 'carbine')
assert.equal(gunFamily(undefined), 'pistol')
assert.equal(normalizeEvent('magOut', 'carbine'), 'release')
assert.equal(normalizeEvent('Mag_In', 'carbine'), 'seat')
assert.equal(normalizeEvent('rack', 'shotgun'), 'pump')
assert.equal(normalizeEvent('rack', 'carbine'), 'charge')
assert.equal(normalizeEvent('rack', 'pistol'), 'rack')
assert.equal(normalizeEvent('cylinder open', 'revolver'), 'open')
assert.equal(normalizeEvent('speedLoader', 'revolver'), 'load')
assert.equal(normalizeEvent('shell-insert', 'shotgun'), 'shell')
assert.deepEqual(parseWeaponEvent('bodycam-weapon', { beat: 'seat' }), { gun: 'pistol', event: 'seat' })
for (const gun of ['shotgun', 'revolver', 'carbine'] as const) {
  for (const beat of ['release', 'pouch', 'seat', 'grab', 'rack', 'ready']) {
    assert.equal(parseWeaponEvent('bodycam-weapon', { beat }, gun), null, `hidden pistol during ${gun} reload`)
  }
}
assert.equal(parseWeaponEvent('bodycam-weapon', { id: 'carbine', event: 'magIn' }, 'carbine')?.event, 'seat')
assert.equal(parseWeaponEvent('fogline-arsenal', { event: 'rack' }, 'shotgun')?.event, 'pump')
assert.equal(parseWeaponEvent('unrelated', { id: 'pistol', event: 'rack' }), null)
assert.deepEqual(parseWeaponEvent('fogline-arsenal', { id: 'shotgun', event: 'pump' }), { gun: 'shotgun', event: 'pump', id: 'shotgun' })
assert.equal(parseWeaponEvent('fogline-arsenal', { event: 'switch' })?.gun, null)
assert.equal(parseWeaponEvent('fogline-arsenal', null), null)
assert.equal(parseWeaponEvent('fogline-arsenal', { id: 'pistol' }), null)

const kinds = (list: Scheduled[]) => list.map(s => (s.cue.type === 'handling' ? s.cue.kind : s.cue.type === 'casing' ? `case:${s.cue.kind}x${s.cue.count}` : 'mag'))

// Every gun's handling: pump, cylinder, carbine magazine, pistol.
{
  const p = new GunCuePlanner()
  assert.deepEqual(kinds(p.event({ gun: 'shotgun', event: 'pump' }, 0)), ['pumpBack', 'case:hullx1', 'pumpForward'])
  assert.deepEqual(kinds(p.event({ gun: 'shotgun', event: 'shell' }, 1)), ['shellInsert'])
  assert.deepEqual(kinds(p.event({ gun: 'revolver', event: 'open' }, 2)), ['cylinderOpen'])
  assert.deepEqual(kinds(p.event({ gun: 'carbine', event: 'release' }, 3)), ['rifleMagOut', 'mag'])
  assert.deepEqual(kinds(p.event({ gun: 'carbine', event: 'seat' }, 4)), ['rifleMagIn'])
  assert.deepEqual(kinds(p.event({ gun: 'carbine', event: 'charge' }, 5)), ['chargePull', 'chargeRelease'])
  assert.deepEqual(kinds(p.event({ gun: 'pistol', event: 'rack' }, 6)), ['slideBack', 'slideHome'])
  assert.deepEqual(kinds(p.event({ gun: 'pistol', event: 'shot' }, 7)), [], 'the shot is the host\'s')
  assert.deepEqual(kinds(p.event({ gun: 'pistol', event: 'nonsense' }, 7)), [])
  assert.deepEqual(kinds(p.event({ gun: 'pistol', event: 'constructor' }, 7)), [])
  const drop = p.event({ gun: 'pistol', event: 'release' }, 8)
  assert.ok(Math.abs(drop[1].at - (8 + MAG_FALL)) < 1e-9, 'the magazine lands after its fall')
  // Every canonical event maps to at least one sound, all with sane timing.
  for (const gun of GUN_IDS) {
    for (const [event, cues] of Object.entries(EVENT_CUES[gun])) {
      assert.ok(cues.length > 0, `${gun} ${event}`)
      for (const cue of cues) assert.ok(cue.delay >= 0 && cue.delay < 1 && cue.volume > 0 && cue.volume <= 1, `${gun} ${event} timing`)
    }
  }
}

// Same moment from two sources is one sound.
{
  const p = new GunCuePlanner()
  assert.equal(p.event({ gun: 'pistol', event: 'seat' }, 1).length, 1)
  assert.equal(p.event({ gun: 'pistol', event: 'seat' }, 1.02).length, 0, 'de-duplicated')
  assert.equal(p.event({ gun: 'pistol', event: 'seat' }, 1.5).length, 1, 'a later seat is new')
}

// A revolver ejects only what it fired.
{
  const p = new GunCuePlanner()
  p.shot('revolver', 0)
  p.shot('revolver', 0.5)
  p.shot('revolver', 1)
  const eject = p.event({ gun: 'revolver', event: 'eject' }, 2)
  assert.deepEqual(kinds(eject), ['ejectorRod', 'case:brassRevolverx3'])
  assert.deepEqual(kinds(p.event({ gun: 'revolver', event: 'eject' }, 3)), ['ejectorRod'], 'nothing left to eject')
}

// Shots: a case for the self-loading guns on its timing, none for the revolver,
// and an automatic pump for a pump gun that does not announce one.
{
  const p = new GunCuePlanner()
  const pistol = p.shot('pistol', 10, () => 0.5)
  assert.deepEqual(kinds(pistol), ['case:brass9x1'])
  const [a, b] = GUNS.pistol.casing!.lands
  assert.ok(pistol[0].at >= 10 + a && pistol[0].at <= 10 + b)
  assert.deepEqual(kinds(p.shot('revolver', 11)), [])
  assert.deepEqual(kinds(p.shot('shotgun', 12)), [])
  assert.deepEqual(kinds(p.due(12 + SHOTGUN_PUMP.after + 0.01)), ['pumpBack'])
  assert.deepEqual(kinds(p.due(13.5)), ['pumpForward', 'case:hullx1'])
  // Once it announces its own pump the schedule stops.
  p.event({ gun: 'shotgun', event: 'pump' }, 20)
  p.shot('shotgun', 21)
  assert.equal(p.due(30).length, 0)
  p.reload('shotgun', 31, { reloadTime: 2.4, ammo: 4, capacity: 6 })
  assert.deepEqual(kinds(p.due(35)), ['shellHandle', 'shellInsert', 'shellInsert'], 'pump beats do not suppress shell loading')
}

// The switcher signals reload before the first explicit cylinder event.
{
  const p = new GunCuePlanner()
  p.shot('revolver', 0)
  p.reload('revolver', 1, { reloadTime: 2.2, ammo: 5, capacity: 6 })
  assert.ok(p.pending().length)
  p.event({ gun: 'revolver', event: 'open' }, 1.1)
  assert.deepEqual(kinds(p.event({ gun: 'revolver', event: 'eject' }, 1.4)), ['ejectorRod', 'case:brassRevolverx1'])
  assert.deepEqual(p.due(5), [], 'no fallback cases after the cylinder took over')
}

{
  const p = new GunCuePlanner()
  p.event({ gun: 'shotgun', event: 'switch' }, 0)
  p.event({ gun: 'shotgun', event: 'dry' }, 1)
  p.shot('shotgun', 2)
  assert.ok(p.pending().length, 'a dry click does not replace the pump')
  p.event({ gun: 'carbine', event: 'switch' }, 2.1)
  assert.deepEqual(p.due(5), [], 'no late pump from a stowed shotgun')
}

// Reload schedules for guns that do not announce their hands.
{
  const p = new GunCuePlanner()
  p.reload('pistol', 0, { reloadTime: 1.25, ammo: 0, capacity: 12 })
  const plan = p.due(5)
  assert.deepEqual(kinds(plan), ['pouch', 'magRelease', 'mag', 'magSeat', 'slideHome'])
  // Exactly the chest-mic foley's beats, which were cut to the pistol's hands.
  const foley = { pouch: 'reach', release: 'release', floor: 'clatter', seat: 'seat', slide: 'slide' } as const
  for (const [beat, cue] of Object.entries(foley)) {
    const u = PISTOL_RELOAD[beat as keyof typeof PISTOL_RELOAD]
    assert.ok(reloadCues(u - 1e-6, u, true).includes(cue), `${beat} matches foley at ${u}`)
  }
  assert.ok(Math.abs(plan[3].at - PISTOL_RELOAD.seat * 1.25) < 1e-9)
  p.reload('pistol', 10, { reloadTime: 1.25, ammo: 4, capacity: 12 })
  assert.deepEqual(kinds(p.due(20)), ['pouch', 'magRelease', 'mag', 'magSeat'], 'no slide with a round chambered')

  p.reload('shotgun', 30, { reloadTime: 2.4, ammo: 0, capacity: 6 })
  const shells = p.due(40)
  assert.equal(kinds(shells).filter(k => k === 'shellInsert').length, 6, 'one push per missing shell')
  assert.ok(kinds(shells).includes('pumpBack'), 'an empty pump gun is pumped to finish')
  const inserts = shells.filter(s => s.cue.type === 'handling' && s.cue.kind === 'shellInsert')
  assert.ok(inserts.every((s, i) => i === 0 || s.at > inserts[i - 1].at + 0.2), 'shells go in one at a time')
  assert.ok(shells.every(s => s.cue.type === 'casing' || s.at <= 30 + 2.4), 'the hands finish within the host timer')

  p.shot('revolver', 50)
  p.shot('revolver', 50.5)
  p.reload('revolver', 51, { reloadTime: 2.2, ammo: 4, capacity: 6 })
  const wheel = p.due(60)
  assert.deepEqual(kinds(wheel), ['cylinderOpen', 'ejectorRod', 'case:brassRevolverx2', 'speedLoader', 'cylinderClose'])
  assert.ok(Math.abs(wheel[0].at - (51 + REVOLVER_RELOAD.open * 2.2)) < 1e-9)

  p.reload('carbine', 70, { reloadTime: 1.9, ammo: 0, capacity: 20 })
  const carbine = p.due(80)
  assert.deepEqual(kinds(carbine), ['rifleMagOut', 'pouch', 'mag', 'rifleMagIn', 'chargePull', 'chargeRelease'])
  assert.ok(Math.abs(carbine[0].at - (70 + CARBINE_RELOAD.release * 1.9)) < 1e-9)
  assert.ok(carbine.every((s, i) => i === 0 || s.at >= carbine[i - 1].at), 'in order')
}

// A gun that starts announcing mid-reload takes over: nothing doubles.
{
  const p = new GunCuePlanner()
  p.reload('carbine', 0, { reloadTime: 1.9, ammo: 0, capacity: 20 })
  assert.deepEqual(kinds(p.due(0.3)), ['rifleMagOut'])
  p.event({ gun: 'carbine', event: 'seat' }, 1)
  assert.equal(p.due(5).length, 0, 'the schedule is dropped')
  p.reload('carbine', 10, { reloadTime: 1.9, ammo: 0, capacity: 20 })
  assert.equal(p.pending().length, 0, 'and not made again')
}

// Switching guns: one swap sound, in step with the ~0.45 s lower and raise.
{
  const p = new GunCuePlanner()
  const swap = p.event({ gun: 'shotgun', event: 'switch' }, 0)
  assert.deepEqual(kinds(swap), ['holster', 'draw'])
  assert.equal(p.active, 'shotgun')
  assert.ok(swap[1].at - swap[0].at === SWITCH_CUES[1].delay && SWITCH_CUES[1].delay < 0.45)
  assert.equal(p.event({ gun: 'shotgun', event: 'switch' }, 1).length, 0, 'switching to the same gun is silent')
}

// ---- Voice limits ----------------------------------------------------------------

assert.equal(voiceLimit(true), VOICE_LIMIT.phone)
assert.equal(VOICE_LIMIT.phone, 16)
assert.ok(voiceLimit(false) > voiceLimit(true))
{
  const pool = new VoicePool(16)
  for (let i = 0; i < 16; i++) assert.ok(pool.claim(PRIORITY.casing, i * 0.01, 5, i * 0.01))
  assert.equal(pool.size, 16)
  // A quieter-or-equal class steals the oldest of the lowest; reports always win.
  const report = pool.claim(PRIORITY.report, 0.2, 1, 0.2)
  assert.ok(report && report.steal === 1, 'the oldest case gives way to a report')
  assert.equal(pool.size, 16, 'never above the limit')
  for (let i = 0; i < 15; i++) pool.claim(PRIORITY.report, 0.3, 2, 0.3)
  assert.equal(pool.claim(PRIORITY.casing, 0.4, 1, 0.4), null, 'a case cannot steal from reports')
  const another = pool.claim(PRIORITY.report, 0.5, 1, 0.5)
  assert.ok(another?.steal !== undefined, 'a report steals the oldest report when it must')
  assert.equal(pool.size, 16)
  pool.reap(10)
  assert.equal(pool.size, 0, 'finished voices are reclaimed')
  const one = pool.claim(PRIORITY.handling, 10, 11, 10)!
  pool.release(one.id)
  assert.equal(pool.size, 0)
  // A burst of firing far beyond the limit stays bounded.
  for (let i = 0; i < 200; i++) pool.claim(i % 3 + 1, 20 + i * 0.01, 22 + i * 0.01, 20 + i * 0.01)
  assert.equal(pool.size, 16)
}

// ---- Gate against the older modules' pistol sounds ---------------------------------

function fakeBuffer(data: number[], rate = 48000): BufferLike {
  const channel = Float32Array.from(data)
  return { length: channel.length, sampleRate: rate, duration: channel.length / rate, getChannelData: () => channel }
}
{
  const gate = new ReportGate()
  const mine = { currentTime: 3 }, foley = { currentTime: 3 }, audio = { currentTime: 3 }
  gate.mine = mine
  assert.equal(gate.judge(foley, 0, null), 'keep', 'closed: nothing is touched')
  gate.open('shot')
  assert.equal(gate.judge(mine, 0, null), 'keep', 'never our own')
  assert.equal(gate.judge(foley, 0, fakeBuffer([1, 0])), 'report', 'the old report')
  assert.equal(gate.judge(foley, 0, null), 'keep', 'one report per context')
  assert.equal(gate.judge(foley, 0.02, null), 'keep', 'a nearby impact')
  assert.equal(gate.judge(foley, 0.62, fakeBuffer(new Array(1000).fill(0.1))), 'casing', 'the old case')
  assert.equal(gate.judge(audio, 0, null), 'report', 'the soundscape\'s report too')
  gate.close()
  assert.equal(gate.judge(audio, 0, null), 'keep')

  // Reload: only buffers recognised as the old magazine and slide clicks.
  const click = fakeBuffer(Array.from({ length: 400 }, (_, i) => Math.sin(i)))
  const boot = fakeBuffer(Array.from({ length: 400 }, (_, i) => Math.cos(i)))
  gate.prints.add(48000, click.getChannelData(0))
  gate.prints.addLength(44100, 777)
  gate.open('reload')
  assert.equal(gate.judge(foley, 0, click), 'reload')
  assert.equal(gate.judge(foley, 0, boot), 'keep', 'footsteps in the same frame play')
  assert.equal(gate.judge(foley, 0, fakeBuffer(new Array(777).fill(0), 44100)), 'reload', 'a recording by its length')
  assert.equal(gate.judge(foley, 0, fakeBuffer(new Array(777).fill(0), 48000)), 'keep', 'at the wrong rate it is something else')
  gate.close()
  assert.equal(printOf(click.getChannelData(0)), printOf(Float32Array.from(click.getChannelData(0))))
  assert.ok(GATE.casingLead[0] > 0.2, 'impacts within 35 m are never taken for a case')

  // The patch: only inside a window, a gated source is disconnected yet
  // still started (its owner's clean-up runs); the prototype is restored.
  const started: number[] = []
  const proto: StartLike = { start(this: SourceLike, when?: number) { started.push(when ?? 0) } }
  const original = proto.start
  let cut = 0
  const source = (context: { currentTime: number }, buffer: BufferLike | null = null): SourceLike =>
    ({ context, buffer, disconnect() { cut++ } })
  gate.open('shot')
  const undo = gate.patch(proto)
  assert.notEqual(proto.start, original)
  proto.start.call(source(foley), 3)
  proto.start.call(source(foley), 3.01)
  proto.start.call(source(mine), 3)
  undo()
  gate.close()
  assert.equal(proto.start, original, 'restored')
  assert.deepEqual(started, [3, 3.01, 3], 'every source still starts')
  assert.equal(cut, 1, 'only the old report was cut')
  assert.equal(gate.counts.report, 1)
  // Someone stacking another wrapper on top is left in place; ours goes quiet.
  gate.open('shot')
  const undo2 = gate.patch(proto)
  const theirs = proto.start
  proto.start = function (this: SourceLike, when?: number) { theirs.call(this, when) }
  const stacked = proto.start
  undo2()
  assert.equal(proto.start, stacked, 'a later wrapper survives')
  proto.start.call(source(audio), 3)
  assert.equal(cut, 1, 'and ours passes everything through')
  gate.close()
}

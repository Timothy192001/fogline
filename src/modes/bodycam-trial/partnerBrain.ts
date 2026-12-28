// Bodycam Trial (pillar 8): AI co-op flashlight partner. Pure decision making
// and steering, no three and no DOM, so it can be stepped in Node tests.
//
// Units: metres, seconds, radians. Ground plane is X/Z. Yaw follows Fogline:
// forward is -Z at yaw 0 and positive yaw turns left, so a direction (dx, dz)
// has yaw atan2(-dx, -dz). Pitch is positive up.
//
// The partner reads its surroundings through a tiny `PartnerWorld` interface
// (horizontal free distance + line of sight). The live module answers those
// with scene raycasts; tests answer them with boxes. The brain never casts in
// a hot loop: planning runs at ~5 Hz with a handful of rays, steering needs
// one safety ray a frame.

import type { CalloutKind, Direction } from './partnerRadio.ts'
import { directionWord } from './partnerRadio.ts'

export const PARTNER = {
  radius: 0.3,
  /** Preferred distance ahead of the player along the line of advance. */
  lead: 3.0,
  /** Hold and wait once the player drops this far back. */
  waitDistance: 6.2,
  /** Turn back and come find the player. */
  regroupDistance: 10.5,
  /** Snap behind the player rather than run a marathon. */
  snapDistance: 18,
  /** No sight of the player for this long means regroup. */
  lostSight: 2.6,
  personalSpace: 1.05,
  walk: 1.5,
  jog: 3.3,
  accel: 6,
  turnRate: 5.5,
  planInterval: 0.2,
  /** Re-plan the lead point after the player moves this far... */
  replanMove: 1.1,
  /** ...or keeps looking this far off the partner for `replanLookTime`. */
  replanLook: 1.05,
  replanLookTime: 1.4,
  crumbSpacing: 0.7,
  crumbCount: 48,
  /** Chest height of the beam above the partner's feet. */
  beamHeight: 1.24,
  sightRange: 12,
  /** Threat within this of the partner makes them back off toward the player. */
  backOff: 2.8,
  fireRange: 4.6,
  fireInterval: 0.38,
  magazine: 15,
  reloadTime: 2.2,
  hitsToKill: 3,
  /** Threat out of sight for this long is dropped. */
  forget: 2.4,
  /** Openings wider than this beyond the corridor wall get checked. */
  openingDepth: 1.5,
  checkTime: 2.1,
  maxTwist: 1.15,
  quietChatter: 38,
} as const

export interface V2 { x: number; z: number }

export interface PartnerWorld {
  /** Free horizontal distance from (x, z) along unit (dx, dz), capped at `max`. */
  cast(x: number, z: number, dx: number, dz: number, max: number): number
  /** Clear line of sight between two points at chest height. */
  sight(ax: number, az: number, bx: number, bz: number): boolean
}

export interface ZombieSighting {
  id: number
  x: number
  z: number
  /** Chest height above the floor the partner stands on. */
  chest: number
  alive: boolean
  sprinting?: boolean
}

export interface PartnerInput {
  time: number
  player: { x: number; z: number; yaw: number; vx: number; vz: number }
  zombies: ZombieSighting[]
  /** A zombie system exposes a kill handle, so the partner's rounds count. */
  canKill: boolean
}

export type PartnerMode = 'lead' | 'check' | 'wait' | 'regroup' | 'engage'

export type PartnerEvent =
  | { type: 'say'; kind: CalloutKind; dir?: Direction }
  | { type: 'shot'; id: number; hit: boolean; kill: boolean; x: number; z: number; chest: number }
  | { type: 'reload' }
  | { type: 'snap'; x: number; z: number }

interface Threat {
  id: number
  x: number
  z: number
  chest: number
  lastSeen: number
  since: number
  visible: boolean
  sprinting: boolean
}

interface Check { x: number; z: number; yaw: number; side: number; start: number }

export interface PartnerBrain {
  x: number
  z: number
  vx: number
  vz: number
  /** Hips / feet facing. */
  heading: number
  /** Where the weapon light points. */
  aimYaw: number
  aimPitch: number
  aimYawVel: number
  aimPitchVel: number
  mode: PartnerMode
  modeSince: number
  time: number
  target: V2
  /** Player position and facing the current lead target was planned from. */
  anchor: V2
  anchorYaw: number
  lookAwaySince: number
  advanceYaw: number
  planClock: number
  crumbs: V2[]
  /** Corridor half width, smoothed. */
  halfWidth: number
  /** Last side readings while walking, for spotting openings. */
  sideFree: [number, number]
  checked: V2[]
  check: Check | null
  /** Bias for the sweep, toward the last seen opening. */
  interest: { yaw: number; until: number }
  threat: Threat | null
  engagedShots: number
  sawPlayerAt: number
  waitSince: number
  lastContactAt: number
  lastChatterAt: number
  ammo: number
  reloading: number
  fireClock: number
  hits: Record<number, number>
  /** Ids the partner itself put down, so the death event is not praised. */
  ownKills: number[]
  stride: number
  /** Stack left (+1) or right (-1) of the corridor centre line. */
  side: number
  seed: number
  spawned: boolean
  startSaid: boolean
  events: PartnerEvent[]
}

export function createPartner(seed = 0x2b1d): PartnerBrain {
  return {
    x: 0, z: 0, vx: 0, vz: 0, heading: 0, aimYaw: 0, aimPitch: -0.12, aimYawVel: 0, aimPitchVel: 0,
    mode: 'lead', modeSince: 0, time: 0, target: { x: 0, z: 0 }, anchor: { x: 1e9, z: 1e9 }, anchorYaw: 0,
    lookAwaySince: -1, advanceYaw: 0, planClock: 0, crumbs: [], halfWidth: 1.2, sideFree: [0, 0], checked: [],
    check: null, interest: { yaw: 0, until: -1 }, threat: null, engagedShots: 0, sawPlayerAt: 0, waitSince: 0,
    lastContactAt: -1e9, lastChatterAt: 0, ammo: PARTNER.magazine, reloading: 0, fireClock: 0, hits: {},
    ownKills: [], stride: 0, side: 1, seed: seed >>> 0 || 1, spawned: false, startSaid: false, events: [],
  }
}

// --- small maths ----------------------------------------------------------------------------------------

export const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz)
export const forwardOf = (yaw: number): V2 => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) })
/** Unit vector 90 degrees to the left of `yaw`. */
export const leftOf = (yaw: number): V2 => ({ x: -Math.cos(yaw), z: Math.sin(yaw) })

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI)
  if (a < 0) a += 2 * Math.PI
  return a - Math.PI
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }

function random(b: PartnerBrain): number {
  let x = b.seed
  x ^= x << 13; x >>>= 0
  x ^= x >>> 17
  x ^= x << 5; x >>>= 0
  b.seed = x || 1
  return x / 4294967296
}

/** Critically damped spring toward `target`, angle aware. Returns [value, velocity]. */
export function springAngle(value: number, velocity: number, target: number, omega: number, dt: number,
  maxSpeed = Infinity): [number, number] {
  if (dt <= 0) return [value, velocity]
  const error = wrapAngle(value - target)
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const temp = (velocity + omega * error) * dt
  let v = (velocity - omega * temp) * exp
  let next = target + (error + temp) * exp
  if (Math.abs(v) > maxSpeed) {
    v = Math.sign(v) * maxSpeed
    const step = wrapAngle(next - value)
    if (Math.abs(step) > maxSpeed * dt) next = value + Math.sign(step) * maxSpeed * dt
  }
  return [wrapAngle(next), v]
}

/** Lead point: up to `lead` metres along `yaw` from the player, short of
 * walls, then centred across the corridor and staggered to one side so the
 * player keeps a firing lane down the middle. */
export function leadPoint(world: PartnerWorld, px: number, pz: number, yaw: number, lead: number, side: number,
  expectedHalf = 1.5) {
  const f = forwardOf(yaw)
  const free = world.cast(px, pz, f.x, f.z, lead + 1.2)
  const along = clamp(free - 0.75, 0, lead)
  let x = px + f.x * along, z = pz + f.z * along
  const l = leftOf(yaw)
  // A doorway on one side must not drag the point into it: trust each side
  // only a little beyond the corridor width seen so far.
  const rawL = world.cast(x, z, l.x, l.z, 3.5)
  const rawR = world.cast(x, z, -l.x, -l.z, 3.5)
  const wl = Math.min(rawL, Math.max(rawR, 2 * expectedHalf - rawR) + 0.4)
  const wr = Math.min(rawR, Math.max(rawL, 2 * expectedHalf - rawL) + 0.4)
  const half = (wl + wr) / 2
  // Move to the centre line, then off it by up to 35 cm in a wide hall.
  const centre = (wl - wr) / 2
  const room = Math.max(0, half - PARTNER.radius - 0.12)
  const stagger = side * Math.min(0.35, room)
  x += l.x * (centre + stagger)
  z += l.z * (centre + stagger)
  return { x, z, along, half, free }
}

/** Index of the crumb to walk to: two crumbs further along the trail than
 * the one nearest the partner, so the walk always goes toward the player. */
export function nextCrumb(crumbs: V2[], x: number, z: number): number {
  if (!crumbs.length) return -1
  let best = 0, bestD = Infinity
  for (let i = 0; i < crumbs.length; i++) {
    const d = Math.hypot(crumbs[i].x - x, crumbs[i].z - z)
    if (d < bestD) { bestD = d; best = i }
  }
  return Math.min(crumbs.length - 1, bestD < 0.6 ? best + 2 : best + 1)
}

/** Sweep pattern for the light while advancing: a slow lazy figure across
 * the corridor, dipping to the floor ahead and lifting toward the far end,
 * with a hint of handheld tremor. */
export function sweep(t: number, seed: number) {
  const s = seed * 0.001
  return {
    yaw: 0.42 * Math.sin(0.58 * t + s) + 0.12 * Math.sin(1.63 * t + 1.7 + s) + 0.012 * Math.sin(11.3 * t),
    pitch: -0.15 + 0.075 * Math.sin(0.91 * t + 0.4 + s) + 0.03 * Math.sin(2.3 * t) + 0.008 * Math.sin(13.1 * t + 2),
  }
}

/** Free-space aware ground velocity. One cast along the intended step;
 * when it is blocked, two more find the wall's line and the step slides
 * along it. A second wall in the slide direction (a corner) stops it. */
export function safeVelocity(world: PartnerWorld, x: number, z: number, vx: number, vz: number, dt: number) {
  const speed = Math.hypot(vx, vz)
  if (speed < 1e-4) return { vx: 0, vz: 0 }
  const dx = vx / speed, dz = vz / speed
  const r = PARTNER.radius
  const need = r + speed * dt + 0.06
  const free = world.cast(x, z, dx, dz, need + 0.6)
  if (free >= need) {
    // Ease off near a wall instead of slapping into it.
    const slow = clamp((free - r) / 0.6, 0.35, 1)
    return { vx: vx * slow, vz: vz * slow }
  }
  const hit = (turn: number) => {
    const c = Math.cos(turn), s = Math.sin(turn)
    const ex = dx * c + dz * s, ez = -dx * s + dz * c
    const f = world.cast(x, z, ex, ez, need * 3 + 0.6)
    return { x: x + ex * f, z: z + ez * f, ok: f < need * 3 + 0.6 }
  }
  const p1 = hit(0.35), p2 = hit(-0.35)
  let nx: number, nz: number
  if (p1.ok && p2.ok) {
    const tx = p2.x - p1.x, tz = p2.z - p1.z
    const len = Math.hypot(tx, tz) || 1
    nx = -tz / len; nz = tx / len
    // Normal points from the wall back toward the partner.
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz }
  } else {
    nx = -dx; nz = -dz
  }
  const into = vx * nx + vz * nz
  let sx = vx - nx * Math.min(0, into), sz = vz - nz * Math.min(0, into)
  // Already inside the skin: nudge out.
  if (free < r) { sx += nx * (r - free) * 4; sz += nz * (r - free) * 4 }
  const slide = Math.hypot(sx, sz)
  if (slide < 0.05) return { vx: 0, vz: 0 }
  const ahead = world.cast(x, z, sx / slide, sz / slide, r + slide * dt + 0.1)
  if (ahead < r + slide * dt + 0.04 && free >= r) return { vx: 0, vz: 0 }
  return { vx: sx * 0.9, vz: sz * 0.9 }
}

// --- step -----------------------------------------------------------------------------------------------

function setMode(b: PartnerBrain, mode: PartnerMode) {
  if (b.mode === mode) return
  b.mode = mode
  b.modeSince = b.time
  if (mode === 'wait') b.waitSince = b.time
}

function request(b: PartnerBrain, kind: CalloutKind, dir?: Direction) {
  b.events.push(dir ? { type: 'say', kind, dir } : { type: 'say', kind })
}

/** Put the partner a step ahead of the player on the first frame. */
export function spawnPartner(b: PartnerBrain, input: PartnerInput, world: PartnerWorld) {
  const { player } = input
  const spot = leadPoint(world, player.x, player.z, player.yaw, 1.9, b.side)
  b.x = spot.x
  b.z = spot.z
  b.heading = b.aimYaw = b.advanceYaw = player.yaw
  b.target = { x: spot.x, z: spot.z }
  b.halfWidth = spot.half
  b.anchor = { x: player.x, z: player.z }
  b.anchorYaw = player.yaw
  b.sawPlayerAt = b.lastChatterAt = b.modeSince = input.time
  b.time = input.time
  b.crumbs = [{ x: player.x, z: player.z }]
  b.spawned = true
}

function trackCrumbs(b: PartnerBrain, px: number, pz: number) {
  const last = b.crumbs[b.crumbs.length - 1]
  if (!last || Math.hypot(last.x - px, last.z - pz) >= PARTNER.crumbSpacing) {
    b.crumbs.push({ x: px, z: pz })
    if (b.crumbs.length > PARTNER.crumbCount) b.crumbs.shift()
  }
}

function senseThreat(b: PartnerBrain, input: PartnerInput, world: PartnerWorld) {
  const { player } = input
  const now = b.time
  // Nearest three living zombies by their distance to the pair; at most three rays.
  const ranked = input.zombies
    .filter(z => z.alive)
    .map(z => ({ z, d: Math.min(Math.hypot(z.x - b.x, z.z - b.z), Math.hypot(z.x - player.x, z.z - player.z) * 0.85) }))
    .filter(r => r.d < PARTNER.sightRange)
    .sort((a, c) => a.d - c.d)
    .slice(0, 3)
  let found: { z: ZombieSighting; visible: boolean } | null = null
  for (const { z } of ranked) {
    const fromPartner = world.sight(b.x, b.z, z.x, z.z)
    // Something right on the player gets called out even through a doorframe.
    const onPlayer = Math.hypot(z.x - player.x, z.z - player.z) < 2.2
    if (fromPartner || onPlayer) { found = { z, visible: fromPartner }; break }
  }

  const t = b.threat
  if (t && !input.zombies.some(z => z.id === t.id && z.alive)) {
    // Died, by whoever.
    b.threat = null
  }
  if (found) {
    const { z, visible } = found
    if (!b.threat || b.threat.id !== z.id) {
      const fresh = now - b.lastContactAt > 4 || !b.threat
      b.threat = { id: z.id, x: z.x, z: z.z, chest: z.chest, lastSeen: now, since: now, visible, sprinting: !!z.sprinting }
      b.engagedShots = 0
      if (fresh) {
        const dir = directionWord(player.yaw, z.x - player.x, z.z - player.z)
        request(b, dir === 'behind' ? 'contactBehind' : 'contact', dir)
      }
    } else {
      const th = b.threat
      th.x = z.x; th.z = z.z; th.chest = z.chest; th.visible = visible; th.lastSeen = now
      if (z.sprinting && !th.sprinting) request(b, 'sprinter')
      th.sprinting = !!z.sprinting
    }
    b.lastContactAt = now
  } else if (b.threat) {
    b.threat.visible = false
    if (now - b.threat.lastSeen > PARTNER.forget) b.threat = null
  }
}

function plan(b: PartnerBrain, input: PartnerInput, world: PartnerWorld) {
  const { player } = input
  const now = b.time
  const d = Math.hypot(player.x - b.x, player.z - b.z)
  if (world.sight(b.x, b.z, player.x, player.z)) b.sawPlayerAt = now
  const lost = now - b.sawPlayerAt

  senseThreat(b, input, world)

  // Way off: reappear on the trail behind the player instead of sprinting a level.
  if (d > PARTNER.snapDistance) {
    const f = forwardOf(player.yaw)
    for (let i = b.crumbs.length - 1; i >= 0; i--) {
      const c = b.crumbs[i]
      const dx = c.x - player.x, dz = c.z - player.z
      const dist = Math.hypot(dx, dz)
      if (dist > 1.8 && dist < 5 && dx * f.x + dz * f.z < -0.3 * dist) {
        b.x = c.x; b.z = c.z; b.vx = b.vz = 0
        b.target = { x: c.x, z: c.z }
        b.events.push({ type: 'snap', x: c.x, z: c.z })
        request(b, 'rejoin')
        setMode(b, 'lead')
        b.anchor = { x: 1e9, z: 1e9 }
        return
      }
    }
  }

  // --- mode transitions
  if (b.threat) {
    if (b.mode !== 'engage') { setMode(b, 'engage'); b.check = null }
  } else if (b.mode === 'engage') {
    if (now - b.lastContactAt > PARTNER.forget) {
      request(b, 'allClear')
      setMode(b, 'lead')
      b.anchor = { x: 1e9, z: 1e9 }
    }
  } else if (d > PARTNER.regroupDistance || (lost > PARTNER.lostSight && d > 3)) {
    if (b.mode !== 'regroup') { request(b, 'regroup'); setMode(b, 'regroup'); b.check = null }
  } else if (b.mode === 'regroup') {
    if (lost < 0.3 && d < 5) {
      request(b, 'rejoin')
      setMode(b, 'lead')
      b.anchor = { x: 1e9, z: 1e9 }
    }
  } else if (b.mode === 'check' && b.check) {
    if (now - b.check.start > PARTNER.checkTime) {
      request(b, 'clear', b.check.side > 0 ? 'left' : 'right')
      b.checked.push({ x: b.check.x, z: b.check.z })
      if (b.checked.length > 24) b.checked.shift()
      b.interest = { yaw: b.check.yaw, until: now + 1.2 }
      b.check = null
      setMode(b, 'lead')
    } else if (d > PARTNER.waitDistance + 1.5) {
      b.check = null
      setMode(b, 'wait')
    }
  } else if (b.mode === 'lead') {
    const ahead = isAhead(b, player)
    if (ahead && d > PARTNER.waitDistance) setMode(b, 'wait')
  } else if (b.mode === 'wait') {
    if (d < PARTNER.lead + 0.9) {
      setMode(b, 'lead')
      if (now - b.waitSince > 3) request(b, 'moving')
    } else if (now - b.waitSince > 2.6) {
      request(b, 'waiting')
    }
  }

  // --- movement goal
  switch (b.mode) {
    case 'lead': planLead(b, input, world); break
    case 'check': b.target = { x: b.x, z: b.z }; break
    case 'wait': b.target = { x: b.x, z: b.z }; break
    case 'regroup': {
      if (lost < 0.3 && d < 7) {
        const k = Math.max(0, d - PARTNER.lead * 0.6) / Math.max(d, 1e-3)
        b.target = { x: b.x + (player.x - b.x) * k, z: b.z + (player.z - b.z) * k }
      } else {
        const i = nextCrumb(b.crumbs, b.x, b.z)
        if (i >= 0) b.target = { ...b.crumbs[i] }
      }
      break
    }
    case 'engage': planEngage(b, input, world, d); break
  }

  // Opening detection along the walk (lead only).
  if (b.mode === 'lead' && Math.hypot(b.vx, b.vz) > 0.35) {
    // Read square to the corridor, not to a step that veers round the player.
    const heading = b.advanceYaw
    const l = leftOf(heading)
    const readL = world.cast(b.x, b.z, l.x, l.z, 6)
    const readR = world.cast(b.x, b.z, -l.x, -l.z, 6)
    const wall = b.halfWidth * 2 + 0.2
    for (const [i, read] of [[0, readL], [1, readR]] as const) {
      const before = b.sideFree[i]
      const jump = read - before
      const known = b.checked.some(c => Math.hypot(c.x - b.x, c.z - b.z) < 2.6)
      if (!known && before > 0 && read > wall + PARTNER.openingDepth && jump > PARTNER.openingDepth &&
          now - b.modeSince > 1) {
        const side = i === 0 ? 1 : -1
        b.check = { x: b.x, z: b.z, yaw: wrapAngle(heading + side * Math.PI / 2), side, start: now }
        b.target = { x: b.x, z: b.z }
        setMode(b, 'check')
        request(b, random(b) < 0.5 ? 'door' : 'corner', side > 0 ? 'left' : 'right')
        break
      }
    }
    b.sideFree = [readL, readR]
  } else {
    b.sideFree = [0, 0]
  }

  // A long dull walk gets a muttered line now and then.
  if (b.mode === 'lead' && now - b.lastContactAt > PARTNER.quietChatter && now - b.lastChatterAt > PARTNER.quietChatter) {
    b.lastChatterAt = now
    request(b, random(b) < 0.55 ? 'quiet' : 'moving')
  }
}

function isAhead(b: PartnerBrain, player: PartnerInput['player']) {
  const f = forwardOf(b.advanceYaw)
  return (b.x - player.x) * f.x + (b.z - player.z) * f.z > 0.5
}

function planLead(b: PartnerBrain, input: PartnerInput, world: PartnerWorld) {
  const { player } = input
  const now = b.time
  const speed = Math.hypot(player.vx, player.vz)
  // Direction of advance: where the player walks, nudged by where they look.
  let yaw = player.yaw
  if (speed > 0.45) {
    const move = yawOf(player.vx, player.vz)
    // Backing up or strafing does not turn the column around.
    const off = wrapAngle(move - player.yaw)
    if (Math.abs(off) < 1.2) yaw = player.yaw + off * 0.55
  }
  const moved = Math.hypot(player.x - b.anchor.x, player.z - b.anchor.z)
  const looked = Math.abs(wrapAngle(yaw - b.anchorYaw))
  if (looked > PARTNER.replanLook) {
    if (b.lookAwaySince < 0) b.lookAwaySince = now
  } else b.lookAwaySince = -1
  const stareAway = b.lookAwaySince >= 0 && now - b.lookAwaySince > PARTNER.replanLookTime
  const crowded = Math.hypot(player.x - b.x, player.z - b.z) < PARTNER.personalSpace
  if (moved < PARTNER.replanMove && !stareAway && !crowded) return

  const spot = leadPoint(world, player.x, player.z, yaw, PARTNER.lead, b.side, b.halfWidth)
  b.halfWidth += (spot.half - b.halfWidth) * 0.35
  if (spot.along < 1) {
    // Player faces a wall or a dead end: keep position if it still makes sense.
    b.anchor = { x: player.x, z: player.z }
    b.anchorYaw = yaw
    b.lookAwaySince = -1
    return
  }
  b.target = { x: spot.x, z: spot.z }
  b.advanceYaw = yaw
  b.anchor = { x: player.x, z: player.z }
  b.anchorYaw = yaw
  b.lookAwaySince = -1
}

function planEngage(b: PartnerBrain, input: PartnerInput, world: PartnerWorld, d: number) {
  const t = b.threat
  if (!t) { b.target = { x: b.x, z: b.z }; return }
  const { player } = input
  const dx = b.x - t.x, dz = b.z - t.z
  const dist = Math.hypot(dx, dz)
  let x = b.x, z = b.z
  if (dist < PARTNER.backOff) {
    // Back off, preferring a line that leads to the player.
    const ux = dx / Math.max(dist, 1e-3), uz = dz / Math.max(dist, 1e-3)
    const free = world.cast(b.x, b.z, ux, uz, 1.6)
    const step = Math.max(0, free - PARTNER.radius - 0.15)
    x += ux * Math.min(1.2, step)
    z += uz * Math.min(1.2, step)
    if (step < 0.3 && dist < 1.6) request(b, 'close')
  } else if (d > 4.5) {
    // Too far out in front: fall back toward the player while covering.
    x += (player.x - b.x) * 0.4
    z += (player.z - b.z) * 0.4
  }
  // Never stand in the player's line of fire to the threat.
  const lx = t.x - player.x, lz = t.z - player.z
  const len = Math.hypot(lx, lz)
  if (len > 0.5) {
    const ux = lx / len, uz = lz / len
    const along = (x - player.x) * ux + (z - player.z) * uz
    const across = (x - player.x) * -uz + (z - player.z) * ux
    if (along > 0.3 && along < len && Math.abs(across) < 0.75) {
      const side = across >= 0 ? 1 : -1
      const push = 0.8 - Math.abs(across)
      const room = world.cast(x, z, -uz * side, ux * side, 1.4)
      const k = room > push + PARTNER.radius ? side : -side
      x += -uz * k * push
      z += ux * k * push
    }
  }
  b.target = { x, z }
}

/** Desired beam direction for this frame. */
export function desiredAim(b: PartnerBrain, input: PartnerInput): { yaw: number; pitch: number; omega: number } {
  const { player } = input
  const now = b.time
  switch (b.mode) {
    case 'engage': {
      const t = b.threat
      if (t) {
        const dx = t.x - b.x, dz = t.z - b.z
        const dist = Math.max(0.3, Math.hypot(dx, dz))
        // Lost sight: keep the beam where it went, slightly searching.
        const search = t.visible ? 0 : 0.18 * Math.sin(now * 2.6)
        return {
          yaw: yawOf(dx, dz) + search + 0.008 * Math.sin(now * 17),
          pitch: Math.atan2(t.chest - PARTNER.beamHeight, dist) + 0.006 * Math.sin(now * 13 + 1),
          omega: t.visible ? 12 : 6,
        }
      }
      break
    }
    case 'check': {
      const c = b.check
      if (c) {
        const p = clamp((now - c.start) / PARTNER.checkTime, 0, 1)
        // Slice the pie: start on the near jamb, sweep across to the far wall and back a touch.
        const yaw = c.yaw - c.side * (0.55 - 1.1 * smooth(p * 1.25) + 0.2 * smooth((p - 0.8) * 5))
        return { yaw, pitch: -0.07 + 0.05 * Math.sin(p * 6), omega: 7 }
      }
      break
    }
    case 'wait': {
      // Mostly hold the dark ahead; every few seconds glance back, beam low
      // at the player's boots so it never blinds them.
      const glance = Math.sin((now - b.waitSince) * 0.9) > 0.55
      if (glance) {
        const dx = player.x - b.x, dz = player.z - b.z
        const dist = Math.max(0.5, Math.hypot(dx, dz))
        return { yaw: yawOf(dx, dz) + 0.18 * b.side, pitch: Math.atan2(-PARTNER.beamHeight + 0.1, dist), omega: 5 }
      }
      const s = sweep(now * 0.7, b.seed & 1023)
      return { yaw: b.advanceYaw + s.yaw * 0.8, pitch: s.pitch, omega: 4 }
    }
    case 'regroup': {
      const speed = Math.hypot(b.vx, b.vz)
      const yaw = speed > 0.3 ? yawOf(b.vx, b.vz) : yawOf(player.x - b.x, player.z - b.z)
      return { yaw: yaw + 0.15 * Math.sin(now * 1.3), pitch: -0.2, omega: 5 }
    }
    case 'lead':
      break
  }
  const s = sweep(now, b.seed & 1023)
  let centre = b.advanceYaw
  if (now < b.interest.until) {
    const k = smooth((b.interest.until - now) / 1.2)
    centre += wrapAngle(b.interest.yaw - centre) * 0.5 * k
  }
  return { yaw: centre + s.yaw, pitch: s.pitch, omega: 4.2 }
}

function steer(b: PartnerBrain, input: PartnerInput, world: PartnerWorld, dt: number) {
  const { player } = input
  const tx = b.target.x - b.x, tz = b.target.z - b.z
  const dist = Math.hypot(tx, tz)
  const pd = Math.hypot(player.x - b.x, player.z - b.z)
  let max: number = PARTNER.walk
  if (b.mode === 'regroup' || (b.mode === 'lead' && !isAhead(b, player) && dist > 2)) max = PARTNER.jog
  if (b.mode === 'engage') max = PARTNER.walk * 1.35
  // Match a sprinting player rather than get left behind.
  const playerSpeed = Math.hypot(player.vx, player.vz)
  if (b.mode === 'lead' && playerSpeed > PARTNER.walk) max = Math.max(max, Math.min(PARTNER.jog, playerSpeed * 1.05))
  const arrive = Math.min(max, dist * 1.8)
  let wx = dist > 0.12 ? (tx / dist) * arrive : 0
  let wz = dist > 0.12 ? (tz / dist) * arrive : 0
  // Personal space: step out of the player's way.
  if (pd < PARTNER.personalSpace && pd > 1e-3) {
    const push = (PARTNER.personalSpace - pd) * 4
    wx += ((b.x - player.x) / pd) * push
    wz += ((b.z - player.z) / pd) * push
  }
  const k = 1 - Math.exp(-PARTNER.accel * dt)
  b.vx += (wx - b.vx) * k
  b.vz += (wz - b.vz) * k
  const safe = safeVelocity(world, b.x, b.z, b.vx, b.vz, dt)
  b.vx = safe.vx
  b.vz = safe.vz
  b.x += b.vx * dt
  b.z += b.vz * dt
  const speed = Math.hypot(b.vx, b.vz)
  b.stride += speed * dt

  // Feet follow travel; when standing they turn to stay under the light.
  let goal = b.heading
  if (speed > 0.25) {
    goal = yawOf(b.vx, b.vz)
    // Walking backwards while covering: keep the hips toward the light.
    if (Math.abs(wrapAngle(goal - b.aimYaw)) > 2.2) goal = wrapAngle(goal + Math.PI)
  } else if (Math.abs(wrapAngle(b.aimYaw - b.heading)) > PARTNER.maxTwist * 0.75) {
    goal = b.aimYaw
  }
  const turn = wrapAngle(goal - b.heading)
  b.heading = wrapAngle(b.heading + clamp(turn, -PARTNER.turnRate * dt, PARTNER.turnRate * dt))
}

function shoot(b: PartnerBrain, input: PartnerInput, dt: number) {
  b.fireClock = Math.max(0, b.fireClock - dt)
  if (b.reloading > 0) {
    b.reloading = Math.max(0, b.reloading - dt)
    if (!b.reloading) b.ammo = PARTNER.magazine
    return
  }
  const t = b.threat
  if (!t || !t.visible || !input.canKill || b.mode !== 'engage') return
  const { player } = input
  const toPartner = Math.hypot(t.x - b.x, t.z - b.z)
  const toPlayer = Math.hypot(t.x - player.x, t.z - player.z)
  if (toPartner > PARTNER.fireRange && toPlayer > 2.6) return
  const want = yawOf(t.x - b.x, t.z - b.z)
  if (Math.abs(wrapAngle(want - b.aimYaw)) > 0.13 || b.fireClock > 0) return
  // Hold fire if the player is in the way.
  const px = player.x - b.x, pz = player.z - b.z
  const pAlong = (px * (t.x - b.x) + pz * (t.z - b.z)) / Math.max(toPartner, 1e-3)
  const pAcross = Math.abs(px * (t.z - b.z) - pz * (t.x - b.x)) / Math.max(toPartner, 1e-3)
  if (pAlong > 0 && pAlong < toPartner && pAcross < 0.55) return

  b.ammo--
  b.fireClock = PARTNER.fireInterval * (0.8 + random(b) * 0.55)
  const hit = random(b) < clamp(0.9 - toPartner * 0.06, 0.45, 0.9)
  let kill = false
  if (hit) {
    b.hits[t.id] = (b.hits[t.id] ?? 0) + 1
    kill = b.hits[t.id] >= PARTNER.hitsToKill
    if (kill) {
      b.ownKills.push(t.id)
      if (b.ownKills.length > 16) b.ownKills.shift()
    }
  }
  b.events.push({ type: 'shot', id: t.id, hit, kill, x: t.x, z: t.z, chest: t.chest })
  if (b.engagedShots++ === 0) request(b, 'firing')
  if (kill) request(b, 'partnerKill')
  if (b.ammo <= 0) {
    b.reloading = PARTNER.reloadTime
    b.events.push({ type: 'reload' })
    request(b, 'partnerReload')
  }
}

/** Advance the partner by `dt`. Read `b.events` afterwards and clear it. */
export function stepPartner(b: PartnerBrain, input: PartnerInput, world: PartnerWorld, dt: number) {
  if (!b.spawned) spawnPartner(b, input, world)
  b.time = input.time
  trackCrumbs(b, input.player.x, input.player.z)
  if (!b.startSaid && input.time - b.modeSince > 3.2) {
    b.startSaid = true
    request(b, 'start')
  }
  b.planClock -= dt
  if (b.planClock <= 0) {
    b.planClock = PARTNER.planInterval
    plan(b, input, world)
  }
  if (dt > 0) steer(b, input, world, dt)
  const aim = desiredAim(b, input)
  // The light swings about the body; never further than the shoulders allow.
  const twist = clamp(wrapAngle(aim.yaw - b.heading), -PARTNER.maxTwist * 1.4, PARTNER.maxTwist * 1.4)
  ;[b.aimYaw, b.aimYawVel] = springAngle(b.aimYaw, b.aimYawVel, b.heading + twist, aim.omega, dt, 7)
  ;[b.aimPitch, b.aimPitchVel] = springAngle(b.aimPitch, b.aimPitchVel, clamp(aim.pitch, -0.8, 0.5), aim.omega, dt, 4)
  shoot(b, input, dt)
}

/** A zombie died; say something unless the partner did it. */
export function noteDeath(b: PartnerBrain, id: number) {
  const own = b.ownKills.indexOf(id)
  if (own >= 0) { b.ownKills.splice(own, 1); return }
  request(b, 'playerKill')
}

export function notePlayerReload(b: PartnerBrain) {
  request(b, b.threat ? 'playerReload' : 'ack')
}

/** The player fired. With nothing near for a while, that earns a comment. */
export function notePlayerShot(b: PartnerBrain, input: PartnerInput) {
  if (b.threat) return
  const near = input.zombies.some(z => z.alive && Math.hypot(z.x - input.player.x, z.z - input.player.z) < 14)
  if (!near && b.time - b.lastContactAt > 15) request(b, 'stray')
}

/** Upper body twist relative to the hips, for the pose. */
export function partnerTwist(b: PartnerBrain): number {
  return clamp(wrapAngle(b.aimYaw - b.heading), -PARTNER.maxTwist, PARTNER.maxTwist)
}

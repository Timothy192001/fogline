// Hold the Line with no graphics (plan Step 33): plays N games with a simple player model and prints how far each
// model gets, the Pay earned and spent, and what killed it. Every number comes from src/game/rules/ (the same
// files the game reads), so the game and this can't disagree about the numbers; the movement is simpler.
//
//   npm run sim                 # every model, 200 games each
//   npm run sim -- steady 500   # one model, 500 games
//   npm run sim -- all 200 7    # seed 7 (the same seed gives the same results)
//   npm run sim -- all 200 1 40 # waves capped at 40 (default 100)
//   npm run sim -- report 50    # the tables in reference/balance.md (idle and steady)
//
// The line is one dimension: x along the trench, d metres out in front of it. Zombies come out of the fog
// 70-85 m out, cross the three wire belts, pull a barricade apart or climb the parapet, then go along the
// trench for the nearest defender (the player counts as closer: `lure`). The 24 riflemen fire every 6-11 s.
import { WAVES, waveMakeup, isBig, healthMul, maxAliveFor, type Kind } from '../src/game/rules/waves.ts'
import { roundSize, tanksIn, runnerShare, ROUNDS } from '../src/game/rules/rounds.ts'
import { STALKER } from '../src/game/rules/stalker.ts'
import { BRUTE } from '../src/game/rules/brute.ts'
import { MUDBORN, isBossRound, bossMakeup, bossDamage, splashDamage, bombGap } from '../src/game/rules/mudborn.ts'
import { GAS, GAS_ROUND, nextGasRound, gasMakeup, roundGas } from '../src/game/rules/gas.ts'
import { ZOMBIES, HOWLER, zombieSpeed, blowDamage, howlCalls } from '../src/game/rules/zombies.ts'
import { SQUAD, REVIVE, squadHitChance, squadHitPart, squadDamage } from '../src/game/rules/squad.ts'
import { GUNS, gunDamage, type GunId } from '../src/game/rules/guns.ts'
import { PAY, killPay } from '../src/game/rules/pay.ts'
import { BARRICADE, Barricades, pickBarricade, tearTime } from '../src/game/rules/barricade.ts'
import { GATES } from '../src/game/rules/gates.ts'
import { PLAYER, DOWN } from '../src/game/rules/player.ts'
import { RACKS } from '../src/game/rules/racks.ts'
import { TONICS, TonicSet, type TonicId } from '../src/game/rules/tonics.ts'
import { DROPS, DropRules, Buffs } from '../src/game/rules/drops.ts'
import { RUIN } from '../src/game/rules/ruin.ts'
import { DIFFICULTY_IDS, DIFFICULTY, setDifficulty, difficulty } from '../src/game/rules/difficulty.ts'

/** Tim: the simulated players. hit: share of shots that hit; head: share of hits that are head shots; aim: extra
 *  seconds per shot over the gun's own rate (finding the target, settling); buys: what they buy, in order, once
 *  they can afford it and keep `reserve` back (gun names, 'ruin' for the farm's wire, tonic ids). */
export const PLAYER_MODELS: Record<string, { fires: boolean; hit: number; head: number; aim: number; repairs: boolean; buys: string[]; reserve: number; view: number }> = {
  idle: { fires: false, hit: 0, head: 0, aim: 0, repairs: false, buys: [], reserve: 0, view: 0 },
  steady: { fires: true, hit: 0.6, head: 1 / 3, aim: 0.45, repairs: true, buys: ['shotgun', 'mask', 'ruin', 'mg'], reserve: 150, view: 55 },
  good: { fires: true, hit: 0.75, head: 0.5, aim: 0.3, repairs: true, buys: ['second', 'shotgun', 'mask', 'iron', 'ruin', 'mg', 'quick'], reserve: 100, view: 65 },
}

declare const process: { argv: string[]; exitCode?: number } // (no @types/node here)

const LINE = { x0: -100, x1: 100, wire: [7, 13, 22], wireDepth: 0.9, wallClimb: 1.3, crawlClimb: 0.6, runnerClimb: 1.6 }
const DT = 0.1
let MAX_WAVES = 100

let seed = 1
function rnd(): number { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

interface Defender { x: number; hp: number; alive: boolean; lure: number; isPlayer: boolean }
interface Man extends Defender { skill: number; next: number; ammo: number; reload: number }
interface Z { kind: Kind; hp: number; speed: number; crawling: boolean; x: number; d: number; state: 'advance' | 'tear' | 'climb' | 'trench'; goal: number; t: number; cool: number; blow: { t: number; who: Defender } | null; howls?: number; howlT?: number; helmet?: number; plate?: number; chargeCool?: number }
interface Held { id: GunId; mag: number; spare: number }

export interface Result { wave: number; earned: number; spent: number; cause: string; kills: number }

/** One game of Hold the Line. */
export function playGame(modelName: string): Result {
  const M = PLAYER_MODELS[modelName]
  const me: Defender = { x: 0, hp: PLAYER.hp, alive: true, lure: 1.3, isPlayer: true }
  const men: Man[] = []
  for (let i = 0; i < SQUAD.men; i++) {
    const side = i % 2 === 0 ? 1 : -1, k = Math.floor(i / 2)
    men.push({ x: side * (2.2 + k * 4.4 + (rnd() - 0.5) * 1.2), hp: SQUAD.hp, alive: true, lure: 1, isPlayer: false, skill: SQUAD.skill[0] + rnd() * (SQUAD.skill[1] - SQUAD.skill[0]), next: rnd() * 4, ammo: SQUAD.mag, reload: 0 })
  }
  const span: [number, number] = [GATES.spans[0].x0, GATES.spans[0].x1]
  const bar = new Barricades()
  const tonics = new TonicSet()
  const drops = new DropRules(), buffs = new Buffs()
  let pay = PAY.start, earned = 0, spent = 0, kills = 0
  const earn = (n: number, why = '') => { const k = buffs.on('double') && !why.startsWith('drop') ? 2 : 1; pay += n * k; earned += n * k }
  const spend = (n: number) => { if (pay < n) return false; pay -= n; spent += n; return true }
  const guns: Held[] = [{ id: 'rifle', mag: GUNS.rifle.mag, spare: GUNS.rifle.spare }]
  let held = guns[0], shotT = 0, reloadT = 0, ruinOpen = false, bought = 0
  let down = -1, lastHurt = -99, reviveAt = -1, usedSecond = false
  let gasOwed = 0
  let mask = false, gasRound = false, nextGas = nextGasRound(0, rnd()), gasT = 0
  // the Mudborn (Step 55): up on its rounds, from 6 s in; its clocks
  let boss = null as { hp: number; max: number; in: number; bomb: number; lash: number; call: number } | null
  let wave = 0, inBreak = true, breakT = WAVES.firstBreak, spawnT = 0, queue: Kind[] = [], time = 0, cause = 'survived'
  const zs: Z[] = []
  const maxAlive = WAVES.maxAlive.medium

  const defenders = (): Defender[] => [me, ...men].filter((d) => d.alive)
  const hurt = (who: Defender, dmg: number, kind: Kind) => {
    if (who.isPlayer) {
      if (down >= 0) { down -= dmg * DOWN.hitCost; if (down <= 0) { me.alive = false; cause = kind } return }
      me.hp -= dmg * tonics.effects().hurtMul
      lastHurt = time
      if (me.hp <= 0) {
        if (tonics.secondLeft) { usedSecond = true }
        tonics.lose()
        down = DOWN.bleed
        // a squad man runs over: the nearest alive within range
        const m = men.filter((m) => m.alive && Math.abs(m.x - me.x) < REVIVE.range).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0]
        reviveAt = usedSecond ? time + DOWN.selfRevive : m ? time + Math.abs(m.x - me.x) / REVIVE.speed + REVIVE.time : -1
        if (usedSecond) usedSecond = false
      }
    } else {
      who.hp -= dmg
      if (who.hp <= 0) who.alive = false
    }
  }
  const kill = (z: Z, part: string, weapon: string, byPlayer: boolean) => {
    z.hp = 0
    // a Gasbag bursting in the trench beside you (Step 51): a few seconds of gas before you step out of it
    if (z.kind === 'gasbag' && (z.state === 'trench' || z.state === 'tear' || z.d < 2) && Math.abs(z.x - me.x) < GAS.cloud.radius) hurt(me, GAS.dps * 0.6 * GAS.sim, 'gasbag')
    if (!byPlayer) return
    kills++
    earn(killPay({ weapon, part, head: part === 'head' }))
    const k = drops.onKill(time, rnd(), rnd(), 1)
    if (k) takeDrop(k)
  }
  /** The Brute's steel (Step 54): a hit on `part` that its armour takes (true: nothing gets through). */
  const plated = (z: Z, part: string, dmg: number): boolean => {
    if (part === 'head' && (z.helmet ?? 0) > 0) { z.helmet! -= dmg; return true }
    if (part !== 'head' && (z.plate ?? 0) > 0 && rnd() < 0.55) { z.plate! -= dmg; return true } // over half the body and arm hits find steel
    return false
  }
  const takeDrop = (k: string) => { // assume the player picks it up
    if (k === 'resupply') for (const g of guns) { g.mag = GUNS[g.id].mag; g.spare = Math.max(g.spare, GUNS[g.id].spare) }
    else if (k === 'sapper') { const p = bar.paidThisWave; bar.reset(); bar.paidThisWave = p; earn(DROPS.sapperPay, 'drop') }
    else if (k === 'barrage') { for (const z of zs) if (z.hp > 0 && z.state !== 'trench' && z.d > 0.5) z.hp = 0; earn(DROPS.barragePay, 'drop') }
    else buffs.start(k as 'double')
  }

  const startWave = () => {
    wave++
    gasRound = wave === nextGas
    queue = gasRound ? gasMakeup(roundSize(wave), rnd) : waveMakeup(wave, rnd)
    if (gasRound) { nextGas = nextGasRound(wave, rnd()); gasT = 0 }
    if (isBossRound(wave)) { if (gasRound) { gasRound = false; nextGas++; queue = waveMakeup(wave, rnd) } queue = bossMakeup(queue); const hp = MUDBORN.hp * healthMul(wave); boss = { hp, max: hp, in: 6 + MUDBORN.rise + 12, bomb: 4, lash: MUDBORN.lash.every * 0.6, call: MUDBORN.call.every * 0.6 } }
    inBreak = false; spawnT = 0
    bar.newWave(); drops.newRound()
  }
  const spawn = () => {
    const kind = queue.shift()!
    const ds = defenders()
    const near = ds.length ? ds[(rnd() * ds.length) | 0].x : 0
    let x = Math.max(LINE.x0 + 4, Math.min(LINE.x1 - 4, near * 0.5 + (rnd() - 0.5) * 80))
    if (x < span[0] || x > span[1]) x = span[0] + 4 + rnd() * (span[1] - span[0] - 8)
    const z: Z = { kind, hp: Math.round(ZOMBIES.hp[kind] * healthMul(wave)), speed: zombieSpeed(kind, rnd()), crawling: kind === 'crawler', x, d: WAVES.spawnDist[0] + rnd() * (WAVES.spawnDist[1] - WAVES.spawnDist[0]), state: 'advance', goal: pickBarricade(x, BARRICADE.xs, rnd()), t: 0, cool: 0, blow: null }
    if (kind === 'tank' && wave >= ROUNDS.specials.brute.from && rnd() < ROUNDS.specials.brute.share) { z.helmet = BRUTE.armour.helmet.hp; z.plate = BRUTE.armour.chest.hp + BRUTE.armour.pauldron_l.hp + BRUTE.armour.pauldron_r.hp }
    zs.push(z)
  }

  // the player's gun: the best one owned for a target this far off
  const pick = (d: number): Held => {
    const has = (id: GunId) => guns.find((g) => g.id === id && (g.mag > 0 || g.spare > 0))
    return (d < 10 && has('shotgun')) || has('mg') || (d < 14 && has('shotgun')) || has('rifle') || has('pistol') || guns[0]
  }
  const reloadTime = (g: Held) => (g.id === 'shotgun' ? GUNS.shotgun.reload * (GUNS.shotgun.mag - g.mag) : GUNS[g.id].reload) * tonics.effects().reloadMul
  const playerShoots = () => {
    if (!M.fires || down >= 0) return
    if (reloadT > 0) { reloadT -= DT; if (reloadT <= 0) { const n = Math.min(GUNS[held.id].mag - held.mag, held.spare); held.mag += n; held.spare -= n } return }
    shotT -= DT
    if (shotT > 0) return
    // a target: something in the trench near you first, else the nearest out front within view
    let best: Z | null = null, bd = 1e9
    for (const z of zs) {
      if (z.hp <= 0) continue
      const dx = Math.abs(z.x - me.x)
      const dist = z.state === 'trench' ? dx : z.d + 1
      if (z.state === 'trench' ? dx > 25 : z.d > M.view || dx > 22 + z.d * 0.4) continue
      // a Howler in view goes first (Step 50: kill it before it screams again), unless something's in the trench
      const score = z.state === 'trench' ? dist - 100 : z.kind === 'howler' ? dist - 60 : dist
      if (score < bd) { bd = score; best = z }
    }
    // the Mudborn: shot at whenever nothing's in the trench or close; aimed at its glowing wounds
    if (boss && boss.in <= 0 && (!best || (best.state !== 'trench' && best.d > 12))) {
      const g = pick(MUDBORN.standOff)
      if (g !== held) { held = g; shotT = 0.6; return }
      if (held.mag <= 0) {
        if (held.spare > 0) { reloadT = reloadTime(held); return }
        if (spend(RACKS.boxCost)) { held.spare = GUNS[held.id].spare; shotT = 3; return }
        return
      }
      const def = GUNS[held.id]
      held.mag--
      shotT = def.interval + M.aim
      const pellets = def.pellets ?? 1
      const hits = pellets > 1 ? Math.round(pellets * 0.25) : rnd() < M.hit ? 1 : 0
      const weak = rnd() < M.head * 1.2
      boss.hp -= bossDamage(gunDamage(def, 'torso', MUDBORN.standOff) * hits, weak) * (buffs.on('sharp') ? 3 : 1)
      if (boss.hp <= 0) { boss = null; earn(MUDBORN.pay, 'drop'); takeDrop('resupply'); takeDrop('sharp') }
      else if (hits) earn(PAY.hit)
      return
    }
    if (!best) {
      // nothing to shoot: top up the magazine
      if (held.mag < GUNS[held.id].mag && held.spare > 0) reloadT = reloadTime(held)
      return
    }
    const dist = best.state === 'trench' ? Math.abs(best.x - me.x) : best.d + 1
    const g = pick(dist)
    if (g !== held) { held = g; shotT = 0.6; return } // swapping guns
    if (held.mag <= 0) {
      if (held.spare > 0) { reloadT = reloadTime(held); return }
      if (spend(RACKS.boxCost)) { held.spare = GUNS[held.id].spare; shotT = 3; return } // run to an ammo box
      return
    }
    const def = GUNS[held.id]
    held.mag--
    shotT = def.interval / (buffs.on('rapid') && (held.id === 'rifle' || held.id === 'shotgun') ? def.interval / 0.2 : 1) + M.aim
    const pellets = def.pellets ?? 1
    const hits = pellets > 1 ? Math.round(pellets * Math.max(0.1, Math.min(1, 1.1 - dist / 22)) * (rnd() < M.hit ? 1 : 0.25)) : rnd() < M.hit ? 1 : 0
    if (!hits) return
    // a Stalker out front jinks aside when aimed at (Step 53): half the shots miss it
    if (best.kind === 'stalker' && best.state === 'advance' && rnd() < 0.5) return
    const sharp = buffs.on('sharp')
    if (rnd() < M.head * (pellets > 1 ? 0.5 : 1) || sharp) { if (!sharp && plated(best, 'head', gunDamage(def, 'torso', dist))) return earn(PAY.hit); return kill(best, 'head', held.id, true) }
    const limb = rnd() < 0.3
    if (plated(best, limb ? 'limb' : 'torso', gunDamage(def, 'torso', dist) * hits)) return earn(PAY.hit)
    for (let i = 0; i < hits; i++) best.hp -= limb ? gunDamage(def, 'limb', dist) * ZOMBIES.limbShare : gunDamage(def, 'torso', dist)
    if (best.hp <= 0) kill(best, limb ? 'limb' : 'torso', held.id, true)
    else earn(PAY.hit)
  }

  const breakActions = () => {
    // free top-up of spare ammo, a couple of fresh men, and spending
    for (const g of guns) g.spare = Math.max(g.spare, GUNS[g.id].spare)
    let n = 2
    for (const m of men) if (!m.alive && n-- > 0) { m.alive = true; m.hp = SQUAD.hp; m.ammo = SQUAD.mag; m.reload = 0 }
    let t = WAVES.breakSec - 2
    if (M.repairs) {
      for (let i = 0; i < BARRICADE.xs.length && t > 0; i++) {
        t -= Math.abs(BARRICADE.xs[i] - me.x) / 4 / 3 // a little walking
        while (bar.layers[i] < BARRICADE.segments && t > BARRICADE.repair) {
          const r = bar.repair(i, wave, PAY.board)
          if (r > 0) earn(r)
          t -= BARRICADE.repair
        }
      }
    }
    while (bought < M.buys.length) {
      const b = M.buys[bought]
      let ok = false
      if (b === 'mask') { ok = pay - M.reserve >= GAS_ROUND.maskPrice && spend(GAS_ROUND.maskPrice); if (ok) mask = true }
      else if (b === 'ruin') { ok = pay - M.reserve >= RUIN.cost && spend(RUIN.cost); if (ok) ruinOpen = true }
      else if (b in GUNS) {
        const id = b as GunId
        if (id === 'mg' && !ruinOpen) { bought++; continue }
        const price = RACKS.price[id as 'mg']
        ok = pay - M.reserve >= price && spend(price)
        if (ok) {
          const g: Held = { id, mag: GUNS[id].mag, spare: GUNS[id].spare }
          if (guns.length >= tonics.effects({ carry: RACKS.carry }).carry) guns.splice(guns.findIndex((h) => h.id !== 'rifle' || guns.length === 1), 1, g)
          else guns.push(g)
          held = g
        }
      } else {
        const id = b as TonicId
        ok = pay - M.reserve >= TONICS.list[id].cost && tonics.buy(id, spend, true) === 'drunk'
      }
      if (!ok) break
      bought++
    }
  }

  while (me.alive && wave <= MAX_WAVES) {
    time += DT
    buffs.update(DT)
    // ---- waves
    if (inBreak) {
      breakT -= DT
      if (breakT <= 0) startWave()
    } else {
      spawnT -= DT
      const alive = zs.filter((z) => z.hp > 0).length
      if (queue.length && spawnT <= 0 && alive < maxAliveFor(wave, maxAlive)) {
        spawn()
        spawnT = isBig(wave) ? WAVES.bigGap : WAVES.spawnGap[0] + rnd() * (WAVES.spawnGap[1] - WAVES.spawnGap[0])
      }
      // the Mudborn's attacks
      if (boss) {
        boss.in -= DT
        if (boss.in <= 0 && me.alive && down < 0) {
          boss.bomb -= DT; boss.lash -= DT; boss.call -= DT
          if (boss.bomb <= 0) { boss.bomb = bombGap(boss.hp / boss.max) + 1.4; const d = rnd() * MUDBORN.bomb.radius * 1.8; const k = splashDamage(d); if (k > 0) hurt(me, k, 'mudborn' as Kind) }
          if (boss.lash <= 0) { boss.lash = MUDBORN.lash.every + MUDBORN.lash.warn; if (rnd() < 0.35) { hurt(me, MUDBORN.lash.damage, 'mudborn' as Kind); shotT = Math.max(shotT, MUDBORN.lash.hold * 0.5) } } // most of the time you duck the warning
          if (boss.call <= 0) { boss.call = MUDBORN.call.every + MUDBORN.call.turn; queue.unshift(...Array.from({ length: MUDBORN.call.count }, () => 'crawler' as Kind)); spawnT = 0 }
        }
        // the men on the step shoot at it
        if (boss.in <= 0) for (const m of men) if (m.alive && rnd() < DT * MUDBORN.squad.rate) boss.hp -= bossDamage(MUDBORN.squad.damage, rnd() < MUDBORN.squad.weak)
        if (boss && boss.hp <= 0) { boss = null; takeDrop('resupply'); takeDrop('sharp') }
      }
      if (!queue.length && alive === 0 && !boss) {
        if (wave >= MAX_WAVES) break
        if (gasRound) takeDrop('resupply')
        inBreak = true; breakT = WAVES.breakSec
        zs.length = 0
        breakActions()
      }
    }
    // ---- you: health back, down and up again
    if (down >= 0) {
      down -= DT
      if (reviveAt >= 0 && time >= reviveAt) { down = -1; reviveAt = -1; me.hp = DOWN.reviveHp }
      else if (down <= 0) { me.alive = false; if (cause === 'survived') cause = 'bled out'; break }
    } else if (time - lastHurt > PLAYER.regenAfter) me.hp = Math.min(PLAYER.hp, me.hp + DT * PLAYER.regen)
    // a gas round's gas (Step 52): slowly hurts a player with no mask
    if (gasRound && !inBreak && !mask && down < 0) { gasT += DT; const g = roundGas(gasT); if (g > 0) { gasOwed += GAS_ROUND.dps * (g / GAS_ROUND.level) * DT; if (gasOwed >= 2) { hurt(me, gasOwed, 'gasbag'); gasOwed = 0 } } }
    playerShoots()

    // ---- the squad
    for (const m of men) {
      if (!m.alive) continue
      if (m.reload > 0) { m.reload -= DT; if (m.reload <= 0) m.ammo = SQUAD.mag; continue }
      m.next -= DT
      if (m.next > 0) continue
      let best: Z | null = null, bd = 1e9
      for (const z of zs) {
        if (z.hp <= 0) continue
        const dx = z.x - m.x, dz = z.state === 'trench' ? 0.5 : z.d + 0.5
        const d = Math.hypot(dx, dz)
        if (d > SQUAD.range || Math.abs(dx) > 22 + d * 0.3) continue
        if (d < bd) { bd = d; best = z }
      }
      if (!best) { m.next = 0.5; continue }
      m.ammo--
      m.next = SQUAD.interval[0] + rnd() * (SQUAD.interval[1] - SQUAD.interval[0])
      if (m.ammo <= 0) m.reload = SQUAD.reload
      if (rnd() > squadHitChance(bd, m.skill, best.crawling)) continue
      const part = squadHitPart(rnd())
      const dmg = squadDamage(part)
      if (plated(best, part, dmg)) continue
      if (part === 'head') kill(best, 'head', 'rifle', false)
      else { best.hp -= part === 'limb' ? dmg * ZOMBIES.limbShare : dmg; if (best.hp <= 0) kill(best, part, 'rifle', false) }
    }

    // ---- the zombies
    for (const z of zs) {
      if (z.hp <= 0) continue
      z.cool -= DT
      // blows land 0.38 s after the swing
      if (z.blow) { z.blow.t -= DT; if (z.blow.t <= 0) { const w = z.blow.who; if (w.alive && Math.abs(w.x - z.x) < 1.5 && (z.state === 'trench' || z.state === 'tear')) hurt(w, blowDamage(z.kind, z.crawling), z.kind); z.blow = null } }
      if (z.kind === 'stalker' && z.state === 'advance' && z.d <= STALKER.pounceAt && me.alive && down < 0) {
        // the Stalker (Step 53) pounces on you: bites while you fight it off, then it's thrown down beside you
        hurt(me, STALKER.pin.dps * (0.5 + STALKER.pin.mash * 0.35), 'stalker')
        z.state = 'trench'; z.x = me.x + 1.3; z.goal = -1; z.cool = STALKER.pin.thrown
        continue
      }
      if (z.kind === 'howler' && z.state === 'advance' && (z.howls ?? 0) < HOWLER.screams) {
        // the Howler (Step 50): walks in to its distance, then screams every so often, calling more from the fog
        const keep = (HOWLER.keep[0] + HOWLER.keep[1]) / 2
        if (z.d > keep) z.d -= z.speed * DT
        z.howlT = (z.howlT ?? 3) - DT
        if (z.howlT <= 0 && z.d < HOWLER.keep[1] + 12) {
          z.howlT = HOWLER.every; z.howls = (z.howls ?? 0) + 1
          const n = howlCalls(rnd())
          for (let i = 0; i < n; i++) queue.unshift(rnd() < HOWLER.callRunners ? 'runner' : 'shambler')
        }
        continue
      }
      if (z.state === 'advance') {
        let slow = 1
        if (!z.crawling) for (const w of LINE.wire) if (Math.abs(z.d - w) < LINE.wireDepth) slow = z.kind === 'tank' ? ZOMBIES.wireSlow.tank : ZOMBIES.wireSlow.normal
        const sp = z.crawling ? (z.kind === 'crawler' ? ZOMBIES.crawl.crawler : ZOMBIES.crawl.other) : z.speed
        z.d -= sp * slow * DT
        if (z.goal >= 0) z.x += Math.sign(BARRICADE.xs[z.goal] - z.x) * Math.min(Math.abs(BARRICADE.xs[z.goal] - z.x), sp * 0.12 * DT * 3)
        if (z.d <= 0.4) {
          if (z.goal >= 0 && Math.abs(z.x - BARRICADE.xs[z.goal]) > 0.6) z.x = BARRICADE.xs[z.goal] // shuffles along to it
          if (z.goal >= 0 && z.helmet !== undefined) { while (!bar.broken(z.goal)) bar.tear(z.goal) } // the Brute's charge (Step 54)
          if (z.goal >= 0) { z.state = 'tear'; z.t = 0 } else { z.state = 'climb'; z.t = 0 }
        }
      } else if (z.state === 'tear') {
        if (bar.broken(z.goal)) { z.state = 'climb'; z.t = 0; continue }
        z.t += DT
        if (z.t >= tearTime(z.crawling ? 'crawler' : z.kind)) { z.t = 0; bar.tear(z.goal) }
      } else if (z.state === 'climb') {
        const k = (z.goal >= 0 ? BARRICADE.gapClimb : BARRICADE.wallClimb) * (z.kind === 'runner' ? LINE.runnerClimb : z.crawling ? LINE.crawlClimb : 1)
        z.t += DT * k
        if (z.t >= LINE.wallClimb) { z.state = 'trench'; z.goal = -1 }
      } else {
        // along the trench to the nearest defender (you count as nearer)
        let tgt: Defender | null = null, bd = 1e9
        for (const d of defenders()) { const dist = Math.abs(d.x - z.x) / d.lure; if (dist < bd) { bd = dist; tgt = d } }
        if (!tgt) continue
        const dx = tgt.x - z.x
        const sp = z.crawling ? ZOMBIES.crawl.other : z.speed
        if (z.kind === 'gasbag' && Math.abs(dx) < GAS.reach) { kill(z, 'body', 'gas', false); continue } // it bursts on them
        if (z.helmet !== undefined) { // the Brute charges along the trench (Step 54)
          z.chargeCool = (z.chargeCool ?? 0) - DT
          if (z.chargeCool <= 0 && Math.abs(dx) >= BRUTE.charge.from[0] && Math.abs(dx) <= BRUTE.charge.from[1]) {
            z.chargeCool = BRUTE.charge.cool + BRUTE.charge.roar
            z.x = tgt.x - Math.sign(dx) * 0.9
            if (rnd() < 0.6) { hurt(tgt, BRUTE.charge.damage, z.kind); if (tgt === me) shotT = Math.max(shotT, BRUTE.charge.knock) } // 40% of the time it's sidestepped
            continue
          }
        }
        if (Math.abs(dx) > 1.0) z.x += Math.sign(dx) * Math.min(Math.abs(dx) - 0.9, sp * DT)
        else if (z.cool <= 0 && !z.blow) { z.cool = ZOMBIES.hitEvery[z.kind]; z.blow = { t: 0.38, who: tgt } }
      }
    }
  }
  return { wave: me.alive ? wave : wave, earned, spent, cause: me.alive ? 'survived' : cause, kills }
}

// ------------------------------------------------------------------ the report
interface Summary { name: string; n: number; median: number; p10: number; p90: number; min: number; max: number; earned: number; spent: number; kills: number; causes: string; reached: (r: number) => number }

/** Play n games of one model and sum them up. */
export function summarise(name: string, n: number): Summary {
  const rs: Result[] = []
  for (let i = 0; i < n; i++) rs.push(playGame(name))
  const w = rs.map((r) => r.wave).sort((a, b) => a - b)
  const q = (f: number) => w[Math.min(w.length - 1, Math.floor(f * w.length))]
  const mean = (f: (r: Result) => number) => Math.round(rs.reduce((s, r) => s + f(r), 0) / rs.length)
  const causes: Record<string, number> = {}
  for (const r of rs) causes[r.cause] = (causes[r.cause] ?? 0) + 1
  const cs = Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([c, k]) => `${c} ${Math.round((k / n) * 100)}%`).join(', ')
  return { name, n, median: q(0.5), p10: q(0.1), p90: q(0.9), min: w[0], max: w[w.length - 1], earned: mean((r) => r.earned), spent: mean((r) => r.spent), kills: mean((r) => r.kills), causes: cs, reached: (r) => rs.filter((x) => x.wave >= r).length / n }
}

/** `npm run sim -- report 50`: reference/balance.md's tables (markdown) for the idle and steady players. */
function report(n: number): void {
  const out: string[] = []
  out.push(`Simulated with \`npm run sim -- report ${n}\` (${n} games per model, seed ${seed}, waves capped at ${MAX_WAVES}).`, '')
  out.push('| model | median round reached | 10% | 90% | min-max | Pay earned | Pay spent | your kills | what got you |', '|---|---|---|---|---|---|---|---|---|')
  const ss = ['idle', 'steady'].map((m) => summarise(m, n))
  for (const s of ss) out.push(`| ${s.name} | ${s.median} | ${s.p10} | ${s.p90} | ${s.min}-${s.max} | ${s.earned} | ${s.spent} | ${s.kills} | ${s.causes} |`)
  out.push('', 'Share of games still going at the start of each round (rising difficulty should make this fall off smoothly):', '')
  const rounds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
  out.push(`| round | ${rounds.join(' | ')} |`, `|---|${rounds.map(() => '---').join('|')}|`)
  for (const s of ss) out.push(`| ${s.name} | ${rounds.map((r) => `${Math.round(s.reached(r) * 100)}%`).join(' | ')} |`)
  out.push('', 'The rounds themselves (src/game/rules/rounds.ts):', '')
  out.push('| round | zombies | tanks | runners | health x | shambler health | max up at once (phone: medium) |', '|---|---|---|---|---|---|---|')
  for (const r of [1, 2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50]) out.push(`| ${r} | ${roundSize(r)} | ${tanksIn(r)} | ${Math.round(runnerShare(r) * 100)}% | ${healthMul(r).toFixed(3)} | ${Math.round(ZOMBIES.hp.shambler * healthMul(r))} | ${maxAliveFor(r, WAVES.maxAlive.medium)} |`)
  console.log(out.join('\n'))
}

function main(): void {
  // Step 87: a difficulty id anywhere in the arguments plays on it (default Hot Sector); 'diffs' compares all three
  let args = process.argv.slice(2)
  const diffs = args[0] === 'diffs'
  if (diffs) args = args.slice(1)
  const d = args.find((a) => (DIFFICULTY_IDS as string[]).includes(a))
  if (d) { setDifficulty(d); args = args.filter((a) => a !== d) }
  if (diffs) {
    const n = Number(args[0] ?? 200); seed = Number(args[1] ?? 1)
    console.log(`Hold the Line by difficulty: ${n} games each, seed ${seed}`)
    console.log('difficulty     model    median [10%  90%]')
    for (const id of DIFFICULTY_IDS) {
      setDifficulty(id)
      for (const name of ['idle', 'steady', 'good']) { const s0 = seed; const s = summarise(name, n); seed = s0; console.log(`${DIFFICULTY[id].name.padEnd(14)} ${name.padEnd(8)} ${String(s.median).padStart(6)} [${String(s.p10).padStart(3)} ${String(s.p90).padStart(4)}]`) }
    }
    return
  }
  const which = args[0] && args[0] !== 'all' ? [args[0]] : Object.keys(PLAYER_MODELS)
  const n = Number(args[1] ?? 200)
  seed = Number(args[2] ?? 1)
  if (args[3]) MAX_WAVES = Number(args[3])
  if (args[0] === 'report') return report(n)
  console.log(`Hold the Line, simulated on ${difficulty().name}: ${n} games per model (seed ${seed}; waves are capped at ${MAX_WAVES})`)
  console.log('model    waves reached: median  [10%  90%]  min-max   | Pay earned  spent  | your kills | what got you')
  for (const name of which) {
    if (!PLAYER_MODELS[name]) { console.log(`no model "${name}" (models: ${Object.keys(PLAYER_MODELS).join(', ')})`); process.exitCode = 1; continue }
    const s = summarise(name, n)
    console.log(`${name.padEnd(8)} ${String(s.median).padStart(21)}  [${String(s.p10).padStart(3)} ${String(s.p90).padStart(4)}]  ${String(s.min).padStart(3)}-${String(s.max).padEnd(4)} | ${String(s.earned).padStart(10)} ${String(s.spent).padStart(6)}  | ${String(s.kills).padStart(10)} | ${s.causes}`)
  }
}

if (process.argv[1] && process.argv[1].endsWith('sim.ts')) main()

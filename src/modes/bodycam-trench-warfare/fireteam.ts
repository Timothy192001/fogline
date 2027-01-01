import * as THREE from 'three'
import { clamp } from './assault.ts'
import { screens, station } from './front.ts'
import { EXITS, EXIT_HALF } from './line.ts'
import type { TrenchState } from './registry.ts'
import type { SquadRig } from './squadRig.ts'
import type { Viewer } from '../bodycam-trial/zombieBrain.ts'

type Target = TrenchState['zombies'][number]
interface Rifleman extends Viewer {
  rig: SquadRig
  yaw: number
  reload: number
  stagger: number
  stride: number
}

function sound(sound: 'step' | 'rifle', at: THREE.Vector3) {
  window.dispatchEvent(new CustomEvent('bodycam-trench:infantry', { detail: { sound, at } }))
}

export function fireteam(state: TrenchState, rigs: SquadRig[], shoot: (target: Target, from: THREE.Vector3) => void) {
  const run = state.reclaim!
  const { player, assault, camera } = state
  const men: Rifleman[] = rigs.map((rig, i) => ({
    rig, ...station(i, player.position.z), yaw: 0, fx: 0, fz: 1, reload: 0.5 + i * 0.21, stagger: 0, stride: 0,
  }))
  const muzzle = new THREE.Vector3(), chest = new THREE.Vector3()

  // Riflemen cover their own lanes first. Check the ridge of every shell
  // hole at trigger time, not for every potential pairing on every frame.
  function nearest(m: Rifleman) {
    let best: Target | undefined, distance = 29
    for (const t of state.zombies) {
      if (!t.alive) continue
      const p = t.root.position
      const d = Math.hypot(p.x - m.x, p.z - m.z) + Math.abs(p.x - m.x) * 0.55
      if (d < distance) { best = t; distance = d }
    }
    return best
  }

  function clear(m: Rifleman, p: THREE.Vector3) {
    if (screens(m, p, player.position) || men.some(other => other !== m && screens(m, p, other))) return false
    return assault.visible(muzzle, chest.copy(p).setY(p.y + 1.15))
  }

  function update(dt: number) {
    const field = assault.field, p = player.position
    const advance = run.phase === 'fighting' || run.phase === 'won'
    for (const [i, m] of men.entries()) {
      const { rig } = m
      m.stagger = Math.max(0, m.stagger - dt)
      const target = run.outside && !m.stagger && advance ? nearest(m) : undefined
      const mark = target?.root.position
      const slot = station(i, p.z)
      // When the wearer goes down the ladder, secure the flank from above.
      // Walk around the cuts where the sap ramps break the parapet.
      if (!run.outside) {
        slot.x = -1.9 - i * 2.8
        slot.z = p.z + (i % 2 ? 1 : -1) * (1 + i)
        if (EXITS.some(z => Math.abs(z - m.z) < EXIT_HALF + 3)) slot.x = Math.min(-4.1, slot.x)
      }
      const dx = slot.x - m.x, dz = slot.z - m.z, d = Math.hypot(dx, dz)
      const speed = advance && !m.stagger && d > 0.18
        ? Math.min(3.9, d * 2) * field.slow(m.x, m.z) : 0
      if (speed) {
        m.x += dx / d * speed * dt
        m.z += dz / d * speed * dt
      }
      // Yield the lane when the player passes a shoulder.
      const ax = m.x - p.x, az = m.z - p.z, gap = Math.hypot(ax, az)
      if (gap < 0.87) {
        m.x += (gap > 0.01 ? ax / gap : 1) * (0.87 - gap)
        m.z += az / Math.max(0.01, gap) * (0.87 - gap)
      }
      const y = field.height(m.x, m.z)
      const aim = mark && speed < 1.45
      const desired = aim ? Math.atan2(mark.x - m.x, mark.z - m.z)
        : speed ? Math.atan2(dx, dz) : run.outside ? 0 : Math.PI / 2
      const angle = Math.atan2(Math.sin(desired - m.yaw), Math.cos(desired - m.yaw))
      m.yaw += clamp(angle, -dt * 5, dt * 5)
      m.fx = Math.sin(m.yaw)
      m.fz = Math.cos(m.yaw)
      const pitch = aim ? Math.atan2(mark.y + 1.15 - (y + 1.44), Math.hypot(mark.x - m.x, mark.z - m.z)) : 0
      if (advance) m.reload -= dt
      if (target && aim && Math.abs(angle) < 0.08 && m.reload <= 0) {
        muzzle.set(m.x, y + 1.44, m.z)
        if (clear(m, mark)) {
          m.reload = 2.45 + Math.random() * 1.4
          rig.fire()
          sound('rifle', muzzle.clone())
          if (Math.random() < 0.59) shoot(target, muzzle)
        } else m.reload = 0.22
      }
      rig.pose(m.x, y, m.z, m.yaw, speed, dt, !!aim, camera.position, pitch)
      m.stride += speed * dt
      if (m.stride >= 1.02) {
        m.stride %= 1.02
        if (gap < 6) sound('step', rig.root.position)
      }
    }
  }

  return {
    men,
    update,
    blocks(from: THREE.Vector3, to: THREE.Vector3) {
      return men.some(m => screens(from, to, m.rig.root.position))
    },
    reset() {
      men.forEach((m, i) => Object.assign(m, station(i, player.position.z),
        { yaw: 0, reload: 0.5 + i * 0.21, stagger: 0, stride: 0 }))
    },
    // A close soldier can draw a runner off. A hit interrupts the soldier's
    // next shot and lets the attacker push through towards the wearer.
    intercept(x: number, z: number) {
      let best: Rifleman | undefined
      let distance = Math.min(4.5, Math.hypot(player.position.x - x, player.position.z - z))
      for (const m of men) {
        const d = Math.hypot(m.x - x, m.z - z)
        if (!m.stagger && d < distance) { best = m; distance = d }
      }
      return best
    },
    dispose() { rigs.forEach(rig => rig.dispose()) },
  }
}

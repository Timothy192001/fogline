// Zombie senses, the game side (plan Step 46). Rules: rules/perception.ts. Here: how visible the player is right
// now (fog, flares, shooting, fire, stance and where they stand), and with ?debug the sight cones of the 5 nearest
// zombies (red: it has seen you; yellow: it hasn't).
import * as THREE from 'three'
import { SIGHT, type Visibility } from './rules/perception.ts'
import { T } from './map.ts'
import type { Zombie } from './zombie.ts'

/** The player's visibility from where they are and what's going on. */
export function playerVisibility(o: { fog: number; flare: number; flashAgo: number; fireGlow: number; crouched: boolean; pos: THREE.Vector3 }): Visibility {
  const p = o.pos
  const inTrench = p.z > T.front // behind the front wall: the fire trench, the lines behind it, the dugout
  const onStep = inTrench && p.z < T.stepEdge && p.y > T.step - 0.15
  return { fog: o.fog, flare: o.flare, flashAgo: o.flashAgo, fireGlow: o.fireGlow, crouched: o.crouched, hidden: inTrench && (!onStep || o.crouched), onStep }
}

const N = 5
const ARC = 8

/** ?debug: the sight cones of the nearest zombies, as lines on the ground. */
export class SightCones {
  private lines: THREE.LineSegments
  private pos: Float32Array
  private col: Float32Array

  constructor(scene: THREE.Scene) {
    const verts = N * (2 + ARC) * 2
    this.pos = new Float32Array(verts * 3)
    this.col = new Float32Array(verts * 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, fog: false }))
    this.lines.frustumCulled = false
    this.lines.renderOrder = 10
    scene.add(this.lines)
  }

  update(zs: Zombie[], from: THREE.Vector3, range: number): void {
    const near = zs.filter((z) => z.alive && z.c.root.visible).sort((a, b) => a.pos.distanceToSquared(from) - b.pos.distanceToSquared(from)).slice(0, N)
    let k = 0
    const half = ((SIGHT.cone / 2) * Math.PI) / 180
    const put = (x: number, y: number, z: number, r: number, g: number, b: number) => {
      this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z
      this.col[k * 3] = r; this.col[k * 3 + 1] = g; this.col[k * 3 + 2] = b
      k++
    }
    for (const z of near) {
      const [r, g, b] = z.aware > 0 ? [1, 0.2, 0.15] : [1, 0.85, 0.2]
      const y = z.pos.y + 0.15, h = z.heading
      const at = (a: number, d: number): [number, number] => [z.pos.x + Math.sin(h + a) * d, z.pos.z + Math.cos(h + a) * d]
      for (const a of [-half, half]) { const [x, zz] = at(a, range); put(z.pos.x, y, z.pos.z, r, g, b); put(x, y, zz, r, g, b) }
      for (let i = 0; i < ARC; i++) {
        const [x0, z0] = at(-half + (2 * half * i) / ARC, range), [x1, z1] = at(-half + (2 * half * (i + 1)) / ARC, range)
        put(x0, y, z0, r, g, b); put(x1, y, z1, r, g, b)
      }
    }
    this.lines.geometry.setDrawRange(0, k)
    this.lines.geometry.attributes.position.needsUpdate = true
    this.lines.geometry.attributes.color.needsUpdate = true
  }
}

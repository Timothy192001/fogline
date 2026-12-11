// Orders from HQ (plan Step 84): what you see. The lost patrol is three men huddled in a shell hole round a
// shaded lamp (one merged mesh and the lamp); got moving, they stand and walk back to the line and are gone. The
// dispatch case is a small leather case in the crashed plane's cockpit until you take it. Rules: rules/hq.ts.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { outsideHeight, T } from './map.ts'
import { HQ } from './rules/hq.ts'

/** Where the dispatch case lies (in the plane wreck, rules/raids.ts site 'plane'). */
export const DISPATCH_AT: [number, number] = [37.4, -70.2]

export class HqScene {
  readonly patrol = new THREE.Group()
  readonly case: THREE.Mesh
  private lamp: THREE.MeshBasicMaterial
  private men: THREE.Mesh
  private time = 0
  private walk = -1

  constructor(scene: THREE.Scene) {
    this.patrol.name = 'lost-patrol'
    const parts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4, x = Math.cos(a) * 0.9, z = Math.sin(a) * 0.9
      // huddled: a short greatcoat lump, a head, a tin hat
      const body = new THREE.CapsuleGeometry(0.24, 0.42, 3, 6).translate(x, 0.45, z)
      const head = new THREE.SphereGeometry(0.12, 6, 5).translate(x * 0.92, 0.92, z * 0.92)
      const hat = new THREE.CylinderGeometry(0.2, 0.22, 0.04, 8).translate(x * 0.92, 1.03, z * 0.92)
      for (const g of [body, head, hat]) { g.deleteAttribute('uv'); parts.push(g.index ? g.toNonIndexed() : g) }
    }
    this.men = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ color: 0x4a4434, roughness: 0.95 }))
    this.men.castShadow = true
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffb860 })
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), this.lamp)
    lamp.position.set(0, 0.2, 0)
    this.patrol.add(this.men, lamp)
    this.patrol.visible = false
    this.case = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.1), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.7 }))
    this.case.name = 'dispatch-case'
    this.case.position.set(DISPATCH_AT[0], outsideHeight(DISPATCH_AT[0], DISPATCH_AT[1]) + 0.75, DISPATCH_AT[1])
    this.case.rotation.set(0.2, 0.6, 0.1)
    this.case.visible = false
    scene.add(this.patrol, this.case)
  }

  /** The patrol waits at HQ.patrolSpots[spot] (null: none tonight). */
  showPatrol(spot: number | null): void {
    this.walk = -1
    this.patrol.visible = spot !== null
    if (spot === null) return
    const [x, z] = HQ.patrolSpots[spot]!
    this.patrol.position.set(x, outsideHeight(x, z) - 0.2, z)
    this.men.scale.set(1, 1, 1)
  }

  /** Got moving: they stand and walk to the line. */
  goHome(): void { this.walk = 0; this.men.scale.set(1, 1.35, 1) }

  update(dt: number): void {
    if (!this.patrol.visible) return
    this.time += dt
    this.lamp.color.setRGB(1, 0.62 + Math.sin(this.time * 13) * 0.05 + Math.sin(this.time * 5.3) * 0.06, 0.32)
    if (this.walk < 0) return
    this.walk += dt
    const p = this.patrol.position, dz = T.front - 2 - p.z
    if (dz < 0.5 || this.walk > 40) { this.patrol.visible = false; return }
    p.z += Math.min(dz, 1.3 * dt)
    p.y = outsideHeight(p.x, p.z) + Math.abs(Math.sin(this.walk * 6)) * 0.05
  }
}

// Realism stage 15 (A2, feet): contact shadows. A soft dark patch under each foot, so a shoe sits on the ground
// instead of hovering over it: the sun's shadow map is too coarse (and on Medium too soft) to show the thin dark
// line where a sole meets the floor, and at night under a single moon there is often no shadow there at all.
// One instanced mesh draws every foot in the scene (one draw call); a lifted foot's patch fades and grows.
import * as THREE from 'three'
import type { Character } from './character.ts'

export const CONTACT = {
  /** Patch size under a planted foot (m): along the foot, across it. */
  length: 0.46,
  width: 0.27,
  /** Darkness of a planted foot's patch (0..1). */
  dark: 0.6,
  /** Foot height above the ground (m) at which the patch is gone. */
  fade: 0.28,
  /** Beyond this distance from the camera nobody sees it (m). */
  range: 30,
  /** Most feet drawn. */
  max: 96,
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3()
const _e = new THREE.Euler()

export class FootContacts {
  readonly mesh: THREE.InstancedMesh

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    // a black patch, alpha = darkness. A plain shader of its own (Holdfast restyles every standard material,
    // which would undo an onBeforeCompile patch), the soft oval worked out from the UVs (no texture)
    const mat = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; varying float vK;
        // the patch is flat, so its vertical scale is free: it carries the darkness (an extra per-instance attribute
        // is mishandled by some drivers)
        void main() { vUv = uv; vK = length(instanceMatrix[1].xyz); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying float vK;
        void main() { float d = length(vUv - 0.5) * 2.0; float k = pow(clamp(1.0 - d, 0.0, 1.0), 0.75) * vK; gl_FragColor = vec4(0.0, 0.0, 0.0, k); }`,
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.InstancedMesh(geo, mat, CONTACT.max)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1 // on the ground, under everyone
    this.mesh.name = 'foot-contacts'
  }

  /** Each frame, after everyone has been posed: the people to stand on the ground; `ground` = floor height under a point. */
  update(cam: THREE.Camera, ground: (x: number, z: number) => number, people: Iterable<Character | null | undefined>): void {
    let n = 0
    const cx = cam.position.x, cz = cam.position.z
    for (const c of people) {
      if (!c || !c.root.visible || !c.root.parent) continue
      const r = c.root.position
      if (Math.hypot(r.x - cx, r.z - cz) > CONTACT.range) continue
      for (const s of ['l', 'r']) {
        if (n >= CONTACT.max) break
        const foot = c.bones.get(`foot_${s}`), ball = c.bones.get(`ball_${s}`)
        if (!foot || !ball) continue
        foot.getWorldPosition(_p)
        ball.getWorldPosition(_t)
        const gy = ground((_p.x + _t.x) / 2, (_p.z + _t.z) / 2)
        // the sole is ~ankle height below the ankle joint: lift = how far the lower of heel / toe is off the floor
        const lift = Math.max(0, Math.min(_p.y - 0.085, _t.y - 0.03) - gy)
        const k = Math.max(0, 1 - lift / CONTACT.fade)
        if (k <= 0.02) continue
        const yaw = Math.atan2(_t.x - _p.x, _t.z - _p.z)
        const grow = 1 + (1 - k) * 0.6
        _q.setFromEuler(_e.set(0, yaw, 0))
        _s.set(CONTACT.width * grow, k * CONTACT.dark, CONTACT.length * grow)
        _m.compose(_t.set((_p.x * 0.45 + _t.x * 0.55), gy + 0.028, (_p.z * 0.45 + _t.z * 0.55)), _q, _s)
        this.mesh.setMatrixAt(n, _m)
        n++
      }
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

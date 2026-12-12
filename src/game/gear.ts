// Kit worn on top of the body, made in code (original shapes, no outside models):
// a steel helmet with a wide brim, a soft field cap, a wool scarf. Fixed to the head / neck bones.
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'

export interface Gear {
  helmet?: boolean
  cap?: boolean
  scarf?: string
  armoured?: boolean
}

let helmetGeo: THREE.BufferGeometry | null = null
let helmetFarGeo: THREE.BufferGeometry | null = null
let helmetMat: THREE.MeshStandardMaterial | null = null

/** A shallow steel bowl with a wide flat brim and a rolled edge (generic WW1-era shape). */
function helmetGeometry(far = false): THREE.BufferGeometry {
  if (far && helmetFarGeo) return helmetFarGeo
  if (!far && helmetGeo) return helmetGeo
  // profile from the crown (x = 0) out to the brim edge, y up; metres
  const pts: THREE.Vector2[] = []
  const crownR = 0.104, crownH = 0.088
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (Math.PI / 2)
    // a fuller dome than a half-ellipse: flatter top, steeper sides
    pts.push(new THREE.Vector2(Math.pow(Math.sin(a), 0.8) * crownR, Math.pow(Math.cos(a), 1.25) * crownH))
  }
  pts.push(new THREE.Vector2(crownR + 0.006, -0.006))
  pts.push(new THREE.Vector2(crownR + 0.036, -0.02)) // brim slopes down
  pts.push(new THREE.Vector2(crownR + 0.043, -0.027)) // rolled rim
  pts.push(new THREE.Vector2(crownR + 0.04, -0.032))
  pts.push(new THREE.Vector2(crownR + 0.032, -0.027))
  pts.push(new THREE.Vector2(crownR + 0.004, -0.013)) // underside back to the bowl
  pts.push(new THREE.Vector2(crownR - 0.006, -0.006))
  // Step 97: far away (setDetail 'far', engine/character.ts) a helmet of 12 sides and every other crown point
  const g = new THREE.LatheGeometry(far ? pts.filter((_, i) => i > 12 || i % 2 === 0) : pts, far ? 12 : 40)
  // slightly oval (longer front to back), like the real thing
  g.scale(1.0, 1.0, 1.1)
  g.computeVertexNormals()
  if (far) helmetFarGeo = g
  else helmetGeo = g
  return g
}

function helmetMaterial(): THREE.MeshStandardMaterial {
  if (helmetMat) return helmetMat
  // WW1 steel helmet: matt khaki paint with sand mixed in (grainy, not shiny), a few small mud smears and
  // chips worn to bare steel along the rolled rim. Everything is drawn wrapped left-right, so there is no seam
  // where the texture meets itself round the back of the dome. Texture rows: top = brim edge, bottom = crown.
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  const wrap = (draw: (ox: number) => void) => { draw(0); draw(-256); draw(256) }
  x.fillStyle = '#65614a'
  x.fillRect(0, 0, 256, 256)
  // broad, soft unevenness in the paint
  for (let i = 0; i < 40; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, r = 14 + Math.random() * 22
    const shade = Math.random() < 0.5 ? 'rgba(86,78,58,0.16)' : 'rgba(66,68,50,0.16)'
    wrap((ox) => { x.fillStyle = shade; x.beginPath(); x.arc(px + ox, py, r, 0, 7); x.fill() })
  }
  // sand grain in the paint: fine light and dark specks
  for (let i = 0; i < 7000; i++) {
    const v = Math.random()
    x.fillStyle = v > 0.55 ? `rgba(150,140,110,${0.10 + Math.random() * 0.12})` : `rgba(38,36,26,${0.10 + Math.random() * 0.12})`
    const r = 0.4 + Math.random() * 0.8
    const px = Math.random() * 256, py = Math.random() * 256
    x.fillRect(px, py, r, r)
  }
  // a few small mud smears, mostly low on the dome and on the brim
  for (let i = 0; i < 12; i++) {
    const px = Math.random() * 256, py = Math.random() * 90, rx = 4 + Math.random() * 8, ry = 2 + Math.random() * 4, rot = Math.random() * 3
    const col = `rgba(104,88,64,${0.25 + Math.random() * 0.25})`
    wrap((ox) => { x.fillStyle = col; x.beginPath(); x.ellipse(px + ox, py, rx, ry, rot, 0, 7); x.fill() })
  }
  // chips worn to dull steel along the rolled rim
  for (let i = 0; i < 110; i++) {
    const px = Math.random() * 256, py = 26 + Math.random() * 30, w = 1 + Math.random() * 4, h = 0.6 + Math.random() * 1.6
    const col = `rgba(146,142,128,${0.45 + Math.random() * 0.35})`
    wrap((ox) => { x.fillStyle = col; x.fillRect(px + ox, py, w, h) })
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  helmetMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.08, side: THREE.DoubleSide })
  return helmetMat
}

function capMesh(): THREE.Object3D {
  const g = new THREE.Group()
  const wool = new THREE.MeshStandardMaterial({ color: 0x4f4a33, roughness: 0.95 })
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.1, 0.07, 24, 1), wool)
  crown.scale.z = 1.12
  crown.position.y = 0.01
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.113, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), wool)
  top.scale.set(1.04, 0.35, 1.16)
  top.position.y = 0.045
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.006, 20, 1, false, -Math.PI / 2.6, Math.PI / 1.3),
    new THREE.MeshStandardMaterial({ color: 0x2a2219, roughness: 0.6 }))
  peak.position.set(0, -0.02, 0.06)
  peak.rotation.x = 0.18
  g.add(crown, top, peak)
  return g
}

function scarfMesh(colour: string): THREE.Mesh {
  // a slimmer, flatter wool wrap; the recipe colour is pulled toward khaki-olive wool so it never reads as
  // a black tube under the dark sky
  const g = new THREE.TorusGeometry(0.074, 0.019, 8, 28)
  g.rotateX(Math.PI / 2)
  g.scale(1.1, 0.8, 1.0)
  const c = new THREE.Color(colour).lerp(new THREE.Color(0x7a7152), 0.55)
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 1 }))
  return m
}

// ------------------------------------------------------------------ Step 86: helmet covers (medal unlocks)
/** Tim: each cover's look: base colour, then fine weave / net / crust drawn over it. */
export const HELMET_COVERS: Record<string, { base: string; weave?: string; net?: string; crust?: string; roughness: number }> = {
  helm_sacking: { base: '#7d6c4c', weave: 'rgba(40,32,20,0.35)', roughness: 0.95 },
  helm_scrim: { base: '#5d5a44', net: 'rgba(28,26,18,0.75)', weave: 'rgba(120,104,76,0.25)', roughness: 0.92 },
  helm_mud: { base: '#4b3d2b', crust: 'rgba(122,104,78,0.55)', roughness: 0.98 },
}
const coverMats = new Map<string, THREE.MeshStandardMaterial>()
function coverMaterial(id: string): THREE.MeshStandardMaterial {
  const def = HELMET_COVERS[id]
  if (!def) return helmetMaterial()
  let m = coverMats.get(id)
  if (m) return m
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  x.fillStyle = def.base; x.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 2500; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,210,0.06)'; x.fillRect(Math.random() * 128, Math.random() * 128, 1, 1) }
  if (def.weave) { x.fillStyle = def.weave; for (let i = 0; i < 128; i += 3) { x.fillRect(i, 0, 1, 128); x.fillRect(0, i + 1, 128, 1) } }
  if (def.net) { x.strokeStyle = def.net; x.lineWidth = 1.4; for (let i = -128; i < 256; i += 14) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.moveTo(i + 128, 0); x.lineTo(i, 128); x.stroke() } }
  if (def.crust) for (let i = 0; i < 60; i++) { x.fillStyle = def.crust; x.beginPath(); x.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 9, 1 + Math.random() * 5, Math.random() * 3, 0, 7); x.fill() }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: def.roughness, metalness: 0, side: THREE.DoubleSide })
  coverMats.set(id, m)
  return m
}

/** Put a helmet cover on the helmet under `root` (the player's own body only: squad men keep the plain paint). */
export function coverHelmet(root: THREE.Object3D, cover: string): void {
  root.traverse((o) => { if (o.userData.helmet && o instanceof THREE.Mesh) o.material = coverMaterial(cover) })
}

/** Thin leather chin strap hanging from the helmet's sides, under the chin (helmet-local metres). */
function chinStrap(): THREE.Mesh {
  const g = new THREE.TorusGeometry(0.088, 0.0035, 4, 18, Math.PI)
  g.rotateZ(Math.PI) // arc hangs downward
  g.scale(1, 1.05, 1)
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.7 }))
  m.position.set(0, -0.055, 0.03)
  m.rotation.x = -0.45 // bottom of the loop swings forward under the chin
  return m
}

/** Put the character's kit on (call right after loading, before any animation plays). */
export function dress(c: Character, gear: Gear): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  c.model.updateMatrixWorld(true)
  const head = c.bones.get('Head')
  const neck = c.bones.get('neck_01')
  if (head && (gear.helmet || gear.cap)) {
    // top of the skull: the skin mesh's highest point (in the bind pose, before any animation)
    let top = (c.meta.builtHeight ?? c.meta.height) * c.model.scale.y
    const all = [...c.detail.high, ...c.detail.low, ...c.detail.far]
    const skinMesh = c.detail.high.find((m) => (m.material as THREE.Material).name === 'mh_skin')
    if (skinMesh) {
      skinMesh.computeBoundingBox()
      const bb = skinMesh.boundingBox!.clone().applyMatrix4(skinMesh.matrixWorld)
      top = c.root.worldToLocal(new THREE.Vector3(0, bb.max.y, 0)).y
    }
    // short hair is hidden under the helmet / cap (it would poke through)
    for (const m of all) if ((m.material as THREE.Material).name.includes('hair')) { m.visible = false; m.userData.hidden = true }
    const hp = head.getWorldPosition(new THREE.Vector3())
    const thing = gear.helmet ? new THREE.Mesh(helmetGeometry(), helmetMaterial()) : capMesh()
    if (gear.helmet) thing.userData.helmet = true // Step 86: coverHelmet() finds it
    if (gear.helmet) { thing.userData.farGeo = helmetGeometry(true); const strap = chinStrap(); strap.userData.nearOnly = true; thing.add(strap) } // Step 97: lighter far
    thing.traverse((o) => { o.castShadow = true; o.userData.gear = true })
    // crown just above the top of the skull, centred over the head, a touch forward
    const local = c.root.worldToLocal(hp.clone())
    thing.position.set(local.x, top - (gear.helmet ? 0.072 : 0.06), local.z + 0.006)
    thing.rotation.x = gear.helmet ? -0.06 : -0.1
    c.root.add(thing)
    head.attach(thing)
    out.push(thing)
  }
  if (neck && gear.scarf) {
    const s = scarfMesh(gear.scarf)
    const np = c.root.worldToLocal(neck.getWorldPosition(new THREE.Vector3()))
    s.position.set(np.x, np.y + 0.02, np.z + 0.005)
    s.castShadow = true
    s.userData.gear = true
    c.root.add(s)
    neck.attach(s)
    out.push(s)
  }
  return out
}

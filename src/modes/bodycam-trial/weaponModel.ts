// Procedural first-person kit for the Bodycam Trial: grey tactical gloves on
// dark sleeves, and a compact polymer-frame pistol with a rail light. Original
// shapes throughout (no maker's marks). Built once, a few dozen draw calls:
// everything that never moves relative to its parent is baked into one mesh
// per material.
//
// Gun space (see weaponAnim.ts): origin at the top of the grip, bore along -Z
// above it, +Y up, +X to the shooter's right.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { layoutSleeve, sleeveGrain, sleeveIndex, SLEEVE_VERTICES, type Vec, type Wrist } from './armSleeve.ts'
import {
  CLOTH, clothColour, clothFragmentHead, clothNormal, clothVertexBody, clothVertexHead, type ClothName,
} from './viewmodelCloth.ts'
import { GRIP, WEAPON } from './weaponAnim.ts'

// ---------------------------------------------------------------- shading

/** Uniforms shared by every viewmodel material. The kit is a few centimetres
 * from the lens and from the body light, so scene lighting alone either blows
 * it out or loses it. These add a soft bounce from whatever the beam is
 * hitting, the muzzle flash lighting the hands, and a highlight shoulder. */
export interface ViewmodelLook {
  fill: { value: THREE.Color }
  fillDir: { value: THREE.Vector3 }
  glow: { value: number }
  glowPos: { value: THREE.Vector3 }
  glowColor: { value: THREE.Color }
  cap: { value: number }
}

export function createLook(): ViewmodelLook {
  return {
    fill: { value: new THREE.Color(1.05, 1.0, 0.92) },
    // View space: from above, ahead and a little to the left (ceiling and
    // walls the beam lights), so one side of each arm falls into shade.
    fillDir: { value: new THREE.Vector3(-0.5, 0.75, -0.42).normalize() },
    glow: { value: 0 },
    glowPos: { value: new THREE.Vector3(0, -0.1, -0.5) },
    glowColor: { value: new THREE.Color(1, 0.62, 0.3) },
    cap: { value: 0.32 },
  }
}

function viewmodelMaterial(look: ViewmodelLook, params: THREE.MeshStandardMaterialParameters, cloth?: ClothName) {
  const m = new THREE.MeshStandardMaterial({ fog: false, ...params })
  m.onBeforeCompile = shader => {
    shader.uniforms.vmFill = look.fill
    shader.uniforms.vmFillDir = look.fillDir
    shader.uniforms.vmGlow = look.glow
    shader.uniforms.vmGlowPos = look.glowPos
    shader.uniforms.vmGlowColor = look.glowColor
    shader.uniforms.vmCap = look.cap
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 vmFill, vmFillDir, vmGlowPos, vmGlowColor;
        uniform float vmGlow, vmCap;
        // Lights carried on the body (the chest or rail light, a muzzle flash
        // light) sit centimetres from the gloves: their raw falloff would
        // either blind the kit or leave it black depending on which side of
        // the gun they're mounted. The kit gets their spill from vmFill instead.
        float vmFar(vec3 lightPos) { return smoothstep(0.45, 0.9, length(lightPos)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
      .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',
        'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= vmFar( pointLight.position );')
      .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );',
        'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= vmFar( spotLight.position );')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // Wrapped bounce light so creases between fingers stay readable.
          float wrap = 0.5 + 0.5 * dot(normal, vmFillDir);
          reflectedLight.indirectDiffuse += material.diffuseColor * vmFill * ${cloth ? '(0.07 + 1.1 * wrap * wrap * wrap)' : '(0.12 + wrap * wrap)'};
          reflectedLight.indirectSpecular += material.specularColor * vmFill * 0.35 * wrap;
          // Muzzle flash: a hot point just ahead of the slide.
          vec3 toFlash = vmGlowPos + vViewPosition;
          float d = length(toFlash);
          float facing = 0.25 + 0.75 * max(dot(normal, toFlash / max(d, 1e-4)), 0.0);
          vec3 flash = vmGlowColor * vmGlow * facing / (1.0 + 60.0 * d * d);
          reflectedLight.directDiffuse += material.diffuseColor * flash;
          reflectedLight.directSpecular += material.specularColor * flash * 0.5;
        }`)
      .replace('#include <opaque_fragment>', `
        // Shoulder the highlights: a lamp centimetres away must not clip the gloves to white.
        // The flash lifts the ceiling so it can still light the gloves up.
        float vmTop = vmCap + 0.9 * vmGlow / (1.0 + vmGlow);
        outgoingLight = vmTop * (vec3(1.0) - exp(-outgoingLight / vmTop));
        #include <opaque_fragment>`)
    if (!cloth) return
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${clothVertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${clothVertexBody}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${clothFragmentHead}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${clothColour(CLOTH[cloth])}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${clothNormal}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Loose fibres have no glancing shine. Without this a flash down the hall
        // draws a white line round the edge of the arms.
        material.specularColor *= ${(CLOTH[cloth].sheen * 2).toFixed(3)};
        material.specularF90 = ${CLOTH[cloth].sheen.toFixed(3)};`)
  }
  m.customProgramCacheKey = () => `bodycam-viewmodel-v2-${cloth ?? 'plain'}`
  return m
}

/** Tileable value noise, for the grip stipple bump map. */
function noiseTexture(size: number, seed: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  let s = seed >>> 0
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
  const grid = new Float32Array(size * size).map(() => rand())
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = grid[y * size + x] * 0.45 + grid[((y + 1) % size) * size + ((x + 1) % size)] * 0.25
      const b = Math.max(0, Math.min(255, Math.round(v * 255)))
      data.set([b, b, b, 255], (y * size + x) * 4)
    }
  }
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export interface Kit {
  glove: THREE.MeshStandardMaterial
  armour: THREE.MeshStandardMaterial
  sleeve: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  polymer: THREE.MeshStandardMaterial
  dark: THREE.MeshBasicMaterial
  brass: THREE.MeshStandardMaterial
  copper: THREE.MeshStandardMaterial
  tritium: THREE.MeshBasicMaterial
  lens: THREE.MeshBasicMaterial
  textures: THREE.Texture[]
  look: ViewmodelLook
}

export function createKit(look: ViewmodelLook): Kit {
  const stipple = noiseTexture(64, 97)
  stipple.repeat.set(14, 14)
  const vm = (p: THREE.MeshStandardMaterialParameters, cloth?: ClothName) => viewmodelMaterial(look, p, cloth)
  return {
    // Charcoal gloves over a darker jacket: one low silhouette, with the pads
    // and creases still separable.
    glove: vm({ color: 0x3f3d39, roughness: 0.88, metalness: 0 }, 'knit'),
    armour: vm({ color: 0x1a1b1c, roughness: 0.55, metalness: 0 }, 'rubber'),
    sleeve: vm({ color: 0x33342c, roughness: 0.95, metalness: 0, defines: { USE_CLOTH_GRAIN: '' } }, 'twill'),
    steel: vm({ color: 0x45484c, roughness: 0.42, metalness: 0.5 }),
    polymer: vm({ color: 0x1f2021, roughness: 0.72, metalness: 0, bumpMap: stipple, bumpScale: 0.5 }),
    dark: new THREE.MeshBasicMaterial({ color: 0x050505, fog: false }),
    brass: vm({ color: 0xb08a48, roughness: 0.32, metalness: 0.9 }),
    copper: vm({ color: 0x9a5a35, roughness: 0.35, metalness: 0.85 }),
    tritium: new THREE.MeshBasicMaterial({ color: 0x5fe07a, fog: false }),
    lens: new THREE.MeshBasicMaterial({ color: 0xf1f4ff, fog: false }),
    textures: [stipple],
    look,
  }
}

// ---------------------------------------------------------------- baking

/** Merge every mesh under `root` (except those under `keep`) into one mesh per
 * material, in root's space. The originals' geometries are disposed. */
function bake(root: THREE.Object3D, keep: THREE.Object3D[] = []): THREE.Group {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const kept = new Set<THREE.Object3D>()
  for (const k of keep) k.traverse(o => kept.add(o))
  root.traverse(o => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || kept.has(mesh)) return
    let g = mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld))
    if (g.index) g = g.toNonIndexed()
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
    const m = mesh.material as THREE.Material
    if (!byMaterial.has(m)) byMaterial.set(m, [])
    byMaterial.get(m)!.push(g)
    mesh.geometry.dispose()
  })
  const out = new THREE.Group()
  for (const [material, list] of byMaterial) {
    const merged = mergeGeometries(list, false)
    list.forEach(g => g.dispose())
    if (merged) out.add(new THREE.Mesh(merged, material))
  }
  return out
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  return m
}
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.999)
/** Give corners in the same place one normal, weighted by the faces round them.
 * Rounded boxes come unindexed and capsules have a seam, so computeVertexNormals
 * alone leaves a reshaped one looking like cut stone. */
function smooth(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal, sums = new Map<string, THREE.Vector3>()
  const keys: string[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e6)).join()
    keys.push(key)
    if (!sums.has(key)) sums.set(key, new THREE.Vector3())
  }
  const corner = (i: number) => g.index ? g.index.getX(i) : i
  for (let i = 0; i < (g.index ?? p).count; i += 3) {
    const [i0, i1, i2] = [corner(i), corner(i + 1), corner(i + 2)]
    a.fromBufferAttribute(p, i0)
    const face = b.fromBufferAttribute(p, i1).sub(a).cross(c.fromBufferAttribute(p, i2).sub(a))
    for (const k of [i0, i1, i2]) sums.get(keys[k])!.add(face)
  }
  keys.forEach((key, i) => {
    a.copy(sums.get(key)!).normalize()
    n.setXYZ(i, a.x, a.y, a.z)
  })
}
/** Capsule along -Z from the origin, `length` between cap centres. */
function bone(radius: number, length: number, tip = 1) {
  const g = new THREE.CapsuleGeometry(radius, length, 4, 10).rotateX(Math.PI / 2).translate(0, 0, -length / 2)
  if (tip !== 1) {
    // Taper toward the tip.
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (tip - 1) * Math.min(1, Math.max(0, -p.getZ(i) / length))
      p.setX(i, p.getX(i) * k)
      p.setY(i, p.getY(i) * k)
    }
    smooth(g)
  }
  return g
}

// ---------------------------------------------------------------- hands

export interface Hand {
  root: THREE.Group
  /** Fingers (0 open .. 1 fist) and thumb (0 out .. 1 across the palm). */
  pose(curl: number, thumb: number, index?: number): void
  /** Trigger finger joints, if left articulated. */
  index: THREE.Group[]
}

const FINGERS = [
  // x offset from palm centre toward the thumb, base z, lengths, radius
  { x: 0.027, z: -0.084, len: [0.043, 0.027, 0.021], r: 0.0099 },
  { x: 0.009, z: -0.087, len: [0.047, 0.03, 0.022], r: 0.0102 },
  { x: -0.009, z: -0.085, len: [0.044, 0.028, 0.021], r: 0.0098 },
  { x: -0.026, z: -0.079, len: [0.035, 0.022, 0.018], r: 0.0088 },
]

/** One gloved hand. Hand space: wrist at the origin, fingers along -Z, back of
 * the hand +Y. `side` is +1 for the left hand (thumb toward +X), -1 for the right.
 * A non-articulated hand is baked in its starting pose except the trigger finger. */
export function buildHand(kit: Kit, side: 1 | -1, articulated: boolean, curl = 0.3, thumbCurl = 0.2): Hand {
  const root = new THREE.Group()
  root.name = side === 1 ? 'Left glove' : 'Right glove'
  const body = new THREE.Group()
  root.add(body)
  // Palm: slightly wedge shaped, thicker at the heel.
  const palm = rbox(0.08, 0.03, 0.088, 0.012)
  {
    const p = palm.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      p.setX(i, p.getX(i) * (1 + z * 0.9))
      if (p.getY(i) < 0) p.setY(i, p.getY(i) * (1 + 3.2 * Math.max(0, z)))
      // Thumb side of the heel bulges (thenar pad).
      if (p.getX(i) * side > 0.01 && p.getY(i) < 0) p.setY(i, p.getY(i) - 0.004)
    }
    smooth(palm)
  }
  body.add(mesh(palm, kit.glove, 0, 0, -0.046))
  // Moulded knuckle guard and the padded back panel.
  body.add(mesh(rbox(0.074, 0.011, 0.024, 0.005), kit.armour, 0, 0.0165, -0.078))
  body.add(mesh(rbox(0.06, 0.007, 0.038, 0.003), kit.armour, -side * 0.002, 0.0155, -0.038, 0.06, 0, 0))
  for (let i = 0; i < 4; i++) {
    body.add(mesh(rbox(0.016, 0.006, 0.012, 0.0025), kit.armour, side * (0.027 - i * 0.0177), 0.0125, -0.103 - (i === 1 ? 0.003 : 0), -0.2, 0, 0))
  }
  // Cuff with a hook-and-loop strap, short enough to end inside the sleeve.
  const cuff = new THREE.CylinderGeometry(0.0335, 0.031, 0.034, 20, 1, true).rotateX(Math.PI / 2).scale(1.12, 0.78, 1)
  body.add(mesh(cuff, kit.glove, 0, -0.002, 0.013))
  // Rounded heel, closing the cuff against the palm.
  body.add(mesh(new THREE.SphereGeometry(0.031, 18, 10).scale(1.12, 0.78, 0.6), kit.glove, 0, -0.002, -0.003))
  body.add(mesh(rbox(0.05, 0.006, 0.02, 0.003), kit.armour, -side * 0.006, 0.0245, 0.006, 0, 0, side * 0.08))

  const chains: THREE.Group[][] = []
  FINGERS.forEach(f => {
    let parent: THREE.Object3D = body
    const joints: THREE.Group[] = []
    f.len.forEach((len, j) => {
      const joint = new THREE.Group()
      if (j === 0) joint.position.set(side * f.x, -0.001, f.z)
      else joint.position.z = -f.len[j - 1]
      const r = f.r * (1 - j * 0.07)
      joint.add(new THREE.Mesh(bone(r, len, j === 2 ? 0.92 : 0.97), kit.glove))
      // Seam pads on the back of the first two segments.
      if (j < 2) joint.add(mesh(rbox(r * 1.3, r * 0.5, len * 0.55, r * 0.25), kit.armour, 0, r * 0.85, -len * 0.5))
      parent.add(joint)
      joints.push(joint)
      parent = joint
    })
    chains.push(joints)
  })
  // Thumb: from the heel of the palm, forward and out.
  const thumbRoot = new THREE.Group()
  thumbRoot.position.set(side * 0.03, -0.01, -0.024)
  thumbRoot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(side * 0.62, -0.22, -0.75).normalize())
  body.add(thumbRoot)
  const thumb: THREE.Group[] = []
  {
    let parent: THREE.Object3D = thumbRoot
    ;[0.036, 0.03, 0.025].forEach((len, j) => {
      const joint = new THREE.Group()
      if (j) joint.position.z = -[0.036, 0.03][j - 1]
      joint.add(new THREE.Mesh(bone(0.0122 - j * 0.0012, len, j === 2 ? 0.9 : 1), kit.glove))
      if (j === 1) joint.add(mesh(rbox(0.013, 0.005, 0.016, 0.002), kit.armour, 0, 0.0105, -len * 0.5))
      parent.add(joint)
      thumb.push(joint)
      parent = joint
    })
  }

  function pose(curl: number, t: number, index = curl) {
    chains.forEach((joints, i) => {
      // Outer fingers close a little more than inner ones.
      const c = i === 0 ? index : curl * (1 + i * 0.04)
      joints[0].rotation.x = -c * 1.5
      joints[1].rotation.x = -c * 1.62
      joints[2].rotation.x = -c * 1.05
      // Fingers draw together as they close.
      joints[0].rotation.y = side * (1.5 - i) * 0.07 * (1 - c * 0.8)
    })
    thumb[0].rotation.set(-0.25 * t, side * 0.35 * t, 0)
    thumb[1].rotation.set(-0.15 * t, side * 0.55 * t, 0)
    thumb[2].rotation.set(-0.1 * t, side * 0.5 * t, 0)
  }
  pose(curl, thumbCurl)

  let index: THREE.Group[] = []
  if (!articulated) {
    // Bake everything but the trigger finger.
    index = chains[0]
    const baked = bake(body, [index[0]])
    const indexRoot = index[0]
    indexRoot.updateMatrix()
    root.remove(body)
    root.add(baked, indexRoot)
    // index[0] sat directly under body, whose transform is identity.
    disposeTree(body, indexRoot)
  }
  const result: Hand = {
    root,
    index,
    pose(curl, t, idx = curl) {
      if (articulated) pose(curl, t, idx)
      else {
        index[0].rotation.x = -idx * 1.5
        index[1].rotation.x = -idx * 1.62
        index[2].rotation.x = -idx * 1.05
      }
    },
  }
  return result
}


const TRENCH_FINGERS = [
  // Anatomically proportioned gloved fingers (metres): index, middle, ring, pinky.
  { x: 0.022, z: -0.072, len: [0.034, 0.022, 0.017], r: 0.0074 },
  { x: 0.0075, z: -0.075, len: [0.037, 0.024, 0.018], r: 0.0077 },
  { x: -0.0075, z: -0.073, len: [0.034, 0.022, 0.017], r: 0.0074 },
  { x: -0.021, z: -0.068, len: [0.027, 0.018, 0.014], r: 0.0066 },
]

/** Sculpted tactical gloved hand for Bodycam Trench Zombies: slender tapered
 * phalanges, flush knuckle armour, natural wrap curl without self-intersection,
 * and a forward-resting thumb that stays below the pistol slide. */
export function buildTrenchHand(kit: Kit, side: 1 | -1, articulated: boolean, curl = 0.8, thumbCurl = 0.35): Hand {
  const root = new THREE.Group()
  root.name = side === 1 ? 'Left glove' : 'Right glove'
  const body = new THREE.Group()
  root.add(body)

  // Contoured palm: slimmer profile that seats cleanly against the grip panels.
  const palm = rbox(0.068, 0.024, 0.076, 0.009)
  {
    const p = palm.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      p.setX(i, p.getX(i) * (1 + z * 0.7))
      if (p.getY(i) < 0) p.setY(i, p.getY(i) * (1 + 2.2 * Math.max(0, z)))
      if (p.getX(i) * side > 0.008 && p.getY(i) < 0) p.setY(i, p.getY(i) - 0.003)
    }
    palm.computeVertexNormals()
  }
  body.add(mesh(palm, kit.glove, 0, 0, -0.039))
  // Low-profile carbon knuckle ridge and dorsal reinforcement panel.
  body.add(mesh(rbox(0.062, 0.0075, 0.018, 0.0035), kit.armour, 0, 0.0125, -0.067))
  body.add(mesh(rbox(0.048, 0.005, 0.03, 0.0025), kit.armour, -side * 0.002, 0.012, -0.034, 0.04, 0, 0))
  // Wrist cuff tucked neatly into the sleeve hem.
  const cuff = new THREE.CylinderGeometry(0.0285, 0.0265, 0.03, 20, 1, true).rotateX(Math.PI / 2).scale(1.12, 0.76, 1)
  body.add(mesh(cuff, kit.glove, 0, -0.001, 0.012))
  body.add(mesh(new THREE.SphereGeometry(0.0265, 16, 10).scale(1.12, 0.76, 0.55), kit.glove, 0, -0.001, -0.002))
  body.add(mesh(rbox(0.042, 0.0045, 0.016, 0.002), kit.armour, -side * 0.004, 0.0195, 0.005, 0, 0, side * 0.06))

  const chains: THREE.Group[][] = []
  TRENCH_FINGERS.forEach(f => {
    let parent: THREE.Object3D = body
    const joints: THREE.Group[] = []
    f.len.forEach((len, j) => {
      const joint = new THREE.Group()
      if (j === 0) joint.position.set(side * f.x, -0.001, f.z)
      else joint.position.z = -f.len[j - 1]
      const r = f.r * (1 - j * 0.08)
      joint.add(new THREE.Mesh(bone(r, len, j === 2 ? 0.84 : 0.94), kit.glove))
      // Flush knuckle strip on the proximal phalanx only, avoiding bulky blobs.
      if (j === 0) joint.add(mesh(rbox(r * 1.15, r * 0.32, len * 0.44, r * 0.16), kit.armour, 0, r * 0.86, -len * 0.45))
      parent.add(joint)
      joints.push(joint)
      parent = joint
    })
    chains.push(joints)
  })

  // Thumb anchored at the base of the palm, aimed forward along the frame
  // (never sticking straight up above the pistol slide).
  const thumbRoot = new THREE.Group()
  thumbRoot.position.set(side * 0.025, -0.008, -0.024)
  thumbRoot.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(side * 0.16, -0.22, -0.96).normalize(),
  )
  body.add(thumbRoot)
  const thumb: THREE.Group[] = []
  {
    let parent: THREE.Object3D = thumbRoot
    const lens = [0.027, 0.023, 0.018]
    lens.forEach((len, j) => {
      const joint = new THREE.Group()
      if (j) joint.position.z = -lens[j - 1]
      joint.add(new THREE.Mesh(bone(0.0092 - j * 0.0009, len, j === 2 ? 0.84 : 0.94), kit.glove))
      if (j === 1) joint.add(mesh(rbox(0.009, 0.003, 0.011, 0.0014), kit.armour, 0, 0.0076, -len * 0.5))
      parent.add(joint)
      thumb.push(joint)
      parent = joint
    })
  }

  function pose(c: number, t: number, idx = c) {
    chains.forEach((joints, i) => {
      if (i === 0 && side === -1) {
        // Right trigger finger: reaches forward along the trigger guard and curves onto the trigger.
        joints[0].rotation.set(-0.22 - idx * 0.42, -0.08, 0)
        joints[1].rotation.x = -0.35 - idx * 0.72
        joints[2].rotation.x = -0.2 - idx * 0.45
      } else {
        const f = c * (1 + i * 0.03)
        joints[0].rotation.x = -f * 1.12
        joints[1].rotation.x = -f * 1.24
        joints[2].rotation.x = -f * 0.64
        joints[0].rotation.y = side * (1.5 - i) * 0.045 * (1 - f * 0.65)
      }
    })
    // Thumb flexes gently palmward/inward, staying neatly below the slide.
    thumb[0].rotation.set(-0.28 * t, -side * 0.14 * t, 0)
    thumb[1].rotation.set(-0.24 * t, -side * 0.1 * t, 0)
    thumb[2].rotation.set(-0.18 * t, 0, 0)
  }
  pose(curl, thumbCurl)

  let index: THREE.Group[] = []
  if (!articulated) {
    index = chains[0]
    const baked = bake(body, [index[0]])
    const indexRoot = index[0]
    indexRoot.updateMatrix()
    root.remove(body)
    root.add(baked, indexRoot)
    disposeTree(body, indexRoot)
  }
  return {
    root,
    index,
    pose(c, t, idx = c) {
      if (articulated) pose(c, t, idx)
      else {
        index[0].rotation.set(-0.22 - idx * 0.42, -0.08, 0)
        index[1].rotation.x = -0.35 - idx * 0.72
        index[2].rotation.x = -0.2 - idx * 0.45
      }
    },
  }
}

/** Dispose geometry of meshes under `root` that weren't moved elsewhere. */
function disposeTree(root: THREE.Object3D, except: THREE.Object3D) {
  const skip = new Set<THREE.Object3D>()
  except.traverse(o => skip.add(o))
  root.traverse(o => {
    const m = o as THREE.Mesh
    if (m.isMesh && !skip.has(m)) m.geometry.dispose()
  })
}

export interface Sleeve {
  mesh: THREE.Mesh
  /** Lay the cloth from the glove to the elbow, both in the mesh's parent space. */
  lay(wrist: Wrist, elbow: Vec): void
}

/** Forearm in a dark jacket sleeve, reshaped as the wrist turns. `side` as in buildHand. */
export function buildSleeve(kit: Kit, side: 1 | -1): Sleeve {
  const geometry = new THREE.BufferGeometry()
  const moving = (size: number) =>
    new THREE.BufferAttribute(new Float32Array(SLEEVE_VERTICES * size), size).setUsage(THREE.DynamicDrawUsage)
  const position = moving(3), normal = moving(3), fold = moving(1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('fold', fold)
  geometry.setAttribute('grain', new THREE.BufferAttribute(sleeveGrain(side), 3))
  geometry.setIndex(new THREE.BufferAttribute(sleeveIndex(), 1))
  const mesh = new THREE.Mesh(geometry, kit.sleeve)
  mesh.name = 'sleeve'
  mesh.frustumCulled = false // the cloth moves, its bounds would not
  return {
    mesh,
    lay(wrist, elbow) {
      layoutSleeve(wrist, elbow, position.array as Float32Array, normal.array as Float32Array, fold.array as Float32Array)
      position.needsUpdate = normal.needsUpdate = fold.needsUpdate = true
    },
  }
}

// ---------------------------------------------------------------- pistol

export interface Pistol {
  root: THREE.Group
  slide: THREE.Group
  trigger: THREE.Object3D
  release: THREE.Object3D
  /** Seated magazine (shown when a magazine is in the well). */
  seated: THREE.Group
  /** The bore's exit, the ejection port, and the magazine's seated frame, in gun space. */
  muzzle: THREE.Vector3
  port: THREE.Vector3
  magSeat: THREE.Matrix4
}

const BORE = 0.036
const SLIDE = { w: 0.0245, top: 0.052, bottom: 0.021, rear: 0.032, front: -0.157 }

/** A magazine. Magazine space: top of the feed lips at the origin, body down -Y,
 * front toward -Z. `loaded` shows the top round. */
export function buildMagazine(kit: Kit, loaded: boolean): THREE.Group {
  const g = new THREE.Group()
  const body = rbox(0.0205, 0.112, 0.031, 0.006).translate(0, -0.056, 0.001)
  g.add(new THREE.Mesh(body, kit.steel))
  // Witness holes down the back.
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CircleGeometry(0.0018, 8), kit.dark, -0.01035, -0.03 - i * 0.017, 0.009, 0, -Math.PI / 2, 0))
  // Polymer base plate with a finger ledge at the front.
  g.add(mesh(rbox(0.0245, 0.011, 0.037, 0.0035), kit.polymer, 0, -0.1155, -0.0015))
  g.add(mesh(rbox(0.0235, 0.006, 0.008, 0.0025), kit.polymer, 0, -0.112, -0.0195))
  const top = new THREE.Group()
  top.add(mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0165, 10).rotateX(Math.PI / 2), kit.brass, 0, 0.004, 0.004))
  top.add(mesh(new THREE.SphereGeometry(0.0046, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), kit.copper, 0, 0.004, -0.0043))
  top.visible = loaded
  top.name = 'round'
  g.add(top)
  return g
}

export function buildPistol(kit: Kit): Pistol {
  const root = new THREE.Group()
  root.name = 'Pistol'

  // Frame: one bevelled side profile, extruded across the width.
  const frame = new THREE.Shape()
  const ax = Math.sin(GRIP.angle), ay = Math.cos(GRIP.angle)
  const P = (s: number, y: number) => new THREE.Vector2(s, y) // s = forward (-z)
  const pts = [
    P(-0.04, 0.019), P(0.152, 0.021), P(0.153, 0.004), P(0.082, 0.002),
    P(0.077, -0.004), P(0.073, -0.028), P(0.064, -0.034), P(0.03, -0.035), P(0.022, -0.03),
    P(0.022 - ax * 0.084, -0.03 - ay * 0.084),
    P(-0.03 - ax * 0.114, 0.006 - ay * 0.114),
    P(-0.03 - ax * 0.02, 0.006 - ay * 0.02),
    // Beavertail over the web of the hand.
    P(-0.044, 0.006), P(-0.05, 0.012),
  ]
  frame.setFromPoints(pts)
  // Finger grooves on the front strap.
  frame.holes.push(new THREE.Path([P(0.067, -0.004), P(0.062, -0.026), P(0.034, -0.028), P(0.028, -0.022), P(0.029, -0.004)].reverse()))
  const width = 0.0215
  const frameGeo = new THREE.ExtrudeGeometry(frame, { depth: width - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0016, bevelSegments: 2, curveSegments: 4 })
  frameGeo.rotateY(Math.PI / 2).translate(-(width - 0.004) / 2, 0, 0)
  const statics = new THREE.Group()
  statics.add(new THREE.Mesh(frameGeo, kit.polymer))
  // Grip panels: stippled, slightly proud of the frame.
  for (const s of [-1, 1]) {
    const panel = rbox(0.004, 0.068, 0.042, 0.0018)
    statics.add(mesh(panel, kit.polymer, s * 0.0112, -0.012 - ay * 0.05, 0.003 + ax * 0.05, -GRIP.angle, 0, 0))
  }
  // Accessory rail slots under the dust cover.
  for (let i = 0; i < 3; i++) statics.add(mesh(new THREE.BoxGeometry(0.019, 0.003, 0.004), kit.dark, 0, 0.0015, -0.1 - i * 0.012))
  // Slide stop lever and takedown on the left.
  statics.add(mesh(rbox(0.003, 0.005, 0.03, 0.0012), kit.steel, -0.0122, 0.017, -0.035))
  statics.add(mesh(rbox(0.003, 0.004, 0.008, 0.0012), kit.steel, -0.0122, 0.012, -0.075))
  // Barrel hood visible in the ejection port, and the barrel at the muzzle.
  statics.add(mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.04, 12).rotateX(Math.PI / 2), kit.steel, 0, BORE + 0.002, -0.022))
  statics.add(mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.16, 12).rotateX(Math.PI / 2), kit.steel, 0, BORE, -0.08))
  // Rail light: body, bezel, lens and the switch paddles.
  statics.add(mesh(rbox(0.024, 0.021, 0.07, 0.007), kit.polymer, 0, -0.0085, -0.123))
  statics.add(mesh(new THREE.CylinderGeometry(0.0128, 0.0118, 0.018, 18).rotateX(Math.PI / 2), kit.steel, 0, -0.0095, -0.163))
  statics.add(mesh(new THREE.CircleGeometry(0.0105, 18), kit.lens, 0, -0.0095, -0.1722, 0, Math.PI, 0))
  statics.add(mesh(new THREE.CircleGeometry(0.0105, 18), kit.lens, 0, -0.0095, -0.1721))
  for (const s of [-1, 1]) statics.add(mesh(rbox(0.005, 0.012, 0.014, 0.002), kit.armour, s * 0.0135, -0.006, -0.093))
  root.add(bake(statics))

  // Slide, moving part. Origin unchanged so its z offset is travel.
  const slide = new THREE.Group()
  slide.name = 'Slide'
  const slideBody = new THREE.Group()
  const sh = SLIDE.top - SLIDE.bottom, sl = SLIDE.rear - SLIDE.front, sz = (SLIDE.rear + SLIDE.front) / 2
  const body = rbox(SLIDE.w, sh, sl, 0.0035)
  {
    // Chamfered top edges and a nose that tapers.
    const p = body.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i)
      if (y > sh * 0.25) p.setX(i, p.getX(i) * (1 - (y - sh * 0.25) * 6))
      if (z < -sl * 0.42) p.setY(i, y - Math.max(0, -z - sl * 0.42) * 0.12 * Math.sign(y + sh * 0.5))
    }
    body.computeVertexNormals()
  }
  slideBody.add(mesh(body, kit.steel, 0, (SLIDE.top + SLIDE.bottom) / 2, sz))
  // Ejection port and the muzzle bore cut-out read as near black.
  slideBody.add(mesh(new THREE.BoxGeometry(0.0112, 0.0012, 0.034), kit.dark, 0.0045, SLIDE.top - 0.0001, -0.024))
  slideBody.add(mesh(new THREE.BoxGeometry(0.0013, 0.009, 0.034), kit.dark, SLIDE.w / 2 + 0.0002, SLIDE.top - 0.0055, -0.024))
  slideBody.add(mesh(new THREE.CircleGeometry(0.0046, 14), kit.dark, 0, BORE, SLIDE.front - 0.0002, 0, Math.PI, 0))
  // Cocking serrations, rear and front, both sides.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) slideBody.add(mesh(new THREE.BoxGeometry(0.0008, 0.019, 0.0016), kit.dark, s * (SLIDE.w / 2 + 0.0001), BORE - 0.001, 0.027 - i * 0.0036))
    for (let i = 0; i < 4; i++) slideBody.add(mesh(new THREE.BoxGeometry(0.0008, 0.016, 0.0014), kit.dark, s * (SLIDE.w / 2 - 0.0002), BORE - 0.002, -0.12 - i * 0.0034))
  }
  // Sights: rear notch with two dots, front post with one.
  for (const s of [-1, 1]) {
    slideBody.add(mesh(rbox(0.0072, 0.0068, 0.0075, 0.0012), kit.steel, s * 0.0062, SLIDE.top + 0.0032, 0.026))
    slideBody.add(mesh(new THREE.CircleGeometry(0.0011, 8), kit.tritium, s * 0.0062, SLIDE.top + 0.0045, 0.0298))
  }
  slideBody.add(mesh(rbox(0.0042, 0.0064, 0.006, 0.0012), kit.steel, 0, SLIDE.top + 0.003, -0.149))
  slideBody.add(mesh(new THREE.CircleGeometry(0.0012, 8), kit.tritium, 0, SLIDE.top + 0.0042, -0.1458))
  // Rear face.
  slideBody.add(mesh(new THREE.BoxGeometry(0.016, 0.02, 0.0008), kit.polymer, 0, BORE, SLIDE.rear + 0.0003))
  slide.add(bake(slideBody))
  root.add(slide)

  // Trigger: a curved blade on a pivot at the top of the guard.
  const trigger = new THREE.Group()
  trigger.position.set(0, -0.002, -0.052)
  trigger.add(mesh(rbox(0.0055, 0.022, 0.006, 0.002), kit.polymer, 0, -0.011, 0.002, -0.25, 0, 0))
  root.add(trigger)
  // Magazine release button, left side behind the guard.
  const release = mesh(rbox(0.004, 0.009, 0.009, 0.0018), kit.polymer, -0.0118, -0.009, -0.024)
  root.add(release)

  // Seated magazine frame: feed lips under the slide, axis down the grip.
  const seat = new THREE.Object3D()
  seat.position.set(0, -0.002, 0.004)
  seat.rotation.x = -GRIP.angle
  seat.updateMatrix()
  const seated = buildMagazine(kit, true)
  seated.name = 'Seated magazine'
  seated.applyMatrix4(seat.matrix)
  root.add(seated)

  return {
    root,
    slide,
    trigger,
    release,
    seated,
    muzzle: new THREE.Vector3(0, BORE, SLIDE.front - 0.004),
    port: new THREE.Vector3(0.012, SLIDE.top - 0.004, -0.024),
    magSeat: seat.matrix.clone(),
  }
}

export const SLIDE_TRAVEL = WEAPON.slideTravel

// ---------------------------------------------------------------- flash, smoke, brass

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  draw(g, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Muzzle flash seen from behind: a white-hot core, a yellow bloom and four to
 * six ragged petals. One texture per variant; rotated and scaled per shot. */
export function flashTextures(): THREE.Texture[] {
  const out: THREE.Texture[] = []
  for (let v = 0; v < 3; v++) {
    let s = 17 + v * 101
    const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
    out.push(canvasTexture(128, (g, n) => {
      const c = n / 2
      g.globalCompositeOperation = 'lighter'
      const petals = 4 + Math.floor(rand() * 3)
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2 + rand() * 0.6
        const len = c * (0.55 + rand() * 0.42), w = 0.17 + rand() * 0.15
        g.save()
        g.translate(c, c)
        g.rotate(a)
        const grad = g.createLinearGradient(0, 0, len, 0)
        grad.addColorStop(0, 'rgba(255,236,170,0.95)')
        grad.addColorStop(0.45, 'rgba(255,170,60,0.55)')
        grad.addColorStop(1, 'rgba(255,90,20,0)')
        g.fillStyle = grad
        g.beginPath()
        g.moveTo(0, -len * w * 0.35)
        g.quadraticCurveTo(len * 0.5, -len * w, len, 0)
        g.quadraticCurveTo(len * 0.5, len * w, 0, len * w * 0.35)
        g.fill()
        g.restore()
      }
      const core = g.createRadialGradient(c, c, 0, c, c, c * 0.5)
      core.addColorStop(0, 'rgba(255,255,245,1)')
      core.addColorStop(0.25, 'rgba(255,240,190,0.95)')
      core.addColorStop(0.6, 'rgba(255,170,70,0.35)')
      core.addColorStop(1, 'rgba(255,120,40,0)')
      g.fillStyle = core
      g.fillRect(0, 0, n, n)
    }))
  }
  return out
}

/** Side flame: a tapered tongue along +Y. */
export function flameTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    const grad = g.createLinearGradient(0, n, 0, 0)
    grad.addColorStop(0, 'rgba(255,245,210,1)')
    grad.addColorStop(0.35, 'rgba(255,190,80,0.7)')
    grad.addColorStop(1, 'rgba(255,90,20,0)')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(n * 0.5 - n * 0.22, n)
    g.quadraticCurveTo(n * 0.5 - n * 0.3, n * 0.4, n * 0.5, 0)
    g.quadraticCurveTo(n * 0.5 + n * 0.3, n * 0.4, n * 0.5 + n * 0.22, n)
    g.fill()
  })
}

export function smokeTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    let s = 5
    const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
    for (let i = 0; i < 14; i++) {
      const x = n * (0.3 + rand() * 0.4), y = n * (0.3 + rand() * 0.4), r = n * (0.12 + rand() * 0.2)
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, 'rgba(200,198,190,0.22)')
      grad.addColorStop(1, 'rgba(200,198,190,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, n, n)
    }
  })
}

/** Spent case (or a live round when `live`), long axis along Z. */
export function buildCase(kit: Kit, live: boolean): THREE.Group {
  const g = new THREE.Group()
  g.add(mesh(new THREE.CylinderGeometry(0.0047, 0.0047, 0.019, 10, 1, !live).rotateX(Math.PI / 2), kit.brass))
  if (live) g.add(mesh(new THREE.SphereGeometry(0.0046, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), kit.copper, 0, 0, -0.0095))
  return g
}

/** Soft round glow for the flash's bloom on the lens. */
export function haloTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
    grad.addColorStop(0, 'rgba(255,214,150,0.9)')
    grad.addColorStop(0.3, 'rgba(255,170,90,0.35)')
    grad.addColorStop(1, 'rgba(255,140,60,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, n, n)
  })
}

import * as T from 'three'
import { meterBeam } from './asylumMaterials.ts'
import { asylumRandom, receptionZ } from './asylumLayout.ts'
import { surfaceMaps, type Finish } from './asylumSurface.ts'

// Faded, narrow landscapes. Render at setup so no external textures, fonts
// or image loading are needed. The two panels share an atlas.
function landscapes() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 256
  const c = canvas.getContext('2d')!
  const rand = asylumRandom(480)
  for (let n = 0; n < 2; n++) {
    c.save()
    c.translate(384 * n, 0)
    c.beginPath()
    c.rect(0, 0, 384, 256)
    c.clip()
    const sky = c.createLinearGradient(0, 0, 0, 256)
    sky.addColorStop(0, '#463f37')
    sky.addColorStop(0.52, n ? '#c4a275' : '#b6aa8e')
    sky.addColorStop(1, '#332e29')
    c.fillStyle = sky
    c.fillRect(0, 0, 384, 256)
    for (let i = 0; i < 380; i++) {
      c.fillStyle = rand() > 0.5 ? '#eadac116' : '#27222114'
      c.fillRect(rand() * 384, rand() * 113, rand() * 96, rand() * 6)
    }
    for (let j = 0; j < 3; j++) {
      c.fillStyle = ['#776953', '#584f40', '#353129'][j]
      for (let i = 0; i < 384; i++) {
        const y = 113 + 22 * j + 19 * Math.sin(i * 0.018 + j + n * 3) + rand() * 5
        c.fillRect(i, y, 1, 175 - y)
      }
    }
    for (let k = 0; k < 48; k++) {
      const x = rand() * 384, y = 150 + rand() * 79
      const h = (0.2 + Math.abs(x - 192) / 180) * (rand() * 138 + 18)
      c.fillStyle = y > 190 ? '#201f19' : '#353129'
      c.fillRect(x, y - h, h * 0.033, h)
      for (let j = 0; j < 220; j++) {
        const t = rand() * 0.79
        c.fillRect(x + (rand() - 0.5) * t * h * 0.47, y - h + t * h, 4, 3)
      }
    }
    for (let j = 0; j < 24000; j++) {
      c.fillStyle = rand() > 0.5 ? '#ebcd8c19' : '#140e1244'
      c.fillRect(rand() * 384, rand() * 256, 1, rand() * 4)
    }
    c.restore()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

type Material = Finish | 'canvas' | 'iron' | 'brass' | 'glass' | 'linen' | 'lit' | 'scrap'
// Preserve the names used by impact sounds and wall stains. In particular
// the corridor's loose papers are a different surface from peeling wallpaper.
const surfaces: Partial<Record<Material, string>> = {
  oak: 'wood', parquet: 'wood', paper: 'wall', plaster: 'wall', stone: 'tile',
}
const periods: Record<Finish, number> = {
  parquet: 3.15, tile: 2.52, paper: 2.65, oak: 1.38, stone: 2.8, plaster: 3.6, blood: 1, water: 1,
}

function texture(data: Uint8Array<ArrayBuffer>, size: number) {
  const t = new T.DataTexture(data, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = 4
  t.generateMipmaps = t.needsUpdate = true
  return t
}

function finish(kind: Material, textures: T.Texture[], low: boolean) {
  const base = { vertexColors: true }
  switch (kind) {
    case 'iron': return new T.MeshStandardMaterial({ ...base, metalness: 0.51, roughness: 0.47 })
    case 'brass': return new T.MeshStandardMaterial({ ...base, metalness: 0.68, roughness: 0.31 })
    case 'glass': return new T.MeshStandardMaterial({ ...base, roughness: 0.14, metalness: 0.14 })
    case 'lit': return new T.MeshBasicMaterial({ ...base, side: T.DoubleSide })
    case 'linen':
    case 'scrap': return new T.MeshStandardMaterial({ ...base, roughness: 0.87 })
    case 'canvas': {
      const map = landscapes()
      textures.push(map)
      return new T.MeshStandardMaterial({ ...base, map, roughness: 0.63 })
    }
  }
  const { albedo, normal, size } = surfaceMaps(kind, low || kind === 'blood' || kind === 'water' ? 256 : 512)
  const map = texture(new Uint8Array(albedo.buffer), size)
  map.colorSpace = T.SRGBColorSpace
  const normalMap = texture(new Uint8Array(normal.buffer), size)
  // StandardMaterial samples green for roughness.
  const roughness = new Uint8Array(normal.length)
  for (let i = 0; i < normal.length; i += 4) roughness[i + 1] = normal[i + 3]
  const roughnessMap = texture(roughness, size)
  textures.push(map, normalMap, roughnessMap)
  return new T.MeshStandardMaterial({ ...base, map, normalMap, roughnessMap,
    alphaTest: kind === 'water' || kind === 'blood' ? 0.5 : 0 })
}

function batch() {
  return { indices: [] as number[], positions: [] as number[], normals: [] as number[],
    uvs: [] as number[], colors: [] as number[] }
}

/** Bake static transforms and metric UVs into one indexed mesh per finish
 * and collision class. No per-object render loop or per-plank draw calls. */
export function asylumBatch(root: T.Group, low: boolean) {
  const collections = [new Map<Material, ReturnType<typeof batch>>(), new Map<Material, ReturnType<typeof batch>>()]
  const geometries: T.BufferGeometry[] = []
  const materials = new Map<Material, T.Material>()
  const textures: T.Texture[] = []
  const cube = new T.BoxGeometry(), plane = new T.PlaneGeometry()
  const ball = new T.SphereGeometry(0.5, 8, 5)
  const tubes = new Map<number, T.CylinderGeometry>()
  const point = new T.Vector3(), norm = new T.Vector3(), tint = new T.Color()
  const euler = new T.Euler(), rotation = new T.Quaternion(), scale = new T.Vector3()
  const matrix = new T.Matrix4(), normal = new T.Matrix3()
  const random = asylumRandom(8607)
  function place(shape: T.BufferGeometry, mat: Material, color: number,
    x: number, y: number, z: number, w: number, h: number, d: number,
    yaw = 0, roll = 0, pitch = 0, solid = false, panel = 0) {
    const collection = collections[+solid]
    const group = collection.get(mat) ?? batch()
    collection.set(mat, group)
    const first = group.positions.length / 3
    const { position, uv, normal: normals } = shape.attributes
    tint.setHex(color)
    if (mat === 'lit') tint.multiplyScalar(4)
    rotation.setFromEuler(euler.set(pitch, yaw, roll, 'YXZ'))
    matrix.compose(point.set(x, y, z + receptionZ), rotation, scale.set(w, h, d))
    normal.getNormalMatrix(matrix)
    const period = mat in periods ? periods[mat as Finish] : 1
    const u = random(), v = random()
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix)
      norm.fromBufferAttribute(normals, i)
      if (shape === cube) {
        group.uvs.push(u + uv.getX(i) * (norm.x ? d : w) / period, v + uv.getY(i) * (norm.y ? d : h) / period)
      } else if (mat === 'canvas') group.uvs.push((panel + uv.getX(i)) / 2, uv.getY(i))
      else group.uvs.push(uv.getX(i), uv.getY(i))
      norm.applyMatrix3(normal).normalize()
      group.positions.push(point.x, point.y, point.z)
      group.normals.push(norm.x, norm.y, norm.z)
      group.colors.push(tint.r, tint.g, tint.b)
    }
    const index = shape.index!
    for (let k = 0; k < index.count; k++) group.indices.push(first + index.getX(k))
  }
  return {
    box(mat: Material, color: number, x: number, y: number, z: number, w: number, h: number, d: number,
      yaw = 0, solid = false, roll = 0, pitch = 0) {
      place(cube, mat, color, x, y, z, w, h, d, yaw, roll, pitch, solid)
    },
    sheet(mat: Material, color: number, x: number, y: number, z: number, w: number, h: number,
      yaw: number, pitch: number, panel = 0) {
      place(plane, mat, color, x, y, z, w, h, 1, yaw, 0, pitch, false, panel)
    },
    orb(mat: Material, color: number, x: number, y: number, z: number, w: number, h = w, d = w) {
      place(ball, mat, color, x, y, z, w, h, d)
    },
    tube(mat: Material, color: number, x: number, y: number, z: number, r: number, h: number,
      taper = 1, yaw = 0, roll = 0) {
      if (!tubes.has(taper)) tubes.set(taper, new T.CylinderGeometry(taper, 1, 1, 8))
      place(tubes.get(taper)!, mat, color, x, y, z, r, h, r, yaw, roll)
    },
    finish() {
      collections.forEach((collection, solid) => {
        for (const [kind, data] of collection) {
          const geometry = new T.BufferGeometry()
          geometries.push(geometry)
          geometry.setIndex(data.indices)
          geometry.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3))
          geometry.setAttribute('normal', new T.Float32BufferAttribute(data.normals, 3))
          geometry.setAttribute('uv', new T.Float32BufferAttribute(data.uvs, 2))
          geometry.setAttribute('color', new T.Float32BufferAttribute(data.colors, 3))
          const material = materials.get(kind) ?? finish(kind, textures, low)
          if (material instanceof T.MeshStandardMaterial) {
            material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
          }
          materials.set(kind, material)
          const mesh = new T.Mesh(geometry, material)
          mesh.name = 'Asylum ' + (surfaces[kind] ?? kind)
          mesh.userData.bodycamNoCollide = !solid
          mesh.castShadow = !['water', 'blood', 'lit', 'scrap'].includes(kind)
          mesh.receiveShadow = true
          root.add(mesh)
        }
        collection.clear()
      })
      root.updateMatrixWorld(true)
    },
    dispose() {
      for (const item of [cube, plane, ball, ...tubes.values(), ...geometries, ...textures, ...materials.values()]) item.dispose()
    },
  }
}

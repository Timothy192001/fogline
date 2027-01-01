import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LIP } from './front.ts'
import { random } from './line.ts'

// A single sheet for both sides of the signal cloth, the pickets and the
// stencilled boards. Green and white match the flags inside the trench.
type Patch = readonly [x: number, y: number, width: number, height: number]
const gold: Patch = [0, 0, 640, 320]
const green: Patch = [0, 320, 640, 320]
const wood: Patch = [640, 0, 192, 640]
const iron: Patch = [832, 0, 192, 640]
const entry: Patch = [0, 640, 1024, 224]
const plate = (i: number, count: number): Patch => [1024 * i / count, 864, 1024 / count, 160]

function sheet(count: number, lite: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = lite ? 512 : 1024
  const c = canvas.getContext('2d')!
  const rand = random(492)
  c.scale(canvas.width / 1024, canvas.height / 1024)
  c.fillStyle = '#312717'
  c.fillRect(0, 0, 1024, 1024)
  c.fillStyle = '#ff9e08'
  c.fillRect(...gold)
  c.fillStyle = '#146547'
  c.fillRect(...green)
  c.fillStyle = '#efe2ba'
  c.fillRect(0, 441, 640, 78)
  // A dark canvas binding keeps the signal clear against an overcast sky.
  c.fillStyle = '#2d1f14'
  c.lineWidth = 42
  c.strokeStyle = '#2d1f14'
  c.strokeRect(0, 0, 640, 320)
  c.fillRect(60, 0, 33, 320)
  c.fillRect(108, 0, 12, 320)
  for (let i = 0; i < 640; i += 4) {
    c.fillStyle = '#3321181c'
    c.fillRect(i, 0, 1, 640)
    c.fillStyle = '#ffecd425'
    c.fillRect(0, i, 640, 1)
  }
  c.strokeStyle = '#533e2299'
  c.lineWidth = 4
  c.setLineDash([8, 6])
  for (const y of [14, 306, 334, 626]) c.strokeRect(20, y, 615, 6)

  c.fillStyle = '#705337'
  c.fillRect(...wood)
  c.fillStyle = '#362d25'
  c.fillRect(...iron)
  for (let i = 0; i < 1300; i++) {
    c.fillStyle = i % 4 ? '#1c100937' : '#d7c59a42'
    c.fillRect(640 + rand() * 380, rand() * 640, 1 + rand() * 4, 5 + rand() ** 2 * 230)
  }
  c.fillStyle = '#2c342a'
  c.fillRect(0, 640, 1024, 384)
  c.fillStyle = '#f6eac7'
  c.textAlign = 'center'
  c.font = 'bold 152px sans-serif'
  c.fillText('BAY 01', 573, 806, 661)
  // From the approaching squad's side of the pole, +X is on the left.
  c.fill(new Path2D('M65 752L162 675H229L133 752L229 829H162Z'))
  c.font = 'bold 112px sans-serif'
  for (let i = 0; i < count; i++) {
    const [x, y, w] = plate(i, count)
    c.fillText(String(i + 1).padStart(2, '0'), x + w / 2, y + 119, w * 0.78)
  }
  // Scuffs through the paint, dirt caught on the weave.
  for (let i = 0; i < 7400; i++) {
    c.fillStyle = i % 4 ? '#24150d48' : '#fff1ce41'
    c.fillRect(rand() * 1024, rand() * 1024, 1 + rand() ** 5 * 40, 1 + rand() ** 4 * 5)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function patch(g: THREE.BufferGeometry, [x, y, w, h]: Patch) {
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + 5 + (w - 10) * uv.getX(i)) / 1024, 1 - (y + 5 + (h - 10) * (1 - uv.getY(i))) / 1024)
  }
  return g
}

/** The next objective flies a full yellow swallowtail. Short green
 * pennants stay behind at secured posts. Nothing tracks the camera. */
export function createRallyFlags(scene: THREE.Scene, posts: readonly { x: number; z: number }[],
  height: (x: number, z: number) => number, lite: boolean) {
  // Leave room beside the last pole to get over the parapet at z = 2.6.
  const points = [...posts, { x: LIP.x, z: LIP.z + 0.85 }].map(({ x, z }) => new THREE.Vector3(x, height(x, z), z))
  const map = sheet(posts.length, lite)
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.96, side: THREE.DoubleSide })
  const parts: THREE.BufferGeometry[] = []
  const top = 3.55
  points.forEach(({ x, y, z }, i) => {
    const exit = i === posts.length
    parts.push(patch(new THREE.CylinderGeometry(0.032, 0.055, 4, 7), wood).translate(x, y + 1.7, z))
    for (const h of [top + 0.09, top - 0.04, top - 1.03]) {
      parts.push(patch(new THREE.CylinderGeometry(0.048, 0.048, 0.065, 7), iron).translate(x, y + h, z))
    }
    const board = exit ? new THREE.BoxGeometry(1.45, 0.32, 0.04) : new THREE.BoxGeometry(0.44, 0.35, 0.04)
    parts.push(patch(board, exit ? entry : plate(i, posts.length)).rotateZ(i % 2 ? 0.035 : -0.046)
      .translate(0, 0, 0.071).rotateY(exit ? -2.46 : Math.PI).translate(x, y + 1.98, z))
  })
  const stakes = new THREE.Mesh(mergeGeometries(parts)!, mat)
  for (const g of parts) g.dispose()
  stakes.name = 'Rally posts'
  stakes.castShadow = stakes.receiveShadow = true

  // Only the current flag needs a full grid. The notched fly is free to
  // flutter, but the hoist and the two lashings stay fixed to the pole.
  function wave(g: THREE.BufferGeometry, nx: number, ny: number, t: number) {
    const p = g.attributes.position
    for (let j = 0; j <= ny; j++) {
      const v = j / ny
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, notch = Math.max(0, 1 - Math.abs(v - 0.5) * 3.5)
        const l = u - 0.24 * notch * u ** 4
        const phase = 9 * l - 4 * t + 1.3 * v
        const fold = 0.15 * Math.sin(phase) + 0.04 * Math.sin(2.2 * phase - v)
        p.setXYZ(j * (nx + 1) + i, -0.022 - 1.75 * l, -1.07 * v - l * (0.13 + 0.068 * Math.cos(phase)), l * fold)
      }
    }
    p.needsUpdate = true
    g.computeVertexNormals()
  }
  const nx = lite ? 10 : 20, ny = lite ? 6 : 10
  const cloth = patch(new THREE.PlaneGeometry(1, 1, nx, ny), gold)
  for (const a of [cloth.attributes.position, cloth.attributes.normal]) {
    if (a instanceof THREE.BufferAttribute) a.setUsage(THREE.DynamicDrawUsage)
  }
  cloth.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.9, -0.65, 0), 1.35)
  const active = new THREE.Mesh(cloth, mat)
  active.name = 'Advance flag'
  const pennants = points.slice(0, -1).map(({ x, y, z }, i) => {
    const g = patch(new THREE.PlaneGeometry(1, 1, 7, 4), green)
    wave(g, 7, 4, i)
    return g.scale(0.58, 0.58, 0.58).translate(x, y + top, z)
  })
  const captured = new THREE.Mesh(mergeGeometries(pennants)!, mat)
  const perFlag = pennants[0].index!.count
  for (const g of pennants) g.dispose()
  captured.name = 'Captured posts'
  scene.add(stakes, active, captured)
  let last = -1
  function update(index: number, time: number, reducedMotion: boolean) {
    captured.geometry.setDrawRange(0, perFlag * Math.min(index, posts.length))
    active.visible = index < points.length
    if (!active.visible) return
    active.position.copy(points[index])
    active.position.y += top
    active.rotation.y = index === posts.length ? 0.78 : 0.14
    const frame = reducedMotion ? 0 : Math.floor(time * (lite ? 20 : 40))
    if (frame === last) return
    last = frame
    wave(cloth, nx, ny, reducedMotion ? 0 : time)
  }
  update(0, 0, true)
  return {
    update,
    dispose() {
      scene.remove(stakes, active, captured)
      stakes.geometry.dispose()
      captured.geometry.dispose()
      cloth.dispose()
      mat.dispose()
      map.dispose()
    },
  }
}

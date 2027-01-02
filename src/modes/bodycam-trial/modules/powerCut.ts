import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { ember, makePower, type Change } from '../powerCut.ts'
import type { BodycamAPI } from '../registry.ts'
import { sconceGeometry } from '../sconce.ts'

/** What the audio module hears. */
export type PowerEvent = CustomEvent<{ change: Change }>

const LINES: Partial<Record<Change, readonly string[]>> = {
  out: ['Power’s out. Stay on your light.', 'Lights are gone again. Stay close.'],
  back: ['Lights are back.', 'There. We’ve got power.'],
}

/** The shade as plain cloth. Dead, the asylum's own unlit one would be a black
 * hole in the beam. Slightly larger, so that one stays hidden inside it. */
function coldShade() {
  const { position, color, index } = sconceGeometry()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  // The baked glow by rows, down to the folds alone.
  const around = 48
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color.map((_, i) => {
    const vertex = Math.floor(i / 3), row = vertex - vertex % around
    const brightest = color[3 * (row + 2)] ?? 1 // neither a fold nor a seam
    return [1, 0.9, 0.74][i % 3] * Math.min(1, color[3 * vertex] / brightest)
  }), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometry.scale(1.02, 1, 1.02)
  return geometry
}

type Lit = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
interface Lamp { light: THREE.PointLight; color: THREE.Color; shade: Lit; cold: THREE.Mesh }

/** The lamps brown out and die, and for a while the hall has only the
 * flashlights and whatever is fired in it. */
export function registerBodycamModule({ scene, state, reducedMotion, register }: BodycamAPI): void {
  const power = makePower(generator(4177), reducedMotion)
  let hall: THREE.Object3D | undefined
  let lamps: Lamp[] = []
  let cloth: THREE.BufferGeometry | undefined
  const said = { out: 0, back: 0 }

  function release() {
    for (const { light, color, cold } of lamps) {
      light.color.copy(color)
      cold.removeFromParent()
    }
    pilot()?.material.color.setScalar(1)
    lamps = []
    hall = undefined
  }

  function pilot() {
    return hall?.getObjectByName('Generator pilot') as Lit | undefined
  }

  /** The asylum arrives when it has loaded, and may be taken away again. */
  function find() {
    if (hall && hall.parent === scene) return
    release()
    const next = scene.children.find(o => o.name === 'Asylum corridor')
    const paper = next?.children.find(o => o.name === 'Asylum paper') as THREE.Mesh | undefined
    if (!next || !paper) return
    hall = next
    cloth ??= coldShade()
    for (const light of next.children) {
      if (!(light instanceof THREE.PointLight)) continue
      const shade = next.children.find((o): o is Lit => o instanceof THREE.Mesh &&
        o.material instanceof THREE.MeshBasicMaterial && o.position.distanceToSquared(light.position) < 1e-6)
      if (!shade) continue
      // Lit like everything else, by a material that is already compiled.
      const cold = new THREE.Mesh(cloth, paper.material)
      cold.name = 'Cold shade'
      cold.receiveShadow = true
      cold.visible = false
      cold.userData.bodycamNoCollide = true
      cold.raycast = () => {} // bullets and sight lines already know the shade
      shade.add(cold)
      lamps.push({ light, color: light.color.clone(), shade, cold })
    }
  }

  function announce(change: Change) {
    window.dispatchEvent(new CustomEvent('bodycam:power', { detail: { change } }) satisfies PowerEvent)
    if ((change !== 'out' && change !== 'back') || state.player.down) return
    const lines = LINES[change]!
    const text = lines[said[change]++ % lines.length]
    window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, live: true } }))
  }

  register({
    order: -195, // straight after the asylum sets its lamps
    onUpdate(dt) {
      find()
      if (!hall) return
      const { level, change } = power(dt)
      const [r, g, b] = ember(level)
      for (const { light, color, shade, cold } of lamps) {
        // Never hidden: a change in their number recompiles every material.
        light.intensity *= level
        light.color.setRGB(color.r * r, color.g * g, color.b * b)
        const glow = shade.material.color
        glow.setRGB(glow.r * level * r, glow.g * level * g, glow.b * level * b)
        cold.visible = level < 0.03
      }
      pilot()?.material.color.setScalar(Math.min(1, level))
      if (change) announce(change)
    },
    dispose() {
      release()
      cloth?.dispose()
    },
  })
}

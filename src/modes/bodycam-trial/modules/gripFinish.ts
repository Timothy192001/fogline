// The main pistol batches several finishes into each mesh. Its shader takes
// linear RGB, with a cool key light and a separate additive rim and shot pulse.
// Keep a little warmth in the fabric and leave the lighting to that shader.
type Gain = readonly [number, number, number]
const leather: Gain = [0.38, 0.31, 0.26]
const pad: Gain = [0.31, 0.25, 0.19]
const cloth: Gain = [0.14, 0.11, 0.095]
const cuff: Gain = [0.23, 0.18, 0.14]
const polymer: Gain = [0.21, 0.19, 0.16]
const hardware: Gain = [0.055, 0.05, 0.045]
const slide: Gain = [0.075, 0.065, 0.06]
const plate: Gain = [0.035, 0.032, 0.03]
const rail: Gain = [0.16, 0.16, 0.16]

// Only packed float colours are writable. Position is read in pistolModel's
// local millimetres, independent of recoil, cant and camera projection.
interface Attribute {
  array: ArrayLike<number>
  itemSize: number
  isInterleavedBufferAttribute?: boolean
  needsUpdate: boolean
}

interface Part {
  name: string
  isMesh?: boolean
  geometry?: { attributes: { color?: Attribute; position?: { getX(index: number): number } } }
}

interface GripHost {
  camera: { children: { name: string; traverse(visit: (part: Part) => void): void }[] }
  register(hooks: { order: number; onInit(): void; dispose(): void }): void
}

function finishFor(name: string) {
  switch (name) {
    case 'Trigger hand':
    case 'Support hand':
      // The pads peak at .012 linear, the hide at .023.
      return (peak: number) => peak < 0.017 ? pad : leather
    case 'Sleeve':
      return (peak: number) => peak < 0.017 ? cuff : cloth
    case 'Pistol frame':
    case 'Pistol magazine':
      return (peak: number) => peak < 0.03 ? polymer : hardware
    case 'Pistol slide':
      return (peak: number, x: number) => {
        // Both sight paints peak above .56, well clear of bare steel (.15).
        if (peak > 0.3) return undefined
        // The top plate and both narrow rails share a paint. The plate
        // extends to x=10.5, the rails start at |x|=11.675.
        if (peak > 0.1) return Math.abs(x) > 11 ? rail : plate
        return peak < 0.03 ? polymer : slide
      }
  }
}

export function registerBodycamModule(api: GripHost) {
  const saved = new Map<Float32Array, { color: Attribute; original: Float32Array }>()

  function apply(part: Part) {
    if (!part.isMesh) return
    const finish = finishFor(part.name)
    const attributes = part.geometry?.attributes
    const color = attributes?.color
    if (!finish || !color || color.itemSize !== 3 || color.isInterleavedBufferAttribute) return
    const rgb = color.array
    if (!(rgb instanceof Float32Array) || rgb.length % 3 || saved.has(rgb)) return

    const original = rgb.slice()
    saved.set(rgb, { color, original })
    for (let i = 0; i < rgb.length; i += 3) {
      const r = original[i], g = original[i + 1], b = original[i + 2]
      const gain = finish(Math.max(r, g, b), attributes?.position?.getX(i / 3) ?? 0)
      if (!gain) continue
      rgb[i] = r * gain[0]
      rgb[i + 1] = g * gain[1]
      rgb[i + 2] = b * gain[2]
    }
    color.needsUpdate = true
  }

  api.register({
    order: 21, // pistol.ts attaches at 20 and disposes in reverse order
    onInit() {
      api.camera.children.find(child => child.name === 'Bodycam pistol')?.traverse(apply)
    },
    dispose() {
      for (const [rgb, { color, original }] of saved) {
        rgb.set(original)
        color.needsUpdate = true
      }
      saved.clear()
    },
  })
}

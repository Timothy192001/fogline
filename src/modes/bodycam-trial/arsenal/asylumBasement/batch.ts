import { Builder, generator, type Sheet, type Surface, type Vec } from '../../asylum.ts'

// Auxiliary sheets use the same metre UVs and transforms as the ward.
// Store colours as linear multipliers to keep the shared PBR finishes.
export type Finish = Surface | 'tile' | 'lit' | 'sign'
const extra = { tile: 'wall', lit: 'iron', sign: 'paper' } as const

export class Batch {
  private main = new Builder(generator(92))
  private detail = new Builder(generator(93))

  place(at: Vec, yaw: number, build: () => void, roll = 0) {
    this.main.place(at, yaw, () => this.detail.place(at, yaw, build, roll), roll)
  }

  private draw(kind: Finish, color: number, emit: (b: Builder, s: Surface) => void) {
    const aux = kind === 'tile' || kind === 'lit' || kind === 'sign'
    const builder = aux ? this.detail : this.main
    const surface = aux ? extra[kind] : kind
    const start = builder.sheets.get(surface)?.color.length ?? 0
    emit(builder, surface)
    if (color === 0xffffff) return
    const data = builder.sheets.get(surface)!.color
    const red = ((color >> 16) / 255) ** 2.2
    const green = ((color >> 8 & 255) / 255) ** 2.2
    const blue = ((color & 255) / 255) ** 2.2
    for (let i = start; i < data.length; i += 3) {
      data[i] *= red
      data[i + 1] *= green
      data[i + 2] *= blue
    }
  }

  box(kind: Finish, centre: Vec, size: Vec, color = 0xffffff, bevel = 0) {
    this.draw(kind, color, (b, s) => b.box(s, centre, size, bevel))
  }

  tube(kind: Finish, from: Vec, to: Vec, r: number, color: number, end = r, sides = 10) {
    this.draw(kind, color, (b, s) => b.tube(s, from, to, r, end, sides))
  }

  // Enamel nameplate. Each row occupies one eighth of a single atlas.
  sign(x: number, y: number, z: number, width: number, row: number) {
    this.box('iron', [x, y, z], [width + .034, width / 8 + .034, .035], 0x44413c, .006)
    this.box('sign', [x, y, z + .02], [width, width / 8, .008])
    const { uv, normal } = this.detail.sheets.get('paper')!
    for (let i = normal.length / 3 - 24; i < normal.length / 3; i++) {
      // Builder corners are indexed by the local XYZ sign bits.
      uv[i * 2] = i & 1 ? .997 : .003
      uv[i * 2 + 1] = 1 - (row + (i & 2 ? .02 : .98)) / 8
    }
  }

  sheets() {
    const all = new Map<Finish, Sheet>(this.main.sheets)
    for (const kind of Object.keys(extra) as (keyof typeof extra)[]) {
      const sheet = this.detail.sheets.get(extra[kind])
      if (sheet) all.set(kind, sheet)
    }
    return all
  }
}

export const iron = 0x524e47, nickel = 0xaaa89d, rust = 0x88432a, black = 0x292724
export const green = 0x606b60, cream = 0xb8b6a1, brass = 0xb38446
export const half = Math.PI / 2

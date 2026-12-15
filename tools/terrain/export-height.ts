// Samples the playable map's ground (map.ts groundAt) to JSON, so the Blender concept render is built on the real layout.
// node --experimental-strip-types tools/terrain/export-height.ts out.json
import { groundAt, T, NET_RECTS } from '../../src/game/map.ts'
import { RUIN } from '../../src/game/rules/ruin.ts'
import { writeFileSync } from 'node:fs'
const xs: number[] = []
for (let x = -110; x <= 110.001; x += 0.5) xs.push(+x.toFixed(2))
const zs: number[] = []
let z = -200
while (z <= 60) { zs.push(+z.toFixed(3)); const a = Math.abs(z); z += a < 1.6 ? 0.1 : a < 15 ? 0.25 : a < 60 ? 0.5 : 1.5 }
const h = new Float32Array(xs.length * zs.length)
zs.forEach((zz, j) => xs.forEach((x, i) => { h[j * xs.length + i] = groundAt(x, zz) }))
writeFileSync(process.argv[2], JSON.stringify({ xs, zs, h: Array.from(h, (v) => +v.toFixed(3)), T, net: NET_RECTS, ruin: RUIN }))
console.log(xs.length, zs.length)

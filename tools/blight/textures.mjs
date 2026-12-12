// Build Blighthold's shipped texture sets from tools/blight/src-textures/ (fetch-textures.mjs makes those).
// For each set (mud, stone, wood) and tier it writes public/blight/textures/<tier>/<name>_<col|nrm|orm>.{ktx2,webp}:
//   _col  colour, sRGB        KTX2 Basis ETC1S (small)                      + WebP fallback
//   _nrm  normal (OpenGL +Y)  KTX2 Basis UASTC + zstd (ETC1S on low)        + WebP fallback
//   _orm  R occlusion, G roughness, B metal, linear   KTX2 ETC1S            + WebP fallback
// The ORM map is packed here from the source's AO / roughness / metal channels (Poly Haven's "arm" file
// already holds them in that order; separate ao/rough/metal files are packed if present instead).
// KTX2 is made with the ktx2-encoder package (Basis Universal compiled to WASM), not the basisu / toktx CLI
// (neither is installed here); the output is the same Basis-in-KTX2 format three's KTX2Loader reads.
// Ultra uses the high set (textures/high/ is loaded by high and ultra; tools/blight/manifest.mjs).
// Run: npm --prefix tools/blight install && node tools/blight/textures.mjs [name...]
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { encodeToKTX2 } from 'ktx2-encoder'

// ---- tuning ----
export const TEX_TIERS = { low: 512, medium: 1024, high: 2048 } // longest side per tier (caps: low/medium 1024, high 2048)
// Step 47: fabric tiles (fab_*) are small tiling weaves (~27 cm a tile): plan size 512-1024 px
export const FABRIC_TIERS = { low: 256, medium: 512, high: 1024 }
const ETC1S_QUALITY = { low: 96, medium: 128, high: 160 } // 1..255, higher = better and bigger
const WEBP_QUALITY = { col: 82, nrm: 90, orm: 80 }
const UASTC_NORMALS = { low: false, medium: true, high: true }
// Realism Stage 2: ETC1S_NORMALS=1 encodes normals as ETC1S on every tier (rough surfaces: thatch, plaster, bark, snow,
// cobbles, timber), about 4x smaller than UASTC, so the village's new sets stay under 2 MB a file and light on phones
const ETC1S_NORMALS = process.env.ETC1S_NORMALS === '1'
const RDO_UASTC = 2 // UASTC RDO lambda: higher = smaller, blurrier normals (0.25..10)
// ----------------

const HERE = path.dirname(new URL(import.meta.url).pathname)
const SRC = path.join(HERE, 'src-textures')
const OUT = path.join(HERE, '../../public/blight/textures')

const decode = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height }
}

async function ormSource(dir) {
  const arm = path.join(dir, 'arm.jpg')
  if (fs.existsSync(arm)) return sharp(arm).removeAlpha()
  // pack separate maps: R = ao (default white), G = rough, B = metal (default black)
  const read = async (n, fill) => fs.existsSync(path.join(dir, n)) ? sharp(path.join(dir, n)).greyscale().raw().toBuffer({ resolveWithObject: true }) : null
  const rough = await read('rough.jpg')
  if (!rough) throw new Error(`${dir}: no arm.jpg or rough.jpg`)
  const { width, height } = rough.info
  const ao = await read('ao.jpg'), metal = await read('metal.jpg')
  const px = Buffer.alloc(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    px[i * 3] = ao ? ao.data[i] : 255
    px[i * 3 + 1] = rough.data[i]
    px[i * 3 + 2] = metal ? metal.data[i] : 0
  }
  return sharp(px, { raw: { width, height, channels: 3 } })
}

async function build(name, tier) {
  const size = ((name.startsWith('fab_') || ['mail', 'plate', 'rust'].includes(name)) ? FABRIC_TIERS : TEX_TIERS)[tier]
  const dir = path.join(SRC, name)
  const out = path.join(OUT, tier)
  fs.mkdirSync(out, { recursive: true })
  const maps = {
    col: sharp(path.join(dir, 'diff.jpg')),
    nrm: sharp(path.join(dir, 'nor_gl.jpg')),
    orm: await ormSource(dir),
  }
  const report = []
  for (const [kind, img] of Object.entries(maps)) {
    const png = await img.clone().resize(size, size, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer()
    const base = path.join(out, `${name}_${kind}`)
    await sharp(png).webp({ quality: WEBP_QUALITY[kind], effort: 6 }).toFile(base + '.webp')
    const uastc = kind === 'nrm' && UASTC_NORMALS[tier] && !ETC1S_NORMALS
    const ktx = await encodeToKTX2(new Uint8Array(png), {
      imageDecoder: decode,
      isUASTC: uastc,
      needSupercompression: uastc, // zstd on UASTC; ETC1S is already supercompressed
      enableRDO: uastc, rdoQualityLevel: RDO_UASTC, // rate-distortion pass so zstd can shrink UASTC normals
      qualityLevel: ETC1S_QUALITY[tier],
      compressionLevel: 2,
      isNormalMap: kind === 'nrm',
      isPerceptual: kind === 'col',
      isSetKTX2SRGBTransferFunc: kind === 'col',
      isYFlip: true, // match TextureLoader's flipY so both paths map the same way
      generateMipmap: true,
    })
    fs.writeFileSync(base + '.ktx2', ktx)
    report.push(`${kind} ${uastc ? 'uastc' : 'etc1s'} ${(ktx.length / 1024).toFixed(0)}k / webp ${(fs.statSync(base + '.webp').size / 1024).toFixed(0)}k`)
  }
  console.log(`${tier.padEnd(6)} ${name.padEnd(6)} ${size}px  ${report.join('  ')}`)
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(SRC).filter((n) => fs.statSync(path.join(SRC, n)).isDirectory())
for (const name of names) for (const tier of Object.keys(TEX_TIERS)) await build(name, tier)

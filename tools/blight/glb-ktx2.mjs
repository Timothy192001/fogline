// Blighthold: turn every texture in a forge GLB into KTX2 / Basis (KHR_texture_basisu), for the High / Ultra
// character sets (Step 29). Colour maps -> ETC1S (sRGB), normal maps -> UASTC + zstd; alpha is kept.
//   node tools/blight/glb-ktx2.mjs in.glb out.glb [--uastc-normals]   (UASTC normals: the player's hero set only)
// Runs before tools/forge/pack.mjs compress (the forge's meshopt pass leaves images as they are).
// GPU memory: a 2048 colour map is ~2.8 MB as ETC1S-transcoded BC1/ETC (with mips) against ~22 MB uncompressed.
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { encodeToKTX2 } from 'ktx2-encoder'

// ---- tuning ----
export const KTX2_GLB = {
  etc1sQuality: 200,   // 1..255; colour maps
  uastcRdo: 2,         // rate-distortion strength for UASTC normals (smaller zstd files)
  normalUastc: false,  // default ETC1S normals (4x smaller files); --uastc-normals for the player (cleaner close up)
}
// ----------------

const decode = async (buf) => {
  const { data, info } = await sharp(Buffer.from(buf)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, data: new Uint8Array(data) }
}

const [inp, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (process.argv.includes('--uastc-normals')) KTX2_GLB.normalUastc = true
if (process.argv.includes('--no-rdo')) KTX2_GLB.uastcRdo = 0 // big hero maps: RDO takes minutes
const minArg = process.argv.find((a) => a.startsWith('--uastc-min='))
const UASTC_MIN = minArg ? Number(minArg.split('=')[1]) : 0 // UASTC only for normal maps at least this big (the hero maps)
if (!inp || !out) { console.log('usage: glb-ktx2.mjs in.glb out.glb'); process.exit(1) }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(inp)
const root = doc.getRoot()
const normals = new Set(), colours = new Set()
for (const m of root.listMaterials()) {
  if (m.getNormalTexture()) normals.add(m.getNormalTexture())
  if (m.getBaseColorTexture()) colours.add(m.getBaseColorTexture())
}
const t0 = Date.now(), report = []
for (const tex of root.listTextures()) {
  const img = tex.getImage()
  if (!img || tex.getMimeType() === 'image/ktx2') continue
  const png = await sharp(Buffer.from(img)).png().toBuffer()
  const meta = await sharp(png).metadata()
  const nrm = normals.has(tex), col = colours.has(tex) || !nrm
  const uastc = nrm && KTX2_GLB.normalUastc && Math.max(meta.width, meta.height) >= UASTC_MIN
  const ktx = await encodeToKTX2(new Uint8Array(png), {
    imageDecoder: decode,
    isUASTC: uastc,
    needSupercompression: uastc,
    enableRDO: uastc && KTX2_GLB.uastcRdo > 0, rdoQualityLevel: KTX2_GLB.uastcRdo,
    qualityLevel: KTX2_GLB.etc1sQuality,
    compressionLevel: 2,
    isNormalMap: nrm,
    isPerceptual: col && !nrm,
    isSetKTX2SRGBTransferFunc: col && !nrm,
    isYFlip: false, // glTF images are stored top row first (GLTFLoader sets flipY = false)
    generateMipmap: true,
  })
  report.push(`${meta.width}px ${uastc ? 'uastc' : 'etc1s'} ${(img.byteLength / 1024).toFixed(0)}k->${(ktx.length / 1024).toFixed(0)}k`)
  tex.setImage(ktx).setMimeType('image/ktx2')
}
doc.createExtension(KHRTextureBasisu).setRequired(true)
for (const e of root.listExtensionsUsed()) if (e.extensionName === 'EXT_texture_webp' || e.extensionName === 'EXT_texture_avif') e.dispose()
fs.writeFileSync(out, await io.writeBinary(doc))
console.log(`ktx2: ${report.length} textures in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${report.join(', ')}`)

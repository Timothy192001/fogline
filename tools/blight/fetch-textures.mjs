// Download the CC0 source maps listed in texture-sources.json (Poly Haven, 2k JPEG) into
// tools/blight/src-textures/<name>/{diff,nor_gl,arm}.jpg. Skips files already there. Sources are kept out of
// git and out of public/; textures.mjs makes the shipped tier sets from them.
// Run: node tools/blight/fetch-textures.mjs
import fs from 'node:fs'
import path from 'node:path'
const HERE = path.dirname(new URL(import.meta.url).pathname)
const SRC = path.join(HERE, 'src-textures')
const list = JSON.parse(fs.readFileSync(path.join(HERE, 'texture-sources.json'), 'utf8'))
const MAPS = { diff: 'Diffuse', nor_gl: 'nor_gl', arm: 'arm' }
for (const [name, v] of Object.entries(list)) {
  if (name.startsWith('_')) continue
  const files = await (await fetch(`https://api.polyhaven.com/files/${v.id}`)).json()
  fs.mkdirSync(path.join(SRC, name), { recursive: true })
  for (const [out, key] of Object.entries(MAPS)) {
    const dest = path.join(SRC, name, `${out}.jpg`)
    if (fs.existsSync(dest)) continue
    const url = files[key]['2k'].jpg.url
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
    console.log(`${name}/${out}.jpg  <- ${url}`)
  }
}

#!/usr/bin/env node
// Step 100.1: does the packaged game load inside an iframe from a sub-folder, as on itch.io, with nothing missing?
//
//   npm run package && node tools/iframe-check.cjs [--port 47335] [--dir dist] [--zip fogline-web.zip] [--timeout 120]
//
// With fogline-web.zip there (npm run package), it is unpacked to a temp folder and THAT is served, so the check is of
// what would be uploaded; without one (or with --dir), dist/ is served. A tiny server maps /game/sub/* to the files and
// serves a parent page at / holding <iframe src="/game/sub/index.html">. Chromium (Playwright) loads the parent page
// and waits until the title screen's Play button is enabled inside the iframe. Then it reports:
//   - requests that failed or came back 4xx/5xx (a file missing, or an address that escaped the sub-folder)
//   - uncaught page errors and console errors (console errors are listed but don't fail the check)
//   - bytes transferred for the first load (to the title screen), and what those files come to gzipped
//   - the zip: files, packed and unpacked size, against itch.io's limits (LIMITS below)
//   - whether index.html's script / style addresses are relative (vite.config base './')
// Exit 1 on a missing file, a page error, an absolute address, the title not ready in time, or a zip over the limits.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const os = require('os')
const path = require('path')
const zlib = require('zlib')
const { execFileSync } = require('child_process')

const args = process.argv.slice(2)
const flag = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d)
const root = path.join(__dirname, '..')
const port = Number(flag('port', 47335))
const zipPath = path.resolve(root, flag('zip', 'fogline-web.zip'))
const timeoutS = Number(flag('timeout', 120))

/** itch.io's limits for an HTML5 upload (Tim: change here if they change). */
const LIMITS = { files: 1000, bytes: 500 * 1024 * 1024 }
/** Where the game sits under the parent page. */
const SUB = '/game/sub/'

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json',
}
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`
const kb = (n) => `${Math.round(n / 1024)} KB`

/** Files in a zip from its central directory: [{ name, size (unpacked), packed }]. */
function zipEntries(file) {
  const b = fs.readFileSync(file)
  let e = b.length - 22
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--
  if (e < 0) throw new Error('not a zip (no end of central directory)')
  const count = b.readUInt16LE(e + 10)
  let p = b.readUInt32LE(e + 16)
  const out = []
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory entry')
    const packed = b.readUInt32LE(p + 20), size = b.readUInt32LE(p + 24)
    const n = b.readUInt16LE(p + 28), x = b.readUInt16LE(p + 30), c = b.readUInt16LE(p + 32)
    const name = b.toString('utf8', p + 46, p + 46 + n)
    if (!name.endsWith('/')) out.push({ name, size, packed })
    p += 46 + n + x + c
  }
  return out
}

;(async () => {
  let bad = 0
  const fail = (msg) => { bad++; console.log(`FAIL ${msg}`) }

  // what to serve: the unpacked zip, else dist/
  let dir = flag('dir', '')
  let tmp = ''
  const zip = !dir && fs.existsSync(zipPath) ? zipEntries(zipPath) : null
  if (zip) {
    const zipBytes = fs.statSync(zipPath).size
    const unpacked = zip.reduce((n, f) => n + f.size, 0)
    console.log(`zip: ${path.basename(zipPath)} ${zip.length} files, ${mb(zipBytes)} packed, ${mb(unpacked)} unpacked (itch.io: at most ${LIMITS.files} files, ${mb(LIMITS.bytes)})`)
    if (zip.length > LIMITS.files) fail(`zip has ${zip.length} files (limit ${LIMITS.files})`)
    if (zipBytes > LIMITS.bytes || unpacked > LIMITS.bytes) fail(`zip is over ${mb(LIMITS.bytes)}`)
    if (!zip.some((f) => f.name === 'index.html')) fail('zip has no index.html at its top level')
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fogline-iframe-'))
    execFileSync('unzip', ['-q', zipPath, '-d', tmp])
    dir = tmp
  } else {
    console.log(dir ? `zip: not checked (--dir given); serving ${path.resolve(root, dir)}` : `zip: none at ${path.relative(root, zipPath)} (run npm run package); serving dist/`)
    dir = path.resolve(root, dir || 'dist')
  }
  if (!fs.existsSync(path.join(dir, 'index.html'))) { console.log(`FAIL no index.html in ${dir} (npm run build first)`); process.exit(1) }

  // index.html: script / style / icon addresses must be relative to work under a sub-folder
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
  const abs = [...html.matchAll(/\b(?:src|href)="(\/(?!\/)[^"]*)"/g)].map((m) => m[1])
  if (abs.length) fail(`index.html has absolute addresses (vite.config base should be './'): ${abs.join(', ')}`)
  else console.log('index.html: every script / style address is relative')

  // the server: / is the parent page, /game/sub/* the game; anything else 404s (and is reported)
  const parent = `<!doctype html><meta charset="utf-8"><title>iframe check</title><style>body{margin:0;background:#222}iframe{border:0;width:844px;height:390px}</style><iframe src="${SUB}index.html" allow="autoplay; fullscreen; gamepad" allowfullscreen></iframe>`
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (u === '/' || u === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(parent) }
    if (!u.startsWith(SUB)) { res.writeHead(404); return res.end('outside the game folder') }
    const f = path.join(dir, u.slice(SUB.length) || 'index.html')
    if (!f.startsWith(dir) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end('not found') }
    res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'content-length': fs.statSync(f).size })
    fs.createReadStream(f).pipe(res)
  })
  await new Promise((r, j) => server.listen(port, '127.0.0.1', r).on('error', j))

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const failed = [], pageErrors = [], consoleErrors = []
  const files = new Map() // url -> bytes (encoded, as sent)
  page.on('requestfailed', (r) => failed.push(`${r.url()} (${r.failure()?.errorText})`))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.url()} (${r.status()})`) })
  page.on('pageerror', (e) => pageErrors.push(String(e).split('\n')[0]))
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)) })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const urls = new Map()
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url))
  cdp.on('Network.loadingFinished', (e) => { const u = urls.get(e.requestId); if (u) files.set(u, (files.get(u) || 0) + e.encodedDataLength) })

  const t0 = Date.now()
  let ready = false
  try {
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 60000 })
    const frame = await (await page.waitForSelector('iframe')).contentFrame()
    await frame.waitForFunction(() => { const b = document.querySelector('.panel.menu [data-a=play]'); return !!b && !b.disabled }, null, { timeout: timeoutS * 1000, polling: 250 })
    ready = true
    await page.waitForTimeout(1500) // anything the title screen fetches just after
  } catch (e) { fail(`title screen not ready in the iframe within ${timeoutS} s: ${String(e).split('\n')[0]}`) }
  const secs = ((Date.now() - t0) / 1000).toFixed(1)

  // first load: what came over the wire, and those same files gzipped (most hosts, itch.io included, compress)
  let sent = 0, gz = 0, n = 0
  for (const [u, bytes] of files) {
    if (!u.includes(SUB)) continue
    n++; sent += bytes
    const f = path.join(dir, decodeURIComponent(new URL(u).pathname).slice(SUB.length) || 'index.html')
    if (fs.existsSync(f)) gz += zlib.gzipSync(fs.readFileSync(f), { level: 6 }).length
  }
  const biggest = [...files].filter(([u]) => u.includes(SUB)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, b]) => `${new URL(u).pathname.slice(SUB.length)} ${kb(b)}`)
  console.log(`title screen ${ready ? 'ready' : 'NOT ready'} in the iframe after ${secs} s (headless, local)`)
  console.log(`first load: ${n} requests, ${mb(sent)} transferred (${mb(gz)} if gzipped); biggest: ${biggest.join(', ')}`)
  console.log(`missing / failed requests: ${failed.length}${failed.length ? '\n  ' + failed.join('\n  ') : ''}`)
  console.log(`page errors: ${pageErrors.length}${pageErrors.length ? '\n  ' + pageErrors.join('\n  ') : ''}`)
  console.log(`console errors: ${consoleErrors.length}${consoleErrors.length ? '\n  ' + consoleErrors.join('\n  ') : ''}`)
  if (failed.length) fail(`${failed.length} request(s) missing or failed`)
  if (pageErrors.length) fail(`${pageErrors.length} page error(s)`)

  await browser.close()
  server.close()
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
  console.log(bad ? `iframe check: ${bad} problem(s)` : 'iframe check: ok')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

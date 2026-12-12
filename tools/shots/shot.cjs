#!/usr/bin/env node
// Screenshot (and frame stats) of a running Fogline preview.
//
//   npm run build && npx vite preview --port 47330      (in another terminal)
//   node tools/shots/shot.cjs <name> [desktop|phone|portrait] [js] [--q ?test&debug] [--wait 6000] [--out dir]
//
// <name>     file name: saved as <out>/<name>.png (default out: shots/)
// view       desktop 1280x720, phone 844x390 landscape (touch), portrait 390x844 (touch). Default desktop.
//            Step 93 sizes (touch): small 360x640 / small-land 640x360, big 430x932 / big-land 932x430,
//            tablet 820x1180 / tablet-land 1180x820.
// --notch    safe-area insets to emulate, "top,right,bottom,left" in px (e.g. a phone with a notch upright "47,0,34,0",
//            on its side "0,47,21,47"): the page's env(safe-area-inset-*) take these values
// js         optional JavaScript run in the page after loading (window.fogline is the game; its value is printed), e.g.
//            "fogline.player.yaw = Math.PI / 2"
// --q        query string added to the address (default ?test, which skips the title screen; pass "" for the title)
// --wait     ms to wait after loading before the shot (default 6000) and again 1500 ms after the js
// --after    ms to wait after the js before the shot (default 1500)
// --init     JS run before the page's own scripts (e.g. to set saved settings)
// --quality  low | medium | high (default medium, the phone budget tier)
// --format   png | jpg (default png; use jpg for shots kept in the repo under reference/)
//
// Prints one JSON line: { name, view, triangles, calls, frameMs } read from the last rendered frame.
// Headless Chromium draws in software: triangles and draw calls are real, timings are not (plan rule 4).
const { chromium } = require('playwright')
const path = require('path')
const fs = require('fs')

const args = process.argv.slice(2)
const flags = {}
const pos = []
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) { flags[args[i].slice(2)] = args[i + 1] ?? ''; i++ } else pos.push(args[i])
}
const [name, view = 'desktop', js] = pos
if (!name) { console.error('usage: node tools/shots/shot.cjs <name> [desktop|phone|portrait] [js] [--q ?test] [--wait ms]'); process.exit(2) }
const port = flags.port || 47330
const q = flags.q === undefined ? '?test' : flags.q
const wait = Number(flags.wait || 6000)
const quality = flags.quality || 'medium'
const out = flags.out || 'shots'
const fmt = flags.format === 'jpg' ? 'jpg' : 'png'

const VIEWS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  portrait: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  small: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
  'small-land': { viewport: { width: 640, height: 360 }, isMobile: true, hasTouch: true },
  big: { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true },
  'big-land': { viewport: { width: 932, height: 430 }, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  'tablet-land': { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true },
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ ...(VIEWS[view] || VIEWS.desktop), deviceScaleFactor: 1 })
  await ctx.addInitScript((qual) => {
    try {
      const k = 'fogline.settings.v1'
      const s = JSON.parse(localStorage.getItem(k) || '{}')
      localStorage.setItem(k, JSON.stringify({ ...s, quality: qual }))
    } catch { /* storage blocked */ }
  }, quality)
  if (flags.init) await ctx.addInitScript(flags.init) // --init 'js run before the page loads' (set storage...)
  const page = await ctx.newPage()
  if (flags.notch) { // Step 93: emulate a notch / rounded corners (Chromium's safe-area override)
    const [top, right, bottom, left] = flags.notch.split(',').map(Number)
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } })
  }
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`http://localhost:${port}/${q}`, { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(wait)
  let jsOut
  if (js) { jsOut = await page.evaluate(js); await page.waitForTimeout(Number(flags.after ?? 1500)) }
  fs.mkdirSync(out, { recursive: true })
  const file = path.join(out, `${name}.${fmt}`)
  await page.screenshot({ path: file, ...(fmt === 'jpg' ? { type: 'jpeg', quality: 82 } : {}) })
  const stats = await page.evaluate(() => {
    const g = window.fogline
    const info = g?.stage?.renderer?.info
    return info ? { triangles: info.render.triangles, calls: info.render.calls, frameMs: Math.round((g.frameMs || 0) * 10) / 10 } : null
  })
  console.log(JSON.stringify({ name, view, file, ...stats, js: jsOut, errors: errors.length ? errors : undefined }))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })

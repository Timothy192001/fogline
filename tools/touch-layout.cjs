// Phone button layout check (plan Steps 17 and 93): at 360x640, 390x844, 430x932 and a tablet 820x1180, upright and
// sideways, with the normal layout, the mirrored one (stick on the right), large buttons, the biggest HUD and text, and
// a notch (safe-area insets emulated): no button may overlap another button or the health / ammo readouts, none may
// leave the screen or sit under a notch, the context button (MG / TAKE / UPGRADE...) must fit its longest word, the
// machine gun's heat bar must stay clear of the buttons, and sideways the most used buttons must sit within thumb
// reach (THUMB below). --shots saves screenshots to reference/touch/.
// Needs a preview server: npm run build && npx vite preview --port 47330 (or pass --port).
//   node tools/touch-layout.cjs [--port 47330] [--shots] [--only 390x844]   (--shots: also save the screenshots)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

// Thumb reach (Step 93), sideways: a thumb pivots near the bottom corner on its side of the phone. The buttons used
// every few seconds must have their middles within `reachPx` of that corner: 340 CSS px is about 53 mm on a phone
// (~6.4 CSS px per mm), a comfortable sweep for an adult thumb without shifting the grip. The move stick floats
// (it starts wherever the left thumb lands in the left 40%), so it is always in reach. Pause and the shoulder swap are
// rare and sit at the top on purpose.
const THUMB = { reachPx: 340, most: ['fire', 'aim', 'reload', 'jump', 'crouch', 'melee', 'grenade', 'swap', 'use'] }
// Safe areas to emulate for the notch layouts: upright a notch / island on top and the home bar below; sideways the
// notch on one side (both sides checked) and the home bar.
const NOTCH = { up: { top: 47, right: 0, bottom: 34, left: 0 }, side: { top: 0, right: 47, bottom: 21, left: 47 } }
// The context button's words (the longest decides if it fits)
const USE_WORDS = ['MG', 'TAKE', 'ORDERS', 'LEAVE', 'SEARCH', 'UPGRADE']

const args = process.argv.slice(2)
const port = args.includes('--port') ? args[args.indexOf('--port') + 1] : 47330
const shots = args.includes('--shots')
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : ''
const SIZES = [[360, 640], [390, 844], [430, 932], [820, 1180]]
const LAYOUTS = [
  { name: 'normal', s: {} },
  { name: 'mirrored', s: { stickRight: true } },
  { name: 'large', s: { buttonSize: 'large' } },
  { name: 'large-mirrored', s: { buttonSize: 'large', stickRight: true } },
  { name: 'large-hud', s: { buttonSize: 'large', hudSize: 'large' } }, // Step 90: the HUD size setting at its biggest
  { name: 'biggest-words', s: { buttonSize: 'large', hudSize: 'large', textSize: 'largest' } }, // Step 93: with Step 92's text size
  { name: 'notch', s: {}, notch: true }, // Step 93: safe areas
  { name: 'large-mirrored-notch', s: { buttonSize: 'large', stickRight: true }, notch: true },
]

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const out = path.join(__dirname, '..', 'reference', 'touch')
  if (shots) fs.mkdirSync(out, { recursive: true })
  let bad = 0
  for (const [w, h] of SIZES) for (const upright of [true, false]) for (const L of LAYOUTS) {
    if (only && only !== `${w}x${h}`) continue
    const vw = upright ? w : h, vh = upright ? h : w
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await ctx.addInitScript((s) => {
      localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'low', rain: false, ...s }))
    }, L.s)
    const page = await ctx.newPage()
    const inset = L.notch ? (upright ? NOTCH.up : NOTCH.side) : { top: 0, right: 0, bottom: 0, left: 0 }
    if (L.notch) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: inset })
    await page.goto(`http://localhost:${port}/?mode=hold`, { waitUntil: 'load', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.fogline.ruin.openFree()) // Step 90: Hold the Line shows the compass once the ruin is open
    await page.waitForTimeout(1500)
    const check = (heat) => page.evaluate(({ inset, upright, THUMB, USE_WORDS, heat }) => {
      const hud = window.fogline.combat.hud
      const useBtn = document.querySelector('[data-btn=use]')
      let longest = 0, word = ''
      for (const t of USE_WORDS) { // the widest word on the context button
        window.fogline.input.showUse(true, t)
        const s = useBtn.querySelector('span')
        if (s && s.getBoundingClientRect().width > longest) { longest = s.getBoundingClientRect().width; word = t }
      }
      window.fogline.input.showUse(true, word) // the context button, as when standing by something
      hud.setStatus(['bleeding', 'rot', 'gassed', 'winded', 'shaken', 'hungry', 'thirsty', 'tired'].map((id) => ({ id, level: 2 }))) // every status icon (Step 72)
      hud.setBuffs(['2×', 'SS', 'RF'].map((short) => ({ short, color: '#888', name: short, f: 0.5 }))) // three drop timers (Step 31)
      hud.setHeat(heat ? 0.8 : null, false) // on a machine gun the heat bar takes the ammo's place
      const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && (el.offsetParent !== null || cs.position === 'fixed') }
      const rect = (el) => el.getBoundingClientRect()
      const items = []
      for (const b of document.querySelectorAll('.touch .tb')) if (vis(b)) items.push({ n: 'btn:' + b.dataset.btn, r: rect(b), btn: true, id: b.dataset.btn })
      for (const sel of ['.wave', '.hp', '.ammo', '.heat', '.pay', '.objective', '.buffs', '.status', '.compass']) { const e = document.querySelector(sel); if (e && vis(e) && rect(e).width > 0) items.push({ n: sel, r: rect(e), btn: false }) }
      const stick = document.querySelector('.touch .stick')
      if (stick) items.push({ n: 'stick', r: rect(stick), btn: true })
      const probs = []
      const W = innerWidth, H = innerHeight
      for (const a of items) {
        const r = a.r
        if (a.btn && (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H)) probs.push(`${a.n} off screen`)
        // inside the safe area (the stick's resting ring is only a hint: it floats to the thumb)
        else if (a.n !== 'stick' && (r.left < inset.left - 1 || r.top < inset.top - 1 || r.right > W - inset.right + 1 || r.bottom > H - inset.bottom + 1)) probs.push(`${a.n} under the notch`)
      }
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (ox > 1 && oy > 1) probs.push(`${a.n} overlaps ${b.n}`)
      }
      const span = useBtn.querySelector('span')
      if (span && rect(span).width > rect(useBtn).width - 4) probs.push(`"${word}" doesn't fit the context button`)
      // thumb reach, sideways: from the bottom corner on the buttons' side
      let far = 0
      if (!upright) {
        const right = !document.querySelector('.touch.mirror')
        for (const a of items) {
          if (!a.id || !THUMB.most.includes(a.id)) continue
          const cx = (a.r.left + a.r.right) / 2, cy = (a.r.top + a.r.bottom) / 2
          const d = Math.hypot(right ? W - cx : cx, H - cy)
          far = Math.max(far, d)
          if (d > THUMB.reachPx) probs.push(`${a.n} out of thumb reach (${Math.round(d)} px)`)
        }
      }
      return { probs, n: items.length, far: Math.round(far) }
    }, { inset, upright, THUMB, USE_WORDS, heat })
    const res = await check(false)
    const resMg = await check(true) // again on a machine gun: the heat bar instead of the ammo
    res.probs.push(...resMg.probs.filter((p) => p.includes('.heat')))
    const tag = `${w}x${h}-${upright ? 'upright' : 'sideways'}-${L.name}`
    if (shots) { await check(false); await page.screenshot({ path: path.join(out, tag + '.jpg'), type: 'jpeg', quality: 70 }) }
    console.log(`${res.probs.length ? 'FAIL' : 'ok  '} ${tag} (${res.n} items${upright ? '' : `, furthest thumb button ${res.far} px`})${res.probs.length ? ': ' + res.probs.join('; ') : ''}`)
    bad += res.probs.length ? 1 : 0
    await ctx.close()
  }
  await browser.close()
  console.log(bad ? `${bad} layouts with problems` : 'all layouts clear')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

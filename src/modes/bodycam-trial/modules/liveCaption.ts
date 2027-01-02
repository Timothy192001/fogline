import { makeLiveCaptions } from '../liveCaption.ts'
import type { BodycamAPI } from '../registry.ts'

const UNSPOKEN = 'bodycam-unspoken', SPOKEN = 'bodycam-spoken'
const LOG = '[role="log"][aria-label="Radio"]'

interface Rolling { row: HTMLElement; text: Text; from: number }

/** Hides the words of a radio caption that have not been spoken yet. Custom
 * highlights paint them out without touching the HUD's text, so its wrapping,
 * fades and screen reader output stay as they are. Browsers without custom
 * highlights, and reduced motion, show each line whole. */
export function registerBodycamModule({ ui, state, reducedMotion, register }: BodycamAPI): void {
  if (reducedMotion || typeof Highlight === 'undefined' || !CSS.highlights) return
  const step = makeLiveCaptions()
  const unspoken = new Highlight(), spoken = new Highlight()
  const style = document.createElement('style')
  let log: HTMLElement | null = null
  let painted: Rolling[] = []

  function paint(next: Rolling[]) {
    if (next.length === painted.length && next.every((p, i) => p.text === painted[i].text && p.from === painted[i].from)) return
    for (const { row } of painted) row.style.textShadow = ''
    unspoken.clear()
    spoken.clear()
    for (const { row, text, from } of next) {
      // A highlight recolours the glyphs but leaves the row's own shadow under
      // them, which reads as black ghost words over a glove. Take the shadow
      // off the row until the line is whole, and put it under the spoken part.
      row.style.textShadow = 'none'
      unspoken.add(new StaticRange({ startContainer: text, startOffset: from, endContainer: text, endOffset: text.length }))
      spoken.add(new StaticRange({ startContainer: text, startOffset: 0, endContainer: text, endOffset: from }))
    }
    painted = next
  }

  register({
    order: 101, // right after the HUD has written its captions
    onInit() {
      document.head.append(style)
      CSS.highlights.set(UNSPOKEN, unspoken)
      CSS.highlights.set(SPOKEN, spoken)
    },
    onAfterRender() {
      if (!log?.isConnected) {
        log = ui.querySelector<HTMLElement>(LOG)
        if (!log) return
        style.textContent = `::highlight(${UNSPOKEN}){color:transparent}
          ::highlight(${SPOKEN}){text-shadow:${getComputedStyle(log).textShadow}}`
      }
      const lines: { row: HTMLElement; text: Text }[] = []
      for (const row of log.children) {
        if (row.firstChild instanceof Text) lines.push({ row: row as HTMLElement, text: row.firstChild })
      }
      const shown = step(lines.map(({ text }) => text.data), state.time)
      paint(lines.map((line, i) => ({ ...line, from: shown[i] })).filter(({ text, from }) => from < text.length))
    },
    dispose() {
      paint([])
      // A new trial may already have registered its own.
      for (const [name, highlight] of [[UNSPOKEN, unspoken], [SPOKEN, spoken]] as const) {
        if (CSS.highlights.get(name) === highlight) CSS.highlights.delete(name)
      }
      style.remove()
    },
  })
}

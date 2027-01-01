import { syllables } from './audioSynth.ts'

// Live captions roll in as somebody speaks. Seconds throughout. No three or
// page access, so node can test it. Read each call, so it tunes live.
export const LIVE_CAPTION = {
  /** Seconds per syllable. The radio voice takes about 0.25 to 0.3: keep the
   * words a little ahead of it, so a warning never waits for the sound. */
  syllable: 0.15,
  breath: 0.12, // extra pause after the end of a sentence
  longest: 0.9, // every word is up by now, however long the line
}

export interface Word { /** Index of its first character in the line. */ at: number; /** Seconds after the line starts. */ onset: number }

/** When each word of a caption appears. The ">>" comes up with the first. */
export function wordOnsets(line: string, config = LIVE_CAPTION): Word[] {
  const words: Word[] = []
  let time = 0
  for (const { 0: text, index } of line.matchAll(/\S+/g)) {
    if (/^>+$/.test(text)) continue
    words.push({ at: index, onset: time })
    time += config.syllable * syllables(text.replaceAll('’', "'")) + (/[.!?…]$/.test(text) ? config.breath : 0)
  }
  // Squeeze a long line evenly rather than dumping its tail all at once.
  const last = words.at(-1)?.onset ?? 0
  const scale = last > config.longest ? config.longest / last : 1
  return words.map(({ at, onset }) => ({ at, onset: onset * scale }))
}

/** Characters on screen `age` seconds into a line. Includes the space before
 * the next word, and the whole line once its last word is up. */
export function spokenLength(line: string, words: readonly Word[], age: number): number {
  return words.find((word, i) => i > 0 && word.onset > age + 1e-9)?.at ?? line.length
}

/** Follows the lines on show. Keyed by text, since the HUD moves a line to
 * another row when the one above it expires and it must not start over. */
export function makeLiveCaptions(config = LIVE_CAPTION) {
  let live = new Map<string, { since: number; words: Word[] }>()
  return (lines: readonly string[], now: number): number[] => {
    const next: typeof live = new Map()
    const shown = lines.map(line => {
      const entry = live.get(line) ?? next.get(line) ?? { since: now, words: wordOnsets(line, config) }
      next.set(line, entry)
      return spokenLength(line, entry.words, now - entry.since)
    })
    live = next
    return shown
  }
}

// Small helpers for Blighthold's node tests (the shared assert typings have no `rejects`).
export async function rejects(p: Promise<unknown>, re?: RegExp): Promise<void> {
  try { await p } catch (e) {
    if (re && !re.test(String(e instanceof Error ? e.message : e))) throw new Error(`rejected with the wrong error: ${String(e)}`)
    return
  }
  throw new Error('expected a rejection')
}

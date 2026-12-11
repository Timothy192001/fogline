// Minimal typing for node:fs as the Blighthold test files use it (no @types/node).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function existsSync(path: string): boolean
  const fs: { readFileSync: typeof readFileSync; existsSync: typeof existsSync }
  export default fs
}

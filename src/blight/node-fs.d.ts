// Minimal typing for node:fs as the Blighthold test files use it (no @types/node).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function existsSync(path: string): boolean
  export function readFileSync(path: string): Uint8Array
  const fs: { readFileSync: { (path: string, encoding: 'utf8'): string; (path: string): Uint8Array }; existsSync: typeof existsSync }
  export default fs
}

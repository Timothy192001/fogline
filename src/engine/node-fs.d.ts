// Minimal typing for the extra node:fs calls the Step 99 coverage guard uses (no @types/node).
// Merges with the readFileSync / existsSync typing in src/blight/node-fs.d.ts.
declare module 'node:fs' {
  export function readdirSync(path: string): string[]
  export function statSync(path: string): { isDirectory(): boolean }
}

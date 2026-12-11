// Camera spots for screenshots and checks (?spot=<id>): every look step shoots the same places.
// Positions follow reference/blight/THORNWICK_LAYOUT.md (x east, z south, the fields north at -z).
export interface Spot { id: string; label: string; pos: [number, number, number]; look: [number, number, number]; fov?: number }

export const SPOTS: Spot[] = [
  { id: 'gate', label: 'North gate from the fields', pos: [7, 1.7, -82], look: [0, 3, -60] },
  { id: 'wallwalk', label: 'Wall-walk by the gate, looking out', pos: [-8, 4.7, -58.5], look: [6, 0.5, -92] },
  { id: 'square', label: 'Village square', pos: [9, 1.7, 11], look: [0, 1.4, 0] },
  { id: 'smithy', label: 'Smithy interior', pos: [21, 1.6, -9], look: [17, 0.9, -14] },
  { id: 'churchyard', label: 'Church yard', pos: [-27, 1.7, 22], look: [-36, 2.5, 8] },
  { id: 'marsh', label: 'Marsh edge', pos: [58, 1.6, -86], look: [72, 0, -116] },
  { id: 'keeptop', label: 'Old Keep top, by the Beacon', pos: [35, 19.6, 41], look: [0, 0, -45], fov: 60 },
  // the Step 10 placeholder square (kept until the blockout replaces it)
  { id: 'shell', label: 'Placeholder gate (Step 10)', pos: [3, 2.2, 2], look: [0, 1.6, -14] },
]

export function spotById(id: string | null): Spot | null {
  return SPOTS.find((s) => s.id === id) ?? null
}

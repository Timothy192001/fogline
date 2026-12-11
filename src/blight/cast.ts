// The Blighthold cast (Step 28): every forged person, by role. Recipes live in recipes/blight/<id>.json and are built
// by `python3 tools/forge/forge.py recipes/blight/<id>.json` into public/blight/models/<id>.json (+ .glb levels).
// Triangle budgets by id prefix are in tools/blight/budget.json (player 45k, watch 30k, survivor 30k, dead 30k).
// `teeth` in each recipe (missing teeth, yellowing) is recorded here for the mouth step (38) to use.

export type CastRole = 'player' | 'watch' | 'survivor' | 'dead'
/** hero: has the Ultra hero skin set (<id>_4k.glb: 4096 face and hands), the player only. */
export interface CastMember { id: string; role: CastRole; label: string; hero?: boolean }

export const CAST: CastMember[] = [
  { id: 'player_man', role: 'player', label: 'Player (man)', hero: true },
  { id: 'player_woman', role: 'player', label: 'Player (woman)', hero: true },
  { id: 'watch_archer_1', role: 'watch', label: 'Watch archer (Aldric)' },
  { id: 'watch_archer_2', role: 'watch', label: 'Watch archer (Nell)' },
  { id: 'watch_crossbow_1', role: 'watch', label: 'Watch crossbowman (Brannoc)' },
  { id: 'watch_crossbow_2', role: 'watch', label: 'Watch crossbowman (Hesk)' },
  { id: 'watch_spear_1', role: 'watch', label: 'Watch spearman (Osk)' },
  { id: 'watch_spear_2', role: 'watch', label: 'Watch spearwoman (Maud)' },
  { id: 'watch_spear_3', role: 'watch', label: 'Watch spearman (Tobin)' },
  { id: 'watch_captain', role: 'watch', label: 'Watch captain (Edda)' },
  { id: 'survivor_smith', role: 'survivor', label: 'Smith (Garrow)' },
  { id: 'survivor_healer', role: 'survivor', label: 'Healer (Wenna)' },
  { id: 'survivor_elder', role: 'survivor', label: 'Elder (Hob)' },
  { id: 'survivor_farmer', role: 'survivor', label: 'Farmer (Joan)' },
  { id: 'survivor_carpenter', role: 'survivor', label: 'Carpenter (Piet)' },
  { id: 'survivor_tanner', role: 'survivor', label: 'Tanner (Ysolt)' },
  { id: 'dead_shambler_thin', role: 'dead', label: 'Shambler (thin)' },
  { id: 'dead_shambler_broad', role: 'dead', label: 'Shambler (broad)' },
  { id: 'dead_shambler_woman', role: 'dead', label: 'Shambler (woman)' },
  { id: 'dead_fevered', role: 'dead', label: 'Fevered' },
  { id: 'dead_crawler', role: 'dead', label: 'Crawler' },
  { id: 'dead_shrieker', role: 'dead', label: 'Shrieker' },
  { id: 'dead_bloater', role: 'dead', label: 'Bloater' },
  { id: 'dead_leaper', role: 'dead', label: 'Leaper' },
]

export const castByRole = (role: CastRole): CastMember[] => CAST.filter((c) => c.role === role)
export const castUrl = (id: string, base = '/'): string => `${base}blight/models/${id}.json`

/** The meta files to try for a cast member on a tier, best first; the base model is always last (Step 29).
 *  High: <id>.high.json (2048 skin, KTX2); Ultra: the hero set <id>.ultra.json for the player, else the High set. */
export function castFiles(id: string, tier: 'low' | 'medium' | 'high' | 'ultra', ktxOk = true): string[] {
  const c = CAST.find((m) => m.id === id)
  const base = `${id}.json`
  if (!c || !ktxOk) return [base]
  if (tier === 'ultra') return c.hero ? [`${id}.ultra.json`, `${id}.high.json`, base] : [`${id}.high.json`, base]
  if (tier === 'high') return [`${id}.high.json`, base]
  return [base]
}

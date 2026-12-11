// Every Blighthold file: id, path under public/blight/, kind, the tiers that load it, size in bytes.
// Made by `node tools/blight/manifest.mjs` (run it after adding files; sizes are re-measured from disk).
import type { AssetEntry } from './assets.ts'

export const FILES: AssetEntry[] = [
  {id: 'fogline/models/soldier_2.far',path: '../models/soldier_2.far.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 129384},
  {id: 'fogline/models/soldier_2',path: '../models/soldier_2.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 1030156},
  {id: 'fogline/models/soldier_2.lod',path: '../models/soldier_2.lod.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 257192},
  {id: 'fogline/models/zombie_crawler.far',path: '../models/zombie_crawler.far.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 110188},
  {id: 'fogline/models/zombie_crawler',path: '../models/zombie_crawler.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 938628},
  {id: 'fogline/models/zombie_crawler.lod',path: '../models/zombie_crawler.lod.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 227504},
  {id: 'fogline/models/zombie_heavy.far',path: '../models/zombie_heavy.far.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 159132},
  {id: 'fogline/models/zombie_heavy',path: '../models/zombie_heavy.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 1069168},
  {id: 'fogline/models/zombie_heavy.lod',path: '../models/zombie_heavy.lod.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 288652},
  {id: 'fogline/models/zombie_runner.far',path: '../models/zombie_runner.far.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 129868},
  {id: 'fogline/models/zombie_runner',path: '../models/zombie_runner.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 992772},
  {id: 'fogline/models/zombie_runner.lod',path: '../models/zombie_runner.lod.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 262992},
  {id: 'fogline/models/zombie_thin.far',path: '../models/zombie_thin.far.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 130148},
  {id: 'fogline/models/zombie_thin',path: '../models/zombie_thin.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 1042700},
  {id: 'fogline/models/zombie_thin.lod',path: '../models/zombie_thin.lod.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 267408},
  {id: 'light/probes',path: 'light/probes.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 19002},
  {id: 'models/anims',path: 'models/anims.glb',kind: 'glb',tiers: ['low','medium','high','ultra'],bytes: 1055584},
  {id: 'models/stand_dead_crawler',path: 'models/stand_dead_crawler.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 361},
  {id: 'models/stand_dead_heavy',path: 'models/stand_dead_heavy.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 350},
  {id: 'models/stand_dead_runner',path: 'models/stand_dead_runner.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 356},
  {id: 'models/stand_dead_thin',path: 'models/stand_dead_thin.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 346},
  {id: 'models/stand_villager',path: 'models/stand_villager.json',kind: 'json',tiers: ['low','medium','high','ultra'],bytes: 337},
]

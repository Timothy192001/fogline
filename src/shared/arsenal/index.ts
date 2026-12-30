// Load with import() from the owning mode. No global listeners, shared scene
// state or GPU allocations at module evaluation. Hosts own input and ammo.
export { buildPistol, buildMagazine, buildCase, createPistol, pistolAnchors, SLIDE_TRAVEL, type Pistol } from './model.ts'
export { createMaterial, createPistolMaterials, oiledWalnut, bluedSteel, brass, polymer, mud, grime, type Kit } from './materials.ts'
export { budget, type Quality, type Finish } from './finish.ts'
export { createReflections, type ReflectionOptions } from './reflections.ts'
export { createEffects, caseGeometry, type EffectOptions, type Shot } from './effects.ts'
export { pistolReport, reloadSound, shellCasing, bounceTimes, type ReloadSound } from './audio.ts'
export * from './handling.ts'

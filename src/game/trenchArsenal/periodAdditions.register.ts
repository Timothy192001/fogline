// The period additions' entry point: the cavalry carbine, the long officer's pistol and its shoulder
// stock, and the period gun sounds with open-trench and dugout echoes (periodAdditions/README.md).
//
// Load it with import() from the trench game once its audio, gun view model, dropped guns and use
// prompts exist, and dispose it when the mode is left:
//
//   import('./trenchArsenal/periodAdditions.register.ts').then((m) => {
//     this.period = m.installPeriodAdditions({ audio: this.audio, vm: this.combat.vm, ground: this.ground,
//       interact: this.interact, scene: this.stage.scene, camera: this.stage.camera })
//   })
//
// Nothing runs when this file is merely imported: no listeners, no scene changes, no GPU work.
export { installPeriodAdditions, FINDS, type PeriodAdditions, type PeriodHost } from './periodAdditions/runtime.ts'
export { VARIANTS, variantDef, variantOf, fitStock, unfitStock, type VariantKey } from './periodAdditions/variants.ts'
export { PERIOD_SOUNDS } from './periodAdditions/sounds.ts'

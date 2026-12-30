import { createKit, createLook } from '../../weaponModel.ts'

/** A single vertex-tinted finish for the whole action, including moving parts.
 * Keep the trial's light falloff and cloth shaders local to this instance. */
export function carbineMaterials() {
  const look = createLook()
  const kit = createKit(look)
  const metal = kit.steel
  metal.vertexColors = true
  metal.color.setScalar(1)
  metal.metalness = .44
  metal.roughness = .61
  const compile = metal.onBeforeCompile
  metal.onBeforeCompile = (shader, renderer) => {
    compile.call(metal, shader, renderer)
    // Dark inserts are rough, exposed steel at milled edges picks up a finer highlight.
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor += .17 - .41 * smoothstep(.018, .16, diffuseColor.g);
    `)
  }
  metal.customProgramCacheKey = () => 'compact-carbine-anodized'
  return {
    kit, metal,
    dispose() {
      for (const m of [kit.glove, kit.armour, kit.sleeve, metal, kit.polymer, kit.dark,
        kit.brass, kit.copper, kit.tritium, kit.lens, ...kit.textures]) m.dispose()
    },
  }
}

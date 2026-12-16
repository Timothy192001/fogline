// Shaders compiled ahead of time, off the frame. three.js builds a material's shader the first time something using
// it is drawn, and on a phone that build stops the game for a moment: the first runner, the first WW2 zombie, a
// soldier's simpler detail level. Bodies loaded into a pool (hidden till used) are handed to warmShaders as they
// load; compileAsync lets the browser build the shaders in the background (KHR_parallel_shader_compile) instead of
// stopping a frame. Nothing drawn changes; the work just happens before it's needed.
import * as THREE from 'three'

/** Build the shaders for everything under `root` (hidden parts too: compile() walks the lot), lit as in `scene`. */
export function warmShaders(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
  try {
    return renderer.compileAsync(root, camera, scene).then(() => undefined, (e) => console.warn('warmShaders', e))
  } catch (e) {
    console.warn('warmShaders', e)
    return Promise.resolve()
  }
}

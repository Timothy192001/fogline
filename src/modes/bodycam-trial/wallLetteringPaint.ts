import * as THREE from 'three'
import { LETTERING, NOTICES, WALLS, noticeRect, setNotice } from './wallLettering.ts'

const COUNT = NOTICES.length
const WIDE = 512, TALL = 160 // pixels for each notice, one above another

/** Drawn from our own strokes: a device's fonts never decide how it looks. */
function stencils() {
  const canvas = document.createElement('canvas')
  canvas.width = WIDE
  canvas.height = TALL * COUNT
  const g = canvas.getContext('2d')!
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.strokeStyle = '#fff'
  g.miterLimit = 2.5
  NOTICES.forEach((notice, row) => {
    const { width, height, letters, stroke } = setNotice(notice)
    const { cap } = notice
    for (const { glyph, x, y } of letters) {
      g.save()
      // Notice metres, Y up, to its row of the canvas.
      g.setTransform(WIDE / width, 0, 0, -TALL / height, WIDE * x / width, TALL * (row + 1 - y / height))
      g.beginPath()
      g.rect(0, 0, glyph.width * cap, cap)
      g.clip()
      g.lineWidth = stroke
      for (const line of glyph.strokes) {
        g.beginPath()
        line.forEach(([u, v]) => g.lineTo(u * cap, v * cap))
        g.stroke()
      }
      g.restore()
    }
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

const pars = /* glsl */ `
  varying vec3 vPlace, vFace;
  uniform sampler2D stencils;
  uniform vec4 notices[${COUNT}]; // left, bottom, 1 / width, 1 / height
  uniform vec4 noticeWalls[${COUNT}]; // facing x, facing z, face, reading direction
  float stencil() {
    // Taken outside the loop, where they are defined for every pixel.
    vec2 dx = dFdx(vMetres), dy = dFdy(vMetres);
    for (int i = 0; i < ${COUNT}; i++) {
      vec4 w = noticeWalls[i], n = notices[i];
      if (dot(vFace.xz, w.xy) < 0.9 || abs(dot(vPlace.xz, abs(w.xy)) - w.z) > 0.01) continue;
      vec2 at = (vec2(w.w * vMetres.x, vMetres.y) - n.xy) * n.zw;
      if (min(at.x, at.y) < 0.0 || max(at.x, at.y) > 1.0) continue;
      vec2 scale = n.zw * vec2(1.0, ${(1 / COUNT).toFixed(6)});
      return textureGrad(stencils, vec2(at.x, (float(i) + 1.0 - at.y) * ${(1 / COUNT).toFixed(6)}), dx * scale, dy * scale).r;
    }
    return 0.0;
  }
`

// Straight after the wall mixes its paint with the bare plaster, so the
// letters come away with it and the damp, soot and cracks go over the top.
const anchor = 'vec3 tone = mix(paint, under, bare);'
const [thin, whole] = LETTERING.worn
const paint = /* glsl */ `
  ${anchor}
  float rubbed = 0.65 * texture2D(decay, p * 1.7 + 0.23).r + 0.35 * texture2D(decay, p * 6.1).g;
  float lettering = stencil() * (1.0 - bare) * ${LETTERING.strength.toFixed(3)} * smoothstep(${thin.toFixed(3)}, ${whole.toFixed(3)}, rubbed);
  tone = mix(tone, vec3(${LETTERING.ink.map(v => v.toFixed(4)).join(', ')}) * mix(1.0, grit, 0.3), lettering);
`

/** Paints the notices into the wall's own shader. No extra meshes to draw, to
 * trace a bullet against, or to flicker against the plaster. */
export function lettered(material: THREE.MeshStandardMaterial) {
  const compile = material.onBeforeCompile
  const texture = stencils()
  const uniforms = {
    stencils: { value: texture },
    notices: { value: NOTICES.map(n => {
      const { left, bottom, width, height } = noticeRect(n)
      return new THREE.Vector4(left, bottom, 1 / width, 1 / height)
    }) },
    noticeWalls: { value: NOTICES.map(({ wall }) => {
      const { axis, face, right, into } = WALLS[wall]
      return new THREE.Vector4(axis === 'x' ? into : 0, axis === 'z' ? into : 0, face, right)
    }) },
  }
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace, vFace;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPlace = position;\nvFace = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${pars}`)
      .replace(anchor, paint)
  }
  material.addEventListener('dispose', () => texture.dispose())
  return material
}

import * as THREE from 'three'
import { FINISH_SEED, boxFromMatrix, classifyBox, finishNoise, noiseSide, packFinish, type BoxFinish } from './fallbackFinish.ts'

/**
 * A weathered finish for the scaffold's one instanced corridor batch. It is a
 * clone of the batch's own material, so colour, roughness, metalness, fog and
 * lighting behave as before, and every instance tint still multiplies in.
 * What it adds is computed per fragment from world-space metres, so the stains
 * run on across neighbouring boxes instead of restarting on each one:
 * - plaster: broad mottle, water runs and tide lines from the ceiling, rising
 *   damp, soot under the cornice, flaking paint, mildew specks, hairline cracks,
 * - timber: upright boards with V-joints on panelling, grain running along each
 *   rib or rail, varnish worn off the arrises, rounded edges that catch light,
 * - tiles: per-tile glaze, chipped and rounded edges, grime in the joints,
 *   dirt, traffic wear and a few wet patches,
 * - ironwork rust and brass tarnish.
 * Vertex positions are untouched, so the shadow pass, shadows and the bounds
 * are exactly the batch's own.
 */

/** Keep in step with KIND in fallbackFinish.ts. */
const shared = /* glsl */ `
  varying vec3 vFinishWorld;
  varying vec3 vFinishLocal;
  varying vec3 vFinishHalf;
  varying vec3 vFinishFace;
  varying vec4 vFinishData;
  varying mat3 vFinishFrame;
`

const vertexPars = /* glsl */ `
  ${shared}
  uniform highp sampler2D finishData;
  uniform vec3 finishBoxCentre;
  uniform vec3 finishBoxSize;
`

const vertexBody = /* glsl */ `
  #ifdef USE_INSTANCING
    mat4 finishInstance = instanceMatrix;
    int finishWidth = textureSize(finishData, 0).x;
    vFinishData = texelFetch(finishData, ivec2(gl_InstanceID % finishWidth, gl_InstanceID / finishWidth), 0);
  #else
    mat4 finishInstance = mat4(1.0);
    vFinishData = vec4(0.0);
  #endif
  {
    vec3 scale = vec3(length(finishInstance[0].xyz), length(finishInstance[1].xyz), length(finishInstance[2].xyz));
    vFinishHalf = 0.5 * finishBoxSize * scale;
    vFinishLocal = (transformed - finishBoxCentre) * scale;
    vFinishFace = objectNormal;
    mat3 axes = mat3(modelMatrix) * mat3(finishInstance);
    vFinishWorld = (modelMatrix * finishInstance * vec4(transformed, 1.0)).xyz;
    mat3 toView = mat3(viewMatrix) * axes;
    vFinishFrame = mat3(normalize(toView[0]), normalize(toView[1]), normalize(toView[2]));
  }
`

const fragmentPars = /* glsl */ `
  ${shared}
  uniform sampler2D finishNoise;
  float finishHash(float n) { return fract(sin(n * 91.345 + 47.853) * 43758.5453); }
  vec4 finishTex(vec2 p) { return texture2D(finishNoise, p); }
  // A thin line where a noise field crosses 0.5, kept about a pixel wide.
  float finishLine(float field, float width) {
    return 1.0 - smoothstep(0.0, width + fwidth(field), abs(field - 0.5));
  }
  // Surface relief from a height in metres, by screen-space derivatives.
  vec3 finishBump(vec3 n, float h, vec3 position) {
    vec3 dpx = dFdx(position), dpy = dFdy(position);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - grad);
  }
`

/** Fragment body: sets finishTint (multiplies the tinted albedo), finishMix /
 * finishOver (an absolute colour blended over it), finishRough, finishHeight
 * (metres) and finishBevel (box-frame tilt toward the nearest edges). */
const fragmentBody = /* glsl */ `
  float finishKind = floor(vFinishData.r * 255.0 + 0.5);
  int finishAxis = int(floor(vFinishData.g * 255.0 + 0.5));
  float finishSeed = vFinishData.b;
  bool finishKnown = vFinishData.a > 0.5;
  vec3 finishTint = vec3(1.0);
  vec3 finishOver = vec3(0.0);
  float finishMix = 0.0;
  float finishRough = roughness;
  float finishHeight = 0.0;
  vec3 finishBevel = vec3(0.0);

  vec3 fw = vFinishWorld;
  vec3 face = abs(vFinishFace);
  // The box axes in world space: the view frame turned back by the camera.
  mat3 finishAxes = transpose(mat3(viewMatrix)) * vFinishFrame;
  vec3 fn = abs(finishAxes * face);
  // World metres on the face: u along the wall (or x on floors), v up the wall.
  vec2 fp = fn.y > max(fn.x, fn.z) ? fw.xz : (fn.x > fn.z ? vec2(fw.z, fw.y) : fw.xy);
  int faceAxis = face.x > 0.5 ? 0 : (face.y > 0.5 ? 1 : 2);
  // Metres to the box's edge along each face axis; the normal axis never counts.
  vec3 toEdge = vFinishHalf - abs(vFinishLocal) + face * 1000.0;
  float edge = min(min(toEdge.x, toEdge.y), toEdge.z);
  vec3 outward = sign(vFinishLocal) * (1.0 - face);

  if (finishKnown && finishKind < 1.5) {
    // ---- Plaster: walls (0) and ceiling (1) --------------------------------
    vec2 p = fp;
    float blot = finishTex(p * 0.083).r, blot2 = finishTex(p * 0.21 + 0.31).r;
    float mid = finishTex(p * 0.47 + 0.11).g, grit = finishTex(p * 1.9).b;
    float speckle = finishTex(p * 5.7 + 0.17).b;
    float mottle = 0.55 * blot + 0.3 * blot2 + 0.15 * mid;
    float tone = mix(0.6, 1.02, smoothstep(0.18, 0.82, mottle)) * (0.9 + 0.2 * grit);
    vec3 tint = vec3(1.0);
    float stained = 0.0, tide = 0.0;
    if (finishKind < 0.5) {
      float y = fw.y;
      // Water from the floor above: one stained sheet with a ragged front.
      float reach = finishTex(vec2(p.x * 0.09, 0.37)).a;
      float front = y - (1.65 + 1.5 * reach) + 0.42 * (mid - 0.5) + 0.18 * (blot2 - 0.5);
      // The front comes and goes along the wall rather than ruling a line.
      float present = smoothstep(0.32, 0.6, blot + 0.3 * (mid - 0.5));
      stained = smoothstep(-0.03, 0.05, front) * present;
      tide = (1.0 - smoothstep(0.0, 0.03 + fwidth(front), abs(front - 0.01))) * present;
      // Rust-brown runs, long in y, in a few clusters, fading as they fall.
      float run = smoothstep(0.7, 0.9, finishTex(vec2(p.x * 1.3, y * 0.05) + 0.53).a)
        * smoothstep(0.5, 0.75, blot2) * smoothstep(0.7, 2.9, y + 0.9 * blot);
      // Rising damp from below the dado, with its own tide line.
      float wet = y - (1.38 + 0.38 * blot2 + 0.1 * grit);
      float damp = 1.0 - smoothstep(-0.02, 0.04, wet);
      float dampLine = (1.0 - smoothstep(0.0, 0.025 + fwidth(wet), abs(wet))) * smoothstep(0.3, 0.55, mid);
      float soot = smoothstep(2.55, 3.4, y) * (0.55 + 0.45 * mid);
      tint = mix(tint, vec3(0.93, 0.83, 0.64), 0.75 * stained);
      tone *= 1.0 - 0.16 * stained - 0.22 * tide;
      tint = mix(tint, vec3(0.62, 0.42, 0.25), 0.7 * run);
      tone *= 1.0 - 0.25 * run;
      tint = mix(tint, vec3(0.82, 0.86, 0.72), 0.6 * damp);
      tone *= 1.0 - 0.2 * damp - 0.2 * dampLine;
      tone *= 1.0 - 0.5 * soot;
    } else {
      // Ceiling: ring stains where water has pooled, and soot.
      float ring = blot - 0.6 + 0.25 * (mid - 0.5);
      stained = smoothstep(-0.02, 0.03, ring);
      tide = 1.0 - smoothstep(0.0, 0.025 + fwidth(ring), abs(ring));
      tint = mix(tint, vec3(0.9, 0.78, 0.58), 0.8 * stained);
      tone *= (1.0 - 0.2 * stained - 0.35 * tide) * (0.75 + 0.25 * blot2);
    }
    // Paint flaking off in sheets: bare plaster with a raised lip.
    // Thresholding one bilinear octave shows its texel grid up close; finer
    // octaves decide the actual edge so it frays instead of stair-stepping.
    float peelField = 0.56 * blot2 + 0.3 * mid
      + 0.1 * (finishTex(p * 1.13 + 0.27).g - 0.5) + 0.07 * (grit - 0.5) + 0.04 * (speckle - 0.5);
    float bare = smoothstep(0.6, 0.625, peelField);
    float lip = smoothstep(0.575, 0.6, peelField) * (1.0 - bare);
    tone *= mix(1.0 + 0.12 * lip, 0.62, bare);
    tint = mix(tint, vec3(0.86, 0.84, 0.8), bare);
    // Mildew specks and hairline cracks.
    float speck = smoothstep(0.8, 0.88, speckle) * (0.4 + 0.6 * stained);
    // Cracks: short broken runs, never a closed contour like a coastline.
    float crackField = finishTex(p * 0.8 + 0.13).g + 0.08 * finishTex(p * 3.1).r;
    float crack = finishLine(crackField, 0.0025)
      * smoothstep(0.6, 0.72, finishTex(p * 0.37 + 0.71).r) * smoothstep(0.45, 0.65, finishTex(p * 2.3 + 0.4).g);
    tone *= (1.0 - 0.6 * speck) * (1.0 - 0.4 * crack);
    finishTint = tint * tone;
    finishRough = clamp(0.9 + 0.08 * grit - 0.18 * stained + 0.05 * bare, 0.55, 1.0);
    finishHeight = 0.0004 * grit + 0.0006 * lip - 0.0009 * bare - 0.0004 * crack;
  } else if (finishKnown && finishKind < 2.5) {
    // ---- Floor tiles -------------------------------------------------------
    vec2 p = fp;
    float own = finishSeed;
    float dirt = smoothstep(0.35, 0.88, 0.6 * finishTex(p * 0.16).r + 0.4 * finishTex(p * 0.93).g);
    float chipField = finishTex(p * 3.3 + own).b;
    float chipWidth = 0.004 + 0.03 * smoothstep(0.4, 0.88, chipField);
    float px = fwidth(edge);
    float chip = 1.0 - smoothstep(chipWidth - px, chipWidth + px, edge);
    float joint = 1.0 - smoothstep(0.0, 0.004 + px, edge);
    float wear = smoothstep(0.45, 0.9, finishTex(p * 0.29 + 0.6).a);
    float water = smoothstep(0.76, 0.8, finishTex(p * 0.11 + 0.4).a + 0.08 * (finishTex(p * 1.4).g - 0.5));
    float craze = finishLine(finishTex(p * 2.1 + own * 5.0).g, 0.003) * step(0.72, own);
    float tone = (0.8 + 0.34 * own) * (0.92 + 0.12 * finishTex(p * 6.0).b);
    tone *= 1.0 - 0.5 * dirt;
    tone *= 1.0 + 0.1 * wear;
    tone *= 1.0 - 0.45 * water;
    tone *= 1.0 - 0.5 * craze;
    finishTint = vec3(tone);
    // Chips expose the pale biscuit, grimed over; the joints are black.
    finishOver = mix(vec3(0.2, 0.18, 0.15) * (1.0 - 0.45 * dirt), vec3(0.012, 0.011, 0.009), joint);
    finishMix = max(0.82 * chip, 0.88 * joint);
    finishRough = mix(0.3 + 0.42 * max(dirt, wear), 0.92, max(chip, joint));
    finishRough = mix(finishRough, 0.08, water * (1.0 - joint));
    finishHeight = -0.0012 * chip + 0.0003 * (own - 0.5);
    float radius = 0.004 + 0.012 * chip;
    finishBevel = outward * (1.0 - smoothstep(0.0, radius, edge + 0.0005)) * 0.85;
  } else if (finishKnown && finishKind < 4.5) {
    // ---- Timber: panelling (3) and ribs, rails, mouldings (4) -------------
    bool rib = finishKind > 3.5;
    int alongAxis = finishAxis == faceAxis ? (faceAxis + 2) % 3 : finishAxis;
    int acrossAxis = 3 - alongAxis - faceAxis;
    float along = dot(fw, finishAxes[alongAxis]), across = dot(fw, finishAxes[acrossAxis]);
    float shift = finishSeed * 17.0;
    float boardTone = 1.0, groove = 0.0;
    if (!rib && finishAxis != faceAxis) {
      // Tongue-and-groove boards, each a slightly different plank.
      float pitch = 0.118, b = across / pitch;
      float board = floor(b), f = fract(b);
      groove = 1.0 - smoothstep(0.0, 0.035 + fwidth(b), min(f, 1.0 - f));
      shift += finishHash(board) * 23.0;
      boardTone = 0.82 + 0.34 * finishHash(board + 7.0);
    }
    float meander = finishTex(vec2(across * 0.7, along * 0.06) + finishSeed).r;
    float figure = 0.5 + 0.5 * sin(across * 41.0 + meander * 11.0 + shift);
    figure = figure * figure * figure;
    float fibre = finishTex(vec2(across * 7.5, along * 0.21) + finishSeed * 3.1).b;
    float tone = (0.7 + 0.45 * fibre) * mix(1.0, 0.62, figure) * boardTone;
    if (finishAxis == faceAxis) tone *= 0.7 + 0.3 * finishTex(fp * 9.0).b; // end grain
    // Varnish rubbed through at the arrises and in patches, grime low down.
    float arris = 1.0 - smoothstep(0.002, rib ? 0.016 : 0.01, edge);
    float patchy = smoothstep(0.62, 0.9, finishTex(fp * 0.55 + 0.2).g + 0.25 * (fibre - 0.5));
    float worn = clamp(max(arris * smoothstep(0.3, 0.6, finishTex(fp * 4.0).b), patchy), 0.0, 1.0);
    float grime = (1.0 - smoothstep(0.0, 0.55, fw.y)) * (0.5 + 0.5 * finishTex(fp * 0.9).r);
    tone *= mix(1.0, 1.65, worn) * (1.0 - 0.45 * grime) * (1.0 - 0.5 * groove);
    // Proud ribs are handled and polished; flat panels sit back in the dirt
    // packed into their corners.
    tone *= rib ? 1.2 + 0.35 * arris : 0.88 * mix(0.6, 1.0, smoothstep(0.0, 0.035, edge));
    finishTint = mix(vec3(tone), vec3(tone) * vec3(1.05, 1.0, 0.92), worn);
    finishRough = mix(0.4 + 0.2 * fibre, 0.84, max(worn, groove));
    finishHeight = 0.00035 * fibre - 0.00025 * figure - 0.0015 * groove;
    float radius = rib ? 0.014 : 0.007;
    finishBevel = outward * (1.0 - smoothstep(0.0, radius, edge)) * (rib ? 1.1 : 0.7);
  } else if (finishKnown && finishKind < 5.5) {
    // ---- Ironwork ----------------------------------------------------------
    float rust = smoothstep(0.5, 0.8, finishTex(fp * 1.7 + finishSeed).g + 0.3 * (finishTex(fp * 6.0).b - 0.5));
    finishTint = vec3(0.8 + 0.4 * finishTex(fp * 5.0).b);
    finishOver = vec3(0.075, 0.032, 0.014);
    finishMix = 0.5 * rust;
    finishRough = mix(0.5, 0.92, rust);
    finishHeight = 0.0004 * rust;
    finishBevel = outward * (1.0 - smoothstep(0.0, 0.004, edge)) * 0.6;
  } else if (finishKnown) {
    // ---- Brass -------------------------------------------------------------
    float tarnish = smoothstep(0.3, 0.8, finishTex(fp * 3.0 + finishSeed).g);
    finishTint = mix(vec3(1.0), vec3(0.45, 0.42, 0.33), tarnish);
    finishRough = mix(0.32, 0.7, tarnish);
    finishBevel = outward * (1.0 - smoothstep(0.0, 0.006, edge)) * 0.8;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb * finishTint, finishOver, finishMix);
`

const normalBody = /* glsl */ `
  if (finishKnown) {
    normal = normalize(normal + vFinishFrame * finishBevel);
    normal = finishBump(normal, finishHeight, -vViewPosition);
  }
`

// Pale plaster under a close flashlight clips to a flat white disc and hides
// every stain. Ease off only the spot's hottest incident light, with unit
// slope at the knee so the beam's falloff, cookie and shadow keep their shape.
const spotPars = /* glsl */ `
  #if NUM_SPOT_LIGHTS > 0
    void finishSpot(const in SpotLight lamp, const in vec3 p, out IncidentLight light) {
      getSpotLightInfo(lamp, p, light);
      // Meter on the lamp's axis, as meterBeam in asylumMaterials.ts does.
      // Metering each pixel would flatten the beam's soft edge into a disc.
      float peak = max(max(lamp.color.r, lamp.color.g), lamp.color.b)
        * getDistanceAttenuation(length(lamp.position - p), lamp.distance, lamp.decay);
      float knee = 2.4;
      float excess = max(peak - knee, 0.0);
      light.color *= (knee + 2.6 * excess / (2.6 + excess)) / max(knee, peak);
    }
  #endif
`

/** Replace `anchor` with the result of `make(anchor)`; report a missing chunk. */
function patch(source: string, anchor: string, make: (anchor: string) => string, missing: string[]): string {
  if (!source.includes(anchor)) {
    missing.push(anchor)
    return source
  }
  return source.replace(anchor, make(anchor))
}

export interface FinishMaterial {
  material: THREE.MeshStandardMaterial
  /** Proxy for compiling the program before the swap; same flags as the batch. */
  proxy: THREE.InstancedMesh
  finishes: BoxFinish[]
  dispose(): void
}

/** Measure the batch geometry without touching its cached bounds. */
function geometryBounds(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = min.clone().negate(), v = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    min.min(v)
    max.max(v)
  }
  return { centre: min.clone().add(max).multiplyScalar(0.5), size: max.sub(min) }
}

/** Read the batch's boxes and decide each one's surface. */
export function surveyBatch(batch: THREE.InstancedMesh, size: THREE.Vector3, centre: THREE.Vector3): BoxFinish[] {
  const matrices = batch.instanceMatrix.array, colours = batch.instanceColor?.array
  const unit = (v: number) => (Math.abs(v) > 1e-9 ? v : 1)
  const finishes: BoxFinish[] = []
  for (let i = 0; i < batch.count; i++) {
    const box = boxFromMatrix(matrices, i * 16)
    // Instances scale the geometry: report the real box size and centre.
    const scaled: [number, number, number] = [box.size[0] * unit(size.x), box.size[1] * unit(size.y), box.size[2] * unit(size.z)]
    const offset = new THREE.Vector3(centre.x, centre.y, centre.z)
      .applyMatrix4(new THREE.Matrix4().fromArray(matrices, i * 16))
    const tint: [number, number, number] = colours ? [colours[i * 3], colours[i * 3 + 1], colours[i * 3 + 2]] : [1, 1, 1]
    finishes.push(classifyBox({ size: scaled, centre: [offset.x, offset.y, offset.z], tint }, i))
  }
  return finishes
}

export function createFinishMaterial(batch: THREE.InstancedMesh, original: THREE.MeshStandardMaterial,
  quality: string, seed = FINISH_SEED): FinishMaterial {
  const bounds = geometryBounds(batch.geometry)
  const finishes = surveyBatch(batch, bounds.size, bounds.centre)
  const packed = packFinish(finishes)
  const data = new THREE.DataTexture(packed.data, packed.width, packed.height)
  data.magFilter = data.minFilter = THREE.NearestFilter
  data.generateMipmaps = false
  data.needsUpdate = true

  const side = noiseSide(quality)
  const noise = new THREE.DataTexture(finishNoise(seed, side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.anisotropy = quality === 'low' ? 1 : 4
  noise.needsUpdate = true

  const material = original.clone()
  material.name = `${original.name || 'corridor'} (weathered fallback)`
  material.customProgramCacheKey = () => 'bodycam-fallback-finish-v1'
  material.onBeforeCompile = shader => {
    const missing: string[] = []
    shader.uniforms.finishData = { value: data }
    shader.uniforms.finishNoise = { value: noise }
    shader.uniforms.finishBoxCentre = { value: bounds.centre }
    shader.uniforms.finishBoxSize = { value: bounds.size }
    let vertex = shader.vertexShader
    vertex = patch(vertex, '#include <common>', a => `${a}\n${vertexPars}`, missing)
    vertex = patch(vertex, '#include <project_vertex>', a => `${a}\n${vertexBody}`, missing)
    let fragment = shader.fragmentShader
    fragment = patch(fragment, '#include <common>', a => `${a}\n${fragmentPars}`, missing)
    fragment = patch(fragment, '#include <lights_pars_begin>', a => `${a}\n${spotPars}`, missing)
    fragment = patch(fragment, '#include <color_fragment>', a => `${a}\n${fragmentBody}`, missing)
    fragment = patch(fragment, '#include <roughnessmap_fragment>', () => 'float roughnessFactor = finishRough;', missing)
    fragment = patch(fragment, '#include <normal_fragment_maps>', a => `${a}\n${normalBody}`, missing)
    fragment = patch(fragment, '#include <lights_fragment_begin>', a => `
      #define getSpotLightInfo finishSpot
      ${a}
      #undef getSpotLightInfo
    `, missing)
    if (missing.length) {
      // A three upgrade moved a chunk. Draw the batch exactly as before.
      console.warn('Bodycam Trial fallback finish could not patch', missing)
      return
    }
    shader.vertexShader = vertex
    shader.fragmentShader = fragment
  }

  const proxy = new THREE.InstancedMesh(batch.geometry, material, 1)
  proxy.name = 'Fallback finish compile proxy'
  proxy.setColorAt(0, new THREE.Color(1, 1, 1))
  proxy.castShadow = batch.castShadow
  proxy.receiveShadow = batch.receiveShadow
  proxy.frustumCulled = false

  let released = false
  return {
    material, proxy, finishes,
    dispose() {
      if (released) return
      released = true
      proxy.dispose()
      material.dispose()
      data.dispose()
      noise.dispose()
    },
  }
}

// Realism Stage 4 (REALISM_PROGRESS.md): Fogline's soldiers and zombies, closer to real people and real dead.
// Layered on top of graphics pass 2 (look-people.ts, which every character shares); this adds what differs per
// figure and per kind:
// - living skin: light bleeds a little past the shadow line with a warm red tint, as it does through real skin
//   (a wrapped-diffuse subsurface approximation; strength per tier, 0 on Low);
// - dead skin: no warm bleed, a grey-green pallor and darker blotches (zombies);
// - eyes: wet and glossy on the living, clouded milky on the dead;
// - every figure its own: skin tone and pallor, how dirty, how faded the uniform is, and (zombies) old blood
//   soaked into the collar, chest and cuffs. Values per character, so their .lod/.far meshes match.
// Patches are chained after whatever is already there and keyed per kind; per-figure values are uniforms.
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'

export const FLESH = {
  /** Subsurface strength per tier (living skin). */
  sss: { low: 0, medium: 0.55, high: 0.75 } as Record<string, number>,
  /** How far light wraps past the shadow line (0..1) and the colour it picks up. */
  wrap: 0.45,
  sssColor: [1.0, 0.32, 0.22] as [number, number, number],
}

/** The dead's skin, game-wide (uniforms: no recompile). `lift` brightens their tone; `tint` is the colour their
 *  pallor goes to (times the skin's grey). Fogline's own: dull grey-yellow-green; Holdfast sets a paler, cooler one. */
export const DEAD_SKIN = { lift: 1, tint: [0.92, 1.0, 0.9] as [number, number, number], /** 0..1: clothes filthier and torn through in small holes */ rags: 0 }
const shared = { uSss: { value: FLESH.sss.medium }, uFold: { value: 1 }, uDeadLift: { value: DEAD_SKIN.lift }, uDeadTint: { value: new THREE.Vector3(...DEAD_SKIN.tint) }, uDeadRags: { value: DEAD_SKIN.rags } }
/** Set the dead's skin (`setDeadSkin()` with nothing puts Fogline's own back). */
export function setDeadSkin(k: { lift: number; tint: [number, number, number]; rags?: number } = DEAD_SKIN): void { shared.uDeadLift.value = k.lift; shared.uDeadTint.value.set(...k.tint); shared.uDeadRags.value = k.rags ?? 0 }
/** Follow the quality tier (no recompile: a uniform). */
export function setFleshTier(tier: string): void { shared.uSss.value = FLESH.sss[tier] ?? FLESH.sss.medium }
/** Realism Stage 11: fold depth 0..1 (0 = flat cloth, as before; for comparison pictures and tuning). */
export function setFold(k: number): void { shared.uFold.value = k }

export type FleshKind = 'living' | 'dead'
interface Figure {
  uGlint: { value: number }; uTone: { value: THREE.Vector3 }; uPallor: { value: number }; uDirt: { value: number }
  uJaw: { value: THREE.Vector2 }
  uFade: { value: number }; uBlood: { value: number }; uSeed: { value: number }
  // Realism Stage 11: hair clipped short under a helmet or cap, and folds in the uniform
  uHead: { value: THREE.Vector3 }; uHeadH: { value: number }; uHairOn: { value: number }; uHairCol: { value: THREE.Color }
  uJoints: { value: THREE.Vector3[] }
}

/** Realism Stage 11 tuning (REALISM_PROGRESS.md). */
export const CLOTH = {
  /** Fold depth (bump strength) everywhere, and extra at elbows, knees, waist and armpits. */
  fold: 0.25, foldJoint: 1.1,
  /** How rough the cloth is (less plastic sheen); only raises it. */
  rough: 0.88,
  /** Hair colours (dark brown to sandy) for the clipped hair under a helmet. */
  hair: [0x1c140e, 0x2a1d13, 0x3b2a1b, 0x15110e, 0x4a3522, 0x241a12],
}

const JOINTS = ['lowerarm_l', 'lowerarm_r', 'calf_l', 'calf_r', 'upperarm_l', 'upperarm_r', 'pelvis', 'spine_02']
/** Bind-pose (rest) position of each named bone, from the first skinned mesh's skeleton. */
function bindBones(c: Character, names: string[]): (THREE.Vector3 | null)[] {
  let sk: THREE.Skeleton | null = null
  c.root.traverse((o) => { if (!sk && (o as THREE.SkinnedMesh).isSkinnedMesh) sk = (o as THREE.SkinnedMesh).skeleton })
  const s = sk as THREE.Skeleton | null
  return names.map((n) => {
    // through c.bones: a Mixamo-rigged body (the WW2 zombies) answers to these names there, not on the bone itself
    const bone = c.bones.get(n)
    const i = s && bone ? s.bones.indexOf(bone) : -1
    return s && i >= 0 ? new THREE.Vector3().setFromMatrixPosition(s.boneInverses[i].clone().invert()) : null
  })
}

let seedN = 1
const rnd = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

/** Per-figure values, made once per character and kept on its root. */
function figureOf(c: Character, kind: FleshKind): Figure {
  const have = c.root.userData.flesh as Figure | undefined
  if (have) return have
  const s = seedN++ * 1.618
  const r = (k: number) => rnd(s + k * 7.3)
  // skin tone: a spread of light-to-ruddy (living) or grey-to-sallow (dead), as multipliers on the modelled skin
  const tone = kind === 'living'
    ? new THREE.Vector3(0.92 + r(1) * 0.16, 0.9 + r(2) * 0.12, 0.88 + r(3) * 0.12)
    : new THREE.Vector3(0.56 + r(1) * 0.12, 0.6 + r(2) * 0.1, 0.48 + r(3) * 0.1) // dull grey-yellow-green, not chalk
  const f: Figure = {
    uGlint: { value: 0 }, uTone: { value: tone },
    uJaw: { value: new THREE.Vector2(1, 0) }, // cos, sin at the sculpted rest pose (open = .65)
    uPallor: { value: kind === 'living' ? r(4) * 0.15 : 0.45 + r(4) * 0.35 },
    uDirt: { value: kind === 'living' ? 0.3 + r(5) * 0.6 : 0.6 + r(5) * 0.4 },
    uFade: { value: r(6) * (kind === 'living' ? 0.35 : 0.55) },
    uBlood: { value: kind === 'living' ? 0 : 0.35 + r(7) * 0.65 },
    uSeed: { value: r(8) * 100 },
    uHead: { value: new THREE.Vector3(0, 1.6, 0.046) },
    uHeadH: { value: 0.16 },
    uHairOn: { value: 0 },
    uHairCol: { value: new THREE.Color(CLOTH.hair[Math.floor(r(9) * CLOTH.hair.length)]) },
    uJoints: { value: JOINTS.map(() => new THREE.Vector3(0, -9, 0)) },
  }
  // Realism Stage 11: where the head and joints are in the rest pose (the stains and hair are placed in it)
  const [head, neck, ...joints] = bindBones(c, ['Head', 'neck_01', ...JOINTS])
  if (head) { f.uHead.value.copy(head); f.uHeadH.value = neck ? (head.y - neck.y) * 1.65 : 0.16 }
  joints.forEach((j, i) => { if (j) f.uJoints.value[i].copy(j) })
  // hair hidden under a helmet or cap (gear.ts): paint it clipped short on the scalp instead of bare skin
  c.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && /hair/.test(m.name) && o.userData.hidden) f.uHairOn.value = 1 })
  c.root.userData.flesh = f
  return f
}

const NOISE = /* glsl */ `
  uniform float uGlint, uSss, uPallor, uDirt, uFade, uBlood, uSeed, uDeadLift, uDeadRags; uniform vec3 uTone, uDeadTint;
  uniform vec3 uHead, uHairCol; uniform float uHeadH, uHairOn, uFold; uniform vec3 uJoints[${8}];
  float lf_h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lf_n(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(lf_h(i), lf_h(i + vec3(1,0,0)), f.x), mix(lf_h(i + vec3(0,1,0)), lf_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(lf_h(i + vec3(0,0,1)), lf_h(i + vec3(1,0,1)), f.x), mix(lf_h(i + vec3(0,1,1)), lf_h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

/** Realism Stage 11: fold height in the rest pose, and the bump that tilts the normal by its slope. */
const FOLD = /* glsl */ `
  float lf_fold(vec3 p) {
    // near a joint (elbow, knee, shoulder, waist) the folds are deeper
    float lfJ = 0.0;
    for (int i = 0; i < 8; i++) lfJ = max(lfJ, 1.0 - smoothstep(0.05, 0.16, distance(p, uJoints[i])));
    // arms (out to the side, above the waist) fold across x, the rest across y; the bands wander with noise
    float lfArm = smoothstep(0.2, 0.3, abs(p.x)) * smoothstep(uJoints[6].y + 0.15, uJoints[6].y + 0.3, p.y);
    float lfAlong = mix(p.y, abs(p.x), lfArm);
    float lfW = lf_n(p * 3.0 + uSeed) * 1.5 + lf_n(p * 8.0) * 0.4;
    // a few soft, uneven folds (not ribbing): wide bands that come and go along the limb
    float lfBand = 1.0 - abs(sin(lfAlong * 9.0 + lfW * 0.9));
    lfBand = lfBand * lfBand * smoothstep(0.35, 0.75, lf_n(p * vec3(3.0, 9.0, 3.0) + uSeed + 7.0));
    float lfSoft = lf_n(p * 9.0 + 3.0);
    return (lfBand * (${CLOTH.fold.toFixed(2)} + ${CLOTH.foldJoint.toFixed(2)} * lfJ) + lfSoft * 0.3) * 0.005 * uFold;
  }`

const BUMP = /* glsl */ `
  // three's perturbNormalArb, with the height's slope per metre (the folds are sized in metres)
  vec3 lf_bump(vec3 pos, vec3 n, vec2 dH, float fd) {
    vec3 dpx = dFdx(pos), dpy = dFdy(pos);
    vec2 slope = dH / vec2(max(length(dpx), 1e-6), max(length(dpy), 1e-6));
    vec3 vSigmaX = normalize(dpx), vSigmaY = normalize(dpy);
    vec3 R1 = cross(vSigmaY, n), R2 = cross(n, vSigmaX);
    float fDet = dot(vSigmaX, R1) * fd;
    vec3 vGrad = sign(fDet) * (slope.x * R1 + slope.y * R2);
    return normalize(abs(fDet) * n - vGrad);
  }`

// All three WW models share these bind-space landmarks. The face and hands use the
// same skin material. Work in millimetres relative to the eyes, gating by depth
// so the features never appear on the nape. Only the close actor uses this shader.
const WW_FACE = /* glsl */ `
  {
    vec2 p = vec2(abs(vLfBind.x), vLfBind.y - 1.663) * 1000.;
    float front = smoothstep(.108, .139, vLfBind.z);
    vec2 eye = p - vec2(31., 0.);
    eye.y -= eye.x * .085;
    float orbit = 1. - smoothstep(.23, 1., length(eye / vec2(26., 19.)));
    float brow = 1. - smoothstep(.12, 1., length((eye - vec2(0., 17.)) / vec2(32., 10.)));
    float cheek = 1. - smoothstep(.1, 1., length((p - vec2(44., -24.)) / vec2(23., 14.)));
    float hollow = 1. - smoothstep(.1, 1., length((p - vec2(43., -49.)) / vec2(18., 21.)));
    // Only the forward surface of the upper lip catches moisture. The open jaw
    // and exposed teeth vary by mesh and retain their texture shading.
    float lip = (1. - smoothstep(.15, 1., length(vec2(p.x / 24., (p.y + 56.) / 6.))))
              * smoothstep(.158, .164, vLfBind.z);
    float opening = 1. - smoothstep(.55, 1., length(eye / vec2(14., 6.)));
    float iris = 1. - smoothstep(3.5, 5.4, length(eye));
    float pupil = 1. - smoothstep(1.3, 2.4, length(eye));
    float glint = 1. - smoothstep(.25, 1.25, length(eye - vec2(sign(vLfBind.x)*1.7, 1.6)));

    // A few millimetres of apparent relief. Take derivatives outside control flow
    // and fade the smaller forms as they fall below the pixel footprint.
    float detail = 1. - smoothstep(.004, .018, fwidth(vLfBind.y));
    float relief = front * (.0028*brow - .0038*orbit + .0028*cheek - .002*hollow
                   + .0009*lip + .0012*opening);
    vec2 slope = vec2(dFdx(relief), dFdy(relief));
    normal = lf_bump(-vViewPosition, normal, slope * detail, faceDirection);

    diffuseColor.rgb *= 1. + front * (.22*brow + .28*cheek - .35*hollow - .58*orbit);
    // A narrow broken capillary pattern over cold, uneven skin. Use the
    // existing bind coordinates so it follows the skull through each pose.
    float skin = front * (1. - smoothstep(86., 123., length(p))) * detail;
    float marbling = lf_n(vLfBind*140. + uSeed);
    float veins = 1. - smoothstep(.01, .07, abs(marbling - .46));
    float fleck = lf_n(vLfBind*485. + uSeed);
    diffuseColor.rgb *= mix(vec3(1.),vec3(1.24,.97,.89)*(.83+.37*fleck)
      - vec3(.08,.3,.19)*veins*(.28+hollow+orbit),skin);
    // Occlude the back of the mouth, keeping the incisors bright at the rim.
    float mouth = (1. - smoothstep(19., 32., p.x)) * (1. - smoothstep(17., 29., abs(p.y+71.)));
    throat = mouth*smoothstep(.035,.075,vLfBind.z)*(1.-smoothstep(.139,.146,vLfBind.z));
    diffuseColor.rgb *= mix(vec3(1.),vec3(.13,.042,.03),throat);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15,.14,.11), opening * front * .65);
    float wet = max(opening, .65 * lip) * front;
    roughnessFactor = mix(roughnessFactor, .23, wet);
    totalEmissiveRadiance += uGlint * front * opening *
      (vec3(.42,.26,.11)*iris*(1.-.91*pupil*detail)+vec3(.63,.71,.76)*glint*detail);
  }`

type Part = 'skin' | 'outfit' | 'eyes' | 'other'
const partOf = (m: THREE.Material): Part => (/eyes/.test(m.name) ? 'eyes' : /skin/.test(m.name) ? 'skin' : /outfit/.test(m.name) ? 'outfit' : 'other')

/** The direct-light loop with a subsurface term for skin: light wraps past the terminator, tinted warm. */
function sssLights(): string {
  const C = THREE.ShaderChunk.lights_physical_pars_fragment
  const at = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );'
  if (!C.includes(at)) return '#include <lights_physical_pars_fragment>' // three changed: leave skin as it is
  return C.replace(at, `${at}
    {
      float lfNL = dot( geometryNormal, directLight.direction );
      float lfWrap = saturate( ( lfNL + ${FLESH.wrap.toFixed(2)} ) / ${(1 + FLESH.wrap).toFixed(2)} ) - saturate( lfNL );
      reflectedLight.directDiffuse += directLight.color * lfWrap * uSss * vec3(${FLESH.sssColor.map((v) => v.toFixed(2)).join(', ')}) * BRDF_Lambert( material.diffuseColor );
    }`)
}

function patch(m: THREE.Material, kind: FleshKind, fig: Figure, ww: boolean): void {
  const std = m as THREE.MeshStandardMaterial
  if (!std.isMeshStandardMaterial || m.userData.flesh) return
  const part = partOf(m)
  const wwFace = ww && kind === 'dead' && part === 'skin'
  if (ww && m.name === 'ww_helmet') {
    m.userData.flesh = true
    const prior = m.onBeforeCompile.bind(m)
    const key = m.customProgramCacheKey()
    m.onBeforeCompile = (sh,r) => {
      prior(sh,r)
      sh.vertexShader = 'varying vec3 shell;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nshell=position;')
      sh.fragmentShader = 'varying vec3 shell;\n'+sh.fragmentShader.replace('#include <common>', '#include <common>\n'+NOISE)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float grit = lf_n(shell*185.);
          float patina = lf_n(shell*31.)*.67 + grit*.33;
          vec3 olive = vec3(.085,.093,.066)*(.4+patina+.35*grit);
          diffuseColor.rgb = mix(olive,vec3(.13,.065,.033),smoothstep(.59,.76,patina));
          diffuseColor.rgb *= .65+.63*lf_n(shell*485.);
        `)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=.36+.5*patina;')
    }
    m.customProgramCacheKey = () => key+'|ww-steel'
    m.needsUpdate = true
    return
  }
  if (part === 'other') return
  m.userData.flesh = true
  if (part === 'eyes') {
    // wet eyes catch a sharp highlight; dead ones are clouded over
    std.roughness = kind === 'living' ? 0.06 : 0.35
    std.metalness = 0
    if (kind === 'dead') std.color.lerp(new THREE.Color(0xb9c0c4), 0.55)
    std.needsUpdate = true
    return
  }
  const prev = m.onBeforeCompile.bind(m)
  const prevKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, fig, shared)
    // rest-pose position for the stains (look-people.ts declares vBind too; ours is separate so either can go)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLfBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLfBind = position;')
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLfBind;\n' + NOISE)
    const body = part === 'skin'
      ? `float lfHairK = 0.0;
        {
          float lfN = lf_n(vLfBind * 11.0 + uSeed) * 0.6 + lf_n(vLfBind * 33.0 + uSeed) * 0.4;
          diffuseColor.rgb *= uTone${kind === 'dead' ? ' * uDeadLift' : ''};
          float lfG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // pallor: toward a grey-green (dead) or simply paler (cold, living)
          vec3 lfPale = ${kind === 'dead' ? 'lfG * uDeadTint' : 'vec3(lfG * 1.04, lfG, lfG * 0.98)'};
          diffuseColor.rgb = mix(diffuseColor.rgb, lfPale, uPallor);
          ${kind === 'dead' ? `
          float crust = lf_n(vLfBind*86.0+uSeed);
          diffuseColor.rgb *= (1.0 - .62*smoothstep(.42,.78,lfN))*(.67+.61*crust);
          ${wwFace ? '' : `vec3 decay = (vLfBind-uHead)/max(.06,uHeadH);
          float sockets = length((vec2(abs(decay.x),decay.y)-vec2(.16,.28))*vec2(5.,9.));
          diffuseColor.rgb *= mix(.38,1.,smoothstep(.35,1.1,sockets));`}
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.066,.013,.009),smoothstep(.72,.89,.52*lfN+.48*crust));` : ''}
          diffuseColor.rgb *= 1.0 - 0.3 * uDirt * smoothstep(0.5, 0.8, lf_n(vLfBind * 7.0 + uSeed + 4.0)); // grime
          // Realism Stage 11: short back and sides under the helmet (the hair mesh is hidden there): head-relative
          // position in head heights; the hairline runs from the nape up behind the ears to the temples
          if (uHairOn > 0.5) {
            vec3 lfR = (vLfBind - uHead) / uHeadH;
            float lfLine = mix(-0.22, 0.62, smoothstep(-0.05, 0.55, lfR.z)) + (lf_n(vLfBind * 90.0) - 0.5) * 0.06;
            float lfHair = smoothstep(lfLine, lfLine + 0.07, lfR.y);
            vec3 lfEar = (lfR - vec3(sign(lfR.x) * 0.52, 0.36, 0.08)) / vec3(0.14, 0.22, 0.17);
            lfHair *= smoothstep(0.85, 1.25, length(lfEar)); // ears stay skin
            lfHair *= 1.0 - smoothstep(0.62, 0.8, lfR.z); // never on the face
            float lfStub = lf_n(vLfBind * 260.0 + uSeed) * 0.6 + lf_n(vLfBind * 520.0) * 0.4; // clipped: skin shows through
            diffuseColor.rgb = mix(diffuseColor.rgb, uHairCol * (0.75 + 0.5 * lfStub), lfHair * (0.72 + 0.28 * lfStub));
            lfHairK = lfHair;
          }
        }`
      : `float lfB = 0.0;
        {
          float lfN = lf_n(vLfBind * 8.0 + uSeed);
          float lfG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // faded cloth: less colour, a touch lighter, in patches
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lfG) * 1.12, uFade * (0.55 + 0.45 * lfN));
          diffuseColor.rgb *= 1.0 - 0.25 * uDirt * smoothstep(0.45, 0.8, lf_n(vLfBind * 5.0 + uSeed + 9.0));
          ${kind === 'dead' ? `diffuseColor.rgb *= vec3(0.85,0.73,0.68) * (0.49+0.76*lf_n(vLfBind*58.0)); // rags (Holdfast): filthier, and torn through in small ragged holes (the garment's dark inside shows)
          diffuseColor.rgb *= 1.0 - 0.35 * uDeadRags * smoothstep(0.3, 0.75, lf_n(vLfBind * 3.0 + uSeed + 13.0));
          if (uDeadRags > 0.5 && lf_n(vLfBind * 19.0 + uSeed + 21.0) * 0.7 + lf_n(vLfBind * 57.0 + uSeed) * 0.3 > 0.76) discard;` : ''}
          // old blood soaked in from the collar down the chest, plus a few splashes anywhere (uBlood is 0 on the living)
          // (the collar band only near the middle of the body: arms held out stay mostly clean)
          float lfTop = smoothstep(1.3, 1.42, vLfBind.y) * (1.0 - smoothstep(1.5, 1.58, vLfBind.y)) * (1.0 - smoothstep(0.12, 0.22, abs(vLfBind.x)));
          float lfEdge = lf_n(vLfBind * 9.0 + uSeed + 2.0) * 0.75 + 0.25 * lf_n(vLfBind * 31.0);
          lfB = lfTop * smoothstep(0.5, 0.62, lfEdge + (1.0 - uBlood) * -0.15)
              + smoothstep(0.8, 0.86, lf_n(vLfBind * 6.0 + uSeed + 5.0)) * 0.8;
          lfB = clamp(lfB * (0.4 + 0.6 * uBlood) * step(0.001, uBlood), 0.0, 0.9); // none on the living
          // dried blood: near black-brown, a little red where it is thick
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.025, 0.015), vec3(0.10, 0.009, 0.005), lfEdge), lfB);
        }`
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + body)
    if (part === 'outfit') {
      // Realism Stage 11: soft folds and creases, deepest where cloth bunches (elbows, knees, waist, armpits).
      // Bands run across each limb (arms hang out to the side in the rest pose: across x; legs and body: across y)
      f = f.replace(NOISE, NOISE + FOLD + BUMP)
      f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float lfH = lf_fold(vLfBind);
          vec2 lfD = vec2(dFdx(lfH), dFdy(lfH));
          normal = lf_bump(-vViewPosition, normal, lfD, faceDirection);
        }`)
    }
    if (part === 'skin' && kind === 'living') f = f.replace('#include <lights_physical_pars_fragment>', sssLights())
    // dried blood is dull (a gloss would mirror the fires as a pink wash)
    if (part === 'outfit') f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, ${CLOTH.rough.toFixed(2)}); // Realism Stage 11: wool, not plastic\nroughnessFactor = mix(roughnessFactor, 0.95, lfB);`)
    if (part === 'skin') f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.8, lfHairK);' +
      (kind === 'dead' ? '\nroughnessFactor = max(roughnessFactor, 0.78); // Realism Stage 11: dead skin is dull, not wet plastic' : ''))
    if (wwFace) {
      // Rotate the chin, lower lip and teeth around the ear line before
      // skeletal animation. The upper incisors start at 1.595 m. Blend the
      // corners out into the cheek and neck; the hands share this material.
      sh.vertexShader = 'uniform vec2 uJaw;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float jawWeight = smoothstep(1.501, 1.537, position.y)
            * (1. - smoothstep(1.589, 1.595, position.y))
            * (1. - smoothstep(.018, .067, abs(position.x)))
            * smoothstep(.066, .131, position.z);
          mat2 jawRotation = mat2(uJaw.x, uJaw.y, -uJaw.y, uJaw.x);
          objectNormal.yz = mix(objectNormal.yz, jawRotation * objectNormal.yz, jawWeight);
          #ifdef USE_TANGENT
            objectTangent.yz = mix(objectTangent.yz, jawRotation * objectTangent.yz, jawWeight);
          #endif`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 hinge = vec2(1.614, .056);
          transformed.yz = mix(position.yz, hinge + jawRotation * (position.yz - hinge), jawWeight);`)
      f = f.replace(NOISE, NOISE + BUMP)
      f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat throat=0.;\n' + WW_FACE)
      // Sky and rim highlights cannot reach the back of the jaw.
      f = f.replace('#include <opaque_fragment>', `outgoingLight *= mix(vec3(1.), vec3(.085,.025,.022), throat);
        #include <opaque_fragment>`)
    }
    if (kind === 'dead' && part === 'outfit') {
      f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        // Wet centres with a matte dried rim. Reuse the collar stain mask.
        float fresh = smoothstep(0.5, 0.85, lfB);
        roughnessFactor = mix(roughnessFactor, 0.37, fresh);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.12, 0.41, 0.31), fresh);
      `)
    }
    sh.fragmentShader = f
  }
  m.customProgramCacheKey = () => `${prevKey()}|flesh-${kind}-${part}${wwFace ? '-ww' : ''}`
  m.needsUpdate = true
}

/** WW bind-space incisor gaps are 12, 18 and 6 mm at rest. The lower
 * incisors sit 88 mm ahead of the pivot. Keep a millimetre of clearance. */
export function setJaw(c: Character, open: number): void {
  const id = c.meta.id
  if (!id.startsWith('zombie_ww_')) return
  const close = id === 'zombie_ww_b' ? .19 : id === 'zombie_ww_c' ? .055 : .12
  const delta = THREE.MathUtils.clamp(open, 0, 1) - .65
  const angle = delta * (delta < 0 ? close / .65 : .15 / .35)
  figureOf(c, 'dead').uJaw.value.set(Math.cos(angle), Math.sin(angle))
}

export function setEyeGlint(c: Character, alive: boolean): void {
  if (c.meta.id.startsWith('zombie_ww_')) figureOf(c, 'dead').uGlint.value = alive ? 1 : 0
}

/** Give a character its own flesh and wear (safe to call again: new .lod/.far meshes get patched, others skipped). */
export function applyFlesh(c: Character, kind: FleshKind): void {
  const fig = figureOf(c, kind)
  const ww = c.meta.id.startsWith('zombie_ww_')
  c.root.traverse((o) => {
    const m = (o as THREE.Mesh).material
    if (!m) return
    for (const mat of Array.isArray(m) ? m : [m]) patch(mat, kind, fig, ww)
  })
}

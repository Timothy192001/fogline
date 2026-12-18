// Share the far rig's posed vertices across ranks. Two texture reads per vertex
// interpolate adjacent poses, without an animation mixer per soldier.
import { stumble } from './rules/maul.ts'
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'
import type { Tracker } from '../genre/track.ts'
import type { Member } from '../genre/crowdrules.ts'

const clips = ['Walk_Loop','Sprint_Loop','Death01'] as const
const frames = 14
const rows = clips.length*(frames+1)
type Figure = Member & {y:number;dying:number;slope?:number}
type Part = {mesh:THREE.InstancedMesh; motion:THREE.InstancedBufferAttribute}

export class SwarmInfantry {
  private batches:Part[][]=[]
  private counts:number[]=[]
  private shadow?:THREE.InstancedMesh
  private tilt=new THREE.Matrix4()
  private matrix=new THREE.Matrix4()
  private size=new THREE.Vector3()
  private elapsed=0
  private count=0
  private light={value:0}
  private drum={value:new THREE.Vector3()}
  constructor(t:Tracker,root:THREE.Group,roster:Character[],private capacity:number) {
    const shade=t.track(new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x090605}))
    shade.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 footprint;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfootprint=uv*2.-1.;')
      s.fragmentShader='varying vec2 footprint;\n'+s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a*=.72*(1.-smoothstep(.08,1.,dot(footprint,footprint)));')
    }
    this.shadow=new THREE.InstancedMesh(t.track(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2)),shade,capacity)
    this.shadow.frustumCulled=false
    this.shadow.count=0
    root.add(this.shadow)
    for(const c of roster) this.bake(t,root,c)
    this.counts=this.batches.map(()=>0)
  }

  private bake(t:Tracker,root:THREE.Group,c:Character) {
    const meshes=c.detail.far
    if (!meshes.length || !clips.every(k=>c.clips.has(k)) ||
        meshes.some(m=>m.geometry.attributes.position.count>2048)) return
    const parts:Part[]=[]
    this.batches.push(parts)
    const mixer=new THREE.AnimationMixer(c.model)
    const v=new THREE.Vector3()
    const tables=meshes.map(m=>new Float32Array(m.geometry.attributes.position.count*4*rows))
    for (const [index,name] of clips.entries()) {
      const clip=c.clips.get(name)!
      const action=mixer.clipAction(clip).reset().play()
      for(let i=0;i<=frames;i++){
        action.time=(name==='Death01'?Math.min(.999,i/frames):(i%frames)/frames)*clip.duration
        mixer.update(0)
        c.root.updateMatrixWorld(true)
        const row=index*(frames+1)+i
        for(const [k,m] of meshes.entries()){
          const pos=m.geometry.attributes.position
          for(let j=0;j<pos.count;j++){
            v.fromBufferAttribute(pos,j)
            m.applyBoneTransform(j,v).applyMatrix4(m.matrixWorld)
            v.toArray(tables[k],4*(row*pos.count+j))
          }
        }
      }
      action.stop()
    }
    mixer.uncacheRoot(c.model)
    for(const [k,m] of meshes.entries()){
      const width=m.geometry.attributes.position.count
      const tex=t.track(new THREE.DataTexture(tables[k],width,rows,THREE.RGBAFormat,THREE.FloatType))
      tex.needsUpdate=true
      const geo=t.track(m.geometry.clone())
      const motion=new THREE.InstancedBufferAttribute(new Float32Array(this.capacity*4),4)
      geo.setAttribute('motion',motion)
      const source=(Array.isArray(m.material)?m.material[0]:m.material) as THREE.MeshStandardMaterial
      const mat=t.track(new THREE.MeshBasicMaterial({map:source.map,color:source.color}))
      const skin=/skin/.test(source.name)
      mat.customProgramCacheKey=()=>skin?'swarm-skin':'swarm-wool'
      mat.onBeforeCompile=s=>{
        s.uniforms.poses={value:tex}
        s.uniforms.flash=this.light
        s.uniforms.drum=this.drum
        s.vertexShader='uniform highp sampler2D poses; attribute vec4 motion; varying vec2 look; varying vec3 fieldPoint;\n'+s.vertexShader
          .replace('#include <begin_vertex>',`
            int row=int(motion.x);
            vec3 transformed=mix(texelFetch(poses,ivec2(gl_VertexID,row),0).xyz,
              texelFetch(poses,ivec2(gl_VertexID,row+1),0).xyz,fract(motion.x));
            // A missed step shifts the shoulders forward and down. Leave
            // the supporting boots anchored to the existing stride.
            float pitch=motion.w*smoothstep(.28,1.6,transformed.y);
            transformed.xyz+=vec3((motion.z-.5)*.24,-.19,.22)*pitch;
            look=motion.yz;
            fieldPoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`)
        s.fragmentShader='uniform float flash; uniform vec3 drum; varying vec2 look; varying vec3 fieldPoint;\n'+s.fragmentShader
          .replace('#include <color_fragment>',`
            #include <color_fragment>
            // Keep the sky and warm side light fixed as the player turns.
            vec3 n=normalize(cross(dFdx(fieldPoint),dFdy(fieldPoint)));
            vec3 eye=cameraPosition-fieldPoint;
            float sky=max(0.,dot(n,vec3(-.585,.278,-.76)));
            float rim=1.-clamp(dot(n,normalize(eye)),0.,1.);
            vec3 toFire=drum-fieldPoint;
            float dist2=dot(toFire,toFire);
            float warm=max(0.,dot(n,normalize(toFire)))*(1.-smoothstep(1.,55.,dist2));
            float bounce=max(0.,dot(n,vec3(.79,.38,.49)));
            float fire=flash*(1.-smoothstep(2.,19.,length(eye)));
            vec3 base=diffuseColor.rgb;
            float grey=dot(base,vec3(.25,.65,.1));
            ${skin ? `
              // Preserve painted eye sockets and bruising under cool skylight.
              base*=mix(vec3(.85,.93,.88),vec3(1.13,.93,.78),look.y);
            ` : `
              // Vary faded wool without bleaching the rust and leather.
              float wool=smoothstep(-.02,.04,base.g-base.r);
              vec3 dye=mix(vec3(.62,.83,1.04),vec3(1.22,.87,.55),look.y);
              base=mix(base,grey*dye,.85*wool);
            `}
            vec3 light=vec3(.34,.43,.58)+sky*vec3(1.18,1.63,2.04)
              +bounce*vec3(.51,.27,.14)+warm*vec3(1.73,.63,.15)+fire*vec3(1.82,.83,.26);
            diffuseColor.rgb=base*light+rim*rim*sky*vec3(.045,.075,.11);
            if(look.x<.999 && fract(dot(floor(gl_FragCoord.xy),vec2(.43,.71)))>look.x) discard;`)
      }
      const mesh=new THREE.InstancedMesh(geo,mat,this.capacity)
      mesh.name='swarm-infantry'
      mesh.frustumCulled=false
      mesh.count=0
      root.add(mesh)
      parts.push({mesh,motion})
    }
  }

  begin(flash:number,elapsed:number,rear:boolean){
    this.elapsed=elapsed
    this.count=0
    this.counts.fill(0)
    this.light.value=flash
    this.drum.value.set(rear?-1.7:2.66,1.22,rear?33:-6.85)
  }
  add(d:Figure,runner:boolean):boolean {
    if(!this.batches.length || this.count>=this.capacity)return false
    const row=(d.dying>=0?2:runner?1:0)*(frames+1)+d.phase*frames
    const down=d.dying>=0?Math.min(1,d.phase*2):0
    this.matrix.makeRotationY(d.heading).multiply(this.tilt.makeRotationX((d.slope??0)*down))
    this.matrix.setPosition(d.x,d.y+.028,d.z)
    this.shadow!.setMatrixAt(this.count,this.matrix.scale(this.size.set(.85,1,.68+1.52*down)))
    this.matrix.makeRotationY(d.heading).multiply(this.tilt).scale(this.size.setScalar(d.scale))
      .setPosition(d.x,d.y+.015,d.z)
    const batch=d.variant%this.batches.length
    const index=this.counts[batch]++
    // Stable through pose changes and sorting. Scale is randomized at spawn.
    const dye=(d.scale*73.13+d.variant*.31)%1
    const trip=d.dying<0?stumble(this.elapsed,dye):0
    for(const {mesh,motion} of this.batches[batch]){
      motion.setXYZW(index,row,d.card,dye,trip)
      mesh.setMatrixAt(index,this.matrix)
    }
    this.count++
    return true
  }
  end(){
    if(this.shadow){
      this.shadow.count=this.count
      this.shadow.instanceMatrix.needsUpdate=true
    }
    for(const [i,batch] of this.batches.entries()) for(const {mesh,motion} of batch){
      mesh.count=this.counts[i]
      mesh.instanceMatrix.needsUpdate=motion.needsUpdate=true
    }
  }
}

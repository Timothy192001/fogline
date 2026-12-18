// Share the far rig's posed vertices across ranks. Two texture reads per vertex
// interpolate adjacent poses, without an animation mixer per soldier.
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
  private parts:Part[]=[]
  private shadow?:THREE.InstancedMesh
  private tilt=new THREE.Matrix4()
  private matrix=new THREE.Matrix4()
  private size=new THREE.Vector3()
  private count=0
  private light={value:0}
  constructor(t:Tracker,root:THREE.Group,c:Character,private capacity:number) {
    const meshes=c.detail.far
    if (!meshes.length || !clips.every(k=>c.clips.has(k)) ||
        meshes.some(m=>m.geometry.attributes.position.count>2048)) return
    const shade=t.track(new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x090605}))
    shade.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 footprint;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfootprint=uv*2.-1.;')
      s.fragmentShader='varying vec2 footprint;\n'+s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a*=.72*(1.-smoothstep(.08,1.,dot(footprint,footprint)));')
    }
    this.shadow=new THREE.InstancedMesh(t.track(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2)),shade,capacity)
    this.shadow.frustumCulled=false
    this.shadow.count=0
    root.add(this.shadow)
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
      const motion=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2)
      geo.setAttribute('motion',motion)
      const source=(Array.isArray(m.material)?m.material[0]:m.material) as THREE.MeshStandardMaterial
      const mat=t.track(new THREE.MeshBasicMaterial({map:source.map,color:source.color}))
      mat.onBeforeCompile=s=>{
        s.uniforms.poses={value:tex}
        s.uniforms.flash=this.light
        s.vertexShader='uniform highp sampler2D poses; attribute vec2 motion; varying float fade; varying vec3 viewPoint;\n'+s.vertexShader
          .replace('#include <begin_vertex>',`
            int row=int(motion.x);
            vec3 transformed=mix(texelFetch(poses,ivec2(gl_VertexID,row),0).xyz,
              texelFetch(poses,ivec2(gl_VertexID,row+1),0).xyz,fract(motion.x));
            fade=motion.y;`)
          .replace('#include <project_vertex>','#include <project_vertex>\nviewPoint=mvPosition.xyz;')
        s.fragmentShader='uniform float flash; varying float fade; varying vec3 viewPoint;\n'+s.fragmentShader
          .replace('#include <color_fragment>',`
            #include <color_fragment>
            vec3 n=normalize(cross(dFdx(viewPoint),dFdy(viewPoint)));
            float edge=max(0.,dot(n,vec3(-.53,.82,-.2)));
            float fire=flash*(1.-smoothstep(2.,19.,-viewPoint.z));
            diffuseColor.rgb *= vec3(.45,.53,.64)+edge*vec3(.65,.76,.86)+fire*vec3(2.,1.,.36);
            if(fade<.999 && fract(dot(floor(gl_FragCoord.xy),vec2(.43,.71)))>fade) discard;`)
      }
      const mesh=new THREE.InstancedMesh(geo,mat,capacity)
      mesh.name='swarm-infantry'
      mesh.frustumCulled=false
      mesh.count=0
      root.add(mesh)
      this.parts.push({mesh,motion})
    }
  }

  begin(flash:number){this.count=0;this.light.value=flash}
  add(d:Figure,runner:boolean):boolean {
    if(!this.parts.length || this.count>=this.capacity)return false
    const row=(d.dying>=0?2:runner?1:0)*(frames+1)+d.phase*frames
    const down=d.dying>=0?Math.min(1,d.phase*2):0
    this.matrix.makeRotationY(d.heading).multiply(this.tilt.makeRotationX((d.slope??0)*down))
    this.matrix.setPosition(d.x,d.y+.028,d.z)
    this.shadow!.setMatrixAt(this.count,this.matrix.scale(this.size.set(.85,1,.68+1.52*down)))
    this.matrix.makeRotationY(d.heading).multiply(this.tilt).scale(this.size.setScalar(d.scale))
      .setPosition(d.x,d.y+.015,d.z)
    for(const {mesh,motion} of this.parts){
      motion.setXY(this.count,row,d.card)
      mesh.setMatrixAt(this.count,this.matrix)
    }
    this.count++
    return true
  }
  end(){
    if(this.shadow){
      this.shadow.count=this.count
      this.shadow.instanceMatrix.needsUpdate=true
    }
    for(const {mesh,motion} of this.parts){
      mesh.count=this.count
      mesh.instanceMatrix.needsUpdate=motion.needsUpdate=true
    }
  }
}

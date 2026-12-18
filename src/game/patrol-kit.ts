import {fingers} from './glove.ts'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {GunModel} from './guns.ts'

// Tileable height, reflectance and occlusion fields. G = roughness, B = metal.
const cache=new Map<string,T.MeshStandardMaterial>()
export function finish(kind:string,color:number,rough:number,metal=0){
  const key=kind+color
  if(cache.has(key)) return cache.get(key)!
  const n=512, base=new Uint8ClampedArray(n*n*4), orm=base.slice(), norm=base.slice()
  const h=new Float32Array(n*n)
  let seed=13
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const noise=Float32Array.from({length:n*n},()=>random()-.5)
  function field(x:number,y:number,s:number){
    const i=Math.floor(x/s),j=Math.floor(y/s),a=x/s-i,b=y/s-j
    const at=(u:number,v:number)=>noise[(u%(n/s))+n*(v%(n/s))]
    return (1-b)*((1-a)*at(i,j)+a*at(i+1,j))+b*((1-a)*at(i,j+1)+a*at(i+1,j+1))
  }
  const wool=kind==='wool', hide=kind==='hide', wood=kind==='wood'
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x,p=i*4,f=noise[i],cloud=field(x,y,64)+field(x,y,16)*.6
    const grain=wool ? .26*Math.cos((x+y)*Math.PI/4)+.24*Math.sin(x*Math.PI/2)*Math.sin(y*Math.PI/2)
      :hide ? field(x,y,4)-.6*Math.abs(field(x,y,16))
      :wood ? Math.sin(y*Math.PI/4+cloud*4)*.22+field(x/8,y,4)*.6
      :metal ? field(x/16,y,2)*.25 : field(x,y,8)
    const scar=metal && (field(x,y,2)<-.42 || (noise[y*n]<-.47 && cloud>.23))
    h[i]=grain+f*.55+cloud*.32-(scar?.55:0)
    base[p]=base[p+1]=base[p+2]=scar?255:199+cloud*80+grain*77+f*74
    if(kind==='concrete'){
      const pit=field(x,y,8)+f*.48+cloud*.6
      const split=Math.abs(field(x,y,64)+field(x,y,16)*.21+f*.027)
      const chip=split<.011 || pit<-.48
      h[i]+=chip?-.85:pit*.67
      base[p]=base[p+1]=base[p+2]=chip?60+f*65:166+pit*110+f*75
    }
    orm[p]=235+h[i]*45
    orm[p+1]=255*(rough+Math.max(-1,Math.min(1,cloud*2+grain+f))*(wool?.05:.15))
    orm[p+2]=metal*255
    base[p+3]=orm[p+3]=norm[p+3]=255
  }
  for(let i=0;i<h.length;i++){
    norm[i*4]=128+(h[i]-h[i%512===511?i-511:i+1])*94
    norm[i*4+1]=128+(h[i]-h[(i+n)%h.length])*94
    norm[i*4+2]=255
  }
  function tex(data:Uint8ClampedArray){
    const t=new T.DataTexture(new Uint8Array(data),n,n)
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.generateMipmaps=true
    t.magFilter=T.LinearFilter
    t.minFilter=T.LinearMipmapLinearFilter
    t.needsUpdate=true
    return t
  }
  const map=tex(base), packed=tex(orm)
  map.colorSpace=T.SRGBColorSpace
  const m=new T.MeshStandardMaterial({color,map,normalMap:tex(norm),roughnessMap:packed,metalnessMap:packed,metalness:1,aoMap:packed})
  if(wool){
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight += diffuseColor.rgb * .36 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0), 3.0);
        #include <opaque_fragment>`)
    }
  }
  m.normalScale.setScalar(metal?.45:wool?.88:.65)
  cache.set(key,m)
  return m
}

// Linear radiance panorama. Three convolves equirectangular scene environments to PMREM.
export function nightProbe(){
  const data=new Uint16Array(256*128*4)
  for(let y=0;y<128;y++)for(let x=0;x<256;x++){
    const sky=y>63?.26+.15*Math.sin(x*.18):.035
    const key=Math.exp(-(((x-44)/32)**2+((y-91)/6)**2))*4
    const fire=Math.exp(-(((x-121)/8)**2+((y-61)/14)**2))*2
    const a=sky+key
    data.set([a*.65+fire,a*.81+fire*.37,a+fire*.105,1].map(T.DataUtils.toHalfFloat),4*(y*256+x))
  }
  const t=new T.DataTexture(data,256,128,T.RGBAFormat,T.HalfFloatType)
  t.mapping=T.EquirectangularReflectionMapping
  t.magFilter=t.minFilter=T.LinearFilter
  t.needsUpdate=true
  return t
}

export function patrolKit(m:GunModel){
  const steel=finish('steel',0x626366,.4,.83), leather=finish('hide',0x705947,.55)
  const wool=finish('wool',0x534e40,.9), wood=finish('wood',0x613118,.48)
  const trim=new T.MeshStandardMaterial({color:0x696762,metalness:.85,roughness:.32})
  const black=new T.MeshStandardMaterial({color:0x100f0e})
  const brass=steel.clone(), copper=steel.clone()
  brass.color.setHex(0x987244)
  copper.color.setHex(0xa75e39)
  const parts=new Map<T.Material,T.BufferGeometry[]>()
  type V=[number,number,number]
  function add(mat:T.Material,g:T.BufferGeometry,x:number,y:number,z:number){
    if(!parts.has(mat)) parts.set(mat,[])
    g.clearGroups()
    parts.get(mat)!.push(g.translate(x,y,z))
  }
  function flush(parent:T.Object3D){
    for(const [mat,list] of parts){
      const mesh=new T.Mesh(mergeGeometries(list.map(g=>g.index?g.toNonIndexed():g)),mat)
      mesh.scale.setScalar(.001)
      mesh.frustumCulled=false
      parent.add(mesh)
    }
    parts.clear()
  }
  function box(mat:T.Material,p:V,d:V,r=0){
    add(mat,r?new RoundedBoxGeometry(...d,1,r):new T.BoxGeometry(...d),...p)
  }
  function tube(mat:T.Material,x:number,y:number,z:number,r:number,length:number,end=r,n=12){
    add(mat,new T.CylinderGeometry(end,r,length,n).rotateX(Math.PI/2),x,y,z)
  }
  function ring(mat:T.Material,p:V,r:number,d:number){
    add(mat,new T.TorusGeometry(r,d,6,20),...p)
  }
  const {pan,carry}=m.parts
  for(const child of [...m.root.children]) if(child instanceof T.Mesh && child.visible) m.root.remove(child)
  pan.clear()
  carry.visible=false
  m.root.add(pan,carry)
  m.sightY=.064
  m.gripL.set(-.018,-.055,-.336)
  box(steel,[0,0,21],[72,82,326],8)
  box(steel,[0,38,18],[74,17,298],6)
  box(steel,[0,-87,112],[39,111,46],7)
  for(let i=0;i<11;i++)box(black,[-22,-81-i*4,113],[.7,.76,28])
  box(wood,[-19,-92,113],[6,94,39],3)
  for(const h of [-66,-127]){
    add(trim,new T.CylinderGeometry(4,4,1.5,12).rotateZ(1.571),-22,h,116)
    box(black,[-23,h,116],[1,1,6])
  }
  box(steel,[0,-73,66],[11,7,61],2)
  box(steel,[0,-54,39],[10,38,7],2)
  box(black,[0,-51,72],[6,22,6],2)
  box(wood,[0,-34,-263],[62,53,238],12)
  const jacket=steel.clone()
  jacket.side=T.DoubleSide
  jacket.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 slot=vec2((fract(vMapUv.x*8.0+.5)-.5)*26.7,(fract(vMapUv.y*11.0)-.5)*40.1);
      float edge=length(vec2(slot.x,max(0.,abs(slot.y)-7.0)))-6.3;
      if(edge<0.) discard;
      diffuseColor.rgb*=1.+1.5*(1.-smoothstep(.0,1.0,edge));
    `)
  }
  add(jacket,new T.CylinderGeometry(34,34,441,40,1,true).rotateX(Math.PI/2),0,0,-356)
  tube(black,0,0,-356,26,441)
  for(const z of [-575,-136]) tube(steel,0,0,z,34,6,34,40)
  tube(steel,0,0,-660,12,180)
  for(const z of [-561,-521,-380,-152,-132]) tube(steel,0,0,z,37,12,37,24)
  for(const z of [-604,135]){
    box(steel,[0,z<0?28:45,z],[16,z<0?54:12,16],2)
    ring(steel,[0,64,z],13,3)
  }
  box(steel,[0,57,-604],[3,14,4])
  box(steel,[-39,-8,22],[8,39,283],3)
  box(steel,[-42,26,-31],[21,24,116],5)
  box(black,[-43,4,-32],[8,20,108])
  box(black,[-43,-4,102],[2,10,106])
  box(steel,[-54,-4,74],[27,13,16],3)
  box(trim,[-67,-4,74],[6,16,21],2)
  for(const z of [-101,-83,32,138,151])for(const y of [-19,25]){
    add(steel,new T.CylinderGeometry(5,6,10,6).rotateZ(1.571),-42,y,z)
    add(trim,new T.CylinderGeometry(2,2,2,8).rotateZ(1.571),-47,y,z)
  }
  for(let i=0;i<60;i++) box(trim,[-36.6,39+Math.sin(i)*1.4,-117+i*4.6],[.85,.6,1+i%6])
  for(let i=0;i<36;i++){
    const z=-110+(i*53)%253
    const yy=-18+(i*23)%26
    add(trim,new T.BoxGeometry(.34,.28,2+i%11).rotateX(i*.42),-43,yy,z)
  }
  for(const y of [-26,10]) box(trim,[-42,y,18],[1,.7,265])
  for(const z of [-95,-73,53,116]){
    add(trim,new T.CylinderGeometry(5,5,2,14).rotateZ(1.571),-38,37,z)
    add(black,new T.BoxGeometry(1.2,1.2,8).rotateX(z),-39,37,z)
  }
  for(let i=0;i<16;i++)box(trim,[-43.1,-19,43+i*4],[.5,i%4===0?6:3,.7])
  for(const x of [-21,21])tube(steel,x,0,184,7,6,7,6)
  tube(black,0,0,184,14,3)
  ring(steel,[0,0,186],14,2)
  // Ejection-side inspection plate, recessed channel and fasteners.
  box(steel,[36,2,10],[6,46,266],3)
  box(black,[39,6,24],[1,12,193])
  for(const sign of [-1,1]){
    box(trim,[sign*37,33,10],[.8,1.1,279])
    for(const y of [-14,17])box(trim,[sign*39.4,y,12],[.9,.85,251])
    for(const z of [-110,132]){
      add(trim,new T.CylinderGeometry(5,5,2,10).rotateZ(1.571),sign*40,0,z)
      add(black,new T.BoxGeometry(1,1.4,8).rotateX(z),sign*41,0,z)
    }
  }
  flush(m.root)
  // Profiles go from the projectile nose toward the head. Keep the extractor
  // groove, rim and case shoulder in silhouette even without the detail maps.
  const tarnished=brass.clone(), links=steel.clone()
  tarnished.color.setHex(0x8b7142)
  tarnished.roughness=.89
  brass.color.setHex(0xc09d5e)
  copper.color.setHex(0xa96549)
  links.color.setHex(0x373736)
  const beltX=(i:number)=>-48-39*(1-Math.exp(-i*.73))+6*Math.sin(i*.42)
  for(let i=0;i<16;i++){
    const x=beltX(i),y=-36-i*17
    const shift=Math.sin(i*13.25)*1.45
    function turn(mat:T.Material,profile:[number,number][]){
      const g=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),10)
      add(mat,g.rotateX(Math.PI/2).rotateY(.032*Math.sin(i*.73)),x,y,shift)
    }
    turn(i%3===1?tarnished:brass,[[5,-53],[5.3,-48],[7.1,-43],[7.85,10],[6.8,12],[6.8,13],[8,13],[8,16],[7.6,16.5],[0,16.5]])
    turn(copper,[[0,-71],[1.1,-70],[3.55,-64],[4.8,-58],[4.85,-52]])
    turn(links,[[7.15,-35],[8.05,-34],[8.2,-17],[7.6,-16]])
    turn(links,[[7.75,-5],[8.5,-4],[8.5,3],[7.9,4]])
    turn(tarnished,[[2.8,16.55],[2.45,17],[0,17]])
    if(i){
      const dx=beltX(i-1)-x
      add(links,new T.BoxGeometry(11,Math.hypot(17,dx),11).rotateZ(-Math.atan2(dx,17)),x+dx*.5,y+8.5,-23)
    }
  }
  box(links,[-51,-37,-23],[13,9,36])
  flush(pan)
  // Each grip follows its animation target, including the belt change.
  for(const left of [true,false]){
    const wrist=new T.Vector3(...(left?[-47,-74,-290]:[47,-97,161]))
    const axis=new T.Vector3(...(left?[-.86,-.62,.68]:[.53,-.69,.73])).normalize()
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis)
    function sleeve(mat:T.Material,g:T.BufferGeometry,y:number){
      const p=wrist.clone().addScaledVector(axis,y)
      add(mat,g.applyQuaternion(q),p.x,p.y,p.z)
    }
    const gauntlet=new T.CylinderGeometry(46,34,86,28,12)
    const gp=gauntlet.attributes.position
    for(let i=0;i<gp.count;i++){
      const h=gp.getY(i),a=Math.atan2(gp.getX(i),gp.getZ(i))
      const s=1+.036*Math.sin(h*.46+2*Math.cos(a*3))+.025*Math.cos(h*.17+a*4)
      gp.setXYZ(i,gp.getX(i)*s,h,gp.getZ(i)*s)
    }
    gauntlet.computeVertexNormals()
    sleeve(leather,gauntlet,18)
    for(const d of [7,12])sleeve(leather,new T.TorusGeometry(39,1.4,4,24).rotateX(1.571),d)
    const cloth=new T.CylinderGeometry(91,56,345,28,36)
    const pos=cloth.attributes.position
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),a=Math.atan2(pos.getX(i),pos.getZ(i))
      const k=1+.054*Math.sin(y*.1+3*Math.sin(a))+.029*Math.sin(y*.21+4*Math.cos(2*a))
      pos.setXYZ(i,pos.getX(i)*k,y,pos.getZ(i)*k)
    }
    cloth.computeVertexNormals()
    sleeve(wool,cloth,216)
    for(const [y,r] of [[46,53],[57,55],[115,62]])sleeve(wool,new T.TorusGeometry(r,8,9,36).rotateX(1.571),y)
    sleeve(leather,new T.CylinderGeometry(67,63,32,40),81)
    for(const y of [68,94])for(let i=0;i<42;i++){
      const a=i*Math.PI/21
      sleeve(wool,new T.BoxGeometry(6,1.2,2).translate(0,0,y===68?64:67).rotateY(a),y)
    }
    for(const y of [65,97])sleeve(trim,new T.BoxGeometry(37,4,5).translate(0,0,68).rotateY(left?1.22:-1.8),y)
    for(const x of [-16,16])sleeve(trim,new T.BoxGeometry(4,34,5).translate(x,0,68).rotateY(left?1.22:-1.8),81)
    sleeve(trim,new T.BoxGeometry(4,28,5).translate(0,0,69).rotateY(left?1.22:-1.8),81)
    const hand=m.parts[left?'support':'triggerHand']=new T.Group()
    flush(hand)
    fingers(hand,left,leather)
    m.root.add(hand)
  }
}

// A collapsed firing post on the east side of the patrol lane. Shared map
// textures, one geometry per finish, one low-cost moving light for the drum.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outsideHeight, type MapBuild } from './map.ts'
import {finish} from "./patrol-kit.ts"
import type {Yard} from "./yard.ts"
import { smokeTexture } from './fires.ts'

export function buildPost(scene: THREE.Scene, map: MapBuild, hit: THREE.Object3D[],yard:Yard, eye:THREE.Vector3) {
  const stone=finish('concrete',0x625f57,.81)
  const sacks=finish('wool',0x99805d,.9)
  const planks=finish('wood',0x63422d,.72)
  const groups = new Map<THREE.Material,THREE.BufferGeometry[]>()
  function add(m: THREE.Material, g: THREE.BufferGeometry) {
    if (!groups.has(m)) groups.set(m,[])
    groups.get(m)!.push(g)
  }
  const { iron } = map.mats
  function block(m: THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0) {
    const g=new THREE.BoxGeometry(w,h,d)
    const uv=g.attributes.uv
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*(i<8?d:w)*0.75+z,uv.getY(i)*h*0.75+y)
    add(m,g.rotateX(tilt).translate(x,y,z))
  }
  function wall(x:number,z:number,w:number,d:number,h:number,mat:THREE.Material=stone){
    block(mat,x,h/2-.25,z,w,h+.5,d)
    yard.wall(x,z,w,d,h)
  }
  // Open passage through the east blockhouse. Two windows and two shootable gates.
  block(stone,5.8,3.08,-11.2,4,.84,9.6)
  wall(7.45,-11.2,.44,9.6,3)
  for(let i=0;i<=4;i++){
    const z=-6.75-i*2.22
    wall(4,z,.7,.62,3)
    if(i===4)break
    const mid=z-1.11
    block(iron,3.7,2.64,mid,.15,.15,1.8)
    if(i%2===0){
      wall(4,mid,.47,1.6,.94)
      for(let j=0;j<3;j++)block(planks,3.81+j*.04,1.18+j*.51,mid,.1,.18,1.72,Math.sin(i+j*9)*.22)
    }else{
      const boards=new THREE.Mesh(mergeGeometries(Array.from({length:6},(_,j)=>
        new THREE.BoxGeometry(.12,.26,1.78).rotateX(.14*Math.sin(j*8)).translate(3.96,.15+j*.43,mid))),planks)
      boards.name='wood'
      boards.castShadow=boards.receiveShadow=true
      scene.add(boards)
      hit.push(boards)
      boards.userData.breakBoard=yard.board(mid,i===1?'south':'north',()=>{
        scene.remove(boards)
        hit.splice(hit.indexOf(boards),1)
        boards.geometry.dispose()
      })
    }
  }
  // Broken perimeter. Side gaps feed the rear return along the fire step.
  // A ladder out of the communication zigzag and a protected return to the fire trench.
  map.walk.ladders.push({x:.56,z:14,r:.44,bottom:-1.75,top:outsideHeight(-.8,14),exitX:-.8,exitZ:14})
  for(const z of [13.76,14.24]) block(planks,.32,-.63,z,.08,2.1,.08)
  for(let j=0;j<7;j++)block(planks,.38,-1.46+j*.29,14,.09,.05,.52)
  for(const x of [-5,-2.5]){
    wall(x,7.6,.25,10.8,1.25,planks)
    for(let i=0;i<10;i++)block(iron,x+.13,.63,3+i,.15,1.4,.16)
  }
  for(const x of [-8,8]){
    map.walk.ladders.push({x,z:-.68,r:.46,bottom:-1.75,top:.65,exitX:x,exitZ:-2.12})
    for(const dx of [-.24,.24])block(planks,x+dx,-.21,-.79,.07,1.98,.07,-.19)
    for(let j=0;j<6;j++)block(planks,x,-1+j*.28,-.64-j*.054,.48,.05,.06)
  }
  for(const side of [-1,1]){
    for(const z of [-9,-21,-30]){
      const x=side*11.7
      wall(x,z,.57,5.5,1.65)
      for(let j=0;j<15;j++)add(iron,new THREE.TorusGeometry(.37,.016,3,14).rotateY(.4).translate(x,1.98,z-2.5+j*.35))
    }
    wall(side*7.1,-32,8.8,.65,2.7)
    wall(side*7.6,-4.55,4.7,.42,1.3,planks)
    for(let i=0;i<6;i++)block(iron,side*(5.5+i*.82),.74,-4.33,.12,1.6,.12)
  }
  // Settled fill with pinched, upturned ends and a broken stack line.
  function bag(seed:number){
    const g=new THREE.SphereGeometry(1,8,6)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const puff=(v:number)=>Math.sign(v)*Math.abs(v)**.64
      p.setXYZ(i,puff(x),puff(y)*(1-.29*x*x)+.19*x*x+.055*Math.sin(x*9+seed),puff(z))
    }
    g.computeVertexNormals()
    return g.rotateY(.19*Math.sin(seed*17)).rotateZ(.06*Math.sin(seed))
  }
  for(const [x,z,w,h] of [[-6,-9,3,1.3],[-7,-16,6,3.4],[5,-21,4,2.1],[-4,-25,3,1.6],[8,-27,4,3.4]]){
    wall(x,z,w,1,h)
    for(let i=0;i<w*4;i++){
      const xx=x-w/2+i*.25
      block(stone,xx,h,z,.32,.5+.47*Math.sin(i),.96,.21*Math.cos(i))
      block(iron,xx,h+.21,z,.034,.9,.034,.42*Math.sin(i))
    }
    for(let j=0;j<3;j++)for(let i=0;i<w*2-1;i++)
      add(sacks,bag(i+j*23).scale(.34,.15,.26).translate(x-w/2+i*.5+.36+(j%2)*.16,h+.05+j*.23,z+.28+.065*Math.cos(i*4+j)))
  }
  for(let i=0;i<44;i++){
    const g=bag(i).scale(0.32,0.15,0.41)
    add(sacks,g.rotateX(Math.sin(i)*0.12).translate(4+(i%2)*0.28,3.58+(i%2)*0.19,-6.7-Math.floor(i/2)*0.42))
  }
  // Keep the roof and foot of the wall irregular, even at phone resolution.
  let seed = 311
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (let i = 0; i < 100; i++) {
    const z = -6.4 - rand() * 9.6, x = 3.6 - 1.3 * rand() ** 2
    const r = 0.04 + rand() ** 2 * 0.21
    block(stone, x, outsideHeight(x,z), z, r * 1.3, r, r * 1.9, rand())
  }
  for (let i = 0; i < 32; i++) {
    const z = -6.6 - i * 0.29
    add(iron, new THREE.TorusGeometry(0.34, 0.011, 3, 16)
      .rotateY(0.32).rotateX(rand()*0.4).translate(3.81,3.96+rand()*0.1,z))
    block(stone,3.7,3.39,z,0.14+rand()*0.11,0.17+rand()*0.15,0.31,rand()*0.22)
  }
  // Broken corners and a low apron of fallen masonry obscure the straight wall bases.
  for(const [cx,cz,n] of [[-5,-8.35,65],[-6,-15,80],[3.53,-8.2,48],[3.47,-12,60]]){
    for(let i=0;i<n;i++){
      const f=rand(), r=.04+.21*(1-f)*rand()
      const xx=cx+(cx<0?(rand()-.5)*3:-f*.84), zz=cz+(cx<0?f:(rand()-.5)*3)
      const g=new THREE.IcosahedronGeometry(r).scale(1.45,.88,1).rotateY(rand()*4)
      // Keep the shared stone batch indexed like the wall boxes.
      g.setIndex(Array.from({length:g.attributes.position.count},(_,k)=>k))
      add(stone,g.translate(xx,outsideHeight(xx,zz)+.1*(1-f),zz))
    }
  }
  // Broken roof ribs, short timber lintels and exposed bars. Keep these
  // above the playable openings and merge into the existing surface batches.
  for(const [x,z,w,h] of [[-6,-9,3,1.3],[-7,-16,6,3.4],[5,-21,4,2.1]]){
    for(let i=0;i<5;i++){
      const xx=x-w*.44+w*.21*i
      block(planks,xx,h-.13,z+.55,.12,h*.69,.12,.05*Math.sin(i))
      block(iron,xx,h+.52,z-.31,.036,.67+rand()*.84,.04,.69*rand()-.3)
    }
    block(planks,x,h-.4,z+.61,w,.15,.12,.035)
    block(planks,x-w*.28,h+.47,z-.25,w*.61,.22,.24,.17)
  }
  // A shell-torn telephone line silhouettes against the western sky. These
  // poles sit beyond the side walls, clear of the path through the wire.
  for(const [x,z,h,lean] of [[-12.3,-13,6.3,-.13],[-13,-24,5.7,.18],[-12.7,-33,4.8,-.3]]){
    block(planks,x,h/2,z,.19,h,.19,lean)
    const top=x-Math.sin(lean)*h*.46
    for(const y of [h-.48,h-.99]){
      block(planks,top,y,z,2,.105,.11,lean)
      for(const side of [-1,1])block(iron,top+side*.84,y+.11+side*lean*.84,z,.084,.22,.09)
    }
  }
  for(const offset of [-.84,.84]){
    const path=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-11.92+offset,5.95-offset*.13,-13),
      new THREE.Vector3(-12.82+offset,4.18,-18),
      new THREE.Vector3(-13.46+offset,5.38+offset*.18,-24),
      new THREE.Vector3(-12.92+offset,3.59,-28),
      new THREE.Vector3(-12.05+offset,4.5-offset*.3,-33)])
    add(iron,new THREE.TubeGeometry(path,24,.019,3,false))
  }
  // Rain streaks and dirt wick up from the rubble. Use the existing wall
  // texture and a world-space varying, with no second material pass.
  stone.onBeforeCompile=sh=>{
    sh.vertexShader='varying vec3 masonry;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmasonry=position;')
    sh.fragmentShader='varying vec3 masonry;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float wetBase=1.-smoothstep(.08,1.08,masonry.y+diffuseColor.r*.8);
      float streak=texture2D(map,vec2((masonry.x+masonry.z)*.33,masonry.y*.044)).g;
      float stain=.46*wetBase+.36*(1.-smoothstep(.08,.43,streak));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.29,.25),stain);
    `)
  }
  const lamp = new THREE.Vector3(3.34,2.54,-8.97)
  block(iron,3.55,2.72,lamp.z,0.65,0.055,0.43)
  const bulb=new THREE.MeshBasicMaterial({color:new THREE.Color(5,3,1.3)})
  add(bulb,new THREE.SphereGeometry(0.085,8,6).translate(...lamp.toArray()))
  map.lanterns.push(lamp)
  const front = new THREE.Vector3(2.66,outsideHeight(2.66,-6.85),-6.85)
  const rear = new THREE.Vector3(-1.7,outsideHeight(-1.7,33),33)
  // Share the fire and smoke pool between two drums. The zigzag hides the switch.
  for(const {x,y,z} of [front,rear]){
    yard.wall(x,z,.6,.6,y+.88)
    add(iron,new THREE.CylinderGeometry(0.31,0.3,0.9,20).translate(x,y+0.42,z))
    for(const h of [0,0.27,0.61,0.86]) add(iron,new THREE.CylinderGeometry(0.327,0.327,0.03,20).translate(x,y+h,z))
    add(bulb,new THREE.CylinderGeometry(0.28,0.28,0.012,20).translate(x,y+0.88,z))
  }
  const {x,y,z}=front
  for(const [mat,list] of groups){
    const mesh=new THREE.Mesh(mergeGeometries(list),mat)
    mesh.name='blockhouse'
    mesh.receiveShadow=true
    // The opaque structural batches project onto the lane. Fine wire,
    // sandbags and emissive surfaces are only drawn in the colour pass.
    mesh.castShadow=mat===stone || mat===planks
    scene.add(mesh)
    hit.push(mesh)
    list.forEach(g=>g.dispose())
  }
  const practical=new THREE.PointLight(0xffc481,14,8)
  practical.position.copy(lamp).x-=.29
  scene.add(practical)
  const smoke=smokeTexture()
  const haze=Array.from({length:8},(_,i)=>{
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:smoke,color:i<4?0x899bac:0x393b42,transparent:true,depthWrite:false,opacity:.26}))
    scene.add(s)
    return s
  })
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:smoke,color:0xffab58,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.55}))
  glow.position.copy(lamp).x-=.1
  glow.scale.set(1.15,1.35,1)
  scene.add(glow)
  const fireGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:smoke,color:0xff781c,blending:THREE.AdditiveBlending,depthWrite:false}))
  fireGlow.scale.set(2.2,2.55,1)
  scene.add(fireGlow)
  const shaft=new THREE.Sprite(new THREE.SpriteMaterial({map:smoke,color:0xffb578,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.26,rotation:-.27}))
  shaft.position.copy(lamp).add(new THREE.Vector3(-.48,-1,0))
  shaft.scale.set(1.22,3,1)
  scene.add(shaft)
  const sparks=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(120),3)),new THREE.PointsMaterial({color:0xffac46,size:.018,blending:THREE.AdditiveBlending,depthWrite:false}))
  sparks.frustumCulled=false
  scene.add(sparks)
  const light=new THREE.PointLight(0xff9d52,10,7,2)
  light.position.set(x,y+1.22,z)
  scene.add(light)
  // Feathered taper with a ragged windward edge. Each tongue rolls independently.
  const fire=new Uint8Array(64*128*4)
  for(let j=0;j<128;j++)for(let i=0;i<64;i++){
    const t=j/128
    const u=i/32-1+t*(.19*Math.sin(t*15)+.11*Math.sin(t*32))
    const width=.84*(1-t)**.74*(1+.14*Math.sin(26*t+u*6))
    const alpha=THREE.MathUtils.smoothstep(width-Math.abs(u),-.04,.21)
    fire.set([255,255-110*t,190-164*t,220*alpha*Math.min(1,(1-t)*5)],(64*j+i)*4)
  }
  const tex=new THREE.DataTexture(fire,64,128)
  tex.magFilter=THREE.LinearFilter
  tex.needsUpdate=true
  const tongues=Array.from({length:12},(_,i)=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,blending:THREE.AdditiveBlending,depthWrite:false,color:i%2?0xff6515:0xffc16d}))
    sprite.position.set(x+0.19*Math.sin(i*4),y+1.1,z+0.13*Math.cos(i*4))
    scene.add(sprite)
    return sprite
  })
  return (t:number)=>{
    const behind=eye.z>16
    const {x,y,z}=behind?rear:front
    light.position.set(x,y+1.22,z)
    haze.forEach((s,i)=>{
      const v=(t*.36+i*.25)%1
      if(i<4){
        s.position.set(Math.sin(t*.18+i)*4,.53+.2*Math.sin(i*3+t*.4),z-2-i*4)
        s.material.opacity=.135+.03*Math.sin(i+t*.52)
        s.scale.set(18,3.8,1)
      }else{
        s.position.set(x+v*.62+.12*Math.sin(t*3+i),y+1.32+v*2,z)
        s.scale.setScalar(.76+v*1.45)
        s.material.opacity=.57*Math.sin(v*Math.PI)
      }
    })
    const p=sparks.geometry.attributes.position
    for(let i=0;i<40;i++){
      const v=(t*(.6+i%3*.2)+i*.417)%1
      p.setXYZ(i,x+.22*Math.sin(i*3+t)+v*v*.34,y+.89+v*(.41+i%7*.19),z+.21*Math.cos(i))
    }
    p.needsUpdate=true
    const pulse=1+.16*Math.sin(t*14)+.09*Math.sin(t*31)
    light.intensity=18*pulse
    fireGlow.position.set(x,y+1.24,z+.04)
    fireGlow.material.opacity=.47*pulse
    tongues.forEach((s,i)=>{
      const h=0.53+0.21*Math.sin(t*13+i*2)+0.15*Math.sin(t*23+i)
      s.scale.set(0.085+i%3*.031,h,1)
      s.position.z=z+.13*Math.cos(i*4)
      s.position.y=y+0.88+h*.42
      s.position.x=x+.18*Math.sin(i*4)+.048*Math.sin(9*t+i)
      s.material.opacity=.69+.23*Math.sin(19*t+i)
      s.material.rotation=Math.sin(t*7+i)*0.26
    })
  }
}

// A collapsed firing post on the east side of the patrol lane. Shared map
// textures, one geometry per finish, one low-cost moving light for the drum.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outsideHeight, type MapBuild } from './map.ts'
import { flameTexture } from './fires.ts'

export const POST = { minX: 3.65, maxX: 7.4, minZ: -16, maxZ: -6.4, top: 3.7 }

export function buildPost(scene: THREE.Scene, map: MapBuild, hit: THREE.Object3D[]) {
  const stone = new THREE.MeshStandardMaterial({ map: map.mats.mud.map, normalMap: map.mats.mud.normalMap,
    normalScale: new THREE.Vector2(1.6,1.6), color: 0xb3bbc4, roughness: 0.86 })
  const groups = new Map<THREE.Material,THREE.BufferGeometry[]>()
  function add(m: THREE.Material, g: THREE.BufferGeometry) {
    if (!groups.has(m)) groups.set(m,[])
    groups.get(m)!.push(g)
  }
  const { planks, iron } = map.mats
  function block(m: THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0) {
    const g=new THREE.BoxGeometry(w,h,d)
    const uv=g.attributes.uv
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*(i<8?d:w)*0.75+z,uv.getY(i)*h*0.75+y)
    add(m,g.rotateX(tilt).translate(x,y,z))
  }
  const black = new THREE.MeshBasicMaterial({color:0x07090a})
  block(stone,5.7,0,-11.2,3.4,2,9.6)
  block(stone,5.55,3.1,-11.2,3.7,0.82,9.6)
  block(black,5,1.85,-11.2,1,1.72,9.5)
  for(let i=0;i<=4;i++){
    const z=-6.75-i*2.22
    block(stone,5.6,1.22,z,3.8,3.4,0.72)
    if(i===4) break
    for(let j=0;j<3;j++) block(planks,3.97+j*0.04,1.24+j*0.46,z-1.1,0.105,0.18,2,Math.sin(i*3+j*9)*0.28)
    block(iron,4.18,2.25,z-1.1,0.04,0.035,2.2)
  }
  for(let i=0;i<44;i++){
    const g=new THREE.SphereGeometry(1,8,5).scale(0.32,0.15,0.41)
    add(planks,g.rotateX(Math.sin(i)*0.12).translate(4+(i%2)*0.28,3.58+(i%2)*0.19,-6.7-Math.floor(i/2)*0.42))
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
  const lamp = new THREE.Vector3(3.34,2.54,-8.97)
  block(iron,3.55,2.72,lamp.z,0.65,0.055,0.43)
  const bulb=new THREE.MeshBasicMaterial({color:new THREE.Color(5,3,1.3)})
  add(bulb,new THREE.SphereGeometry(0.085,8,6).translate(...lamp.toArray()))
  map.lanterns.push(lamp)
  const x=2.66,z=-6.85,y=outsideHeight(x,z)
  add(iron,new THREE.CylinderGeometry(0.31,0.3,0.9,20).translate(x,y+0.42,z))
  for(const h of [0,0.27,0.61,0.86]) add(iron,new THREE.CylinderGeometry(0.327,0.327,0.03,20).translate(x,y+h,z))
  add(bulb,new THREE.CylinderGeometry(0.28,0.28,0.012,20).translate(x,y+0.88,z))
  for(const [mat,list] of groups){
    const mesh=new THREE.Mesh(mergeGeometries(list),mat)
    mesh.name='blockhouse'
    mesh.receiveShadow=true
    scene.add(mesh)
    hit.push(mesh)
    list.forEach(g=>g.dispose())
  }
  map.walk.boxes.push(POST,{minX:x-0.3,maxX:x+0.3,minZ:z-0.3,maxZ:z+0.3,top:y+0.88})
  const light=new THREE.PointLight(0xff9d52,10,7,2)
  light.position.set(x,y+1.22,z)
  scene.add(light)
  const tex=flameTexture()
  const tongues=Array.from({length:7},(_,i)=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,blending:THREE.AdditiveBlending,depthWrite:false,color:i%2?0xff6515:0xffc16d}))
    sprite.position.set(x+0.19*Math.sin(i*4),y+1.1,z+0.13*Math.cos(i*4))
    scene.add(sprite)
    return sprite
  })
  return (t:number)=>{
    light.intensity=11+1.6*Math.sin(t*14)+Math.sin(t*31)
    tongues.forEach((s,i)=>{
      const h=0.7+0.21*Math.sin(t*13+i*2)+0.15*Math.sin(t*23+i)
      s.scale.set(0.32,h,1)
      s.position.y=y+0.88+h*0.27
      s.material.rotation=Math.sin(t*7+i)*0.26
    })
  }
}

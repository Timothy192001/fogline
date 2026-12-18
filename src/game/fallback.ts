// Swarm uses the existing cut, timber walls and duckboards of the communication
// trench. Keep the return route and the board markers on the same centreline.
import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {NET} from './rules/trenchnet.ts'
import {PUSH} from './rules/mass.ts'
import {sandbagGeometry, type MapBuild} from './map.ts'

export function firingSteps(scene:THREE.Scene,map:MapBuild){
  const boards:THREE.BufferGeometry[]=[], stripes:THREE.BufferGeometry[]=[]
  function deck(x:number,z:number,w:number,d:number,top:number){
    map.walk.boxes.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,top})
    const count=Math.ceil(w/.28)
    for(let i=0;i<count;i++)boards.push(new THREE.BoxGeometry(w/count-.012,.13,d).translate(x-w/2+(i+.5)*w/count,top-.065,z))
  }
  // Staggered upper courses frame the entrance without closing the cut.
  const sacks = new THREE.InstancedMesh(sandbagGeometry(), map.mats.burlap, 80)
  const bag = new THREE.Object3D()
  let n=0
  for (const side of [-1,1]) for(let row=0;row<2;row++) for(let i=0;i<20;i++){
    bag.position.set(2+side*(1.14+i*.59+row*.23), .22+row*.14,38.98+.04*Math.sin(i))
    bag.rotation.y=.13*Math.sin(i*12+row)
    bag.updateMatrix()
    sacks.setMatrixAt(n++,bag.matrix)
  }
  scene.add(sacks)
  const wire:THREE.Vector3[]=[]
  for(const side of [-1,1]){
    for(let i=0;i<12;i++){
      const x=2+side*(1+i*1.75)
      boards.push(new THREE.BoxGeometry(.12,1.25,.12).rotateZ(.13*Math.sin(i)).translate(x,.31,35))
      for(const h of [.23,.52,.77])wire.push(new THREE.Vector3(x,h,35),new THREE.Vector3(x+side*1.75,h,35))
      for(let j=0;j<48;j++){
        const point=(k:number)=>new THREE.Vector3(x+side*k*1.75/48,.39+.36*Math.sin(k*Math.PI/6),35+.36*Math.cos(k*Math.PI/6))
        wire.push(point(j),point(j+1))
      }
    }
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire),new THREE.LineBasicMaterial({color:0x241b18})))
  deck(0,0,5.6,1.9,PUSH.step)
  for(const sign of [-1,1])deck(sign*3.24,0,.88,1.9,-1.21)
  deck(2,38,1.45,.94,-1.19)
  deck(2,38.93,1.45,.96,PUSH.step)
  deck(2,39.59,59,.68,PUSH.step)
  deck(2,40.14,59,.42,-1.19)
  for(let i=1;i<NET.comm.length;i++){
    const [x,z]=NET.comm[i-1],[tx,tz]=NET.comm[i]
    const length=Math.hypot(tx-x,tz-z), angle=Math.atan2(tx-x,tz-z)
    for(let l=.55;l<length-.4;l+=1.75)for(const side of [-1,1]){
      stripes.push(new THREE.BoxGeometry(.072,.018,.38).rotateY(-side*.9).translate(side*.14,0,0)
        .rotateY(angle).translate(x+l*Math.sin(angle),NET.floor+.024,z+l*Math.cos(angle)))
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(boards),map.mats.planks),
    new THREE.Mesh(mergeGeometries(stripes),new THREE.MeshBasicMaterial({color:0xffcb65})))
}

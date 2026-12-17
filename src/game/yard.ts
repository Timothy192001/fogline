import type { Box } from '../engine/collide.ts'

export interface Breach {
  x:number; z:number; width:number; hp:number; lane:string
  clear:()=>void
}
export class Yard {
  solids:Box[]=[]
  openings:Breach[]=[]
  private walk: Box[]
  constructor(walk:Box[]){this.walk=walk}
  wall(x:number,z:number,w:number,d:number,top:number){
    const box={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,top}
    this.solids.push(box)
    this.walk.push(box)
    return box
  }
  board(z:number,lane:string,clear:()=>void){
    const b=this.wall(4,z,.3,1.6,2.5)
    const gate={x:4,z,width:1.6,hp:5,lane,clear}
    this.openings.push(gate)
    return (damage:number)=>{
      if(gate.hp<=0)return
      gate.hp=Math.max(0,gate.hp-damage)
      if(!gate.hp){
        for(const list of [this.walk,this.solids])list.splice(list.indexOf(b),1)
        clear()
      }
    }
  }
  // Slide toward the nearer end of the blocking face. Keep the choice until clear.
  private turns=new WeakMap<object,{box:Box,sign:number}>()
  slide(p:{x:number,z:number},x:number,z:number){
    if(Math.abs(p.x)>14||p.z < -35||p.z>0)return
    for(const b of this.solids){
      const l=b.minX-.29,r=b.maxX+.29,f=b.minZ-.29,a=b.maxZ+.29
      if(p.x<=l||p.x>=r||p.z<=f||p.z>=a)continue
      const side=x<=l||x>=r||(z>f&&z<a&&Math.min(p.x-l,r-p.x)<Math.min(p.z-f,a-p.z))
      const old=this.turns.get(p)
      const sign=old?.box===b?old.sign:side?(z<(f+a)/2?-1:1):(x<(l+r)/2?-1:1)
      this.turns.set(p,{box:b,sign})
      const step=Math.hypot(p.x-x,p.z-z)
      if(side){p.x=x<(l+r)/2?l:r;p.z=z+step*sign}
      else {p.z=z<(f+a)/2?f:a;p.x=x+step*sign}
    }
  }
}

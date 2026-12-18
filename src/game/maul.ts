import * as THREE from 'three'
import type { Body } from '../engine/body.ts'
import { setJaw } from './look-flesh.ts'
import { biteCycle, ease, RESCUE, RELEASE } from './rules/maul.ts'

const up=new THREE.Vector3(0,1,0),forward=new THREE.Vector3(),right=new THREE.Vector3()
const aim=new THREE.Vector3(),goal=new THREE.Vector3(),mouth=new THREE.Vector3()
const origin=new THREE.Vector3(),joint=new THREE.Vector3(),end=new THREE.Vector3()
const dir=new THREE.Vector3(),bend=new THREE.Vector3(),q=new THREE.Quaternion()
const sides=['l','r'] as const

/** Position the wrist or ankle, using a pole to choose which way the joint bends. */
function reach(body:Body, a:string,b:string,c:string,target:THREE.Vector3,pole:THREE.Vector3,k:number) {
  const root=body.bone(a),mid=body.bone(b),tip=body.bone(c)
  if(!root||!mid||!tip)return
  root.getWorldPosition(origin)
  const upper=mid.getWorldPosition(joint).distanceTo(origin)
  const lower=tip.getWorldPosition(end).distanceTo(joint)
  dir.subVectors(target,origin)
  const d=Math.max(.001,Math.min(dir.length(),upper+lower))
  dir.normalize()
  const along=THREE.MathUtils.clamp((upper*upper+d*d-lower*lower)/(2*d),-upper,upper)
  bend.copy(pole).addScaledVector(dir,-pole.dot(dir)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0,upper*upper-along*along))).addScaledVector(dir,along)
  body.aim(a,b,bend,k)
  body.aim(b,c,dir.subVectors(target,mid.getWorldPosition(joint)),k)
}

// Only one grapple and at most two attackers. The mouth landmark is in the
// same rest space as the WW sculpt, before the animated head transform.
export function feeding(body:Body,t:number,chest:THREE.Vector3,second:boolean) {
  const c=body.c,head=body.bone('Head'),sk=c.detail.high[0]?.skeleton
  if(!head||!sk||t<=0)return
  const index=sk.bones.indexOf(head)
  if(index<0)return
  const k=ease((t-(second?2.45:0))/(second ? .85 : .29))*(1-ease((t-RELEASE+.42)/.42))
  if(k<=0)return
  const down=ease((t-RESCUE)/.81)
  const {jaw,dive,pull}=biteCycle(t+(second ? .42 : 0))
  setJaw(c,jaw)
  forward.set(0,0,1).applyQuaternion(c.root.quaternion)
  right.crossVectors(forward,up)
  const roll=Math.sin(t*7.1)*(1-down)*.09+.22*pull*(second?-1:1)
  // Kneel as the soldier falls. Keep the skull aimed at the collar through
  // the pull instead of letting the walk animation look back at the camera.
  const pitch=.29+down*1.46+dive*.21-pull*.24
  aim.copy(up).multiplyScalar(Math.cos(pitch)).addScaledVector(forward,Math.sin(pitch))
  body.aim('spine_01','spine_02',aim,k)
  body.aim('spine_02','spine_03',aim,k)
  body.aim('spine_03','neck_01',aim,k)
  body.aim('neck_01','Head',aim,k)
  body.twist('Head',right,(.11+.17*down)*k)
  body.twist('Head',forward,roll*k)
  mouth.set(0,1.598,.157).applyMatrix4(sk.boneInverses[index])
  head.localToWorld(mouth)
  const lift=(1-dive)*(.16+.15*pull)
  goal.copy(chest).addScaledVector(up,.135+down*(lift+.02))
    .addScaledVector(forward,-.095*(1-down)-.15*(1-dive)-.06*pull)
    .addScaledVector(right,roll*.45)
  // Convert contact correction back to model space. Never move the AI root.
  dir.subVectors(goal,mouth).applyQuaternion(q.copy(c.root.quaternion).invert())
  dir.x=THREE.MathUtils.clamp(dir.x,-.19,.19)
  dir.y=THREE.MathUtils.clamp(dir.y,-.51,.12)
  dir.z=THREE.MathUtils.clamp(dir.z,-.28,.26)
  c.model.position.addScaledVector(dir,k)
  for(const side of sides){
    const sign=side==='l'?-1:1
    goal.copy(chest).addScaledVector(right,.177*sign).addScaledVector(up,.075-.04*down)
      .addScaledVector(forward,-.065)
    aim.copy(right).multiplyScalar(sign).addScaledVector(up,-.7)
    reach(body,'upperarm_'+side,'lowerarm_'+side,'hand_'+side,goal,aim,k)
    goal.copy(c.root.position).addScaledVector(right,sign*.16).addScaledVector(up,.095)
      .addScaledVector(forward,sign*.1-.29*down)
    aim.copy(forward).addScaledVector(right,sign*.4)
    reach(body,'thigh_'+side,'calf_'+side,'foot_'+side,goal,aim,k)
  }
}

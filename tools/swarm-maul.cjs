// Optional close-contact checks for tools/swarm-phase4.cjs. Run with MAUL=1.
// Desktop shoots the attacker. Touch follows the victim through the fall.
const fs=require('node:fs')
const assert=require('node:assert/strict')
module.exports=async function checkMaul(page,phone){
  if(!phone){
    const saved=await page.evaluate(()=>{
      const g=fogline,h=g.horde
      advance(450,()=>h.grapple?.reach>.2)
      const a=h.grapple
      if(!a || !a.reach)return false
      const aim=a.z.pos.clone()
      g.post.render=()=>{} // advance() restores rendering after the burst
      g.input.holdKey('Mouse0',true)
      for(let i=0;i<45 && a.z.alive;i++){
        a.z.chest(aim).sub(g.stage.camera.position)
        g.player.yaw=Math.atan2(-aim.x,-aim.z)
        g.player.pitch=Math.atan2(aim.y,Math.hypot(aim.x,aim.z))
        g.frame()
      }
      g.input.holdKey('Mouse0',false)
      advance(6,()=>false)
      g.player.yaw=0;g.player.pitch=-.055
      return [a.z.alive,a.victim.alive,h.attacking,a.reach]
    })
    console.log('RESCUE',saved)
    assert.ok(saved && !saved[0] && saved[1] && !saved[2])
  }
  let contact=0
  if(phone)for(const [n,reach] of [['grab',.6],['windup',1.9],['pull',3.16],['bite',3.85],['lift',4.12]]){
    const state=await page.evaluate(reach=>{
      const g=fogline,h=g.horde
      advance(600,()=>h.grapple?.reach>=reach || g.mass.active>0)
      const a=h.grapple
      if(!a)throw Error('No active grapple')
      const {scene,camera,renderer}=g.stage
      const z=a.z,c=z.c,sk=c.detail.high[0].skeleton,head=c.bones.get('Head')
      const mouth=head.localToWorld(z.pos.clone().set(0,1.598,.157).applyMatrix4(sk.boneInverses[sk.bones.indexOf(head)]))
      const chest=a.victim.chestPosition(z.pos.clone())
      camera.position.copy(chest).add(z.pos.clone().set(.25,.58,2.12))
      camera.lookAt(chest.x+.23,chest.y+.24,chest.z)
      camera.fov=44
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
      window.picture=renderer.domElement.toDataURL()
      return [a.reach,a.victim.name,a.victim.alive,c.root.userData.flesh.uJaw.value.y,mouth.distanceTo(chest),mouth.toArray(),chest.toArray(),c.model.position.toArray()]
    },reach)
    console.log('ACTION',n,JSON.stringify(state))
    fs.writeFileSync((process.env.BENCH?'shots/surge-':'shots/maul-')+n+'.png',Buffer.from(await page.evaluate(()=>picture.split(',')[1]),'base64'))
    assert.equal(state[2],reach<2.1)
    if(n==='bite'){
      contact=state[4]
      assert.ok(contact<.24,'Mouth should reach the uniform')
    }
    if(n==='lift')assert.ok(state[4]>contact+.09 && state[3]<0,'Pull away with the jaw closed')
    if(n==='windup')assert.ok(state[3]>.1,'Open the jaw before contact')
  }
  await page.evaluate(()=>{fogline.input.setAim(false);fogline.player.yaw=0;fogline.player.pitch=-.055})
}

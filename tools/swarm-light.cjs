// Optional inspection in the live Swarm scene. Freeze between simulation
// frames so the screenshots compare ignition with the end of the same shot.
const assert=require('node:assert/strict')
module.exports=async function lightCheck(page,prefix,tag){
  const lit=await page.evaluate(()=>{
    const g=fogline,{vm}=g.combat,r=g.stage.renderer
    const render=g.post.render
    g.post.render=()=>{}
    g.input.holdKey('Mouse0',true)
    const start=vm.shots
    for(let i=0;i<12 && vm.shots===start;i++)g.frame()
    g.input.holdKey('Mouse0',false)
    g.post.render=render
    render(()=>r.render(g.stage.scene,g.stage.camera),0,()=>vm.render(r,g.stage.camera.aspect))
    const key=g.stage.sun.position.clone().sub(g.stage.sun.target.position).normalize()
    return {world:g.combat.muzzleLight.intensity,gun:vm.flashLight.intensity,
      visible:vm.flash.visible,attached:vm.flashLight.parent===vm.scene,
      alignment:key.dot(g.stage.sky.material.uniforms.uSun.value),
      casters:g.stage.scene.children.filter(m=>m.name==='blockhouse' && m.castShadow).length,
      size:g.stage.sun.shadow.mapSize.width}
  })
  console.log('ignition',lit)
  assert.ok(lit.world>0 && lit.gun>0 && lit.visible && lit.attached && lit.casters>=2)
  assert.ok(lit.alignment>.999)
  await page.screenshot({path:prefix+'ignition-'+tag+'.png',timeout:90000})
  const dark=await page.evaluate(()=>{
    advance(12,()=>false)
    const {vm,muzzleLight}=fogline.combat
    return [vm.flash.visible,vm.vapor.visible,vm.flashLight.intensity,muzzleLight.intensity]
  })
  assert.deepEqual(dark,[false,false,0,0])
  await page.screenshot({path:prefix+'rest-'+tag+'.png',timeout:90000})
}

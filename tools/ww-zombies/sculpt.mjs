import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions'
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer'
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready])
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})
// Offline pass over the unmodified output of import.mjs. The solver works in
// bind-space millimetres and keeps the original UVs, skin weights and topology.
// node tools/ww-zombies/sculpt.mjs /path/to/original/glbs [a|b|c]
import {join} from 'node:path'
if(!process.argv[2]) throw Error('Supply a directory of original WW exports')
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const bell=(x,y)=>Math.exp(-x*x-y*y)
function sculpt(skin,variant,near){
  const pos=skin.getAttribute('POSITION'),uv=skin.getAttribute('TEXCOORD_0')
  const sign=variant===1?-1:1
  const gap=[18,24,12][variant]
  for(let i=0;i<pos.getCount();i++){
    const [x,y,z]=pos.getElement(i,[]).map(v=>v*1000)
    if(y<1510||y>1740||z<55)continue
    const a=Math.abs(x), side=sign*x
    const face=smooth(55,128,z)
    const cheek=face*bell((a-48)/22,(y-1612-side*.08)/23)
    const temple=face*bell((a-61)/17,(y-1672)/24)
    const ridge=face*bell((a-39)/24,(y-1641)/11)
    const brow=face*bell((a-26)/25,(y-1677-a*.12)/10)
    // The upper and lower lip seams meet on the original mesh. Open them
    // gradually towards the incisors, leaving the corners of the mouth joined.
    const front=smooth(75,145,z)
    const hinge=front*smooth(1510,1550,y)*(1-smooth(18,65,a))
    let lower=1-smooth(1580,1613,y)
    let incisor=0
    if(near){
      // The skin, inner lip and teeth have distinct UV islands. Separate
      // the lips by UV seam instead of pulling through the closed bite.
      const [u,v]=uv.getElement(i,[]).map(t=>t*1024)
      if(v>510) lower=1-smooth(153,162,u)
      else if(u<210&&v>55)lower=smooth(60,82,u)*(1-smooth(132,153,u))
      else lower=1-smooth(1597,1603,y)
      if(v<42&&y<1615&&z>125){
        const bottom=(u>820&&u<880)||(u>635&&u<690)||(u>570&&u<602)||(u>100&&u<130)
        lower=bottom?1:0
        if(!bottom&&a<20)incisor=(1-smooth(1600,1610,y))*(side>6?2:5)
      }
      lower=lower*(1-smooth(14,32,a))+(1-smooth(1582,1610,y))*smooth(14,32,a)
    }
    const jaw=hinge*lower*gap
    const snarl=front*smooth(148,156,z)*(1-lower)*bell((x-8*sign)/23,(y-1603)/11)
    const dx= -Math.sign(x)*(5*cheek+3*temple-1.6*ridge)+sign*jaw*.16
    const dy= -jaw+snarl*8-brow*2-incisor
    const dz= -jaw*.27-5*cheek+3*ridge+4*brow-2*temple+snarl*1.5
    pos.setElement(i,[(x+dx)/1000,(y+dy)/1000,(z+dz)/1000])
  }
}
for(const v of process.argv[3]||'abc')for(const level of ['','.lod','.far']){
  const file='zombie_ww_'+v+level+'.glb'
  const doc=await io.read(join(process.argv[2],file))
  const skin=doc.getRoot().listMeshes()[0].listPrimitives().find(p=>p.getMaterial().getName()==='mh_skin')
  sculpt(skin,'abc'.indexOf(v),!level)
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER})
  await io.write(join('public/models',file),doc)
}

import * as T from 'three'

type Point=[number,number,number]
const v=(p:Point)=>new T.Vector3(...p)
const rings=30,sides=16

// Sweep a flattened cross section through the base, two joints and tip.
// A second sweep opens the joints for a belt change or draws the index back.
function digit(points:Point[],up:Point,radius:number,move:Point,thumb:boolean){
  const g=new T.BufferGeometry(),uv:number[]=[],indices:number[]=[],shade:number[]=[]
  function pose(amount:number){
    const path=new T.CatmullRomCurve3(points.map((p,i)=>v(p).addScaledVector(v(move),amount*(i/3)**2)))
    const positions:number[]=[]
    for(let j=0;j<=rings;j++){
      const t=j<=24?j/27:.888889+.111111*Math.sin((j-24)*Math.PI/12),c=path.getPoint(t),axis=path.getTangent(t)
      const a=v(up).cross(axis).normalize(),b=axis.clone().cross(a)
      const bulge=(center:number,width:number)=>Math.exp(-(((t-center)/width)**2))
      const ridge=bulge(.33,.076)+bulge(.67,.065)
      const fold=bulge(.4,.027)+bulge(.73,.026)
      const tip=Math.max(0,(t-.894)/.106)
      const r=radius*(1.09-.27*t+.13*ridge-.083*fold)*Math.sqrt(Math.max(.00001,1-tip*tip))
      for(let k=0;k<=sides;k++){
        const u=k/sides,theta=u*Math.PI*2
        const p=c.clone().addScaledVector(a,r*Math.cos(theta)).addScaledVector(b,r*(thumb?.81:.92)*Math.sin(theta))
        positions.push(p.x,p.y,p.z)
        if(amount)continue
        uv.push(u,t)
        const ao=1-.35*fold-.17*bulge(.04,.16)+.09*ridge
        shade.push(ao,ao,ao)
        const n=j*(sides+1)+k
        if(j<rings && k<sides) indices.push(n,n+1,n+sides+1,n+1,n+sides+2,n+sides+1)
      }
    }
    return new T.Float32BufferAttribute(positions,3)
  }
  g.setAttribute('position',pose(0))
  g.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  const normals=g.attributes.normal
  for(let j=0;j<=rings;j++){
    const start=j*(sides+1),end=start+sides
    const n=new T.Vector3().fromBufferAttribute(normals,start)
      .add(new T.Vector3().fromBufferAttribute(normals,end)).normalize()
    for(const k of [start,end]) normals.setXYZ(k,n.x,n.y,n.z)
  }
  g.morphAttributes.position=[pose(1)]
  return g
}

export function fingers(hand:T.Group,left:boolean,hide:T.MeshStandardMaterial){
  const leather=hide.clone()
  leather.vertexColors=true
  leather.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 st=vMapUv;
      float seam=abs(fract(st.x*2.0+.42+.06*sin(st.y*8.0))-.50);
      float panel=smoothstep(.027,.054,seam);
      float stitch=(1.-smoothstep(.007,.019,abs(seam-.086)))*
        (1.-smoothstep(.26,.34,abs(fract(st.y*19.)-.5)));
      float crease=abs(fract(st.y*3.+.06*sin(st.x*12.56))-.11);
      diffuseColor.rgb *= (.27+.73*panel)*(.65+.35*smoothstep(.01,.085,crease));
      diffuseColor.rgb *= mix(1.0,1.24,smoothstep(.69,.74,st.y));
      diffuseColor.rgb += vec3(.136,.086,.052)*stitch;
    `)
  }
  function finger(id:string,p:Point[],up:Point,r:number,delta:Point){
    const mesh=new T.Mesh(digit(p,up,r,delta,id==='thumb'),leather)
    mesh.name=id
    mesh.scale.setScalar(.001)
    mesh.frustumCulled=false
    hand.add(mesh)
  }
  if(left){
    // Thumb rises on the near cheek of the stock, fingers curl up the far cheek.
    finger('thumb',[[-45,-66,-302],[-49,-42,-323],[-43,-21,-343],[-34,-4,-362]],[0,1,0],16,[-15,0,-9])
    for(let i=0;i<4;i++){
      const z=-367+i*22
      finger('support'+i,[[1,-74,z+6],[33,-65,z],[42,-37,z-3],[34,-8+Math.abs(i-1)*6,z-7]],[0,0,1],11.8-i*.55,[22,-40,0])
    }
  }else{
    finger('index',[[30,-59,106],[27,-53,76],[5,-54,56],[-23,-57,69]],[0,1,0],10.6,[0,0,6])
    for(let i=0;i<3;i++){
      const y=-81-i*18
      finger('grip'+i,[[28,y,111+i*4],[16,y-1,79+i*2],[-17,y,81+i*2],[-29,y+6,119-i*6]],[0,1,0],12.1-i*.56,[0,0,0])
    }
    finger('thumb',[[19,-93,154],[-11,-74,149],[-31,-61,132],[-32,-55,97]],[0,1,0],17,[-4,1,0])
  }
}

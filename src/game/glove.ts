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
      const r=radius*(1.22-.46*t+.126*ridge-.056*fold+.075*bulge(.84,.08))*Math.sqrt(Math.max(.00001,1-tip*tip))
      for(let k=0;k<=sides;k++){
        const u=k/sides,theta=u*Math.PI*2
        const round=(n:number)=>Math.sign(n)*Math.abs(n)**(.78+.22*tip)
        const crown=Math.abs(Math.cos(theta))**4
        const p=c.clone().addScaledVector(a,r*round(Math.cos(theta))*(1+.085*ridge*crown))
          .addScaledVector(b,r*(thumb?.84:.97)*round(Math.sin(theta)))
        positions.push(p.x,p.y,p.z)
        if(amount)continue
        uv.push(u,t)
        const ao=(.72+.35*crown)*(1-.25*fold-.34*bulge(.04,.2)+.19*ridge)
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
  // Smooth the UV join on both poses, including the normals used during reload.
  function normals(position:T.BufferAttribute){
    const tmp=new T.BufferGeometry()
    tmp.setIndex(g.index)
    tmp.setAttribute('position',position)
    tmp.computeVertexNormals()
    const normal=tmp.attributes.normal
    for(let j=0;j<=rings;j++){
      const start=j*(sides+1),end=start+sides
      const n=new T.Vector3().fromBufferAttribute(normal,start)
        .add(new T.Vector3().fromBufferAttribute(normal,end)).normalize()
      for(const k of [start,end]) normal.setXYZ(k,n.x,n.y,n.z)
    }
    return normal
  }
  const open=pose(1)
  g.setAttribute('normal',normals(g.attributes.position as T.BufferAttribute))
  g.morphAttributes.position=[open]
  g.morphAttributes.normal=[normals(open)]
  return g
}

export function fingers(hand:T.Group,left:boolean,hide:T.MeshStandardMaterial){
  const leather=hide.clone()
  leather.vertexColors=true
  leather.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 st=vMapUv;
      float back=abs(cos(6.28318*st.x));
      float joint=abs(fract(3.*st.y+.056*sin(st.x*12.56)+.5)-.5);
      float pad=(1.-smoothstep(.176,.212,joint)) * smoothstep(.61,.75,back);
      float seam=abs(back-.646-.028*sin(st.y*17.));
      float stitch=(1.-smoothstep(.021,.059,abs(seam-.115))) *
        (1.-smoothstep(.23,.38,abs(fract(st.y*19.)-.5)));
      float crease=(1.-smoothstep(.01,.042,abs(joint-.265)))+
        .58*(1.-smoothstep(.01,.032,abs(joint-.346)));
      float rim=1.-smoothstep(.009,.032,abs(joint-.195));
      float polish=smoothstep(.75,.91,st.y)+pad*.52;
      float relief=pad*.33-.20*crease-.3*(1.-smoothstep(.0,.09,seam))+.09*stitch-.31*rim;
      diffuseColor.rgb *= (.77+.31*back)*(1.+.55*polish+.85*relief);
      diffuseColor.rgb += vec3(.122,.085,.054)*(stitch+.44*rim*pad*step(.52,fract(st.x*16.)));
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor-.14*polish+.13*crease,.31,.85);
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      normal=normalize(normal-tbn[0]*dFdx(relief)*.82-tbn[1]*dFdy(relief)*.82);
    `)
  }
  function finger(id:string,p:Point[],up:Point,r:number,delta:Point){
    const mesh=new T.Mesh(digit(p,up,r,delta,id==='thumb'),leather)
    mesh.name=id
    mesh.scale.setScalar(.001)
    mesh.frustumCulled=false
    hand.add(mesh)
  }
  hand.add(palm(left,hide))
  if(left){
    // Thumb rises on the near cheek of the stock, fingers curl up the far cheek.
    finger('thumb',[[-45,-66,-302],[-49,-42,-323],[-43,-21,-343],[-34,-4,-362]],[0,1,0],16,[-15,0,-9])
    for(let i=0;i<4;i++){
      const z=-363+i*20
      finger('support'+i,[[-8,-77,z+5],[29,-67+i*1.7,z+2],[44,-38-i,z-3],[32,[-6,-1,-7,-18][i],z-10+i*2]],[0,0,1],12.35-i*.61,[22,-40,0])
    }
  }else{
    finger('index',[[34,-62,119],[30,-51,80],[7,-54,55],[-19,-57,69]],[0,1,0],10.6,[0,0,6])
    for(let i=0;i<3;i++){
      const y=-81-i*18
      finger('grip'+i,[[34,y+3,126+i*2],[28-i*2,y-2,88+i*3],[-9-i*3,y-3,76+i*4],[-30,y+6,122-i*7]],[0,1,0],12.6-i*.65,[0,0,0])
    }
    finger('thumb',[[19,-93,154],[-11,-74,149],[-31,-61,132],[-32,-55,97]],[0,1,0],17,[-4,1,0])
  }
}

// Rounded sections from cuff through the thumb web to the metacarpals.
// Left runs along X, right toward -Z. Dimensions are millimetres.
function palm(left:boolean,hide:T.MeshStandardMaterial){
  const stations=left ? [
    [-67,-77,-302,1,1],[-49,-70,-316,30,42],[-27,-69,-328,27,49],
    [-2,-73,-333,22,46],[19,-72,-334,17,43],[32,-69,-334,11,37],[36,-67,-334,1,28]
  ] : [
    [183,-105,47,1,1],[159,-94,29,34,41],[142,-88,20,34,43],
    [127,-88,31,21,43],[109,-89,33,15,40],[99,-91,30,11,37],[95,-92,28,1,31]
  ]
  const pos:number[]=[],uv:number[]=[],idx:number[]=[]
  const curve=(i:number)=>new T.CatmullRomCurve3(stations.map(row=>new T.Vector3(...row.slice(i,i+3))),false,'catmullrom')
  const centers=curve(0),extent=curve(3)
  for(let j=0;j<=24;j++){
    const t=j/24,c=centers.getPoint(t),r=extent.getPoint(t)
    for(let k=0;k<=32;k++){
      const a=k*Math.PI/16
      const soft=(x:number)=>Math.sign(x)*Math.abs(x)**.72
      const fold=1+.036*Math.sin(t*42+Math.sin(a)*5)
      if(left) pos.push(c.x,c.y+r.x*soft(Math.cos(a))*fold,c.z+r.y*soft(Math.sin(a)))
      else pos.push(c.z+r.x*soft(Math.cos(a))*fold,c.y-r.y*soft(Math.sin(a)),c.x)
      uv.push(k/32,t)
      const i=j*33+k
      if(j<24&&k<32)idx.push(i,i+1,i+33,i+1,i+34,i+33)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const normal=g.attributes.normal
  for(let row=0;row<=24;row++){
    const start=row*33
    const n=new T.Vector3().fromBufferAttribute(normal,start)
      .add(new T.Vector3().fromBufferAttribute(normal,start+32)).normalize()
    for(const k of [start,start+32])normal.setXYZ(k,n.x,n.y,n.z)
  }
  const mat=hide.clone()
  mat.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float border=abs(vMapUv.y-.58+.055*cos(12.566*vMapUv.x));
      float tread=step(.49,fract(vMapUv.x*53.));
      diffuseColor.rgb*=.53+.47*smoothstep(.0,.024,border);
      diffuseColor.rgb+=vec3(.13,.094,.059)*tread*(1.-smoothstep(.003,.01,abs(border-.033)));
    `)
  }
  const mesh=new T.Mesh(g,mat)
  mesh.scale.setScalar(.001)
  mesh.frustumCulled=false
  return mesh
}

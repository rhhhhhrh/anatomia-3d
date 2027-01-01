import * as T from "three";

type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;

// Coordinates are shared by both atlas packages. Integrate a compact kernel
// over the four actual vessel surfaces, not their bounding boxes or vertices.
// Weighting by area keeps the effect stable across tessellation densities.
export function vesselField(wall:Attribute,vessels:readonly T.BufferGeometry[],radius=6.1){
  const invRadius2=1/(radius*radius);
  // Integral of (1 - d² / r²)^4 over a disk is πr²/5.
  const areaScale=5*invRadius2/Math.PI;
  const maxLength2=Math.min(9,radius*radius*.25);
  // Bucket the query vertices once. Each vessel sample can reach at most
  // 3 x 3 x 3 cells. No per-sample objects or persistent textures are needed.
  const bounds=new T.Box3();
  const v=new T.Vector3();
  for(let i=0;i<wall.count;i++)bounds.expandByPoint(v.fromBufferAttribute(wall,i));
  const {min,max}=bounds;
  const step=Math.max(radius,(max.x-min.x)/52,(max.y-min.y)/52,(max.z-min.z)/52);
  if(!Number.isFinite(step))return;
  const nx=1+Math.floor((max.x-min.x)/step),ny=1+Math.floor((max.y-min.y)/step);
  const nz=1+Math.floor((max.z-min.z)/step);
  const cells=new Int32Array(nx*ny*nz).fill(-1);
  const next=new Int32Array(wall.count);
  for(let i=0;i<wall.count;i++){
    const x=Math.floor((wall.getX(i)-min.x)/step),y=Math.floor((wall.getY(i)-min.y)/step);
    const z=Math.floor((wall.getZ(i)-min.z)/step);
    const bin=x+nx*(y+ny*z);
    next[i]=cells[bin];cells[bin]=i;
  }

  // Interleave the scalar field and its analytic spatial gradient.
  const field=new Float32Array(wall.count*4);
  function deposit(px:number,py:number,pz:number,area:number){
    const ix=Math.floor((px-min.x)/step),iy=Math.floor((py-min.y)/step),iz=Math.floor((pz-min.z)/step);
    for(let z=Math.max(0,iz-1);z<=Math.min(nz-1,iz+1);z++){
      for(let y=Math.max(0,iy-1);y<=Math.min(ny-1,iy+1);y++){
        const row=nx*(y+ny*z);
        for(let x=Math.max(0,ix-1);x<=Math.min(nx-1,ix+1);x++){
          for(let i=cells[row+x];i>=0;i=next[i]){
            const dx=px-wall.getX(i),dy=py-wall.getY(i),dz=pz-wall.getZ(i);
            const q=1-(dx*dx+dy*dy+dz*dz)*invRadius2;
            if(q<=0)continue;
            const k=i*4,w=area*areaScale*q*q*q,dw=w*8*invRadius2;
            field[k]+=w*q;
            field[k+1]+=dw*dx;field[k+2]+=dw*dy;field[k+3]+=dw*dz;
          }
        }
      }
    }
  }

  // Accumulate sub-grid patches before evaluating the field. Keep the
  // area-weighted centroid for each small patch rather than its box centre.
  const h=step/4;
  const width=nx*4+8,height=ny*4+8,depth=nz*4+8;
  const used=new Map<number,number>();
  let chunks=new Float32Array(4096*4),size=0;
  function insert(x:number,y:number,z:number,area:number){
    const u=4+Math.floor((x-min.x)/h),v=4+Math.floor((y-min.y)/h),w=4+Math.floor((z-min.z)/h);
    if(u<0||u>=width||v<0||v>=height||w<0||w>=depth)return;
    const cell=u+width*(v+height*w);
    let i=used.get(cell);
    if(i===undefined){
      i=size;
      size+=4;
      used.set(cell,i);
      if(size>chunks.length){
        const old=chunks;
        chunks=new Float32Array(old.length*2);
        chunks.set(old);
      }
    }
    chunks[i]+=area;
    chunks[i+1]+=area*x;chunks[i+2]+=area*y;chunks[i+3]+=area*z;
  }

  // Bisect only long triangles, especially the narrow strips in overview.glb.
  // This is quadrature for a colour/normal field, not new rendered geometry.
  const middle=Array.from({length:4},()=>new T.Vector3());
  function sample(a:T.Vector3,b:T.Vector3,c:T.Vector3,area:number,level:number){
    const ab=a.distanceToSquared(b),bc=b.distanceToSquared(c),ca=c.distanceToSquared(a);
    const longest=Math.max(ab,bc,ca);
    if(level<middle.length&&longest>maxLength2){
      if(longest===bc){const tmp=a; a=b; b=c; c=tmp}
      else if(longest===ca){const tmp=c; c=b; b=a; a=tmp}
      const m=middle[level].addVectors(a,b).multiplyScalar(.5);
      sample(a,m,c,area*.5,level+1);
      sample(m,b,c,area*.5,level+1);
    }else{
      insert((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3,area);
    }
  }
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const edge=new T.Vector3(),cross=new T.Vector3();
  for(const vessel of vessels){
    const p=vessel.getAttribute("position"),index=vessel.getIndex();
    if(!p||p.itemSize<3)continue;
    const count=index?.count??p.count;
    for(let i=0;i+2<count;i+=3){
      a.fromBufferAttribute(p,index?index.getX(i):i);
      b.fromBufferAttribute(p,index?index.getX(i+1):i+1);
      c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
      const area=.5*cross.subVectors(b,a).cross(edge.subVectors(c,a)).length();
      if(area>0&&Number.isFinite(area))sample(a,b,c,area,0);
    }
  }
  for(let i=0;i<size;i+=4){
    const area=chunks[i];
    deposit(chunks[i+1]/area,chunks[i+2]/area,chunks[i+3]/area,area);
  }
  return field;
}

function ramp(x:number){return Math.min(1,Math.max(0,x))}

const tintR=.54,tintG=5.15,tintB=2.30;

// The broad colour pass operates on the atlas samples. A dissectible
// specimen has a much denser outer wall, enough to resolve the actual ends
// of slender branches. Reintegrate a narrow footprint on this display copy.
// No endpoints are extended, and no tissue is added across a gap.
export function epicardialContact(wall:T.BufferGeometry,vessels:readonly T.BufferGeometry[]){
  const p=wall.attributes.position,previous=wall.attributes.color;
  if(!vessels.length||!p||!previous||previous.count!==p.count||previous.itemSize<3)return;
  // Re-evaluate the broad tint on the new positions too. Interpolating a
  // narrow curved strip across a large coarse triangle leaves sawtooth
  // edges in a magnified view. Only replace our own linear tint on grey AO.
  if(previous.array instanceof Float32Array){
    let tinted=false,compatible=true;
    for(let i=0;i<p.count;i++){
      const r=previous.getX(i),g=previous.getY(i),b=previous.getZ(i);
      if(g-r>.01)tinted=true;
      if(Math.abs((b-r)*(tintG-tintR)-(g-r)*(tintB-tintR))>.00001){compatible=false;break}
    }
    if(tinted&&compatible)coat(wall,vessels,true);
  }
  const c=wall.attributes.color,field=vesselField(p,vessels,2.45);
  if(!field)return;
  const relief=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    const hit=field[4*i];
    if(hit<=.008)continue;
    const x=ramp((hit-.008)/.71),contact=x*x*(3-2*x);
    const y=ramp((hit-.008)/.24),support=y*y*(3-2*y);
    const shade=1-.19*contact-.07*support;
    c.setXYZ(i,c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade);
    // Low shoulders under the lip, limited again per incident triangle
    // by the common displacement/clearance budget.
    relief[i]=support*(.078-.043*contact);
  }
  return relief;
}

/**
 * Bake shallow, vessel-guided surface relief on a fresh clone in atlas space.
 * Use the tangent gradient of a virtual height field: neither the chamber
 * envelope nor any depth, picking, clipping or teaching landmarks can move.
 * The tissue colours are illustrative, not a measurement of fat thickness.
 */
export function sculptEpicardium(wall:T.BufferGeometry,vessels:readonly T.BufferGeometry[]):void{
  coat(wall,vessels,false);
}

function coat(wall:T.BufferGeometry,vessels:readonly T.BufferGeometry[],retint:boolean){
  const p=wall.getAttribute("position"),n=wall.getAttribute("normal"),ao=wall.getAttribute("color");
  if(!vessels.length||!p?.count||!n||n.count!==p.count||p.itemSize<3||n.itemSize<3)return;
  if(ao&&(ao.count!==p.count||ao.itemSize<3))return;
  const field=vesselField(p,vessels);
  if(!field||!field.some((s,i)=>i%4===0&&s>.02))return;

  const size=ao?.itemSize===4?4:3;
  const color=new Float32Array(p.count*size);
  const normal=retint?undefined:new Float32Array(p.count*3);
  const up=new T.Vector3(),slope=new T.Vector3();
  for(let i=0;i<p.count;i++){
    const j=i*4,k=i*size;
    const strength=field[j];
    up.fromBufferAttribute(n,i);
    color[k]=ao?.getX(i)??1;color[k+1]=ao?.getY(i)??1;color[k+2]=ao?.getZ(i)??1;
    if(size===4)color[k+3]=ao.getW(i);
    if(retint){
      // R = grey * (1 + tintR * t) and likewise G. Eliminate the old
      // colour only, retaining the original occlusion and channel shadow.
      const grey=(tintG*color[k]-tintR*color[k+1])/(tintG-tintR);
      color[k]=color[k+1]=color[k+2]=grey;
    }
    if(strength>.02){
      // Narrow rolls of warm tissue beside a slightly darker channel.
      // A low-frequency 3D modulation breaks up parallel rims on long runs.
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const variation=.49*Math.sin(.24*x-.14*y+.12*z)*Math.sin(.10*x+.19*y+.21*z)
        +.31*Math.cos(.087*x+.15*y-.13*z)+.20*Math.sin(.57*x+.22*y+.29*z);
      const a=ramp((strength-.02)/.73),b=ramp((strength-.42)/1.01);
      const flank=a*a*(3-2*a),channel=b*b*(3-2*b);
      slope.set(field[j+1],field[j+2],field[j+3]).projectOnPlane(up);
      // A steep flank belongs to a more substantial nearby branch. Limit
      // warm highlights at the ends of slender branches and in the groove.
      const support=ramp((strength+1.8*slope.length()-.53)/1.18);
      const pad=support*support*(3-2*support);
      const flecks=.5+.5*Math.sin(.54*x+.08*y-.40*z)*Math.sin(.22*y-.51*z);
      const warmth=ramp(.45+.77*variation+.23*flecks);
      const tint=flank*(.15+.85*pad)*(.18+.82*warmth)*(1-.64*channel);
      const shade=retint?1:1-.23*channel-.08*flank;
      // Multipliers operate in linear space, before the deep red albedo,
      // lighting and tone mapping. The original AO and alpha stay intact.
      color[k]*=shade*(1+tintR*tint);
      color[k+1]*=shade*(1+tintG*tint);
      color[k+2]*=shade*(1+tintB*tint);
      if(retint)continue;

      // Differentiate the two smoothstep profiles and limit the resulting
      // tangent slope at intersections. The shade field never moves a vertex.
      const dh=(.15*a*(1-a)*6/.73-.31*b*(1-b)*6/1.01)*(1+.2*variation);
      const gain=-dh/Math.sqrt(1+19*dh*dh*slope.lengthSq());
      up.addScaledVector(slope,gain).normalize();
    }
    if(normal)up.toArray(normal,i*3);
  }
  wall.setAttribute("color",new T.BufferAttribute(color,size));
  if(normal)wall.setAttribute("normal",new T.BufferAttribute(normal,3));
}

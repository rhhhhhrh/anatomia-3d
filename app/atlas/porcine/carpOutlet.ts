import * as T from "three";

import {surveyRest} from "./carpFit";
import {carpTissue} from "./carpMuscle";

// New mounts only. The belly shell is thick and the last few loops of
// the intestine used to run into it. Seat both lips of a short passage
// in the posed shell before any index-based marks or cuts are accepted.
export function seatOutlet(body:T.BufferGeometry,gut:T.BufferGeometry){
 const p=body.attributes.position,n=body.attributes.normal,src=gut.attributes.position;
 const I=body.index,rest=surveyRest(body);
 const {color,atlasWild:frame,flankTissue:lining}=body.attributes;
 if(!I||I.count!==73586*3||p?.count!==37683||n?.count!==p.count||
    rest===p||rest?.count!==p.count||color?.count!==p.count||frame?.count!==p.count||lining?.count!==p.count||
    !gut.index||src?.count!==8100||gut.index.count!==48600||
    body.drawRange.start!==0||body.drawRange.count<I.count+12)return false;
 const V=T.Vector3;
 const v=(k:number,a:number)=>1+108*k+a;
 const get=(i:number)=>new V().fromBufferAttribute(p,i);
 const slots:number[]=[],free:number[]=[],borders:number[][]=[];
 const faces:number[][][]=[];
 // Two disjoint rectangular charts, one on the cavity return and
 // the other below it. No existing plate or plate seam is touched.
 for(const [left,right,low,high] of [[119,126,42,44],[120,125,48,61]]){
  const cut:number[][]=[],border:number[]=[];
  for(let k=left;k<right;k++)border.push(v(k,low));
  for(let a=low;a<high;a++)border.push(v(right,a));
  for(let k=right;k>left;k--)border.push(v(k,high));
  for(let a=high;a>low;a--)border.push(v(left,a));
  for(let k=left+1;k<right;k++)for(let a=low+1;a<high;a++)free.push(v(k,a));
  const inPatch=(j:number)=>j>=v(left,low)&&j<=v(right,high)&&(j-1)%108>=low&&(j-1)%108<=high;
  for(let i=0;i<I.count;i+=3){
   const a=I.getX(i),b=I.getX(i+1),c=I.getX(i+2);
   if(inPatch(a)&&inPatch(b)&&inPatch(c)){slots.push(i);cut.push([a,b,c])}
  }
  if(cut.length!==2*(right-left)*(high-low))return false;
  borders.push(border);faces.push(cut);
 }
 if(free.length!==54)return false;
 // Carry the chart and pigments from the old triangles, not from
 // whichever vertex slot happens to be free in the new strip.
 const charts=new Map<number,{p:T.Vector3;f:T.Vector3;c:T.Vector3}>();
 const project=(o:T.Vector3,exterior:boolean,i:number)=>{
  const line=new T.Ray(o.clone().add(new V(0,18,0)),new V(0,-1,0)),hit=new V();
  for(const [a,b,c] of faces[exterior?1:0]){
   const u=get(a),v=get(b),w=get(c);
   if(!line.intersectTriangle(u,v,w,false,hit))continue;
   const bary=T.Triangle.getBarycoord(hit,u,v,w,new V());
   if(!bary||frame.getW(a)!==0||frame.getW(b)!==0||frame.getW(c)!==0)return;
   const sample=(field:typeof p)=>new V().fromBufferAttribute(field,a).multiplyScalar(bary.x)
    .addScaledVector(new V().fromBufferAttribute(field,b),bary.y)
    .addScaledVector(new V().fromBufferAttribute(field,c),bary.z);
   charts.set(i,{p:sample(rest),f:sample(frame),c:sample(color)});
   return hit;
  }
 };
 const points=new Map<number,T.Vector3>(),rings:number[][]=[];
 for(let j=0;j<3;j++){
  const row=[220,222,224][j],scale=[1.07,1.085,1.07][j];
  const ring=Array.from({length:18},(_,k)=>new V().fromBufferAttribute(src,18*row+k));
  const center=ring.reduce((a,b)=>a.add(b),new V()).multiplyScalar(1/18);
  const ids=free.slice(18*j,18*j+18);rings.push(ids);
  for(let k=0;k<18;k++){
   const q=ring[k].sub(center).multiplyScalar(scale).add(center);
   const h=j===0||j===2?project(q,j===2,ids[k]):q;
   if(!h||h.distanceTo(q)>3)return false;
   points.set(ids[k],h);
  }
 }
 const added:number[][]=[];
 // A closed annular strip, minimizing the sum of inverse triangle
 // qualities. In particular, never create a face from three almost
 // collinear outer boundary points.
 for(const j of [0,1]){
  const border=borders[j],ring=rings[2*j],m=border.length,r=ring.length;
  if(j)border.reverse();
  const A=border.map(get),B=ring.map(i=>points.get(i)!);
  function cost(a:T.Vector3,b:T.Vector3,c:T.Vector3){
   const area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
   if(area<=.01)return Infinity;
   return ((a.distanceToSquared(b)+b.distanceToSquared(c)+c.distanceToSquared(a))/area)**2;
  }
  let best=Infinity,strip:number[][]=[];
  for(let phase=0;phase<r;phase++){
   const at=(i:number,k:number)=>i*(r+1)+k;
   const score=new Float64Array((m+1)*(r+1)).fill(Infinity),step=new Int8Array(score.length);
   score[0]=0;
   for(let i=0;i<=m;i++)for(let k=0;k<=r;k++){
    const pos=at(i,k),a=i%m,b=(k+phase)%r;
    if(score[pos]>=best)continue;
    if(i<m){
     const v=score[pos]+cost(A[a],A[(a+1)%m],B[b]);
     if(v<score[at(i+1,k)]){score[at(i+1,k)]=v;step[at(i+1,k)]=1}
    }
    if(k<r){
     const v=score[pos]+cost(A[a],B[(b+1)%r],B[b]);
     if(v<score[at(i,k+1)]){score[at(i,k+1)]=v;step[at(i,k+1)]=2}
    }
   }
   if(score[at(m,r)]>=best)continue;
   best=score[at(m,r)];strip=[];
   let i=m,k=r;
   while(i||k){
    const a=border[i%m],b=ring[(k+phase)%r];
    if(step[at(i,k)]===1)strip.push([border[--i],a,b]);
    else{--k;strip.push([a,b,ring[(k+phase)%r]])}
   }
  }
  if(strip.length!==m+r)return false;
  for(const [a,b,c] of strip)added.push([a,j?b:c,j?c:b]);
 }
 for(let j=0;j<2;j++){
  const a=rings[j],b=rings[j+1];
  for(let i=0;i<18;i++){
   const k=(i+1)%18;added.push([a[i],b[i],b[k]],[a[i],b[k],a[k]]);
  }
 }
 if(added.length!==slots.length+4)return false;
 // Keep every face index outside the two local patches. Reuse all
 // displaced vertices. The resulting single through-bore requires four
 // extra faces (Euler characteristic decreases by two).
 const index=new Uint16Array(I.count+12);index.set(I.array);
 added.forEach((f,i)=>index.set(f,slots[i]??(I.count+3*(i-slots.length))));
 const pigment=new T.Color();
 for(let k=0;k<18;k++){
  const a=charts.get(rings[0][k])!,b=charts.get(rings[2][k])!;
  charts.set(rings[1][k],{p:a.p.clone().lerp(b.p,.5),f:a.f.clone().lerp(b.f,.5),c:a.c.clone().lerp(b.c,.5)});
  for(let j=0;j<3;j++){
   const i=rings[j][k],q=points.get(i)!,h=charts.get(i)!;
   p.setXYZ(i,q.x,q.y,q.z);
   rest.setXYZ(i,h.p.x,h.p.y,h.p.z);
   frame.setXYZW(i,h.f.x,h.f.y,h.f.z,0);
   const amount=j===2?.15:1;
   lining.setX(i,amount);
   carpTissue(q.x,q.y,q.z,pigment);
   pigment.multiplyScalar(j===1?.52:.81);
   const base=h.c.multiplyScalar(1-amount);
   color.setXYZ(i,base.x+pigment.r*amount,base.y+pigment.g*amount,base.z+pigment.b*amount);
  }
 }
 color.needsUpdate=true;frame.needsUpdate=true;lining.needsUpdate=true;
 const original=n.array.slice();
 body.setIndex(new T.BufferAttribute(index,1));body.computeVertexNormals();
 const touched=new Set([...free,...borders.flat()]);
 for(let i=0;i<n.count;i++)if(!touched.has(i))n.setXYZ(i,original[i*3],original[i*3+1],original[i*3+2]);
 p.needsUpdate=true;n.needsUpdate=true;
 body.computeBoundingBox();body.computeBoundingSphere();
 return true;
}

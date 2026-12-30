import * as T from "three";
import {mottle} from "./eyeFinish";

type Band={a:T.Vector3;b:T.Vector3;c:T.Vector3;inverse:number};
const saturation=(t:number)=>T.MathUtils.clamp(t,0,1);

// The frog panel is a thin closed loft above its native XY plane. Measure
// both sides on the actual intact mesh. Unordered triangles and oblique
// caps share this same frame. The query never follows the view or the cut.
function panelField(g:T.BufferGeometry){
 const p=g.attributes.position,index=g.index?.array;
 const verts=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i));
 const box=new T.Box3().setFromPoints(verts),size=box.getSize(new T.Vector3());
 const n=28;
 const cell=(v:number,origin:number,width:number)=>T.MathUtils.clamp(Math.floor(n*(v-origin)/width),0,n-1);
 const ix=(v:number)=>cell(v,box.min.x,size.x);
 const iy=(v:number)=>cell(v,box.min.y,size.y);
 const bins=Array.from({length:n*n},()=>[] as Band[]);
 for(let k=0;k<(index?.length??p.count);k+=3){
   const a=verts[index?index[k]:k],b=verts[index?index[k+1]:k+1],c=verts[index?index[k+2]:k+2];
   const det=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y);
   if(Math.abs(det)<1e-10)continue;
   const lo=ix(Math.min(a.x,b.x,c.x)),hi=ix(Math.max(a.x,b.x,c.x));
   const top=iy(Math.min(a.y,b.y,c.y)),bottom=iy(Math.max(a.y,b.y,c.y));
   const triangle={a,b,c,inverse:1/det};
   for(let y=top;y<=bottom;y++)for(let x=lo;x<=hi;x++)bins[x+y*n].push(triangle);
 }
 return (q:T.Vector3)=>{
   let lo=Infinity,hi=-Infinity;
   for(const {a,b,c,inverse} of bins[ix(q.x)+iy(q.y)*n]){
     const x=q.x-a.x,y=q.y-a.y;
     const u=(x*(c.y-a.y)-y*(c.x-a.x))*inverse;
     const v=(y*(b.x-a.x)-x*(b.y-a.y))*inverse;
     if(Math.min(u,v,1-u-v)<-1e-5)continue;
     const z=a.z+(b.z-a.z)*u+(c.z-a.z)*v;
     lo=Math.min(lo,z);hi=Math.max(hi,z);
   }
   // Near the rolled rim both intersections converge. Fade to a neutral
   // value instead of amplifying the last few ulps into a hard colour seam.
   return hi-lo>.002?T.MathUtils.lerp(.46,saturation((hi-q.z)/(hi-lo)),T.MathUtils.smoothstep(hi-lo,.002,.43)):.46;
 };
}
const cache=new WeakMap<T.BufferGeometry,ReturnType<typeof panelField>>();
const pale=new T.Color(0xd19a7b),under=new T.Color(0x854937);

// Pigment and occlusion only. Both faces and any later clip interpolate
// these same colours from the pre-existing vertex positions.
export function panelCap(g:T.BufferGeometry,cap:T.BufferGeometry){
 if(!g.attributes.atlasWild)return;
 const {position:p,color:c}=cap.attributes;
 let depth=cache.get(g);
 if(!depth){depth=panelField(g);cache.set(g,depth)}
 const q=new T.Vector3(),tint=new T.Color();
 for(let i=0;i<p.count;i++){
   q.fromBufferAttribute(p,i);
   const {x,y,z}=q,d=depth(q);
   const wash=mottle(.22*x,.16*y,.2*z);
   const thread=mottle(.75*x+.25*wash,.31*y,.67*z);
   const t=saturation(.12+.95*d+.19*wash+.12*thread);
   tint.copy(pale).lerp(under,t);
   const gain=.91-.247*d+.159*wash+.117*thread;
   c.setXYZ(i,tint.r*gain,tint.g*(gain+.071*thread),tint.b*(gain-.063*wash));
 }
 c.needsUpdate=true;
}

import * as T from "three";
import {edges,faces,start,end,axis,x0,y0} from "./isoCells";
import type {Part} from "./catalog";
import type {SectionTexture} from "./sectionTissue";
import {cutCells,type CutCells} from "./sectionCells";
import {specimenVolume} from "./specimenVolume";
import type {BranchVolume} from "./branchVolume";
import {wallColours} from "./volumeLighting";
import {softenIntersections,stitchMargin} from "./reliefFinish";

const OUTER=-1;

// The relief field, stitched rim and relaxation are evaluated on the whole
// face. Only at this point is it safe to exclude triangles that cannot reach
// the window on *either* of the two pieces. Inputs are local scratch arrays.
function windowRelief(xyz:Float32Array<ArrayBuffer>,uv:number[],faces:number[],base:T.Plane,guards:readonly T.Plane[],heart?:T.BufferGeometry){
 const count=xyz.length/3;
 if(count<512||!faces.length||!guards.length||guards.length>8)return xyz;
 let magnitude=Math.max(1,Math.abs(base.constant));
 for(const g of guards)magnitude=Math.max(magnitude,Math.abs(g.constant));
 const outside=new Uint8Array(count),n=base.normal;
 let side=0;
 for(let i=0;i<count;i++){
   const j=3*i,x=xyz[j],y=xyz[j+1],z=xyz[j+2];
   if(!Number.isFinite(x+y+z))return xyz;
   // Reflection moves a vertex by twice its height. Seating either face
   // slides it back toward the datum. Allow an extra height plus a guard
   // for both Float32 round trips and volumeWindow's coincidence tolerance.
   const height=Math.abs(x*n.x+y*n.y+z*n.z+base.constant);
   const radius=3*height+32*2**-23*(magnitude+Math.abs(x)+Math.abs(y)+Math.abs(z));
   // One separating plane suffices. Adjacent vertices usually share it.
   for(let k=0;k<guards.length;k++){
     const g=guards[side],v=g.normal;
     if(x*v.x+y*v.y+z*v.z+g.constant < -radius){outside[i]=side+1;break}
     if(++side===guards.length)side=0;
   }
 }
 const active=new Uint8Array(count);
 // The heart's rim shader bakes from *all* original boundary vertices.
 // Record its spoke parity before clipping creates any artificial rims.
 const boundary=heart?new Uint32Array(count):undefined;
 let visible=0;
 for(let j=0;j<faces.length;j+=3){
   const a=faces[j],b=faces[j+1],c=faces[j+2],d=outside[a];
   if(boundary){
     boundary[a]^=b^c;boundary[b]^=a^c;boundary[c]^=a^b;
   }
   if(d&&d===outside[b]&&d===outside[c])continue;
   active[a]=active[b]=active[c]=1;
   visible+=3;
 }
 if(visible*2>=faces.length)return xyz;
 // Leave a valid indexed surface even if every triangle will be rejected.
 if(!visible)active[faces[0]]=1;
 // Keep every triangle incident to a potentially visible vertex. This
 // preserves normal sums, projected colour weights and seam edge spans.
 // Ascending vertex IDs preserve the edge interpolation order in clipping.
 const remap=new Uint32Array(count);
 let size=0;
 for(let j=0;j<faces.length;j+=3){
   const a=faces[j],b=faces[j+1],c=faces[j+2];
   if(!(active[a]||active[b]||active[c]))continue;
   faces[size++]=a;faces[size++]=b;faces[size++]=c;
   remap[a]=remap[b]=remap[c]=1;
 }
 faces.length=size;
 const rim=boundary?new Uint8Array(count):undefined;
 let kept=0;
 for(let i=0;i<count;i++){
   if(!remap[i]&&!boundary?.[i])continue;
   if(rim&&boundary?.[i])rim[kept]=1;
   const a=i*3,b=kept*3;
   xyz[b]=xyz[a];xyz[b+1]=xyz[a+1];xyz[b+2]=xyz[a+2];
   uv[2*kept]=uv[2*i];uv[2*kept+1]=uv[2*i+1];
   remap[i]=kept++;
 }
 uv.length=2*kept;
 for(let i=0;i<faces.length;i++)faces[i]=remap[faces[i]];
 if(rim&&heart)heart.setAttribute("windowRim",new T.BufferAttribute(rim.subarray(0,kept),1));
 return xyz.subarray(0,3*kept);
}

// Positions are in the GLB's native coordinates. Only the shallow material
// layer is synthetic. Each true boundary (including the cardiac cavities)
// stays exactly where the cutting plane intersected its source shell.
function polygonize(cells:CutCells,part:Part,skin:SectionTexture,branches?:BranchVolume,guards?:T.Plane[]){
 const {cols,rows,stride,span,solid,pitch,tile,origin,u,v,inward,handed,plane}=cells;
 const volume=specimenVolume(cells,part,skin,branches),{steps,field,dz,depth}=volume;
 const points:number[]=[],uv:number[]=[],indices:number[]=[],heightsAtVertex:number[]=[];
 const base=plane.projectPoint(origin,new T.Vector3());
 const cache=new Uint32Array(span*(steps+1)*3);
 const corners=new Int32Array([0,1,stride+1,stride,span,span+1,span+stride+1,span+stride]);
 const hits=new Int32Array(12);
 const widths=tile/skin.width,heights=tile/skin.height;
 const margin=new Map<number,number>();
 const gridKey=(x:number,y:number)=>Math.round(x*1e5)*1e8+Math.round(y*1e5);
 let recesses=0;
 function vertex(x:number,y:number,z:number,rim=false){
   const id=points.length/3;
   if(rim||z===0){
     const key=gridKey(x,y);
     const used=margin.get(key);
     if(used!==undefined)return used;
     margin.set(key,id);
   }
   // Check triangles at the precision actually used by the GPU. In the
   // atlas coordinate system, small clipped slivers can quantize to a line.
   points.push(Math.fround(base.x+x*u.x+y*v.x+z*inward.x),Math.fround(base.y+x*u.y+y*v.y+z*inward.y),Math.fround(base.z+x*u.z+y*v.z+z*inward.z));
   uv.push(x*widths,y*heights);
   heightsAtVertex.push(z);
   if(z>.04*depth)recesses++;
   return id;
 }
 function triangle(a:number,b:number,c:number){
   if(a===b||b===c||c===a)return;
   const i=a*3,j=b*3,k=c*3;
   const dx=points[j]-points[i],dy=points[j+1]-points[i+1],dz=points[j+2]-points[i+2];
   const ex=points[k]-points[i],ey=points[k+1]-points[i+1],ez=points[k+2]-points[i+2];
   const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex;
   if(nx*nx+ny*ny+nz*nz<1e-24)return;
   if(handed>0)indices.push(a,b,c);else indices.push(a,c,b);
 }
 // The first and last layers are all air and all solid, respectively.
 // Use one vertex per crossed edge even where several cubes meet.
 for(let k=0;k<steps;k++)for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   if(!solid[x+y*cols])continue;
   const j=x+y*stride+span*k;
   let code=0;
   for(let m=0;m<8;m++)if(field[j+corners[m]]<0)code|=1<<m;
   if(code===0||code===255)continue;
   const mask=edges[code];
   for(let e=0;e<12;e++){
     if(!(mask&(1<<e)))continue;
     const a=start[e],b=end[e],step=axis[e],p=j+corners[a],s=p*3+step;
     let id=cache[s]-1;
     if(id===OUTER){
       const f=field[p]/(field[p]-field[j+corners[b]]);
       const z=Math.max(0,k-.5+(a>=4?1:0)+(step===2?f:0))*dz;
       id=vertex(x+x0[a]+(step===0?f:0),y+y0[a]+(step===1?f:0),z);
       cache[s]=id+1;
     }
     hits[e]=id;
   }
   const offset=code<<4;
   for(let i=offset;faces[i]!==-1&&i<offset+15;i+=3)triangle(hits[faces[i]],hits[faces[i+1]],hits[faces[i+2]]);
 }
 if(!recesses)return;
 const surfaceEnd=indices.length;
 // Complete the narrow unmodified rim from the actual contour triangles.
 // Partial cells can include tiny islands or several disconnected slivers.
 cells.margin((_cell,p,n)=>{
   for(let i=6;i<n;i+=3){
     const cross=(p[i-3]-p[0])*(p[i+1]-p[1])-(p[i-2]-p[1])*(p[i]-p[0]);
     if(Math.abs(cross)<1e-11)continue;
     const a=vertex(p[0],p[1],0,true),b=vertex(p[i-3],p[i-2],0,true),c=vertex(p[i],p[i+1],0,true);
     if(cross<0)triangle(a,b,c);else triangle(a,c,b);
   }
 });
 const mesh=new T.BufferGeometry();
 const complete=stitchMargin(indices,surfaceEnd,points,uv,margin,widths,heights,gridKey);
 const porous=part.system==="bone"||part.system==="lung";
 let coordinates=porous||part.id==="heart"?
   softenIntersections(points,complete,uv,heightsAtVertex,cells,widths,heights,dz):new Float32Array(points);
 if(guards)coordinates=windowRelief(coordinates,uv,complete,plane,guards,part.id==="heart"?mesh:undefined);
 mesh.setAttribute("position",new T.BufferAttribute(coordinates,3));
 mesh.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 mesh.setIndex(complete);
 mesh.computeVertexNormals();
 const normals=mesh.getAttribute("normal");
 const normal=new T.Vector3(),out=inward.clone().negate();
 const tolerance=Math.min(pitch*1e-5,1e-6);
 for(let i=0;i<normals.count;i++){
   if(normal.fromBufferAttribute(normals,i).lengthSq()<tolerance)normals.setXYZ(i,out.x,out.y,out.z);
 }
 const chart=porous?{faces:complete,uv,skin}:undefined;
 const colour=wallColours(coordinates,normals,cells,volume,porous,chart);
 mesh.setAttribute("color",new T.BufferAttribute(colour,chart?4:3));
 return mesh;
}

export function sectionRelief(cap:T.BufferGeometry,part:Part,tissue:SectionTexture,
 plane:T.Plane,shells:T.BufferGeometry[],compact=false,branches?:BranchVolume,guards?:T.Plane[]){
 const porous=part.system==="bone"||part.system==="lung";
 // Hollow hearts only occupy a fraction of the chart. Reserve more
 // samples for the narrow muscle between the cut rim and each cavity.
 const pixels=Math.max(tissue.width,tissue.height);
 const budget=branches&&porous?(compact?15300:Math.min(67000,pixels*85)):
   part.id==="heart"||branches?(compact?24200:Math.min(104000,120*pixels)):
   compact?(porous?9600:14500):Math.min(porous?38000:54800,Math.max(12500,pixels*65));
 const cells=cutCells(cap,tissue,plane,shells,budget);
 return cells?polygonize(cells,part,tissue,branches,guards):undefined;
}

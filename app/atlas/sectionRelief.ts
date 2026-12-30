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

// Positions are in the GLB's native coordinates. Only the shallow material
// layer is synthetic. Each true boundary (including the cardiac cavities)
// stays exactly where the cutting plane intersected its source shell.
function polygonize(cells:CutCells,part:Part,skin:SectionTexture,branches?:BranchVolume){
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
 const coordinates=porous||part.id==="heart"?
   softenIntersections(points,complete,uv,heightsAtVertex,cells,widths,heights,dz):new Float32Array(points);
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
 plane:T.Plane,shells:T.BufferGeometry[],compact=false,branches?:BranchVolume){
 const porous=part.system==="bone"||part.system==="lung";
 // Hollow hearts only occupy a fraction of the chart. Reserve more
 // samples for the narrow muscle between the cut rim and each cavity.
 const pixels=Math.max(tissue.width,tissue.height);
 const budget=branches&&porous?(compact?15300:Math.min(67000,pixels*85)):
   part.id==="heart"||branches?(compact?24200:Math.min(104000,120*pixels)):
   compact?(porous?9600:14500):Math.min(porous?38000:54800,Math.max(12500,pixels*65));
 const cells=cutCells(cap,tissue,plane,shells,budget);
 return cells?polygonize(cells,part,tissue,branches):undefined;
}

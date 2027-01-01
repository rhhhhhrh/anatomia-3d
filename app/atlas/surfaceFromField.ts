import * as T from "three";
import {edges,faces,start,end,axis,x0,y0} from "./isoCells";
import type {Grid3} from "./solidField";
import {closedSurface} from "./sectionGeometry";

// Extract a closed display shell in atlas space. Crossings are shared
// between cells, and every edge must have exactly two opposite uses.
export function surfaceFromField(field:Float32Array,grid:Grid3,outward=false,relax:readonly number[]=[.44,-.34,.44,-.34]){
 const {origin,nx,ny,nz,step}=grid,layer=nx*ny;
 const corners=[0,1,1+nx,nx,layer,layer+1,layer+1+nx,layer+nx];
 const cache=new Map<number,number>(),hits=new Int32Array(12);
 const xyz:number[]=[],indices:number[]=[];
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
   const j=x+y*nx+z*layer;
   let code=0;
   for(let k=0;k<8;k++)if(field[j+corners[k]]>0)code|=1<<k;
   if(!code||code===255)continue;
   const mask=edges[code];
   for(let k=0;k<12;k++)if(mask&(1<<k)){
     const a=start[k],b=end[k],direction=axis[k],i=j+corners[a],key=3*i+direction;
     let id=cache.get(key);
     if(id===undefined){
       id=xyz.length/3;cache.set(key,id);
       const s=T.MathUtils.clamp(field[i]/(field[i]-field[j+corners[b]]),.011,.989);
       xyz.push(origin.x+step*(x+x0[a]+(direction===0?s:0)),
         origin.y+step*(y+y0[a]+(direction===1?s:0)),
         origin.z+step*(z+(a>=4?1:0)+(direction===2?s:0)));
     }
     hits[k]=id;
   }
   const offset=code<<4;
   for(let k=offset;faces[k]!==-1&&k<offset+15;k+=3){
     // The inset wall of a duct faces into the lumen. An exterior
     // envelope faces away from material. Reverse the complete winding.
     indices.push(hits[faces[k]],hits[faces[k+(outward?2:1)]],hits[faces[k+(outward?1:2)]]);
   }
 }
 if(!indices.length)return;
 // Relax only along the connected surface.
 const sums=new Float64Array(xyz.length),degree=new Uint16Array(xyz.length/3);
 for(const k of indices)degree[k]++;
 for(const weight of relax){
   sums.fill(0);
   for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
     const a=3*indices[i+j],b=3*indices[i+(j+1)%3];
     sums[a]+=xyz[b];sums[a+1]+=xyz[b+1];sums[a+2]+=xyz[b+2];
   }
   for(let i=0;i<xyz.length;i++)xyz[i]+=weight*(sums[i]/degree[Math.floor(i/3)]-xyz[i]);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 if(!closedSurface(geometry)){geometry.dispose();return}
 return geometry;
}

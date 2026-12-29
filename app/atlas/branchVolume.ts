import * as T from "three";
import {edges,faces,start,end,axis,x0,y0} from "./isoCells";
import {closedSurface} from "./sectionGeometry";
import {distanceTo,trilinear,voxelMask,type Grid3} from "./solidField";

// These registered meshes extend outside the displayed organ. Build a
// closed inset of just the intraparenchymal portions. Keep the original
// meshes untouched. The wall offsets are illustration parameters.
function innerField(wall:Float32Array,tract:Float32Array,grid:Grid3,lung:boolean){
 const {nx,ny,nz}=grid,layer=nx*ny;
 let src=new Float32Array(wall.length),dest=new Float32Array(wall.length);
 const clearance=lung?1.78:1.38,inset=lung?.61:.49;
 for(let i=0;i<src.length;i++)src[i]=Math.max(-2,Math.min(2,wall[i]-clearance,tract[i]-inset));
 dest.fill(-2);
 for(let pass=0;pass<(lung?2:4);pass++){
   for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
     const base=layer*z+nx*y;
     for(let i=base+1;i<base+nx-1;i++){
       dest[i]=.4*src[i]+.1*(src[i-1]+src[i+1]+src[i-nx]+src[i+nx]+src[i-layer]+src[i+layer]);
     }
   }
   const next=src;src=dest;dest=next;
 }
 // Sub-voxel contacts with the outer envelope must not create free flecks.
 const seen=new Uint8Array(src.length),stack:number[]=[];
 const visit=(j:number)=>{if(src[j]>0&&!seen[j]){seen[j]=1;stack.push(j)}};
 for(let i=0;i<src.length;i++)if(src[i]>0&&!seen[i]){
   stack.length=0;visit(i);
   for(let at=0;at<stack.length;at++){
     const j=stack[at];
     visit(j-1);visit(j+1);visit(j-nx);visit(j+nx);visit(j-layer);visit(j+layer);
   }
   if(stack.length*grid.step**3<(lung?18:10))for(const j of stack)src[j]=-.25;
 }
 return src;
}

function liningSurface(field:Float32Array,grid:Grid3){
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
     indices.push(hits[faces[k]],hits[faces[k+1]],hits[faces[k+2]]);
   }
 }
 if(!indices.length)return;
 // Relax the sampling grid along the connected surface before taking cuts.
 // Every vertex is shared. Both sides receive the same crossing position.
 const sums=new Float64Array(xyz.length),degree=new Uint16Array(xyz.length/3);
 for(const k of indices)degree[k]++;
 for(const weight of [.44,-.34,.44,-.34]){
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
 const colours=new Float32Array(xyz.length);
 for(let i=0;i<xyz.length;i+=3){
   const x=xyz[i],y=xyz[i+1],z=xyz[i+2];
   const fold=.054*Math.sin(1.25*x-.66*y+.4*Math.sin(z))+.035*Math.sin(.83*y+.57*z);
   colours[i]=.94+fold;colours[i+1]=.91+fold;colours[i+2]=.9+fold;
 }
 geometry.setAttribute("color",new T.BufferAttribute(colours,3));
 return geometry;
}

// Use the same source-space field for every orientation and both renderers.
// Validate the registration before allocating a full grid. The input airway
// tree includes other lobes, just as the urinary bundle includes the distal
// ureter. The exterior margin keeps both of those out of the cut and cast.
export function branchVolume(id:string,organ:T.BufferGeometry,source:T.BufferGeometry){
 const shell=closedSurface(organ),branches=closedSurface(source);
 if(!shell||!branches)return;
 const {center,half}=shell;
 const lung=id==="lung-r-upper";
 if(lung){
   if(center.distanceToSquared(new T.Vector3(-64.29,1300.27,97.83))>1||
     half.distanceToSquared(new T.Vector3(48.825,57.9,70.855))>1||
     branches.center.distanceToSquared(new T.Vector3(-62.64,1241.78,98.99))>1||
     branches.half.distanceToSquared(new T.Vector3(53.90,106.07,74.82))>1)return;
 }else if(id!=="kidney-l"||center.distanceToSquared(new T.Vector3(61.61,1037.47,79.89))>1||
   half.distanceToSquared(new T.Vector3(28.77,52.975,20.295))>1||
   branches.center.distanceToSquared(new T.Vector3(51.32,945.30,90.68))>1||
   branches.half.distanceToSquared(new T.Vector3(28.055,127.265,29.07))>1)return;
 const step=lung?.82:.64;
 const grid:Grid3={step,origin:center.clone().sub(half).sub(new T.Vector3(2.269,2.157,2.314)),
   nx:Math.ceil(half.x*2/step)+8,ny:Math.ceil(half.y*2/step)+8,nz:Math.ceil(half.z*2/step)+8};
 const wall=distanceTo(voxelMask(shell,grid),grid,0);
 const branch=voxelMask(branches,grid);
 const tract=distanceTo(branch,grid,0),exterior=distanceTo(branch,grid,1);
 for(let i=0;i<tract.length;i++)tract[i]-=exterior[i];
 const field=innerField(wall,tract,grid,lung);
 const mesh=liningSurface(field,grid);
 if(!mesh)return;
 return {mesh,wall:trilinear(wall,grid,0),duct:trilinear(tract,grid,-20),lumen:trilinear(field,grid,-2)};
}

export type BranchVolume=NonNullable<ReturnType<typeof branchVolume>>;

// Main bronchi have a denser collar than the surrounding porous tissue.
// Convert the common section frame back into the original atlas space.
// Both the material and the actual solid use this one collar.
export function airwayCollar(id:string,center:readonly number[],span:number,volume?:BranchVolume){
 if(!volume||id!=="lung-r-upper")return;
 const [cx,cy,cz]=center;
 return (x:number,y:number,z:number,drift:number)=>{
   const d=volume.duct(cx+span*(.8*x-.48*y+.36*z),
     cy+span*(.6*x+.64*y-.48*z),cz+span*(.6*y+.8*z));
   const k=Math.max(0,Math.min(1,(d+1.1+.27*drift)*.80));
   return k*k*(3-2*k);
 };
}

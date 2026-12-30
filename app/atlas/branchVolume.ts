import * as T from "three";
import {surfaceFromField} from "./surfaceFromField";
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
 const geometry=surfaceFromField(field,grid);
 if(!geometry)return;
 const xyz=geometry.attributes.position.array;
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

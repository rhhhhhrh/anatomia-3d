import type {BufferGeometry} from "three";
import {closedSurface} from "../sectionGeometry";
import {trilinear,voxelMask,type ClosedSurface} from "../solidField";

// A small, low-pass field for colour only. How much of the neighbourhood
// around this point is inside the intact mesh? A thin margin scatters more
// light than a broad face. Never infer cavities or anatomical regions.
const cached=new WeakMap<ClosedSurface,ReturnType<typeof trilinear>>();
const neutral=()=>.39;
export function localFill(source:BufferGeometry){
 const shell=closedSurface(source);
 if(!shell)return neutral;
 const old=cached.get(shell);
 if(old)return old;
 const {half,center}=shell;
 const span=2*Math.max(half.x,half.y,half.z),thickness=2*Math.min(half.x,half.y,half.z);
 const step=Math.max(span/56,Math.min(span/36,thickness*.076));
 const size=(v:number)=>Math.ceil(2*v/step)+10;
 const nx=size(half.x),ny=size(half.y),nz=size(half.z);
 const origin=center.clone().set(nx-1,ny-1,nz-1).multiplyScalar(-step*.5).add(center);
 const grid={origin,step,nx,ny,nz};
 let src=new Float32Array(voxelMask(shell,grid)),dst=new Float32Array(src.length);
 // Two separable box filters give a continuous tent kernel at low cost.
 // Zero padding is outside the original solid, even after a second cut.
 function filter(n:number,stride:number){
  for(let block=0;block<src.length;block+=n*stride){
   for(let i=block;i<block+stride;i++){
    let sum=src[i]+src[i+stride]+src[i+2*stride];
    for(let j=0,k=i;j<n;j++,k+=stride){
     if(j+3<n)sum+=src[k+3*stride];
     if(j>3)sum-=src[k-4*stride];
     dst[k]=sum/7;
    }
   }
  }
  const swap=src;src=dst;dst=swap;
 }
 for(let pass=0;pass<2;pass++){
  filter(nx,1);filter(ny,nx);filter(nz,nx*ny);
 }
 const sample=trilinear(src,grid,neutral());
 cached.set(shell,sample);
 return sample;
}

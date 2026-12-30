import * as T from "three";
import {voxelMask,type Grid3} from "./solidField";
import {surfaceFromField} from "./surfaceFromField";

// The registered liver combines hundreds of parts. Narrow gaps between
// adjacent meshes show up as straight seams in the exterior. Fit a thin
// continuous display shell to their union. Keep every original chart for
// diagram mode, clipping and any future anatomical segmentation.
const offsets=[
 [.25,-.25,-.25],[-.25,.25,-.25],[-.25,-.25,.25],[.25,.25,.25]
] as const;

function coverage(source:T.BufferGeometry,grid:Grid3){
 const p=source.attributes.position,index=source.index;
 if(!index||p.itemSize!==3||p.count<4)return;
 const triangles=new Uint32Array(index.array);
 const xyz=new Float64Array(p.count*3);
 const {origin,step,nx,ny,nz}=grid;
 const size=[nx,ny,nz],stride=[1,nx,nx*ny];
 const counts=new Uint8Array(nx*ny*nz);
 // Stagger the ray direction as well as the sample inside each voxel.
 // Any ray still inside on leaving the padded box invalidates the fit.
 for(const [i,d] of offsets.entries()){
   const x=i%3,y=(i+1)%3,z=(i+2)%3;
   for(let j=0;j<p.count;j++){
     xyz[3*j]=p.getComponent(j,x);xyz[3*j+1]=p.getComponent(j,y);xyz[3*j+2]=p.getComponent(j,z);
   }
   const start=(a:number)=>origin.getComponent(a)+step*d[a];
   const mask=voxelMask({xyz,triangles},{step,nx:size[x],ny:size[y],nz:size[z],
     origin:new T.Vector3(start(x),start(y),start(z))});
   for(let a=0,k=0;k<size[z];k++)for(let j=0;j<size[y];j++)for(let t=0;t<size[x];t++,a++){
     if(!mask[a])continue;
     if(k===size[z]-1)return;
     counts[t*stride[x]+j*stride[y]+k*stride[z]]++;
   }
 }
 return counts;
}

function envelope(counts:Uint8Array,grid:Grid3){
 const {nx,ny,nz}=grid,row=nx,plane=nx*ny;
 let src=Float32Array.from(counts),dst=new Float32Array(counts.length);
 // Support has to exist on opposite faces of a thin gap. A silhouette
 // with material on just one side has no support and cannot be inflated.
 const directions=[1,row,plane];
 for(let i=plane*2;i<counts.length-plane*2;i++){
   if(counts[i]===4)continue;
   let bridge=0;
   for(const d of directions){
     const between=Math.min(counts[i-d],counts[i+d]);
     const backing=Math.min(counts[i-2*d],counts[i+2*d]);
     bridge=Math.max(bridge,Math.min(backing,between));
   }
   src[i]=Math.max(counts[i],bridge*.89);
 }
 for(const step of directions){
   for(let z=2;z<nz-2;z++)for(let y=2;y<ny-2;y++){
     const start=z*plane+y*nx+2;
     for(let j=start;j<start+nx-4;j++){
       dst[j]=(src[j-2*step]+src[j+2*step]+7*(src[j-step]+src[j+step])+16*src[j])/32;
     }
   }
   [src,dst]=[dst,src];
 }
 for(let j=0;j<src.length;j++)src[j]-=1.983;
 return src;
}

export function liverCapsule(source:T.BufferGeometry,budget:number){
 // Only used on a complete, unclipped presentation mesh. Refuse coarse
 // source levels and work within the close-up worker's existing budget.
 if(!source.index||source.index.count<300000||!Number.isFinite(budget)||budget<68000)return;
 const box=new T.Box3().setFromBufferAttribute(source.attributes.position as T.BufferAttribute);
 const extent=box.getSize(new T.Vector3()),span=Math.max(...extent.toArray());
 if(!Number.isFinite(span)||span<=0)return;
 const step=span/Math.min(146,Math.floor(Math.sqrt(budget/6.05)));
 const size=(v:number)=>Math.ceil(v/step)+11;
 const grid={origin:box.min.clone().addScalar(-4.57*step),step,
   nx:size(extent.x),ny:size(extent.y),nz:size(extent.z)};
 const counts=coverage(source,grid);
 if(!counts)return;
 const field=envelope(counts,grid);
 const g=surfaceFromField(field,grid,true);
 if(!g?.index)return;
 g.computeBoundingBox();
 const error=Math.max(g.boundingBox!.max.distanceTo(box.max),g.boundingBox!.min.distanceTo(box.min));
 if(!Number.isFinite(error)||error>step*2.5||g.index.count>3*budget){
   g.dispose();return;
 }
 const p=g.attributes.position;
 const colour=new Float32Array(p.count*3);
 const n=g.attributes.normal;
 const {nx,ny,nz,origin}=grid;
 // Integrate the volume lying in front of each vertex. A fold at the
 // base of the organ receives less light than a convex exposed crown.
 for(let i=0;i<p.count;i++){
   const x=(p.getX(i)-origin.x)/step,y=(p.getY(i)-origin.y)/step,z=(p.getZ(i)-origin.z)/step;
   let cover=0;
   for(const s of [2,4,7]){
     const a=Math.round(x+s*n.getX(i)),b=Math.round(y+s*n.getY(i)),c=Math.round(z+s*n.getZ(i));
     if(a<0||a>=nx||b<0||b>=ny||c<0||c>=nz)continue;
     cover+=T.MathUtils.clamp(.5+.3*field[a+nx*(b+ny*c)],0,1);
   }
   const tone=.965-.126*cover;
   colour[i*3]=colour[i*3+1]=colour[i*3+2]=tone;
 }
 g.setAttribute("color",new T.BufferAttribute(colour,3));
 return g;
}

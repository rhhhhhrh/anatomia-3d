import * as T from "three";
import {closedSurface} from "./sectionGeometry";

export type Grid3={origin:T.Vector3;step:number;nx:number;ny:number;nz:number};
export type ClosedSurface=NonNullable<ReturnType<typeof closedSurface>>;

// Cast a full column of the volume at once. Each source face adds a signed
// event at the next sample centre. A shared edge is owned by one triangle.
// The grid can crop the source: intersections below it set initial winding.
export function voxelMask(solid:Pick<ClosedSurface,"xyz"|"triangles">,grid:Grid3){
 const {origin,step,nx,ny,nz}=grid,layer=nx*ny;
 const delta=new Int16Array(layer*nz);
 const {xyz,triangles}=solid;
 const pos=new Float64Array(xyz.length);
 for(let k=0;k<xyz.length;k+=3){
   pos[k]=(xyz[k]-origin.x)/step;
   pos[k+1]=(xyz[k+1]-origin.y)/step;
   pos[k+2]=(xyz[k+2]-origin.z)/step;
 }
 const owns=(x:number,y:number)=>y>0||(y===0&&x<0);
 for(let i=0;i<triangles.length;i+=3){
   const a=triangles[i]*3,b=triangles[i+1]*3,c=triangles[i+2]*3;
   const x0=pos[a],y0=pos[a+1],z0=pos[a+2];
   const x1=pos[b],y1=pos[b+1],z1=pos[b+2];
   const x2=pos[c],y2=pos[c+1],z2=pos[c+2];
   const ux=x1-x0,uy=y1-y0,vx=x2-x0,vy=y2-y0;
   const det=ux*vy-uy*vx;
   if(Math.abs(det)<1e-12)continue;
   const dir=det<0?-1:1;
   const xMin=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),xMax=Math.min(nx-1,Math.floor(Math.max(x0,x1,x2)));
   const yMin=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),yMax=Math.min(ny-1,Math.floor(Math.max(y0,y1,y2)));
   const ab=owns(ux*dir,uy*dir),bc=owns((x2-x1)*dir,(y2-y1)*dir),ca=owns(-vx*dir,-vy*dir);
   for(let y=yMin;y<=yMax;y++)for(let x=xMin;x<=xMax;x++){
     const u=((x-x0)*vy-(y-y0)*vx)/det;
     const v=((y-y0)*ux-(x-x0)*uy)/det;
     const w=1-u-v;
     if(u<0||v<0||w<0||(!u&&!ca)||(!v&&!ab)||(!w&&!bc))continue;
     const k=Math.max(0,Math.ceil(w*z0+u*z1+v*z2));
     if(k<nz)delta[x+y*nx+k*layer]+=dir;
   }
 }
 const inside=new Uint8Array(delta.length);
 const winding=new Int32Array(layer);
 for(let k=0;k<inside.length;k+=layer){
   for(let j=0;j<layer;j++){
     winding[j]+=delta[k+j];
     if(winding[j])inside[k+j]=1;
   }
 }
 return inside;
}

// Separable squared Euclidean distance transform. Each pass constructs
// the lower envelope of parabolas along one row, column or depth line.
// Distances in atlas units are measured to the half step between samples.
export function distanceTo(mask:Uint8Array,grid:Grid3,hit:0|1){
 const {nx,ny,nz,step}=grid,layer=nx*ny;
 const size=Math.max(nx,ny,nz),far=nx*nx+ny*ny+nz*nz+1;
 const d=new Float32Array(mask.length);
 // The first pass is binary. A nearest-hit scan in each direction
 // gives exactly the same squared distance as a parabola envelope.
 for(let start=0;start<d.length;start+=nx){
   const end=start+nx;
   let at=-1;
   for(let i=start;i<end;i++){
     if(mask[i]===hit)at=i;
     d[i]=at<0?far:(i-at)*(i-at);
   }
   if(at<0)continue;
   for(let i=at-1;i>=start;i--){
     if(mask[i]===hit)at=i;
     else d[i]=Math.min(d[i],(at-i)*(at-i));
   }
 }
 const v=new Int32Array(size),z=new Float64Array(size+1),row=new Float32Array(size);
 function transform(start:number,n:number,stride:number){
   // A missing row cannot win over a valid sample. Constant rows,
   // including all-hit / all-miss, are fixed points of the transform.
   const first=d[start];
   let q=1;
   while(q<n&&d[start+q*stride]===first)q++;
   if(q===n)return;
   let last=-1;
   z[0]=-Infinity;
   for(q=0;q<n;q++){
     const value=d[start+q*stride];
     if(value>=far)continue;
     row[q]=value;
     if(last<0){v[++last]=q;continue}
     const f=value+q*q;
     let j=v[last],x=(f-row[j]-j*j)/(2*(q-j));
     while(x<=z[last]){
       j=v[--last];x=(f-row[j]-j*j)/(2*(q-j));
     }
     v[++last]=q;z[last]=x;
   }
   if(last<0)return;
   z[last+1]=Infinity;
   let at=0;
   for(q=0;q<n;q++){
     while(z[at+1]<q)at++;
     const j=v[at];
     d[start+q*stride]=row[j]+(q-j)*(q-j);
   }
 }
 for(let k=0;k<d.length;k+=layer)for(let x=0;x<nx;x++)transform(k+x,ny,nx);
 for(let k=0;k<layer;k++)transform(k,nz,layer);
 for(let i=0;i<d.length;i++)d[i]=Math.max(0,Math.sqrt(d[i])-.5)*step;
 return d;
}

export function trilinear(d:Float32Array,grid:Grid3,fallback:number){
 const {origin,step,nx,ny,nz}=grid,layer=nx*ny,scale=1/step;
 return (x:number,y:number,z:number)=>{
   const a=(x-origin.x)*scale,b=(y-origin.y)*scale,c=(z-origin.z)*scale;
   const u=Math.floor(a),v=Math.floor(b),w=Math.floor(c);
   if(u<0||v<0||w<0||u>=nx-1||v>=ny-1||w>=nz-1)return fallback;
   const i=u+nx*v+layer*w,s=a-u,t=b-v,r=c-w;
   const lo=(d[i]*(1-s)+d[i+1]*s)*(1-t)+(d[i+nx]*(1-s)+d[i+nx+1]*s)*t;
   const h=i+layer;
   const hi=(d[h]*(1-s)+d[h+1]*s)*(1-t)+(d[h+nx]*(1-s)+d[h+nx+1]*s)*t;
   return lo+(hi-lo)*r;
 };
}

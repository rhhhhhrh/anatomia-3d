import * as T from "three";
import type {CutCells} from "./sectionCells";
import type {specimenVolume} from "./specimenVolume";

type Volume=ReturnType<typeof specimenVolume>;

// Sample all directions in the material frame. Equal and opposite pairs
// keep light access independent of which half of the section is selected.
const directions:T.Vector3[]=[];
for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
 if(x||y||z)directions.push(new T.Vector3(x,y,z).normalize());
}

// Local diffuse visibility is static on a rigid specimen. Estimate it here,
// while the density grid still exists. Screen-space contact and light-space
// shadows remain dynamic. A recess can see a large opening or a close wall
// even at the very same distance from the section plane.
export function volumeExposure({field,steps,dz}:Volume,
  {cols,rows,stride,span,pitch}:Pick<CutCells,"cols"|"rows"|"stride"|"span"|"pitch">){
 const rate=pitch/dz;
 function occlusion(x:number,y:number,z:number){
   if(z<=0||x<0||y<0||x>=cols||y>=rows)return 0;
   if(z>=steps)return 1;
   const a=Math.floor(x),b=Math.floor(y),k=Math.floor(z);
   const id=a+stride*b+span*k,m=id+stride;
   const u=x-a,v=y-b,w=z-k;
   const l0=field[id]*(1-u)+field[id+1]*u,l1=field[m]*(1-u)+field[m+1]*u;
   const l2=field[id+span]*(1-u)+field[id+span+1]*u,l3=field[m+span]*(1-u)+field[m+span+1]*u;
   const density=(l0*(1-v)+l1*v)*(1-w)+(l2*(1-v)+l3*v)*w;
   return Math.min(1,Math.max(0,.50+density*1.35));
 }
 return (x:number,y:number,z:number,nx:number,ny:number,nz:number)=>{
   let blocked=0,weight=0;
   for(const v of directions){
     const cosine=v.x*nx+v.y*ny+v.z*nz;
     if(cosine<=0)continue;
     const h=v.z*rate;
     // Both samples are taken along one ray, with distance measured in
     // world units. Count a wall once, even when it covers both samples.
     const close=occlusion(x+1.38*v.x,y+1.38*v.y,z+1.38*h);
     const far=occlusion(x+3.18*v.x,y+3.18*v.y,z+3.18*h);
     blocked+=cosine*Math.max(close,.77*far);
     weight+=cosine;
   }
   return weight?1-blocked/weight:1;
 };
}

export function wallColours(coordinates:Float32Array,normals:T.BufferAttribute|T.InterleavedBufferAttribute,
  cells:CutCells,volume:Volume,porous:boolean){
 const {plane,pitch,inward,u,v}=cells;
 const base=plane.projectPoint(cells.origin,new T.Vector3());
 const expose=volumeExposure(volume,cells);
 const result=new Float32Array(coordinates.length);
 const p=new T.Vector3(),n=new T.Vector3(),scale=1/(pitch*pitch);
 for(let i=0;i<normals.count;i++){
   p.fromArray(coordinates,3*i).sub(base);
   const d=Math.max(0,p.dot(inward)),level=Math.min(1,d/volume.depth);
   n.fromBufferAttribute(normals,i);
   const nz=n.dot(inward);
   // The exact rim of a wide flat seat sees an unobstructed hemisphere.
   const open=level<.003&&nz<-.998?1:expose(p.dot(u)*scale,p.dot(v)*scale,d/volume.dz+.5,
     n.dot(u)/pitch,n.dot(v)/pitch,nz);
   const shade=(1-open)*(porous?.49:.33);
   const red=1-level*.13-shade*.81;
   result[3*i]=red;
   result[3*i+1]=1-level*.185-shade;
   result[3*i+2]=1-level*.21-shade*1.05;
 }
 return result;
}
